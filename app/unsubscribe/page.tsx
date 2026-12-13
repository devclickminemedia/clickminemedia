import type { Metadata } from 'next';
import { verifySignedValue } from '@/app/lib/portal/auth';
import UnsubscribeButton from './UnsubscribeButton';

export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function UnsubscribePage({ searchParams }: { searchParams: { e?: string; t?: string } }) {
  const email = (searchParams.e ?? '').toLowerCase();
  const valid = !!email && !!searchParams.t && verifySignedValue(`unsub:${email}`, searchParams.t);
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAF9F6] p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-900/10 bg-white p-8 text-center shadow-sm">
        <p className="text-sm font-semibold text-[#FF4B43]">Click Mine Media</p>
        {valid ? (
          <UnsubscribeButton email={email} token={searchParams.t!} />
        ) : (
          <>
            <h1 className="mt-2 text-xl font-bold text-slate-900">Link not valid</h1>
            <p className="mt-2 text-sm text-slate-500">This unsubscribe link is incomplete or has expired. Reply to any of our emails and we will remove you.</p>
          </>
        )}
      </div>
    </main>
  );
}
