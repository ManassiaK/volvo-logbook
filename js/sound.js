// sound.js: the small sounds the app makes when something is saved, marked
// done, deleted, or refused.
//
// There are no sound files. Each sound is a few notes made on the spot by the
// browser's built-in synthesizer (the "Web Audio API"), so there is nothing to
// download and it works with no signal.
//
//   play('save')     a short rising chime
//   play('done')     a fuller three-note "complete"
//   play('delete')   two soft falling notes
//   play('error')    one quiet dull tap
//
// To retune a sound, change its notes in SOUNDS below. Each note is
//   [pitch in Hz, when it starts in seconds, how long it rings, loudness 0-1]

import { getSetting, setSetting } from './db.js';

// Kept per device ("local:"), so the phone can chime while the desktop stays quiet.
const SOUNDS_KEY = 'local:sounds';

const SOUNDS = {
  save: { wave: 'sine', notes: [[659, 0, 0.18, 0.5], [988, 0.08, 0.32, 0.5]] },
  done: { wave: 'sine', notes: [[523, 0, 0.16, 0.45], [659, 0.08, 0.16, 0.45], [784, 0.16, 0.2, 0.45], [1047, 0.24, 0.45, 0.5]] },
  delete: { wave: 'sine', notes: [[392, 0, 0.14, 0.4], [262, 0.09, 0.26, 0.4]] },
  error: { wave: 'triangle', notes: [[150, 0, 0.13, 0.5]] },
};

// A short buzz to go with each sound, on phones that allow it (Android).
const BUZZ = { save: 15, done: [15, 40, 25], delete: 20, error: [30, 40, 30] };

let enabled = true;
let context = null; // the synthesizer; made the first time the screen is touched

/** Reads the on/off setting. Called once when the app starts. */
export async function loadSoundSetting() {
  enabled = (await getSetting(SOUNDS_KEY, true)) !== false;
}

export const soundsOn = () => enabled;

export async function setSoundsOn(on) {
  enabled = Boolean(on);
  await setSetting(SOUNDS_KEY, enabled);
}

// Browsers only let a page make sound after the person has touched it, and
// phones are strict that the synthesizer is woken during the touch itself. So
// it is woken on every tap or key press, ready for a sound a moment later.
function wake() {
  if (!enabled) return;
  const Maker = window.AudioContext || window.webkitAudioContext;
  if (!Maker) return;
  if (!context) context = new Maker();
  if (context.state === 'suspended') context.resume().catch(() => {});
}
document.addEventListener('pointerdown', wake, { passive: true });
document.addEventListener('keydown', wake, { passive: true });

/** Plays one of the named sounds. Does nothing if sounds are off or unavailable. */
export function play(name) {
  const sound = SOUNDS[name];
  if (!enabled || !sound) return;
  try {
    if (navigator.vibrate) navigator.vibrate(BUZZ[name]);
    if (!context || context.state !== 'running') return;
    const start = context.currentTime + 0.01;
    for (const [pitch, at, length, loudness] of sound.notes) {
      const tone = context.createOscillator();
      const volume = context.createGain();
      tone.type = sound.wave;
      tone.frequency.value = pitch;
      // Each note comes in fast and fades away smoothly, like a struck bell.
      // (A note that simply stopped would click.)
      volume.gain.setValueAtTime(0.0001, start + at);
      volume.gain.exponentialRampToValueAtTime(loudness * 0.3, start + at + 0.012);
      volume.gain.exponentialRampToValueAtTime(0.0001, start + at + length);
      tone.connect(volume).connect(context.destination);
      tone.start(start + at);
      tone.stop(start + at + length + 0.02);
    }
  } catch (err) {
    console.warn('Sound unavailable:', err); // a sound must never break a save
  }
}
