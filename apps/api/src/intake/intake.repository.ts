import { Inject, Injectable } from '@nestjs/common';
import {
  type AnyoneHurt,
  OPEN_REPORT_MINUTES,
  REPORT_CONTEXT_HOURS,
  type ReportInput,
  type ReportStatus,
  reportInputSchema,
  type SeverityLevel,
  type SourceChannel,
  type VictimInput,
} from '@repo/shared';
import { and, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DB } from '../database/database.module.js';
import {
  incidentType,
  message,
  report,
  reportEdit,
  victim,
} from '../database/schema/index.js';
import { advisoryLock, type Executor } from '../database/transaction.js';
import type { OpenReport } from './classifier.js';
import { higherSeverity, severityFloor } from './severity.js';

export interface CreatedReport {
  id: string;
  /** For the resident's `/status/:token` link. */
  trackingToken: string;
}

/** Report fields residents can fill in during intake. */
export type IntakeAnswers = Partial<
  Pick<
    typeof report.$inferInsert,
    | 'incidentTypeId'
    | 'barangayId'
    | 'locationText'
    | 'location'
    | 'severity'
    | 'anyoneHurt'
    | 'isProxy'
  >
>;

/** Report fields the parser fills in, with how sure it was. */
export type ParsedAnswers = IntakeAnswers &
  Partial<
    Pick<
      typeof report.$inferInsert,
      'incidentAt' | 'parsedAutomatically' | 'parseConfidence'
    >
  >;

/** What a report already has, for deciding what to ask. */
export interface IntakeProgress {
  residentId: string | null;
  incidentTypeId: string | null;
  barangayId: string | null;
  anyoneHurt: string | null;
  isProxy: boolean | null;
  hasVictims: boolean;
}

/** What the review card shows a resident before they confirm. */
export interface ReviewSummary {
  incidentTypeId: string | null;
  incidentType: string | null;
  barangayId: string | null;
  barangay: string | null;
  locationText: string | null;
  severity: SeverityLevel | null;
  anyoneHurt: AnyoneHurt | null;
  victimCount: number;
  contactNumber: string | null;
  isProxy: boolean | null;
}

/**
 * Intake's data access. Methods that take `tx` join the caller's
 * transaction from `transaction()`; without it they use the database.
 */
@Injectable()
export class IntakeRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  /** Holds a lock on `key` until `tx` ends. */
  lock(key: string, tx: Executor) {
    return advisoryLock(tx, key);
  }

  /**
   * Saves a pending report with its victims and links its source messages.
   * Throws if a message isn't the resident's.
   */
  insertReport(
    input: ReportInput,
    tx: Executor = this.db,
  ): Promise<CreatedReport> {
    const { victims, messageIds, ...fields } = reportInputSchema.parse(input);
    if (victims.length) fields.anyoneHurt ??= 'yes';
    return tx.transaction(async (inner) => {
      const [created] = await inner
        .insert(report)
        .values(fields)
        .returning({ id: report.id, trackingToken: report.trackingToken });
      const { id } = created!;

      await this.insertVictims(id, victims, inner);
      // A responder's severity is theirs; a resident's only gets raised.
      if (fields.sourceChannel !== 'dashboard') {
        await this.raiseSeverity(id, null, inner);
      }

      // The schema only allows messages on a resident's report.
      if (messageIds.length && fields.residentId) {
        const linked = await inner
          .update(message)
          .set({ reportId: id })
          .where(
            and(
              inArray(message.id, messageIds),
              eq(message.residentId, fields.residentId),
            ),
          )
          .returning({ id: message.id });
        if (linked.length !== new Set(messageIds).size) {
          throw new Error(
            `Some messages don't belong to resident ${fields.residentId}`,
          );
        }
      }

      return created!;
    });
  }

  /**
   * The resident's pending report on a channel that they messaged about within
   * the last {@link OPEN_REPORT_MINUTES}, or null.
   */
  async findOpenReport(
    residentId: string,
    channel: SourceChannel,
    tx: Executor = this.db,
  ): Promise<string | null> {
    const [row] = await tx
      .select({ id: report.id })
      .from(message)
      .innerJoin(report, eq(message.reportId, report.id))
      .where(
        and(
          eq(message.residentId, residentId),
          eq(message.channel, channel),
          eq(message.direction, 'inbound'),
          eq(report.status, 'pending'),
          gt(
            message.createdAt,
            sql`now() - make_interval(mins => ${OPEN_REPORT_MINUTES})`,
          ),
        ),
      )
      .orderBy(desc(message.createdAt))
      .limit(1);
    return row?.id ?? null;
  }

  /**
   * The report the resident's latest linked message on a channel belongs to,
   * however long ago, if it's still pending; else null.
   */
  async findLastPendingReport(
    residentId: string,
    channel: SourceChannel,
    tx: Executor = this.db,
  ): Promise<string | null> {
    const [row] = await tx
      .select({ id: report.id, status: report.status })
      .from(message)
      .innerJoin(report, eq(message.reportId, report.id))
      .where(
        and(
          eq(message.residentId, residentId),
          eq(message.channel, channel),
          eq(message.direction, 'inbound'),
        ),
      )
      .orderBy(desc(message.createdAt))
      .limit(1);
    return row?.status === 'pending' ? row.id : null;
  }

  /**
   * The report the resident's latest linked message on a channel belongs to,
   * if that message is within {@link REPORT_CONTEXT_HOURS} and the report is
   * still being handled: not resolved, closed or cancelled.
   */
  async findRecentReport(
    residentId: string,
    channel: SourceChannel,
    tx: Executor = this.db,
  ): Promise<{ id: string; status: ReportStatus } | null> {
    const [row] = await tx
      .select({ id: report.id, status: report.status })
      .from(message)
      .innerJoin(report, eq(message.reportId, report.id))
      .where(
        and(
          eq(message.residentId, residentId),
          eq(message.channel, channel),
          eq(message.direction, 'inbound'),
          gt(
            message.createdAt,
            sql`now() - make_interval(hours => ${REPORT_CONTEXT_HOURS})`,
          ),
        ),
      )
      .orderBy(desc(message.createdAt))
      .limit(1);
    if (!row || ['resolved', 'closed', 'invalid'].includes(row.status)) {
      return null;
    }
    return row;
  }

  async linkMessage(
    messageId: string,
    reportId: string,
    tx: Executor = this.db,
  ) {
    await tx.update(message).set({ reportId }).where(eq(message.id, messageId));
  }

  /** Adds anonymous victims to a report. */
  async insertVictims(
    reportId: string,
    victims: VictimInput[],
    tx: Executor = this.db,
  ) {
    if (!victims.length) return;
    await tx.insert(victim).values(victims.map((v) => ({ ...v, reportId })));
  }

  /**
   * Adds anonymous victims to a pending report. False, adding none, once
   * it's no longer pending, since its victims are then the responders' to
   * correct.
   */
  addVictims(reportId: string, victims: VictimInput[]): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // Locks the report so a status change waits for the insert.
      const [pending] = await tx
        .select({ id: report.id })
        .from(report)
        .where(and(eq(report.id, reportId), eq(report.status, 'pending')))
        .for('update');
      if (!pending) return false;
      await this.insertVictims(reportId, victims, tx);
      await this.raiseSeverity(reportId, null, tx);
      return true;
    });
  }

  /**
   * Saves answers on a pending report. False, saving nothing, once it's no
   * longer pending, so a late answer or parse can't replace a responder's
   * correction. A `severity`, which only the classifier gives, can only
   * raise the report's ({@link raiseSeverity}). An `anyoneHurt` other than `yes` retires the report's
   * victims, each with a `report_edit` row by the resident, so a resident
   * who changes their answer leaves no one hurt on the report.
   */
  updateReport(
    id: string,
    { severity, ...answers }: ParsedAnswers,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [saved] = await tx
        .update(report)
        .set({ ...answers, updatedAt: new Date() })
        .where(and(eq(report.id, id), eq(report.status, 'pending')))
        .returning({ id: report.id });
      if (!saved) return false;
      await this.raiseSeverity(id, severity, tx);
      if (!answers.anyoneHurt || answers.anyoneHurt === 'yes') return true;
      const removed = await tx
        .update(victim)
        .set({ removedAt: new Date() })
        .where(and(eq(victim.reportId, id), isNull(victim.removedAt)))
        .returning({
          id: victim.id,
          sex: victim.sex,
          ageMin: victim.ageMin,
          ageMax: victim.ageMax,
          medicalCondition: victim.medicalCondition,
        });
      if (!removed.length) return true;
      await tx.insert(reportEdit).values(
        removed.map((oldValue) => ({
          reportId: id,
          responderId: null,
          field: 'victim',
          oldValue,
          newValue: null,
        })),
      );
      return true;
    });
  }

  /**
   * Raises the report's severity to `given` or the floor its answers call
   * for (`severityFloor`), whichever is higher, and marks it estimated.
   * Never lowers it: a resident's answers can't undo a higher severity.
   */
  private async raiseSeverity(
    id: string,
    given: SeverityLevel | null | undefined,
    tx: Executor,
  ) {
    const row = await tx.query.report.findFirst({
      where: eq(report.id, id),
      columns: { severity: true, anyoneHurt: true },
      with: {
        incidentType: { columns: { defaultSeverity: true } },
        victims: {
          columns: { medicalCondition: true },
          where: (v) => isNull(v.removedAt),
        },
      },
    });
    if (!row) return;
    const floor = severityFloor({
      typeDefault: row.incidentType?.defaultSeverity ?? null,
      anyoneHurt: row.anyoneHurt,
      conditions: row.victims.map((v) => v.medicalCondition),
    });
    const raised = higherSeverity(row.severity, higherSeverity(given, floor));
    if (raised === row.severity) return;
    await tx
      .update(report)
      .set({ severity: raised, severityEstimated: true })
      .where(eq(report.id, id));
  }

  /**
   * Marks a pending report `invalid` with a `report_edit` row by the
   * resident. False if it's no longer pending, so a report a responder
   * already took up stays theirs.
   */
  cancelReport(id: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [cancelled] = await tx
        .update(report)
        .set({ status: 'invalid', updatedAt: new Date() })
        .where(and(eq(report.id, id), eq(report.status, 'pending')))
        .returning({ id: report.id });
      if (!cancelled) return false;
      await tx.insert(reportEdit).values({
        reportId: id,
        responderId: null,
        field: 'status',
        oldValue: 'pending',
        newValue: 'invalid',
      });
      return true;
    });
  }

  /** The report's fields as the review card shows them. */
  async findReviewSummary(id: string): Promise<ReviewSummary> {
    const row = await this.db.query.report.findFirst({
      where: eq(report.id, id),
      columns: {
        incidentTypeId: true,
        barangayId: true,
        locationText: true,
        severity: true,
        anyoneHurt: true,
        isProxy: true,
      },
      with: {
        incidentType: { columns: { name: true } },
        barangay: { columns: { name: true } },
        resident: { columns: { contactNumber: true } },
        victims: { columns: { id: true }, where: (v) => isNull(v.removedAt) },
      },
    });
    if (!row) throw new Error(`Report ${id} not found`);
    return {
      incidentTypeId: row.incidentTypeId,
      incidentType: row.incidentType?.name ?? null,
      barangayId: row.barangayId,
      barangay: row.barangay?.name ?? null,
      locationText: row.locationText,
      severity: row.severity,
      anyoneHurt: row.anyoneHurt,
      victimCount: row.victims.length,
      contactNumber: row.resident?.contactNumber ?? null,
      isProxy: row.isProxy,
    };
  }

  /**
   * What the classifier compares a later message to; null until the report
   * has a type.
   */
  async findOpenReportSummary(id: string): Promise<OpenReport | null> {
    const row = await this.db.query.report.findFirst({
      where: eq(report.id, id),
      columns: { id: true },
      with: {
        incidentType: { columns: { name: true } },
        barangay: { columns: { name: true } },
      },
    });
    if (!row) throw new Error(`Report ${id} not found`);
    if (!row.incidentType) return null;
    return {
      incidentType: row.incidentType.name,
      barangay: row.barangay?.name ?? null,
    };
  }

  /** The intake fields a report has so far. */
  async findProgress(id: string): Promise<IntakeProgress> {
    const row = await this.db.query.report.findFirst({
      where: eq(report.id, id),
      columns: {
        residentId: true,
        incidentTypeId: true,
        barangayId: true,
        anyoneHurt: true,
        isProxy: true,
      },
      with: {
        victims: {
          columns: { id: true },
          where: (v) => isNull(v.removedAt),
          limit: 1,
        },
      },
    });
    if (!row) throw new Error(`Report ${id} not found`);
    const { victims, ...fields } = row;
    return { ...fields, hasVictims: victims.length > 0 };
  }

  /** Active incident types, by name. */
  findActiveIncidentTypes() {
    return this.db
      .select({
        id: incidentType.id,
        code: incidentType.code,
        name: incidentType.name,
      })
      .from(incidentType)
      .where(eq(incidentType.isActive, true))
      .orderBy(incidentType.name);
  }
}
