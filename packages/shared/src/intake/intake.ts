import { z } from 'zod';
import {
  type AnyoneHurt,
  anyoneHurtSchema,
  type SeverityLevel,
  type Sex,
  sexSchema,
} from '../enums.js';

/**
 * Details chat asks residents for, in the order they're asked, skipping the
 * ones it already knows. Severity isn't one: a resident in an emergency
 * shouldn't have to judge it, so the API derives it (docs/intake.md).
 */
export const intakeFieldSchema = z.enum([
  'incidentType',
  'barangay',
  /** Before anyone hurt, so a report abandoned mid-way can still be called back. */
  'contactNumber',
  'anyoneHurt',
  /**
   * Missing when someone is hurt and no victim is known yet. Chat then asks
   * about each person in turn (`VICTIM_STEPS` in the API).
   */
  'victims',
  /** Whether it's about the sender; last, since triage can act without it. */
  'isProxy',
]);
export type IntakeField = z.infer<typeof intakeFieldSchema>;
export const INTAKE_FIELDS = intakeFieldSchema.options;

export const SEVERITY_LABELS: Record<SeverityLevel, string> = {
  low: 'Low',
  moderate: 'Moderate',
  high: 'High',
  critical: 'Critical',
};

/**
 * A typed reply as chat compares it: lowercase, without punctuation, emoji
 * or the polite "po", so "Confirm po!" reads as "confirm".
 */
export function normalizeReply(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(' ')
    .filter((word) => word && word !== 'po')
    .join(' ');
}

/**
 * The option whose names include `text`, compared by {@link normalizeReply},
 * or null.
 */
export function matchChoice<T>(
  text: string,
  options: readonly T[],
  namesOf: (option: T) => string[],
): T | null {
  const key = normalizeReply(text);
  if (!key) return null;
  return (
    options.find((option) =>
      namesOf(option).some((name) => normalizeReply(name) === key),
    ) ?? null
  );
}

/** The "Don't know" choice offered on questions residents may not know. */
export const DONT_KNOW = "Don't know";

const DONT_KNOW_WORDS = [
  DONT_KNOW,
  'dont know',
  'don’t know',
  'unknown',
  'not sure',
  'ambot',
  'hindi ko alam',
];

/** Whether the resident answered that they don't know. */
export function isDontKnow(text: string): boolean {
  return (
    matchChoice(
      text.replace(/[.!]+$/, ''),
      [DONT_KNOW],
      () => DONT_KNOW_WORDS,
    ) !== null
  );
}

export const ANYONE_HURT_LABELS: Record<AnyoneHurt, string> = {
  yes: 'Yes',
  no: 'No',
  unknown: DONT_KNOW,
};

/** Other words residents use for each answer, in English and local languages. */
const ANYONE_HURT_WORDS: Record<AnyoneHurt, string[]> = {
  yes: ['oo', 'huo', 'meron', 'may ara'],
  no: ['none', 'no one', 'nobody', 'wala', 'wala man', 'hindi', 'indi'],
  unknown: DONT_KNOW_WORDS,
};

/** Matches an "Is anyone hurt?" answer as its value, label or a known word. */
export function parseAnyoneHurt(text: string): AnyoneHurt | null {
  return matchChoice(
    text.replace(/[.!]+$/, ''),
    anyoneHurtSchema.options,
    (a) => [a, ANYONE_HURT_LABELS[a], ...ANYONE_HURT_WORDS[a]],
  );
}

/**
 * Answers to "Did this happen to you?", keyed by `isProxy`. Witnesses and
 * proxies both answer "someone else". Each fits a Messenger quick reply.
 */
export const PROXY_LABELS = {
  false: 'It happened to me',
  true: 'For someone else',
} as const;

// No yes/no: chat asks "you, or someone else?", so neither picks one.
const PROXY_WORDS = {
  false: ['me', 'to me', 'myself', 'ako', 'sa akon'],
  true: ['someone else', 'not me', 'iba', 'iban', 'witness', 'saksi'],
};

/**
 * Matches a "Did this happen to you?" answer as a label or known word: true
 * when it's about someone else, false when it's about the sender.
 */
export function parseIsProxy(text: string): boolean | null {
  const match = matchChoice(
    text.replace(/[.!]+$/, ''),
    ['false', 'true'] as const,
    (key) => [PROXY_LABELS[key], ...PROXY_WORDS[key]],
  );
  return match === null ? null : match === 'true';
}

export const SEX_LABELS: Record<Sex, string> = {
  male: 'Male',
  female: 'Female',
};

const SEX_WORDS: Record<Sex, string[]> = {
  male: ['m', 'man', 'boy', 'lalaki', 'lalake'],
  female: ['f', 'woman', 'girl', 'babae', 'babayi'],
};

/** Matches a sex as its value, label or a known word, ignoring case. */
export function parseSex(text: string): Sex | null {
  return matchChoice(text.replace(/[.!]+$/, ''), sexSchema.options, (sex) => [
    sex,
    SEX_LABELS[sex],
    ...SEX_WORDS[sex],
  ]);
}

/**
 * A Philippine mobile number, normalized to `09XXXXXXXXX`. Accepts spaces,
 * dashes and a `+63` or `63` prefix.
 */
export const contactNumberSchema = z
  .string()
  .transform((value) =>
    value.replace(/[\s()-]/g, '').replace(/^\+?63(?=9)/, '0'),
  )
  .pipe(
    z.string().regex(/^09\d{9}$/, 'Enter a mobile number like 09171234567'),
  );

/**
 * The first Philippine mobile number in `text`, normalized like
 * {@link contactNumberSchema}, or null. Takes one with words around it
 * ("0917 123 4567 po") or without its leading 0 ("9171234567").
 */
export function findContactNumber(text: string): string | null {
  const match = /(?:\+?63|0)?[\s-]*9\d{2}[\s-]*\d{3}[\s-]*\d{4}(?!\d)/.exec(
    text,
  );
  if (!match) return null;
  const digits = match[0].replace(/\D/g, '');
  const local = digits.startsWith('63') ? `0${digits.slice(2)}` : digits;
  const number = local.startsWith('9') ? `0${local}` : local;
  return /^09\d{9}$/.test(number) ? number : null;
}
