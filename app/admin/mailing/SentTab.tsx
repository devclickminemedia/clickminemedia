'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Badge, api, btnLight, when } from './ui';

interface Sent {
  id: string;
  to: string[];
  subject: string;
  status: string;
  sesMessageId?: string;
  campaignId?: string;
  opens: number;
  clicks: number;
  createdAt: string;
  error?: string;
}

export default function SentTab({ localMode }: { localMode: boolean }) {
  const [rows, setRows] = useState<Sent[] | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ messages: Sent[] }>('/api/admin/mail/sent');
    if (r.ok) setRows(r.messages);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const stats = rows
    ? {
        total: rows.length,
        delivered: rows.filter((r) => ['delivered', 'opened', 'clicked'].includes(r.status)).length,
        opened: rows.filter((r) => ['opened', 'clicked'].includes(r.status)).length,
        bad: rows.filter((r) => ['bounced', 'complained', 'failed'].includes(r.status)).length,
      }
    : null;

  async function fake(r: Sent, event: string) {
    if (!r.sesMessageId) return;
    await api('/api/admin/mail/dev', { method: 'POST', json: { action: 'event', sesMessageId: r.sesMessageId, event } });
    load();
  }

  return (
    <div className="space-y-4">
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[['Sent', stats.total], ['Delivered', stats.delivered], ['Opened', stats.opened], ['Problems', stats.bad]].map(([l, v]) => (
            <div key={l} className="rounded-xl border border-slate-900/10 bg-white p-4">
              <p className="text-xs text-slate-500">{l}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{v}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex justify-end">
        <button onClick={load} className={`${btnLight} flex items-center gap-2`}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-slate-900/10 bg-white">
        {!rows ? (
          <p className="p-6 text-sm text-slate-500">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">Nothing sent yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">To</th>
                <th className="px-4 py-3 font-medium">Subject</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Opens</th>
                <th className="px-4 py-3 font-medium">When</th>
                {localMode && <th className="px-4 py-3 font-medium">Test</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 text-slate-900">{r.to.join(', ')}</td>
                  <td className="max-w-xs truncate px-4 py-3 text-slate-600">
                    {r.subject}
                    {r.campaignId && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">campaign</span>}
                  </td>
                  <td className="px-4 py-3" title={r.error}>
                    <Badge value={r.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-600">{r.opens}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{when(r.createdAt)}</td>
                  {localMode && (
                    <td className="space-x-2 whitespace-nowrap px-4 py-3 text-xs">
                      <button onClick={() => fake(r, 'delivered')} className="text-slate-500 underline">deliver</button>
                      <button onClick={() => fake(r, 'opened')} className="text-slate-500 underline">open</button>
                      <button onClick={() => fake(r, 'bounced')} className="text-slate-500 underline">bounce</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
