import { NextResponse } from 'next/server';
import { checkAdminCredentials, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from '@/app/lib/portal/auth';
import { clientIp, jsonError } from '@/app/lib/portal/http';
import { rateLimit } from '@/app/lib/rateLimit';

export async function POST(req: Request) {
  const rl = rateLimit(`admin-login:${clientIp(req)}`, 8, 15 * 60 * 1000);
  if (!rl.ok) return jsonError(`Too many attempts. Try again in ${Math.ceil(rl.retryAfter / 60)} min.`, 429);

  const { email, password } = await req.json().catch(() => ({}));
  if (typeof email !== 'string' || typeof password !== 'string') return jsonError('Email and password are required');
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
    return jsonError('Admin login is not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD.', 500);
  }
  if (!checkAdminCredentials(email, password)) return jsonError('Wrong email or password', 401);

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createSessionToken('admin', 'admin'), sessionCookieOptions);
  return res;
}
