import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { ReportFeedItem } from '@repo/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeedbackService } from '../feedback/feedback.service.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import { ReportsService } from './reports.service.js';
import type {
  EditableReport,
  TriageRepository,
  VictimRow,
} from './triage.repository.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const typeId = '1c2d3e4f-5a6b-4e2a-9f6b-0b9a3f4e8c1d';
const responder = 'responder-1';
const tx = {};

/** When the report last changed, as the form loaded it. */
const loadedAt = new Date('2026-12-01T08:10:00.000Z');

const current: EditableReport = {
  status: 'pending',
  updatedAt: loadedAt,
  isProxy: false,
  incidentTypeId: null,
  severity: 'moderate',
  severityEstimated: false,
  barangayId: null,
  locationText: 'Coastal road',
  location: null,
  incidentAt: new Date('2026-12-01T08:00:00.000Z'),
  anyoneHurt: 'yes',
};

const hurt: VictimRow = {
  id: '2d3e4f5a-6b0b-4a3f-9e8c-1d2e3f4a5b6c',
  sex: 'male',
  ageMin: 8,
  ageMax: 8,
  medicalCondition: 'Leg wound',
};

const at = new Date('2026-12-01T08:30:00.000Z');
const feedItem: ReportFeedItem = {
  id,
  status: 'pending',
  isProxy: false,
  incidentType: null,
  severity: 'high',
  severityEstimated: false,
  barangay: null,
  locationText: null,
  location: null,
  incidentAt: null,
  sourceChannel: 'messenger',
  parsedAutomatically: false,
  parseConfidence: null,
  resident: null,
  creator: null,
  victimCount: 0,
  firstMessage: null,
  cancelledByResident: false,
  createdAt: at,
  updatedAt: at,
};

describe('ReportsService', () => {
  const repository = {
    transaction: vi.fn((fn: (t: unknown) => unknown) => fn(tx)),
    lockForEdit: vi.fn(),
    isIntakeOpen: vi.fn(),
    updateReport: vi.fn(),
    insertEdits: vi.fn(),
    findActiveVictims: vi.fn(),
    insertVictim: vi.fn(),
    updateVictim: vi.fn(),
    removeVictim: vi.fn(),
    isActiveIncidentType: vi.fn(),
    barangayExists: vi.fn(),
    findDetail: vi.fn(),
    findFeedItem: vi.fn(),
    findFeedMatching: vi.fn(),
    findFeedPage: vi.fn(),
    findLatestEdit: vi.fn(),
  };
  const realtime = { toDashboard: vi.fn() };
  const feedback = { statusChanged: vi.fn() };
  const service = new ReportsService(
    repository as unknown as TriageRepository,
    realtime as unknown as RealtimeService,
    feedback as unknown as FeedbackService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    repository.lockForEdit.mockResolvedValue(current);
    repository.isIntakeOpen.mockResolvedValue(false);
    repository.isActiveIncidentType.mockResolvedValue(true);
    repository.barangayExists.mockResolvedValue(true);
    repository.findActiveVictims.mockResolvedValue([hurt]);
    repository.findDetail.mockResolvedValue({ id });
    repository.findFeedItem.mockResolvedValue(feedItem);
  });

  describe('findFeedPage', () => {
    const list = { search: 'baha', sort: ['severity.asc' as const] };
    const query = { page: 2, ...list };
    // 09:00 on Dec 7 in the Philippines.
    const now = new Date('2026-12-07T01:00:00.000Z');

    beforeEach(() => {
      repository.findFeedPage.mockResolvedValue({
        items: [feedItem],
        total: 26,
      });
    });

    it('returns the page with its size and the total that matches', async () => {
      await expect(service.findFeedPage(query, now)).resolves.toEqual({
        items: [feedItem],
        page: 2,
        pageSize: 25,
        total: 26,
      });
      expect(repository.findFeedPage).toHaveBeenCalledWith({
        ...query,
        pageSize: 25,
        types: undefined,
        severities: undefined,
        statuses: undefined,
        barangays: undefined,
        receivedSince: undefined,
      });
    });

    it('filters the unpaged list by the same rules', async () => {
      repository.findFeedMatching.mockResolvedValue([feedItem]);
      await expect(
        service.findFeed(
          {
            ...list,
            type: ['fire', 'flood'],
            severity: ['high', 'critical'],
            status: ['open'],
            barangay: ['Tacas'],
            received: 'today',
          },
          now,
        ),
      ).resolves.toEqual([feedItem]);
      expect(repository.findFeedMatching).toHaveBeenCalledWith({
        ...list,
        types: ['fire', 'flood'],
        severities: ['high', 'critical'],
        statuses: ['pending', 'validated', 'dispatched'],
        barangays: ['Tacas'],
        receivedSince: new Date('2026-12-06T16:00:00.000Z'),
      });
    });

    it('reads open as the three open statuses and other statuses as themselves', async () => {
      await service.findFeedPage({ ...query, status: ['open'] }, now);
      expect(repository.findFeedPage.mock.lastCall![0].statuses).toEqual([
        'pending',
        'validated',
        'dispatched',
      ]);
      await service.findFeedPage({ ...query, status: ['closed'] }, now);
      expect(repository.findFeedPage.mock.lastCall![0].statuses).toEqual([
        'closed',
      ]);
      // Open with one of its own statuses, or a closed one, names each status once.
      await service.findFeedPage(
        { ...query, status: ['pending', 'open', 'closed'] },
        now,
      );
      expect(repository.findFeedPage.mock.lastCall![0].statuses).toEqual([
        'pending',
        'validated',
        'dispatched',
        'closed',
      ]);
    });

    it('starts today at midnight in the Philippines', async () => {
      await service.findFeedPage({ ...query, received: 'today' }, now);
      expect(repository.findFeedPage.mock.lastCall![0].receivedSince).toEqual(
        new Date('2026-12-06T16:00:00.000Z'),
      );
    });
  });

  describe('correct', () => {
    it('saves and records only the fields that changed', async () => {
      await service.correct(
        id,
        {
          updatedAt: loadedAt,
          severity: 'high',
          locationText: 'Coastal road',
          incidentTypeId: typeId,
          incidentAt: new Date('2026-12-01T08:00:00.000Z'),
        },
        responder,
      );

      expect(repository.updateReport).toHaveBeenCalledWith(
        id,
        // A responder's severity is no longer an estimate.
        { severity: 'high', severityEstimated: false, incidentTypeId: typeId },
        tx,
      );
      expect(repository.insertEdits).toHaveBeenCalledWith(
        id,
        responder,
        [
          { field: 'incidentTypeId', oldValue: null, newValue: typeId },
          { field: 'severity', oldValue: 'moderate', newValue: 'high' },
        ],
        tx,
      );
      expect(realtime.toDashboard).toHaveBeenCalledWith(
        'report:updated',
        expect.objectContaining({ id, createdAt: at.toISOString() }),
      );
    });

    it('records nothing and tells no one when nothing changed', async () => {
      await service.correct(
        id,
        { updatedAt: loadedAt, severity: 'moderate' },
        responder,
      );
      expect(repository.updateReport).not.toHaveBeenCalled();
      expect(repository.insertEdits).not.toHaveBeenCalled();
      expect(realtime.toDashboard).not.toHaveBeenCalled();
    });

    it('records clearing a field as a change to null', async () => {
      await service.correct(
        id,
        { updatedAt: loadedAt, locationText: null },
        responder,
      );
      expect(repository.insertEdits).toHaveBeenCalledWith(
        id,
        responder,
        [{ field: 'locationText', oldValue: 'Coastal road', newValue: null }],
        tx,
      );
    });

    it('refuses if the report changed since the form loaded it', async () => {
      repository.lockForEdit.mockResolvedValue({
        ...current,
        updatedAt: new Date('2026-12-01T08:20:00.000Z'),
      });
      await expect(
        service.correct(
          id,
          { updatedAt: loadedAt, severity: 'high' },
          responder,
        ),
      ).rejects.toThrow('changed since you opened it');
      expect(repository.updateReport).not.toHaveBeenCalled();
    });

    it('refuses while the resident is still answering intake', async () => {
      repository.isIntakeOpen.mockResolvedValue(true);
      await expect(
        service.correct(
          id,
          { updatedAt: loadedAt, severity: 'high' },
          responder,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.updateReport).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown report', async () => {
      repository.lockForEdit.mockResolvedValue(null);
      await expect(
        service.correct(
          id,
          { updatedAt: loadedAt, severity: 'high' },
          responder,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('records each added, changed and removed victim on its own', async () => {
      const kept = { ...hurt, id: '3e4f5a6b-0b9a-4f4e-8c1d-2e3f4a5b6c7d' };
      repository.findActiveVictims.mockResolvedValue([hurt, kept]);
      repository.insertVictim.mockResolvedValue('new-victim');

      await service.correct(
        id,
        {
          updatedAt: loadedAt,
          victims: [
            // `kept` changes its condition; `hurt` is left out; one is new.
            { ...kept, medicalCondition: 'Broken arm' },
            { sex: 'female', ageMin: 60, ageMax: null },
          ],
        },
        responder,
      );

      expect(repository.updateVictim).toHaveBeenCalledWith(
        kept.id,
        expect.objectContaining({ medicalCondition: 'Broken arm' }),
        tx,
      );
      expect(repository.removeVictim).toHaveBeenCalledWith(hurt.id, tx);
      const [, , edits] = repository.insertEdits.mock.calls[0]!;
      expect(edits).toEqual([
        {
          field: 'victim',
          oldValue: kept,
          newValue: { ...kept, medicalCondition: 'Broken arm' },
        },
        {
          field: 'victim',
          oldValue: null,
          newValue: {
            id: 'new-victim',
            sex: 'female',
            ageMin: 60,
            ageMax: null,
            medicalCondition: null,
          },
        },
        { field: 'victim', oldValue: hurt, newValue: null },
      ]);
    });

    it('rejects a missing or retired incident type with a 400', async () => {
      repository.isActiveIncidentType.mockResolvedValue(false);
      await expect(
        service.correct(
          id,
          { updatedAt: loadedAt, incidentTypeId: typeId },
          responder,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.updateReport).not.toHaveBeenCalled();
    });

    it('rejects a missing barangay with a 400', async () => {
      repository.barangayExists.mockResolvedValue(false);
      await expect(
        service.correct(
          id,
          { updatedAt: loadedAt, barangayId: typeId },
          responder,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.updateReport).not.toHaveBeenCalled();
    });

    it('rejects a victim from another report', async () => {
      await expect(
        service.correct(
          id,
          {
            updatedAt: loadedAt,
            victims: [{ id: '4f5a6b0b-9a3f-4e8c-9d2e-3f4a5b6c7d8e' }],
          },
          responder,
        ),
      ).rejects.toThrow("isn't on this report");
    });
  });

  describe('changeStatus', () => {
    it('validates a pending report and records who reviewed it', async () => {
      await service.changeStatus(id, 'validated', responder);
      expect(repository.updateReport).toHaveBeenCalledWith(
        id,
        { status: 'validated', reviewedBy: responder },
        tx,
      );
      expect(repository.insertEdits).toHaveBeenCalledWith(
        id,
        responder,
        [{ field: 'status', oldValue: 'pending', newValue: 'validated' }],
        tx,
      );
      expect(feedback.statusChanged).toHaveBeenCalledWith(id, 'pending');
    });

    it("confirms MIGO's severity when validating", async () => {
      repository.lockForEdit.mockResolvedValue({
        ...current,
        severityEstimated: true,
      });
      await service.changeStatus(id, 'validated', responder);
      expect(repository.updateReport).toHaveBeenCalledWith(
        id,
        {
          status: 'validated',
          reviewedBy: responder,
          severityEstimated: false,
        },
        tx,
      );
      expect(repository.insertEdits).toHaveBeenCalledWith(
        id,
        responder,
        [
          { field: 'status', oldValue: 'pending', newValue: 'validated' },
          { field: 'severityEstimated', oldValue: true, newValue: false },
        ],
        tx,
      );
    });

    it("leaves MIGO's severity estimated when marking invalid", async () => {
      repository.lockForEdit.mockResolvedValue({
        ...current,
        severityEstimated: true,
      });
      await service.changeStatus(id, 'invalid', responder);
      expect(repository.updateReport).toHaveBeenCalledWith(
        id,
        { status: 'invalid', reviewedBy: responder },
        tx,
      );
    });

    it('keeps the first reviewer on later moves', async () => {
      repository.lockForEdit.mockResolvedValue({
        ...current,
        status: 'validated',
      });
      await service.changeStatus(id, 'dispatched', responder);
      expect(repository.updateReport).toHaveBeenCalledWith(
        id,
        { status: 'dispatched' },
        tx,
      );
    });

    it('validates even while intake is still open', async () => {
      repository.isIntakeOpen.mockResolvedValue(true);
      await service.changeStatus(id, 'validated', responder);
      expect(repository.updateReport).toHaveBeenCalled();
    });

    it.each([
      ['pending', 'dispatched'],
      ['dispatched', 'validated'],
      ['invalid', 'validated'],
    ] as const)('refuses %s to %s', async (from, to) => {
      repository.lockForEdit.mockResolvedValue({ ...current, status: from });
      await expect(
        service.changeStatus(id, to, responder),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.updateReport).not.toHaveBeenCalled();
      expect(feedback.statusChanged).not.toHaveBeenCalled();
    });
  });

  describe('undoStatusChange', () => {
    // The responder just moved the report from validated to dispatched.
    const move = {
      field: 'status',
      responderId: responder,
      oldValue: 'validated',
      newValue: 'dispatched',
      recent: true,
      confirmedSeverity: false,
    };
    // What the toast for that move asks to undo.
    const undo = { from: 'validated', to: 'dispatched' } as const;
    beforeEach(() => {
      repository.lockForEdit.mockResolvedValue({
        ...current,
        status: 'dispatched',
      });
      repository.findLatestEdit.mockResolvedValue(move);
    });

    it('moves the report back and records the undo as its own edit', async () => {
      await service.undoStatusChange(id, undo, responder);
      expect(repository.updateReport).toHaveBeenCalledWith(
        id,
        { status: 'validated' },
        tx,
      );
      expect(repository.insertEdits).toHaveBeenCalledWith(
        id,
        responder,
        [{ field: 'status', oldValue: 'dispatched', newValue: 'validated' }],
        tx,
      );
      expect(realtime.toDashboard).toHaveBeenCalled();
      expect(feedback.statusChanged).toHaveBeenCalledWith(id, 'dispatched');
    });

    it('clears the reviewer when the report goes back to pending', async () => {
      repository.lockForEdit.mockResolvedValue({
        ...current,
        status: 'validated',
      });
      repository.findLatestEdit.mockResolvedValue({
        ...move,
        oldValue: 'pending',
        newValue: 'validated',
      });
      await service.undoStatusChange(
        id,
        { from: 'pending', to: 'validated' },
        responder,
      );
      expect(repository.updateReport).toHaveBeenCalledWith(
        id,
        { status: 'pending', reviewedBy: null },
        tx,
      );
    });

    it("makes the severity MIGO's estimate again when undoing a validation that confirmed it", async () => {
      repository.lockForEdit.mockResolvedValue({
        ...current,
        status: 'validated',
      });
      repository.findLatestEdit.mockResolvedValue({
        ...move,
        oldValue: 'pending',
        newValue: 'validated',
        confirmedSeverity: true,
      });
      await service.undoStatusChange(
        id,
        { from: 'pending', to: 'validated' },
        responder,
      );
      expect(repository.updateReport).toHaveBeenCalledWith(
        id,
        { status: 'pending', reviewedBy: null, severityEstimated: true },
        tx,
      );
      expect(repository.insertEdits).toHaveBeenCalledWith(
        id,
        responder,
        [
          { field: 'status', oldValue: 'validated', newValue: 'pending' },
          { field: 'severityEstimated', oldValue: false, newValue: true },
        ],
        tx,
      );
    });

    it.each([
      ['too late', { ...move, recent: false }],
      ['another responder moved it', { ...move, responderId: 'someone-else' }],
      ['a correction came after', { ...move, field: 'severity' }],
      ['no edits yet', null],
    ])('refuses when %s', async (_, latest) => {
      repository.findLatestEdit.mockResolvedValue(latest);
      await expect(
        service.undoStatusChange(id, undo, responder),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.updateReport).not.toHaveBeenCalled();
      expect(repository.insertEdits).not.toHaveBeenCalled();
    });

    it("refuses when a newer move came after the toast's", async () => {
      // Validated, then dispatched: the first toast's Undo must not reverse the dispatch.
      await expect(
        service.undoStatusChange(
          id,
          { from: 'pending', to: 'validated' },
          responder,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.updateReport).not.toHaveBeenCalled();
      expect(repository.insertEdits).not.toHaveBeenCalled();
    });
  });
});
