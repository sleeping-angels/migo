import {
  anyoneHurtSchema,
  barangayLandTypeSchema,
  broadcastKindSchema,
  deliveryStatusSchema,
  directionSchema,
  hazardTypeSchema,
  languageSchema,
  reportStatusSchema,
  severityLevelSchema,
  sexSchema,
  sourceChannelSchema,
} from '@repo/shared';
import { pgEnum } from 'drizzle-orm/pg-core';

/** Zod 4 types `options` as an array; pgEnum needs a non-empty tuple. */
const values = <T extends string>(schema: { options: T[] }) =>
  schema.options as [T, ...T[]];

export const hazardType = pgEnum('hazard_type', values(hazardTypeSchema));
export const barangayLandType = pgEnum(
  'barangay_land_type',
  values(barangayLandTypeSchema),
);
export const sex = pgEnum('sex', values(sexSchema));
export const language = pgEnum('language', values(languageSchema));
export const sourceChannel = pgEnum(
  'source_channel',
  values(sourceChannelSchema),
);
export const reportStatus = pgEnum('report_status', values(reportStatusSchema));
export const severityLevel = pgEnum(
  'severity_level',
  values(severityLevelSchema),
);
export const anyoneHurt = pgEnum('anyone_hurt', values(anyoneHurtSchema));
export const direction = pgEnum('direction', values(directionSchema));
export const broadcastKind = pgEnum(
  'broadcast_kind',
  values(broadcastKindSchema),
);
export const deliveryStatus = pgEnum(
  'delivery_status',
  values(deliveryStatusSchema),
);
