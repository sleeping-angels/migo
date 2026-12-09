import {
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  broadcastIdParamsSchema,
  receivedSince,
  type AdvisoryCreate,
  type BroadcastDetail,
  type BroadcastPage,
  type BroadcastPageQuery,
  type BroadcastReach,
  type BroadcastSummary,
  type PublicAdvisory,
  type PublicAdvisoryPage,
  type PublicAdvisoryPageQuery,
  type DashboardReport,
  type SourceChannel,
  type SurveyCreate,
} from '@repo/shared';
import type { Message } from 'chat';
import { ChannelsService } from '../channels/channels.service.js';
import { MESSAGING_WINDOW_MS } from '../channels/messenger.js';
import { IntakeService } from '../intake/intake.service.js';
import {
  BroadcastsRepository,
  type BroadcastRecipient,
  type BroadcastTarget,
} from './broadcasts.repository.js';

const MAX_CONCURRENT_DELIVERIES = 5;
const DELIVERY_RECOVERY_BATCH_SIZE = 100;
const SURVEY_REPLY_PAYLOAD_SEPARATOR = ':';

type MessengerRecipient = BroadcastRecipient & {
  channel: 'messenger';
  lastInboundAt: Date;
  respondBy: Date | null;
};

/**
 * Whether a recipient can get a send at `at`: Messenger only allows one
 * within 24 hours of the resident's last message to the Page.
 */
function recipientReach(
  lastInboundAt: Date | null,
  at: Date,
): keyof BroadcastReach {
  if (lastInboundAt === null) return 'unreachable';
  return at.getTime() - lastInboundAt.getTime() >= MESSAGING_WINDOW_MS
    ? 'outsideWindow'
    : 'reachable';
}

function surveyReplyFromPayload(message: Message) {
  const raw = message.raw as {
    message?: { quick_reply?: { payload?: unknown } };
  };
  const payload = raw.message?.quick_reply?.payload;
  if (typeof payload !== 'string') return null;

  const separator = payload.indexOf(SURVEY_REPLY_PAYLOAD_SEPARATOR);
  if (separator < 0) return null;
  const broadcastId = payload.slice(0, separator);
  const label = payload.slice(separator + 1);
  if (
    !label ||
    !broadcastIdParamsSchema.safeParse({ id: broadcastId }).success
  ) {
    return null;
  }
  return { broadcastId, label };
}

@Injectable()
export class BroadcastsService implements OnModuleInit {
  private readonly logger = new Logger(BroadcastsService.name);
  private readonly deliveryQueue: Array<() => Promise<void>> = [];
  private activeDeliveries = 0;

  constructor(
    private readonly repository: BroadcastsRepository,
    private readonly channels: ChannelsService,
    private readonly intake: IntakeService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.channels.onMessage((thread, message, recorded) => {
      const quickReply = surveyReplyFromPayload(message);
      return this.handleSurveyResponse(
        recorded.residentId,
        thread.adapter.name as SourceChannel,
        quickReply?.label ?? '',
        quickReply?.broadcastId,
      );
    }, 10);
    let afterDeliveryId: string | null = null;

    for (;;) {
      const queued = await this.repository.findQueuedDeliveries(
        afterDeliveryId,
        DELIVERY_RECOVERY_BATCH_SIZE,
      );
      if (queued.length === 0) return;

      afterDeliveryId = queued[queued.length - 1]!.deliveryId;
      const failedRecipients: BroadcastRecipient[] = [];

      for (const delivery of queued) {
        if (
          delivery.channel !== 'messenger' ||
          delivery.lastInboundAt === null ||
          (delivery.kind === 'survey' &&
            (delivery.options.length === 0 ||
              (delivery.respondBy !== null &&
                delivery.respondBy <= new Date())))
        ) {
          failedRecipients.push(delivery);
          continue;
        }

        this.queueDelivery(
          {
            ...delivery,
            channel: 'messenger',
            lastInboundAt: delivery.lastInboundAt,
          },
          delivery.messageBody,
          delivery.sentAt,
          delivery.options.length ? delivery.options : undefined,
          delivery.options.length
            ? delivery.options.map(
                (label) =>
                  `${delivery.broadcastId}${SURVEY_REPLY_PAYLOAD_SEPARATOR}${label}`,
              )
            : undefined,
        );
      }

      await Promise.all(
        failedRecipients.map((recipient) =>
          this.repository.updateDeliveryStatus(
            recipient.deliveryId,
            'failed',
            null,
          ),
        ),
      );
      this.processDeliveryQueue();
    }
  }

  findRecentAdvisories(): Promise<BroadcastSummary[]> {
    return this.repository.findRecentAdvisories();
  }

  /** One page of sent broadcasts; a time range becomes its cutoff, by the same rules as the report feed's. */
  findBroadcastPage(
    query: BroadcastPageQuery,
    now = new Date(),
  ): Promise<BroadcastPage> {
    const { sent, ...rest } = query;
    return this.repository.findBroadcastPage({
      ...rest,
      sentSince: sent && receivedSince(sent, now),
    });
  }

  findBroadcastSummary(id: string): Promise<BroadcastSummary | null> {
    return this.repository.findBroadcastSummary(id);
  }

  findBroadcastDetails(id: string): Promise<BroadcastDetail | null> {
    return this.repository.findBroadcastDetails(id);
  }

  findPublishedAdvisoryPage(
    query: PublicAdvisoryPageQuery,
  ): Promise<PublicAdvisoryPage> {
    return this.repository.findPublishedAdvisoryPage(query);
  }

  findPublishedAdvisory(id: string): Promise<PublicAdvisory | null> {
    return this.repository.findPublishedAdvisory(id);
  }

  /** Publishes or unpublishes an advisory; the record itself stays. */
  async setAdvisoryPublished(
    id: string,
    isPublished: boolean,
  ): Promise<BroadcastDetail> {
    const updated = await this.repository.setAdvisoryPublished(id, isPublished);
    const details = updated
      ? await this.repository.findBroadcastDetails(id)
      : null;
    if (!details) throw new NotFoundException('Broadcast not found');
    return details;
  }

  async escalateSurveyResponse(
    broadcastId: string,
    responseId: string,
    input: DashboardReport,
    responderId: string,
  ): Promise<{ id: string }> {
    const result = await this.repository.transaction(async (tx) => {
      await this.repository.lock(`broadcast-response:${responseId}`, tx);
      const response = await this.repository.findSurveyResponseForEscalation(
        broadcastId,
        responseId,
        tx,
      );
      if (!response) throw new NotFoundException('Survey response not found');
      if (response.escalatedReportId) {
        return { id: response.escalatedReportId, created: false };
      }

      const report = await this.intake.createReportInTransaction(
        {
          ...input,
          barangayId:
            'barangayId' in input ? input.barangayId : response.barangayId,
          locationText:
            'locationText' in input
              ? input.locationText
              : response.barangayName,
          incidentAt:
            'incidentAt' in input ? input.incidentAt : response.respondedAt,
          residentId: response.residentId,
          createdBy: responderId,
          sourceChannel: response.channel,
        },
        tx,
      );
      await this.repository.linkSurveyResponseToReport(
        broadcastId,
        responseId,
        report.id,
        tx,
      );
      return { id: report.id, created: true };
    });
    if (result.created) await this.intake.notifyReportCreated(result.id);
    return { id: result.id };
  }

  /** Counts who a broadcast to `target` would reach now, without sending. */
  async estimateReach(target: BroadcastTarget): Promise<BroadcastReach> {
    const recipients = await this.repository.findTargetRecipients(target);
    const now = new Date();
    const reach: BroadcastReach = {
      reachable: 0,
      outsideWindow: 0,
      unreachable: 0,
    };
    for (const { lastInboundAt } of recipients) {
      reach[recipientReach(lastInboundAt, now)] += 1;
    }
    return reach;
  }

  async createAdvisory(
    input: AdvisoryCreate,
    responderId: string,
  ): Promise<BroadcastSummary> {
    return this.deliverAdvisory({
      createdBy: responderId,
      title: input.title,
      messageBody: input.message,
      targetBarangayIds: input.targetBarangayIds,
      targetHazards: input.targetHazards,
      targetLandTypes: input.targetLandTypes,
      isPublished: input.isPublished,
    });
  }

  async createSurvey(
    input: SurveyCreate,
    responderId: string,
  ): Promise<BroadcastSummary> {
    const sentAt = new Date();
    const { id, recipients } = await this.repository.createSurvey({
      ...input,
      createdBy: responderId,
      sentAt,
    });
    const deliveryMessage = `${input.question}\n\nPlease respond by ${input.respondBy.toLocaleString(
      'en-PH',
      {
        timeZone: 'Asia/Manila',
        dateStyle: 'medium',
        timeStyle: 'short',
      },
    )}.`;
    return this.deliverCreatedBroadcast(
      id,
      recipients,
      deliveryMessage,
      sentAt,
      input.options,
      input.respondBy,
    );
  }

  private async deliverAdvisory(input: {
    createdBy: string;
    title: string | null;
    messageBody: string;
    targetBarangayIds: string[];
    targetHazards: AdvisoryCreate['targetHazards'];
    targetLandTypes: AdvisoryCreate['targetLandTypes'];
    isPublished: boolean;
  }): Promise<BroadcastSummary> {
    const sentAt = new Date();
    const { id, recipients } = await this.repository.createAdvisory({
      createdBy: input.createdBy,
      title: input.title,
      messageBody: input.messageBody,
      targetBarangayIds: input.targetBarangayIds,
      targetHazards: input.targetHazards,
      targetLandTypes: input.targetLandTypes,
      isPublished: input.isPublished,
      sentAt,
    });

    return this.deliverCreatedBroadcast(
      id,
      recipients,
      input.messageBody,
      sentAt,
    );
  }

  private async deliverCreatedBroadcast(
    id: string,
    recipients: BroadcastRecipient[],
    messageBody: string,
    sentAt: Date,
    choices?: string[],
    respondBy: Date | null = null,
  ): Promise<BroadcastSummary> {
    const sendableRecipients: MessengerRecipient[] = [];
    const failedRecipients: BroadcastRecipient[] = [];
    for (const recipient of recipients) {
      const expired = respondBy !== null && respondBy <= new Date();
      if (
        recipient.channel === 'messenger' &&
        recipient.lastInboundAt !== null &&
        !expired
      ) {
        sendableRecipients.push({
          ...recipient,
          channel: 'messenger',
          lastInboundAt: recipient.lastInboundAt,
          respondBy,
        });
      } else {
        failedRecipients.push(recipient);
      }
    }

    await Promise.all(
      failedRecipients.map((recipient) =>
        this.repository.updateDeliveryStatus(
          recipient.deliveryId,
          'failed',
          null,
        ),
      ),
    );
    this.enqueueDeliveries(
      sendableRecipients,
      messageBody,
      sentAt,
      choices,
      choices?.map(
        (choice) => `${id}${SURVEY_REPLY_PAYLOAD_SEPARATOR}${choice}`,
      ),
    );

    const summary = await this.repository.findBroadcastSummary(id);
    if (!summary) {
      throw new InternalServerErrorException(
        'The created broadcast summary could not be loaded',
      );
    }
    return summary;
  }

  private enqueueDeliveries(
    recipients: MessengerRecipient[],
    messageBody: string,
    sentAt: Date,
    choices?: string[],
    choicePayloads?: string[],
  ) {
    for (const recipient of recipients) {
      this.queueDelivery(
        recipient,
        messageBody,
        sentAt,
        choices,
        choicePayloads,
      );
    }
    this.processDeliveryQueue();
  }

  private queueDelivery(
    recipient: MessengerRecipient,
    messageBody: string,
    sentAt: Date,
    choices?: string[],
    choicePayloads?: string[],
  ) {
    this.deliveryQueue.push(() =>
      this.deliverToRecipient(
        recipient,
        messageBody,
        sentAt,
        choices,
        choicePayloads,
      ),
    );
  }

  private processDeliveryQueue() {
    while (
      this.activeDeliveries < MAX_CONCURRENT_DELIVERIES &&
      this.deliveryQueue.length > 0
    ) {
      const deliver = this.deliveryQueue.shift();
      if (!deliver) return;

      this.activeDeliveries += 1;
      void deliver()
        .catch((error: unknown) =>
          this.logger.error(
            'Broadcast delivery processing failed',
            error instanceof Error ? error.stack : String(error),
          ),
        )
        .finally(() => {
          this.activeDeliveries -= 1;
          this.processDeliveryQueue();
        });
    }
  }

  private async deliverToRecipient(
    recipient: MessengerRecipient,
    messageBody: string,
    sentAt: Date,
    choices?: string[],
    choicePayloads?: string[],
  ) {
    if (recipient.respondBy && recipient.respondBy <= new Date()) {
      await this.repository.updateDeliveryStatus(
        recipient.deliveryId,
        'failed',
        null,
      );
      return;
    }

    if (recipientReach(recipient.lastInboundAt, sentAt) === 'outsideWindow') {
      await this.repository.updateDeliveryStatus(
        recipient.deliveryId,
        'outside_window',
        null,
      );
      return;
    }

    try {
      if (choices?.length) {
        await this.channels.send(
          recipient.residentId,
          recipient.channel,
          messageBody,
          {
            choices,
            ...(choicePayloads ? { choicePayloads } : {}),
          },
        );
      } else {
        await this.channels.send(
          recipient.residentId,
          recipient.channel,
          messageBody,
        );
      }
    } catch (error) {
      this.logger.error(
        'Broadcast delivery failed',
        error instanceof Error ? error.stack : String(error),
      );
      await this.repository.updateDeliveryStatus(
        recipient.deliveryId,
        'failed',
        null,
      );
      return;
    }

    await this.repository.updateDeliveryStatus(
      recipient.deliveryId,
      'sent',
      sentAt,
    );
  }

  async handleSurveyResponse(
    residentId: string,
    channel: SourceChannel,
    answer: string,
    surveyBroadcastId?: string,
  ): Promise<boolean> {
    if (!answer) return false;

    const option = await this.repository.findSurveyOptionToRespond(
      residentId,
      channel,
      answer,
      new Date(),
      surveyBroadcastId,
    );
    if (!option) return false;
    if (option.status === 'expired') {
      await this.sendSurveyReply(
        residentId,
        channel,
        'This check-in survey is closed. Your response was not recorded.',
      );
      return true;
    }
    if (option.status === 'answered') return true;

    const saved = await this.repository.createSurveyResponse(
      option.broadcastId,
      residentId,
      option.optionId,
    );
    if (saved) {
      await this.sendSurveyReply(
        residentId,
        channel,
        'Thank you. Your response has been recorded.',
      );
    }
    return true;
  }

  private async sendSurveyReply(
    residentId: string,
    channel: SourceChannel,
    message: string,
  ) {
    try {
      await this.channels.send(residentId, channel, message);
    } catch (error) {
      this.logger.error(
        'Survey response confirmation failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
