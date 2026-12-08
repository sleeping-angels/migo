import { createFileRoute } from '@tanstack/react-router';
import { OfficeInfoEditorPage } from '@/features/info';

export const Route = createFileRoute('/dashboard/_app/admin/office')({
  component: OfficeInfoEditorPage,
});
