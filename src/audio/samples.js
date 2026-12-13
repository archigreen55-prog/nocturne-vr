// Recorded sounds (plan 2026-12-10-real-sounds). The files of ./sfxList.js are fetched and decoded once, as the page
// boots — with no audio context and no sound: they are decoded by an OfflineAudioContext, which a browser allows before
// the first tap. The start button is enabled only when they are in (ui/start.js), so a round never starts while its
// sounds are still on the way. They ship in the itch.io zip and the service worker's offline list, like the modules.
// There is no synthesised stand-in (the owner's decision, 2026-12-13): a file that cannot be loaded after a few tries
// stays silent, and the player is told (systems/startScreen.js) and the debug report counts it.
import { SFX, SFX_DIR } from './sfxList.js';
import { VERSION } from '../version.js';

const TRIES = 3;
const bufs = new Map();   // name -> [{ b: AudioBuffer, k: its file's number (1..) }], in the order they arrived
const last = new Map();   // name -> the variant played last
// what happened (the debug report, the tests): idle | loading | ready | partial (some files failed)
export const sampleState = { state: 'idle', files: 0, loaded: 0, bytes: 0, ms: 0, failed: [], retries: 0, played: 0, missed: 0, last: '' };

// the file's address: relative to the page (index.html is at the game's root: the site, a preview, itch.io's folder), with
// the version as the modules have it (the service worker keeps ?v= files cache-first; a new version is a new address)
export const sampleUrl = (f) => new URL(SFX_DIR + f, document.baseURI).href + (VERSION === 'dev' ? '' : `?v=${VERSION}`);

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
async function one(f) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(sampleUrl(f));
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
// all the sounds; resolves (never rejects) with sampleState once every file is in or has failed TRIES times
export function loadSamples() {
  if (loading) return loading;
  const t0 = performance.now(), jobs = [];
  sampleState.state = 'loading';
  for (const [name, def] of Object.entries(SFX)) {
    const list = [];
    bufs.set(name, list);
    def.files.forEach((f, k) => {
      sampleState.files++;
      jobs.push(one(f).then((b) => { list.push({ b, k: k + 1 }); sampleState.loaded++; }, (e) => { sampleState.failed.push(`${f}: ${e && e.message || e}`); }));
    });
  }
  loading = Promise.all(jobs).then(() => {
    sampleState.ms = Math.round(performance.now() - t0);
    sampleState.state = sampleState.failed.length ? 'partial' : 'ready';
    return sampleState;
  });
  return loading;
}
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
