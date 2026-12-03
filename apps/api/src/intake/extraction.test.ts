import { describe, expect, it, vi } from 'vitest';
import { toClassified } from './extraction.js';

// IntakeService, a dependency of the spec, reads env on import.
vi.mock('../config/env.js', () => ({ env: {} }));

const sure = (value: unknown) => ({ value, confidence: 0.9 });

describe('toClassified', () => {
  it('maps answers, reading a time without an offset as Philippine time', () => {
    const { intent, fields } = toClassified({
      intent: sure('question'),
      incidentType: sure('fire'),
      incidentAt: sure('2026-12-03T08:30:00'),
    });

    expect(intent).toEqual({ value: 'question', confidence: 0.9 });
    expect(fields.incidentType).toEqual({ value: 'fire', confidence: 0.9 });
    expect(fields.incidentAt.value).toBe('2026-12-03T00:30:00.000Z');
  });

  it("gives a missing value the model's confidence that the message doesn't say", () => {
    const { fields } = toClassified({
      // Clairic: a separate probability of absence.
      locationText: { value: null, confidence: null, p_null: 0.95 },
      // An LLM: its confidence in the null.
      severity: { value: null, confidence: 0.8 },
    });

    expect(fields.locationText).toEqual({ value: null, confidence: 0.95 });
    expect(fields.severity).toEqual({ value: null, confidence: 0.8 });
  });

  it('drops an invalid value with no confidence', () => {
    const { intent, fields } = toClassified({
      intent: sure('gossip'),
      severity: sure('extreme'),
    });

    expect(intent).toEqual({ value: 'unclear', confidence: 0 });
    expect(fields.severity).toEqual({ value: null, confidence: 0 });
  });

  it.each([
    { count: 0, anyoneHurt: 'no' },
    { count: 3, anyoneHurt: 'yes' },
    { count: null, anyoneHurt: null },
  ])(
    'answers anyoneHurt $anyoneHurt from $count people hurt',
    ({ count, anyoneHurt }) => {
      const { fields } = toClassified({ hurtCount: sure(count) });
      expect(fields.anyoneHurt.value).toBe(anyoneHurt);
    },
  );
});
