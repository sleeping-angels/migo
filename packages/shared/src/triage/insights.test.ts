import { describe, expect, it } from 'vitest';
import { receivedSince, startOfPhilippineDay } from './insights.js';

describe('startOfPhilippineDay', () => {
  it.each([
    // 07:59 UTC is 15:59 in Manila: same day.
    ['2026-10-29T07:59:00.000Z', '2026-10-28T16:00:00.000Z'],
    // 16:00 UTC is midnight the next day in Manila.
    ['2026-10-29T16:00:00.000Z', '2026-10-29T16:00:00.000Z'],
    // 15:59 UTC is still 23:59 the same day.
    ['2026-10-29T15:59:00.000Z', '2026-10-28T16:00:00.000Z'],
  ])('maps %s to %s', (at, start) => {
    expect(startOfPhilippineDay(new Date(at)).toISOString()).toBe(start);
  });
});

describe('receivedSince', () => {
  // 09:00 on Dec 7 in the Philippines.
  const now = new Date('2026-12-07T01:00:00.000Z');

  it('starts today at midnight in the Philippines', () => {
    expect(receivedSince('today', now).toISOString()).toBe(
      '2026-12-06T16:00:00.000Z',
    );
  });

  it('counts 7d and 30d back from now', () => {
    expect(receivedSince('7d', now).toISOString()).toBe(
      '2026-11-30T01:00:00.000Z',
    );
    expect(receivedSince('30d', now).toISOString()).toBe(
      '2026-11-07T01:00:00.000Z',
    );
  });
});
