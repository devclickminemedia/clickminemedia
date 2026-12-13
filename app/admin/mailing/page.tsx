import { redirect } from 'next/navigation';
import { getAdminSession } from '@/app/lib/portal/auth';
import { mailMode } from '@/app/lib/mail/table';
import AdminShell from '../AdminShell';
import MailingApp from './MailingApp';

export const dynamic = 'force-dynamic';

export default async function MailingPage() {
  if (!(await getAdminSession())) redirect('/admin/login');
  return (
    <AdminShell>
      <MailingApp localMode={mailMode() === 'local'} fromAddress={process.env.MAIL_FROM ?? ''} />
    </AdminShell>
  );
}
