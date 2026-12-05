import type { Language } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { LoadError } from '@/components/load-error';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatTime, label, LANGUAGE_LABELS } from '@/lib/format';
import { residentQueries } from '../queries';

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  contactNumber: 'Contact number',
  age: 'Age',
  sex: 'Sex',
  locationText: 'Home address',
  languagePreference: 'Preferred language',
  broadcastsOptIn: 'Broadcasts',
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Edit history</DialogTitle>
          <DialogDescription>
            Logs of changes to this resident's profile, sorted by newest first.
            Only the fields that changed are shown.
          </DialogDescription>
        </DialogHeader>
        {isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : isError ? (
          <LoadError what="the edit history" onRetry={() => void refetch()} />
        ) : data.length === 0 ? (
          <p className="text-sm text-muted-foreground">No edits yet</p>
        ) : (
          <div className="max-h-[60vh] overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Edited by</TableHead>
                  <TableHead>Field</TableHead>
                  <TableHead>Old value</TableHead>
                  <TableHead>New value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((edit) => (
                  <TableRow key={edit.id}>
                    <TableCell className="whitespace-nowrap">
                      {formatTime(edit.editedAt)}
                    </TableCell>
                    <TableCell>{edit.responder.name}</TableCell>
                    <TableCell>
                      {FIELD_LABELS[edit.field] ?? edit.field}
                    </TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">
                      {formatValue(edit.field, edit.oldValue)}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {formatValue(edit.field, edit.newValue)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
