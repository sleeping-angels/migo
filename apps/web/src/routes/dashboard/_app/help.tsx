import { createFileRoute } from '@tanstack/react-router';
import { HelpPage } from '@/features/admin';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/help')({
  head: () => noindexHead('Help · MIGO'),
  component: HelpPage,
});
