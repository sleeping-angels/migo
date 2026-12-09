import { z } from 'zod';
import {
  barangayLandTypeSchema,
  broadcastKindSchema,
  deliveryStatusSchema,
  hazardTypeSchema,
  sourceChannelSchema,
} from '../enums.js';
import { listParam, stringToDate } from '../codecs.js';
import { receivedRangeSchema } from '../triage/report.js';

const deliveryCountsSchema = z.record(deliveryStatusSchema, z.int().min(0));
const broadcastTargetInputSchema = z
  .object({
    targetBarangayIds: z.array(z.uuid()).max(119).default([]),
    targetHazards: z.array(hazardTypeSchema).max(5).default([]),
    targetLandTypes: z.array(barangayLandTypeSchema).max(2).default([]),
  })
  .strict();

function refineBroadcastTarget(
  input: z.output<typeof broadcastTargetInputSchema>,
  context: z.RefinementCtx,
) {
  if (
    input.targetBarangayIds.length === 0 &&
    (input.targetHazards.length > 0 || input.targetLandTypes.length > 0)
  ) {
    context.addIssue({
      code: 'custom',
      message:
        'Select at least one barangay when filtering by hazard or land type.',
      path: ['targetBarangayIds'],
    });
  }
}

/** A broadcast target to estimate reach for, before sending. */
export const broadcastReachQuerySchema = broadcastTargetInputSchema.superRefine(
  refineBroadcastTarget,
);
export type BroadcastReachQuery = z.output<typeof broadcastReachQuerySchema>;

/** Opted-in residents in a target, by what sending now would do for each. */
export const broadcastReachSchema = z.object({
  /** Messaged the Page within 24 hours, so they get a send. */
  reachable: z.int().min(0),
  /** Last messaged the Page over 24 hours ago; recorded `outside_window`. */
  outsideWindow: z.int().min(0),
  /** Never messaged the Page on Messenger; recorded `failed`. */
  unreachable: z.int().min(0),
});
export type BroadcastReach = z.output<typeof broadcastReachSchema>;

export const advisoryCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    message: z.string().trim().min(1).max(2000),
    ...broadcastTargetInputSchema.shape,
    /** Whether the public site lists the advisory; it can be changed later. */
    isPublished: z.boolean().default(true),
  })
  .strict()
  .superRefine(refineBroadcastTarget);
export type AdvisoryCreate = z.infer<typeof advisoryCreateSchema>;

/** A responder publishing or unpublishing an advisory. */
export const advisoryPublishSchema = z.object({ isPublished: z.boolean() });
export type AdvisoryPublish = z.infer<typeof advisoryPublishSchema>;

export const surveyCreateSchema = z
  .object({
    question: z.string().trim().min(1).max(1500),
    options: z
      .array(z.string().trim().min(1).max(20))
      .min(2)
      .max(13)
      .refine(
        (options) =>
          new Set(options.map((option) => option.toLowerCase())).size ===
          options.length,
        'Answer options must be unique.',
      ),
    respondBy: z.iso
      .datetime()
      .refine(
        (value) => Date.parse(value) > Date.now(),
        'Respond-by time must be in the future.',
      )
      .transform((value) => new Date(value)),
    ...broadcastTargetInputSchema.shape,
  })
  .strict()
  .superRefine(refineBroadcastTarget);
export type SurveyCreate = z.output<typeof surveyCreateSchema>;
export type SurveyCreateInput = z.input<typeof surveyCreateSchema>;

export const broadcastIdParamsSchema = z.object({ id: z.uuid() });
export const broadcastResponseParamsSchema = z.object({
  id: z.uuid(),
  responseId: z.uuid(),
});

/** A sent broadcast of any kind, as responder lists show it. */
export const broadcastSummarySchema = z.object({
  id: z.uuid(),
  kind: broadcastKindSchema,
  title: z.string().nullable(),
  messageBody: z.string(),
  sentAt: stringToDate,
  createdBy: z.object({
    id: z.string(),
    name: z.string(),
  }),
  /** Whether the public site lists this advisory. */
  isPublished: z.boolean(),
  /** Deliveries per status; their total is how many sends were attempted. */
  deliveries: deliveryCountsSchema,
});
export type BroadcastSummary = z.output<typeof broadcastSummarySchema>;

export const broadcastTargetSchema = z.object({
  barangays: z.array(
    z.object({
      id: z.uuid(),
      name: z.string().nullable(),
    }),
  ),
  hazards: z.array(hazardTypeSchema),
  landTypes: z.array(barangayLandTypeSchema),
});

/** A sent broadcast with its resolved target, as shown in the broadcast list. */
export const broadcastListItemSchema = broadcastSummarySchema.extend({
  target: broadcastTargetSchema,
});
export type BroadcastListItem = z.output<typeof broadcastListItemSchema>;

/** How the broadcast list is ordered: by time sent or by title. */
export const broadcastSortSchema = z.enum([
  'sent.desc',
  'sent.asc',
  'title.asc',
  'title.desc',
]);
export type BroadcastSort = z.infer<typeof broadcastSortSchema>;

/** The list's default order: newest first. */
export const DEFAULT_BROADCAST_SORT: BroadcastSort = 'sent.desc';

/**
 * The broadcast list's filters. A broadcast passes a list filter when it has
 * any of its values, and must pass every filter set; a missing one keeps every
 * broadcast.
 */
export const broadcastFiltersSchema = z.object({
  kind: listParam(
    broadcastKindSchema,
    broadcastKindSchema.options.length,
  ).optional(),
  /** Hazards the broadcast targets. */
  hazard: listParam(
    hazardTypeSchema,
    hazardTypeSchema.options.length,
  ).optional(),
  /** Barangay IDs; a broadcast with no target barangays is municipality-wide and matches any. */
  barangay: listParam(z.uuid(), 200).optional(),
  /** Time sent, with the same ranges as a report's time received. */
  sent: receivedRangeSchema.optional(),
});
export type BroadcastFilters = z.infer<typeof broadcastFiltersSchema>;

/** How many broadcasts one page of the list holds. */
export const BROADCAST_PAGE_SIZE = 5;

/** Which page of sent broadcasts to return, and how it is searched, filtered and sorted. */
export const broadcastPageQuerySchema = broadcastFiltersSchema
  .extend({
    page: z.coerce.number().int().min(1).default(1),
    /** Matches the title or message. */
    search: z.string().trim().max(200).default(''),
    sort: broadcastSortSchema.default(DEFAULT_BROADCAST_SORT),
  })
  .strict();
export type BroadcastPageQuery = z.output<typeof broadcastPageQuerySchema>;

export const broadcastPageSchema = z.object({
  items: z.array(broadcastListItemSchema),
  page: z.int().min(1),
  total: z.int().min(0),
});
export type BroadcastPage = z.output<typeof broadcastPageSchema>;

export const broadcastDetailSchema = broadcastSummarySchema
  .omit({ deliveries: true })
  .extend({
    target: broadcastTargetSchema,
    respondBy: stringToDate.nullable(),
    options: z.array(
      z.object({
        id: z.uuid(),
        label: z.string(),
        responseCount: z.int().min(0),
      }),
    ),
    deliveries: z.array(
      z.object({
        id: z.uuid(),
        resident: z.object({
          id: z.uuid(),
          name: z.string().nullable(),
        }),
        barangay: z
          .object({
            id: z.uuid(),
            name: z.string(),
          })
          .nullable(),
        channel: sourceChannelSchema,
        status: deliveryStatusSchema,
        sentAt: stringToDate.nullable(),
      }),
    ),
    responses: z.array(
      z.object({
        id: z.uuid(),
        resident: z.object({
          id: z.uuid(),
          name: z.string().nullable(),
        }),
        selectedOptionId: z.uuid(),
        respondedAt: stringToDate,
        escalatedReportId: z.uuid().nullable(),
      }),
    ),
    deliveryCounts: deliveryCountsSchema,
  });
export type BroadcastDetail = z.output<typeof broadcastDetailSchema>;

/** A published advisory as the public site shows it; nothing about residents or deliveries. */
export const publicAdvisorySchema = z.object({
  id: z.uuid(),
  title: z.string().nullable(),
  messageBody: z.string(),
  sentAt: stringToDate,
  /** Empty means the advisory went to the whole municipality. */
  targetBarangays: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
    }),
  ),
});
export type PublicAdvisory = z.output<typeof publicAdvisorySchema>;

export const publicAdvisoryPageQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    barangay: z.uuid().optional(),
  })
  .strict();
export type PublicAdvisoryPageQuery = z.output<
  typeof publicAdvisoryPageQuerySchema
>;

export const publicAdvisoryPageSchema = z.object({
  items: z.array(publicAdvisorySchema),
  page: z.int().min(1),
  pageSize: z.int().min(1),
  total: z.int().min(0),
});
export type PublicAdvisoryPage = z.output<typeof publicAdvisoryPageSchema>;
