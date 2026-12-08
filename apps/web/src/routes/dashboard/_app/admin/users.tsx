import { createFileRoute } from '@tanstack/react-router';
import { UsersPage } from '@/features/admin';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/admin/users')({
  head: () => noindexHead('Users · MIGO'),
  component: UsersPage,
});
