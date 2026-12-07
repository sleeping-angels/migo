/** One tone of a sound: its start after the sound begins, pitch and length. */
export type Tone = { at: number; frequency: number; seconds: number };

export type SoundDefinition = {
  /** Names the sound in Settings. */
  label: string;
  /** Says in Settings when it plays. */
  description: string;
  wave: OscillatorType;
  tones: Tone[];
};

/**
 * Every sound the app plays, synthesized so there are no audio files. Add one
 * here and Settings lists it with its own switch and preview; play it with
 * `playSound` from `@/lib/sound`.
 */
export const SOUNDS = {
  newReport: {
    label: 'New report',
    description: 'Two rising notes when a report comes in.',
    wave: 'sine',
    tones: [
      { at: 0, frequency: 880, seconds: 0.18 },
      { at: 0.18, frequency: 1320, seconds: 0.18 },
    ],
  },
  criticalReport: {
    label: 'Critical report',
    description:
      'Three sharp beeps when a pending report is critical. Off, a new critical report chimes like any other.',
    wave: 'square',
    tones: [0, 0.2, 0.4].map((at) => ({ at, frequency: 1047, seconds: 0.12 })),
  },
} satisfies Record<string, SoundDefinition>;

export type SoundName = keyof typeof SOUNDS;
