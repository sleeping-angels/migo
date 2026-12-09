import { relations } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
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
    /** When the office and its operations center are open. */
    hours: text('hours').notNull(),
    /** The office's own landline, separate from partner-agency hotlines. */
    phone: text('phone').notNull(),
    /** The Facebook page residents can message. */
    facebook: text('facebook').notNull(),
    /** Who works at the office, by role; there is no public directory yet. */
    staff: text('staff').notNull(),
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
