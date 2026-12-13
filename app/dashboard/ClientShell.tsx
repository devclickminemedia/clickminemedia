import PortalShell from '@/app/components/portal/PortalShell';

export default function ClientShell({ who, children }: { who: string; children: React.ReactNode }) {
  return (
    <PortalShell
      area="Flyers"
      who={who}
      loginPath="/login"
      nav={[
        { href: '/dashboard', label: 'Flyers' },
        { href: '/dashboard/branding', label: 'My branding' },
      ]}
    >
      {children}
    </PortalShell>
  );
}
