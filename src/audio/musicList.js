// The music (owner's pick 2026-12-16): three loops and four stings in audio/music/, made by tools/make-music.mjs from
// the ElevenLabs Music takes (audio/music/LICENSES.md). The files are levelled alike (-16 LUFS loops, -14 stings);
// `gain` sets each one's level on the music bus (systems/music.js), under the volume the player chose.
//   sneak    the round's quiet loop (100 BPM, 24 bars)
//   tension  a layer over it while a guard is suspicious (100 BPM, 6 bars: in step with sneak's bars)
//   chase    instead of both while a guard chases (110 BPM, 16 bars)
//   alert / caught / lost / win  the stings
export const MUSIC_DIR = 'audio/music/';
export const MUSIC = {
  sneak: { file: 'sneak.mp3', loop: true, bpm: 99.99, bars: 24, gain: 0.2 },
  tension: { file: 'tension.mp3', loop: true, bpm: 99.99, bars: 6, gain: 0.22 },
  chase: { file: 'chase.mp3', loop: true, bpm: 109.98, bars: 16, gain: 0.25 },
  alert: { file: 'alert.mp3', gain: 0.25 },
  caught: { file: 'caught.mp3', gain: 0.25 },
  lost: { file: 'lost.mp3', gain: 0.2 },
  win: { file: 'win.mp3', gain: 0.25 },
};
export const musicFiles = () => Object.values(MUSIC).map((m) => m.file);
// a loop's length in s: whole bars at its tempo; the file holds MUSIC_ROLL s of the loop's own end before it and of
// its own start after it (tools/make-music.mjs), and the game loops [MUSIC_ROLL, MUSIC_ROLL + len]
export const MUSIC_ROLL = 0.25;
export const musicLen = (m) => (m.bars * 240) / m.bpm;
