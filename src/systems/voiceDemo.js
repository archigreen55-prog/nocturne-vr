// The demo «Голос рухає» (?demo=voice): one player rolls a piano out of the house, and it rolls only while the player is
// heard; the guard hears the same. A trial of one rule, on a page of its own: systems/index.js loads this file only with
// ?demo=voice, and settings.js gives the page a storage of its own (no stars, no money, no settings of the game change).
//
// Who does what, so that the rule can move to another house:
//   game/voiceMove.js     how loud -> how fast (no house, no page)
//   game/cart.js          the heavy thing on wheels (needs only a «push this circle out of the walls» function)
//   config/voiceDemo.js   every number; `houses` = where the thing waits, the way out, the guard's round
//   world/piano.js, audio/wheelSfx.js, ui/voiceDemoUi.js   how it looks and sounds, the page over the game
//   this file             puts them together: the round, the keys, the waves, the guard's temper, the end
import { CFG } from '../config/index.js';
import { S } from '../i18n/index.js';
import { MAPS } from '../world/maps.js';
import { buildPiano } from '../world/piano.js';
import { VoiceMove, swingOf } from '../game/voiceMove.js';
import { Cart } from '../game/cart.js';
import { barEdges } from '../audio/mic.js';
import { WheelVoice } from '../audio/wheelSfx.js';
import { VoiceDemoUi } from '../ui/voiceDemoUi.js';
import { saveSetting } from '../settings.js';
import { G, $ } from './state.js';
import { fx } from './messages.js';
import { ctl } from './controls.js';
import { newRound } from './contract.js';
import { ensureMic } from './micAuto.js';
import { goPage } from './menu.js';

const D = CFG.voiceDemo, T = S.voiceDemo;
const RANK = { whisper: 1, voice: 2, shout: 3 };
const OPEN = 95 * Math.PI / 180;   // a door swung open (world/level.js)
const local = {
  house: null, rule: null, cart: null, piano: null, ui: null, wheels: null, resolve: null,
  hold: true, started: false, ended: false, endT: 0, played: false,
  top: null, waveT: 0, waveKind: null, calmT: 0, silentT: 0, stuckT: 0, shown: 0, tip: null, tipT: 0,
  tilt: 0, tiltV: 0, was: 0, shake: 0, t: 0,
  who: null, climber: null, climbT: 0, pressT: 0, gx: 0, gz: 0, lift: 0,
};

// ---------- which systems of the game this page runs ----------
// left out: everything that is progress, money, story or another way to play
const OUT = new Set(['net', 'tutorial', 'traps', 'distract', 'campaign', 'levelStars', 'howCard', 'levelHints', 'travel', 'startLine', 'puddles', 'board',
  'goBanner', 'progressCode', 'story', 'humanGuard', 'yardGuide']);
const INIT_ONLY = new Set(['economy']);   // the menu asks it for a wallet (the demo's own, empty)

export function demoSystems(all) {
  prepare();
  const out = [];
  for (const s of all) {
    if (OUT.has(s.id)) continue;
    if (INIT_ONLY.has(s.id)) out.push({ id: s.id, init: s.init.bind(s) });
    else if (s.id === 'contract') out.push({ id: s.id, init: s.init.bind(s), act: s.act.bind(s) });   // its result board: the demo has an end of its own
    else out.push(s);
    if (s.id === 'controls') out.push(voiceDemo);   // right after the controls of the frame, before running and walking
  }
  return out;
}

// before anything is built: the house of the demo, with nothing to steal in it and the demo's guard
function prepare() {
  for (const id of Object.keys(MAPS)) if (!D.houses[id]) delete MAPS[id];
  for (const [id, m] of Object.entries(MAPS)) {
    const build = m.build;
    m.build = () => { const L = build(); L.items = []; L.guard = { ...(L.guard || {}), ...D.houses[id].guard }; return L; };
  }
  saveSetting('difficulty', D.guard.difficulty);   // the demo's own storage (settings.js)
  CFG.contracts = [{ id: 'voiceDemo', name: T.contract, brief: T.brief, goal: { item: T.piano }, bonus: 'none', mods: { noClock: true } }];
}

// ---------- the round ----------
// contract.js newRound() puts the game back to «at the van»; from there the demo's round begins at once, at the piano
function begin() {
  const { round, loot, board, player, alert, lurkers, guards } = G, C = local.house.cart;
  if (local.ui) local.ui.hideEnd();
  CFG.run.shoutFull = false; CFG.run.habits = []; CFG.run.gateWatch = null;   // a shout brings him running; the alarm is only for being seen
  for (const g of guards) g.reset();
  alert.reset();
  for (const it of loot.items) { it.gone = true; it.mesh.visible = false; }
  for (const l of lurkers) l.env.asleep = () => true;
  board.mesh.visible = false; board.mesh.position.y = -50;   // no board: nor a finger or a click that finds it
  local.cart.place(C.x, C.z, C.yaw);
  local.rule.reset();
  const [x, z] = local.cart.handle;
  player.teleport(x, z, C.yaw);
  Object.assign(local, { hold: true, ended: false, played: false, top: null, waveT: 0, waveKind: null, calmT: 0, silentT: 0, stuckT: 0, shown: 0, tip: null, tipT: 0, tilt: 0, tiltV: 0, was: 0, climber: null, climbT: 0, pressT: 0 });
  round.phase = 'heist'; round.t = 0;
  G.flashT = 0;
}
function again() {
  G.scream.stop && G.scream.playing && G.scream.stop();
  newRound();
  begin();
  G.start.play();   // the same tap: the mouse is captured, a set-up microphone goes on — no menu, no calibration
}
function end() {
  const R = G.round.result;
  local.ended = true; local.endT = 0; local.started = false;
  G.flashT = 0;
  if (local.wheels) local.wheels.set(0, { x: 0, y: 0, z: 0 }, 0);
  // out of play first: letting the mouse go is no pause here (systems/desktop.js)
  G.playingDesktop = false;
  $('crosshair').style.display = 'none';
  if (G.touch) { G.touch.reset(); $('touch').hidden = true; if (G.hud) G.hud.show(false); }
  if (document.pointerLockElement) document.exitPointerLock();
  local.ui.end({ won: R.kind === 'left', time: R.time, top: local.top });
}
function home() {
  newRound(); begin();
  document.body.classList.remove('phone-playing');
  $('overlay').style.display = 'flex';
}

// ---------- the voice ----------
const micOff = () => G.mic.noMic;
function mute() {
  const { mic } = G;
  if (!mic.noMic && !mic.calibrated && mic.state !== 'on') { say(T.mute.none, '', 3); return; }
  mic.setNoMic(!mic.noMic);
  for (const t of mic.stream ? mic.stream.getTracks() : []) t.enabled = !mic.noMic;   // off = the device gives nothing but zeros
  if (!mic.noMic) ensureMic({ ask: true });
  say(mic.noMic ? T.mute.on : T.mute.off, '', 2);
  G.start.refresh();
}
const button = () => {
  const { keys } = G, P = local.ui.pressed;
  return keys.any('KeyX') || P.shout ? 'shout' : keys.any('KeyZ') || P.whisper ? 'whisper' : null;
};
function listen(dt) {
  const { mic, breath, scream, round } = G, free = !breath.holding && G.caughtT < 0;   // a held breath: not a sound
  const live = mic.live && free && !scream.playing;
  local.rule.update(dt, { live, level: mic.level, whispering: mic.whispering, swing: live ? swingOf(mic.hist) : 0, bar: live ? mic.barPos(mic.env) : 0, button: free ? button() : null });
  const { kind, loud } = local.rule;
  if (kind && (!local.top || loud > local.top.loud)) local.top = { kind, loud, t: round.t };
}
// What the guard hears (systems/heist.js asks here instead of its own voice rule): exactly what moves the thing — a wave
// at the first sound, or when it gets louder, then one every so often while it lasts.
function waves(dt, micLive, shout) {
  const { round, noise, player, scream } = G, k = local.rule.kind;
  if (shout && micLive) { round.shouts++; scream.onShout(round.t); }   // the replay: only this device's own voice, in memory
  local.waveT -= dt;
  if (!k) return;
  if (local.waveT > 0 && RANK[k] <= RANK[local.waveKind]) return;
  const W = D.waves[k];
  local.waveT = W.every; local.waveKind = k;
  noise.emit(player.head.x, player.head.z, local.rule.between(k, local.rule.loud, W.radius), k, { who: player, wallK: W.wallK ?? null });
  if (k === 'shout') fx('shout');
}

// ---------- the thing ----------
const near = () => { const [x, z] = local.cart.handle, h = G.player.head; return Math.hypot(h.x - x, h.z - z) < D.cart.grab; };
function hands() {
  if (G.patrol.state === 'chase' && local.hold) { local.hold = false; say(T.hint.run, '', 3, true); }   // seen: both hands free
  if (!ctl.interact) return;
  if (local.hold) { local.hold = false; ctl.interact = false; }
  else if (near() && G.patrol.state !== 'chase') { local.hold = true; ctl.interact = false; G.player.runSpeed = 0; }
}
function roll(dt) {
  const { player, move, touch, keys } = G, cart = local.cart;
  if (!local.hold) { cart.moved = 0; cart.blocked = false; return; }
  const want = Math.hypot(move.x, move.y) > 0.15;
  cart.push(dt, move, player.yaw, local.rule.speed);
  // the hands are on the bar: the legs go where it goes, never faster
  const [x, z] = cart.handle, h = player.head;
  player.rig.position.x += x - h.x; player.rig.position.z += z - h.z; player.vel.set(0, 0);
  move.x = move.y = 0;
  keys.spaceRun = false; if (touch) { touch.runWant = false; touch.runSince = null; }
  local.silentT = want && !local.rule.kind ? local.silentT + dt : 0;
  local.stuckT = want && local.rule.speed > 0.1 && cart.blocked ? local.stuckT + dt : 0;
}
// Closed doors: the thing nudges them open (they creak, he may hear that); nobody shuts one on it.
function doors() {
  const { level, patrol } = G, cart = local.cart, L = D.cart.length / 2, ax = -Math.sin(cart.yaw), az = -Math.cos(cart.yaw);
  for (const d of level.doors) {
    if (d.locked || d.window) continue;
    const dx = d.cx - cart.x, dz = d.cz - cart.z, along = dx * ax + dz * az, side = Math.abs(dx * az - dz * ax);
    const shut = !d.open || Math.abs(d.target) < 0.05;
    if (!shut) continue;
    const inside = Math.abs(along) < L + 0.25 && side < 0.75;
    if (inside && Math.abs(d.angle) > 0.05) { d.target = Math.sign(d.angle) * OPEN; continue; }
    if (cart.moved > 0 && Math.abs(along) < L + D.cart.doorAhead && side < 0.7 && !d.open) {
      d.lastUser = 'player'; patrol.brain.noticedDoors.add(d);   // he hears it; the open door later is no news of its own
      d.toggle(cart.x, cart.z, D.cart.doorTime);
    }
  }
}
// The guard and the thing: it stands in his way, he walks round it; where there is no way round (a doorway, the
// corridor) he climbs over it, so it is a shield for a moment, not for ever.
const GUARD_R = 0.28;
function keepApart(dt) {
  for (const g of G.guards) {
    const [x, z] = local.cart.keepOut(g.x, g.z, GUARD_R + 0.03), touches = x !== g.x || z !== g.z;
    if (g === local.climber) { if (!touches || (local.climbT += dt) > 3) { local.climber = null; g.group.position.y = g.y; } else continue; }
    local.pressT = touches && g.path.length && Math.hypot(g.x - local.gx, g.z - local.gz) < 0.35 * dt ? local.pressT + dt : 0;
    [local.gx, local.gz] = [g.x, g.z];
    if (local.pressT > D.guard.climbAfter) { local.climber = g; local.climbT = local.pressT = 0; continue; }
    const [ox, oz] = local.cart.keepOut(g.x, g.z, GUARD_R);
    if (ox !== g.x || oz !== g.z) [g.x, g.z] = local.resolve(ox, oz, GUARD_R);
  }
}
function look(dt) {
  const { cart, piano } = local, v = dt > 0 ? cart.moved / dt : 0;
  local.t += dt;
  // it leans back as it starts and nods as it stops; while it rolls it trembles
  local.tiltV += ((v - local.was) * 0.55 - local.tilt * 90 * dt - local.tiltV * 7 * dt);
  local.was = v;
  local.tilt = Math.max(-0.05, Math.min(0.05, local.tilt + local.tiltV * dt));
  local.shake += (Math.min(1, v / 1.2) - local.shake) * Math.min(1, dt * 8);
  const k = local.shake, t = local.t;
  piano.body.rotation.set(local.tilt + Math.sin(t * 31) * 0.004 * k, 0, Math.sin(t * 23 + 1) * 0.009 * k);
  piano.body.position.y = Math.abs(Math.sin(t * 27)) * 0.006 * k;
  piano.group.position.set(cart.x, 0, cart.z);
  piano.group.rotation.y = cart.yaw;
  for (const w of piano.wheels) w.rotation.x -= cart.moved / 0.065;
  cart.bounds(local.box);
  // the guard on top of it
  local.lift += ((local.climber ? D.cart.height : 0) - local.lift) * Math.min(1, dt * 9);
  if (local.lift > 0.01) for (const g of G.guards) if (g === local.climber || !local.climber) g.group.position.y = g.y + local.lift;
  if (!local.wheels || !local.wheels.ok) { if (v > 0) local.wheels = new WheelVoice(); }
  if (local.wheels) local.wheels.set(v, { x: cart.x, y: 0.2, z: cart.z }, dt);
}

// ---------- the guard's temper ----------
// noise alone never fills the alarm; after a chase he calms down, so the round goes on
function temper(dt) {
  const { alert, guards } = G;
  if (!alert.full) { local.calmT = 0; return; }
  local.calmT = guards.some((g) => g.state === 'chase' || g.visible) ? 0 : local.calmT + dt;
  if (local.calmT < D.guard.calmAfter) return;
  alert.full = false; alert.cause = ''; alert.suspicion = D.guard.calmTo;
  say(T.hint.calm, '', 4);
}

// ---------- what the screen says ----------
function say(main, sub = '', secs = 2, bad = false) { local.tip = { main, sub, bad }; local.tipT = secs; }
function tip() {
  if (local.tipT > 0) return local.tip;
  const { mic } = G, phone = !!G.touch, voice = mic.live || (mic.calibrated && !mic.noMic && ['off', 'pending'].includes(mic.state)), H = T.hint;   // (set up: it opens a moment after «Грати»)
  const go = voice ? { main: H.speak, sub: H.speakSub(phone) } : { main: H.press(phone), sub: H.pressSub(phone) };
  if (local.hold && local.shown < D.hint.first && local.cart.rolled < 2) return go;   // the first seconds: the one thing to know
  if (!local.hold) return near() && !phone && !G.alert.full ? { main: '', sub: T.grabHint } : null;
  if (local.silentT > D.hint.silent) return go;
  if (local.stuckT > 1) return { main: '', sub: H.stuck };
  return null;
}
// the way still to go along the house's route, and which way that is from where the player looks
function way() {
  const R = local.house.route, { cart } = local, h = G.player.head;
  const turnTo = (x, z) => { const a = Math.atan2(-(x - h.x), -(z - h.z)) - G.player.yaw; return Math.atan2(Math.sin(a), Math.cos(a)); };
  if (!local.hold) { const [x, z] = cart.handle; return { to: 'piano', m: Math.hypot(x - h.x, z - h.z), turn: turnTo(x, z) }; }
  let best = 0, bestD = Infinity, left = 0;
  for (let i = 0; i < R.length - 1; i++) {
    const [ax, az] = R[i], bx = R[i + 1][0] - ax, bz = R[i + 1][1] - az, l2 = bx * bx + bz * bz;
    const t = Math.max(0, Math.min(1, ((cart.x - ax) * bx + (cart.z - az) * bz) / l2)), d = Math.hypot(ax + bx * t - cart.x, az + bz * t - cart.z);
    if (d < bestD - 1e-6) { bestD = d; best = i; left = (1 - t) * Math.sqrt(l2); }
  }
  for (let i = best + 1; i < R.length - 1; i++) left += Math.hypot(R[i + 1][0] - R[i][0], R[i + 1][1] - R[i][1]);
  const n = left && Math.hypot(R[best + 1][0] - cart.x, R[best + 1][1] - cart.z) < 0.9 && best + 2 < R.length ? best + 2 : best + 1;
  return { to: 'van', m: left, turn: turnTo(R[n][0], R[n][1]) };
}

// the guard in one line: what he is up to, how much he suspects, what he says
function guardLine() {
  const { alert, guards, patrol } = G;
  const mood = guards.some((g) => g.state === 'chase' || g.visible) ? 'sees' : alert.full || ['hunt', 'look', 'investigate'].includes(patrol.state) ? 'seeks' : alert.suspicion > 25 ? 'wary' : 'calm';
  return { mood, k: alert.full ? 1 : alert.suspicion / 100, says: G.guardLineT > 0 ? G.guardSaid || '' : '' };
}

export const voiceDemo = {
  id: 'voiceDemo',
  init() {
    const { level, scene, alert } = G;
    local.house = D.houses[level.id];
    local.rule = new VoiceMove(D.rule, barEdges());
    local.resolve = level.resolve.bind(level);
    const body = level.resolveBody.bind(level);
    local.cart = new Cart(D.cart, local.resolve);
    // the thing stands in the way: of the player on foot and of the guard
    const past = () => local.climber && local.who === local.climber;
    level.resolve = (x, z, r, y) => { [x, z] = local.resolve(x, z, r, y); return past() ? [x, z] : local.resolve(...local.cart.keepOut(x, z, r), r, y); };
    level.resolveBody = (x, z, r, y) => { [x, z] = body(x, z, r, y); return past() ? [x, z] : body(...local.cart.keepOut(x, z, r), r, y); };
    for (const g of G.guards) { const update = g.update.bind(g); g.update = (...a) => { local.who = g; try { return update(...a); } finally { local.who = null; } }; }
    local.piano = buildPiano(D.cart);
    scene.add(local.piano.group);
    // and between eyes: crouched behind it, you are hidden
    local.box = { minX: 0, minZ: 0, maxX: 0, maxZ: 0, h: D.cart.height, top: D.cart.height };
    level.furniture.push(local.box);
    const add = alert.add.bind(alert);
    alert.add = (points, x, z) => add(Math.max(0, Math.min(points, D.guard.suspicionMax - alert.suspicion)), x, z);
    alert.onFull = () => { G.round.alarmed = true; fx('alarm'); };   // no siren: the microphone would hear it; no «run to the van» either
    G.voiceWaves = waves;
    // the noise floor learns the room, not the breath that rolls the piano (systems/world.js sets `hold` just before)
    const { mic } = G, listenOn = mic.update.bind(mic);
    mic.update = (dt) => { if (G.active && local.rule.voicing) mic.hold = true; return listenOn(dt); };
    if (!G.touch) G.wrist.mesh.visible = false;   // the game's panel on a computer: its clock and goal are not the demo's
    window.__voiceDemo = { local, begin, again, mute, way };   // the tests
    local.ui = new VoiceDemoUi({ phone: !!G.touch, zones: barEdges(), on: {
      play: () => { local.started = true; G.start.play(); },
      setup: () => { if (G.mic.noMic) mute(); if (G.mic.calibrated) goPage('mic'); else $('askyes').click(); },   // the first-run card's «Так»: allows the microphone and starts the calibration
      again, home, mute, replay: () => G.scream.play(),
    } });
    addEventListener('keydown', (e) => {
      if (!local.ui.ended || e.repeat || local.endT < D.end.focusAfter || !['Enter', 'NumpadEnter', 'Space'].includes(e.code)) return;
      e.preventDefault(); again();
    });
    begin();
  },
  pre() {
    if (G.round.phase === 'ready') begin();   // «Новий раунд» (N, the phone's pause)
    G.keys.take('KeyR');                      // no way back to the van in one key
  },
  act(dt) {
    const { round, keys, active } = G;
    if (keys.take('KeyM') && active) mute();
    if (!active || round.phase !== 'heist' || G.caughtT >= 0) { local.cart.moved = 0; return; }
    round.t += dt; local.shown += dt; local.tipT -= dt;
    listen(dt);
    hands();
    roll(dt);
    doors();
  },
  world(dt) {
    const { touch, player, round } = G;
    if (touch && G.playingDesktop) {
      touch.setContext({ interact: local.hold ? T.act.drop : near() ? T.act.grab : null, door: !touch.el.door.hidden, crouched: player.virtualCrouch, breath: G.breath });
    }
    if (!G.active || round.phase !== 'heist') return;
    keepApart(dt);
    temper(dt);
    const Z = CFG.round.vanZone;
    if (G.caughtT < 0 && Math.hypot(local.cart.x - Z.x, local.cart.z - Z.z) < Z.r) round.finish('left');
  },
  result() { if (G.round.phase === 'result' && !local.ended) end(); },
  present(dt) { look(dt); },
  frame(dt) {
    const { mic, scream, start } = G, ui = local.ui, playing = G.playingDesktop && !G.paused && !local.ended;
    ui.update(playing ? { on: true, way: way(), tip: tip(), guard: guardLine(), kind: local.rule.kind, loud: local.rule.kind ? local.rule.loud : mic.live ? mic.barPos(mic.env) : 0, micOff: micOff() } : { on: false });
    if (local.ended) {
      local.endT += dt;
      ui.canReplay(!!scream.best);
      if (!local.played && local.endT > D.end.replayAfter && !scream.pending && !scream.busy) { local.played = true; if (scream.best) scream.play(); }
    } else if (!playing && start) {
      // (set up = it also knows how loud the game's own sound is in it: from loud speakers the wheels' squeak could pass for a voice)
      ui.startCard({ ready: !$('start').disabled, started: local.started, calibrated: mic.calibrated && mic.bleedMeasured, noMic: mic.noMic, busy: mic.state === 'on' && $('calbtn').disabled });
    }
  },
};
