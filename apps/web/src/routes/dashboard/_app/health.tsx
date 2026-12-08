import { createFileRoute } from '@tanstack/react-router';
import { HealthPage } from '@/features/health';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/health')({
  head: () => noindexHead('System health · MIGO'),
  component: HealthPage,
});
