import { redirect } from 'next/navigation';
import { getAdminSession } from '@/app/lib/portal/auth';
import { listUsers, toPublic } from '@/app/lib/portal/db';
import AdminShell from '../AdminShell';
import UsersManager from './UsersManager';

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  if (!(await getAdminSession())) redirect('/admin/login');
  const users = (await listUsers()).map(toPublic);
  return (
    <AdminShell>
      <UsersManager initialUsers={users} />
    </AdminShell>
  );
}
