import { inviteAcceptSchema } from '@repo/shared';
import { useForm, useStore } from '@tanstack/react-form';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { z } from 'zod';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Wordmark } from '@/components/wordmark';
import { ApiError } from '@/lib/api';
import { label } from '@/lib/format';
import { useAcceptInviteMutation } from '../mutations';
import { adminQueries } from '../queries';
import { showsError } from '@/lib/form';

const formSchema = inviteAcceptSchema
  .extend({ confirm: z.string() })
  .refine((value) => value.password === value.confirm, {
    message: "Passwords don't match",
    path: ['confirm'],
  });

const fields = [
  { name: 'name', label: 'Name', type: 'text', autoComplete: 'name' },
  {
    name: 'password',
    label: 'Password',
    type: 'password',
    autoComplete: 'new-password',
  },
  {
    name: 'confirm',
    label: 'Confirm password',
    type: 'password',
    autoComplete: 'new-password',
  },
] as const;

/** Where an invitee sets their name and password to create their account. */
export function AcceptInvitePage({ token }: { token: string }) {
  const { data, isPending, isError, refetch } = useQuery(
    adminQueries.invite(token),
  );
  const accept = useAcceptInviteMutation(token);
  const [error, setError] = useState<string>();
  /** The account's email once created; the link is used up by then. */
  const [created, setCreated] = useState<string>();

  const form = useForm({
    defaultValues: { name: '', password: '', confirm: '' },
    validators: { onChange: formSchema, onSubmit: formSchema },
    onSubmit: async ({ value }) => {
      setError(undefined);
      setCreated(data?.email);
      try {
        await accept.mutateAsync({
          name: value.name.trim(),
          password: value.password,
        });
      } catch (cause) {
        setError(
          cause instanceof ApiError && [404, 409].includes(cause.status)
            ? ((cause.body as { message?: string } | undefined)?.message ??
                "This invite can't be used.")
            : "Couldn't create your account. Try again.",
        );
      }
    },
  });

  let content: React.ReactNode;
  // Before the link checks: once used, a refetch of the link finds it dead.
  if (accept.isSuccess) {
    content = (
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Your account is ready</CardTitle>
          <CardDescription>
            Sign in with {created ?? 'your email'} and the password you just
            set.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            className="w-full"
            nativeButton={false}
            render={<Link to="/login" />}
          >
            Sign in
          </Button>
        </CardContent>
      </Card>
    );
  } else if (isPending) {
    content = <Skeleton className="h-64 w-full max-w-sm" />;
  } else if (isError) {
    content = <LoadError what="your invite" onRetry={() => void refetch()} />;
  } else if (!data) {
    content = (
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>This invite link doesn't work</CardTitle>
          <CardDescription>
            It may have expired, been revoked or already been used. Ask your
            MDRRMO admin for a new one.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  } else {
    content = (
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Set up your account</CardTitle>
          <CardDescription>
            You're invited as {label(data.role).toLowerCase()} with {data.email}
            .
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void form.handleSubmit();
            }}
          >
            <FieldGroup>
              {fields.map(({ name, label: text, type, autoComplete }) => (
                <form.Field key={name} name={name}>
                  {(field) => {
                    const isInvalid = showsError(field.state.meta, submitted);
                    return (
                      <Field data-invalid={isInvalid}>
                        <FieldLabel htmlFor={field.name}>{text}</FieldLabel>
                        <Input
                          id={field.name}
                          name={field.name}
                          type={type}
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
              {error && <FieldError>{error}</FieldError>}
              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(isSubmitting) => (
                  <Field>
                    <Button type="submit" disabled={isSubmitting}>
                      {isSubmitting ? 'Creating account…' : 'Create account'}
                    </Button>
                  </Field>
                )}
              </form.Subscribe>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    );
  }

  const submitted = useStore(form.store, (state) => state.submissionAttempts);

  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 p-6">
      <Link to="/">
        <Wordmark className="text-3xl" />
      </Link>
      {content}
    </main>
  );
}
