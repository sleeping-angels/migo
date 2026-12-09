import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { ArrowRight, Megaphone } from 'lucide-react';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTime } from '@/lib/format';
import { targetLabel } from '../lib/target-label';
import { broadcastQueries } from '../queries';

/** The homepage's advisories section: the newest published one, linked to the full list. */
export function LatestAdvisory({ className }: { className?: string }) {
  const { data, isPending, isError, refetch } = useQuery(
    broadcastQueries.publicPage(1),
  );
  const latest = data?.items[0];

  return (
    <section
      aria-labelledby="latest-advisory"
      className={cn('flex flex-col gap-3', className)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="latest-advisory" className="text-lg font-semibold">
            Advisories
          </h2>
          <p className="text-sm text-muted-foreground">
            Warnings and updates from MDRRMO Miagao.
          </p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          nativeButton={false}
          render={<Link to="/advisories" />}
        >
          All advisories
          <ArrowRight data-icon="inline-end" />
        </Button>
      </div>
      <div>
        {isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : isError ? (
          <LoadError what="advisories" onRetry={() => void refetch()} />
        ) : !latest ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Megaphone />
              </EmptyMedia>
              <EmptyTitle>No advisories yet</EmptyTitle>
              <EmptyDescription>
                MDRRMO Miagao advisories appear here when they are published.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Link
            to="/advisories/$advisoryId"
            params={{ advisoryId: latest.id }}
            className="flex flex-col gap-1 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="text-xs text-muted-foreground">
              {formatTime(latest.sentAt)} · {targetLabel(latest)}
            </span>
            <span className="font-semibold">
              {latest.title ?? 'MDRRMO Miagao advisory'}
            </span>
            <span className="line-clamp-3 text-sm whitespace-pre-wrap text-muted-foreground">
              {latest.messageBody}
            </span>
          </Link>
        )}
      </div>
    </section>
  );
}
