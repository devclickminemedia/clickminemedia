import { NextResponse } from 'next/server';
import { getFooter, saveFooter, type FooterForm } from '@/app/lib/portal/db';
import { jsonError, requireUser } from '@/app/lib/portal/http';

const HEX = /^#[0-9a-f]{6}$/i;
const TEXT_FIELDS = ['businessName', 'tagline', 'phone', 'email', 'website', 'address'] as const;

export async function GET() {
  const { user, error } = await requireUser();
  if (error) return error;
  return NextResponse.json({ ok: true, footer: await getFooter(user.id) });
}

export async function PUT(req: Request) {
  const { user, error } = await requireUser();
  if (error) return error;
  const body = await req.json().catch(() => null);
  if (!body || (body.mode !== 'image' && body.mode !== 'form')) return jsonError('Invalid footer');

  const current = await getFooter(user.id);
  const form: FooterForm = { ...current.form };
  for (const f of TEXT_FIELDS) {
    if (typeof body.form?.[f] === 'string') form[f] = body.form[f].trim().slice(0, 90);
  }
  for (const c of ['bg', 'fg', 'accent'] as const) {
    if (typeof body.form?.[c] === 'string' && HEX.test(body.form[c])) form[c] = body.form[c];
  }
  if (body.mode === 'image' && !current.imageKey) return jsonError('Upload your footer image first');

  const footer = { ...current, mode: body.mode, form, updatedAt: new Date().toISOString() };
  await saveFooter(user.id, footer);
  return NextResponse.json({ ok: true, footer });
}
