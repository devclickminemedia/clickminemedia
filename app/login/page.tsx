import { redirect } from 'next/navigation';
import { getUserSession } from '@/app/lib/portal/auth';
import LoginForm from '@/app/components/portal/LoginForm';

export const dynamic = 'force-dynamic';

export default async function ClientLoginPage() {
  if (await getUserSession()) redirect('/dashboard');
  return (
    <LoginForm
      title="Flyer library"
      subtitle="Sign in with the login ID and password Click Mine Media gave you."
      endpoint="/api/portal/auth/login"
      idField="username"
      idLabel="Login ID"
      idType="text"
      redirectTo="/dashboard"
    />
  );
}
