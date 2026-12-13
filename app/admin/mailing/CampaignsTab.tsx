'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Trash2 } from 'lucide-react';
import { api, btnDark, btnLight, field, when } from './ui';

interface Campaign {
  id: string;
  name: string;
  subject: string;
  list: string;
  createdAt: string;
  total: number;
  pending: number;
  sent: number;
  failed: number;
}
interface Contact {
  lists: string[];
  status: string;
}

export default function CampaignsTab() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [form, setForm] = useState({ name: '', subject: '', body: '', list: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [running, setRunning] = useState<string | null>(null);
  const stop = useRef(false);

  const load = useCallback(async () => {
    const [c, p] = await Promise.all([api<{ campaigns: Campaign[] }>('/api/admin/mail/campaigns'), api<{ contacts: Contact[] }>('/api/admin/mail/contacts')]);
    if (c.ok) setCampaigns(c.campaigns);
    if (p.ok) setContacts(p.contacts);
  }, []);
  useEffect(() => {
    load();
    return () => {
      stop.current = true;
    };
  }, [load]);

  const lists = useMemo(() => Array.from(new Set(contacts.flatMap((c) => c.lists))).sort(), [contacts]);
  const audience = contacts.filter((c) => c.status === 'active' && (!form.list || c.lists.includes(form.list))).length;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const r = await api('/api/admin/mail/campaigns', { method: 'POST', json: form });
    setBusy(false);
    if (!r.ok) return setError(r.error || 'Could not create');
    setForm({ name: '', subject: '', body: '', list: '' });
    load();
  }

  async function run(c: Campaign) {
    if (c.sent === 0 && !confirm(`Send “${c.subject}” to ${c.pending} people now? This cannot be undone.`)) return;
    stop.current = false;
    setRunning(c.id);
    setError('');
    while (!stop.current) {
      const r = await api<{ remaining: number; throttled: boolean; sent: number; failed: number }>(`/api/admin/mail/campaigns/${c.id}/send`, { method: 'POST' });
      if (!r.ok) {
        setError(r.error || 'Sending stopped');
        break;
      }
      await load();
      if (r.remaining === 0) break;
      if (r.throttled || (r.sent === 0 && r.failed === 0)) await new Promise((res) => setTimeout(res, 2500));
    }
    setRunning(null);
  }

  async function remove(c: Campaign) {
    if (!confirm(`Delete the campaign “${c.name}”? Emails already sent stay in the Sent tab.`)) return;
    await api(`/api/admin/mail/campaigns/${c.id}`, { method: 'DELETE' });
    load();
  }

  return (
    <div className="space-y-8">
      <form onSubmit={create} className="space-y-4 rounded-2xl border border-slate-900/10 bg-white p-6">
        <h2 className="font-semibold text-slate-900">New campaign</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Campaign name (only you see this)</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Diwali offer" className={field} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Send to</span>
            <select value={form.list} onChange={(e) => setForm({ ...form, list: e.target.value })} className={field}>
              <option value="">Everyone subscribed</option>
              {lists.map((l) => <option key={l}>{l}</option>)}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Subject</span>
          <input required maxLength={200} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={field} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Message. Use {'{{name}}'} to greet each person by first name.</span>
          <textarea required rows={9} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder={'Hi {{name}},\n\n…'} className={field} />
        </label>
        <p className="text-xs text-slate-500">An unsubscribe link and your address are added at the bottom automatically.</p>
        <div className="flex items-center gap-4">
          <button disabled={busy || audience === 0} className={btnDark}>{busy ? 'Saving…' : `Save as draft (${audience} people)`}</button>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="font-semibold text-slate-900">Campaigns</h2>
        {!campaigns ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : campaigns.length === 0 ? (
          <p className="text-sm text-slate-500">No campaigns yet.</p>
        ) : (
          campaigns.map((c) => {
            const done = c.sent + c.failed;
            const pct = c.total ? Math.round((done / c.total) * 100) : 0;
            const isRunning = running === c.id;
            return (
              <div key={c.id} className="rounded-2xl border border-slate-900/10 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{c.name}</p>
                    <p className="truncate text-sm text-slate-500">{c.subject} · {c.list || 'Everyone'} · {when(c.createdAt)}</p>
                  </div>
                  <div className="flex gap-2">
                    {c.pending > 0 && (isRunning ? (
                      <button onClick={() => (stop.current = true)} className={`${btnLight} flex items-center gap-2`}><Pause className="h-4 w-4" /> Pause</button>
                    ) : (
                      <button onClick={() => run(c)} disabled={!!running} className={`${btnDark} flex items-center gap-2`}><Play className="h-4 w-4" /> {c.sent + c.failed === 0 ? 'Send' : 'Resume'}</button>
                    ))}
                    <button onClick={() => remove(c)} disabled={isRunning} aria-label="Delete campaign" className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {c.sent} sent · {c.pending} waiting · {c.failed} failed · {c.total} total
                  {isRunning && ' · sending… keep this tab open'}
                </p>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
