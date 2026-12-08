import { Logger } from '@nestjs/common';
import { UNDO_STATUS_GRACE_SECONDS } from '@repo/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChannelsService } from '../channels/channels.service.js';
import type { InfoService } from '../info/info.service.js';
import type { FeedbackRepository } from './feedback.repository.js';
import {
  CONFIRMED_REPLY,
  FeedbackService,
  NO_REPORT_REPLY,
  STATUS_COPY,
} from './feedback.service.js';

vi.mock('../config/env.js', () => ({
  env: { WEB_URL: 'https://migo.example' },
}));

const EMERGENCY_LINE = 'For emergencies, call 911 or the edited office.';

const link = {
  status: 'pending' as const,
  trackingToken: 'tok_123',
  incidentType: 'Fire',
};

describe('FeedbackService', () => {
  const repository = {
    findStatusByToken: vi.fn(),
    findReportLink: vi.fn(),
    findLatestReport: vi.fn(),
    findNotifyTarget: vi.fn(),
  };
  const channels = { send: vi.fn() };
  const info = { emergencyLine: () => Promise.resolve(EMERGENCY_LINE) };
  const service = new FeedbackService(
    repository as unknown as FeedbackRepository,
    channels as unknown as ChannelsService,
    info as unknown as InfoService,
  );

  afterEach(() => vi.resetAllMocks());

  describe('confirmReport', () => {
    it('carries the status link and the hotline', async () => {
      repository.findReportLink.mockResolvedValue(link);

      expect(await service.confirmReport('report-1')).toBe(
        [
          CONFIRMED_REPLY,
          'Track it here: https://migo.example/status/tok_123',
          EMERGENCY_LINE,
        ].join('\n'),
      );
      expect(repository.findReportLink).toHaveBeenCalledWith('report-1');
    });
  });

  describe('statusReply', () => {
    it("gives the resident's newest report's status and link", async () => {
      repository.findLatestReport.mockResolvedValue(link);

      expect(await service.statusReply('resident-1')).toBe(
        [
          `Your latest fire report: ${STATUS_COPY.pending}`,
          'Track it here: https://migo.example/status/tok_123',
          EMERGENCY_LINE,
        ].join('\n'),
      );
      expect(repository.findLatestReport).toHaveBeenCalledWith('resident-1');
    });

    it('says so when the resident has no report', async () => {
      repository.findLatestReport.mockResolvedValue(null);

      expect(await service.statusReply('resident-1')).toBe(
        `${NO_REPORT_REPLY}\n${EMERGENCY_LINE}`,
      );
    });
  });

  describe('statusChanged', () => {
    const hour = 60 * 60 * 1000;
    const target = (fields = {}) => ({
      ...link,
      status: 'dispatched',
      residentId: 'resident-1',
      lastInboundAt: new Date(Date.now() - hour),
      ...fields,
    });
    /** Lets the undo window pass and the send settle. */
    const settle = () =>
      vi.advanceTimersByTimeAsync(UNDO_STATUS_GRACE_SECONDS * 1000);

    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('messages the resident once the undo window passes', async () => {
      repository.findNotifyTarget.mockResolvedValue(target());

      service.statusChanged('report-1', 'validated');
      await vi.advanceTimersByTimeAsync(UNDO_STATUS_GRACE_SECONDS * 1000 - 1);
      expect(channels.send).not.toHaveBeenCalled();
      await settle();

      expect(channels.send).toHaveBeenCalledExactlyOnceWith(
        'resident-1',
        'messenger',
        [
          `Update on your fire report: ${STATUS_COPY.dispatched}`,
          'Track it here: https://migo.example/status/tok_123',
          EMERGENCY_LINE,
        ].join('\n'),
        { reportId: 'report-1' },
      );
    });

    it('sends nothing when the move is undone in time', async () => {
      // validated → dispatched, then undone back to validated.
      repository.findNotifyTarget.mockResolvedValue(
        target({ status: 'validated' }),
      );

      service.statusChanged('report-1', 'validated');
      service.statusChanged('report-1', 'dispatched');
      await settle();

      expect(repository.findNotifyTarget).toHaveBeenCalledOnce();
      expect(channels.send).not.toHaveBeenCalled();
    });

    it('sends once for moves in quick succession', async () => {
      repository.findNotifyTarget.mockResolvedValue(target());

      service.statusChanged('report-1', 'pending');
      service.statusChanged('report-1', 'validated');
      await settle();

      expect(channels.send).toHaveBeenCalledOnce();
    });

    it.each([
      [
        "outside Messenger's 24-hour window",
        { lastInboundAt: new Date(Date.now() - 25 * hour) },
      ],
      ['without a Messenger identity', { lastInboundAt: null }],
      ['without a resident', { residentId: null }],
    ])('sends nothing %s', async (_, fields) => {
      repository.findNotifyTarget.mockResolvedValue(target(fields));

      service.statusChanged('report-1', 'validated');
      await settle();

      expect(channels.send).not.toHaveBeenCalled();
    });

    it('swallows a failed send', async () => {
      repository.findNotifyTarget.mockResolvedValue(target());
      channels.send.mockRejectedValue(new Error('Meta refused'));

      service.statusChanged('report-1', 'validated');
      await settle();

      expect(Logger.prototype.error).toHaveBeenCalled();
    });
  });
});
