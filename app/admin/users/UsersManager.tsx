'use client';

import { useEffect, useState } from 'react';
import { KeyRound, Pause, Play, Trash2, UserPlus } from 'lucide-react';

interface User {
  id: string;
  username: string;
  name: string;
  active: boolean;
  createdAt: string;
}

const input =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#FF751F] focus:outline-none focus:ring-2 focus:ring-[#FF751F]/30';

function randomPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export default function UsersManager({ initialUsers }: { initialUsers: User[] }) {
  const [users, setUsers] = useState(initialUsers);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  useEffect(() => setPassword(randomPassword()), []); // client-only, avoids a hydration mismatch
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setCreated(null);
    const res = await fetch('/api/portal/admin/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, username, password }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok || !data.ok) return setError(data.error || 'Could not create client');
    setUsers((u) => [...u, data.user]);
    setCreated({ username: data.user.username, password });
    setName('');
    setUsername('');
    setPassword(randomPassword());
  }

  async function patch(user: User, body: object) {
    const res = await fetch(`/api/portal/admin/users/${user.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      alert(data.error || 'Could not update');
      return null;
    }
    setUsers((list) => list.map((u) => (u.id === user.id ? data.user : u)));
    return data.user as User;
  }

  async function resetPassword(user: User) {
    const pw = randomPassword();
    if (!confirm(`Set a new password for ${user.name}? Their old password will stop working.`)) return;
    if (await patch(user, { password: pw })) setCreated({ username: user.username, password: pw });
  }

  async function remove(user: User) {
    if (!confirm(`Delete ${user.name}? Their login and branding will be removed for good.`)) return;
    const res = await fetch(`/api/portal/admin/users/${user.id}`, { method: 'DELETE' });
    if (res.ok) setUsers((list) => list.filter((u) => u.id !== user.id));
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-bold text-slate-900">Clients</h1>
        <p className="mt-1 text-sm text-slate-500">
          Create a login for each client. They sign in at <span className="font-medium text-slate-700">/login</span>, add
          their branding once, and download every flyer with it.
        </p>
      </section>

      <form onSubmit={create} className="grid gap-4 rounded-2xl border border-slate-900/10 bg-white p-6 sm:grid-cols-3">
        <h2 className="font-semibold text-slate-900 sm:col-span-3">Add a client</h2>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Client / business name</span>
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Sharma Sweets" className={input} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Login ID</span>
          <input
            required
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
            placeholder="sharmasweets"
            className={input}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-slate-700">Password</span>
          <div className="flex gap-2">
            <input required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={`${input} font-mono`} />
            <button type="button" onClick={() => setPassword(randomPassword())} className="shrink-0 rounded-xl px-3 text-xs text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
              New
            </button>
          </div>
        </label>
        <div className="flex items-center gap-4 sm:col-span-3">
          <button disabled={busy} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
            <UserPlus className="h-4 w-4" />
            {busy ? 'Creating…' : 'Create login'}
          </button>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
      </form>

      {created && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
          <p className="font-semibold">Send these to the client now. The password is not shown again.</p>
          <p className="mt-2 font-mono">
            Login ID: {created.username}
            <br />
            Password: {created.password}
          </p>
          <button
            onClick={() =>
              navigator.clipboard.writeText(
                `Your ClickMineMedia flyer login\nLink: ${location.origin}/login\nLogin ID: ${created.username}\nPassword: ${created.password}`,
              )
            }
            className="mt-3 rounded-lg bg-white px-3 py-1.5 text-xs font-medium ring-1 ring-emerald-300 hover:bg-emerald-100"
          >
            Copy message
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-900/10 bg-white">
        {users.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No clients yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Login ID</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">{u.name}</td>
                  <td className="px-4 py-3 font-mono text-slate-600">{u.username}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs ${u.active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                      {u.active ? 'Active' : 'Paused'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button onClick={() => resetPassword(u)} title="Reset password" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                        <KeyRound className="h-4 w-4" />
                      </button>
                      <button onClick={() => patch(u, { active: !u.active })} title={u.active ? 'Pause access' : 'Resume access'} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                        {u.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                      </button>
                      <button onClick={() => remove(u)} title="Delete client" className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
