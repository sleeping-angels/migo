import {
  type KnowledgeEntryCreate,
  knowledgeEntryCreateSchema,
  languageSchema,
} from '@repo/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { LANGUAGE_LABELS } from '@/lib/format';

type Errors = Partial<Record<keyof KnowledgeEntryCreate | 'form', string>>;

const blank: KnowledgeEntryCreate = {
  title: '',
  body: '',
  language: 'eng',
};

/** Adds or edits a knowledge-base entry; the table retires and restores it. */
export function KnowledgeEntryDialog({
  open,
  onOpenChange,
  title,
  initial = blank,
  submitLabel,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial?: KnowledgeEntryCreate;
  submitLabel: string;
  onSave: (values: KnowledgeEntryCreate) => Promise<unknown>;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  // Start each opening fresh, however the parent opened it: the dialog stays
  // mounted, so last time's values or a cancelled edit would otherwise remain.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setValues(initial);
      setErrors({});
    }
  }
  const set = (changes: Partial<KnowledgeEntryCreate>) => {
    setValues((current) => ({ ...current, ...changes }));
    setErrors({});
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = knowledgeEntryCreateSchema.safeParse(values);
    if (!parsed.success) {
      const next: Errors = {};
      for (const issue of parsed.error.issues) {
        next[(issue.path[0] as keyof KnowledgeEntryCreate) ?? 'form'] ??=
          issue.message;
      }
      setErrors(next);
      return;
    }
    setPending(true);
    try {
      await onSave(parsed.data);
      onOpenChange(false);
    } catch {
      setErrors({ form: "Couldn't save. Try again." });
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              Active entries answer residents in chat and appear on the FAQ.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field data-invalid={errors.title ? true : undefined}>
              <FieldLabel htmlFor="knowledge-title">Title</FieldLabel>
              <Input
                id="knowledge-title"
                value={values.title}
                aria-invalid={errors.title ? true : undefined}
                onChange={(event) => set({ title: event.target.value })}
              />
              {errors.title && <FieldError>{errors.title}</FieldError>}
            </Field>
            <Field data-invalid={errors.body ? true : undefined}>
              <FieldLabel htmlFor="knowledge-body">Answer</FieldLabel>
              <Textarea
                id="knowledge-body"
                rows={6}
                value={values.body}
                aria-invalid={errors.body ? true : undefined}
                onChange={(event) => set({ body: event.target.value })}
              />
              {errors.body && <FieldError>{errors.body}</FieldError>}
            </Field>
            <Field data-invalid={errors.language ? true : undefined}>
              <FieldLabel htmlFor="knowledge-language">Language</FieldLabel>
              <NativeSelect
                id="knowledge-language"
                value={values.language}
                aria-invalid={errors.language ? true : undefined}
                onChange={(event) =>
                  set({
                    language: event.target
                      .value as KnowledgeEntryCreate['language'],
                  })
                }
              >
                {languageSchema.options.map((language) => (
                  <NativeSelectOption key={language} value={language}>
                    {LANGUAGE_LABELS[language]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {errors.language && <FieldError>{errors.language}</FieldError>}
            </Field>
          </FieldGroup>
          {errors.form && <FieldError>{errors.form}</FieldError>}
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
