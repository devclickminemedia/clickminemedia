import { NextResponse } from 'next/server';
import { getDoc } from '@/app/lib/mail/store';
import { getObject, signedDownloadUrl, usingS3 } from '@/app/lib/portal/storage';

export const dynamic = 'force-dynamic';

// Public link to a document that was mailed out. The link stays the same; each visit gets a
// fresh, short-lived download address.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const doc = await getDoc(params.id);
  if (!doc) return new NextResponse('This file is no longer available.', { status: 404 });
  const inline = doc.contentType === 'application/pdf' || doc.contentType.startsWith('image/');

  if (usingS3()) {
    return NextResponse.redirect(await signedDownloadUrl(doc.key, doc.name, inline), 302);
  }
  const obj = await getObject(doc.key);
  if (!obj) return new NextResponse('This file is no longer available.', { status: 404 });
  return new NextResponse(new Uint8Array(obj.body), {
    headers: {
      'Content-Type': doc.contentType,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${doc.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '')}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
