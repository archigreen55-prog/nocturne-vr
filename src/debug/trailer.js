// Dev only: trailer mode — promo footage of the real game. Loaded by src/main.js only with ?trailer=<shot> in the
// address (src/debug/trailerClock.js has already seeded Math.random, put a saved game in memory and, with
// &capture=1, taken the page's clock). A shot stages a moment through the game's own systems — the same
// functions a round calls — and never draws anything the game would not: no fake props, no fake HUD.
//
//   ?trailer=<shot>              the shot, live (real time), looping; &hud=off|clean|full overrides the shot's HUD;
//                                &bright=0…4 the display brightness step (the game's own setting) instead of the shot's
//   ?trailer=<shot>&capture=1    for tools/capture-trailer.mjs: the tool steps it frame by frame
//   ?trailer=list                nothing staged; window.__trailer.list() names the shots
//
// window.__trailer: { shot, ready, error, list(), prepare() -> { frames, fromMs }, frame(i) (await it: the sound renders
// up to the frame), finish() -> facts }
// The shots themselves: src/debug/trailerShots.js; the security-camera ones: src/debug/trailerCctvShots.js (trailerCctv.js).
import { G, $ } from '../systems/state.js';
import { Hud } from '../ui/hud.js';
import { brightnessStep, brightnessState } from '../systems/brightness.js';
import { TRAILER_CAPTURE, TRAILER_FPS } from './trailerClock.js';
import { SHOTS as FIRST } from './trailerShots.js';
import { CCTV_SHOTS } from './trailerCctvShots.js';

const SHOTS = [...FIRST, ...CCTV_SHOTS];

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
/* A vertical frame (1080x1920: 540x960 CSS px at 2x) is watched on a phone held upright, under the apps' own buttons.
   The promo kit's frame map (1080x1920 px): a safe box x 60…960, y 288…1500 (everything a viewer must read is inside);
   inside it the band y 1160…1380 is the editor's subtitles' (no game UI there). The HUD, made for a phone held sideways,
   is scaled 1.8x here (and only here): its units are then 300 x 533.3 for the whole frame, the safe box x 16.7…266.7,
   y 80…416.7, the band y 322.2…383.3. Laid out in the safe box:
   - the top row (a grid): the guard top left, the clock (with its alarm / goal lines) top right;
   - under that row, as wide as the box: the guard's spoken line, the crew's line and the messages;
   - the microphone, small and on one line (its label beside the bar), in the box's bottom right corner, between the
     band and the box's edge (y ~1400…1500): it is not the subject (the game shows it while there is something to hear).
   The guard's name is 45 px tall in the video, the clock ~94 px, the messages 58 px. Nothing reaches the band. */
body.trailer-tall #hud:not([hidden]) { zoom: 1.8; --sl: 17px; --sr: 34px; --st: 80px;
  display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto auto 1fr; align-items: start; column-gap: 8px;
  padding: var(--st) var(--sr) 0 var(--sl); }
body.trailer-tall #hud .hud-tl { position: static; grid-column: 1; grid-row: 1; max-width: none; }
body.trailer-tall #hud .gsus .gsus-name { font-size: 12.5px; }
body.trailer-tall #hud .hud-tc { position: static; grid-column: 2; grid-row: 1; justify-self: end; transform: none; text-align: right; max-width: 120px; }
body.trailer-tall #hud .hud-msg { position: static; grid-column: 1 / 3; grid-row: 2; justify-self: center; transform: none; max-width: 250px; box-sizing: border-box; margin-top: 8px; }
body.trailer-tall #hud .hud-tr { position: absolute; left: auto; right: var(--sr); top: auto; bottom: 116.7px; width: auto;
  flex-direction: row; align-items: center; gap: 6px; }
body.trailer-tall #hud .miclabel { font-size: 13px; }
body.trailer-tall #hud .bar { width: 70px; height: 9px; }
body.trailer-tall #hud .bar .fill { top: 2px; bottom: 2px; }
body.trailer-tall #hud .micdb { display: none; }
/* the GO banner: under the top row and its message line, above the band, centred on the box */
body.trailer-tall #gobanner { top: 42%; right: 30px; }
/* The menu (level-card) in a vertical frame: the game's own portrait layout (one column, src/style/menu.css), its panel
   scaled 1.5x and fitted to the safe box above the subtitle band (y 288…1160 of 1920: CSS x 30…480, y 144…580). The
   panel scrolls, as the game's own does when a screen is short (overflow-y: auto); the shot scrolls it as a thumb
   would. The body text is ~39 px tall in the video (13 px x 1.5 x 2). */
body.trailer-tall #overlay { display: block; }
body.trailer-tall #overlay .card { position: absolute; left: 20px; top: 96px; zoom: 1.5;   /* (its own offsets are zoomed too: 30, 144 CSS px) */
   width: 300px; height: 290.7px; max-width: none; max-height: none;
  margin: 0; padding: 10px 12px; scrollbar-width: none; }
/* the travel card (van-arrival): 1.8x, centred in the same part of the safe box */
body.trailer-tall #travel { padding: 144px 60px 380px 30px; }
body.trailer-tall #travel .tv-box { zoom: 1.8; }
/* the shot's own camera on the result board (caught): the board is the picture; the HUD steps aside */
body.trailer-hudcut #hud, body.trailer-hudcut #edgeflash { display: none !important; }
/* --guides (tools/capture-trailer.mjs; &guides=1): the frame map drawn over a vertical test render (never in a clip) */
#trailerguides { position: fixed; inset: 0; z-index: 99; pointer-events: none; }
#trailerguides .safe { position: absolute; left: 5.556%; right: 11.111%; top: 15%; bottom: 21.875%; outline: 2px dashed #00e5ff; }
#trailerguides .band { position: absolute; left: 5.556%; right: 11.111%; top: 60.417%; height: 11.458%; background: rgba(255, 0, 200, .22); outline: 2px solid #ff00c8; }
#trailerguides .mid { position: absolute; left: 9.259%; width: 75.926%; top: 66.146%; border-top: 2px dotted #ff00c8; }
#trailerguides b { position: absolute; font: 700 11px system-ui, sans-serif; color: #00e5ff; text-shadow: 0 0 3px #000; }
/* shot.hide: 'clock' — the clock, the alarm and the goal under it (top centre) are not shown */
body.trailer-noclock #hud .hud-tc { display: none; }
/* shot.focus: 'mic' — the microphone block is the subject: the game's own bar, label and hint, drawn big (a scale of the
   element, not a crop of the picture). Horizontal: the lower third. Vertical: in the safe box, just above the subtitle
   band (its bottom at y 1138 of 1920; HUD units: 533.3 - 316 = 217.3 from the bottom), centred on the box */
body.trailer-micfocus #hud .hud-tr { position: absolute; left: 50%; right: auto; top: auto; bottom: 24%; width: 420px; transform: translateX(-50%); text-align: center; }
body.trailer-tall.trailer-micfocus #hud .hud-tr { left: 141.7px; right: auto; bottom: 217.3px; width: 240px; flex-direction: column; align-items: stretch; gap: 3px; }   /* centred on the safe box (x 510) */
body.trailer-tall.trailer-micfocus #hud .bar { width: auto; }
body.trailer-micfocus #hud .miclabel { font-size: 30px; }
body.trailer-micfocus #hud .bar { height: 26px; border-radius: 7px; }
body.trailer-micfocus #hud .bar .fill { top: 5px; bottom: 5px; }
body.trailer-micfocus #hud .bar .tick { width: 3px; margin-left: -1.5px; }
body.trailer-micfocus #hud .micdb { display: block; font-size: 17px; }
`;
function setHud(mode, shot) {
  const B = document.body.classList;
  B.toggle('trailer-tall', innerHeight > innerWidth && !shot.cctv);   // a security-camera shot lays its HUD out itself (trailerCctv.js)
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
    cctv: null,       // a security-camera shot's cameras (src/debug/trailerCctv.js Cctv): they draw the frame instead
    noDraw: false,    // a pre-roll in a shot's setup: the frames run, nothing is drawn (src/debug/trailer.js hookCamera)
    get tall() { return innerHeight > innerWidth; },   // a vertical frame (9:16): a free camera frames it its own way
    db: -62,          // what the microphone hears (dB): -62 = silence; the game's own levels decide ШЕПІТ / ГОЛОС / КРИК
    facts: {},        // what the shot saw happen (finish(): the capture's report and the smoke test check it)
    // game time without drawing (setup only: fast, the same fixed steps as the tests). The guard's spoken line and the
    // messages count down in the game's per-frame hooks (systems/panel.js, messages.js), which a step without a frame
    // skips: they count down here by the same time, as they would have in play (a line said during the setup does not
    // stay fresh until the first frame)
    sim(seconds) { g.sim(seconds); G.guardLineT -= seconds; G.flashT -= seconds; },
    // frames with drawing and the page's timers (setup only); live: game time without drawing
    steps(n) { if (window.__trailerClock) window.__trailerClock.step(n); else g.sim(n / TRAILER_FPS); },
    // The game says some lines once a round (Petrovych's «Ну що, хато…» 4 s in, the crew's start line): in a
    // montage they would repeat, so each belongs to one shot. Another shot starts after it: game time runs (setup
    // only, no drawing) until the line has been on screen and has gone. on(G): the line is showing; several: each
    // has shown (they may overlap) and none is showing now. Max: seconds. False: a line never came in that time.
    pastLine(on, max = 12) {
      const ons = [].concat(on), seen = ons.map(() => false);
      for (let k = 0; k < max * 10; k++) {
        const now = ons.map((f) => f(G));
        now.forEach((v, i) => { if (v) seen[i] = true; });
        if (seen.every(Boolean) && !now.some(Boolean)) return true;
        T.sim(0.1);
      }
      return false;
    },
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
    if (T.noDraw) return;   // a shot's pre-roll: the game's frames run (lamps, timers), nothing is drawn
    const b = G.board;
    trackRound(T);
    if (!b || !b.floating || !b.mesh.visible || T.resultSeen) return frame(scene, camera);
    b.mesh.visible = false;
    T.facts.staleBoard = (T.facts.staleBoard || 0) + 1;
    try { return frame(scene, camera); } finally { b.mesh.visible = true; }
  };
  const frame = (scene, camera) => {
    if (T.cctv && camera === G.camera) return T.cctv.draw(draw, scene);   // a security-camera shot: its cameras, its look (trailerCctv.js)
    if (T.cam && camera === G.camera) {
      const P = T.cam.pos, L = T.cam.look, fov = T.cam.fov || G.camera.fov;
      // offsetX / offsetY: the picture moved left / up by this share of the frame's width / height (a shifted lens, no tilt)
      const ox = T.cam.offsetX || 0, oy = T.cam.offsetY || 0;
      if (cam.fov !== fov || cam.aspect !== G.camera.aspect || cam.ox !== ox || cam.oy !== oy) {
        cam.fov = fov; cam.aspect = G.camera.aspect; cam.ox = ox; cam.oy = oy;
        const w = 1000, h = 1000 / cam.aspect;
        if (ox || oy) cam.setViewOffset(w, h, ox * w, oy * h, w, h); else cam.clearViewOffset();
        cam.updateProjectionMatrix();
      }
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

// &guides=1 (capture-trailer --guides): the promo kit's vertical frame map over the picture, for a test render
function guides() {
  if (!q.get('guides') || innerHeight <= innerWidth) return;
  const el = document.createElement('div');
  el.id = 'trailerguides';
  el.innerHTML = '<div class="safe"><b style="left:4px;top:2px">safe 60…960 × 288…1500</b></div><div class="band"><b style="left:4px;top:2px">subtitles 1160…1380</b></div><div class="mid"></div>';
  document.body.append(el);
}

export function startTrailer(name) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  document.body.classList.add('trailer');
  guides();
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
    // the display brightness: the game's own setting (Налаштування → Яскравість, − / +; systems/brightness.js), set the
    // way its «+» sets it. shot.bright: the step (0 = the game's default, 4 = the brightest; «Надворі» is not used)
    const bright = q.has('bright') ? +q.get('bright') : shot.bright || 0;
    for (let k = 0; k < bright; k++) brightnessStep(1);
    T.facts.bright = brightnessState().effective;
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
