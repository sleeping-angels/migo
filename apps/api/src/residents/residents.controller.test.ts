import type { INestApplication } from '@nestjs/common';
import { APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { Test } from '@nestjs/testing';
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
import { ResidentsController } from './residents.controller.js';
import { ResidentsRepository } from './residents.repository.js';
import { ResidentsService } from './residents.service.js';
import { changedFields } from './resident-edits.js';
import type { ResidentUpdate } from '@repo/shared';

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
};

const update = {
  name: 'John Doe',
  contactNumber: '09099923581',
  age: 34,
  sex: 'male',
  locationText: 'Near the plaza',
  languagePreference: 'hil',
  broadcastsOptIn: true,
};

describe('/residents', () => {
  const repository = {
    findAll: vi.fn(),
    findProfile: vi.fn(),
    update: vi.fn(),
  };
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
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
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists residents with dates as ISO strings and missing details as null', async () => {
    repository.findAll.mockResolvedValue([listed, unnamed]);
    const res = await request(app.getHttpServer()).get('/residents');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { ...listed, lastMessaged: '2026-11-20T08:00:00.000Z' },
      unnamed,
    ]);
  });

  it('returns a profile', async () => {
    repository.findProfile.mockResolvedValue({
      ...listed,
      age: 34,
      sex: 'male',
      locationText: 'Near the plaza',
    });
    const res = await request(app.getHttpServer()).get(`/residents/${id}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id,
      age: 34,
      locationText: 'Near the plaza',
    });
  });

  it('returns 404 for an unknown resident', async () => {
    repository.findProfile.mockResolvedValue(null);
    const res = await request(app.getHttpServer()).get(`/residents/${id}`);
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed ID', async () => {
    const res = await request(app.getHttpServer()).get('/residents/not-a-uuid');
    expect(res.status).toBe(400);
  });
  //PUT operations
  describe('PUT /residents/:id', () => {
    const put = (path: string, body: object = update) =>
      request(app.getHttpServer()).put(path).send(body);

    beforeEach(() => {
      repository.update.mockReset();
      repository.findProfile.mockReset();
    });

    it('updates a resident and returns the saved profile', async () => {
      repository.update.mockResolvedValue({ id });
      repository.findProfile.mockResolvedValue({
        ...profile,
        name: 'Juan Dela Cruz',
      });
      const res = await put(`/residents/${id}`, {
        ...update,
        name: 'Juan Dela Cruz',
      });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id, name: 'Juan Dela Cruz', age: 34 });
      expect(res.body.lastMessaged).toBe('2026-11-20T08:00:00.000Z');
      expect(repository.update).toHaveBeenCalledWith(id, {
        ...update,
        name: 'Juan Dela Cruz',
      });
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
      );
    });

    it('accepts null for the optional details', async () => {
      repository.update.mockResolvedValue({ id });
      repository.findProfile.mockResolvedValue({
        ...unnamed,
        age: null,
        sex: null,
        locationText: null,
      });
      const body = {
        ...update,
        name: null,
        contactNumber: null,
        age: null,
        sex: null,
        locationText: null,
      };
      const res = await put(`/residents/${id}`, body);
      expect(res.status).toBe(200);
      expect(repository.update).toHaveBeenCalledWith(id, body);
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
  });
});

const base: ResidentUpdate = {
  name: 'John Doe',
  contactNumber: '09099923581',
  age: 34,
  sex: 'male',
  locationText: null,
  languagePreference: 'tgl',
  broadcastsOptIn: true,
};

describe('changedFields', () => {
  it('is empty when nothing changed', () => {
    expect(changedFields(base, { ...base })).toEqual([]);
  });

  it('lists each changed field, including ones cleared to null', () => {
    expect(
      changedFields(base, {
        ...base,
        name: null,
        age: 35,
        broadcastsOptIn: false,
      }),
    ).toEqual(['name', 'age', 'broadcastsOptIn']);
  });
});
