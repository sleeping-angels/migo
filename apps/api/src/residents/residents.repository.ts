import { Inject, Injectable } from '@nestjs/common';
import {
  residentEditValueSchema,
  type ResidentUpdate,
  residentUpdateSchema,
} from '@repo/shared';
import {
  and,
  asc,
  countDistinct,
  desc,
  eq,
  inArray,
  isNull,
  max,
} from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DB } from '../database/database.module.js';
import type { Executor } from '../database/transaction.js';
import {
  barangay,
  report,
  resident,
  residentChannel,
  residentEdit,
  user,
} from '../database/schema/index.js';
import { changedFields, locationChanged } from './resident-edits.js';

/** Columns the directory and the profile share, so they don't drift. */
const listColumns = {
  id: resident.id,
  name: resident.name,
  contactNumber: resident.contactNumber,
  barangay: barangay.name,
  reportCount: countDistinct(report.id),
  broadcastsOptIn: resident.broadcastsOptIn,
  languagePreference: resident.languagePreference,
  lastMessaged: max(residentChannel.lastInboundAt),
};

/** Details residents give in chat, saved and reused on their next reports. */
const detailColumns = {
  name: resident.name,
  contactNumber: resident.contactNumber,
  age: resident.age,
  sex: resident.sex,
  locationText: resident.locationText,
  barangayId: resident.barangayId,
  /** The geocoded home address, inside the barangay. */
  location: resident.location,
};

export type ResidentDetails = Pick<
  typeof resident.$inferSelect,
  keyof typeof detailColumns
>;

/** A new resident's details, and when they saw the privacy notice. */
export type NewResident = Partial<
  ResidentDetails & Pick<typeof resident.$inferSelect, 'privacyNoticeAt'>
>;

const editableFields = new Set<string>(residentUpdateSchema.keyof().options);

/** jsonb is unchecked; a value of the wrong shape becomes null instead of a 500. */
function checkValue(value: unknown) {
  return residentEditValueSchema.safeParse(value).data ?? null;
}

@Injectable()
export class ResidentsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Every resident with their directory columns, by name. */
  findAll() {
    return this.db
      .select(listColumns)
      .from(resident)
      .leftJoin(barangay, eq(resident.barangayId, barangay.id))
      .leftJoin(report, eq(report.residentId, resident.id))
      .leftJoin(residentChannel, eq(residentChannel.residentId, resident.id))
      .groupBy(resident.id, barangay.name)
      .orderBy(asc(resident.name));
  }

  /** One resident's profile columns, or null. */
  async findProfile(id: string) {
    const [row] = await this.db
      .select({
        ...listColumns,
        age: resident.age,
        sex: resident.sex,
        locationText: resident.locationText,
        barangayId: resident.barangayId,
        location: resident.location,
      })
      .from(resident)
      .leftJoin(barangay, eq(resident.barangayId, barangay.id))
      .leftJoin(report, eq(report.residentId, resident.id))
      .leftJoin(residentChannel, eq(residentChannel.residentId, resident.id))
      .where(eq(resident.id, id))
      .groupBy(resident.id, barangay.name);
    return row ?? null;
  }
  /**
   * Saves the values and records each changed field, in one transaction. The row
   * lock makes two simultaneous edits record their old values correctly.
   * Null when no resident has the ID.
   */
  async update(id: string, values: ResidentUpdate, responderId: string) {
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          name: resident.name,
          contactNumber: resident.contactNumber,
          age: resident.age,
          sex: resident.sex,
          locationText: resident.locationText,
          barangayId: resident.barangayId,
          location: resident.location,
          languagePreference: resident.languagePreference,
          broadcastsOptIn: resident.broadcastsOptIn,
        })
        .from(resident)
        .where(eq(resident.id, id))
        .for('update');
      if (!current) return null;

      const changed = changedFields(current, values);
      if (
        changed.length ||
        locationChanged(current.location, values.location)
      ) {
        await tx.update(resident).set(values).where(eq(resident.id, id));
      }
      if (changed.length) {
        await tx.insert(residentEdit).values(
          changed.map((field) => ({
            residentId: id,
            responderId,
            field,
            oldValue: current[field],
            newValue: values[field],
          })),
        );
      }
      return { id };
    });
  }

  /** A resident's details, or null. */
  async findDetails(id: string) {
    const [row] = await this.db
      .select(detailColumns)
      .from(resident)
      .where(eq(resident.id, id));
    return row ?? null;
  }

  /** A new resident with `details`; returns their ID. */
  async insert(details: NewResident, tx: Executor = this.db) {
    const [created] = await tx
      .insert(resident)
      .values(details)
      .returning({ id: resident.id });
    return created!.id;
  }

  /**
   * Saves the details a resident gave; fields left out keep their value.
   * Each changed field a responder can also edit gets a `ResidentEdit` row
   * with no responder, in the same transaction. Null when no resident has the ID.
   */
  async saveDetails(id: string, details: Partial<ResidentDetails>) {
    return this.db.transaction(async (tx) => {
      const [current] = await tx
        .select(detailColumns)
        .from(resident)
        .where(eq(resident.id, id))
        .for('update');
      if (!current) return null;

      const changed = (
        Object.keys(details) as (keyof ResidentDetails)[]
      ).filter(
        (field) =>
          details[field] !== undefined && details[field] !== current[field],
      );
      if (!changed.length) return { id };
      await tx.update(resident).set(details).where(eq(resident.id, id));
      // The barangay is logged too, since advisories go by it; the point
      // only follows the address and barangay.
      const logged = changed.filter(
        (field) => editableFields.has(field) || field === 'barangayId',
      );
      if (logged.length) {
        await tx.insert(residentEdit).values(
          logged.map((field) => ({
            residentId: id,
            responderId: null,
            field,
            oldValue: current[field],
            newValue: details[field],
          })),
        );
      }
      return { id };
    });
  }

  /**
   * Records that the privacy notice is being shown now, unless it already was.
   * True when this call recorded it, so concurrent messages show it once.
   */
  async claimPrivacyNotice(id: string) {
    const rows = await this.db
      .update(resident)
      .set({ privacyNoticeAt: new Date() })
      .where(and(eq(resident.id, id), isNull(resident.privacyNoticeAt)))
      .returning({ id: resident.id });
    return rows.length > 0;
  }

  /** Clears the notice's time, for a notice that failed to send. */
  async clearPrivacyNotice(id: string) {
    await this.db
      .update(resident)
      .set({ privacyNoticeAt: null })
      .where(eq(resident.id, id));
  }

  /** A resident's edits, newest first, with the responder's name; null when the resident made it. */
  async findEdits(id: string) {
    const rows = await this.db
      .select({
        id: residentEdit.id,
        responder: { id: user.id, name: user.name },
        field: residentEdit.field,
        oldValue: residentEdit.oldValue,
        newValue: residentEdit.newValue,
        editedAt: residentEdit.editedAt,
      })
      .from(residentEdit)
      .leftJoin(user, eq(user.id, residentEdit.responderId))
      .where(eq(residentEdit.residentId, id))
      .orderBy(desc(residentEdit.editedAt));
    // Stored barangay edits keep IDs; the history shows names instead.
    const barangayIds = rows
      .filter((row) => row.field === 'barangayId')
      .flatMap((row) => [row.oldValue, row.newValue])
      .filter((value): value is string => typeof value === 'string');
    const names = new Map(
      barangayIds.length
        ? (
            await this.db
              .select({ id: barangay.id, name: barangay.name })
              .from(barangay)
              .where(inArray(barangay.id, barangayIds))
          ).map((b) => [b.id, b.name])
        : [],
    );
    const display = (field: string, value: unknown) => {
      const checked = checkValue(value);
      return field === 'barangayId' && typeof checked === 'string'
        ? (names.get(checked) ?? checked)
        : checked;
    };
    return rows.map((row) => ({
      ...row,
      oldValue: display(row.field, row.oldValue),
      newValue: display(row.field, row.newValue),
    }));
  }
  async findReports(residentId: string) {
    const rows = await this.db.query.report.findMany({
      where: eq(report.residentId, residentId),
      orderBy: desc(report.createdAt),
      columns: { id: true, status: true, severity: true, createdAt: true },
      with: {
        incidentType: { columns: { id: true, code: true, name: true } },
        barangay: { columns: { id: true, name: true } },
        messages: {
          columns: { body: true },
          orderBy: (m, { asc }) => asc(m.createdAt),
          limit: 1,
        },
      },
    });
    return rows.map(({ messages, ...row }) => ({
      ...row,
      firstMessage: messages[0]?.body ?? null,
    }));
  }
}
