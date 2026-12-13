import fs from 'fs/promises';
import path from 'path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';

// A tiny key-value "table" used by the mailing system: items have a partition key
// (pk) and a sort key (sk). Two drivers behind one interface:
//   MAIL_MODE=local (default in dev)  -> a JSON file under .data/mail on this machine
//   MAIL_MODE=ses                     -> one DynamoDB table (MAIL_DDB_TABLE, keys: pk, sk as strings)

export type Item = { pk: string; sk: string } & Record<string, unknown>;

export interface QueryOpts {
  skPrefix?: string;
  reverse?: boolean; // newest-first when sort keys start with an ISO date
  limit?: number;
}

interface Driver {
  put(item: Item): Promise<void>;
  get(pk: string, sk: string): Promise<Item | null>;
  remove(pk: string, sk: string): Promise<void>;
  query(pk: string, opts?: QueryOpts): Promise<Item[]>;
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
      await fs.mkdir(path.dirname(FILE), { recursive: true });
      await fs.writeFile(FILE, JSON.stringify(all));
    }),
  get: async (pk, sk) => (await readAll())[k(pk, sk)] ?? null,
  remove: (pk, sk) =>
    locked(async () => {
      const all = await readAll();
      delete all[k(pk, sk)];
      await fs.writeFile(FILE, JSON.stringify(all));
    }),
  query: async (pk, opts = {}) => {
    let items = Object.values(await readAll()).filter(
      (i) => i.pk === pk && (!opts.skPrefix || i.sk.startsWith(opts.skPrefix)),
    );
    items.sort((a, b) => a.sk.localeCompare(b.sk));
    if (opts.reverse) items.reverse();
    if (opts.limit) items = items.slice(0, opts.limit);
    return items;
  },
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
  async get(pk, sk) {
    const r = await ddb().send(new GetCommand({ TableName: tableName(), Key: { pk, sk } }));
    return (r.Item as Item) ?? null;
  },
  async remove(pk, sk) {
    await ddb().send(new DeleteCommand({ TableName: tableName(), Key: { pk, sk } }));
  },
  async query(pk, opts = {}) {
    const out: Item[] = [];
    let start: Record<string, unknown> | undefined;
    do {
      const r = await ddb().send(
        new QueryCommand({
          TableName: tableName(),
          KeyConditionExpression: opts.skPrefix ? 'pk = :pk AND begins_with(sk, :p)' : 'pk = :pk',
          ExpressionAttributeValues: opts.skPrefix ? { ':pk': pk, ':p': opts.skPrefix } : { ':pk': pk },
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
};

export function mailMode(): 'local' | 'ses' {
  const m = process.env.MAIL_MODE || (process.env.NODE_ENV === 'production' ? 'ses' : 'local');
  return m === 'ses' ? 'ses' : 'local';
}

export const table: Driver = {
  put: (i) => (mailMode() === 'ses' ? dynamo : local).put(i),
  get: (pk, sk) => (mailMode() === 'ses' ? dynamo : local).get(pk, sk),
  remove: (pk, sk) => (mailMode() === 'ses' ? dynamo : local).remove(pk, sk),
  query: (pk, o) => (mailMode() === 'ses' ? dynamo : local).query(pk, o),
};
