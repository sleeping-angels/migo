import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SOUNDS } from './sound-catalog';
import { playSound, previewSound, soundSettings } from './sound';

/** Each tone the fake context started, with its starting gain. */
const played = vi.hoisted(() => [] as { gain: number }[]);

// jsdom has no Web Audio: a context that records the tones it's asked for.
class FakeAudioContext {
  static state: AudioContextState = 'running';
  state = FakeAudioContext.state;
  currentTime = 0;
  destination = {};
  resume = () => Promise.resolve();
  createGain() {
    const tone = { gain: 0 };
    const node = {
      gain: {
        setValueAtTime: (value: number) => (tone.gain = value),
        exponentialRampToValueAtTime: () => {},
      },
      connect: (next: unknown) => next,
      tone,
    };
    return node;
  }
  createOscillator() {
    let gainNode: ReturnType<FakeAudioContext['createGain']>;
    return {
      frequency: { value: 0 },
      type: 'sine',
      connect: (node: typeof gainNode) => ((gainNode = node), node),
      start: () => played.push(gainNode.tone),
      stop: () => {},
    };
  }
}

const settings = soundSettings.read();

describe('playSound', () => {
  beforeEach(() => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    FakeAudioContext.state = 'running';
    played.length = 0;
    soundSettings.write({ ...settings, enabled: true, muted: [] });
  });

  it('plays every tone of the sound', () => {
    playSound('criticalReport');
    expect(played).toHaveLength(SOUNDS.criticalReport.tones.length);
  });

  it('plays louder at a higher volume', () => {
    soundSettings.write({ ...settings, volume: 0.5 });
    playSound('newReport');
    const quiet = played[0]!.gain;

    soundSettings.write({ ...settings, volume: 1 });
    playSound('newReport');

    expect(played.at(-1)!.gain).toBe(quiet * 2);
  });

  it('stays quiet with sounds off', () => {
    soundSettings.write({ ...settings, enabled: false });
    playSound('newReport');
    expect(played).toHaveLength(0);
  });

  it('stays quiet for a sound switched off, but plays the others', () => {
    soundSettings.write({ ...settings, muted: ['newReport'] });
    playSound('newReport');
    expect(played).toHaveLength(0);

    playSound('criticalReport');
    expect(played).not.toHaveLength(0);
  });

  it('skips a sound while the browser keeps audio suspended', async () => {
    vi.resetModules();
    FakeAudioContext.state = 'suspended';
    const fresh = await import('./sound');
    fresh.playSound('newReport');
    expect(played).toHaveLength(0);
  });

  it('previews a sound switched off', () => {
    soundSettings.write({ ...settings, enabled: false });
    previewSound('newReport');
    expect(played).toHaveLength(SOUNDS.newReport.tones.length);
  });
});
