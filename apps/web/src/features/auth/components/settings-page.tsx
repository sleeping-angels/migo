import { useForm, useStore } from '@tanstack/react-form';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useChangePasswordMutation, useUpdateNameMutation } from '../mutations';
import { authQueries } from '../queries';
import { SoundField } from './sound-field';
import { ThemeField } from './theme-field';
import { showsError } from '@/lib/form';

/** Better Auth's default password length limits. */
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

const MAX_NAME = 100;

const nameSchema = z
  .string()
  .trim()
  .min(1, 'Enter your name.')
  .max(MAX_NAME, `Use at most ${MAX_NAME} characters.`);

const passwordSchemas = {
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z
    .string()
    .min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters.`)
    .max(MAX_PASSWORD, `Use at most ${MAX_PASSWORD} characters.`),
};

/**
 * Shows the server's message for a Better Auth error. Anything else was
 * thrown by `fetch`, such as "Failed to fetch" when the network is down.
 */
function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return "Can't reach the server. Try again.";
  return error instanceof Object &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message
    ? error.message
    : fallback;
}

function ProfileForm({ name }: { name: string }) {
  const updateName = useUpdateNameMutation();
  const form = useForm({
    defaultValues: { name },
    onSubmit: async ({ value }) => {
      try {
        await updateName.mutateAsync(value.name.trim());
        toast.success('Name updated.');
      } catch {
        // Shown below the form from the mutation's error.
      }
    },
  });

  const submitted = useStore(form.store, (state) => state.submissionAttempts);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldGroup>
        <form.Field name="name" validators={{ onChange: nameSchema }}>
          {(field) => {
            const isInvalid = showsError(field.state.meta, submitted);
            return (
              <Field data-invalid={isInvalid}>
                <FieldLabel htmlFor="name">Name</FieldLabel>
                <Input
                  id="name"
                  name={field.name}
                  autoComplete="name"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={isInvalid}
                />
                {isInvalid && <FieldError errors={field.state.meta.errors} />}
              </Field>
            );
          }}
        </form.Field>
        {updateName.isError && (
          <FieldError>
            {errorMessage(updateName.error, "Couldn't update your name.")}
          </FieldError>
        )}
        <form.Subscribe
          selector={(state) => [
            state.isSubmitting,
            state.values.name.trim() === name,
          ]}
        >
          {([isSubmitting, isUnchanged]) => (
            <Field orientation="horizontal">
              <Button type="submit" disabled={isSubmitting || isUnchanged}>
                {isSubmitting ? 'Saving…' : 'Save'}
              </Button>
            </Field>
          )}
        </form.Subscribe>
      </FieldGroup>
    </form>
  );
}

type PasswordFieldName = 'currentPassword' | 'newPassword' | 'confirmPassword';

const passwordFields: {
  name: PasswordFieldName;
  label: string;
  autoComplete: string;
}[] = [
  {
    name: 'currentPassword',
    label: 'Current password',
    autoComplete: 'current-password',
  },
  { name: 'newPassword', label: 'New password', autoComplete: 'new-password' },
  {
    name: 'confirmPassword',
    label: 'Confirm new password',
    autoComplete: 'new-password',
  },
];

function PasswordForm() {
  const changePassword = useChangePasswordMutation();
  const form = useForm({
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
      revokeOtherSessions: true,
    },
    onSubmit: async ({ value, formApi }) => {
      try {
        await changePassword.mutateAsync({
          currentPassword: value.currentPassword,
          newPassword: value.newPassword,
          revokeOtherSessions: value.revokeOtherSessions,
        });
      } catch {
        // Shown below the form from the mutation's error.
        return;
      }
      formApi.reset();
      toast.success('Password changed.');
    },
  });

  const submitted = useStore(form.store, (state) => state.submissionAttempts);

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <FieldSet>
        <FieldLegend>Change password</FieldLegend>
        <FieldDescription>
          Enter your current password to set a new one.
        </FieldDescription>
        <FieldGroup>
          {passwordFields.map(({ name, label, autoComplete }) => (
            <form.Field
              key={name}
              name={name}
              validators={{
                onChangeListenTo:
                  name === 'confirmPassword' ? ['newPassword'] : undefined,
                onChange: ({ value, fieldApi }) =>
                  name === 'confirmPassword'
                    ? value === fieldApi.form.getFieldValue('newPassword')
                      ? undefined
                      : { message: "Passwords don't match." }
                    : passwordSchemas[name].safeParse(value).error?.issues[0],
              }}
            >
              {(field) => {
                const isInvalid = showsError(field.state.meta, submitted);
                return (
                  <Field data-invalid={isInvalid}>
                    <FieldLabel htmlFor={name}>{label}</FieldLabel>
                    <Input
                      id={name}
                      name={name}
                      type="password"
                      autoComplete={autoComplete}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) =>
                        field.handleChange(event.target.value)
                      }
                      aria-invalid={isInvalid}
                    />
                    {isInvalid && (
                      <FieldError errors={field.state.meta.errors} />
                    )}
                  </Field>
                );
              }}
            </form.Field>
          ))}
          <form.Field name="revokeOtherSessions">
            {(field) => (
              <Field orientation="horizontal">
                <Checkbox
                  id="revokeOtherSessions"
                  checked={field.state.value}
                  onCheckedChange={(checked) => field.handleChange(checked)}
                />
                <FieldLabel htmlFor="revokeOtherSessions">
                  Sign out of other devices
                </FieldLabel>
              </Field>
            )}
          </form.Field>
          {changePassword.isError && (
            <FieldError>
              {errorMessage(
                changePassword.error,
                "Couldn't change your password.",
              )}
            </FieldError>
          )}
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Field orientation="horizontal">
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Changing…' : 'Change password'}
                </Button>
              </Field>
            )}
          </form.Subscribe>
        </FieldGroup>
      </FieldSet>
    </form>
  );
}

export function SettingsPage() {
  const { data: session } = useQuery(authQueries.session());

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-muted-foreground">Your account details.</p>
      </div>
      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="account">Account</TabsTrigger>
          <TabsTrigger value="preferences">Preferences</TabsTrigger>
        </TabsList>
        <TabsContent value="profile" className="max-w-md pt-4">
          {session ? (
            <ProfileForm name={session.user.name} />
          ) : (
            <Skeleton className="h-24" />
          )}
        </TabsContent>
        <TabsContent value="account" className="max-w-md pt-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              {session ? (
                <Input
                  id="email"
                  value={session.user.email}
                  readOnly
                  disabled
                />
              ) : (
                <Skeleton className="h-8" />
              )}
              <FieldDescription>Email can't be changed yet.</FieldDescription>
            </Field>
            <FieldSeparator />
            <PasswordForm />
          </FieldGroup>
        </TabsContent>
        <TabsContent value="preferences" className="max-w-md pt-4">
          <FieldGroup>
            <ThemeField />
            <FieldSeparator />
            <SoundField />
          </FieldGroup>
        </TabsContent>
      </Tabs>
    </div>
  );
}
