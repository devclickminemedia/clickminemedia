import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { deleteContact, listContacts, setContactStatus, upsertContact, type ContactStatus } from '@/app/lib/mail/store';

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return NextResponse.json({ ok: true, contacts: await listContacts() });
}

// Add one contact, or paste many: one per line as "email, name" (a CSV export works too).
export async function POST(req: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const lists = String(body.list ?? '').split(',').map((s) => s.trim()).filter(Boolean);

  const rows: { email: string; name?: string }[] = body.bulk
    ? String(body.bulk).split(/\r?\n/).map((line) => {
        const [email, ...name] = line.split(/[,;\t]/);
        return { email: (email ?? '').trim(), name: name.join(' ').trim() };
      }).filter((r) => r.email && !/^e-?mail$/i.test(r.email))
    : [{ email: String(body.email ?? ''), name: String(body.name ?? '') }];

  if (rows.length === 0) return jsonError('Nothing to add');
  if (rows.length > 5000) return jsonError('Add up to 5,000 contacts at a time');

  let added = 0, updated = 0;
  const invalid: string[] = [];
  for (const r of rows) {
    try {
      const { created } = await upsertContact({ ...r, lists });
      created ? added++ : updated++;
    } catch {
      invalid.push(r.email);
    }
  }
  if (!body.bulk && invalid.length) return jsonError('Enter a valid email address');
  return NextResponse.json({ ok: true, added, updated, invalid: invalid.slice(0, 20) });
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
