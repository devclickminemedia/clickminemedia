'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';

interface NavItem {
  href: string;
  label: string;
}

export default function PortalShell({
  area,
  who,
  nav,
  loginPath,
  children,
}: {
  area: string;
  who: string;
  nav: NavItem[];
  loginPath: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await fetch('/api/portal/auth/logout', { method: 'POST' });
    router.push(loginPath);
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6]">
      <header className="sticky top-0 z-20 border-b border-slate-900/10 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <div className="flex items-baseline gap-2">
            <span className="text-base font-bold text-slate-900">ClickMineMedia</span>
            <span className="text-sm text-slate-500">{area}</span>
          </div>
          <nav className="flex gap-1">
            {nav.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-sm text-slate-500 sm:inline">{who}</span>
            <button
              onClick={logout}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
