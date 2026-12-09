import { z } from 'zod';
import { geoPoint, stringToDate } from '../codecs.js';
import {
  languageSchema,
  sexSchema,
  reportStatusSchema,
  severityLevelSchema,
} from '../enums.js';
import { contactNumberSchema } from '../intake/index.js';

export const residentListItemSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  contactNumber: z.string().nullable(),
  barangay: z.string().nullable(),
  reportCount: z.number().int().nonnegative(),
  broadcastsOptIn: z.boolean(),
  languagePreference: languageSchema,
  lastMessaged: stringToDate.nullable(),
});

export const residentListSchema = z.array(residentListItemSchema);

export type ResidentListItem = z.infer<typeof residentListItemSchema>;

export const residentProfileSchema = residentListItemSchema.extend({
  age: z.number().int().nonnegative().nullable(),
  sex: sexSchema.nullable(),
  locationText: z.string().nullable(),
  barangayId: z.uuid().nullable(),
  /** The pinned home address. */
  location: geoPoint.nullable(),
});

export const residentIdParamsSchema = z.object({ id: z.uuid() });

export const residentUpdateSchema = z.object({
  name: z.string().trim().max(100).nullable(),
  contactNumber: contactNumberSchema.nullable(),
  age: z.number().int().min(0).max(120).nullable(),
  sex: sexSchema.nullable(),
  locationText: z.string().trim().max(200).nullable(),
  barangayId: z.uuid().nullable(),
  /** Follows the address and barangay, so it isn't recorded in `ResidentEdit`. */
  location: geoPoint.nullable(),
  languagePreference: languageSchema,
  broadcastsOptIn: z.boolean(),
});

export const residentEditValueSchema = z
  .union([z.string(), z.number(), z.boolean()])
  .nullable();

export const residentEditSchema = z.object({
  id: z.uuid(),
  /** Null when the resident made the change, from chat. */
  responder: z.object({ id: z.string(), name: z.string() }).nullable(),
  /** A `residentUpdateSchema` key, or `barangayId` (shown as its name); a string so old rows survive a rename. */
  field: z.string(),
  oldValue: residentEditValueSchema,
  newValue: residentEditValueSchema,
  editedAt: stringToDate,
});
/** One report a resident sent, as their profile lists it. */
export const residentReportSchema = z.object({
  id: z.uuid(),
  incidentType: z
    .object({ id: z.uuid(), code: z.string(), name: z.string() })
    .nullable(),
  /** The message the report came from, if it came from chat. */
  firstMessage: z.string().nullable(),
  barangay: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  status: reportStatusSchema,
  /** Null until a responder or the classifier rates it. */
  severity: severityLevelSchema.nullable(),
  createdAt: stringToDate,
});
export const residentReportListSchema = z.array(residentReportSchema);
export type ResidentReport = z.infer<typeof residentReportSchema>;

export type ResidentEdit = z.output<typeof residentEditSchema>;
export type ResidentUpdate = z.infer<typeof residentUpdateSchema>;
export type ResidentProfile = z.infer<typeof residentProfileSchema>;
