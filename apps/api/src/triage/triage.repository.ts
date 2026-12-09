import { Inject, Injectable } from '@nestjs/common';
import {
  messageAttachmentsSchema,
  OPEN_REPORT_MINUTES,
  parseConfidenceSchema,
  parseReportSort,
  type ReportDetail,
  type ReportEdit,
  type ReportFeedItem,
  type ReportSort,
  type ReportStatus,
  type SeverityLevel,
} from '@repo/shared';
import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DB } from '../database/database.module.js';
import { containsPattern } from '../database/search.js';
import {
  barangay,
  incidentType,
  message,
  report,
  reportEdit,
  victim,
} from '../database/schema/index.js';
import type { Executor } from '../database/transaction.js';

// Services pass transactions through without importing the database layer.
export type { Executor };

/**
 * Report columns the feed and the detail both hide: internal links and the
 * tracking token. Relations below replace the IDs.
 */
const reportColumns = {
  trackingToken: false,
  residentId: false,
  createdBy: false,
  reviewedBy: false,
  duplicateOfId: false,
  incidentTypeId: false,
  barangayId: false,
} as const;

/** Relations the feed and the detail both show. */
const reportRelations = {
  incidentType: { columns: { id: true, code: true, name: true } },
  barangay: { columns: { id: true, name: true } },
  creator: { columns: { id: true, name: true } },
} as const;

/** jsonb is unchecked; a value of the wrong shape becomes null instead of a 500. */
function checkConfidence(value: unknown) {
  return parseConfidenceSchema.safeParse(value).data ?? null;
}

function checkAttachments(value: unknown) {
  return messageAttachmentsSchema.safeParse(value).data ?? null;
}

/** Victim columns a responder sees and corrects. */
const victimColumns = {
  id: true,
  sex: true,
  ageMin: true,
  ageMax: true,
  medicalCondition: true,
} as const;

/** The report fields a correction may change, plus the status and when it last changed. */
export type EditableReport = Pick<
  typeof report.$inferSelect,
  | 'status'
  | 'updatedAt'
  | 'isProxy'
  | 'incidentTypeId'
  | 'severity'
  | 'severityEstimated'
  | 'barangayId'
  | 'locationText'
  | 'location'
  | 'incidentAt'
  | 'anyoneHurt'
>;

/** A victim's fields, as a correction sets them. */
export type VictimFields = Pick<
  typeof victim.$inferInsert,
  'sex' | 'ageMin' | 'ageMax' | 'medicalCondition'
>;

/** A victim as the detail and the history show it. */
export type VictimRow = VictimFields & { id: string };

/** One `report_edit` row to insert. */
export interface NewReportEdit {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

/** What the feed is narrowed and ordered by. */
export interface FeedOptions {
  /** Text the type, first message, barangay, location or resident name must contain. */
  search: string;
  /** Sort keys by priority. */
  sort: ReportSort[];
  /** Incident type codes; a report passes with any of them, as with the lists below. */
  types?: string[];
  severities?: SeverityLevel[];
  statuses?: ReportStatus[];
  /** Barangay names. */
  barangays?: string[];
  /** Keeps reports received at or after this. */
  receivedSince?: Date;
}

/** One page of it. */
export interface FeedPageOptions extends FeedOptions {
  page: number;
  pageSize: number;
}

/**
 * The report's incident type name, for searching and sorting by it. Other
 * tables are named in plain SQL here and in the search below: a relational
 * query rewrites every column object to the root table, so
 * `incidentType.name` would come out as `report.name`.
 */
const typeName = sql`(select t.name from incident_type t where t.id = ${report.incidentTypeId})`;

/**
 * The 5-minute window a report was received in, so reports that arrive close
 * together still order by the later sort keys (severity first by default).
 */
const receivedWindow = sql`floor(extract(epoch from ${report.createdAt}) / 300)`;

/**
 * The feed's order, key by key. Received sorts by 5-minute window, so later
 * keys order the reports within each window. Reports without a sorted field go last, and ties go by
 * time received: in the received key's direction, or newest first without one.
 */
function feedOrder(keys: ReportSort[]): SQL[] {
  const order = keys.map((key) => {
    const { field, dir } = parseReportSort(key);
    const way = dir === 'asc' ? sql`asc` : sql`desc`;
    // The enum's order is low to critical, so it sorts by urgency.
    if (field === 'severity') return sql`${report.severity} ${way} nulls last`;
    if (field === 'type') return sql`${typeName} ${way} nulls last`;
    return sql`${receivedWindow} ${way}`;
  });
  const received = keys
    .map(parseReportSort)
    .find((k) => k.field === 'received');
  const ties =
    received?.dir === 'asc'
      ? [asc(report.createdAt), asc(report.id)]
      : [desc(report.createdAt), desc(report.id)];
  return [...order, ...ties];
}

@Injectable()
export class TriageRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Every report that matches, in the asked order; the board shows them all at once. */
  findFeedMatching(options: FeedOptions): Promise<ReportFeedItem[]> {
    return this.findFeedItems(this.feedWhere(options), {
      orderBy: feedOrder(options.sort),
    });
  }

  /**
   * One page of the feed and how many reports match in all. Searching,
   * filtering and sorting run in the database, so the page is cut from the
   * whole set and not from what one response happened to hold.
   */
  async findFeedPage(
    options: FeedPageOptions,
  ): Promise<{ items: ReportFeedItem[]; total: number }> {
    const { page, pageSize, sort } = options;
    const where = this.feedWhere(options);
    const [items, [row]] = await Promise.all([
      this.findFeedItems(where, {
        orderBy: feedOrder(sort),
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
      this.db.select({ count: count() }).from(report).where(where),
    ]);
    return { items, total: row?.count ?? 0 };
  }

  /** The feed's search and filters as one condition. */
  private feedWhere(options: FeedOptions) {
    const { search, types, severities, statuses, barangays, receivedSince } =
      options;
    const pattern = containsPattern(search);

    // Every condition that is set must hold; an unset one is left out.
    return and(
      types
        ? inArray(
            report.incidentTypeId,
            this.db
              .select({ id: incidentType.id })
              .from(incidentType)
              .where(inArray(incidentType.code, types)),
          )
        : undefined,
      severities ? inArray(report.severity, severities) : undefined,
      statuses ? inArray(report.status, statuses) : undefined,
      barangays
        ? inArray(
            report.barangayId,
            this.db
              .select({ id: barangay.id })
              .from(barangay)
              .where(inArray(barangay.name, barangays)),
          )
        : undefined,
      receivedSince ? gte(report.createdAt, receivedSince) : undefined,
      // The same fields the feed card shows: any one containing the text passes.
      search
        ? or(
            ilike(report.locationText, pattern),
            sql`${typeName} ilike ${pattern}`,
            sql`exists (select 1 from barangay b where b.id = ${report.barangayId} and b.name ilike ${pattern})`,
            sql`exists (select 1 from resident r where r.id = ${report.residentId} and r.name ilike ${pattern})`,
            sql`(select m.body from message m where m.report_id = ${report.id} order by m.created_at limit 1) ilike ${pattern}`,
          )
        : undefined,
    );
  }

  /** Reports in the given statuses as the feed shows them, newest first. */
  findFeedByStatus(statuses: ReportStatus[]): Promise<ReportFeedItem[]> {
    return this.findFeedItems(inArray(report.status, statuses));
  }

  /** The IDs of a resident's pending reports. */
  async findPendingReportIds(residentId: string): Promise<string[]> {
    const rows = await this.db
      .select({ id: report.id })
      .from(report)
      .where(
        and(eq(report.residentId, residentId), eq(report.status, 'pending')),
      );
    return rows.map((row) => row.id);
  }

  /** One report as the feed shows it, or null. */
  async findFeedItem(id: string): Promise<ReportFeedItem | null> {
    const [item] = await this.findFeedItems(eq(report.id, id));
    return item ?? null;
  }

  /** One report with everything a responder reviews, or null if none. */
  async findDetail(id: string): Promise<ReportDetail | null> {
    const row = await this.db.query.report.findFirst({
      where: (r, { eq }) => eq(r.id, id),
      // Same projection as the feed, plus the contact number, victims and messages.
      columns: reportColumns,
      with: {
        ...reportRelations,
        resident: { columns: { id: true, name: true, contactNumber: true } },
        // Ordered by ID so the list doesn't reshuffle between loads; removed victims stay hidden.
        victims: {
          columns: victimColumns,
          where: (v) => isNull(v.removedAt),
          orderBy: (v, { asc }) => asc(v.id),
        },
        edits: {
          columns: {
            id: true,
            field: true,
            oldValue: true,
            newValue: true,
            editedAt: true,
          },
          with: { responder: { columns: { id: true, name: true } } },
          orderBy: (e, { desc }) => desc(e.editedAt),
        },
        // senderId tells a responder's reply from the bot's; attachments flag location shares.
        messages: {
          columns: {
            id: true,
            direction: true,
            senderId: true,
            body: true,
            attachments: true,
            createdAt: true,
          },
          orderBy: (m, { asc }) => asc(m.createdAt),
        },
      },
    });
    if (!row) return null;

    return {
      ...row,
      parseConfidence: checkConfidence(row.parseConfidence),
      messages: row.messages.map((m) => ({
        ...m,
        attachments: checkAttachments(m.attachments),
      })),
      edits: await this.withNames(row.edits),
      cancelledByResident: row.edits.some(
        (e) => e.field === 'status' && !e.responder,
      ),
      intakeOpen: await this.isIntakeOpen(id),
      locationOutsideMiagao: await this.isOutsideMiagao(id),
    };
  }

  /** Whether the report's point lies inside no barangay's boundary; false without a point. */
  private async isOutsideMiagao(id: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: report.id })
      .from(report)
      .where(
        and(
          eq(report.id, id),
          isNotNull(report.location),
          // The same check as geo's findBarangayContaining.
          sql`not exists (select 1 from ${barangay} where ST_Covers(${barangay.boundary}, ${report.location}))`,
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  /** Stored edits keep IDs; the history shows incident type and barangay names instead. */
  private async withNames(
    edits: (Omit<ReportEdit, 'oldValue' | 'newValue'> & {
      oldValue: unknown;
      newValue: unknown;
    })[],
  ): Promise<ReportEdit[]> {
    const idsOf = (field: string) =>
      edits
        .filter((e) => e.field === field)
        .flatMap((e) => [e.oldValue, e.newValue])
        .filter((v): v is string => typeof v === 'string');
    const typeIds = idsOf('incidentTypeId');
    const barangayIds = idsOf('barangayId');
    const [types, barangays] = await Promise.all([
      typeIds.length
        ? this.db
            .select({ id: incidentType.id, name: incidentType.name })
            .from(incidentType)
            .where(inArray(incidentType.id, typeIds))
        : [],
      barangayIds.length
        ? this.db
            .select({ id: barangay.id, name: barangay.name })
            .from(barangay)
            .where(inArray(barangay.id, barangayIds))
        : [],
    ]);
    const names: Record<string, Map<string, string>> = {
      incidentTypeId: new Map(types.map((t) => [t.id, t.name])),
      barangayId: new Map(barangays.map((b) => [b.id, b.name])),
    };
    // jsonb is unchecked, so a value that isn't JSON-shaped becomes null.
    const display = (field: string, value: unknown) =>
      typeof value === 'string'
        ? (names[field]?.get(value) ?? value)
        : ((value ?? null) as ReportEdit['oldValue']);
    return edits.map((e) => ({
      ...e,
      oldValue: display(e.field, e.oldValue),
      newValue: display(e.field, e.newValue),
    }));
  }

  /**
   * Whether intake is still filling the report in: it's pending and the
   * resident messaged about it within the open window, as intake decides.
   */
  async isIntakeOpen(id: string, tx: Executor = this.db): Promise<boolean> {
    const [row] = await tx
      .select({ id: message.id })
      .from(message)
      .innerJoin(report, eq(report.id, message.reportId))
      .where(
        and(
          eq(message.reportId, id),
          eq(message.direction, 'inbound'),
          eq(report.status, 'pending'),
          gt(
            message.createdAt,
            sql`now() - make_interval(mins => ${OPEN_REPORT_MINUTES})`,
          ),
        ),
      )
      .limit(1);
    return Boolean(row);
  }

  transaction<T>(fn: (tx: Executor) => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  /**
   * The report's editable fields, with its row locked (`FOR UPDATE`) until
   * `tx` ends, so a second edit waits and then reads this one's result.
   */
  async lockForEdit(id: string, tx: Executor): Promise<EditableReport | null> {
    const [row] = await tx
      .select({
        status: report.status,
        updatedAt: report.updatedAt,
        isProxy: report.isProxy,
        incidentTypeId: report.incidentTypeId,
        severity: report.severity,
        severityEstimated: report.severityEstimated,
        barangayId: report.barangayId,
        locationText: report.locationText,
        location: report.location,
        incidentAt: report.incidentAt,
        anyoneHurt: report.anyoneHurt,
      })
      .from(report)
      .where(eq(report.id, id))
      .for('update');
    return row ?? null;
  }

  /** Whether an incident type exists and isn't retired. */
  async isActiveIncidentType(id: string, tx: Executor): Promise<boolean> {
    const [row] = await tx
      .select({ id: incidentType.id })
      .from(incidentType)
      .where(and(eq(incidentType.id, id), eq(incidentType.isActive, true)));
    return Boolean(row);
  }

  async barangayExists(id: string, tx: Executor): Promise<boolean> {
    const [row] = await tx
      .select({ id: barangay.id })
      .from(barangay)
      .where(eq(barangay.id, id));
    return Boolean(row);
  }

  /** Sets report fields; `updated_at` moves even when only victims changed. */
  async updateReport(
    id: string,
    fields: Partial<typeof report.$inferInsert>,
    tx: Executor,
  ) {
    await tx
      .update(report)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(report.id, id));
  }

  /** The report's victims that aren't removed. */
  findActiveVictims(reportId: string, tx: Executor): Promise<VictimRow[]> {
    return tx
      .select({
        id: victim.id,
        sex: victim.sex,
        ageMin: victim.ageMin,
        ageMax: victim.ageMax,
        medicalCondition: victim.medicalCondition,
      })
      .from(victim)
      .where(and(eq(victim.reportId, reportId), isNull(victim.removedAt)));
  }

  /** Adds a victim; resolves to its ID. */
  async insertVictim(reportId: string, fields: VictimFields, tx: Executor) {
    const [row] = await tx
      .insert(victim)
      .values({ ...fields, reportId })
      .returning({ id: victim.id });
    return row!.id;
  }

  async updateVictim(id: string, fields: VictimFields, tx: Executor) {
    await tx.update(victim).set(fields).where(eq(victim.id, id));
  }

  /** Retires a victim; records are never deleted. */
  async removeVictim(id: string, tx: Executor) {
    await tx
      .update(victim)
      .set({ removedAt: new Date() })
      .where(eq(victim.id, id));
  }

  /** Records corrections and status changes in the audit trail; a null responder is the resident. */
  async insertEdits(
    reportId: string,
    responderId: string | null,
    edits: NewReportEdit[],
    tx: Executor,
  ) {
    if (!edits.length) return;
    await tx
      .insert(reportEdit)
      .values(edits.map((e) => ({ ...e, reportId, responderId })));
  }

  /**
   * The report's latest edit, and whether it's younger than `seconds` by the
   * database's clock, the same clock that stamped it. A `severityEstimated`
   * edit only ever rides along with a status edit, so it's skipped;
   * `confirmedSeverity` says whether one came with this edit.
   */
  async findLatestEdit(
    reportId: string,
    seconds: number,
    tx: Executor,
  ): Promise<{
    field: string;
    responderId: string | null;
    oldValue: unknown;
    newValue: unknown;
    recent: boolean;
    confirmedSeverity: boolean;
  } | null> {
    const [row] = await tx
      .select({
        field: reportEdit.field,
        responderId: reportEdit.responderId,
        oldValue: reportEdit.oldValue,
        newValue: reportEdit.newValue,
        recent: sql<boolean>`${reportEdit.editedAt} > now() - make_interval(secs => ${seconds})`,
        // Written in the same transaction, so it shares the edit's timestamp.
        confirmedSeverity: sql<boolean>`exists (
          select 1 from ${reportEdit} as c
          where c.report_id = ${reportEdit.reportId}
            and c.field = 'severityEstimated'
            and c.edited_at = ${reportEdit.editedAt}
        )`,
      })
      .from(reportEdit)
      .where(
        and(
          eq(reportEdit.reportId, reportId),
          ne(reportEdit.field, 'severityEstimated'),
        ),
      )
      .orderBy(desc(reportEdit.editedAt))
      .limit(1);
    return row ?? null;
  }

  /** Report counts per status and severity, for reports in the given statuses. */
  countByStatusAndSeverity(statuses: ReportStatus[]): Promise<
    {
      status: ReportStatus;
      severity: SeverityLevel | null;
      count: number;
    }[]
  > {
    return this.db
      .select({
        status: report.status,
        severity: report.severity,
        count: count(),
      })
      .from(report)
      .where(inArray(report.status, statuses))
      .groupBy(report.status, report.severity);
  }

  /** How many reports were created at or after `since`. */
  async countCreatedSince(since: Date): Promise<number> {
    const [row] = await this.db
      .select({ count: count() })
      .from(report)
      .where(gte(report.createdAt, since));
    return row?.count ?? 0;
  }

  /**
   * Every status change of the reports with one at or after `since`, oldest
   * first, with when each report came in.
   */
  findStatusChanges(since: Date): Promise<
    {
      reportId: string;
      reportCreatedAt: Date;
      status: string;
      changedAt: Date;
    }[]
  > {
    const changed = this.db
      .select({ id: reportEdit.reportId })
      .from(reportEdit)
      .where(
        and(eq(reportEdit.field, 'status'), gte(reportEdit.editedAt, since)),
      );
    return this.db
      .select({
        reportId: reportEdit.reportId,
        reportCreatedAt: report.createdAt,
        // new_value is jsonb; #>> '{}' unwraps the JSON string.
        status: sql<string>`${reportEdit.newValue} #>> '{}'`,
        changedAt: reportEdit.editedAt,
      })
      .from(reportEdit)
      .innerJoin(report, eq(report.id, reportEdit.reportId))
      .where(
        and(
          eq(reportEdit.field, 'status'),
          inArray(reportEdit.reportId, changed),
        ),
      )
      .orderBy(reportEdit.editedAt);
  }

  /** Reports created at or after `since`, except invalid ones, for the trend charts. */
  async findForTrends(since: Date): Promise<
    {
      createdAt: Date;
      severity: SeverityLevel | null;
      incidentType: { code: string; name: string } | null;
      barangay: string | null;
    }[]
  > {
    const rows = await this.db
      .select({
        createdAt: report.createdAt,
        severity: report.severity,
        typeCode: incidentType.code,
        typeName: incidentType.name,
        barangay: barangay.name,
      })
      .from(report)
      .leftJoin(incidentType, eq(incidentType.id, report.incidentTypeId))
      .leftJoin(barangay, eq(barangay.id, report.barangayId))
      .where(and(gte(report.createdAt, since), ne(report.status, 'invalid')));
    return rows.map(({ typeCode, typeName, ...row }) => ({
      ...row,
      incidentType:
        typeCode && typeName ? { code: typeCode, name: typeName } : null,
    }));
  }

  private async findFeedItems(
    where?: SQL,
    slice?: { orderBy: SQL[]; limit?: number; offset?: number },
  ): Promise<ReportFeedItem[]> {
    const rows = await this.db.query.report.findMany({
      where,
      orderBy: slice?.orderBy ?? ((r, { desc }) => desc(r.createdAt)),
      limit: slice?.limit,
      offset: slice?.offset,
      columns: reportColumns,
      with: {
        ...reportRelations,
        resident: { columns: { id: true, name: true } },
        victims: { columns: { id: true }, where: (v) => isNull(v.removedAt) },
        // The card shows the message the report came from.
        messages: {
          columns: { body: true },
          orderBy: (m, { asc }) => asc(m.createdAt),
          limit: 1,
        },
        // A resident's cancel is the only status edit without a responder.
        edits: {
          columns: { id: true },
          where: (e) => and(eq(e.field, 'status'), isNull(e.responderId)),
          limit: 1,
        },
      },
    });
    return rows.map(
      ({ victims, messages, edits, parseConfidence, ...row }) => ({
        ...row,
        parseConfidence: checkConfidence(parseConfidence),
        victimCount: victims.length,
        firstMessage: messages[0]?.body ?? null,
        cancelledByResident: edits.length > 0,
      }),
    );
  }
}
