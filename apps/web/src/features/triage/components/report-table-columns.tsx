import type { ReportFeedItem } from '@repo/shared';
import { createColumnHelper } from '@tanstack/react-table';
import { Link } from '@tanstack/react-router';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { ResidentLabel } from '@/components/resident-label';
import { Badge } from '@/components/ui/badge';
import { DataTableColumnHeader } from '@/components/ui/data-table-column-header';
import type { DataTableFeatures } from '@/lib/data-table-features';
import { formatTime, formatTimeAgo, label } from '@/lib/format';
import { isNewReport } from '../lib/is-new-report';

const columnHelper = createColumnHelper<DataTableFeatures, ReportFeedItem>();

/**
 * The table's columns. Ids match the `?sort=` values; only those three can
 * sort. The type links to the quick view, or the full page on mobile.
 */
export function reportColumns(isMobile: boolean) {
  return columnHelper.columns([
    columnHelper.accessor((row) => row.incidentType?.name ?? '', {
      id: 'type',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Type" />
      ),
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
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
          {isNewReport(row.original.createdAt, new Date()) && (
            <Badge>New</Badge>
          )}
        </div>
      ),
    }),
    columnHelper.accessor('firstMessage', {
      enableSorting: false,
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
      enableSorting: false,
      header: 'Barangay',
      cell: ({ row }) => row.original.barangay?.name ?? '—',
    }),
    columnHelper.accessor((row) => row.severity ?? '', {
      id: 'severity',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Severity" />
      ),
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
      enableSorting: false,
      header: 'Status',
      cell: ({ row }) => <StatusBadge status={row.original.status} />,
    }),
    columnHelper.accessor('sourceChannel', {
      enableSorting: false,
      header: 'Source',
      cell: ({ row }) => label(row.original.sourceChannel),
    }),
    columnHelper.accessor('victimCount', {
      enableSorting: false,
      header: 'Victims',
    }),
    columnHelper.accessor((row) => row.createdAt.getTime(), {
      id: 'received',
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title="Received" />
      ),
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
      enableSorting: false,
      header: 'Reporter',
      cell: ({ row }) => <ResidentLabel resident={row.original.resident} />,
    }),
  ]);
}
