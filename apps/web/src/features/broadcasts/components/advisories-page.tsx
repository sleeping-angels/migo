import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Megaphone } from 'lucide-react';
import { LoadError } from '@/components/load-error';
import { Pager } from '@/components/pager';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { geoQueries } from '@/features/geo';
import { formatTime } from '@/lib/format';
import { targetLabel } from '../lib/target-label';
import { broadcastQueries } from '../queries';

/** `/advisories`: published advisories, newest first, filterable by barangay. */
export function AdvisoriesPage() {
  const [barangayId, setBarangayId] = useState<string>();
  const [page, setPage] = useState(1);
  const { data, isPending, isError, refetch } = useQuery(
    broadcastQueries.publicPage(page, barangayId),
  );
  const {
    data: barangays,
    isPending: barangaysPending,
    isError: barangaysError,
  } = useQuery(geoQueries.barangays());
  const pageCount = data ? Math.ceil(data.total / data.pageSize) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Advisories</h1>
        <p className="text-muted-foreground">
          Warnings and updates from MDRRMO Miagao, newest first.
        </p>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {barangayId
            ? 'Showing advisories for the selected barangay.'
            : 'Showing advisories for every barangay.'}
        </p>
        <Select
          items={[
            { value: 'all', label: 'All barangays' },
            ...(barangays ?? []).map((barangay) => ({
              value: barangay.id,
              label: barangay.name,
            })),
          ]}
          value={barangayId ?? 'all'}
          onValueChange={(value) => {
            setBarangayId(value === 'all' ? undefined : (value ?? undefined));
            setPage(1);
          }}
        >
          <SelectTrigger
            aria-label="Filter advisories by barangay"
            className="w-full sm:w-72"
            disabled={barangaysPending || barangaysError}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All barangays</SelectItem>
              {barangays?.map((barangay) => (
                <SelectItem key={barangay.id} value={barangay.id}>
                  {barangay.name}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      {isPending ? (
        <div
          aria-busy="true"
          aria-label="Loading advisories"
          className="flex flex-col gap-3"
        >
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-36 w-full rounded-xl" />
          ))}
        </div>
      ) : isError ? (
        <LoadError what="advisories" onRetry={() => void refetch()} />
      ) : data.items.length === 0 ? (
        <Empty className="rounded-xl border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Megaphone />
            </EmptyMedia>
            <EmptyTitle>
              {barangayId
                ? 'No advisories for this barangay yet'
                : 'No advisories yet'}
            </EmptyTitle>
            <EmptyDescription>
              MDRRMO Miagao advisories appear here when they are published.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {data.items.map((advisory) => (
            <article
              key={advisory.id}
              className="rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50"
            >
              <div className="flex flex-col gap-1">
                <p className="text-xs text-muted-foreground">
                  {formatTime(advisory.sentAt)} · {targetLabel(advisory)}
                </p>
                <h2 className="font-semibold">
                  <Link
                    to="/advisories/$advisoryId"
                    params={{ advisoryId: advisory.id }}
                    className="underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {advisory.title ?? 'MDRRMO Miagao advisory'}
                  </Link>
                </h2>
                <p className="text-sm whitespace-pre-wrap text-muted-foreground">
                  {advisory.messageBody}
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      {data && pageCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm text-muted-foreground">
            Showing {(data.page - 1) * data.pageSize + 1}–
            {Math.min(data.page * data.pageSize, data.total)} of {data.total}{' '}
            advisories
          </p>
          <Pager page={page} pageCount={pageCount} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
