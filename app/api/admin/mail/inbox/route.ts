import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/portal/http';
import { listMessages } from '@/app/lib/mail/store';
import { syncInbox } from '@/app/lib/mail/inbound';

export async function GET(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  let sync: { imported: number; skipped?: string } | { error: string } | undefined;
  if (new URL(req.url).searchParams.get('sync') === '1') {
    try {
      sync = await syncInbox();
    } catch (e) {
      sync = { error: (e as Error).message };
    }
  }
  const messages = (await listMessages('in')).map(({ html: _h, text, ...m }) => ({ ...m, preview: text.slice(0, 140) }));
  return NextResponse.json({ ok: true, messages, sync });
}
