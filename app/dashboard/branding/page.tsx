import { redirect } from 'next/navigation';
import { getUserSession } from '@/app/lib/portal/auth';
import { getFooter, listTemplates } from '@/app/lib/portal/db';
import ClientShell from '../ClientShell';
import BrandingEditor from './BrandingEditor';

export const dynamic = 'force-dynamic';

export default async function BrandingPage() {
  const user = await getUserSession();
  if (!user) redirect('/login');
  const [footer, templates] = await Promise.all([getFooter(user.id), listTemplates()]);
  return (
    <ClientShell who={user.name}>
      <BrandingEditor initialFooter={footer} sampleTemplateId={templates[0]?.id ?? null} />
    </ClientShell>
  );
}
