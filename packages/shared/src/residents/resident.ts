import { z } from 'zod';
import { stringToDate } from '../codecs.js';
import { languageSchema, sexSchema } from '../enums.js';
import { contactNumberSchema } from '../index.js';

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
});

export const residentIdParamsSchema = z.object({ id: z.uuid() });

export const residentUpdateSchema = z.object({
  name: z.string().trim().max(100).nullable(),
  contactNumber: contactNumberSchema.nullable(),
  age: z.number().int().min(0).max(120).nullable(),
  sex: sexSchema.nullable(),
  locationText: z.string().trim().max(200).nullable(),
  languagePreference: languageSchema,
  broadcastsOptIn: z.boolean(),
});

export const residentEditValueSchema = z
  .union([z.string(), z.number(), z.boolean()])
  .nullable();

/** One changed field of a resident's profile, with who changed it and when. */
export const residentEditSchema = z.object({
  id: z.uuid(),
  responder: z.object({ id: z.string(), name: z.string() }),
  /** A `residentUpdateSchema` key; a string so old rows survive a rename. */
  field: z.string(),
  oldValue: residentEditValueSchema,
  newValue: residentEditValueSchema,
  editedAt: stringToDate,
});

export type ResidentEdit = z.output<typeof residentEditSchema>;
export type ResidentUpdate = z.infer<typeof residentUpdateSchema>;
export type ResidentProfile = z.infer<typeof residentProfileSchema>;
