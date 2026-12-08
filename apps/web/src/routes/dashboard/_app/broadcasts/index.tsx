import { createFileRoute } from '@tanstack/react-router';
import { EmergencyBroadcasts } from '@/features/broadcasts';
import { noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/dashboard/_app/broadcasts/')({
  head: () => noindexHead('Broadcasts · MIGO'),
  component: EmergencyBroadcasts,
});
