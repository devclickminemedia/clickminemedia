'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Badge, api, btnDark, field } from './ui';

interface Contact {
  email: string;
  name: string;
  lists: string[];
  status: string;
}

export default function ContactsTab() {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [bulk, setBulk] = useState('');
  const [list, setList] = useState('');
  const [filter, setFilter] = useState('');
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ contacts: Contact[] }>('/api/admin/mail/contacts');
    if (r.ok) setContacts(r.contacts);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const lists = useMemo(() => Array.from(new Set((contacts ?? []).flatMap((c) => c.lists))).sort(), [contacts]);
  const shown = (contacts ?? []).filter((c) => !filter || c.lists.includes(filter));

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNote(null);
    const r = await api<{ added: number; updated: number; invalid: string[] }>('/api/admin/mail/contacts', { method: 'POST', json: { bulk, list } });
    setBusy(false);
    if (!r.ok) return setNote({ kind: 'error', text: r.error || 'Could not add' });
    setNote({ kind: 'ok', text: `${r.added} added, ${r.updated} updated${r.invalid.length ? `, ${r.invalid.length} skipped (invalid): ${r.invalid.slice(0, 3).join(', ')}` : ''}` });
    setBulk('');
    load();
  }

  async function toggle(c: Contact) {
    await api('/api/admin/mail/contacts', { method: 'PATCH', json: { email: c.email, status: c.status === 'active' ? 'unsubscribed' : 'active' } });
    load();
  }

  async function remove(c: Contact) {
    if (!confirm(`Delete ${c.email}?`)) return;
    await api(`/api/admin/mail/contacts?email=${encodeURIComponent(c.email)}`, { method: 'DELETE' });
    load();
  }

  return (
    <div className="space-y-6">
      <form onSubmit={add} className="grid gap-4 rounded-2xl border border-slate-900/10 bg-white p-6 md:grid-cols-[1fr_260px]">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Add contacts: one per line, as “email, name”</span>
          <textarea required rows={5} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'asha@example.com, Asha Verma\nrohit@example.com, Rohit'} className={`${field} font-mono`} />
        </label>
        <div className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Put them in list</span>
            <input value={list} onChange={(e) => setList(e.target.value)} placeholder="Clients" list="known-lists" className={field} />
            <datalist id="known-lists">{lists.map((l) => <option key={l} value={l} />)}</datalist>
          </label>
          <button disabled={busy} className={btnDark}>{busy ? 'Adding…' : 'Add contacts'}</button>
          {note && <p className={`text-sm ${note.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{note.text}</p>}
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-2 font-semibold text-slate-900">{shown.length} contacts</h2>
        {['', ...lists].map((l) => (
          <button key={l || 'all'} onClick={() => setFilter(l)} className={`rounded-full px-3 py-1 text-sm ${filter === l ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>
            {l || 'All'}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-900/10 bg-white">
        {!contacts ? (
          <p className="p-6 text-sm text-slate-500">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No contacts yet.</p>
        ) : (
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
              {shown.map((c) => (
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
        )}
      </div>
    </div>
  );
}
