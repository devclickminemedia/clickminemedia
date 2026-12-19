import { randomBytes } from 'crypto';
import { table, type Item } from './table';
import { chunk, mapLimit } from './util';
import { defaultSender, type Sender } from './senders';

// Domain records for the mailing system, all kept in the one key-value table.
//   MSG#in / MSG#out / <iso>#<id>   every email: inbox and sent log (separate so a big send never pushes inbox mail out of view)
//   MSG            / <iso>#<id>     older messages written before the split (still read)
//   MID#<id>       / -              pointer: message id  -> where the message lives
//   SES#<sesId>    / -              pointer: SES message id -> message id
//   CONTACT        / <email>        address book
//   CAMP           / <id>           bulk campaign (with its schedule and counters)
//   DOC            / <id>           an uploaded document that mails link to
//   INKEY          / <s3 key>       inbound S3 objects already imported
//   META           / <name>         small bookkeeping values

export type Direction = 'out' | 'in';
export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'opened' | 'clicked' | 'bounced' | 'complained' | 'failed' | 'received';

export interface Message {
  id: string;
  direction: Direction;
  from: string;
  to: string[];
  subject: string;
  text: string;
  html?: string;
  status: MessageStatus;
  sesMessageId?: string;
  campaignId?: string;
  inReplyTo?: string;
  opens: number;
  clicks: number;
  read: boolean;
  error?: string;
  createdAt: string;
}

export type ContactStatus = 'active' | 'unsubscribed' | 'bounced' | 'complained';
export interface Contact {
  email: string;
  name: string;
  lists: string[];
  status: ContactStatus;
  createdAt: string;
}

export type CampaignState = 'draft' | 'active' | 'paused' | 'done';

export interface Campaign {
  id: string;
  name: string;
  subject: string;
  body: string;
  list: string; // '' = every active contact
  senders: Sender[];
  startDate: string; // first sending day, India time, YYYY-MM-DD
  sendTime: string; // HH:MM India time; each day's mails start going out at this time
  days: number[]; // how many mails to send on day 1, day 2, ...
  state: CampaignState;
  pauseReason?: string;
  createdAt: string;
  total: number;
  sent: number;
  failed: number;
  bounced: number;
  complained: number;
  cursor: string; // last contact (by email) already handled
  sentToday: number;
  todayDate: string;
}

export interface CampaignStats extends Campaign {
  pending: number;
}

export const newId = () => Date.now().toString(36) + randomBytes(4).toString('hex');
const strip = <T extends Item>(i: T) => {
  const { pk: _pk, sk: _sk, ...rest } = i;
  return rest;
};

// ---------- messages ----------
const msgPk = (direction: Direction) => `MSG#${direction}`;

export async function saveMessage(input: Omit<Message, 'id' | 'createdAt' | 'opens' | 'clicks' | 'read'> & { createdAt?: string; read?: boolean }) {
  const msg: Message = {
    opens: 0,
    clicks: 0,
    read: input.direction === 'out',
    ...input,
    id: newId(),
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
  const sk = `${msg.createdAt}#${msg.id}`;
  const pk = msgPk(msg.direction);
  const writes: Item[] = [
    { pk, sk, ...msg },
    { pk: `MID#${msg.id}`, sk: '-', msgPk: pk, msgSk: sk },
  ];
  if (msg.sesMessageId) writes.push({ pk: `SES#${msg.sesMessageId}`, sk: '-', id: msg.id });
  await table.batchPut(writes);
  return msg;
}

async function loadRaw(id: string) {
  const ptr = await table.get(`MID#${id}`, '-');
  if (!ptr) return null;
  return table.get((ptr.msgPk as string) ?? 'MSG', ptr.msgSk as string);
}

export async function getMessage(id: string) {
  const raw = await loadRaw(id);
  return raw ? (strip(raw) as unknown as Message) : null;
}

export async function listMessages(direction: Direction, limit = 100) {
  const [fresh, legacy] = await Promise.all([
    table.query(msgPk(direction), { reverse: true, limit }),
    table.query('MSG', { reverse: true, limit: 600 }),
  ]);
  return [...fresh, ...legacy.filter((m) => m.direction === direction)]
    .sort((a, b) => (a.sk < b.sk ? 1 : -1))
    .slice(0, limit)
    .map((m) => strip(m) as unknown as Message);
}

export async function patchMessage(id: string, patch: Partial<Message>) {
  const raw = await loadRaw(id);
  if (!raw) return null;
  const next = { ...raw, ...patch } as Item;
  await table.put(next);
  return strip(next) as unknown as Message;
}

const RANK: Record<MessageStatus, number> = {
  failed: 0, queued: 1, sent: 2, received: 2, delivered: 3, opened: 4, clicked: 5, bounced: 9, complained: 9,
};

// Apply an SES event (Delivery, Open, ...) to the message. Status only moves forward,
// except bounce/complaint which always win.
export async function applySesEvent(sesMessageId: string, event: MessageStatus, extra?: { error?: string }) {
  const ptr = await table.get(`SES#${sesMessageId}`, '-');
  if (!ptr) return null;
  const raw = await loadRaw(ptr.id as string);
  if (!raw) return null;
  const msg = strip(raw) as unknown as Message;
  const next: Partial<Message> = {};
  if (RANK[event] > RANK[msg.status]) next.status = event;
  if (event === 'opened') next.opens = msg.opens + 1;
  if (event === 'clicked') {
    next.clicks = msg.clicks + 1;
    if (msg.opens === 0) next.opens = 1;
  }
  if (extra?.error) next.error = extra.error;

  // Campaign health counters (used to pause a campaign that is hurting the sender reputation).
  const hardBounce = event === 'bounced' && extra?.error === 'Permanent';
  if (msg.campaignId && next.status && (hardBounce || event === 'complained')) {
    await table.update('CAMP', msg.campaignId, { add: hardBounce ? { bounced: 1 } : { complained: 1 } });
  }
  return patchMessage(msg.id, next);
}

// ---------- contacts ----------
export const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;

export async function listContacts() {
  return (await table.query('CONTACT')).map((c) => strip(c) as unknown as Contact);
}

// One page of contacts for the dashboard. `next` is the cursor for the following page (null at the end).
export async function listContactsPage(opts: { after?: string; limit: number; list?: string; status?: string; q?: string }) {
  const out: Contact[] = [];
  let after = opts.after;
  let exhausted = false;
  let full = false;
  const q = opts.q?.trim().toLowerCase();
  while (!full && !exhausted) {
    const rows = await table.query('CONTACT', after !== undefined ? { after, limit: 500 } : q ? { skPrefix: q, limit: 500 } : { limit: 500 });
    if (rows.length < 500) exhausted = true;
    for (const r of rows) {
      after = r.sk;
      if (q && !r.sk.startsWith(q)) {
        exhausted = true; // sorted by email, so nothing after the prefix can match
        break;
      }
      const c = strip(r) as unknown as Contact;
      if (opts.list && !c.lists.includes(opts.list)) continue;
      if (opts.status && c.status !== opts.status) continue;
      out.push(c);
      if (out.length >= opts.limit) {
        full = true;
        break;
      }
    }
    if (rows.length === 0) exhausted = true;
  }
  return { contacts: out, next: full ? out[out.length - 1].email : null };
}

export async function contactSummary() {
  const all = await listContacts();
  const lists: Record<string, number> = {};
  const status: Record<string, number> = { active: 0, unsubscribed: 0, bounced: 0, complained: 0 };
  for (const c of all) {
    status[c.status] = (status[c.status] ?? 0) + 1;
    for (const l of c.lists) lists[l] = (lists[l] ?? 0) + 1;
  }
  return { total: all.length, status, lists };
}

export async function getContact(email: string) {
  const c = await table.get('CONTACT', email.toLowerCase());
  return c ? (strip(c) as unknown as Contact) : null;
}

export async function upsertContact(input: { email: string; name?: string; lists?: string[] }) {
  const email = input.email.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error(`Not a valid email: ${input.email}`);
  const existing = await getContact(email);
  const lists = Array.from(new Set([...(existing?.lists ?? []), ...(input.lists ?? [])].map((l) => l.trim()).filter(Boolean)));
  const contact: Contact = {
    email,
    name: (input.name?.trim() || existing?.name || '').slice(0, 80),
    lists,
    status: existing?.status ?? 'active',
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  await table.put({ pk: 'CONTACT', sk: email, ...contact });
  return { contact, created: !existing };
}

// Bulk import (CSV / pasted): batched reads and writes, so thousands of rows take a few seconds.
// Existing contacts keep their status (an unsubscribed person is never turned back on by an import).
export async function importContacts(rows: { email: string; name?: string }[], lists: string[]) {
  const invalid: string[] = [];
  const byEmail = new Map<string, string>();
  for (const r of rows) {
    const email = String(r.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      invalid.push(String(r.email ?? ''));
      continue;
    }
    if (!byEmail.has(email)) byEmail.set(email, String(r.name ?? '').trim());
  }

  const existing = new Map<string, Contact>();
  await mapLimit(chunk([...byEmail.keys()], 100), 6, async (keys) => {
    for (const it of await table.batchGet('CONTACT', keys)) existing.set(it.sk, strip(it) as unknown as Contact);
  });

  let added = 0;
  let updated = 0;
  const items: Item[] = [];
  const now = new Date().toISOString();
  for (const [email, name] of byEmail) {
    const ex = existing.get(email);
    const merged = Array.from(new Set([...(ex?.lists ?? []), ...lists.map((l) => l.trim()).filter(Boolean)]));
    const contact: Contact = {
      email,
      name: (name || ex?.name || '').slice(0, 80),
      lists: merged,
      status: ex?.status ?? 'active',
      createdAt: ex?.createdAt ?? now,
    };
    items.push({ pk: 'CONTACT', sk: email, ...contact });
    ex ? updated++ : added++;
  }
  await mapLimit(chunk(items, 25), 6, (c) => table.batchPut(c));
  return { added, updated, invalid: invalid.slice(0, 20), invalidCount: invalid.length };
}

export async function setContactStatus(email: string, status: ContactStatus) {
  const c = await getContact(email);
  if (!c) return null;
  await table.put({ pk: 'CONTACT', sk: c.email, ...c, status });
  return { ...c, status };
}

export async function deleteContact(email: string) {
  await table.remove('CONTACT', email.toLowerCase());
}

// ---------- campaigns ----------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateSchedule(s: { startDate: string; sendTime: string; days: unknown }) {
  if (!DATE_RE.test(s.startDate)) throw new Error('Choose the first sending day.');
  if (!TIME_RE.test(s.sendTime)) throw new Error('Choose a sending time.');
  const days = Array.isArray(s.days) ? s.days.map((n) => Math.floor(Number(n))) : [];
  if (days.length < 1 || days.length > 120) throw new Error('Add between 1 and 120 days.');
  if (days.some((n) => !Number.isFinite(n) || n < 0 || n > 50000)) throw new Error('Each day needs a number between 0 and 50,000.');
  if (days.every((n) => n === 0)) throw new Error('Put at least one mail in the schedule.');
  return days;
}

function normalize(raw: Item): Campaign {
  const c = strip(raw) as unknown as Partial<Campaign> & Record<string, unknown>;
  return {
    senders: [], startDate: '', sendTime: '10:00', days: [], state: 'done',
    sent: 0, failed: 0, bounced: 0, complained: 0, cursor: '', sentToday: 0, todayDate: '',
    ...c,
  } as Campaign; // campaigns made before schedules existed have no state and count as finished
}

export async function countAudience(list: string) {
  const contacts = await listContacts();
  return contacts.filter((c) => c.status === 'active' && (!list || c.lists.includes(list))).length;
}

export async function createCampaign(input: {
  name: string; subject: string; body: string; list: string; senders: Sender[];
  startDate: string; sendTime: string; days: number[];
}) {
  const days = validateSchedule(input);
  const total = await countAudience(input.list);
  if (total === 0) throw new Error('No active contacts in that list');
  const campaign: Campaign = {
    id: newId(),
    name: input.name.trim().slice(0, 100),
    subject: input.subject.trim().slice(0, 200),
    body: input.body,
    list: input.list,
    senders: input.senders.length ? input.senders : [defaultSender()],
    startDate: input.startDate,
    sendTime: input.sendTime,
    days,
    state: 'draft',
    createdAt: new Date().toISOString(),
    total,
    sent: 0, failed: 0, bounced: 0, complained: 0, cursor: '', sentToday: 0, todayDate: '',
  };
  await table.put({ pk: 'CAMP', sk: campaign.id, ...campaign });
  return campaign;
}

export async function listCampaigns(): Promise<CampaignStats[]> {
  const camps = (await table.query('CAMP', { reverse: true })).map(normalize);
  return camps.map((c) => ({ ...c, pending: c.state === 'done' ? 0 : Math.max(0, c.total - c.sent - c.failed) }));
}

export async function getCampaign(id: string) {
  const c = await table.get('CAMP', id);
  return c ? normalize(c) : null;
}

export async function updateCampaign(
  id: string,
  patch: { action?: 'start' | 'pause' | 'resume'; days?: unknown; startDate?: string; sendTime?: string; name?: string; subject?: string; body?: string; senders?: Sender[] },
) {
  const c = await getCampaign(id);
  if (!c) throw new Error('Campaign not found');
  const set: Record<string, unknown> = {};

  if (patch.days !== undefined || patch.startDate !== undefined || patch.sendTime !== undefined) {
    set.days = validateSchedule({ startDate: patch.startDate ?? c.startDate, sendTime: patch.sendTime ?? c.sendTime, days: patch.days ?? c.days });
    set.startDate = patch.startDate ?? c.startDate;
    set.sendTime = patch.sendTime ?? c.sendTime;
  }
  if (c.sent + c.failed === 0) {
    if (patch.name?.trim()) set.name = patch.name.trim().slice(0, 100);
    if (patch.subject?.trim()) set.subject = patch.subject.trim().slice(0, 200);
    if (patch.body?.trim()) set.body = patch.body;
    if (patch.senders?.length) set.senders = patch.senders;
  }
  if (patch.action === 'start') {
    if (c.state !== 'draft') throw new Error('This campaign was already started.');
    set.state = 'active';
  } else if (patch.action === 'pause') {
    if (c.state !== 'active') throw new Error('Only a running campaign can be paused.');
    set.state = 'paused';
    set.pauseReason = '';
  } else if (patch.action === 'resume') {
    if (c.state !== 'paused') throw new Error('This campaign is not paused.');
    set.state = 'active';
    set.pauseReason = '';
  }
  await table.update('CAMP', id, { set });
  return getCampaign(id);
}

export async function deleteCampaign(id: string) {
  await table.remove('CAMP', id);
}

// ---------- documents (linked from mails) ----------
export interface DocFile {
  id: string;
  name: string;
  key: string;
  size: number;
  contentType: string;
  createdAt: string;
}

export async function saveDoc(d: Omit<DocFile, 'id' | 'createdAt'> & { id: string }) {
  const doc: DocFile = { ...d, createdAt: new Date().toISOString() };
  await table.put({ pk: 'DOC', sk: doc.id, ...doc });
  return doc;
}
export const getDoc = async (id: string) => {
  const d = await table.get('DOC', id);
  return d ? (strip(d) as unknown as DocFile) : null;
};
export const listDocs = async () =>
  (await table.query('DOC', { reverse: true })).map((d) => strip(d) as unknown as DocFile).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
export const deleteDocRecord = (id: string) => table.remove('DOC', id);

// ---------- inbound bookkeeping ----------
export const hasInboundKey = async (key: string) => !!(await table.get('INKEY', key));
export const markInboundKey = (key: string) => table.put({ pk: 'INKEY', sk: key });
export const getMeta = async (name: string) => (await table.get('META', name))?.value as string | undefined;
export const setMeta = (name: string, value: string) => table.put({ pk: 'META', sk: name, value });
