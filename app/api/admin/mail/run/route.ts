import { NextResponse } from 'next/server';
import { jsonError, requireAdmin } from '@/app/lib/portal/http';
import { runMailQueue } from '@/app/lib/mail/runner';

export const maxDuration = 60;

// "Send now" button: does one sending round right away instead of waiting for the minute timer.
export async function POST() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    return NextResponse.json({ ok: true, ...(await runMailQueue({ budgetMs: 40_000 })) });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
