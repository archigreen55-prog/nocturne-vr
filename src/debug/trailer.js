// Dev only: trailer mode — promo footage of the real game. Loaded by src/main.js only with ?trailer=<shot> in the
// address (src/debug/trailerClock.js has already seeded Math.random, put a saved game in memory and, with
// &capture=1, taken the page's clock). A shot stages a moment through the game's own systems — the same
// functions a round calls — and never draws anything the game would not: no fake props, no fake HUD.
//
//   ?trailer=<shot>              the shot, live (real time), looping; &hud=off|clean|full overrides the shot's HUD
//   ?trailer=<shot>&capture=1    for tools/capture-trailer.mjs: the tool steps it frame by frame
//   ?trailer=list                nothing staged; window.__trailer.list() names the shots
//
// window.__trailer: { shot, ready, error, list(), prepare() -> { frames, fromMs }, frame(i) (await it: the sound renders
// up to the frame), finish() -> facts }
// The shots themselves: src/debug/trailerShots.js.
import { G, $ } from '../systems/state.js';
import { Hud } from '../ui/hud.js';
import { TRAILER_CAPTURE, TRAILER_FPS } from './trailerClock.js';
import { SHOTS } from './trailerShots.js';

const q = new URLSearchParams(location.search);

// HUD: 'off' = the picture only; 'clean' = the game's phone HUD (src/ui/hud.js) in its own minimal mode — the eye,
// the microphone, the clock, the moments that matter — as a phone player sees it; 'full' = that HUD, everything.
// The PC's wrist panel (bottom left, a camera child) would be cut off in a vertical frame, so it is not used here.
const STYLE = `
body.trailer #crosshair, body.trailer #hint, body.trailer #debug, body.trailer #version, body.trailer #touch { display: none !important; }
body.trailer-off #hud, body.trailer-off #edgeflash { display: none !important; }
body.trailer { cursor: none; }
body.trailer #hud { --sl: 14px; --sr: 14px; --st: 12px; --sb: 14px; }
body.trailer #hud .hud-tr { right: var(--sr); }
/* A vertical frame (1080x1920, 540 CSS px wide at 2x) is watched on a phone held upright: the HUD, made for a phone held
   sideways, is scaled up 1.8x here (and only here): its smallest text (the guard's name, 12.5 px here) is 45 px in the video, the clock 108 px */
body.trailer-tall #hud { zoom: 1.8; }
/* 300 CSS px wide once scaled: the guard top left, the clock (and its alarm / goal lines) top right, so the two never
   run into each other; the microphone, when it shows, lower right above the message line */
body.trailer-tall #hud .hud-tl { max-width: 150px; }
body.trailer-tall #hud .gsus .gsus-name { font-size: 12.5px; }
body.trailer-tall #hud .hud-tc { left: auto; right: var(--sr); transform: none; text-align: right; max-width: 140px; }
body.trailer-tall #hud .hud-tr { top: auto; bottom: calc(var(--sb) + 96px); width: 128px; }
body.trailer-tall #hud .hud-msg { max-width: 270px; }
/* shot.hide: 'clock' — the clock, the alarm and the goal under it (top centre) are not shown */
body.trailer-noclock #hud .hud-tc { display: none; }
/* shot.focus: 'mic' — the microphone block is the subject: the game's own bar, label and hint, moved to the lower third
   and drawn big (a scale of the element, not a crop of the picture) */
body.trailer-micfocus #hud .hud-tr { left: 50%; right: auto; top: auto; bottom: 24%; width: 420px; transform: translateX(-50%); text-align: center; }
body.trailer-tall.trailer-micfocus #hud .hud-tr { width: 262px; }
body.trailer-micfocus #hud .miclabel { font-size: 30px; }
body.trailer-micfocus #hud .bar { height: 26px; border-radius: 7px; }
body.trailer-micfocus #hud .bar .fill { top: 5px; bottom: 5px; }
body.trailer-micfocus #hud .bar .tick { width: 3px; margin-left: -1.5px; }
body.trailer-micfocus #hud .micdb { font-size: 17px; }
`;
function setHud(mode, shot) {
  const B = document.body.classList;
  B.toggle('trailer-tall', innerHeight > innerWidth);
  B.toggle('trailer-noclock', (shot.hide || []).includes('clock'));
  B.toggle('trailer-micfocus', shot.focus === 'mic');
  B.toggle('trailer-off', mode === 'off');
  if (G.wrist && G.wrist.mesh) G.wrist.mesh.visible = false;
  if (!G.hud) G.hud = new Hud($('hud'));
  G.hud.setMinimal(mode !== 'full');
  G.hud.show(mode !== 'off');
}

export const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const lerp = (a, b, t) => a + (b - a) * t;
export const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
// a camera move from `a` to `b` ({ pos, look, fov? }) between the shot's seconds t0 and t1, eased
export const move = (a, b, t, t0, t1) => {
  const k = ease((t - t0) / (t1 - t0));
  return { pos: lerp3(a.pos, b.pos, k), look: lerp3(a.look, b.look, k), fov: a.fov && b.fov ? lerp(a.fov, b.fov, k) : a.fov || b.fov };
};

// what a shot gets: the game, the clock, the camera, a few hands on the controls
function api(shot) {
  const g = window.__game;
  const done = new Set();
  const T = {
    g, G, shot, fps: TRAILER_FPS,
    cam: null,        // null = the game's camera (the player's eyes); else { pos, look, fov?, roll? } in the world
    get tall() { return innerHeight > innerWidth; },   // a vertical frame (9:16): a free camera frames it its own way
    db: -62,          // what the microphone hears (dB): -62 = silence; the game's own levels decide ШЕПІТ / ГОЛОС / КРИК
    facts: {},        // what the shot saw happen (finish(): the capture's report and the smoke test check it)
    // game time without drawing (setup only: fast, the same fixed steps as the tests)
    sim(seconds) { g.sim(seconds); },
    // frames with drawing and the page's timers (setup only); live: game time without drawing
    steps(n) { if (window.__trailerClock) window.__trailerClock.step(n); else g.sim(n / TRAILER_FPS); },
    // true once: the first frame at or after the shot's second `s`
    when(t, s) { if (t + 1e-6 < s || done.has(s)) return false; done.add(s); return true; },
    // a round of a level, as the menu's «Грати» starts it: the level, the difficulty, the van; then playing
    play({ level, difficulty = 'medium' } = {}) {
      if (G.round.phase !== 'ready') g.newRound();
      if (level && G.contract.id !== level) g.setContract(level);
      g.setDifficulty(difficulty);
      T.micOn();          // before «Грати»: a microphone that is on is not asked for again
      g.start.play();     // the overlay goes, the round is on (no pointer lock without a click: nothing else)
      g.newRound();
      g.playing = true;
    },
    // a player with a calibrated microphone (the game's own test hook: the level the microphone measures)
    micOn() {
      const m = G.mic;
      T.mic = true;
      m.state = 'on'; m.calibrated = true; m.noMic = false;
      m.feed = () => T.db + (Math.random() - 0.5) * 1.5;
    },
    // keys held from now on (the laptop's controls: KeyW walk, Space + KeyW fast, KeyC crouch toggle, ...)
    keys(...codes) { G.keys.down.clear(); for (const c of codes) G.keys.down.add(c); },
    press(code) { G.keys.pressed.add(code); },
    // the player: where and where the eyes look (pitch: up +, down -)
    at(x, z, yaw, pitch = 0) { G.player.teleport(x, z, yaw); G.player.lookPitch = pitch; },
    look(yaw, pitch = G.player.lookPitch) { G.player.lookYaw = yaw; G.player.lookPitch = pitch; },
    // a guard placed where the shot starts (as a cut into the middle of a round); from there it acts by itself
    guardAt(x, z, heading = 0, guard = G.patrol) { guard.x = x; guard.z = z; guard.heading = heading; guard.headYaw = 0; guard.path = []; guard.place(); },
    // the yaw that looks from (x, z) to (tx, tz)
    yawTo(x, z, tx, tz) { return Math.atan2(-(tx - x), -(tz - z)); },
  };
  return T;
}

// the shot's camera: its own camera, swapped in at the game's draw (after the frame's logic moved everything). The
// game's camera stays in the player's rig: the player's body, hearing and hands stay where the player is.
// The result board that floats in front of the player belongs to the end of a round: in a shot it may show only once
// this shot's own round has ended (the round seen playing, then 'result'). One left over from before the shot's first
// frame is not drawn (T.facts.staleBoard counts such frames; the report shows it).
function trackRound(T) {   // every frame (and at each draw): has this shot's round been seen playing, then ended?
  const ph = G.round && G.round.phase;
  if (ph !== 'result') T.sawPlay = true; else if (T.sawPlay) T.resultSeen = true;
}
function hookCamera(T) {
  const r = G.renderer, draw = r.render.bind(r);
  const cam = new G.camera.constructor(G.camera.fov, G.camera.aspect, G.camera.near, G.camera.far);
  const guarded = (scene, camera) => {
    const b = G.board;
    trackRound(T);
    if (!b || !b.floating || !b.mesh.visible || T.resultSeen) return frame(scene, camera);
    b.mesh.visible = false;
    T.facts.staleBoard = (T.facts.staleBoard || 0) + 1;
    try { return frame(scene, camera); } finally { b.mesh.visible = true; }
  };
  const frame = (scene, camera) => {
    if (T.cam && camera === G.camera) {
      const P = T.cam.pos, L = T.cam.look, fov = T.cam.fov || G.camera.fov;
      if (cam.fov !== fov || cam.aspect !== G.camera.aspect) { cam.fov = fov; cam.aspect = G.camera.aspect; cam.updateProjectionMatrix(); }
      cam.position.set(P[0], P[1], P[2]);
      cam.lookAt(L[0], L[1], L[2]);
      if (T.cam.roll) cam.rotateZ(T.cam.roll);
      cam.updateMatrixWorld(true);
      return draw(scene, cam);
    }
    return draw(scene, camera);
  };
  r.render = guarded;
}

export function startTrailer(name) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  document.body.classList.add('trailer');
  const list = () => SHOTS.map((s) => ({ name: s.name, secs: s.secs, map: s.map || 'dacha', hud: s.hud || 'clean', what: s.what, setupSecs: s.setupSecs || 6 }));
  const shot = SHOTS.find((s) => s.name === name);
  const W = window.__trailer = { shot: name, ready: false, error: null, list };
  if (!shot) {
    W.ready = true;
    if (name !== 'list') { W.error = `no shot "${name}" (known: ${SHOTS.map((s) => s.name).join(', ')})`; console.warn('trailer:', W.error); }
    return;
  }
  // a shot in the other house: the page reloads there once (one page = one map: world/maps.js)
  const map = shot.map || 'dacha';
  if (G.level.id !== map) {
    if (q.get('map') !== map) { const u = new URL(location.href); u.searchParams.set('map', map); location.replace(u.href); return; }
    W.error = `the ${map} did not open`; console.warn('trailer:', W.error); W.ready = true; return;
  }
  // the 3D at the screen's own resolution (the game caps a PC at 1.5x; a 2x capture would be upscaled)
  G.renderer.setPixelRatio(window.devicePixelRatio || 1);
  G.renderer.setSize(innerWidth, innerHeight);
  const T = api(shot);
  hookCamera(T);
  const hud = q.get('hud') || shot.hud || 'clean';
  const frames = Math.round(shot.secs * TRAILER_FPS);
  let staged = false, t = 0;
  W.prepare = async () => {
    await shot.setup(T);
    setHud(hud, shot);
    G.flashT = 0;   // the round's opening message («Ще раз…») belongs to the moment before the shot
    // 1.5 s of the clock with no frame: the sounds the setup's game time scheduled all at one moment ring out
    // before the shot's first frame (its sound starts clean); the page's timers of the setup run
    if (window.__trailerClock) window.__trailerClock.idle(1500);
    staged = true;
    return { frames, fromMs: performance.now() + 1000 / TRAILER_FPS, secs: shot.secs };   // the first frame's time
  };
  // frame i: the shot's script for its moment, then the game's own frame (logic + draw)
  W.frame = (i) => {
    if (!staged) throw new Error('prepare() first');
    t = i / TRAILER_FPS;
    if (T.mic) G.mic.state = 'on';   // no device behind it: nothing may switch it off in the middle of a shot
    trackRound(T);
    if (shot.update) shot.update(T, t, 1 / TRAILER_FPS);
    window.__trailerClock.step(1);
    trackRound(T);
    return window.__trailerAudioAdvance ? window.__trailerAudioAdvance() : null;   // the sound, rendered up to here (a promise)
  };
  W.finish = () => ({ ...T.facts, t: +t.toFixed(2) });
  W.T = T;   // for a person tuning a shot in the console
  W.ready = true;
  if (TRAILER_CAPTURE) return;

  // live: stage it, then play it on the real clock (the shot's script follows the game's own time), and loop
  (async () => {
    await W.prepare();
    const t0 = G.simT;
    const tick = () => {
      t = G.simT - t0;
      if (t > shot.secs + 1.5) { location.reload(); return; }
      if (T.mic) G.mic.state = 'on';
      trackRound(T);
      if (shot.update) shot.update(T, Math.min(t, shot.secs), 1 / 60);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })();
}
