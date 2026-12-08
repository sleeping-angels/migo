import { createFileRoute } from '@tanstack/react-router';
import { RouteError } from '@/components/route-error';
import { AdvisoryPage } from '@/features/broadcasts';
import { broadcastQueries } from '@/features/broadcasts/routing';
import { advisoryHead, noindexHead } from '@/lib/seo';

export const Route = createFileRoute('/_resident/advisories/$advisoryId')({
  loader: ({ context: { queryClient }, params }) =>
    queryClient.ensureQueryData(
      broadcastQueries.publicDetail(params.advisoryId),
    ),
  head: ({ loaderData }) =>
    loaderData
      ? advisoryHead(loaderData)
      : noindexHead('Advisory · MDRRMO Miagao'),
  component: AdvisoryPage,
  errorComponent: RouteError,
});
