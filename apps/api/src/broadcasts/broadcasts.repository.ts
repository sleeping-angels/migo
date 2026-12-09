import { Inject, Injectable } from '@nestjs/common';
import {
  BROADCAST_PAGE_SIZE,
  type SurveyCreate,
  type BarangayLandType,
  type BroadcastDetail,
  type BroadcastPage,
  type BroadcastPageQuery,
  type BroadcastSort,
  type BroadcastSummary,
  type DeliveryStatus,
  type HazardType,
  type PublicAdvisory,
  type PublicAdvisoryPage,
  type PublicAdvisoryPageQuery,
  type SourceChannel,
} from '@repo/shared';
import {
  and,
  arrayContains,
  arrayOverlaps,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DB } from '../database/database.module.js';
import { containsPattern } from '../database/search.js';
import { advisoryLock, type Executor } from '../database/transaction.js';
import {
  barangay,
  broadcast,
  broadcastDelivery,
  broadcastOption,
  broadcastResponse,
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
  lastInboundAt: Date | null;
}

export interface QueuedBroadcastDelivery extends BroadcastRecipient {
  broadcastId: string;
  messageBody: string;
  kind: 'advisory' | 'survey';
  options: string[];
  respondBy: Date | null;
  sentAt: Date;
}

/** Who a broadcast targets; empty lists don't filter. */
export interface BroadcastTarget {
  targetBarangayIds: string[];
  targetHazards: HazardType[];
  targetLandTypes: BarangayLandType[];
}

interface CreateAdvisoryData {
  createdBy: string;
  title: string | null;
  messageBody: string;
  targetBarangayIds: string[];
  targetHazards: HazardType[];
  targetLandTypes: BarangayLandType[];
  isPublished: boolean;
  sentAt: Date;
}

interface CreateBroadcastData {
  kind: 'advisory' | 'survey';
  createdBy: string;
  title: string | null;
  messageBody: string;
  targetBarangayIds: string[];
  targetHazards: HazardType[];
  targetLandTypes: BarangayLandType[];
  isPublished: boolean;
  respondBy: Date | null;
  options: string[];
  sentAt: Date;
}

export interface SurveyOptionToRespond {
  broadcastId: string;
  optionId: string;
  status: 'open' | 'expired' | 'answered';
}

const PUBLIC_ADVISORY_PAGE_SIZE = 10;

/** The broadcast list's query, with its time range resolved to a cutoff. */
export interface BroadcastPageOptions extends Omit<BroadcastPageQuery, 'sent'> {
  /** Keeps broadcasts sent at or after this. */
  sentSince?: Date;
}

/**
 * The broadcast list's order. Broadcasts without a title sort last by title,
 * and ties go newest first.
 */
function broadcastOrder(sort: BroadcastSort): SQL[] {
  if (sort === 'sent.asc') return [asc(broadcast.sentAt), asc(broadcast.id)];
  const newest = [desc(broadcast.sentAt), desc(broadcast.id)];
  if (sort === 'sent.desc') return newest;
  const way = sort === 'title.asc' ? sql`asc` : sql`desc`;
  return [sql`${broadcast.title} ${way} nulls last`, ...newest];
}

@Injectable()
export class BroadcastsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  /** Holds a lock on `key` until `tx` ends. */
  lock(key: string, tx: Executor) {
    return advisoryLock(tx, key);
  }

  /** Saves an advisory and one Messenger delivery record per targeted opt-in. */
  async createAdvisory(input: CreateAdvisoryData): Promise<{
    id: string;
    recipients: BroadcastRecipient[];
  }> {
    return this.createBroadcast({
      ...input,
      kind: 'advisory',
      respondBy: null,
      options: [],
    });
  }

  /** Saves a survey, its quick replies, and one delivery per targeted resident. */
  async createSurvey(
    input: SurveyCreate & { createdBy: string; sentAt: Date },
  ): Promise<{ id: string; recipients: BroadcastRecipient[] }> {
    return this.createBroadcast({
      createdBy: input.createdBy,
      kind: 'survey',
      title: null,
      messageBody: input.question,
      targetBarangayIds: input.targetBarangayIds,
      targetHazards: input.targetHazards,
      targetLandTypes: input.targetLandTypes,
      isPublished: false,
      respondBy: input.respondBy,
      options: input.options,
      sentAt: input.sentAt,
    });
  }

  private async createBroadcast(input: CreateBroadcastData): Promise<{
    id: string;
    recipients: BroadcastRecipient[];
  }> {
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(broadcast)
        .values({
          createdBy: input.createdBy,
          kind: input.kind,
          title: input.title,
          messageBody: input.messageBody,
          targetBarangayIds: input.targetBarangayIds,
          targetHazards: input.targetHazards,
          targetLandTypes: input.targetLandTypes,
          isPublished: input.isPublished,
          respondBy: input.respondBy,
          sentAt: input.sentAt,
        })
        .returning({ id: broadcast.id });
      if (!created) throw new Error('Failed to create broadcast');

      if (input.options.length) {
        await tx.insert(broadcastOption).values(
          input.options.map((label, displayOrder) => ({
            broadcastId: created.id,
            label,
            displayOrder,
          })),
        );
      }

      const targetRecipients = await this.findTargetRecipients(input, tx);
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

  /**
   * The opted-in residents a broadcast to `target` reaches, one per resident
   * with their latest Messenger inbound time. Sending and the reach estimate
   * both use it, so they target the same residents.
   */
  async findTargetRecipients(
    target: BroadcastTarget,
    executor: Executor = this.db,
  ): Promise<Omit<BroadcastRecipient, 'deliveryId'>[]> {
    const rows = await executor
      .select({
        residentId: resident.id,
        lastInboundAt: residentChannel.lastInboundAt,
      })
      .from(resident)
      .leftJoin(barangay, eq(resident.barangayId, barangay.id))
      .leftJoin(
        residentChannel,
        and(
          eq(residentChannel.residentId, resident.id),
          eq(residentChannel.channel, 'messenger'),
        ),
      )
      .where(
        and(
          eq(resident.broadcastsOptIn, true),
          target.targetBarangayIds.length
            ? inArray(resident.barangayId, target.targetBarangayIds)
            : undefined,
          target.targetHazards.length
            ? sql`${barangay.hazards} && ARRAY[${sql.join(
                target.targetHazards.map(
                  (hazard) => sql`${hazard}::hazard_type`,
                ),
                sql`, `,
              )}]::hazard_type[]`
            : undefined,
          target.targetLandTypes.length
            ? or(
                ...target.targetLandTypes.map((landType) =>
                  landType === 'coastal'
                    ? eq(barangay.isCoastal, true)
                    : eq(barangay.isUpland, true),
                ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(residentChannel.lastInboundAt));

    const recipientsByResident = new Map<
      string,
      Omit<BroadcastRecipient, 'deliveryId'>
    >();
    for (const row of rows) {
      const current = recipientsByResident.get(row.residentId);
      if (
        !current ||
        (row.lastInboundAt !== null &&
          (current.lastInboundAt === null ||
            row.lastInboundAt > current.lastInboundAt))
      ) {
        recipientsByResident.set(row.residentId, {
          residentId: row.residentId,
          channel: 'messenger',
          lastInboundAt: row.lastInboundAt,
        });
      }
    }

    return [...recipientsByResident.values()];
  }

  /** Finds an unanswered or already answered sent-survey choice. */
  async findSurveyOptionToRespond(
    residentId: string,
    channel: SourceChannel,
    label: string,
    now: Date,
    surveyBroadcastId?: string,
  ): Promise<SurveyOptionToRespond | null> {
    const [row] = await this.db
      .select({
        broadcastId: broadcast.id,
        optionId: broadcastOption.id,
        responseId: broadcastResponse.id,
        respondBy: broadcast.respondBy,
      })
      .from(broadcastOption)
      .innerJoin(broadcast, eq(broadcast.id, broadcastOption.broadcastId))
      .innerJoin(
        broadcastDelivery,
        and(
          eq(broadcastDelivery.broadcastId, broadcast.id),
          eq(broadcastDelivery.residentId, residentId),
          eq(broadcastDelivery.channel, channel),
        ),
      )
      .leftJoin(
        broadcastResponse,
        and(
          eq(broadcastResponse.broadcastId, broadcast.id),
          eq(broadcastResponse.residentId, residentId),
        ),
      )
      .where(
        and(
          eq(broadcast.kind, 'survey'),
          eq(broadcastOption.label, label),
          surveyBroadcastId ? eq(broadcast.id, surveyBroadcastId) : undefined,
          surveyBroadcastId
            ? inArray(broadcastDelivery.status, ['sent', 'queued'])
            : eq(broadcastDelivery.status, 'sent'),
          isNotNull(broadcast.sentAt),
        ),
      )
      .orderBy(desc(broadcast.sentAt), desc(broadcastOption.displayOrder))
      .limit(1);

    return row
      ? {
          broadcastId: row.broadcastId,
          optionId: row.optionId,
          status:
            row.responseId !== null
              ? 'answered'
              : row.respondBy !== null && row.respondBy <= now
                ? 'expired'
                : 'open',
        }
      : null;
  }

  /** Permanently saves one answer per resident and survey. */
  async createSurveyResponse(
    broadcastId: string,
    residentId: string,
    selectedOptionId: string,
  ): Promise<boolean> {
    const [row] = await this.db
      .insert(broadcastResponse)
      .values({ broadcastId, residentId, selectedOptionId })
      .onConflictDoNothing({
        target: [broadcastResponse.broadcastId, broadcastResponse.residentId],
      })
      .returning({ id: broadcastResponse.id });
    return row !== undefined;
  }

  /** Finds a response and its delivered resident context for escalation. */
  async findSurveyResponseForEscalation(
    broadcastId: string,
    responseId: string,
    tx: Executor = this.db,
  ) {
    const [row] = await tx
      .select({
        id: broadcastResponse.id,
        residentId: resident.id,
        channel: broadcastDelivery.channel,
        barangayId: resident.barangayId,
        barangayName: barangay.name,
        respondedAt: broadcastResponse.respondedAt,
        escalatedReportId: broadcastResponse.escalatedReportId,
      })
      .from(broadcastResponse)
      .innerJoin(broadcast, eq(broadcast.id, broadcastResponse.broadcastId))
      .innerJoin(resident, eq(resident.id, broadcastResponse.residentId))
      .innerJoin(
        broadcastDelivery,
        and(
          eq(broadcastDelivery.broadcastId, broadcastResponse.broadcastId),
          eq(broadcastDelivery.residentId, broadcastResponse.residentId),
          inArray(broadcastDelivery.status, ['sent', 'queued']),
        ),
      )
      .leftJoin(barangay, eq(barangay.id, resident.barangayId))
      .where(
        and(
          eq(broadcast.id, broadcastId),
          eq(broadcast.kind, 'survey'),
          eq(broadcastResponse.id, responseId),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  /** Links a saved survey answer to the report created from it. */
  async linkSurveyResponseToReport(
    broadcastId: string,
    responseId: string,
    reportId: string,
    tx: Executor = this.db,
  ): Promise<void> {
    await tx
      .update(broadcastResponse)
      .set({ escalatedReportId: reportId })
      .where(
        and(
          eq(broadcastResponse.broadcastId, broadcastId),
          eq(broadcastResponse.id, responseId),
          sql`${broadcastResponse.escalatedReportId} is null`,
        ),
      );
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

  /** Finds queued deliveries after a cursor, with survey quick-reply labels. */
  async findQueuedDeliveries(
    afterDeliveryId: string | null,
    limit: number,
  ): Promise<QueuedBroadcastDelivery[]> {
    const rows = await this.db
      .select({
        deliveryId: broadcastDelivery.id,
        residentId: broadcastDelivery.residentId,
        channel: broadcastDelivery.channel,
        lastInboundAt: residentChannel.lastInboundAt,
        kind: broadcast.kind,
        messageBody: broadcast.messageBody,
        respondBy: broadcast.respondBy,
        broadcastId: broadcast.id,
        sentAt: broadcast.sentAt,
      })
      .from(broadcastDelivery)
      .innerJoin(broadcast, eq(broadcast.id, broadcastDelivery.broadcastId))
      .leftJoin(
        residentChannel,
        and(
          eq(residentChannel.residentId, broadcastDelivery.residentId),
          eq(residentChannel.channel, broadcastDelivery.channel),
        ),
      )
      .where(
        and(
          eq(broadcastDelivery.status, 'queued'),
          inArray(broadcast.kind, ['advisory', 'survey']),
          isNotNull(broadcast.sentAt),
          afterDeliveryId
            ? gt(broadcastDelivery.id, afterDeliveryId)
            : undefined,
        ),
      )
      .orderBy(asc(broadcastDelivery.id))
      .limit(limit);

    const surveyIds = [
      ...new Set(
        rows.flatMap((row) => (row.kind === 'survey' ? [row.broadcastId] : [])),
      ),
    ];
    const options = surveyIds.length
      ? await this.db
          .select({
            broadcastId: broadcastOption.broadcastId,
            label: broadcastOption.label,
          })
          .from(broadcastOption)
          .where(inArray(broadcastOption.broadcastId, surveyIds))
          .orderBy(asc(broadcastOption.displayOrder))
      : [];
    const optionsByBroadcast = new Map<string, string[]>();
    for (const option of options) {
      const current = optionsByBroadcast.get(option.broadcastId) ?? [];
      current.push(option.label);
      optionsByBroadcast.set(option.broadcastId, current);
    }

    return rows.flatMap((row) =>
      row.sentAt === null
        ? []
        : [
            {
              ...row,
              messageBody:
                row.kind === 'survey' && row.respondBy
                  ? `${row.messageBody}\n\nPlease respond by ${row.respondBy.toLocaleString(
                      'en-PH',
                      {
                        timeZone: 'Asia/Manila',
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      },
                    )}.`
                  : row.messageBody,
              sentAt: row.sentAt,
              options: optionsByBroadcast.get(row.broadcastId) ?? [],
            },
          ],
    );
  }

  /** One sent broadcast with its creator and persisted delivery counts. */
  async findBroadcastSummary(id: string): Promise<BroadcastSummary | null> {
    const row = await this.db.query.broadcast.findFirst({
      where: and(eq(broadcast.id, id), isNotNull(broadcast.sentAt)),
      columns: {
        id: true,
        kind: true,
        title: true,
        messageBody: true,
        isPublished: true,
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
      title: row.title,
      messageBody: row.messageBody,
      isPublished: row.isPublished,
      sentAt: row.sentAt,
      createdBy: row.creator,
      deliveries: deliveries.get(id) ?? emptyDeliveries(),
    };
  }

  /** One sent broadcast with its resolved target and resident-level deliveries. */
  async findBroadcastDetails(id: string): Promise<BroadcastDetail | null> {
    const row = await this.db.query.broadcast.findFirst({
      where: and(eq(broadcast.id, id), isNotNull(broadcast.sentAt)),
      columns: {
        id: true,
        kind: true,
        title: true,
        messageBody: true,
        isPublished: true,
        sentAt: true,
        targetBarangayIds: true,
        targetHazard: true,
        targetHazards: true,
        targetLandTypes: true,
        respondBy: true,
      },
      with: {
        creator: { columns: { id: true, name: true } },
        options: {
          columns: { id: true, label: true, displayOrder: true },
          orderBy: (option, { asc }) => asc(option.displayOrder),
        },
        responses: {
          columns: {
            id: true,
            selectedOptionId: true,
            respondedAt: true,
            escalatedReportId: true,
          },
          with: {
            resident: { columns: { id: true, name: true } },
          },
        },
        deliveries: {
          columns: {
            id: true,
            channel: true,
            status: true,
            sentAt: true,
          },
          with: {
            resident: {
              columns: { id: true, name: true },
              with: {
                barangay: {
                  columns: { id: true, name: true },
                },
              },
            },
          },
        },
      },
    });
    if (!row?.sentAt) return null;

    const targetBarangayRows = row.targetBarangayIds.length
      ? await this.db
          .select({ id: barangay.id, name: barangay.name })
          .from(barangay)
          .where(inArray(barangay.id, row.targetBarangayIds))
          .orderBy(asc(barangay.name))
      : [];
    const targetBarangayNames = new Map(
      targetBarangayRows.map(({ id, name }) => [id, name]),
    );
    const deliveryCounts = emptyDeliveries();
    const deliveries = row.deliveries.map((delivery) => {
      deliveryCounts[delivery.status] += 1;
      return {
        id: delivery.id,
        resident: delivery.resident,
        barangay: delivery.resident.barangay,
        channel: delivery.channel,
        status: delivery.status,
        sentAt: delivery.sentAt,
      };
    });
    const responseCounts = new Map<string, number>();
    for (const response of row.responses) {
      responseCounts.set(
        response.selectedOptionId,
        (responseCounts.get(response.selectedOptionId) ?? 0) + 1,
      );
    }

    return {
      id: row.id,
      kind: row.kind,
      title: row.title,
      messageBody: row.messageBody,
      isPublished: row.isPublished,
      sentAt: row.sentAt,
      respondBy: row.respondBy,
      createdBy: row.creator,
      target: {
        barangays: row.targetBarangayIds.map((id) => ({
          id,
          name: targetBarangayNames.get(id) ?? null,
        })),
        hazards: [
          ...new Set([
            ...(row.targetHazard ? [row.targetHazard] : []),
            ...row.targetHazards,
          ]),
        ],
        landTypes: row.targetLandTypes,
      },
      options: row.options.map((option) => ({
        id: option.id,
        label: option.label,
        responseCount: responseCounts.get(option.id) ?? 0,
      })),
      responses: row.responses.map((response) => ({
        id: response.id,
        resident: response.resident,
        selectedOptionId: response.selectedOptionId,
        respondedAt: response.respondedAt,
        escalatedReportId: response.escalatedReportId,
      })),
      deliveries,
      deliveryCounts,
    };
  }

  /** A page of sent broadcasts, searched, filtered and sorted, with their targets and delivery counts. */
  async findBroadcastPage({
    page,
    search,
    sort,
    kind,
    hazard,
    barangay: barangayIds,
    sentSince,
  }: BroadcastPageOptions): Promise<BroadcastPage> {
    // Every condition that is set must hold; an unset one is left out.
    const where = and(
      isNotNull(broadcast.sentAt),
      kind ? inArray(broadcast.kind, kind) : undefined,
      hazard
        ? or(
            arrayOverlaps(broadcast.targetHazards, hazard),
            inArray(broadcast.targetHazard, hazard),
          )
        : undefined,
      // An empty target means the whole municipality, so it matches every barangay.
      barangayIds
        ? or(
            sql`cardinality(${broadcast.targetBarangayIds}) = 0`,
            arrayOverlaps(broadcast.targetBarangayIds, barangayIds),
          )
        : undefined,
      sentSince ? gte(broadcast.sentAt, sentSince) : undefined,
      search
        ? or(
            ilike(broadcast.title, containsPattern(search)),
            ilike(broadcast.messageBody, containsPattern(search)),
          )
        : undefined,
    );
    const [rows, [totalRow]] = await Promise.all([
      this.db.query.broadcast.findMany({
        where,
        orderBy: broadcastOrder(sort),
        offset: (page - 1) * BROADCAST_PAGE_SIZE,
        limit: BROADCAST_PAGE_SIZE,
        columns: {
          id: true,
          kind: true,
          title: true,
          messageBody: true,
          isPublished: true,
          sentAt: true,
          targetBarangayIds: true,
          targetHazard: true,
          targetHazards: true,
          targetLandTypes: true,
        },
        with: {
          creator: { columns: { id: true, name: true } },
        },
      }),
      this.db.select({ count: count() }).from(broadcast).where(where),
    ]);

    const ids = rows.map((row) => row.id);
    const deliveries = await this.countDeliveries(ids);
    const targetBarangayIds = [
      ...new Set(rows.flatMap((row) => row.targetBarangayIds)),
    ];
    const barangayRows = targetBarangayIds.length
      ? await this.db
          .select({ id: barangay.id, name: barangay.name })
          .from(barangay)
          .where(inArray(barangay.id, targetBarangayIds))
      : [];
    const barangayNames = new Map(
      barangayRows.map(({ id, name }) => [id, name]),
    );
    const items = rows.flatMap((row) =>
      row.sentAt === null
        ? []
        : [
            {
              id: row.id,
              kind: row.kind,
              title: row.title,
              messageBody: row.messageBody,
              isPublished: row.isPublished,
              sentAt: row.sentAt,
              createdBy: row.creator,
              deliveries: deliveries.get(row.id) ?? emptyDeliveries(),
              target: {
                barangays: row.targetBarangayIds.map((id) => ({
                  id,
                  name: barangayNames.get(id) ?? null,
                })),
                hazards: [
                  ...new Set([
                    ...(row.targetHazard ? [row.targetHazard] : []),
                    ...row.targetHazards,
                  ]),
                ],
                landTypes: row.targetLandTypes,
              },
            },
          ],
    );

    return {
      items,
      page,
      total: totalRow?.count ?? 0,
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
        title: true,
        messageBody: true,
        isPublished: true,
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
        title: row.title,
        messageBody: row.messageBody,
        isPublished: row.isPublished,
        sentAt: row.sentAt!,
        createdBy: row.creator,
        deliveries: deliveries.get(row.id) ?? emptyDeliveries(),
      }));
  }

  /**
   * A page of published, sent advisories for the public site. Nothing about
   * residents or deliveries leaves this query.
   */
  async findPublishedAdvisoryPage({
    page,
    barangay: barangayId,
  }: PublicAdvisoryPageQuery): Promise<PublicAdvisoryPage> {
    const where = and(
      eq(broadcast.kind, 'advisory'),
      eq(broadcast.isPublished, true),
      isNotNull(broadcast.sentAt),
      // An empty target means the whole municipality, so it matches every filter.
      barangayId
        ? or(
            sql`cardinality(${broadcast.targetBarangayIds}) = 0`,
            arrayContains(broadcast.targetBarangayIds, [barangayId]),
          )
        : undefined,
    );
    const [rows, [totalRow]] = await Promise.all([
      this.db.query.broadcast.findMany({
        where,
        orderBy: [desc(broadcast.sentAt), desc(broadcast.id)],
        offset: (page - 1) * PUBLIC_ADVISORY_PAGE_SIZE,
        limit: PUBLIC_ADVISORY_PAGE_SIZE,
        columns: {
          id: true,
          title: true,
          messageBody: true,
          sentAt: true,
          targetBarangayIds: true,
        },
      }),
      this.db.select({ count: count() }).from(broadcast).where(where),
    ]);

    const names = await this.findBarangayNames(
      rows.flatMap((row) => row.targetBarangayIds),
    );

    return {
      items: rows.flatMap((row) =>
        row.sentAt === null
          ? []
          : [
              {
                id: row.id,
                title: row.title,
                messageBody: row.messageBody,
                sentAt: row.sentAt,
                targetBarangays: row.targetBarangayIds.flatMap((id) => {
                  const name = names.get(id);
                  return name ? [{ id, name }] : [];
                }),
              },
            ],
      ),
      page,
      pageSize: PUBLIC_ADVISORY_PAGE_SIZE,
      total: totalRow?.count ?? 0,
    };
  }

  /** One published, sent advisory, or null when it is not public. */
  async findPublishedAdvisory(id: string): Promise<PublicAdvisory | null> {
    const row = await this.db.query.broadcast.findFirst({
      where: and(
        eq(broadcast.id, id),
        eq(broadcast.kind, 'advisory'),
        eq(broadcast.isPublished, true),
        isNotNull(broadcast.sentAt),
      ),
      columns: {
        id: true,
        title: true,
        messageBody: true,
        sentAt: true,
        targetBarangayIds: true,
      },
    });
    if (!row?.sentAt) return null;

    const names = await this.findBarangayNames(row.targetBarangayIds);
    return {
      id: row.id,
      title: row.title,
      messageBody: row.messageBody,
      sentAt: row.sentAt,
      targetBarangays: row.targetBarangayIds.flatMap((barangayId) => {
        const name = names.get(barangayId);
        return name ? [{ id: barangayId, name }] : [];
      }),
    };
  }

  /** Changes only the publish flag; false when no sent advisory has that ID. */
  async setAdvisoryPublished(
    id: string,
    isPublished: boolean,
  ): Promise<boolean> {
    const [row] = await this.db
      .update(broadcast)
      .set({ isPublished })
      .where(
        and(
          eq(broadcast.id, id),
          eq(broadcast.kind, 'advisory'),
          isNotNull(broadcast.sentAt),
        ),
      )
      .returning({ id: broadcast.id });
    return row !== undefined;
  }

  /** Names for the given barangay IDs, keyed by ID. */
  private async findBarangayNames(
    barangayIds: string[],
  ): Promise<Map<string, string>> {
    if (barangayIds.length === 0) return new Map();
    const rows = await this.db
      .select({ id: barangay.id, name: barangay.name })
      .from(barangay)
      .where(inArray(barangay.id, barangayIds));
    return new Map(rows.map(({ id, name }) => [id, name]));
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
