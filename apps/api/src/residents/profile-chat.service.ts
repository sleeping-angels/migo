import { Injectable } from '@nestjs/common';
import {
  contactNumberSchema,
  matchChoice,
  OPEN_REPORT_MINUTES,
  parseSex,
  SEX_LABELS,
} from '@repo/shared';
import { BarangayService } from '../geo/barangay.service.js';
import { GeocodingService } from '../geo/geocoding.service.js';
import { type PlaceDeps, resolvePlace } from '../geo/place.js';
import { type ResidentDetails, ResidentsService } from './residents.service.js';

/** Starts profile editing, tapped or typed in any case, at any point. */
export const EDIT_PROFILE_CHOICE = 'Edit profile';
export const PROFILE_DONE_CHOICE = 'Done';
export const PROFILE_SKIP_CHOICE = 'Skip';

export const PROFILE_INTRO =
  'Your details are saved for your next reports, so you only give them once. Responders see them with each report.';
export const PROFILE_CARD_ASK = 'Tap a detail to change it, or Done.';
export const PROFILE_SAVED_REPLY =
  'Your profile is saved. It will be used on your next reports.';

export type ProfileField =
  'contactNumber' | 'name' | 'age' | 'sex' | 'address' | 'barangay';

/** Asking order: the contact number first, since responders call it back. */
export const PROFILE_FIELDS: readonly ProfileField[] = [
  'contactNumber',
  'name',
  'age',
  'sex',
  'address',
  'barangay',
];

export const PROFILE_LABELS: Record<ProfileField, string> = {
  contactNumber: 'Contact number',
  name: 'Name',
  age: 'Age',
  sex: 'Sex',
  address: 'Address',
  barangay: 'Barangay',
};

/** Details only profile setup gives, so any of them set means it ran. */
const SETUP_FIELDS: readonly ProfileField[] = [
  'age',
  'sex',
  'address',
  'barangay',
];

/** Replies and greetings that are never a name, typed at the name question. */
const NOT_NAMES = [
  PROFILE_DONE_CHOICE,
  PROFILE_SKIP_CHOICE,
  EDIT_PROFILE_CHOICE,
  'hi',
  'hello',
  'hey',
  'ok',
  'okay',
  'yes',
  'no',
  'oo',
  'thanks',
  'thank you',
  'salamat',
  'cancel',
  'stop',
];

/** Typed words that end profile editing, beyond Done. */
const DONE_WORDS = [PROFILE_DONE_CHOICE, 'tapos', 'tapos na', 'stop', 'exit'];

/** Sent before the barangay question when the address names none. */
export const NO_BARANGAY_REPLY = "We couldn't tell the barangay from that.";

/** Where a resident is in editing their profile, kept in chat thread state. */
export type ProfileState = {
  /** When the bot last asked, as an ISO string; an old state is dropped. */
  askedAt: string;
} & (
  | { step: 'card' }
  | {
      step: 'field';
      field: ProfileField;
      /** First setup: each unset field is asked in turn instead of the card. */
      setup: boolean;
    }
);

export interface ProfileReply {
  text: string;
  choices?: string[];
  /** Null once the resident taps Done. */
  state: ProfileState | null;
}

interface ProfileQuestion {
  ask: string;
  retry: string;
  choices?: string[];
  /** The details to save, or null when the answer doesn't fit. */
  parse(
    text: string,
    deps: PlaceDeps & { barangays: BarangayService },
  ): Promise<Partial<ResidentDetails> | null>;
}

const AGE_PATTERN =
  /^(\d{1,3})\s*(?:years?(?:\s*old)?|yrs?(?:\s*old)?|y\/?o|anyos|tuig)?$/i;

const QUESTIONS: Record<ProfileField, ProfileQuestion> = {
  contactNumber: {
    ask: 'What number can responders call you on?',
    retry: 'Please send a mobile number like 09171234567.',
    async parse(text) {
      const parsed = contactNumberSchema.safeParse(text);
      return parsed.success ? { contactNumber: parsed.data } : null;
    },
  },
  name: {
    ask: 'What is your name?',
    retry: 'Please send your name.',
    async parse(text) {
      const name = text.trim();
      if (matchChoice(name, [true], () => NOT_NAMES)) return null;
      return /\p{L}/u.test(name) && name.length <= 100 ? { name } : null;
    },
  },
  age: {
    ask: 'How old are you?',
    retry: 'Please send your age as a number, like 34.',
    async parse(text) {
      const match = AGE_PATTERN.exec(text.trim());
      const age = match ? Number(match[1]) : NaN;
      return age >= 0 && age <= 120 ? { age } : null;
    },
  },
  sex: {
    ask: 'What is your sex?',
    retry: 'Please pick one.',
    choices: Object.values(SEX_LABELS),
    async parse(text) {
      const sex = parseSex(text);
      return sex ? { sex } : null;
    },
  },
  address: {
    ask: 'Where do you live? Include your barangay, like "Purok 3, Tacas".',
    retry: 'Please send your address.',
    async parse(text, deps) {
      const locationText = text.trim();
      if (!/\p{L}/u.test(locationText) || locationText.length > 200) {
        return null;
      }
      // Read like any place a resident writes (resolvePlace). A new address
      // replaces the old barangay and point, which may no longer apply.
      const exact = await deps.barangays.findByName(locationText);
      if (exact) return { locationText, barangayId: exact.id, location: null };
      const place = await resolvePlace(locationText, {}, deps);
      return {
        locationText,
        barangayId: place.barangayId,
        location: place.location,
      };
    },
  },
  barangay: {
    ask: 'Which barangay do you live in?',
    retry: "We couldn't find that barangay in Miagao. Please send its name.",
    async parse(text, { barangays }) {
      const barangay =
        (await barangays.findByName(text)) ?? (await barangays.findIn(text));
      // The old point may lie outside the new barangay.
      return barangay ? { barangayId: barangay.id, location: null } : null;
    },
  },
};

/** A field's saved value as the profile card shows it. */
function shown(field: ProfileField, details: ResidentDetails) {
  const value = {
    contactNumber: details.contactNumber,
    name: details.name,
    age: details.age,
    sex: details.sex && SEX_LABELS[details.sex],
    address: details.locationText,
    barangay: details.barangayId,
  }[field];
  return value == null ? null : String(value);
}

/** The profile card: each detail, "Not given" where unset. */
export function formatProfile(
  details: ResidentDetails,
  barangay: string | null,
) {
  const lines = PROFILE_FIELDS.map((field) => {
    const value = field === 'barangay' ? barangay : shown(field, details);
    return `${PROFILE_LABELS[field]}: ${value ?? 'Not given'}`;
  });
  return `Your profile:\n${lines.join('\n')}`;
}

/** Whether a profile state is recent enough to read a message as its answer. */
export function isActiveProfile(
  state: ProfileState | null | undefined,
  now = new Date(),
): state is ProfileState {
  return (
    !!state &&
    now.getTime() - new Date(state.askedAt).getTime() <
      OPEN_REPORT_MINUTES * 60_000
  );
}

/** Whether a message asks to edit the profile. */
export function isEditProfile(text: string) {
  return matchChoice(text, [EDIT_PROFILE_CHOICE], (c) => [c]) !== null;
}

/**
 * Lets residents set and update their profile in chat. The first time, each
 * unset detail is asked in turn, the contact number first, and any can be
 * skipped.
 * After that, a card shows the saved details and the resident taps one to
 * change it. Answers are saved as they come, through {@link ResidentsService}.
 * Replies are returned, not sent, so chat decides how they go out.
 */
@Injectable()
export class ProfileChatService {
  constructor(
    private readonly residents: ResidentsService,
    private readonly barangays: BarangayService,
    private readonly geocoding: GeocodingService,
  ) {}

  /**
   * The first unset detail's question, or the card once the resident has set
   * up their profile. The name and contact number don't count: the Facebook
   * name and a report's contact number fill them before any setup.
   */
  async start(residentId: string): Promise<ProfileReply> {
    const details = await this.details(residentId);
    const setUp = SETUP_FIELDS.some((f) => shown(f, details) !== null);
    const next = PROFILE_FIELDS.find((f) => shown(f, details) === null);
    return !setUp && next
      ? this.ask(next, true, PROFILE_INTRO)
      : this.card(details, PROFILE_INTRO);
  }

  /**
   * Reads a message sent while editing the profile. Null when it isn't an
   * answer, such as text typed at the card, so chat can handle it as usual.
   */
  async answer(
    residentId: string,
    state: ProfileState,
    text: string,
  ): Promise<ProfileReply | null> {
    if (matchChoice(text, [true], () => DONE_WORDS)) {
      return { text: PROFILE_SAVED_REPLY, state: null };
    }
    if (state.step === 'card') {
      const field = matchChoice(text, PROFILE_FIELDS, (f) => [
        PROFILE_LABELS[f],
      ]);
      if (field) return this.ask(field, false);
      // A value typed instead of a tap, told by its shape ("09171234567").
      const values = await this.byShape(text);
      if (!values) return null;
      await this.residents.saveDetails(residentId, values);
      return this.card(await this.details(residentId));
    }

    const { field, setup } = state;
    if (!matchChoice(text, [PROFILE_SKIP_CHOICE], (c) => [c])) {
      const values = await QUESTIONS[field].parse(text, {
        barangays: this.barangays,
        geocoding: this.geocoding,
      });
      if (!values) return this.ask(field, setup, QUESTIONS[field].retry);
      await this.residents.saveDetails(residentId, values);
      // Advisories go by barangay, so an address needs one.
      if (field === 'address' && !values.barangayId) {
        return this.ask('barangay', setup, NO_BARANGAY_REPLY);
      }
    }
    const details = await this.details(residentId);
    if (setup) {
      const rest = PROFILE_FIELDS.slice(PROFILE_FIELDS.indexOf(field) + 1);
      const next = rest.find((f) => shown(f, details) === null);
      if (next) return this.ask(next, true);
    }
    return this.card(details);
  }

  /**
   * The details a value typed at the card can only be: a contact number, an
   * age or a sex. Null for anything else, such as a name or a place.
   */
  private async byShape(
    text: string,
  ): Promise<Partial<ResidentDetails> | null> {
    for (const field of ['contactNumber', 'age', 'sex'] as const) {
      const values = await QUESTIONS[field].parse(text, {
        barangays: this.barangays,
        geocoding: this.geocoding,
      });
      if (values) return values;
    }
    return null;
  }

  private async details(residentId: string) {
    const details = await this.residents.details(residentId);
    if (!details) throw new Error(`Resident ${residentId} not found`);
    return details;
  }

  private ask(field: ProfileField, setup: boolean, prefix?: string) {
    const { ask, choices = [] } = QUESTIONS[field];
    return {
      text: prefix ? `${prefix} ${ask}` : ask,
      choices: [...choices, PROFILE_SKIP_CHOICE, PROFILE_DONE_CHOICE],
      state: { step: 'field', field, setup, askedAt: now() },
    } satisfies ProfileReply;
  }

  private async card(
    details: ResidentDetails,
    prefix?: string,
  ): Promise<ProfileReply> {
    const barangay = details.barangayId
      ? ((await this.barangays.list()).find((b) => b.id === details.barangayId)
          ?.name ?? null)
      : null;
    const card = `${formatProfile(details, barangay)}\n\n${PROFILE_CARD_ASK}`;
    return {
      text: prefix ? `${prefix}\n\n${card}` : card,
      choices: [
        ...PROFILE_FIELDS.map((f) => PROFILE_LABELS[f]),
        PROFILE_DONE_CHOICE,
      ],
      state: { step: 'card', askedAt: now() },
    };
  }
}

function now() {
  return new Date().toISOString();
}
