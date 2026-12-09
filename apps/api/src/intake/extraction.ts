import { Injectable } from '@nestjs/common';
import { messageIntentSchema, severityLevelSchema } from '@repo/shared';
import { z } from 'zod';
import type { ClassifiedMessage, OpenReport } from './classifier.js';
import { IntakeService } from './intake.service.js';

/**
 * What a seeded incident type covers, for codes whose name alone the
 * classifier reads wrong: Clairic took "natumba nga kahoy sa dalan" for an
 * accident. Types admins add go by their name.
 */
export const INCIDENT_TYPE_HINTS: Record<string, string> = {
  road_obstruction:
    'a road blocked by a fallen tree, bamboo, post or debris, with no one hurt ("natumba nga kahoy sa dalan", "naharangan ang dalan")',
};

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

/**
 * Builds the {@link ExtractionSpec} from the active incident types. With an
 * `openReport`, it also asks whether the message is a new incident.
 */
@Injectable()
export class ExtractionSpecService {
  constructor(private readonly intake: IntakeService) {}

  async spec(
    now = new Date(),
    openReport?: OpenReport,
  ): Promise<ExtractionSpec> {
    const types = await this.intake.incidentTypes();
    return {
      context: `Messages are sent by residents of Miagao, Iloilo, Philippines to the MDRRMO, in English, Tagalog, Hiligaynon, Kinaray-a or a mix.`,
      today: manilaDate(now),
      fields: {
        intent: {
          type: 'enum',
          values: messageIntentSchema.options,
          required: true,
          instructions:
            'What a message to the MDRRMO of Miagao, Iloilo is. "question" only when it clearly asks for general information such as hotlines, office location, hours or services. "status" only when it asks how a report they already sent is going, such as whether help is coming. "profile" only when the sender tells or asks to update their own details: a new or changed phone number, name, age or home address ("bago na number ko", "my phone number is new", "I moved to Tacas", "change my name"), with nothing that happened to report. "incident" when it describes something that happened and needs a response; when unsure, choose incident, since a wrong question, status or profile change delays an emergency. "unclear" when it is none of these.',
        },
        incidentType: {
          type: 'enum',
          values: types.map((t) => t.code),
          instructions: `The kind of incident, by code: ${types
            .map((t) => {
              const hint = INCIDENT_TYPE_HINTS[t.code];
              return `${t.code} (${hint ? `${t.name}: ${hint}` : t.name})`;
            })
            .join(', ')}.`,
        },
        severity: {
          type: 'enum',
          values: severityLevelSchema.options,
          instructions: 'How serious it is, from danger to life and property.',
        },
        locationText: {
          type: 'text',
          // The barangay is matched in this text, not asked for: residents
          // rarely name it, and a list of all 119 was a third of a Clairic call.
          instructions:
            'Where it happened, as written: the barangay, sitio, street or landmark, keeping the barangay if the message names one.',
        },
        atHome: {
          type: 'boolean',
          instructions:
            'True when it happened at the sender\'s own home, where they live ("sa balay namon", "sa bahay ko", "in my house"), including a house named without an owner ("di sa balay", "dito sa bahay", "sa balay"), which means the sender\'s; false when it happened anywhere else, including a house the message says is someone else\'s ("sa balay ni Nena", "my neighbor\'s house"); null when the message doesn\'t say where.',
        },
        incidentAt: {
          type: 'datetime',
          // Clairic takes no context, so the time to count back from is here.
          instructions: `When it happened, if the message says, as an ISO 8601 datetime in Philippine time (UTC+8) without an offset, never ending in Z. It is now ${manilaDateTime(now)} in the Philippines.`,
        },
        isProxy: {
          type: 'boolean',
          instructions:
            "True when the sender reports for someone else, false when it happened to them, null when the message doesn't say.",
        },
        hurtCount: {
          type: 'integer',
          instructions:
            "How many people the message says are hurt or injured: 0 only when it says nobody is, null when it doesn't say.",
        },
        ...(openReport && { newIncident: newIncidentField(openReport) }),
      },
    };
  }
}

/**
 * Asks whether a message is another incident than the open report. The
 * report goes in the instructions, since Clairic takes no context; it holds
 * only reference data, never the resident's words.
 */
function newIncidentField({ incidentType, barangay }: OpenReport): FieldSpec {
  const report = barangay ? `${incidentType} in ${barangay}` : incidentType;
  const different = barangay
    ? `another kind of incident, or a ${incidentType} in a barangay other than ${barangay}`
    : 'another kind of incident';
  return {
    type: 'boolean',
    instructions: `The sender already has an open report: ${report}. True only when the message clearly describes a different incident: ${different}. False for news about the same incident, such as the fire growing ("dako na ang kalayo"), someone trapped or hurt, or help still not there. When unsure, false.`,
  };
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
    newIncident: field('newIncident', z.boolean()),
    fields: {
      incidentType: field('incidentType', z.string()),
      severity: field('severity', severityLevelSchema),
      locationText: field('locationText', z.string().trim().min(1)),
      atHome: field('atHome', z.boolean()),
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
