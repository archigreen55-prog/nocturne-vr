// One shared AudioContext (microphone analysis, scream replay, the game's sounds). Browsers only
// let it run after a user gesture, so unlock() is called from clicks and from Enter VR.
// The guard's step, a thing on the floor, the grab and the coins are recordings (audio/sfx/, loaded at boot by
// ./samples.js, plan 2026-12-10-real-sounds), so are the voiced lines (audio/voice/, playVoiceLine); the rest is still
// synthesised here, until its recording lands.
// Positional sounds go through an HRTF panner; behind walls or closed doors they are muffled (low-pass + quieter).
import { playSample, voiceBuffer, sampleState } from './samples.js';
import { VOICES, voiceFile } from './voiceList.js';
import { voiceLang } from './voiceLang.js';
import { CFG } from '../config/index.js';

let ctx = null;
let master = null;
let noiseBuf = null;

export function audioContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    ctx.addEventListener('statechange', () => {
      if (ours && ctx.state === 'suspended') { ours = false; return; }   // our own suspend
      if (stateHook) stateHook(ctx.state);
    });
    master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return ctx;
}

// The music's own bus (src/audio/music.js) into the shared one: the microphone sees the music in gameBusDb like any
// other sound of the game, and the scream's echo filter has it in its reference (audio/scream.js tapBus).
let musicNode = null;
export function musicBus() {
  if (!audioContext()) return null;
  if (!musicNode) { musicNode = ctx.createGain(); musicNode.connect(master); }
  return musicNode;
}

// the context if the game has started it (no new context: for the report)
export const existingAudioContext = () => ctx;

// Phone pause (plan-phone-mode §1.9): the game silences the whole mix while paused and wakes it on
// "Продовжити". If the system takes the audio away (a call: 'interrupted' on iPhone, 'suspended' on
// Android) the hook hears about it; our own suspend is not reported.
let stateHook = null, ours = false;
export function setAudioStateHook(fn) { stateHook = fn; }
export function suspendAudio() {
  if (!ctx || ctx.state !== 'running') return;
  ours = true;
  ctx.suspend().catch(() => { ours = false; });
}

// ---------- the game's own sound, measured (plan-phone-mode §2.3, decision §9 p. 10) ----------
// An analyser on the shared bus (everything the game plays goes through `master`; the scream replay
// and the microphone's silent taps do not). The microphone compares what it hears with this level:
// while the game is loud, its own sounds coming out of the phone speaker are not taken for your voice.
let busAn = null, busBuf = null;
export function gameBusDb() {
  if (!ctx || !master) return -100;
  if (!busAn) {
    busAn = ctx.createAnalyser();
    busAn.fftSize = 1024;
    busAn.smoothingTimeConstant = 0;
    busBuf = new Float32Array(busAn.fftSize);
    master.connect(busAn);   // a tap: the analyser has no output
  }
  if (ctx.state !== 'running') return -100;
  busAn.getFloatTimeDomainData(busBuf);
  let s = 0;
  for (let i = 0; i < busBuf.length; i++) s += busBuf[i] * busBuf[i];
  return Math.max(-100, 10 * Math.log10(s / busBuf.length + 1e-12));
}

// Calibration step "Звуки гри": ~3 s of typical loud game sounds at the game's own volume (steps,
// a door creak, the guard's voice («Миші не кричать!»), heartbeat, a siren burst), so the microphone can measure how
// much of the game it hears. Returns the length in s.
export function playSampleSounds() {
  if (!ready()) return 0;
  const v = new Voice3D(1, false), t = ctx.currentTime;
  for (let i = 0; i < 4; i++) setTimeout(() => playStep(v, 1.6), i * 380);
  oneShot(null, false, 2.5, 1, (dst, t0) => {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t0 + 1.5); o.frequency.linearRampToValueAtTime(150, t0 + 2.1);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 3;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t0 + 1.5); g.gain.linearRampToValueAtTime(0.25, t0 + 1.6); g.gain.linearRampToValueAtTime(0, t0 + 2.1);
    o.connect(bp).connect(g).connect(dst); o.start(t0 + 1.5); o.stop(t0 + 2.2);
  });
  // the guard's voice: a voiced line (PR 2, plan §В.5: speech may leak into the microphone more than steps do), at the
  // level the game plays it; the old «Гей!» only if the voices are not loaded
  // (the house's own guard: this page loads only its guards' voices, audio/samples.js setVoiceSpeakers)
  const who = ['petrovych', 'valera', 'zhora'].find((w) => VOICES[w] && voiceBuffer(voiceFile(voiceLang(), w, 'alarm', 1))) || 'petrovych';
  setTimeout(() => { if (!playVoiceLine(v, voiceFile(voiceLang(), who, 'alarm', 1), VOICES[who].gain)) playGrunt(v, 'alarm'); }, 1100);
  setTimeout(() => playHeartbeat(), 2200);
  oneShot(null, false, 3.2, 1, (dst) => {
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(620, t + 2.2); o.frequency.linearRampToValueAtTime(900, t + 3);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t + 2.2); g.gain.linearRampToValueAtTime(0.06, t + 2.4); g.gain.linearRampToValueAtTime(0, t + 3.1);
    o.connect(g).connect(dst); o.start(t + 2.2); o.stop(t + 3.2);
  });
  setTimeout(() => v.dispose(), 4000);
  return 3.2;
}

// ---------- iPhone audio session (Safari 16.4+: navigator.audioSession; plan §10.1) ----------
// 'playback' while only the game sounds (the side "silent" switch does not mute it), 'play-and-record'
// once the microphone is on. Older iOS: a silent looping <audio> element started from a tap does
// the same job for the silent switch. Both are no-ops elsewhere.
const IOS = /\b(iPhone|iPod|iPad)\b/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const session = { api: !!navigator.audioSession, type: navigator.audioSession ? navigator.audioSession.type : null, silentLoop: false, changes: 0 };
export function setAudioSession(type) {
  if (!navigator.audioSession) return;
  try { if (navigator.audioSession.type !== type) { navigator.audioSession.type = type; session.changes++; } } catch { /* not allowed */ }
  session.type = navigator.audioSession.type;
}
let silentEl = null;
function silentLoop() {
  if (!IOS || navigator.audioSession || silentEl) return;
  // 0.1 s of silence, 8 kHz mono WAV
  const n = 800, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
  const w = (o, str) => { for (let i = 0; i < str.length; i++) b[o + i] = str.charCodeAt(i); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  let bin = ''; for (const x of b) bin += String.fromCharCode(x);
  silentEl = document.createElement('audio');
  silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.src = 'data:audio/wav;base64,' + btoa(bin);
  silentEl.play().then(() => { session.silentLoop = true; }, () => { silentEl = null; });
}
export const audioSessionState = () => ({ ...session, state: navigator.audioSession ? navigator.audioSession.state : undefined, ios: IOS });

export function unlockAudio() {
  if (IOS) { if (session.type !== 'play-and-record') setAudioSession('playback'); silentLoop(); }
  const c = audioContext();
  if (c && c.state !== 'running') c.resume().catch(() => {});
  return c;
}

const ready = () => ctx && ctx.state === 'running';

// Listener = the player's head (x, y, z) looking along yaw (three.js convention).
export function setListener(x, y, z, yaw) {
  if (!ready()) return;
  const L = ctx.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw), t = ctx.currentTime;
  if (L.positionX) {
    L.positionX.setValueAtTime(x, t); L.positionY.setValueAtTime(y, t); L.positionZ.setValueAtTime(z, t);
    L.forwardX.setValueAtTime(fx, t); L.forwardY.setValueAtTime(0, t); L.forwardZ.setValueAtTime(fz, t);
    L.upX.setValueAtTime(0, t); L.upY.setValueAtTime(1, t); L.upZ.setValueAtTime(0, t);
  } else {
    L.setPosition(x, y, z); L.setOrientation(fx, 0, fz, 0, 1, 0);
  }
}

// 'HRTF' (3D through headphones) or 'equalpower' (cheaper: the phone's low quality preset)
let panning = 'HRTF';
export function setPanning(model) { panning = model === 'equalpower' ? 'equalpower' : 'HRTF'; }

// A sound source in the world: input -> muffle (low-pass) -> gain -> HRTF panner -> out.
export class Voice3D {
  constructor(gain = 1, positional = true) {
    this.ok = !!audioContext();
    if (!this.ok) return;
    this.input = ctx.createGain();
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass'; this.lp.frequency.value = 20000;
    this.out = ctx.createGain();
    this.out.gain.value = gain;
    this.base = gain;
    this.input.connect(this.lp).connect(this.out);
    this.panner = null;
    if (positional) {
      this.panner = ctx.createPanner();
      this.panner.panningModel = panning;
      this.panner.distanceModel = 'inverse';
      this.panner.refDistance = 1.2;
      this.panner.rolloffFactor = 1.3;
      this.panner.maxDistance = 40;
      this.out.connect(this.panner).connect(master);
    } else this.out.connect(master);
    this.occluded = false;
  }
  setPos(x, y, z) {
    if (!this.ok || !this.panner) return;
    if (this.sib) this.sib.setPos(x, y, z);
    const p = this.panner, t = ctx.currentTime;
    if (p.positionX) { p.positionX.setValueAtTime(x, t); p.positionY.setValueAtTime(y, t); p.positionZ.setValueAtTime(z, t); }
    else p.setPosition(x, y, z);
  }
  // behind a wall: muffled and quieter (plan §7: low-pass + -12 dB)
  setOccluded(occ) {
    if (!this.ok) return;
    if (this.sib) this.sib.setOccluded(occ);
    if (occ === this.occluded) return;
    this.occluded = occ;
    const t = ctx.currentTime, k = this.occK || 0.25;
    this.lp.frequency.setTargetAtTime(occ ? this.occLp || 650 : 20000, t, 0.05);
    this.out.gain.setTargetAtTime(occ ? this.base * k : this.base, t, 0.05);
  }
  // The guard's speech (PR 2 fix, 14.12): a line goes from the same place as the steps, but a voice must stay audible
  // wherever its subtitle shows — on a phone speaker too, which plays almost nothing under ~600 Hz. The steps' path
  // (behind a wall: -12 dB and nothing over 650 Hz; far: the inverse fall-off) left a line 25–30 dB under the step-near
  // level, i.e. silent on a phone. This sibling follows the voice's place and walls with a gentler rule
  // (CFG.barks.speech): never louder than the voice right next to you (what tests/barks-mic.test.mjs checks with the
  // microphone), at most ~16 dB under it anywhere.
  speech() {
    if (!this.ok || !this.panner) return this;
    if (!this.sib) {
      const S = CFG.barks.speech;
      this.sib = new Voice3D(this.base, true);
      const p = this.sib.panner;
      p.distanceModel = 'linear'; p.refDistance = S.ref; p.maxDistance = S.max; p.rolloffFactor = S.rolloff;
      this.sib.occLp = S.occLp; this.sib.occK = S.occK;
      const q = this.panner;
      if (q.positionX) this.sib.setPos(q.positionX.value, q.positionY.value, q.positionZ.value);
      this.sib.setOccluded(this.occluded);
    }
    return this.sib;
  }
  dispose() { if (this.ok) { this.out.disconnect(); if (this.sib) this.sib.dispose(); } }
}

// One-shot positional sound: creates a temporary voice, calls build(voice.input, t), frees it later.
function oneShot(pos, occluded, seconds, gain, build) {
  if (!ready()) return;
  const v = new Voice3D(gain, !!pos);
  if (pos) v.setPos(pos.x, pos.y, pos.z);
  v.setOccluded(!!occluded);
  build(v.input, ctx.currentTime);
  setTimeout(() => v.dispose(), (seconds + 0.5) * 1000);
}
function noise(dst, t, dur, type, freq, q, gain, attack = 0.003) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  src.connect(f).connect(g).connect(dst);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.05);
}
function tone(dst, t, type, f0, f1, dur, gain, attack = 0.005) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  o.connect(g).connect(dst);
  o.start(t); o.stop(t + dur + 0.05);
}

// Door hinge creak, continuous: a wobbling low saw through a band-pass whose loudness and pitch
// follow the swing speed (set() every frame; silent at 0). One per moving door, positional.
export class CreakVoice {
  constructor() {
    this.v = new Voice3D(1);
    this.ok = this.v.ok && !!ctx;
    if (!this.ok) return;
    this.o = ctx.createOscillator();
    this.o.type = 'sawtooth';
    this.o.frequency.value = 90;
    this.lfo = ctx.createOscillator();
    this.lfo.frequency.value = 17;
    const lg = ctx.createGain();
    lg.gain.value = 22;
    this.lfo.connect(lg).connect(this.o.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 3;
    this.g = ctx.createGain();
    this.g.gain.value = 0;
    this.o.connect(bp).connect(this.g).connect(this.v.input);
    this.o.start(); this.lfo.start();
    this.idle = 0;
  }
  // loud 0..1; returns false once it has been silent long enough to be dropped
  set(loud, pos, occluded, dt) {
    if (!this.ok || !ready()) return true;
    const t = ctx.currentTime;
    this.v.setPos(pos.x, pos.y, pos.z);
    this.v.setOccluded(occluded);
    this.g.gain.setTargetAtTime(loud > 0 ? 0.03 + 0.22 * loud : 0, t, 0.03);
    this.o.frequency.setTargetAtTime(80 + 80 * loud, t, 0.05);
    this.idle = loud > 0 ? 0 : this.idle + dt;
    return this.idle < 1.5;
  }
  stop() {
    if (!this.ok) return;
    try { this.o.stop(); this.lfo.stop(); } catch { /* already stopped */ }
    this.v.dispose();
  }
}

// Soft thud for a locked door.
export function playKnock(pos) {
  oneShot(pos, false, 0.4, 1, (dst, t) => {
    for (const dt of [0, 0.14]) tone(dst, t + dt, 'sine', 120, 55, 0.15, 0.3);
  });
}

// Something hits the floor (a recording). strength 0..1.5 scales it; heavy: a heavy thing.
export function playThud(pos, occluded, strength, heavy) {
  oneShot(pos, occluded, 1, 1, (dst) => playSample(ctx, dst, heavy ? 'thudHeavy' : 'thud', { gain: Math.min(1.5, strength) }));
}

// Breaking glass: bright noise burst + ringing shards.
export function playGlass(pos, occluded) {
  oneShot(pos, occluded, 1.2, 1, (dst, t) => {
    noise(dst, t, 0.35, 'highpass', 2500, 0.8, 0.5);
    noise(dst, t, 0.12, 'bandpass', 900, 1, 0.3);
    for (let i = 0; i < 7; i++) {
      const f = 2200 + Math.random() * 3800, d = t + Math.random() * 0.25;
      tone(dst, d, 'sine', f, f * 0.98, 0.3 + Math.random() * 0.5, 0.06);
    }
  });
}

// Patrol footstep, a boot on wood (a recording; through its voice so it is positional and muffled behind walls).
export function playStep(voice, loud = 1) {
  if (!ready() || !voice.ok) return;
  playSample(ctx, voice.input, 'step', { gain: loud });
}

// A voiced line (PR 2; systems/voices.js decides which): the file `file` (voiceList.js voiceFile) through `voice` (the
// guard's own Voice3D: from its place, muffled behind a wall, like its steps), or with voice = null «in the earpiece»
// (Zoya): not positional, band-passed like a radio. Returns { dur, stop(fade s) } or null (not loaded / no sound yet).
// a voiced line is being said (and a short tail): the microphone keeps a wider margin over the game for it
// (audio/mic.js whisperEff: CFG.mic.maskVoiceLine), since a voice in the speaker is the sound most like yours
let voiceUntil = 0;
export const voiceTalking = () => !!ctx && ctx.currentTime < voiceUntil;
export function playVoiceLine(voice, file, gain, radio) {
  const b = voiceBuffer(file);
  if (!b || !ready() || (voice && !voice.ok)) {
    // a subtitle with no sound: counted for the debug report (why: no file / the audio not running)
    sampleState.voiceSilent++; sampleState.voiceSilentWhy = !b ? `no file ${file}` : !ready() ? `audio ${ctx ? ctx.state : 'none'}` : 'no voice';
    return null;
  }
  const t = ctx.currentTime, s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b; g.gain.value = gain;
  let tmp = null, dst;
  if (voice) {
    const sp = voice.speech();
    dst = sp.input;
    sampleState.lastVoiceAt = { occluded: !!sp.occluded, k: +(sp.occluded ? sp.base * (sp.occK || 0.25) : sp.base).toFixed(2) };
  } else {
    tmp = new Voice3D(1, false);
    const hp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = radio ? radio.low : 20;
    lp.type = 'lowpass'; lp.frequency.value = radio ? radio.high : 20000;
    hp.connect(lp).connect(tmp.input);
    dst = hp;
  }
  s.connect(g).connect(dst);
  s.onended = () => { try { g.disconnect(); } catch { /* gone */ } if (tmp) tmp.dispose(); };
  s.start(t);
  sampleState.voiced++; sampleState.lastVoice = file;
  voiceUntil = Math.max(voiceUntil, t + b.duration + CFG.mic.maskVoiceTail);
  return {
    dur: b.duration,
    stop(fade = 0.08) {
      const n = ctx.currentTime;
      voiceUntil = Math.min(voiceUntil, n + fade + CFG.mic.maskVoiceTail);
      try { g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0, n + fade); s.stop(n + fade + 0.02); } catch { /* ended */ }
    },
  };
}

// Patrol voice: "Hm?" when curious, "Hey!" when it spots you (a guard with no voice pack yet: voiceList.js).
export function playGrunt(voice, kind) {
  if (!ready() || !voice.ok) return;
  const t = ctx.currentTime;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = kind === 'alarm' ? 900 : 650; bp.Q.value = 2;
  bp.connect(voice.input);
  if (kind === 'alarm') { tone(bp, t, 'sawtooth', 190, 150, 0.45, 0.55, 0.02); tone(bp, t + 0.05, 'sawtooth', 285, 220, 0.4, 0.25, 0.02); }
  else { tone(bp, t, 'sawtooth', 105, 150, 0.35, 0.45, 0.03); }
}

// Lurker telegraph: scratching and a low growl from the wardrobe, `dur` s.
export function playScratch(voice, dur) {
  if (!ready() || !voice.ok) return;
  const t = ctx.currentTime;
  for (let i = 0; i < Math.floor(dur * 7); i++) noise(voice.input, t + i / 7 + Math.random() * 0.05, 0.08, 'bandpass', 2200 + Math.random() * 1500, 2, 0.35);
  const o = ctx.createOscillator();
  o.type = 'sawtooth'; o.frequency.value = 52;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 7;
  const lg = ctx.createGain(); lg.gain.value = 9;
  lfo.connect(lg).connect(o.frequency);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur + 0.1);
  o.connect(lp).connect(g).connect(voice.input);
  o.start(t); lfo.start(t); o.stop(t + dur + 0.2); lfo.stop(t + dur + 0.2);
}

// Lurker lunge: a loud dissonant screech right in the face.
export function playStinger(gain = 1) {
  oneShot(null, false, 1.2, gain, (dst, t) => {
    for (const f of [220, 233, 311, 466, 622]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.35);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.9);
      o.connect(g).connect(dst); o.start(t); o.stop(t + 1);
    }
    noise(dst, t, 0.5, 'bandpass', 1800, 0.7, 0.45);
  });
}

// Grab / let go: a short rustle (non-positional, quiet). Loot delivered, a purchase: coins. Recordings.
export function playTick() { oneShot(null, false, 0.4, 1, (dst) => playSample(ctx, dst, 'grab')); }
export function playCash() { oneShot(null, false, 0.9, 1, (dst) => playSample(ctx, dst, 'cash')); }
// iPhone replacement for the "hidden" vibration: a soft low blip (non-positional, quiet)
export function playHiddenCue() { oneShot(null, false, 0.3, 1, (dst, t) => tone(dst, t, 'sine', 330, 260, 0.14, 0.07, 0.01)); }
export function playHeartbeat() {
  oneShot(null, false, 0.5, 1, (dst, t) => { tone(dst, t, 'sine', 60, 42, 0.12, 0.45); tone(dst, t + 0.2, 'sine', 55, 40, 0.14, 0.32); });
}

// Siren outside during full alarm (sweeping two-tone, muffled as if from the street).
export class Siren {
  constructor() { this.on = false; this.nodes = null; }
  set(on) {
    if (on === this.on || !ready()) return;
    this.on = on;
    const t = ctx.currentTime;
    if (on) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 720;
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.45;
      const lg = ctx.createGain(); lg.gain.value = 180;
      lfo.connect(lg).connect(o.frequency);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 1.5);
      o.connect(lp).connect(g).connect(master);
      o.start(t); lfo.start(t);
      this.nodes = { o, lfo, g };
    } else if (this.nodes) {
      const { o, lfo, g } = this.nodes;
      g.gain.setTargetAtTime(0, t, 0.2);
      o.stop(t + 1); lfo.stop(t + 1);
      this.nodes = null;
    }
  }
}

// ---------- the guard's habits ----------
// Kettle: a low hum, then a whistle (tell for the tea break). Positional; returns nothing.
export function playKettle(pos, occluded, dur, whistleAt, whistleFor) {
  oneShot(pos, occluded, dur + 1, 1, (dst, t) => {
    noise(dst, t, Math.min(dur, whistleAt + whistleFor), 'lowpass', 300, 0.7, 0.08, 1.5);   // water heating
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(1700, t + whistleAt);
    o.frequency.linearRampToValueAtTime(2300, t + whistleAt + 1.5);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 6;
    const lg = ctx.createGain(); lg.gain.value = 40;
    lfo.connect(lg).connect(o.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.setValueAtTime(0, t + whistleAt);
    g.gain.linearRampToValueAtTime(0.1, t + whistleAt + 1); g.gain.setValueAtTime(0.1, t + whistleAt + whistleFor - 0.5);
    g.gain.linearRampToValueAtTime(0, t + whistleAt + whistleFor);
    o.connect(g).connect(dst);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.5); lfo.stop(t + dur + 0.5);
  });
}
// Toilet flush: a falling rush of water.
export function playFlush(pos, occluded) {
  oneShot(pos, occluded, 3.5, 1, (dst, t) => {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(300, t + 3);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.2); g.gain.exponentialRampToValueAtTime(0.001, t + 3.2);
    src.connect(f).connect(g).connect(dst); src.start(t); src.stop(t + 3.4);
  });
}
// Phone ringing on the guard (two rings), through its voice.
export function playRing(voice) {
  if (!ready() || !voice.ok) return;
  const t = ctx.currentTime;
  for (const r of [0, 1.2]) for (let k = 0; k < 10; k++) {
    const s = t + r + k * 0.05;
    tone(voice.input, s, 'square', k % 2 ? 480 : 440, k % 2 ? 480 : 440, 0.045, 0.05);
  }
}
// Radio: squelch, a garbled call, squelch.
export function playRadio(voice) {
  if (!ready() || !voice.ok) return;
  const t = ctx.currentTime;
  noise(voice.input, t, 0.15, 'bandpass', 2500, 1, 0.3);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 4;
  bp.connect(voice.input);
  for (let k = 0; k < 8; k++) tone(bp, t + 0.2 + k * 0.12, 'square', 150 + Math.random() * 60, 140, 0.1, 0.12, 0.01);
  noise(voice.input, t + 1.3, 0.2, 'bandpass', 2500, 1, 0.3);
}
