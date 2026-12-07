/** A tone: when it starts after the sound begins, its pitch and length, in seconds and Hz. */
type Note = { at: number; frequency: number; seconds: number };

const SOUNDS = {
  /** Two rising notes: a report came in. */
  new: {
    wave: 'sine',
    notes: [
      { at: 0, frequency: 880, seconds: 0.18 },
      { at: 0.18, frequency: 1320, seconds: 0.18 },
    ],
  },
  /** Three sharp beeps, harder to ignore: a pending report is critical. */
  critical: {
    wave: 'square',
    notes: [0, 0.2, 0.4].map((at) => ({ at, frequency: 1047, seconds: 0.12 })),
  },
} satisfies Record<string, { wave: OscillatorType; notes: Note[] }>;

export type ReportSound = keyof typeof SOUNDS;

let context: AudioContext | undefined;

/**
 * Plays `sound`, synthesized so there's no audio file to load. The browser
 * keeps it silent until the responder has interacted with the page.
 */
export function playReportSound(sound: ReportSound) {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  // Resumes a context the autoplay policy suspended; rejects until a gesture.
  context.resume().catch(() => {});

  const { wave, notes } = SOUNDS[sound];
  for (const { at, frequency, seconds } of notes) {
    const start = context.currentTime + at;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.2, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + seconds);
  }
}
