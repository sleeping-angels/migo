import type { BroadcastSummary } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ArrowLeft, FileQuestionMark } from 'lucide-react';
import { LoadError } from '@/components/load-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTime } from '@/lib/format';
import { broadcastQueries } from '../queries';

const route = getRouteApi('/dashboard/_app/broadcasts/$broadcastId');

const deliveryStatuses = [
  { key: 'sent', label: 'Sent', variant: 'default' },
  { key: 'queued', label: 'Queued', variant: 'secondary' },
  { key: 'failed', label: 'Failed', variant: 'destructive' },
  {
    key: 'outside_window',
    label: 'Outside messaging window',
    variant: 'outline',
  },
] as const satisfies ReadonlyArray<{
  key: keyof BroadcastSummary['deliveries'];
  label: string;
  variant: 'default' | 'secondary' | 'destructive' | 'outline';
}>;

/** `/dashboard/broadcasts/:broadcastId`: one advisory and its delivery outcomes. */
export function BroadcastDetailPage() {
  const { broadcastId } = route.useParams();
  return <BroadcastDetailContent broadcastId={broadcastId} />;
}

export function BroadcastDetailContent({
  broadcastId,
}: {
  broadcastId: string;
}) {
  const { data, isPending, isError, refetch } = useQuery(
    broadcastQueries.detail(broadcastId),
  );

  if (isPending) {
    return (
      <div
        aria-busy="true"
        aria-label="Loading broadcast"
        className="flex flex-col gap-4"
      >
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (isError) {
    return <LoadError what="this broadcast" onRetry={() => void refetch()} />;
  }

  if (!data) return <BroadcastNotFound />;

  const { title, message } = splitMessage(data.messageBody);
  const deliveryCount = Object.values(data.deliveries).reduce(
    (total, count) => total + count,
    0,
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link to="/dashboard/broadcasts" />}>
                Broadcasts
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Advisory details</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
            <p className="text-sm text-muted-foreground">
              Sent by {data.createdBy.name} · {formatTime(data.sentAt)}
            </p>
          </div>
          <Badge variant="secondary">Advisory</Badge>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Message</CardTitle>
          <CardDescription>
            The advisory sent to residents through Messenger.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">
            {message}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Delivery outcomes</CardTitle>
          <CardDescription>
            Counts reflect recorded deliveries, not the size of the selected
            target audience.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <DeliveryCount label="Total deliveries" count={deliveryCount} />
          {deliveryStatuses.map(({ key, label, variant }) => (
            <DeliveryCount
              key={key}
              label={label}
              count={data.deliveries[key]}
              variant={variant}
            />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function DeliveryCount({
  label,
  count,
  variant,
}: {
  label: string;
  count: number;
  variant?: 'default' | 'secondary' | 'destructive' | 'outline';
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4">
      {variant ? (
        <Badge variant={variant} className="w-fit">
          {label}
        </Badge>
      ) : (
        <span className="text-sm text-muted-foreground">{label}</span>
      )}
      <span className="text-2xl font-semibold tabular-nums">{count}</span>
    </div>
  );
}

function BroadcastNotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileQuestionMark />
        </EmptyMedia>
        <EmptyTitle>This broadcast doesn't exist.</EmptyTitle>
      </EmptyHeader>
      <EmptyContent>
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to="/dashboard/broadcasts" />}
        >
          <ArrowLeft data-icon="inline-start" />
          Back to broadcasts
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function splitMessage(messageBody: string) {
  const separator = messageBody.indexOf('\n\n');
  if (separator === -1) return { title: 'Advisory', message: messageBody };

  const title = messageBody.slice(0, separator).trim() || 'Advisory';
  const message = messageBody.slice(separator + 2).trim() || messageBody;
  return { title, message };
}
