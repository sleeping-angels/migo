import { Injectable } from '@nestjs/common';
import { messageIntentSchema, severityLevelSchema } from '@repo/shared';
import { z } from 'zod';
import { BarangayService } from '../geo/barangay.service.js';
import type { ClassifiedMessage } from './classifier.js';
import { IntakeService } from './intake.service.js';

/**
 * One field to read from a message, in no vendor's format. Each classifier
 * translates it into its own request, so the rules live here once.
 */
export type FieldSpec =
  | {
      type: 'enum';
      values: readonly string[];
      /** Never null; defaults to false. */
      required?: boolean;
      instructions?: string;
    }
  | {
      type: 'text' | 'datetime' | 'boolean' | 'integer';
      instructions?: string;
    };

/** What every classifier reads from a resident's message. */
export interface ExtractionSpec {
  /**
   * Background for models that take free-form instructions. Each field's
   * instructions stand alone, since some models (Clairic) take no context.
   */
  context: string;
  /** Today in the Philippines, `YYYY-MM-DD`, for relative dates. */
  today: string;
  fields: Record<string, FieldSpec>;
}

/** One answer from a classifier, by the field names {@link ExtractionSpec} asks for. */
const answerSchema = z.object({
  value: z.unknown(),
  /** How sure the model is of `value`. */
  confidence: z.number().min(0).max(1).nullish(),
  /** How sure the model is that the message doesn't say; Clairic only. */
  p_null: z.number().min(0).max(1).nullish(),
});
export const answersSchema = z.record(z.string(), answerSchema);
export type Answers = z.infer<typeof answersSchema>;

/** Builds the {@link ExtractionSpec} from the active incident types and barangays. */
@Injectable()
export class ExtractionSpecService {
  constructor(
    private readonly intake: IntakeService,
    private readonly barangays: BarangayService,
  ) {}

  async spec(now = new Date()): Promise<ExtractionSpec> {
    const [types, barangays] = await Promise.all([
      this.intake.incidentTypes(),
      this.barangays.list(),
    ]);
    return {
      context: `Messages are sent by residents of Miagao, Iloilo, Philippines to the MDRRMO, in English, Tagalog, Hiligaynon, Kinaray-a or a mix. It is now ${manilaDateTime(now)} in the Philippines (UTC+8).`,
      today: manilaDate(now),
      fields: {
        intent: {
          type: 'enum',
          values: messageIntentSchema.options,
          required: true,
          instructions:
            'What a message to the MDRRMO of Miagao, Iloilo is. "question" only when it clearly asks for general information such as hotlines, office location, hours or services. "incident" when it describes something that happened and needs a response; when unsure, choose incident, since a wrong question delays an emergency. "unclear" when it is neither.',
        },
        incidentType: {
          type: 'enum',
          values: types.map((t) => t.code),
          instructions: `The kind of incident, by code: ${types.map((t) => `${t.code} (${t.name})`).join(', ')}.`,
        },
        severity: {
          type: 'enum',
          values: severityLevelSchema.options,
          instructions: 'How serious it is, from danger to life and property.',
        },
        barangay: {
          type: 'enum',
          values: barangays.map((b) => b.name),
          instructions: 'The barangay of Miagao where it happened.',
        },
        locationText: {
          type: 'text',
          instructions:
            'The street, landmark or place where it happened, as written.',
        },
        incidentAt: {
          type: 'datetime',
          instructions:
            'When it happened, in Philippine time (UTC+8), if the message says.',
        },
        isProxy: {
          type: 'boolean',
          instructions:
            'True when the sender reports for someone else, false when it happened to them.',
        },
        hurtCount: {
          type: 'integer',
          instructions:
            "How many people the message says are hurt or injured: 0 only when it says nobody is, null when it doesn't say.",
        },
      },
    };
  }
}

/**
 * Turns a classifier's answers into its result. A missing value takes the
 * model's confidence that the message doesn't say. The number hurt only
 * answers whether anyone is; chat asks about each person.
 */
export function toClassified(answers: Answers): ClassifiedMessage {
  const field = <T>(name: string, schema: z.ZodType<T>) => {
    const answer = answers[name];
    if (answer?.value == null) {
      return {
        value: null,
        confidence: answer?.p_null ?? answer?.confidence ?? 0,
      };
    }
    const parsed = schema.safeParse(answer.value);
    // An invalid value says nothing about whether the message states one.
    if (!parsed.success) return { value: null, confidence: 0 };
    return { value: parsed.data, confidence: answer.confidence ?? 0 };
  };

  const intent = field('intent', messageIntentSchema);
  const hurt = field('hurtCount', z.int().min(0));

  return {
    intent: intent.value
      ? { value: intent.value, confidence: intent.confidence }
      : { value: 'unclear', confidence: 0 },
    fields: {
      incidentType: field('incidentType', z.string()),
      severity: field('severity', severityLevelSchema),
      barangay: field('barangay', z.string()),
      locationText: field('locationText', z.string().trim().min(1)),
      incidentAt: field('incidentAt', manilaDateTimeSchema),
      isProxy: field('isProxy', z.boolean()),
      anyoneHurt: {
        value: hurt.value == null ? null : hurt.value > 0 ? 'yes' : 'no',
        confidence: hurt.confidence,
      },
    },
  };
}

/** An ISO datetime as UTC; one without an offset is Philippine time. */
const manilaDateTimeSchema = z
  .string()
  .transform((value) =>
    /(Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}+08:00`,
  )
  .pipe(z.iso.datetime({ offset: true }))
  .transform((value) => new Date(value).toISOString());

/** The date in the Philippines, as `YYYY-MM-DD`. */
function manilaDate(now: Date) {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
}

/** The time in the Philippines, as `YYYY-MM-DDTHH:mm` without an offset. */
function manilaDateTime(now: Date) {
  const time = now.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${manilaDate(now)}T${time}`;
}
