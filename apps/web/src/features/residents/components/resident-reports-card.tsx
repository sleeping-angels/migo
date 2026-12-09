import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { LoadError } from '@/components/load-error';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { Button } from '@/components/ui/button';
import { Maximize2 } from 'lucide-react';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatTime } from '@/lib/format';
import { residentQueries } from '../queries';

/** The reports this resident sent, one row each, with a link to the full report. */
export function ResidentReportsCard({ residentId }: { residentId: string }) {
  const { data, isPending, isError, refetch } = useQuery(
    residentQueries.reports(residentId),
  );

  return (
    <section aria-labelledby="resident-reports" className="flex flex-col gap-3">
      <h2 id="resident-reports" className="font-semibold">
        Reports
      </h2>
      {isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : isError ? (
        <LoadError what="reports" onRetry={() => void refetch()} />
      ) : !data.length ? (
        <p className="text-sm text-muted-foreground">No reports yet</p>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Message</TableHead>
                <TableHead>Barangay</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Received</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((report) => (
                <TableRow key={report.id}>
                  <TableCell>
                    <Button
                      variant="outline"
                      size="sm"
                      nativeButton={false}
                      render={
                        <Link
                          to="/dashboard/incidents/$reportId"
                          params={{ reportId: report.id }}
                        />
                      }
                    >
                      <Maximize2 data-icon="inline-start" />
                      Open full report
                    </Button>
                  </TableCell>
                  <TableCell>
                    <IncidentTypeLabel type={report.incidentType} />
                  </TableCell>
                  <TableCell>
                    <p
                      className="max-w-64 truncate"
                      title={report.firstMessage ?? undefined}
                    >
                      {report.firstMessage ?? 'No message'}
                    </p>
                  </TableCell>
                  <TableCell>{report.barangay?.name ?? '—'}</TableCell>
                  <TableCell>
                    {report.severity ? (
                      <SeverityBadge severity={report.severity} />
                    ) : (
                      <span className="text-muted-foreground">Not rated</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={report.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatTime(report.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
