import type { ReportFeedItem } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowDownUp, SearchIcon } from 'lucide-react';
import { cn } from 'cn';
import { useState, type ReactNode } from 'react';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { LoadError } from '@/components/load-error';
import { ResidentLabel } from '@/components/resident-label';
import { LocationLabel } from '@/components/location-label';
import { LiveStatus } from '@/features/realtime';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { ReportDetails, SelectReportPrompt } from './report-details';
import { ReportBoard } from './report-board';
import { ReportTable } from './report-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatLocation, formatTimeAgo, label } from '@/lib/format';
import { useNow } from '../hooks/use-now';
import type {
  IncidentsSearch,
  IncidentView,
  ReportSort,
  SortDir,
} from '../lib/incidents-search';
import { isNewReport } from '../lib/is-new-report';
import { matchesSearch } from '../lib/match-report';
import { sortReports } from '../lib/sort-reports';
import { reportQueries } from '../queries';

/** Sort menu choices: a field and a direction, as `?sort=` and `?dir=` hold them. */
const SORT_OPTIONS: { label: string; sort: ReportSort; dir: SortDir }[] = [
  { label: 'Newest', sort: 'received', dir: 'desc' },
  { label: 'Oldest', sort: 'received', dir: 'asc' },
  { label: 'Most severe', sort: 'severity', dir: 'desc' },
  { label: 'Least severe', sort: 'severity', dir: 'asc' },
  { label: 'Type A–Z', sort: 'type', dir: 'asc' },
  { label: 'Type Z–A', sort: 'type', dir: 'desc' },
];

/**
 * `/dashboard/incidents`: the reports as a feed, a table or a board (`?view=`),
 * sorted by `?sort=` and `?dir=`. The quick view of `selectedId` (from
 * `?report=`) always sits beside the feed, and beside the table or board once
 * a report is picked.
 */
export function IncidentsWorkspace({
  selectedId,
  view = 'feed',
  sort = 'received',
  dir = 'desc',
}: {
  selectedId?: string;
  view?: IncidentView;
  sort?: ReportSort;
  dir?: SortDir;
}) {
  const [search, setSearch] = useState('');
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const sortLabel = SORT_OPTIONS.find(
    (option) => option.sort === sort && option.dir === dir,
  )?.label;

  // Changes some search params and keeps the rest.
  function setSearchParams(params: IncidentsSearch) {
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, ...params }),
    });
  }

  const list = (
    <section aria-label="Reports" className="h-full overflow-y-auto">
      <Reports search={search} sort={sort} dir={dir}>
        {(reports) => <ReportList reports={reports} selectedId={selectedId} />}
      </Reports>
    </section>
  );
  const table = (
    <section aria-label="Reports" className="h-full overflow-auto">
      <Reports search={search} sort={sort} dir={dir}>
        {(reports) => (
          <ReportTable
            reports={reports}
            sort={sort}
            dir={dir}
            selectedId={selectedId}
          />
        )}
      </Reports>
    </section>
  );
  const board = (
    <section aria-label="Reports" className="h-full overflow-hidden">
      <Reports search={search} sort={sort} dir={dir}>
        {(reports) => <ReportBoard reports={reports} selectedId={selectedId} />}
      </Reports>
    </section>
  );
  const quickView = selectedId ? (
    <ReportDetails reportId={selectedId} />
  ) : (
    <SelectReportPrompt />
  );

  return (
    // Fills main on wide screens so only the panes scroll, never the page.
    <div className="flex flex-col gap-4 md:h-full">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs
          value={view}
          onValueChange={(value) =>
            setSearchParams({ view: value as IncidentView })
          }
        >
          <TabsList>
            <TabsTrigger value="feed">Feed</TabsTrigger>
            <TabsTrigger value="table">Table</TabsTrigger>
            <TabsTrigger value="board">Board</TabsTrigger>
          </TabsList>
        </Tabs>
        <InputGroup className="w-full sm:w-72">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search incidents"
            placeholder="Search incidents"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" />}>
            <ArrowDownUp /> Sort: {sortLabel}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={sortLabel}
              onValueChange={(value) => {
                const option = SORT_OPTIONS.find((o) => o.label === value);
                if (option)
                  setSearchParams({ sort: option.sort, dir: option.dir });
              }}
            >
              {SORT_OPTIONS.map((option) => (
                <DropdownMenuRadioItem key={option.label} value={option.label}>
                  {option.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <LiveStatus className="ml-auto" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border bg-card">
        {view !== 'feed' ? (
          // The pane opens only once a row or card is picked, and never on a phone.
          selectedId && !isMobile ? (
            // Keyed apart from the feed's group, so it doesn't inherit the feed's 30/70.
            <ResizablePanelGroup key="pane" orientation="horizontal">
              <ResizablePanel defaultSize="40" minSize="40">
                {view === 'table' ? table : board}
              </ResizablePanel>
              <ResizableHandle withHandle />
              {/* Opens at its widest, 60%, so the table shows up to Barangay. */}
              <ResizablePanel defaultSize="60" minSize="25" maxSize="60">
                <ReportDetails
                  reportId={selectedId}
                  onClose={() => setSearchParams({ report: undefined })}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : view === 'table' ? (
            table
          ) : (
            board
          )
        ) : isMobile ? (
          <div className="flex flex-col divide-y">
            {list}
            {quickView}
          </div>
        ) : (
          <ResizablePanelGroup key="feed" orientation="horizontal">
            <ResizablePanel defaultSize="30" minSize="20">
              {list}
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize="70" minSize="40">
              {quickView}
            </ResizablePanel>
          </ResizablePanelGroup>
        )}
      </div>
    </div>
  );
}

/**
 * Loads the reports, then searches and sorts them for `children` to draw.
 * Loading, error and empty states are the same for every view.
 */
function Reports({
  search,
  sort,
  dir,
  children,
}: {
  search: string;
  sort: ReportSort;
  dir: SortDir;
  children: (reports: ReportFeedItem[]) => ReactNode;
}) {
  const { data, isPending, isError, refetch } = useQuery(reportQueries.feed());

  if (isPending) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading reports"
        className="flex flex-col gap-3 p-4"
      >
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-4">
        <LoadError what="reports" onRetry={() => void refetch()} />
      </div>
    );
  }

  const shown = data.filter((report) => matchesSearch(report, search));

  if (!shown.length) {
    return (
      <p className="p-4 text-sm text-muted-foreground">
        {data.length ? 'No reports match your search' : 'No reports yet'}
      </p>
    );
  }

  return children(sortReports(shown, sort, dir));
}

/** The feed; each item opens its report's quick view beside the list. */
function ReportList({
  reports,
  selectedId,
}: {
  reports: ReportFeedItem[];
  selectedId?: string;
}) {
  // Rerender every minute so "New" and "5 minutes ago" stay true.
  const now = useNow();

  return (
    <ul className="divide-y">
      {reports.map((report) => (
        <li key={report.id}>
          <ReportItem
            report={report}
            now={now}
            selected={report.id === selectedId}
          />
        </li>
      ))}
    </ul>
  );
}

/** "No victims reported", "1 victim", "3 victims". */
function victimsText(count: number) {
  if (!count) return 'No victims reported';
  return `${count} ${count === 1 ? 'victim' : 'victims'}`;
}

/** One feed item: type and badges, the first message, then place, reporter and time. */
function ReportItem({
  report,
  now,
  selected,
}: {
  report: ReportFeedItem;
  now: Date;
  selected: boolean;
}) {
  const location = formatLocation(report.locationText, report.barangay?.name);

  return (
    <Link
      to="/dashboard/incidents"
      // Keeps ?view and ?sort; only the report changes.
      search={(prev: Record<string, unknown>) => ({
        ...prev,
        report: report.id,
      })}
      className={cn(
        'flex flex-col gap-2 p-4 transition-colors hover:bg-muted/50',
        selected && 'bg-muted',
      )}
      aria-current={selected ? 'page' : undefined}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold">
          <IncidentTypeLabel type={report.incidentType} />
        </h3>
        <div className="flex shrink-0 gap-1">
          {isNewReport(report.createdAt, now) && <Badge>New</Badge>}
          {report.severity && <SeverityBadge severity={report.severity} />}
          <StatusBadge status={report.status} />
        </div>
      </div>
      <p className="line-clamp-2 text-sm">
        {report.firstMessage ?? 'No message'}
      </p>
      <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
        {/* Plain, not links: the whole item already is one. */}
        {location && <LocationLabel text={location} />}
        <ResidentLabel resident={report.resident} link={false} />
        <p>
          {label(report.sourceChannel)} · {formatTimeAgo(report.createdAt)} ·{' '}
          {victimsText(report.victimCount)}
          {report.isProxy && ' · for someone else'}
          {report.creator && ` · logged by ${report.creator.name}`}
        </p>
      </div>
    </Link>
  );
}
