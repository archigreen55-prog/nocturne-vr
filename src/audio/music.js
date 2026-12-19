// The music engine (owner's choice 2026-12-15; plan 2026-12-12 §3, brief 2026-12-14): three loops and four stings
// from audio/music/ (src/audio/musicList.js; built by tools/make-music.mjs), through their own bus (audio.js musicBus).
//
//   sneak    the base while nobody suspects you; tension plays WITH it, in step (6 bars against 24, same tempo), and
//            comes in or goes out at sneak's next bar line, over one bar — so it is never off the beat.
//   chase    after the «alert» sting (sneak and tension go under in sneakFade s); when the chase is over the chase
//            loop fades, the «lost» sting plays and sneak comes back from its first bar.
//   stings   «caught» and «win» at the round's end, after the loops fade.
// A loop's file carries MUSIC_ROLL s of its own end before it and of its own start after it, so loopStart / loopEnd sit
// inside real music: the join is sample-exact whatever delay an MP3 decoder adds at the file's start.
//
// Levels: user volume x the microphone rule (systems/music.js) on `out`; a voiced line ducks the lot by CFG.music.duck.
import { audioContext, musicBus, voiceTalking } from './audio.js';
import { musicBuffer } from './samples.js';
import { MUSIC, MUSIC_ROLL, musicLen } from './musicList.js';
import { CFG } from '../config/index.js';

const LOOPS = ['sneak', 'tension', 'chase'];
const dbs = new Map();
// a file's RMS level, dBFS (once per buffer): the microphone rule needs how loud the music is on the bus
export function musicFileDb(key) {
  if (dbs.has(key)) return dbs.get(key);
  const b = musicBuffer(key);
  if (!b) return -100;
  let s = 0, n = 0;
  for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i += 4) { s += d[i] * d[i]; n++; } }
  const db = 10 * Math.log10(s / Math.max(1, n) + 1e-12);
  dbs.set(key, db);
  return db;
}
// the loudest file (a loop or a sting) on the bus at k = 1 (the user's volume and the rule not counted), dBFS
export const musicPeakDb = () => Math.max(...Object.keys(MUSIC).map((k) => musicFileDb(k) + 20 * Math.log10(MUSIC[k].gain)));

export class Music {
  constructor() {
    this.base = 'none';       // none | sneak | chase
    this.tension = false;
    this.src = {};            // key -> the playing AudioBufferSourceNode
    this.g = {};              // key -> its gain
    this.t0 = 0;              // when sneak's first bar started (ctx time)
    this.k = 1;               // volume x rule, as last set
    this.log = [];            // [t, what] for the debug report and the tests
  }
  get ctx() { const c = audioContext(); return c && c.state === 'running' ? c : null; }
  nodes(c) {
    if (this.out) return true;
    const bus = musicBus();
    if (!bus) return false;
    this.out = c.createGain(); this.out.gain.value = this.k;
    this.duck = c.createGain();
    this.duck.connect(this.out).connect(bus);
    // what actually comes out (systems/music.js: «грає» only when it is heard; the tests)
    this.meter = c.createAnalyser(); this.meter.fftSize = 1024; this.meterBuf = new Float32Array(1024);
    this.out.connect(this.meter);
    for (const k of [...LOOPS, 'sting']) { this.g[k] = c.createGain(); this.g[k].gain.value = 0; this.g[k].connect(this.duck); }
    this.g.sting.gain.value = 1;
    return true;
  }
  note(what) { this.log.push([+(this.ctx ? this.ctx.currentTime : 0).toFixed(2), what]); if (this.log.length > 40) this.log.shift(); }
  ready() { return LOOPS.every((k) => musicBuffer(k)); }

  loop(c, key, when) {
    this.stop(key, when);
    const b = musicBuffer(key);
    if (!b) return;
    const s = c.createBufferSource();
    s.buffer = b; s.loop = true;
    s.loopStart = MUSIC_ROLL; s.loopEnd = MUSIC_ROLL + musicLen(MUSIC[key]);
    s.connect(this.g[key]);
    s.start(when, MUSIC_ROLL);
    this.src[key] = s;
  }
  stop(key, when) {
    const s = this.src[key];
    if (!s) return;
    try { s.stop(when); } catch { /* not started */ }
    s.onended = () => { try { s.disconnect(); } catch { /* gone */ } };
    this.src[key] = null;
  }
  ramp(key, to, at, dur) {
    const p = this.g[key].gain;
    p.cancelScheduledValues(at); p.setValueAtTime(p.value, at);
    if (dur > 0) p.linearRampToValueAtTime(to, at + dur); else p.setValueAtTime(to, at);
  }
  // seconds of sneak's bar, and the next bar line after `t`
  bar() { return 240 / MUSIC.sneak.bpm; }
  nextBar(t) { const b = this.bar(); return this.t0 + Math.ceil((t - this.t0) / b - 1e-6) * b; }

  sting(key) {
    const c = this.ctx, b = musicBuffer(key);
    if (!c || !b || !this.nodes(c)) return 0;
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; g.gain.value = MUSIC[key].gain;
    s.connect(g).connect(this.g.sting);
    s.onended = () => { try { g.disconnect(); } catch { /* gone */ } };
    s.start(c.currentTime);
    this.note(key);
    return b.duration;
  }

  startSneak(c, at, fadeIn) {
    this.t0 = at;
    this.loop(c, 'sneak', at); this.loop(c, 'tension', at);
    this.ramp('sneak', MUSIC.sneak.gain, at, fadeIn);
    this.ramp('tension', this.tension ? MUSIC.tension.gain : 0, at, fadeIn);
    this.base = 'sneak';
  }

  // mood: off | sneak | tension | chase; end: null | 'caught' | 'win' (the round is over: fade, then that sting)
  set(mood, end = null) {
    const c = this.ctx;
    if (!c || !this.nodes(c) || !this.ready()) return;
    const now = c.currentTime + 0.02, M = CFG.music;
    if (mood === 'off') {
      if (this.base !== 'none') {
        for (const k of LOOPS) { this.ramp(k, 0, now, M.endFade); this.stop(k, now + M.endFade + 0.05); }
        this.base = 'none'; this.tension = false;
        this.note('off');
      }
      if (end) this.sting(end);
      return;
    }
    if (mood === 'chase') {
      if (this.base === 'chase') return;
      if (this.base === 'sneak') {
        for (const k of ['sneak', 'tension']) { this.ramp(k, 0, now, M.sneakFade); this.stop(k, now + M.sneakFade + 0.05); }
        this.sting('alert');
      }
      const at = this.base === 'sneak' ? now + M.alertLead : now;
      this.loop(c, 'chase', at);
      this.ramp('chase', MUSIC.chase.gain, at, this.base === 'none' ? 0.6 : 0);
      this.base = 'chase'; this.tension = false;
      this.note('chase');
      return;
    }
    // sneak or tension
    const tension = mood === 'tension';
    if (this.base === 'chase') {
      this.ramp('chase', 0, now, M.chaseFade); this.stop('chase', now + M.chaseFade + 0.05);
      this.sting('lost');
      this.tension = tension;
      this.startSneak(c, now + M.chaseFade * 0.6, 0.8);
      this.note('sneak (after the chase)');
      return;
    }
    if (this.base === 'none') {
      this.tension = tension;
      this.startSneak(c, now, 1.2);
      this.note(tension ? 'tension' : 'sneak');
      return;
    }
    if (tension !== this.tension) {
      this.tension = tension;
      const at = this.nextBar(now);
      this.ramp('tension', tension ? MUSIC.tension.gain : 0, at, this.bar());
      this.tensionAt = at;   // a bar line of sneak (the tests check it)
      this.note(tension ? 'tension' : 'sneak');
    }
  }

  // every frame: the level (volume x rule) and the ducking under a voiced line
  level(k) {
    const c = this.ctx;
    if (!c || !this.out) { this.k = k; return; }
    const t = c.currentTime, M = CFG.music;
    if (Math.abs(k - this.k) > 1e-4) { this.out.gain.setTargetAtTime(k, t, 0.15); this.k = k; }
    const talk = voiceTalking();
    if (talk !== this.ducked) {
      this.ducked = talk;
      this.duck.gain.setTargetAtTime(talk ? 10 ** (M.duck / 20) : 1, t, (talk ? M.duckIn : M.duckOut) / 3);
    }
  }
  // the music's output now, dBFS (-120: no nodes yet / silent)
  outDb() {
    if (!this.meter) return -120;
    this.meter.getFloatTimeDomainData(this.meterBuf);
    let s = 0; for (const x of this.meterBuf) s += x * x;
    return Math.max(-120, 10 * Math.log10(s / this.meterBuf.length + 1e-12));
  }
  // the loop's position in its own bars (the tests: in step)
  state() {
    const c = audioContext();
    return { base: this.base, tension: this.tension, tensionAt: this.tensionAt, bar: this.bar(), k: +this.k.toFixed(3), ducked: !!this.ducked, duckDb: this.duck ? +(20 * Math.log10(Math.max(1e-6, this.duck.gain.value))).toFixed(1) : 0, t0: this.t0, now: c ? c.currentTime : 0, log: this.log.slice(-12) };
  }
}
