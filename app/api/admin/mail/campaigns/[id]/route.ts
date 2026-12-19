import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { deleteCampaign, updateCampaign } from '@/app/lib/mail/store';
import { parseSenders } from '@/app/lib/mail/senders';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  try {
    const campaign = await updateCampaign(params.id, {
      action: ['start', 'pause', 'resume'].includes(b.action) ? b.action : undefined,
      days: b.days,
      startDate: b.startDate,
      sendTime: b.sendTime,
      name: b.name,
      subject: b.subject,
      body: b.body,
      senders: typeof b.senders === 'string' ? parseSenders(b.senders) : undefined,
    });
    return NextResponse.json({ ok: true, campaign });
  } catch (e) {
    return jsonError((e as Error).message);
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  await deleteCampaign(params.id);
  return NextResponse.json({ ok: true });
}
