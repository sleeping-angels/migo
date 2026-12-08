import { createFileRoute } from '@tanstack/react-router';
import { AboutPage } from '@/features/info';
import { pageHead } from '@/lib/seo';

export const Route = createFileRoute('/_resident/about')({
  head: () => pageHead('/about'),
  component: AboutPage,
});
