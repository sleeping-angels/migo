import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Radio } from 'lucide-react';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/components/ui/item';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTimeAgo } from '@/lib/format';
import { formatDeliverySummary } from '../lib/delivery-summary';
import { broadcastQueries } from '../queries';

/** The latest advisories (up to `limit`) with their delivery counts; each opens its page. */
export function RecentBroadcasts({
  limit = 5,
  className,
}: {
  limit?: number;
  className?: string;
}) {
  const { data, isPending, isError, refetch } = useQuery(
    broadcastQueries.recentAdvisories(),
  );

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>Recent broadcasts</CardTitle>
        <CardDescription>Advisories sent to residents</CardDescription>
        <CardAction>
          <Button
            variant="ghost"
            size="sm"
            nativeButton={false}
            render={<Link to="/dashboard/broadcasts" />}
          >
            View all
            <ArrowRight data-icon="inline-end" />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : isError ? (
          <LoadError what="broadcasts" onRetry={() => void refetch()} />
        ) : !data.length ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Radio />
              </EmptyMedia>
              <EmptyTitle>No broadcasts yet</EmptyTitle>
              <EmptyDescription>
                Advisories you send appear here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ItemGroup className="gap-1">
            {data.slice(0, limit).map((advisory) => (
              // ItemGroup is a list, and a link can't be its item.
              <div key={advisory.id} role="listitem">
                <Item
                  size="sm"
                  render={
                    <Link
                      to="/dashboard/broadcasts/$broadcastId"
                      params={{ broadcastId: advisory.id }}
                    />
                  }
                >
                  <ItemContent className="min-w-0">
                    <ItemTitle className="line-clamp-2 font-normal">
                      {advisory.title ?? advisory.messageBody}
                    </ItemTitle>
                    {/* Who and when on the left, reach on the right; stacked on phones. */}
                    <ItemDescription className="flex flex-col gap-x-3 sm:flex-row sm:justify-between">
                      <span className="truncate">
                        {advisory.createdBy.name} ·{' '}
                        {formatTimeAgo(advisory.sentAt)}
                      </span>
                      <span className="shrink-0 text-xs tabular-nums">
                        {formatDeliverySummary(advisory.deliveries)}
                      </span>
                    </ItemDescription>
                  </ItemContent>
                </Item>
              </div>
            ))}
          </ItemGroup>
        )}
      </CardContent>
    </Card>
  );
}
