import { table, type Item } from './table';
import { getCampaign, listCampaigns, saveMessage, type Campaign, type Contact } from './store';
import { sendEmail } from './send';
import { buildCampaignText } from './render';
import { senderAddress } from './senders';
import { dayDiff, istNow, sleep } from './util';

// The background sender. Every minute (see the EventBridge setup) this runs once and, for every
// campaign that is "active", sends the mails that the schedule allows for today, at a steady
// pace. It walks the contact list in email order and remembers where it stopped (the cursor),
// so it can stop and carry on at any time, and a person is never mailed twice by one campaign.

const RATE = 12; // mails per second; the SES account limit is 14
const LOCK_MS = 90_000;
const FATAL = new Set(['SendingPausedException', 'AccountSuspendedException', 'NotFoundException', 'MailFromDomainNotVerifiedException', 'AccessDeniedException', 'UnrecognizedClientException']);

export interface RunResult {
  id: string;
  name: string;
  sent: number;
  failed: number;
  note: string;
}

// Stop a campaign that is hurting the sending reputation. AWS reviews accounts above 5% bounces / 0.1% complaints.
function healthProblem(c: Campaign) {
  if (c.sent >= 100 && c.bounced / c.sent > 0.04) return `Paused automatically: ${c.bounced} of ${c.sent} mails bounced. Clean the list before sending more.`;
  if (c.sent >= 100 && c.complained >= 3 && c.complained / c.sent > 0.001) return `Paused automatically: ${c.complained} people marked these mails as spam.`;
  return '';
}

export async function runMailQueue(opts: { budgetMs?: number } = {}): Promise<{ skipped?: string; results: RunResult[] }> {
  if (!(await table.lock('mail-runner', LOCK_MS))) return { skipped: 'already running', results: [] };
  const deadline = Date.now() + (opts.budgetMs ?? 45_000);
  const results: RunResult[] = [];
  try {
    const active = (await listCampaigns()).filter((c) => c.state === 'active').sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    for (const c of active) {
      if (Date.now() > deadline - 3000) break;
      results.push(await runCampaign(c.id, deadline));
    }
  } finally {
    await table.unlock('mail-runner');
  }
  return { results };
}

type SendOutcome = { status: 'sent' } | { status: 'failed'; error: string; name: string } | { status: 'throttled' };

async function sendOne(c: Campaign, contact: Contact, seq: number): Promise<SendOutcome> {
  const sender = c.senders[seq % c.senders.length];
  const built = buildCampaignText(c.body, contact.name, contact.email);
  const subject = c.subject.replace(/\{\{\s*name\s*\}\}/gi, contact.name.split(/\s+/)[0] || 'there');
  const from = `${sender.name} <${senderAddress(sender)}>`;
  try {
    const sesMessageId = await sendEmail({ to: contact.email, subject, text: built.text, unsubscribeUrl: built.oneClick, tag: c.id, from: sender });
    await saveMessage({ direction: 'out', from, to: [contact.email], subject, text: built.text, status: 'sent', sesMessageId, campaignId: c.id });
    return { status: 'sent' };
  } catch (e) {
    const name = (e as { name?: string }).name ?? '';
    if (/TooManyRequests|Throttl|LimitExceeded/i.test(name)) return { status: 'throttled' };
    const error = (e as Error).message.slice(0, 200);
    await saveMessage({ direction: 'out', from, to: [contact.email], subject, text: '', status: 'failed', error, campaignId: c.id }).catch(() => {});
    return { status: 'failed', error, name };
  }
}

async function runCampaign(id: string, deadline: number): Promise<RunResult> {
  const c = await getCampaign(id);
  const done = (note: string, sent = 0, failed = 0): RunResult => ({ id, name: c?.name ?? id, sent, failed, note });
  if (!c || c.state !== 'active') return done('not active');

  const now = istNow();
  const dayIndex = dayDiff(c.startDate, now.date);
  if (dayIndex < 0) return done(`starts on ${c.startDate}`);
  if (now.time < c.sendTime) return done(`waiting for ${c.sendTime}`);
  if (dayIndex >= c.days.length) return done('schedule ended; add more days');

  const problem = healthProblem(c);
  if (problem) {
    await table.update('CAMP', id, { set: { state: 'paused', pauseReason: problem } });
    return done(problem);
  }

  let todaySent = c.todayDate === now.date ? c.sentToday : 0;
  let allowance = c.days[dayIndex] - todaySent;
  if (allowance <= 0) return done("today's number is already sent");

  // Eligible contacts, in email order, starting after the cursor.
  let pageCursor = c.cursor;
  let buffer: Item[] = [];
  let exhausted = false;
  let pushedBack: { contact: Contact; sk: string } | null = null;
  const next = async (): Promise<{ contact: Contact; sk: string } | null> => {
    if (pushedBack) {
      const p = pushedBack;
      pushedBack = null;
      return p;
    }
    for (;;) {
      if (buffer.length === 0) {
        if (exhausted) return null;
        const rows = await table.query('CONTACT', { after: pageCursor, limit: 200 });
        if (rows.length === 0) {
          exhausted = true;
          return null;
        }
        pageCursor = rows[rows.length - 1].sk;
        buffer = rows;
      }
      const row = buffer.shift()!;
      const contact = row as unknown as Contact;
      if (contact.createdAt > c.createdAt) continue; // added after this campaign was made
      if (c.list && !(contact.lists ?? []).includes(c.list)) continue;
      if (contact.status !== 'active') continue;
      return { contact, sk: row.sk };
    }
  };

  let cursor = c.cursor;
  let sent = 0;
  let failed = 0;
  let stopNote = '';
  let seq = c.sent + c.failed;
  let sinceCheck = 0;

  while (allowance > 0 && Date.now() < deadline && !stopNote) {
    const group: { contact: Contact; sk: string }[] = [];
    while (group.length < Math.min(RATE, allowance)) {
      const n = await next();
      if (!n) break;
      group.push(n);
    }
    if (group.length === 0) break;

    const t0 = Date.now();
    let outcomes = await Promise.all(group.map((g, i) => sendOne(c, g.contact, seq + i)));
    for (let attempt = 0; attempt < 3 && outcomes.some((o) => o.status === 'throttled'); attempt++) {
      await sleep(1200);
      const retried = await Promise.all(group.map((g, i) => (outcomes[i].status === 'throttled' ? sendOne(c, g.contact, seq + i) : Promise.resolve(outcomes[i]))));
      outcomes = retried;
    }

    // Cursor: past every contact handled, or just before the first one still throttled.
    const firstStuck = outcomes.findIndex((o) => o.status === 'throttled');
    const handled = firstStuck === -1 ? group : group.slice(0, firstStuck);
    if (handled.length) cursor = handled[handled.length - 1].sk;
    let okCount = 0;
    let badCount = 0;
    for (const o of outcomes) {
      if (o.status === 'sent') okCount++;
      else if (o.status === 'failed') badCount++;
    }
    sent += okCount;
    failed += badCount;
    seq += group.length;
    allowance -= okCount + badCount;
    todaySent += okCount + badCount;
    await table.update('CAMP', id, { set: { cursor, sentToday: todaySent, todayDate: now.date }, add: { sent: okCount, failed: badCount } });

    if (firstStuck !== -1) stopNote = 'AWS is limiting the sending speed; will continue in a minute';
    const fatal = outcomes.find((o): o is Extract<SendOutcome, { status: 'failed' }> => o.status === 'failed' && FATAL.has(o.name));
    if (fatal) stopNote = `Paused: ${fatal.error}`;
    else if (okCount === 0 && badCount === group.length && sent === 0 && failed >= 10) stopNote = `Paused: nothing could be sent (${(outcomes.find((o) => o.status === 'failed') as { error: string }).error})`;
    if (stopNote.startsWith('Paused')) {
      await table.update('CAMP', id, { set: { state: 'paused', pauseReason: stopNote } });
      return done(stopNote, sent, failed);
    }

    sinceCheck += group.length;
    if (sinceCheck >= 50) {
      sinceCheck = 0;
      const fresh = await getCampaign(id);
      if (!fresh || fresh.state !== 'active') return done('stopped from the dashboard', sent, failed);
      const p = healthProblem(fresh);
      if (p) {
        await table.update('CAMP', id, { set: { state: 'paused', pauseReason: p } });
        return done(p, sent, failed);
      }
    }
    const wait = 1000 - (Date.now() - t0);
    if (wait > 0 && allowance > 0) await sleep(wait);
  }

  // Finished the whole list? Peek once so the campaign closes today instead of tomorrow.
  if (!stopNote) {
    const peek = await next();
    if (peek) pushedBack = peek;
    else {
      await table.update('CAMP', id, { set: { state: 'done' } });
      return done('finished', sent, failed);
    }
  }
  return done(stopNote || (allowance <= 0 ? "today's number is sent" : 'continuing next minute'), sent, failed);
}
