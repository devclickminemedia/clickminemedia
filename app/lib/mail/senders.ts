// "From" identities for campaigns. Every address is on the verified domain, so SES accepts
// any local part (roshni@, amit@ ...) and replies to them land in the catch-all inbox.

export interface Sender {
  local: string;
  name: string;
}

export function mailDomain() {
  const from = process.env.MAIL_FROM || '';
  const at = from.lastIndexOf('@');
  return at > 0 ? from.slice(at + 1).toLowerCase() : 'clickminemedia.com';
}

export const senderAddress = (s: Sender) => `${s.local}@${mailDomain()}`;

const LOCAL_RE = /^[a-z0-9][a-z0-9._-]{0,40}$/;
const clean = (s: string) => s.replace(/[\r\n"<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

// One sender per line: "roshni, Roshni Sharma" (or just "roshni").
export function parseSenders(text: string): Sender[] {
  const out: Sender[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [addr, ...rest] = line.split(/[,;\t]/);
    let local = addr.trim().toLowerCase();
    if (local.includes('@')) {
      const [l, domain] = local.split('@');
      if (domain !== mailDomain()) throw new Error(`“${addr.trim()}” is not on ${mailDomain()}. Write only the part before the @.`);
      local = l;
    }
    if (!LOCAL_RE.test(local)) throw new Error(`“${addr.trim()}” is not a valid sender name (letters, numbers, dot, dash only).`);
    const name = clean(rest.join(' ')) || local.charAt(0).toUpperCase() + local.slice(1);
    if (!out.some((s) => s.local === local)) out.push({ local, name });
  }
  if (out.length > 30) throw new Error('Use at most 30 sender names.');
  return out;
}

export function defaultSender(): Sender {
  const from = process.env.MAIL_FROM || 'hello@clickminemedia.com';
  return { local: from.split('@')[0] || 'hello', name: process.env.MAIL_FROM_NAME || 'Click Mine Media' };
}
