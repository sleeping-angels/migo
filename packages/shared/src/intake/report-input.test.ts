import { describe, expect, it } from 'vitest';
import {
  confidenceOf,
  type ParsedReport,
  parseConfidenceSchema,
} from './parsed.js';
import { reportInputSchema } from './report-input.js';

const residentId = '0b9a3f4e-8c1d-4e2a-9f6b-1c2d3e4f5a6b';

describe('confidenceOf', () => {
  it('keeps each field confidence', () => {
    const parsed: ParsedReport = {
      incidentType: { value: 'fire', confidence: 0.9 },
      severity: { value: null, confidence: 0.2 },
      barangay: { value: 'Tacas', confidence: 0.8 },
      locationText: { value: null, confidence: 0 },
      incidentAt: { value: null, confidence: 0 },
      isProxy: { value: true, confidence: 0.7 },
      anyoneHurt: { value: 'yes', confidence: 0.6 },
    };
    expect(confidenceOf(parsed)).toEqual({
      incidentType: 0.9,
      severity: 0.2,
      barangay: 0.8,
      locationText: 0,
      incidentAt: 0,
      isProxy: 0.7,
      anyoneHurt: 0.6,
    });
  });
});

describe('parseConfidenceSchema', () => {
  it('reads reports parsed before anyoneHurt replaced victims', () => {
    expect(parseConfidenceSchema.parse({ victims: 0.6 })).toEqual({
      victims: 0.6,
    });
  });
});

describe('reportInputSchema', () => {
  it('defaults a bare report to an unparsed one', () => {
    expect(
      reportInputSchema.parse({ residentId, sourceChannel: 'messenger' }),
    ).toEqual({
      residentId,
      sourceChannel: 'messenger',
      isProxy: false,
      victims: [],
      messageIds: [],
      parsedAutomatically: false,
    });
  });

  it('has no place for victim names', () => {
    const { victims } = reportInputSchema.parse({
      residentId,
      sourceChannel: 'web',
      victims: [{ name: 'Juan dela Cruz', ageMin: 40, ageMax: 40 }],
    });
    expect(victims).toEqual([{ ageMin: 40, ageMax: 40 }]);
  });

  it('rejects a victim age range that ends before it starts', () => {
    expect(
      reportInputSchema.safeParse({
        residentId,
        sourceChannel: 'web',
        victims: [{ ageMin: 60, ageMax: 40 }],
      }).success,
    ).toBe(false);
  });

  it('needs a resident or a responder', () => {
    const report = { sourceChannel: 'dashboard' } as const;
    expect(reportInputSchema.safeParse(report).success).toBe(false);
    expect(
      reportInputSchema.safeParse({ ...report, createdBy: 'responder-1' })
        .success,
    ).toBe(true);
  });

  it('rejects messages on a report with no resident', () => {
    const result = reportInputSchema.safeParse({
      sourceChannel: 'dashboard',
      createdBy: 'responder-1',
      messageIds: [residentId],
    });
    expect(result.success).toBe(false);
  });
});
