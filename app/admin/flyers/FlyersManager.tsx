'use client';

import { useEffect, useMemo, useState } from 'react';
import { Trash2, Upload, X } from 'lucide-react';
import { FOOTER_H, FLYER_H, FLYER_W, FOOTER_RATIO } from '@/app/lib/portal/compose';

interface Template {
  id: string;
  title: string;
  category: string;
  createdAt: string;
}

const input =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#FF751F] focus:outline-none focus:ring-2 focus:ring-[#FF751F]/30';

// Shows where the client's footer will cover the design.
function FooterZone() {
  return (
    <div
      className="absolute inset-x-0 bottom-0 flex items-center justify-center border-t-2 border-dashed border-white bg-slate-900/55 text-xs font-medium text-white"
      style={{ height: `${FOOTER_RATIO * 100}%` }}
    >
      Client footer area
    </div>
  );
}

export default function FlyersManager({
  initialTemplates,
  initialCategories,
}: {
  initialTemplates: Template[];
  initialCategories: string[];
}) {
  const [templates, setTemplates] = useState(initialTemplates);
  const [categories, setCategories] = useState(initialCategories);
  const [filter, setFilter] = useState<string>('All');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(initialCategories[0] ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  const [sizeNote, setSizeNote] = useState('');
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const [newCategory, setNewCategory] = useState('');

  useEffect(() => {
    if (!file) {
      setPreview(null);
      setSizeNote('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    const img = new Image();
    img.onload = () => {
      const ratio = img.naturalWidth / img.naturalHeight;
      if (Math.abs(ratio - FLYER_W / FLYER_H) > 0.01) {
        setSizeNote(
          `This image is ${img.naturalWidth}×${img.naturalHeight}. It will be cropped to 4:5. Best size: ${FLYER_W}×${FLYER_H}.`,
        );
      } else if (img.naturalWidth < FLYER_W) {
        setSizeNote(`This image is ${img.naturalWidth}×${img.naturalHeight}. It may look soft. Best size: ${FLYER_W}×${FLYER_H}.`);
      } else {
        setSizeNote('');
      }
    };
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const shown = useMemo(
    () => (filter === 'All' ? templates : templates.filter((t) => t.category === filter)),
    [templates, filter],
  );

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setMessage(null);
    const fd = new FormData();
    fd.set('title', title);
    fd.set('category', category);
    fd.set('file', file);
    const res = await fetch('/api/portal/admin/templates', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({ error: 'Upload failed (file may be over 4 MB)' }));
    setUploading(false);
    if (!res.ok || !data.ok) {
      setMessage({ kind: 'error', text: data.error || 'Upload failed' });
      return;
    }
    setTemplates((t) => [data.template, ...t]);
    setTitle('');
    setFile(null);
    setFileKey((k) => k + 1);
    setMessage({ kind: 'ok', text: `“${data.template.title}” is now live for all clients.` });
  }

  async function remove(t: Template) {
    if (!confirm(`Delete “${t.title}”? Clients will no longer see it.`)) return;
    const res = await fetch(`/api/portal/admin/templates/${t.id}`, { method: 'DELETE' });
    if (res.ok) setTemplates((list) => list.filter((x) => x.id !== t.id));
  }

  async function addCat(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/portal/admin/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newCategory }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) return alert(data.error || 'Could not add category');
    setCategories(data.categories);
    setNewCategory('');
  }

  async function removeCat(name: string) {
    if (!confirm(`Remove the “${name}” category?`)) return;
    const res = await fetch(`/api/portal/admin/categories?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.ok) return alert(data.error || 'Could not remove category');
    setCategories(data.categories);
    if (filter === name) setFilter('All');
    if (category === name) setCategory(data.categories[0] ?? '');
  }

  return (
    <div className="space-y-10">
      <section>
        <h1 className="text-2xl font-bold text-slate-900">Flyer templates</h1>
        <p className="mt-1 text-sm text-slate-500">
          Upload at {FLYER_W}×{FLYER_H} px (Instagram 4:5). Keep the bottom {FOOTER_H} px plain: each client&apos;s
          footer is placed there when they download.
        </p>
      </section>

      <section className="grid gap-6 rounded-2xl border border-slate-900/10 bg-white p-6 md:grid-cols-[1fr_240px]">
        <form onSubmit={upload} className="space-y-4">
          <h2 className="font-semibold text-slate-900">Upload a new flyer</h2>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Title</span>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Diwali greeting 2026" className={input} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Category</span>
            <select required value={category} onChange={(e) => setCategory(e.target.value)} className={input}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700">Image (PNG, JPG or WebP, under 4 MB)</span>
            <input
              key={fileKey}
              type="file"
              required
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700"
            />
          </label>
          {sizeNote && <p className="text-sm text-amber-700">{sizeNote}</p>}
          {message && (
            <p className={`text-sm ${message.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</p>
          )}
          <button
            type="submit"
            disabled={uploading || !file}
            className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            {uploading ? 'Uploading…' : 'Upload flyer'}
          </button>
        </form>

        <div>
          <p className="mb-2 text-xs font-medium text-slate-700">Preview</p>
          <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-slate-100">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full items-center justify-center p-4 text-center text-xs text-slate-400">
                Choose an image to see where the footer goes
              </div>
            )}
            <FooterZone />
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-900/10 bg-white p-6">
        <h2 className="font-semibold text-slate-900">Categories</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {categories.map((c) => (
            <span key={c} className="flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1.5 text-sm text-slate-700">
              {c}
              <button onClick={() => removeCat(c)} aria-label={`Remove ${c}`} className="rounded-full p-0.5 hover:bg-slate-200">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
          <form onSubmit={addCat} className="flex gap-2">
            <input
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="New category"
              className="rounded-full border border-slate-200 px-3 py-1 text-sm focus:border-[#FF751F] focus:outline-none"
            />
            <button disabled={!newCategory.trim()} className="rounded-full bg-slate-900 px-3 py-1 text-sm text-white disabled:opacity-40">
              Add
            </button>
          </form>
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-2 font-semibold text-slate-900">Live flyers ({templates.length})</h2>
          {['All', ...categories].map((c) => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              className={`rounded-full px-3 py-1 text-sm ${filter === c ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
            >
              {c}
            </button>
          ))}
        </div>
        {shown.length === 0 ? (
          <p className="mt-6 text-sm text-slate-500">No flyers here yet.</p>
        ) : (
          <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((t) => (
              <figure key={t.id} className="overflow-hidden rounded-xl border border-slate-900/10 bg-white">
                <div className="relative aspect-[4/5] bg-slate-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/portal/templates/${t.id}/image`} alt={t.title} loading="lazy" className="h-full w-full object-cover" />
                </div>
                <figcaption className="flex items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{t.title}</p>
                    <p className="text-xs text-slate-500">{t.category}</p>
                  </div>
                  <button onClick={() => remove(t)} aria-label={`Delete ${t.title}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </figcaption>
              </figure>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
