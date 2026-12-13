'use client';

import { useEffect, useRef, useState } from 'react';
import { ImageUp, Trash2 } from 'lucide-react';
import {
  FLYER_H,
  FLYER_W,
  FOOTER_H,
  drawCover,
  drawFooter,
  loadFooterAssets,
  loadImage,
  type ClientFooter,
  type ClientFooterForm,
  type FooterAssets,
} from '@/app/lib/portal/compose';

const input =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#FF751F] focus:outline-none focus:ring-2 focus:ring-[#FF751F]/30';

const TEXT_FIELDS: { key: keyof ClientFooterForm; label: string; placeholder: string }[] = [
  { key: 'businessName', label: 'Business name', placeholder: 'Sharma Sweets' },
  { key: 'tagline', label: 'Tagline (optional)', placeholder: 'Pure ghee since 1985' },
  { key: 'phone', label: 'Phone / WhatsApp', placeholder: '+91 98765 43210' },
  { key: 'email', label: 'Email (optional)', placeholder: 'hello@sharmasweets.in' },
  { key: 'website', label: 'Website or Instagram', placeholder: 'sharmasweets.in' },
  { key: 'address', label: 'Address (optional)', placeholder: 'MG Road, Pune' },
];

export default function BrandingEditor({
  initialFooter,
  sampleTemplateId,
}: {
  initialFooter: ClientFooter;
  sampleTemplateId: string | null;
}) {
  const [saved, setSaved] = useState(initialFooter); // what the server has
  const [mode, setMode] = useState(initialFooter.mode);
  const [form, setForm] = useState(initialFooter.form);
  const [assets, setAssets] = useState<FooterAssets>({ strip: null, logo: null });
  const [sample, setSample] = useState<HTMLImageElement | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Load the uploaded strip and logo whenever the saved record changes.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      saved.imageKey ? loadFooterAssets({ ...saved, mode: 'image' }) : Promise.resolve({ strip: null, logo: null }),
      saved.form.logoKey ? loadFooterAssets({ ...saved, mode: 'form' }) : Promise.resolve({ strip: null, logo: null }),
    ])
      .then(([a, b]) => !cancelled && setAssets({ strip: a.strip, logo: b.logo }))
      .catch(() => !cancelled && setStatus({ kind: 'error', text: 'Could not load your uploaded images.' }));
    return () => {
      cancelled = true;
    };
  }, [saved]);

  useEffect(() => {
    if (sampleTemplateId) loadImage(`/api/portal/templates/${sampleTemplateId}/image`).then(setSample).catch(() => {});
  }, [sampleTemplateId]);

  // Live preview of a full flyer with the current (unsaved) branding.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const draw = () => {
      ctx.clearRect(0, 0, FLYER_W, FLYER_H);
      if (sample) {
        drawCover(ctx, sample, 0, 0, FLYER_W, FLYER_H);
      } else {
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(0, 0, FLYER_W, FLYER_H);
        ctx.fillStyle = '#94A3B8';
        ctx.font = "500 44px 'Rubik', system-ui, sans-serif";
        ctx.textAlign = 'center';
        ctx.fillText('Flyer design', FLYER_W / 2, (FLYER_H - FOOTER_H) / 2);
        ctx.textAlign = 'left';
      }
      drawFooter(ctx, { ...saved, mode, form }, assets, FLYER_H - FOOTER_H);
    };
    draw();
    document.fonts?.ready.then(draw);
  }, [sample, saved, mode, form, assets]);

  async function upload(kind: 'image' | 'logo', file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setStatus(null);
    const fd = new FormData();
    fd.set('kind', kind);
    fd.set('file', file);
    const res = await fetch('/api/portal/footer/upload', { method: 'POST', body: fd });
    const data = await res.json().catch(() => ({ error: 'Upload failed (file may be over 4 MB)' }));
    setBusy(false);
    if (!res.ok || !data.ok) return setStatus({ kind: 'error', text: data.error || 'Upload failed' });
    setSaved(data.footer);
    if (kind === 'image') setMode('image');
    setForm((f) => ({ ...f, logoKey: data.footer.form.logoKey }));
    setStatus({ kind: 'ok', text: kind === 'image' ? 'Footer image uploaded and in use.' : 'Logo uploaded. Press Save to keep your details.' });
  }

  async function removeUpload(kind: 'image' | 'logo') {
    const res = await fetch(`/api/portal/footer/upload?kind=${kind}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok || !data.ok) return setStatus({ kind: 'error', text: data.error || 'Could not remove' });
    setSaved(data.footer);
    setMode(data.footer.mode);
    setForm((f) => ({ ...f, logoKey: data.footer.form.logoKey }));
  }

  async function save() {
    setBusy(true);
    setStatus(null);
    const res = await fetch('/api/portal/footer', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, form }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok || !data.ok) return setStatus({ kind: 'error', text: data.error || 'Could not save' });
    setSaved(data.footer);
    setStatus({ kind: 'ok', text: 'Saved. All your flyers now download with this branding.' });
  }

  const tab = (m: 'form' | 'image', label: string) => (
    <button
      type="button"
      onClick={() => setMode(m)}
      className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My branding</h1>
          <p className="mt-1 text-sm text-slate-500">This strip is added to the bottom of every flyer you download.</p>
        </div>

        <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {tab('form', 'Fill in my details')}
          {tab('image', 'Upload my own footer')}
        </div>

        {mode === 'form' ? (
          <div className="space-y-4 rounded-2xl border border-slate-900/10 bg-white p-6">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl bg-slate-100">
                {saved.form.logoKey ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/portal/footer/image?kind=logo&v=${encodeURIComponent(saved.updatedAt)}`} alt="Your logo" className="h-full w-full object-contain" />
                ) : (
                  <span className="text-xs text-slate-400">No logo</span>
                )}
              </div>
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50">
                  <ImageUp className="h-4 w-4" />
                  {saved.form.logoKey ? 'Change logo' : 'Upload logo'}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => upload('logo', e.target.files?.[0])} />
                </label>
                {saved.form.logoKey && (
                  <button onClick={() => removeUpload('logo')} className="flex items-center gap-1 text-xs text-slate-500 hover:text-red-600">
                    <Trash2 className="h-3.5 w-3.5" /> Remove logo
                  </button>
                )}
              </div>
            </div>
            <p className="text-xs text-slate-500">A square PNG with a transparent background looks best.</p>

            <div className="grid gap-4 sm:grid-cols-2">
              {TEXT_FIELDS.map((f) => (
                <label key={f.key} className="block">
                  <span className="mb-1.5 block text-xs font-medium text-slate-700">{f.label}</span>
                  <input
                    maxLength={90}
                    value={(form[f.key] as string) ?? ''}
                    onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}
                    placeholder={f.placeholder}
                    className={input}
                  />
                </label>
              ))}
            </div>

            <div className="flex flex-wrap gap-6">
              {(
                [
                  ['bg', 'Background'],
                  ['fg', 'Text'],
                  ['accent', 'Accent'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="color" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="h-9 w-12 cursor-pointer rounded border border-slate-200" />
                  {label}
                </label>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4 rounded-2xl border border-slate-900/10 bg-white p-6">
            <p className="text-sm text-slate-600">
              Design your footer at <span className="font-semibold">{FLYER_W}×{FOOTER_H} px</span> with your logo, contact
              details and anything else you want shown. Other sizes are cropped to fit.
            </p>
            {saved.imageKey && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/portal/footer/image?kind=image&v=${encodeURIComponent(saved.updatedAt)}`} alt="Your footer" className="w-full rounded-lg ring-1 ring-slate-200" />
            )}
            <div className="flex items-center gap-4">
              <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800">
                <ImageUp className="h-4 w-4" />
                {saved.imageKey ? 'Replace footer image' : 'Upload footer image'}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy} onChange={(e) => upload('image', e.target.files?.[0])} />
              </label>
              {saved.imageKey && (
                <button onClick={() => removeUpload('image')} className="flex items-center gap-1 text-sm text-slate-500 hover:text-red-600">
                  <Trash2 className="h-4 w-4" /> Remove
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center gap-4">
          <button
            onClick={save}
            disabled={busy || (mode === 'image' && !saved.imageKey)}
            className="rounded-xl bg-[#FF4B43] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#e8423b] disabled:opacity-50"
          >
            {busy ? 'Saving…' : 'Save branding'}
          </button>
          {status && <p className={`text-sm ${status.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{status.text}</p>}
        </div>
      </div>

      <div className="lg:sticky lg:top-24 lg:self-start">
        <p className="mb-2 text-xs font-medium text-slate-700">Preview</p>
        <canvas ref={canvasRef} width={FLYER_W} height={FLYER_H} className="aspect-[4/5] w-full rounded-xl shadow-sm ring-1 ring-slate-900/10" />
      </div>
    </div>
  );
}
