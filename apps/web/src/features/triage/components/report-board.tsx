import {
  reportStatusSchema,
  type ReportFeedItem,
  type ReportStatus,
} from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import type { ReactNode } from 'react';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { LocationLabel } from '@/components/location-label';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatLocation, formatTime, formatTimeAgo, label } from '@/lib/format';
import { useNow } from '../hooks/use-now';
import { isNewReport } from '../lib/is-new-report';

/** Puts each report under its status, keeping the incoming order; every status gets a column. */
function groupByStatus(reports: ReportFeedItem[]) {
  const columns = Object.fromEntries(
    reportStatusSchema.options.map((status) => [status, []]),
  ) as unknown as Record<ReportStatus, ReportFeedItem[]>;
  for (const report of reports) columns[report.status].push(report);
  return columns;
}

/**
 * The board view: one column per status in lifecycle order, each with a
 * count. Reports arrive already searched and sorted.
 */
export function ReportBoard({
  reports,
  selectedId,
}: {
  reports: ReportFeedItem[];
  selectedId?: string;
}) {
  // Rerender every minute so "New" and "5 minutes ago" stay true.
  const now = useNow();
  const columns = groupByStatus(reports);

  return (
    // Scrolls sideways on every screen: six columns are wider than most.
    <div className="flex h-full gap-3 overflow-x-auto p-3">
      {reportStatusSchema.options.map((status) => (
        <section
          key={status}
          aria-label={`${label(status)} reports`}
          className="flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-muted/50 p-2"
        >
          <header className="flex items-center justify-between px-1">
            <StatusBadge status={status} />
            <span className="text-sm text-muted-foreground tabular-nums">
              {columns[status].length}
            </span>
          </header>
          <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
            {columns[status].map((report) => (
              <li key={report.id}>
                <BoardCard
                  report={report}
                  now={now}
                  selected={report.id === selectedId}
                />
              </li>
            ))}
          </ul>
          {!columns[status].length && (
            <p className="px-1 text-sm text-muted-foreground">No reports</p>
          )}
        </section>
      ))}
    </div>
  );
}

/** One card: type and severity, the first message, location and received time. */
function BoardCard({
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
    <CardLink reportId={report.id} selected={selected}>
      <Card
        size="sm"
        className={cn(
          'gap-1.5 px-3 transition-colors hover:bg-muted/50',
          selected && 'bg-muted',
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold">
            <IncidentTypeLabel type={report.incidentType} />
          </h3>
          <div className="flex shrink-0 gap-1">
            {isNewReport(report.createdAt, now) && <Badge>New</Badge>}
            {report.severity && <SeverityBadge severity={report.severity} />}
          </div>
        </div>
        <p className="truncate" title={report.firstMessage ?? undefined}>
          {report.firstMessage ?? 'No message'}
        </p>
        <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          {/* Plain, not a link: the whole card already is one. */}
          {location && <LocationLabel text={location} className="truncate" />}
          <time
            dateTime={report.createdAt.toISOString()}
            title={formatTime(report.createdAt)}
          >
            {formatTimeAgo(report.createdAt)}
          </time>
        </div>
      </Card>
    </CardLink>
  );
}

/** Opens the quick view beside the board, or the full page on a phone. */
function CardLink({
  reportId,
  selected,
  children,
}: {
  reportId: string;
  selected: boolean;
  children: ReactNode;
}) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Link
        to="/dashboard/incidents/$reportId"
        params={{ reportId }}
        className="block"
      >
        {children}
      </Link>
    );
  }
  return (
    <Link
      to="."
      // Keeps ?view and ?sort; only the report changes.
      search={(prev: Record<string, unknown>) => ({
        ...prev,
        report: reportId,
      })}
      className="block"
      aria-current={selected ? 'page' : undefined}
    >
      {children}
    </Link>
  );
}
