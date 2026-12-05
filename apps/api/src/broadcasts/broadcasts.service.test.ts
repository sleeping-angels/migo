import { Logger } from '@nestjs/common';
import type { AdvisoryCreate, BroadcastSummary } from '@repo/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChannelsService } from '../channels/channels.service.js';
import type { BroadcastRecipient } from './broadcasts.repository.js';
import type { BroadcastsRepository } from './broadcasts.repository.js';
import { BroadcastsService } from './broadcasts.service.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const broadcastId = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const responderId = 'responder-1';
const input: AdvisoryCreate = {
  title: 'Gale warning',
  message: 'Stay clear of the shore.',
  targetBarangayIds: [],
  targetHazards: ['storm_surge'],
  targetLandTypes: ['coastal'],
};

describe('BroadcastsService.createAdvisory', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends only within the 24-hour window and records each delivery outcome', async () => {
    const repository = {
      createAdvisory: vi.fn(),
      findAdvisoryForResend: vi.fn(),
      updateDeliveryStatus: vi.fn().mockResolvedValue(undefined),
      findAdvisorySummary: vi.fn(),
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
    );
    const summary: BroadcastSummary = {
      id: broadcastId,
      kind: 'advisory',
      messageBody: 'Gale warning\n\nStay clear of the shore.',
      sentAt: new Date('2026-10-29T08:30:00.000Z'),
      createdBy: { id: responderId, name: 'Maria Santos' },
      deliveries: { queued: 0, sent: 1, failed: 1, outside_window: 2 },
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
    repository.findAdvisorySummary.mockResolvedValue(summary);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

    await expect(service.createAdvisory(input, responderId)).resolves.toBe(
      summary,
    );

    expect(repository.createAdvisory).toHaveBeenCalledWith(
      expect.objectContaining({
        createdBy: responderId,
        messageBody: 'Gale warning\n\nStay clear of the shore.',
        targetBarangayIds: [],
        targetHazards: input.targetHazards,
        targetLandTypes: input.targetLandTypes,
      }),
    );
    expect(channels.send).toHaveBeenCalledTimes(2);
    expect(repository.updateDeliveryStatus.mock.calls).toEqual(
      expect.arrayContaining([
        ['delivery-sent', 'sent', expect.any(Date)],
        ['delivery-failed', 'failed', null],
        ['delivery-boundary', 'outside_window', null],
        ['delivery-outside', 'outside_window', null],
      ]),
    );
    expect(repository.findAdvisorySummary).toHaveBeenCalledWith(broadcastId);
  });

  it('resends the saved message and target as a separate advisory', async () => {
    const repository = {
      createAdvisory: vi.fn().mockResolvedValue({
        id: broadcastId,
        recipients: [],
      }),
      findAdvisoryForResend: vi.fn().mockResolvedValue({
        messageBody: 'Gale warning\n\nStay clear of the shore.',
        targetBarangayIds: ['00000000-0000-4000-8000-000000000001'],
        targetHazards: ['storm_surge'],
        targetLandTypes: ['coastal'],
        targetHazard: null,
        targetIncidentTypeId: null,
      }),
      updateDeliveryStatus: vi.fn(),
      findAdvisorySummary: vi.fn().mockResolvedValue({
        id: broadcastId,
        kind: 'advisory',
        messageBody: 'Gale warning\n\nStay clear of the shore.',
        sentAt: new Date('2026-10-29T08:30:00.000Z'),
        createdBy: { id: responderId, name: 'Maria Santos' },
        deliveries: { queued: 0, sent: 0, failed: 0, outside_window: 0 },
      } satisfies BroadcastSummary),
    };
    const channels = { send: vi.fn() };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      channels as unknown as ChannelsService,
    );

    await service.resendAdvisory(broadcastId, responderId);

    expect(repository.findAdvisoryForResend).toHaveBeenCalledWith(broadcastId);
    expect(repository.createAdvisory).toHaveBeenCalledWith({
      createdBy: responderId,
      messageBody: 'Gale warning\n\nStay clear of the shore.',
      targetBarangayIds: ['00000000-0000-4000-8000-000000000001'],
      targetHazards: ['storm_surge'],
      targetLandTypes: ['coastal'],
      sentAt: expect.any(Date),
    });
    expect(repository.findAdvisorySummary).toHaveBeenCalledWith(broadcastId);
    expect(channels.send).not.toHaveBeenCalled();
  });

  it('does not resend historical incident-type targets to a broader audience', async () => {
    const repository = {
      findAdvisoryForResend: vi.fn().mockResolvedValue({
        messageBody: 'Historical advisory',
        targetBarangayIds: [],
        targetHazards: [],
        targetLandTypes: [],
        targetHazard: null,
        targetIncidentTypeId: 'incident-type-1',
      }),
      createAdvisory: vi.fn(),
    };
    const service = new BroadcastsService(
      repository as unknown as BroadcastsRepository,
      {} as ChannelsService,
    );

    await expect(
      service.resendAdvisory(broadcastId, responderId),
    ).rejects.toThrow(
      'This advisory uses a historical target and cannot be resent',
    );
    expect(repository.createAdvisory).not.toHaveBeenCalled();
  });
});
