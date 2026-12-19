import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { waitUntil } from '@vercel/functions';
import { runMailQueue } from '@/app/lib/mail/runner';

export const maxDuration = 60;

// Called every minute by AWS EventBridge. It answers at once (EventBridge only waits 5 seconds)
// and keeps sending in the background. Protected by a shared secret header.
function authorised(req: Request) {
  const secret = process.env.MAIL_CRON_SECRET;
  if (!secret || secret.length < 20) return false;
  const given = req.headers.get('x-cron-secret') ?? '';
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(req: Request) {
  if (!process.env.MAIL_CRON_SECRET) return NextResponse.json({ ok: false, error: 'not configured' }, { status: 503 });
  if (!authorised(req)) return NextResponse.json({ ok: false }, { status: 401 });
  waitUntil(runMailQueue().catch((e) => console.error('mail runner failed', e)));
  return NextResponse.json({ ok: true }, { status: 202 });
}

export const POST = handle;
export const GET = handle;
