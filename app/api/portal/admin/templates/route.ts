import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { addTemplate, listCategories, listTemplates } from '@/app/lib/portal/db';
import { putObject } from '@/app/lib/portal/storage';
import { jsonError, readImageField, requireAdmin } from '@/app/lib/portal/http';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json({ ok: true, templates: await listTemplates() });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const form = await req.formData().catch(() => null);
  if (!form) return jsonError('Upload could not be read. Is the file under 4 MB?');
  const title = String(form.get('title') ?? '').trim();
  const category = String(form.get('category') ?? '').trim();
  if (!title) return jsonError('Title is required');
  if (!(await listCategories()).includes(category)) return jsonError('Pick a valid category');

  const img = await readImageField(form, 'file');
  if ('error' in img) return jsonError(img.error!);

  const id = randomUUID();
  const imageKey = `templates/${id}.${img.ext}`;
  await putObject(imageKey, img.buf, img.contentType);
  const template = await addTemplate({ id, title: title.slice(0, 120), category, imageKey, contentType: img.contentType });
  return NextResponse.json({ ok: true, template });
}
