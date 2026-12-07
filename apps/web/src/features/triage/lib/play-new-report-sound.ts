/** Two rising notes, in Hz, each `NOTE_SECONDS` long. */
const NOTES = [880, 1320];
const NOTE_SECONDS = 0.18;

let context: AudioContext | undefined;

/**
 * Plays a short chime, synthesized so there's no audio file to load. The
 * browser keeps it silent until the responder has interacted with the page.
 */
export function playNewReportSound() {
  if (typeof AudioContext === 'undefined') return;
  context ??= new AudioContext();
  // Resumes a context the autoplay policy suspended; rejects until a gesture.
  context.resume().catch(() => {});

  NOTES.forEach((frequency, i) => {
    const start = context!.currentTime + i * NOTE_SECONDS;
    const oscillator = context!.createOscillator();
    const gain = context!.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.2, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + NOTE_SECONDS);
    oscillator.connect(gain).connect(context!.destination);
    oscillator.start(start);
    oscillator.stop(start + NOTE_SECONDS);
  });
}
