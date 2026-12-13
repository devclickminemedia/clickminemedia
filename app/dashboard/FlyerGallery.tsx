'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  FOOTER_RATIO,
  composeFlyer,
  downloadCanvas,
  hasFooterContent,
  loadFooterAssets,
  renderFooterCanvas,
  type ClientFooter,
  type FooterAssets,
} from '@/app/lib/portal/compose';

interface Template {
  id: string;
  title: string;
  category: string;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'flyer';

export default function FlyerGallery({
  templates,
  categories,
  footer,
}: {
  templates: Template[];
  categories: string[];
  footer: ClientFooter;
}) {
  const [filter, setFilter] = useState('All');
  const [assets, setAssets] = useState<FooterAssets | null>(null);
  const [footerPreview, setFooterPreview] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const ready = hasFooterContent(footer);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      try {
        if (document.fonts?.ready) await document.fonts.ready;
        const a = await loadFooterAssets(footer);
        if (cancelled) return;
        setAssets(a);
        setFooterPreview(renderFooterCanvas(footer, a).toDataURL('image/png'));
      } catch {
        if (!cancelled) setError('Your branding could not be loaded. Open “My branding” and save it again.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [footer, ready]);

  const used = useMemo(() => new Set(templates.map((t) => t.category)), [templates]);
  const tabs = ['All', ...categories.filter((c) => used.has(c))];
  const shown = filter === 'All' ? templates : templates.filter((t) => t.category === filter);

  async function download(t: Template) {
    if (!assets) return;
    setBusyId(t.id);
    setError('');
    try {
      const canvas = await composeFlyer(`/api/portal/templates/${t.id}/image`, footer, assets);
      await downloadCanvas(canvas, `${slug(t.title)}.png`);
    } catch {
      setError('Download failed. Please try again.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Your flyers</h1>
        <p className="mt-1 text-sm text-slate-500">
          Every flyer downloads at 1080×1350 (Instagram 4:5) with your branding at the bottom.
        </p>
      </div>

      {!ready && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          <p className="font-semibold">Add your branding first</p>
          <p className="mt-1">Your logo and contact details go at the bottom of every flyer. Set them up once.</p>
          <Link href="/dashboard/branding" className="mt-3 inline-block rounded-lg bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-800">
            Set up my branding
          </Link>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {tabs.length > 2 && (
        <div className="flex flex-wrap gap-2">
          {tabs.map((c) => (
            <button
              key={c}
              onClick={() => setFilter(c)}
              className={`rounded-full px-3 py-1 text-sm ${filter === c ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
            >
              {c}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <p className="text-sm text-slate-500">No flyers yet. New ones will appear here.</p>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((t) => (
            <figure key={t.id} className="overflow-hidden rounded-xl border border-slate-900/10 bg-white">
              <div className="relative aspect-[4/5] bg-slate-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/portal/templates/${t.id}/image`} alt={t.title} loading="lazy" className="h-full w-full object-cover" />
                {footerPreview && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={footerPreview} alt="" className="absolute inset-x-0 bottom-0 w-full" style={{ height: `${FOOTER_RATIO * 100}%` }} />
                )}
              </div>
              <figcaption className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">{t.title}</p>
                  <p className="text-xs text-slate-500">{t.category}</p>
                </div>
                <button
                  onClick={() => download(t)}
                  disabled={!assets || busyId === t.id}
                  title={ready ? 'Download' : 'Add your branding first'}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                  {busyId === t.id ? '…' : 'PNG'}
                </button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
