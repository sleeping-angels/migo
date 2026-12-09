import { z } from 'zod';
import { geoPoint } from '../codecs.js';

/** Days of the week, Monday first, as office hours list them. */
export const WEEKDAYS = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat',
  sun: 'Sun',
};

/**
 * A Philippine phone number in its usual written form, or null when it isn't
 * one: mobiles as "0917 123 4567", Metro Manila as "(02) 8123-4567" and
 * provincial landlines as "(033) 337-6249". "+63" and "63" prefixes read as
 * "0"; a landline needs its area code.
 */
export function formatPhPhone(text: string): string | null {
  const compact = text.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  const digits = compact.replace(/^\+63|^63(?=\d{10}$)/, '0');
  if (/^09\d{9}$/.test(digits)) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  if (/^02\d{8}$/.test(digits)) {
    return `(02) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  if (/^0[3-8]\d{8}$/.test(digits)) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return null;
}

/** "08:00" → "8:00 AM", "17:30" → "5:30 PM". */
function formatTimeOfDay(time: string) {
  const [hour, minute] = time.split(':').map(Number) as [number, number];
  const suffix = hour < 12 ? 'AM' : 'PM';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

const timeOfDay = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time');

/** One day the office keeps regular hours, in Philippine time. */
const officeDayHours = z.object({
  day: z.enum(WEEKDAYS),
  /** "HH:MM", 24-hour. */
  opens: timeOfDay,
  /** "HH:MM", 24-hour, after `opens`. */
  closes: timeOfDay,
});
export type OfficeDayHours = z.infer<typeof officeDayHours>;

/** When the office takes emergencies and when its desk is open. */
export const officeHoursSchema = z.object({
  /** The operations center takes emergencies around the clock. */
  alwaysOpen: z.boolean(),
  /** Regular office hours, at most one entry per day; empty when it keeps none. */
  schedule: z.array(officeDayHours).max(WEEKDAYS.length),
  /** Anything the schedule can't say, such as holiday closures. */
  note: z.string().nullable(),
});
export type OfficeHours = z.infer<typeof officeHoursSchema>;

/** A role at the office and, if the office publishes it, who holds it. */
export const staffMemberSchema = z.object({
  role: z.string(),
  name: z.string().nullable(),
});
export type StaffMember = z.infer<typeof staffMemberSchema>;

/**
 * Office hours as lines to show or say: "Open 24/7 for emergencies", then
 * days that share hours grouped ("Mon–Fri, 8:00 AM–5:00 PM"), then the note.
 */
export function formatOfficeHours(hours: OfficeHours): string[] {
  const lines: string[] = [];
  if (hours.alwaysOpen) lines.push('Open 24/7 for emergencies');
  const days = [...hours.schedule].sort(
    (a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day),
  );
  const runs: OfficeDayHours[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    const next =
      last && WEEKDAYS.indexOf(day.day) === WEEKDAYS.indexOf(last.day) + 1;
    if (run && next && last.opens === day.opens && last.closes === day.closes) {
      run.push(day);
    } else {
      runs.push([day]);
    }
  }
  const prefix = hours.alwaysOpen ? 'Office hours: ' : '';
  const ranges = runs.map((run) => {
    const first = run[0]!;
    const last = run.at(-1)!;
    const span =
      run.length === 1
        ? WEEKDAY_LABELS[first.day]
        : `${WEEKDAY_LABELS[first.day]}–${WEEKDAY_LABELS[last.day]}`;
    return `${span}, ${formatTimeOfDay(first.opens)}–${formatTimeOfDay(first.closes)}`;
  });
  if (ranges.length) lines.push(`${prefix}${ranges.join('; ')}`);
  if (hours.note) lines.push(hours.note);
  return lines;
}

/** MDRRMO's public office details, as `/info` and the chatbot show them. */
export const officeInfoSchema = z.object({
  name: z.string(),
  address: z.string(),
  /** Where the office is; `/info` and the responders' map pin it here. */
  location: geoPoint,
  hours: officeHoursSchema,
  /**
   * The office's own numbers, separate from the partner-agency hotlines. The
   * first is the one the emergency line and the map name.
   */
  phones: z.array(z.string()).min(1),
  /** The Facebook page residents can message; null when none is published. */
  facebook: z.string().nullable(),
  /** Who works at the office, by role, in the order `/info` lists them. */
  staff: z.array(staffMemberSchema),
});
export type OfficeInfo = z.infer<typeof officeInfoSchema>;

const field = (message: string, max = 300) =>
  z.string().trim().min(1, message).max(max);

/** Trimmed text, with blank read as null. */
const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() || null : value),
    z.string().max(max).nullable(),
  );

const phPhone = z.string().transform((value, ctx) => {
  const formatted = formatPhPhone(value);
  if (formatted) return formatted;
  ctx.addIssue({
    code: 'custom',
    message:
      'Enter a landline with its area code, like (033) 337-6249, or a mobile number, like 0917 123 4567',
  });
  return z.NEVER;
});

const FACEBOOK_HOST = /^((www|m|web)\.)?(facebook|fb)\.com$|^m\.me$/;

/**
 * True when a URL names a page, not just the site. Zod still runs this after
 * the URL check fails, so it reads the text rather than parsing it.
 */
function hasPath(url: string) {
  return /^[a-z]+:\/\/[^/?#]+\/[^/?#]/i.test(url);
}

/** A link to a Facebook page or Messenger chat, not just the site. */
const facebookPage = z
  .url({
    protocol: /^https?$/,
    hostname: FACEBOOK_HOST,
    error: 'Enter the Facebook page link, like https://www.facebook.com/…',
  })
  .refine(hasPath, {
    message: 'Enter the Facebook page link, like https://www.facebook.com/…',
  });

const updateHours = z
  .object({
    alwaysOpen: z.boolean(),
    schedule: z
      .array(
        officeDayHours.refine((day) => day.opens < day.closes, {
          message: 'Closing time must be after opening time',
          path: ['closes'],
        }),
      )
      .max(WEEKDAYS.length)
      .refine(
        (days) => new Set(days.map((day) => day.day)).size === days.length,
        'List each day once',
      ),
    note: optionalText(200),
  })
  .refine((hours) => hours.alwaysOpen || hours.schedule.length > 0, {
    message: 'Mark the office open 24/7 or add the days it opens',
  });

/** What the office-info form asks for; every field is edited together. */
export const officeInfoUpdateSchema = z.object({
  name: field('Enter the office name', 120),
  address: field('Enter the address'),
  location: geoPoint,
  hours: updateHours,
  phones: z
    .array(phPhone)
    .min(1, 'Enter at least one phone number')
    .max(4, 'List at most 4 numbers'),
  facebook: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim() || null : value),
    facebookPage.nullable(),
  ),
  staff: z
    .array(
      z.object({
        role: field('Enter the role', 80),
        name: optionalText(80),
      }),
    )
    .min(1, 'Add at least one role')
    .max(20, 'List at most 20 roles'),
});
export type OfficeInfoUpdate = z.infer<typeof officeInfoUpdateSchema>;

/**
 * The office details a migration seeds and the API falls back to when the row
 * can't be read, so `/info` and chat answers survive a database outage.
 */
export const defaultOfficeInfo = {
  name: 'MDRRMO Miagao',
  address: 'MDRRM Emergency Operation Center, Igtuba, Miagao, Iloilo',
  /* The office's own Google Maps listing, given by the team. */
  location: { lng: 122.2445867, lat: 10.6435117 },
  /* Standard government office hours; the operations center runs 24/7. */
  hours: {
    alwaysOpen: true,
    schedule: (['mon', 'tue', 'wed', 'thu', 'fri'] as const).map((day) => ({
      day,
      opens: '08:00',
      closes: '17:00',
    })),
    note: null,
  },
  /* From the municipality's emergency contacts page (miagao.gov.ph). */
  phones: ['(033) 337-6249', '0966 243 0331', '0963 986 6435'],
  /* No official page link is confirmed yet. */
  facebook: null,
  /* The MDRRMO's composition under RA 10121, Section 12; no names published. */
  staff: [
    { role: 'MDRRM Officer (head)', name: null },
    { role: 'Administration and Training', name: null },
    { role: 'Research and Planning', name: null },
    { role: 'Operations and Warning', name: null },
  ],
} satisfies OfficeInfo;
