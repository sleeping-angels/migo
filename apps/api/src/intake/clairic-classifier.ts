import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { env } from '../config/env.js';
import type { ClassifiedMessage, MessageClassifier } from './classifier.js';
import {
  answersSchema,
  ExtractionSpecService,
  type FieldSpec,
  toClassified,
} from './extraction.js';

/**
 * How long a resident waits for Clairic. Short, so the Gemini fallback still
 * answers within its own timeout.
 */
export const CLAIRIC_TIMEOUT_MS = 3_000;

/** The parts of a Workers AI response the classifier reads. */
const responseSchema = z.object({
  success: z.literal(true),
  result: z.object({ answers: answersSchema }),
});

/**
 * Reads a resident's message with Cloudflare's Clairic, a typed extraction
 * model on Workers AI: one forward pass per field instead of generated text.
 */
@Injectable()
export class ClairicClassifier implements MessageClassifier {
  private readonly logger = new Logger(ClairicClassifier.name);

  constructor(private readonly extraction: ExtractionSpecService) {}

  async classify(text: string): Promise<ClassifiedMessage | null> {
    try {
      const spec = await this.extraction.spec();
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${env.CLAIRIC_MODEL}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`,
            'Content-Type': 'application/json',
          },
          // Clairic takes no context, only each field's instructions.
          body: JSON.stringify({
            state: text,
            fields: toClairicFields(spec.fields),
            reference_date: spec.today,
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
}

/** Translates the spec into Clairic's `fields`. */
export function toClairicFields(fields: Record<string, FieldSpec>) {
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => [name, toClairic(field)]),
  );
}

function toClairic(field: FieldSpec): Record<string, unknown> {
  const { instructions } = field;
  switch (field.type) {
    case 'enum':
      return {
        type: 'enum',
        enum: field.values,
        ...(field.required && { nullable: false }),
        instructions,
      };
    case 'integer':
      return { type: 'number', integer: true, instructions };
    case 'list':
      return {
        type: 'list',
        instructions,
        items: { type: 'object', properties: toClairicFields(field.item) },
      };
    default:
      return { type: field.type, instructions };
  }
}
