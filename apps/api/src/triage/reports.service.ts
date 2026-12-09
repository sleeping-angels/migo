import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  canChangeStatus,
  openReportStatusSchema,
  receivedSince,
  REPORT_EVENTS,
  REPORT_PAGE_SIZE,
  type ReportCorrection,
  type ReportDetail,
  type ReportFeedItem,
  type ReportListQuery,
  type ReportPage,
  type ReportPageQuery,
  type ReportStatus,
  type ReportStatusUndo,
  reportUpdatedEventSchema,
  UNDO_STATUS_GRACE_SECONDS,
  type VictimCorrection,
} from '@repo/shared';
import { FeedbackService } from '../feedback/feedback.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import {
  type EditableReport,
  type Executor,
  type FeedOptions,
  type NewReportEdit,
  TriageRepository,
  type VictimFields,
  type VictimRow,
} from './triage.repository.js';

/** Report fields a correction may change; `victims` is handled per victim. */
const CORRECTABLE_FIELDS = [
  'incidentTypeId',
  'severity',
  'barangayId',
  'locationText',
  'location',
  'incidentAt',
  'anyoneHurt',
  'isProxy',
] as const satisfies readonly (keyof ReportCorrection & keyof EditableReport)[];

/** A value as `report_edit` stores it: dates as ISO strings, unknown as null. */
function toStored(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  return value ?? null;
}

function sameValue(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** A change to whether the severity is MIGO's estimate, as `report_edit` stores it. */
function estimateEdit(oldValue: boolean, newValue: boolean): NewReportEdit {
  return { field: 'severityEstimated', oldValue, newValue };
}

/** A sent victim with blank details as null, in the column order the history stores. */
function victimFields(v: VictimCorrection): VictimFields {
  return {
    sex: v.sex ?? null,
    ageMin: v.ageMin ?? null,
    ageMax: v.ageMax ?? null,
    medicalCondition: v.medicalCondition ?? null,
  };
}

/**
 * The query as the repository filters by it: `open` becomes the open statuses
 * and a time range becomes its cutoff, the same rules the summary counts by.
 */
function feedOptions(query: ReportListQuery, now: Date): FeedOptions {
  const { search, sort, type, severity, status, barangay, received } = query;
  return {
    search,
    sort,
    types: type,
    severities: severity,
    statuses: status && [
      ...new Set(
        status.flatMap((s) =>
          s === 'open' ? openReportStatusSchema.options : [s],
        ),
      ),
    ],
    barangays: barangay,
    receivedSince: received && receivedSince(received, now),
  };
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly repository: TriageRepository,
    private readonly realtime: RealtimeService,
    private readonly feedback: FeedbackService,
  ) {}

  /**
   * Every report that matches the search and filters, in the asked order
   * (FR26); with none set, all of them, newest first.
   */
  findFeed(
    query: ReportListQuery,
    now = new Date(),
  ): Promise<ReportFeedItem[]> {
    return this.repository.findFeedMatching(feedOptions(query, now));
  }

  /** One page of the same list, 25 at a time, with how many match in all. */
  async findFeedPage(
    query: ReportPageQuery,
    now = new Date(),
  ): Promise<ReportPage> {
    const { page, ...list } = query;
    const { items, total } = await this.repository.findFeedPage({
      ...feedOptions(list, now),
      page,
      pageSize: REPORT_PAGE_SIZE,
    });
    return { items, page, pageSize: REPORT_PAGE_SIZE, total };
  }

  /** One report as the feed shows it, e.g. to push a new report live. */
  findFeedItem(id: string): Promise<ReportFeedItem | null> {
    return this.repository.findFeedItem(id);
  }

  /**
   * Tells every dashboard that a resident's pending reports changed, such as
   * after their name is filled in, so the feed shows the latest.
   */
  async publishResidentChanged(residentId: string) {
    const ids = await this.repository.findPendingReportIds(residentId);
    await Promise.all(ids.map((id) => this.publishUpdate(id)));
  }

  /** One report with everything a responder reviews, or null if none. */
  findDetail(id: string): Promise<ReportDetail | null> {
    return this.repository.findDetail(id);
  }

  /**
   * Applies a responder's corrections (FR25). Only fields that really change
   * are saved, each with a `report_edit` row, in one transaction. Refused
   * if the report changed since the form loaded it, so one responder can't
   * undo another's edit, and while the resident is still answering intake,
   * so their next answer can't overwrite the correction.
   */
  async correct(
    id: string,
    changes: ReportCorrection,
    responderId: string,
  ): Promise<ReportDetail> {
    const changed = await this.repository.transaction(async (tx) => {
      const current = await this.lockOrThrow(id, tx);
      if (current.updatedAt.getTime() !== changes.updatedAt.getTime()) {
        throw new ConflictException(
          'The report changed since you opened it; reopen it to see the latest',
        );
      }
      if (await this.repository.isIntakeOpen(id, tx)) {
        throw new ConflictException(
          'The resident is still answering; edit the report once they finish',
        );
      }
      await this.checkReferences(changes, current, tx);

      // Compare each sent field with the locked row; unchanged ones are skipped.
      const fields: Record<string, unknown> = {};
      const edits: NewReportEdit[] = [];
      for (const field of CORRECTABLE_FIELDS) {
        const value = changes[field];
        if (value === undefined) continue;
        const oldValue = toStored(current[field]);
        const newValue = toStored(value);
        if (sameValue(oldValue, newValue)) continue;
        fields[field] = value;
        edits.push({ field, oldValue, newValue });
      }
      if (changes.victims) {
        edits.push(...(await this.correctVictims(id, changes.victims, tx)));
      }

      if (!edits.length) return false;
      // A responder's severity is no longer MIGO's estimate.
      if (fields.severity !== undefined) fields.severityEstimated = false;
      await this.repository.updateReport(id, fields, tx);
      await this.repository.insertEdits(id, responderId, edits, tx);
      return true;
    });
    if (changed) await this.publishUpdate(id);
    return (await this.repository.findDetail(id))!;
  }

  /**
   * Moves the report one step along its lifecycle and records it. Illegal
   * moves are a 409. The first move out of `pending` records the reviewer, and
   * validating confirms a severity MIGO estimated.
   */
  async changeStatus(
    id: string,
    status: ReportStatus,
    responderId: string,
  ): Promise<ReportDetail> {
    const from = await this.repository.transaction(async (tx) => {
      const current = await this.lockOrThrow(id, tx);
      if (!canChangeStatus(current.status, status)) {
        throw new ConflictException(
          `A ${current.status} report can't be marked ${status}`,
        );
      }
      const confirms =
        current.status === 'pending' &&
        status === 'validated' &&
        current.severityEstimated;
      await this.repository.updateReport(
        id,
        {
          status,
          ...(current.status === 'pending' && { reviewedBy: responderId }),
          ...(confirms && { severityEstimated: false }),
        },
        tx,
      );
      await this.repository.insertEdits(
        id,
        responderId,
        [
          { field: 'status', oldValue: current.status, newValue: status },
          ...(confirms ? [estimateEdit(true, false)] : []),
        ],
        tx,
      );
      return current.status;
    });
    this.feedback.statusChanged(id, from);
    await this.publishUpdate(id);
    return (await this.repository.findDetail(id))!;
  }

  /**
   * Reverses the report's latest status move: only its own responder may, within
   * the grace window, only if it's the `move` the toast belongs to, and only
   * while nothing has changed since. Recorded as an edit.
   */
  async undoStatusChange(
    id: string,
    move: ReportStatusUndo,
    responderId: string,
  ): Promise<ReportDetail> {
    const from = await this.repository.transaction(async (tx) => {
      const current = await this.lockOrThrow(id, tx);
      const last = await this.repository.findLatestEdit(
        id,
        UNDO_STATUS_GRACE_SECONDS,
        tx,
      );
      if (
        !last ||
        last.field !== 'status' ||
        last.responderId !== responderId ||
        !last.recent ||
        last.oldValue !== move.from ||
        last.newValue !== move.to ||
        last.newValue !== current.status
      ) {
        throw new ConflictException(
          'This status change can no longer be undone',
        );
      }
      const previous = last.oldValue as ReportStatus;
      // Undoing a validation that confirmed MIGO's severity makes it an estimate again.
      const restores = last.confirmedSeverity;
      await this.repository.updateReport(
        id,
        {
          status: previous,
          // Back to pending means nobody has reviewed it yet.
          ...(previous === 'pending' && { reviewedBy: null }),
          ...(restores && { severityEstimated: true }),
        },
        tx,
      );
      await this.repository.insertEdits(
        id,
        responderId,
        [
          { field: 'status', oldValue: current.status, newValue: previous },
          ...(restores ? [estimateEdit(false, true)] : []),
        ],
        tx,
      );
      return current.status;
    });
    this.feedback.statusChanged(id, from);
    await this.publishUpdate(id);
    return (await this.repository.findDetail(id))!;
  }

  /**
   * A new incident type must exist and be active, and a new barangay must
   * exist, so a bad ID is a 400 instead of a foreign key error.
   */
  private async checkReferences(
    changes: ReportCorrection,
    current: EditableReport,
    tx: Executor,
  ) {
    const { incidentTypeId, barangayId } = changes;
    if (
      incidentTypeId &&
      incidentTypeId !== current.incidentTypeId &&
      !(await this.repository.isActiveIncidentType(incidentTypeId, tx))
    ) {
      throw new BadRequestException('Unknown or retired incident type');
    }
    if (
      barangayId &&
      barangayId !== current.barangayId &&
      !(await this.repository.barangayExists(barangayId, tx))
    ) {
      throw new BadRequestException('Unknown barangay');
    }
  }

  private async lockOrThrow(id: string, tx: Executor) {
    const current = await this.repository.lockForEdit(id, tx);
    if (!current) throw new NotFoundException('Report not found');
    return current;
  }

  /**
   * Makes the victims match `sent`: one with an ID is updated if it changed,
   * one without is added, and one left out is removed. Each change is one
   * `victim` edit, null on the side where the victim didn't exist.
   */
  private async correctVictims(
    reportId: string,
    sent: VictimCorrection[],
    tx: Executor,
  ): Promise<NewReportEdit[]> {
    const current = await this.repository.findActiveVictims(reportId, tx);
    const byId = new Map(current.map((v) => [v.id, v]));
    const kept = new Set<string>();
    const edits: NewReportEdit[] = [];

    for (const v of sent) {
      const fields = victimFields(v);
      if (!v.id) {
        const id = await this.repository.insertVictim(reportId, fields, tx);
        edits.push({
          field: 'victim',
          oldValue: null,
          newValue: { id, ...fields },
        });
        continue;
      }
      const before = byId.get(v.id);
      if (!before) {
        throw new BadRequestException(`Victim ${v.id} isn't on this report`);
      }
      kept.add(v.id);
      const after: VictimRow = { id: v.id, ...fields };
      if (sameValue(before, after)) continue;
      await this.repository.updateVictim(v.id, fields, tx);
      edits.push({ field: 'victim', oldValue: before, newValue: after });
    }

    for (const before of current) {
      if (kept.has(before.id)) continue;
      await this.repository.removeVictim(before.id, tx);
      edits.push({ field: 'victim', oldValue: before, newValue: null });
    }
    return edits;
  }

  /** Tells every dashboard the report changed; failures are logged, not thrown. */
  private async publishUpdate(id: string) {
    try {
      const item = await this.repository.findFeedItem(id);
      this.realtime.toDashboard(
        REPORT_EVENTS.updated,
        reportUpdatedEventSchema.encode(item!),
      );
    } catch (error) {
      this.logger.error(`Failed to publish updated for report ${id}`, error);
    }
  }
}
