import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Quotation | Click Mine Media',
  description: 'Website, Android app and iOS app quotation from Click Mine Media. Valid for one week.',
  robots: { index: false, follow: false },
};

export default function QuotationLayout({ children }: { children: React.ReactNode }) {
  return children;
}
