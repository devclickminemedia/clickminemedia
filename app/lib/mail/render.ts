import { signValue } from '../portal/auth';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function linkify(escaped: string) {
  return escaped.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" style="color:#E5004D">$1</a>');
}

export function textToHtml(text: string) {
  const paras = text.trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px">${linkify(esc(p)).replace(/\n/g, '<br>')}</p>`);
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#111827">${paras.join('')}</div>`;
}

export function personalize(text: string, name: string) {
  const first = name.trim().split(/\s+/)[0] || 'there';
  return text.replace(/\{\{\s*name\s*\}\}/gi, first);
}

export function publicUrl() {
  return (process.env.MAIL_PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, '');
}

export function unsubscribeUrl(email: string) {
  return `${publicUrl()}/unsubscribe?e=${encodeURIComponent(email)}&t=${signValue(`unsub:${email}`)}`;
}

// Gmail/Outlook "Unsubscribe" buttons POST to this URL (RFC 8058 one-click), so it must be the API.
export function oneClickUnsubscribeUrl(email: string) {
  return `${publicUrl()}/api/unsubscribe?e=${encodeURIComponent(email)}&t=${signValue(`unsub:${email}`)}`;
}

// Campaign emails get an unsubscribe footer; one-to-one emails do not.
export function buildCampaignContent(body: string, name: string, email: string) {
  const text = personalize(body, name);
  const unsub = unsubscribeUrl(email);
  const footer = process.env.MAIL_FOOTER || 'Click Mine Media';
  return {
    unsub,
    oneClick: oneClickUnsubscribeUrl(email),
    text: `${text}\n\n--\n${footer}\nUnsubscribe: ${unsub}`,
    html:
      textToHtml(text) +
      `<p style="margin:24px 0 0;padding-top:12px;border-top:1px solid #e5e7eb;font:12px Arial,sans-serif;color:#6b7280">${esc(footer)}<br><a href="${unsub}" style="color:#6b7280">Unsubscribe</a></p>`,
  };
}

// Bulk campaigns go out as plain text only: the body, then the address and an unsubscribe link.
export function buildCampaignText(body: string, name: string, email: string) {
  const text = personalize(body, name);
  const unsub = unsubscribeUrl(email);
  // Campaign mails end with the sender's own signature (written in the message) and one unsubscribe line.
  return { oneClick: oneClickUnsubscribeUrl(email), text: `${text.trim()}\n\nUnsubscribe: ${unsub}` };
}
