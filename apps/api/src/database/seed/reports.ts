import {
  ANYONE_HURT_LABELS,
  type AnyoneHurt,
  defaultOfficeInfo,
  type ParseConfidence,
  PROXY_LABELS,
  type ReportStatus,
  type SeverityLevel,
  SEX_LABELS,
  type VictimInput,
} from '@repo/shared';
import { eq, inArray } from 'drizzle-orm';
import { emergencyLine } from '../../info/info.service.js';
import { IntakeRepository } from '../../intake/intake.repository.js';
import { db } from '../client.js';
import {
  agencyReferral,
  message,
  report,
  reportEdit,
  victim,
} from '../schema/index.js';
import {
  ago,
  barangayOf,
  later,
  pointIn,
  SEED_PREFIX,
  type SeedContext,
} from './context.js';
import type { ResidentKey, SeededResident } from './residents.js';

/** The bot's replies, as `chat-intake.service.ts` and `questions.ts` word them. */
const BOT = {
  received: `We received your report. MDRRMO responders can see it now.\n${emergencyLine(defaultOfficeInfo)}`,
  done: 'Thank you. Responders have your report and may call you for details.',
  incidentType: 'What happened?',
  barangay: 'Where is it? Send the barangay, or a street or landmark.',
  anyoneHurt: 'Is anyone hurt?',
  isProxy: 'Did this happen to you, or are you reporting for someone else?',
  firstVictim:
    "We'll ask a few quick questions about each person who's hurt. No names needed. Is the person male or female?",
  nextVictim: 'Is the next person male or female?',
  age: 'About how old are they? Tap a group, or type an age like 45.',
  condition: 'How are they hurt? Tap one, or describe it.',
  another: 'Thank you. Is anyone else hurt?',
};

/** What a resident sends to take back a pending report. */
const CANCEL = 'Cancel';

interface ReportSeed {
  key: string;
  /** A resident, or `hotline` for a call a responder logged on the dashboard. */
  from: ResidentKey | 'hotline';
  /** The first message, or the responder's notes for a hotline call. */
  body: string;
  type: string | null;
  severity: SeverityLevel | null;
  barangay: string | null;
  status: ReportStatus;
  at: { days?: number; hours?: number; minutes?: number };
  isProxy?: boolean;
  anyoneHurt?: AnyoneHurt;
  victims?: VictimInput[];
  /** Set when the classifier parsed the first message. */
  confidence?: ParseConfidence;
  /** The resident shared a map pin right after their first message. */
  sharesLocation?: boolean;
  /** Where it is, in the reporter's words. Defaults to the barangay. */
  locationText?: string;
  /** Messages the resident sent after the intake questions. */
  followUps?: string[];
  /** A responder's reply in the chat. */
  reply?: string;
  duplicateOf?: string;
  /** The resident took it back from chat while it was pending. */
  cancelledByResident?: boolean;
  /**
   * Fields a responder corrected while reviewing, recorded in `report_edit`;
   * `barangayId` values are barangay names. A severity correction's `from`
   * is what intake set.
   */
  corrections?: { field: string; from: unknown; to: unknown }[];
}

/**
 * Reports over the last four weeks, most of them from the last few days as
 * Bagyong Talisay (a made-up typhoon) passes: floods on the coast, landslides
 * and blocked roads in the uplands, brownout fires, and the usual accidents
 * and medical calls. Every status and severity, with proxies, victims, hotline
 * calls, a duplicate, a resident's cancellation and an abandoned report.
 * Severities keep the intake floor (`severity.ts`) unless a responder's
 * correction lowers them. Nothing is in Indag-an: the class demo files a
 * road-obstruction report there live.
 */
const reports: ReportSeed[] = [
  // Today, during the typhoon.
  {
    key: 'fireTacas',
    from: 'maria',
    body: 'Sunog sa balay sang amon kaingod sa Tacas! Nagkandila sila kay brownout. Palihog bulig dayon!',
    type: 'fire',
    severity: 'critical',
    barangay: 'Tacas',
    status: 'pending',
    at: { minutes: 3 },
    isProxy: true,
    anyoneHurt: 'unknown',
    confidence: {
      incidentType: 0.97,
      severity: 0.9,
      locationText: 0.95,
      isProxy: 0.92,
    },
    sharesLocation: true,
  },
  {
    key: 'tulong',
    from: 'pedro',
    body: 'tulong',
    type: null,
    severity: null,
    barangay: null,
    status: 'pending',
    at: { minutes: 6 },
  },
  {
    key: 'floodBaybaySur',
    from: 'grace',
    body: 'Baha na dito sa Baybay Sur, hanggang tuhod na ang tubig sa kalsada. Tumataas pa.',
    type: 'flood',
    severity: 'high',
    barangay: 'Baybay Sur',
    status: 'pending',
    at: { minutes: 12 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.93, severity: 0.61, locationText: 0.9 },
    locationText: 'Beachfront road, Purok 5',
  },
  {
    key: 'floodBaybaySurAgain',
    from: 'unnamed',
    body: 'Grabe na ang baha sa Baybay Sur, indi na makaagi ang mga salakyan',
    type: 'flood',
    severity: 'high',
    barangay: 'Baybay Sur',
    status: 'invalid',
    at: { minutes: 9 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.91, severity: 0.7, locationText: 0.93 },
    duplicateOf: 'floodBaybaySur',
  },
  {
    key: 'accidentKirayan',
    from: 'jose',
    body: 'May naaksidente nga motor sa highway malapit sa Kirayan Norte, nadanlog sa dalan kay basa',
    type: 'accident',
    severity: 'high',
    barangay: 'Kirayan Norte',
    status: 'validated',
    at: { minutes: 25 },
    isProxy: true,
    anyoneHurt: 'yes',
    victims: [
      { sex: 'male', ageMin: 24, ageMax: 24, medicalCondition: 'Head injury' },
      { sex: 'male', ageMin: 18, ageMax: 59, medicalCondition: 'Bruises' },
    ],
    confidence: { incidentType: 0.95, severity: 0.66, locationText: 0.86 },
    locationText: 'National highway, near the waiting shed',
    followUps: ['Ara pa sila sa dalan, wala pa ambulansya'],
    reply:
      'Paabot na ang ambulansya halin sa RHU. Palihog indi pag-ibalhin ang pasyente.',
  },
  {
    key: 'roadIgcabitoon',
    from: 'arnel',
    body: 'May natumba nga kahoy sa dalan pakadto Igcabito-on, indi kapaagi ang motor kag tricycle',
    type: 'road_obstruction',
    severity: 'moderate',
    barangay: 'Igcabito-on',
    status: 'pending',
    at: { minutes: 35 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.83, severity: 0.58, locationText: 0.9 },
    locationText: 'Barangay road near Sitio Tubod',
    sharesLocation: true,
  },
  {
    key: 'floodBaybayNorte',
    from: 'teresita',
    body: 'Nagasaka ang tubig sa sulod sang balay namon sa Baybay Norte. May lola kami nga indi makalakat, palihog rescue',
    type: 'flood',
    severity: 'critical',
    barangay: 'Baybay Norte',
    status: 'validated',
    at: { minutes: 42 },
    isProxy: true,
    anyoneHurt: 'no',
    confidence: {
      incidentType: 0.95,
      severity: 0.8,
      locationText: 0.92,
      isProxy: 0.8,
    },
    locationText: 'Purok 2, behind the fish port',
    followUps: ['Abot hawak na ang tubig'],
    reply:
      'Nagapakadto na ang rescue team nga may balsa. Magsaka anay kamo sa ikaduha nga panalgan kon may ara.',
    corrections: [{ field: 'severity', from: 'high', to: 'critical' }],
  },
  {
    key: 'medicalSapa',
    from: 'ana',
    body: 'Ang lola ko ginahapos, indi makaginhawa sang maayo. Grabe pa ang ulan, indi kami kagwa',
    type: 'medical',
    severity: 'high',
    barangay: 'Sapa',
    status: 'dispatched',
    at: { minutes: 48 },
    isProxy: true,
    anyoneHurt: 'yes',
    victims: [
      {
        sex: 'female',
        ageMin: 60,
        ageMax: null,
        medicalCondition: 'Asthma attack',
      },
    ],
    confidence: {
      incidentType: 0.9,
      severity: 0.55,
      locationText: 0.4,
      isProxy: 0.9,
    },
    reply: 'Ari na ang rescue team. Ihanda ang iya bulong kag ID.',
  },
  {
    key: 'landslideCabunotan',
    from: 'unnamed',
    body: 'May guho sa bukid sa Cabunotan, may balay nga natabunan',
    type: 'landslide',
    severity: 'critical',
    barangay: 'Cabunotan',
    status: 'dispatched',
    at: { hours: 2 },
    anyoneHurt: 'unknown',
    confidence: { incidentType: 0.88, severity: 0.82, locationText: 0.9 },
    sharesLocation: true,
  },
  {
    key: 'floodTanagan',
    from: 'lorna',
    body: 'Nag-awas na ang suba sa Tan-agan, ang tubig ara na sa dalan kag sa mga balay malapit sa pangpang',
    type: 'flood',
    severity: 'high',
    barangay: 'Tan-agan',
    status: 'dispatched',
    at: { hours: 3 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.94, severity: 0.7, locationText: 0.93 },
    locationText: 'Riverbank, Purok 3',
    followUps: ['Nagataas pa gid ang suba, mga 8 ka pamilya diri'],
    reply:
      'Ginpadala na ang rescue team. Magkadto anay sa barangay hall ang mga pamilya malapit sa suba.',
  },
  {
    key: 'medicalDamilisan',
    from: 'elena',
    body: 'Diri sa evacuation center sa eskwelahan sa Damilisan, may bata nga ginahilanat kag nagasuka',
    type: 'medical',
    severity: 'high',
    barangay: 'Damilisan',
    status: 'dispatched',
    at: { hours: 4 },
    isProxy: true,
    anyoneHurt: 'yes',
    victims: [
      {
        sex: 'female',
        ageMin: 5,
        ageMax: 5,
        medicalCondition: 'Fever and vomiting',
      },
    ],
    confidence: {
      incidentType: 0.89,
      severity: 0.6,
      locationText: 0.88,
      isProxy: 0.85,
    },
    locationText: 'Evacuation center, elementary school',
  },
  {
    key: 'roadMaduyo',
    from: 'wilma',
    body: 'Natabunan sang duta kag bato ang dalan sa Maduyo, wala sang salakyan nga makaagi. Ang mga masakiton indi madala sa banwa',
    type: 'road_obstruction',
    severity: 'moderate',
    barangay: 'Maduyo',
    status: 'validated',
    at: { hours: 5 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.78, severity: 0.62, locationText: 0.91 },
    locationText: 'Barangay road near the day care center',
    reply:
      'Nakita na namon ang report. Ang clearing team mapakadto pagkatapos sang ulan. Indi anay mag-agi sa dalan.',
  },
  {
    key: 'landslideOngyod',
    from: 'hotline',
    body: 'Radio call from the barangay captain: a landslide hit a house in Ongyod. One man was trapped; neighbors pulled him out with a leg injury.',
    type: 'landslide',
    severity: 'critical',
    barangay: 'Ongyod',
    status: 'dispatched',
    at: { hours: 7 },
    anyoneHurt: 'yes',
    victims: [
      {
        sex: 'male',
        ageMin: 30,
        ageMax: 39,
        medicalCondition: 'Leg injury, cannot walk',
      },
    ],
    locationText: 'Sitio Tuburan, below the hillside road',
  },
  {
    key: 'roadKirayanTacas',
    from: 'hotline',
    body: 'Barangay tanod called: an acacia tree fell across the municipal road in Kirayan Tacas and took a power line down with it.',
    type: 'road_obstruction',
    severity: 'high',
    barangay: 'Kirayan Tacas',
    status: 'dispatched',
    at: { hours: 9 },
    anyoneHurt: 'no',
    locationText: 'Municipal road, near the chapel',
  },
  {
    key: 'roadIgbitaCancelled',
    from: 'carlo',
    body: 'May puno na bumagsak sa kalsada dito sa Igbita, malapit sa water tank',
    type: 'road_obstruction',
    severity: 'moderate',
    barangay: 'Igbita',
    status: 'invalid',
    at: { hours: 10 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.86, severity: 0.55, locationText: 0.9 },
    locationText: 'Near the water tank',
    followUps: ['Okay na po, natanggal na ng mga tanod. Cancel ko na lang.'],
    cancelledByResident: true,
  },
  {
    key: 'roadMaty',
    from: 'mark',
    body: 'A big tree fell on the road near the UPV main gate, blocking both lanes. Jeepneys cannot pass.',
    type: 'road_obstruction',
    severity: 'moderate',
    barangay: 'Mat-y',
    status: 'resolved',
    at: { hours: 16 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.92, severity: 0.66, locationText: 0.88 },
    locationText: 'National highway, UPV main gate',
    reply:
      'Thanks for reporting. The clearing team is on the way with chainsaws. Please use the coastal road for now.',
  },
  {
    key: 'fireUbosIlaya',
    from: 'hotline',
    body: 'Caller on the office hotline: kitchen fire in a house behind the public market, started by a candle during the brownout.',
    type: 'fire',
    severity: 'critical',
    barangay: 'Ubos Ilaya',
    status: 'resolved',
    at: { hours: 18 },
    anyoneHurt: 'no',
    locationText: 'Behind the public market',
  },
  {
    key: 'roadSanJose',
    from: 'hotline',
    body: 'Walk-in from a habal-habal driver: bamboo fell across the road to San Jose; motorcycles can pass on one side only.',
    type: 'road_obstruction',
    severity: 'low',
    barangay: 'San Jose',
    status: 'closed',
    at: { hours: 21 },
    anyoneHurt: 'no',
    locationText: 'Road to San Jose, near the creek crossing',
  },
  // Yesterday and the day before, as the typhoon came in.
  {
    key: 'surgeGuibongan',
    from: 'rodrigo',
    body: 'Ginbanlas sang balod ang seawall sa Guibongan, may tatlo ka balay nga nadaut. Ang mga tawo ara na sa barangay hall',
    type: 'flood',
    severity: 'high',
    barangay: 'Guibongan',
    status: 'resolved',
    at: { hours: 27 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.8, severity: 0.75, locationText: 0.94 },
    locationText: 'Seawall, Purok 1',
  },
  {
    key: 'evacUbosIlawod',
    from: 'liza',
    body: 'Gin-evacuate kami sa eskwelahan sa Ubos Ilawod, mga 20 ka pamilya. Kulang ang banig kag tubig',
    type: 'evacuation',
    severity: 'moderate',
    barangay: 'Ubos Ilawod',
    status: 'resolved',
    at: { hours: 30 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.89, severity: 0.7, locationText: 0.94 },
    locationText: 'Elementary school',
  },
  {
    key: 'evacBacauan',
    from: 'nestor',
    body: 'Taas ang balod, gin-evacuate na namon ang 15 ka pamilya sa barangay hall',
    type: 'evacuation',
    severity: 'high',
    barangay: 'Bacauan',
    status: 'dispatched',
    at: { days: 2 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.86, severity: 0.79, locationText: 0.97 },
    locationText: 'Barangay hall',
    followUps: ['Kinahanglan namon tubig kag pagkaon para sa mga bata'],
    reply:
      'Nagpadala na ang MSWDO sang relief packs. Abot sa sulod sang 2 oras.',
  },
  {
    key: 'accidentDamilisan',
    from: 'elena',
    body: 'May nabanggaan nga bata sa coastal road sa Damilisan',
    type: 'accident',
    severity: 'high',
    barangay: 'Damilisan',
    status: 'resolved',
    at: { days: 2, hours: 3 },
    isProxy: true,
    anyoneHurt: 'yes',
    victims: [
      { sex: 'male', ageMin: 8, ageMax: 8, medicalCondition: 'Leg wound' },
    ],
    confidence: {
      incidentType: 0.92,
      severity: 0.7,
      locationText: 0.95,
      isProxy: 0.88,
    },
    corrections: [{ field: 'barangayId', from: 'Dingle', to: 'Damilisan' }],
  },
  {
    key: 'landslideAlimodias',
    from: 'ramon',
    body: 'Nagdalusdos ang duta sa daan pakadto Alimodias, indi kapaagi ang tricycle. May duha ka balay sa ibabaw nga delikado',
    type: 'landslide',
    severity: 'high',
    barangay: 'Alimodias',
    status: 'resolved',
    at: { days: 3 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.84, severity: 0.5, locationText: 0.92 },
    sharesLocation: true,
  },
  // Before the typhoon.
  {
    key: 'medicalBolho',
    from: 'hotline',
    body: 'Walk-in at the office: a farmer cut his hand with a bolo; brought to the RHU.',
    type: 'medical',
    severity: 'moderate',
    barangay: 'Bolho',
    status: 'closed',
    at: { days: 7 },
    anyoneHurt: 'yes',
    victims: [
      { sex: 'male', ageMin: 40, ageMax: 49, medicalCondition: 'Deep cut' },
    ],
  },
  {
    key: 'earthquakeMaty',
    from: 'mark',
    body: 'Strong shaking near the UPV gate. There are cracks on our boarding house wall and everyone is outside now.',
    type: 'earthquake',
    severity: 'moderate',
    barangay: 'Mat-y',
    status: 'closed',
    at: { days: 9 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.96, severity: 0.72, locationText: 0.81 },
    corrections: [{ field: 'severity', from: 'high', to: 'moderate' }],
  },
  {
    key: 'testMaty',
    from: 'mark',
    body: 'testing if this works hehe',
    type: 'other',
    severity: 'low',
    barangay: 'Mat-y',
    status: 'invalid',
    at: { days: 9, hours: 2 },
    confidence: { incidentType: 0.3, severity: 0.2 },
  },
  {
    key: 'medicalTumagboc',
    from: 'rosalinda',
    body: 'Ang bana ko nagkadulog, indi makahambal kag indi makahulag ang wala nga kamot',
    type: 'medical',
    severity: 'critical',
    barangay: 'Tumagboc',
    status: 'closed',
    at: { days: 12 },
    isProxy: true,
    anyoneHurt: 'yes',
    victims: [
      {
        sex: 'male',
        ageMin: 60,
        ageMax: null,
        medicalCondition: 'Possible stroke',
      },
    ],
    confidence: {
      incidentType: 0.87,
      severity: 0.9,
      locationText: 0.6,
      isProxy: 0.9,
    },
    reply: 'Ginpadala na ang ambulansya. Ipahigda siya kag indi pagpainuma.',
  },
  {
    key: 'floodKirayanSur',
    from: 'joy',
    body: 'Nagsulod ang tubig sa amon balay tungod sa habagat, abot tuhod na sa fish landing',
    type: 'flood',
    severity: 'moderate',
    barangay: 'Kirayan Sur',
    status: 'closed',
    at: { days: 15 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.94, severity: 0.68, locationText: 0.88 },
    corrections: [{ field: 'severity', from: 'high', to: 'moderate' }],
  },
  {
    key: 'fireIgbita',
    from: 'carlo',
    body: 'May sunog sa kubo malapit sa water tank, kumakalat na sa damuhan',
    type: 'fire',
    severity: 'high',
    barangay: 'Igbita',
    status: 'closed',
    at: { days: 20 },
    anyoneHurt: 'yes',
    victims: [
      {
        sex: 'male',
        ageMin: 18,
        ageMax: 59,
        medicalCondition: 'Burns on the arm',
      },
    ],
    confidence: { incidentType: 0.98, severity: 0.84, locationText: 0.91 },
    corrections: [{ field: 'severity', from: 'critical', to: 'high' }],
  },
  {
    key: 'otherTigbagacay',
    from: 'nestor',
    body: 'May nabugto nga linya sang kuryente sa may tulay sa Tigbagacay, nagaspark pa. Delikado sa mga nagaagi',
    type: 'other',
    severity: 'high',
    barangay: 'Tigbagacay',
    status: 'closed',
    at: { days: 27 },
    anyoneHurt: 'no',
    confidence: { incidentType: 0.62, severity: 0.66, locationText: 0.95 },
    locationText: 'Near the bridge',
  },
];

/** Agencies a responder refers each kind of incident to. */
const REFERRALS: Record<string, string[]> = {
  fire: ['BFP'],
  medical: ['RHU'],
  accident: ['PNP', 'RHU'],
  flood: ['MSWDO'],
  evacuation: ['MSWDO'],
  landslide: ['OCD'],
  earthquake: ['OCD'],
};

/** Minutes after the report each status move happens; see {@link stepAt}. */
const STEP_MINUTES: Partial<Record<ReportStatus, number>> = {
  validated: 6,
  invalid: 7,
  dispatched: 15,
};

/**
 * When a report reached `status`: reviewed within minutes, resolved a few
 * hours in and closed within a day, never later than the seed runs.
 */
function stepAt(createdAt: Date, status: ReportStatus) {
  const age = (Date.now() - createdAt.getTime()) / 60_000;
  const minutes =
    status === 'resolved'
      ? Math.min(240, age * 0.5)
      : status === 'closed'
        ? Math.min(24 * 60, age * 0.8)
        : STEP_MINUTES[status]!;
  return later(createdAt, minutes);
}

/** How a report reached its status, one `report_edit` per step. */
const STATUS_PATH: Record<ReportStatus, ReportStatus[]> = {
  pending: [],
  invalid: ['invalid'],
  validated: ['validated'],
  dispatched: ['validated', 'dispatched'],
  resolved: ['validated', 'dispatched', 'resolved'],
  closed: ['validated', 'dispatched', 'resolved', 'closed'],
};

interface Turn {
  from: 'resident' | 'bot' | 'responder';
  body: string | null;
  attachments?: unknown[];
}

/**
 * The conversation intake would have had: the bot asks only for what the
 * classifier didn't parse confidently, then walks through each victim.
 */
function conversation(
  r: ReportSeed,
  ctx: SeedContext,
  pin: { lng: number; lat: number } | null,
): Turn[] {
  const turns: Turn[] = [{ from: 'resident', body: r.body }];
  if (pin) {
    turns.push({
      from: 'resident',
      body: null,
      attachments: [{ type: 'location', ...pin }],
    });
  }
  turns.push({ from: 'bot', body: BOT.received });

  const sure = (field: keyof ParseConfidence) =>
    (r.confidence?.[field] ?? 0) >= 0.75;
  const answers: [boolean, string, string | null][] = [
    [
      sure('incidentType'),
      BOT.incidentType,
      r.type ? ctx.incidentTypes.get(r.type)!.name : null,
    ],
    // Intake finds the barangay in the parsed place.
    [sure('locationText'), BOT.barangay, r.barangay],
    [
      false,
      BOT.anyoneHurt,
      r.anyoneHurt ? ANYONE_HURT_LABELS[r.anyoneHurt] : null,
    ],
  ];
  for (const [known, ask, answer] of answers) {
    if (known) continue;
    turns.push({ from: 'bot', body: ask });
    // A resident who stops answering leaves the report half-filled.
    if (answer === null) return turns;
    turns.push({ from: 'resident', body: answer });
  }

  for (const [i, v] of (r.victims ?? []).entries()) {
    turns.push(
      { from: 'bot', body: i === 0 ? BOT.firstVictim : BOT.nextVictim },
      { from: 'resident', body: v.sex ? SEX_LABELS[v.sex] : "Don't know" },
      { from: 'bot', body: BOT.age },
      {
        from: 'resident',
        body:
          v.ageMin === v.ageMax
            ? String(v.ageMin)
            : v.ageMin! >= 60
              ? 'Senior'
              : 'Adult',
      },
      { from: 'bot', body: BOT.condition },
      { from: 'resident', body: v.medicalCondition ?? "Don't know" },
      { from: 'bot', body: BOT.another },
      { from: 'resident', body: i === r.victims!.length - 1 ? 'No' : 'Yes' },
    );
  }

  // Asked last, since triage can act without it.
  if (!sure('isProxy')) {
    turns.push(
      { from: 'bot', body: BOT.isProxy },
      { from: 'resident', body: PROXY_LABELS[`${r.isProxy ?? false}`] },
    );
  }

  turns.push({ from: 'bot', body: BOT.done });
  for (const body of r.followUps ?? []) turns.push({ from: 'resident', body });
  if (r.cancelledByResident) turns.push({ from: 'resident', body: CANCEL });
  if (r.reply) turns.push({ from: 'responder', body: r.reply });
  return turns;
}

/** A seeded correction value as `report_edit` stores it. */
function stored(ctx: SeedContext, field: string, value: unknown) {
  return field === 'barangayId' ? barangayOf(ctx, value as string).id : value;
}

/** Inserts the reports with their conversations, history and referrals. */
export async function seedReports(
  ctx: SeedContext,
  residents: Record<ResidentKey, SeededResident>,
): Promise<Record<string, string>> {
  const intake = new IntakeRepository(db);
  const ids: Record<string, string> = {};

  for (const [i, r] of reports.entries()) {
    const createdAt = ago(r.at);
    const place = r.barangay ? barangayOf(ctx, r.barangay) : null;
    const location = r.barangay ? await pointIn(ctx, r.barangay, i) : null;
    const handler = i % 3 === 0 ? ctx.accounts.golez : ctx.accounts.responder;
    // Intake set the severity a responder later corrected.
    const initialSeverity =
      (r.corrections?.find((c) => c.field === 'severity')?.from as
        SeverityLevel | undefined) ?? r.severity;
    const fields = {
      isProxy: r.isProxy ?? false,
      incidentTypeId: r.type ? ctx.incidentTypes.get(r.type)!.id : null,
      severity: initialSeverity,
      anyoneHurt: r.anyoneHurt ?? null,
      barangayId: place?.id ?? null,
      locationText: r.locationText ?? r.barangay,
      location,
      incidentAt: createdAt,
    };

    let id: string;
    let lastActivity = createdAt;
    if (r.from === 'hotline') {
      const [row] = await ctx.tx
        .insert(report)
        .values({ ...fields, sourceChannel: 'dashboard', createdBy: handler })
        .returning({ id: report.id });
      id = row!.id;
      if (r.victims?.length) {
        await ctx.tx
          .insert(victim)
          .values(r.victims.map((v) => ({ ...v, reportId: id })));
      }
    } else {
      const who = residents[r.from];
      const turns = conversation(r, ctx, r.sharesLocation ? location : null);
      const rows = turns.map((turn, n) => ({
        residentId: who.id,
        channel: who.channel,
        direction:
          turn.from === 'resident'
            ? ('inbound' as const)
            : ('outbound' as const),
        senderId: turn.from === 'responder' ? handler : null,
        body: turn.body,
        attachments: turn.attachments ?? null,
        // Messenger message IDs; web chat has none.
        externalId:
          who.channel === 'messenger' && turn.from === 'resident'
            ? `${SEED_PREFIX}mid-${i}-${n}`
            : null,
        // Replies come quickly; a responder's takes a few minutes.
        createdAt: later(
          createdAt,
          turn.from === 'responder' ? n + 4 : n * 0.5,
        ),
      }));
      const [first, ...rest] = await ctx.tx
        .insert(message)
        .values(rows)
        .returning({ id: message.id });
      ({ id } = await intake.insertReport(
        {
          ...fields,
          residentId: who.id,
          sourceChannel: who.channel,
          victims: r.victims,
          messageIds: [first!.id],
          parsedAutomatically: Boolean(r.confidence),
          parseConfidence: r.confidence,
        },
        ctx.tx,
      ));
      // Intake linked the first message; the rest of the thread follows it.
      if (rest.length) {
        await ctx.tx
          .update(message)
          .set({ reportId: id })
          .where(
            inArray(
              message.id,
              rest.map((row) => row.id),
            ),
          );
      }
      lastActivity = rows.at(-1)!.createdAt;
    }
    ids[r.key] = id;

    // A responder corrects it while reviewing, then moves it along. A
    // resident's cancellation has no responder and comes with their message.
    const corrections = (r.corrections ?? []).map((edit, n) => ({
      ...edit,
      by: handler,
      at: later(createdAt, 3 + n),
    }));
    const moves = r.cancelledByResident
      ? [
          {
            field: 'status',
            from: 'pending',
            to: 'invalid',
            by: null,
            at: lastActivity,
          },
        ]
      : STATUS_PATH[r.status].map((to, n, path) => ({
          field: 'status',
          from: n === 0 ? 'pending' : path[n - 1],
          to,
          by: handler,
          at: stepAt(createdAt, to),
        }));
    const history = [...corrections, ...moves].map((edit) => ({
      reportId: id,
      responderId: edit.by,
      field: edit.field,
      // report_edit stores column values, so barangay names become their IDs.
      oldValue: stored(ctx, edit.field, edit.from),
      newValue: stored(ctx, edit.field, edit.to),
      editedAt: edit.at,
    }));
    if (history.length) {
      await ctx.tx.insert(reportEdit).values(history);
      const last = history.at(-1)!.editedAt;
      if (last > lastActivity) lastActivity = last;
    }

    const referred = ['dispatched', 'resolved', 'closed'].includes(r.status);
    if (referred && r.type && REFERRALS[r.type]) {
      await ctx.tx.insert(agencyReferral).values(
        REFERRALS[r.type]!.map((name) => ({
          reportId: id,
          agencyId: ctx.agencies.get(name)!,
          referredBy: handler,
          referredAt: stepAt(createdAt, 'dispatched'),
        })),
      );
    }

    // Intake only writes pending reports at insert time; backdate and
    // advance. A responder's correction or review settles the severity; a
    // pending resident report's is still intake's estimate.
    await ctx.tx
      .update(report)
      .set({
        status: r.status,
        severity: r.severity,
        severityEstimated:
          r.status === 'pending' && r.from !== 'hotline' && !!r.severity,
        reviewedBy:
          r.status === 'pending' || r.cancelledByResident ? null : handler,
        duplicateOfId: r.duplicateOf ? ids[r.duplicateOf] : null,
        createdAt,
        updatedAt: lastActivity,
      })
      .where(eq(report.id, id));
  }
  return ids;
}
