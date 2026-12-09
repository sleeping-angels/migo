import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  APP_NAME,
  confidenceOf,
  type IntakeField,
  matchChoice,
  type MessageIntent,
  type OfficeInfo,
  OPEN_REPORT_MINUTES,
  type ParsedReport,
  type SourceChannel,
} from '@repo/shared';
import type { Thread } from 'chat';
import {
  ChannelsService,
  type RecordedMessage,
} from '../channels/channels.service.js';
import { BarangayService } from '../geo/barangay.service.js';
import { GeocodingService } from '../geo/geocoding.service.js';
import { FeedbackService } from '../feedback/feedback.service.js';
import { resolvePlace } from '../geo/place.js';
import { emergencyLine, InfoService } from '../info/info.service.js';
import {
  EDIT_PROFILE_CHOICE,
  isActiveProfile,
  isEditProfile,
  PROFILE_DONE_CHOICE,
  ProfileChatService,
  type ProfileReply,
  type ProfileState,
} from '../residents/profile-chat.service.js';
import { PrivacyNoticeService } from '../residents/privacy-notice.service.js';
import { ResidentsService } from '../residents/residents.service.js';
import {
  ACCEPT_CONFIDENCE,
  type ClassifiedMessage,
  type ClassifyOptions,
  MESSAGE_CLASSIFIER,
  type MessageClassifier,
  NEW_INCIDENT_CONFIDENCE,
  type OpenReport,
} from './classifier.js';
import type { IntakeAnswers, ParsedAnswers } from './intake.repository.js';
import type { ReviewSummary } from './intake.service.js';
import { IntakeService } from './intake.service.js';
import {
  CANCEL_ASK,
  CANCEL_CHOICES,
  CANCEL_REPORT_CHOICE,
  CANCELLED_REPLY,
  CANT_CANCEL_REPLY,
  CARD_RETRY,
  EDIT_ASK,
  FIELD_LABELS,
  formatChanges,
  isCancel,
  formatReview,
  KEPT_REPLY,
  parseCancel,
  parseEditField,
  parseReviewChoice,
  REVIEW_CHOICES,
  REVIEW_RETRY,
  type ReviewState,
} from './review.js';
import {
  correctPlace,
  keepLandmark,
  firstVictimDraft,
  homePlace,
  QUESTIONS,
  type QuestionDeps,
  type Turn,
  VICTIM_STEPS,
  type VictimDraft,
} from './questions.js';
import { higherSeverity } from './severity.js';

/** The first reply to a new report, ending with the emergency line. */
export function receivedReply(emergency: string) {
  return `We received your report. MDRRMO responders can see it now.\n${emergency}`;
}
export const FOLLOW_UP_REPLY =
  'Added to your report. Tap "New report" if this is a different incident.';
/** A message added to a report a responder already took up. */
export const TAKEN_REPLY =
  'Responders already have your report. We added this to it. Tap "New report" if this is a different incident.';
/** Before {@link receivedReply} when a message is split off to a new report. */
export const SPLIT_REPLY =
  'This looks like a different incident, so I started a new report.';

/**
 * How long a conversation's first message waits for its intent before it's
 * filed as an incident and acknowledged. Covers Clairic, which answers in
 * under a second; a slower result still fills the report's fields.
 */
export const INTENT_DEADLINE_MS = 2_000;

/** Starts another report, as a tap or typed in any case. */
export const NEW_REPORT_CHOICE = 'New report';

/** Asks how the resident's latest report is going, as a tap or typed in any case. */
export const CHECK_STATUS_CHOICE = 'Check status';

/** Sent for "New report"; the answer files the report. */
export const DESCRIBE_ASK = 'What happened, and where?';

/** Greetings and thanks, which start no report. */
const SMALL_TALK = [
  'hi',
  'hello',
  'hey',
  'good morning',
  'good afternoon',
  'good evening',
  'maayong aga',
  'maayong hapon',
  'maayong gab i',
  'thanks',
  'thank you',
  'salamat',
  'ok',
  'okay',
];

function isSmallTalk(text: string) {
  return matchChoice(text, [true], () => SMALL_TALK) !== null;
}

/** Whether an ISO time is recent enough to still be answered. */
function isRecent(iso: string | null | undefined, now = new Date()) {
  return (
    !!iso &&
    now.getTime() - new Date(iso).getTime() < OPEN_REPORT_MINUTES * 60_000
  );
}

/** Whether a message reads as no incident: unclear, naming no type or place. */
function isUnclear(classified: ClassifiedMessage) {
  const sure = sureOf(classified.fields);
  return (
    classified.intent.value === 'unclear' &&
    sure('incidentType') == null &&
    sure('locationText') == null
  );
}

/** Whether a message asks for another report, tapped or typed. */
function isNewReport(text: string) {
  return (
    matchChoice(text, [true], () => [
      NEW_REPORT_CHOICE,
      'another report',
      'bagong report',
    ]) !== null
  );
}

/** Whether a message asks how the latest report is going, tapped or typed. */
function isCheckStatus(text: string) {
  return (
    matchChoice(text, [true], () => [
      CHECK_STATUS_CHOICE,
      'status',
      'report status',
    ]) !== null
  );
}

/** The payload of Messenger's Get Started button, set by `messenger:profile`. */
export const GET_STARTED_PAYLOAD = 'Get started';

/** The reply to Messenger's Get Started, with the saved office name and phone. */
export function greetingReply(office: Pick<OfficeInfo, 'name' | 'phones'>) {
  return `Hi! This is ${APP_NAME}, ${office.name}'s incident line. Tell us what happened and where, or tap a button below.\n${emergencyLine(office)}`;
}

/** The quick replies once a report is confirmed. */
export const FINISH_CHOICES = [
  NEW_REPORT_CHOICE,
  CHECK_STATUS_CHOICE,
  EDIT_PROFILE_CHOICE,
  CANCEL_REPORT_CHOICE,
];

/** Where a message says the incident is. */
type Place = Pick<ParsedAnswers, 'barangayId' | 'locationText' | 'location'>;

/** What chat remembers between a resident's messages. */
export interface IntakeState {
  /** The person being asked about; null between rounds of questions. */
  victim?: VictimDraft | null;
  /** Where the resident is on the review card; null once it's answered. */
  review?: ReviewState | null;
  /** Where the resident is in editing their profile; null when they aren't. */
  profile?: ProfileState | null;
  /** Fields the resident said they can't give on this report, never asked again. */
  skipped?: { reportId: string; fields: IntakeField[] } | null;
  /**
   * When "New report" asked what happened, as an ISO string; the next message
   * files a new report. Null once it's answered.
   */
  describe?: string | null;
  /**
   * The unconfirmed report the profile interrupted, whose questions or review
   * card come back after it; null once the card is shown. Without it, a report
   * the profile completed would read as confirmed.
   */
  resume?: string | null;
}

/** The Chat SDK thread state intake reads and writes. */
export type IntakeThread = Pick<Thread<IntakeState>, 'state' | 'setState'>;

/**
 * Turns residents' chat messages into reports, then asks for the details the
 * report still lacks, one at a time. A conversation's first message is
 * classified: a question about MDRRMO is answered by the info module and
 * starts no report. Otherwise the message's fields are parsed, so only what
 * the classifier isn't sure of is asked. A message that isn't a report's first is
 * read as the answer to the question asked last; one that isn't, or comes
 * after the report is complete, starts a new report if the classifier is
 * sure it's another incident. Once nothing is missing,
 * the resident confirms, edits or cancels the report on a review card.
 * Sending {@link NEW_REPORT_CHOICE} starts another report, and
 * {@link EDIT_PROFILE_CHOICE} lets the resident edit their profile
 * ({@link ProfileChatService}), outside any report. A resident who hasn't
 * seen the privacy notice gets it before any reply.
 */
@Injectable()
export class ChatIntakeService implements OnModuleInit {
  private readonly logger = new Logger(ChatIntakeService.name);
  private readonly deps: QuestionDeps;

  constructor(
    private readonly channels: ChannelsService,
    intake: IntakeService,
    barangays: BarangayService,
    geocoding: GeocodingService,
    @Inject(MESSAGE_CLASSIFIER) private readonly classifier: MessageClassifier,
    private readonly info: InfoService,
    residents: ResidentsService,
    private readonly profiles: ProfileChatService,
    private readonly privacyNotice: PrivacyNoticeService,
    private readonly feedback: FeedbackService,
  ) {
    this.deps = { intake, barangays, geocoding, residents };
  }

  onModuleInit() {
    this.channels.onMessage((thread, message, recorded) =>
      this.handle(
        thread.adapter.name as SourceChannel,
        recorded,
        message.text.trim(),
        thread as unknown as IntakeThread,
      ),
    );
  }

  async handle(
    channel: SourceChannel,
    recorded: RecordedMessage,
    text: string,
    thread: IntakeThread,
  ) {
    const { intake } = this.deps;
    const newReport = isNewReport(text);
    const cancelReport = isCancel(text);
    const { residentId } = recorded;
    await this.privacyNotice.show(residentId, channel);
    // Answered from any step: these start nothing and change no report.
    if (text === GET_STARTED_PAYLOAD) return this.greet(channel, residentId);
    if (isCheckStatus(text)) {
      return this.answerStatus(channel, residentId);
    }
    if (isEditProfile(text)) {
      return this.startProfile(channel, residentId, thread);
    }
    // Undefined until classified; null when classifying failed.
    let classified: ClassifiedMessage | null | undefined;
    const profile = (await thread.state)?.profile;
    if (profile) {
      // "New report" and the "Cancel report" tap always work, and a profile
      // left half-done long ago doesn't swallow a new emergency. A typed
      // "cancel" leaves the profile, as Done does.
      const cancelTap = matchChoice(text, [CANCEL_REPORT_CHOICE], (c) => [c]);
      if (isActiveProfile(profile) && !newReport && !cancelTap) {
        if (cancelReport) {
          const reply = await this.profiles.answer(
            residentId,
            profile,
            PROFILE_DONE_CHOICE,
          );
          if (reply) {
            return this.replyProfile(channel, residentId, thread, reply);
          }
        }
        // A name takes almost any text, so an emergency sent there ("may
        // sunog sa Tacas") is read as one instead, but only when it names
        // what happened. An address is always the address, since a bare
        // place ("sapa-bolho") reads as an incident too.
        if (profile.step === 'field' && profile.field === 'name') {
          classified = await this.classify(text);
        }
        if (!isEmergency(classified ?? null)) {
          const reply = await this.profiles.answer(residentId, profile, text);
          if (reply) {
            return this.replyProfile(channel, residentId, thread, reply);
          }
        }
      }
      // Not a profile answer: handled like any message.
      await thread.setState({ profile: null });
    }
    // "New report" asks for the incident; the next message files it, so no
    // report is ever filed empty.
    const { describe } = (await thread.state) ?? {};
    if (describe) await thread.setState({ describe: null });
    if (newReport) {
      await thread.setState({ describe: new Date().toISOString() });
      await this.channels.send(residentId, channel, DESCRIBE_ASK);
      return;
    }
    const described = isRecent(describe) && !!text && !cancelReport;
    // Only a conversation's first message can be something other than a report.
    let first =
      described || !(await intake.hasOpenReport(recorded.residentId, channel));
    // The report went quiet but may still be pending, so the tap can still
    // cancel it. Never start a report from the tap meant to cancel one.
    if (first && cancelReport) {
      const reportId = await intake.reopenToCancel({ ...recorded, channel });
      if (!reportId) {
        await this.channels.send(
          recorded.residentId,
          channel,
          CANT_CANCEL_REPLY,
          { choices: [NEW_REPORT_CHOICE, CHECK_STATUS_CHOICE] },
        );
        return;
      }
      await thread.setState({
        review: { reportId, step: 'cancel', confirmed: true },
      });
      return this.reply(
        { channel, residentId: recorded.residentId, reportId },
        CANCEL_ASK,
        Object.values(CANCEL_CHOICES),
      );
    }
    // Past the open window, the report the resident last wrote about is still
    // theirs: a message goes on it unless it's another incident.
    if (first && text && !described) {
      const recent = await intake.recentReport(residentId, channel);
      const onReport = recent && (await this.classifyOnReport(text, recent.id));
      if (isSure(onReport ?? null, 'question')) {
        return this.answerQuestion(channel, residentId, text);
      }
      if (isSure(onReport ?? null, 'status')) {
        return this.answerStatus(channel, residentId);
      }
      if (isSure(onReport ?? null, 'profile')) {
        return this.startProfile(channel, residentId, thread);
      }
      if (recent && onReport && isNewIncident(onReport)) {
        classified = onReport;
      } else if (recent) {
        await intake.addToReport(recorded, recent);
        if (recent.status !== 'pending') {
          return this.reply(
            { channel, residentId, reportId: recent.id },
            TAKEN_REPLY,
            [NEW_REPORT_CHOICE, CHECK_STATUS_CHOICE],
          );
        }
        // Pending: open to chat again, so its questions or card resume.
        first = false;
      }
    }
    if (!first || !text) classified = null;
    // A classification past the intent deadline, still filling the fields.
    let late: Promise<ClassifiedMessage | null> | undefined;
    if (first && text && !described) {
      // Small talk starts nothing, even with the classifier down.
      if (isSmallTalk(text)) return this.greet(channel, residentId);
    }
    if (first && text) {
      if (classified === undefined) {
        const classifying = this.classify(text);
        const result = await within(classifying, INTENT_DEADLINE_MS);
        if (result === LATE) late = classifying;
        classified = result === LATE ? null : result;
      }
    }
    // After "New report", the message is the incident, whatever it reads as.
    if (first && text && !described && classified) {
      if (isSure(classified, 'question')) {
        return this.answerQuestion(channel, recorded.residentId, text);
      }
      if (isSure(classified, 'profile')) {
        return this.startProfile(channel, residentId, thread);
      }
      if (isSure(classified, 'status')) {
        return this.answerStatus(channel, recorded.residentId);
      }
      // A greeting or thanks files nothing. A failed or late read still
      // files, so an emergency is never held up by the classifier.
      if (isUnclear(classified)) {
        return this.greet(channel, residentId);
      }
    }

    const { reportId, created } = await intake.receiveMessage({
      ...recorded,
      channel,
      newReport: described,
    });
    const turn = { channel, residentId: recorded.residentId, reportId };

    if (created) {
      // The first message was already classified; a failed read falls back
      // to the guided form instead of paying for a second call. A late
      // result's intent is ignored: the report is filed and acknowledged.
      return this.welcome(turn, thread, text, late ?? classified);
    }

    // A draft or review from an older report is stale and ignored.
    const state = await thread.state;
    const review = state?.review?.reportId === reportId ? state.review : null;
    if (review?.step === 'cancel') {
      return this.answerReview(turn, thread, review, text);
    }
    // Cancel works at every step, asked first like the card's Cancel.
    if (cancelReport) {
      const confirmed =
        !review &&
        state?.victim?.reportId !== reportId &&
        state?.resume !== reportId &&
        !(await this.missing(reportId, thread)).length;
      await thread.setState({
        review: { reportId, step: 'cancel', confirmed },
      });
      return this.reply(turn, CANCEL_ASK, Object.values(CANCEL_CHOICES));
    }
    if (state?.victim?.reportId === reportId) {
      return this.answerVictim(turn, thread, state.victim, text);
    }
    if (review) return this.answerReview(turn, thread, review, text);

    const missing = await this.missing(reportId, thread);
    const [field] = missing;
    // The profile completed the report before it was confirmed: the message
    // stays on the report as a detail, and the review card is shown.
    if (!field && state?.resume === reportId) {
      return this.askNext(turn, thread);
    }
    // Confirmed already: fields are the responders' now, and later messages
    // stay on the report as updates.
    if (!field) {
      // An update stays on the report, but a profile change ("my number is
      // new") also opens the profile, and another incident starts a report.
      if (text) {
        const classified = await this.classifyOnReport(text, reportId);
        if (isSure(classified, 'profile')) {
          return this.startProfile(channel, residentId, thread);
        }
        if (classified && isNewIncident(classified)) {
          return this.splitOff(turn, thread, recorded, text, classified);
        }
      }
      return this.finish(turn, FOLLOW_UP_REPLY);
    }
    // Asked before, but the draft expired: start the person over.
    if (field === 'victims') return this.askNext(turn, thread);

    // "Don't know" or "No number": the field stays empty on this report.
    const { skip } = QUESTIONS[field];
    if (skip && matchChoice(text, [true], () => skip.words)) {
      const fields =
        state?.skipped?.reportId === reportId ? state.skipped.fields : [];
      await thread.setState({
        skipped: { reportId, fields: [...fields, field] },
      });
      return this.askNext(turn, thread);
    }
    if (!(await QUESTIONS[field].answer(text, turn, this.deps))) {
      const retry = QUESTIONS[field].retryFor?.(text);
      if (retry) return this.ask(turn, field, retry, true);
      // Not an answer, but maybe a description ("may sunog sa simbahan"),
      // another incident, or a profile change ("bago na number ko"). The
      // report stays open, and its questions resume after the profile's Done.
      const classified = await this.classifyOnReport(text, reportId);
      if (isSure(classified, 'profile')) {
        return this.startProfile(channel, residentId, thread);
      }
      if (classified && isNewIncident(classified)) {
        return this.splitOff(turn, thread, recorded, text, classified);
      }
      if (
        !classified ||
        !(await this.saveClassified(
          turn,
          text,
          classified.fields,
          missing,
          false,
        ))
      ) {
        // Reread: a failed parse can save before publishing throws.
        const [still] = await this.missing(reportId, thread);
        if (still === field) {
          return this.ask(turn, field, QUESTIONS[field].retry, true);
        }
      }
    }
    // Rechecked, since an answer can add a field ("Yes" asks for victims).
    await this.askNext(turn, thread);
  }

  /**
   * Replies to a report's first message, saves what `classifying` read from
   * it, and asks what's still missing. A pending classification is awaited
   * after the reply, so it never holds up the acknowledgment.
   */
  private async welcome(
    turn: Turn,
    thread: IntakeThread,
    text: string,
    classifying:
      ClassifiedMessage | null | undefined | Promise<ClassifiedMessage | null>,
    prefix?: string,
  ) {
    const received = receivedReply(await this.info.emergencyLine());
    await this.reply(turn, withPrefix(received, prefix));
    const classified = await classifying;
    if (classified) {
      await this.saveClassified(
        turn,
        text,
        classified.fields,
        await this.missing(turn.reportId, thread),
      );
    }
    return this.askNext(turn, thread);
  }

  /**
   * Moves a message about another incident off the open report to a new
   * one, as "New report" would have, filled from its classification.
   */
  private async splitOff(
    turn: Turn,
    thread: IntakeThread,
    recorded: RecordedMessage,
    text: string,
    classified: ClassifiedMessage,
  ) {
    const { reportId } = await this.deps.intake.receiveMessage({
      ...recorded,
      channel: turn.channel,
      newReport: true,
    });
    return this.welcome(
      { ...turn, reportId },
      thread,
      text,
      classified,
      SPLIT_REPLY,
    );
  }

  /**
   * Classifies a message filed under an open report, asking whether it's
   * another incident. Never throws; without the report, or before it has a
   * type, it isn't asked, so a description sent instead of the type stays.
   */
  private async classifyOnReport(text: string, reportId: string) {
    let openReport: OpenReport | undefined;
    try {
      openReport =
        (await this.deps.intake.openReportSummary(reportId)) ?? undefined;
    } catch (error) {
      this.logger.error(`Reading the report failed: ${String(error)}`);
    }
    return this.classify(text, { openReport });
  }

  /** Saves a classifier result. Never throws, so the guided form still runs. */
  private async saveClassified(
    turn: Turn,
    text: string,
    fields: ParsedReport,
    missing: IntakeField[],
    first = true,
  ): Promise<boolean> {
    try {
      return await this.applyParse(turn, text, fields, missing, first);
    } catch (error) {
      this.logger.error(`Applying a parse failed: ${String(error)}`);
      return false;
    }
  }

  /** Classifies a message. Never throws; null means the guided form takes over. */
  private async classify(
    text: string,
    options?: ClassifyOptions,
  ): Promise<ClassifiedMessage | null> {
    try {
      return await this.classifier.classify(text, options);
    } catch (error) {
      this.logger.error(`Classifying failed: ${String(error)}`);
      return null;
    }
  }

  /** Saves what `parsed`, read from the message `text`, is sure of. */
  private async applyParse(
    turn: Turn,
    text: string,
    parsed: ParsedReport,
    missing: IntakeField[],
    first: boolean,
  ): Promise<boolean> {
    const { intake } = this.deps;
    const sure = sureOf(parsed);
    const answers: ParsedAnswers = {};

    const code = sure('incidentType');
    if (code && missing.includes('incidentType')) {
      const types = await intake.incidentTypes();
      answers.incidentTypeId = types.find((t) => t.code === code)?.id;
    }

    if (missing.includes('barangay')) {
      Object.assign(answers, await this.resolvePlace(turn, text, parsed));
    }

    // Saved even when set: it's never asked, and saving can only raise it.
    const severity = sure('severity');
    if (severity) answers.severity = severity;

    const anyoneHurt = sure('anyoneHurt');
    if (anyoneHurt && missing.includes('anyoneHurt')) {
      answers.anyoneHurt = anyoneHurt;
    }

    if (!Object.values(answers).some((value) => value != null)) return false;

    if (first) {
      const isProxy = sure('isProxy');
      if (isProxy != null) answers.isProxy = isProxy;
      const incidentAt = sure('incidentAt');
      if (incidentAt) answers.incidentAt = new Date(incidentAt);
    }
    await intake.saveParse(turn.reportId, {
      ...answers,
      parsedAutomatically: true,
      parseConfidence: confidenceOf(parsed),
    });
    return true;
  }

  /**
   * The place a message names, through {@link resolvePlace}. The place is
   * read at any confidence for its barangay, since the classifier may be
   * unsure only where it starts and ends, but saved and geocoded only when
   * it's sure. The place is kept even if it doesn't geocode; responders can
   * still read it. A place the classifier is sure is the resident's home
   * ("sa balay namon") takes their profile's address, unless the message
   * names a barangay; with no address on the profile, it's asked as usual.
   */
  private async resolvePlace(
    turn: Turn,
    text: string,
    parsed: ParsedReport,
  ): Promise<Place> {
    const sure = sureOf(parsed);
    const place = sure('locationText');
    const resolved = await resolvePlace(
      text,
      { written: parsed.locationText.value, place },
      this.deps,
    );
    if (sure('atHome') && !resolved.named) {
      const home = await homePlace(turn.residentId, this.deps);
      if (home) return home;
    }
    return {
      barangayId: resolved.barangayId ?? undefined,
      ...(place && { locationText: place }),
      ...(resolved.location && { location: resolved.location }),
    };
  }

  /**
   * Reads a message at the review card as a correction ("baha pala, hindi
   * sunog") and saves the fields the classifier is sure of that differ from
   * the report's. Returns what changed, as the resident sees it, or null when
   * nothing did, so the message stays a detail. People and the contact number
   * are never changed this way. Never throws.
   */
  private async correctFromText(
    turn: Turn,
    text: string,
  ): Promise<string | null> {
    if (!text) return null;
    const { intake } = this.deps;
    let before: ReviewSummary;
    try {
      before = await intake.reviewSummary(turn.reportId);
    } catch (error) {
      this.logger.error(`Reading the report failed: ${String(error)}`);
      return null;
    }
    // Clairic takes no context; the Gemini fallback reads it.
    const classified = await this.classify(text, {
      context: correctionContext(before),
    });
    if (
      !classified ||
      (['question', 'status'].includes(classified.intent.value) &&
        classified.intent.confidence >= ACCEPT_CONFIDENCE)
    ) {
      return null;
    }
    try {
      const sure = sureOf(classified.fields);
      const answers: IntakeAnswers = {};

      const code = sure('incidentType');
      const type =
        code && (await intake.incidentTypes()).find((t) => t.code === code);
      if (type && type.id !== before.incidentTypeId) {
        answers.incidentTypeId = type.id;
      }

      const place = await correctPlace(
        text,
        classified.fields.locationText.value,
        sure('locationText'),
        before.barangayId,
        this.deps,
      );
      if (
        place &&
        (place.barangayId !== before.barangayId ||
          (place.locationText && place.locationText !== before.locationText))
      ) {
        Object.assign(answers, place);
      }

      // Only a worse severity counts; the card doesn't show it.
      const severity = sure('severity');
      if (
        severity &&
        higherSeverity(severity, before.severity) !== before.severity
      ) {
        answers.severity = severity;
      }

      const anyoneHurt = sure('anyoneHurt');
      if (anyoneHurt && anyoneHurt !== before.anyoneHurt) {
        answers.anyoneHurt = anyoneHurt;
      }

      if (!Object.keys(answers).length) return null;
      await intake.answer(turn.reportId, answers);
      return formatChanges(before, await intake.reviewSummary(turn.reportId));
    } catch (error) {
      this.logger.error(`Applying a correction failed: ${String(error)}`);
      return null;
    }
  }

  /**
   * Asks the first missing field, or shows the review card if none is.
   * `prefix` goes before either, such as what a correction changed.
   */
  private async askNext(turn: Turn, thread: IntakeThread, prefix?: string) {
    const [next] = await this.missing(turn.reportId, thread);
    if (next === 'victims') {
      const draft = firstVictimDraft(turn.reportId);
      await thread.setState({ victim: draft });
      return this.askVictim(turn, draft, prefix);
    }
    if (next) return this.ask(turn, next, prefix);
    await this.showReview(turn, thread, prefix);
  }

  /** Sums up the report and offers Confirm, Edit and Cancel. */
  private async showReview(turn: Turn, thread: IntakeThread, prefix?: string) {
    const summary = await this.deps.intake.reviewSummary(turn.reportId);
    await thread.setState({
      review: { reportId: turn.reportId, step: 'card' },
      resume: null,
    });
    await this.reply(
      turn,
      withPrefix(formatReview(summary), prefix),
      Object.values(REVIEW_CHOICES),
    );
  }

  /**
   * Applies a correction typed anywhere on the review card, then asks what
   * it made missing or shows the card again. False if it changed nothing.
   */
  private async applyCorrection(
    turn: Turn,
    thread: IntakeThread,
    text: string,
  ): Promise<boolean> {
    const changes = await this.correctFromText(turn, text);
    if (!changes) return false;
    await thread.setState({ review: null });
    await this.askNext(turn, thread, changes);
    return true;
  }

  /**
   * Reads a reply to the review card or one of its follow-ups. Edit asks the
   * picked field again, then shows the card again. Cancel asks first, since
   * one wrong tap could drop a real emergency. Typed text that isn't the
   * step's answer is read as a correction to any field.
   */
  private async answerReview(
    turn: Turn,
    thread: IntakeThread,
    review: ReviewState,
    text: string,
  ) {
    const { reportId } = turn;
    switch (review.step) {
      case 'card': {
        const choice = parseReviewChoice(text);
        if (choice === 'confirm') {
          await thread.setState({ review: null });
          return this.finish(turn, await this.feedback.confirmReport(reportId));
        }
        if (choice === 'edit') {
          await thread.setState({ review: { reportId, step: 'pick' } });
          return this.reply(turn, EDIT_ASK, Object.values(FIELD_LABELS));
        }
        if (choice === 'cancel') {
          await thread.setState({ review: { reportId, step: 'cancel' } });
          return this.reply(turn, CANCEL_ASK, Object.values(CANCEL_CHOICES));
        }
        if (await this.applyCorrection(turn, thread, text)) return;
        // Not a correction: it stays on the report as a detail.
        return this.reply(turn, CARD_RETRY, Object.values(REVIEW_CHOICES));
      }
      case 'pick': {
        const field = parseEditField(text);
        if (!field) {
          if (await this.applyCorrection(turn, thread, text)) return;
          return this.reply(
            turn,
            withPrefix(EDIT_ASK, REVIEW_RETRY),
            Object.values(FIELD_LABELS),
          );
        }
        await thread.setState({ review: { reportId, step: 'edit', field } });
        return this.ask(turn, field);
      }
      case 'edit': {
        const { field } = review;
        if (!(await QUESTIONS[field].answer(text, turn, this.deps, true))) {
          const retry = QUESTIONS[field].retryFor?.(text);
          if (retry) return this.ask(turn, field, retry);
          // Corrections never change the contact number, so a malformed one
          // gets its retry without waiting on the classifier.
          if (
            field !== 'contactNumber' &&
            (await this.applyCorrection(turn, thread, text))
          ) {
            return;
          }
          if (
            field !== 'barangay' ||
            !(await keepLandmark(text, turn, this.deps))
          ) {
            return this.ask(turn, field, QUESTIONS[field].retry);
          }
        }
        await thread.setState({ review: null });
        // A new answer can add a question ("Yes" asks about each person).
        return this.askNext(turn, thread);
      }
      case 'cancel': {
        const cancel = parseCancel(text);
        // After Confirm, anything else is an update, as it would be without
        // the question.
        if (cancel === null && review.confirmed) {
          await thread.setState({ review: null });
          return this.finish(turn, FOLLOW_UP_REPLY);
        }
        if (cancel === null) {
          return this.reply(
            turn,
            withPrefix(CANCEL_ASK, REVIEW_RETRY),
            Object.values(CANCEL_CHOICES),
          );
        }
        if (!cancel && review.confirmed) {
          await thread.setState({ review: null });
          return this.finish(turn, KEPT_REPLY);
        }
        await thread.setState({ review: null });
        // Back to the question they were on, or the card.
        if (!cancel) {
          const victim = (await thread.state)?.victim;
          if (victim?.reportId === reportId) {
            return this.askVictim(turn, victim);
          }
          return this.askNext(turn, thread);
        }
        const cancelled = await this.deps.intake.cancelReport(reportId);
        return this.reply(
          turn,
          cancelled ? CANCELLED_REPLY : CANT_CANCEL_REPLY,
          [NEW_REPORT_CHOICE, CHECK_STATUS_CHOICE],
        );
      }
    }
  }

  private async answerVictim(
    turn: Turn,
    thread: IntakeThread,
    draft: VictimDraft,
    text: string,
  ) {
    const step = VICTIM_STEPS[draft.step];
    // Locked from rereading the draft to saving the next one: two quick
    // messages could otherwise both answer "How are they hurt?" and save the
    // same person twice.
    const answered = await this.deps.intake.withVictimLock(
      turn.reportId,
      async () => {
        const current = (await thread.state)?.victim;
        if (current?.step !== draft.step || current.saved !== draft.saved) {
          return null;
        }
        const next = await step.answer(text, draft, this.deps);
        if (next !== undefined) await thread.setState({ victim: next });
        return { next };
      },
    );
    // An earlier message answered it; this one stays on the report.
    if (!answered) return;
    const { next } = answered;
    if (next === undefined) return this.askVictim(turn, draft, step.retry);
    if (next) return this.askVictim(turn, next);
    await this.askNext(turn, thread);
  }

  /** Asks a field; `retrying` after an answer that didn't fit, offering its skip. */
  private async ask(
    turn: Turn,
    field: Exclude<IntakeField, 'victims'>,
    prefix?: string,
    retrying = false,
  ) {
    const { ask, choices, skip } = QUESTIONS[field];
    const taps = (await choices?.(this.deps)) ?? [];
    if (retrying && skip) taps.push(skip.label);
    await this.reply(
      turn,
      withPrefix(ask, prefix),
      taps.length ? taps : undefined,
    );
  }

  /** The report's missing fields, less those skipped on it. */
  private async missing(reportId: string, thread: IntakeThread) {
    const fields = await this.deps.intake.missingFields(reportId);
    const { skipped } = (await thread.state) ?? {};
    if (skipped?.reportId !== reportId) return fields;
    return fields.filter((field) => !skipped.fields.includes(field));
  }

  private askVictim(turn: Turn, draft: VictimDraft, prefix?: string) {
    const { ask, choices } = VICTIM_STEPS[draft.step];
    return this.reply(turn, withPrefix(ask(draft), prefix), choices);
  }

  /**
   * Replies after Confirm, offering another report, its status, the
   * profile, or cancelling this one.
   */
  private finish(turn: Turn, text: string) {
    return this.reply(turn, text, FINISH_CHOICES);
  }

  /**
   * Tells the resident how their newest report is going (feedback). Starts no
   * report, so they can tap "New report" for another incident.
   */
  private async answerStatus(channel: SourceChannel, residentId: string) {
    const answer = await this.feedback.statusReply(residentId);
    await this.channels.send(residentId, channel, answer, {
      choices: [NEW_REPORT_CHOICE, EDIT_PROFILE_CHOICE],
    });
  }

  /**
   * Opens profile editing: its first question, or the card. An open report
   * still being asked about or on its review card is kept in
   * {@link IntakeState.resume}.
   */
  private async startProfile(
    channel: SourceChannel,
    residentId: string,
    thread: IntakeThread,
  ) {
    const { intake } = this.deps;
    const state = await thread.state;
    const reportId = await intake.openReport(residentId, channel);
    const unconfirmed =
      !!reportId &&
      (state?.resume === reportId ||
        (state?.review?.reportId === reportId &&
          !(state.review.step === 'cancel' && state.review.confirmed)) ||
        (await this.missing(reportId, thread)).length > 0);
    await thread.setState({ resume: unconfirmed ? reportId : null });
    const reply = await this.profiles.start(residentId);
    return this.replyProfile(channel, residentId, thread, reply);
  }

  /**
   * Sends a profile step's reply and saves where the resident is. After Done,
   * an unconfirmed report gets its next question or its review card, so the
   * resident picks up where they left off.
   */
  private async replyProfile(
    channel: SourceChannel,
    residentId: string,
    thread: IntakeThread,
    reply: ProfileReply,
  ) {
    await thread.setState({ profile: reply.state });
    if (!reply.state) {
      const { intake } = this.deps;
      const reportId = await intake.openReport(residentId, channel);
      if (!reportId) {
        // Edit profile again, in case they missed a detail.
        await this.channels.send(residentId, channel, reply.text, {
          choices: [NEW_REPORT_CHOICE, EDIT_PROFILE_CHOICE],
        });
        return;
      }
      const turn = { channel, residentId, reportId };
      if (
        (await thread.state)?.resume === reportId ||
        (await this.missing(reportId, thread)).length
      ) {
        return this.askNext(turn, thread, reply.text);
      }
      // Confirmed already, so it can still be cancelled.
      return this.finish(turn, reply.text);
    }
    await this.channels.send(residentId, channel, reply.text, {
      choices: reply.choices,
    });
  }

  /** Greets with what MIGO is for and the hotline, starting no report. */
  private async greet(channel: SourceChannel, residentId: string) {
    const greeting = greetingReply(await this.info.office());
    await this.channels.send(residentId, channel, greeting, {
      choices: [NEW_REPORT_CHOICE, CHECK_STATUS_CHOICE, EDIT_PROFILE_CHOICE],
    });
  }

  /**
   * Answers a general question instead of starting a report. The resident can
   * tap "New report" if they meant to report an incident after all.
   */
  private async answerQuestion(
    channel: SourceChannel,
    residentId: string,
    question: string,
  ) {
    const answer = await this.info.answer(question);
    await this.channels.send(residentId, channel, answer, {
      choices: [NEW_REPORT_CHOICE, EDIT_PROFILE_CHOICE],
    });
  }

  private async reply(turn: Turn, text: string, choices?: string[]) {
    await this.channels.send(turn.residentId, turn.channel, text, {
      reportId: turn.reportId,
      choices,
    });
  }
}

/**
 * What a correction's classifier reads first: the report as the resident
 * checked it, and that the message changes it.
 */
function correctionContext(summary: ReviewSummary) {
  return `The resident already sent this report and is now correcting it. ${formatReview(summary)}

Read their message as a correction to it. Answer only the fields the message says were wrong, and null for the rest. New details about the same incident, such as someone trapped or the water rising, don't change its type. A place they give, like a landmark, is in the report's barangay unless they name another barangay.`;
}

const LATE = Symbol('late');

/** `promise`'s result, or {@link LATE} if it takes longer than `ms`. */
async function within<T>(
  promise: Promise<T>,
  ms: number,
): Promise<T | typeof LATE> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(() => resolve(LATE), ms);
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether the classifier is sure the message is an incident of a known type. */
function isEmergency(classified: ClassifiedMessage | null): boolean {
  return (
    !!classified &&
    isSure(classified, 'incident') &&
    sureOf(classified.fields)('incidentType') != null
  );
}

/** Whether the classifier is sure the message is `intent`. */
function isSure(
  classified: ClassifiedMessage | null,
  intent: MessageIntent,
): boolean {
  return (
    classified?.intent.value === intent &&
    classified.intent.confidence >= ACCEPT_CONFIDENCE
  );
}

/**
 * Whether the classifier is sure the message is another incident: not a
 * question about MDRRMO or a report, and sure of a type or place, since only
 * those make an incident new.
 */
function isNewIncident(classified: ClassifiedMessage): boolean {
  const sure = sureOf(classified.fields);
  return (
    classified.newIncident.value === true &&
    classified.newIncident.confidence >= NEW_INCIDENT_CONFIDENCE &&
    !isSure(classified, 'question') &&
    !isSure(classified, 'status') &&
    (sure('incidentType') != null || sure('locationText') != null)
  );
}

/** A parsed field's value if the classifier is sure of it, else null. */
function sureOf(parsed: ParsedReport) {
  return <K extends keyof ParsedReport>(field: K) =>
    parsed[field].confidence >= ACCEPT_CONFIDENCE
      ? (parsed[field].value as ParsedReport[K]['value'])
      : null;
}

/** `prefix` before `text`; a multi-line one, like a list of changes, as its own paragraph. */
function withPrefix(text: string, prefix?: string) {
  if (!prefix) return text;
  return prefix.includes('\n') ? `${prefix}\n\n${text}` : `${prefix} ${text}`;
}
