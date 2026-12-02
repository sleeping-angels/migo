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
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import { useUpdateResident } from '../mutations';

const blankToNull = (s: string) => s.trim() || null;

function toFormValues(r: ResidentProfile) {
  return {
    name: r.name ?? '',
    contactNumber: r.contactNumber ?? '',
    age: r.age?.toString() ?? '',
    sex: (r.sex ?? '') as '' | 'male' | 'female',
    locationText: r.locationText ?? '',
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
    sex: v.sex === '' ? null : v.sex,
    locationText: blankToNull(v.locationText),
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
      <DialogContent>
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

  type TextName = 'name' | 'contactNumber' | 'age' | 'locationText';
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
      {text('locationText', 'Home address')}

      <form.Field name="sex">
        {(f) => (
          <Field>
            <FieldLabel htmlFor="sex">Sex</FieldLabel>
            <NativeSelect
              id="sex"
              value={f.state.value}
              onChange={(e) =>
                f.handleChange(e.target.value as FormValues['sex'])
              }
            >
              <NativeSelectOption value="">Not set</NativeSelectOption>
              <NativeSelectOption value="male">Male</NativeSelectOption>
              <NativeSelectOption value="female">Female</NativeSelectOption>
            </NativeSelect>
          </Field>
        )}
      </form.Field>

      <form.Field name="languagePreference">
        {(f) => (
          <Field>
            <FieldLabel htmlFor="language">Preferred language</FieldLabel>
            <NativeSelect
              id="language"
              value={f.state.value}
              onChange={(e) =>
                f.handleChange(
                  e.target.value as FormValues['languagePreference'],
                )
              }
            >
              <NativeSelectOption value="tgl">Tagalog</NativeSelectOption>
              <NativeSelectOption value="hil">Hiligaynon</NativeSelectOption>
              <NativeSelectOption value="krj">Kinaray-a</NativeSelectOption>
              <NativeSelectOption value="eng">English</NativeSelectOption>
            </NativeSelect>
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
