import {
  contactNumberSchema,
  PROXY_LABELS,
  type SeverityLevel,
  type WebReportInput,
} from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { CopyCode } from '@/components/copy-code';
import { HotlineButtons } from '@/components/hotline-buttons';
import { SeveritySlider } from '@/components/severity-slider';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { emptyLocation, LocationPicker } from '@/features/geo';
import { ApiError } from '@/lib/api';
import { useWebReportMutation } from '../mutations';
import { toVictimInputs, type VictimsValue, victimsValid } from '../victims';
import { IncidentTypeSelect } from './incident-type-select';
import { VictimsField } from './victims-field';

/** Tall enough for a thumb tap (44px+), even in a hurry. */
const touchTarget = 'h-11 px-4 text-base';

/** Keeps the page's main action in reach without scrolling to the end. */
const stickyBar =
  'sticky bottom-0 z-10 -mx-4 flex flex-col gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur';

const empty = {
  contactNumber: '',
  incidentTypeId: null as string | null,
  severity: null as SeverityLevel | null,
  location: emptyLocation,
  isProxy: null as boolean | null,
  victims: { anyoneHurt: null, victims: [] } as VictimsValue,
};
type Values = typeof empty;

/** Blank fields stay unknown; responders fill them in or call back. */
function toInput(values: Values): WebReportInput {
  return {
    contactNumber: values.contactNumber,
    incidentTypeId: values.incidentTypeId,
    severity: values.severity,
    barangayId: values.location.barangayId,
    locationText: values.location.text.trim() || null,
    location: values.location.point,
    isProxy: values.isProxy,
    anyoneHurt: values.victims.anyoneHurt,
    victims: toVictimInputs(values.victims),
  };
}

function errorMessage(error: Error) {
  if (error instanceof ApiError && error.status === 429) {
    return 'Too many reports from your network. Wait a few minutes and try again, or call a hotline.';
  }
  return "Your report didn't go through. Check your connection and try again, or call a hotline.";
}

function Submitted({
  trackingToken,
  onAnother,
}: {
  trackingToken: string;
  onAnother: () => void;
}) {
  const statusUrl = `${window.location.origin}/status/${trackingToken}`;
  return (
    // At least a screen tall (less the header and top padding), so the bar
    // sits at the bottom of the screen even though the page is short.
    <div className="flex min-h-[calc(100svh-5rem)] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <CircleCheck className="size-6 text-primary" />
          Report sent
        </h1>
        <p className="text-pretty text-muted-foreground">
          MDRRMO responders can see it now and may call you for details.
        </p>
      </div>
      <section
        aria-labelledby="report-tracking"
        className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:p-5"
      >
        <h2 id="report-tracking" className="text-lg font-semibold">
          Track your report
        </h2>
        <p className="text-sm text-muted-foreground">
          Save this link to check on your report later.
        </p>
        <Link
          to="/status/$token"
          params={{ token: trackingToken }}
          className="font-medium break-all text-primary underline-offset-4 hover:underline"
        >
          {statusUrl}
        </Link>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Tracking code:
          <CopyCode
            value={trackingToken}
            what="tracking code"
            className="text-sm break-all"
          />
        </p>
      </section>
      <section
        aria-labelledby="report-hotlines"
        className="flex flex-col gap-3"
      >
        <h2 id="report-hotlines" className="text-lg font-semibold">
          In an emergency, call
        </h2>
        <HotlineButtons />
      </section>
      <div className={cn(stickyBar, 'mt-auto')}>
        <Button className={touchTarget} onClick={onAnother}>
          Send another report
        </Button>
      </div>
    </div>
  );
}

/** The public report form for residents without Messenger (FR39). */
export function ReportPage() {
  const [values, setValues] = useState(empty);
  const [contactError, setContactError] = useState<string | null>(null);
  const submit = useWebReportMutation();
  const set = <K extends keyof Values>(field: K, value: Values[K]) =>
    setValues((prev) => ({ ...prev, [field]: value }));

  if (submit.isSuccess) {
    return (
      <Submitted
        trackingToken={submit.data.trackingToken}
        onAnother={() => {
          setValues(empty);
          submit.reset();
        }}
      />
    );
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const contact = contactNumberSchema.safeParse(values.contactNumber);
    if (!contact.success) {
      setContactError(
        values.contactNumber.trim()
          ? contact.error.issues[0]!.message
          : 'Enter a number responders can call you on',
      );
      document.getElementById('report-contact')?.focus();
      return;
    }
    submit.mutate(toInput(values), {
      // The confirmation replaces a long form; start it from its heading.
      onSuccess: () => window.scrollTo({ top: 0 }),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Report an incident</h1>
      <section aria-labelledby="report-call" className="flex flex-col gap-3">
        <h2 id="report-call" className="text-lg font-semibold">
          Need help now?
        </h2>
        <HotlineButtons />
      </section>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
        {/* FR41: sending the form records when this was shown. */}
        <p className="text-sm text-muted-foreground">
          MDRRMO Miagao keeps what you send to respond to incidents and keep
          official records. Read our{' '}
          <Link
            to="/privacy"
            className="font-medium text-foreground underline underline-offset-4"
          >
            privacy notice
          </Link>
          .
        </p>
        <FieldGroup>
          <Field data-invalid={contactError ? true : undefined}>
            <FieldLabel htmlFor="report-contact">
              Your mobile number
              <span className="font-normal text-muted-foreground">
                (required)
              </span>
            </FieldLabel>
            <Input
              id="report-contact"
              autoFocus
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              required
              className="h-11 text-base"
              value={values.contactNumber}
              aria-invalid={contactError ? true : undefined}
              onChange={(event) => {
                set('contactNumber', event.target.value);
                setContactError(null);
              }}
            />
            {contactError ? (
              <FieldError>{contactError}</FieldError>
            ) : (
              <FieldDescription>
                A mobile number like 0917 123 4567. Responders call it if they
                need details.
              </FieldDescription>
            )}
          </Field>
          <FieldSeparator />
          <Field>
            <FieldLabel htmlFor="report-type">What happened?</FieldLabel>
            <IncidentTypeSelect
              id="report-type"
              value={values.incidentTypeId}
              onValueChange={(id) => set('incidentTypeId', id)}
            />
          </Field>
          <Field>
            <FieldLabel id="report-severity-label">
              How serious is it?
            </FieldLabel>
            <SeveritySlider
              labelId="report-severity-label"
              value={values.severity}
              onValueChange={(severity) => set('severity', severity)}
            />
          </Field>
          <FieldSeparator />
          <LocationPicker
            withBarangay
            label="Where is it?"
            value={values.location}
            onChange={(location) => set('location', location)}
          />
          <FieldSeparator />
          {/* Unanswered until picked; picking the chosen one again clears it. */}
          <Field>
            <FieldLabel id="report-proxy-label">
              Did this happen to you?
            </FieldLabel>
            <ToggleGroup
              aria-labelledby="report-proxy-label"
              variant="outline"
              value={values.isProxy === null ? [] : [String(values.isProxy)]}
              onValueChange={([next]) =>
                set('isProxy', next === undefined ? null : next === 'true')
              }
            >
              <ToggleGroupItem value="false">
                {PROXY_LABELS.false}
              </ToggleGroupItem>
              <ToggleGroupItem value="true">
                {PROXY_LABELS.true}
              </ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <VictimsField
            value={values.victims}
            onChange={(victims) => set('victims', victims)}
          />
        </FieldGroup>
        {/* Always in reach, so sending never waits on finishing the form. */}
        <div className={stickyBar}>
          {submit.isError && (
            <Alert variant="destructive">
              <AlertTitle>Report not sent</AlertTitle>
              <AlertDescription>{errorMessage(submit.error)}</AlertDescription>
            </Alert>
          )}
          <Button
            type="submit"
            className={touchTarget}
            disabled={submit.isPending || !victimsValid(values.victims)}
          >
            {submit.isPending ? 'Sending…' : 'Send report'}
          </Button>
        </div>
      </form>
    </div>
  );
}
