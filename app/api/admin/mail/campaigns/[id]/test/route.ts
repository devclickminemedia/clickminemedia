import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { EMAIL_RE, getCampaign, saveMessage } from '@/app/lib/mail/store';
import { buildCampaignText } from '@/app/lib/mail/render';
import { sendEmail } from '@/app/lib/mail/send';
import { senderAddress } from '@/app/lib/mail/senders';
import { rateLimit } from '@/app/lib/rateLimit';

// Sends one copy of the campaign to the address you give, exactly as a contact would get it.
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (!rateLimit('mail-test', 30, 60 * 60 * 1000).ok) return jsonError('Too many test mails. Try again later.', 429);
  const { to } = await req.json().catch(() => ({}));
  const addr = String(to ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(addr)) return jsonError('Enter a valid email address');
  const c = await getCampaign(params.id);
  if (!c) return jsonError('Campaign not found', 404);
  const sender = c.senders[0];
  const built = buildCampaignText(c.body, 'Test', addr);
  const subject = `[TEST] ${c.subject.replace(/\{\{\s*name\s*\}\}/gi, 'Test')}`;
  try {
    const sesMessageId = await sendEmail({ to: addr, subject, text: built.text, unsubscribeUrl: built.oneClick, from: sender });
    await saveMessage({ direction: 'out', from: `${sender.name} <${senderAddress(sender)}>`, to: [addr], subject, text: built.text, status: 'sent', sesMessageId });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(`Could not send: ${(e as Error).message}`, 502);
  }
}
