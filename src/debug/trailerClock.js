// Dev only: trailer mode (?trailer=<shot>), promo footage of the real game (src/debug/trailer.js has the shots).
// Without ?trailer= in the address this module does nothing at all: a player never gets here.
//
// It is the first import of src/main.js, so it runs before any other module of the game:
//   - Math.random is seeded (&seed=<n>, default 1): the guard's turns, the loot's places, the props are the same
//     every time a shot is rendered;
//   - with &capture=1 (tools/capture-trailer.mjs) the page's clock is driven by hand: requestAnimationFrame,
//     performance.now, Date.now, setTimeout / setInterval and the CSS animations move only when the capture
//     tool calls window.__trailerClock.step(n), 1/30 s a frame. Software WebGL draws a frame in a second or
//     more; the game still lives 1/30 s per frame, so the video plays at the speed the game is played.
// Without &capture the page runs on the real clock (a person watching a shot in the browser): only the seed.
const q = new URLSearchParams(location.search);
export const TRAILER_SHOT = q.get('trailer') || null;
export const TRAILER_CAPTURE = !!TRAILER_SHOT && q.get('capture') === '1';
export const TRAILER_FPS = Math.max(1, Math.min(120, +q.get('fps') || 30));

// mulberry32: small, fast, good enough for props and patrols
export function seedRandom(seed) {
  let s = seed | 0;
  Math.random = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// localStorage / sessionStorage in memory: a trailer page starts from the same saved game every time (a returning
// player: the tutorial done, the cards seen, the dacha passed — so the mansion is open) and never reads or writes
// the real progress of whoever opens it
const PROFILE = {
  tutorial: { done: true },
  howSeen: ['basics', 'windowIn', 'guard', 'twoHanded', 'throw', 'wardrobe', 'windowDrop', 'twoGuards', 'balcony', 'devices', 'swap'],
  micRecalAsked: true, codeHinted: true,
  mic: { floor: -62, normal: -30, whisper: -48, shout: -21, band: 1 },   // a calibrated microphone (as tests/runner.mjs MIC_CAL)
  stars: Object.fromEntries(Object.entries({ rehearsal: 3, first: 3, chest: 2, quiet: 3, wardrobe: 2, clock: 2 }).map(([id, n]) => [id, { easy: 0, medium: n, hard: 0 }])),
  stars2: { rehearsal: [1, 1, 1], first: [1, 1, 1], chest: [1, 1, 0], quiet: [1, 1, 1], wardrobe: [1, 1, 0], clock: [1, 1, 0] },
};
class MemoryStorage {
  constructor(init = {}) { this.m = new Map(Object.entries(init)); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(String(k)) ? this.m.get(String(k)) : null; }
  setItem(k, v) { this.m.set(String(k), String(v)); }
  removeItem(k) { this.m.delete(String(k)); }
  clear() { this.m.clear(); }
}
export const trailerProfile = (prefix) => Object.fromEntries(Object.entries(PROFILE).map(([k, v]) => [prefix + k, JSON.stringify(v)]));

if (TRAILER_SHOT) {
  seedRandom(+q.get('seed') || 1);
  const prefix = /\/preview\//.test(location.pathname) ? 'nocturne.preview.' : 'nocturne.';   // as src/settings.js
  try {
    Object.defineProperty(window, 'localStorage', { configurable: true, value: new MemoryStorage(trailerProfile(prefix)) });
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: new MemoryStorage() });
  } catch { /* the browser keeps its own: the shot still runs, from whatever is saved */ }
}

if (TRAILER_CAPTURE) {
  const W = window;
  const realPerf = performance.now.bind(performance);
  const t0 = realPerf();
  let now = Math.ceil(t0 / 100) * 100 + 1000;   // the page's own clock until here, rounded up: never runs backwards
  const epoch = Date.UTC(2026, 11, 5, 22, 0, 0);   // Date.now(): a fixed night (only sessionStorage stamps read it)
  const frameMs = 1000 / TRAILER_FPS;
  let raf = [], rafId = 0;
  const timers = new Map();
  let timerId = 0, seq = 0;
  const born = new WeakMap();   // CSS animation -> the clock's time when it was first seen

  performance.now = () => now;
  Date.now = () => epoch + Math.round(now);
  W.requestAnimationFrame = (cb) => { raf.push({ id: ++rafId, cb }); return rafId; };
  W.cancelAnimationFrame = (id) => { raf = raf.filter((r) => r.id !== id); };
  const add = (fn, ms, args, every) => {
    const id = ++timerId;
    const d = Math.max(0, +ms || 0);
    timers.set(id, { fn, args, due: now + d, every: every ? Math.max(1, d) : 0, seq: ++seq });
    return id;
  };
  W.setTimeout = (fn, ms, ...args) => add(fn, ms, args, false);
  W.setInterval = (fn, ms, ...args) => add(fn, ms, args, true);
  W.clearTimeout = W.clearInterval = (id) => { timers.delete(id); };

  // an error in a callback is still the page's error (pageerror), but does not stop the other callbacks
  const call = (fn, args) => {
    try { if (typeof fn === 'function') fn(...args); } catch (e) { queueMicrotask(() => { throw e; }); }
  };

  // every timer due by `until`, in the order they come due (one timer may set another inside the window)
  function runTimers(until) {
    for (let guard = 0; guard < 10000; guard++) {
      let next = null;
      for (const [id, t] of timers) if (t.due <= until && (!next || t.due < next.t.due || (t.due === next.t.due && t.seq < next.t.seq))) next = { id, t };
      if (!next) return;
      const { id, t } = next;
      now = Math.max(now, t.due);   // the callback sees the time it was due
      if (t.every) { t.due += t.every; t.seq = ++seq; } else timers.delete(id);
      call(t.fn, t.args);
    }
  }

  // CSS transitions and animations: paused, and set to the clock's time since they started
  function syncAnimations() {
    if (!document.getAnimations) return;
    for (const a of document.getAnimations()) {
      if (!born.has(a)) { born.set(a, now); try { a.pause(); } catch { /* finished */ } }
      try { a.currentTime = now - born.get(a); } catch { /* an animation that cannot seek */ }
    }
  }

  // The game's own sound (&audio=1): every sound of the game is synthesised on one AudioContext (src/audio/audio.js).
  // Here that context is an OfflineAudioContext whose clock is this one: what the game schedules at «now + x»
  // lands at the same moment of the frame clock. It renders in step with the frames (advance(): after each frame,
  // up to the clock's now, then it waits), so a sound the game connects or disconnects (a one-shot voice is
  // disconnected when it is over) does so at its moment — sample-exact and the same on every run. Two things a
  // real-time context does by itself are done by hand: a param set through `.value`, and a source started / stopped
  // without a time, take the clock's «now».
  if (q.get('audio') === '1' && window.OfflineAudioContext) {
    const RATE = 48000, SECS = Math.max(5, Math.min(600, +q.get('audioSecs') || 90)), Q = 128;   // Q: a render quantum
    const OAC = window.OfflineAudioContext.prototype;
    let actx = null;
    const vnow = () => (actx ? (now - actx.t0ms) / 1000 : 0);
    class TrailerAudioContext extends window.OfflineAudioContext {
      constructor() {
        super({ numberOfChannels: 2, length: RATE * SECS, sampleRate: RATE });
        this.t0ms = now;
        this.until = 0;          // rendered up to here (samples)
        this.done = null;        // startRendering()'s promise: the whole buffer, once rendering reaches the end
        this.error = null;
        if (!actx) actx = this;
      }
      // render up to the clock's now (a whole quantum: a suspension can only be there), and wait there
      async advance() {
        const k = Math.ceil(((now - this.t0ms) / 1000) * RATE / Q) * Q;
        if (this.error || k <= this.until || k >= RATE * SECS) return;
        this.until = k;
        try {
          const at = OAC.suspend.call(this, (k + 0.5) / RATE);   // (+0.5 sample: floats never round it down a quantum)
          if (!this.done) this.done = OAC.startRendering.call(this); else OAC.resume.call(this);
          await at;
        } catch (e) { this.error = e; }
      }
      get currentTime() { return (now - this.t0ms) / 1000; }
      get state() { return 'running'; }
      get baseLatency() { return 0; }
      get outputLatency() { return 0; }
      resume() { return Promise.resolve(); }
      suspend() { return Promise.resolve(); }
      close() { return Promise.resolve(); }
      // no microphone in a capture (the scream replay needs a recorded voice: see src/debug/trailer.js)
      createMediaStreamSource() { throw new DOMException('trailer capture: no microphone', 'NotSupportedError'); }
    }
    window.AudioContext = window.webkitAudioContext = TrailerAudioContext;
    const val = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
    const last = new WeakMap();
    Object.defineProperty(AudioParam.prototype, 'value', {
      configurable: true,
      get() { return last.has(this) ? last.get(this) : val.get.call(this); },
      set(v) { last.set(this, v); try { this.setValueAtTime(v, vnow()); } catch { val.set.call(this, v); } },   // as a running context: an event at «now»
    });
    for (const m of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) {
      const f = AudioParam.prototype[m];
      AudioParam.prototype[m] = function (v, ...rest) { last.set(this, v); return f.call(this, v, ...rest); };
    }
    const S = AudioScheduledSourceNode.prototype, start = S.start, stop = S.stop;
    S.start = function (when = 0, ...rest) { return start.call(this, Math.max(+when || 0, vnow()), ...rest); };
    S.stop = function (when = 0) { return stop.call(this, Math.max(+when || 0, vnow())); };
    // the mix from `fromMs` (the clock's time) for `secs`, as 16-bit stereo PCM, base64 (null: the game made no sound)
    W.__trailerAudioAdvance = () => (actx ? actx.advance() : null);
    window.__trailerAudio = async (fromMs, secs) => {
      if (!actx) return null;
      await actx.advance();
      if (actx.error) throw actx.error;
      if (!actx.done) actx.done = OAC.startRendering.call(actx); else OAC.resume.call(actx);   // the rest: to the end
      const buf = await actx.done;
      // lead: the context began after `fromMs` (the first sound came in the middle of the shot): that much silence first
      const lead = Math.max(0, (actx.t0ms - fromMs) / 1000);
      const a = Math.max(0, Math.round((fromMs - actx.t0ms) / 1000 * RATE)), n = Math.min(buf.length - a, Math.round((secs - lead) * RATE));
      if (n <= 0) return null;
      const L = buf.getChannelData(0), R = buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0);
      const pcm = new Int16Array(n * 2);
      let peak = 0;
      for (let i = 0; i < n; i++) {
        const l = L[a + i], r = R[a + i];
        peak = Math.max(peak, Math.abs(l), Math.abs(r));
        pcm[2 * i] = Math.max(-32767, Math.min(32767, Math.round(l * 32767)));
        pcm[2 * i + 1] = Math.max(-32767, Math.min(32767, Math.round(r * 32767)));
      }
      let bin = '';
      const u8 = new Uint8Array(pcm.buffer);
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      return { rate: RATE, channels: 2, peak, lead, pcm: btoa(bin) };
    };
  }

  // n frames of 1/fps s: the timers that come due, then the frame callbacks (the game's frame), then CSS
  W.__trailerClock = {
    fps: TRAILER_FPS,
    get now() { return now; },
    frames: 0,
    step(n = 1) {
      for (let i = 0; i < n; i++) {
        const target = now + frameMs;
        runTimers(target);
        now = target;
        const cbs = raf; raf = [];
        for (const r of cbs) call(r.cb, [now]);
        syncAnimations();
        this.frames++;
      }
    },
    // the timers alone (no frame), e.g. while the page is still setting up
    idle(ms) { const until = now + ms; runTimers(until); now = until; syncAnimations(); },
  };
}
