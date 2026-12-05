import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import type { AdvisoryCreate, BroadcastSummary } from '@repo/shared';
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
  messageBody: 'Prepare for possible evacuation.',
  sentAt: at,
  createdBy: { id: 'responder-1', name: 'Maria Santos' },
  deliveries: { queued: 1, sent: 12, failed: 2, outside_window: 0 },
};

describe('/broadcasts/advisories', () => {
  let app: INestApplication;
  const broadcasts = {
    createAdvisory: vi.fn(),
    resendAdvisory: vi.fn(),
    findRecentAdvisories: vi.fn(),
    findAdvisorySummary: vi.fn(),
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
    broadcasts.resendAdvisory.mockReset();
    broadcasts.findRecentAdvisories.mockReset();
    broadcasts.findAdvisorySummary.mockReset();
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

  it('returns a broadcast by ID', async () => {
    broadcasts.findAdvisorySummary.mockResolvedValue(advisory);

    const res = await request(app.getHttpServer()).get(`/broadcasts/${id}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...advisory, sentAt: at.toISOString() });
    expect(broadcasts.findAdvisorySummary).toHaveBeenCalledWith(id);
  });

  it('returns 404 for an unknown broadcast', async () => {
    broadcasts.findAdvisorySummary.mockResolvedValue(null);

    const res = await request(app.getHttpServer()).get(`/broadcasts/${id}`);

    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed broadcast ID', async () => {
    const res = await request(app.getHttpServer()).get('/broadcasts/not-an-id');

    expect(res.status).toBe(400);
    expect(broadcasts.findAdvisorySummary).not.toHaveBeenCalled();
  });

  it('creates an advisory and returns the persisted delivery counts', async () => {
    broadcasts.createAdvisory.mockResolvedValue(advisory);
    const input: AdvisoryCreate = {
      title: 'Gale warning',
      message: 'Stay clear of the shore.',
      targetBarangayIds: [],
      targetHazards: ['storm_surge'],
      targetLandTypes: ['coastal'],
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

  it('resends an advisory and returns its new delivery counts', async () => {
    broadcasts.resendAdvisory.mockResolvedValue(advisory);

    const res = await request(app.getHttpServer())
      .post(`/broadcasts/${id}/resend`)
      .send({});

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ...advisory, sentAt: at.toISOString() });
    expect(broadcasts.resendAdvisory).toHaveBeenCalledWith(id, 'responder-1');
  });

  it('returns 404 when resending an unknown advisory', async () => {
    broadcasts.resendAdvisory.mockResolvedValue(null);

    const res = await request(app.getHttpServer())
      .post(`/broadcasts/${id}/resend`)
      .send({});

    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed resend ID', async () => {
    const res = await request(app.getHttpServer())
      .post('/broadcasts/not-an-id/resend')
      .send({});

    expect(res.status).toBe(400);
    expect(broadcasts.resendAdvisory).not.toHaveBeenCalled();
  });
});
