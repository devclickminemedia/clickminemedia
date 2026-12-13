import { NextResponse } from 'next/server';
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions, verifyPassword } from '@/app/lib/portal/auth';
import { findUserByUsername } from '@/app/lib/portal/db';
import { clientIp, jsonError } from '@/app/lib/portal/http';
import { rateLimit } from '@/app/lib/rateLimit';

export async function POST(req: Request) {
  const rl = rateLimit(`user-login:${clientIp(req)}`, 10, 15 * 60 * 1000);
  if (!rl.ok) return jsonError(`Too many attempts. Try again in ${Math.ceil(rl.retryAfter / 60)} min.`, 429);

  const { username, password } = await req.json().catch(() => ({}));
  if (typeof username !== 'string' || typeof password !== 'string') return jsonError('Login ID and password are required');

  const user = await findUserByUsername(username);
  if (!user || !verifyPassword(password, user.passwordHash)) return jsonError('Wrong login ID or password', 401);
  if (!user.active) return jsonError('This account is paused. Please contact Click Mine Media.', 403);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createSessionToken('user', user.id), sessionCookieOptions);
  return res;
}
