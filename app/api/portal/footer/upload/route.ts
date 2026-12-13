import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { getFooter, saveFooter } from '@/app/lib/portal/db';
import { deleteObject, putObject } from '@/app/lib/portal/storage';
import { jsonError, readImageField, requireUser } from '@/app/lib/portal/http';

// kind=image -> the full ready-made footer strip; kind=logo -> logo for the auto-built footer.
export async function POST(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const form = await req.formData().catch(() => null);
  if (!form) return jsonError('Upload could not be read. Is the file under 4 MB?');
  const kind = form.get('kind');
  if (kind !== 'image' && kind !== 'logo') return jsonError('Invalid upload type');

  const img = await readImageField(form, 'file');
  if ('error' in img) return jsonError(img.error!);

  const key = `footers/${user.id}/${kind}-${randomBytes(6).toString('hex')}.${img.ext}`;
  await putObject(key, img.buf, img.contentType);

  const footer = await getFooter(user.id);
  const old = kind === 'image' ? footer.imageKey : footer.form.logoKey;
  if (kind === 'image') {
    footer.imageKey = key;
    footer.mode = 'image';
  } else {
    footer.form = { ...footer.form, logoKey: key };
  }
  footer.updatedAt = new Date().toISOString();
  await saveFooter(user.id, footer);
  if (old) await deleteObject(old);
  return NextResponse.json({ ok: true, footer });
}

export async function DELETE(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const kind = new URL(req.url).searchParams.get('kind');
  const footer = await getFooter(user.id);
  if (kind === 'logo' && footer.form.logoKey) {
    await deleteObject(footer.form.logoKey);
    footer.form = { ...footer.form, logoKey: null };
  } else if (kind === 'image' && footer.imageKey) {
    await deleteObject(footer.imageKey);
    footer.imageKey = null;
    footer.mode = 'form';
  } else {
    return jsonError('Nothing to remove');
  }
  footer.updatedAt = new Date().toISOString();
  await saveFooter(user.id, footer);
  return NextResponse.json({ ok: true, footer });
}
