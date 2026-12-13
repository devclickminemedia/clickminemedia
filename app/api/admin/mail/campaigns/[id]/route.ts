import { NextResponse } from 'next/server';
import { requireAdmin } from '@/app/lib/portal/http';
import { deleteCampaign } from '@/app/lib/mail/store';

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  await deleteCampaign(params.id);
  return NextResponse.json({ ok: true });
}
