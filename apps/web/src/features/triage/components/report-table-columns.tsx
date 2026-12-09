import type { ReportFeedItem } from '@repo/shared';
import { createColumnHelper } from '@tanstack/react-table';
import { Link } from '@tanstack/react-router';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { ResidentLabel } from '@/components/resident-label';
import type { DataTableFeatures } from '@/lib/data-table-features';
import { formatTime, formatTimeAgo, label } from '@/lib/format';
import { isNewReport } from '../lib/is-new-report';
import { NewDot } from './new-dot';

const columnHelper = createColumnHelper<DataTableFeatures, ReportFeedItem>();

/**
 * The table's columns; the sort menu above the table sorts them. The type links to the quick view, or the full page on mobile.
 */
export function reportColumns(isMobile: boolean) {
  return columnHelper.columns([
    columnHelper.accessor((row) => row.incidentType?.name ?? '', {
      id: 'type',
      header: 'Type',
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          {isNewReport(row.original.createdAt, new Date()) && <NewDot />}
          {/* A real link, so the row also opens from the keyboard. */}
          {isMobile ? (
            <Link
              to="/dashboard/incidents/$reportId"
              params={{ reportId: row.original.id }}
              className="font-medium underline-offset-4 hover:underline"
            >
              <IncidentTypeLabel type={row.original.incidentType} />
            </Link>
          ) : (
            <Link
              to="."
              search={(prev: Record<string, unknown>) => ({
                ...prev,
                report: row.original.id,
              })}
              className="font-medium underline-offset-4 hover:underline"
            >
              <IncidentTypeLabel type={row.original.incidentType} />
            </Link>
          )}
        </div>
      ),
    }),
    columnHelper.accessor('firstMessage', {
      header: 'Message',
      cell: ({ row }) => (
        <p
          className="max-w-64 truncate"
          title={row.original.firstMessage ?? undefined}
        >
          {row.original.firstMessage ?? 'No message'}
        </p>
      ),
    }),
    columnHelper.accessor((row) => row.barangay?.name ?? '', {
      id: 'barangay',
      header: 'Barangay',
      cell: ({ row }) => row.original.barangay?.name ?? '—',
    }),
    columnHelper.accessor((row) => row.severity ?? '', {
      id: 'severity',
      header: 'Severity',
      cell: ({ row }) =>
        row.original.severity ? (
          <SeverityBadge
            severity={row.original.severity}
            estimated={row.original.severityEstimated}
          />
        ) : (
          '—'
        ),
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    }),
    columnHelper.accessor('sourceChannel', {
      header: 'Source',
      cell: ({ row }) => label(row.original.sourceChannel),
    }),
    columnHelper.accessor('victimCount', {
      header: 'Victims',
    }),
    columnHelper.accessor((row) => row.createdAt.getTime(), {
      id: 'received',
      header: 'Received',
      cell: ({ row }) => (
        <time
          dateTime={row.original.createdAt.toISOString()}
          title={formatTime(row.original.createdAt)}
          className="whitespace-nowrap"
        >
          {formatTimeAgo(row.original.createdAt)}
        </time>
      ),
    }),
    columnHelper.accessor((row) => row.resident?.name ?? '', {
      id: 'reporter',
      header: 'Reporter',
      cell: ({ row }) => <ResidentLabel resident={row.original.resident} />,
    }),
  ]);
}
