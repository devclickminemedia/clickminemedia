'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, Gift, X } from 'lucide-react';
import { CALENDLY_URL, openCalendly } from './data';

// Limited-time offer. Shows from OFFER_START and disappears on its own after OFFER_END (IST).
const OFFER_START = new Date('2026-12-14T00:00:00+05:30').getTime();
const OFFER_END = new Date('2026-12-20T23:59:59+05:30').getTime();

export function useOfferLive() {
  const [live, setLive] = useState(false); // false on the server: no hydration mismatch, nothing after expiry
  useEffect(() => {
    const check = () => { const now = Date.now(); setLive(now >= OFFER_START && now <= OFFER_END); };
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, []);
  return live;
}

function daysLeft() {
  const d = Math.ceil((OFFER_END - Date.now()) / 86_400_000);
  return d <= 1 ? 'Last day' : `${d} days left`;
}

function OfferModal({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); prev?.focus(); };
  }, [onClose]);

  const host = document.querySelector('.rd-root') ?? document.body;
  return createPortal(
    <div className="rd-offer-backdrop" onClick={onClose}>
      <div className="rd-offer-card" role="dialog" aria-modal="true" aria-labelledby="rd-offer-title" onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} className="rd-offer-close" onClick={onClose} aria-label="Close offer"><X /></button>
        <div className="rd-offer-head">
          <span className="rd-offer-tag">Limited-time offer · {daysLeft()}</span>
          <h2 id="rd-offer-title">Website + Android + iOS app</h2>
          <div className="rd-offer-price">
            <strong>₹1,25,000</strong>
            <span>Final price depends on features</span>
          </div>
        </div>
        <div className="rd-offer-body">
          <p className="rd-offer-free">Free for 3 months</p>
          <ul>
            <li><Check aria-hidden /><span><b>Social media handling</b> — Instagram, Facebook, YouTube. 20 posts a month: images, AI videos, reels <em>(worth ₹75,000)</em></span></li>
            <li><Check aria-hidden /><span><b>SEO &amp; AI search</b> — keywords for Google and AI answers, blogs with FAQs and backlinks</span></li>
            <li><Check aria-hidden /><span><b>Up to 3 website changes</b> every month</span></li>
          </ul>
          <a href={CALENDLY_URL} target="_blank" rel="noopener noreferrer" className="rd-btn rd-btn-lime rd-offer-cta"
             onClick={(e) => { onClose(); openCalendly(e); }}>
            Claim this offer <ArrowUpRight aria-hidden />
          </a>
          <p className="rd-offer-fine">Book by 20 December 2026. Free services last 3 months; regular charges apply after.</p>
        </div>
      </div>
    </div>,
    host
  );
}

export default function OfferButton({ className = '', onOpen }: { className?: string; onOpen?: () => void }) {
  const live = useOfferLive();
  const [open, setOpen] = useState(false);
  if (!live) return null;
  return (
    <>
      <button className={`rd-offer-btn ${className}`} onClick={() => { onOpen?.(); setOpen(true); }} aria-haspopup="dialog">
        <Gift aria-hidden /> <span>Offer</span><i aria-hidden />
      </button>
      {open && <OfferModal onClose={() => setOpen(false)} />}
    </>
  );
}
