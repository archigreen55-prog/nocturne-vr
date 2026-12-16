// Signals for the scream-echo tests (plan 2026-12-13 scream-echo §5): a voice-like scream, the game's
// real bus (its recorded sounds, decoded by ffmpeg), and what a phone's microphone makes of the two —
// the bus delayed, through a room, softly clipped by the speaker, plus the microphone's own hiss.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from './harness.mjs';

export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }
// a shout-like voice: a glottal pulse train (F0 160-280 Hz) through three formants, silent for the
// first 0.6 s and the last 0.5 s, peak 0.5
export function voice(rate, secs, seed = 1) {
  const r = rng(seed), n = Math.round(rate * secs), x = new Float32Array(n);
  let ph = 0;
  // formants
  const F = [[700, 80], [1200, 90], [2600, 120]].map(([f, bw]) => { const R = Math.exp(-Math.PI * bw / rate), th = 2 * Math.PI * f / rate; return { a1: 2 * R * Math.cos(th), a2: -R * R, y1: 0, y2: 0 }; });
  for (let i = 0; i < n; i++) {
    const t = i / rate, f0 = 220 + 60 * Math.sin(2 * Math.PI * 0.7 * t);
    ph += f0 / rate; let src = 0; if (ph >= 1) { ph -= 1; src = 1; }
    src += (r() - 0.5) * 0.05;
    let y = 0; for (const f of F) { const v = src + f.a1 * f.y1 + f.a2 * f.y2; f.y2 = f.y1; f.y1 = v; y += v; }
    const env = t < 0.6 || t > secs - 0.5 ? 0 : Math.min(1, (t - 0.6) * 8) * Math.min(1, (secs - 0.5 - t) * 8);
    x[i] = y * env;
  }
  let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); for (let i = 0; i < n; i++) x[i] *= 0.5 / p;
  return x;
}

const pcm = (file, rate) => {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', join(ROOT, file), '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 26 });
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
let hasFfmpeg = null;
export const ffmpegHere = () => { if (hasFfmpeg === null) { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); hasFfmpeg = true; } catch { hasFfmpeg = false; } } return hasFfmpeg; };

// The game's bus over `secs`: the guard's steps every 0.5 s, a tin can at 1.2 s and Petrovych's
// «alarm» line at 1.9 s — the game's own recorded files (synthetic bursts where ffmpeg is missing)
export function gameBus(rate, secs) {
  const n = Math.round(rate * secs), x = new Float32Array(n);
  const add = (s, at, g = 1) => { const o = Math.round(at * rate); for (let i = 0; i < s.length && o + i < n; i++) x[o + i] += s[i] * g; };
  if (ffmpegHere()) {
    const steps = [1, 2, 3, 4, 5, 6].map((k) => pcm(`audio/sfx/step-${k}.mp3`, rate));
    for (let t = 0.1, k = 0; t < secs; t += 0.5, k++) add(steps[k % 6], t, 0.8);
    add(pcm('audio/sfx/can-2.mp3', rate), 1.2);
    add(pcm('audio/voice/uk/petrovych-alarm-1.mp3', rate), 1.9);
  } else {
    const r = rng(3);
    for (let i = 0; i < n; i++) { const t = i / rate; x[i] = (t % 0.5 < 0.08 ? 0.3 : 0.01) * (r() - 0.5) + (t > 1.9 ? 0.1 * Math.sin(2 * Math.PI * 180 * t) * Math.sin(2 * Math.PI * 3 * t) : 0); }
  }
  return x;
}

// The microphone: voice + the bus as the room returns it. bus is `lead` samples longer than the clip
// (as the scream recorder cuts it), the echo is delayed `delayMs`, through a 150 ms room, `echoDb`
// relative to the voice's power, clipped by tanh when `soft`; hiss at -60 dBFS.
export function micOf({ rate, voiceSig, bus, lead, delayMs, echoDb, soft = false, seed = 9 }) {
  const L = voiceSig.length, d = Math.round(delayMs / 1000 * rate), r = rng(seed);
  const ir = [[0, 1]];
  for (let k = 41; k < 0.15 * rate; k += 41) ir.push([k, 0.35 * Math.exp(-k / (0.05 * rate)) * (r() - 0.5)]);
  const e = new Float32Array(L);
  for (let i = 0; i < L; i++) { let s = 0; for (const [k, h] of ir) { const j = lead + i - d - k; if (j >= 0 && j < bus.length) s += bus[j] * h; } e[i] = s; }
  const pw = (a) => a.reduce((s, v) => s + v * v, 0) / a.length;
  const g = Math.sqrt(pw(voiceSig) / Math.max(1e-12, pw(e)) * 10 ** (echoDb / 10));
  const echo = e.map((v) => (soft ? Math.tanh(v * g * 2.5) / 2.5 : v * g));
  const mic = new Float32Array(L);
  for (let i = 0; i < L; i++) mic[i] = voiceSig[i] + echo[i] + (r() - 0.5) * 2e-3 * 1.73;
  return { mic, echo };
}
