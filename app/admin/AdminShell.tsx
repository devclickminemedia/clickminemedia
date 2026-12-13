import PortalShell from '@/app/components/portal/PortalShell';

export default function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <PortalShell
      area="Admin"
      who={process.env.ADMIN_EMAIL ?? 'Admin'}
      loginPath="/admin/login"
      nav={[
        { href: '/admin/flyers', label: 'Flyers' },
        { href: '/admin/mailing', label: 'Mailing' },
        { href: '/admin/users', label: 'Clients' },
      ]}
    >
      {children}
    </PortalShell>
  );
}
