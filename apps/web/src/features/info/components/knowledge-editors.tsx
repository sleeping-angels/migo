import type { KnowledgeEntry } from '@repo/shared';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useUpdateKnowledgeEntryMutation } from '../mutations';
import { KnowledgeEntryDialog } from './knowledge-entry-dialog';

/** Retires or restores an entry, hiding it from `/faq` and chat. */
export function ActiveSwitch({ entry }: { entry: KnowledgeEntry }) {
  const { mutate, isPending } = useUpdateKnowledgeEntryMutation(entry.id);
  return (
    <Switch
      aria-label={`${entry.title} is active`}
      checked={entry.isActive}
      disabled={isPending}
      onCheckedChange={(isActive) =>
        mutate(
          { isActive },
          {
            onError: () =>
              toast.error(
                `Couldn't ${isActive ? 'restore' : 'retire'} "${entry.title}". Try again.`,
              ),
          },
        )
      }
    />
  );
}

/** Opens the dialog for one entry's title, answer and language. */
export function EditKnowledgeEntryButton({ entry }: { entry: KnowledgeEntry }) {
  const { mutateAsync } = useUpdateKnowledgeEntryMutation(entry.id);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Edit ${entry.title}`}
        onClick={() => setOpen(true)}
      >
        <Pencil />
      </Button>
      <KnowledgeEntryDialog
        open={open}
        onOpenChange={setOpen}
        title={`Edit ${entry.title}`}
        initial={{
          title: entry.title,
          body: entry.body,
          language: entry.language,
        }}
        submitLabel="Save"
        onSave={(values) => mutateAsync(values)}
      />
    </>
  );
}
