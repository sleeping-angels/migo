import {
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import {
  type ReportStatus,
  type ReportStatusView,
  UNDO_STATUS_GRACE_SECONDS,
} from '@repo/shared';
import { ChannelsService } from '../channels/channels.service.js';
import { MESSAGING_WINDOW_MS } from '../channels/messenger.js';
import { env } from '../config/env.js';
import { InfoService } from '../info/info.service.js';
import { FeedbackRepository, type ReportLink } from './feedback.repository.js';

export const CONFIRMED_REPLY =
  'Your report is submitted. Responders have it and may call you for details. Send more details anytime.';

export const NO_REPORT_REPLY =
  "We couldn't find a report from you. To report an incident, tell us what happened.";

/** What each status means to the resident who sent the report. */
export const STATUS_COPY: Record<ReportStatus, string> = {
  pending: 'Received. Responders are reviewing it.',
  validated: 'Responders checked it and are preparing a response.',
  dispatched: 'Responders are on their way.',
  resolved: 'Responders have handled the incident.',
  closed: 'Closed. No further action is planned.',
  invalid:
    'Closed without a response. If you still need help, call the hotline.',
};

/** A status change waiting out the undo window before the resident hears of it. */
interface PendingNotice {
  /** The status the resident last knew, before the first change in the window. */
  from: ReportStatus;
  timer: NodeJS.Timeout;
}

/**
 * Tells residents their report landed and how it's going (EP2): the chat
 * confirmation, status replies and messages, and the public status page.
 */
@Injectable()
export class FeedbackService implements OnModuleDestroy {
  private readonly logger = new Logger(FeedbackService.name);
  private readonly pending = new Map<string, PendingNotice>();

  constructor(
    private readonly repository: FeedbackRepository,
    private readonly channels: ChannelsService,
    private readonly info: InfoService,
  ) {}

  onModuleDestroy() {
    for (const { timer } of this.pending.values()) clearTimeout(timer);
    this.pending.clear();
  }

  /** A report as `/status/:token` shows it. Unknown tokens are a 404. */
  async getStatus(token: string): Promise<ReportStatusView> {
    const view = await this.repository.findStatusByToken(token);
    if (!view) throw new NotFoundException('Report not found');
    return view;
  }

  /**
   * The chat reply once a resident confirms their report (FR11): that it
   * reached MDRRMO, its status link and the hotline.
   */
  async confirmReport(reportId: string): Promise<string> {
    const link = await this.repository.findReportLink(reportId);
    return [
      CONFIRMED_REPLY,
      ...(link ? [`Track it here: ${statusUrl(link.trackingToken)}`] : []),
      await this.info.emergencyLine(),
    ].join('\n');
  }

  /**
   * The chat reply when a resident asks how their report is going (FR12):
   * their newest report's status, its link and the hotline.
   */
  async statusReply(residentId: string): Promise<string> {
    const link = await this.repository.findLatestReport(residentId);
    const emergency = await this.info.emergencyLine();
    if (!link) return `${NO_REPORT_REPLY}\n${emergency}`;
    return statusMessage(`Your latest ${subject(link)}`, link, emergency);
  }

  /**
   * Messages the resident once a responder's status change settles (FR12).
   * Waits out the undo window, so a move undone in time sends nothing, then
   * sends only if the status differs from the one before the first change.
   * Only Messenger residents inside Meta's 24-hour window can be reached; the
   * rest follow the status page. Never throws.
   */
  statusChanged(reportId: string, from: ReportStatus) {
    const earlier = this.pending.get(reportId);
    if (earlier) clearTimeout(earlier.timer);
    const known = earlier?.from ?? from;
    const timer = setTimeout(() => {
      this.pending.delete(reportId);
      void this.notify(reportId, known);
    }, UNDO_STATUS_GRACE_SECONDS * 1000);
    this.pending.set(reportId, { from: known, timer });
  }

  private async notify(reportId: string, from: ReportStatus) {
    try {
      const target = await this.repository.findNotifyTarget(reportId);
      if (!target?.residentId || !target.lastInboundAt) return;
      if (target.status === from) return;
      if (Date.now() - target.lastInboundAt.getTime() > MESSAGING_WINDOW_MS) {
        this.logger.log(
          `Not telling report ${reportId}'s resident it's ${target.status}: outside Messenger's window`,
        );
        return;
      }
      await this.channels.send(
        target.residentId,
        'messenger',
        statusMessage(
          `Update on your ${subject(target)}`,
          target,
          await this.info.emergencyLine(),
        ),
        { reportId },
      );
    } catch (error) {
      this.logger.error(
        `Telling report ${reportId}'s resident its status failed: ${String(error)}`,
      );
    }
  }
}

/** The report's public status page. */
export function statusUrl(token: string) {
  return new URL(`/status/${token}`, env.WEB_URL).toString();
}

/** A status message: what it means now, the link and the hotline. */
function statusMessage(heading: string, link: ReportLink, emergency: string) {
  return [
    `${heading}: ${STATUS_COPY[link.status]}`,
    `Track it here: ${statusUrl(link.trackingToken)}`,
    emergency,
  ].join('\n');
}

/** "fire report", or "report" before it has a type. */
function subject({ incidentType }: ReportLink) {
  return incidentType ? `${incidentType.toLowerCase()} report` : 'report';
}
