'use client';

export async function api<T = Record<string, unknown>>(url: string, init?: RequestInit & { json?: unknown }): Promise<T & { ok: boolean; error?: string }> {
  const { json, ...rest } = init ?? {};
  try {
    const res = await fetch(url, {
      ...rest,
      headers: json !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && data.ok !== false, ...data };
  } catch {
    return { ok: false, error: 'Network problem. Please try again.' } as never;
  }
}

export const field =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#FF751F] focus:outline-none focus:ring-2 focus:ring-[#FF751F]/30';

export const btnDark = 'rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50';
export const btnLight = 'rounded-xl px-4 py-2.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-50';

const BADGE: Record<string, string> = {
  queued: 'bg-slate-100 text-slate-600',
  sent: 'bg-slate-100 text-slate-700',
  delivered: 'bg-emerald-50 text-emerald-700',
  opened: 'bg-sky-50 text-sky-700',
  clicked: 'bg-violet-50 text-violet-700',
  bounced: 'bg-red-50 text-red-700',
  complained: 'bg-red-50 text-red-700',
  failed: 'bg-red-50 text-red-700',
  received: 'bg-slate-100 text-slate-700',
  active: 'bg-emerald-50 text-emerald-700',
  paused: 'bg-amber-50 text-amber-800',
  draft: 'bg-slate-100 text-slate-600',
  done: 'bg-sky-50 text-sky-700',
  unsubscribed: 'bg-slate-100 text-slate-500',
};

export function Badge({ value }: { value: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs capitalize ${BADGE[value] ?? 'bg-slate-100 text-slate-600'}`}>{value}</span>;
}

export function when(iso: string) {
  const d = new Date(iso);
  const mins = (Date.now() - d.getTime()) / 60000;
  if (mins < 1) return 'just now';
  if (mins < 60) return `${Math.floor(mins)} min ago`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)} h ago`;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
