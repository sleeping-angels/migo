import {
  type GeoPoint,
  type OfficeDayHours,
  type OfficeInfo,
  officeInfoUpdateSchema,
  WEEKDAY_LABELS,
  WEEKDAYS,
  type Weekday,
} from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpIcon, PlusIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LoadError } from '@/components/load-error';
import { TimePicker } from '@/components/reui/time-picker';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { LocationPicker } from '@/features/geo';
import { useUpdateOfficeInfoMutation } from '../mutations';
import { infoQueries } from '../queries';

const MAX_PHONES = 4;
const MAX_STAFF = 20;

/** The hours a newly ticked day starts with: a government office day. */
const DEFAULT_DAY = { opens: '08:00', closes: '17:00' };

/** Errors keyed by the field's path, such as `phones.1` or `staff.0.role`. */
type Errors = Record<string, string>;

/**
 * The form's values: blanks stay empty strings until the schema reads them as
 * null, and the pin is cleared while a barangay search waits for one.
 */
type Values = {
  name: string;
  address: string;
  location: GeoPoint | null;
  hours: { alwaysOpen: boolean; schedule: OfficeDayHours[]; note: string };
  phones: string[];
  facebook: string;
  staff: { role: string; name: string }[];
};

function toValues(info: OfficeInfo): Values {
  return {
    ...info,
    hours: { ...info.hours, note: info.hours.note ?? '' },
    facebook: info.facebook ?? '',
    staff: info.staff.map(({ role, name }) => ({ role, name: name ?? '' })),
  };
}

function OfficeInfoForm({ info }: { info: OfficeInfo }) {
  const update = useUpdateOfficeInfoMutation();
  const [values, setValues] = useState<Values>(() => toValues(info));
  const [errors, setErrors] = useState<Errors>({});
  const set = (changes: Partial<Values>) => {
    setValues((current) => ({ ...current, ...changes }));
    setErrors({});
  };
  const setHours = (changes: Partial<Values['hours']>) =>
    set({ hours: { ...values.hours, ...changes } });
  const invalid = (path: string) => (errors[path] ? true : undefined);

  const dayIndex = (day: Weekday) =>
    values.hours.schedule.findIndex((entry) => entry.day === day);
  const toggleDay = (day: Weekday, open: boolean) =>
    setHours({
      schedule: open
        ? [...values.hours.schedule, { day, ...DEFAULT_DAY }].sort(
            (a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day),
          )
        : values.hours.schedule.filter((entry) => entry.day !== day),
    });
  const setDay = (day: Weekday, changes: Partial<OfficeDayHours>) =>
    setHours({
      schedule: values.hours.schedule.map((entry) =>
        entry.day === day ? { ...entry, ...changes } : entry,
      ),
    });

  const setPhone = (index: number, phone: string) =>
    set({ phones: values.phones.map((p, i) => (i === index ? phone : p)) });
  const setStaff = (index: number, changes: Partial<Values['staff'][number]>) =>
    set({
      staff: values.staff.map((member, i) =>
        i === index ? { ...member, ...changes } : member,
      ),
    });
  const moveStaffUp = (index: number) => {
    const staff = [...values.staff];
    [staff[index - 1], staff[index]] = [staff[index]!, staff[index - 1]!];
    set({ staff });
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = officeInfoUpdateSchema.safeParse(values);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join('.') || 'form';
        next[key] ??= key.startsWith('location')
          ? 'Pin the office on the map.'
          : issue.message;
      }
      setErrors(next);
      return;
    }
    try {
      await update.mutateAsync(parsed.data);
      toast.success('Office info saved.');
    } catch {
      setErrors({ form: "Couldn't save. Try again." });
    }
  };

  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-6">
      <Field data-invalid={invalid('name')}>
        <FieldLabel htmlFor="office-name">Office name</FieldLabel>
        <Input
          id="office-name"
          value={values.name}
          aria-invalid={invalid('name')}
          onChange={(event) => set({ name: event.target.value })}
        />
        {errors.name && <FieldError>{errors.name}</FieldError>}
      </Field>

      <FieldSeparator />

      <FieldSet>
        <FieldLegend>Address</FieldLegend>
        <LocationPicker
          label="Address"
          value={{
            text: values.address,
            point: values.location,
            barangayId: null,
          }}
          onChange={({ text, point }) =>
            set({ address: text, location: point })
          }
        />
        {(errors.address || errors.location) && (
          <FieldError>{errors.address ?? errors.location}</FieldError>
        )}
      </FieldSet>

      <FieldSeparator />

      <FieldSet>
        <FieldLegend>Hours</FieldLegend>
        <FieldDescription>Times are in Philippine time.</FieldDescription>
        <Field orientation="horizontal">
          <Checkbox
            id="office-always-open"
            checked={values.hours.alwaysOpen}
            onCheckedChange={(checked) => setHours({ alwaysOpen: checked })}
          />
          <FieldLabel htmlFor="office-always-open">
            Open 24/7 for emergencies
          </FieldLabel>
        </Field>
        <div className="flex flex-col gap-2">
          {WEEKDAYS.map((day) => {
            const index = dayIndex(day);
            const entry = values.hours.schedule[index];
            const error =
              errors[`hours.schedule.${index}.opens`] ??
              errors[`hours.schedule.${index}.closes`];
            return (
              <div key={day} className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-3">
                  <Field orientation="horizontal" className="w-20">
                    <Checkbox
                      id={`office-day-${day}`}
                      checked={!!entry}
                      onCheckedChange={(checked) => toggleDay(day, checked)}
                    />
                    <FieldLabel htmlFor={`office-day-${day}`}>
                      {WEEKDAY_LABELS[day]}
                    </FieldLabel>
                  </Field>
                  {entry ? (
                    <>
                      <TimePicker
                        hourCycle={12}
                        aria-label={`${WEEKDAY_LABELS[day]} opens`}
                        className="w-32"
                        value={entry.opens || null}
                        invalid={!!error}
                        onValueChange={(time) =>
                          setDay(day, { opens: time ?? '' })
                        }
                      />
                      <span className="text-muted-foreground">to</span>
                      <TimePicker
                        hourCycle={12}
                        aria-label={`${WEEKDAY_LABELS[day]} closes`}
                        className="w-32"
                        value={entry.closes || null}
                        invalid={!!error}
                        onValueChange={(time) =>
                          setDay(day, { closes: time ?? '' })
                        }
                      />
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      Closed
                    </span>
                  )}
                </div>
                {error && <FieldError>{error}</FieldError>}
              </div>
            );
          })}
        </div>
        <Field data-invalid={invalid('hours.note')}>
          <FieldLabel htmlFor="office-hours-note">Note (optional)</FieldLabel>
          <Input
            id="office-hours-note"
            placeholder="Closed on holidays"
            value={values.hours.note}
            aria-invalid={invalid('hours.note')}
            onChange={(event) => setHours({ note: event.target.value })}
          />
          {errors['hours.note'] && (
            <FieldError>{errors['hours.note']}</FieldError>
          )}
        </Field>
        {(errors.hours || errors['hours.schedule']) && (
          <FieldError>{errors.hours ?? errors['hours.schedule']}</FieldError>
        )}
      </FieldSet>

      <FieldSeparator />

      <FieldSet>
        <FieldLegend>Contact</FieldLegend>
        <FieldSet>
          <FieldLegend variant="label">Phone numbers</FieldLegend>
          <FieldDescription>
            The first one is the number chat replies give for emergencies.
          </FieldDescription>
          {values.phones.map((phone, index) => (
            <Field key={index} data-invalid={invalid(`phones.${index}`)}>
              <div className="flex gap-2">
                <Input
                  type="tel"
                  aria-label={`Phone ${index + 1}`}
                  placeholder="(033) 337-6249"
                  value={phone}
                  aria-invalid={invalid(`phones.${index}`)}
                  onChange={(event) => setPhone(index, event.target.value)}
                />
                {values.phones.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove phone ${index + 1}`}
                    onClick={() =>
                      set({
                        phones: values.phones.filter((_, i) => i !== index),
                      })
                    }
                  >
                    <XIcon />
                  </Button>
                )}
              </div>
              {errors[`phones.${index}`] && (
                <FieldError>{errors[`phones.${index}`]}</FieldError>
              )}
            </Field>
          ))}
          {errors.phones && <FieldError>{errors.phones}</FieldError>}
          {values.phones.length < MAX_PHONES && (
            <div>
              <Button
                type="button"
                variant="outline"
                onClick={() => set({ phones: [...values.phones, ''] })}
              >
                <PlusIcon data-icon="inline-start" />
                Add number
              </Button>
            </div>
          )}
        </FieldSet>

        <Field data-invalid={invalid('facebook')}>
          <FieldLabel htmlFor="office-facebook">
            Facebook page (optional)
          </FieldLabel>
          <Input
            id="office-facebook"
            type="url"
            placeholder="https://www.facebook.com/…"
            value={values.facebook}
            aria-invalid={invalid('facebook')}
            onChange={(event) => set({ facebook: event.target.value })}
          />
          {errors.facebook && <FieldError>{errors.facebook}</FieldError>}
        </Field>
      </FieldSet>

      <FieldSeparator />

      <FieldSet>
        <FieldLegend>Staff</FieldLegend>
        <FieldDescription>
          In the order the info page lists them. Add a name only if the office
          publishes it.
        </FieldDescription>
        {values.staff.map((member, index) => {
          const error =
            errors[`staff.${index}.role`] ?? errors[`staff.${index}.name`];
          return (
            <div key={index} className="flex flex-col gap-1">
              <div className="flex gap-2">
                <Input
                  aria-label={`Role ${index + 1}`}
                  placeholder="Role"
                  value={member.role}
                  aria-invalid={invalid(`staff.${index}.role`)}
                  onChange={(event) =>
                    setStaff(index, { role: event.target.value })
                  }
                />
                <Input
                  aria-label={`Name ${index + 1}`}
                  placeholder="Name (optional)"
                  value={member.name}
                  aria-invalid={invalid(`staff.${index}.name`)}
                  onChange={(event) =>
                    setStaff(index, { name: event.target.value })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Move role ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => moveStaffUp(index)}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove role ${index + 1}`}
                  disabled={values.staff.length === 1}
                  onClick={() =>
                    set({ staff: values.staff.filter((_, i) => i !== index) })
                  }
                >
                  <XIcon />
                </Button>
              </div>
              {error && <FieldError>{error}</FieldError>}
            </div>
          );
        })}
        {errors.staff && <FieldError>{errors.staff}</FieldError>}
        {values.staff.length < MAX_STAFF && (
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                set({ staff: [...values.staff, { role: '', name: '' }] })
              }
            >
              <PlusIcon data-icon="inline-start" />
              Add role
            </Button>
          </div>
        )}
      </FieldSet>

      {errors.form && <FieldError>{errors.form}</FieldError>}
      <div>
        <Button type="submit" disabled={update.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** The office details `/info` and chat answers show (FR18). */
export function OfficeInfoEditorPage() {
  const { data, isPending, isError, refetch } = useQuery(infoQueries.office());

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Office information</h1>
        <p className="text-sm text-muted-foreground">
          What residents see on the info page and ask the bot about.
        </p>
      </div>
      {isPending ? (
        <Skeleton className="h-64 max-w-2xl" />
      ) : isError ? (
        <LoadError what="office info" onRetry={() => void refetch()} />
      ) : (
        <OfficeInfoForm info={data} />
      )}
    </div>
  );
}
