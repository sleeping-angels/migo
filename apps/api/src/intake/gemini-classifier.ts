import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { Injectable, Logger } from '@nestjs/common';
import { generateText, Output } from 'ai';
import { z } from 'zod';
import { env } from '../config/env.js';
import type { ClassifiedMessage, MessageClassifier } from './classifier.js';
import {
  type ExtractionSpec,
  ExtractionSpecService,
  type FieldSpec,
  toClassified,
} from './extraction.js';

/** How long a resident waits for classification before the guided form starts. */
export const CLASSIFY_TIMEOUT_MS = 10_000;

/** Reads a resident's message with Gemini (TRD: Flash tier). */
@Injectable()
export class GeminiClassifier implements MessageClassifier {
  private readonly logger = new Logger(GeminiClassifier.name);
  private readonly model = createGoogleGenerativeAI({
    apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
  })(env.GEMINI_MODEL);

  constructor(private readonly extraction: ExtractionSpecService) {}

  async classify(text: string): Promise<ClassifiedMessage | null> {
    try {
      const spec = await this.extraction.spec();
      const { output } = await generateText({
        model: this.model,
        system: toPrompt(spec),
        prompt: text,
        output: Output.object({ schema: toSchema(spec.fields) }),
        maxRetries: 1,
        abortSignal: AbortSignal.timeout(CLASSIFY_TIMEOUT_MS),
      });
      return toClassified(output);
    } catch (error) {
      this.logger.warn(`Classification failed: ${String(error)}`);
      return null;
    }
  }
}

/** The system prompt: the spec's context, then each field's instructions. */
export function toPrompt(spec: ExtractionSpec) {
  const lines = Object.entries(spec.fields).map(
    ([name, field]) => `- ${name}: ${describe(field)}`,
  );
  return `${spec.context}

Read the message and answer each field below. For every field, return the value the message states or clearly implies, or null when it doesn't say, with a confidence from 0 to 1 that the value is right. A null value whose absence is certain still gets a high confidence. Datetimes are ISO 8601.

${lines.join('\n')}`;
}

function describe(field: FieldSpec): string {
  const parts = [field.instructions];
  if (field.type === 'enum') {
    parts.push(
      `One of: ${field.values.join(', ')}${field.required ? '.' : ', or null.'}`,
    );
  }
  if (field.type === 'list') {
    const item = Object.entries(field.item).map(
      ([name, property]) => `${name} (${describe(property)})`,
    );
    parts.push(`Each entry has ${item.join('; ')}.`);
  }
  return parts.filter(Boolean).join(' ') || field.type;
}

/** The output schema: a value and confidence for each field. */
export function toSchema(fields: Record<string, FieldSpec>) {
  return z.object(
    Object.fromEntries(
      Object.entries(fields).map(([name, field]) => [
        name,
        z.object({
          value:
            field.type === 'enum' && field.required
              ? toValue(field)
              : toValue(field).nullable(),
          confidence: z.number().min(0).max(1),
        }),
      ]),
    ),
  );
}

function toValue(field: FieldSpec): z.ZodType {
  switch (field.type) {
    case 'enum':
      // An empty list, such as before any barangay is seeded, can't be an enum.
      return field.values.length
        ? z.enum(field.values as [string, ...string[]])
        : z.string();
    case 'boolean':
      return z.boolean();
    case 'integer':
      return z.int();
    case 'list':
      return z.array(
        z.object(
          Object.fromEntries(
            Object.entries(field.item).map(([name, property]) => [
              name,
              toValue(property).nullable(),
            ]),
          ),
        ),
      );
    default:
      return z.string();
  }
}
