import { describe, expect, it } from 'vitest';
import {
  advisoryCreateSchema,
  publicAdvisoryPageQuerySchema,
  surveyCreateSchema,
} from './broadcast.js';

describe('advisoryCreateSchema', () => {
  const content = {
    title: 'Gale warning',
    message: 'Stay clear of the shore.',
  };

  it('defaults empty targeting filters to unrestricted targeting', () => {
    expect(advisoryCreateSchema.parse(content)).toMatchObject({
      targetBarangayIds: [],
      targetHazards: [],
      targetLandTypes: [],
      isPublished: true,
    });
  });

  it.each([{ targetHazards: ['flood'] }, { targetLandTypes: ['coastal'] }])(
    'rejects filters without selected barangays: %o',
    (target) => {
      expect(
        advisoryCreateSchema.safeParse({ ...content, ...target }).success,
      ).toBe(false);
    },
  );
});

describe('publicAdvisoryPageQuerySchema', () => {
  it('defaults to the first page of every barangay', () => {
    expect(publicAdvisoryPageQuerySchema.parse({})).toEqual({ page: 1 });
  });

  it('rejects a page below one', () => {
    expect(publicAdvisoryPageQuerySchema.safeParse({ page: '0' }).success).toBe(
      false,
    );
  });
});

describe('surveyCreateSchema', () => {
  const validSurvey = () => ({
    question: 'Are you safe?',
    options: ['Safe', 'Need help'],
    respondBy: new Date(Date.now() + 60_000).toISOString(),
    targetBarangayIds: [],
    targetHazards: [],
    targetLandTypes: [],
  });

  it('accepts a survey with distinct quick replies and a future deadline', () => {
    expect(surveyCreateSchema.safeParse(validSurvey()).success).toBe(true);
  });

  it('limits the question to 1500 characters', () => {
    expect(
      surveyCreateSchema.safeParse({
        ...validSurvey(),
        question: 'q'.repeat(1500),
      }).success,
    ).toBe(true);
    expect(
      surveyCreateSchema.safeParse({
        ...validSurvey(),
        question: 'q'.repeat(1501),
      }).success,
    ).toBe(false);
  });

  it.each([
    { options: ['Safe'] },
    { options: ['Safe', 'safe'] },
    { options: ['This choice is longer than twenty'] },
    { respondBy: new Date(Date.now() - 60_000).toISOString() },
  ])('rejects invalid survey input: %o', (invalid) => {
    expect(
      surveyCreateSchema.safeParse({ ...validSurvey(), ...invalid }).success,
    ).toBe(false);
  });
});
