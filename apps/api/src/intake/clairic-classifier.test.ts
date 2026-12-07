import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClairicClassifier } from './clairic-classifier.js';
import { ExtractionSpecService } from './extraction.js';
import type { IntakeService } from './intake.service.js';

vi.mock('../config/env.js', () => ({
  env: {
    CLOUDFLARE_ACCOUNT_ID: 'account',
    CLOUDFLARE_API_TOKEN: 'token',
    CLAIRIC_MODEL: '@cf/cloudflare/clairic-flash',
  },
}));

const response = (answers: unknown, ok = true) =>
  new Response(JSON.stringify({ success: ok, result: { answers } }), {
    status: ok ? 200 : 500,
  });

describe('ClairicClassifier', () => {
  const classifier = new ClairicClassifier(
    new ExtractionSpecService({
      incidentTypes: () => Promise.resolve([{ code: 'fire', name: 'Fire' }]),
    } as unknown as IntakeService),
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

  it('asks for every spec field in Clairic’s format', async () => {
    fetch.mockResolvedValueOnce(
      response({ intent: { value: 'incident', confidence: 0.9 } }),
    );

    await expect(classifier.classify('may sunog')).resolves.toMatchObject({
      intent: { value: 'incident', confidence: 0.9 },
    });

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toContain(
      '/accounts/account/ai/run/@cf/cloudflare/clairic-flash',
    );
    const { state, fields } = JSON.parse(init!.body as string);
    expect(state).toBe('may sunog');
    expect(fields.intent).toMatchObject({ type: 'enum', nullable: false });
    expect(fields.intent.instructions).toContain('choose incident');
    expect(fields.incidentType.enum).toEqual(['fire']);
    expect(fields).not.toHaveProperty('barangay');
    expect(fields.hurtCount).toMatchObject({ type: 'number', integer: true });
  });

  it('asks about the open report in newIncident’s instructions', async () => {
    fetch.mockResolvedValueOnce(response({}));

    await classifier.classify('may baha', {
      openReport: {
        incidentType: 'Fire',
        barangay: null,
      },
    });

    const { fields } = JSON.parse(fetch.mock.calls[0]![1]!.body as string);
    expect(fields.newIncident).toMatchObject({ type: 'boolean' });
    expect(fields.newIncident.instructions).toContain('open report: Fire.');
  });
});
