import { createFileRoute } from '@tanstack/react-router';
import { OfficeInfoEditorPage } from '@/features/info';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/admin/office')({
  head: () => noindexHead('Office info · MIGO'),
  component: OfficeInfoEditorPage,
});
