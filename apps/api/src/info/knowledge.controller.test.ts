import type { INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import type { KnowledgeEntry } from '@repo/shared';
import { AuthModule } from '@thallesp/nestjs-better-auth';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestAuth } from '../testing/auth.js';
import { InfoRepository } from './info.repository.js';
import { InfoService } from './info.service.js';
import { KnowledgeController } from './knowledge.controller.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const id = '3b241101-e2bb-4255-8caf-4136c566a962';
const goBag: KnowledgeEntry = {
  id,
  title: 'What should be in my go-bag?',
  body: 'Water, food and a flashlight for three days.',
  language: 'eng',
  isActive: true,
  updatedAt: new Date('2026-12-01T00:00:00Z'),
};

describe('/info/knowledge', () => {
  const { auth, signUp } = createTestAuth();
  const repository = {
    findKnowledgeEntries: vi.fn(),
    insertKnowledgeEntry: vi.fn(),
    updateKnowledgeEntry: vi.fn(),
  };
  let app: INestApplication;
  let admin: Awaited<ReturnType<typeof signUp>>;
  let responder: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AuthModule.forRoot({ auth })],
      controllers: [KnowledgeController],
      providers: [
        InfoService,
        { provide: InfoRepository, useValue: repository },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    admin = await signUp('admin@example.com', 'admin');
    responder = (await signUp('responder@example.com')).cookie;
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('lists every entry, retired ones included', async () => {
    const retired = { ...goBag, isActive: false };
    repository.findKnowledgeEntries.mockResolvedValue([retired]);

    const res = await http().get('/info/knowledge').set('Cookie', admin.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { ...retired, updatedAt: retired.updatedAt.toISOString() },
    ]);
  });

  it('adds an entry and records its editor', async () => {
    repository.insertKnowledgeEntry.mockResolvedValue(goBag);

    const res = await http()
      .post('/info/knowledge')
      .set('Cookie', admin.cookie)
      .send({
        title: goBag.title,
        body: goBag.body,
        language: goBag.language,
      });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      ...goBag,
      updatedAt: goBag.updatedAt.toISOString(),
    });
    expect(repository.insertKnowledgeEntry).toHaveBeenCalledWith({
      title: goBag.title,
      body: goBag.body,
      language: goBag.language,
      updatedBy: admin.userId,
    });
  });

  it('edits, retires or restores an entry', async () => {
    const retired = { ...goBag, isActive: false };
    repository.updateKnowledgeEntry.mockResolvedValue(retired);

    const res = await http()
      .patch(`/info/knowledge/${id}`)
      .set('Cookie', admin.cookie)
      .send({ isActive: false });

    expect(res.status).toBe(200);
    expect(repository.updateKnowledgeEntry).toHaveBeenCalledWith(
      id,
      { isActive: false },
      admin.userId,
    );
  });

  it('returns 404 for an unknown entry', async () => {
    repository.updateKnowledgeEntry.mockResolvedValue(null);

    const res = await http()
      .patch(`/info/knowledge/${id}`)
      .set('Cookie', admin.cookie)
      .send({ title: 'Storm kit' });

    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed ID or an empty change', async () => {
    const patch = (path: string, body: object) =>
      http().patch(path).set('Cookie', admin.cookie).send(body);
    expect(
      (await patch('/info/knowledge/nope', { title: 'Storm kit' })).status,
    ).toBe(400);
    expect((await patch(`/info/knowledge/${id}`, {})).status).toBe(400);
  });

  it('rejects responders', async () => {
    const res = await http().get('/info/knowledge').set('Cookie', responder);

    expect(res.status).toBe(403);
  });
});
