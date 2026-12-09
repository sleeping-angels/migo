import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import type { ReportDetail } from '@repo/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AuthModule } from '@thallesp/nestjs-better-auth';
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
import { createTestAuth } from '../testing/auth.js';
import { ReportsController } from './reports.controller.js';
import { ReportInsightsService } from './report-insights.service.js';
import { ReportsService } from './reports.service.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const id = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';
const at = new Date('2026-10-29T08:30:00.000Z');

const detail: ReportDetail = {
  id,
  status: 'pending',
  isProxy: false,
  incidentType: null,
  severity: 'high',
  severityEstimated: false,
  anyoneHurt: null,
  barangay: null,
  locationText: null,
  location: null,
  incidentAt: null,
  sourceChannel: 'messenger',
  parsedAutomatically: false,
  parseConfidence: null,
  resident: { id, name: 'Pedro Cruz', contactNumber: '09171234567' },
  creator: null,
  victims: [],
  messages: [
    {
      id,
      direction: 'inbound',
      senderId: null,
      body: 'tulong',
      attachments: null,
      createdAt: at,
    },
  ],
  edits: [],
  intakeOpen: false,
  locationOutsideMiagao: false,
  cancelledByResident: false,
  createdAt: at,
  updatedAt: at,
};

describe('/triage/reports', () => {
  let app: INestApplication;
  const reports = {
    findDetail: vi.fn(),
    findFeed: vi.fn(),
    findFeedPage: vi.fn(),
  };
  const insights = {
    summarize: vi.fn(),
    attention: vi.fn(),
    responseTimes: vi.fn(),
    trends: vi.fn(),
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ReportsController],
      providers: [
        { provide: ReportsService, useValue: reports },
        { provide: ReportInsightsService, useValue: insights },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
        // Same global pipe as AppModule, so the params DTO validates the ID.
        { provide: APP_PIPE, useClass: ZodValidationPipe },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  beforeEach(() => {
    reports.findDetail.mockReset();
    reports.findFeed.mockReset();
    reports.findFeedPage.mockReset();
    insights.summarize.mockReset();
    insights.attention.mockReset();
    insights.responseTimes.mockReset();
    insights.trends.mockReset();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns the report with the contact number and messages', async () => {
    reports.findDetail.mockResolvedValue(detail);
    const res = await request(app.getHttpServer()).get(`/triage/reports/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.resident.contactNumber).toBe('09171234567');
    expect(res.body.messages[0].createdAt).toBe(at.toISOString());
    expect(reports.findDetail).toHaveBeenCalledWith(id);
  });

  it('returns 404 for an unknown report', async () => {
    reports.findDetail.mockResolvedValue(null);
    const res = await request(app.getHttpServer()).get(`/triage/reports/${id}`);
    expect(res.status).toBe(404);
  });

  it('returns 400 without querying for a malformed ID', async () => {
    const res = await request(app.getHttpServer()).get(
      '/triage/reports/not-a-uuid',
    );
    expect(res.status).toBe(400);
    expect(reports.findDetail).not.toHaveBeenCalled();
  });

  it('lists feed items with the first message', async () => {
    const { resident, victims, messages, ...rest } = detail;
    reports.findFeed.mockResolvedValue([
      {
        ...rest,
        resident: { id: resident!.id, name: resident!.name },
        victimCount: victims.length,
        firstMessage: messages[0]!.body,
      },
    ]);
    const res = await request(app.getHttpServer()).get('/triage/reports');
    expect(res.status).toBe(200);
    expect(res.body[0].firstMessage).toBe('tulong');
    expect(res.body[0].createdAt).toBe(at.toISOString());
    // With no query, every report in the triage order.
    expect(reports.findFeed).toHaveBeenCalledWith({
      search: '',
      sort: ['received.desc', 'severity.desc', 'type.asc'],
    });
  });

  it('passes the list its search, filters and sort, and refuses a page', async () => {
    reports.findFeed.mockResolvedValue([]);
    const ok = await request(app.getHttpServer()).get(
      '/triage/reports?status=open&search=baha&sort=severity.asc&sort=received.desc',
    );
    expect(ok.status).toBe(200);
    // A param given once is still a list.
    expect(reports.findFeed).toHaveBeenCalledWith({
      search: 'baha',
      sort: ['severity.asc', 'received.desc'],
      status: ['open'],
    });
    // Pages belong to /triage/reports/page.
    const paged = await request(app.getHttpServer()).get(
      '/triage/reports?page=2',
    );
    expect(paged.status).toBe(400);
  });

  it('returns a feed page with the query read from the URL and its defaults', async () => {
    reports.findFeedPage.mockResolvedValue({
      items: [],
      page: 2,
      pageSize: 25,
      total: 30,
    });
    const res = await request(app.getHttpServer()).get(
      '/triage/reports/page?page=2&status=open&severity=high&severity=critical',
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], page: 2, pageSize: 25, total: 30 });
    // The page arrives as text and is read as a number; the sort falls back to the triage order.
    expect(reports.findFeedPage).toHaveBeenCalledWith({
      page: 2,
      search: '',
      sort: ['received.desc', 'severity.desc', 'type.asc'],
      status: ['open'],
      severity: ['high', 'critical'],
    });
    expect(reports.findDetail).not.toHaveBeenCalled();
  });

  it.each([
    'severity=banana',
    'severity=high&severity=banana',
    'page=0',
    'received=1y',
    'sort=severity',
    'sort=severity.asc&sort=severity.desc',
    'dir=asc',
    'unknown=1',
  ])('rejects a feed page query with %s', async (query) => {
    const res = await request(app.getHttpServer()).get(
      `/triage/reports/page?${query}`,
    );
    expect(res.status).toBe(400);
    expect(reports.findFeedPage).not.toHaveBeenCalled();
  });

  it('returns the summary instead of treating "summary" as an ID', async () => {
    const summary = {
      openByStatus: { pending: 2, validated: 1, dispatched: 0 },
      openBySeverity: { low: 0, moderate: 1, high: 1, critical: 0, unrated: 1 },
      newToday: 3,
    };
    insights.summarize.mockResolvedValue(summary);
    const res = await request(app.getHttpServer()).get(
      '/triage/reports/summary',
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual(summary);
    expect(reports.findDetail).not.toHaveBeenCalled();
  });

  it('returns the attention queue with reasons and ISO dates', async () => {
    const { resident, victims, messages, ...rest } = detail;
    insights.attention.mockResolvedValue({
      total: 1,
      reports: [
        {
          ...rest,
          resident: { id: resident!.id, name: resident!.name },
          victimCount: victims.length,
          firstMessage: messages[0]!.body,
          reasons: ['urgent'],
        },
      ],
    });
    const res = await request(app.getHttpServer()).get(
      '/triage/reports/attention',
    );
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.reports[0].reasons).toEqual(['urgent']);
    expect(res.body.reports[0].createdAt).toBe(at.toISOString());
  });

  it('returns response times, null where there is no data', async () => {
    const times = {
      days: 7,
      toValidate: { minutes: 12.5, previousMinutes: null },
      toDispatch: { minutes: null, previousMinutes: null },
      toHelp: { minutes: 40, previousMinutes: 55 },
    };
    insights.responseTimes.mockResolvedValue(times);
    const res = await request(app.getHttpServer()).get(
      '/triage/reports/response-times',
    );
    expect(res.status).toBe(200);
    expect(res.body).toEqual(times);
  });

  it('returns trends for the given range, 7 days by default', async () => {
    const counts = { low: 0, moderate: 1, high: 0, critical: 0, unrated: 0 };
    insights.trends.mockResolvedValue({
      range: '24h',
      total: 1,
      overTime: [{ start: at, counts }],
      bySeverity: counts,
      byType: [{ incidentType: null, count: 1 }],
      byBarangay: [],
    });

    const res = await request(app.getHttpServer()).get(
      '/triage/reports/trends?range=24h',
    );
    expect(res.status).toBe(200);
    expect(res.body.overTime[0].start).toBe(at.toISOString());
    expect(insights.trends).toHaveBeenCalledWith('24h');

    await request(app.getHttpServer()).get('/triage/reports/trends');
    expect(insights.trends).toHaveBeenLastCalledWith('7d');
  });

  it('returns 400 for an unknown range', async () => {
    const res = await request(app.getHttpServer()).get(
      '/triage/reports/trends?range=1y',
    );
    expect(res.status).toBe(400);
  });
});

describe('/triage/reports writes', () => {
  const { auth, signUp } = createTestAuth();
  let app: INestApplication;
  let cookie: string;
  let userId: string;
  const reports = { correct: vi.fn(), changeStatus: vi.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      // The writes record the signed-in responder, so these run with a real session.
      imports: [AuthModule.forRoot({ auth })],
      controllers: [ReportsController],
      providers: [
        { provide: ReportsService, useValue: reports },
        { provide: ReportInsightsService, useValue: {} },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({
      bodyParser: false,
    });
    await app.init();
    ({ cookie, userId } = await signUp('responder@example.com', 'responder'));
  });

  beforeEach(() => {
    reports.correct.mockReset();
    reports.changeStatus.mockReset();
  });

  afterAll(async () => {
    await app.close();
  });

  it('corrects the report as the signed-in responder', async () => {
    reports.correct.mockResolvedValue({ ...detail, severity: 'critical' });
    const res = await request(app.getHttpServer())
      .patch(`/triage/reports/${id}`)
      .set('Cookie', cookie)
      .send({
        severity: 'critical',
        incidentAt: at.toISOString(),
        updatedAt: at.toISOString(),
      });

    expect(res.status).toBe(200);
    expect(res.body.severity).toBe('critical');
    expect(reports.correct).toHaveBeenCalledWith(
      id,
      { severity: 'critical', incidentAt: at, updatedAt: at },
      userId,
    );
  });

  it('returns 400 for a victim whose age range is reversed', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/triage/reports/${id}`)
      .set('Cookie', cookie)
      .send({ victims: [{ ageMin: 60, ageMax: 20 }] });
    expect(res.status).toBe(400);
    expect(reports.correct).not.toHaveBeenCalled();
  });

  it('changes the status as the signed-in responder', async () => {
    reports.changeStatus.mockResolvedValue({ ...detail, status: 'validated' });
    const res = await request(app.getHttpServer())
      .post(`/triage/reports/${id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'validated' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('validated');
    expect(reports.changeStatus).toHaveBeenCalledWith(id, 'validated', userId);
  });

  it('returns 400 for an unknown status', async () => {
    const res = await request(app.getHttpServer())
      .post(`/triage/reports/${id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'done' });
    expect(res.status).toBe(400);
    expect(reports.changeStatus).not.toHaveBeenCalled();
  });
});
