// Website quotation validity window (IST). Valid for 1 week; the nav button and page expire on their own.
export const QUOTE_FROM = new Date('2026-12-15T00:00:00+05:30');
export const QUOTE_UNTIL = new Date('2026-12-21T23:59:59+05:30');

export const fmtDate = (d: Date) =>
  d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

export const isQuoteLive = (now = Date.now()) => now >= QUOTE_FROM.getTime() && now <= QUOTE_UNTIL.getTime();
