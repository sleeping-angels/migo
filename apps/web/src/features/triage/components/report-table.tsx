import type { ReportFeedItem } from '@repo/shared';
import { useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTable } from '@tanstack/react-table';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useIsMobile } from '@/hooks/use-mobile';
import { features, type DataTableFeatures } from '@/lib/data-table-features';
import { useNow } from '@/hooks/use-now';
import { reportColumns } from './report-table-columns';

/** The table view. Rows arrive already searched and sorted by the sort menu above. */
export function ReportTable({
  reports,
  selectedId,
}: {
  reports: ReportFeedItem[];
  selectedId?: string;
}) {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const columns = useMemo(() => reportColumns(isMobile), [isMobile]);
  // Rerender every minute so "New" and "5 minutes ago" stay true.
  useNow();

  const table = useTable<DataTableFeatures, ReportFeedItem>({
    columns,
    data: reports,
    features,
    manualSorting: true,
    enableSorting: false,
  });

  return (
    <Table>
      <TableHeader className="sticky top-0 bg-card">
        {table.getHeaderGroups().map((headerGroup) => (
          <TableRow key={headerGroup.id}>
            {headerGroup.headers.map((header) => (
              <TableHead key={header.id}>
                {header.isPlaceholder ? null : (
                  <table.FlexRender header={header} />
                )}
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => (
          <TableRow
            key={row.id}
            className="cursor-pointer animate-in fade-in slide-in-from-top-1 duration-300 motion-reduce:animate-none"
            data-state={row.original.id === selectedId ? 'selected' : undefined}
            aria-current={row.original.id === selectedId ? 'true' : undefined}
            onClick={(event) => {
              // Links inside the row (type, resident) navigate on their own.
              if ((event.target as HTMLElement).closest('a')) return;
              // A phone has no room for the pane, so it opens the full page.
              if (isMobile) {
                void navigate({
                  to: '/dashboard/incidents/$reportId',
                  params: { reportId: row.original.id },
                });
                return;
              }
              void navigate({
                to: '.',
                search: (prev: Record<string, unknown>) => ({
                  ...prev,
                  report: row.original.id,
                }),
              });
            }}
          >
            {row.getVisibleCells().map((cell) => (
              <TableCell key={cell.id}>
                <table.FlexRender cell={cell} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
