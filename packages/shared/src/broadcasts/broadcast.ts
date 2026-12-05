import { z } from 'zod';
import {
  barangayLandTypeSchema,
  broadcastKindSchema,
  deliveryStatusSchema,
  hazardTypeSchema,
} from '../enums.js';
import { stringToDate } from '../codecs.js';

export const advisoryCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    message: z.string().trim().min(1).max(2000),
    targetBarangayIds: z.array(z.uuid()).max(119).default([]),
    targetHazards: z.array(hazardTypeSchema).max(5).default([]),
    targetLandTypes: z.array(barangayLandTypeSchema).max(2).default([]),
  })
  .strict()
  .refine(({ title, message }) => title.length + message.length + 2 <= 2000, {
    path: ['message'],
    message: 'Title and message must be 2000 characters or fewer',
  });
export type AdvisoryCreate = z.infer<typeof advisoryCreateSchema>;

export const broadcastIdParamsSchema = z.object({ id: z.uuid() });

/** A sent broadcast of any kind, as responder lists show it. */
export const broadcastSummarySchema = z.object({
  id: z.uuid(),
  kind: broadcastKindSchema,
  messageBody: z.string(),
  sentAt: stringToDate,
  createdBy: z.object({
    id: z.string(),
    name: z.string(),
  }),
  /** Deliveries per status; their total is how many sends were attempted. */
  deliveries: z.record(deliveryStatusSchema, z.int().min(0)),
});
export type BroadcastSummary = z.output<typeof broadcastSummarySchema>;
