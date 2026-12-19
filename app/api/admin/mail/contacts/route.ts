import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { contactSummary, deleteContact, importContacts, listContactsPage, setContactStatus, type ContactStatus } from '@/app/lib/mail/store';

export const maxDuration = 60;

export async function GET(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const u = new URL(req.url);
  const page = await listContactsPage({
    after: u.searchParams.get('after') ?? undefined,
    limit: Math.min(200, Math.max(1, Number(u.searchParams.get('limit')) || 100)),
    list: u.searchParams.get('list') ?? undefined,
    status: u.searchParams.get('status') ?? undefined,
    q: u.searchParams.get('q') ?? undefined,
  });
  const summary = u.searchParams.get('summary') === '1' ? await contactSummary() : undefined;
  return NextResponse.json({ ok: true, ...page, summary });
}

// Add one contact, or many: "rows" (from a CSV file, sent in chunks) or "bulk" (pasted lines "email, name").
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const lists = String(body.list ?? '').split(',').map((s) => s.trim()).filter(Boolean);

  const rows: { email: string; name?: string }[] = Array.isArray(body.rows)
    ? body.rows.map((r: { email?: unknown; name?: unknown }) => ({ email: String(r?.email ?? ''), name: String(r?.name ?? '') }))
    : body.bulk
      ? String(body.bulk).split(/\r?\n/).map((line) => {
          const [email, ...name] = line.split(/[,;\t]/);
          return { email: (email ?? '').trim(), name: name.join(' ').trim() };
        }).filter((r) => r.email && !/^e-?mail$/i.test(r.email))
      : [{ email: String(body.email ?? ''), name: String(body.name ?? '') }];

  if (rows.length === 0) return jsonError('Nothing to add');
  if (rows.length > 2000) return jsonError('Send up to 2,000 contacts per request (the CSV upload does this for you)');

  const r = await importContacts(rows, lists);
  if (!body.bulk && !body.rows && r.invalidCount) return jsonError('Enter a valid email address');
  return NextResponse.json({ ok: true, ...r });
}

export async function PATCH(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const { email, status } = await req.json().catch(() => ({}));
  if (!['active', 'unsubscribed'].includes(status)) return jsonError('Invalid status');
  const c = await setContactStatus(String(email ?? ''), status as ContactStatus);
  return c ? NextResponse.json({ ok: true, contact: c }) : jsonError('Not found', 404);
}

export async function DELETE(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  await deleteContact(new URL(req.url).searchParams.get('email') ?? '');
  return NextResponse.json({ ok: true });
}
