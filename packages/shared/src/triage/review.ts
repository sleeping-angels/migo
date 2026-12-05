import { z } from 'zod';
import { stringToDate } from '../codecs.js';
import { type ReportStatus, reportStatusSchema } from '../enums.js';
import { dashboardReportInputSchema } from '../intake/report-input.js';
import { victimInputSchema } from '../intake/victim.js';

/**
 * The report lifecycle from the data model: each status and the statuses it
 * may move to. No step is skipped, and only an undo goes back.
 */
export const REPORT_STATUS_TRANSITIONS: Record<
  ReportStatus,
  readonly ReportStatus[]
> = {
  pending: ['validated', 'invalid'],
  validated: ['dispatched', 'invalid'],
  dispatched: ['resolved'],
  resolved: ['closed'],
  closed: [],
  invalid: [],
};

/** Whether a report in `from` may move to `to`. */
export function canChangeStatus(from: ReportStatus, to: ReportStatus) {
  return REPORT_STATUS_TRANSITIONS[from].includes(to);
}

/** How long the Undo toast offers to reverse a status move. */
export const UNDO_STATUS_SECONDS = 5;

/** How long the API still accepts that undo: the toast's time plus the request's trip. */
export const UNDO_STATUS_GRACE_SECONDS = 10;

/** A victim as a correction sends it: with `id` to change one, without to add one. */
export const victimCorrectionSchema = victimInputSchema.safeExtend({
  id: z.uuid().optional(),
});
export type VictimCorrection = z.input<typeof victimCorrectionSchema>;

/**
 * `PATCH /triage/reports/:id`: only the fields sent change; null clears one.
 * `victims` is the whole list after the edit: a victim left out is removed.
 * `updatedAt` is the report's as the form loaded it; a report changed since is a 409.
 */
export const reportCorrectionSchema = dashboardReportInputSchema
  .omit({ victims: true })
  .extend({
    isProxy: z.boolean().optional(),
    victims: z.array(victimCorrectionSchema).optional(),
    updatedAt: stringToDate,
  });
export type ReportCorrectionInput = z.input<typeof reportCorrectionSchema>;
export type ReportCorrection = z.output<typeof reportCorrectionSchema>;

/** `POST /triage/reports/:id/status`: the status to move to. */
export const reportStatusChangeSchema = z.object({
  status: reportStatusSchema,
});
export type ReportStatusChange = z.infer<typeof reportStatusChangeSchema>;
