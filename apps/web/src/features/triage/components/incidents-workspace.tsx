import { REPORT_PAGE_SIZE, type ReportFeedItem } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { cn } from 'cn';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useDebouncedCallback } from 'use-debounce';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { LoadError } from '@/components/load-error';
import { ResidentLabel } from '@/components/resident-label';
import { LocationLabel } from '@/components/location-label';
import { LiveStatus } from '@/features/realtime';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { QuickViewSheet } from './quick-view-sheet';
import { ReportDetails, SelectReportPrompt } from './report-details';
import { ReportBoard } from './report-board';
import { ReportFilters as ReportFiltersMenu } from './report-filters';
import { ReportSortMenu } from './report-sort';
import { ReportTable } from './report-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { useNow } from '@/hooks/use-now';
import {
  countFilters,
  DEFAULT_REPORT_SORT,
  type IncidentsSearch,
  type IncidentView,
  isDefaultSort,
  NO_FILTERS,
  type ReportFilters,
  type ReportSort,
} from '../lib/incidents-search';
import { isNewReport } from '../lib/is-new-report';
import { reportQueries } from '../queries';

/**
 * `/dashboard/incidents`: the reports as a feed, a table or a board (`?view=`).
 * The API searches, filters and sorts them (`?search=`, `filters`, `?sort=`); the
 * feed and table show one `page` at a time and the board every match. The
 * quick view of `selectedId` (from `?report=`) always sits beside the feed,
 * and opens in a sheet over the table or board once a report is picked.
 */
export function IncidentsWorkspace({
  selectedId,
  view = 'feed',
  search = '',
  sort = DEFAULT_REPORT_SORT,
  filters = NO_FILTERS,
  page = 1,
}: {
  selectedId?: string;
  view?: IncidentView;
  search?: string;
  sort?: ReportSort[];
  filters?: ReportFilters;
  page?: number;
}) {
  const isMobile = useIsMobile();
  const navigate = useNavigate();

  // Changes some search params and keeps the rest.
  function setSearchParams(params: IncidentsSearch, replace = false) {
    void navigate({
      to: '.',
      search: (prev: Record<string, unknown>) => ({ ...prev, ...params }),
      replace,
    });
  }

  // The box shows each keystroke; `?search=` follows once typing pauses, and
  // replaces the history entry so Back doesn't step through every word.
  const [text, setText] = useState(search);
  const written = useRef(search);
  const writeSearch = useDebouncedCallback((next: string) => {
    written.current = next;
    setSearchParams({ search: next || undefined, page: undefined }, true);
  }, 300);
  // A search set from outside the box, such as Back or a link, shows in it.
  useEffect(() => {
    if (search !== written.current) {
      written.current = search;
      writeSearch.cancel();
      setText(search);
    }
  }, [search, writeSearch]);

  // A new view, sort or filter changes which reports match, so it starts at the first page.
  function setListParams(params: IncidentsSearch) {
    setSearchParams({ page: undefined, ...params });
  }

  // The default order stays out of the URL.
  function setSort(next: ReportSort[]) {
    setListParams({
      sort: next.length && !isDefaultSort(next) ? next : undefined,
    });
  }

  // What every view's list asks the API for.
  const listProps = {
    query: { search, sort, ...filters },
    onClearFilters: () => setListParams(NO_FILTERS),
  };
  const pageProps = {
    ...listProps,
    page,
    onPageChange: (next: number) =>
      setSearchParams({ page: next > 1 ? next : undefined }),
  };

  const list = (
    <section aria-label="Reports" className="h-full overflow-y-auto">
      <Reports {...pageProps}>
        {(reports) => <ReportList reports={reports} selectedId={selectedId} />}
      </Reports>
    </section>
  );
  const table = (
    <section aria-label="Reports" className="h-full overflow-auto">
      <Reports {...pageProps}>
        {(reports) => (
          <ReportTable
            reports={reports}
            sort={sort}
            onSortChange={setSort}
            selectedId={selectedId}
          />
        )}
      </Reports>
    </section>
  );
  const board = (
    <section aria-label="Reports" className="h-full overflow-hidden">
      <Reports {...listProps}>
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
            setListParams({ view: value as IncidentView })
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
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              // Different text matches different reports, so the write goes back to the first page.
              writeSearch(event.target.value.trim());
            }}
          />
        </InputGroup>
        <ReportFiltersMenu filters={filters} onChange={setListParams} />
        <ReportSortMenu sort={sort} onChange={setSort} />
        <LiveStatus className="ml-auto" />
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border bg-card">
        {view !== 'feed' ? (
          <>
            {view === 'table' ? table : board}
            {/* On a phone a row or card opens the full report page instead. */}
            {selectedId && !isMobile && (
              <QuickViewSheet
                reportId={selectedId}
                onClose={() => setSearchParams({ report: undefined })}
              />
            )}
          </>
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

/** The search, filters and sort every view sends to the API. */
type ListQuery = ReportFilters & {
  search: string;
  sort: ReportSort[];
};

/**
 * Loads the reports that match `query` for `children` to draw: one page when
 * `page` is given, with a pager under it, and every match otherwise. Loading,
 * error and empty states are the same for every view.
 */
function Reports({
  query,
  page,
  onPageChange,
  onClearFilters,
  children,
}: {
  query: ListQuery;
  page?: number;
  onPageChange?: (page: number) => void;
  onClearFilters: () => void;
  children: (reports: ReportFeedItem[]) => ReactNode;
}) {
  const paged = page !== undefined;
  // Only the one this view needs is sent.
  const pageQuery = useQuery({
    ...reportQueries.page({ ...query, page: page ?? 1 }),
    enabled: paged,
  });
  const listQuery = useQuery({ ...reportQueries.list(query), enabled: !paged });
  const { isPending, isError, refetch } = paged ? pageQuery : listQuery;
  const reports = paged ? pageQuery.data?.items : listQuery.data;
  const total = paged ? pageQuery.data?.total : listQuery.data?.length;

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

  if (isError || !reports) {
    return (
      <div className="p-4">
        <LoadError what="reports" onRetry={() => void refetch()} />
      </div>
    );
  }

  if (!total) {
    // Filters are named first: clearing them is one click away.
    if (countFilters(query)) {
      return (
        <div className="flex flex-col items-start gap-2 p-4">
          <p className="text-sm text-muted-foreground">
            No reports match your filters
          </p>
          <Button variant="outline" size="sm" onClick={onClearFilters}>
            Clear filters
          </Button>
        </div>
      );
    }
    return (
      <p className="p-4 text-sm text-muted-foreground">
        {query.search ? 'No reports match your search' : 'No reports yet'}
      </p>
    );
  }

  if (!paged || !onPageChange) return children(reports);

  return (
    <>
      {reports.length ? (
        children(reports)
      ) : (
        // A page past the last one, e.g. from an old link.
        <div className="flex flex-col items-start gap-2 p-4">
          <p className="text-sm text-muted-foreground">
            No reports on this page
          </p>
          <Button variant="outline" size="sm" onClick={() => onPageChange(1)}>
            Go to the first page
          </Button>
        </div>
      )}
      <Pager
        page={page}
        shown={reports.length}
        total={total}
        onPageChange={onPageChange}
      />
    </>
  );
}

/** "Showing 26–50 of 120 reports", with Previous and Next once there is more than one page. */
function Pager({
  page,
  shown,
  total,
  onPageChange,
}: {
  page: number;
  shown: number;
  total: number;
  onPageChange: (page: number) => void;
}) {
  const pageCount = Math.ceil(total / REPORT_PAGE_SIZE);
  const start = (page - 1) * REPORT_PAGE_SIZE;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t p-3">
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {shown
          ? `Showing ${start + 1}–${start + shown} of ${total} reports`
          : `${total} reports`}
      </p>
      {pageCount > 1 && (
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => onPageChange(Math.min(page, pageCount + 1) - 1)}
          >
            Previous
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pageCount}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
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
      // Keeps ?view, ?sort and the filters; only the report changes.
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
      {/* Badges wrap under the type when the list is narrow, instead of overflowing. */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 font-semibold">
          <IncidentTypeLabel type={report.incidentType} />
        </h3>
        <div className="flex flex-wrap gap-1">
          {isNewReport(report.createdAt, now) && <Badge>New</Badge>}
          {report.severity && (
            <SeverityBadge
              severity={report.severity}
              estimated={report.severityEstimated}
            />
          )}
          <StatusBadge
            status={report.status}
            cancelledByResident={report.cancelledByResident}
          />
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
