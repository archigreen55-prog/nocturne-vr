// The recorded sounds (plan 2026-12-10-real-sounds, PR 1): name -> its files in audio/sfx/ (variants, one picked at
// random, never the same twice in a row) and its gain on the game's bus. Every file is levelled by tools/make-audio.mjs
// (its loudest 23 ms at -12 dBFS), so `gain` alone sets how loud the sound is: each one stands where the synthesised
// sound it replaced stood (the bus level the microphone's protection and the calibration were measured with;
// tests/sounds.test.mjs keeps them there). Where it comes from and its licence: audio/LICENSES.md.
// No other module may import anything but this list (tools/bump-version.mjs and tools/build-itch.mjs read it too).
export const SFX_DIR = 'audio/sfx/';
const v = (name, n) => Array.from({ length: n }, (_, i) => `${name}-${i + 1}.mp3`);

export const SFX = {
  // the guard's footstep (bus -20 dB at loud 1)
  step: { files: v('step', 6), gain: 0.4, rate: 0.05 },
  // an item taken in the hand / let go (-33 dB: 6 dB over the old beep, which was hard to hear; far under a step)
  grab: { files: v('grab', 3), gain: 0.09, rate: 0.08 },
  // loot delivered, a purchase (-23 dB)
  cash: { files: v('cash', 2), gain: 0.38, rate: 0.04 },
  // a light thing on the floor (-15 dB at strength 1; the caller scales it)
  thud: { files: v('thud', 3), gain: 0.77, rate: 0.06 },
  // a heavy one (-14 dB at strength 1)
  thudHeavy: { files: v('thudHeavy', 3), gain: 0.86, rate: 0.05 },
  // a thrown tin can (-17 dB)
  can: { files: v('can', 5), gain: 0.56, rate: 0.05 },
};
