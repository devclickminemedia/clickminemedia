import { randomBytes } from 'crypto';
import { table, type Item } from './table';

// Domain records for the mailing system, all kept in the one key-value table.
//   MSG            / <iso>#<id>        every email in or out (the inbox and the sent log)
//   MID#<id>       / -                 pointer: message id  -> MSG sort key
//   SES#<sesId>    / -                 pointer: SES message id -> message id
//   CONTACT        / <email>           address book
//   CAMP           / <id>              bulk campaign
//   CAMPR#<id>     / <email>           one row per recipient of a campaign
//   INKEY          / <s3 key>          inbound S3 objects already imported
//   META           / <name>            small bookkeeping values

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

export interface Campaign {
  id: string;
  name: string;
  subject: string;
  body: string;
  list: string; // '' = every active contact
  createdAt: string;
  total: number;
}

export interface CampaignStats extends Campaign {
  pending: number;
  sent: number;
  failed: number;
}

export const newId = () => Date.now().toString(36) + randomBytes(4).toString('hex');
const strip = <T extends Item>(i: T) => {
  const { pk: _pk, sk: _sk, ...rest } = i;
  return rest;
};

// ---------- messages ----------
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
  await table.put({ pk: 'MSG', sk, ...msg });
  await table.put({ pk: `MID#${msg.id}`, sk: '-', msgSk: sk });
  if (msg.sesMessageId) await table.put({ pk: `SES#${msg.sesMessageId}`, sk: '-', id: msg.id });
  return msg;
}

async function loadRaw(id: string) {
  const ptr = await table.get(`MID#${id}`, '-');
  if (!ptr) return null;
  return table.get('MSG', ptr.msgSk as string);
}

export async function getMessage(id: string) {
  const raw = await loadRaw(id);
  return raw ? (strip(raw) as unknown as Message) : null;
}

export async function listMessages(direction: Direction, limit = 100) {
  const all = await table.query('MSG', { reverse: true, limit: 600 });
  return all.filter((m) => m.direction === direction).slice(0, limit).map((m) => strip(m) as unknown as Message);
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
  return patchMessage(msg.id, next);
}

// ---------- contacts ----------
export const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;

export async function listContacts() {
  return (await table.query('CONTACT')).map((c) => strip(c) as unknown as Contact);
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
export async function createCampaign(input: { name: string; subject: string; body: string; list: string }) {
  const contacts = (await listContacts()).filter(
    (c) => c.status === 'active' && (!input.list || c.lists.includes(input.list)),
  );
  if (contacts.length === 0) throw new Error('No active contacts in that list');
  const campaign: Campaign = {
    id: newId(),
    name: input.name.trim().slice(0, 100),
    subject: input.subject.trim().slice(0, 200),
    body: input.body,
    list: input.list,
    createdAt: new Date().toISOString(),
    total: contacts.length,
  };
  await table.put({ pk: 'CAMP', sk: campaign.id, ...campaign });
  for (const c of contacts) {
    await table.put({ pk: `CAMPR#${campaign.id}`, sk: c.email, email: c.email, name: c.name, status: 'pending' });
  }
  return campaign;
}

export async function listCampaigns(): Promise<CampaignStats[]> {
  const camps = (await table.query('CAMP', { reverse: true })).map((c) => strip(c) as unknown as Campaign);
  const out: CampaignStats[] = [];
  for (const c of camps) {
    const rows = await table.query(`CAMPR#${c.id}`);
    out.push({
      ...c,
      pending: rows.filter((r) => r.status === 'pending').length,
      sent: rows.filter((r) => r.status === 'sent').length,
      failed: rows.filter((r) => r.status === 'failed').length,
    });
  }
  return out;
}

export async function getCampaign(id: string) {
  const c = await table.get('CAMP', id);
  return c ? (strip(c) as unknown as Campaign) : null;
}

export async function pendingRecipients(campaignId: string, limit: number) {
  const rows = await table.query(`CAMPR#${campaignId}`);
  return rows.filter((r) => r.status === 'pending').slice(0, limit) as (Item & { email: string; name: string })[];
}

export async function markRecipient(campaignId: string, email: string, patch: { status: 'sent' | 'failed'; msgId?: string; error?: string }) {
  const row = await table.get(`CAMPR#${campaignId}`, email);
  if (row) await table.put({ ...row, ...patch });
}

export async function deleteCampaign(id: string) {
  for (const r of await table.query(`CAMPR#${id}`)) await table.remove(`CAMPR#${id}`, r.sk);
  await table.remove('CAMP', id);
}

// ---------- inbound bookkeeping ----------
export const hasInboundKey = async (key: string) => !!(await table.get('INKEY', key));
export const markInboundKey = (key: string) => table.put({ pk: 'INKEY', sk: key });
export const getMeta = async (name: string) => (await table.get('META', name))?.value as string | undefined;
export const setMeta = (name: string, value: string) => table.put({ pk: 'META', sk: name, value });
