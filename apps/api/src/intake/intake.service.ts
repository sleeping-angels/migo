import { Injectable, Logger } from '@nestjs/common';
import {
  type DashboardReport,
  INTAKE_FIELDS,
  type IntakeField,
  REPORT_EVENTS,
  type ReportInput,
  reportCreatedEventSchema,
  reportUpdatedEventSchema,
  type ReportStatus,
  type SourceChannel,
  type VictimInput,
  type WebReport,
} from '@repo/shared';
import type { Executor } from '../database/transaction.js';
import { BarangayService } from '../geo/barangay.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { ResidentsService } from '../residents/residents.service.js';
// The feed belongs to triage (docs/intake.md, docs/realtime.md); intake only pushes new reports to it.
import { ReportsService } from '../triage/reports.service.js';
import {
  type IntakeAnswers,
  IntakeRepository,
  type ParsedAnswers,
} from './intake.repository.js';

export type { ReviewSummary } from './intake.repository.js';

export interface IncomingMessage {
  residentId: string;
  messageId: string;
  channel: SourceChannel;
  /** Start a new report even if the resident has an open one. */
  newReport?: boolean;
}

export interface ReceivedMessage {
  reportId: string;
  /** True when this message started a new report. */
  created: boolean;
}

@Injectable()
export class IntakeService {
  private readonly logger = new Logger(IntakeService.name);

  constructor(
    private readonly repository: IntakeRepository,
    private readonly realtime: RealtimeService,
    private readonly reports: ReportsService,
    private readonly barangays: BarangayService,
    private readonly residents: ResidentsService,
  ) {}

  /**
   * The only way reports are created: Messenger, web chat, the classifier,
   * the guided form and the dashboard all call this. Pushes the report to the feed.
   */
  async createReport(input: ReportInput) {
    const created = await this.repository.insertReport(input);
    await this.publish('created', created.id);
    return created;
  }

  /** Saves a report inside a caller's transaction; publish after it commits. */
  createReportInTransaction(input: ReportInput, tx: Executor) {
    return this.repository.insertReport(input, tx);
  }

  /** Publishes a newly committed report to the dashboard feed. */
  notifyReportCreated(id: string) {
    return this.publish('created', id);
  }

  /** A report a responder logs from the dashboard, e.g. from a phone call (FR38). */
  createDashboardReport(input: DashboardReport, responderId: string) {
    return this.createReport({
      ...input,
      sourceChannel: 'dashboard',
      createdBy: responderId,
    });
  }

  /**
   * A report from the public `/report` form (FR39). Its sender becomes a new
   * resident with the contact number, never matched to an existing one by
   * number, so a typed number can't attach a report to someone's profile.
   * A shared location without a barangay gets the barangay it falls in.
   * The form shows the privacy notice, so sending it records the notice.
   */
  async createWebReport({ contactNumber, ...input }: WebReport) {
    const barangayId =
      input.barangayId ??
      (input.location &&
        (await this.barangays.findContaining(input.location))?.id);
    const created = await this.repository.transaction(async (tx) => {
      const residentId = await this.residents.createResident(
        { contactNumber, privacyNoticeAt: new Date() },
        tx,
      );
      return this.repository.insertReport(
        { ...input, barangayId, residentId, sourceChannel: 'web' },
        tx,
      );
    });
    await this.publish('created', created.id);
    return created;
  }

  /**
   * Files a resident's chat message under their open report, or starts a
   * pending report with it, so even a lone first message reaches the feed.
   * With `newReport`, it always starts one, moving the message there if it
   * was filed under the open report; the old report then stops taking
   * messages, since only the newest open report does.
   */
  async receiveMessage({
    residentId,
    messageId,
    channel,
    newReport = false,
  }: IncomingMessage): Promise<ReceivedMessage> {
    const received = await this.repository.transaction(async (tx) => {
      // Serializes a resident's messages so a burst opens one report.
      await this.repository.lock(`intake:${residentId}`, tx);
      const open = newReport
        ? null
        : await this.repository.findOpenReport(residentId, channel, tx);
      if (open) {
        await this.repository.linkMessage(messageId, open, tx);
        return { reportId: open, created: false };
      }
      const { id } = await this.repository.insertReport(
        { residentId, sourceChannel: channel, messageIds: [messageId] },
        tx,
      );
      return { reportId: id, created: true };
    });
    if (received.created) await this.publish('created', received.reportId);
    return received;
  }

  /**
   * Whether the resident's latest message on `channel` belongs to a pending
   * report. Chat asks before treating a message as a question, so only the
   * first message of a conversation can be answered instead of reported.
   */
  async hasOpenReport(
    residentId: string,
    channel: SourceChannel,
  ): Promise<boolean> {
    return (await this.openReport(residentId, channel)) !== null;
  }

  /** The report the resident's chat messages on `channel` go to, or null. */
  openReport(residentId: string, channel: SourceChannel) {
    return this.repository.findOpenReport(residentId, channel);
  }

  /**
   * Files a "Cancel report" tap sent after the report went quiet under the
   * report the resident last wrote about, if it's still pending, so it's open
   * to chat again for the cancel question. Null, linking nothing, otherwise.
   */
  async reopenToCancel({
    residentId,
    messageId,
    channel,
  }: IncomingMessage): Promise<string | null> {
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(`intake:${residentId}`, tx);
      const pending = await this.repository.findLastPendingReport(
        residentId,
        channel,
        tx,
      );
      if (pending) await this.repository.linkMessage(messageId, pending, tx);
      return pending;
    });
  }

  /**
   * The report the resident last wrote about on `channel`, within
   * `REPORT_CONTEXT_HOURS`, while it's still being handled; null otherwise.
   * Chat adds a later message to it instead of starting another report.
   */
  recentReport(residentId: string, channel: SourceChannel) {
    return this.repository.findRecentReport(residentId, channel);
  }

  /**
   * Files a message under a report the resident wrote about recently. A
   * pending one is open to chat again, so its questions or card resume. One
   * a responder already took up only gets the message, and responders are
   * alerted, since it's often news ("lumala na").
   */
  async addToReport(
    {
      residentId,
      messageId,
    }: Pick<IncomingMessage, 'residentId' | 'messageId'>,
    { id, status }: { id: string; status: ReportStatus },
  ) {
    await this.repository.transaction(async (tx) => {
      await this.repository.lock(`intake:${residentId}`, tx);
      await this.repository.linkMessage(messageId, id, tx);
    });
    if (status !== 'pending') await this.publish('message', id);
  }

  /**
   * Intake fields the report and its resident still lack, in asking order.
   * Contact details come from the resident's profile, so a number saved on
   * an earlier report isn't asked again.
   */
  async missingFields(reportId: string): Promise<IntakeField[]> {
    const progress = await this.repository.findProgress(reportId);
    const profile = progress.residentId
      ? await this.residents.details(progress.residentId)
      : null;
    const known: Record<IntakeField, unknown> = {
      incidentType: progress.incidentTypeId,
      barangay: progress.barangayId,
      anyoneHurt: progress.anyoneHurt,
      // Only missing once someone is hurt; filled by the first victim.
      victims:
        progress.anyoneHurt !== 'yes' || progress.hasVictims ? true : null,
      contactNumber: profile?.contactNumber,
      isProxy: progress.isProxy,
    };
    return INTAKE_FIELDS.filter((field) => known[field] == null);
  }

  /** The report as the classifier compares a later message to it; null until it has a type. */
  openReportSummary(reportId: string) {
    return this.repository.findOpenReportSummary(reportId);
  }

  /** The report's fields for the review card. */
  reviewSummary(reportId: string) {
    return this.repository.findReviewSummary(reportId);
  }

  /**
   * The resident takes back their report: it's marked `invalid` and kept,
   * since records are permanent. False, changing nothing, once it's no longer
   * pending, since a responder has taken it up.
   */
  async cancelReport(reportId: string): Promise<boolean> {
    const cancelled = await this.repository.cancelReport(reportId);
    if (cancelled) await this.publish('updated', reportId);
    return cancelled;
  }

  /**
   * Fills in report fields from the resident's answers. An `anyoneHurt`
   * other than `yes` retires the report's victims. Saves nothing once the
   * report is no longer pending, since a responder has taken it up.
   */
  async answer(reportId: string, answers: IntakeAnswers) {
    const saved = await this.repository.updateReport(reportId, answers);
    if (saved) await this.publish('updated', reportId);
  }

  /**
   * Saves what the parser read from the report's first message, unless the
   * report is no longer pending.
   */
  async saveParse(reportId: string, answers: ParsedAnswers) {
    const saved = await this.repository.updateReport(reportId, answers);
    if (saved) await this.publish('updated', reportId);
  }

  /**
   * Adds anonymous victims to a report; names have no field (FR9). Adds none
   * once the report is no longer pending.
   */
  async addVictims(reportId: string, victims: VictimInput[]) {
    const added = await this.repository.addVictims(reportId, victims);
    if (added) await this.publish('updated', reportId);
  }

  /**
   * Runs `fn` holding the report's victim lock, so overlapping messages
   * answer each victim question once, across app instances.
   */
  withVictimLock<T>(reportId: string, fn: () => Promise<T>): Promise<T> {
    return this.repository.transaction(async (tx) => {
      await this.repository.lock(`victims:${reportId}`, tx);
      return fn();
    });
  }

  /** Active incident types, by name. */
  incidentTypes() {
    return this.repository.findActiveIncidentTypes();
  }

  /** Pushes the report's feed item; delivery failures are logged, not thrown. */
  private async publish(event: keyof typeof REPORT_EVENTS, id: string) {
    try {
      const item = await this.reports.findFeedItem(id);
      const schema =
        event === 'created'
          ? reportCreatedEventSchema
          : reportUpdatedEventSchema;
      this.realtime.toDashboard(REPORT_EVENTS[event], schema.encode(item!));
    } catch (error) {
      this.logger.error(`Failed to publish ${event} for report ${id}`, error);
    }
  }
}
