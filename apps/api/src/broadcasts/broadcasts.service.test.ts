import { Logger, NotFoundException } from '@nestjs/common';
import type {
  AdvisoryCreate,
  BroadcastDetail,
  BroadcastSummary,
  DashboardReport,
  SurveyCreate,
} from '@repo/shared';
import type { Message, Thread } from 'chat';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  ChannelsService,
  RecordedMessage,
} from '../channels/channels.service.js';
import type { IntakeService } from '../intake/intake.service.js';
import type { BroadcastRecipient } from './broadcasts.repository.js';
import type { BroadcastsRepository } from './broadcasts.repository.js';
import { BroadcastsService } from './broadcasts.service.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const broadcastId = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const responderId = 'responder-1';
const intake = { createReport: vi.fn() } as unknown as IntakeService;
const testTransaction = {};
const input: AdvisoryCreate = {
  title: 'Gale warning',
  message: 'Stay clear of the shore.',
  targetBarangayIds: ['2f8c7e21-5d4a-4b79-9f31-c0a6e2d71548'],
  targetHazards: ['storm_surge'],
  targetLandTypes: ['coastal'],
  isPublished: true,
};

describe('BroadcastsService.escalateSurveyResponse', () => {
  it('creates a resident-linked report and links it to the response', async () => {
    const responseId = 'c0bfba10-2177-4e78-b379-fb7ddf3e73ad';
    const reportId = 'd83c4e94-6ab5-4e2e-8e17-d04fe74f37dc';
    const respondedAt = new Date('2026-10-29T08:40:00.000Z');
    const reportInput: DashboardReport = {
      incidentTypeId: '4bf8e1c2-01b3-4f4f-9f31-c0a6e2d71548',
      severity: 'high',
      barangayId: '3f8a6f1e-d490-4b54-a640-d29a56be82a7',
      locationText: 'Near the market',
      incidentAt: new Date('2026-10-29T08:35:00.000Z'),
      anyoneHurt: 'no',
      victims: [],
    };
    const repository = {
      transaction: vi.fn((run: (tx: object) => unknown) =>
        run(testTransaction),
      ),
      lock: vi.fn().mockResolvedValue(undefined),
      findSurveyResponseForEscalation: vi.fn().mockResolvedValue({
        id: responseId,
        residentId: 'resident-1',
        channel: 'messenger',
        barangayId: '2f8c7e21-5d4a-4b79-9f31-c0a6e2d71548',
        barangayName: 'Baybay Norte',
        respondedAt,
        escalatedReportId: null,
      }),
      linkSurveyResponseToReport: vi.fn().mockResolvedValue(undefined),
    };
    const channels = { send: vi.fn() };
    const intakeService = {
      createReportInTransaction: vi.fn().mockResolvedValue({ id: reportId }),
      notifyReportCreated: vi.fn().mockResolvedValue(undefined),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intakeService as unknown as IntakeService,
    );

    await expect(
      service.escalateSurveyResponse(
        broadcastId,
        responseId,
        reportInput,
        responderId,
      ),
    ).resolves.toEqual({ id: reportId });

    expect(intakeService.createReportInTransaction).toHaveBeenCalledWith(
      {
        ...reportInput,
        residentId: 'resident-1',
        createdBy: responderId,
        sourceChannel: 'messenger',
      },
      testTransaction,
    );
    expect(repository.linkSurveyResponseToReport).toHaveBeenCalledWith(
      broadcastId,
      responseId,
      reportId,
      testTransaction,
    );
    expect(intakeService.notifyReportCreated).toHaveBeenCalledWith(reportId);
  });

  it('returns an existing report without creating another', async () => {
    const responseId = 'c0bfba10-2177-4e78-b379-fb7ddf3e73ad';
    const repository = {
      transaction: vi.fn((run: (tx: object) => unknown) =>
        run(testTransaction),
      ),
      lock: vi.fn().mockResolvedValue(undefined),
      findSurveyResponseForEscalation: vi.fn().mockResolvedValue({
        escalatedReportId: 'd83c4e94-6ab5-4e2e-8e17-d04fe74f37dc',
      }),
      linkSurveyResponseToReport: vi.fn(),
    };
    const intakeService = {
      createReportInTransaction: vi.fn(),
      notifyReportCreated: vi.fn(),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      { send: vi.fn() } as unknown as ChannelsService,
      intakeService as unknown as IntakeService,
    );

    await expect(
      service.escalateSurveyResponse(
        broadcastId,
        responseId,
        { victims: [] },
        responderId,
      ),
    ).resolves.toEqual({ id: 'd83c4e94-6ab5-4e2e-8e17-d04fe74f37dc' });
    expect(intakeService.createReportInTransaction).not.toHaveBeenCalled();
    expect(intakeService.notifyReportCreated).not.toHaveBeenCalled();
    expect(repository.linkSurveyResponseToReport).not.toHaveBeenCalled();
  });

  it('uses response context for report details omitted from the request', async () => {
    const responseId = 'c0bfba10-2177-4e78-b379-fb7ddf3e73ad';
    const respondedAt = new Date('2026-10-29T08:40:00.000Z');
    const repository = {
      transaction: vi.fn((run: (tx: object) => unknown) =>
        run(testTransaction),
      ),
      lock: vi.fn().mockResolvedValue(undefined),
      findSurveyResponseForEscalation: vi.fn().mockResolvedValue({
        residentId: 'resident-1',
        channel: 'messenger',
        barangayId: '2f8c7e21-5d4a-4b79-9f31-c0a6e2d71548',
        barangayName: 'Baybay Norte',
        respondedAt,
        escalatedReportId: null,
      }),
      linkSurveyResponseToReport: vi.fn().mockResolvedValue(undefined),
    };
    const intakeService = {
      createReportInTransaction: vi.fn().mockResolvedValue({
        id: 'd83c4e94-6ab5-4e2e-8e17-d04fe74f37dc',
      }),
      notifyReportCreated: vi.fn().mockResolvedValue(undefined),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      { send: vi.fn() } as unknown as ChannelsService,
      intakeService as unknown as IntakeService,
    );

    await service.escalateSurveyResponse(
      broadcastId,
      responseId,
      { victims: [] },
      responderId,
    );

    expect(intakeService.createReportInTransaction).toHaveBeenCalledWith(
      expect.objectContaining({
        residentId: 'resident-1',
        createdBy: responderId,
        sourceChannel: 'messenger',
        barangayId: '2f8c7e21-5d4a-4b79-9f31-c0a6e2d71548',
        locationText: 'Baybay Norte',
        incidentAt: respondedAt,
      }),
      testTransaction,
    );
  });
});

describe('BroadcastsService.createAdvisory', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resumes persisted queued deliveries when the service starts', async () => {
    const sentAt = new Date();
    const repository = {
      findQueuedDeliveries: vi
        .fn()
        .mockResolvedValueOnce([
          {
            deliveryId: 'delivery-recovered',
            residentId: 'resident-recovered',
            channel: 'messenger',
            lastInboundAt: sentAt,
            kind: 'advisory',
            messageBody: input.message,
            options: [],
            respondBy: null,
            sentAt,
          },
          {
            deliveryId: 'delivery-unreachable',
            residentId: 'resident-unreachable',
            channel: 'messenger',
            lastInboundAt: null,
            kind: 'advisory',
            messageBody: input.message,
            options: [],
            respondBy: null,
            sentAt,
          },
          {
            deliveryId: 'delivery-recovered-survey',
            residentId: 'resident-recovered-survey',
            channel: 'messenger',
            lastInboundAt: sentAt,
            kind: 'survey',
            messageBody: 'Are you safe?\n\nPlease respond by tomorrow.',
            options: ['Safe', 'Need help'],
            respondBy: new Date(Date.now() + 60 * 60_000),
            broadcastId,
            sentAt,
          },
          {
            deliveryId: 'delivery-expired-survey',
            residentId: 'resident-expired',
            channel: 'messenger',
            lastInboundAt: sentAt,
            kind: 'survey',
            messageBody: 'Are you safe?',
            options: ['Safe', 'Need help'],
            respondBy: new Date(Date.now() - 60_000),
            broadcastId,
            sentAt,
          },
        ])
        .mockResolvedValueOnce([]),
      updateDeliveryStatus: vi.fn().mockResolvedValue(undefined),
    };
    const channels = {
      onMessage: vi.fn(),
      send: vi.fn().mockResolvedValue('message-recovered'),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await service.onModuleInit();

    await vi.waitFor(() =>
      expect(repository.updateDeliveryStatus).toHaveBeenCalledTimes(4),
    );
    expect(repository.findQueuedDeliveries).toHaveBeenNthCalledWith(
      1,
      null,
      100,
    );
    expect(repository.findQueuedDeliveries).toHaveBeenNthCalledWith(
      2,
      'delivery-expired-survey',
      100,
    );
    expect(channels.send).toHaveBeenCalledWith(
      'resident-recovered',
      'messenger',
      input.message,
    );
    expect(channels.send).toHaveBeenCalledWith(
      'resident-recovered-survey',
      'messenger',
      'Are you safe?\n\nPlease respond by tomorrow.',
      {
        choices: ['Safe', 'Need help'],
        choicePayloads: [`${broadcastId}:Safe`, `${broadcastId}:Need help`],
      },
    );
    expect(repository.updateDeliveryStatus.mock.calls).toEqual(
      expect.arrayContaining([
        ['delivery-recovered', 'sent', sentAt],
        ['delivery-recovered-survey', 'sent', sentAt],
        ['delivery-unreachable', 'failed', null],
        ['delivery-expired-survey', 'failed', null],
      ]),
    );
  });

  it('queues deliveries and records each delivery outcome', async () => {
    const repository = {
      createAdvisory: vi.fn(),
      updateDeliveryStatus: vi.fn().mockResolvedValue(undefined),
      findBroadcastSummary: vi.fn(),
    };
    const channels = {
      send: vi.fn(async (residentId: string) => {
        if (residentId === 'resident-failed') {
          throw new Error('Messenger rejected the send');
        }
        return 'message-1';
      }),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );
    const summary: BroadcastSummary = {
      id: broadcastId,
      kind: 'advisory',
      title: 'Gale warning',
      messageBody: 'Stay clear of the shore.',
      isPublished: true,
      sentAt: new Date('2026-10-29T08:30:00.000Z'),
      createdBy: { id: responderId, name: 'Maria Santos' },
      deliveries: { queued: 4, sent: 0, failed: 0, outside_window: 0 },
    };
    repository.createAdvisory.mockImplementation(
      async ({ sentAt }: { sentAt: Date }) => {
        const hour = 60 * 60 * 1000;
        const recipient = (
          suffix: string,
          lastInboundAt: Date,
        ): BroadcastRecipient => ({
          deliveryId: `delivery-${suffix}`,
          residentId: `resident-${suffix}`,
          channel: 'messenger',
          lastInboundAt,
        });
        return {
          id: broadcastId,
          recipients: [
            recipient('sent', new Date(sentAt.getTime() - 24 * hour + 1)),
            recipient('failed', new Date(sentAt.getTime() - 1 * hour)),
            recipient('boundary', new Date(sentAt.getTime() - 24 * hour)),
            recipient('outside', new Date(sentAt.getTime() - 24 * hour - 1)),
          ],
        };
      },
    );
    repository.findBroadcastSummary.mockResolvedValue(summary);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

    await expect(service.createAdvisory(input, responderId)).resolves.toBe(
      summary,
    );
    expect(channels.send).toHaveBeenCalledTimes(2);
    await vi.waitFor(() =>
      expect(repository.updateDeliveryStatus).toHaveBeenCalledTimes(4),
    );

    expect(repository.createAdvisory).toHaveBeenCalledWith(
      expect.objectContaining({
        createdBy: responderId,
        title: input.title,
        messageBody: input.message,
        targetBarangayIds: input.targetBarangayIds,
        targetHazards: input.targetHazards,
        targetLandTypes: input.targetLandTypes,
      }),
    );
    expect(channels.send).toHaveBeenCalledWith(
      'resident-sent',
      'messenger',
      input.message,
    );
    expect(repository.updateDeliveryStatus.mock.calls).toEqual(
      expect.arrayContaining([
        ['delivery-sent', 'sent', expect.any(Date)],
        ['delivery-failed', 'failed', null],
        ['delivery-boundary', 'outside_window', null],
        ['delivery-outside', 'outside_window', null],
      ]),
    );
    expect(repository.findBroadcastSummary).toHaveBeenCalledWith(broadcastId);
  });

  it('marks opted-in residents without a Messenger identity as failed', async () => {
    const repository = {
      createAdvisory: vi.fn().mockResolvedValue({
        id: broadcastId,
        recipients: [
          {
            deliveryId: 'delivery-no-messenger',
            residentId: 'resident-no-messenger',
            channel: 'messenger',
            lastInboundAt: null,
          } satisfies BroadcastRecipient,
        ],
      }),
      updateDeliveryStatus: vi.fn().mockResolvedValue(undefined),
      findBroadcastSummary: vi.fn().mockResolvedValue({
        id: broadcastId,
        kind: 'advisory',
        title: input.title,
        messageBody: input.message,
        isPublished: true,
        sentAt: new Date(),
        createdBy: { id: responderId, name: 'Maria Santos' },
        deliveries: { queued: 0, sent: 0, failed: 1, outside_window: 0 },
      } satisfies BroadcastSummary),
    };
    const channels = { send: vi.fn() };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await service.createAdvisory(input, responderId);

    await vi.waitFor(() =>
      expect(repository.updateDeliveryStatus).toHaveBeenCalledWith(
        'delivery-no-messenger',
        'failed',
        null,
      ),
    );
    expect(channels.send).not.toHaveBeenCalled();
  });

  it('sends survey questions with their answer options as quick replies', async () => {
    const survey: SurveyCreate = {
      question: 'Are you safe?',
      options: ['Safe', 'Need help'],
      respondBy: new Date(Date.now() + 60 * 60_000),
      targetBarangayIds: input.targetBarangayIds,
      targetHazards: input.targetHazards,
      targetLandTypes: input.targetLandTypes,
    };
    const recipient: BroadcastRecipient = {
      deliveryId: 'delivery-survey',
      residentId: 'resident-survey',
      channel: 'messenger',
      lastInboundAt: new Date(),
    };
    const repository = {
      createSurvey: vi.fn().mockResolvedValue({
        id: broadcastId,
        recipients: [recipient],
      }),
      updateDeliveryStatus: vi.fn().mockResolvedValue(undefined),
      findBroadcastSummary: vi.fn().mockResolvedValue({
        id: broadcastId,
        kind: 'survey',
        title: null,
        messageBody: survey.question,
        isPublished: false,
        sentAt: new Date(),
        createdBy: { id: responderId, name: 'Maria Santos' },
        deliveries: { queued: 1, sent: 0, failed: 0, outside_window: 0 },
      } satisfies BroadcastSummary),
    };
    const channels = { send: vi.fn().mockResolvedValue('message-1') };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await service.createSurvey(survey, responderId);

    expect(repository.createSurvey).toHaveBeenCalledWith(
      expect.objectContaining({
        ...survey,
        createdBy: responderId,
        sentAt: expect.any(Date),
      }),
    );
    await vi.waitFor(() =>
      expect(channels.send).toHaveBeenCalledWith(
        recipient.residentId,
        'messenger',
        expect.stringContaining(`${survey.question}\n\nPlease respond by`),
        {
          choices: survey.options,
          choicePayloads: survey.options.map(
            (option) => `${broadcastId}:${option}`,
          ),
        },
      ),
    );
  });

  it('marks a new survey delivery failed when its deadline has passed', async () => {
    const survey: SurveyCreate = {
      question: 'Are you safe?',
      options: ['Safe', 'Need help'],
      respondBy: new Date(Date.now() - 60_000),
      targetBarangayIds: input.targetBarangayIds,
      targetHazards: input.targetHazards,
      targetLandTypes: input.targetLandTypes,
    };
    const recipient: BroadcastRecipient = {
      deliveryId: 'delivery-expired-new',
      residentId: 'resident-expired-new',
      channel: 'messenger',
      lastInboundAt: new Date(),
    };
    const repository = {
      createSurvey: vi.fn().mockResolvedValue({
        id: broadcastId,
        recipients: [recipient],
      }),
      updateDeliveryStatus: vi.fn().mockResolvedValue(undefined),
      findBroadcastSummary: vi.fn().mockResolvedValue({
        id: broadcastId,
        kind: 'survey',
        title: null,
        messageBody: survey.question,
        isPublished: false,
        sentAt: new Date(),
        createdBy: { id: responderId, name: 'Maria Santos' },
        deliveries: { queued: 1, sent: 0, failed: 0, outside_window: 0 },
      } satisfies BroadcastSummary),
    };
    const channels = { send: vi.fn() };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await service.createSurvey(survey, responderId);

    await vi.waitFor(() =>
      expect(repository.updateDeliveryStatus).toHaveBeenCalledWith(
        recipient.deliveryId,
        'failed',
        null,
      ),
    );
    expect(channels.send).not.toHaveBeenCalled();
  });

  it('uses the Messenger quick reply payload when matching a survey response', async () => {
    const repository = {
      findQueuedDeliveries: vi.fn().mockResolvedValue([]),
      findSurveyOptionToRespond: vi.fn().mockResolvedValue({
        broadcastId,
        optionId: 'option-1',
        status: 'open',
      }),
      createSurveyResponse: vi.fn().mockResolvedValue(true),
    };
    const handlers: Array<
      (
        thread: Thread,
        message: Message,
        recorded: RecordedMessage,
      ) => Promise<boolean | void>
    > = [];
    const channels = {
      onMessage: vi.fn((handler: (typeof handlers)[number]) =>
        handlers.push(handler),
      ),
      send: vi.fn().mockResolvedValue('message-1'),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );
    await service.onModuleInit();

    await handlers[0]!(
      { adapter: { name: 'messenger' } } as unknown as Thread,
      {
        text: '',
        raw: {
          message: {
            quick_reply: { payload: `${broadcastId}:Need help` },
          },
        },
      } as unknown as Message,
      {
        messageId: 'message-1',
        residentId: 'resident-1',
        firstContact: false,
      },
    );

    expect(repository.findSurveyOptionToRespond).toHaveBeenCalledWith(
      'resident-1',
      'messenger',
      'Need help',
      expect.any(Date),
      broadcastId,
    );
    expect(repository.createSurveyResponse).toHaveBeenCalledWith(
      broadcastId,
      'resident-1',
      'option-1',
    );
    expect(channels.send).toHaveBeenCalledWith(
      'resident-1',
      'messenger',
      'Thank you. Your response has been recorded.',
    );
  });

  it('records an eligible survey answer and consumes the quick reply', async () => {
    const repository = {
      findSurveyOptionToRespond: vi.fn().mockResolvedValue({
        broadcastId,
        optionId: 'option-1',
        status: 'open',
      }),
      createSurveyResponse: vi.fn().mockResolvedValue(true),
    };
    const channels = { send: vi.fn().mockResolvedValue('message-1') };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await expect(
      service.handleSurveyResponse('resident-1', 'messenger', 'Need help'),
    ).resolves.toBe(true);

    expect(repository.createSurveyResponse).toHaveBeenCalledWith(
      broadcastId,
      'resident-1',
      'option-1',
    );
    expect(channels.send).toHaveBeenCalledWith(
      'resident-1',
      'messenger',
      'Thank you. Your response has been recorded.',
    );
  });

  it('consumes an expired survey quick reply without recording an answer', async () => {
    const repository = {
      findSurveyOptionToRespond: vi.fn().mockResolvedValue({
        broadcastId,
        optionId: 'option-1',
        status: 'expired',
      }),
      createSurveyResponse: vi.fn(),
    };
    const channels = { send: vi.fn().mockResolvedValue('message-1') };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await expect(
      service.handleSurveyResponse('resident-1', 'messenger', 'Need help'),
    ).resolves.toBe(true);

    expect(repository.createSurveyResponse).not.toHaveBeenCalled();
    expect(channels.send).toHaveBeenCalledWith(
      'resident-1',
      'messenger',
      'This check-in survey is closed. Your response was not recorded.',
    );
  });

  it('does not duplicate a resident survey answer', async () => {
    const repository = {
      findSurveyOptionToRespond: vi.fn().mockResolvedValue({
        broadcastId,
        optionId: 'option-1',
        status: 'answered',
      }),
      createSurveyResponse: vi.fn(),
    };
    const channels = { send: vi.fn() };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await expect(
      service.handleSurveyResponse('resident-1', 'messenger', 'Need help'),
    ).resolves.toBe(true);

    expect(repository.createSurveyResponse).not.toHaveBeenCalled();
    expect(channels.send).not.toHaveBeenCalled();
  });

  it('does not record or consume a message that is not a survey option', async () => {
    const repository = {
      findSurveyOptionToRespond: vi.fn().mockResolvedValue(null),
      createSurveyResponse: vi.fn(),
    };
    const channels = { send: vi.fn() };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await expect(
      service.handleSurveyResponse('resident-1', 'messenger', 'I need help'),
    ).resolves.toBe(false);
    expect(repository.createSurveyResponse).not.toHaveBeenCalled();
  });

  it('limits concurrent sends and returns before queued sends finish', async () => {
    const recipientCount = 8;
    const recipients: BroadcastRecipient[] = Array.from(
      { length: recipientCount },
      (_, index) => ({
        deliveryId: `delivery-${index}`,
        residentId: `resident-${index}`,
        channel: 'messenger',
        lastInboundAt: new Date(),
      }),
    );
    const repository = {
      createAdvisory: vi.fn().mockResolvedValue({
        id: broadcastId,
        recipients,
      }),
      updateDeliveryStatus: vi.fn().mockResolvedValue(undefined),
      findBroadcastSummary: vi.fn().mockResolvedValue({
        id: broadcastId,
        kind: 'advisory',
        title: input.title,
        messageBody: input.message,
        isPublished: true,
        sentAt: new Date(),
        createdBy: { id: responderId, name: 'Maria Santos' },
        deliveries: {
          queued: recipientCount,
          sent: 0,
          failed: 0,
          outside_window: 0,
        },
      } satisfies BroadcastSummary),
    };
    let activeSends = 0;
    let maxActiveSends = 0;
    const pendingSends: Array<() => void> = [];
    const channels = {
      send: vi.fn(
        () =>
          new Promise<string>((resolve) => {
            activeSends += 1;
            maxActiveSends = Math.max(maxActiveSends, activeSends);
            pendingSends.push(() => {
              activeSends -= 1;
              resolve('message-1');
            });
          }),
      ),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
      intake,
    );

    await service.createAdvisory(input, responderId);

    expect(channels.send).toHaveBeenCalledTimes(5);
    expect(repository.updateDeliveryStatus).not.toHaveBeenCalled();
    expect(maxActiveSends).toBe(5);

    let completed = 0;
    while (completed < recipientCount) {
      const batch = pendingSends.splice(0);
      completed += batch.length;
      batch.forEach((resolve) => resolve());
      if (completed < recipientCount) {
        await vi.waitFor(() =>
          expect(channels.send).toHaveBeenCalledTimes(
            Math.min(completed + 5, recipientCount),
          ),
        );
      }
    }

    await vi.waitFor(() =>
      expect(repository.updateDeliveryStatus).toHaveBeenCalledTimes(
        recipientCount,
      ),
    );
    expect(maxActiveSends).toBe(5);
  });
});

describe('BroadcastsService.setAdvisoryPublished', () => {
  const details: BroadcastDetail = {
    id: broadcastId,
    kind: 'advisory',
    title: 'Gale warning',
    messageBody: 'Stay clear of the shore.',
    isPublished: false,
    sentAt: new Date('2026-10-29T08:30:00.000Z'),
    respondBy: null,
    options: [],
    responses: [],
    createdBy: { id: responderId, name: 'Maria Santos' },
    target: { barangays: [], hazards: [], landTypes: [] },
    deliveries: [],
    deliveryCounts: { queued: 0, sent: 0, failed: 0, outside_window: 0 },
  };

  it('returns the advisory after changing its publish flag', async () => {
    const repository = {
      setAdvisoryPublished: vi.fn().mockResolvedValue(true),
      findBroadcastDetails: vi.fn().mockResolvedValue(details),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      {} as ChannelsService,
      intake,
    );

    await expect(
      service.setAdvisoryPublished(broadcastId, false),
    ).resolves.toBe(details);
    expect(repository.setAdvisoryPublished).toHaveBeenCalledWith(
      broadcastId,
      false,
    );
  });

  it('throws when the record is not a sent advisory', async () => {
    const repository = {
      setAdvisoryPublished: vi.fn().mockResolvedValue(false),
      findBroadcastDetails: vi.fn(),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      {} as ChannelsService,
      intake,
    );

    await expect(
      service.setAdvisoryPublished(broadcastId, true),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findBroadcastDetails).not.toHaveBeenCalled();
  });
});

describe('BroadcastsService.estimateReach', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts target residents by what sending now would do', async () => {
    const now = new Date('2026-10-29T08:30:00.000Z');
    vi.useFakeTimers({ now });
    const hoursAgo = (hours: number) =>
      new Date(now.getTime() - hours * 60 * 60_000);
    const repository = {
      findTargetRecipients: vi.fn().mockResolvedValue(
        [hoursAgo(1), hoursAgo(23), hoursAgo(24), hoursAgo(72), null].map(
          (lastInboundAt, index) => ({
            residentId: `resident-${index}`,
            channel: 'messenger',
            lastInboundAt,
          }),
        ),
      ),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      {} as ChannelsService,
      intake,
    );
    const target = {
      targetBarangayIds: input.targetBarangayIds,
      targetHazards: input.targetHazards,
      targetLandTypes: input.targetLandTypes,
    };

    await expect(service.estimateReach(target)).resolves.toEqual({
      reachable: 2,
      outsideWindow: 2,
      unreachable: 1,
    });
    expect(repository.findTargetRecipients).toHaveBeenCalledWith(target);
  });
});

describe('BroadcastsService.findBroadcastPage', () => {
  // 00:30 on Dec 7 in the Philippines.
  const now = new Date('2026-12-06T16:30:00.000Z');
  const query = {
    page: 1,
    search: '',
    sort: 'sent.desc',
  } as const;

  it.each([
    [undefined, undefined],
    ['today', new Date('2026-12-06T16:00:00.000Z')],
    ['7d', new Date('2026-11-29T16:30:00.000Z')],
  ] as const)(
    'reads the %s sent range as a cutoff of %s',
    async (sent, sentSince) => {
      const repository = {
        findBroadcastPage: vi
          .fn()
          .mockResolvedValue({ items: [], page: 1, total: 0 }),
      };
      const service = new BroadcastsService(
        repository as unknown as BroadcastsRepository,
        {} as ChannelsService,
        intake,
      );

      await service.findBroadcastPage({ ...query, sent }, now);

      expect(repository.findBroadcastPage).toHaveBeenCalledWith({
        ...query,
        sentSince,
      });
    },
  );
});
