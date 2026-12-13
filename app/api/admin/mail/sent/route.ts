import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/portal/http';
import { listMessages } from '@/app/lib/mail/store';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const messages = (await listMessages('out', 200)).map(({ html: _h, text: _t, ...m }) => m);
  return NextResponse.json({ ok: true, messages });
}
