import { generateText } from 'ai';
import { describe, expect, it, vi } from 'vitest';
import type { BarangayService } from '../geo/barangay.service.js';
import { ExtractionSpecService } from './extraction.js';
import { GeminiClassifier } from './gemini-classifier.js';
import type { IntakeService } from './intake.service.js';

vi.mock('../config/env.js', () => ({
  env: { GOOGLE_GENERATIVE_AI_API_KEY: 'key', GEMINI_MODEL: 'gemini' },
}));
vi.mock('ai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('ai')>()),
  generateText: vi.fn(),
}));

/** generateText's result is much larger than the output a test needs. */
const result = (output: unknown) =>
  ({ output }) as Awaited<ReturnType<typeof generateText>>;

describe('GeminiClassifier', () => {
  const classifier = new GeminiClassifier(
    new ExtractionSpecService(
      {
        incidentTypes: () => Promise.resolve([{ code: 'fire', name: 'Fire' }]),
      } as unknown as IntakeService,
      {
        list: () => Promise.resolve([{ name: 'Tacas' }]),
      } as unknown as BarangayService,
    ),
  );

  it('returns null when the model call fails or times out', async () => {
    vi.mocked(generateText).mockRejectedValueOnce(new Error('timeout'));
    await expect(classifier.classify('may sunog')).resolves.toBeNull();
  });

  it('reads the answers the same way as every classifier', async () => {
    vi.mocked(generateText).mockResolvedValueOnce(
      result({
        intent: { value: 'incident', confidence: 0.9 },
        barangay: { value: 'Tacas', confidence: 0.8 },
        victims: { value: [], confidence: 0.9 },
        noOneHurt: { value: true, confidence: 0.85 },
      }),
    );

    const classified = await classifier.classify(
      'sunog sa Tacas, wala nasakitan',
    );

    expect(classified?.intent).toEqual({ value: 'incident', confidence: 0.9 });
    expect(classified?.fields.barangay).toEqual({
      value: 'Tacas',
      confidence: 0.8,
    });
    expect(classified?.fields.victims).toEqual({ value: [], confidence: 0.85 });
  });

  it('prompts with the context and every field’s instructions and choices', async () => {
    vi.mocked(generateText).mockResolvedValueOnce(result({}));

    await classifier.classify('may sunog');

    const [{ system }] = vi.mocked(generateText).mock.calls.at(-1)!;
    expect(system).toContain('Miagao, Iloilo');
    expect(system).toContain('choose incident');
    expect(system).toContain('- incidentType: The kind of incident');
    expect(system).toContain('One of: Tacas, or null.');
  });
});
