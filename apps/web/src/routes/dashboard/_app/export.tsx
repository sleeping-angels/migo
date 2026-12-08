import { createFileRoute } from '@tanstack/react-router';
import { ExportPage } from '@/features/compliance';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/export')({
  head: () => noindexHead('Export · MIGO'),
  component: ExportPage,
});
