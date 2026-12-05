import {
  barangayLandTypeSchema,
  hazardTypeSchema,
  type Barangay,
  type BarangayLandType,
  type HazardType,
} from '@repo/shared';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Radio, SearchIcon, Send } from 'lucide-react';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLegend,
  FieldLabel,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group';
import { Label } from '@/components/ui/label';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from '@/components/ui/resizable';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useIsMobile } from '@/hooks/use-mobile';
import { BarangayMap, geoQueries } from '@/features/geo';
import { label } from '@/lib/format';
import { BroadcastCard } from './broadcast-card';
import { formatDeliverySummary } from '../lib/delivery-summary';
import {
  broadcastQueries,
  useCreateAdvisoryMutation,
  useResendAdvisoryMutation,
} from '../queries';

/** Starting points that fill both the title and the message. */
const quickTemplates = [
  {
    title: 'Aftershock Safety Reminder',
    message:
      'Aftershocks may follow. Stay away from damaged buildings, keep exits clear, and drop, cover and hold on if shaking starts.',
  },
  {
    title: 'Immediate Evacuation Order',
    message:
      'Evacuate now to the nearest evacuation center. Bring your go-bag, IDs and medicines, and help neighbors who need assistance.',
  },
  {
    title: 'Pre-Evacuation Advisory',
    message:
      'Prepare to evacuate. Pack your go-bag, secure your home, and wait for further instructions from MDRRMO.',
  },
  {
    title: 'Road Closure Notice',
    message:
      'The road is closed until further notice. Use alternate routes and follow directions from responders on site.',
  },
];

/** `/dashboard/broadcasts`: compose an advisory beside the ones already sent. */
export function EmergencyBroadcasts() {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div className="flex flex-col gap-4">
        <ComposeCard />
        <SentAdvisories />
      </div>
    );
  }

  return (
    // The page fills main and each column scrolls on its own.
    <ResizablePanelGroup orientation="horizontal" className="h-full">
      {/* p-px keeps the card's ring from being clipped by the panel. */}
      <ResizablePanel defaultSize="45" minSize="30" className="p-px pr-3">
        <ComposeCard />
      </ResizablePanel>
      <ResizableHandle withHandle />
      <ResizablePanel defaultSize="55" minSize="35" className="p-px pl-3">
        <SentAdvisories />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

/** The new-advisory form: target area, title, message and templates. */
function ComposeCard() {
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [targetHazards, setTargetHazards] = useState<HazardType[]>([]);
  const [targetLandTypes, setTargetLandTypes] = useState<BarangayLandType[]>(
    [],
  );
  const createAdvisory = useCreateAdvisoryMutation();
  const {
    data: barangays,
    isPending: barangaysPending,
    isError: barangaysError,
    refetch: refetchBarangays,
  } = useQuery(geoQueries.barangays());
  const targetBarangays = barangays?.filter(
    (barangay) =>
      (selectedIds === null || selectedIds.includes(barangay.id)) &&
      (!targetHazards.length ||
        targetHazards.some((hazard) => barangay.hazards.includes(hazard))) &&
      (!targetLandTypes.length ||
        targetLandTypes.some((landType) =>
          landType === 'coastal' ? barangay.isCoastal : barangay.isUpland,
        )),
  );
  const allSelected =
    selectedIds === null ||
    (barangays !== undefined &&
      barangays.length > 0 &&
      selectedIds.length === barangays.length);

  function toggleBarangay(barangay: Barangay) {
    createAdvisory.reset();
    setSelectedIds((current) => {
      const currentIds = current ?? barangays?.map((item) => item.id) ?? [];
      return currentIds.includes(barangay.id)
        ? currentIds.filter((id) => id !== barangay.id)
        : [...currentIds, barangay.id];
    });
  }

  return (
    <Card className="md:h-full md:min-h-0">
      <CardHeader>
        <CardTitle>New advisory</CardTitle>
      </CardHeader>
      <CardContent className="md:min-h-0 md:flex-1 md:overflow-y-auto">
        <FieldGroup className="gap-5">
          <Field>
            <FieldLabel>Target</FieldLabel>
            {barangaysPending ? (
              <Skeleton className="h-48" />
            ) : barangaysError ? (
              <LoadError
                what="barangays"
                onRetry={() => void refetchBarangays()}
              />
            ) : (
              <BarangayMap
                className="h-48"
                barangays={barangays}
                color={(barangay) =>
                  targetBarangays?.some((item) => item.id === barangay.id)
                    ? '#f97316'
                    : '#a3a3a3'
                }
                onBarangayClick={toggleBarangay}
              />
            )}
            <div className="flex items-center gap-2">
              <Checkbox
                id="all-residents"
                checked={allSelected}
                disabled={barangaysPending || barangaysError}
                onCheckedChange={(checked) => {
                  createAdvisory.reset();
                  setSelectedIds(checked === true ? null : []);
                }}
              />
              <Label htmlFor="all-residents" className="font-normal">
                Whole municipality
              </Label>
            </div>
            {!barangaysPending && !barangaysError && (
              <p
                aria-live="polite"
                aria-atomic="true"
                className="text-xs text-muted-foreground"
              >
                {targetBarangays?.length === barangays.length
                  ? `All ${barangays.length} barangays targeted`
                  : targetBarangays?.length === 0
                    ? 'No barangays match these targets'
                    : `${targetBarangays?.length ?? 0} of ${barangays.length} barangays targeted`}
              </p>
            )}
          </Field>
          <FieldSet className="gap-2">
            <FieldLegend variant="label">Hazard classification</FieldLegend>
            <ToggleGroup
              multiple
              variant="outline"
              size="sm"
              aria-label="Hazard classifications"
              value={targetHazards}
              onValueChange={(values) => {
                createAdvisory.reset();
                setTargetHazards(hazardTypeSchema.array().parse(values));
              }}
            >
              {hazardTypeSchema.options.map((hazard) => (
                <ToggleGroupItem key={hazard} value={hazard}>
                  {label(hazard)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </FieldSet>
          <FieldSet className="gap-2">
            <FieldLegend variant="label">Land type</FieldLegend>
            <ToggleGroup
              multiple
              variant="outline"
              size="sm"
              aria-label="Land types"
              value={targetLandTypes}
              onValueChange={(values) => {
                createAdvisory.reset();
                setTargetLandTypes(
                  barangayLandTypeSchema.array().parse(values),
                );
              }}
            >
              {barangayLandTypeSchema.options.map((landType) => (
                <ToggleGroupItem key={landType} value={landType}>
                  {label(landType)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </FieldSet>
          <FieldDescription>
            Map selection, hazard classifications, and land types are
            intersected. Multiple selections within a filter match any selected
            value. Leave all filters clear to target the municipality.
          </FieldDescription>
          <Field>
            <FieldLabel htmlFor="broadcast-title">Title</FieldLabel>
            <Input
              id="broadcast-title"
              value={title}
              maxLength={100}
              onChange={(event) => {
                createAdvisory.reset();
                setTitle(event.target.value);
              }}
              placeholder="e.g. Heavy rainfall warning"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="broadcast-message">Message</FieldLabel>
            <Textarea
              id="broadcast-message"
              value={message}
              maxLength={2000}
              onChange={(event) => {
                createAdvisory.reset();
                setMessage(event.target.value);
              }}
              placeholder="e.g. Residents in high-risk zones are advised..."
              className="min-h-28"
            />
            <FieldDescription>
              Keep it short and specific; residents read it in Messenger.
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel>Templates</FieldLabel>
            <div className="flex flex-wrap gap-1.5">
              {quickTemplates.map((template) => (
                <Button
                  key={template.title}
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    createAdvisory.reset();
                    setTitle(template.title);
                    setMessage(template.message);
                  }}
                >
                  {template.title}
                </Button>
              ))}
            </div>
          </Field>
        </FieldGroup>
      </CardContent>
      {createAdvisory.data && (
        <p role="status" className="px-6 text-sm text-muted-foreground">
          Advisory saved.{' '}
          {formatDeliverySummary(createAdvisory.data.deliveries)}.
        </p>
      )}
      {createAdvisory.error && (
        <p role="alert" className="px-6 text-sm text-destructive">
          Could not send advisory: {createAdvisory.error.message}
        </p>
      )}
      <CardFooter className="justify-end gap-2">
        <Button variant="outline" type="button">
          Save as template
        </Button>
        <Button
          type="button"
          disabled={
            createAdvisory.isPending ||
            !title.trim() ||
            !message.trim() ||
            (selectedIds !== null && selectedIds.length === 0) ||
            !targetBarangays?.length
          }
          onClick={() =>
            createAdvisory.mutate({
              title,
              message,
              targetBarangayIds: selectedIds ?? [],
              targetHazards,
              targetLandTypes,
            })
          }
        >
          <Send data-icon="inline-start" />
          {createAdvisory.isPending ? 'Sending…' : 'Send'}
        </Button>
      </CardFooter>
    </Card>
  );
}

/** Recently sent advisories, searchable, scrolling under a fixed header. */
function SentAdvisories() {
  const [filter, setFilter] = useState('');
  const resendAdvisory = useResendAdvisoryMutation();
  const { data, isPending, isError, refetch } = useQuery(
    broadcastQueries.recentAdvisories(),
  );

  const visible = (data ?? []).filter((advisory) =>
    advisory.messageBody.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <section
      aria-labelledby="sent-advisories"
      className="flex flex-col gap-3 md:h-full md:min-h-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sent-advisories" className="font-medium">
          Sent advisories
        </h2>
        <InputGroup className="w-full sm:w-64">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Filter recent advisories"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Search advisories"
          />
        </InputGroup>
      </div>

      {resendAdvisory.data && (
        <p role="status" className="text-sm text-muted-foreground">
          Advisory resent.{' '}
          {formatDeliverySummary(resendAdvisory.data.deliveries)}.
        </p>
      )}
      {resendAdvisory.error && (
        <p role="alert" className="text-sm text-destructive">
          Could not resend advisory: {resendAdvisory.error.message}
        </p>
      )}

      <div className="flex flex-col gap-3 md:min-h-0 md:flex-1 md:overflow-y-auto">
        {isPending ? (
          <div
            aria-busy="true"
            aria-label="Loading advisories"
            className="contents"
          >
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : isError ? (
          <LoadError what="advisories" onRetry={() => void refetch()} />
        ) : visible.length ? (
          visible.map((advisory) => (
            <BroadcastCard
              key={advisory.id}
              id={advisory.id}
              sender={advisory.createdBy.name}
              sentAt={advisory.sentAt}
              message={advisory.messageBody}
              deliveries={advisory.deliveries}
              onResend={() => {
                resendAdvisory.reset();
                resendAdvisory.mutate(advisory.id);
              }}
              isResending={
                resendAdvisory.isPending &&
                resendAdvisory.variables === advisory.id
              }
            />
          ))
        ) : (
          <Empty className="rounded-xl border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Radio />
              </EmptyMedia>
              <EmptyTitle>
                {filter
                  ? 'No advisories match your search'
                  : 'No advisories yet'}
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </section>
  );
}
