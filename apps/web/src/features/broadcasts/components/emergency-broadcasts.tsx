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
import { Plus, Send, X } from 'lucide-react';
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
  Field,
  FieldGroup,
  FieldLegend,
  FieldLabel,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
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
import { SentBroadcasts } from './sent-broadcasts';
import type { BroadcastsSearch } from '../lib/broadcasts-search';
import { formatDeliverySummary } from '../lib/delivery-summary';
import {
  broadcastQueries,
  useCreateAdvisoryMutation,
  useCreateSurveyMutation,
} from '../queries';
import { OVERLAY_COLORS } from '@/lib/map-palette';
import { ScrollArea } from '@/components/ui/scroll-area';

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

/**
 * `/dashboard/broadcasts`: compose an advisory beside the ones already sent,
 * whose search, filters, sort and page come from the URL.
 */
export function EmergencyBroadcasts({
  params = {},
}: {
  params?: BroadcastsSearch;
}) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div className="flex flex-col gap-4">
        <ComposeCard />
        <SentBroadcasts params={params} />
      </div>
    );
  }

  return (
    // The page fills main and each column scrolls on its own.
    <ResizablePanelGroup orientation="horizontal" className="h-full">
      {/* p-px keeps the card's ring from being clipped by the panel. */}
      <ResizablePanel defaultSize="58" minSize="35" className="p-px pr-3">
        <ComposeCard />
      </ResizablePanel>
      <ResizableHandle withHandle />
      <ResizablePanel defaultSize="42" minSize="30" className="p-px pl-3">
        <SentBroadcasts params={params} />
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
      <ScrollArea className="md:min-h-0 md:flex-1">
        <CardContent>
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
                  // A step out from the default, so the short map shows the whole town.
                  zoom={10.5}
                  barangays={barangays}
                  color={(barangay) =>
                    targetBarangays?.some((item) => item.id === barangay.id)
                      ? OVERLAY_COLORS.highlight
                      : OVERLAY_COLORS.neutral
                  }
                  onBarangayClick={toggleBarangay}
                />
              )}
              {!barangaysPending && !barangaysError && (
                <TargetSummary
                  count={targetBarangays?.length ?? 0}
                  total={barangays.length}
                  target={{ targetBarangayIds, targetHazards, targetLandTypes }}
                />
              )}
            </Field>
            <FieldSet className="gap-3 rounded-lg border p-3">
              <FieldLegend variant="label">Narrow the target</FieldLegend>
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
            </FieldSet>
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
                      <FieldLabel htmlFor="broadcast-message">
                        Message
                      </FieldLabel>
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
                      <Label htmlFor="publish-advisory" className="font-normal">
                        Publish on the public site
                      </Label>
                    </Field>
                  </FieldGroup>
                </TabsContent>
                <TabsContent value="survey">
                  <FieldGroup className="gap-5">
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
                                  itemIndex === index
                                    ? event.target.value
                                    : item,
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
                  </FieldGroup>
                </TabsContent>
              </Tabs>
            </Field>
          </FieldGroup>
        </CardContent>
      </ScrollArea>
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

function residents(count: number) {
  return `${count} ${count === 1 ? 'resident' : 'residents'}`;
}

/** Which barangays the target covers and who a send now would reach. */
function TargetSummary({
  count,
  total,
  target,
}: {
  count: number;
  total: number;
  target: BroadcastReachQuery;
}) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="flex flex-col gap-1 rounded-lg bg-muted/50 px-3 py-2 text-sm"
    >
      <p className="font-medium">
        {count === total
          ? `All ${total} barangays targeted`
          : count === 0
            ? 'No barangays match these targets'
            : `${count} of ${total} barangays targeted`}
      </p>
      {count > 0 && <ReachEstimate target={target} />}
    </div>
  );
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
    <p className="text-xs text-muted-foreground">
      Reaches {residents(data.reachable)} now · {data.outsideWindow} outside the
      24-hour Messenger window · {data.unreachable} never messaged the Page
    </p>
  );
}
