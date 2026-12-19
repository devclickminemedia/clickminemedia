import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { createCampaign, listCampaigns } from '@/app/lib/mail/store';
import { parseSenders } from '@/app/lib/mail/senders';

export const maxDuration = 60;

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json({ ok: true, campaigns: await listCampaigns() });
}

export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  if (!String(b.name ?? '').trim() || !String(b.subject ?? '').trim() || !String(b.body ?? '').trim()) {
    return jsonError('Name, subject and message are all required');
  }
  if (String(b.body).length > 20000) return jsonError('Message is too long');
  try {
    const campaign = await createCampaign({
      name: String(b.name),
      subject: String(b.subject),
      body: String(b.body),
      list: String(b.list ?? ''),
      senders: parseSenders(String(b.senders ?? '')),
      startDate: String(b.startDate ?? ''),
      sendTime: String(b.sendTime ?? ''),
      days: b.days,
    });
    return NextResponse.json({ ok: true, campaign });
  } catch (e) {
    return jsonError((e as Error).message);
  }
}
