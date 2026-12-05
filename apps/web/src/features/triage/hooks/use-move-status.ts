import { type ReportStatus, UNDO_STATUS_SECONDS } from '@repo/shared';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { label } from '@/lib/format';
import { useChangeStatusMutation, useUndoStatusMutation } from '../mutations';

/**
 * Moves a report to a status, then offers Undo in the toast for a few seconds.
 * The move is saved first; Undo asks the API to reverse it as a new edit.
 */
export function useMoveStatus() {
  const change = useChangeStatusMutation();
  const undo = useUndoStatusMutation();

  // Promises, not mutate callbacks: the toast can outlive the page that moved the report.
  function undoMove(id: string, from: ReportStatus) {
    undo.mutateAsync(id).then(
      () => toast.success(`Undone. Back to ${label(from)}.`),
      (error: unknown) =>
        toast.error(
          // 409: the window passed, or the report changed since.
          error instanceof ApiError && error.status === 409
            ? 'Too late to undo; the report changed.'
            : "Couldn't undo. Try again.",
        ),
    );
  }

  function move(id: string, from: ReportStatus, to: ReportStatus) {
    change.mutateAsync({ id, status: to }).then(
      () =>
        toast.success(`Moved to ${label(to)}.`, {
          duration: UNDO_STATUS_SECONDS * 1000,
          action: { label: 'Undo', onClick: () => undoMove(id, from) },
        }),
      (error: unknown) =>
        toast.error(
          // 409: someone else moved it first; the refetch shows where it is now.
          error instanceof ApiError && error.status === 409
            ? 'This report changed status already. Check its status and try again.'
            : "Couldn't change the status. Try again.",
        ),
    );
  }

  return { move, isPending: change.isPending || undo.isPending };
}
