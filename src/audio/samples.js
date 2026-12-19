// Recorded sounds (plan 2026-12-10-real-sounds). The files of ./sfxList.js are fetched and decoded once, as the page
// boots — with no audio context and no sound: they are decoded by an OfflineAudioContext, which a browser allows before
// the first tap. The start button is enabled only when they are in (ui/start.js), so a round never starts while its
// sounds are still on the way. They ship in the itch.io zip and the service worker's offline list, like the modules.
// There is no synthesised stand-in (the owner's decision, 2026-12-13): a file that cannot be loaded after a few tries
// stays silent, and the player is told (systems/startScreen.js) and the debug report counts it.
//
// The voiced lines (./voiceList.js, PR 2) load the same way, the pack of the voice's language only (./voiceLang.js); a
// change of that language in the settings loads the other pack (the start button waits for it again).
import { SFX, SFX_DIR } from './sfxList.js';
import { VOICE_DIR, voiceFiles, SMALL, smallFile } from './voiceList.js';
import { voiceLang } from './voiceLang.js';
import { MUSIC, MUSIC_DIR } from './musicList.js';
import { loadSetting } from '../settings.js';
import { VERSION } from '../version.js';

const TRIES = 3;
const bufs = new Map();   // name -> [{ b: AudioBuffer, k: its file's number (1..) }], in the order they arrived
const last = new Map();   // name -> the variant played last
// what happened (the debug report, the tests): idle | loading | ready | partial (some files failed)
export const sampleState = { state: 'idle', files: 0, loaded: 0, bytes: 0, ms: 0, failed: [], retries: 0, played: 0, missed: 0, last: '', voiced: 0, lastVoice: '', voiceSilent: 0, voiceSilentWhy: '', lastVoiceAt: null };

// the file's address: relative to the page (index.html is at the game's root: the site, a preview, itch.io's folder), with
// the version as the modules have it (the service worker keeps ?v= files cache-first; a new version is a new address)
export const sampleUrl = (f, dir = SFX_DIR) => new URL(dir + f, document.baseURI).href + (VERSION === 'dev' ? '' : `?v=${VERSION}`);

let decoder = null;
function decode(data) {
  if (!decoder) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return Promise.reject(new Error('no OfflineAudioContext'));
    decoder = new OAC(1, 1, 44100);
  }
  // the callback form for old Safari, the promise form elsewhere; whichever answers first
  return new Promise((ok, no) => { const p = decoder.decodeAudioData(data, ok, no); if (p && p.then) p.then(ok, no); });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function one(f, dir) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(sampleUrl(f, dir));
      if (!r.ok) throw new Error(`${r.status}`);
      const data = await r.arrayBuffer();
      sampleState.bytes += data.byteLength;
      return await decode(data);
    } catch (e) {
      if (i + 1 >= TRIES) throw e;
      sampleState.retries++;
      await wait(400 * 3 ** i);
    }
  }
}

let loading = null;
const voiceBufs = new Map();   // 'uk/petrovych-hears-2.mp3' -> AudioBuffer
const voiceLoads = new Map();  // lang -> its pack's promise
// whose voices this page needs (systems/world.js: the house's guards and Zoya; a house is one page — the other one is a
// reload): only their files are loaded. null: every pack (before the level is known, the tests).
let speakers = null;
export function setVoiceSpeakers(list) { speakers = list ? [...new Set(list)].sort() : null; }
const wantWho = (f) => !speakers || speakers.some((w) => f.includes(`/${w}-`));
function loadVoicePack(lang) {
  const key = `${lang}:${speakers ? speakers.join(',') : '*'}`;
  if (voiceLoads.has(key)) return voiceLoads.get(key);
  const small = Object.entries(SMALL).flatMap(([who, x]) => Object.keys(x.roles).map((r) => smallFile(who, r)));
  const jobs = [...voiceFiles(lang), ...small].filter((f) => wantWho(f) && !voiceBufs.has(f)).map((f) => {
    sampleState.files++;
    return one(f, VOICE_DIR).then((b) => { voiceBufs.set(f, b); sampleState.loaded++; }, (e) => { sampleState.failed.push(`${f}: ${e && e.message || e}`); });
  });
  const p = Promise.all(jobs);
  voiceLoads.set(key, p);
  return p;
}
// The music (./musicList.js): loaded with the rest when «Музика» is on (settings); turned on later, it is loaded then
// (systems/music.js holds the start buttons meanwhile). Off: not a byte of it is fetched.
const musicBufs = new Map();   // key ('sneak', 'alert', …) -> AudioBuffer
let musicLoad = null;
export const musicWanted = () => loadSetting('music', 'on') !== 'off';
function loadMusicPack() {
  if (musicLoad) return musicLoad;
  musicLoad = Promise.all(Object.entries(MUSIC).map(([k, m]) => {
    sampleState.files++;
    return one(m.file, MUSIC_DIR).then((b) => { musicBufs.set(k, b); sampleState.loaded++; }, (e) => { sampleState.failed.push(`${m.file}: ${e && e.message || e}`); });
  }));
  return musicLoad;
}
export const musicBuffer = (key) => musicBufs.get(key) || null;

// all the sounds and the voice pack of the voice's language; resolves (never rejects) with sampleState once every file
// is in or has failed TRIES times. Asked again after the voice's language changed: the new pack too.
export function loadSamples() {
  const lang = voiceLang();
  if (loading && voiceLoads.has(`${lang}:${speakers ? speakers.join(',') : '*'}`) && (musicLoad || !musicWanted())) return loading;
  const t0 = performance.now(), jobs = [loading || Promise.resolve()];
  sampleState.state = 'loading';
  if (!loading) {
    for (const [name, def] of Object.entries(SFX)) {
      const list = [];
      bufs.set(name, list);
      def.files.forEach((f, k) => {
        sampleState.files++;
        jobs.push(one(f).then((b) => { list.push({ b, k: k + 1 }); sampleState.loaded++; }, (e) => { sampleState.failed.push(`${f}: ${e && e.message || e}`); }));
      });
    }
  }
  jobs.push(loadVoicePack(lang));
  if (musicWanted()) jobs.push(loadMusicPack());
  loading = Promise.all(jobs).then(() => {
    sampleState.ms += Math.round(performance.now() - t0);
    sampleState.state = sampleState.failed.length ? 'partial' : 'ready';
    return sampleState;
  });
  return loading;
}
// a voiced line's buffer (null: not loaded); `file` as voiceList.js voiceFile() names it
export const voiceBuffer = (file) => voiceBufs.get(file) || null;
export const samplesLoaded = () => sampleState.state === 'ready' || sampleState.state === 'partial';

// Play one variant of `name` into `dst` (a node of context `c`): gain x the list's gain, a small random pitch and
// level so repeats differ. Returns its length in s, or 0 (not loaded: silent, counted in sampleState.missed).
export function playSample(c, dst, name, { gain = 1, when = 0 } = {}) {
  const def = SFX[name], list = bufs.get(name);
  if (!def || !list || !list.length) { sampleState.missed++; return 0; }
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === last.get(name)) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  last.set(name, i);
  sampleState.last = `${name}-${list[i].k}`;
  const s = c.createBufferSource(), g = c.createGain(), rate = 1 + (Math.random() * 2 - 1) * (def.rate || 0);
  s.buffer = list[i].b;
  s.playbackRate.value = rate;
  g.gain.value = Math.max(0, gain * def.gain * (1 + (Math.random() * 2 - 1) * 0.08));   // +-0.7 dB
  s.connect(g).connect(dst);
  s.onended = () => { try { g.disconnect(); } catch { /* gone */ } };
  s.start(c.currentTime + when);
  sampleState.played++;
  return list[i].b.duration / rate;
}
