import type { INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { defaultOfficeInfo } from '@repo/shared';
import { AuthModule } from '@thallesp/nestjs-better-auth';
import { ZodSerializerInterceptor, ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestAuth } from '../testing/auth.js';
import { InfoRepository } from './info.repository.js';
import { InfoService } from './info.service.js';
import { OfficeController } from './office.controller.js';

vi.mock('../config/env.js', () => ({ env: {} }));

describe('/info/office', () => {
  const { auth, signUp } = createTestAuth();
  const repository = {
    findOfficeInfo: vi.fn(),
    saveOfficeInfo: vi.fn(),
  };
  let app: INestApplication;
  let admin: Awaited<ReturnType<typeof signUp>>;
  let responder: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AuthModule.forRoot({ auth })],
      controllers: [OfficeController],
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

  it('shows the office info without a session', async () => {
    repository.findOfficeInfo.mockResolvedValue(defaultOfficeInfo);

    const res = await http().get('/info/office');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultOfficeInfo);
  });

  it('falls back to the seeded details when the row is missing', async () => {
    repository.findOfficeInfo.mockResolvedValue(null);

    const res = await http().get('/info/office');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(defaultOfficeInfo);
  });

  it('saves every field and records the admin', async () => {
    const changes = {
      ...defaultOfficeInfo,
      address: 'New Municipal Hall, Miagao, Iloilo',
    };
    repository.saveOfficeInfo.mockResolvedValue(changes);

    const res = await http()
      .put('/info/office')
      .set('Cookie', admin.cookie)
      .send(changes);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(changes);
    expect(repository.saveOfficeInfo).toHaveBeenCalledWith(
      changes,
      admin.userId,
    );
  });

  it('returns 400 for a missing field', async () => {
    const res = await http()
      .put('/info/office')
      .set('Cookie', admin.cookie)
      .send({ ...defaultOfficeInfo, name: ' ' });

    expect(res.status).toBe(400);
  });

  it('rejects responders', async () => {
    const res = await http()
      .put('/info/office')
      .set('Cookie', responder)
      .send(defaultOfficeInfo);

    expect(res.status).toBe(403);
  });
});
