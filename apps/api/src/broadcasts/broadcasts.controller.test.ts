import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import type {
  AdvisoryCreate,
  BroadcastDetail,
  BroadcastListItem,
  BroadcastPage,
  BroadcastSummary,
  DashboardReportInput,
  SurveyCreate,
} from '@repo/shared';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { BroadcastsController } from './broadcasts.controller.js';
import { BroadcastsService } from './broadcasts.service.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const at = new Date('2026-10-29T08:30:00.000Z');

const advisory: BroadcastSummary = {
  id,
  kind: 'advisory',
  title: null,
  messageBody: 'Prepare for possible evacuation.',
  isPublished: true,
  sentAt: at,
  createdBy: { id: 'responder-1', name: 'Maria Santos' },
  deliveries: { queued: 1, sent: 12, failed: 2, outside_window: 0 },
};
const details: BroadcastDetail = {
  ...advisory,
  respondBy: null,
  options: [],
  responses: [],
  target: {
    barangays: [
      {
        id: '18a6d8d4-8e2c-4c77-a39a-9e90ed21b381',
        name: 'Baybay Norte',
      },
    ],
    hazards: ['storm_surge'],
    landTypes: ['coastal'],
  },
  deliveries: [
    {
      id: 'e237cfe4-c57f-4ad0-9c3e-179ca1a646b6',
      resident: {
        id: 'e5db072e-d874-488f-937a-a1cd6f8b05f8',
        name: 'Juan Dela Cruz',
      },
      barangay: {
        id: '18a6d8d4-8e2c-4c77-a39a-9e90ed21b381',
        name: 'Baybay Norte',
      },
      channel: 'messenger',
      status: 'sent',
      sentAt: at,
    },
  ],
  deliveryCounts: { queued: 0, sent: 1, failed: 0, outside_window: 0 },
};
const listItem: BroadcastListItem = { ...advisory, target: details.target };
const page: BroadcastPage = { items: [listItem], page: 2, total: 11 };
const surveySummary: BroadcastSummary = {
  ...advisory,
  kind: 'survey',
  title: null,
  messageBody: 'Are you safe?',
};

describe('/broadcasts/advisories', () => {
  let app: INestApplication;
  const broadcasts = {
    createAdvisory: vi.fn(),
    createSurvey: vi.fn(),
    findRecentAdvisories: vi.fn(),
    findBroadcastPage: vi.fn(),
    findBroadcastDetails: vi.fn(),
    setAdvisoryPublished: vi.fn(),
    escalateSurveyResponse: vi.fn(),
    estimateReach: vi.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [BroadcastsController],
      providers: [
        { provide: BroadcastsService, useValue: broadcasts },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use((req: Request, _res: Response, next: NextFunction) => {
      Object.assign(req, { session: { user: { id: 'responder-1' } } });
      next();
    });
    await app.init();
  });

  beforeEach(() => {
    broadcasts.createAdvisory.mockReset();
    broadcasts.createSurvey.mockReset();
    broadcasts.findRecentAdvisories.mockReset();
    broadcasts.findBroadcastPage.mockReset();
    broadcasts.findBroadcastDetails.mockReset();
    broadcasts.setAdvisoryPublished.mockReset();
    broadcasts.escalateSurveyResponse.mockReset();
    broadcasts.estimateReach.mockReset();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(['/broadcasts/advisories', '/broadcasts/advisories/recent'])(
    'returns recent advisories from %s',
    async (path) => {
      broadcasts.findRecentAdvisories.mockResolvedValue([advisory]);

      const res = await request(app.getHttpServer()).get(path);

      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        {
          ...advisory,
          sentAt: at.toISOString(),
        },
      ]);
    },
  );

  it('returns a requested page of broadcasts and its resolved targets', async () => {
    broadcasts.findBroadcastPage.mockResolvedValue(page);

    const res = await request(app.getHttpServer()).get(
      '/broadcasts?page=2&search=wind',
    );

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ...page,
      items: [{ ...listItem, sentAt: at.toISOString() }],
    });
    expect(broadcasts.findBroadcastPage).toHaveBeenCalledWith({
      page: 2,
      search: 'wind',
      sort: 'sent.desc',
    });
  });

  it('reads repeated filters as lists and one value as a list of one', async () => {
    broadcasts.findBroadcastPage.mockResolvedValue(page);

    const res = await request(app.getHttpServer()).get(
      `/broadcasts?kind=survey&hazard=flood&hazard=landslide&barangay=${id}&sent=7d&sort=title.asc`,
    );

    expect(res.status).toBe(200);
    expect(broadcasts.findBroadcastPage).toHaveBeenCalledWith({
      page: 1,
      search: '',
      sort: 'title.asc',
      kind: ['survey'],
      hazard: ['flood', 'landslide'],
      barangay: [id],
      sent: '7d',
    });
  });

  it.each([
    'page=0',
    'sort=sent',
    'kind=alert',
    'barangay=not-an-id',
    'sent=1y',
    'unknown=1',
  ])('returns 400 for a broadcast page with %s', async (params) => {
    const res = await request(app.getHttpServer()).get(`/broadcasts?${params}`);

    expect(res.status).toBe(400);
    expect(broadcasts.findBroadcastPage).not.toHaveBeenCalled();
  });

  it('returns a broadcast by ID', async () => {
    broadcasts.findBroadcastDetails.mockResolvedValue(details);

    const res = await request(app.getHttpServer()).get(`/broadcasts/${id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ...details,
      sentAt: at.toISOString(),
      deliveries: [{ ...details.deliveries[0], sentAt: at.toISOString() }],
    });
    expect(broadcasts.findBroadcastDetails).toHaveBeenCalledWith(id);
  });

  it('returns 404 for an unknown broadcast', async () => {
    broadcasts.findBroadcastDetails.mockResolvedValue(null);

    const res = await request(app.getHttpServer()).get(`/broadcasts/${id}`);

    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed broadcast ID', async () => {
    const res = await request(app.getHttpServer()).get('/broadcasts/not-an-id');

    expect(res.status).toBe(400);
    expect(broadcasts.findBroadcastDetails).not.toHaveBeenCalled();
  });

  it('unpublishes an advisory without removing it', async () => {
    broadcasts.setAdvisoryPublished.mockResolvedValue({
      ...details,
      isPublished: false,
    });

    const res = await request(app.getHttpServer())
      .patch(`/broadcasts/${id}/publish`)
      .send({ isPublished: false });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, isPublished: false });
    expect(broadcasts.setAdvisoryPublished).toHaveBeenCalledWith(id, false);
  });

  it('returns 400 for an invalid publish request', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/broadcasts/${id}/publish`)
      .send({ isPublished: 'maybe' });

    expect(res.status).toBe(400);
    expect(broadcasts.setAdvisoryPublished).not.toHaveBeenCalled();
  });

  it('escalates a survey response as the signed-in responder', async () => {
    const responseId = 'c0bfba10-2177-4e78-b379-fb7ddf3e73ad';
    const input: DashboardReportInput = { severity: 'high' };
    broadcasts.escalateSurveyResponse.mockResolvedValue({ id });

    const res = await request(app.getHttpServer())
      .post(`/broadcasts/${id}/responses/${responseId}/escalate`)
      .send(input);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id });
    expect(broadcasts.escalateSurveyResponse).toHaveBeenCalledWith(
      id,
      responseId,
      { ...input, victims: [] },
      'responder-1',
    );
  });

  it('rejects malformed survey response escalation IDs', async () => {
    const res = await request(app.getHttpServer()).post(
      `/broadcasts/${id}/responses/not-an-id/escalate`,
    );

    expect(res.status).toBe(400);
    expect(broadcasts.escalateSurveyResponse).not.toHaveBeenCalled();
  });

  it('creates an advisory and returns the persisted delivery counts', async () => {
    broadcasts.createAdvisory.mockResolvedValue(advisory);
    const input: AdvisoryCreate = {
      title: 'Gale warning',
      message: 'Stay clear of the shore.',
      targetBarangayIds: ['2f8c7e21-5d4a-4b79-9f31-c0a6e2d71548'],
      targetHazards: ['storm_surge'],
      targetLandTypes: ['coastal'],
      isPublished: true,
    };

    const res = await request(app.getHttpServer())
      .post('/broadcasts/advisories')
      .send(input);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ...advisory, sentAt: at.toISOString() });
    expect(broadcasts.createAdvisory).toHaveBeenCalledWith(
      input,
      'responder-1',
    );
  });

  it('creates a check-in survey and returns its broadcast summary', async () => {
    broadcasts.createSurvey.mockResolvedValue(surveySummary);
    const input: SurveyCreate = {
      question: 'Are you safe?',
      options: ['Safe', 'Need help'],
      respondBy: new Date(Date.now() + 60 * 60_000),
      targetBarangayIds: [],
      targetHazards: [],
      targetLandTypes: [],
    };

    const res = await request(app.getHttpServer())
      .post('/broadcasts/surveys')
      .send({
        ...input,
        respondBy: input.respondBy.toISOString(),
      });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      ...surveySummary,
      sentAt: at.toISOString(),
    });
    expect(broadcasts.createSurvey).toHaveBeenCalledWith(input, 'responder-1');
  });

  it('rejects a survey with duplicate quick replies', async () => {
    const res = await request(app.getHttpServer())
      .post('/broadcasts/surveys')
      .send({
        question: 'Are you safe?',
        options: ['Safe', 'safe'],
        respondBy: new Date(Date.now() + 60 * 60_000).toISOString(),
      });

    expect(res.status).toBe(400);
    expect(broadcasts.createSurvey).not.toHaveBeenCalled();
  });

  it('estimates reach for a target without sending', async () => {
    const reach = { reachable: 12, outsideWindow: 30, unreachable: 5 };
    broadcasts.estimateReach.mockResolvedValue(reach);
    const target = {
      targetBarangayIds: ['2f8c7e21-5d4a-4b79-9f31-c0a6e2d71548'],
      targetHazards: ['flood'],
      targetLandTypes: [],
    };

    const res = await request(app.getHttpServer())
      .post('/broadcasts/reach')
      .send(target);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(reach);
    expect(broadcasts.estimateReach).toHaveBeenCalledWith(target);
  });

  it('returns 400 for a filtered reach estimate without barangays', async () => {
    const res = await request(app.getHttpServer())
      .post('/broadcasts/reach')
      .send({ targetHazards: ['flood'] });

    expect(res.status).toBe(400);
    expect(broadcasts.estimateReach).not.toHaveBeenCalled();
  });
});
