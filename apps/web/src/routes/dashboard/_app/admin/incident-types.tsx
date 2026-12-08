import { createFileRoute } from '@tanstack/react-router';
import { IncidentTypesPage } from '@/features/admin';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/admin/incident-types')({
  head: () => noindexHead('Incident types · MIGO'),
  component: IncidentTypesPage,
});
