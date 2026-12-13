import { redirect } from 'next/navigation';
import { getUserSession } from '@/app/lib/portal/auth';
import { getFooter, listCategories, listTemplates } from '@/app/lib/portal/db';
import ClientShell from './ClientShell';
import FlyerGallery from './FlyerGallery';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const user = await getUserSession();
  if (!user) redirect('/login');
  const [templates, categories, footer] = await Promise.all([listTemplates(), listCategories(), getFooter(user.id)]);
  return (
    <ClientShell who={user.name}>
      <FlyerGallery
        templates={templates.map(({ id, title, category }) => ({ id, title, category }))}
        categories={categories}
        footer={footer}
      />
    </ClientShell>
  );
}
