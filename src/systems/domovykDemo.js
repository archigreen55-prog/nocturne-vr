// The trial night «Домовики» (?demo=domovyk): one player, the dacha, nothing to steal. Three sounds of the house have come
// alive (Цокун ticks in the clock, Капка drips in the kitchen, Рипун creaks in the wardrobe): find them by ear or by the
// waves on the floor, catch each in its own rhythm, carry them to the van past Petrovych asleep in his armchair; draw on his
// face while he sleeps. systems/index.js loads this file only with ?demo=domovyk; settings.js gives the page its own storage.
//
// Who does what, so that a second player can come later (each domovyk knows its holder, every noise knows who made it):
//   config/domovyk.js   every number         game/domovyk.js   the rhythm, the catching, the stars   game/doze.js   his sleep
//   style/domovyky.js   their bodies         world/domovykProps.js   where they live                 game/facePaint.js   the drawing
//   audio/domovykBand.js   the recordings    ui/domovykUi.js   the page over the game                this file   puts it together
import * as THREE from 'three';
import { CFG } from '../config/index.js';
import { S } from '../i18n/index.js';
import { MAPS } from '../world/maps.js';
import { saveSetting } from '../settings.js';
import { quietRandom } from '../style/quiet.js';
import { Catch, offBeat, beatNo, carriedRadius, starsOf } from '../game/domovyk.js';
import { Doze } from '../game/doze.js';
import { FacePaint, makeZs } from '../game/facePaint.js';
import { makeDomovyk, makeGlow, makeHat, portraits } from '../style/domovyky.js';
import { props } from '../world/domovykProps.js';
import { loadBand, bandState, BandVoice, playBeat, playSqueal, playHappy } from '../audio/domovykBand.js';
import { DomovykUi } from '../ui/domovykUi.js';
import { G, $ } from './state.js';
import { fx } from './messages.js';
import { ctl } from './controls.js';
import { newRound } from './contract.js';

const D = CFG.domovyk, T = S.domovyk;
const HOLD = [[-0.26, -0.335, -0.46], [0.26, -0.335, -0.46], [0, -0.35, -0.5]];   // in the arms: left, right, the middle (in front of the camera)
const VAN = [[7.45, 0.42, 11.75], [8.55, 0.42, 11.75], [8.0, 0.42, 12.1]];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), UPV = new THREE.Vector3(0, 1, 0);
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k) => k * k * (3 - 2 * k);

const local = {
  ui: null, items: [], doze: new Doze(D.doze), paint: null, zs: null, snore: null, ready: false,
  mode: 'play',               // play | draw | fin | end
  started: false, covered: false, t: 0, T: 0, wakes: 0, grace: 0, drawn: false,
  tip: null, tipT: 0, tipKind: '', once: new Set(), says: 0,
  draw: null, fin: null, pull: 0, act: null, near: null, part: '', seat: null, vol: null, log: [],
};
const note = (what, more = {}) => { local.log.push({ t: +local.t.toFixed(2), what, ...more }); };   // for the tests and the self-check

// ---------- which systems of the game this page runs ----------
const OUT = new Set(['net', 'tutorial', 'traps', 'distract', 'campaign', 'levelStars', 'howCard', 'levelHints', 'travel', 'startLine', 'puddles', 'board',
  'goBanner', 'progressCode', 'story', 'humanGuard', 'yardGuide', 'micAuto']);
const INIT_ONLY = new Set(['economy', 'contract']);   // the menu asks for a wallet (the trial's own, empty); a catch here only puts you outside

export function demoSystems(all) {
  prepare();
  const out = [];
  for (const s of all) {
    if (OUT.has(s.id)) continue;
    if (INIT_ONLY.has(s.id)) out.push({ id: s.id, init: s.init.bind(s) });
    else out.push(s);
    if (s.id === 'controls') out.push(domovykDemo);   // right after the controls of the frame, before running and walking
  }
  out.push(domovykLook);   // after everything that moves the camera and his bones
  return out;
}
// before anything is built: the dacha only, nothing to steal in it
function prepare() {
  for (const id of Object.keys(MAPS)) if (id !== 'dacha') delete MAPS[id];
  const m = MAPS.dacha, build = m.build;
  m.build = () => { const L = build(); L.items = []; return L; };
  saveSetting('difficulty', D.difficulty);   // the trial's own storage (settings.js)
  Object.assign(CFG.alert.points, { domovyk: D.suspicion.domovyk, squeak: D.suspicion.squeak });
  CFG.contracts = [{ id: 'domovyk', name: T.title, brief: T.lead, goal: { count: 3 }, bonus: 'none', mods: { noClock: true } }];
}

// ---------- the three ----------
const held = () => local.items.filter((i) => i.state === 'held');
const inVan = () => local.items.filter((i) => i.state === 'van').length;
function build() {
  const { scene, camera } = G;
  quietRandom(() => {
    for (const [id, L] of Object.entries(D.list)) {
      const fig = makeDomovyk(id), home = new THREE.Group(), prop = props[id](), glow = makeGlow(L.color, 1.5), pool = makeGlow(L.color, 2.6), hat = makeHat();
      home.position.set(L.x, L.y, L.z); home.rotation.y = L.ry;
      glow.position.set(0, 0.26, -0.16); prop.add(glow);
      home.add(prop); scene.add(home);
      pool.rotation.x = -Math.PI / 2; pool.position.set(L.stand[0], 0.035, L.stand[1]); pool.material.opacity = 0.5; scene.add(pool);
      hat.position.set(0, id === 'ward' ? 0.38 : 0.3, 0.02); hat.scale.setScalar(id === 'ward' ? 1.22 : 1.12); hat.visible = false; fig.group.add(hat);
      local.items.push({ id, L, fig, home, glow, pool, hat, state: 'home', slot: -1, who: null, catch: new Catch(D.catch, L), beat: null, next: null, since: 9, mood: 'home', moodT: 0, voice: new BandVoice(1), occT: 0, fly: null });
    }
    local.zs = makeZs(); scene.add(local.zs.group);
  });
  if (!camera.parent) scene.add(camera);
  local.snore = new BandVoice(0.9);
}
function put(it, state, slot = -1) {
  it.state = state; it.slot = slot; it.who = state === 'held' ? G.player : null; it.fly = null; it.catch.reset();
  const g = it.fig.group, L = it.L, home = state === 'home';
  it.glow.visible = it.pool.visible = home;
  g.rotation.set(0, 0, 0); g.visible = true;
  if (home) { it.home.add(g); g.position.set(0, 0, 0); g.scale.setScalar(L.scale); }
  else if (state === 'held') { G.camera.add(g); g.position.set(...HOLD[slot]); g.rotation.set(0.1, -Math.sign(HOLD[slot][0]) * 0.25, 0); g.scale.setScalar(0.5); }
  else { G.scene.add(g); g.position.set(...VAN[slot]); g.rotation.y = Math.PI; g.scale.setScalar(1.3); }
}
const where = (it) => (it.state === 'held' ? _a.set(G.player.head.x, 1.2, G.player.head.z) : it.fig.group.getWorldPosition(_a));

function beats(dt) {
  const { level, player, noise } = G, t = local.t, together = held();
  for (const it of local.items) {
    const { period, at } = it.L;
    it.moodT -= dt;
    it.since = offBeat(t, period, at); if (it.since < 0) it.since += period;
    const p = where(it), pos = [p.x, p.y + 0.2, p.z];
    it.occT -= dt; const occ = it.occT <= 0 ? it.state !== 'held' && level.soundOccluded(player.head.x, player.head.z, pos[0], pos[2]) : undefined;
    if (it.occT <= 0) it.occT = 0.2;
    it.voice.place(pos[0], pos[1], pos[2], occ);
    // the sound is asked for a little ahead, to the sample; what is seen and heard by him — on the beat itself
    const n = beatNo(t, period, at), ahead = beatNo(t + 0.09, period, at);
    if (it.next === null || ahead > it.next + 1) it.next = ahead - (it.next === null ? 0 : 1);
    if (ahead > it.next) { it.next = ahead; if (local.sounds) playBeat(it.id, it.voice, ahead, { covered: it.state === 'held' && local.covered, delay: Math.max(0, at + ahead * period - t) }); }
    if (it.beat === null) it.beat = n;
    if (n <= it.beat) continue;
    it.beat = n;
    if (it.state === 'home') {   // he is used to them: a wave for the eyes only
      noise.wave({ kind: 'home', source: 'world', x: it.L.stand[0], z: it.L.stand[1] }, D.home.ring, it.L.color, 0.045);
    } else if (it.state === 'held' && local.mode !== 'fin' && G.caughtT < 0) {
      const r = carriedRadius(it.L.loud, together.length, local.covered, D.carry);
      noise.emit(player.head.x, player.head.z, r, 'domovyk', { who: player, ripple: false });
      noise.wave({ kind: `held ${it.id}`, source: 'player', who: player, x: player.head.x, z: player.head.z }, r * CFG.hearing.radiusK, it.L.color, 0.045);
    }
  }
}
function flying(dt) {
  for (const it of local.items) {
    if (!it.fly) continue;
    const f = it.fly, g = it.fig.group; f.t = Math.min(1, f.t + dt / f.dur);
    const k = ease(f.t);
    g.position.lerpVectors(f.from, f.to, k); g.position.y += Math.sin(k * Math.PI) * f.arc; g.scale.setScalar(f.s0 + (f.s1 - f.s0) * k); g.rotation.y = f.r1 + (1 - k) * Math.PI * 2;
    if (f.t >= 1) it.fly = null;
  }
}
function fly(it, toState, slot, arc) {
  const from = it.fig.group.getWorldPosition(new THREE.Vector3()), s = it.fig.group.getWorldScale(_b).x;
  put(it, toState, slot);
  const g = it.fig.group, to = g.position.clone();
  g.parent.updateWorldMatrix(true, false); g.parent.worldToLocal(from);
  it.fly = { t: 0, dur: toState === 'van' ? 0.7 : 0.4, from, to, arc, s0: s, s1: g.scale.x, r1: g.rotation.y };
  it.mood = 'happy'; it.moodT = 0.9;
  g.position.copy(from); g.scale.setScalar(s);
}

function press(it) {
  const r = it.catch.press(local.t);
  if (!r) return;
  note(r === 'caught' ? 'got' : r, { id: it.id });
  if (r === 'miss') {
    it.mood = 'cross'; it.moodT = 0.7; playSqueal(it.id, it.voice); fx('take');
    G.noise.emit(it.L.stand[0], it.L.stand[1], D.catch.missNoise, 'squeak', { who: G.player, ripple: false });
    G.noise.wave({ kind: 'squeak', source: 'world', x: it.L.stand[0], z: it.L.stand[1] }, D.catch.missNoise * CFG.hearing.radiusK, 0xff5468, 0.05);
    say(it.catch.fails < D.catch.easeAfter ? T.say.miss : G.touch ? T.hint.ring : T.hint.ringPc, 'bad', it.catch.fails < D.catch.easeAfter ? 1.2 : 2.5);
    return;
  }
  fx('take');
  if (r === 'hit') { it.mood = 'happy'; it.moodT = 0.25; return; }
  const used = held().map((i) => i.slot), slot = [0, 1, 2].find((i) => !used.includes(i));
  playHappy(it.id, it.voice);
  fly(it, 'held', slot, 0.12);
  say(T.say.got(T.names[it.id]), 'good', 1.8);
  tipOnce('carry', T.hint.carry, 5, 1.9);
}
function deliver() {
  const { round, player } = G;
  if (!held().length || !round.atVan(player.head) || G.caughtT >= 0) return;
  held().forEach((it, i) => {
    fly(it, 'van', inVan(), 0.9); it.fly.t = -0.25 * i;
    playHappy(it.id, it.voice); note('van', { id: it.id });
    say(T.say.van(T.names[it.id], inVan()), 'good', 2.4);
  });
  local.covered = false; fx('deliver');
}

// ---------- Petrovych ----------
const guard = () => G.patrol;
function seat() {   // in his chair at once (the start, the last scene)
  const p = guard(), C = D.chair;
  if (p.sitting) { p.sitting = false; [p.x, p.z] = p.standBack; }
  p.queue.length = 0; p.toClose.length = 0; p.path = [];
  p.state = 'task'; p.timer = 0; p.meter = 0; p.visible = false; p.speed = 0; p.reactAt = null;
  [p.x, p.z] = C.go; p.heading = Math.atan2(-(C.face[0] - C.stand[0]), -(C.face[1] - C.stand[1])); p.headYaw = 0;
  p.queue.push({ type: 'wait', t: 1e9, face: C.face, sit: C.stand, label: '' });
}
function tame() {
  const p = guard(), { alert } = G, see = p.see.bind(p), react = p.reactTo.bind(p), C = D.chair;
  p.brain.plan = () => { p.queue.push({ type: 'walk', to: C.go, label: '' }, { type: 'wait', t: 1e9, face: C.face, sit: C.stand, label: '' }); };
  p.brain.afterInvestigate = () => {};
  p.brain.watch = () => {};
  p.see = (players, dt) => { if (local.doze.blind || local.grace > 0 || local.mode === 'fin') { p.visible = false; p.meter = 0; return; } see(players, dt); };
  p.reactTo = (e, ey = 0) => {
    const { doze } = local;
    if (local.grace > 0 && !doze.blind) return;
    if (!doze.blind) { react(e, ey); return; }
    const kind = ['step', 'run', 'door', 'domovyk', 'squeak'].includes(e.kind) ? e.kind : 'other';
    if (doze.hear(kind, p.audible(e, ey), { x: e.x, z: e.z })) woke(kind);
  };
  // no siren in this night: he only comes to look, and runs after whom he sees
  alert.setFull = (cause, x, z) => { if (x !== undefined) alert.lastKnown = { x, z }; };
  const add = alert.add.bind(alert);
  alert.add = (k, x, z) => { if (local.doze.blind) { alert.lastKnown = { x, z }; return; } add(k, x, z); alert.suspicion = Math.min(alert.suspicion, D.suspicion.max); };
}
function woke(kind) {
  note('woke', { kind });
  if (local.doze.wakes > local.wakes) { local.wakes = local.doze.wakes; say(T.say.woke, 'bad', 3.4); }
  guard().env.small && guard().env.small('hm');
  fx('heartbeat');
  if (local.mode === 'draw') { stopDraw(); say(T.say.wokeDraw, 'bad', 1.6); tipOnce('hide', T.hint.hide, 2.5, 1.6); }
}
function sleeping(dt) {
  const p = guard(), { doze, snore } = local, playing = local.mode !== 'fin';
  CFG.barks.calmNear = doze.state === 'up' ? local.calmNear : 0;   // no small talk in his sleep
  if (!playing) return;
  if (doze.state === 'up' && G.caughtT >= 0) return;
  local.grace = doze.state === 'up' ? Math.max(0, local.grace - dt) : 0;
  const now = doze.update(dt, p.sitting && p.state === 'task' && doze.state === 'up' && !(p.queue[0] && p.queue[0].type !== 'wait'));
  if (now === 'up') { const w = doze.why || { x: p.x, z: p.z + 2 }; note('up'); G.alert.suspicion = 20; p.react(w.x, w.z); }
  if (now === 'drowsy') { note('sat'); p.env.small && p.env.small('yawn'); }
  if (now === 'asleep') note('asleep');
  // the snore: the sound and the Z's are the same clock as what he can hear
  const part = doze.asleep ? doze.phase.part : '';
  if (part !== local.part) {
    local.part = part;
    if (local.sounds && part === 'in') snore.play('snoreIn', { k: 0.8 });
    if (local.sounds && part === 'out') snore.play('snoreOut', { k: 0.55 });
  }
}

// ---------- hints ----------
function say(text, kind = '', t = 2.5) { local.tip = text; local.tipKind = kind; local.tipT = t; local.tipWait = null; }
function tipOnce(key, text, t = 4, wait = 0) {
  if (local.once.has(key)) return;
  local.once.add(key);
  if (wait) local.tipWait = { text, t, wait }; else say(text, '', t);
}
function hints(dt) {
  local.tipT -= dt;
  const w = local.tipWait;
  if (w && local.mode === 'play' && (w.wait -= dt) <= 0) { say(w.text, '', w.t); }
  if (local.tipT > 0) return;
  local.tip = null;
  if (local.mode !== 'play') return;   // nothing over his face but what the drawing says itself
  const p = guard(), h = G.player.head, d = Math.hypot(p.x - h.x, p.z - h.z);
  if (local.near && local.near.reach && local.near.it.catch.hits === 0) { local.tip = T.hint.catch(T.names[local.near.it.id]); local.tipKind = ''; return; }
  if (local.near && local.near.d < 4 && !local.near.wall && !local.once.has('near ' + local.near.it.id)) { tipOnce('near ' + local.near.it.id, T.hint.near(T.names[local.near.it.id]), 2.5); return; }
  if (held().length && !local.covered && d < 7) tipOnce('cover', T.hint.cover, 4.5);
  if (inVan() === 3) { local.tip = local.drawn ? T.hint.allIn : T.hint.allInDraw; local.tipKind = 'good'; }
}

// ---------- drawing ----------
function face(out = {}) {   // the middle of his face and where it looks
  const b = guard().fig.bones.head; b.updateWorldMatrix(true, false);
  out.at = new THREE.Vector3(0, 0.215, -0.1).applyMatrix4(b.matrixWorld);
  out.dir = new THREE.Vector3(0, 0, -1).applyQuaternion(b.getWorldQuaternion(_q));
  out.up = new THREE.Vector3(0, 1, 0).applyQuaternion(_q);
  return out;
}
function canDraw() {
  const p = guard(), h = G.player.head;
  if (!local.doze.asleep || !p.sitting) return false;
  const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz);
  return d < D.draw.near && Math.abs(turn(Math.atan2(-dx, -dz) - G.player.yaw)) < 1.0;
}
function startDraw() {
  const P = G.player, [a, b] = D.draw.twitch.every;
  local.mode = 'draw';
  local.draw = { k: 0, color: 0, finger: false, twitchIn: a + Math.random() * (b - a), twitch: 0, look: [P.lookYaw, P.lookPitch], len0: local.paint.length, cursor: [0, 0], down: false };
  G.touch && G.touch.reset();
  local.ui.busy(true); local.ui.drawing(true, 0);
  say(G.touch ? T.draw.tip : T.draw.tipPc, '', G.touch ? 2.5 : 5);
  note('draw');
}
function stopDraw() {
  const d = local.draw; if (!d) return;
  local.paint.up();
  [G.player.lookYaw, G.player.lookPitch] = d.look;
  local.draw = null; local.mode = 'play'; local.pull = 1;
  local.ui.busy(false); local.ui.drawing(false);
  if (G.touch) G.touch.reset();
  drawnNow();
  if (!local.drawn && local.paint.length > 0) say(T.say.small, '', 2.5);
}
function drawnNow() {
  const was = local.drawn; local.drawn = local.paint.enough;
  if (local.drawn && !was) { note('drawn'); if (local.mode === 'play') say(T.say.drawn, 'good', 3); }
}
function stroke(kind, nx, ny) {
  const d = local.draw; if (!d) return;
  if (kind === 'up') { d.finger = false; local.paint.up(); return; }
  if (d.k < 0.8 || (kind === 'move' && !d.finger)) return;
  d.finger = true;
  const at = (x, y) => local.paint.at(x, y, G.camera);
  if (kind === 'down') { local.paint.up(); local.paint.down(D.draw.colors[d.color], at(nx, ny)); d.last = [nx, ny]; return; }
  // a quick finger jumps far between two events: every step of the way is on the face too
  const [x0, y0] = d.last || [nx, ny], n = Math.min(40, Math.max(1, Math.ceil(Math.hypot((nx - x0) * innerWidth, (ny - y0) * innerHeight) / 16)));
  for (let i = 1; i <= n; i++) local.paint.move(at(x0 + (nx - x0) * i / n, y0 + (ny - y0) * i / n));
  d.last = [nx, ny];
}
function drawing(dt) {
  const d = local.draw, W = D.draw.twitch, { keys } = G;
  d.k = Math.min(1, d.k + dt / D.draw.glide);
  if (!local.doze.asleep) { stopDraw(); return; }
  if (!G.touch) {   // a PC: the mouse is captured, so the pencil's own dot goes with it
    for (const i of [0, 1, 2]) if (keys.take(`Digit${i + 1}`)) { d.color = i; local.ui.pick(i); }
    if (keys.take('KeyZ')) local.paint.undo();
    local.ui.cursor(d.cursor);
    if (ctl.interact) { ctl.interact = false; stopDraw(); return; }
  }
  // his nose: a warning, then a finger on the face tickles him
  d.twitchIn -= dt;
  if (d.twitchIn <= 0 && d.twitch === 0) { d.twitch = 0.001; say(T.draw.twitch, 'bad', W.warn + W.itch); fx('spotted'); }
  if (d.twitch > 0) {
    d.twitch += dt;
    const on = d.twitch > W.warn;
    if (on && d.finger && !d.hit) { d.hit = true; note('tickled'); if (local.doze.disturb(W.add, { x: G.player.head.x, z: G.player.head.z })) { woke('tickle'); return; } }
    if (d.twitch > W.warn + W.itch) { if (d.hit) say(T.draw.itch, '', 1.4); d.twitch = 0; d.hit = false; d.twitchIn = W.every[0] + Math.random() * (W.every[1] - W.every[0]); }
  }
}

// ---------- the round ----------
function begin() {
  const { round, loot, board, player, alert, lurkers } = G;
  local.ui.hideEnd(); document.body.classList.remove('dm-fin'); local.ui.busy(false); local.ui.drawing(false); local.ui.dark(0);
  Object.assign(CFG.run, { shoutFull: false, habits: [], gateWatch: null, noticeMissing: false });
  G.mic.noMic = true;   // this night never asks for the microphone (only on this page: nothing is saved)
  guard().reset(); alert.reset();
  for (const it of loot.items) { it.gone = true; it.mesh.visible = false; }
  for (const l of lurkers) { l.reset(); if (l.creature) l.creature.visible = false; }
  board.mesh.visible = false; board.mesh.position.y = -50;
  for (const it of local.items) { put(it, 'home'); it.catch.fails = 0; it.mood = 'home'; it.moodT = 0; it.hat.visible = false; }
  local.doze.reset(); local.paint.clear();
  Object.assign(local, { mode: 'play', covered: false, T: 0, wakes: 0, grace: 0, drawn: false, tip: null, tipT: 0, tipWait: null, once: new Set(), draw: null, fin: null, pull: 0, part: '', log: [], act: null, near: null });
  seat();
  for (const d of G.level.doors) if (d.gate && !d.open) { d.lastUser = 'patrol'; d.toggle(3, 7, 1.5); }   // the way to the van is open: his gate is no puzzle here
  G.caughtT = -1; G.comfort.fadeIn(0.5);
  player.teleport(D.start.x, D.start.z, D.start.yaw); player.virtualCrouch = false;
  round.phase = 'heist'; round.t = 0; G.flashT = 0; G.guardLineT = 0;
}
function again() { newRound(); begin(); G.start.play(); }
// «Спіймав»: outside, the caught ones run home, the night goes on
function caughtSoft() {
  const { player, comfort } = G, list = held(), P = D.porch;
  for (const it of list) { put(it, 'home'); it.mood = 'happy'; it.moodT = 1.5; }
  local.covered = false;
  note('caught', { lost: list.map((i) => i.id) });
  player.teleport(P.x, P.z, P.yaw); player.virtualCrouch = false;
  if (G.touch) G.touch.reset();
  const p = guard(); p.interrupt(); p.state = 'task'; p.timer = 0; p.meter = 0; p.visible = false; p.lastSeen = null; p.path = [];
  G.alert.suspicion = 0;
  local.grace = D.doze.grace;   // he has done his duty: straight back to the chair, whoever is on the porch
  G.caughtT = -1; comfort.fadeIn(0.5); G.flashT = 0;
  say(list.length ? T.say.back(list.map((i) => T.names[i.id]).join(', ')) : T.say.caught, 'bad', 3.5);
}
function startFinale() {
  note('go', { time: +local.T.toFixed(1), stars: stars() });
  local.mode = 'fin'; local.fin = { t: 0, said: false, seated: false };
  local.tip = null; local.tipT = 0;
  if (G.touch) G.touch.reset();
  local.ui.busy(true); document.body.classList.add('dm-fin');
}
const stars = () => starsOf({ inVan: inVan(), wakes: local.wakes, drawn: local.drawn });
function finale(dt) {
  const f = local.fin, F = D.finale; f.t += dt;
  if (!f.seated && f.t >= F.black) { f.seated = true; seat(); G.player.teleport(D.chair.look[0], D.chair.look[1], Math.PI / 2);   // his lamps and his voice are near
    local.doze.state = 'waking'; for (const it of local.items) it.fig.group.visible = false; G.guardLineT = 0; }
  local.ui.dark(f.t < F.black ? f.t / F.black : Math.max(0, 1 - (f.t - F.black - 0.15) / (F.open - F.black)));
  if (!f.said && f.t >= F.line) {
    f.said = true;
    f.key = `petrovych.givesUp.${local.drawn ? 1 : 0}`;   // «Миші. Точно миші.» / «Причулося.»
    if (local.sounds) G.voices.playKey(guard().env, f.key);
    note('line', { key: f.key });
  }
  if (f.t >= F.card && local.mode === 'fin' && !f.card) {
    f.card = true; local.started = false; note('end');
    // out of play first: letting the mouse go is no pause here (systems/desktop.js)
    G.playingDesktop = false;
    if (G.touch) { G.touch.reset(); $('touch').hidden = true; G.hud.show(false); }
    if (document.pointerLockElement) document.exitPointerLock();
    local.ui.end({ stars: stars(), time: local.T, drawn: local.drawn });
  }
}

// what the big button does now
function choose() {
  const { player, round } = G, h = player.head;
  local.near = null;
  let best = null;
  for (const it of local.items) {
    if (it.state !== 'home') continue;
    const [sx, sz] = it.L.stand, dx = it.L.x - h.x, dz = it.L.z - h.z, d = Math.hypot(dx, dz), wall = G.level.soundOccluded(h.x, h.z, sx, sz);
    if (!best || d < best.d) best = { it, d, wall, a: turn(Math.atan2(-dx, -dz) - player.yaw), reach: false };
  }
  if (best) best.reach = best.d < D.reach && !best.wall && Math.abs(best.a) < D.face;
  local.near = best;
  if (inVan() === 3 && round.atVan(h)) return { kind: 'go', text: T.act.go };
  if (best && best.reach) return { kind: 'catch', text: T.act.catch, it: best.it };
  if (canDraw()) return { kind: 'draw', text: T.act.draw };
  return null;
}

// Right after the controls: the trial's own keys and buttons, before the game's.
const domovykDemo = {
  id: 'domovykDemo',
  init() {
    const { level, touch, zone, lurkers, patrol } = G;
    build();
    patrol.fig.root.updateWorldMatrix(true, true);
    local.paint = new FacePaint(patrol.fig, D.draw);
    tame(); local.calmNear = CFG.barks.calmNear;
    for (const l of lurkers) { l.update = () => null; l.hear = () => {}; }   // no Шафник in this night
    const zu = zone.update.bind(zone); zone.update = (dt, c, h) => zu(dt, c || held().length > 0, h);
    local.ui = new DomovykUi({
      phone: !!touch, touch, list: D.list, picture: quietRandom(() => portraits(G.renderer)), colors: D.draw.colors,
      on: { play: () => { if (local.ready) G.start.play(); }, again, stroke, color: (i) => { if (local.draw) { local.draw.color = i; local.ui.pick(i); } }, undo: () => local.paint.undo(), done: () => { if (local.mode === 'draw') stopDraw(); } },
    });
    if (!touch) {
      document.addEventListener('mousemove', (e) => { const d = local.draw; if (!d || !document.pointerLockElement) return; d.cursor = [Math.max(-1, Math.min(1, d.cursor[0] + e.movementX / innerWidth * 1.6)), Math.max(-1, Math.min(1, d.cursor[1] - e.movementY / innerHeight * 1.6))]; if (d.down) stroke('move', ...d.cursor); });
      document.addEventListener('mousedown', (e) => { const d = local.draw; if (d && e.button === 0 && document.pointerLockElement) { d.down = true; stroke('down', ...d.cursor); } });
      document.addEventListener('mouseup', () => { const d = local.draw; if (d && d.down) { d.down = false; stroke('up'); } });
      document.addEventListener('keydown', (e) => { if (e.code === 'Enter' && local.fin && local.fin.card) again(); });
    }
    Promise.all([loadBand(), G.start ? G.start.sounds : null]).then(() => { local.ready = true; });
    G.onHome = () => { newRound(); begin(); }; S.menu.home = T.restart;   // the pause's «До фургона» would carry the three past him: here it starts the night anew
    begin();
    window.__domovyk = { G, local, D, stars, again, held, inVan, press, startDraw, stopDraw, startFinale, face, bandState, begin, guard, level };   // for the tests
  },
  pre() { if (G.round.phase === 'ready') begin(); },
  input(dt) {
    const { keys, touch, player, move } = G;
    local.sounds = !!G.active;
    local.t += dt;
    let act = ctl.interact, cov = keys.take('KeyX');
    if (touch) { if (touch.take('dm')) act = true; if (touch.take('cover')) cov = true; }
    if (!G.active) return;
    if (!local.started) { local.started = true; tipOnce('start', T.hint.start, 5.5); }
    if (local.mode === 'fin') { finale(dt); move.x = move.y = 0; ctl.interact = false; player.runSpeed = 0; return; }
    local.T += dt;
    if (local.mode === 'draw') { drawing(dt); move.x = move.y = 0; ctl.interact = false; if (touch) touch.runWant = false; keys.spaceRun = false; return; }
    if (G.caughtT >= 0) { if ((G.caughtT += dt) > 1.2) caughtSoft(); ctl.interact = false; return; }
    local.act = choose();
    if (act && local.act) {
      ctl.interact = false;
      if (local.act.kind === 'catch') press(local.act.it);
      else if (local.act.kind === 'draw') { startDraw(); move.x = move.y = 0; return; }
      else { startFinale(); return; }
    }
    for (const it of local.items) if (it.state === 'home' && it.catch.update(local.t)) say(T.say.idle, '', 1.6);
    if (!held().length) local.covered = false; else if (cov) local.covered = !local.covered;
    if (local.covered) {   // both hands on the hat: slow, no running
      move.x *= D.carry.coverMove; move.y *= D.carry.coverMove; keys.spaceRun = false;
      if (touch) { touch.runWant = false; touch.runSince = null; if (touch.locked) touch.unlock(); }
    }
    deliver();
  },
  world(dt) {
    if (!G.active) return;
    if (local.mode !== 'fin' && G.round.phase !== 'heist') G.round.phase = 'heist';
    sleeping(dt); flying(dt); beats(dt);
    if (local.mode !== 'fin') hints(dt);
  },
};

// The last system: over the camera, his bones and his lamp; the page.
const domovykLook = {
  id: 'domovykLook',
  init() { local.spot = null; },
  world() {
    const p = guard(), d = local.doze;
    if (local.mode === 'fin' || d.asleep || d.state === 'drowsy') p.setMark(null); else if (d.state === 'waking') p.setMark('?');
  },
  present(dt) {
    const p = guard(), { camera, player } = G, d = local.doze, fin = local.mode === 'fin' && local.fin.seated;
    // his lamp is off while he sleeps (the light itself stays: no shader is rebuilt)
    const off = d.blind || fin;
    if (off) { if (p.spot.intensity > 0) { local.spot = p.spot.intensity; p.spot.intensity = 0; } } else if (local.spot !== null) { p.spot.intensity = local.spot; local.spot = null; }
    if (p.beam) p.beam.visible = !off;
    for (const it of local.items) {
      if (it.state === 'held') { it.hat.visible = local.covered; it.fig.group.visible = local.mode === 'play'; } else it.hat.visible = false;
      it.fig.move(local.t, it.since, it.moodT > 0 ? it.mood : it.state);
      if (it.state === 'home') { const k = Math.exp(-it.since * 4); it.glow.material.opacity = 0.42 + 0.4 * k; it.pool.material.opacity = 0.34 + 0.4 * k; }
      if (it.id === 'ward') for (const l of G.lurkers) l.setDoors(it.state === 'home' ? 0.78 + 0.13 * Math.sin(Math.min(1, it.since / 0.8) * Math.PI) : 0.35);
    }
    if (!G.inVR) G.wrist.mesh.visible = false;   // the PC's card of the normal game: the clock, the microphone
    const sleeps = d.asleep || d.state === 'drowsy';
    local.paint.asleep = !fin && (sleeps || (d.state === 'waking' && Math.sin(d.t * 9) > 0.2));
    const q = fin ? local.fin.t : 0;   // wide awake: left, right, a blink, at his own nose — and then he says it
    if (q > 2.3 && q < 2.42) local.paint.asleep = true;
    local.paint.stare(fin && !(q > 2.3 && q < 2.42), q < 1.9 ? -1 : q < 2.3 ? 1 : 0, q > 2.42 ? -0.6 : 0.1, q > 2.42 && q < 3.4);
    // the near model for a close face; a drawing seen from afar too
    const close = local.mode === 'draw' || fin;
    if (close) p.fig.lod(false);
    if (close !== local.lifted) for (const m of [p.fig.near.mesh.material, ...local.paint.lidMats]) {
      const l = m.userData.lift; if (!l) continue;
      m.userData.liftWas ??= l.value; l.value = close ? Math.max(0.5, m.userData.liftWas) : m.userData.liftWas;
    }
    local.lifted = close;
    const f = face(), h = p.fig.bones.head;
    local.zs.group.position.set(f.at.x, f.at.y + 0.34, f.at.z); local.zs.update(local.t, d.asleep && local.mode === 'play');
    local.snore.place(f.at.x, f.at.y, f.at.z, local.zT > 0 ? undefined : G.level.soundOccluded(player.head.x, player.head.z, p.x, p.z));
    local.zT = local.zT > 0 ? local.zT - dt : 0.2;
    // the camera before his face: drawing (gliding there and back) and the last scene
    let k = 0, dist = D.draw.dist, fov = D.draw.fov;
    if (local.mode === 'draw') k = ease(local.draw.k); else if (fin) { k = 1; dist = D.finale.dist; fov = D.finale.fov; }
    else if (local.pull > 0) { local.pull = Math.max(0, local.pull - dt / D.draw.glide); k = ease(local.pull); }
    if (k > 0) {
      const to = _a.copy(f.at).addScaledVector(f.dir, dist), side = fin ? -0.13 - Math.max(0, 2.2 - camera.aspect) * 0.24 : 0;   // the last scene: the face left of the card
      _m.lookAt(to, f.at, UPV); const q = new THREE.Quaternion().setFromRotationMatrix(_m);
      if (side) { _b.set(1, 0, 0).applyQuaternion(q); to.addScaledVector(_b, -side); }
      const inv = camera.parent.matrixWorld.clone().invert();
      camera.position.lerp(to.applyMatrix4(inv), k);
      camera.quaternion.slerp(q.premultiply(camera.parent.getWorldQuaternion(new THREE.Quaternion()).invert()), k);
      camera.updateMatrixWorld();
    }
    const want = 75 + (fov - 75) * k;
    if (!G.inVR && Math.abs(camera.fov - want) > 0.01) { camera.fov = want; camera.updateProjectionMatrix(); }
  },
  frame(dt) {
    const p = guard(), d = local.doze, { ui } = local, B = p.fig.bones, t = local.t, fin = local.mode === 'fin' && local.fin.seated;
    // after the game has moved his bones (systems/style.js): the head of a sleeper, his breath, his nose
    if (d.asleep || d.state === 'drowsy' || fin) {
      const ph = d.phase, breath = d.asleep ? (ph.part === 'in' ? ph.k : ph.part === 'hold' ? 1 : ph.part === 'out' ? 1 - ph.k : 0) : 0;
      let rx = fin ? 0.02 : 0.2 + breath * 0.09, rz = fin ? 0 : 0.1, ry = 0;
      if (d.state === 'drowsy') rx = -0.1 + 0.25 * Math.sin(Math.min(1, d.t / D.doze.drowsy) * Math.PI * 3);
      const tw = local.draw && local.draw.twitch;
      if (tw > 0) { ry = Math.sin(t * 38) * (tw > D.draw.twitch.warn ? 0.05 : 0.018); rz += Math.sin(t * 31) * (tw > D.draw.twitch.warn ? 0.03 : 0.01); }
      if (local.mode === 'draw' && !tw) { rx = 0.2; rz = 0.04; }   // still under the pencil
      if (fin) { const q = local.fin.t; ry = q > 1.7 && q < 2.6 ? Math.sin((q - 1.7) / 0.9 * Math.PI * 2) * 0.28 : 0; rz = q > 2.7 ? 0.07 : 0; }
      B.head.rotation.set(rx, ry, rz);
      B.torso.scale.y = 1 + 0.012 + breath * 0.035;
    }
    if (!G.active) { if (!(local.fin && local.fin.card)) ui.hideHud(); ui.startCard(local.ready && !$('start').disabled, local.started); if (local.fin && local.fin.card) hudNow(ui, p, d); return; }
    hudNow(ui, p, d);
  },
};

function hudNow(ui, p, d) {
  const { player } = G, h = player.head, playing = local.mode === 'play' && G.caughtT < 0, items = {};
  const to = (x, z) => turn(Math.atan2(-(x - h.x), -(z - h.z)) - player.yaw);
  for (const it of local.items) items[it.id] = { state: it.state, a: to(it.L.x, it.L.z), near: Math.max(0, 1 - Math.hypot(it.L.x - h.x, it.L.z - h.z) / 14), beat: Math.exp(-it.since * 6) };
  const g = T.guard, up = d.state === 'up' || d.state === 'waking';
  const text = d.state === 'asleep' ? (d.wake > 0.55 ? g.stirs : d.snoring ? g.snoring : g.asleep) : d.state === 'waking' ? g.waking : d.state === 'drowsy' ? g.drowsy
    : p.state === 'chase' ? g.sees : p.state === 'task' ? g.up : g.seeks;
  const A = local.act;
  let act = null;
  if (playing && A) {
    act = { text: A.text };
    if (A.kind === 'catch') { const L = A.it.L, c = A.it.catch, since = offBeat(local.t, L.period, L.at); act = { text: A.text, color: '#' + L.color.toString(16).padStart(6, '0'), beat: since <= 0 ? Math.max(0, 1 + since / Math.min(0.55, L.period / 2)) : Math.max(0, 1 - since / 0.16), hits: c.hits, need: L.hits }; }
  }
  let says = null;
  if (local.mode === 'fin') { if (local.fin.said && local.fin.t < D.finale.line + 6) says = [G.guardName || S.guard.name, G.voices.keyText(local.fin.key)]; }
  else if (G.guardLineT > 0 && G.guardSaid) says = [G.guardName, G.guardSaid];
  ui.frame({
    guard: { text, k: d.state === 'up' ? Math.max(p.meter, p.state === 'task' ? 0.15 : p.state === 'chase' ? 1 : 0.5) : d.wake, up }, items,
    van: held().length || inVan() === 3 ? { a: to(CFG.dropZone.x, CFG.dropZone.z) } : null,
    tip: local.tip ? { text: local.tip, kind: local.tipKind } : null, says, act, cover: playing && held().length ? { on: local.covered } : null,
  });
}
