import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  confidenceOf,
  type IntakeField,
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
import { InfoService } from '../info/info.service.js';
import {
  ACCEPT_CONFIDENCE,
  type ClassifiedMessage,
  MESSAGE_CLASSIFIER,
  type MessageClassifier,
} from './classifier.js';
import type { ParsedAnswers } from './intake.repository.js';
import { IntakeService } from './intake.service.js';
import {
  firstVictimDraft,
  QUESTIONS,
  type QuestionDeps,
  type Turn,
  VICTIM_STEPS,
  type VictimDraft,
} from './questions.js';

export const RECEIVED_REPLY =
  'We received your report. MDRRMO responders can see it now.';
export const DONE_REPLY =
  'Thank you. Responders have your report and may call you for details.';
export const FOLLOW_UP_REPLY =
  'Added to your report. Tap "New report" if this is a different incident.';

/** Starts another report, as a tap or typed in any case. */
export const NEW_REPORT_CHOICE = 'New report';

/** What chat remembers between a resident's messages. */
export interface IntakeState {
  /** The person being asked about; null between rounds of questions. */
  victim?: VictimDraft | null;
}

/** The Chat SDK thread state intake reads and writes. */
export type IntakeThread = Pick<Thread<IntakeState>, 'state' | 'setState'>;

/**
 * Turns residents' chat messages into reports, then asks for the details the
 * report still lacks, one at a time. A conversation's first message is
 * classified: a question about MDRRMO is answered by the info module and
 * starts no report. Otherwise the message's fields are parsed, so only what
 * the classifier isn't sure of is asked. A message that isn't a report's first is
 * read as the answer to the question asked last. Sending
 * {@link NEW_REPORT_CHOICE} starts another report.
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
  ) {
    this.deps = { intake, barangays, geocoding };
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
    const newReport = text.toLowerCase() === NEW_REPORT_CHOICE.toLowerCase();
    // Only a conversation's first message can be something other than a report.
    const first =
      !newReport && !(await intake.hasOpenReport(recorded.residentId, channel));
    let classified: ClassifiedMessage | null = null;
    if (first && text) {
      classified = await this.classify(text);
      if (
        classified?.intent.value === 'question' &&
        classified.intent.confidence >= ACCEPT_CONFIDENCE
      ) {
        return this.answerQuestion(channel, recorded.residentId, text);
      }
    }

    const { reportId, created } = await intake.receiveMessage({
      ...recorded,
      channel,
      newReport,
    });
    const turn = { channel, residentId: recorded.residentId, reportId };

    if (created) {
      // TODO(#33): reply through confirmReport once it lands.
      await this.reply(turn, RECEIVED_REPLY);
      if (first) {
        // The first message was already classified; a failed read falls back
        // to the guided form instead of paying for a second call.
        if (classified) {
          await this.saveClassified(
            turn,
            classified.fields,
            await intake.missingFields(reportId),
          );
        }
      }
      return this.askNext(turn, thread);
    }

    // A draft from an older report is stale and ignored.
    const draft = (await thread.state)?.victim;
    if (draft?.reportId === reportId) {
      return this.answerVictim(turn, thread, draft, text);
    }

    const missing = await intake.missingFields(reportId);
    const [field] = missing;
    // Thanked already; later messages stay on the report as updates.
    if (!field) return this.finish(turn, FOLLOW_UP_REPLY);
    // Asked before, but the draft expired: start the person over.
    if (field === 'victims') return this.askNext(turn, thread);

    if (
      !(await QUESTIONS[field].answer(text, turn, this.deps)) &&
      // Not an answer, but maybe a description ("may sunog sa simbahan").
      !(await this.fillFromParse(turn, text, missing, false))
    ) {
      // Reread: a failed parse can save before publishing throws.
      const [still] = await intake.missingFields(reportId);
      if (still === field) return this.ask(turn, field, QUESTIONS[field].retry);
    }
    // Rechecked, since an answer can add a field ("Yes" asks for victims).
    await this.askNext(turn, thread);
  }

  /**
   * Classifies a description and saves what the classifier is sure of into the
   * `missing` fields, so a mid-intake message can still fill the report.
   * Returns false when classification fails or fills no field. Never throws,
   * so the guided questions still go out.
   */
  private async fillFromParse(
    turn: Turn,
    text: string,
    missing: IntakeField[],
    first: boolean,
  ): Promise<boolean> {
    const classified = await this.classify(text);
    return classified
      ? this.saveClassified(turn, classified.fields, missing, first)
      : false;
  }

  /** Saves a classifier result. Never throws, so the guided form still runs. */
  private async saveClassified(
    turn: Turn,
    fields: ParsedReport,
    missing: IntakeField[],
    first = true,
  ): Promise<boolean> {
    try {
      return await this.applyParse(turn, fields, missing, first);
    } catch (error) {
      this.logger.error(`Applying a parse failed: ${String(error)}`);
      return false;
    }
  }

  /** Classifies a message. Never throws; null means the guided form takes over. */
  private async classify(text: string): Promise<ClassifiedMessage | null> {
    try {
      return await this.classifier.classify(text);
    } catch (error) {
      this.logger.error(`Classifying failed: ${String(error)}`);
      return null;
    }
  }

  private async applyParse(
    turn: Turn,
    parsed: ParsedReport,
    missing: IntakeField[],
    first: boolean,
  ): Promise<boolean> {
    const { intake, barangays, geocoding } = this.deps;
    const sure = <K extends keyof ParsedReport>(field: K) =>
      parsed[field].confidence >= ACCEPT_CONFIDENCE
        ? (parsed[field].value as ParsedReport[K]['value'])
        : null;
    const answers: ParsedAnswers = {};

    const code = sure('incidentType');
    if (code && missing.includes('incidentType')) {
      const types = await intake.incidentTypes();
      answers.incidentTypeId = types.find((t) => t.code === code)?.id;
    }

    // A barangay named in the place first, then the place geocoded. `findIn`
    // only finds names written in the text, so it reads the place even when
    // the classifier is unsure where the place starts and ends. The place is
    // kept even if it doesn't geocode; responders can still read it. Its point
    // is kept only if it agrees with the named barangay.
    if (missing.includes('barangay')) {
      const written = parsed.locationText.value;
      const barangay = written ? await barangays.findIn(written) : null;
      answers.barangayId = barangay?.id;
      const place = sure('locationText');
      if (place) {
        answers.locationText = place;
        const found = await geocoding.geocode(place);
        const agrees = !barangay || found?.barangay?.id === barangay.id;
        if (found?.barangay && agrees) {
          answers.barangayId = found.barangay.id;
          answers.location = found.point;
        }
      }
    }

    const severity = sure('severity');
    if (severity && missing.includes('severity')) answers.severity = severity;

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

  /** Asks the first missing field, or thanks the resident if none is. */
  private async askNext(turn: Turn, thread: IntakeThread) {
    const [next] = await this.deps.intake.missingFields(turn.reportId);
    if (next === 'victims') {
      const draft = firstVictimDraft(turn.reportId);
      await thread.setState({ victim: draft });
      return this.askVictim(turn, draft);
    }
    if (next) return this.ask(turn, next);
    await this.finish(turn, DONE_REPLY);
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

  private async ask(
    turn: Turn,
    field: Exclude<IntakeField, 'victims'>,
    prefix?: string,
  ) {
    const { ask, choices } = QUESTIONS[field];
    await this.reply(turn, withPrefix(ask, prefix), await choices?.(this.deps));
  }

  private askVictim(turn: Turn, draft: VictimDraft, prefix?: string) {
    const { ask, choices } = VICTIM_STEPS[draft.step];
    return this.reply(turn, withPrefix(ask(draft), prefix), choices);
  }

  private finish(turn: Turn, text: string) {
    return this.reply(turn, text, [NEW_REPORT_CHOICE]);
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
      choices: [NEW_REPORT_CHOICE],
    });
  }

  private async reply(turn: Turn, text: string, choices?: string[]) {
    await this.channels.send(turn.residentId, turn.channel, text, {
      reportId: turn.reportId,
      choices,
    });
  }
}

function withPrefix(text: string, prefix?: string) {
  return prefix ? `${prefix} ${text}` : text;
}
