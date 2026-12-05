import { Inject, Injectable } from '@nestjs/common';
import type {
  BarangayLandType,
  BroadcastSummary,
  DeliveryStatus,
  HazardType,
  SourceChannel,
} from '@repo/shared';
import {
  and,
  arrayOverlaps,
  count,
  desc,
  eq,
  exists,
  inArray,
  isNotNull,
  or,
} from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DB } from '../database/database.module.js';
import {
  broadcast,
  broadcastDelivery,
  barangay,
  resident,
  residentChannel,
} from '../database/schema/index.js';

function emptyDeliveries(): Record<DeliveryStatus, number> {
  return { queued: 0, sent: 0, failed: 0, outside_window: 0 };
}

export interface BroadcastRecipient {
  deliveryId: string;
  residentId: string;
  channel: SourceChannel;
  lastInboundAt: Date;
}

interface CreateAdvisoryData {
  createdBy: string;
  messageBody: string;
  targetBarangayIds: string[];
  targetHazards: HazardType[];
  targetLandTypes: BarangayLandType[];
  sentAt: Date;
}

export interface AdvisoryResendData {
  messageBody: string;
  targetBarangayIds: string[];
  targetHazards: HazardType[];
  targetLandTypes: BarangayLandType[];
  targetHazard: HazardType | null;
  targetIncidentTypeId: string | null;
}

@Injectable()
export class BroadcastsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Loads the immutable content and target of a sent advisory. */
  async findAdvisoryForResend(id: string): Promise<AdvisoryResendData | null> {
    const row = await this.db.query.broadcast.findFirst({
      where: and(
        eq(broadcast.id, id),
        eq(broadcast.kind, 'advisory'),
        isNotNull(broadcast.sentAt),
      ),
      columns: {
        messageBody: true,
        targetBarangayIds: true,
        targetHazards: true,
        targetLandTypes: true,
        targetHazard: true,
        targetIncidentTypeId: true,
        sentAt: true,
      },
    });
    if (!row?.sentAt) return null;
    return {
      messageBody: row.messageBody,
      targetBarangayIds: row.targetBarangayIds,
      targetHazards: row.targetHazards,
      targetLandTypes: row.targetLandTypes,
      targetHazard: row.targetHazard,
      targetIncidentTypeId: row.targetIncidentTypeId,
    };
  }

  /** Saves an advisory and one queued delivery per targeted resident/channel. */
  async createAdvisory(input: CreateAdvisoryData): Promise<{
    id: string;
    recipients: BroadcastRecipient[];
  }> {
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(broadcast)
        .values({
          createdBy: input.createdBy,
          kind: 'advisory',
          messageBody: input.messageBody,
          targetBarangayIds: input.targetBarangayIds,
          targetHazards: input.targetHazards,
          targetLandTypes: input.targetLandTypes,
          sentAt: input.sentAt,
        })
        .returning({ id: broadcast.id });
      if (!created) throw new Error('Failed to create broadcast');

      const landTypeCondition = input.targetLandTypes.length
        ? or(
            ...input.targetLandTypes.map((landType) =>
              landType === 'coastal'
                ? eq(barangay.isCoastal, true)
                : eq(barangay.isUpland, true),
            ),
          )
        : undefined;
      const barangayClassificationCondition =
        input.targetHazards.length || input.targetLandTypes.length
          ? exists(
              tx
                .select({ id: barangay.id })
                .from(barangay)
                .where(
                  and(
                    eq(barangay.id, resident.barangayId),
                    input.targetHazards.length
                      ? arrayOverlaps(barangay.hazards, input.targetHazards)
                      : undefined,
                    landTypeCondition,
                  ),
                ),
            )
          : undefined;

      const rows = await tx
        .select({
          residentId: resident.id,
          channel: residentChannel.channel,
          lastInboundAt: residentChannel.lastInboundAt,
        })
        .from(resident)
        .innerJoin(residentChannel, eq(residentChannel.residentId, resident.id))
        .where(
          and(
            eq(resident.broadcastsOptIn, true),
            eq(residentChannel.channel, 'messenger'),
            isNotNull(residentChannel.lastInboundAt),
            input.targetBarangayIds.length
              ? inArray(resident.barangayId, input.targetBarangayIds)
              : undefined,
            barangayClassificationCondition,
          ),
        )
        .orderBy(desc(residentChannel.lastInboundAt));

      const recipientsByResident = new Map<
        string,
        Omit<BroadcastRecipient, 'deliveryId'>
      >();
      for (const row of rows) {
        if (
          row.lastInboundAt !== null &&
          !recipientsByResident.has(row.residentId)
        ) {
          recipientsByResident.set(row.residentId, {
            residentId: row.residentId,
            channel: row.channel,
            lastInboundAt: row.lastInboundAt,
          });
        }
      }

      const targetRecipients = [...recipientsByResident.values()];
      const deliveries = targetRecipients.length
        ? await tx
            .insert(broadcastDelivery)
            .values(
              targetRecipients.map((recipient) => ({
                broadcastId: created.id,
                residentId: recipient.residentId,
                channel: recipient.channel,
                status: 'queued' as const,
              })),
            )
            .returning({
              id: broadcastDelivery.id,
              residentId: broadcastDelivery.residentId,
            })
        : [];
      const deliveryIds = new Map(
        deliveries.map((delivery) => [delivery.residentId, delivery.id]),
      );

      return {
        id: created.id,
        recipients: targetRecipients.map((recipient) => {
          const deliveryId = deliveryIds.get(recipient.residentId);
          if (!deliveryId) {
            throw new Error('Failed to create broadcast delivery');
          }
          return { ...recipient, deliveryId };
        }),
      };
    });
  }

  /** Persists the outcome of one delivery attempt. */
  async updateDeliveryStatus(
    deliveryId: string,
    status: DeliveryStatus,
    sentAt: Date | null,
  ): Promise<void> {
    await this.db
      .update(broadcastDelivery)
      .set({ status, sentAt })
      .where(eq(broadcastDelivery.id, deliveryId));
  }

  /** One sent advisory with its creator and persisted delivery counts. */
  async findAdvisorySummary(id: string): Promise<BroadcastSummary | null> {
    const row = await this.db.query.broadcast.findFirst({
      where: and(
        eq(broadcast.id, id),
        eq(broadcast.kind, 'advisory'),
        isNotNull(broadcast.sentAt),
      ),
      columns: {
        id: true,
        kind: true,
        messageBody: true,
        sentAt: true,
      },
      with: {
        creator: { columns: { id: true, name: true } },
      },
    });
    if (!row?.sentAt) return null;

    const deliveries = await this.countDeliveries([id]);
    return {
      id: row.id,
      kind: row.kind,
      messageBody: row.messageBody,
      sentAt: row.sentAt,
      createdBy: row.creator,
      deliveries: deliveries.get(id) ?? emptyDeliveries(),
    };
  }

  /** The five most recently sent advisories, newest first, with their creator and delivery counts. */
  async findRecentAdvisories(): Promise<BroadcastSummary[]> {
    const rows = await this.db.query.broadcast.findMany({
      where: and(eq(broadcast.kind, 'advisory'), isNotNull(broadcast.sentAt)),
      orderBy: (row, { desc }) => desc(row.sentAt),
      limit: 5,
      columns: {
        id: true,
        kind: true,
        messageBody: true,
        sentAt: true,
      },
      with: {
        creator: {
          columns: { id: true, name: true },
        },
      },
    });

    const deliveries = await this.countDeliveries(rows.map((row) => row.id));

    return rows
      .filter((row) => row.sentAt !== null)
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        messageBody: row.messageBody,
        sentAt: row.sentAt!,
        createdBy: row.creator,
        deliveries: deliveries.get(row.id) ?? emptyDeliveries(),
      }));
  }

  /** Delivery counts per status for each of the given broadcasts. */
  private async countDeliveries(
    broadcastIds: string[],
  ): Promise<Map<string, Record<DeliveryStatus, number>>> {
    const counts = new Map<string, Record<DeliveryStatus, number>>();
    if (broadcastIds.length === 0) return counts;

    const rows = await this.db
      .select({
        broadcastId: broadcastDelivery.broadcastId,
        status: broadcastDelivery.status,
        count: count(),
      })
      .from(broadcastDelivery)
      .where(inArray(broadcastDelivery.broadcastId, broadcastIds))
      .groupBy(broadcastDelivery.broadcastId, broadcastDelivery.status);

    for (const row of rows) {
      const entry = counts.get(row.broadcastId) ?? emptyDeliveries();
      entry[row.status] = row.count;
      counts.set(row.broadcastId, entry);
    }
    return counts;
  }
}
