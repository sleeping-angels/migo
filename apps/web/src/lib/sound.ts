import { z } from 'zod';
import { createDeviceSetting } from './device-setting';
import { SOUNDS, type SoundDefinition, type SoundName } from './sound-catalog';

export { SOUNDS, type SoundName } from './sound-catalog';

/** Loudest a tone gets at full volume; louder clips on laptop speakers. */
const PEAK_GAIN = 0.2;

const soundSettingsSchema = z.object({
  // `catch` resets only the field that's invalid or missing.
  /** Off silences every sound. */
  enabled: z.boolean().catch(true),
  /** 0 to 1, for every sound. */
  volume: z.number().min(0).max(1).catch(0.8),
  /** Sounds switched off one by one; a sound added later starts on. */
  muted: z.array(z.string()).catch([]),
});

export type SoundSettings = z.infer<typeof soundSettingsSchema>;

/** Sound preferences, saved on this device. */
export const soundSettings = createDeviceSetting({
  key: 'sounds',
  schema: soundSettingsSchema,
  fallback: soundSettingsSchema.parse({}),
});

let context: AudioContext | undefined;

// One tab plays alerts, so several open dashboards don't sound every event
// at once; the next tab takes over when it closes. Without Web Locks, all do.
let leader = !navigator.locks;
void navigator.locks?.request('migo-sounds', () => {
  leader = true;
  return new Promise<never>(() => {});
});

function play({ wave, tones }: SoundDefinition, volume: number) {
  if (typeof AudioContext === 'undefined' || volume <= 0) return;
  context ??= new AudioContext();
  // The autoplay policy suspends it until a gesture. Skip the sound then:
  // its clock is stopped, so sounds would pile up and play all at once.
  if (context.state !== 'running') {
    context.resume().catch(() => {});
    return;
  }

  for (const { at, frequency, seconds } of tones) {
    const start = context.currentTime + at;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(PEAK_GAIN * volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds);
  }
}

/**
 * Plays `name` unless sounds are off, or that one is; false if the settings
 * silenced it, so a caller can fall back to another sound. Only one open tab
 * plays it, and the browser keeps it silent until the user has interacted
 * with the page.
 */
export function playSound(name: SoundName) {
  const { enabled, volume, muted } = soundSettings.read();
  if (!enabled || muted.includes(name)) return false;
  if (leader) play(SOUNDS[name], volume);
  return true;
}

/** Plays `name` at the set volume even if it's off, so Settings can preview it. */
export function previewSound(name: SoundName) {
  play(SOUNDS[name], soundSettings.read().volume);
}
