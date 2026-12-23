// The sounds of the trial night «Домовики» (?demo=domovyk): recordings only (audio/domovyk/, all CC0, their table is
// audio/domovyk/LICENSES.md), nothing is synthesised. Each domovyk and the snorer has a place of its own in the house.
import { Voice3D, existingAudioContext } from './audio.js';
import { sampleUrl } from './samples.js';

export const DIR = 'audio/domovyk/';
export const FILES = { tick: 3, tock: 2, drip: 4, creak: 3, snoreIn: 3, snoreOut: 3 };   // name: how many variants
export const fileList = () => Object.entries(FILES).flatMap(([n, k]) => Array.from({ length: k }, (_, i) => `${n}-${i + 1}.mp3`));

const bufs = new Map();
export const bandState = { loaded: 0, failed: [], played: {} };
let loading = null;
export function loadBand() {
  if (loading) return loading;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, dec = OAC ? new OAC(1, 1, 44100) : null;
  const one = async (f, tries = 3) => {
    try {
      const r = await fetch(sampleUrl(f, DIR));
      if (!r.ok) throw new Error(String(r.status));
      const data = await r.arrayBuffer();
      const b = await new Promise((ok, no) => { const p = dec.decodeAudioData(data, ok, no); if (p && p.then) p.then(ok, no); });
      bufs.set(f.replace('.mp3', ''), b); bandState.loaded++;
    } catch (e) {
      if (tries > 1) { await new Promise((r) => setTimeout(r, 500)); return one(f, tries - 1); }
      bandState.failed.push(`${f}: ${e && e.message || e}`);
    }
  };
  return (loading = Promise.all(fileList().map((f) => one(f))).then(() => bandState));
}

export class BandVoice {
  constructor(gain) { this.gain = gain; this.v = null; this.pos = [0, 0, 0]; this.occ = false; }
  // the context exists only after the first tap
  get voice() {
    if (!this.v && existingAudioContext()) {
      this.v = new Voice3D(this.gain); this.v.occK = 0.55; this.v.occLp = 2600;   // behind a wall it must still lead the way
      if (this.v.panner) { this.v.panner.refDistance = 2; this.v.panner.rolloffFactor = 0.9; }
      this.v.setPos(...this.pos);
    }
    return this.v;
  }
  place(x, y, z, occluded) { this.pos = [x, y, z]; const v = this.voice; if (v) { v.setPos(x, y, z); if (occluded !== undefined) v.setOccluded(occluded); } }
  // k: loudness; rate: pitch; delay: s from now
  play(name, { k = 1, rate = 1, delay = 0, low = 0 } = {}) {
    const n = FILES[name], b = bufs.get(`${name}-${1 + Math.floor(Math.random() * n)}`), v = this.voice;
    if (!b || !v || !v.ok) return 0;
    const ctx = existingAudioContext(), s = ctx.createBufferSource(), g = ctx.createGain(), at = ctx.currentTime + delay;
    s.buffer = b; s.playbackRate.value = rate; g.gain.value = k;
    let out = s.connect(g);
    if (low) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = low; out = g.connect(f); }
    out.connect(v.input); s.start(at);
    bandState.played[name] = (bandState.played[name] || 0) + 1;
    return b.duration / rate;
  }
}

// what one domovyk plays on its beat n; covered: from under the hat
export function playBeat(id, voice, n, { covered = false, delay = 0 } = {}) {
  const o = { delay, low: covered ? 1500 : 0 }, c = covered ? 0.45 : 1;
  if (id === 'clock') return voice.play(n % 2 ? 'tock' : 'tick', { ...o, k: 1 * c, rate: n % 2 ? 0.86 : 1.06 });
  if (id === 'drop') return voice.play('drip', { ...o, k: 0.95 * c, rate: [1, 1.19, 0.89, 1.34][((n % 4) + 4) % 4] });
  return voice.play('creak', { ...o, k: 0.8 * c, rate: [0.94, 0.8, 1.05][((n % 3) + 3) % 3] });
}
// a missed one squeals: its own sound, high
export const playSqueal = (id, voice) => voice.play({ clock: 'tick', drop: 'drip', ward: 'creak' }[id], { k: 1, rate: 2.1 });
export const playHappy = (id, voice) => [0, 0.11, 0.22].forEach((d, i) => voice.play({ clock: 'tick', drop: 'drip', ward: 'creak' }[id], { k: 0.8, rate: 1.2 + i * 0.3, delay: d }));
