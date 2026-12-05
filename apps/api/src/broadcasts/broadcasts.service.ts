import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import type { AdvisoryCreate, BroadcastSummary } from '@repo/shared';
import { ChannelsService } from '../channels/channels.service.js';
import { BroadcastsRepository } from './broadcasts.repository.js';

const MESSAGING_WINDOW_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class BroadcastsService {
  private readonly logger = new Logger(BroadcastsService.name);

  constructor(
    private readonly repository: BroadcastsRepository,
    private readonly channels: ChannelsService,
  ) {}

  findRecentAdvisories(): Promise<BroadcastSummary[]> {
    return this.repository.findRecentAdvisories();
  }

  findAdvisorySummary(id: string): Promise<BroadcastSummary | null> {
    return this.repository.findAdvisorySummary(id);
  }

  async createAdvisory(
    input: AdvisoryCreate,
    responderId: string,
  ): Promise<BroadcastSummary> {
    return this.deliverAdvisory({
      createdBy: responderId,
      messageBody: `${input.title}\n\n${input.message}`,
      targetBarangayIds: input.targetBarangayIds,
      targetHazards: input.targetHazards,
      targetLandTypes: input.targetLandTypes,
    });
  }

  async resendAdvisory(
    id: string,
    responderId: string,
  ): Promise<BroadcastSummary | null> {
    const advisory = await this.repository.findAdvisoryForResend(id);
    if (!advisory) return null;
    if (advisory.targetIncidentTypeId) {
      throw new BadRequestException(
        'This advisory uses a historical target and cannot be resent',
      );
    }

    return this.deliverAdvisory({
      createdBy: responderId,
      messageBody: advisory.messageBody,
      targetBarangayIds: advisory.targetBarangayIds,
      targetHazards:
        advisory.targetHazards.length > 0
          ? advisory.targetHazards
          : advisory.targetHazard
            ? [advisory.targetHazard]
            : [],
      targetLandTypes: advisory.targetLandTypes,
    });
  }

  private async deliverAdvisory(input: {
    createdBy: string;
    messageBody: string;
    targetBarangayIds: string[];
    targetHazards: AdvisoryCreate['targetHazards'];
    targetLandTypes: AdvisoryCreate['targetLandTypes'];
  }): Promise<BroadcastSummary> {
    const sentAt = new Date();
    const { id, recipients } = await this.repository.createAdvisory({
      ...input,
      sentAt,
    });

    await Promise.all(
      recipients.map(async (recipient) => {
        if (
          sentAt.getTime() - recipient.lastInboundAt.getTime() >=
          MESSAGING_WINDOW_MS
        ) {
          await this.repository.updateDeliveryStatus(
            recipient.deliveryId,
            'outside_window',
            null,
          );
          return;
        }

        try {
          await this.channels.send(
            recipient.residentId,
            recipient.channel,
            input.messageBody,
          );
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
      }),
    );

    const summary = await this.repository.findAdvisorySummary(id);
    if (!summary) {
      throw new InternalServerErrorException(
        'The created advisory summary could not be loaded',
      );
    }
    return summary;
  }
}
