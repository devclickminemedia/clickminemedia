import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { getCampaign, getContact, markRecipient, pendingRecipients, saveMessage } from '@/app/lib/mail/store';
import { buildCampaignContent } from '@/app/lib/mail/render';
import { fromAddress, sendEmail } from '@/app/lib/mail/send';

export const maxDuration = 60;

const BATCH = 10;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Sends the next few pending recipients. The dashboard calls this repeatedly until
// nothing is left, so a long list never hits a serverless time limit, and it can be
// stopped and resumed at any point.
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const campaign = await getCampaign(params.id);
  if (!campaign) return jsonError('Campaign not found', 404);

  const batch = await pendingRecipients(campaign.id, BATCH);
  let sent = 0, failed = 0, throttled = false;

  for (const r of batch) {
    const contact = await getContact(r.email);
    if (!contact || contact.status !== 'active') {
      await markRecipient(campaign.id, r.email, { status: 'failed', error: 'Skipped: no longer subscribed' });
      failed++;
      continue;
    }
    const content = buildCampaignContent(campaign.body, contact.name, contact.email);
    const subject = campaign.subject.replace(/\{\{\s*name\s*\}\}/gi, contact.name.split(/\s+/)[0] || 'there');
    try {
      const sesMessageId = await sendEmail({ to: contact.email, subject, text: content.text, html: content.html, unsubscribeUrl: content.oneClick, tag: campaign.id });
      const msg = await saveMessage({ direction: 'out', from: fromAddress(), to: [contact.email], subject, text: content.text, status: 'sent', sesMessageId, campaignId: campaign.id });
      await markRecipient(campaign.id, r.email, { status: 'sent', msgId: msg.id });
      sent++;
    } catch (e) {
      if ((e as { name?: string }).name === 'TooManyRequestsException') {
        throttled = true; // leave it pending; the dashboard retries after a pause
        break;
      }
      await markRecipient(campaign.id, r.email, { status: 'failed', error: (e as Error).message.slice(0, 200) });
      failed++;
    }
    await sleep(80);
  }

  const remaining = (await pendingRecipients(campaign.id, 1_000_000)).length;
  return NextResponse.json({ ok: true, sent, failed, remaining, throttled });
}
