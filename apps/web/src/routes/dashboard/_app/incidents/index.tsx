import { createFileRoute } from '@tanstack/react-router';
import { IncidentsWorkspace } from '@/features/triage';
import { parseIncidentsSearch } from '@/features/triage/routing';
import { noindexHead } from '@/lib/seo';

// /dashboard/incidents: the reports as a feed, a table or a board, with the selected report's quick view.
export const Route = createFileRoute('/dashboard/_app/incidents/')({
  head: () => noindexHead('Incidents · MIGO'),
  // ?view, ?search, ?sort and ?page pick the view, search, order and page; ?report picks the quick view's report; the rest are filters.
  validateSearch: parseIncidentsSearch,
  component: function IncidentsPage() {
    const { report, view, search, sort, page, ...filters } = Route.useSearch();
    return (
      <IncidentsWorkspace
        selectedId={report}
        view={view}
        search={search}
        sort={sort}
        filters={filters}
        page={page}
      />
    );
  },
});
