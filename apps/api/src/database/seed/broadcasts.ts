import type { DeliveryStatus, HazardType } from '@repo/shared';
import { eq } from 'drizzle-orm';
import { IntakeRepository } from '../../intake/intake.repository.js';
import { db } from '../client.js';
import {
  broadcast,
  broadcastDelivery,
  broadcastOption,
  broadcastResponse,
  report,
} from '../schema/index.js';
import { ago, barangayOf, later, type SeedContext } from './context.js';
import type { ResidentKey, SeededResident } from './residents.js';

/** Meta's standard messaging window after a resident's last message. */
const WINDOW_MS = 24 * 60 * 60_000;

interface AdvisorySeed {
  title: string;
  body: string;
  hazard: HazardType | null;
  /** Hours ago it went out; null for a draft. */
  sentHoursAgo: number | null;
  /** Targeted barangays; empty for the whole municipality. */
  target: 'all' | 'coastal' | 'upland';
}

/**
 * Bagyong Talisay (made up) as MDRRMO would have warned about it: a low
 * pressure area, rising signals, gale and evacuation warnings for the coast,
 * slope and road warnings for the uplands, and a relief schedule still in
 * draft. Matches the seeded reports' timeline.
 */
const advisories: AdvisorySeed[] = [
  {
    title: 'Rivers still rising',
    body: 'Nagataas pa ang tubig sa mga suba pagkatapos sang ulan kagab-i. Ang mga nagaestar malapit sa pangpang sang suba, maghanda sa pag-evacuate kag indi magtabok sa nagaawas nga tubig.',
    hazard: 'flood',
    sentHoursAgo: 1,
    target: 'all',
  },
  {
    title: 'Roads to upland barangays blocked',
    body: 'Several roads to upland barangays are blocked by fallen trees and landslides. Clearing teams are out. Avoid unnecessary travel, and report blocked roads through MIGO.',
    hazard: 'landslide',
    sentHoursAgo: 8,
    target: 'upland',
  },
  {
    title: 'Stay away from unstable slopes',
    body: 'Malapit sa bukid kag pangpang? Magpalayo sa mga bakilid nga may buka ukon nagatulo nga tubig. Magkadto sa barangay hall kon mag-order ang barangay sang evacuation.',
    hazard: 'landslide',
    sentHoursAgo: 20,
    target: 'upland',
  },
  {
    title: 'Signal No. 2: stay indoors',
    body: 'Bagyong Talisay: Tropical Cyclone Wind Signal No. 2 is up over Iloilo. Stay indoors, unplug appliances during brownouts, and use flashlights instead of candles.',
    hazard: 'flood',
    sentHoursAgo: 30,
    target: 'all',
  },
  {
    title: 'Preemptive evacuation for coastal areas',
    body: 'Preemptive evacuation: ang mga pamilya sa baybay kag sa mababa nga lugar, magkadto na sa inyo barangay hall ukon eskwelahan antes magdulom. Dal-a ang go-bag, ID kag bulong.',
    hazard: 'storm_surge',
    sentHoursAgo: 46,
    target: 'coastal',
  },
  {
    title: 'Gale warning along the coast',
    body: 'Gale warning: big waves expected along the Miagao coast. Fishers, do not go out to sea. Secure your boats and move away from the shoreline.',
    hazard: 'storm_surge',
    sentHoursAgo: 50,
    target: 'coastal',
  },
  {
    title: 'Signal No. 1 over Iloilo',
    body: 'Bagyong Talisay: Signal No. 1 is up over Iloilo. Classes are suspended in all levels. Tie down loose roofing, charge your phones and prepare your go-bag.',
    hazard: 'flood',
    sentHoursAgo: 70,
    target: 'all',
  },
  {
    title: 'Heavy rain in the uplands',
    body: 'Heavy rain in the uplands over the next 48 hours. Watch for cracks on slopes and be ready to evacuate to your barangay hall.',
    hazard: 'landslide',
    sentHoursAgo: 96,
    target: 'upland',
  },
  {
    title: 'Low pressure area east of the Visayas',
    body: 'May low pressure area sa sidlangan sang Visayas nga pwede mangin bagyo sa masunod nga adlaw. Magbantay sa mga abiso sang MDRRMO kag PAGASA.',
    hazard: null,
    sentHoursAgo: 110,
    target: 'all',
  },
  {
    title: 'Relief distribution schedule',
    body: 'Relief packs para sa mga apektado sang Bagyong Talisay: ihatag sa barangay hall. Ang schedule kada barangay ipaabot sang inyo kapitan.',
    hazard: null,
    sentHoursAgo: null,
    target: 'all',
  },
];

const survey = {
  body: 'Bagyong Talisay: kumusta kamo? I-tap ang isa para mahibal-an sang MDRRMO kon sin-o ang nagakinahanglan bulig.',
  hazard: 'flood' as const,
  sentHoursAgo: 20,
  barangays: [
    'Baybay Sur',
    'Baybay Norte',
    'Guibongan',
    'Kirayan Norte',
    'Kirayan Sur',
    'Sapa',
    'Damilisan',
  ],
  options: ['Safe kami', 'Kinahanglan namon bulig', 'Nag-evacuate na kami'],
  /** Who answered, by option index. */
  responses: { ana: 0, teresita: 2, rodrigo: 2, elena: 2, jose: 1 } as Partial<
    Record<ResidentKey, number>
  >,
  /** The "need help" answer a responder turned into a report. */
  escalate: 'jose' as ResidentKey,
};

function targetIds(ctx: SeedContext, target: AdvisorySeed['target']) {
  if (target === 'all') return [];
  return [...ctx.barangays.values()]
    .filter((b) => (target === 'coastal' ? b.isCoastal : b.isUpland))
    .map((b) => b.id);
}

/**
 * Who a broadcast reaches: opted-in Messenger residents in the target area.
 * Web chat residents can't be messaged until Web Push lands.
 */
function recipients(
  ctx: SeedContext,
  residents: Record<ResidentKey, SeededResident>,
  barangayIds: string[],
) {
  return Object.values(residents).filter(
    (r) =>
      r.channel === 'messenger' &&
      r.broadcastsOptIn &&
      (!barangayIds.length ||
        (r.barangay && barangayIds.includes(barangayOf(ctx, r.barangay).id))),
  );
}

function deliveryStatus(r: SeededResident, sentAt: Date): DeliveryStatus {
  // A resident who blocked the Page; Meta rejects the send.
  if (r.name === null) return 'failed';
  return sentAt.getTime() - r.lastInboundAt.getTime() > WINDOW_MS
    ? 'outside_window'
    : 'sent';
}

/** Inserts advisories, a draft and a survey with deliveries and responses. */
export async function seedBroadcasts(
  ctx: SeedContext,
  residents: Record<ResidentKey, SeededResident>,
) {
  const senders = [
    ctx.accounts.responder,
    ctx.accounts.admin,
    ctx.accounts.golez,
  ];

  for (const [i, a] of advisories.entries()) {
    const sentAt =
      a.sentHoursAgo === null ? null : ago({ minutes: a.sentHoursAgo * 60 });
    const barangayIds = targetIds(ctx, a.target);
    const [row] = await ctx.tx
      .insert(broadcast)
      .values({
        createdBy: senders[i % senders.length]!,
        kind: 'advisory',
        title: a.title,
        messageBody: a.body,
        targetBarangayIds: barangayIds,
        targetHazard: a.hazard,
        sentAt,
        createdAt: sentAt ?? ago({ hours: 1 }),
      })
      .returning({ id: broadcast.id });
    if (!sentAt) continue;

    const to = recipients(ctx, residents, barangayIds);
    if (to.length) {
      await ctx.tx.insert(broadcastDelivery).values(
        to.map((r) => {
          const status = deliveryStatus(r, sentAt);
          return {
            broadcastId: row!.id,
            residentId: r.id,
            channel: r.channel,
            status,
            sentAt: status === 'sent' ? later(sentAt, 1) : null,
          };
        }),
      );
    }
  }

  const sentAt = ago({ hours: survey.sentHoursAgo });
  const barangayIds = survey.barangays.map((name) => barangayOf(ctx, name).id);
  const [poll] = await ctx.tx
    .insert(broadcast)
    .values({
      createdBy: ctx.accounts.responder,
      kind: 'survey',
      messageBody: survey.body,
      targetBarangayIds: barangayIds,
      targetHazard: survey.hazard,
      respondBy: later(sentAt, 12 * 60),
      sentAt,
      createdAt: sentAt,
    })
    .returning({ id: broadcast.id });
  const options = await ctx.tx
    .insert(broadcastOption)
    .values(
      survey.options.map((label, displayOrder) => ({
        broadcastId: poll!.id,
        label,
        displayOrder,
      })),
    )
    .returning({ id: broadcastOption.id });

  const to = recipients(ctx, residents, barangayIds);
  await ctx.tx.insert(broadcastDelivery).values(
    to.map((r) => ({
      broadcastId: poll!.id,
      residentId: r.id,
      channel: r.channel,
      status: 'sent' as const,
      sentAt: later(sentAt, 1),
    })),
  );

  // A responder turns the "need help" answer into a report to act on.
  const asker = residents[survey.escalate];
  const { id: escalatedId } = await new IntakeRepository(db).insertReport(
    {
      residentId: asker.id,
      sourceChannel: asker.channel,
      incidentTypeId: ctx.incidentTypes.get('flood')!.id,
      severity: 'high',
      barangayId: barangayOf(ctx, asker.barangay!).id,
      locationText: asker.barangay,
      incidentAt: later(sentAt, 40),
    },
    ctx.tx,
  );
  await ctx.tx
    .update(report)
    .set({ createdAt: later(sentAt, 40), updatedAt: later(sentAt, 40) })
    .where(eq(report.id, escalatedId));

  await ctx.tx.insert(broadcastResponse).values(
    Object.entries(survey.responses).map(([key, option], n) => ({
      broadcastId: poll!.id,
      residentId: residents[key as ResidentKey].id,
      selectedOptionId: options[option]!.id,
      respondedAt: later(sentAt, 15 + n * 10),
      escalatedReportId: key === survey.escalate ? escalatedId : null,
    })),
  );
}
