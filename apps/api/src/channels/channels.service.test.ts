import { createHmac } from 'node:crypto';
import { createMemoryState } from '@chat-adapter/state-memory';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthModule } from '@thallesp/nestjs-better-auth';
import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { BOT, createBot } from './bot.js';
import { ChannelsModule } from './channels.module.js';
import { ChannelsService, type RecordedMessage } from './channels.service.js';
import { ChannelsRepository } from './channels.repository.js';

vi.mock('../config/env.js', () => ({
  env: {
    DATABASE_URL: 'postgresql://localhost/unused',
    FACEBOOK_APP_SECRET: 'app-secret',
    FACEBOOK_PAGE_ACCESS_TOKEN: 'page-token',
    FACEBOOK_VERIFY_TOKEN: 'verify-token',
  },
}));

const webhook = (mid: string, message: Record<string, unknown>) =>
  JSON.stringify({
    object: 'page',
    entry: [
      {
        id: 'page-1',
        time: 1793331600000,
        messaging: [
          {
            sender: { id: 'psid-1' },
            recipient: { id: 'page-1' },
            timestamp: 1793331600000,
            message: { mid, ...message },
          },
        ],
      },
    ],
  });

const postback = (mid: string | undefined, payload: string) =>
  JSON.stringify({
    object: 'page',
    entry: [
      {
        id: 'page-1',
        time: 1793331600000,
        messaging: [
          {
            sender: { id: 'psid-1' },
            recipient: { id: 'page-1' },
            timestamp: 1793331600000,
            postback: { mid, title: 'Report an incident', payload },
          },
        ],
      },
    ],
  });

describe('channels', () => {
  const auth = betterAuth({
    secret: 'test-secret-test-secret-test-secret',
    baseURL: 'http://localhost:3000',
    database: memoryAdapter({
      user: [],
      session: [],
      account: [],
      verification: [],
    }),
  });
  const log = {
    recordInbound: vi.fn(),
    recordOutbound: vi.fn(),
    findExternalId: vi.fn(),
  };
  const graph = vi.fn((url: string, init?: RequestInit) =>
    Promise.resolve(
      Response.json(
        url.includes('/me/messages') && init
          ? { recipient_id: 'psid-1', message_id: 'm_out' }
          : { id: 'page-1', name: 'MIGO' },
      ),
    ),
  );
  const realFetch = globalThis.fetch;
  let app: INestApplication;
  let channels: ChannelsService;

  beforeAll(async () => {
    vi.stubGlobal('fetch', (input: string | URL, init?: RequestInit) =>
      String(input).startsWith('https://graph.facebook.com')
        ? graph(String(input), init)
        : realFetch(input, init),
    );
    const moduleRef = await Test.createTestingModule({
      imports: [
        AuthModule.forRoot({ auth, bodyParser: { rawBody: true } }),
        ChannelsModule,
      ],
    })
      .overrideProvider(BOT)
      .useValue(createBot(createMemoryState()))
      .overrideProvider(ChannelsRepository)
      .useValue(log)
      .compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    await app.init();
    channels = app.get(ChannelsService);
  });

  afterEach(() => vi.clearAllMocks());

  afterAll(async () => {
    await app.close();
    vi.unstubAllGlobals();
  });

  const post = (body: string) =>
    request(app.getHttpServer())
      .post('/webhooks/messenger')
      .set('content-type', 'application/json')
      .set(
        'x-hub-signature-256',
        `sha256=${createHmac('sha256', 'app-secret').update(body).digest('hex')}`,
      )
      .send(body);

  it('answers the verification challenge without a session', async () => {
    const res = await request(app.getHttpServer())
      .get('/webhooks/messenger')
      .query({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'verify-token',
        'hub.challenge': 'challenge-1',
      });
    expect(res.status).toBe(200);
    expect(res.text).toBe('challenge-1');
  });

  it('404s an unconfigured platform', async () => {
    const res = await request(app.getHttpServer()).post('/webhooks/web');
    expect(res.status).toBe(404);
  });

  it('saves a message before answering, then runs handlers', async () => {
    const handler = vi.fn(() => Promise.resolve());
    channels.onMessage(handler);
    log.recordInbound.mockResolvedValue({
      messageId: 'msg-1',
      residentId: 'r-1',
    });

    const res = await post(
      webhook('m_1', {
        text: ' Baha sa Tacas ',
        attachments: [
          {
            type: 'location',
            payload: { coordinates: { lat: 10.64, long: 122.23 } },
          },
        ],
      }),
    );

    expect(res.status).toBe(200);
    expect(log.recordInbound).toHaveBeenCalledWith({
      channel: 'messenger',
      senderExternalId: 'psid-1',
      externalId: 'm_1',
      body: 'Baha sa Tacas',
      attachments: [{ type: 'location', lng: 122.23, lat: 10.64 }],
    });
    await vi.waitFor(() =>
      expect(handler).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'messenger:psid-1' }),
        expect.objectContaining({ text: ' Baha sa Tacas ' }),
        { messageId: 'msg-1', residentId: 'r-1' },
      ),
    );
  });

  it('answers without waiting for handlers', async () => {
    let finish!: () => void;
    const handler = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    channels.onMessage(handler);
    log.recordInbound.mockResolvedValue({
      messageId: 'msg-5',
      residentId: 'r-2',
    });

    expect((await post(webhook('m_5', { text: 'Sunog' }))).status).toBe(200);
    await vi.waitFor(() => expect(handler).toHaveBeenCalled());
    finish();
    handler.mockResolvedValue(undefined);
  });

  it("passes a resident's messages to handlers one at a time", async () => {
    const finishes: (() => void)[] = [];
    const handler = vi.fn<
      (
        thread: unknown,
        message: unknown,
        recorded: RecordedMessage,
      ) => Promise<void>
    >(() => new Promise((resolve) => finishes.push(resolve)));
    channels.onMessage(handler);
    log.recordInbound
      .mockResolvedValueOnce({ messageId: 'msg-6', residentId: 'r-3' })
      .mockResolvedValueOnce({ messageId: 'msg-7', residentId: 'r-3' });

    await post(webhook('m_6', { text: 'Baha' }));
    await post(webhook('m_7', { text: 'sa Tacas' }));
    await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(1));
    finishes[0]!();
    await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(2));
    expect(handler.mock.calls.map(([, , recorded]) => recorded)).toEqual([
      { messageId: 'msg-6', residentId: 'r-3' },
      { messageId: 'msg-7', residentId: 'r-3' },
    ]);
    finishes[1]!();
    handler.mockResolvedValue(undefined);
  });

  it('saves a postback as a message of its payload, then runs handlers', async () => {
    const handler = vi.fn(() => Promise.resolve());
    channels.onMessage(handler);
    log.recordInbound.mockResolvedValue({
      messageId: 'msg-8',
      residentId: 'r-4',
    });

    expect((await post(postback('m_8', 'New report'))).status).toBe(200);
    expect(log.recordInbound).toHaveBeenCalledWith({
      channel: 'messenger',
      senderExternalId: 'psid-1',
      externalId: 'm_8',
      body: 'New report',
      attachments: null,
    });
    await vi.waitFor(() =>
      expect(handler).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'messenger:psid-1' }),
        expect.objectContaining({ text: 'New report' }),
        { messageId: 'msg-8', residentId: 'r-4' },
      ),
    );
  });

  it("keeps a postback without a mid apart from other residents'", async () => {
    log.recordInbound.mockResolvedValue(null);

    expect((await post(postback(undefined, 'Get started'))).status).toBe(200);
    expect(log.recordInbound).toHaveBeenCalledWith(
      expect.objectContaining({ externalId: 'postback:1793331600000:psid-1' }),
    );
  });

  it('skips handlers for a redelivered postback', async () => {
    const handler = vi.fn(() => Promise.resolve());
    channels.onMessage(handler);
    log.recordInbound.mockResolvedValue(null);

    expect((await post(postback('m_8', 'New report'))).status).toBe(200);
    expect(handler).not.toHaveBeenCalled();
  });

  it('fails a postback delivery when the save fails', async () => {
    log.recordInbound.mockRejectedValue(new Error('db down'));
    expect((await post(postback('m_9', 'Edit profile'))).status).toBe(500);
  });

  it('skips handlers for a redelivered message', async () => {
    const handler = vi.fn(() => Promise.resolve());
    channels.onMessage(handler);
    log.recordInbound.mockResolvedValue(null);

    expect((await post(webhook('m_1', { text: 'Baha' }))).status).toBe(200);
    expect(handler).not.toHaveBeenCalled();
  });

  it('fails the delivery when the save fails, and accepts the retry', async () => {
    log.recordInbound.mockRejectedValue(new Error('db down'));
    expect((await post(webhook('m_2', { text: 'Sunog' }))).status).toBe(500);

    log.recordInbound.mockResolvedValue({
      messageId: 'msg-2',
      residentId: 'r-1',
    });
    expect((await post(webhook('m_2', { text: 'Sunog' }))).status).toBe(200);
  });

  it('sends to a resident and saves the message', async () => {
    log.findExternalId.mockResolvedValue('psid-1');
    log.recordOutbound.mockResolvedValue('msg-3');

    const id = await channels.send('r-1', 'messenger', 'Natanggap namin.');

    expect(id).toBe('msg-3');
    const [, init] = graph.mock.calls.find(
      ([url, init]) => url.includes('/me/messages') && init?.method === 'POST',
    )!;
    expect(JSON.parse(init!.body as string)).toMatchObject({
      recipient: { id: 'psid-1' },
      message: { text: 'Natanggap namin.' },
    });
    expect(log.recordOutbound).toHaveBeenCalledWith({
      residentId: 'r-1',
      channel: 'messenger',
      body: 'Natanggap namin.',
      externalId: 'm_out',
    });
  });

  it('sends choices as Messenger quick replies', async () => {
    log.findExternalId.mockResolvedValue('psid-1');
    log.recordOutbound.mockResolvedValue('msg-4');

    await channels.send('r-1', 'messenger', 'How serious is it?', {
      reportId: 'report-1',
      choices: ['Low', 'High'],
      choicePayloads: ['survey-1:low', 'survey-1:high'],
    });

    const [, init] = graph.mock.calls.find(
      ([url, init]) => url.includes('/me/messages') && init?.method === 'POST',
    )!;
    expect(JSON.parse(init!.body as string)).toMatchObject({
      recipient: { id: 'psid-1' },
      message: {
        text: 'How serious is it?',
        quick_replies: [
          { content_type: 'text', title: 'Low', payload: 'survey-1:low' },
          { content_type: 'text', title: 'High', payload: 'survey-1:high' },
        ],
      },
    });
    expect(log.recordOutbound).toHaveBeenCalledWith({
      reportId: 'report-1',
      residentId: 'r-1',
      channel: 'messenger',
      body: 'How serious is it?',
      externalId: 'm_out',
    });
  });

  it('runs priority handlers first and stops when one consumes a message', async () => {
    const regularHandler = vi.fn(() => Promise.resolve());
    const priorityHandler = vi.fn(() => Promise.resolve(true));
    channels.onMessage(regularHandler);
    channels.onMessage(priorityHandler, 10);
    log.recordInbound.mockResolvedValue({
      messageId: 'msg-survey-answer',
      residentId: 'r-1',
    });

    const res = await post(
      webhook('m_survey_answer', {
        text: '',
        quick_reply: { payload: 'survey-response-payload' },
      }),
    );

    expect(res.status).toBe(200);
    expect(log.recordInbound).toHaveBeenCalledWith(
      expect.objectContaining({ body: null }),
    );
    expect(priorityHandler).toHaveBeenCalled();
    expect(regularHandler).not.toHaveBeenCalled();
  });
});
