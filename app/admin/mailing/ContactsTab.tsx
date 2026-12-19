'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2, Upload } from 'lucide-react';
import { Badge, api, btnDark, btnLight, field } from './ui';

interface Contact {
  email: string;
  name: string;
  lists: string[];
  status: string;
}
interface Summary {
  total: number;
  status: Record<string, number>;
  lists: Record<string, number>;
}

// Reads a CSV / TSV file: finds the "email" and "name" columns from the header row if there is
// one, otherwise takes column 1 as the email and column 2 as the name.
function parseCsv(text: string): { email: string; name: string }[] {
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  row.push(cell);
  rows.push(row);

  let emailCol = 0;
  let nameCol = 1;
  const header = rows[0]?.map((c) => c.trim().toLowerCase()) ?? [];
  const e = header.findIndex((c) => /^e-?mail( address)?$/.test(c));
  if (e >= 0) {
    emailCol = e;
    const n = header.findIndex((c) => /^(full[ _-]?)?name$|^first[ _-]?name$/.test(c));
    nameCol = n >= 0 ? n : -1;
    rows.shift();
  }
  return rows
    .map((r) => ({ email: (r[emailCol] ?? '').trim(), name: nameCol >= 0 ? (r[nameCol] ?? '').trim() : '' }))
    .filter((r) => r.email.includes('@'));
}

const CHUNK = 1000;

export default function ContactsTab() {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [bulk, setBulk] = useState('');
  const [list, setList] = useState('');
  const [filter, setFilter] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const query = useCallback(
    (after?: string) => {
      const p = new URLSearchParams({ limit: '100' });
      if (after) p.set('after', after);
      if (filter) p.set('list', filter);
      if (status) p.set('status', status);
      if (q.trim()) p.set('q', q.trim());
      return api<{ contacts: Contact[]; next: string | null }>(`/api/admin/mail/contacts?${p}`);
    },
    [filter, status, q],
  );

  const loadFirst = useCallback(async () => {
    const r = await query();
    if (r.ok) {
      setContacts(r.contacts);
      setNext(r.next);
    }
  }, [query]);

  const loadSummary = useCallback(async () => {
    const r = await api<{ summary: Summary }>('/api/admin/mail/contacts?summary=1&limit=1');
    if (r.ok) setSummary(r.summary);
  }, []);

  useEffect(() => {
    const t = setTimeout(loadFirst, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [loadFirst, q]);
  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  async function more() {
    if (!next) return;
    const r = await query(next);
    if (r.ok) {
      setContacts((c) => [...(c ?? []), ...r.contacts]);
      setNext(r.next);
    }
  }

  async function addPasted(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    const r = await api<{ added: number; updated: number; invalidCount: number }>('/api/admin/mail/contacts', { method: 'POST', json: { bulk, list } });
    setBusy(false);
    if (!r.ok) return setNote({ kind: 'error', text: r.error || 'Could not add' });
    setNote({ kind: 'ok', text: `${r.added} added, ${r.updated} updated${r.invalidCount ? `, ${r.invalidCount} skipped (not valid emails)` : ''}` });
    setBulk('');
    loadFirst();
    loadSummary();
  }

  async function uploadFile(file: File) {
    setNote(null);
    const rows = parseCsv(await file.text());
    if (rows.length === 0) return setNote({ kind: 'error', text: 'No email addresses found in that file.' });
    setBusy(true);
    let added = 0;
    let updated = 0;
    let invalid = 0;
    setProgress({ done: 0, total: rows.length });
    for (let i = 0; i < rows.length; i += CHUNK) {
      const r = await api<{ added: number; updated: number; invalidCount: number }>('/api/admin/mail/contacts', { method: 'POST', json: { rows: rows.slice(i, i + CHUNK), list } });
      if (!r.ok) {
        setNote({ kind: 'error', text: `Stopped after ${i} rows: ${r.error || 'network problem'}. Uploading the same file again continues safely.` });
        setBusy(false);
        setProgress(null);
        loadFirst();
        loadSummary();
        return;
      }
      added += r.added;
      updated += r.updated;
      invalid += r.invalidCount;
      setProgress({ done: Math.min(i + CHUNK, rows.length), total: rows.length });
    }
    setBusy(false);
    setProgress(null);
    setNote({ kind: 'ok', text: `${added} added, ${updated} already existed${invalid ? `, ${invalid} skipped (not valid emails)` : ''}` });
    loadFirst();
    loadSummary();
  }

  async function toggle(c: Contact) {
    await api('/api/admin/mail/contacts', { method: 'PATCH', json: { email: c.email, status: c.status === 'active' ? 'unsubscribed' : 'active' } });
    loadFirst();
    loadSummary();
  }

  async function remove(c: Contact) {
    if (!confirm(`Delete ${c.email}?`)) return;
    await api(`/api/admin/mail/contacts?email=${encodeURIComponent(c.email)}`, { method: 'DELETE' });
    loadFirst();
    loadSummary();
  }

  const lists = Object.keys(summary?.lists ?? {}).sort();

  return (
    <div className="space-y-6">
      <div className="grid gap-4 rounded-2xl border border-slate-900/10 bg-white p-6 md:grid-cols-[1fr_300px]">
        <div className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-slate-900">Upload a CSV file</p>
            <p className="mt-1 text-xs text-slate-500">Up to 50,000 rows or more. Needs an “email” column; a “name” column is optional. Duplicates are merged, and anyone who unsubscribed stays unsubscribed.</p>
            <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadFile(f); e.target.value = ''; }} />
            <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className={`${btnDark} mt-3 flex items-center gap-2`}>
              <Upload className="h-4 w-4" /> {progress ? `Uploading ${progress.done.toLocaleString()} / ${progress.total.toLocaleString()}…` : 'Choose CSV file'}
            </button>
            {progress && (
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
              </div>
            )}
          </div>
          <form onSubmit={addPasted} className="space-y-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-700">Or paste a few: one per line, as “email, name”</span>
              <textarea required rows={3} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'asha@example.com, Asha Verma\nrohit@example.com, Rohit'} className={`${field} font-mono`} />
            </label>
            <button disabled={busy} className={btnLight}>Add pasted contacts</button>
          </form>
        </div>
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Put them in list</span>
            <input value={list} onChange={(e) => setList(e.target.value)} placeholder="Clients" list="known-lists" className={field} />
            <datalist id="known-lists">{lists.map((l) => <option key={l} value={l} />)}</datalist>
          </label>
          <p className="text-xs text-slate-500">Use a different list name for each group (clients, leads, event guests). Campaigns can be sent to one list.</p>
          {note && <p className={`text-sm ${note.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{note.text}</p>}
        </div>
      </div>

      {summary && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
          <span><b className="text-slate-900">{summary.total.toLocaleString()}</b> contacts</span>
          <span><b className="text-emerald-700">{summary.status.active.toLocaleString()}</b> active</span>
          <span>{summary.status.unsubscribed.toLocaleString()} unsubscribed</span>
          <span>{summary.status.bounced.toLocaleString()} bounced</span>
          <span>{summary.status.complained.toLocaleString()} spam reports</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search emails starting with…" className={`${field} max-w-xs`} />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className={`${field} max-w-[200px]`}>
          <option value="">All lists</option>
          {lists.map((l) => <option key={l} value={l}>{l} ({summary?.lists[l]?.toLocaleString()})</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${field} max-w-[180px]`}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="unsubscribed">Unsubscribed</option>
          <option value="bounced">Bounced</option>
          <option value="complained">Spam reports</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-900/10 bg-white">
        {!contacts ? (
          <p className="p-6 text-sm text-slate-500">Loading…</p>
        ) : contacts.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No contacts found.</p>
        ) : (
          <>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Lists</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contacts.map((c) => (
                  <tr key={c.email}>
                    <td className="px-4 py-3 text-slate-900">{c.email}</td>
                    <td className="px-4 py-3 text-slate-600">{c.name}</td>
                    <td className="px-4 py-3 text-slate-500">{c.lists.join(', ')}</td>
                    <td className="px-4 py-3"><Badge value={c.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-3 text-xs">
                        {(c.status === 'active' || c.status === 'unsubscribed') && (
                          <button onClick={() => toggle(c)} className="text-slate-500 underline">{c.status === 'active' ? 'Unsubscribe' : 'Resubscribe'}</button>
                        )}
                        <button onClick={() => remove(c)} aria-label={`Delete ${c.email}`} className="text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {next && (
              <div className="border-t border-slate-100 p-3 text-center">
                <button onClick={more} className={btnLight}>Show more</button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
