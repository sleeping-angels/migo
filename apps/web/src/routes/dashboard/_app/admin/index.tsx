import { createFileRoute, redirect } from '@tanstack/react-router';
import { noindexHead } from '@/lib/seo';

// No admin landing page in the design; Users is the first admin page.
export const Route = createFileRoute('/dashboard/_app/admin/')({
  head: () => noindexHead('Admin · MIGO'),
  beforeLoad: () => {
    throw redirect({ to: '/dashboard/admin/users' });
  },
});
