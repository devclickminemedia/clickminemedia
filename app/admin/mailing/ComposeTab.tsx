'use client';

import { useState } from 'react';
import { Send } from 'lucide-react';
import { api, btnDark, field } from './ui';

export interface Draft {
  to: string;
  subject: string;
  body: string;
  replyToId?: string;
}

export default function ComposeTab({ draft, onChange, onSent }: { draft: Draft; onChange: (d: Draft) => void; onSent: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const r = await api('/api/admin/mail/send', { method: 'POST', json: draft });
    setBusy(false);
    if (!r.ok) return setError(r.error || 'Could not send');
    onChange({ to: '', subject: '', body: '' });
    onSent();
  }

  return (
    <form onSubmit={send} className="max-w-2xl space-y-4 rounded-2xl border border-slate-900/10 bg-white p-6">
      {draft.replyToId && <p className="text-xs text-slate-500">Replying to a received email.</p>}
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-slate-700">To</span>
        <input type="email" required value={draft.to} onChange={(e) => onChange({ ...draft, to: e.target.value })} placeholder="client@example.com" className={field} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-slate-700">Subject</span>
        <input required maxLength={200} value={draft.subject} onChange={(e) => onChange({ ...draft, subject: e.target.value })} className={field} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-slate-700">Message</span>
        <textarea required rows={10} value={draft.body} onChange={(e) => onChange({ ...draft, body: e.target.value })} className={field} />
      </label>
      <div className="flex items-center gap-4">
        <button disabled={busy} className={`${btnDark} flex items-center gap-2`}>
          <Send className="h-4 w-4" />
          {busy ? 'Sending…' : 'Send email'}
        </button>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
    </form>
  );
}
