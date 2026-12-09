import type { Language } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { LoadError } from '@/components/load-error';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { formatTime, label, LANGUAGE_LABELS } from '@/lib/format';
import { residentQueries } from '../queries';
import { ScrollArea } from '@/components/ui/scroll-area';

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  contactNumber: 'Contact number',
  age: 'Age',
  sex: 'Sex',
  locationText: 'Home address',
  barangayId: 'Barangay',
  languagePreference: 'Preferred language',
  broadcastsOptIn: 'Receives Advisories',
};

/** A stored value as the profile shows it; null is "—". */
function formatValue(field: string, value: string | number | boolean | null) {
  if (value === null) return '—';
  if (field === 'broadcastsOptIn') return value ? 'Opted in' : 'Opted out';
  if (field === 'languagePreference') {
    return LANGUAGE_LABELS[value as Language] ?? String(value);
  }
  if (field === 'sex') return label(String(value));
  return String(value);
}

export function ResidentEditHistoryDialog({
  residentId,
  open,
  onOpenChange,
}: {
  residentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  // Fetch only when opened, so the profile page doesn't load history nobody asked for.
  const { data, isPending, isError, refetch } = useQuery({
    ...residentQueries.edits(residentId),
    enabled: open,
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Edit history</SheetTitle>
          <SheetDescription>
            Logs of changes to this resident's profile, sorted by newest first.
            Only the fields that changed are shown.
          </SheetDescription>
        </SheetHeader>
        {/* Laid out like a report's edit history, so the two read the same. */}
        <ScrollArea className="min-h-0 flex-1">
          <div className="flex flex-col px-4 pb-4">
            {isPending ? (
              <Skeleton className="h-40" />
            ) : isError ? (
              <LoadError
                what="the edit history"
                onRetry={() => void refetch()}
              />
            ) : data.length === 0 ? (
              <p className="text-sm text-muted-foreground">No edits yet</p>
            ) : (
              <ol className="flex flex-col gap-4">
                {data.map((edit) => (
                  <li key={edit.id} className="flex flex-col gap-0.5 text-sm">
                    <span className="font-medium">
                      {FIELD_LABELS[edit.field] ?? edit.field}
                    </span>
                    <span className="break-words">
                      <span className="text-muted-foreground">
                        {formatValue(edit.field, edit.oldValue)}
                      </span>{' '}
                      → {formatValue(edit.field, edit.newValue)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {edit.responder?.name ?? 'Resident'} ·{' '}
                      {formatTime(edit.editedAt)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
