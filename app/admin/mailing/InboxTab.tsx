'use client';

import { useCallback, useEffect, useState } from 'react';
import { CornerUpLeft, RefreshCw } from 'lucide-react';
import { api, btnDark, btnLight, when } from './ui';
import type { Draft } from './ComposeTab';

interface Row {
  id: string;
  from: string;
  subject: string;
  preview: string;
  read: boolean;
  createdAt: string;
}
interface Full extends Row {
  to: string[];
  text: string;
  html?: string;
  inReplyTo?: string;
}

const address = (from: string) => from.match(/<([^>]+)>/)?.[1] ?? from;

export default function InboxTab({ localMode, onReply }: { localMode: boolean; onReply: (d: Draft) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState<Full | null>(null);
  const [showHtml, setShowHtml] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (sync: boolean) => {
    setBusy(true);
    const r = await api<{ messages: Row[]; sync?: { imported?: number; skipped?: string; error?: string } }>(`/api/admin/mail/inbox${sync ? '?sync=1' : ''}`);
    setBusy(false);
    if (!r.ok) return setNote(r.error || 'Could not load the inbox');
    setRows(r.messages);
    if (r.sync?.error) setNote(`Could not check for new mail: ${r.sync.error}`);
    else if (r.sync?.skipped && !localMode) setNote(`New mail is not being fetched yet (${r.sync.skipped}).`);
    else setNote(r.sync?.imported ? `${r.sync.imported} new email${r.sync.imported > 1 ? 's' : ''}` : '');
  }, [localMode]);

  useEffect(() => {
    load(true);
  }, [load]);

  async function read(id: string) {
    const r = await api<{ message: Full }>(`/api/admin/mail/messages/${id}`);
    if (!r.ok) return;
    setOpen(r.message);
    setShowHtml(false);
    setRows((list) => list?.map((x) => (x.id === id ? { ...x, read: true } : x)) ?? null);
  }

  function reply(m: Full) {
    const quoted = m.text.split('\n').map((l) => `> ${l}`).join('\n');
    onReply({
      to: address(m.from),
      subject: /^re:/i.test(m.subject) ? m.subject : `Re: ${m.subject}`,
      body: `\n\nOn ${new Date(m.createdAt).toLocaleString('en-IN')}, ${m.from} wrote:\n${quoted}`,
      replyToId: m.id,
    });
  }

  async function fakeInbound() {
    await api('/api/admin/mail/dev', { method: 'POST', json: { action: 'inbound', from: 'Asha Verma <asha@example.com>', subject: 'Need a quote for social media', text: 'Hi,\n\nWe run a small bakery in Pune. Can you share your social media packages?\n\nThanks,\nAsha' } });
    load(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">{note}</p>
        <div className="flex gap-2">
          {localMode && <button onClick={fakeInbound} className={btnLight}>Add test email</button>}
          <button onClick={() => load(true)} disabled={busy} className={`${btnLight} flex items-center gap-2`}>
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> Check mail
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-slate-900/10 bg-white">
          {!rows ? (
            <p className="p-6 text-sm text-slate-500">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">Your inbox is empty.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {rows.map((r) => (
                <li key={r.id}>
                  <button onClick={() => read(r.id)} className={`block w-full px-4 py-3 text-left hover:bg-slate-50 ${open?.id === r.id ? 'bg-slate-50' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${r.read ? 'text-slate-600' : 'font-semibold text-slate-900'}`}>{r.from.replace(/<.*>/, '').trim() || r.from}</span>
                      <span className="shrink-0 text-xs text-slate-400">{when(r.createdAt)}</span>
                    </div>
                    <p className={`truncate text-sm ${r.read ? 'text-slate-500' : 'font-medium text-slate-800'}`}>{r.subject}</p>
                    <p className="truncate text-xs text-slate-400">{r.preview}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="min-h-[300px] rounded-2xl border border-slate-900/10 bg-white p-6">
          {!open ? (
            <p className="text-sm text-slate-400">Select an email to read it.</p>
          ) : (
            <article className="space-y-4">
              <header>
                <h2 className="text-lg font-semibold text-slate-900">{open.subject}</h2>
                <p className="mt-1 text-sm text-slate-500">From {open.from} · {new Date(open.createdAt).toLocaleString('en-IN')}</p>
              </header>
              {showHtml && open.html ? (
                // Sandboxed with no permissions: scripts, forms and navigation are all blocked.
                <iframe title="Email" sandbox="" srcDoc={open.html} className="h-96 w-full rounded-lg border border-slate-200" />
              ) : (
                <pre className="whitespace-pre-wrap break-words font-sans text-sm text-slate-800">{open.text || '(no text)'}</pre>
              )}
              <div className="flex gap-2">
                <button onClick={() => reply(open)} className={`${btnDark} flex items-center gap-2`}>
                  <CornerUpLeft className="h-4 w-4" /> Reply
                </button>
                {open.html && (
                  <button onClick={() => setShowHtml((v) => !v)} className={btnLight}>
                    {showHtml ? 'Show plain text' : 'Show formatted'}
                  </button>
                )}
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  );
}
