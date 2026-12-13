import { GetObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { simpleParser } from 'mailparser';
import { getMeta, hasInboundKey, markInboundKey, saveMessage, setMeta } from './store';
import { mailMode } from './table';

// SES receipt rule stores each incoming email as a raw file in an S3 bucket
// (prefix "inbound/"). This pulls the new ones into the inbox.

let s3: S3Client | null = null;
function client() {
  if (!s3) {
    const { PORTAL_AWS_REGION, PORTAL_AWS_ACCESS_KEY_ID, PORTAL_AWS_SECRET_ACCESS_KEY } = process.env;
    if (!PORTAL_AWS_REGION || !PORTAL_AWS_ACCESS_KEY_ID || !PORTAL_AWS_SECRET_ACCESS_KEY) {
      throw new Error('Set PORTAL_AWS_REGION, PORTAL_AWS_ACCESS_KEY_ID and PORTAL_AWS_SECRET_ACCESS_KEY');
    }
    s3 = new S3Client({
      region: PORTAL_AWS_REGION,
      credentials: { accessKeyId: PORTAL_AWS_ACCESS_KEY_ID, secretAccessKey: PORTAL_AWS_SECRET_ACCESS_KEY },
    });
  }
  return s3;
}

const MAX_PER_SYNC = 40;

export async function syncInbox(): Promise<{ imported: number; skipped?: string }> {
  if (mailMode() === 'local') return { imported: 0, skipped: 'local mode' };
  const Bucket = process.env.MAIL_INBOUND_BUCKET;
  if (!Bucket) return { imported: 0, skipped: 'MAIL_INBOUND_BUCKET is not set' };

  // Only look at objects newer than the last sync (minus a margin), then de-duplicate by key.
  const since = new Date((await getMeta('inbound-sync')) ?? 0).getTime() - 10 * 60 * 1000;
  const fresh: { key: string; modified: Date }[] = [];
  let token: string | undefined;
  do {
    const page = await client().send(new ListObjectsV2Command({ Bucket, Prefix: 'inbound/', ContinuationToken: token }));
    for (const o of page.Contents ?? []) {
      if (o.Key && o.LastModified && o.LastModified.getTime() > since && !o.Key.endsWith('/')) {
        fresh.push({ key: o.Key, modified: o.LastModified });
      }
    }
    token = page.NextContinuationToken;
  } while (token);

  fresh.sort((a, b) => a.modified.getTime() - b.modified.getTime());
  let imported = 0;
  let newest = since;
  for (const { key, modified } of fresh) {
    if (imported >= MAX_PER_SYNC) break;
    if (await hasInboundKey(key)) {
      newest = Math.max(newest, modified.getTime());
      continue;
    }
    const obj = await client().send(new GetObjectCommand({ Bucket, Key: key }));
    const raw = Buffer.from(await obj.Body!.transformToByteArray());
    const mail = await simpleParser(raw);
    const from = mail.from?.value[0]?.address ?? 'unknown@unknown';
    await saveMessage({
      direction: 'in',
      from: mail.from?.value[0]?.name ? `${mail.from.value[0].name} <${from}>` : from,
      to: (Array.isArray(mail.to) ? mail.to : mail.to ? [mail.to] : []).flatMap((t) => t.value.map((v) => v.address ?? '')).filter(Boolean),
      subject: mail.subject || '(no subject)',
      text: (mail.text || '').slice(0, 200_000),
      html: typeof mail.html === 'string' ? mail.html.slice(0, 400_000) : undefined,
      status: 'received',
      inReplyTo: mail.messageId,
      createdAt: (mail.date ?? modified).toISOString(),
    });
    await markInboundKey(key);
    newest = Math.max(newest, modified.getTime());
    imported++;
  }
  if (newest > 0) await setMeta('inbound-sync', new Date(newest).toISOString());
  return { imported };
}
