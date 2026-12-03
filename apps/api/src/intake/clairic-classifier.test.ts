import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BarangayService } from '../geo/barangay.service.js';
import {
  type ClairicAnswers,
  ClairicClassifier,
  toClassified,
} from './clairic-classifier.js';
import type { IntakeService } from './intake.service.js';

vi.mock('../config/env.js', () => ({
  env: {
    CLOUDFLARE_ACCOUNT_ID: 'account',
    CLOUDFLARE_API_TOKEN: 'token',
    CLAIRIC_MODEL: '@cf/cloudflare/clairic-flash',
  },
}));

const sure = (value: unknown) => ({ value, confidence: 0.9, p_null: 0.01 });
const absent = { value: null, confidence: null, p_null: 0.95 };

const response = (answers: ClairicAnswers, ok = true) =>
  new Response(JSON.stringify({ success: ok, result: { answers } }), {
    status: ok ? 200 : 500,
  });

describe('ClairicClassifier', () => {
  const classifier = new ClairicClassifier(
    {
      incidentTypes: () => Promise.resolve([{ code: 'fire', name: 'Fire' }]),
    } as unknown as IntakeService,
    {
      list: () => Promise.resolve([{ name: 'Tacas' }]),
    } as unknown as BarangayService,
  );
  const fetch = vi.spyOn(globalThis, 'fetch');
  afterEach(() => fetch.mockReset());

  it('returns null when the call fails, times out or answers an error', async () => {
    fetch.mockRejectedValueOnce(new Error('timeout'));
    await expect(classifier.classify('may sunog')).resolves.toBeNull();

    fetch.mockResolvedValueOnce(response({}, false));
    await expect(classifier.classify('may sunog')).resolves.toBeNull();

    fetch.mockResolvedValueOnce(new Response('not json'));
    await expect(classifier.classify('may sunog')).resolves.toBeNull();
  });

  it('asks for the active types and barangays, choosing incident when unsure', async () => {
    fetch.mockResolvedValueOnce(response({ intent: sure('incident') }));

    await classifier.classify('may sunog');

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toContain(
      '/accounts/account/ai/run/@cf/cloudflare/clairic-flash',
    );
    const { state, fields } = JSON.parse(init!.body as string);
    expect(state).toBe('may sunog');
    expect(fields.incidentType.enum).toEqual(['fire']);
    expect(fields.barangay.enum).toEqual(['Tacas']);
    expect(fields.intent.instructions).toContain('choose incident');
  });
});

describe('toClassified', () => {
  it('maps answers, giving a missing value its chance of being absent', () => {
    const { intent, fields } = toClassified({
      intent: sure('question'),
      incidentType: sure('fire'),
      barangay: absent,
      incidentAt: sure('2026-12-03T08:30:00'),
    });

    expect(intent).toEqual({ value: 'question', confidence: 0.9 });
    expect(fields.incidentType).toEqual({ value: 'fire', confidence: 0.9 });
    expect(fields.barangay).toEqual({ value: null, confidence: 0.95 });
    // Without an offset, a time is Philippine time.
    expect(fields.incidentAt.value).toBe('2026-12-03T00:30:00.000Z');
  });

  it('keeps victims unknown on an empty list unless the message says no one is hurt', () => {
    const missed = toClassified({ victims: sure([]), noOneHurt: sure(false) });
    expect(missed.fields.victims.value).toBeNull();

    const none = toClassified({ victims: sure([]), noOneHurt: sure(true) });
    expect(none.fields.victims).toEqual({ value: [], confidence: 0.9 });
  });

  it('maps listed people to victims', () => {
    const { fields } = toClassified({
      victims: sure([
        { sex: 'female', ageMin: 60, ageMax: null, condition: 'Burns' },
      ]),
    });

    expect(fields.victims.value).toEqual([
      { sex: 'female', ageMin: 60, ageMax: null, medicalCondition: 'Burns' },
    ]);
  });
});
