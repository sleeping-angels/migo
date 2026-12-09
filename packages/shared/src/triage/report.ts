import { z } from 'zod';
import { geoPoint, stringToDate } from '../codecs.js';
import { messageAttachmentsSchema } from '../channels/message.js';
import {
  anyoneHurtSchema,
  directionSchema,
  reportStatusSchema,
  severityLevelSchema,
  sexSchema,
  sourceChannelSchema,
} from '../enums.js';
import { parseConfidenceSchema } from '../intake/parsed.js';

/** A report as the triage feed lists it. */
export const reportFeedItemSchema = z.object({
  id: z.uuid(),
  status: reportStatusSchema,
  /** About someone else; null when the reporter hasn't said. */
  isProxy: z.boolean().nullable(),
  incidentType: z
    .object({ id: z.uuid(), code: z.string(), name: z.string() })
    .nullable(),
  severity: severityLevelSchema.nullable(),
  /** MIGO set the severity, since residents aren't asked; false once a responder sets it or validates the report. */
  severityEstimated: z.boolean(),
  barangay: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  locationText: z.string().nullable(),
  location: geoPoint.nullable(),
  incidentAt: stringToDate.nullable(),
  sourceChannel: sourceChannelSchema,
  parsedAutomatically: z.boolean(),
  parseConfidence: parseConfidenceSchema.nullable(),
  /** Null when a responder logged the report for an unknown caller. */
  resident: z.object({ id: z.uuid(), name: z.string().nullable() }).nullable(),
  /** The responder who logged it from the dashboard; null for resident reports. */
  creator: z.object({ id: z.string(), name: z.string() }).nullable(),
  victimCount: z.int().min(0),
  /** The message the report came from, for the feed card; null if none or attachment-only. */
  firstMessage: z.string().nullable(),
  /** The resident cancelled it from chat, which marked it `invalid`. */
  cancelledByResident: z.boolean(),
  createdAt: stringToDate,
  updatedAt: stringToDate,
});
export type ReportFeedItem = z.output<typeof reportFeedItemSchema>;

/** The fields the feed sorts by. */
export const reportSortFieldSchema = z.enum(['received', 'severity', 'type']);
export type ReportSortField = z.infer<typeof reportSortFieldSchema>;

export const sortDirSchema = z.enum(['asc', 'desc']);
export type SortDir = z.infer<typeof sortDirSchema>;

/** One sort key, a field and its direction, as the URL holds it: `severity.desc`. */
export const reportSortSchema = z.enum(
  reportSortFieldSchema.options.flatMap((field) =>
    sortDirSchema.options.map((dir) => `${field}.${dir}` as const),
  ),
);
export type ReportSort = z.infer<typeof reportSortSchema>;

/** A sort key's field and direction. */
export function parseReportSort(key: ReportSort) {
  const [field, dir] = key.split('.') as [ReportSortField, SortDir];
  return { field, dir };
}

/**
 * The feed's default order, for triage: the day received (newest first), then
 * the most severe, then the incident type A to Z.
 */
export const DEFAULT_REPORT_SORT: ReportSort[] = [
  'received.desc',
  'severity.desc',
  'type.asc',
];

/** A query param that may repeat, read as a list whether it came once or more. */
function listParam<T extends z.ZodType>(item: T, max: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' ? [value] : value),
    z.array(item).min(1).max(max),
  );
}

/** A status filter; `open` stands for every open status. */
export const reportStatusFilterSchema = z.enum([
  'open',
  ...reportStatusSchema.options,
]);
export type ReportStatusFilter = z.infer<typeof reportStatusFilterSchema>;

/** Time received: since midnight in the Philippines, or the last 7 or 30 days. */
export const receivedRangeSchema = z.enum(['today', '7d', '30d']);
export type ReceivedRange = z.infer<typeof receivedRangeSchema>;

/**
 * The feed's filters. A report passes a list filter when it has any of its
 * values, and must pass every filter set; a missing one keeps every report.
 */
export const reportFiltersSchema = z.object({
  /** Incident type codes. */
  type: listParam(z.string().trim().min(1).max(100), 100).optional(),
  severity: listParam(severityLevelSchema, 10).optional(),
  status: listParam(reportStatusFilterSchema, 10).optional(),
  /** Barangay names. */
  barangay: listParam(z.string().trim().min(1).max(200), 200).optional(),
  received: receivedRangeSchema.optional(),
});
export type ReportFilters = z.infer<typeof reportFiltersSchema>;

/** How many reports one page of the feed holds. */
export const REPORT_PAGE_SIZE = 25;

/** Which page of the feed to return, and how it is searched, filtered and sorted. */
export const reportPageQuerySchema = reportFiltersSchema
  .extend({
    page: z.coerce.number().int().min(1).default(1),
    /** Matches the type, first message, barangay, location text or resident name. */
    search: z.string().trim().max(200).default(''),
    /** Sort keys by priority, each field at most once. */
    sort: listParam(reportSortSchema, reportSortFieldSchema.options.length)
      .refine(
        (keys) =>
          new Set(keys.map((key) => parseReportSort(key).field)).size ===
          keys.length,
        'Sort by each field once',
      )
      .default(DEFAULT_REPORT_SORT),
  })
  .strict();
export type ReportPageQuery = z.output<typeof reportPageQuerySchema>;

/** The same search, filters and sort for a list that returns every match at once. */
export const reportListQuerySchema = reportPageQuerySchema.omit({ page: true });
export type ReportListQuery = z.output<typeof reportListQuerySchema>;

/** One page of the feed; `total` counts every report that matches, not just this page. */
export const reportPageSchema = z.object({
  items: z.array(reportFeedItemSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1),
  total: z.int().min(0),
});
export type ReportPage = z.output<typeof reportPageSchema>;

/**
 * One `ReportEdit` row as the history shows it. Values are stored as the
 * column holds them; the API returns `incidentTypeId` and `barangayId` values
 * as names. A `victim` edit holds the victim, null on the side it didn't exist.
 */
export const reportEditSchema = z.object({
  id: z.uuid(),
  /** A report column, `status`, or `victim`. */
  field: z.string(),
  oldValue: z.json().nullable(),
  newValue: z.json().nullable(),
  /** Null when the resident made the change, as when they cancel from chat. */
  responder: z.object({ id: z.string(), name: z.string() }).nullable(),
  editedAt: stringToDate,
});
export type ReportEdit = z.output<typeof reportEditSchema>;

/**
 * One report as a signed-in responder reviews it. Unlike the feed item, it
 * carries the resident's contact number, so it must never reach a public page.
 */
// The detail carries the victims and messages themselves, so it drops the feed's summaries.
export const reportDetailSchema = reportFeedItemSchema
  .omit({ victimCount: true, firstMessage: true })
  .extend({
    /** Null until the reporter says; `yes` with no victims means no details yet. */
    anyoneHurt: anyoneHurtSchema.nullable(),
    resident: z
      .object({
        id: z.uuid(),
        name: z.string().nullable(),
        contactNumber: z.string().nullable(),
      })
      .nullable(),
    victims: z.array(
      z.object({
        id: z.uuid(),
        sex: sexSchema.nullable(),
        ageMin: z.int().min(0).nullable(),
        ageMax: z.int().min(0).nullable(),
        medicalCondition: z.string().nullable(),
      }),
    ),
    /** The conversation the report came from, oldest first. */
    messages: z.array(
      z.object({
        id: z.uuid(),
        direction: directionSchema,
        /** `message.sender_id`: the responder who sent it; null for the bot or the resident. */
        senderId: z.string().nullable(),
        body: z.string().nullable(),
        attachments: messageAttachmentsSchema.nullable(),
        createdAt: stringToDate,
      }),
    ),
    /** Corrections and status changes, newest first. */
    edits: z.array(reportEditSchema),
    /** The resident is still answering intake's questions, so fields can't be edited yet. */
    intakeOpen: z.boolean(),
    /** The pinned point lies inside no barangay's boundary; false without a point. */
    locationOutsideMiagao: z.boolean(),
  });
export type ReportDetail = z.output<typeof reportDetailSchema>;

/** Route params for one report, e.g. `GET /triage/reports/:id`. */
export const reportIdParamsSchema = z.object({ id: z.uuid() });
