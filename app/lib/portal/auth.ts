import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { findUserById, type PortalUser } from './db';

// Signed session cookie: base64url(payload) + "." + HMAC-SHA256(payload).
// Unlike a plain "authenticated" flag, it cannot be forged without PORTAL_SESSION_SECRET.

export const SESSION_COOKIE = 'cmm_portal_session';
const SESSION_DAYS = 7;

type Role = 'admin' | 'user';
interface SessionPayload {
  role: Role;
  sub: string; // 'admin' or the user id
  exp: number; // unix seconds
}

function secret() {
  const s = process.env.PORTAL_SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV !== 'production') return 'dev-only-insecure-portal-secret-change-me-0000';
  throw new Error('PORTAL_SESSION_SECRET must be set (32+ characters) in production');
}

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sign = (data: string) => createHmac('sha256', secret()).update(data).digest('base64url');

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function createSessionToken(role: Role, sub: string) {
  const payload: SessionPayload = { role, sub, exp: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 };
  const data = b64(JSON.stringify(payload));
  return `${data}.${sign(data)}`;
}

function readToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const [data, sig] = token.split('.');
  if (!data || !sig || !safeEqual(sig, sign(data))) return null;
  try {
    const p = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as SessionPayload;
    if (p.exp < Date.now() / 1000) return null;
    return p;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_DAYS * 86400,
};

// ---------- passwords ----------
export function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string) {
  const [algo, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

export function checkAdminCredentials(email: string, password: string) {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) return false; // no built-in default password
  const okEmail = safeEqual(email.trim().toLowerCase(), ADMIN_EMAIL.trim().toLowerCase());
  const okPass = safeEqual(password, ADMIN_PASSWORD);
  return okEmail && okPass;
}

// Signed value for links that must not be forgeable (e.g. unsubscribe links).
export const signValue = (value: string) => sign(`v:${value}`);
export const verifySignedValue = (value: string, sig: string) => safeEqual(sig, signValue(value));

// ---------- session lookups ----------
export async function getAdminSession() {
  const p = readToken(cookies().get(SESSION_COOKIE)?.value);
  return p?.role === 'admin' ? p : null;
}

// Re-reads the user on every request so a disabled or deleted account is locked out at once.
export async function getUserSession(): Promise<PortalUser | null> {
  const p = readToken(cookies().get(SESSION_COOKIE)?.value);
  if (p?.role !== 'user') return null;
  const user = await findUserById(p.sub);
  return user && user.active ? user : null;
}
