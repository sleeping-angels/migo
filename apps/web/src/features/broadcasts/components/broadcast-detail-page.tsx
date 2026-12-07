import type { BroadcastDetail, DeliveryStatus } from '@repo/shared';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ArrowLeft, FileQuestionMark } from 'lucide-react';
import { LoadError } from '@/components/load-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatTime, label } from '@/lib/format';
import { NewReportDialog } from '@/features/intake';
import {
  broadcastQueries,
  useEscalateSurveyResponseMutation,
  useSetAdvisoryPublishedMutation,
} from '../queries';

const route = getRouteApi('/dashboard/_app/broadcasts/$broadcastId');

const deliveryStatuses: DeliveryStatus[] = [
  'sent',
  'queued',
  'failed',
  'outside_window',
];

const deliveriesPerPage = 10;

const deliveryStatusDetails = {
  sent: { label: 'Sent', variant: 'default' },
  queued: { label: 'Queued', variant: 'secondary' },
  failed: { label: 'Failed', variant: 'destructive' },
  outside_window: {
    label: 'Outside messaging window',
    variant: 'outline',
  },
} satisfies Record<
  DeliveryStatus,
  {
    label: string;
    variant: 'default' | 'secondary' | 'destructive' | 'outline';
  }
>;

/** `/dashboard/broadcasts/:broadcastId`: one broadcast and its delivery outcomes. */
export function BroadcastDetailPage() {
  const { broadcastId } = route.useParams();
  return <BroadcastDetailContent broadcastId={broadcastId} />;
}

export function BroadcastDetailContent({
  broadcastId,
}: {
  broadcastId: string;
}) {
  const [residentSearch, setResidentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [pageIndex, setPageIndex] = useState(0);
  const [responseToEscalate, setResponseToEscalate] = useState<
    BroadcastDetail['responses'][number] | null
  >(null);
  const escalate = useEscalateSurveyResponseMutation(broadcastId);
  const { data, isPending, isError, refetch } = useQuery(
    broadcastQueries.detail(broadcastId),
  );
  const setPublished = useSetAdvisoryPublishedMutation();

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

  const deliveryCount = Object.values(data.deliveryCounts).reduce(
    (total, count) => total + count,
    0,
  );
  const normalizedSearch = residentSearch.trim().toLowerCase();
  const visibleDeliveries = data.deliveries.filter((delivery) => {
    const residentName = delivery.resident.name ?? 'Unnamed resident';
    const matchesResident = residentName
      .toLowerCase()
      .includes(normalizedSearch);
    const matchesStatus =
      statusFilter === 'all' || delivery.status === statusFilter;
    return matchesResident && matchesStatus;
  });
  const pageCount = Math.ceil(visibleDeliveries.length / deliveriesPerPage);
  const currentPageIndex = Math.min(pageIndex, Math.max(pageCount - 1, 0));
  const pageStart = currentPageIndex * deliveriesPerPage;
  const pageDeliveries = visibleDeliveries.slice(
    pageStart,
    pageStart + deliveriesPerPage,
  );
  const respondedResidentIds = new Set(
    data.responses.map((response) => response.resident.id),
  );
  const residentsWithoutResponse =
    data.kind === 'survey'
      ? data.deliveries.filter(
          (delivery) =>
            delivery.status === 'sent' &&
            !respondedResidentIds.has(delivery.resident.id),
        )
      : [];
  const optionLabels = new Map(
    data.options.map((option) => [option.id, option.label]),
  );
  const responseDelivery = responseToEscalate
    ? data.deliveries.find(
        (delivery) => delivery.resident.id === responseToEscalate.resident.id,
      )
    : undefined;
  const initialLocation = responseDelivery?.barangay
    ? {
        text: responseDelivery.barangay.name,
        point: null,
        barangayId: responseDelivery.barangay.id,
      }
    : undefined;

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
              <BreadcrumbPage>Broadcast details</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {data.title ?? label(data.kind)}
            </h1>
            <p className="text-sm text-muted-foreground">
              Sent by {data.createdBy.name} · {formatTime(data.sentAt)}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{label(data.kind)}</Badge>
              {data.kind === 'advisory' && (
                <Badge variant={data.isPublished ? 'default' : 'outline'}>
                  {data.isPublished ? 'Published' : 'Not published'}
                </Badge>
              )}
            </div>
            {data.kind === 'advisory' && (
              <Button
                variant="outline"
                size="sm"
                type="button"
                disabled={setPublished.isPending}
                onClick={() =>
                  setPublished.mutate({
                    id: data.id,
                    isPublished: !data.isPublished,
                  })
                }
              >
                {data.isPublished
                  ? 'Unpublish from public site'
                  : 'Publish on public site'}
              </Button>
            )}
            {data.kind === 'advisory' && setPublished.error && (
              <p role="alert" className="text-sm text-destructive">
                Could not update publication: {setPublished.error.message}
              </p>
            )}
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Message</CardTitle>
          <CardDescription>
            The broadcast sent to residents through Messenger.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">
            {data.messageBody}
          </p>
        </CardContent>
      </Card>

      {data.kind === 'survey' && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Survey responses</CardTitle>
              <CardDescription>
                {data.responses.length}{' '}
                {data.responses.length === 1 ? 'response' : 'responses'}
                {data.respondBy
                  ? ` · Respond by ${formatTime(data.respondBy)}`
                  : ''}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.options.map((option) => (
                <div
                  key={option.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-4"
                >
                  <span className="text-sm">{option.label}</span>
                  <span className="text-lg font-semibold tabular-nums">
                    {option.responseCount}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Residents without a response</CardTitle>
              <CardDescription>
                Residents with a successful delivery and no recorded answer
                {data.respondBy ? ` by ${formatTime(data.respondBy)}` : ''}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {residentsWithoutResponse.length ? (
                <div className="overflow-hidden rounded-md border">
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Resident</TableHead>
                        <TableHead>Barangay</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {residentsWithoutResponse.map((delivery) => (
                        <TableRow key={delivery.id}>
                          <TableCell className="font-medium">
                            {delivery.resident.name ?? 'Unnamed resident'}
                          </TableCell>
                          <TableCell>
                            {delivery.barangay?.name ?? 'Unknown barangay'}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  All residents with successful deliveries have responded.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recorded answers</CardTitle>
              <CardDescription>
                Escalate a response into a report when it needs follow-up.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.responses.length ? (
                <div className="overflow-hidden rounded-md border">
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Resident</TableHead>
                        <TableHead>Answer</TableHead>
                        <TableHead>Responded</TableHead>
                        <TableHead>Follow-up</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.responses.map((response) => (
                        <TableRow key={response.id}>
                          <TableCell className="font-medium">
                            {response.resident.name ?? 'Unnamed resident'}
                          </TableCell>
                          <TableCell>
                            {optionLabels.get(response.selectedOptionId) ??
                              'Unknown answer'}
                          </TableCell>
                          <TableCell>
                            {formatTime(response.respondedAt)}
                          </TableCell>
                          <TableCell>
                            {response.escalatedReportId ? (
                              <Button
                                nativeButton={false}
                                render={
                                  <Link
                                    to="/dashboard/incidents"
                                    search={{
                                      report: response.escalatedReportId,
                                    }}
                                  />
                                }
                                size="sm"
                                variant="outline"
                              >
                                View report
                              </Button>
                            ) : (
                              <Button
                                disabled={
                                  escalate.isPending &&
                                  escalate.variables?.responseId === response.id
                                }
                                onClick={() => setResponseToEscalate(response)}
                                size="sm"
                              >
                                {escalate.isPending &&
                                escalate.variables?.responseId === response.id
                                  ? 'Escalating…'
                                  : 'Escalate to report'}
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No residents have answered yet.
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}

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
          {deliveryStatuses.map((status) => (
            <DeliveryCount
              key={status}
              label={deliveryStatusDetails[status].label}
              count={data.deliveryCounts[status]}
              variant={deliveryStatusDetails[status].variant}
            />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Target audience</CardTitle>
          <CardDescription>
            The barangays and classifications selected for this broadcast.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <TargetValues
            title="Barangays"
            values={data.target.barangays.map(
              (barangay) => barangay.name ?? 'Unlisted barangay',
            )}
            empty="All Miagao barangays"
          />
          <TargetValues
            title="Hazards"
            values={data.target.hazards.map(label)}
            empty="No hazard filter"
          />
          <TargetValues
            title="Land types"
            values={data.target.landTypes.map(label)}
            empty="No land-type filter"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deliveries</CardTitle>
          <CardDescription>
            Search by resident and filter by delivery status.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Search deliveries by resident"
              className="sm:max-w-sm"
              onChange={(event) => {
                setResidentSearch(event.target.value);
                setPageIndex(0);
              }}
              placeholder="Search residents"
              value={residentSearch}
            />
            <Select
              value={statusFilter}
              onValueChange={(value) => {
                setStatusFilter(value ?? 'all');
                setPageIndex(0);
              }}
            >
              <SelectTrigger
                aria-label="Filter deliveries by status"
                className="w-full sm:w-56"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All statuses</SelectItem>
                  {deliveryStatuses.map((status) => (
                    <SelectItem key={status} value={status}>
                      {deliveryStatusDetails[status].label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="overflow-hidden rounded-md border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead>Resident</TableHead>
                  <TableHead>Barangay</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Sent time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageDeliveries.length ? (
                  pageDeliveries.map((delivery) => (
                    <TableRow key={delivery.id}>
                      <TableCell className="font-medium">
                        {delivery.resident.name ?? 'Unnamed resident'}
                      </TableCell>
                      <TableCell>
                        {delivery.barangay?.name ?? 'Unknown barangay'}
                      </TableCell>
                      <TableCell>{label(delivery.channel)}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            deliveryStatusDetails[delivery.status].variant
                          }
                        >
                          {deliveryStatusDetails[delivery.status].label}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {delivery.sentAt ? formatTime(delivery.sentAt) : '—'}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center">
                      No deliveries match the current filters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {pageCount > 1 && (
            <div className="flex items-center justify-between gap-3">
              <p aria-live="polite" className="text-sm text-muted-foreground">
                Showing {pageStart + 1}–
                {Math.min(
                  pageStart + deliveriesPerPage,
                  visibleDeliveries.length,
                )}{' '}
                of {visibleDeliveries.length} residents
              </p>
              <div className="flex items-center gap-2">
                <Button
                  disabled={currentPageIndex === 0}
                  onClick={() => setPageIndex(currentPageIndex - 1)}
                  variant="outline"
                >
                  Previous
                </Button>
                <span className="text-sm text-muted-foreground">
                  Page {currentPageIndex + 1} of {pageCount}
                </span>
                <Button
                  disabled={currentPageIndex >= pageCount - 1}
                  onClick={() => setPageIndex(currentPageIndex + 1)}
                  variant="outline"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      {responseToEscalate && (
        <NewReportDialog
          key={responseToEscalate.id}
          open
          description="Review and configure report details before creating it."
          onOpenChange={(open) => {
            if (!open) setResponseToEscalate(null);
          }}
          initialIncidentAt={responseToEscalate.respondedAt}
          initialLocation={initialLocation}
          onSubmit={(input) =>
            escalate.mutateAsync({
              responseId: responseToEscalate.id,
              input,
            })
          }
          navigateOnSuccess={false}
        />
      )}
    </div>
  );
}

function TargetValues({
  title,
  values,
  empty,
}: {
  title: string;
  values: string[];
  empty: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="flex flex-wrap gap-2">
        {values.length ? (
          values.map((value) => (
            <Badge key={value} variant="outline">
              {value}
            </Badge>
          ))
        ) : (
          <span className="text-sm text-muted-foreground">{empty}</span>
        )}
      </div>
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
