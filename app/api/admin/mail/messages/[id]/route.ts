import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { getMessage, patchMessage } from '@/app/lib/mail/store';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const msg = await getMessage(params.id);
  if (!msg) return jsonError('Not found', 404);
  if (!msg.read) await patchMessage(msg.id, { read: true });
  return NextResponse.json({ ok: true, message: { ...msg, read: true } });
}
