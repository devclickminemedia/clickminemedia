import { NextResponse } from 'next/server';
import MessageValidator from 'sns-validator';
import { applySesEvent, setContactStatus, type MessageStatus } from '@/app/lib/mail/store';

// Amazon SNS posts SES events here (delivery, bounce, complaint, open, click).
// Every request is verified against Amazon's signature before anything is trusted.

const validator = new MessageValidator();

function verify(body: Record<string, unknown>) {
  return new Promise<boolean>((resolve) => {
    validator.validate(body as never, (err) => resolve(!err));
  });
}

const EVENT_TO_STATUS: Record<string, MessageStatus> = {
  Send: 'sent',
  Delivery: 'delivered',
  Open: 'opened',
  Click: 'clicked',
  Bounce: 'bounced',
  Complaint: 'complained',
  Reject: 'failed',
  RenderingFailure: 'failed',
};

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ ok: false }, { status: 400 });
  if (!(await verify(body))) return NextResponse.json({ ok: false, error: 'bad signature' }, { status: 403 });

  const expectedTopic = process.env.MAIL_SNS_TOPIC_ARN;
  if (!expectedTopic || body.TopicArn !== expectedTopic) {
    return NextResponse.json({ ok: false, error: 'unexpected topic' }, { status: 403 });
  }

  if (body.Type === 'SubscriptionConfirmation') {
    const url = String(body.SubscribeURL ?? '');
    if (/^https:\/\/sns\.[a-z0-9-]+\.amazonaws\.com\//.test(url)) await fetch(url);
    return NextResponse.json({ ok: true });
  }

  if (body.Type === 'Notification') {
    const event = JSON.parse(String(body.Message ?? '{}'));
    if (event.eventType === 'Send') return NextResponse.json({ ok: true }); // already recorded as "sent" when the mail left
    const status = EVENT_TO_STATUS[event.eventType];
    const sesId = event.mail?.messageId as string | undefined;
    if (status && sesId) {
      await applySesEvent(sesId, status, event.bounce ? { error: event.bounce.bounceType } : undefined);
    }
    // Stop mailing addresses that bounce hard or complain.
    if (event.eventType === 'Bounce' && event.bounce?.bounceType === 'Permanent') {
      for (const r of event.bounce.bouncedRecipients ?? []) await setContactStatus(r.emailAddress, 'bounced');
    }
    if (event.eventType === 'Complaint') {
      for (const r of event.complaint?.complainedRecipients ?? []) await setContactStatus(r.emailAddress, 'complained');
    }
  }
  return NextResponse.json({ ok: true });
}
