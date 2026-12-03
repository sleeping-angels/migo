import { Injectable } from '@nestjs/common';
import {
  messageIntentSchema,
  type ParsedReport,
  severityLevelSchema,
  sexSchema,
  type VictimInput,
} from '@repo/shared';
import { z } from 'zod';
import { BarangayService } from '../geo/barangay.service.js';
import type { ClassifiedMessage } from './classifier.js';
import { IntakeService } from './intake.service.js';
import { COMMON_CONDITIONS } from './questions.js';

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
    }
  | {
      type: 'list';
      /** One object per entry. */
      item: Record<string, FieldSpec>;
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

const extractedVictimSchema = z.object({
  sex: sexSchema.nullish(),
  ageMin: z.int().min(0).nullish(),
  ageMax: z.int().min(0).nullish(),
  condition: z.string().nullish(),
});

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
        noOneHurt: {
          type: 'boolean',
          instructions:
            'True only when the message says that nobody is hurt or injured.',
        },
        victims: {
          type: 'list',
          instructions:
            'One entry per hurt or injured person the message mentions, never their names. Age is a range in years, equal for an exact age: a child or "bata" is 0 to 17, an adult 18 to 59, a senior, "lolo" or "lola" 60 with no ageMax.',
          item: {
            sex: { type: 'enum', values: sexSchema.options },
            ageMin: { type: 'integer' },
            ageMax: { type: 'integer' },
            condition: { type: 'enum', values: COMMON_CONDITIONS },
          },
        },
      },
    };
  }
}

/**
 * Turns a classifier's answers into its result. A missing value takes the
 * model's confidence that the message doesn't say. An empty victim list only
 * means no one is hurt when `noOneHurt` says so: models also return `[]` when
 * they miss the people, so otherwise victims stay unknown and the resident is
 * asked.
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
  const noOneHurt = field('noOneHurt', z.boolean());
  const listed = field('victims', z.array(extractedVictimSchema));
  let victims: ParsedReport['victims'] = { value: null, confidence: 0 };
  if (listed.value?.length) {
    victims = {
      value: listed.value.map(toVictim),
      confidence: listed.confidence,
    };
  } else if (noOneHurt.value) {
    victims = { value: [], confidence: noOneHurt.confidence };
  }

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
      victims,
    },
  };
}

function toVictim(victim: z.infer<typeof extractedVictimSchema>): VictimInput {
  const { ageMin, ageMax } = victim;
  return {
    sex: victim.sex ?? null,
    ageMin: ageMin ?? null,
    // A reversed range is dropped rather than failing the whole report.
    ageMax:
      ageMax != null && (ageMin == null || ageMax >= ageMin) ? ageMax : null,
    medicalCondition: victim.condition ?? null,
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
