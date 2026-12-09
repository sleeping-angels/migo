import { Logger } from '@nestjs/common';
import {
  REPORT_EVENTS,
  type ReportFeedItem,
  type WebReport,
} from '@repo/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BarangayService } from '../geo/barangay.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import type { ResidentsService } from '../residents/residents.service.js';
import type { ReportsService } from '../triage/reports.service.js';
import { IntakeService } from './intake.service.js';
import type { IntakeRepository } from './intake.repository.js';

vi.mock('../config/env.js', () => ({ env: {} }));

/** Intake's data access; transactions run the callback on `tx`. */
const tx = {};
const repository = {
  transaction: vi.fn((run: (t: typeof tx) => unknown) => run(tx)),
  lock: vi.fn(),
  insertReport: vi.fn(),
  findOpenReport: vi.fn(),
  findLastPendingReport: vi.fn(),
  linkMessage: vi.fn(),
  cancelReport: vi.fn(),
  findProgress: vi.fn(),
  updateReport: vi.fn(),
  addVictims: vi.fn(),
};
const asRepository = repository as unknown as IntakeRepository;

/** Triage's feed lookup, which intake calls to push new reports. */
const reports = { findFeedItem: vi.fn() };
const asReports = reports as unknown as ReportsService;

/** Geo's containment lookup, for a shared location without a barangay. */
const barangays = { findContaining: vi.fn() };
const asBarangays = barangays as unknown as BarangayService;

/** The profile service, which saves the `/report` form's sender. */
const residents = { createResident: vi.fn(), details: vi.fn() };
const asResidents = residents as unknown as ResidentsService;

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const createdAt = new Date('2026-10-29T08:30:00.000Z');
const item: ReportFeedItem = {
  id,
  status: 'pending',
  isProxy: false,
  incidentType: null,
  severity: null,
  severityEstimated: false,
  barangay: null,
  locationText: null,
  location: null,
  incidentAt: null,
  sourceChannel: 'messenger',
  parsedAutomatically: false,
  parseConfidence: null,
  resident: { id, name: null },
  creator: null,
  victimCount: 0,
  firstMessage: null,
  cancelledByResident: false,
  createdAt,
  updatedAt: createdAt,
};

describe('IntakeService.createReport', () => {
  it('saves the report and pushes it to the feed', async () => {
    repository.insertReport.mockResolvedValue({ id, trackingToken: 'tok' });
    reports.findFeedItem.mockResolvedValue(item);
    const realtime = { toDashboard: vi.fn() };
    const intake = new IntakeService(
      asRepository,
      realtime as unknown as RealtimeService,
      asReports,
      asBarangays,
      asResidents,
    );

    const input = { residentId: id, sourceChannel: 'messenger' } as const;
    await expect(intake.createReport(input)).resolves.toEqual({
      id,
      trackingToken: 'tok',
    });
    expect(repository.insertReport).toHaveBeenCalledWith(input);
    expect(realtime.toDashboard).toHaveBeenCalledWith('report:created', {
      ...item,
      createdAt: createdAt.toISOString(),
      updatedAt: createdAt.toISOString(),
    });
  });
});

describe('IntakeService.receiveMessage', () => {
  const realtime = { toDashboard: vi.fn() };
  const intake = new IntakeService(
    asRepository,
    realtime as unknown as RealtimeService,
    asReports,
    asBarangays,
    asResidents,
  );
  const input = {
    residentId: id,
    messageId: 'a1b2c3d4-0000-4000-8000-000000000001',
    channel: 'messenger',
  } as const;

  afterEach(() => vi.clearAllMocks());

  it('starts a pending report from the first message', async () => {
    repository.findOpenReport.mockResolvedValue(null);
    repository.insertReport.mockResolvedValue({ id, trackingToken: 'tok' });
    reports.findFeedItem.mockResolvedValue(item);

    await expect(intake.receiveMessage(input)).resolves.toEqual({
      reportId: id,
      created: true,
    });
    expect(repository.lock).toHaveBeenCalledWith(`intake:${id}`, tx);
    expect(repository.insertReport).toHaveBeenCalledWith(
      {
        residentId: id,
        sourceChannel: 'messenger',
        messageIds: [input.messageId],
      },
      tx,
    );
    expect(realtime.toDashboard).toHaveBeenCalledWith(
      'report:created',
      expect.objectContaining({ id }),
    );
  });

  it('files later messages under the open report', async () => {
    repository.findOpenReport.mockResolvedValue(id);

    await expect(intake.receiveMessage(input)).resolves.toEqual({
      reportId: id,
      created: false,
    });
    expect(repository.findOpenReport).toHaveBeenCalledWith(id, 'messenger', tx);
    expect(repository.linkMessage).toHaveBeenCalledWith(
      input.messageId,
      id,
      tx,
    );
    expect(repository.insertReport).not.toHaveBeenCalled();
    expect(realtime.toDashboard).not.toHaveBeenCalled();
  });

  it('starts a new report on request despite an open one', async () => {
    repository.findOpenReport.mockResolvedValue(id);
    repository.insertReport.mockResolvedValue({ id, trackingToken: 'tok' });
    reports.findFeedItem.mockResolvedValue(item);

    await expect(
      intake.receiveMessage({ ...input, newReport: true }),
    ).resolves.toEqual({ reportId: id, created: true });
    expect(repository.findOpenReport).not.toHaveBeenCalled();
    expect(repository.linkMessage).not.toHaveBeenCalled();
    expect(repository.insertReport).toHaveBeenCalledOnce();
  });
});

describe('IntakeService.createWebReport', () => {
  const realtime = { toDashboard: vi.fn() };
  const intake = new IntakeService(
    asRepository,
    realtime as unknown as RealtimeService,
    asReports,
    asBarangays,
    asResidents,
  );
  const residentId = 'c0ffee00-0000-4000-8000-000000000001';
  const barangayId = 'c0ffee00-0000-4000-8000-000000000002';
  const point = { lng: 122.23, lat: 10.64 };
  const input: WebReport = {
    contactNumber: '09171234567',
    severity: 'high',
    victims: [],
  };

  afterEach(() => vi.clearAllMocks());

  it('files the report on the web channel under a new resident with the number', async () => {
    residents.createResident.mockResolvedValue(residentId);
    repository.insertReport.mockResolvedValue({ id, trackingToken: 'tok' });
    reports.findFeedItem.mockResolvedValue(item);

    await expect(intake.createWebReport(input)).resolves.toEqual({
      id,
      trackingToken: 'tok',
    });
    // The form shows the privacy notice, so sending it records the notice.
    expect(residents.createResident).toHaveBeenCalledWith(
      { contactNumber: '09171234567', privacyNoticeAt: expect.any(Date) },
      tx,
    );
    expect(repository.insertReport).toHaveBeenCalledWith(
      expect.objectContaining({
        residentId,
        sourceChannel: 'web',
        severity: 'high',
      }),
      tx,
    );
    expect(realtime.toDashboard).toHaveBeenCalledWith(
      'report:created',
      expect.objectContaining({ id }),
    );
  });

  it('places a shared location without a barangay in the barangay it falls in', async () => {
    residents.createResident.mockResolvedValue(residentId);
    repository.insertReport.mockResolvedValue({ id, trackingToken: 'tok' });
    reports.findFeedItem.mockResolvedValue(item);
    barangays.findContaining.mockResolvedValue({ id: barangayId });

    await intake.createWebReport({ ...input, location: point });

    expect(barangays.findContaining).toHaveBeenCalledWith(point);
    expect(repository.insertReport).toHaveBeenCalledWith(
      expect.objectContaining({ barangayId, location: point }),
      tx,
    );
  });

  it('keeps the barangay the resident chose', async () => {
    residents.createResident.mockResolvedValue(residentId);
    repository.insertReport.mockResolvedValue({ id, trackingToken: 'tok' });
    reports.findFeedItem.mockResolvedValue(item);

    await intake.createWebReport({ ...input, barangayId, location: point });

    expect(barangays.findContaining).not.toHaveBeenCalled();
    expect(repository.insertReport).toHaveBeenCalledWith(
      expect.objectContaining({ barangayId }),
      tx,
    );
  });

  it('still returns the tracking token when publishing the feed item fails', async () => {
    residents.createResident.mockResolvedValue(residentId);
    repository.insertReport.mockResolvedValue({ id, trackingToken: 'tok' });
    reports.findFeedItem.mockRejectedValue(new Error('feed down'));
    const log = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});

    await expect(intake.createWebReport(input)).resolves.toEqual({
      id,
      trackingToken: 'tok',
    });
    expect(log).toHaveBeenCalledWith(
      `Failed to publish created for report ${id}`,
      expect.any(Error),
    );

    log.mockRestore();
  });
});

describe('IntakeService.hasOpenReport', () => {
  const intake = new IntakeService(
    asRepository,
    { toDashboard: vi.fn() } as unknown as RealtimeService,
    asReports,
    asBarangays,
    asResidents,
  );

  afterEach(() => vi.clearAllMocks());

  it('is true when a pending report holds the latest message', async () => {
    repository.findOpenReport.mockResolvedValue(id);
    await expect(intake.hasOpenReport(id, 'messenger')).resolves.toBe(true);
    expect(repository.findOpenReport).toHaveBeenCalledWith(id, 'messenger');
  });

  it('is false when no report is open', async () => {
    repository.findOpenReport.mockResolvedValue(null);
    await expect(intake.hasOpenReport(id, 'messenger')).resolves.toBe(false);
  });
});

describe('IntakeService.reopenToCancel', () => {
  const intake = new IntakeService(
    asRepository,
    { toDashboard: vi.fn() } as unknown as RealtimeService,
    asReports,
    asBarangays,
    asResidents,
  );
  const message = {
    residentId: id,
    messageId: 'msg-1',
    channel: 'messenger',
  } as const;

  afterEach(() => vi.clearAllMocks());

  it('files the tap under the last report while it is pending', async () => {
    repository.findLastPendingReport.mockResolvedValue(id);
    await expect(intake.reopenToCancel(message)).resolves.toBe(id);
    expect(repository.lock).toHaveBeenCalledWith(`intake:${id}`, tx);
    expect(repository.linkMessage).toHaveBeenCalledWith('msg-1', id, tx);
  });

  it('links nothing once no report is pending', async () => {
    repository.findLastPendingReport.mockResolvedValue(null);
    await expect(intake.reopenToCancel(message)).resolves.toBeNull();
    expect(repository.linkMessage).not.toHaveBeenCalled();
  });
});

describe('IntakeService.cancelReport', () => {
  const realtime = { toDashboard: vi.fn() };
  const intake = new IntakeService(
    asRepository,
    realtime as unknown as RealtimeService,
    asReports,
    asBarangays,
    asResidents,
  );

  afterEach(() => vi.clearAllMocks());

  it('pushes the cancelled report to the feed', async () => {
    repository.cancelReport.mockResolvedValue(true);
    reports.findFeedItem.mockResolvedValue({
      ...item,
      status: 'invalid',
      cancelledByResident: true,
    });

    await expect(intake.cancelReport(id)).resolves.toBe(true);
    expect(realtime.toDashboard).toHaveBeenCalledWith(
      'report:updated',
      expect.objectContaining({ id, cancelledByResident: true }),
    );
  });

  it('changes nothing once the report is no longer pending', async () => {
    repository.cancelReport.mockResolvedValue(false);

    await expect(intake.cancelReport(id)).resolves.toBe(false);
    expect(realtime.toDashboard).not.toHaveBeenCalled();
  });
});

describe('IntakeService.missingFields', () => {
  const intake = new IntakeService(
    asRepository,
    { toDashboard: vi.fn() } as unknown as RealtimeService,
    asReports,
    asBarangays,
    asResidents,
  );
  const progress = {
    residentId: id,
    incidentTypeId: id,
    barangayId: id,
    severity: 'high',
    anyoneHurt: 'no',
    isProxy: false,
    hasVictims: false,
  };

  it('skips the contact number saved on the profile', async () => {
    repository.findProgress.mockResolvedValue(progress);
    residents.details.mockResolvedValue({
      name: null,
      contactNumber: '09171234567',
      barangayId: null,
    });

    await expect(intake.missingFields(id)).resolves.toEqual([]);
    expect(residents.details).toHaveBeenCalledWith(id);
  });

  it('asks for the contact number when the profile has none', async () => {
    repository.findProgress.mockResolvedValue(progress);
    residents.details.mockResolvedValue({
      name: 'Juan',
      contactNumber: null,
      barangayId: null,
    });

    await expect(intake.missingFields(id)).resolves.toEqual(['contactNumber']);
  });

  it('asks for the contact number before anyone hurt', async () => {
    repository.findProgress.mockResolvedValue({
      ...progress,
      anyoneHurt: null,
      isProxy: null,
    });
    residents.details.mockResolvedValue({
      name: null,
      contactNumber: null,
      barangayId: null,
    });

    await expect(intake.missingFields(id)).resolves.toEqual([
      'contactNumber',
      'anyoneHurt',
      'isProxy',
    ]);
  });
});

describe('IntakeService report writes', () => {
  const realtime = { toDashboard: vi.fn() };
  const intake = new IntakeService(
    asRepository,
    realtime as unknown as RealtimeService,
    asReports,
    asBarangays,
    asResidents,
  );
  const victim = {
    sex: null,
    ageMin: null,
    ageMax: null,
    medicalCondition: null,
  };

  // Each write, and the repository call that says whether it was saved.
  const writes = [
    ['answer', 'updateReport', () => intake.answer(id, { severity: 'low' })],
    [
      'saveParse',
      'updateReport',
      () => intake.saveParse(id, { severity: 'low' }),
    ],
    ['addVictims', 'addVictims', () => intake.addVictims(id, [victim])],
  ] as const;

  afterEach(() => vi.clearAllMocks());

  it.each(writes)(
    '%s pushes the report to the feed when it was saved',
    async (_name, method, write) => {
      repository[method].mockResolvedValue(true);
      reports.findFeedItem.mockResolvedValue(item);

      await write();
      expect(realtime.toDashboard).toHaveBeenCalledWith(
        'report:updated',
        expect.objectContaining({ id }),
      );
    },
  );

  it.each(writes)(
    '%s pushes nothing once the report is no longer pending',
    async (_name, method, write) => {
      repository[method].mockResolvedValue(false);

      await write();
      expect(realtime.toDashboard).not.toHaveBeenCalled();
    },
  );
});

describe('IntakeService.addToReport', () => {
  const realtime = { toDashboard: vi.fn() };
  const intake = new IntakeService(
    asRepository,
    realtime as unknown as RealtimeService,
    asReports,
    asBarangays,
    asResidents,
  );
  const message = { residentId: id, messageId: 'msg-1' };

  afterEach(() => vi.clearAllMocks());

  it('alerts responders to a message on a report they took up', async () => {
    reports.findFeedItem.mockResolvedValue(item);
    await intake.addToReport(message, { id, status: 'dispatched' });
    expect(repository.linkMessage).toHaveBeenCalledWith('msg-1', id, tx);
    expect(realtime.toDashboard).toHaveBeenCalledWith(
      REPORT_EVENTS.message,
      expect.objectContaining({ id: item.id }),
    );
  });

  it('reopens a pending report quietly', async () => {
    await intake.addToReport(message, { id, status: 'pending' });
    expect(repository.linkMessage).toHaveBeenCalledWith('msg-1', id, tx);
    expect(realtime.toDashboard).not.toHaveBeenCalled();
  });
});
