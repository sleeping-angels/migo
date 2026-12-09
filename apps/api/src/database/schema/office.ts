import type { OfficeHours, StaffMember } from '@repo/shared';
import { relations } from 'drizzle-orm';
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { user } from './auth.js';
import { geometryPoint } from './columns.js';

/**
 * The fixed ID of the single office-info row. A migration seeds it, and an
 * admin's first save upserts it, so reads never depend on ordering.
 */
export const OFFICE_INFO_ID = '00000000-0000-4000-8000-000000000001';

/**
 * MDRRMO's public office details, shown on `/info` and used by chat answers.
 * One row, seeded by migration and edited by admins (`updatedBy` is null until
 * the first edit).
 */
export const officeInfo = pgTable(
  'office_info',
  {
    id: uuid('id').primaryKey().default(OFFICE_INFO_ID),
    name: text('name').notNull(),
    address: text('address').notNull(),
    /** Where the office is, pinned on `/info` and the responders' map. */
    location: geometryPoint('location').notNull(),
    /**
     * When the office is open: `{ alwaysOpen, schedule: [{ day, opens, closes }],
     * note }`, with times as "HH:MM" in Philippine time.
     */
    hours: jsonb('hours').$type<OfficeHours>().notNull(),
    /**
     * The office's own numbers, formatted as `formatPhPhone` writes them and
     * separate from partner-agency hotlines. The first is the one the
     * emergency line names.
     */
    phones: text('phones').array().notNull(),
    /** The Facebook page or Messenger link residents can message; null when none. */
    facebook: text('facebook'),
    /** Who works at the office, as `[{ role, name }]` in display order; `name` may be null. */
    staff: jsonb('staff').$type<StaffMember[]>().notNull(),
    updatedBy: text('updated_by').references(() => user.id, {
      onDelete: 'restrict',
    }),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index('office_info_updated_by_idx').on(table.updatedBy)],
);

export const officeInfoRelations = relations(officeInfo, ({ one }) => ({
  editor: one(user, {
    fields: [officeInfo.updatedBy],
    references: [user.id],
  }),
}));
