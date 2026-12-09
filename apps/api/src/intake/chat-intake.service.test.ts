import {
  defaultOfficeInfo,
  DONT_KNOW,
  type IntakeField,
  type ParsedReport,
  PROXY_LABELS,
} from '@repo/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChannelsService } from '../channels/channels.service.js';
import type { BarangayService } from '../geo/barangay.service.js';
import type { FeedbackService } from '../feedback/feedback.service.js';
import type { GeocodingService } from '../geo/geocoding.service.js';
import { emergencyLine, type InfoService } from '../info/info.service.js';
import {
  EDIT_PROFILE_CHOICE,
  PROFILE_SAVED_REPLY,
  type ProfileChatService,
  type ProfileState,
} from '../residents/profile-chat.service.js';
import type { PrivacyNoticeService } from '../residents/privacy-notice.service.js';
import type { ResidentsService } from '../residents/residents.service.js';
import type { ClassifiedMessage } from './classifier.js';
import {
  ChatIntakeService,
  DESCRIBE_ASK,
  FINISH_CHOICES,
  FOLLOW_UP_REPLY,
  GET_STARTED_PAYLOAD,
  greetingReply,
  INTENT_DEADLINE_MS,
  NEW_REPORT_CHOICE,
  type IntakeState,
  receivedReply,
  SPLIT_REPLY,
  TAKEN_REPLY,
} from './chat-intake.service.js';
import type { IntakeService, ReviewSummary } from './intake.service.js';
import {
  COMMON_CONDITIONS,
  firstVictimDraft,
  NO_HOME_RETRY,
  NO_NUMBER,
  QUESTIONS,
  VICTIM_STEPS,
  type VictimDraft,
} from './questions.js';

/** Saved office info that differs from the defaults, so replies must read it. */
const office = {
  ...defaultOfficeInfo,
  name: 'MDRRMO Miagao (edited)',
  phone: '(033) 111-2222',
};
const EMERGENCY_LINE = emergencyLine(office);
const RECEIVED_REPLY = receivedReply(EMERGENCY_LINE);
const GREETING_REPLY = greetingReply(office);
import {
  CANCEL_ASK,
  CANCEL_CHOICES,
  CANCELLED_REPLY,
  CANT_CANCEL_REPLY,
  CARD_RETRY,
  EDIT_ASK,
  FIELD_LABELS,
  formatReview,
  KEPT_REPLY,
  REVIEW_CHOICES,
  REVIEW_RETRY,
  type ReviewState,
} from './review.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const ALL: IntakeField[] = [
  'incidentType',
  'barangay',
  'anyoneHurt',
  'victims',
  'contactNumber',
  'isProxy',
];

describe('ChatIntakeService', () => {
  const channels = { onMessage: vi.fn(), send: vi.fn() };
  const intake = {
    receiveMessage: vi.fn(),
    hasOpenReport: vi.fn(),
    openReport: vi.fn(),
    missingFields: vi.fn(),
    answer: vi.fn(),
    addVictims: vi.fn(),
    saveParse: vi.fn(),
    withVictimLock: vi.fn(),
    incidentTypes: vi.fn(),
    reviewSummary: vi.fn(),
    cancelReport: vi.fn(),
    reopenToCancel: vi.fn(),
    openReportSummary: vi.fn(),
    recentReport: vi.fn(),
    addToReport: vi.fn(),
  };
  const barangays = {
    findByName: vi.fn(),
    findIn: vi.fn(),
    mentionedIn: vi.fn(),
  };
  const geocoding = { geocode: vi.fn() };
  const classifier = { classify: vi.fn() };
  const info = {
    answer: vi.fn(),
    office: () => Promise.resolve(office),
    emergencyLine: () => Promise.resolve(EMERGENCY_LINE),
  };
  const residents = { saveDetails: vi.fn(), details: vi.fn() };
  const profiles = { start: vi.fn(), answer: vi.fn() };
  const privacyNotice = { show: vi.fn() };
  const feedback = { confirmReport: vi.fn(), statusReply: vi.fn() };
  const service = new ChatIntakeService(
    channels as unknown as ChannelsService,
    intake as unknown as IntakeService,
    barangays as unknown as BarangayService,
    geocoding as unknown as GeocodingService,
    classifier,
    info as unknown as InfoService,
    residents as unknown as ResidentsService,
    profiles as unknown as ProfileChatService,
    privacyNotice as unknown as PrivacyNoticeService,
    feedback as unknown as FeedbackService,
  );
  const recorded = {
    residentId: 'resident-1',
    messageId: 'msg-1',
    firstContact: false,
  };
  const options = { reportId: 'report-1' };

  /** Every field null at full confidence, with `fields` overriding. */
  const parsed = (fields: Partial<ParsedReport> = {}): ParsedReport => ({
    incidentType: { value: null, confidence: 1 },
    severity: { value: null, confidence: 1 },
    locationText: { value: null, confidence: 1 },
    atHome: { value: null, confidence: 1 },
    incidentAt: { value: null, confidence: 1 },
    isProxy: { value: null, confidence: 1 },
    anyoneHurt: { value: null, confidence: 1 },
    ...fields,
  });

  /** A classified incident the classifier is `confidence` sure is a new one. */
  const newIncident = (
    fields: Partial<ParsedReport> = {},
    confidence = 0.9,
  ): ClassifiedMessage => ({
    ...classified(fields),
    newIncident: { value: true, confidence },
  });

  /** A classified incident, unless `intent` says otherwise. */
  const classified = (
    fields: Partial<ParsedReport> = {},
    intent: ClassifiedMessage['intent']['value'] = 'incident',
    confidence = 1,
  ): ClassifiedMessage => ({
    intent: { value: intent, confidence },
    newIncident: { value: null, confidence: 1 },
    fields: parsed(fields),
  });

  /** A Chat SDK thread holding `state`, which `setState` merges into. */
  const threadWith = (initial: IntakeState | null = null) => {
    let state = initial;
    return {
      get state() {
        return Promise.resolve(state);
      },
      setState: vi.fn((next: IntakeState) => {
        state = { ...state, ...next };
        return Promise.resolve();
      }),
    };
  };
  let thread = threadWith();

  /** Mid-questions about a person, at `draft.step`. */
  const asking = (draft: Partial<VictimDraft>) => {
    thread = threadWith({
      victim: { ...firstVictimDraft('report-1'), ...draft },
    });
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: false,
    });
  };

  const summary: ReviewSummary = {
    incidentTypeId: 'type-fire',
    incidentType: 'Fire',
    barangayId: 'brgy-1',
    barangay: 'Kirayan Sur',
    locationText: 'near the plaza',
    severity: 'high',
    anyoneHurt: 'yes',
    victimCount: 2,
    contactNumber: '09171234567',
    isProxy: false,
  };

  /** At the review card, or the step after it. */
  const reviewing = (review: Partial<ReviewState> = {}) => {
    thread = threadWith({
      review: { reportId: 'report-1', step: 'card', ...review } as ReviewState,
    });
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: false,
    });
  };

  /** The texts the bot sent, in order. */
  const sent = () => channels.send.mock.calls.map((call) => call[2] as string);

  /** Fields missing before the message, then after its answer is saved. */
  const followUp = (
    missing: IntakeField[],
    after: IntakeField[] = missing.slice(1),
  ) => {
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: false,
    });
    intake.missingFields
      .mockReset()
      .mockResolvedValueOnce(missing)
      .mockResolvedValueOnce(after);
  };

  beforeEach(() => {
    thread = threadWith();
    // Most tests are mid-conversation; first-message tests opt out.
    intake.hasOpenReport.mockResolvedValue(true);
    // Runs one locked call at a time, like the advisory lock.
    let held = Promise.resolve();
    intake.withVictimLock.mockImplementation(
      (_reportId: string, fn: () => Promise<unknown>) => {
        const run = held.then(fn);
        held = run.then(
          () => undefined,
          () => undefined,
        );
        return run;
      },
    );
    intake.incidentTypes.mockResolvedValue([
      { id: 'type-fire', code: 'fire', name: 'Fire' },
      { id: 'type-flood', code: 'flood', name: 'Flood' },
    ]);
    intake.reviewSummary.mockResolvedValue(summary);
  });

  afterEach(() => vi.resetAllMocks());

  it('handles every resident message', async () => {
    followUp([]);
    service.onModuleInit();
    const [handler] = channels.onMessage.mock.calls[0]!;
    await handler(
      { adapter: { name: 'messenger' } },
      { text: ' hi ' },
      recorded,
    );
    expect(intake.receiveMessage).toHaveBeenCalledWith({
      ...recorded,
      channel: 'messenger',
      newReport: false,
    });
  });

  it('acknowledges a new report and asks the first question', async () => {
    intake.hasOpenReport.mockResolvedValue(false);
    classifier.classify.mockResolvedValue(classified());
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: true,
    });
    intake.missingFields.mockResolvedValue(ALL);

    await service.handle('messenger', recorded, 'may sunog', thread);

    expect(sent()).toEqual([RECEIVED_REPLY, QUESTIONS.incidentType.ask]);
    expect(channels.send).toHaveBeenLastCalledWith(
      'resident-1',
      'messenger',
      QUESTIONS.incidentType.ask,
      { ...options, choices: ['Fire', 'Flood'] },
    );
    expect(intake.answer).not.toHaveBeenCalled();
  });

  it('shows the privacy notice before replying', async () => {
    intake.hasOpenReport.mockResolvedValue(false);
    classifier.classify.mockResolvedValue(classified());
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: true,
    });
    intake.missingFields.mockResolvedValue(ALL);

    await service.handle('messenger', recorded, 'may sunog', thread);

    expect(privacyNotice.show).toHaveBeenCalledWith('resident-1', 'messenger');
    expect(privacyNotice.show.mock.invocationCallOrder[0]).toBeLessThan(
      channels.send.mock.invocationCallOrder[0]!,
    );
  });

  it('answers a general question instead of starting a report', async () => {
    intake.hasOpenReport.mockResolvedValue(false);
    classifier.classify.mockResolvedValue(classified({}, 'question'));
    info.answer.mockResolvedValue('MDRRMO Miagao is at the Municipal Hall.');

    await service.handle('messenger', recorded, 'Saan ang opisina?', thread);

    expect(info.answer).toHaveBeenCalledWith('Saan ang opisina?');
    expect(intake.receiveMessage).not.toHaveBeenCalled();
    expect(intake.saveParse).not.toHaveBeenCalled();
    expect(channels.send).toHaveBeenCalledExactlyOnceWith(
      'resident-1',
      'messenger',
      'MDRRMO Miagao is at the Municipal Hall.',
      { choices: [NEW_REPORT_CHOICE, EDIT_PROFILE_CHOICE] },
    );
  });

  it('tells the resident how their report is going when they ask', async () => {
    intake.hasOpenReport.mockResolvedValue(false);
    classifier.classify.mockResolvedValue(classified({}, 'status'));
    feedback.statusReply.mockResolvedValue('Responders are on their way.');

    await service.handle('messenger', recorded, 'May darating na ba?', thread);

    expect(feedback.statusReply).toHaveBeenCalledWith('resident-1');
    expect(intake.receiveMessage).not.toHaveBeenCalled();
    expect(channels.send).toHaveBeenCalledExactlyOnceWith(
      'resident-1',
      'messenger',
      'Responders are on their way.',
      { choices: [NEW_REPORT_CHOICE, EDIT_PROFILE_CHOICE] },
    );
  });

  it('greets on Get Started with the hotline and starts no report', async () => {
    await service.handle('messenger', recorded, GET_STARTED_PAYLOAD, thread);

    expect(classifier.classify).not.toHaveBeenCalled();
    expect(intake.receiveMessage).not.toHaveBeenCalled();
    expect(sent()).toEqual([GREETING_REPLY]);
    expect(sent()[0]).toContain(office.phones[0]);
  });

  it('answers the Check status tap without classifying or touching a report', async () => {
    intake.hasOpenReport.mockResolvedValue(true);
    feedback.statusReply.mockResolvedValue('Responders are on their way.');

    await service.handle('messenger', recorded, 'check STATUS', thread);

    expect(classifier.classify).not.toHaveBeenCalled();
    expect(intake.receiveMessage).not.toHaveBeenCalled();
    expect(feedback.statusReply).toHaveBeenCalledWith('resident-1');
    expect(sent()).toEqual(['Responders are on their way.']);
  });

  it('starts a report when the question is unsure', async () => {
    intake.hasOpenReport.mockResolvedValue(false);
    classifier.classify.mockResolvedValue(classified({}, 'question', 0.5));
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: true,
    });
    intake.missingFields.mockResolvedValue(ALL);

    await service.handle('messenger', recorded, 'Saan ang opisina?', thread);

    expect(info.answer).not.toHaveBeenCalled();
    expect(intake.receiveMessage).toHaveBeenCalled();
  });

  it('starts a report when classification fails', async () => {
    intake.hasOpenReport.mockResolvedValue(false);
    classifier.classify.mockResolvedValue(null);
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: true,
    });
    intake.missingFields.mockResolvedValue(ALL);

    await service.handle('messenger', recorded, 'may sunog', thread);

    expect(intake.saveParse).not.toHaveBeenCalled();
    expect(sent()).toEqual([RECEIVED_REPLY, QUESTIONS.incidentType.ask]);
  });

  it('greets instead of filing an unclear message', async () => {
    intake.hasOpenReport.mockResolvedValue(false);
    classifier.classify.mockResolvedValue(classified({}, 'unclear'));

    await service.handle('messenger', recorded, 'musta kayo', thread);

    expect(intake.receiveMessage).not.toHaveBeenCalled();
    expect(sent()).toEqual([greetingReply(office)]);
  });

  it('greets small talk without classifying it', async () => {
    intake.hasOpenReport.mockResolvedValue(false);

    await service.handle('messenger', recorded, 'Hello po!', thread);

    expect(classifier.classify).not.toHaveBeenCalled();
    expect(intake.receiveMessage).not.toHaveBeenCalled();
    expect(sent()).toEqual([greetingReply(office)]);
  });

  it('files an unclear message that names a place', async () => {
    intake.hasOpenReport.mockResolvedValue(false);
    classifier.classify.mockResolvedValue(
      classified(
        { locationText: { value: 'Tacas bridge', confidence: 0.9 } },
        'unclear',
      ),
    );
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: true,
    });
    intake.missingFields.mockResolvedValue(ALL);

    await service.handle('messenger', recorded, 'Tacas bridge', thread);

    expect(intake.receiveMessage).toHaveBeenCalled();
  });

  it('does not classify while a report is open', async () => {
    followUp(['anyoneHurt'], []);
    await service.handle('messenger', recorded, 'Yes', thread);
    expect(classifier.classify).not.toHaveBeenCalled();
  });

  describe('classifying a description', () => {
    beforeEach(() => {
      intake.hasOpenReport.mockResolvedValue(false);
      intake.receiveMessage.mockResolvedValue({
        reportId: 'report-1',
        created: true,
      });
      // Before the parse, then after it.
      intake.missingFields
        .mockResolvedValueOnce(ALL)
        .mockResolvedValue(['anyoneHurt']);
    });

    /** What the first message's classification saved. */
    const saved = () => {
      const [reportId, answers] = intake.saveParse.mock.calls[0]!;
      return { reportId, answers };
    };

    it('saves the fields it is sure of, then asks what is missing', async () => {
      barangays.findIn.mockResolvedValue({ id: 'brgy-tacas' });
      barangays.mentionedIn.mockResolvedValue([{ id: 'brgy-tacas' }]);
      geocoding.geocode.mockResolvedValue(null);
      const at = '2026-11-29T09:00:00Z';
      classifier.classify.mockResolvedValue(
        classified({
          incidentType: { value: 'fire', confidence: 0.9 },
          severity: { value: 'high', confidence: 0.5 },
          locationText: { value: 'Tacas', confidence: 0.8 },
          incidentAt: { value: at, confidence: 0.7 },
          isProxy: { value: true, confidence: 0.9 },
        }),
      );

      await service.handle('messenger', recorded, 'may sunog sa Tacas', thread);

      expect(classifier.classify).toHaveBeenCalledWith(
        'may sunog sa Tacas',
        undefined,
      );
      expect(barangays.findIn).toHaveBeenCalledWith('Tacas');
      expect(barangays.mentionedIn).toHaveBeenCalledWith('may sunog sa Tacas');
      const { reportId, answers } = saved();
      expect(reportId).toBe('report-1');
      expect(answers).toEqual({
        parsedAutomatically: true,
        parseConfidence: {
          incidentType: 0.9,
          severity: 0.5,
          locationText: 0.8,
          atHome: 1,
          incidentAt: 0.7,
          isProxy: 0.9,
          anyoneHurt: 1,
        },
        incidentTypeId: 'type-fire',
        barangayId: 'brgy-tacas',
        locationText: 'Tacas',
        incidentAt: new Date(at),
        isProxy: true,
      });
      expect(sent()).toEqual([RECEIVED_REPLY, QUESTIONS.anyoneHurt.ask]);
    });

    it('drops an incident type code that is not active', async () => {
      classifier.classify.mockResolvedValue(
        classified({ incidentType: { value: 'tsunami', confidence: 1 } }),
      );
      await service.handle('messenger', recorded, 'tsunami', thread);
      expect(intake.saveParse).not.toHaveBeenCalled();
    });

    it('geocodes the place when it names no barangay', async () => {
      barangays.findIn.mockResolvedValue(null);
      const point = { lng: 122.23, lat: 10.64 };
      geocoding.geocode.mockResolvedValue({
        point,
        barangay: { id: 'brgy-sapa' },
      });
      classifier.classify.mockResolvedValue(
        classified({ locationText: { value: 'plaza', confidence: 0.9 } }),
      );

      await service.handle('messenger', recorded, 'aksidente sa plaza', thread);

      expect(geocoding.geocode).toHaveBeenCalledWith('plaza');
      expect(saved().answers).toMatchObject({
        barangayId: 'brgy-sapa',
        locationText: 'plaza',
        location: point,
      });
    });

    it('keeps a place that does not geocode', async () => {
      barangays.findIn.mockResolvedValue(null);
      geocoding.geocode.mockResolvedValue(null);
      classifier.classify.mockResolvedValue(
        classified({
          locationText: { value: "near Nena's store", confidence: 1 },
        }),
      );

      await service.handle('messenger', recorded, 'sunog', thread);

      expect(saved().answers).toMatchObject({
        locationText: "near Nena's store",
      });
      expect(saved().answers.location).toBeUndefined();
    });

    it('finds the barangay in a place the classifier is unsure of', async () => {
      barangays.findIn.mockResolvedValue({ id: 'brgy-tacas' });
      barangays.mentionedIn.mockResolvedValue([{ id: 'brgy-tacas' }]);
      classifier.classify.mockResolvedValue(
        classified({
          locationText: { value: 'Tacas, malapit sa chapel', confidence: 0.2 },
        }),
      );

      await service.handle('messenger', recorded, 'sunog sa Tacas', thread);

      expect(saved().answers.barangayId).toBe('brgy-tacas');
      expect(saved().answers.locationText).toBeUndefined();
      expect(geocoding.geocode).not.toHaveBeenCalled();
    });

    it("ignores a barangay the resident's message doesn't name", async () => {
      barangays.findIn.mockResolvedValue({ id: 'brgy-tacas' });
      barangays.mentionedIn.mockResolvedValue([]);
      classifier.classify.mockResolvedValue(
        classified({
          incidentType: { value: 'fire', confidence: 0.9 },
          locationText: { value: 'Tacas', confidence: 0.3 },
        }),
      );

      await service.handle('messenger', recorded, 'may sunog diri', thread);

      expect(barangays.mentionedIn).toHaveBeenCalledWith('may sunog diri');
      expect(saved().answers.barangayId).toBeUndefined();
    });

    it("doesn't geocode its way to a barangay the message doesn't name", async () => {
      barangays.findIn.mockResolvedValue({ id: 'brgy-tacas' });
      barangays.mentionedIn.mockResolvedValue([]);
      geocoding.geocode.mockResolvedValue({
        point: { lng: 122.2, lat: 10.6 },
        barangay: { id: 'brgy-tacas' },
      });
      classifier.classify.mockResolvedValue(
        classified({ locationText: { value: 'Tacas', confidence: 0.9 } }),
      );

      await service.handle('messenger', recorded, 'may sunog diri', thread);

      expect(saved().answers).toMatchObject({ locationText: 'Tacas' });
      expect(saved().answers.barangayId).toBeUndefined();
      expect(saved().answers.location).toBeUndefined();
    });

    it('drops a point outside the named barangay', async () => {
      barangays.findIn.mockResolvedValue({ id: 'brgy-tacas' });
      barangays.mentionedIn.mockResolvedValue([{ id: 'brgy-tacas' }]);
      geocoding.geocode.mockResolvedValue({
        point: { lng: 122.2, lat: 10.6 },
        barangay: { id: 'brgy-other' },
      });
      classifier.classify.mockResolvedValue(
        classified({
          locationText: { value: 'church sa Tacas', confidence: 1 },
        }),
      );

      await service.handle('messenger', recorded, 'sunog sa Tacas', thread);

      expect(saved().answers).toMatchObject({
        barangayId: 'brgy-tacas',
        locationText: 'church sa Tacas',
      });
      expect(saved().answers.location).toBeUndefined();
    });

    describe('at home', () => {
      const home = {
        barangayId: 'brgy-sapa',
        locationText: 'Purok 2, Sapa',
        location: { lng: 122.23, lat: 10.64 },
      };
      const atHome = (fields: Partial<ParsedReport> = {}) =>
        classified({
          locationText: { value: 'balay namon', confidence: 0.9 },
          atHome: { value: true, confidence: 0.9 },
          ...fields,
        });

      beforeEach(() => {
        barangays.findIn.mockResolvedValue(null);
        geocoding.geocode.mockResolvedValue(null);
      });

      it("takes the profile's address", async () => {
        residents.details.mockResolvedValue(home);
        classifier.classify.mockResolvedValue(atHome());

        await service.handle(
          'messenger',
          recorded,
          'sunog sa balay namon',
          thread,
        );

        expect(residents.details).toHaveBeenCalledWith('resident-1');
        expect(saved().answers).toMatchObject(home);
      });

      it('keeps a barangay the message names', async () => {
        residents.details.mockResolvedValue(home);
        barangays.findIn.mockResolvedValue({ id: 'brgy-tacas' });
        barangays.mentionedIn.mockResolvedValue([{ id: 'brgy-tacas' }]);
        classifier.classify.mockResolvedValue(
          atHome({
            locationText: { value: 'balay namon sa Tacas', confidence: 0.9 },
          }),
        );

        await service.handle(
          'messenger',
          recorded,
          'sunog sa balay namon sa Tacas',
          thread,
        );

        expect(saved().answers).toMatchObject({
          barangayId: 'brgy-tacas',
          locationText: 'balay namon sa Tacas',
        });
      });

      it('asks where when the profile has no address', async () => {
        residents.details.mockResolvedValue({ barangayId: null });
        classifier.classify.mockResolvedValue(
          atHome({ incidentType: { value: 'fire', confidence: 0.9 } }),
        );

        await service.handle(
          'messenger',
          recorded,
          'sunog sa balay namon',
          thread,
        );

        expect(saved().answers.barangayId).toBeUndefined();
      });

      it("ignores the profile when the classifier is unsure it's home", async () => {
        residents.details.mockResolvedValue(home);
        classifier.classify.mockResolvedValue(
          atHome({
            incidentType: { value: 'fire', confidence: 0.9 },
            atHome: { value: true, confidence: 0.5 },
          }),
        );

        await service.handle('messenger', recorded, 'sunog sa balay', thread);

        expect(residents.details).not.toHaveBeenCalled();
        expect(saved().answers.barangayId).toBeUndefined();
      });
    });

    it.each(['yes', 'no'] as const)(
      'saves anyoneHurt %s when it is missing',
      async (anyoneHurt) => {
        classifier.classify.mockResolvedValue(
          classified({ anyoneHurt: { value: anyoneHurt, confidence: 0.9 } }),
        );
        await service.handle('messenger', recorded, 'may napaso', thread);
        expect(saved().answers.anyoneHurt).toBe(anyoneHurt);
      },
    );

    it('asks every question when classification fails', async () => {
      classifier.classify.mockResolvedValue(null);
      intake.missingFields.mockResolvedValue(ALL);
      await service.handle('messenger', recorded, 'may sunog', thread);
      expect(intake.saveParse).not.toHaveBeenCalled();
      expect(sent()).toEqual([RECEIVED_REPLY, QUESTIONS.incidentType.ask]);
    });

    describe('past the intent deadline', () => {
      beforeEach(() => vi.useFakeTimers());
      afterEach(() => vi.useRealTimers());

      /** Classifies `result` after `ms`. */
      const classifyIn = (ms: number, result: ClassifiedMessage) =>
        classifier.classify.mockImplementation(
          () => new Promise((resolve) => setTimeout(() => resolve(result), ms)),
        );

      it('acknowledges first, then fills the fields from the same call', async () => {
        classifyIn(
          INTENT_DEADLINE_MS + 3_000,
          classified({ severity: { value: 'high', confidence: 0.9 } }),
        );

        const handled = service.handle('messenger', recorded, 'sunog', thread);
        await vi.advanceTimersByTimeAsync(INTENT_DEADLINE_MS);
        expect(sent()).toEqual([RECEIVED_REPLY]);

        await vi.advanceTimersByTimeAsync(3_000);
        await handled;
        expect(classifier.classify).toHaveBeenCalledTimes(1);
        expect(saved().answers.severity).toBe('high');
        expect(sent()).toEqual([RECEIVED_REPLY, QUESTIONS.anyoneHurt.ask]);
      });

      it('files a late question as a report', async () => {
        classifyIn(INTENT_DEADLINE_MS + 1, classified({}, 'question'));

        const handled = service.handle('messenger', recorded, 'when', thread);
        await vi.advanceTimersByTimeAsync(INTENT_DEADLINE_MS + 1);
        await handled;
        expect(info.answer).not.toHaveBeenCalled();
        expect(sent()[0]).toBe(RECEIVED_REPLY);
      });

      it('files a late status question as a report', async () => {
        classifyIn(INTENT_DEADLINE_MS + 1, classified({}, 'status'));

        const handled = service.handle(
          'messenger',
          recorded,
          'kumusta na report ko',
          thread,
        );
        await vi.advanceTimersByTimeAsync(INTENT_DEADLINE_MS + 1);
        await handled;
        expect(feedback.statusReply).not.toHaveBeenCalled();
        expect(sent()[0]).toBe(RECEIVED_REPLY);
      });

      it('files a late profile change as a report', async () => {
        classifyIn(INTENT_DEADLINE_MS + 1, classified({}, 'profile'));

        const handled = service.handle('messenger', recorded, 'bago', thread);
        await vi.advanceTimersByTimeAsync(INTENT_DEADLINE_MS + 1);
        await handled;
        expect(profiles.start).not.toHaveBeenCalled();
        expect(sent()[0]).toBe(RECEIVED_REPLY);
      });
    });

    it('still asks the next question when saving the fields fails', async () => {
      intake.missingFields.mockResolvedValue(ALL);
      classifier.classify.mockResolvedValue(
        classified({ incidentType: { value: 'fire', confidence: 0.9 } }),
      );
      intake.saveParse.mockRejectedValue(new Error('db down'));
      await service.handle('messenger', recorded, 'may sunog', thread);
      expect(sent()).toEqual([RECEIVED_REPLY, QUESTIONS.incidentType.ask]);
    });

    it('asks again when saving a mid-questions classification fails', async () => {
      followUp(ALL, ALL);
      classifier.classify.mockResolvedValue(
        classified({ incidentType: { value: 'fire', confidence: 0.9 } }),
      );
      intake.saveParse.mockRejectedValue(new Error('db down'));
      await service.handle('messenger', recorded, 'may sunog', thread);
      expect(sent()).toEqual([
        `${QUESTIONS.incidentType.retry} ${QUESTIONS.incidentType.ask}`,
      ]);
    });

    it('asks the next field when a mid-questions save commits but publishing fails', async () => {
      followUp(ALL, ['barangay']);
      classifier.classify.mockResolvedValue(
        classified({ incidentType: { value: 'fire', confidence: 0.9 } }),
      );
      // Reread after the failure, then by askNext.
      intake.missingFields.mockResolvedValueOnce(['barangay']);
      intake.saveParse.mockRejectedValue(new Error('publish failed'));
      await service.handle('messenger', recorded, 'may sunog', thread);
      expect(sent()).toEqual([QUESTIONS.barangay.ask]);
    });

    it('does not classify "New report"', async () => {
      await service.handle('messenger', recorded, NEW_REPORT_CHOICE, thread);
      expect(classifier.classify).not.toHaveBeenCalled();
    });

    it('classifies a description sent instead of an answer', async () => {
      followUp(ALL, ['barangay']);
      classifier.classify.mockResolvedValue(
        classified({ incidentType: { value: 'fire', confidence: 0.9 } }),
      );

      await service.handle('messenger', recorded, 'may sunog', thread);

      expect(saved().answers).toMatchObject({ incidentTypeId: 'type-fire' });
      expect(sent()).toEqual([QUESTIONS.barangay.ask]);
    });

    it('never overwrites an answered field, but saves the severity', async () => {
      followUp(['anyoneHurt'], []);
      classifier.classify.mockResolvedValue(
        classified({
          incidentType: { value: 'flood', confidence: 1 },
          severity: { value: 'high', confidence: 1 },
        }),
      );

      await service.handle('messenger', recorded, 'grabe na', thread);

      expect(saved().answers.incidentTypeId).toBeUndefined();
      expect(saved().answers.severity).toBe('high');
    });

    it("keeps the first message's time and proxy on later classifications", async () => {
      followUp(['anyoneHurt'], []);
      classifier.classify.mockResolvedValue(
        classified({
          anyoneHurt: { value: 'no', confidence: 1 },
          incidentAt: { value: '2026-11-29T09:00:00Z', confidence: 1 },
          isProxy: { value: false, confidence: 1 },
        }),
      );

      await service.handle('messenger', recorded, 'walay napilasan', thread);

      expect(saved().answers.anyoneHurt).toBe('no');
      expect(saved().answers).not.toHaveProperty('incidentAt');
      expect(saved().answers).not.toHaveProperty('isProxy');
    });

    it('asks again when a description fills nothing', async () => {
      followUp(ALL, ALL);
      classifier.classify.mockResolvedValue(classified());
      await service.handle('messenger', recorded, 'grabe ini', thread);
      expect(intake.saveParse).not.toHaveBeenCalled();
      expect(sent()).toEqual([
        `${QUESTIONS.incidentType.retry} ${QUESTIONS.incidentType.ask}`,
      ]);
    });
  });

  it('saves a valid answer and asks the next question', async () => {
    followUp(ALL);
    await service.handle('messenger', recorded, 'fire', thread);
    expect(intake.answer).toHaveBeenCalledWith('report-1', {
      incidentTypeId: 'type-fire',
    });
    expect(sent()).toEqual([QUESTIONS.barangay.ask]);
  });

  it('matches the barangay by name', async () => {
    followUp(['barangay', 'anyoneHurt']);
    barangays.findByName.mockResolvedValue({ id: 'brgy-1' });
    await service.handle('messenger', recorded, 'Tacas', thread);
    expect(barangays.findByName).toHaveBeenCalledWith('Tacas');
    expect(intake.answer).toHaveBeenCalledWith('report-1', {
      barangayId: 'brgy-1',
    });
    expect(channels.send).toHaveBeenLastCalledWith(
      'resident-1',
      'messenger',
      QUESTIONS.anyoneHurt.ask,
      { ...options, choices: ['Yes', 'No', "Don't know"] },
    );
  });

  it('geocodes a place that is not a barangay name', async () => {
    followUp(['barangay', 'anyoneHurt']);
    barangays.findByName.mockResolvedValue(null);
    const point = { lng: 122.23, lat: 10.64 };
    geocoding.geocode.mockResolvedValue({ point, barangay: { id: 'brgy-1' } });
    await service.handle('messenger', recorded, 'Miagao Church', thread);
    expect(geocoding.geocode).toHaveBeenCalledWith('Miagao Church');
    expect(intake.answer).toHaveBeenCalledWith('report-1', {
      barangayId: 'brgy-1',
      locationText: 'Miagao Church',
      location: point,
    });
    expect(sent()).toEqual([QUESTIONS.anyoneHurt.ask]);
  });

  it('takes the barangay a place names when it does not geocode', async () => {
    followUp(['barangay', 'anyoneHurt']);
    barangays.findByName.mockResolvedValue(null);
    barangays.findIn.mockResolvedValue({ id: 'brgy-tacas' });
    geocoding.geocode.mockResolvedValue(null);
    await service.handle('messenger', recorded, 'Purok 3, Tacas', thread);
    expect(intake.answer).toHaveBeenCalledWith('report-1', {
      barangayId: 'brgy-tacas',
      locationText: 'Purok 3, Tacas',
      location: null,
    });
    expect(sent()).toEqual([QUESTIONS.anyoneHurt.ask]);
  });

  it('asks again when the place is not found in Miagao', async () => {
    followUp(['barangay', 'anyoneHurt'], ['barangay', 'anyoneHurt']);
    barangays.findByName.mockResolvedValue(null);
    geocoding.geocode.mockResolvedValue(null);
    await service.handle('messenger', recorded, 'somewhere', thread);
    expect(intake.answer).not.toHaveBeenCalled();
    expect(sent()).toEqual([
      `${QUESTIONS.barangay.retry} ${QUESTIONS.barangay.ask}`,
    ]);
  });

  it('offers "Don\'t know" with the Where retry', async () => {
    followUp(['barangay'], ['barangay']);
    barangays.findByName.mockResolvedValue(null);
    geocoding.geocode.mockResolvedValue(null);
    await service.handle('messenger', recorded, 'somewhere', thread);
    expect(channels.send.mock.calls[0]![3]).toMatchObject({
      choices: [DONT_KNOW],
    });
  });

  it('moves on when the resident does not know where', async () => {
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: false,
    });
    intake.missingFields.mockResolvedValue(['barangay', 'anyoneHurt']);
    await service.handle('messenger', recorded, 'ambot', thread);
    expect(intake.answer).not.toHaveBeenCalled();
    expect(thread.setState).toHaveBeenCalledWith({
      skipped: { reportId: 'report-1', fields: ['barangay'] },
    });
    expect(sent()).toEqual([QUESTIONS.anyoneHurt.ask]);
  });

  it('shows the card once the resident has no number', async () => {
    thread = threadWith({
      skipped: { reportId: 'report-1', fields: ['barangay'] },
    });
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-1',
      created: false,
    });
    intake.missingFields.mockResolvedValue(['barangay', 'contactNumber']);
    await service.handle('messenger', recorded, NO_NUMBER, thread);
    expect(residents.saveDetails).not.toHaveBeenCalled();
    expect(sent()).toEqual([formatReview(summary)]);
  });

  it('takes a contact number with words around it', async () => {
    followUp(['contactNumber'], []);
    await service.handle('messenger', recorded, 'ito po 0917 123 4567', thread);
    expect(residents.saveDetails).toHaveBeenCalledWith('resident-1', {
      contactNumber: '09171234567',
    });
  });

  describe('home as the answer to Where', () => {
    const home = {
      barangayId: 'brgy-sapa',
      locationText: 'Purok 2, Sapa',
      location: { lng: 122.23, lat: 10.64 },
    };

    it("takes the profile's address", async () => {
      followUp(['barangay', 'anyoneHurt']);
      residents.details.mockResolvedValue(home);
      await service.handle('messenger', recorded, 'sa bahay ko', thread);
      expect(intake.answer).toHaveBeenCalledWith('report-1', home);
      expect(sent()).toEqual([QUESTIONS.anyoneHurt.ask]);
    });

    it('asks for the barangay, without classifying, when the profile has no address', async () => {
      followUp(['barangay', 'anyoneHurt'], ['barangay', 'anyoneHurt']);
      residents.details.mockResolvedValue({ barangayId: null });
      await service.handle('messenger', recorded, 'di sa balay', thread);
      expect(intake.answer).not.toHaveBeenCalled();
      expect(classifier.classify).not.toHaveBeenCalled();
      expect(sent()).toEqual([`${NO_HOME_RETRY} ${QUESTIONS.barangay.ask}`]);
    });

    it("takes the profile's address as an edit on the review card", async () => {
      reviewing({ step: 'edit', field: 'barangay' });
      intake.missingFields.mockResolvedValue([]);
      residents.details.mockResolvedValue(home);
      await service.handle('messenger', recorded, 'my house', thread);
      expect(intake.answer).toHaveBeenCalledExactlyOnceWith('report-1', home);
      expect(classifier.classify).not.toHaveBeenCalled();
    });
  });

  it('asks again when the answer does not fit', async () => {
    followUp(['anyoneHurt', 'contactNumber'], ['anyoneHurt', 'contactNumber']);
    await service.handle('messenger', recorded, 'very bad', thread);
    expect(intake.answer).not.toHaveBeenCalled();
    expect(sent()).toEqual([
      `${QUESTIONS.anyoneHurt.retry} ${QUESTIONS.anyoneHurt.ask}`,
    ]);
  });

  it('records whether anyone is hurt', async () => {
    followUp(['anyoneHurt', 'victims', 'contactNumber'], ['contactNumber']);
    await service.handle('messenger', recorded, 'wala', thread);
    expect(intake.answer).toHaveBeenCalledWith('report-1', {
      anyoneHurt: 'no',
    });
    expect(sent()).toEqual([QUESTIONS.contactNumber.ask]);
  });

  it('asks about each person when someone is hurt', async () => {
    followUp(['anyoneHurt', 'contactNumber'], ['victims', 'contactNumber']);
    await service.handle('messenger', recorded, 'Yes', thread);
    expect(intake.answer).toHaveBeenCalledWith('report-1', {
      anyoneHurt: 'yes',
    });
    const draft = firstVictimDraft('report-1');
    expect(thread.setState).toHaveBeenCalledWith({ victim: draft });
    expect(channels.send).toHaveBeenLastCalledWith(
      'resident-1',
      'messenger',
      VICTIM_STEPS.sex.ask(draft),
      { ...options, choices: ['Male', 'Female', "Don't know"] },
    );
  });

  it('keeps sex and age in the draft, and asks never for a name', async () => {
    asking({ step: 'sex' });
    await service.handle('messenger', recorded, 'Female', thread);
    asking({ step: 'age', sex: 'female' });
    await service.handle('messenger', recorded, '60s', thread);
    expect(thread.setState).toHaveBeenLastCalledWith({
      victim: {
        ...firstVictimDraft('report-1'),
        step: 'condition',
        sex: 'female',
        age: { min: 60, max: 69 },
      },
    });
    expect(intake.addVictims).not.toHaveBeenCalled();
    expect(sent()).toEqual([
      VICTIM_STEPS.age.ask(firstVictimDraft('report-1')),
      VICTIM_STEPS.condition.ask(firstVictimDraft('report-1')),
    ]);
    expect(sent().join(' ')).not.toMatch(/name\?/i);
  });

  it('saves the person after their condition and asks about others', async () => {
    asking({ step: 'condition', sex: 'female', age: { min: 60, max: null } });
    await service.handle('messenger', recorded, "can't breathe", thread);
    expect(intake.addVictims).toHaveBeenCalledWith('report-1', [
      {
        sex: 'female',
        ageMin: 60,
        ageMax: null,
        medicalCondition: "can't breathe",
      },
    ]);
    const next = { ...firstVictimDraft('report-1'), step: 'another', saved: 1 };
    expect(thread.setState).toHaveBeenCalledWith({ victim: next });
    expect(sent()).toEqual([VICTIM_STEPS.another.ask(next as VictimDraft)]);
  });

  it('offers common conditions as taps', async () => {
    asking({ step: 'age' });
    await service.handle('messenger', recorded, 'Adult', thread);
    expect(channels.send).toHaveBeenLastCalledWith(
      'resident-1',
      'messenger',
      VICTIM_STEPS.condition.ask(firstVictimDraft('report-1')),
      { ...options, choices: [...COMMON_CONDITIONS, "Don't know"] },
    );
  });

  it('takes "Don\'t know" for any detail', async () => {
    asking({ step: 'condition' });
    await service.handle('messenger', recorded, "Don't know", thread);
    expect(intake.addVictims).toHaveBeenCalledWith('report-1', [
      { sex: null, ageMin: null, ageMax: null, medicalCondition: null },
    ]);
  });

  it('saves a person once when their condition comes in two quick messages', async () => {
    asking({ step: 'condition', sex: 'male' });
    // The first save is slow, so the second message arrives during it.
    intake.addVictims.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 10)),
    );
    await Promise.all([
      service.handle('messenger', recorded, 'Bleeding', thread),
      service.handle('messenger', recorded, 'from his head', thread),
    ]);
    expect(intake.addVictims).toHaveBeenCalledExactlyOnceWith('report-1', [
      { sex: 'male', ageMin: null, ageMax: null, medicalCondition: 'Bleeding' },
    ]);
    expect(sent()).toEqual([
      VICTIM_STEPS.another.ask({ ...firstVictimDraft('report-1'), saved: 1 }),
    ]);
  });

  it('asks about the next person', async () => {
    asking({ step: 'another', saved: 1 });
    await service.handle('messenger', recorded, 'Yes', thread);
    expect(sent()).toEqual(['Is the next person male or female?']);
  });

  it('moves on when no one else is hurt', async () => {
    asking({ step: 'another', saved: 1 });
    intake.missingFields.mockResolvedValue(['contactNumber']);
    await service.handle('messenger', recorded, 'No', thread);
    expect(thread.setState).toHaveBeenCalledWith({ victim: null });
    expect(sent()).toEqual([QUESTIONS.contactNumber.ask]);
  });

  it('asks a person question again when the answer does not fit', async () => {
    asking({ step: 'age' });
    await service.handle('messenger', recorded, 'young', thread);
    expect(thread.setState).not.toHaveBeenCalled();
    expect(sent()).toEqual([
      `${VICTIM_STEPS.age.retry} ${VICTIM_STEPS.age.ask(firstVictimDraft('report-1'))}`,
    ]);
  });

  it('ignores a draft from another report', async () => {
    thread = threadWith({
      victim: { ...firstVictimDraft('report-0'), step: 'age' },
    });
    followUp(['isProxy']);
    await service.handle('messenger', recorded, PROXY_LABELS.true, thread);
    expect(intake.answer).toHaveBeenCalledWith('report-1', {
      isProxy: true,
    });
  });

  it('saves the contact number on the resident and shows the review card', async () => {
    followUp(['contactNumber']);
    await service.handle('messenger', recorded, '+63 917 123 4567', thread);
    expect(residents.saveDetails).toHaveBeenCalledWith('resident-1', {
      contactNumber: '09171234567',
    });
    expect(thread.setState).toHaveBeenCalledWith({
      review: { reportId: 'report-1', step: 'card' },
      resume: null,
    });
    expect(channels.send).toHaveBeenCalledExactlyOnceWith(
      'resident-1',
      'messenger',
      formatReview(summary),
      { ...options, choices: ['Confirm', 'Edit', 'Cancel'] },
    );
  });

  describe('review card', () => {
    it('sums up every field', () => {
      expect(formatReview(summary)).toBe(
        [
          'Please check your report:',
          'What happened: Fire',
          'Where: Kirayan Sur, near the plaza',
          'Anyone hurt: Yes, 2 people',
          'Contact number: 09171234567',
          'Who it happened to: You',
        ].join('\n'),
      );
      expect(
        formatReview({
          ...summary,
          locationText: null,
          anyoneHurt: 'unknown',
          victimCount: 0,
        }),
      ).toContain("Where: Kirayan Sur\nAnyone hurt: Don't know");
    });

    it('names the barangay once when the place already does', () => {
      expect(
        formatReview({ ...summary, locationText: 'church sa Kirayan Sur' }),
      ).toContain('Where: church sa Kirayan Sur\n');
    });

    it('confirms the report through feedback on Confirm', async () => {
      reviewing();
      feedback.confirmReport.mockResolvedValue('Submitted. Track it here');
      await service.handle('messenger', recorded, 'confirm', thread);
      expect(classifier.classify).not.toHaveBeenCalled();
      expect(thread.setState).toHaveBeenCalledWith({ review: null });
      expect(feedback.confirmReport).toHaveBeenCalledWith('report-1');
      expect(channels.send).toHaveBeenCalledExactlyOnceWith(
        'resident-1',
        'messenger',
        'Submitted. Track it here',
        { ...options, choices: FINISH_CHOICES },
      );
    });

    it('keeps other messages as details and offers the choices again', async () => {
      reviewing();
      await service.handle('messenger', recorded, 'may naipit pa', thread);
      expect(thread.setState).not.toHaveBeenCalled();
      expect(channels.send).toHaveBeenCalledExactlyOnceWith(
        'resident-1',
        'messenger',
        CARD_RETRY,
        { ...options, choices: Object.values(REVIEW_CHOICES) },
      );
    });

    it('asks which field to change on Edit', async () => {
      reviewing();
      await service.handle('messenger', recorded, 'Edit', thread);
      expect(thread.setState).toHaveBeenCalledWith({
        review: { reportId: 'report-1', step: 'pick' },
      });
      expect(channels.send).toHaveBeenCalledExactlyOnceWith(
        'resident-1',
        'messenger',
        EDIT_ASK,
        { ...options, choices: Object.values(FIELD_LABELS) },
      );
    });

    it('asks the picked field again', async () => {
      reviewing({ step: 'pick' });
      await service.handle('messenger', recorded, 'Who it happened to', thread);
      expect(thread.setState).toHaveBeenCalledWith({
        review: { reportId: 'report-1', step: 'edit', field: 'isProxy' },
      });
      expect(sent()).toEqual([QUESTIONS.isProxy.ask]);
    });

    it('asks again for a field it does not know', async () => {
      reviewing({ step: 'pick' });
      await service.handle('messenger', recorded, 'the name', thread);
      expect(sent()).toEqual([`${REVIEW_RETRY} ${EDIT_ASK}`]);
    });

    it('saves the new answer and shows the card again', async () => {
      reviewing({ step: 'edit', field: 'isProxy' });
      intake.missingFields.mockResolvedValue([]);
      await service.handle('messenger', recorded, PROXY_LABELS.true, thread);
      expect(intake.answer).toHaveBeenCalledWith('report-1', {
        isProxy: true,
      });
      expect(sent()).toEqual([formatReview(summary)]);
      expect(thread.setState).toHaveBeenLastCalledWith({
        review: { reportId: 'report-1', step: 'card' },
        resume: null,
      });
    });

    it('asks about each person after an edit to Yes', async () => {
      reviewing({ step: 'edit', field: 'anyoneHurt' });
      intake.missingFields.mockResolvedValue(['victims']);
      await service.handle('messenger', recorded, 'Yes', thread);
      expect(thread.setState).toHaveBeenLastCalledWith({
        victim: firstVictimDraft('report-1'),
      });
      expect(sent()).toEqual([
        VICTIM_STEPS.sex.ask(firstVictimDraft('report-1')),
      ]);
    });

    it('drops the old place when the barangay is changed by name', async () => {
      reviewing({ step: 'edit', field: 'barangay' });
      intake.missingFields.mockResolvedValue([]);
      barangays.findByName.mockResolvedValue({ id: 'brgy-1' });
      await service.handle('messenger', recorded, 'Kirayan Norte', thread);
      expect(intake.answer).toHaveBeenCalledWith('report-1', {
        barangayId: 'brgy-1',
        locationText: null,
        location: null,
      });
    });

    it('takes a landmark in the barangay when the place is edited', async () => {
      reviewing({ step: 'edit', field: 'barangay' });
      intake.missingFields.mockResolvedValue([]);
      barangays.findByName.mockResolvedValue(null);
      barangays.findIn.mockResolvedValue(null);
      barangays.mentionedIn.mockResolvedValue([]);
      geocoding.geocode.mockResolvedValue(null);

      await service.handle('messenger', recorded, 'sa may sapa', thread);

      // Read as a correction first; it changed nothing.
      expect(classifier.classify).toHaveBeenCalled();
      expect(intake.answer).toHaveBeenCalledExactlyOnceWith('report-1', {
        barangayId: 'brgy-1',
        locationText: 'sa may sapa',
        location: null,
      });
      expect(sent()).toEqual([formatReview(summary)]);
    });

    it('reads an edited place that is a correction as one', async () => {
      reviewing({ step: 'edit', field: 'barangay' });
      intake.reviewSummary.mockResolvedValueOnce(summary);
      intake.reviewSummary.mockResolvedValueOnce(summary);
      intake.reviewSummary.mockResolvedValue({
        ...summary,
        incidentTypeId: 'type-flood',
        incidentType: 'Flood',
      });
      intake.missingFields.mockResolvedValue([]);
      barangays.findByName.mockResolvedValue(null);
      barangays.findIn.mockResolvedValue(null);
      barangays.mentionedIn.mockResolvedValue([]);
      geocoding.geocode.mockResolvedValue(null);
      classifier.classify.mockResolvedValue(
        classified({ incidentType: { value: 'flood', confidence: 0.9 } }),
      );

      await service.handle('messenger', recorded, 'baha pala', thread);

      expect(intake.answer).toHaveBeenCalledExactlyOnceWith('report-1', {
        incidentTypeId: 'type-flood',
      });
    });

    it('asks again for a malformed contact number without classifying it', async () => {
      reviewing({ step: 'edit', field: 'contactNumber' });
      await service.handle('messenger', recorded, '12345', thread);
      expect(classifier.classify).not.toHaveBeenCalled();
      expect(sent()).toEqual([
        `${QUESTIONS.contactNumber.retry} ${QUESTIONS.contactNumber.ask}`,
      ]);
    });

    it('moves the place to a barangay the edited answer names', async () => {
      reviewing({ step: 'edit', field: 'barangay' });
      intake.missingFields.mockResolvedValue([]);
      barangays.findByName.mockResolvedValue(null);
      barangays.findIn.mockResolvedValue({ id: 'brgy-2' });
      barangays.mentionedIn.mockResolvedValue([{ id: 'brgy-2' }]);
      geocoding.geocode.mockResolvedValue(null);

      await service.handle('messenger', recorded, 'church sa Tacas', thread);

      expect(intake.answer).toHaveBeenCalledWith('report-1', {
        barangayId: 'brgy-2',
        locationText: 'church sa Tacas',
        location: null,
      });
    });

    it('asks the field again when the new answer does not fit', async () => {
      reviewing({ step: 'edit', field: 'isProxy' });
      await service.handle('messenger', recorded, 'grabe', thread);
      expect(thread.setState).not.toHaveBeenCalled();
      expect(sent()).toEqual([
        `${QUESTIONS.isProxy.retry} ${QUESTIONS.isProxy.ask}`,
      ]);
    });

    it('asks before cancelling', async () => {
      reviewing();
      await service.handle('messenger', recorded, 'Cancel', thread);
      expect(intake.cancelReport).not.toHaveBeenCalled();
      expect(channels.send).toHaveBeenCalledExactlyOnceWith(
        'resident-1',
        'messenger',
        CANCEL_ASK,
        { ...options, choices: Object.values(CANCEL_CHOICES) },
      );
    });

    it('cancels once the resident is sure', async () => {
      reviewing({ step: 'cancel' });
      intake.cancelReport.mockResolvedValue(true);
      await service.handle('messenger', recorded, CANCEL_CHOICES.yes, thread);
      expect(intake.cancelReport).toHaveBeenCalledWith('report-1');
      expect(thread.setState).toHaveBeenCalledWith({ review: null });
      expect(sent()).toEqual([CANCELLED_REPLY]);
    });

    it('keeps the report when the resident changes their mind', async () => {
      reviewing({ step: 'cancel' });
      intake.missingFields.mockResolvedValue([]);
      await service.handle('messenger', recorded, 'No', thread);
      expect(intake.cancelReport).not.toHaveBeenCalled();
      expect(sent()).toEqual([formatReview(summary)]);
    });

    it('says to call when a responder already has the report', async () => {
      reviewing({ step: 'cancel' });
      intake.cancelReport.mockResolvedValue(false);
      await service.handle('messenger', recorded, 'oo', thread);
      expect(sent()).toEqual([CANT_CANCEL_REPLY]);
    });

    it('asks again when the answer to cancelling is unclear', async () => {
      reviewing({ step: 'cancel' });
      await service.handle('messenger', recorded, 'ambot', thread);
      expect(intake.cancelReport).not.toHaveBeenCalled();
      expect(sent()).toEqual([`${REVIEW_RETRY} ${CANCEL_ASK}`]);
    });

    it('asks before cancelling a confirmed report', async () => {
      followUp([]);
      await service.handle('messenger', recorded, 'Cancel report', thread);
      expect(thread.setState).toHaveBeenCalledWith({
        review: { reportId: 'report-1', step: 'cancel', confirmed: true },
      });
      expect(sent()).toEqual([CANCEL_ASK]);
    });

    it('keeps a confirmed report locked when the resident changes their mind', async () => {
      reviewing({ step: 'cancel', confirmed: true });
      await service.handle('messenger', recorded, 'No', thread);
      expect(intake.cancelReport).not.toHaveBeenCalled();
      expect(thread.setState).toHaveBeenCalledWith({ review: null });
      expect(sent()).toEqual([KEPT_REPLY]);
    });

    it('takes an update at the cancel question after Confirm', async () => {
      reviewing({ step: 'cancel', confirmed: true });
      await service.handle('messenger', recorded, 'may naipit pa', thread);
      expect(intake.cancelReport).not.toHaveBeenCalled();
      expect(thread.setState).toHaveBeenCalledWith({ review: null });
      expect(sent()).toEqual([FOLLOW_UP_REPLY]);
    });

    it('confirms on a typed "ok po"', async () => {
      reviewing();
      feedback.confirmReport.mockResolvedValue('Confirmed.');
      await service.handle('messenger', recorded, 'ok po', thread);
      expect(feedback.confirmReport).toHaveBeenCalledWith('report-1');
    });

    it('cancels a confirmed report on a typed "cancel"', async () => {
      reviewing({ step: 'cancel', confirmed: true });
      intake.cancelReport.mockResolvedValue(true);
      await service.handle('messenger', recorded, 'cancel!', thread);
      expect(intake.cancelReport).toHaveBeenCalledWith('report-1');
      expect(sent()).toEqual([CANCELLED_REPLY]);
    });

    it('asks before cancelling mid-questions', async () => {
      followUp(['barangay']);
      await service.handle('messenger', recorded, 'kanselahin', thread);
      expect(intake.answer).not.toHaveBeenCalled();
      expect(thread.setState).toHaveBeenCalledWith({
        review: { reportId: 'report-1', step: 'cancel', confirmed: false },
      });
      expect(sent()).toEqual([CANCEL_ASK]);
    });

    it('asks before cancelling mid-person', async () => {
      asking({ step: 'age' });
      await service.handle('messenger', recorded, 'Cancel', thread);
      expect(sent()).toEqual([CANCEL_ASK]);
    });

    it('goes back to the question on No mid-questions', async () => {
      reviewing({ step: 'cancel', confirmed: false });
      intake.missingFields.mockResolvedValue(['barangay']);
      await service.handle('messenger', recorded, 'No', thread);
      expect(intake.cancelReport).not.toHaveBeenCalled();
      expect(sent()).toEqual([QUESTIONS.barangay.ask]);
    });

    it('still asks to cancel a pending report that went quiet', async () => {
      intake.hasOpenReport.mockResolvedValue(false);
      intake.reopenToCancel.mockResolvedValue('report-1');
      await service.handle('messenger', recorded, 'Cancel report', thread);
      expect(intake.reopenToCancel).toHaveBeenCalledWith({
        ...recorded,
        channel: 'messenger',
      });
      expect(intake.receiveMessage).not.toHaveBeenCalled();
      expect(thread.setState).toHaveBeenCalledWith({
        review: { reportId: 'report-1', step: 'cancel', confirmed: true },
      });
      expect(sent()).toEqual([CANCEL_ASK]);
    });

    it('never starts a report from "Cancel report"', async () => {
      intake.hasOpenReport.mockResolvedValue(false);
      intake.reopenToCancel.mockResolvedValue(null);
      await service.handle('messenger', recorded, 'Cancel report', thread);
      expect(intake.receiveMessage).not.toHaveBeenCalled();
      expect(classifier.classify).not.toHaveBeenCalled();
      expect(sent()).toEqual([CANT_CANCEL_REPLY]);
    });

    describe('corrections in plain language', () => {
      /** The report as saved after the correction. */
      const corrected = (after: Partial<ReviewSummary>) => {
        intake.reviewSummary
          .mockReset()
          .mockResolvedValueOnce(summary)
          .mockResolvedValue({ ...summary, ...after });
        intake.missingFields.mockResolvedValue([]);
      };

      it('saves what the resident corrects and shows what changed', async () => {
        reviewing();
        corrected({ anyoneHurt: 'no', victimCount: 0 });
        classifier.classify.mockResolvedValue(
          classified({ anyoneHurt: { value: 'no', confidence: 0.9 } }),
        );

        await service.handle(
          'messenger',
          recorded,
          'wala gali napilasan',
          thread,
        );

        expect(intake.answer).toHaveBeenCalledWith('report-1', {
          anyoneHurt: 'no',
        });
        expect(sent()).toEqual([
          [
            'We updated your report:',
            'Anyone hurt: Yes, 2 people → No',
            '',
            formatReview({ ...summary, anyoneHurt: 'no', victimCount: 0 }),
          ].join('\n'),
        ]);
        expect(thread.setState).toHaveBeenLastCalledWith({
          review: { reportId: 'report-1', step: 'card' },
          resume: null,
        });
      });

      it('changes the incident type by code', async () => {
        reviewing();
        corrected({ incidentTypeId: 'type-flood', incidentType: 'Flood' });
        classifier.classify.mockResolvedValue(
          classified({ incidentType: { value: 'flood', confidence: 0.9 } }),
        );
        await service.handle('messenger', recorded, 'baha pala', thread);
        expect(intake.answer).toHaveBeenCalledWith('report-1', {
          incidentTypeId: 'type-flood',
        });
        expect(sent()[0]).toContain('What happened: Fire → Flood');
      });

      it('moves the report to a barangay the message names', async () => {
        reviewing();
        corrected({ barangayId: 'brgy-2', barangay: 'Kirayan Norte' });
        classifier.classify.mockResolvedValue(
          classified({
            locationText: { value: 'Kirayan Norte', confidence: 0.9 },
          }),
        );
        barangays.findIn.mockResolvedValue({ id: 'brgy-2' });
        barangays.mentionedIn.mockResolvedValue([{ id: 'brgy-2' }]);
        geocoding.geocode.mockResolvedValue(null);

        await service.handle('messenger', recorded, 'Norte, not Sur', thread);

        expect(intake.answer).toHaveBeenCalledWith('report-1', {
          barangayId: 'brgy-2',
          locationText: 'Kirayan Norte',
          location: null,
        });
      });

      it('keeps a landmark in the barangay unless the message names another', async () => {
        reviewing();
        classifier.classify.mockResolvedValue(
          classified({ locationText: { value: 'church', confidence: 0.9 } }),
        );
        barangays.findIn.mockResolvedValue(null);
        barangays.mentionedIn.mockResolvedValue([]);
        // The town church, in another barangay.
        geocoding.geocode.mockResolvedValue({
          point: { lng: 122.24, lat: 10.64 },
          barangay: { id: 'brgy-igtuba' },
        });

        await service.handle(
          'messenger',
          recorded,
          'sa may church pala',
          thread,
        );

        expect(intake.answer).toHaveBeenCalledWith('report-1', {
          barangayId: 'brgy-1',
          locationText: 'church',
          location: null,
        });
      });

      it('pins a landmark found inside the barangay', async () => {
        reviewing();
        classifier.classify.mockResolvedValue(
          classified({ locationText: { value: 'creek', confidence: 0.9 } }),
        );
        barangays.findIn.mockResolvedValue(null);
        barangays.mentionedIn.mockResolvedValue([]);
        const point = { lng: 122.22, lat: 10.64 };
        geocoding.geocode.mockResolvedValue({
          point,
          barangay: { id: 'brgy-1' },
        });

        await service.handle('messenger', recorded, 'sa may sapa pala', thread);

        expect(intake.answer).toHaveBeenCalledWith('report-1', {
          barangayId: 'brgy-1',
          locationText: 'creek',
          location: point,
        });
      });

      it("doesn't move to a barangay the message doesn't name", async () => {
        reviewing();
        classifier.classify.mockResolvedValue(
          classified({
            locationText: { value: 'Kirayan Norte', confidence: 0.3 },
          }),
        );
        barangays.findIn.mockResolvedValue({ id: 'brgy-2' });
        barangays.mentionedIn.mockResolvedValue([]);

        await service.handle('messenger', recorded, 'sa may Norte', thread);

        expect(intake.answer).not.toHaveBeenCalled();
        expect(sent()).toEqual([CARD_RETRY]);
      });

      it('gives the classifier the report as context', async () => {
        reviewing();
        await service.handle('messenger', recorded, 'ok lang', thread);
        expect(classifier.classify).toHaveBeenCalledWith('ok lang', {
          context: expect.stringContaining(formatReview(summary)),
        });
      });

      it('asks about each person when someone turns out to be hurt', async () => {
        reviewing();
        intake.reviewSummary.mockResolvedValueOnce({
          ...summary,
          anyoneHurt: 'no',
          victimCount: 0,
        });
        intake.reviewSummary.mockResolvedValueOnce({
          ...summary,
          anyoneHurt: 'yes',
          victimCount: 0,
        });
        intake.missingFields.mockResolvedValue(['victims']);
        classifier.classify.mockResolvedValue(
          classified({ anyoneHurt: { value: 'yes', confidence: 0.9 } }),
        );

        await service.handle('messenger', recorded, 'may napilasan', thread);

        expect(intake.answer).toHaveBeenCalledWith('report-1', {
          anyoneHurt: 'yes',
        });
        expect(thread.setState).toHaveBeenLastCalledWith({
          victim: firstVictimDraft('report-1'),
        });
        expect(sent()).toEqual([
          `We updated your report:\nAnyone hurt: No → Yes\n\n${VICTIM_STEPS.sex.ask(firstVictimDraft('report-1'))}`,
        ]);
      });

      it.each([
        [
          'is unsure',
          classified({ severity: { value: 'low', confidence: 0.5 } }),
        ],
        [
          'reads what is saved',
          classified({ severity: { value: 'high', confidence: 0.9 } }),
        ],
        [
          'reads a question',
          classified(
            { severity: { value: 'low', confidence: 0.9 } },
            'question',
          ),
        ],
        ['fails', null],
      ])(
        'keeps the message as a detail when the classifier %s',
        async (_, result) => {
          reviewing();
          classifier.classify.mockResolvedValue(result);
          await service.handle('messenger', recorded, 'ok lang', thread);
          expect(intake.answer).not.toHaveBeenCalled();
          expect(sent()).toEqual([CARD_RETRY]);
        },
      );

      it('takes a correction instead of a field to pick', async () => {
        reviewing({ step: 'pick' });
        corrected({ incidentTypeId: 'type-flood', incidentType: 'Flood' });
        classifier.classify.mockResolvedValue(
          classified({ incidentType: { value: 'flood', confidence: 0.9 } }),
        );
        await service.handle('messenger', recorded, 'baha gali', thread);
        expect(intake.answer).toHaveBeenCalledWith('report-1', {
          incidentTypeId: 'type-flood',
        });
        expect(sent()[0]).toContain('What happened: Fire → Flood');
      });

      it('raises the severity quietly, keeping the message a detail', async () => {
        reviewing();
        classifier.classify.mockResolvedValue(
          classified({ severity: { value: 'critical', confidence: 0.9 } }),
        );
        await service.handle('messenger', recorded, 'grabe na', thread);
        expect(intake.answer).toHaveBeenCalledWith('report-1', {
          severity: 'critical',
        });
        expect(sent()).toEqual([CARD_RETRY]);
      });

      it('never lowers the severity from a correction', async () => {
        reviewing();
        classifier.classify.mockResolvedValue(
          classified({ severity: { value: 'low', confidence: 0.9 } }),
        );
        await service.handle('messenger', recorded, 'gamay lang', thread);
        expect(intake.answer).not.toHaveBeenCalled();
      });

      it('takes a correction to another field than the one asked', async () => {
        reviewing({ step: 'edit', field: 'isProxy' });
        corrected({ incidentTypeId: 'type-flood', incidentType: 'Flood' });
        classifier.classify.mockResolvedValue(
          classified({ incidentType: { value: 'flood', confidence: 0.9 } }),
        );
        await service.handle('messenger', recorded, 'baha gali', thread);
        expect(intake.answer).toHaveBeenCalledExactlyOnceWith('report-1', {
          incidentTypeId: 'type-flood',
        });
        expect(sent()[0]).toContain('What happened: Fire → Flood');
      });

      it('reads the asked field before classifying', async () => {
        reviewing({ step: 'edit', field: 'isProxy' });
        intake.missingFields.mockResolvedValue([]);
        await service.handle('messenger', recorded, PROXY_LABELS.true, thread);
        expect(classifier.classify).not.toHaveBeenCalled();
      });
    });

    it('ignores a review from another report', async () => {
      thread = threadWith({ review: { reportId: 'report-0', step: 'cancel' } });
      followUp([]);
      await service.handle('messenger', recorded, 'Yes', thread);
      expect(intake.cancelReport).not.toHaveBeenCalled();
      expect(sent()).toEqual([FOLLOW_UP_REPLY]);
    });
  });

  it('asks whether it happened to the sender, with both answers as taps', async () => {
    followUp(['contactNumber', 'isProxy']);
    await service.handle('messenger', recorded, '09171234567', thread);
    expect(channels.send).toHaveBeenLastCalledWith(
      'resident-1',
      'messenger',
      QUESTIONS.isProxy.ask,
      { ...options, choices: ['It happened to me', 'For someone else'] },
    );
  });

  it('records a report made for someone else and shows the review card', async () => {
    followUp(['isProxy']);
    await service.handle('messenger', recorded, 'For someone else', thread);
    expect(intake.answer).toHaveBeenCalledWith('report-1', { isProxy: true });
    expect(sent()).toEqual([formatReview(summary)]);
  });

  it('records a report about the sender', async () => {
    followUp(['isProxy']);
    await service.handle('messenger', recorded, 'ako', thread);
    expect(intake.answer).toHaveBeenCalledWith('report-1', { isProxy: false });
  });

  it('asks what happened on "New report", filing nothing yet', async () => {
    await service.handle('messenger', recorded, 'new REPORT', thread);

    expect(intake.receiveMessage).not.toHaveBeenCalled();
    expect(sent()).toEqual([DESCRIBE_ASK]);
  });

  it('files the message after "New report" as a new report', async () => {
    thread = threadWith({ describe: new Date().toISOString() });
    classifier.classify.mockResolvedValue(classified({}, 'unclear'));
    intake.receiveMessage.mockResolvedValue({
      reportId: 'report-2',
      created: true,
    });
    intake.missingFields.mockResolvedValue(['incidentType']);

    await service.handle('messenger', recorded, 'basta grabe', thread);

    expect(intake.receiveMessage).toHaveBeenCalledWith(
      expect.objectContaining({ newReport: true }),
    );
    expect(thread.setState).toHaveBeenCalledWith({ describe: null });
    expect(sent()).toEqual([RECEIVED_REPLY, QUESTIONS.incidentType.ask]);
  });

  it('acknowledges messages added to a complete report', async () => {
    followUp([]);
    await service.handle('messenger', recorded, 'may naipit pa', thread);
    expect(intake.answer).not.toHaveBeenCalled();
    expect(channels.send).toHaveBeenCalledExactlyOnceWith(
      'resident-1',
      'messenger',
      FOLLOW_UP_REPLY,
      { ...options, choices: FINISH_CHOICES },
    );
  });

  describe('a report the resident wrote about recently', () => {
    beforeEach(() => {
      intake.hasOpenReport.mockResolvedValue(false);
      intake.openReportSummary.mockResolvedValue({
        incidentType: 'Fire',
        barangay: 'Tacas',
      });
    });

    it('adds a message to a report a responder took up, alerting them', async () => {
      const recent = { id: 'report-1', status: 'dispatched' };
      intake.recentReport.mockResolvedValue(recent);
      classifier.classify.mockResolvedValue(classified());

      await service.handle('messenger', recorded, 'lumala na po', thread);

      expect(intake.addToReport).toHaveBeenCalledWith(recorded, recent);
      expect(intake.receiveMessage).not.toHaveBeenCalled();
      expect(sent()).toEqual([TAKEN_REPLY]);
    });

    it('resumes a pending report that went quiet', async () => {
      const recent = { id: 'report-1', status: 'pending' };
      intake.recentReport.mockResolvedValue(recent);
      classifier.classify.mockResolvedValue(classified());
      followUp(['anyoneHurt'], []);

      await service.handle('messenger', recorded, 'No', thread);

      expect(intake.addToReport).toHaveBeenCalledWith(recorded, recent);
      expect(intake.answer).toHaveBeenCalledWith('report-1', {
        anyoneHurt: 'no',
      });
    });

    it('starts a new report for another incident', async () => {
      intake.recentReport.mockResolvedValue({
        id: 'report-1',
        status: 'dispatched',
      });
      classifier.classify.mockResolvedValue(
        newIncident({ incidentType: { value: 'flood', confidence: 1 } }),
      );
      intake.receiveMessage.mockResolvedValue({
        reportId: 'report-2',
        created: true,
      });
      intake.missingFields.mockResolvedValue(['barangay']);

      await service.handle('messenger', recorded, 'may baha sa Tacas', thread);

      expect(intake.addToReport).not.toHaveBeenCalled();
      expect(sent()[0]).toBe(RECEIVED_REPLY);
    });
  });

  describe('another incident on an open report', () => {
    const openReport = {
      incidentType: 'Fire',
      barangay: 'Tacas',
    };
    const fire = { incidentType: { value: 'fire', confidence: 0.9 } };

    beforeEach(() => {
      intake.openReportSummary.mockResolvedValue(openReport);
    });

    /** Filed under report-1 first, then moved to report-2. */
    const splitting = () =>
      intake.receiveMessage
        .mockReset()
        .mockResolvedValueOnce({ reportId: 'report-1', created: false })
        .mockResolvedValueOnce({ reportId: 'report-2', created: true });

    it('starts a new report for another incident sent instead of an answer', async () => {
      splitting();
      intake.missingFields
        .mockResolvedValueOnce(ALL)
        .mockResolvedValueOnce(ALL)
        .mockResolvedValueOnce(['barangay']);
      classifier.classify.mockResolvedValue(newIncident(fire));

      await service.handle(
        'messenger',
        recorded,
        'may sunog di sa may beans',
        thread,
      );

      expect(classifier.classify).toHaveBeenCalledWith(
        'may sunog di sa may beans',
        { openReport },
      );
      expect(intake.receiveMessage).toHaveBeenLastCalledWith({
        ...recorded,
        channel: 'messenger',
        newReport: true,
      });
      expect(intake.saveParse).toHaveBeenCalledWith(
        'report-2',
        expect.objectContaining({ incidentTypeId: 'type-fire' }),
      );
      expect(sent()).toEqual([
        `${SPLIT_REPLY} ${RECEIVED_REPLY}`,
        QUESTIONS.barangay.ask,
      ]);
    });

    it('starts a new report for another incident sent after the report is complete', async () => {
      splitting();
      intake.missingFields
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(ALL)
        .mockResolvedValueOnce(['barangay']);
      classifier.classify.mockResolvedValue(newIncident(fire));

      await service.handle(
        'messenger',
        recorded,
        'may sunog di sa may beans',
        thread,
      );

      expect(intake.saveParse.mock.calls[0]![0]).toBe('report-2');
      expect(sent()).toEqual([
        `${SPLIT_REPLY} ${RECEIVED_REPLY}`,
        QUESTIONS.barangay.ask,
      ]);
    });

    it('keeps the message on the report when the classifier is not sure enough', async () => {
      followUp([]);
      classifier.classify.mockResolvedValue(newIncident(fire, 0.8));

      await service.handle('messenger', recorded, 'dako na ang kalayo', thread);

      expect(intake.receiveMessage).toHaveBeenCalledOnce();
      expect(sent()).toEqual([FOLLOW_UP_REPLY]);
    });

    it('keeps a description sent at the type question on a report with no type', async () => {
      followUp(ALL);
      intake.openReportSummary.mockResolvedValue(null);
      classifier.classify.mockResolvedValue(classified(fire));

      await service.handle('messenger', recorded, 'may sunog sa Tacas', thread);

      expect(classifier.classify).toHaveBeenCalledWith('may sunog sa Tacas', {
        openReport: undefined,
      });
      expect(intake.receiveMessage).toHaveBeenCalledOnce();
      expect(intake.saveParse).toHaveBeenCalledWith(
        'report-1',
        expect.objectContaining({ incidentTypeId: 'type-fire' }),
      );
    });

    it('keeps a status question on the report', async () => {
      followUp([]);
      classifier.classify.mockResolvedValue({
        ...newIncident(fire),
        intent: { value: 'status', confidence: 0.9 },
      });

      await service.handle(
        'messenger',
        recorded,
        'ano na status sang report ko?',
        thread,
      );

      expect(intake.receiveMessage).toHaveBeenCalledOnce();
      expect(sent()).toEqual([FOLLOW_UP_REPLY]);
    });

    it('keeps the message on the report when it names no type or place', async () => {
      followUp([]);
      classifier.classify.mockResolvedValue(newIncident());

      await service.handle('messenger', recorded, 'isa pa gid', thread);

      expect(intake.receiveMessage).toHaveBeenCalledOnce();
      expect(sent()).toEqual([FOLLOW_UP_REPLY]);
    });

    it('never classifies a fitting answer', async () => {
      followUp(['anyoneHurt']);
      await service.handle('messenger', recorded, 'yes', thread);
      expect(classifier.classify).not.toHaveBeenCalled();
    });
  });

  describe('profile', () => {
    const askedAt = new Date().toISOString();
    const card: ProfileState = { step: 'card', askedAt };
    const editing = (profile: ProfileState) => {
      thread = threadWith({ profile });
    };

    it('starts editing the profile without filing the message', async () => {
      const state: ProfileState = {
        step: 'field',
        field: 'contactNumber',
        setup: true,
        askedAt,
      };
      profiles.start.mockResolvedValue({
        text: 'What number?',
        choices: ['Skip'],
        state,
      });

      await service.handle('messenger', recorded, 'edit PROFILE', thread);

      expect(profiles.start).toHaveBeenCalledWith('resident-1');
      expect(intake.receiveMessage).not.toHaveBeenCalled();
      expect(thread.setState).toHaveBeenCalledWith({ profile: state });
      expect(channels.send).toHaveBeenCalledExactlyOnceWith(
        'resident-1',
        'messenger',
        'What number?',
        { choices: ['Skip'] },
      );
    });

    it('opens the profile for a first message that changes it', async () => {
      intake.hasOpenReport.mockResolvedValue(false);
      classifier.classify.mockResolvedValue(classified({}, 'profile'));
      profiles.start.mockResolvedValue({ text: 'Your profile', state: card });

      await service.handle('messenger', recorded, 'bago na number ko', thread);

      expect(intake.receiveMessage).not.toHaveBeenCalled();
      expect(profiles.start).toHaveBeenCalledWith('resident-1');
      expect(sent()).toEqual(['Your profile']);
    });

    it('starts a report when the profile change is unsure', async () => {
      intake.hasOpenReport.mockResolvedValue(false);
      classifier.classify.mockResolvedValue(classified({}, 'profile', 0.5));
      intake.receiveMessage.mockResolvedValue({
        reportId: 'report-1',
        created: true,
      });
      intake.missingFields.mockResolvedValue(['incidentType']);

      await service.handle('messenger', recorded, 'bago na number ko', thread);

      expect(profiles.start).not.toHaveBeenCalled();
      expect(intake.receiveMessage).toHaveBeenCalled();
    });

    it('opens the profile for a profile change sent after Confirm', async () => {
      followUp([]);
      classifier.classify.mockResolvedValue(classified({}, 'profile'));
      profiles.start.mockResolvedValue({ text: 'Your profile', state: card });

      await service.handle(
        'messenger',
        recorded,
        'my phone number is new',
        thread,
      );

      expect(profiles.start).toHaveBeenCalledWith('resident-1');
      expect(sent()).toEqual(['Your profile']);
    });

    it('opens the profile for a profile change sent mid-report', async () => {
      followUp(['incidentType', 'barangay']);
      classifier.classify.mockResolvedValue(classified({}, 'profile'));
      profiles.start.mockResolvedValue({ text: 'Your profile', state: card });

      await service.handle(
        'messenger',
        recorded,
        'i have a new phone number',
        thread,
      );

      expect(intake.saveParse).not.toHaveBeenCalled();
      expect(thread.setState).toHaveBeenCalledWith({ profile: card });
      expect(sent()).toEqual(['Your profile']);
    });

    it('reads a message as the answer to the profile question', async () => {
      editing(card);
      profiles.answer.mockResolvedValue({ text: 'How old?', state: card });

      await service.handle('messenger', recorded, 'Age', thread);

      expect(profiles.answer).toHaveBeenCalledWith('resident-1', card, 'Age');
      expect(intake.receiveMessage).not.toHaveBeenCalled();
      expect(sent()).toEqual(['How old?']);
    });

    it('handles a message that is not a profile answer as usual', async () => {
      editing(card);
      profiles.answer.mockResolvedValue(null);
      followUp(['anyoneHurt', 'contactNumber']);

      await service.handle('messenger', recorded, 'No', thread);

      expect(thread.setState).toHaveBeenCalledWith({ profile: null });
      expect(intake.answer).toHaveBeenCalledWith('report-1', {
        anyoneHurt: 'no',
      });
    });

    it('ignores a profile left long ago', async () => {
      editing({ ...card, askedAt: '2020-01-01T00:00:00.000Z' });
      followUp(['anyoneHurt', 'contactNumber']);

      await service.handle('messenger', recorded, 'No', thread);

      expect(profiles.answer).not.toHaveBeenCalled();
      expect(intake.answer).toHaveBeenCalledWith('report-1', {
        anyoneHurt: 'no',
      });
    });

    it('asks for a new report mid-profile', async () => {
      editing(card);

      await service.handle('messenger', recorded, NEW_REPORT_CHOICE, thread);

      expect(profiles.answer).not.toHaveBeenCalled();
      expect(sent()).toEqual([DESCRIBE_ASK]);
    });

    it('goes back to an unfinished report after Done', async () => {
      editing(card);
      profiles.answer.mockResolvedValue({
        text: PROFILE_SAVED_REPLY,
        state: null,
      });
      intake.openReport.mockResolvedValue('report-1');
      intake.missingFields.mockResolvedValue(['anyoneHurt']);

      await service.handle('messenger', recorded, 'Done', thread);

      expect(sent()).toEqual([
        `${PROFILE_SAVED_REPLY} ${QUESTIONS.anyoneHurt.ask}`,
      ]);
    });

    it('shows the review card after Done when the profile completed the report', async () => {
      intake.openReport.mockResolvedValue('report-1');
      intake.missingFields.mockResolvedValue(['contactNumber']);
      profiles.start.mockResolvedValue({ text: 'Your profile', state: card });
      await service.handle('messenger', recorded, 'Edit profile', thread);

      // The profile saved the number, so nothing is missing now.
      intake.missingFields.mockResolvedValue([]);
      profiles.answer.mockResolvedValue({
        text: PROFILE_SAVED_REPLY,
        state: null,
      });
      await service.handle('messenger', recorded, 'Done', thread);

      expect(sent().at(-1)).toBe(
        `${PROFILE_SAVED_REPLY} ${formatReview(summary)}`,
      );
      expect(await thread.state).toMatchObject({
        review: { reportId: 'report-1', step: 'card' },
        resume: null,
      });
    });

    it('shows the review card when a profile that completed the report is left', async () => {
      thread = threadWith({ profile: card, resume: 'report-1' });
      profiles.answer.mockResolvedValue(null);
      followUp([]);

      await service.handle('messenger', recorded, 'salamat', thread);

      expect(sent()).toEqual([formatReview(summary)]);
    });

    it('offers to cancel a confirmed report after Done', async () => {
      intake.openReport.mockResolvedValue('report-1');
      intake.missingFields.mockResolvedValue([]);
      profiles.start.mockResolvedValue({ text: 'Your profile', state: card });
      await service.handle('messenger', recorded, 'Edit profile', thread);

      profiles.answer.mockResolvedValue({
        text: PROFILE_SAVED_REPLY,
        state: null,
      });
      await service.handle('messenger', recorded, 'Done', thread);

      expect(channels.send).toHaveBeenLastCalledWith(
        'resident-1',
        'messenger',
        PROFILE_SAVED_REPLY,
        { ...options, choices: FINISH_CHOICES },
      );
    });

    it('reads an emergency sent at the name question as a report', async () => {
      editing({ step: 'field', field: 'name', setup: true, askedAt });
      intake.hasOpenReport.mockResolvedValue(false);
      classifier.classify.mockResolvedValue(
        classified({
          incidentType: { value: 'fire', confidence: 1 },
        }),
      );
      intake.receiveMessage.mockResolvedValue({
        reportId: 'report-2',
        created: true,
      });
      intake.missingFields.mockResolvedValue(['barangay']);

      await service.handle('messenger', recorded, 'may sunog sa Tacas', thread);

      expect(profiles.answer).not.toHaveBeenCalled();
      expect(classifier.classify).toHaveBeenCalledOnce();
      expect(intake.receiveMessage).toHaveBeenCalled();
      expect(thread.setState).toHaveBeenCalledWith({ profile: null });
    });

    it('saves an address without classifying it', async () => {
      const state: ProfileState = {
        step: 'field',
        field: 'address',
        setup: true,
        askedAt,
      };
      editing(state);
      profiles.answer.mockResolvedValue({ text: 'Saved.', state: card });

      await service.handle('messenger', recorded, 'sapa-bolho', thread);

      expect(classifier.classify).not.toHaveBeenCalled();
      expect(profiles.answer).toHaveBeenCalledWith(
        'resident-1',
        state,
        'sapa-bolho',
      );
      expect(intake.receiveMessage).not.toHaveBeenCalled();
    });

    it('saves a name that is a sure incident naming no type', async () => {
      const state: ProfileState = {
        step: 'field',
        field: 'name',
        setup: true,
        askedAt,
      };
      editing(state);
      classifier.classify.mockResolvedValue(
        classified({ locationText: { value: 'Tacas', confidence: 1 } }),
      );
      profiles.answer.mockResolvedValue({ text: 'How old?', state: card });

      await service.handle('messenger', recorded, 'Tacas', thread);

      expect(profiles.answer).toHaveBeenCalled();
      expect(intake.receiveMessage).not.toHaveBeenCalled();
    });

    it('saves a name the classifier is unsure is an incident', async () => {
      const state: ProfileState = {
        step: 'field',
        field: 'name',
        setup: true,
        askedAt,
      };
      editing(state);
      classifier.classify.mockResolvedValue(classified({}, 'incident', 0.3));
      profiles.answer.mockResolvedValue({ text: 'How old?', state: card });

      await service.handle('messenger', recorded, 'Juan Dela Cruz', thread);

      expect(profiles.answer).toHaveBeenCalledWith(
        'resident-1',
        state,
        'Juan Dela Cruz',
      );
      expect(intake.receiveMessage).not.toHaveBeenCalled();
    });

    it('offers a new report or the profile again after Done when no report is unfinished', async () => {
      editing(card);
      profiles.answer.mockResolvedValue({
        text: PROFILE_SAVED_REPLY,
        state: null,
      });
      intake.openReport.mockResolvedValue(null);

      await service.handle('messenger', recorded, 'Done', thread);

      expect(channels.send).toHaveBeenCalledExactlyOnceWith(
        'resident-1',
        'messenger',
        PROFILE_SAVED_REPLY,
        { choices: [NEW_REPORT_CHOICE, EDIT_PROFILE_CHOICE] },
      );
    });
  });
});
