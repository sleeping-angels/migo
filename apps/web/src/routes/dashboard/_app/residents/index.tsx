import { ResidentsDirectory } from '@/features/residents';
import { createFileRoute } from '@tanstack/react-router';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/residents/')({
  head: () => noindexHead('Residents · MIGO'),
  component: ResidentsDirectory,
});
