import { createFileRoute } from '@tanstack/react-router';
import { AgenciesPage } from '@/features/admin';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/admin/agencies')({
  head: () => noindexHead('Agencies · MIGO'),
  component: AgenciesPage,
});
