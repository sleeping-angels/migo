import { createFileRoute } from '@tanstack/react-router';
import { IncidentsWorkspace, parseIncidentsSearch } from '@/features/triage';

// /dashboard/incidents: the reports as a feed, a table or a board, with the selected report's quick view.
export const Route = createFileRoute('/dashboard/_app/incidents/')({
  // ?view, ?sort and ?dir pick the view and order; ?report picks the quick view's report.
  validateSearch: parseIncidentsSearch,
  component: function IncidentsPage() {
    const { report, view, sort, dir } = Route.useSearch();
    return (
      <IncidentsWorkspace
        selectedId={report}
        view={view}
        sort={sort}
        dir={dir}
      />
    );
  },
});
