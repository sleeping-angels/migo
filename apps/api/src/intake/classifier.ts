import { Injectable } from '@nestjs/common';
import type { MessageIntent, ParsedReport } from '@repo/shared';

export const MESSAGE_CLASSIFIER = Symbol('MESSAGE_CLASSIFIER');

/**
 * Parsed fields at or above this confidence are saved to the report; chat
 * asks for the rest as follow-up questions.
 */
export const ACCEPT_CONFIDENCE = 0.7;

/**
 * A message on an open report starts a new one only at or above this. It's
 * stricter than {@link ACCEPT_CONFIDENCE}, since splitting one incident in
 * two is worse than missing a split, which "New report" still makes. A
 * starting guess: no labeled cases for it exist yet, so tune it once they do.
 */
export const NEW_INCIDENT_CONFIDENCE = 0.85;

/**
 * The resident's open report, which a message may or may not be about. Only
 * a report with a type has one, since there's nothing to compare to before.
 */
export interface OpenReport {
  /** Its incident type's name. */
  incidentType: string;
  /** Its barangay's name. */
  barangay: string | null;
}

export interface ClassifyOptions {
  /**
   * What the model should know first, such as the report a correction
   * changes; classifiers that take no context ignore it.
   */
  context?: string;
  /** Asks whether the message is a different incident from this report. */
  openReport?: OpenReport;
}

/** What a resident's message is, and the report fields it states. */
export interface ClassifiedMessage {
  /**
   * A question at or above {@link ACCEPT_CONFIDENCE} is answered by the info
   * module instead of starting a report; anything less is an incident.
   */
  intent: { value: MessageIntent; confidence: number };
  /**
   * Whether the message describes another incident than
   * {@link ClassifyOptions.openReport}; null when no report was given.
   */
  newIncident: { value: boolean | null; confidence: number };
  /** Report fields the message states; ignored for a question. */
  fields: ParsedReport;
}

/** Reads a resident's message: what it is, and what it says about a report. */
export interface MessageClassifier {
  /** Null when classification fails, times out or is unavailable. */
  classify(
    text: string,
    options?: ClassifyOptions,
  ): Promise<ClassifiedMessage | null>;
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

  async classify(
    text: string,
    options?: ClassifyOptions,
  ): Promise<ClassifiedMessage | null> {
    for (const classifier of this.classifiers) {
      const classified = await classifier.classify(text, options);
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
