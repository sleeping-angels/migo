import {
  type ReportCorrectionInput,
  reportDetailSchema,
  type ReportStatus,
} from '@repo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { reportQueries } from './queries';

/** Refetches every report query, so the feed, map, home and this report agree. */
function useInvalidateReports() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: reportQueries.all() });
}

/** Corrects a report's fields and victims; the API answers 409 if the report changed since it loaded, or while intake still has it. */
export function useCorrectReportMutation(id: string) {
  const invalidate = useInvalidateReports();
  return useMutation({
    mutationFn: (changes: ReportCorrectionInput) =>
      api.patch(`/triage/reports/${id}`, changes, reportDetailSchema),
    onSuccess: invalidate,
  });
}

/** Moves a report to its next status; the API answers 409 for a move the lifecycle forbids. */
export function useChangeStatusMutation() {
  const invalidate = useInvalidateReports();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: ReportStatus }) =>
      api.post(`/triage/reports/${id}/status`, { status }, reportDetailSchema),
    onSuccess: invalidate,
  });
}

/** Reverses this responder's last status move; the API answers 409 once it's too late. */
export function useUndoStatusMutation() {
  const invalidate = useInvalidateReports();
  return useMutation({
    mutationFn: (id: string) =>
      api.post(`/triage/reports/${id}/status/undo`, {}, reportDetailSchema),
    onSuccess: invalidate,
  });
}
