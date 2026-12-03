import { Injectable } from '@nestjs/common';
import type { MessageIntent, ParsedReport } from '@repo/shared';

export const MESSAGE_CLASSIFIER = Symbol('MESSAGE_CLASSIFIER');

/**
 * Parsed fields at or above this confidence are saved to the report; chat
 * asks for the rest as follow-up questions.
 */
export const ACCEPT_CONFIDENCE = 0.7;

/** What a resident's message is, and the report fields it states. */
export interface ClassifiedMessage {
  /**
   * A question at or above {@link ACCEPT_CONFIDENCE} is answered by the info
   * module instead of starting a report; anything less is an incident.
   */
  intent: { value: MessageIntent; confidence: number };
  /** Report fields the message states; ignored for a question. */
  fields: ParsedReport;
}

/** Reads a resident's message: what it is, and what it says about a report. */
export interface MessageClassifier {
  /** Null when classification fails, times out or is unavailable. */
  classify(text: string): Promise<ClassifiedMessage | null>;
}

/**
 * Used when no classifier is configured. Classification is always unavailable, so
 * chat treats every message as an incident and falls back to the guided form.
 */
@Injectable()
export class UnavailableClassifier implements MessageClassifier {
  classify(): Promise<ClassifiedMessage | null> {
    return Promise.resolve(null);
  }
}

/**
 * Tries each classifier in turn and returns the first result, so a failed
 * call falls back to the next before the guided form.
 */
export class FallbackClassifier implements MessageClassifier {
  private readonly classifiers: MessageClassifier[];

  constructor(...classifiers: MessageClassifier[]) {
    this.classifiers = classifiers;
  }

  async classify(text: string): Promise<ClassifiedMessage | null> {
    for (const classifier of this.classifiers) {
      const classified = await classifier.classify(text);
      if (classified) return classified;
    }
    return null;
  }
}

/**
 * The classifiers as one, tried in order. An unavailable one is skipped, so
 * tiers with nothing configured drop out.
 */
export function firstOf(classifiers: MessageClassifier[]): MessageClassifier {
  const available = classifiers.filter(
    (classifier) => !(classifier instanceof UnavailableClassifier),
  );
  if (available.length === 0) return new UnavailableClassifier();
  if (available.length === 1) return available[0]!;
  return new FallbackClassifier(...available);
}
