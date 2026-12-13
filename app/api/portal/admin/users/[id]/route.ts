import { NextResponse } from 'next/server';
import { deleteUser, toPublic, updateUser } from '@/app/lib/portal/db';
import { hashPassword } from '@/app/lib/portal/auth';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const patch: { active?: boolean; passwordHash?: string; name?: string } = {};
  if (typeof body.active === 'boolean') patch.active = body.active;
  if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 80);
  if (body.password !== undefined) {
    if (typeof body.password !== 'string' || body.password.length < 8) return jsonError('Password must be at least 8 characters');
    patch.passwordHash = hashPassword(body.password);
  }
  try {
    return NextResponse.json({ ok: true, user: toPublic(await updateUser(params.id, patch)) });
  } catch (e) {
    return jsonError((e as Error).message, 404);
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  await deleteUser(params.id);
  return NextResponse.json({ ok: true });
}
