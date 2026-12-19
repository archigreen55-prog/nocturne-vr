// The music (owner 2026-12-15): which mood plays, the settings' row «Музика: 70%» (− / +; below 10 % = «вимк»), the
// microphone rule.
//
// Mood, from the guards of this page (with friends each player hears its own copy of them):
//   chase    a guard is chasing a thief, or the house is in full alarm (the escape)    — held CFG.music.chaseHold s
//   tension  a guard doubts: «Гм?», turning to look, coming to check, searching          — held CFG.music.tensionHold s
//   sneak    otherwise, from the moment the round is ready at the van
//   off      menu, pause, the result (then «caught» or «win»), «Музика: вимк»
//
// The microphone rule (the owner's condition for every new sound): with the microphone on and the game's sound able to
// reach it (audio/placeSfx.js micRisk = 'speaker'), the music as the microphone hears it (bus level + the measured bleed)
// is kept CFG.music.underFloor dB under the player's quiet room. Then it lifts the live noise floor by under 1 dB and
// leaves the whisper / voice boundaries where they were (tests/music.test.mjs measures both). It only makes the music
// quieter, never silent (CFG.music.minBus / minBusMeasured); off only for a measured leak over CFG.music.offBleed. The
// settings' row says under it whether the music plays now and, if not, why. Headphones or no microphone: as set.
import { G } from './state.js';
import { CFG } from '../config/index.js';
import { S } from '../i18n/index.js';
import { loadSetting, saveSetting } from '../settings.js';
import { bindPress } from '../ui/press.js';
import { Music, musicPeakDb } from '../audio/music.js';
import { loadSamples, musicBuffer, sampleState } from '../audio/samples.js';
import { existingAudioContext } from '../audio/audio.js';
import { MUSIC } from '../audio/musicList.js';
import { micRisk } from '../audio/placeSfx.js';

const TENSE = new Set(['react', 'glance', 'investigate', 'look', 'hunt']);
const engine = new Music();
const st = { status: 'roundOnly', statusT: 0, on: true, vol: 70, mood: 'off', chaseT: -99, tenseT: -99, t: 0, phase: '', rule: { risk: 'none', cutDb: 0, off: false, k: 1 } };

// the volume's gain: 70 % = the files as listed (0 dB), 100 % = +6 dB, 10 % = -34 dB
export const volK = (p) => (p / CFG.music.volume) ** 2;

// the microphone rule now -> { risk, cutDb, off, k, measured }. The cap is a level on the music bus: the quiet room
// (floorMin at the lowest) minus underFloor minus the leak, but never under minBus (guessed) / minBusMeasured (measured):
// the rule makes the music quieter, it does not silence it. Off only for a measured leak over offBleed. Headphones or
// no microphone: as set.
export function musicRule(mic, vol = st.vol) {
  const risk = micRisk(mic);
  if (risk !== 'speaker') return { risk, cutDb: 0, off: false, k: 1 };
  const M = CFG.music, measured = !!(mic.bleedMeasured && !mic.deviceChanged);
  const bleed = Number.isFinite(mic.bleedDb) ? mic.bleedDb : CFG.mic.bleedDefault;
  const floor = Math.max(M.floorMin, Math.min(mic.own.floor, mic.nf ? mic.nf.db : mic.own.floor));
  const bus = musicPeakDb() + 20 * Math.log10(Math.max(1e-4, volK(vol)));
  const off = measured && bleed > M.offBleed;
  const cap = Math.max(floor - M.underFloor - bleed, Math.min(measured ? M.minBusMeasured : M.minBus, bus));
  const cutDb = Math.max(0, bus - cap);
  return { risk, measured, cutDb: +cutDb.toFixed(1), off, k: off ? 0 : 10 ** (-cutDb / 20), bleed: +bleed.toFixed(1), floor: +floor.toFixed(1), bus: +bus.toFixed(1), cap: +cap.toFixed(1) };
}

// Is the music playing now, and if not, why (the settings' row says it, the debug report has it): one of
// playing | quieter | userOff | mic | loading | failed | noAudio | roundOnly | starting | silent
let quietSince = 0;
function statusNow() {
  if (!st.on) return 'userOff';
  if (st.rule.off) return 'mic';
  const keys = Object.keys(MUSIC);
  if (!keys.every((k) => musicBuffer(k))) return sampleState.failed.some((f) => keys.some((k) => f.startsWith(MUSIC[k].file))) ? 'failed' : 'loading';
  const c = existingAudioContext();
  if (!c || c.state !== 'running') return 'noAudio';
  const r = G.round;
  if (!r || G.active === false || !['ready', 'heist', 'escape'].includes(r.phase)) return 'roundOnly';
  if (engine.base === 'none') return 'starting';
  // the bus itself: playing means sound comes out (not only that a loop was started)
  if (engine.outDb() < -90) { if (!quietSince) quietSince = st.t; if (st.t - quietSince > 2) return 'silent'; } else quietSince = 0;
  return st.rule.cutDb >= 1 ? 'quieter' : 'playing';
}

function moodNow() {
  const r = G.round;
  if (!st.on || !r || G.active === false || r.phase === 'result' || st.rule.off) return 'off';
  const t = st.t;
  if (r.phase === 'escape' || (G.guards || []).some((g) => g.state === 'chase')) st.chaseT = t;
  if ((G.guards || []).some((g) => TENSE.has(g.state))) st.tenseT = t;
  if (t - st.chaseT < CFG.music.chaseHold) return 'chase';
  if (t - st.tenseT < CFG.music.tensionHold) return 'tension';
  return 'sneak';
}
// the round's end: «caught» (caught, too late), «win» (out with money), nothing (out with nothing)
export function endSting(r) {
  const x = r && r.result;
  if (!x) return null;
  if (x.kind === 'caught' || x.kind === 'late') return 'caught';
  return x.sum > 0 ? 'win' : null;
}

function refreshUi() {
  if (typeof document === 'undefined') return;
  const val = document.getElementById('musicval');
  if (val) val.textContent = st.on ? S.music.value(st.vol) : S.music.off;
  // whether it plays now, and if not, why (owner 18.12: to see it on the phone)
  const why = document.getElementById('musicwhy');
  if (why) why.textContent = S.music.status[st.status] || '';
  const row = document.getElementById('soundrow');
  if (row) row.classList.toggle('why', !!(why && why.textContent));
  const dn = document.getElementById('musicdn'), up = document.getElementById('musicup');
  if (dn) dn.disabled = !st.on;
  if (up) up.disabled = st.on && st.vol >= 100;
}

export const music = {
  id: 'music',
  init() {
    st.on = loadSetting('music', 'on') !== 'off';
    st.vol = Math.max(CFG.music.step, Math.min(100, Math.round(+loadSetting('musicVol', CFG.music.volume) / CFG.music.step) * CFG.music.step || CFG.music.volume));
    G.music = {
      engine,
      get on() { return st.on; },
      get vol() { return st.vol; },
      setOn: (on) => music.setOn(on),
      step: (d) => music.step(d),
      state: () => ({ status: st.status, on: st.on, vol: st.vol, mood: st.mood, rule: st.rule, outDb: +engine.outDb().toFixed(1), ...engine.state() }),
    };
    if (typeof document === 'undefined') return;
    const dn = document.getElementById('musicdn'), up = document.getElementById('musicup');
    if (dn) bindPress(dn, () => music.step(-1));
    if (up) bindPress(up, () => music.step(1));
    refreshUi();
  },
  setOn(on) {
    st.on = !!on; saveSetting('music', st.on ? 'on' : 'off');
    refreshUi();
    if (!st.on) { engine.set('off'); st.mood = 'off'; return; }
    // turned on: its files are fetched now (not before: off = not a byte); the start buttons wait for them, as at boot
    if (typeof document === 'undefined') { loadSamples(); return; }
    const btns = ['start', 'vrbutton'].map((id) => document.getElementById(id)).filter((b) => b && !b.disabled);
    const start = document.getElementById('start'), was = start && start.textContent;
    for (const b of btns) b.disabled = true;
    if (start && btns.includes(start)) start.textContent = S.boot.loading;
    loadSamples().then(() => { for (const b of btns) b.disabled = false; if (start && btns.includes(start)) start.textContent = was; });
  },
  // − / +: 10 % a press; − at the lowest step = «вимк» (off: nothing fetched, nothing plays), + from «вимк» = on again at
  // the volume it had. One row, like «Яскравість»: the settings fill exactly 12 rows on a landscape phone (no scrolling),
  // and a slider is not used in this game's menus (a finger on it would also swipe the page).
  step(d) {
    if (!st.on) { if (d > 0) music.setOn(true); return; }
    if (d < 0 && st.vol <= CFG.music.step) { music.setOn(false); return; }
    st.vol = Math.max(CFG.music.step, Math.min(100, st.vol + d * CFG.music.step));
    saveSetting('musicVol', st.vol);
    refreshUi();
  },
  frame() {
    // the holds are real seconds, like the music itself (a frame's dt is capped: on a slow device game time runs slow)
    st.t = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const r = G.round, ph = r ? r.phase : '';
    if (ph !== st.phase) {
      if (ph === 'ready') st.rule = { ...st.rule, off: false };   // a new round: the rule is asked again
      if (ph === 'result' && st.mood !== 'off') { engine.set('off', endSting(r)); st.mood = 'off'; }
      st.phase = ph;
    }
    // the rule, while the round is on (a round it switched off stays off till the next one)
    if (ph && ph !== 'result') {
      const was = st.rule, off = was.off;
      st.rule = musicRule(G.mic); if (off) { st.rule.off = true; st.rule.k = 0; }
    }
    const mood = moodNow();
    if (mood !== st.mood) { engine.set(mood); if (engine.base !== 'none' || mood === 'off') st.mood = mood; }
    engine.level(st.rule.off ? 0 : volK(st.vol) * st.rule.k);
    if (st.t - st.statusT > 0.25) { st.statusT = st.t; const s = statusNow(); if (s !== st.status) { st.status = s; refreshUi(); } }
  },
};
