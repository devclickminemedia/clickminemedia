import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { newId } from './store';
import { mailMode } from './table';
import { senderAddress, type Sender } from './senders';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string; // leave out to send plain text only
  from?: Sender; // defaults to MAIL_FROM
  inReplyTo?: string;
  unsubscribeUrl?: string; // adds List-Unsubscribe headers (needed for bulk mail)
  tag?: string;
}

export function fromAddress() {
  const addr = process.env.MAIL_FROM;
  if (!addr) throw new Error('Set MAIL_FROM (an address on your verified domain, e.g. hello@clickminemedia.com)');
  return addr;
}

const fromHeader = (s?: Sender) =>
  s
    ? `"${s.name.replace(/["\r\n]/g, '')}" <${senderAddress(s)}>`
    : `"${(process.env.MAIL_FROM_NAME || 'Click Mine Media').replace(/"/g, '')}" <${fromAddress()}>`;

let ses: SESv2Client | null = null;
function client() {
  if (!ses) {
    const { PORTAL_AWS_REGION, PORTAL_AWS_ACCESS_KEY_ID, PORTAL_AWS_SECRET_ACCESS_KEY } = process.env;
    if (!PORTAL_AWS_REGION || !PORTAL_AWS_ACCESS_KEY_ID || !PORTAL_AWS_SECRET_ACCESS_KEY) {
      throw new Error('Set PORTAL_AWS_REGION, PORTAL_AWS_ACCESS_KEY_ID and PORTAL_AWS_SECRET_ACCESS_KEY');
    }
    ses = new SESv2Client({
      region: PORTAL_AWS_REGION,
      credentials: { accessKeyId: PORTAL_AWS_ACCESS_KEY_ID, secretAccessKey: PORTAL_AWS_SECRET_ACCESS_KEY },
    });
  }
  return ses;
}

// Returns the SES message id. In local mode nothing leaves this machine.
export async function sendEmail(mail: OutgoingEmail): Promise<string> {
  if (mailMode() === 'local') return `local-${newId()}`;

  const headers: { Name: string; Value: string }[] = [];
  if (mail.unsubscribeUrl) {
    headers.push({ Name: 'List-Unsubscribe', Value: `<${mail.unsubscribeUrl}>` });
    headers.push({ Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' });
  }
  if (mail.inReplyTo) {
    headers.push({ Name: 'In-Reply-To', Value: mail.inReplyTo });
    headers.push({ Name: 'References', Value: mail.inReplyTo });
  }

  const res = await client().send(
    new SendEmailCommand({
      FromEmailAddress: fromHeader(mail.from),
      Destination: { ToAddresses: [mail.to] },
      ReplyToAddresses: [mail.from ? senderAddress(mail.from) : fromAddress()],
      ConfigurationSetName: process.env.MAIL_SES_CONFIG_SET || undefined,
      EmailTags: mail.tag ? [{ Name: 'campaign', Value: mail.tag }] : undefined,
      Content: {
        Simple: {
          Subject: { Data: mail.subject, Charset: 'UTF-8' },
          Body: {
            Text: { Data: mail.text, Charset: 'UTF-8' },
            ...(mail.html ? { Html: { Data: mail.html, Charset: 'UTF-8' } } : {}),
          },
          Headers: headers.length ? headers : undefined,
        },
      },
    }),
  );
  if (!res.MessageId) throw new Error('SES did not return a message id');
  return res.MessageId;
}
