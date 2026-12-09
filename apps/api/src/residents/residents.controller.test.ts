import type { INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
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
import { ResidentsController } from './residents.controller.js';
import { ResidentsRepository } from './residents.repository.js';
import { ResidentsService } from './residents.service.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const id = '3b241101-e2bb-4255-8caf-4136c566a962';
const listed = {
  id,
  name: 'John Doe',
  contactNumber: '09099923581',
  barangay: 'Poblacion',
  reportCount: 2,
  broadcastsOptIn: true,
  languagePreference: 'hil',
  lastMessaged: new Date('2026-11-20T08:00:00.000Z'),
};
const unnamed = {
  ...listed,
  id: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',
  name: null,
  contactNumber: null,
  barangay: null,
  lastMessaged: null,
};
const profile = {
  ...listed,
  age: 34,
  sex: 'male',
  locationText: 'Near the plaza',
  barangayId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  location: { lng: 122.23, lat: 10.64 },
};
const update = {
  name: 'John Doe',
  contactNumber: '09099923581',
  age: 34,
  sex: 'male',
  locationText: 'Near the plaza',
  barangayId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  location: { lng: 122.23, lat: 10.64 },
  languagePreference: 'hil',
  broadcastsOptIn: true,
};

describe('/residents', () => {
  const { auth, signUp } = createTestAuth();
  const repository = {
    findAll: vi.fn(),
    findProfile: vi.fn(),
    update: vi.fn(),
    findEdits: vi.fn(),
    findReports: vi.fn(),
  };
  let app: INestApplication;
  let cookie: string;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AuthModule.forRoot({ auth })],
      controllers: [ResidentsController],
      providers: [
        ResidentsService,
        { provide: ResidentsRepository, useValue: repository },
        { provide: APP_PIPE, useClass: ZodValidationPipe },
        { provide: APP_INTERCEPTOR, useClass: ZodSerializerInterceptor },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    ({ cookie, userId } = await signUp('responder@example.com'));
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    Object.values(repository).forEach((fn) => fn.mockReset());
  });

  const server = () => app.getHttpServer();
  const get = (path: string) =>
    request(server()).get(path).set('Cookie', cookie);
  const put = (path: string, body: object = update) =>
    request(server()).put(path).set('Cookie', cookie).send(body);

  it('lists residents with dates as ISO strings and missing details as null', async () => {
    repository.findAll.mockResolvedValue([listed, unnamed]);
    const res = await get('/residents');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { ...listed, lastMessaged: '2026-11-20T08:00:00.000Z' },
      unnamed,
    ]);
  });

  it('returns a profile', async () => {
    repository.findProfile.mockResolvedValue(profile);
    const res = await get(`/residents/${id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id,
      age: 34,
      locationText: 'Near the plaza',
    });
  });

  it('returns 404 for an unknown resident', async () => {
    repository.findProfile.mockResolvedValue(null);
    expect((await get(`/residents/${id}`)).status).toBe(404);
  });

  it('returns 400 for a malformed ID', async () => {
    expect((await get('/residents/not-a-uuid')).status).toBe(400);
  });

  describe('PUT /residents/:id', () => {
    it('updates a resident as the signed-in responder and returns the saved profile', async () => {
      repository.update.mockResolvedValue({ id });
      repository.findProfile.mockResolvedValue({
        ...profile,
        name: 'Juan Dela Cruz',
      });
      const body = { ...update, name: 'Juan Dela Cruz' };
      const res = await put(`/residents/${id}`, body);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id, name: 'Juan Dela Cruz', age: 34 });
      expect(res.body.lastMessaged).toBe('2026-11-20T08:00:00.000Z');
      expect(repository.update).toHaveBeenCalledWith(id, body, userId);
    });

    it('normalizes the contact number and trims text before saving', async () => {
      repository.update.mockResolvedValue({ id });
      repository.findProfile.mockResolvedValue(profile);
      await put(`/residents/${id}`, {
        ...update,
        name: '  John Doe  ',
        contactNumber: '+63 909-992-3581',
      });
      expect(repository.update).toHaveBeenCalledWith(
        id,
        expect.objectContaining({
          name: 'John Doe',
          contactNumber: '09099923581',
        }),
        userId,
      );
    });

    it('accepts null for the optional details', async () => {
      repository.update.mockResolvedValue({ id });
      repository.findProfile.mockResolvedValue({
        ...unnamed,
        age: null,
        sex: null,
        locationText: null,
        barangayId: null,
        location: null,
      });
      const body = {
        ...update,
        name: null,
        contactNumber: null,
        age: null,
        sex: null,
        locationText: null,
        barangayId: null,
        location: null,
      };
      const res = await put(`/residents/${id}`, body);
      expect(res.status).toBe(200);
      expect(repository.update).toHaveBeenCalledWith(id, body, userId);
    });

    it('returns 404 for an unknown resident', async () => {
      repository.update.mockResolvedValue(null);
      const res = await put(`/residents/${id}`);
      expect(res.status).toBe(404);
      expect(repository.findProfile).not.toHaveBeenCalled();
    });

    it('returns 400 without saving for a malformed ID', async () => {
      const res = await put('/residents/not-a-uuid');
      expect(res.status).toBe(400);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it.each([
      ['a bad contact number', { contactNumber: '12345' }],
      ['a negative age', { age: -1 }],
      ['an age over 120', { age: 121 }],
      ['a non-integer age', { age: 34.5 }],
      ['an unknown sex', { sex: 'other' }],
      ['an unknown language', { languagePreference: 'fra' }],
      ['a non-boolean opt-in', { broadcastsOptIn: 'yes' }],
      ['a name over 100 characters', { name: 'a'.repeat(101) }],
    ])('returns 400 without saving for %s', async (_, change) => {
      const res = await put(`/residents/${id}`, { ...update, ...change });
      expect(res.status).toBe(400);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('returns 400 when a field is missing', async () => {
      const { languagePreference, ...incomplete } = update;
      void languagePreference;
      const res = await put(`/residents/${id}`, incomplete);
      expect(res.status).toBe(400);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('rejects requests without a session', async () => {
      const res = await request(server()).put(`/residents/${id}`).send(update);
      expect(res.status).toBe(401);
      expect(repository.update).not.toHaveBeenCalled();
    });
  });

  describe('GET /residents/:id/edits', () => {
    it("lists a resident's edits, newest first, with ISO dates", async () => {
      const edit = {
        id,
        responder: { id: 'u1', name: 'Ana Responder' },
        field: 'name',
        oldValue: 'John',
        newValue: 'Juan',
        editedAt: new Date('2026-12-02T08:00:00.000Z'),
      };
      repository.findProfile.mockResolvedValue(profile);
      repository.findEdits.mockResolvedValue([edit]);
      const res = await get(`/residents/${id}/edits`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        { ...edit, editedAt: '2026-12-02T08:00:00.000Z' },
      ]);
    });

    it('returns 404 for the edits of an unknown resident', async () => {
      repository.findProfile.mockResolvedValue(null);
      const res = await get(`/residents/${id}/edits`);
      expect(res.status).toBe(404);
      expect(repository.findEdits).not.toHaveBeenCalled();
    });

    it('returns 400 for a malformed ID', async () => {
      expect((await get('/residents/not-a-uuid/edits')).status).toBe(400);
    });

    it('rejects requests without a session', async () => {
      const res = await request(server()).get(`/residents/${id}/edits`);
      expect(res.status).toBe(401);
    });
  });
  describe('GET /residents/:id/reports', () => {
    it("lists a resident's reports with dates as ISO strings", async () => {
      const at = new Date('2026-11-20T08:00:00.000Z');
      repository.findProfile.mockResolvedValue(profile);
      repository.findReports.mockResolvedValue([
        {
          id,
          incidentType: null,
          firstMessage: 'May baha',
          barangay: null,
          status: 'pending',
          severity: null,
          createdAt: at,
        },
      ]);
      const res = await get(`/residents/${id}/reports`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual([
        {
          id,
          incidentType: null,
          firstMessage: 'May baha',
          barangay: null,
          status: 'pending',
          severity: null,
          createdAt: at.toISOString(),
        },
      ]);
    });

    it('returns 400 for a malformed ID', async () => {
      const res = await get('/residents/not-a-uuid/reports');
      expect(res.status).toBe(400);
      expect(repository.findReports).not.toHaveBeenCalled();
    });

    it('returns 404 for the reports of an unknown resident', async () => {
      repository.findProfile.mockResolvedValue(null);
      const res = await get(`/residents/${id}/reports`);
      expect(res.status).toBe(404);
      expect(repository.findReports).not.toHaveBeenCalled();
    });

    it('rejects requests without a session', async () => {
      const res = await request(server()).get(`/residents/${id}/reports`);
      expect(res.status).toBe(401);
    });
  });
});
