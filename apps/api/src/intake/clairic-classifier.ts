import { Injectable, Logger } from '@nestjs/common';
import {
  type ParsedReport,
  messageIntentSchema,
  severityLevelSchema,
  sexSchema,
  type VictimInput,
} from '@repo/shared';
import { z } from 'zod';
import { env } from '../config/env.js';
import { BarangayService } from '../geo/barangay.service.js';
import type { ClassifiedMessage, MessageClassifier } from './classifier.js';
import { IntakeService } from './intake.service.js';
import { COMMON_CONDITIONS } from './questions.js';

/**
 * How long a resident waits for Clairic. Short, so the Gemini fallback still
 * answers within its own timeout.
 */
export const CLAIRIC_TIMEOUT_MS = 3_000;

const answerSchema = z.object({
  value: z.unknown(),
  confidence: z.number().min(0).max(1).nullish(),
  p_null: z.number().min(0).max(1).nullish(),
});
type ClairicAnswer = z.infer<typeof answerSchema>;

/** The parts of a Workers AI response the classifier reads. */
const responseSchema = z.object({
  success: z.literal(true),
  result: z.object({ answers: z.record(z.string(), answerSchema) }),
});

/** Clairic's answers, by the field names {@link fields} asks for. */
export type ClairicAnswers = Record<string, ClairicAnswer>;

const clairicVictimSchema = z.object({
  sex: sexSchema.nullish(),
  ageMin: z.int().min(0).nullish(),
  ageMax: z.int().min(0).nullish(),
  condition: z.string().nullish(),
});

/**
 * Reads a resident's message with Cloudflare's Clairic, a typed extraction
 * model on Workers AI: one forward pass per field instead of generated text.
 */
@Injectable()
export class ClairicClassifier implements MessageClassifier {
  private readonly logger = new Logger(ClairicClassifier.name);

  constructor(
    private readonly intake: IntakeService,
    private readonly barangays: BarangayService,
  ) {}

  async classify(text: string): Promise<ClassifiedMessage | null> {
    try {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${env.CLAIRIC_MODEL}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            state: text,
            fields: await this.fields(),
            reference_date: manilaDate(new Date()),
          }),
          signal: AbortSignal.timeout(CLAIRIC_TIMEOUT_MS),
        },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const { result } = responseSchema.parse(await response.json());
      return toClassified(result.answers);
    } catch (error) {
      this.logger.warn(`Classification failed: ${String(error)}`);
      return null;
    }
  }

  private async fields() {
    const [types, barangays] = await Promise.all([
      this.intake.incidentTypes(),
      this.barangays.list(),
    ]);
    return {
      intent: {
        type: 'enum',
        enum: messageIntentSchema.options,
        nullable: false,
        instructions:
          'What a message to the MDRRMO of Miagao, Iloilo is. "question" only when it clearly asks for general information such as hotlines, office location, hours or services. "incident" when it describes something that happened and needs a response; when unsure, choose incident, since a wrong question delays an emergency. "unclear" when it is neither.',
      },
      incidentType: {
        type: 'enum',
        enum: types.map((t) => t.code),
        instructions: `The kind of incident, by code: ${types.map((t) => `${t.code} (${t.name})`).join(', ')}.`,
      },
      severity: {
        type: 'enum',
        enum: severityLevelSchema.options,
        instructions: 'How serious it is, from danger to life and property.',
      },
      barangay: {
        type: 'enum',
        enum: barangays.map((b) => b.name),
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
          'One entry per hurt or injured person the message mentions. A child or "bata" is 0 to 17, an adult 18 to 59, a senior, "lolo" or "lola" 60 and above.',
        items: {
          type: 'object',
          properties: {
            sex: { type: 'enum', enum: sexSchema.options },
            ageMin: { type: 'number', integer: true },
            ageMax: { type: 'number', integer: true },
            condition: { type: 'enum', enum: COMMON_CONDITIONS },
          },
        },
      },
    };
  }
}

/**
 * Turns Clairic's answers into the classifier's result. A missing value takes
 * Clairic's probability that it's absent as its confidence. An empty victim
 * list only means no one is hurt when the message says so: Clairic also
 * returns `[]` when it misses the people, so otherwise victims stay unknown
 * and the resident is asked.
 */
export function toClassified(answers: ClairicAnswers): ClassifiedMessage {
  const field = <T>(name: string, schema: z.ZodType<T>) => {
    const answer = answers[name];
    const parsed = schema.safeParse(answer?.value);
    if (answer?.value == null || !parsed.success) {
      return { value: null, confidence: answer?.p_null ?? 0 };
    }
    return { value: parsed.data, confidence: answer.confidence ?? 0 };
  };

  const intent = field('intent', messageIntentSchema);
  const noOneHurt = field('noOneHurt', z.boolean());
  const listed = field('victims', z.array(clairicVictimSchema));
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

function toVictim(victim: z.infer<typeof clairicVictimSchema>): VictimInput {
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
