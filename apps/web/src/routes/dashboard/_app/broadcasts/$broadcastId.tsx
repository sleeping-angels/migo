import { createFileRoute } from '@tanstack/react-router';
import { BroadcastDetailPage } from '@/features/broadcasts';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/broadcasts/$broadcastId')(
  {
    head: () => noindexHead('Broadcast · MIGO'),
    component: BroadcastDetailPage,
  },
);
