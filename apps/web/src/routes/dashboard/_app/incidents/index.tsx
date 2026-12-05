import { createFileRoute } from '@tanstack/react-router';
import { IncidentsWorkspace, parseIncidentsSearch } from '@/features/triage';

// /dashboard/incidents: the feed, with the selected report's quick view beside it.
export const Route = createFileRoute('/dashboard/_app/incidents/')({
  // ?sort and ?dir pick the order; ?report picks the quick view's report.
  validateSearch: parseIncidentsSearch,
  component: function IncidentsPage() {
    const { report, sort, dir } = Route.useSearch();
    return <IncidentsWorkspace selectedId={report} sort={sort} dir={dir} />;
  },
});
