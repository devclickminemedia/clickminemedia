import { NextResponse } from 'next/server';
import { createUser, listUsers, toPublic } from '@/app/lib/portal/db';
import { hashPassword } from '@/app/lib/portal/auth';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';

const USERNAME_RE = /^[a-z0-9][a-z0-9._@-]{2,63}$/;

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json({ ok: true, users: (await listUsers()).map(toPublic) });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { username, name, password } = await req.json().catch(() => ({}));
  const id = String(username ?? '').trim().toLowerCase();
  if (!USERNAME_RE.test(id)) return jsonError('Login ID: 3-64 characters, letters, numbers, . _ @ - only');
  if (!String(name ?? '').trim()) return jsonError('Client name is required');
  if (typeof password !== 'string' || password.length < 8) return jsonError('Password must be at least 8 characters');
  try {
    const user = await createUser({ username: id, name: String(name).slice(0, 80), passwordHash: hashPassword(password) });
    return NextResponse.json({ ok: true, user: toPublic(user) });
  } catch (e) {
    return jsonError((e as Error).message);
  }
}
