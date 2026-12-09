import type { ReportStatus } from '@repo/shared';

/** The button for moving a report to each status. */
export const STATUS_ACTION_LABELS: Record<ReportStatus, string> = {
  pending: 'Mark pending',
  validated: 'Validate',
  dispatched: 'Mark dispatched',
  resolved: 'Mark resolved',
  closed: 'Close report',
  invalid: 'Mark invalid',
};
