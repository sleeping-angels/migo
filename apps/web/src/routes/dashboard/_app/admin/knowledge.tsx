import { createFileRoute } from '@tanstack/react-router';
import { KnowledgePage } from '@/features/info';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/admin/knowledge')({
  head: () => noindexHead('Knowledge base · MIGO'),
  component: KnowledgePage,
});
