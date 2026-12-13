'use client';

import { useState } from 'react';

export default function UnsubscribeButton({ email, token }: { email: string; token: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');

  async function go() {
    setState('busy');
    const res = await fetch(`/api/unsubscribe?e=${encodeURIComponent(email)}&t=${encodeURIComponent(token)}`, { method: 'POST' });
    setState(res.ok ? 'done' : 'error');
  }

  if (state === 'done') {
    return (
      <>
        <h1 className="mt-2 text-xl font-bold text-slate-900">You are unsubscribed</h1>
        <p className="mt-2 text-sm text-slate-500">{email} will not get any more emails from us.</p>
      </>
    );
  }
  return (
    <>
      <h1 className="mt-2 text-xl font-bold text-slate-900">Unsubscribe?</h1>
      <p className="mt-2 text-sm text-slate-500">Stop sending emails to <span className="font-medium text-slate-700">{email}</span>.</p>
      {state === 'error' && <p className="mt-3 text-sm text-red-600">Something went wrong. Please try again.</p>}
      <button onClick={go} disabled={state === 'busy'} className="mt-5 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
        {state === 'busy' ? 'Please wait…' : 'Yes, unsubscribe me'}
      </button>
    </>
  );
}
