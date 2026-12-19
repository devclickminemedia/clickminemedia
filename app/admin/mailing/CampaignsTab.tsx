'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, Pause, Play, Plus, Send, Trash2, X } from 'lucide-react';
import { Badge, api, btnDark, btnLight, field, when } from './ui';

interface Campaign {
  id: string;
  name: string;
  subject: string;
  list: string;
  senders: { local: string; name: string }[];
  startDate: string;
  sendTime: string;
  days: number[];
  state: 'draft' | 'active' | 'paused' | 'done';
  pauseReason?: string;
  createdAt: string;
  total: number;
  sent: number;
  failed: number;
  bounced: number;
  complained: number;
  sentToday: number;
  todayDate: string;
  pending: number;
}
interface Doc {
  id: string;
  name: string;
  size: number;
  url: string;
}
interface Summary {
  status: Record<string, number>;
  lists: Record<string, number>;
}

const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const dayLabel = (start: string, i: number) =>
  start ? new Date(Date.parse(`${start}T00:00:00Z`) + i * 86400000).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : `Day ${i + 1}`;

interface Sched {
  startDate: string;
  sendTime: string;
  days: string[];
}

// The day-by-day plan: how many mails go out on each day.
function ScheduleEditor({ value, onChange, audience }: { value: Sched; onChange: (v: Sched) => void; audience?: number }) {
  const { startDate, sendTime, days } = value;
  const planned = days.reduce((n, d) => n + (Number(d) || 0), 0);
  return (
    <div className="space-y-3">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">First sending day</span>
          <input type="date" value={startDate} min={istToday()} onChange={(e) => onChange({ ...value, startDate: e.target.value })} className={field} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Start sending at (India time)</span>
          <input type="time" value={sendTime} onChange={(e) => onChange({ ...value, sendTime: e.target.value })} className={field} />
        </label>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-700">Mails to send each day</p>
        {days.map((d, i) => (
          <div key={i} className="flex items-center gap-3">
            <span className="w-32 text-sm text-slate-600">Day {i + 1} · {dayLabel(startDate, i)}</span>
            <input type="number" min={0} max={50000} value={d} onChange={(e) => onChange({ ...value, days: days.map((x, j) => (j === i ? e.target.value : x)) })} className={`${field} max-w-[140px]`} />
            {days.length > 1 && (
              <button type="button" onClick={() => onChange({ ...value, days: days.filter((_, j) => j !== i) })} aria-label="Remove day" className="text-slate-400 hover:text-red-600"><X className="h-4 w-4" /></button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => onChange({ ...value, days: [...days, days[days.length - 1] ?? '100'] })} className="flex items-center gap-1.5 text-sm font-medium text-slate-700 hover:text-slate-900">
          <Plus className="h-4 w-4" /> Add a day
        </button>
      </div>
      <p className="text-xs text-slate-500">
        {planned.toLocaleString()} mails planned{audience !== undefined ? ` for about ${audience.toLocaleString()} people` : ''}.
        {audience !== undefined && planned < audience ? ' The rest wait until you add more days.' : ''}
      </p>
    </div>
  );
}

export default function CampaignsTab() {
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [form, setForm] = useState({ name: '', subject: '', body: '', list: '', senders: '' });
  const [sched, setSched] = useState<Sched>({ startDate: istToday(), sendTime: '10:00', days: ['50'] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editSched, setEditSched] = useState<Sched>({ startDate: '', sendTime: '', days: [] });
  const fileRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    const [c, d, s] = await Promise.all([
      api<{ campaigns: Campaign[] }>('/api/admin/mail/campaigns'),
      api<{ docs: Doc[] }>('/api/admin/mail/docs'),
      api<{ summary: Summary }>('/api/admin/mail/contacts?summary=1&limit=1'),
    ]);
    if (c.ok) setCampaigns(c.campaigns);
    if (d.ok) setDocs(d.docs);
    if (s.ok) setSummary(s.summary);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const anyActive = campaigns?.some((c) => c.state === 'active');
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(load, 15000);
    return () => clearInterval(t);
  }, [anyActive, load]);

  const lists = Object.keys(summary?.lists ?? {}).sort();
  const audience = summary ? (form.list ? summary.lists[form.list] ?? 0 : summary.status.active) : undefined;

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const r = await api('/api/admin/mail/campaigns', { method: 'POST', json: { ...form, ...sched, days: sched.days.map((d) => Number(d) || 0) } });
    setBusy(false);
    if (!r.ok) return setError(r.error || 'Could not create');
    setForm({ name: '', subject: '', body: '', list: '', senders: '' });
    setSched({ startDate: istToday(), sendTime: '10:00', days: ['50'] });
    setNote('Saved as a draft. Send yourself a test, then press Start.');
    load();
  }

  async function act(c: Campaign, action: 'start' | 'pause' | 'resume') {
    if (action === 'start' && !confirm(`Start “${c.name}”?\n\nIt will begin on ${c.startDate} at ${c.sendTime} India time, with ${c.days[0]} mails on the first day.`)) return;
    const r = await api('/api/admin/mail/campaigns/' + c.id, { method: 'PATCH', json: { action } });
    if (!r.ok) setError(r.error || 'Could not change the campaign');
    load();
  }

  async function saveSchedule(c: Campaign) {
    const r = await api('/api/admin/mail/campaigns/' + c.id, { method: 'PATCH', json: { ...editSched, days: editSched.days.map((d) => Number(d) || 0) } });
    if (!r.ok) return setError(r.error || 'Could not save');
    setEditing(null);
    load();
  }

  async function test(c: Campaign) {
    const to = prompt('Send a test copy to which email address?');
    if (!to) return;
    const r = await api('/api/admin/mail/campaigns/' + c.id + '/test', { method: 'POST', json: { to } });
    setNote(r.ok ? `Test sent to ${to}.` : r.error || 'Could not send the test');
  }

  async function runNow() {
    setNote('Sending…');
    const r = await api<{ results: { name: string; sent: number; failed: number; note: string }[]; skipped?: string }>('/api/admin/mail/run', { method: 'POST' });
    if (!r.ok) return setNote(r.error || 'Could not run');
    setNote(
      r.skipped
        ? 'A sending round is already running. Try again in a minute.'
        : r.results.length
          ? r.results.map((x) => `${x.name}: ${x.sent} sent${x.failed ? `, ${x.failed} failed` : ''} (${x.note})`).join(' · ')
          : 'No running campaigns.',
    );
    load();
  }

  async function remove(c: Campaign) {
    if (!confirm(`Delete the campaign “${c.name}”? Mails already sent stay in the Sent tab.`)) return;
    await api('/api/admin/mail/campaigns/' + c.id, { method: 'DELETE' });
    load();
  }

  async function upload(file: File) {
    setError('');
    const data = new FormData();
    data.append('file', file);
    const res = await fetch('/api/admin/mail/docs', { method: 'POST', body: data }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res || !res.ok || j?.ok === false) return setError(j?.error || 'Upload failed');
    load();
  }

  async function removeDoc(d: Doc) {
    if (!confirm(`Delete “${d.name}”? Links already sent in mails will stop working.`)) return;
    await api('/api/admin/mail/docs?id=' + d.id, { method: 'DELETE' });
    load();
  }

  function insertLink(d: Doc) {
    const add = `${d.name}: ${d.url}`;
    setForm((f) => ({ ...f, body: f.body.trim() ? `${f.body.replace(/\s+$/, '')}\n\n${add}\n` : `${add}\n` }));
    bodyRef.current?.focus();
  }

  return (
    <div className="space-y-8">
      {note && <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{note}</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section className="space-y-3 rounded-2xl border border-slate-900/10 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-slate-900">Documents</h2>
            <p className="text-xs text-slate-500">Upload a file (up to 4 MB), then add its link to a message. Mails carry the link, not the file.</p>
          </div>
          <input ref={fileRef} type="file" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
          <button type="button" onClick={() => fileRef.current?.click()} className={btnLight}>Upload document</button>
        </div>
        {docs.length > 0 && (
          <ul className="divide-y divide-slate-100 text-sm">
            {docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 py-2">
                <FileText className="h-4 w-4 text-slate-400" />
                <span className="font-medium text-slate-800">{d.name}</span>
                <span className="text-xs text-slate-400">{(d.size / 1024).toFixed(0)} KB</span>
                <a href={d.url} target="_blank" rel="noreferrer" className="truncate text-xs text-slate-500 underline">{d.url}</a>
                <button type="button" onClick={() => removeDoc(d)} aria-label="Delete document" className="ml-auto text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={create} className="space-y-5 rounded-2xl border border-slate-900/10 bg-white p-6">
        <h2 className="font-semibold text-slate-900">New campaign</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Campaign name (only you see this)</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="January offer" className={field} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Send to</span>
            <select value={form.list} onChange={(e) => setForm({ ...form, list: e.target.value })} className={field}>
              <option value="">Everyone subscribed ({summary?.status.active.toLocaleString() ?? '…'})</option>
              {lists.map((l) => <option key={l} value={l}>{l} ({summary?.lists[l]?.toLocaleString()})</option>)}
            </select>
          </label>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Subject</span>
          <input required maxLength={200} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className={field} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Message (plain text). Use {'{{name}}'} to greet each person by first name.</span>
          <textarea ref={bodyRef} required rows={9} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder={'Hi {{name}},\n\n…'} className={field} />
        </label>
        {docs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            Add a document link:
            {docs.map((d) => (
              <button key={d.id} type="button" onClick={() => insertLink(d)} className="rounded-full px-3 py-1 text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">{d.name}</button>
            ))}
          </div>
        )}
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Sender names: one per line, as “name, Display Name” (mails take turns across them)</span>
          <textarea rows={3} value={form.senders} onChange={(e) => setForm({ ...form, senders: e.target.value })} placeholder={'roshni, Roshni Sharma\namit, Amit Patil'} className={`${field} font-mono`} />
          <span className="mt-1 block text-xs text-slate-500">“roshni” becomes roshni@clickminemedia.com. Replies arrive in your Inbox. Leave empty to use the main address. Use real team members, so someone can answer replies.</span>
        </label>
        <ScheduleEditor value={sched} onChange={setSched} audience={audience} />
        <p className="text-xs text-slate-500">The address and an unsubscribe link are added at the bottom of every mail automatically.</p>
        <div className="flex items-center gap-4">
          <button disabled={busy || audience === 0} className={btnDark}>{busy ? 'Saving…' : 'Save as draft'}</button>
        </div>
      </form>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Campaigns</h2>
          <button onClick={runNow} className={`${btnLight} flex items-center gap-2`}><Send className="h-4 w-4" /> Send now</button>
        </div>
        {!campaigns ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : campaigns.length === 0 ? (
          <p className="text-sm text-slate-500">No campaigns yet.</p>
        ) : (
          campaigns.map((c) => {
            const pct = c.total ? Math.min(100, Math.round(((c.sent + c.failed) / c.total) * 100)) : 0;
            const today = istToday();
            const todayIdx = c.startDate ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${c.startDate}T00:00:00Z`)) / 86400000) : -1;
            const isEditing = editing === c.id;
            return (
              <div key={c.id} className="space-y-4 rounded-2xl border border-slate-900/10 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium text-slate-900">{c.name} <Badge value={c.state} /></p>
                    <p className="truncate text-sm text-slate-500">{c.subject} · {c.list || 'Everyone'} · {c.total.toLocaleString()} people · {when(c.createdAt)}</p>
                    {c.pauseReason && <p className="mt-1 text-sm text-red-600">{c.pauseReason}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {c.state !== 'done' && <button onClick={() => test(c)} className={btnLight}>Send test</button>}
                    {c.state === 'draft' && <button onClick={() => act(c, 'start')} className={`${btnDark} flex items-center gap-2`}><Play className="h-4 w-4" /> Start</button>}
                    {c.state === 'active' && <button onClick={() => act(c, 'pause')} className={`${btnLight} flex items-center gap-2`}><Pause className="h-4 w-4" /> Pause</button>}
                    {c.state === 'paused' && <button onClick={() => act(c, 'resume')} className={`${btnDark} flex items-center gap-2`}><Play className="h-4 w-4" /> Resume</button>}
                    <button onClick={() => remove(c)} aria-label="Delete campaign" className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>

                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-xs text-slate-500">
                  {c.sent.toLocaleString()} sent · {c.pending.toLocaleString()} waiting · {c.failed.toLocaleString()} failed · {c.bounced.toLocaleString()} bounced · {c.complained.toLocaleString()} spam reports
                  {c.state === 'active' && todayIdx >= 0 && todayIdx < c.days.length && ` · today ${(c.todayDate === today ? c.sentToday : 0).toLocaleString()} of ${c.days[todayIdx].toLocaleString()}`}
                  {c.state === 'active' && todayIdx >= c.days.length && c.pending > 0 && ' · the plan has ended: add more days'}
                </p>

                {isEditing ? (
                  <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                    <ScheduleEditor value={editSched} onChange={setEditSched} audience={c.total} />
                    <div className="flex gap-2">
                      <button onClick={() => saveSchedule(c)} className={btnDark}>Save plan</button>
                      <button onClick={() => setEditing(null)} className={btnLight}>Cancel</button>
                    </div>
                  </div>
                ) : (
                  c.days.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>From {c.startDate} at {c.sendTime} IST:</span>
                      {c.days.map((n, i) => (
                        <span key={i} className={i === todayIdx ? 'font-semibold text-slate-900' : ''}>{dayLabel(c.startDate, i)} · {n.toLocaleString()}</span>
                      ))}
                      {c.state !== 'done' && (
                        <button onClick={() => { setEditing(c.id); setEditSched({ startDate: c.startDate, sendTime: c.sendTime, days: c.days.map(String) }); }} className="underline">Edit plan</button>
                      )}
                    </div>
                  )
                )}
                {c.senders.length > 0 && <p className="text-xs text-slate-400">Senders: {c.senders.map((s) => `${s.name} (${s.local})`).join(', ')}</p>}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
