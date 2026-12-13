import { redirect } from 'next/navigation';
import { getAdminSession } from '@/app/lib/portal/auth';
import LoginForm from '@/app/components/portal/LoginForm';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage() {
  if (await getAdminSession()) redirect('/admin/flyers');
  return (
    <LoginForm
      title="Admin sign in"
      subtitle="Manage flyer templates and client accounts."
      endpoint="/api/portal/auth/admin-login"
      idField="email"
      idLabel="Admin email"
      idType="email"
      redirectTo="/admin/flyers"
    />
  );
}
