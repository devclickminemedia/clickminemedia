import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { EMAIL_RE, getContact, getMessage, saveMessage } from '@/app/lib/mail/store';
import { textToHtml } from '@/app/lib/mail/render';
import { fromAddress, sendEmail } from '@/app/lib/mail/send';
import { rateLimit } from '@/app/lib/rateLimit';

// One-to-one email from the dashboard (also used for replies from the inbox).
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (!rateLimit('mail-send', 60, 60 * 60 * 1000).ok) return jsonError('Sending too fast. Try again in a few minutes.', 429);

  const { to, subject, body, replyToId } = await req.json().catch(() => ({}));
  const addr = String(to ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(addr)) return jsonError('Enter a valid email address');
  if (!String(subject ?? '').trim()) return jsonError('Subject is required');
  if (!String(body ?? '').trim()) return jsonError('Write a message first');
  if (String(body).length > 20000) return jsonError('Message is too long');

  const contact = await getContact(addr);
  if (contact && contact.status !== 'active' && contact.status !== 'unsubscribed') {
    return jsonError(`This address ${contact.status === 'bounced' ? 'bounced earlier' : 'reported spam'}. Sending is blocked.`);
  }

  const replyTo = replyToId ? await getMessage(String(replyToId)) : null;
  const text = String(body);
  const html = textToHtml(text);
  const subj = String(subject).trim().slice(0, 200);
  try {
    const sesMessageId = await sendEmail({ to: addr, subject: subj, text, html, inReplyTo: replyTo?.inReplyTo });
    const log = await saveMessage({ direction: 'out', from: fromAddress(), to: [addr], subject: subj, text, html, status: 'sent', sesMessageId });
    return NextResponse.json({ ok: true, message: log });
  } catch (e) {
    await saveMessage({ direction: 'out', from: process.env.MAIL_FROM ?? '', to: [addr], subject: subj, text, status: 'failed', error: (e as Error).message });
    return jsonError(`Could not send: ${(e as Error).message}`, 502);
  }
}
