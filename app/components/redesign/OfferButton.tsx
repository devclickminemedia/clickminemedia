'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import { isQuoteLive } from './quotation';

// Nav button to the 1-week website quotation. Hidden on the server and after the quotation expires.
export function useQuoteLive() {
  const [live, setLive] = useState(false);
  useEffect(() => {
    const check = () => setLive(isQuoteLive());
    check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, []);
  return live;
}

export default function OfferButton({ className = '', onOpen }: { className?: string; onOpen?: () => void }) {
  const live = useQuoteLive();
  if (!live) return null;
  return (
    <Link href="/quotation" className={`rd-offer-btn ${className}`} onClick={() => onOpen?.()}>
      <FileText aria-hidden /> <span>Quotation</span><i aria-hidden />
    </Link>
  );
}
