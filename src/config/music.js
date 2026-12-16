// The music (owner's choice 2026-12-15: music_sneak_alt / music_tension_alt / music_chase_alt and four stings;
// files: audio/music/, src/audio/musicList.js; engine: src/audio/music.js; system: src/systems/music.js).
export const music = {
  volume: 70,            // % at first run (settings «Гучність музики»); 70 % = the files' gain as they are listed
  step: 10,              // % per − / +
  // the mood follows the guards (systems/music.js): chase / hunt / the escape = chase, a guard's doubt = tension
  tensionHold: 2.5,      // s the tension stays after the last doubt
  chaseHold: 4,          // s with no guard chasing before the chase music gives way («lost» sting, then sneak)
  alertLead: 0.45,       // s from the «alert» sting's hit to the chase loop's first beat
  sneakFade: 0.3,        // s: sneak and tension go under the alert sting
  chaseFade: 1,          // s: the chase fades before sneak comes back
  endFade: 0.5,          // s: at the round's end, before the «caught» / «win» sting
  duck: -8,              // dB under a voiced line (a guard's bark, Zoya's hint)
  duckIn: 0.12, duckOut: 0.6,   // s
  // the microphone rule: through a speaker the music, as the microphone hears it, stays underFloor dB under your quiet
  // room (it then lifts the live noise floor by under 1 dB and leaves the whisper boundary as it is); when that would
  // take more than maxCut dB off the music, it is off for the round (systems/music.js, tests/music.test.mjs)
  underFloor: 7,
  maxCut: 20,
};
