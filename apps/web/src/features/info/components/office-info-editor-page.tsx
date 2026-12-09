import {
  type GeoPoint,
  type OfficeInfo,
  type OfficeInfoUpdate,
  officeInfoUpdateSchema,
} from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { LocationPicker } from '@/features/geo';
import { useUpdateOfficeInfoMutation } from '../mutations';
import { infoQueries } from '../queries';

type Errors = Partial<Record<keyof OfficeInfoUpdate | 'form', string>>;

/** The form's values; the pin is cleared while a barangay search waits for one. */
type Values = Omit<OfficeInfoUpdate, 'location'> & {
  location: GeoPoint | null;
};

function OfficeInfoForm({ info }: { info: OfficeInfo }) {
  const update = useUpdateOfficeInfoMutation();
  const [values, setValues] = useState<Values>(info);
  const [errors, setErrors] = useState<Errors>({});
  const set = (changes: Partial<Values>) => {
    setValues((current) => ({ ...current, ...changes }));
    setErrors({});
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = officeInfoUpdateSchema.safeParse(values);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        const key = (issue.path[0] as keyof OfficeInfoUpdate) ?? 'form';
        next[key] ??=
          key === 'location' ? 'Pin the office on the map.' : issue.message;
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
    <form onSubmit={submit} className="flex max-w-2xl flex-col gap-4">
      <FieldGroup>
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor="office-name">Office name</FieldLabel>
          <Input
            id="office-name"
            value={values.name}
            aria-invalid={errors.name ? true : undefined}
            onChange={(event) => set({ name: event.target.value })}
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>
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
        <Field data-invalid={errors.hours ? true : undefined}>
          <FieldLabel htmlFor="office-hours">Hours</FieldLabel>
          <Input
            id="office-hours"
            value={values.hours}
            aria-invalid={errors.hours ? true : undefined}
            onChange={(event) => set({ hours: event.target.value })}
          />
          {errors.hours && <FieldError>{errors.hours}</FieldError>}
        </Field>
        <Field data-invalid={errors.phone ? true : undefined}>
          <FieldLabel htmlFor="office-phone">Phone</FieldLabel>
          <Input
            id="office-phone"
            type="tel"
            value={values.phone}
            aria-invalid={errors.phone ? true : undefined}
            onChange={(event) => set({ phone: event.target.value })}
          />
          {errors.phone && <FieldError>{errors.phone}</FieldError>}
        </Field>
        <Field data-invalid={errors.facebook ? true : undefined}>
          <FieldLabel htmlFor="office-facebook">Facebook page</FieldLabel>
          <Input
            id="office-facebook"
            value={values.facebook}
            aria-invalid={errors.facebook ? true : undefined}
            onChange={(event) => set({ facebook: event.target.value })}
          />
          {errors.facebook && <FieldError>{errors.facebook}</FieldError>}
        </Field>
        <Field data-invalid={errors.staff ? true : undefined}>
          <FieldLabel htmlFor="office-staff">Staff roles</FieldLabel>
          <Textarea
            id="office-staff"
            rows={3}
            value={values.staff}
            aria-invalid={errors.staff ? true : undefined}
            onChange={(event) => set({ staff: event.target.value })}
          />
          {errors.staff && <FieldError>{errors.staff}</FieldError>}
        </Field>
      </FieldGroup>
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
