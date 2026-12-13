import { redirect } from 'next/navigation';
import { getAdminSession } from '@/app/lib/portal/auth';
import { listCategories, listTemplates } from '@/app/lib/portal/db';
import AdminShell from '../AdminShell';
import FlyersManager from './FlyersManager';

export const dynamic = 'force-dynamic';

export default async function AdminFlyersPage() {
  if (!(await getAdminSession())) redirect('/admin/login');
  const [templates, categories] = await Promise.all([listTemplates(), listCategories()]);
  return (
    <AdminShell>
      <FlyersManager initialTemplates={templates} initialCategories={categories} />
    </AdminShell>
  );
}
