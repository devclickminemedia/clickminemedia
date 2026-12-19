import fs from 'fs/promises';
import path from 'path';
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  BatchGetCommand,
  BatchWriteCommand,
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { sleep } from './util';

// A tiny key-value "table" used by the mailing system: items have a partition key
// (pk) and a sort key (sk). Two drivers behind one interface:
//   MAIL_MODE=local (default in dev)  -> a JSON file under .data/mail on this machine
//   MAIL_MODE=ses                     -> one DynamoDB table (MAIL_DDB_TABLE, keys: pk, sk as strings)

export type Item = { pk: string; sk: string } & Record<string, unknown>;

export interface QueryOpts {
  skPrefix?: string;
  after?: string; // only items whose sort key is greater than this (for paging); wins over skPrefix
  reverse?: boolean; // newest-first when sort keys start with an ISO date
  limit?: number;
}

export interface UpdateOps {
  set?: Record<string, unknown>;
  add?: Record<string, number>; // atomic counters
}

interface Driver {
  put(item: Item): Promise<void>;
  get(pk: string, sk: string): Promise<Item | null>;
  remove(pk: string, sk: string): Promise<void>;
  query(pk: string, opts?: QueryOpts): Promise<Item[]>;
  batchPut(items: Item[]): Promise<void>; // up to 25
  batchGet(pk: string, sks: string[]): Promise<Item[]>; // up to 100
  update(pk: string, sk: string, ops: UpdateOps): Promise<void>; // ignored if the item does not exist
  lock(name: string, ttlMs: number): Promise<boolean>;
  unlock(name: string): Promise<void>;
}

// ---------- local ----------
const FILE = path.join(process.cwd(), '.data', 'mail', 'table.json');
let queue: Promise<unknown> = Promise.resolve();

async function readAll(): Promise<Record<string, Item>> {
  try {
    return JSON.parse(await fs.readFile(FILE, 'utf8'));
  } catch {
    return {};
  }
}

async function writeAll(all: Record<string, Item>) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(all));
}

// Serialise writes so concurrent requests in one dev process cannot lose updates.
function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

const k = (pk: string, sk: string) => `${pk}\u0000${sk}`;

const local: Driver = {
  put: (item) =>
    locked(async () => {
      const all = await readAll();
      all[k(item.pk, item.sk)] = item;
      await writeAll(all);
    }),
  batchPut: (items) =>
    locked(async () => {
      const all = await readAll();
      for (const item of items) all[k(item.pk, item.sk)] = item;
      await writeAll(all);
    }),
  get: async (pk, sk) => (await readAll())[k(pk, sk)] ?? null,
  batchGet: async (pk, sks) => {
    const all = await readAll();
    return sks.map((sk) => all[k(pk, sk)]).filter(Boolean);
  },
  remove: (pk, sk) =>
    locked(async () => {
      const all = await readAll();
      delete all[k(pk, sk)];
      await writeAll(all);
    }),
  update: (pk, sk, ops) =>
    locked(async () => {
      const all = await readAll();
      const cur = all[k(pk, sk)];
      if (!cur) return;
      Object.assign(cur, ops.set ?? {});
      for (const [f, n] of Object.entries(ops.add ?? {})) cur[f] = ((cur[f] as number) ?? 0) + n;
      await writeAll(all);
    }),
  query: async (pk, opts = {}) => {
    let items = Object.values(await readAll()).filter(
      (i) =>
        i.pk === pk &&
        (opts.after !== undefined ? i.sk > opts.after : !opts.skPrefix || i.sk.startsWith(opts.skPrefix)),
    );
    items.sort((a, b) => (a.sk < b.sk ? -1 : a.sk > b.sk ? 1 : 0));
    if (opts.reverse) items.reverse();
    if (opts.limit) items = items.slice(0, opts.limit);
    return items;
  },
  lock: (name, ttlMs) =>
    locked(async () => {
      const all = await readAll();
      const cur = all[k('LOCK', name)];
      if (cur && (cur.expiresAt as number) > Date.now()) return false;
      all[k('LOCK', name)] = { pk: 'LOCK', sk: name, expiresAt: Date.now() + ttlMs };
      await writeAll(all);
      return true;
    }),
  unlock: (name) => local.remove('LOCK', name),
};

// ---------- DynamoDB ----------
let doc: DynamoDBDocumentClient | null = null;
function ddb() {
  if (!doc) {
    const { PORTAL_AWS_REGION, PORTAL_AWS_ACCESS_KEY_ID, PORTAL_AWS_SECRET_ACCESS_KEY } = process.env;
    if (!PORTAL_AWS_REGION || !PORTAL_AWS_ACCESS_KEY_ID || !PORTAL_AWS_SECRET_ACCESS_KEY) {
      throw new Error('Set PORTAL_AWS_REGION, PORTAL_AWS_ACCESS_KEY_ID and PORTAL_AWS_SECRET_ACCESS_KEY');
    }
    doc = DynamoDBDocumentClient.from(
      new DynamoDBClient({
        region: PORTAL_AWS_REGION,
        credentials: { accessKeyId: PORTAL_AWS_ACCESS_KEY_ID, secretAccessKey: PORTAL_AWS_SECRET_ACCESS_KEY },
      }),
      { marshallOptions: { removeUndefinedValues: true } },
    );
  }
  return doc;
}

function tableName() {
  const t = process.env.MAIL_DDB_TABLE;
  if (!t) throw new Error('Set MAIL_DDB_TABLE');
  return t;
}

const dynamo: Driver = {
  async put(item) {
    await ddb().send(new PutCommand({ TableName: tableName(), Item: item }));
  },
  async batchPut(items) {
    let pending = items.map((Item) => ({ PutRequest: { Item } }));
    for (let attempt = 0; pending.length && attempt < 6; attempt++) {
      if (attempt) await sleep(100 * 2 ** attempt);
      const r = await ddb().send(new BatchWriteCommand({ RequestItems: { [tableName()]: pending } }));
      pending = (r.UnprocessedItems?.[tableName()] as typeof pending) ?? [];
    }
    if (pending.length) throw new Error('DynamoDB is busy, please try again');
  },
  async get(pk, sk) {
    const r = await ddb().send(new GetCommand({ TableName: tableName(), Key: { pk, sk } }));
    return (r.Item as Item) ?? null;
  },
  async batchGet(pk, sks) {
    const out: Item[] = [];
    let keys: { pk: string; sk: string }[] = sks.map((sk) => ({ pk, sk }));
    for (let attempt = 0; keys.length && attempt < 6; attempt++) {
      if (attempt) await sleep(100 * 2 ** attempt);
      const r = await ddb().send(new BatchGetCommand({ RequestItems: { [tableName()]: { Keys: keys } } }));
      out.push(...((r.Responses?.[tableName()] as Item[]) ?? []));
      keys = (r.UnprocessedKeys?.[tableName()]?.Keys as typeof keys) ?? [];
    }
    if (keys.length) throw new Error('DynamoDB is busy, please try again');
    return out;
  },
  async remove(pk, sk) {
    await ddb().send(new DeleteCommand({ TableName: tableName(), Key: { pk, sk } }));
  },
  async update(pk, sk, ops) {
    const names: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    const sets: string[] = [];
    const adds: string[] = [];
    let i = 0;
    for (const [f, v] of Object.entries(ops.set ?? {})) {
      names[`#f${i}`] = f;
      values[`:v${i}`] = v;
      sets.push(`#f${i} = :v${i}`);
      i++;
    }
    for (const [f, v] of Object.entries(ops.add ?? {})) {
      names[`#f${i}`] = f;
      values[`:v${i}`] = v;
      adds.push(`#f${i} :v${i}`);
      i++;
    }
    if (!sets.length && !adds.length) return;
    try {
      await ddb().send(
        new UpdateCommand({
          TableName: tableName(),
          Key: { pk, sk },
          UpdateExpression: `${sets.length ? `SET ${sets.join(', ')}` : ''} ${adds.length ? `ADD ${adds.join(', ')}` : ''}`.trim(),
          ConditionExpression: 'attribute_exists(pk)',
          ExpressionAttributeNames: names,
          ExpressionAttributeValues: values,
        }),
      );
    } catch (e) {
      if (!(e instanceof ConditionalCheckFailedException)) throw e;
    }
  },
  async query(pk, opts = {}) {
    const out: Item[] = [];
    let start: Record<string, unknown> | undefined;
    const range = opts.after !== undefined ? ' AND sk > :r' : opts.skPrefix ? ' AND begins_with(sk, :r)' : '';
    do {
      const r = await ddb().send(
        new QueryCommand({
          TableName: tableName(),
          KeyConditionExpression: `pk = :pk${range}`,
          ExpressionAttributeValues: range ? { ':pk': pk, ':r': opts.after ?? opts.skPrefix } : { ':pk': pk },
          ScanIndexForward: !opts.reverse,
          Limit: opts.limit ? opts.limit - out.length : undefined,
          ExclusiveStartKey: start,
        }),
      );
      out.push(...((r.Items as Item[]) ?? []));
      start = r.LastEvaluatedKey;
    } while (start && (!opts.limit || out.length < opts.limit));
    return out;
  },
  async lock(name, ttlMs) {
    try {
      await ddb().send(
        new PutCommand({
          TableName: tableName(),
          Item: { pk: 'LOCK', sk: name, expiresAt: Date.now() + ttlMs },
          ConditionExpression: 'attribute_not_exists(pk) OR expiresAt < :now',
          ExpressionAttributeValues: { ':now': Date.now() },
        }),
      );
      return true;
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException) return false;
      throw e;
    }
  },
  unlock: (name) => dynamo.remove('LOCK', name),
};

export function mailMode(): 'local' | 'ses' {
  const m = process.env.MAIL_MODE || (process.env.NODE_ENV === 'production' ? 'ses' : 'local');
  return m === 'ses' ? 'ses' : 'local';
}

const d = () => (mailMode() === 'ses' ? dynamo : local);

export const table: Driver = {
  put: (i) => d().put(i),
  get: (pk, sk) => d().get(pk, sk),
  remove: (pk, sk) => d().remove(pk, sk),
  query: (pk, o) => d().query(pk, o),
  batchPut: (items) => d().batchPut(items),
  batchGet: (pk, sks) => d().batchGet(pk, sks),
  update: (pk, sk, ops) => d().update(pk, sk, ops),
  lock: (name, ttl) => d().lock(name, ttl),
  unlock: (name) => d().unlock(name),
};
