import { NextResponse } from 'next/server';
import { getAdminSession, getUserSession } from './auth';

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // Vercel functions accept ~4.5 MB request bodies

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function requireAdmin() {
  return (await getAdminSession()) ? null : jsonError('Not signed in as admin', 401);
}

export async function requireUser() {
  const user = await getUserSession();
  return user ? { user, error: null } : { user: null, error: jsonError('Please sign in again', 401) };
}

// Trust the file's own bytes, not its name or the browser's MIME type.
export function sniffImage(buf: Buffer): { contentType: string; ext: string } | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { contentType: 'image/png', ext: 'png' };
  }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    return { contentType: 'image/webp', ext: 'webp' };
  }
  return null;
}

export async function readImageField(form: FormData, field: string) {
  const file = form.get(field);
  if (!(file instanceof File) || file.size === 0) return { error: 'Please choose an image file' } as const;
  if (file.size > MAX_UPLOAD_BYTES) return { error: 'Image must be under 4 MB' } as const;
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(buf);
  if (!kind) return { error: 'Only PNG, JPG or WebP images are allowed' } as const;
  return { buf, ...kind } as const;
}

export function imageResponse(body: Buffer, contentType: string) {
  return new NextResponse(new Uint8Array(body), {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function clientIp(req: Request) {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
}
