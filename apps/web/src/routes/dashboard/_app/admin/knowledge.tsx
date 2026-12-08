import { createFileRoute } from '@tanstack/react-router';
import { KnowledgePage } from '@/features/info';

export const Route = createFileRoute('/dashboard/_app/admin/knowledge')({
  component: KnowledgePage,
});
