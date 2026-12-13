import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { applySesEvent, saveMessage, type MessageStatus } from '@/app/lib/mail/store';
import { mailMode } from '@/app/lib/mail/table';

// Local testing only: fake an incoming email or a delivery/open/bounce event.
// Disabled whenever real SES is in use.
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  if (mailMode() !== 'local') return jsonError('Only available in local mode', 403);
  const body = await req.json().catch(() => ({}));

  if (body.action === 'inbound') {
    const m = await saveMessage({
      direction: 'in',
      from: String(body.from || 'client@example.com'),
      to: [process.env.MAIL_FROM || 'hello@clickminemedia.com'],
      subject: String(body.subject || 'Test inbound email'),
      text: String(body.text || 'Hello, this is a test inbound email.'),
      status: 'received',
      inReplyTo: `<test-${Date.now()}@example.com>`,
    });
    return NextResponse.json({ ok: true, message: m });
  }
  if (body.action === 'event') {
    const r = await applySesEvent(String(body.sesMessageId), String(body.event) as MessageStatus);
    return NextResponse.json({ ok: !!r });
  }
  return jsonError('Unknown action');
}
