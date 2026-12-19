import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { deleteDocRecord, getDoc, listDocs, newId, saveDoc } from '@/app/lib/mail/store';
import { publicUrl } from '@/app/lib/mail/render';
import { deleteObject, putObject } from '@/app/lib/portal/storage';

export const maxDuration = 60;

// Documents are uploaded here and mailed as a link (https://site/d/<id>), never as an attachment.
const MAX_BYTES = 4 * 1024 * 1024; // the hosting platform caps a request body at about 4.5 MB
const ALLOWED = new Set(['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'txt', 'zip']);

const withUrl = <T extends { id: string }>(d: T) => ({ ...d, url: `${publicUrl()}/d/${d.id}` });

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json({ ok: true, docs: (await listDocs()).map(withUrl) });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') return jsonError('Choose a file first');
  if (file.size > MAX_BYTES) return jsonError('That file is over 4 MB. Compress it, or share a Google Drive link in the message instead.');
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  if (!ALLOWED.has(ext)) return jsonError('Allowed: PDF, images, Word, Excel, PowerPoint, CSV, text, ZIP');

  const id = newId();
  const safe = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(-80) || `file.${ext}`;
  const key = `mail-docs/${id}/${safe}`;
  const contentType = file.type || 'application/octet-stream';
  try {
    await putObject(key, Buffer.from(await file.arrayBuffer()), contentType);
  } catch (e) {
    return jsonError(`Could not store the file: ${(e as Error).message}`, 500);
  }
  const doc = await saveDoc({ id, name: file.name.slice(0, 120), key, size: file.size, contentType });
  return NextResponse.json({ ok: true, doc: withUrl(doc) });
}

export async function DELETE(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const doc = await getDoc(new URL(req.url).searchParams.get('id') ?? '');
  if (!doc) return jsonError('Not found', 404);
  await deleteObject(doc.key).catch(() => {});
  await deleteDocRecord(doc.id);
  return NextResponse.json({ ok: true });
}
