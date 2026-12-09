import { createFileRoute } from '@tanstack/react-router';
import { IncidentsMap } from '@/features/map';
import { noindexHead } from '@/lib/seo';

/* The sitemap's /map, under the dashboard's sign-in guard. */
export const Route = createFileRoute('/dashboard/_app/map')({
  head: () => noindexHead('Map · MIGO'),
  // ?report=<id> centers the map on that report, e.g. from a location link;
  // ?lng=&lat=&place= pins a place, such as a resident's home.
  validateSearch: (
    search,
  ): { report?: string; lng?: number; lat?: number; place?: string } => ({
    report: typeof search.report === 'string' ? search.report : undefined,
    lng: typeof search.lng === 'number' ? search.lng : undefined,
    lat: typeof search.lat === 'number' ? search.lat : undefined,
    place: typeof search.place === 'string' ? search.place : undefined,
  }),
  component: function MapPage() {
    const { report, lng, lat, place } = Route.useSearch();
    return (
      <IncidentsMap
        focusId={report}
        focusPlace={
          lng !== undefined && lat !== undefined
            ? { label: place ?? 'Pinned place', point: { lng, lat } }
            : undefined
        }
      />
    );
  },
});
