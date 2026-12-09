import { Inject, Injectable } from '@nestjs/common';
import type {
  FaqEntry,
  Hotline,
  KnowledgeEntry,
  KnowledgeEntryCreate,
  KnowledgeEntryUpdate,
  OfficeInfo,
  OfficeInfoUpdate,
} from '@repo/shared';
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DB } from '../database/database.module.js';
import {
  agency,
  knowledgeEntry,
  OFFICE_INFO_ID,
  officeInfo,
} from '../database/schema/index.js';

/** The fields every admin or public read of an entry needs. */
const entryColumns = {
  id: knowledgeEntry.id,
  title: knowledgeEntry.title,
  body: knowledgeEntry.body,
  language: knowledgeEntry.language,
};

/** The office fields `/info` and chat answers use. */
const officeColumns = {
  name: officeInfo.name,
  address: officeInfo.address,
  location: officeInfo.location,
  hours: officeInfo.hours,
  phones: officeInfo.phones,
  facebook: officeInfo.facebook,
  staff: officeInfo.staff,
};

@Injectable()
export class InfoRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Public, active agencies with a number, by name. */
  async findHotlines(): Promise<Hotline[]> {
    const rows = await this.db
      .select({ name: agency.name, contactNumber: agency.contactNumber })
      .from(agency)
      .where(
        and(
          eq(agency.isPublic, true),
          eq(agency.isActive, true),
          isNotNull(agency.contactNumber),
        ),
      )
      .orderBy(agency.name);
    return rows.map((row) => ({ ...row, contactNumber: row.contactNumber! }));
  }

  /** The one office-info row, or null when the migration hasn't run. */
  async findOfficeInfo(): Promise<OfficeInfo | null> {
    const [row] = await this.db
      .select(officeColumns)
      .from(officeInfo)
      .where(eq(officeInfo.id, OFFICE_INFO_ID));
    return row ?? null;
  }

  /** Active entries `/faq` lists and chat answers from, by title for stable ties. */
  async findActiveKnowledgeEntries(): Promise<FaqEntry[]> {
    return this.db
      .select(entryColumns)
      .from(knowledgeEntry)
      .where(eq(knowledgeEntry.isActive, true))
      .orderBy(asc(knowledgeEntry.title));
  }

  /** Every entry, retired ones included, by title. */
  findKnowledgeEntries(): Promise<KnowledgeEntry[]> {
    return this.db
      .select({
        ...entryColumns,
        isActive: knowledgeEntry.isActive,
        updatedAt: knowledgeEntry.updatedAt,
      })
      .from(knowledgeEntry)
      .orderBy(asc(knowledgeEntry.title));
  }

  /** Adds an active entry and records its editor. */
  async insertKnowledgeEntry(
    values: KnowledgeEntryCreate & { updatedBy: string },
  ): Promise<KnowledgeEntry> {
    const [row] = await this.db
      .insert(knowledgeEntry)
      .values(values)
      .returning();
    return row!;
  }

  /** Updates one entry; null when no entry has that ID. */
  async updateKnowledgeEntry(
    id: string,
    changes: KnowledgeEntryUpdate,
    updatedBy: string,
  ): Promise<KnowledgeEntry | null> {
    const [row] = await this.db
      .update(knowledgeEntry)
      .set({ ...changes, updatedBy })
      .where(eq(knowledgeEntry.id, id))
      .returning();
    return row ?? null;
  }

  /** Replaces the one office-info row, recording the admin who saved it. */
  async saveOfficeInfo(
    values: OfficeInfoUpdate,
    updatedBy: string,
  ): Promise<OfficeInfo> {
    const [row] = await this.db
      .insert(officeInfo)
      .values({ id: OFFICE_INFO_ID, ...values, updatedBy })
      .onConflictDoUpdate({
        target: officeInfo.id,
        set: { ...values, updatedBy, updatedAt: new Date() },
      })
      .returning(officeColumns);
    return row!;
  }
}
