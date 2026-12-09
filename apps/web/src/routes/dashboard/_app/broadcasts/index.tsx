import { createFileRoute } from '@tanstack/react-router';
import { EmergencyBroadcasts } from '@/features/broadcasts';
import { parseBroadcastsSearch } from '@/features/broadcasts/routing';
import { noindexHead } from '@/lib/seo';

// /dashboard/broadcasts: compose a broadcast beside the ones already sent.
export const Route = createFileRoute('/dashboard/_app/broadcasts/')({
  head: () => noindexHead('Broadcasts · MIGO'),
  // ?search, ?sort and ?page pick the sent list's search, order and page; the rest are filters.
  validateSearch: parseBroadcastsSearch,
  component: function BroadcastsPage() {
    return <EmergencyBroadcasts params={Route.useSearch()} />;
  },
});
