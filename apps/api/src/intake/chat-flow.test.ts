import { CHAT_FLOW, type ChatStepId, INTAKE_FIELDS } from '@repo/shared';
import { describe, expect, it, vi } from 'vitest';
import { CONFIRMED_REPLY } from '../feedback/feedback.service.js';
import {
  EDIT_PROFILE_CHOICE,
  PROFILE_DONE_CHOICE,
  PROFILE_INTRO,
  PROFILE_SKIP_CHOICE,
} from '../residents/profile-chat.service.js';
import {
  CHECK_STATUS_CHOICE,
  DESCRIBE_ASK,
  FINISH_CHOICES,
  NEW_REPORT_CHOICE,
  receivedReply,
  TAKEN_REPLY,
} from './chat-intake.service.js';
import { firstVictimDraft, QUESTIONS, VICTIM_STEPS } from './questions.js';
import {
  CANCEL_ASK,
  CANCEL_CHOICES,
  CANCEL_REPORT_CHOICE,
  CANCELLED_REPLY,
  EDIT_ASK,
  FIELD_LABELS,
  REVIEW_CHOICES,
} from './review.js';

vi.mock('../config/env.js', () => ({ env: {} }));

// The Help page quotes the chat from CHAT_FLOW; these fail when the bot's
// words change without it.
const draft = firstVictimDraft('report');
const sent: Partial<
  Record<ChatStepId, { says?: string[]; options?: string[] }>
> = {
  greeting: {
    options: [NEW_REPORT_CHOICE, CHECK_STATUS_CHOICE, EDIT_PROFILE_CHOICE],
  },
  describe: { says: [DESCRIBE_ASK] },
  answer: { options: [NEW_REPORT_CHOICE, EDIT_PROFILE_CHOICE] },
  status: { options: [NEW_REPORT_CHOICE, EDIT_PROFILE_CHOICE] },
  filed: { says: [receivedReply('').trim()] },
  questions: {
    says: INTAKE_FIELDS.filter((f) => f !== 'victims').map(
      (f) => QUESTIONS[f].ask,
    ),
  },
  people: {
    says: [
      VICTIM_STEPS.sex.ask(draft),
      VICTIM_STEPS.age.ask(draft),
      VICTIM_STEPS.condition.ask(draft),
      VICTIM_STEPS.another.ask(draft),
    ],
  },
  review: {
    says: ['Please check your report:'],
    options: Object.values(REVIEW_CHOICES),
  },
  edit: { says: [EDIT_ASK], options: Object.values(FIELD_LABELS) },
  cancelAsk: { says: [CANCEL_ASK], options: Object.values(CANCEL_CHOICES) },
  cancelled: {
    says: [CANCELLED_REPLY],
    options: [NEW_REPORT_CHOICE, CHECK_STATUS_CHOICE],
  },
  added: {
    says: [TAKEN_REPLY],
    options: [NEW_REPORT_CHOICE, CHECK_STATUS_CHOICE],
  },
  sent: { says: [CONFIRMED_REPLY], options: FINISH_CHOICES },
  profile: {
    says: [PROFILE_INTRO],
    options: [PROFILE_SKIP_CHOICE, PROFILE_DONE_CHOICE],
  },
};

describe('CHAT_FLOW', () => {
  it.each(CHAT_FLOW.steps.map((step) => [step.id, step] as const))(
    'quotes the %s step as chat sends it',
    (id, step) => {
      expect({ says: step.says, options: step.options }).toEqual({
        says: sent[id]?.says,
        options: sent[id]?.options,
      });
    },
  );

  it('lists the commands chat takes at any step', () => {
    expect(CHAT_FLOW.anytime).toEqual([
      NEW_REPORT_CHOICE,
      CHECK_STATUS_CHOICE,
      EDIT_PROFILE_CHOICE,
      CANCEL_REPORT_CHOICE,
    ]);
  });
});
