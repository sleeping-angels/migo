import { generateText } from 'ai';
import { describe, expect, it, vi } from 'vitest';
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
    new ExtractionSpecService({
      incidentTypes: () => Promise.resolve([{ code: 'fire', name: 'Fire' }]),
    } as unknown as IntakeService),
  );

  it('returns null when the model call fails or times out', async () => {
    vi.mocked(generateText).mockRejectedValueOnce(new Error('timeout'));
    await expect(classifier.classify('may sunog')).resolves.toBeNull();
  });

  it('reads the answers the same way as every classifier', async () => {
    vi.mocked(generateText).mockResolvedValueOnce(
      result({
        intent: { value: 'incident', confidence: 0.9 },
        locationText: { value: 'Tacas', confidence: 0.8 },
        hurtCount: { value: 0, confidence: 0.85 },
      }),
    );

    const classified = await classifier.classify(
      'sunog sa Tacas, wala nasakitan',
    );

    expect(classified?.intent).toEqual({ value: 'incident', confidence: 0.9 });
    expect(classified?.fields.locationText).toEqual({
      value: 'Tacas',
      confidence: 0.8,
    });
    expect(classified?.fields.anyoneHurt).toEqual({
      value: 'no',
      confidence: 0.85,
    });
  });

  it('prompts with the context and every field’s instructions and choices', async () => {
    vi.mocked(generateText).mockResolvedValueOnce(result({}));

    await classifier.classify('may sunog');

    const [{ system }] = vi.mocked(generateText).mock.calls.at(-1)!;
    expect(system).toContain('Miagao, Iloilo');
    expect(system).toContain('choose incident');
    expect(system).toContain('- incidentType: The kind of incident');
    expect(system).toContain('One of: fire, or null.');
  });

  it('puts the context it is given before the message, outside the system prompt', async () => {
    vi.mocked(generateText).mockResolvedValueOnce(result({}));

    await classifier.classify('baha pala', {
      context: 'The report says: Fire.',
    });

    const [{ system, prompt }] = vi.mocked(generateText).mock.calls.at(-1)!;
    expect(system).not.toContain('The report says');
    expect(prompt).toBe('The report says: Fire.\n\nTheir message:\nbaha pala');
  });
});
