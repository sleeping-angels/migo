import { z } from 'zod';
import { anyoneHurtSchema, severityLevelSchema } from '../enums.js';

/**
 * What a resident's message is: an incident to report, a general question
 * about MDRRMO, a question about their own report's status, a change to
 * their own saved details, or none of these. The classifier answers this
 * alongside the fields.
 */
export const messageIntentSchema = z.enum([
  'incident',
  'question',
  'profile',
  'status',
  'unclear',
]);
export type MessageIntent = z.infer<typeof messageIntentSchema>;

/** A classifier field: its value, or null when absent, with a 0–1 confidence. */
const parsed = <T extends z.ZodType>(value: T) =>
  z.object({
    value: value.nullable(),
    confidence: z.number().min(0).max(1),
  });

/** What the classifier extracts from a resident's message. */
export const parsedReportSchema = z.object({
  /** `incident_type.code` */
  incidentType: parsed(z.string()),
  severity: parsed(severityLevelSchema),
  /** The place as written; its barangay is found in it through the geo module. */
  locationText: parsed(z.string()),
  /**
   * Whether the place is the sender's own home ("sa balay namon"), so the
   * profile's address can stand in for it. The address never goes to the
   * classifier.
   */
  atHome: parsed(z.boolean()),
  incidentAt: parsed(z.iso.datetime()),
  isProxy: parsed(z.boolean()),
  /**
   * Whether the message says someone is hurt; null when it doesn't say. Who
   * they are is always asked, person by person.
   */
  anyoneHurt: parsed(anyoneHurtSchema.exclude(['unknown'])),
});
export type ParsedReport = z.infer<typeof parsedReportSchema>;

export const parsedFieldSchema = parsedReportSchema.keyof();
export type ParsedField = z.infer<typeof parsedFieldSchema>;

/**
 * `report.parse_confidence`: confidence per parsed field. `victims` and
 * `barangay` are kept for reports parsed before they were dropped.
 */
export const parseConfidenceSchema = z.partialRecord(
  z.enum([...parsedFieldSchema.options, 'victims', 'barangay']),
  z.number().min(0).max(1),
);
export type ParseConfidence = z.infer<typeof parseConfidenceSchema>;

export function confidenceOf(report: ParsedReport): ParseConfidence {
  return Object.fromEntries(
    Object.entries(report).map(([field, { confidence }]) => [
      field,
      confidence,
    ]),
  );
}
