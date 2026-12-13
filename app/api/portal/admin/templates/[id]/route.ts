import { NextResponse } from 'next/server';
import { deleteTemplate } from '@/app/lib/portal/db';
import { requireAdmin } from '@/app/lib/portal/http';

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  await deleteTemplate(params.id);
  return NextResponse.json({ ok: true });
}
