import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { createCampaign, listCampaigns } from '@/app/lib/mail/store';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json({ ok: true, campaigns: await listCampaigns() });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { name, subject, body, list } = await req.json().catch(() => ({}));
  if (!String(name ?? '').trim() || !String(subject ?? '').trim() || !String(body ?? '').trim()) {
    return jsonError('Name, subject and message are all required');
  }
  if (String(body).length > 20000) return jsonError('Message is too long');
  try {
    const campaign = await createCampaign({ name: String(name), subject: String(subject), body: String(body), list: String(list ?? '') });
    return NextResponse.json({ ok: true, campaign });
  } catch (e) {
    return jsonError((e as Error).message);
  }
}
