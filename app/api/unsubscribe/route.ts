import { NextResponse } from 'next/server';
import { verifySignedValue } from '@/app/lib/portal/auth';
import { setContactStatus } from '@/app/lib/mail/store';

// Works for the unsubscribe page button and for one-click unsubscribe from Gmail/Outlook.
export async function POST(req: Request) {
  const url = new URL(req.url);
  const email = (url.searchParams.get('e') ?? '').toLowerCase();
  const token = url.searchParams.get('t') ?? '';
  if (!email || !token || !verifySignedValue(`unsub:${email}`, token)) {
    return NextResponse.json({ ok: false, error: 'This link is not valid.' }, { status: 400 });
  }
  await setContactStatus(email, 'unsubscribed');
  return NextResponse.json({ ok: true });
}
