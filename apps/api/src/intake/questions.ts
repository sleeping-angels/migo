import {
  ANYONE_HURT_LABELS,
  type GeoPoint,
  findContactNumber,
  DONT_KNOW,
  type IntakeField,
  isDontKnow,
  matchChoice,
  AGE_GROUPS,
  type AgeRange,
  parseAgeRange,
  parseAnyoneHurt,
  parseIsProxy,
  parseSex,
  PROXY_LABELS,
  SEX_LABELS,
  type Sex,
  type SourceChannel,
} from '@repo/shared';
import type { BarangayService } from '../geo/barangay.service.js';
import type { GeocodingService } from '../geo/geocoding.service.js';
import { resolvePlace } from '../geo/place.js';
import type { ResidentsService } from '../residents/residents.service.js';
import type { IntakeService } from './intake.service.js';

/** Where a report is, as an answer or correction sets it. */
export interface CorrectedPlace {
  barangayId: string;
  locationText: string | null;
  location: GeoPoint | null;
}

/**
 * Where a correction puts a report that already has a barangay, through
 * {@link resolvePlace}: a barangay counts only if `text`, the resident's own
 * words, names it; otherwise `place` stays in the report's `current`
 * barangay ("sa may church"). Null when there's neither a named barangay
 * nor a place, or nothing to keep it in.
 */
export async function correctPlace(
  text: string,
  written: string | null,
  place: string | null,
  current: string | null,
  deps: Pick<QuestionDeps, 'barangays' | 'geocoding'>,
): Promise<CorrectedPlace | null> {
  const resolved = await resolvePlace(
    text,
    { written, place, within: current },
    deps,
  );
  if (!resolved.named && (!current || !place)) return null;
  return {
    barangayId: resolved.barangayId!,
    locationText: place,
    location: resolved.location,
  };
}

/** The resident and report a chat message belongs to. */
export interface Turn {
  channel: SourceChannel;
  residentId: string;
  reportId: string;
}

/** Services questions use to list choices and save answers. */
export interface QuestionDeps {
  intake: IntakeService;
  barangays: BarangayService;
  geocoding: GeocodingService;
  residents: ResidentsService;
}

export interface Question {
  ask: string;
  /** Sent before `ask` when an answer doesn't fit. */
  retry: string;
  /**
   * A retry for an answer that is meant for this question but can't be
   * used, sent in place of `retry` without reading the answer as a
   * description or correction. Null for any other answer.
   */
  retryFor?(text: string): string | null;
  /** Answers the resident can tap. */
  choices?(deps: QuestionDeps): Promise<string[]> | string[];
  /**
   * A way past a question a resident may be unable to answer, offered with
   * its retry. Taken, the field stays empty and isn't asked again on this
   * report.
   */
  skip?: { label: string; words: string[] };
  /**
   * Saves the answer; false if it doesn't fit the question. `again` when it
   * replaces an earlier answer, from the review card's Edit.
   */
  answer(
    text: string,
    turn: Turn,
    deps: QuestionDeps,
    again?: boolean,
  ): Promise<boolean>;
}

/**
 * Saves an edited answer to Where as a landmark in the report's barangay,
 * without a pin, once it turned out to be no correction ("sa may sapa").
 * False if the report has no barangay to keep it in.
 */
export async function keepLandmark(
  text: string,
  turn: Turn,
  { intake }: QuestionDeps,
): Promise<boolean> {
  if (!text) return false;
  const { barangayId } = await intake.reviewSummary(turn.reportId);
  if (!barangayId) return false;
  await intake.answer(turn.reportId, {
    barangayId,
    locationText: text,
    location: null,
  });
  return true;
}

/**
 * Whether a reply to Where only says the resident's home ("sa bahay ko",
 * "di sa balay", "my house"). A short reply, so words do it without the
 * classifier.
 */
export function isHome(text: string): boolean {
  return /^(?:(?:dito|diri|di|dinhi|at|in)\s+)?(?:(?:sa\s+)?(?:bahay|balay)(?:\s+(?:ko|namin|natin|namon|naton|mo))?|sa\s+(?:amin|amon)|samin|(?:my|our|the)\s+(?:house|home)|home)$/i.test(
    text
      .trim()
      .replace(/[.!]+$/, '')
      .replace(/\s+/g, ' '),
  );
}

/** Sent when the resident says home but their profile has no address. */
export const NO_HOME_RETRY =
  "We don't have your home address yet. Please send the barangay.";

/** The profile's address as a report's place, or null when it has none. */
export async function homePlace(
  residentId: string,
  { residents }: Pick<QuestionDeps, 'residents'>,
): Promise<CorrectedPlace | null> {
  const home = await residents.details(residentId);
  if (!home?.barangayId) return null;
  return {
    barangayId: home.barangayId,
    locationText: home.locationText,
    location: home.location,
  };
}

/** Offered with the contact number's retry, for a resident who has none. */
export const NO_NUMBER = 'No number';

/**
 * What chat asks for each intake field, and how it reads the answer.
 * `victims` is asked person by person through {@link VICTIM_STEPS}.
 */
export const QUESTIONS: Record<Exclude<IntakeField, 'victims'>, Question> = {
  incidentType: {
    ask: 'What happened?',
    retry: 'Please pick the closest one.',
    choices: async ({ intake }) =>
      (await intake.incidentTypes()).map(({ name }) => name),
    async answer(text, turn, { intake }) {
      const type = matchChoice(text, await intake.incidentTypes(), (t) => [
        t.code,
        t.name,
      ]);
      if (!type) return false;
      await intake.answer(turn.reportId, { incidentTypeId: type.id });
      return true;
    },
  },

  barangay: {
    ask: 'Where is it? Send the barangay, or a street or landmark.',
    retry: "We couldn't find that place in Miagao. Please send the barangay.",
    retryFor: (text) => (isHome(text) ? NO_HOME_RETRY : null),
    skip: {
      label: DONT_KNOW,
      words: [
        DONT_KNOW,
        'dont know',
        'unknown',
        'not sure',
        'ambot',
        'hindi ko alam',
      ],
    },
    // Home, then a barangay name, then resolvePlace (docs/geo.md).
    async answer(text, turn, deps, again) {
      const { intake, barangays, geocoding } = deps;
      if (!text) return false;
      if (isHome(text)) {
        const home = await homePlace(turn.residentId, deps);
        if (!home) return false;
        await intake.answer(turn.reportId, home);
        return true;
      }
      const barangay = await barangays.findByName(text);
      if (barangay) {
        // A new barangay replaces the old place, which may lie outside it.
        await intake.answer(turn.reportId, {
          barangayId: barangay.id,
          ...(again && { locationText: null, location: null }),
        });
        return true;
      }
      // A landmark replacing the place stays in the report's barangay
      // unless the answer names another. One that neither names another
      // barangay nor geocodes inside it may be a correction ("baha pala"),
      // so it's read as one first; keepLandmark takes it if it isn't.
      if (again) {
        const { barangayId } = await intake.reviewSummary(turn.reportId);
        const place = await correctPlace(text, text, text, barangayId, {
          barangays,
          geocoding,
        });
        if (!place || (place.barangayId === barangayId && !place.location)) {
          return false;
        }
        await intake.answer(turn.reportId, place);
        return true;
      }
      const place = await resolvePlace(text, {}, { barangays, geocoding });
      if (!place.barangayId) return false;
      await intake.answer(turn.reportId, {
        barangayId: place.barangayId,
        locationText: text,
        location: place.location,
      });
      return true;
    },
  },

  anyoneHurt: {
    ask: 'Is anyone hurt?',
    retry: 'Please pick one.',
    choices: () => Object.values(ANYONE_HURT_LABELS),
    async answer(text, turn, { intake }) {
      const anyoneHurt = parseAnyoneHurt(text);
      if (!anyoneHurt) return false;
      await intake.answer(turn.reportId, { anyoneHurt });
      return true;
    },
  },

  contactNumber: {
    ask: 'What number can responders call you on?',
    retry: 'Please send a mobile number like 09171234567.',
    skip: {
      label: NO_NUMBER,
      words: [NO_NUMBER, 'none', 'wala', 'walang number', 'wala number'],
    },
    async answer(text, turn, { residents }) {
      const contactNumber = findContactNumber(text);
      if (!contactNumber) return false;
      await residents.saveDetails(turn.residentId, { contactNumber });
      return true;
    },
  },

  // The report stays under the sender either way (FR8).
  isProxy: {
    ask: 'Did this happen to you, or are you reporting for someone else?',
    retry: 'Please tap one.',
    choices: () => [PROXY_LABELS.false, PROXY_LABELS.true],
    async answer(text, turn, { intake }) {
      const isProxy = parseIsProxy(text);
      if (isProxy === null) return false;
      await intake.answer(turn.reportId, { isProxy });
      return true;
    },
  },
};

export type VictimStep = 'sex' | 'age' | 'condition' | 'another';

/**
 * The person chat is asking about, kept in thread state until their last
 * detail, when they're saved as a victim.
 */
export interface VictimDraft {
  reportId: string;
  step: VictimStep;
  /** Victims saved in this round of questions. */
  saved: number;
  sex: Sex | null;
  age: AgeRange | null;
}

export interface VictimQuestion {
  ask(draft: VictimDraft): string;
  /** Sent before `ask` when an answer doesn't fit. */
  retry: string;
  choices: string[];
  /**
   * The draft for the next question, null when there's no one else to ask
   * about, or undefined when the answer doesn't fit.
   */
  answer(
    text: string,
    draft: VictimDraft,
    deps: QuestionDeps,
  ): Promise<VictimDraft | null | undefined>;
}

/**
 * Conditions offered as taps; anything else can be typed. Each fits a
 * Messenger quick reply (20 characters).
 */
export const COMMON_CONDITIONS = [
  'Bleeding',
  "Can't breathe",
  'Unconscious',
  'Broken bone',
  'Burns',
  "Can't walk",
];

/** The parsed answer, null for "Don't know", or undefined if it doesn't fit. */
function orDontKnow<T>(
  text: string,
  parse: (text: string) => T | null,
): T | null | undefined {
  if (isDontKnow(text)) return null;
  return parse(text) ?? undefined;
}

/**
 * Questions about each person hurt, in order. Every one takes "Don't know".
 * Names are never asked for, and victims have no field for them (FR9).
 */
export const VICTIM_STEPS: Record<VictimStep, VictimQuestion> = {
  sex: {
    ask: ({ saved }) =>
      saved
        ? 'Is the next person male or female?'
        : "We'll ask a few quick questions about each person who's hurt. No names needed. Is the person male or female?",
    retry: 'Please tap one.',
    choices: [...Object.values(SEX_LABELS), DONT_KNOW],
    answer(text, draft) {
      const sex = orDontKnow(text, parseSex);
      return Promise.resolve(
        sex === undefined ? undefined : { ...draft, sex, step: 'age' },
      );
    },
  },

  age: {
    ask: () => 'About how old are they? Tap a group, or type an age like 45.',
    retry: "We couldn't read that age.",
    choices: [...Object.keys(AGE_GROUPS), DONT_KNOW],
    answer(text, draft) {
      const age = orDontKnow(text, parseAgeRange);
      return Promise.resolve(
        age === undefined ? undefined : { ...draft, age, step: 'condition' },
      );
    },
  },

  condition: {
    ask: () => 'How are they hurt? Tap one, or describe it.',
    retry: 'Please tell us in a few words.',
    choices: [...COMMON_CONDITIONS, DONT_KNOW],
    async answer(text, draft, { intake }) {
      if (!text) return undefined;
      const { reportId, sex, age, saved } = draft;
      await intake.addVictims(reportId, [
        {
          sex,
          ageMin: age?.min ?? null,
          ageMax: age?.max ?? null,
          medicalCondition: isDontKnow(text) ? null : text,
        },
      ]);
      return {
        reportId,
        step: 'another',
        saved: saved + 1,
        sex: null,
        age: null,
      };
    },
  },

  another: {
    ask: () => 'Thank you. Is anyone else hurt?',
    retry: 'Please tap Yes or No.',
    choices: [ANYONE_HURT_LABELS.yes, ANYONE_HURT_LABELS.no],
    answer(text, draft) {
      const answer = parseAnyoneHurt(text);
      if (!answer) return Promise.resolve(undefined);
      return Promise.resolve(
        answer === 'yes' ? { ...draft, step: 'sex' } : null,
      );
    },
  },
};

/** The first question about the people hurt in a report. */
export function firstVictimDraft(reportId: string): VictimDraft {
  return { reportId, step: 'sex', saved: 0, sex: null, age: null };
}
