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
  // the microphone rule (systems/music.js musicRule): through a speaker, the music as the microphone hears it (bus +
  // the leak) is aimed underFloor dB under the player's quiet room, so it leaves the live noise floor and the whisper
  // boundary alone. It only makes the music quieter, never lower on its bus than minBus, and NEVER switches it off (owner
  // 19.12: only the player switches the music off). Above that floor the microphone protects itself as it does from the
  // guards' voices: the music is on the shared bus, so while it plays the whisper / shout boundaries sit above it in
  // the microphone and the live noise floor does not learn from it (audio/mic.js gameInMic).
  underFloor: 7,
  floorMin: -70,         // dBFS: a quieter room counts as this (a phone's noise suppression reads -80…-90 dB)
  minBus: -36,           // dBFS on the music bus (its loudest file): the music stays audible
};
