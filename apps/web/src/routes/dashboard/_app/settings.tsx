import { createFileRoute } from '@tanstack/react-router';
import { SettingsPage } from '@/features/auth';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/settings')({
  head: () => noindexHead('Settings · MIGO'),
  component: SettingsPage,
});
