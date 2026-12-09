import { describe, expect, it, vi } from 'vitest';
import { ExtractionSpecService, toClassified } from './extraction.js';
import type { IntakeService } from './intake.service.js';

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

  it('reads newIncident, null when it was not asked', () => {
    expect(toClassified({ newIncident: sure(true) }).newIncident).toEqual({
      value: true,
      confidence: 0.9,
    });
    expect(toClassified({}).newIncident).toEqual({
      value: null,
      confidence: 0,
    });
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

describe('ExtractionSpecService', () => {
  it('lists active incident types by code, describing those with a hint', async () => {
    const service = new ExtractionSpecService({
      incidentTypes: () =>
        Promise.resolve([
          { id: '1', code: 'fire', name: 'Fire' },
          { id: '2', code: 'road_obstruction', name: 'Road obstruction' },
        ]),
    } as unknown as IntakeService);

    const { incidentType } = (await service.spec()).fields;

    expect(incidentType).toMatchObject({
      values: ['fire', 'road_obstruction'],
    });
    expect(incidentType!.instructions).toContain('fire (Fire)');
    expect(incidentType!.instructions).toContain(
      'road_obstruction (Road obstruction: a road blocked by a fallen tree',
    );
  });

  it('gives incidentAt the Manila time to count back from, in its own instructions', async () => {
    const service = new ExtractionSpecService({
      incidentTypes: () => Promise.resolve([]),
    } as unknown as IntakeService);

    const spec = await service.spec(new Date('2026-12-03T07:00:00Z'));

    expect(spec.today).toBe('2026-12-03');
    expect(spec.fields.incidentAt!.instructions).toContain(
      'It is now 2026-12-03T15:00',
    );
    expect(spec.fields.incidentAt!.instructions).toContain('never ending in Z');
  });

  it('asks whether the message is a new incident only with an open report', async () => {
    const service = new ExtractionSpecService({
      incidentTypes: () => Promise.resolve([]),
    } as unknown as IntakeService);

    expect((await service.spec()).fields).not.toHaveProperty('newIncident');

    const { fields } = await service.spec(new Date(), {
      incidentType: 'Fire',
      barangay: 'Tacas',
    });
    expect(fields.newIncident).toMatchObject({ type: 'boolean' });
    expect(fields.newIncident!.instructions).toContain(
      'report: Fire in Tacas.',
    );
    expect(fields.newIncident!.instructions).toContain('other than Tacas');
  });

  it('counts only another kind as new when the open report has no barangay', async () => {
    const service = new ExtractionSpecService({
      incidentTypes: () => Promise.resolve([]),
    } as unknown as IntakeService);

    const { fields } = await service.spec(new Date(), {
      incidentType: 'Fire',
      barangay: null,
    });
    expect(fields.newIncident!.instructions).toContain(
      'different incident: another kind of incident.',
    );
  });
});
