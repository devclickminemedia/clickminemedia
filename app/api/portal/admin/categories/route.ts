import { NextResponse } from 'next/server';
import { addCategory, removeCategory } from '@/app/lib/portal/db';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { name } = await req.json().catch(() => ({}));
  try {
    return NextResponse.json({ ok: true, categories: await addCategory(String(name ?? '').slice(0, 40)) });
  } catch (e) {
    return jsonError((e as Error).message);
  }
}

export async function DELETE(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const name = new URL(req.url).searchParams.get('name') ?? '';
  try {
    return NextResponse.json({ ok: true, categories: await removeCategory(name) });
  } catch (e) {
    return jsonError((e as Error).message);
  }
}
