'use client';

import { usePathname } from 'next/navigation';

// Hides marketing-site extras (contact bar, cookie banner, lead popup) on the
// private flyer portal pages.
const PORTAL_PREFIXES = ['/admin', '/login', '/dashboard', '/unsubscribe'];

export function isPortalPath(path: string | null) {
  return !!path && PORTAL_PREFIXES.some((p) => path === p || path.startsWith(p + '/'));
}

export default function MarketingOnly({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return isPortalPath(pathname) ? null : <>{children}</>;
}
