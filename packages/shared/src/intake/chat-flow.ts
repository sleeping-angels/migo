/**
 * How a resident's chat with MIGO goes, step by step, as the dashboard's Help
 * page draws it for responders. It describes `ChatIntakeService`; change it in
 * the same PR as a change to the conversation. `chat-flow.test.ts` in the
 * API checks that what each step quotes is what the bot sends.
 */

export type ChatStepId =
  | 'message'
  | 'read'
  | 'greeting'
  | 'answer'
  | 'status'
  | 'profile'
  | 'describe'
  | 'filed'
  | 'questions'
  | 'people'
  | 'review'
  | 'edit'
  | 'cancelAsk'
  | 'cancelled'
  | 'added'
  | 'sent';

export interface ChatStep {
  id: ChatStepId;
  title: string;
  /** What happens at this step, for responders. */
  summary: string;
  /** What MIGO sends, word for word, when it doesn't vary. */
  says?: string[];
  /** The buttons MIGO offers. */
  options?: string[];
  /** MIGO reads the resident's message on its own here to decide what's next. */
  readsMessage?: boolean;
  /** What responders see change on the dashboard. */
  dashboard?: string;
  /** Where a conversation starts, or a step it can end on. */
  kind?: 'start' | 'end';
}

export interface ChatTransition {
  from: ChatStepId;
  to: ChatStepId;
  /** What the resident does, or what MIGO finds, to move on. */
  when: string;
}

export const CHAT_FLOW: {
  steps: readonly ChatStep[];
  transitions: readonly ChatTransition[];
  /**
   * Typed or tapped, these work at any step; "Cancel report" while a report
   * is open.
   */
  anytime: readonly string[];
} = {
  anytime: ['New report', 'Check status', 'Edit profile', 'Cancel report'],
  steps: [
    {
      id: 'message',
      title: 'Resident messages MIGO',
      kind: 'start',
      summary:
        'On Messenger. A resident messaging for the first time gets the privacy notice before anything else.',
    },
    {
      id: 'read',
      title: 'MIGO reads the message',
      readsMessage: true,
      summary:
        'MIGO decides whether it is a report, a question about MDRRMO, a status check, a profile change or just a greeting. A message that may be an emergency is treated as a report, and so is one MIGO cannot read in time, so no emergency is missed.',
    },
    {
      id: 'greeting',
      title: 'Greets the resident',
      kind: 'end',
      summary:
        'A greeting, thanks or a message with nothing to report files no report. MIGO says what it is for and gives the hotline.',
      options: ['New report', 'Check status', 'Edit profile'],
    },
    {
      id: 'answer',
      title: 'Answers the question',
      kind: 'end',
      summary:
        'Replies from the FAQ answers admins keep in Knowledge base. With no matching answer, it points to the hotline and the FAQ page.',
      options: ['New report', 'Edit profile'],
    },
    {
      id: 'status',
      title: 'Sends the report status',
      kind: 'end',
      summary:
        "The status of the resident's latest report, with its tracking link and the hotline.",
      options: ['New report', 'Edit profile'],
    },
    {
      id: 'profile',
      title: 'Profile details',
      readsMessage: true,
      summary:
        'Contact number, name, age, sex, address and barangay, each one skippable. Done, or typing "cancel", ends it at any question. An emergency typed at the name question is filed as a report; an address is always kept as the address. Saved for the next reports, so the resident gives them once.',
      says: [
        'Your details are saved for your next reports, so you only give them once. Responders see them with each report.',
      ],
      options: ['Skip', 'Done'],
      dashboard: "Shown on the resident's profile in Residents.",
    },
    {
      id: 'describe',
      title: 'Asks what happened',
      summary:
        'After "New report", MIGO asks first, so no report is filed empty. The answer is filed as a new report.',
      says: ['What happened, and where?'],
    },
    {
      id: 'filed',
      title: 'Report filed',
      summary:
        'The report is created from the message, and MIGO fills in whatever details it could read from it.',
      says: ['We received your report. MDRRMO responders can see it now.'],
      dashboard:
        'Appears in Incidents as Pending right away, even if the resident stops replying.',
    },
    {
      id: 'questions',
      title: 'Asks for missing details',
      readsMessage: true,
      summary:
        'One question at a time, only for details MIGO does not have yet. The contact number is skipped once saved. If an answer to Where or the contact number does not fit, MIGO offers "Don\'t know" or "No number", so the resident is never stuck. Severity is never asked; MIGO sets it from the incident type and injuries.',
      says: [
        'What happened?',
        'Where is it? Send the barangay, or a street or landmark.',
        'What number can responders call you on?',
        'Is anyone hurt?',
        'Did this happen to you, or are you reporting for someone else?',
      ],
      dashboard: 'Each answer fills in the report as it arrives.',
    },
    {
      id: 'people',
      title: 'Asks about each person hurt',
      summary:
        'Three questions per person, then whether anyone else is hurt. Names are never asked.',
      says: [
        "We'll ask a few quick questions about each person who's hurt. No names needed. Is the person male or female?",
        'About how old are they? Tap a group, or type an age like 45.',
        'How are they hurt? Tap one, or describe it.',
        'Thank you. Is anyone else hurt?',
      ],
      dashboard: 'Each person is added to the report as a victim.',
    },
    {
      id: 'review',
      title: 'Resident checks the report',
      readsMessage: true,
      summary:
        'MIGO sums up the report. Typed replies like "ok" or "sige" confirm it. The resident can also type a correction, like "flood pala, not fire", and MIGO shows what it changed.',
      says: ['Please check your report:'],
      options: ['Confirm', 'Edit', 'Cancel'],
    },
    {
      id: 'edit',
      title: 'Changes a detail',
      readsMessage: true,
      summary: 'The resident picks a detail and answers its question again.',
      says: ["What do you want to change? Tap one, or tell us what's wrong."],
      options: [
        'What happened',
        'Where',
        'Anyone hurt',
        'Contact number',
        'Who it happened to',
      ],
    },
    {
      id: 'cancelAsk',
      title: 'Asks before cancelling',
      summary:
        'Typing "cancel" works at any step of a report, and natural replies like "oo" or "sige" count. One wrong tap could drop a real emergency, so MIGO asks first. Only a Pending report can be cancelled.',
      says: [
        'Cancel this report? Responders will no longer treat it as an emergency.',
      ],
      options: ['Yes, cancel', 'No, keep it'],
    },
    {
      id: 'cancelled',
      title: 'Report cancelled',
      kind: 'end',
      summary:
        'If a responder already moved the report on, MIGO tells the resident to call the hotline instead.',
      says: [
        'Your report is cancelled. Send a message anytime to report again.',
      ],
      options: ['New report', 'Check status'],
      dashboard:
        'The report becomes Invalid and shows it was cancelled by the resident.',
    },
    {
      id: 'added',
      title: 'Added to their report',
      kind: 'end',
      summary:
        'Within 12 hours of their last message, a resident writing about a report responders already have gets the message added to it, not a new report. Only "New report" or a clearly different incident starts one.',
      says: [
        'Responders already have your report. We added this to it. Tap "New report" if this is a different incident.',
      ],
      options: ['New report', 'Check status'],
      dashboard:
        "Appears in the report's chat, with the new-report chime so responders notice.",
    },
    {
      id: 'sent',
      title: 'Report sent',
      readsMessage: true,
      summary:
        'MIGO sends the tracking link and the hotline. The details are now for responders to correct; anything the resident sends later is added as an update.',
      says: [
        'Your report is submitted. Responders have it and may call you for details. Send more details anytime.',
      ],
      options: ['New report', 'Check status', 'Edit profile', 'Cancel report'],
      dashboard: "Later messages appear in the report's chat.",
    },
  ],
  transitions: [
    { from: 'message', to: 'read', when: 'Any message' },
    { from: 'read', to: 'answer', when: 'A question about MDRRMO' },
    { from: 'read', to: 'status', when: 'Asks about their report' },
    { from: 'read', to: 'profile', when: 'Wants to change their details' },
    { from: 'read', to: 'greeting', when: 'A greeting, nothing to report' },
    { from: 'read', to: 'added', when: 'About a report responders have' },
    {
      from: 'read',
      to: 'questions',
      when: 'About a quiet Pending report, details missing',
    },
    { from: 'read', to: 'filed', when: 'Anything else' },
    { from: 'greeting', to: 'describe', when: 'New report' },
    { from: 'describe', to: 'filed', when: 'Any message' },
    { from: 'filed', to: 'questions', when: 'Details missing' },
    { from: 'filed', to: 'review', when: 'MIGO read every detail' },
    { from: 'questions', to: 'people', when: 'Someone is hurt' },
    { from: 'questions', to: 'review', when: 'All answered' },
    { from: 'people', to: 'questions', when: 'No one else, details missing' },
    { from: 'people', to: 'review', when: 'No one else, all answered' },
    { from: 'review', to: 'sent', when: 'Confirm' },
    { from: 'review', to: 'edit', when: 'Edit' },
    { from: 'review', to: 'cancelAsk', when: 'Cancel' },
    { from: 'edit', to: 'review', when: 'Detail changed' },
    { from: 'edit', to: 'people', when: 'Now someone is hurt' },
    { from: 'questions', to: 'cancelAsk', when: 'Cancel' },
    { from: 'people', to: 'cancelAsk', when: 'Cancel' },
    { from: 'cancelAsk', to: 'cancelled', when: 'Yes, cancel' },
    { from: 'cancelAsk', to: 'questions', when: 'No, details missing' },
    { from: 'cancelAsk', to: 'review', when: 'No, before Confirm' },
    { from: 'cancelAsk', to: 'sent', when: 'No, after Confirm' },
    { from: 'sent', to: 'cancelAsk', when: 'Cancel report' },
    { from: 'sent', to: 'describe', when: 'New report' },
    { from: 'sent', to: 'filed', when: 'Another incident' },
    { from: 'sent', to: 'profile', when: 'Edit profile' },
    { from: 'profile', to: 'questions', when: 'Done, back to the report' },
  ],
};
