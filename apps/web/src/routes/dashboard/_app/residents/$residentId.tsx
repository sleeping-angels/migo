import { createFileRoute } from '@tanstack/react-router';
import { ResidentProfilePage } from '@/features/residents';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/residents/$residentId')({
  head: () => noindexHead('Resident · MIGO'),
  component: ResidentProfilePage,
});
