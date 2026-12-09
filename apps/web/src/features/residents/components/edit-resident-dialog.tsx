import { useForm } from '@tanstack/react-form';
import { residentUpdateSchema, type ResidentProfile } from '@repo/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { LanguageSelect } from '@/components/language-select';
import { SexToggle } from '@/components/sex-toggle';
import { Switch } from '@/components/ui/switch';
import { LocationPicker, type LocationValue } from '@/features/geo';
import { useUpdateResident } from '../mutations';

const blankToNull = (s: string) => s.trim() || null;

function toFormValues(r: ResidentProfile) {
  return {
    name: r.name ?? '',
    contactNumber: r.contactNumber ?? '',
    age: r.age?.toString() ?? '',
    sex: r.sex,
    home: {
      text: r.locationText ?? '',
      point: r.location,
      barangayId: r.barangayId,
    } as LocationValue,
    languagePreference: r.languagePreference,
    broadcastsOptIn: r.broadcastsOptIn,
  };
}
type FormValues = ReturnType<typeof toFormValues>;

function toPayload(v: FormValues) {
  return {
    name: blankToNull(v.name),
    contactNumber: blankToNull(v.contactNumber),
    age: v.age.trim() === '' ? null : Number(v.age),
    sex: v.sex,
    locationText: blankToNull(v.home.text),
    barangayId: v.home.barangayId,
    location: v.home.point,
    languagePreference: v.languagePreference,
    broadcastsOptIn: v.broadcastsOptIn,
  };
}

export function EditResidentDialog({
  resident,
  open,
  onOpenChange,
}: {
  resident: ResidentProfile;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] overflow-y-auto sm:max-w-lg">
        {open && (
          <EditForm resident={resident} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditForm({
  resident,
  onDone,
}: {
  resident: ResidentProfile;
  onDone: () => void;
}) {
  const update = useUpdateResident(resident.id);
  const form = useForm({
    defaultValues: toFormValues(resident),
    validators: {
      onSubmit: ({ value }) => {
        const result = residentUpdateSchema.safeParse(toPayload(value));
        if (result.success) return undefined;
        const fields: Record<string, string> = {};
        for (const issue of result.error.issues) {
          fields[String(issue.path[0])] ??= issue.message;
        }
        return { fields };
      },
    },
    onSubmit: async ({ value }) => {
      try {
        await update.mutateAsync(toPayload(value));
        toast.success('Profile updated');
        onDone();
      } catch {
        toast.error('Could not save the profile');
      }
    },
  });

  type TextName = 'name' | 'contactNumber' | 'age';
  const text = (
    name: TextName,
    label: string,
    inputMode?: 'tel' | 'numeric',
  ) => (
    <form.Field name={name}>
      {(f) => (
        <Field>
          <FieldLabel htmlFor={name}>{label}</FieldLabel>
          <Input
            id={name}
            inputMode={inputMode}
            value={f.state.value}
            onChange={(e) => f.handleChange(e.target.value)}
          />
          <FieldError>{f.state.meta.errors[0]}</FieldError>
        </Field>
      )}
    </form.Field>
  );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void form.handleSubmit();
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>Edit profile</DialogTitle>
        <DialogDescription>
          Changes apply to this resident's future reports.
        </DialogDescription>
      </DialogHeader>

      {text('name', 'Name')}
      {text('contactNumber', 'Contact number', 'tel')}
      {text('age', 'Age', 'numeric')}

      <form.Field name="sex">
        {(f) => (
          <Field>
            <FieldLabel>Sex</FieldLabel>
            <SexToggle
              label="Sex"
              value={f.state.value}
              onChange={f.handleChange}
            />
          </Field>
        )}
      </form.Field>

      <form.Field name="home">
        {(f) => (
          <>
            <LocationPicker
              label="Home address"
              withBarangay
              value={f.state.value}
              onChange={f.handleChange}
            />
            <FieldError>{f.state.meta.errors[0]}</FieldError>
          </>
        )}
      </form.Field>

      <form.Field name="languagePreference">
        {(f) => (
          <Field>
            <FieldLabel htmlFor="language">Preferred language</FieldLabel>
            <LanguageSelect
              id="language"
              value={f.state.value}
              onChange={f.handleChange}
            />
          </Field>
        )}
      </form.Field>

      <form.Field name="broadcastsOptIn">
        {(f) => (
          <Field orientation="horizontal">
            <FieldLabel htmlFor="optIn">Receives advisories</FieldLabel>
            <Switch
              id="optIn"
              checked={f.state.value}
              onCheckedChange={f.handleChange}
            />
          </Field>
        )}
      </form.Field>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <form.Subscribe selector={(s) => s.isSubmitting}>
          {(submitting) => (
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving…' : 'Save'}
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  );
}
