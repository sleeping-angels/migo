import {
  barangayLandTypeSchema,
  broadcastKindSchema,
  hazardTypeSchema,
  type Barangay,
  type BarangayLandType,
  type BroadcastReachQuery,
  type HazardType,
  type SurveyCreateInput,
} from '@repo/shared';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Radio, SearchIcon, Send, X } from 'lucide-react';
import { DateTimePicker } from '@/components/date-time-picker';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  useCreateSurveyMutation,
} from '../queries';

/** Starting points that fill both the title and the message. */
const advisoryTemplates = [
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
  {
    title: 'Gale Warning',
    message:
      'A gale warning is in effect. Fishing boats and small sea vessels should not go out to sea, and those at sea should return to shore.',
  },
  {
    title: 'Storm Surge Warning',
    message:
      'A storm surge is expected along the coast. Move to higher ground or the nearest evacuation center now, and stay away from the shoreline.',
  },
];

/** Starting points that fill the question, answer options and response window. */
const surveyTemplates = [
  {
    name: 'Household safety check',
    question: 'Are you and your household safe?',
    options: ['Safe', 'Need help'],
    respondWithinHours: 1,
  },
  {
    name: 'Evacuation status',
    question: 'Where is your household staying right now?',
    options: ['At home', 'Evacuation center', 'With relatives', 'Need help'],
    respondWithinHours: 2,
  },
  {
    name: 'Damage check',
    question: 'Was your house damaged?',
    options: ['No damage', 'Partly damaged', 'Totally damaged'],
    respondWithinHours: 24,
  },
  {
    name: 'Power and water check',
    question: 'Do you have electricity and clean water?',
    options: ['Both', 'Power only', 'Water only', 'Neither'],
    respondWithinHours: 12,
  },
];

function toLocalDateTime(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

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

/** Compose a targeted advisory or check-in survey. */
function ComposeCard() {
  const [kind, setKind] = useState<'advisory' | 'survey'>('advisory');
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [options, setOptions] = useState(['Safe', 'Need help']);
  const [respondBy, setRespondBy] = useState(() =>
    toLocalDateTime(new Date(Date.now() + 60 * 60_000)),
  );
  const [formOpenedAt] = useState(() => Date.now());
  const [targetHazards, setTargetHazards] = useState<HazardType[]>([]);
  const [targetLandTypes, setTargetLandTypes] = useState<BarangayLandType[]>(
    [],
  );
  const [isPublished, setIsPublished] = useState(true);
  const createAdvisory = useCreateAdvisoryMutation();
  const createSurvey = useCreateSurveyMutation();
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
  const targetBarangayIds =
    barangays !== undefined &&
    targetBarangays?.length === barangays.length &&
    targetHazards.length === 0 &&
    targetLandTypes.length === 0
      ? []
      : (targetBarangays?.map((barangay) => barangay.id) ?? []);
  const trimmedOptions = options.map((option) => option.trim());
  const optionsAreValid =
    trimmedOptions.length >= 2 &&
    trimmedOptions.length <= 13 &&
    trimmedOptions.every(
      (option) => option.length > 0 && option.length <= 20,
    ) &&
    new Set(trimmedOptions.map((option) => option.toLowerCase())).size ===
      trimmedOptions.length;
  const respondByIsValid =
    Number.isFinite(new Date(respondBy).getTime()) &&
    new Date(respondBy).getTime() > formOpenedAt;
  const isPending = createAdvisory.isPending || createSurvey.isPending;
  const error = createAdvisory.error ?? createSurvey.error;
  const created = createAdvisory.data ?? createSurvey.data;
  const allSelected =
    selectedIds === null ||
    (barangays !== undefined &&
      barangays.length > 0 &&
      selectedIds.length === barangays.length);

  function resetMutations() {
    createAdvisory.reset();
    createSurvey.reset();
  }

  function toggleBarangay(barangay: Barangay) {
    resetMutations();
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
        <CardTitle>
          {kind === 'advisory' ? 'New advisory' : 'New check-in survey'}
        </CardTitle>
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
                  resetMutations();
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
            {!barangaysPending &&
              !barangaysError &&
              targetBarangays?.length !== 0 && (
                <ReachEstimate
                  target={{ targetBarangayIds, targetHazards, targetLandTypes }}
                />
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
                resetMutations();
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
                resetMutations();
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
            <FieldLabel id="broadcast-type-label">Broadcast type</FieldLabel>
            <Tabs
              value={kind}
              onValueChange={(value) => {
                resetMutations();
                const parsed = broadcastKindSchema.safeParse(value);
                if (parsed.success) setKind(parsed.data);
              }}
              className="w-full"
            >
              <TabsList
                variant="line"
                aria-labelledby="broadcast-type-label"
                className="w-full"
              >
                <TabsTrigger value="advisory" className="flex-1">
                  Advisory
                </TabsTrigger>
                <TabsTrigger value="survey" className="flex-1">
                  Check-in survey
                </TabsTrigger>
              </TabsList>
              <TabsContent value="advisory">
                <FieldGroup className="gap-5">
                  <Field>
                    <FieldLabel htmlFor="broadcast-title">Title</FieldLabel>
                    <Input
                      id="broadcast-title"
                      value={title}
                      maxLength={100}
                      onChange={(event) => {
                        resetMutations();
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
                        resetMutations();
                        setMessage(event.target.value);
                      }}
                      placeholder="e.g. Residents in high-risk zones are advised..."
                      className="min-h-28"
                    />
                    <FieldDescription>
                      Keep it short and specific; residents read it in
                      Messenger.
                    </FieldDescription>
                  </Field>
                  <Field orientation="horizontal">
                    <Checkbox
                      id="publish-advisory"
                      checked={isPublished}
                      onCheckedChange={(checked) => {
                        createAdvisory.reset();
                        setIsPublished(checked === true);
                      }}
                    />
                    <div className="flex flex-col gap-1">
                      <Label htmlFor="publish-advisory" className="font-normal">
                        Publish on the public site
                      </Label>
                      <FieldDescription>
                        Anyone can read it at /advisories. You can unpublish it
                        later.
                      </FieldDescription>
                    </div>
                  </Field>
                  <Field>
                    <FieldLabel>Templates</FieldLabel>
                    <div className="flex flex-wrap gap-1.5">
                      {advisoryTemplates.map((template) => (
                        <Button
                          key={template.title}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            resetMutations();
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
              </TabsContent>
              <TabsContent value="survey">
                <FieldGroup className="gap-5">
                  <Field>
                    <FieldLabel htmlFor="broadcast-question">
                      Question
                    </FieldLabel>
                    <Textarea
                      id="broadcast-question"
                      value={message}
                      maxLength={1500}
                      onChange={(event) => {
                        resetMutations();
                        setMessage(event.target.value);
                      }}
                      placeholder="e.g. Are you and your household safe?"
                      className="min-h-28"
                    />
                  </Field>
                  <FieldSet className="gap-2">
                    <FieldLegend variant="label">Answer options</FieldLegend>
                    {options.map((option, index) => (
                      <Field
                        key={index}
                        orientation="horizontal"
                        className="items-center gap-2"
                      >
                        <Input
                          aria-label={`Answer option ${index + 1}`}
                          value={option}
                          maxLength={20}
                          onChange={(event) => {
                            resetMutations();
                            setOptions((current) =>
                              current.map((item, itemIndex) =>
                                itemIndex === index ? event.target.value : item,
                              ),
                            );
                          }}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove answer option ${index + 1}`}
                          disabled={options.length <= 2}
                          onClick={() => {
                            resetMutations();
                            setOptions((current) =>
                              current.filter(
                                (_, itemIndex) => itemIndex !== index,
                              ),
                            );
                          }}
                        >
                          <X />
                        </Button>
                      </Field>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={options.length >= 13}
                      onClick={() => {
                        resetMutations();
                        setOptions((current) => [...current, '']);
                      }}
                    >
                      <Plus data-icon="inline-start" />
                      Add answer option
                    </Button>
                    <FieldDescription>
                      Residents tap one option to reply. Each option can be up
                      to 20 characters.
                    </FieldDescription>
                  </FieldSet>
                  <Field>
                    <FieldLabel htmlFor="broadcast-respond-by">
                      Respond by
                    </FieldLabel>
                    <DateTimePicker
                      id="broadcast-respond-by"
                      label="Respond by"
                      min={toLocalDateTime(new Date())}
                      value={respondBy}
                      onChange={(value) => {
                        resetMutations();
                        setRespondBy(value);
                      }}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Templates</FieldLabel>
                    <div className="flex flex-wrap gap-1.5">
                      {surveyTemplates.map((template) => (
                        <Button
                          key={template.name}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            resetMutations();
                            setMessage(template.question);
                            setOptions(template.options);
                            setRespondBy(
                              toLocalDateTime(
                                new Date(
                                  Date.now() +
                                    template.respondWithinHours * 3_600_000,
                                ),
                              ),
                            );
                          }}
                        >
                          {template.name}
                        </Button>
                      ))}
                    </div>
                  </Field>
                </FieldGroup>
              </TabsContent>
            </Tabs>
          </Field>
        </FieldGroup>
      </CardContent>
      {created && (
        <p role="status" className="px-6 text-sm text-muted-foreground">
          {created.kind === 'survey' ? 'Survey sent.' : 'Advisory saved.'}{' '}
          {formatDeliverySummary(created.deliveries)}.
        </p>
      )}
      {error && (
        <p role="alert" className="px-6 text-sm text-destructive">
          Could not send broadcast: {error.message}
        </p>
      )}
      <CardFooter className="justify-end gap-2">
        <Button
          type="button"
          disabled={
            isPending ||
            (kind === 'advisory' && !title.trim()) ||
            !message.trim() ||
            (kind === 'survey' && (!optionsAreValid || !respondByIsValid)) ||
            (selectedIds !== null && selectedIds.length === 0) ||
            !targetBarangays?.length
          }
          onClick={() => {
            if (kind === 'advisory') {
              createAdvisory.mutate({
                title,
                message,
                targetBarangayIds,
                targetHazards,
                targetLandTypes,
                isPublished,
              });
              return;
            }
            const input: SurveyCreateInput = {
              question: message,
              options: trimmedOptions,
              respondBy: new Date(respondBy).toISOString(),
              targetBarangayIds,
              targetHazards,
              targetLandTypes,
            };
            createSurvey.mutate(input);
          }}
        >
          <Send data-icon="inline-start" />
          {isPending ? 'Sending…' : kind === 'survey' ? 'Send survey' : 'Send'}
        </Button>
      </CardFooter>
    </Card>
  );
}

/** Sent broadcasts, searchable and paginated, scrolling under a fixed header. */
function residents(count: number) {
  return `${count} ${count === 1 ? 'resident' : 'residents'}`;
}

/** How many opted-in residents in the target a send now would reach. */
function ReachEstimate({ target }: { target: BroadcastReachQuery }) {
  const { data, isError } = useQuery(broadcastQueries.reach(target));
  if (isError) {
    return (
      <p className="text-xs text-muted-foreground">
        Couldn't estimate how many residents this reaches.
      </p>
    );
  }
  if (!data) return null;
  return (
    <p
      aria-live="polite"
      aria-atomic="true"
      className="text-xs text-muted-foreground"
    >
      Reaches {residents(data.reachable)} now · {data.outsideWindow} outside the
      24-hour Messenger window · {data.unreachable} never messaged the Page
    </p>
  );
}

function SentAdvisories() {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const { data, isPending, isError, refetch } = useQuery(
    broadcastQueries.page(page, filter),
  );
  const pageCount = Math.ceil((data?.total ?? 0) / 5);
  const pageStart = (page - 1) * 5;

  return (
    <section
      aria-labelledby="sent-broadcasts"
      className="flex flex-col gap-3 md:h-full md:min-h-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="sent-broadcasts" className="font-medium">
          Broadcasts
        </h2>
        <InputGroup className="w-full sm:w-64">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="Search broadcasts"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setPage(1);
            }}
            placeholder="Search broadcasts"
          />
        </InputGroup>
      </div>

      <div className="flex min-h-0 flex-col gap-3 md:flex-1 md:overflow-y-auto md:overscroll-contain">
        {isPending ? (
          <div
            aria-busy="true"
            aria-label="Loading broadcasts"
            className="contents"
          >
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-28 w-full" />
          </div>
        ) : isError ? (
          <LoadError what="broadcasts" onRetry={() => void refetch()} />
        ) : data.items.length ? (
          data.items.map((broadcast) => (
            <BroadcastCard key={broadcast.id} broadcast={broadcast} />
          ))
        ) : (
          <Empty className="rounded-xl border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Radio />
              </EmptyMedia>
              <EmptyTitle>
                {filter
                  ? 'No broadcasts match your search'
                  : 'No broadcasts yet'}
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        )}
      </div>
      {data && pageCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p aria-live="polite" className="text-sm text-muted-foreground">
            Showing {pageStart + 1}–
            {Math.min(pageStart + data.items.length, data.total)} of{' '}
            {data.total} broadcasts
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 1}
              onClick={() => setPage((current) => current - 1)}
            >
              Previous
            </Button>
            <span className="text-sm text-muted-foreground">
              Page {page} of {pageCount}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pageCount}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
