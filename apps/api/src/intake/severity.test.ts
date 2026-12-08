import { describe, expect, it } from 'vitest';
import { higherSeverity, severityFloor } from './severity.js';

describe('higherSeverity', () => {
  it('takes the more severe level', () => {
    expect(higherSeverity('moderate', 'critical')).toBe('critical');
    expect(higherSeverity('high', 'low')).toBe('high');
  });

  it('takes the one given when the other is not', () => {
    expect(higherSeverity(null, 'low')).toBe('low');
    expect(higherSeverity('high', undefined)).toBe('high');
    expect(higherSeverity(null, null)).toBeNull();
  });
});

describe('severityFloor', () => {
  const none = { typeDefault: null, anyoneHurt: null, conditions: [] };

  it("starts at the type's default", () => {
    expect(severityFloor({ ...none, typeDefault: 'critical' })).toBe(
      'critical',
    );
    expect(severityFloor(none)).toBeNull();
  });

  it('is at least high once someone is hurt', () => {
    expect(
      severityFloor({ ...none, typeDefault: 'moderate', anyoneHurt: 'yes' }),
    ).toBe('high');
    expect(severityFloor({ ...none, conditions: [null] })).toBe('high');
    expect(severityFloor({ ...none, anyoneHurt: 'unknown' })).toBeNull();
  });

  it('is critical for someone unconscious or not breathing', () => {
    expect(
      severityFloor({ ...none, conditions: ['Bleeding', " can't breathe "] }),
    ).toBe('critical');
    expect(severityFloor({ ...none, conditions: ['unconscious'] })).toBe(
      'critical',
    );
  });
});
