import {
  ANYONE_HURT_LABELS,
  type IntakeField,
  matchChoice,
  parseAnyoneHurt,
} from '@repo/shared';
import type { ReviewSummary } from './intake.service.js';

/** Fields a resident can answer again from the review card. */
export type EditableField = Exclude<IntakeField, 'victims'>;

/** What the review card is waiting for. */
export type ReviewState =
  | { reportId: string; step: 'card' | 'pick' }
  /** `confirmed` when asked after Confirm, so No doesn't reopen the card. */
  | { reportId: string; step: 'cancel'; confirmed?: boolean }
  | { reportId: string; step: 'edit'; field: EditableField };

/**
 * Offered with every reply after Confirm, so a resident whose emergency is
 * over can still take the report back while it's pending.
 */
export const CANCEL_REPORT_CHOICE = 'Cancel report';

export const REVIEW_CHOICES = {
  confirm: 'Confirm',
  edit: 'Edit',
  cancel: 'Cancel',
} as const;
export type ReviewChoice = keyof typeof REVIEW_CHOICES;

/**
 * The review card's field names, also the choices for Edit. Each fits a
 * Messenger quick reply (20 characters).
 */
export const FIELD_LABELS: Record<EditableField, string> = {
  incidentType: 'What happened',
  barangay: 'Where',
  anyoneHurt: 'Anyone hurt',
  contactNumber: 'Contact number',
  isProxy: 'Who it happened to',
};

export const EDIT_ASK =
  "What do you want to change? Tap one, or tell us what's wrong.";
export const CANCEL_ASK =
  'Cancel this report? Responders will no longer treat it as an emergency.';
export const CANCEL_CHOICES = { yes: 'Yes, cancel', no: 'No, keep it' };
/** Sent at any review step when the answer isn't one of its choices. */
export const REVIEW_RETRY = 'Please tap one.';
/** Sent when a message at the card isn't Confirm, Edit or Cancel. */
export const CARD_RETRY =
  'Added to your report. Tap Confirm to send it, Edit to change a detail, or Cancel to take it back.';
export const CANCELLED_REPLY =
  'Your report is cancelled. Send a message anytime to report again.';
/** After No to cancelling a confirmed report, whose fields stay locked. */
export const KEPT_REPLY =
  'Your report stays with responders. Send more details anytime.';
/** A responder took the report up, or it's no longer open to chat. */
export const CANT_CANCEL_REPLY =
  "This report can't be cancelled from chat anymore. Please call the MDRRMO hotline.";

/** Each field as the review card shows it, null when not given. */
function reviewValues(
  summary: ReviewSummary,
): Record<EditableField, string | null> {
  const { barangay, locationText } = summary;
  // A place often names its barangay already ("church sa Mambatad").
  const where =
    barangay && locationText?.toLowerCase().includes(barangay.toLowerCase())
      ? locationText
      : [barangay, locationText].filter(Boolean).join(', ') || null;
  const hurt =
    summary.anyoneHurt === 'yes' && summary.victimCount
      ? `Yes, ${summary.victimCount} ${summary.victimCount === 1 ? 'person' : 'people'}`
      : summary.anyoneHurt && ANYONE_HURT_LABELS[summary.anyoneHurt];
  return {
    incidentType: summary.incidentType,
    barangay: where,
    anyoneHurt: hurt,
    contactNumber: summary.contactNumber,
    isProxy:
      summary.isProxy === null
        ? null
        : summary.isProxy
          ? 'Someone else'
          : 'You',
  };
}

/** The report as the resident checks it, one field a line. */
export function formatReview(summary: ReviewSummary): string {
  const values = reviewValues(summary);
  const lines = Object.entries(FIELD_LABELS).map(
    ([field, label]) =>
      `${label}: ${values[field as EditableField] ?? 'Not given'}`,
  );
  return ['Please check your report:', ...lines].join('\n');
}

/** Typed words that mean each review choice, beyond its label. */
const REVIEW_WORDS: Record<ReviewChoice, string[]> = {
  confirm: [
    'ok',
    'okay',
    'yes',
    'oo',
    'opo',
    'huo',
    'sige',
    'send',
    'submit',
    'tama',
    'sakto',
    'correct',
  ],
  edit: ['change', 'baguhin', 'ilisan', 'mali'],
  cancel: [],
};

/** Typed words that ask to cancel a report, at any step. */
const CANCEL_WORDS = [
  CANCEL_REPORT_CHOICE,
  REVIEW_CHOICES.cancel,
  'cancel na',
  'cancel ko',
  'i cancel',
  'kanselahin',
];

/** Whether a message asks to cancel the report, tapped or typed. */
export function isCancel(text: string): boolean {
  return matchChoice(text, [true], () => CANCEL_WORDS) !== null;
}

export function parseReviewChoice(text: string): ReviewChoice | null {
  if (isCancel(text)) return 'cancel';
  return matchChoice(
    text,
    Object.keys(REVIEW_CHOICES) as ReviewChoice[],
    (choice) => [REVIEW_CHOICES[choice], ...REVIEW_WORDS[choice]],
  );
}

export function parseEditField(text: string): EditableField | null {
  return matchChoice(
    text,
    Object.keys(FIELD_LABELS) as EditableField[],
    (field) => [FIELD_LABELS[field]],
  );
}

const CANCEL_YES = [
  CANCEL_CHOICES.yes,
  ...CANCEL_WORDS,
  'sige',
  'ok',
  'okay',
  'opo',
];
const CANCEL_NO = [CANCEL_CHOICES.no, 'keep', 'keep it', 'dont cancel'];

/** Whether the resident is sure they want to cancel; null if unclear. */
export function parseCancel(text: string): boolean | null {
  if (matchChoice(text, [true], () => CANCEL_YES)) return true;
  if (matchChoice(text, [true], () => CANCEL_NO)) return false;
  const answer = parseAnyoneHurt(text);
  return answer === 'unknown' || !answer ? null : answer === 'yes';
}

/**
 * What a correction changed, one field a line ("What happened: Fire →
 * Flood"), or null if the card reads the same.
 */
export function formatChanges(
  before: ReviewSummary,
  after: ReviewSummary,
): string | null {
  const old = reviewValues(before);
  const now = reviewValues(after);
  const lines = (Object.keys(FIELD_LABELS) as EditableField[])
    .filter((field) => old[field] !== now[field])
    .map(
      (field) =>
        `${FIELD_LABELS[field]}: ${old[field] ?? 'Not given'} → ${now[field] ?? 'Not given'}`,
    );
  return lines.length ? ['We updated your report:', ...lines].join('\n') : null;
}
