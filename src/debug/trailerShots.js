// The trailer's shots (src/debug/trailer.js runs them; tools/capture-trailer.mjs renders them). Each one stages a
// moment of a real round through the game's own systems: a level started as the menu starts it, the player's own
// controls (keys, the microphone's level), the guards and the noise doing what they do. A shot may cut into the
// middle of a round (the player and a guard placed where the moment begins); from there the game plays it.
//
// A shot: { name (stable: scripts refer to it), secs, map ('dacha' | 'mansion'), hud ('clean' | 'off' | 'full'),
//   hide (['clock']: not shown), focus ('mic': the microphone block big, in the lower third), bright (the game's own
//   display brightness step, 0 = its default … 4, the top: src/debug/trailer.js; the night shots use the top step),
//   what (one line for the list), setup(T) (stage it; may run game time), update(T, t, dt) (before each frame: t = the shot's second) }
// T: src/debug/trailer.js api() — T.play({ level, difficulty }), T.at(x, z, yaw, pitch), T.keys(...), T.press(code),
// T.db (the microphone's level, dB), T.guardAt(x, z, heading), T.cam ({ pos, look, fov } or null), T.tall (a vertical
// frame), T.when(t, s), T.facts.
//
// Places (metres; +X east, -Z north): the dacha's house is x -10..10, z -14..0 (front door x 0, z 0); the hall
// x -2..3 z -5..0; the corridor z -7..-5; the living room x -2..5 z -14..-7 (the armchair -0.9, -12.6, the
// fireplace 1.5, -12.9); the gate x 2.4..3.6 at z 9; the van at 8, 11 (rear north), the drop ring 8, 10.2.
// The mansion: x -13..13, z -18..0; the alley with the van east of it (van 16.5, -6.4).
import { move, ease } from './trailer.js';
import { RemotePlayer } from '../net/remotePlayer.js';
import { travelShow } from '../systems/travel.js';
import { useDoor, nearestDoor } from '../systems/doors.js';
import { goPage } from '../systems/menu.js';
import { S } from '../i18n/index.js';
import { CFG } from '../config/index.js';
import { clipLoudness } from '../audio/scream.js';
import { audioContext } from '../audio/audio.js';

// the player's eyes turn toward the next of the way's points (gain: how much of the turn a frame), and walk there
export function steer(T, way, gain, pitch) {
  const P = T.G.player.head;
  while (way.length > 1 && Math.hypot(way[0][0] - P.x, way[0][1] - P.z) < 0.4) way.shift();
  const w = way[0], want = T.yawTo(P.x, P.z, w[0], w[1]), y = T.G.player.lookYaw;
  T.look(y + Math.atan2(Math.sin(want - y), Math.cos(want - y)) * gain, pitch);
}

// a door opened the quiet way (a slow swing makes no creak), away from where the player stands
export function openDoor(x, z) {
  const d = nearestDoor(x, z, 2.5);
  if (d && Math.abs(d.angle || 0) < 0.3) useDoor(d, null, 3.5);
  return d;
}

// the lines the game says once a round (T.pastLine): Petrovych's «Ну що, хато, подрімаємо?» is dacha-sneak's (he goes to
// nap), the crew's start line go-banner's (the start); every other shot begins after them
export const houseLine = (G) => G.guardLineT > 0 && G.guardSaid === S.guard.say.house;
export const crewLine = (G) => G.crewLineT > 0 && !!G.crewLine;

export const silence = -62, whisper = -46, voice = -30, shout = -14;   // the trailer profile's calibration: whisper -48, normal -30, shout -21

// the result board (the game hangs it in the air in front of the player, at the van): the camera stays where the eyes
// are and turns to the board, the lens so a part of it fills the frame. region: that part of the board's picture, in
// its canvas px [u0, v0, u1, v1] (ui/board.js draws it 1024 x 640; default: all of it). Vertical: the board is the
// picture (the HUD steps aside); the part spans the promo kit's safe box above the subtitle band (src/debug/trailer.js):
// x 60…960 (900 of 1080 px, the box's width and centre), its centre at y cy of 1920 (724: the box above the band).
// Horizontal: 96% of the width or 76% of the height, the HUD over it as before.
export function boardCam(T, region, cy = 724) {
  const { G } = T, b = G.board;
  // only this shot's own result (src/debug/trailer.js: a board left from before the shot is not drawn)
  if (G.round.phase !== 'result' || !T.resultSeen || !b.floating || !b.mesh.visible) { T.cam = null; document.body.classList.remove('trailer-hudcut'); return; }
  const BW = b.canvas.width, BH = b.canvas.height, [u0, v0, u1, v1] = region || [0, 0, BW, BH];
  const p = b.mesh.geometry.parameters;
  const c = G.camera.getWorldPosition(G.camera.position.clone());
  const m = b.mesh.localToWorld(b.mesh.position.clone().set(((u0 + u1) / 2 / BW - 0.5) * p.width, (0.5 - (v0 + v1) / 2 / BH) * p.height, 0));
  const rw = (u1 - u0) / BW * p.width, rh = (v1 - v0) / BH * p.height, d = c.distanceTo(m), aspect = innerWidth / innerHeight;
  const fw = T.tall ? 900 / 1080 : 0.96, fh = T.tall ? 1 : 0.76;
  const tanW = (rw / 2 / fw) / d / aspect, tanH = (rh / 2 / fh) / d;
  T.cam = { pos: [c.x, c.y, c.z], look: [m.x, m.y, m.z], fov: 2 * Math.atan(Math.max(tanW, tanH)) * 180 / Math.PI, offsetX: T.tall ? (540 - 510) / 1080 : 0, offsetY: T.tall ? 0.5 - cy / 1920 : 0 };
  document.body.classList.toggle('trailer-hudcut', T.tall);
}
// the part of the result board with the scream: its line («Ось як ти кричав о 0:03», centred over the buttons) and the
// button that plays it (ui/board.js: the 'play' button; the line stands ~32 px over the buttons, its font by the board's
// layout). Small text on a phone: this part is drawn bigger than the whole board would be (~1.6–1.8x)
function screamRegion(b) {
  const pl = (b.buttons || []).find((x) => x.id === 'play');
  if (!pl) return null;
  const g = b.g;
  g.save(); g.font = pl.w < 400 ? 'bold 24px system-ui, sans-serif' : 'bold 30px system-ui, sans-serif';
  const half = g.measureText(S.board.res.screamAt('0:00')).width / 2;
  g.restore();
  const cx = b.canvas.width / 2;
  return [Math.min(pl.x, cx - half) - 14, pl.y - 70, Math.max(pl.x + pl.w, cx + half) + 14, pl.y + pl.h + 12];
}
const mix4 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

// The voice in the microphone for the caught shot's scream replay. A capture has no microphone; the game's scream
// recorder (audio/scream.js) keeps the last seconds of the microphone's samples in a ring and cuts its clip from there.
// Here the samples come from a recording: --scream <a real recording> (tools/capture-trailer.mjs), or, without one, a
// clearly synthetic placeholder (a two-tone electronic beep, no voice). Resampled to the game's audio rate and brought
// up so its loudest 50 ms are at -10 dBFS (as a phone's auto-gain brings up a voice). null: no audio context.
export async function screamVoice() {
  const ctx = audioContext();
  if (!ctx) return null;
  const rate = ctx.sampleRate, max = Math.round(rate * 3);
  let samples, placeholder = false;
  if (window.__trailerScream) {
    const bin = atob(window.__trailerScream), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const buf = await new OfflineAudioContext(1, 1, rate).decodeAudioData(u8.buffer);
    samples = buf.getChannelData(0).slice(0, max);
  } else {
    placeholder = true;
    samples = new Float32Array(Math.round(rate * 1.4));
    for (let i = 0, ph = 0; i < samples.length; i++) {
      const t = i / rate, f = Math.floor(t / 0.14) % 2 ? 660 : 880;   // beep-beep, alternating, square-ish: not a voice
      ph += f / rate;
      const env = Math.min(1, t / 0.02, (1.4 - t) / 0.08);
      samples[i] = env * Math.tanh(4 * Math.sin(2 * Math.PI * ph)) * 0.5;
    }
  }
  const k = Math.pow(10, (-10 - clipLoudness(samples, rate)) / 20);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.max(-1, Math.min(1, samples[i] * k));
  return { rate, samples, placeholder };
}

// what the recorder's tap on the microphone would deliver (audio/scream.js push()): the voice from the shot's second
// `at`, silence before and after; the ring is the recorder's own (its size, its rate)
export function micTap(T, voice, at) {
  const sc = T.G.scream;
  sc.rate = voice.rate;
  // the ring full of the silence the microphone heard before the shot (the setup's time)
  sc.ring = new Float32Array(Math.ceil(voice.rate * CFG.scream.buffer)); sc.w = 0; sc.filled = sc.ring.length;
  sc.mode = 'trailer'; sc.ready = true;   // (start() leaves a recorder with a mode alone)
  T.tap = { voice, from: Math.round(at * voice.rate), n: 0 };
}
const tapSample = (T, j) => { const v = T.tap.voice, k = j - T.tap.from; return k >= 0 && k < v.samples.length ? v.samples[k] : 0; };
// the samples up to the shot's second t, into the ring
export function tapTo(T, t) {
  const end = Math.round(t * T.tap.voice.rate);
  if (end <= T.tap.n) return;
  const block = new Float32Array(end - T.tap.n);
  for (let i = 0; i < block.length; i++) block[i] = tapSample(T, T.tap.n + i);
  T.G.scream.push(block);
  T.tap.n = end;
}
// the microphone's level at second t, measured as the game measures it (audio/mic.js: the mean square of the last
// 2048 samples, in dB); digital silence reads as the trailer's silence
export function tapDb(T, t) {
  const end = Math.round(t * T.tap.voice.rate);
  let sum = 0;
  for (let j = end - 2048; j < end; j++) { const v = tapSample(T, j); sum += v * v; }
  return Math.max(silence, 10 * Math.log10(sum / 2048 + 1e-12));
}

export const SHOTS = [
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'van-arrival', bright: 4, secs: 7, map: 'dacha', hud: 'off',
    what: 'the game\'s own "on the way to the dacha" card, then the crew\'s van parked at the dacha\'s gate at night (the van itself never drives in the game)',
    setup(T) {
      T.play({ level: 'first' });
      T.at(8, 10.4, Math.PI);   // the player stands in the van's ring (behind the camera's path)
      T.sim(0.5);
    },
    update(T, t) {
      if (T.when(t, 0)) travelShow('dacha', 2.2);   // the card the game shows on the way to a house (systems/travel.js)
      // a slow dolly along the lane (vertical: from farther back, so the whole van stays in the narrow frame)
      T.cam = T.tall
        ? move({ pos: [-1, 1.5, 17.5], look: [8.6, 1.1, 11.2], fov: 62 }, { pos: [3.6, 1.4, 18.2], look: [9.6, 1.1, 11.2], fov: 62 }, t, 0.5, 7)
        : move({ pos: [-4, 1.7, 13.6], look: [8, 1.3, 12.2], fov: 55 }, { pos: [2.6, 1.6, 14.6], look: [8.4, 1.4, 11.6], fov: 55 }, t, 0.5, 7);
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'dacha-sneak', bright: 4, secs: 7, map: 'dacha', hud: 'clean',
    what: 'first person, crouched, through the dark hall and corridor to the living room\'s doorway: Petrovych, two steps away, ambles to his armchair for a nap (the player has no flashlight in the game: the only beam is the guard\'s)',
    setup(T) {
      T.play({ level: 'first' });
      T.at(0, -2.2, 0, -0.06);
      T.press('KeyC');   // crouch
      T.sim(0.3);
      T.guardAt(3.6, -11.2, Math.PI / 2);
      T.G.patrol.goTo(-1.2, -10.4);
      T.sim(0.5);
      T.way = [[0, -5.6], [1.3, -6.2], [1.5, -7.6]];
    },
    update(T, t) {
      // through the corridor; in the living room's doorway the eyes go to Petrovych, and the player stops there
      if (t < 5.0) steer(T, T.way, 0.1, -0.05);
      else { const P = T.G.player.head, g = T.G.patrol, y = T.G.player.lookYaw, want = T.yawTo(P.x, P.z, g.x, g.z); T.look(y + Math.atan2(Math.sin(want - y), Math.cos(want - y)) * (T.tall ? 0.12 : 0.06), -0.08); }
      T.keys(t < 5.6 ? 'KeyW' : '');
      T.facts.guard = T.G.patrol.state;
      if (T.G.patrol.state === 'chase') T.facts.chased = true;
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'guard-wakes', secs: 7.6, map: 'dacha', hud: 'clean', hide: ['clock'],
    what: 'level 0: Petrovych dozes in his armchair — the player talks out loud next to him — "?" — he gets up, comes to look — "!" — caught',
    setupSecs: 25,
    setup(T) {
      T.play({ level: 'rehearsal' });
      T.at(8, 10.4, Math.PI);                                   // the player waits at the van while he goes to his armchair
      for (let i = 0; i < 60 && !T.G.patrol.sitting; i++) T.sim(0.5);
      T.sim(1);
      T.facts.sitting = T.G.patrol.sitting;
      const p = T.G.patrol;
      T.at(1.4, -10.4, T.yawTo(1.4, -10.4, p.x, p.z), -0.22);   // crouched in the living room, 2.3 m from him
      T.press('KeyC');
      T.sim(0.6);
      T.facts.pastCrewLine = T.pastLine(crewLine, 8);   // the crew's start line is go-banner's: this shot begins after it
    },
    update(T, t) {
      T.db = t > 0.3 && t < 2.9 ? voice : silence;   // talking out loud next to him (ends: the cut to black, caught)
      const p = T.G.patrol;
      if (p.state === 'glance' && !T.facts.glanceAt) T.facts.glanceAt = +t.toFixed(2);
      if (!p.sitting && !T.facts.upAt) T.facts.upAt = +t.toFixed(2);
      if (p.state === 'chase' && !T.facts.chaseAt) T.facts.chaseAt = +t.toFixed(2);
      // the eyes follow him once he is up
      if (!p.sitting) { const H = T.G.player.head, want = T.yawTo(H.x, H.z, p.x, p.z), y = T.G.player.lookYaw; T.look(y + Math.atan2(Math.sin(want - y), Math.cos(want - y)) * 0.1, -0.12); }
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'mic-bar', secs: 7, map: 'dacha', hud: 'clean', focus: 'mic',
    what: 'the microphone bar: silence, whisper, voice, shout — and Petrovych, in the library two rooms away, hears the shout and comes to look (his flashlight in the doorway)',
    setup(T) {
      T.play({ level: 'first' });
      T.at(0.2, -2.0, T.yawTo(0.2, -2.0, 0.6, -9.0), -0.04);   // the hall, looking through the corridor into the living room
      T.sim(0.2);                    // in the house: the round is on
      // dacha-sneak's line (Petrovych's «Ну що, хато…»; this level's crew says nothing at the start): this shot begins after it
      T.facts.pastHouseLine = T.pastLine(houseLine);
      T.guardAt(-7.0, -10.0, 0);     // in the library, two rooms away
      T.at(0.2, -2.0, T.yawTo(0.2, -2.0, 0.6, -9.0), -0.04);
      T.sim(0.6);
    },
    update(T, t) {
      T.db = t < 0.6 ? silence : t < 2.2 ? whisper : t < 3.8 ? voice : t < 5.0 ? shout : silence;
      T.facts[T.G.mic.level] = true;
      if (T.G.round.shouts) T.facts.shouts = T.G.round.shouts;
      T.facts.guard = T.G.patrol.state;
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'guard-chase', secs: 6, map: 'dacha', hud: 'clean', hide: ['clock'],
    what: 'Petrovych spots the player in the corridor\'s night light: "!" — and runs at the camera',
    setup(T) {
      T.play({ level: 'first' });
      T.at(-1.4, -6.0, T.yawTo(-1.4, -6.0, -9.2, -6.0), -0.04);   // the corridor, by its night light, looking west at him
      T.guardAt(-9.2, -6.0, -Math.PI / 2);
      T.sim(0.2);
    },
    update(T, t) {
      const s = T.G.patrol.state;
      if (s === 'chase' && !T.facts.chaseAt) T.facts.chaseAt = +t.toFixed(2);
      if (T.G.caughtT >= 0 && !T.facts.caughtAt) T.facts.caughtAt = +t.toFixed(2);
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'caught', secs: 8, map: 'dacha', hud: 'clean', hide: ['clock'],
    what: 'a shout, Petrovych runs in, CAUGHT, the result board: the scream line, the replay plays (--scream <a real recording>; without it a synthetic placeholder beep, not a voice)',
    async setup(T) {
      T.voice = await screamVoice();
      T.play({ level: 'first' });
      if (T.voice) { micTap(T, T.voice, 0.3); T.facts.placeholder = T.voice.placeholder; }
      T.at(0.5, -6.0, T.yawTo(0.5, -6.0, -5.0, -6.0), -0.04);   // the corridor, looking west: he comes from there
      T.guardAt(-5.0, -6.0, -Math.PI / 2);
      T.sim(0.2);
    },
    update(T, t) {
      // the voice in the microphone from 0.3 s: its samples into the recorder's ring, its level is the microphone's. From
      // there it is the game's own: the level reads КРИК, the recorder cuts its clip around the shout, the guard who
      // comes marks it, the board names it and plays it once by itself, then «Ще раз послухати»
      if (T.tap) { tapTo(T, t + 1 / T.fps); T.db = tapDb(T, t); } else T.db = t > 0.3 && t < 1.1 ? shout : silence;
      const sc = T.G.scream;
      if (sc.best && !T.facts.clip) T.facts.clip = { t: +sc.best.t.toFixed(2), db: +sc.best.db.toFixed(1), heard: sc.best.heard || null };
      if (sc.playing && !T.facts.replayAt) T.facts.replayAt = +t.toFixed(2);
      // the board: all of it (the verdict across the frame); once the replay plays, the lens moves in on the scream line
      // and its button (0.7 s), so they read on a phone
      const b = T.G.board, whole = [0, 0, b.canvas.width, b.canvas.height];
      if (sc.playing && T.zoomFrom === undefined) T.zoomFrom = t;
      const near = T.zoomFrom !== undefined && screamRegion(b);
      // (the close-up high in the safe box, its top at y ~300 of 1920: the board's upper rows leave the picture)
      const k = near ? ease((t - T.zoomFrom) / 0.7) : 0;
      boardCam(T, near ? mix4(whole, near, k) : whole, 724 + (440 - 724) * k);
      if (near) T.facts.zoomRegion = near.map(Math.round);
      if (T.G.caughtT >= 0 && !T.facts.caughtAt) T.facts.caughtAt = +t.toFixed(2);
      if (T.G.round.phase === 'result') T.facts.result = T.G.round.result && T.G.round.result.kind;
      T.facts.shouts = T.G.round.shouts;
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'coop', secs: 7, map: 'dacha', hud: 'clean',
    what: 'two thieves: a friend (the game\'s own co-op figure, fed poses as the network feeds them) creeps ahead through the front door into the hall — staged on one page',
    setup(T) {
      T.play({ level: 'first' });
      T.at(0.8, 2.6, 0);
      openDoor(0, 0);                       // the front door (slowly: no creak)
      T.sim(4);
      T.facts.pastHouseLine = T.pastLine(houseLine);   // dacha-sneak's line: this shot begins after it
      T.at(0.6, 3.4, T.yawTo(0.6, 3.4, 0, -2), -0.1);
      const f = T.friend = new RemotePlayer({ id: 'friend', name: S.crew.names.rita, thief: 'rita' });
      T.G.scene.add(f.group);
      T.G.players.push(f);                  // the guards see and hear the friend as anybody in the round
      T.friendPath = [[0.2, 1.9], [0.0, 0.4], [0.0, -1.6], [-0.8, -3.6]];
      T.sim(0.3);
    },
    update(T, t) {
      const f = T.friend, P = T.friendPath, k = Math.min(P.length - 1.001, Math.max(0, t * 0.5)), i = Math.floor(k), u = k - i;
      const x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, z = P[i][1] + (P[i + 1][1] - P[i][1]) * u;
      const yaw = Math.atan2(-(P[i + 1][0] - P[i][0]), -(P[i + 1][1] - P[i][1]));
      // what the network would bring: the friend's pose, 15–20 times a second (src/net/remotePlayer.js push / update)
      if (Math.round(t * 30) % 2 === 0) f.push({ x, z, y: 0.95, fy: 0, yaw, pitch: -0.1, cr: 1, sp: 0.5, run: 0 }, performance.now());
      f.update(1 / T.fps, performance.now(), true);
      // the player follows a few steps behind
      const H = T.G.player.head, want = T.yawTo(H.x, H.z, f.head.x, f.head.z), y = T.G.player.lookYaw;
      T.look(y + Math.atan2(Math.sin(want - y), Math.cos(want - y)) * 0.1, -0.12);
      T.keys(t > 1.2 && Math.hypot(f.head.x - H.x, f.head.z - H.z) > 1.8 ? 'KeyW' : '');
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'mansion-night', bright: 4, secs: 7, map: 'mansion', hud: 'off',
    what: 'the mansion at night: up the alley along its wall to the crew\'s van under the lamp — a slow camera move (the player waits by the van, out of the frame)',
    setup(T) {
      T.play({ level: 'm8' });
      T.at(17.2, -3.0, Math.PI, 0);   // by the van, on its far side: the lamps near the player are the ones lit
      T.sim(3);
      T.steps(40);                    // the lamps fade to the player's place frame by frame (systems/mapView.js)
      T.facts.guards = T.G.guards.map((g) => [+g.x.toFixed(1), +g.z.toFixed(1)]);
    },
    update(T, t) {
      T.cam = T.tall
        ? move({ pos: [18.6, 1.4, -17.0], look: [15.4, 2.0, -5.5], fov: 64 }, { pos: [17.9, 1.7, -12.5], look: [15.8, 2.1, -4.5], fov: 64 }, t, 0, 7)
        : move({ pos: [19.2, 1.4, -17.0], look: [14.8, 2.0, -5.5], fov: 52 }, { pos: [18.4, 1.7, -12.5], look: [15.2, 2.1, -4.5], fov: 52 }, t, 0, 7);
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'loot-to-van', secs: 7, map: 'dacha', hud: 'clean',
    what: 'carrying loot out through the gate to the van: it flies into the van, «+$», the cash sound',
    setup(T) {
      T.play({ level: 'first' });
      T.at(3.0, 7.6, Math.PI);
      openDoor(3.0, 9.0);   // the gate (slowly: no creak)
      T.sim(4);
      T.facts.pastHouseLine = T.pastLine(houseLine);   // dacha-sneak's line: this shot begins after it
      // the candelabrum (small: the view stays open), picked up the player's way: in front of it, looking at it, E
      const g = T.g, ok = (x) => x.takeable && !x.twoHanded && x.state === 'rest' && x.value > 0;
      const it = g.loot.items.find((x) => x.id === 'candelabrum' && ok(x)) || g.loot.items.find(ok);
      const p = it.mesh ? it.mesh.position : it.pos;
      T.at(p.x, p.z + 0.9, 0, Math.atan2(p.y - 1.65, 0.9));
      T.sim(0.2);
      T.press('KeyE');
      T.sim(0.4);
      T.facts.item = it.name;
      T.facts.held = !!g.hands.heldItems()[0];
      T.at(1.8, 5.4, Math.PI, -0.1);   // in the garden, at the low fence's gap; then the gate, the street, the van
      T.way = [[1.8, 7.4], [3.0, 8.6], [3.0, 10.2], [8.0, 10.25]];
      T.sim(0.3);
    },
    update(T, t) {
      steer(T, T.way, 0.15, -0.16);
      T.keys('KeyW', 'Space');
      if (T.g.loot.tally().inVan > 0 && !T.facts.deliveredAt) T.facts.deliveredAt = +t.toFixed(2);
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'level-card', secs: 6, map: 'dacha', hud: 'off',
    what: 'the menu\'s Play page: the levels, the level card with its stars and time, the difficulty buttons',
    setup(T) {
      goPage('play');
      T.steps(15);
    },
    update(T, t) {
      const pick = (d) => { const b = document.querySelector(`#diffpick [data-diff="${d}"]`); if (b) b.click(); };
      // a tap on level 5 (its card: stars, goal, time), then the difficulty buttons one by one. (A level of the other
      // house would open that house's page: one page = one map.)
      if (T.when(t, 1.0)) { const b = [...document.querySelectorAll('#levelpick .lv-card')].find((x) => x.querySelector('.lv-n') && x.querySelector('.lv-n').textContent.trim() === '5'); if (b) b.click(); T.facts.level5 = !!b; }
      if (T.when(t, 2.4)) pick('easy');
      if (T.when(t, 3.6)) pick('hard');
      if (T.when(t, 4.8)) pick('medium');
      T.facts.difficulty = T.G.difficulty;
      // vertical: the panel is scaled up and scrolls (src/debug/trailer.js); after the tap, a thumb's scroll down to the
      // level's card: its top at the panel's top, so the whole card is on the screen, «Складність» under it (measured
      // once the tap has opened the level's card; never past the panel's end)
      const card = document.querySelector('#overlay .card'), info = document.getElementById('lvinfo');
      if (T.tall && card && info && t >= 1.5) {
        if (T.scrollTo === undefined) {
          let top = 0;
          for (let e = info; e && e !== card; e = e.offsetParent) top += e.offsetTop;
          T.scrollTo = Math.max(0, Math.min(card.scrollHeight - card.clientHeight, top - 6));
          const diff = document.querySelector('#overlay .pl-diff'), start = document.getElementById('start');
          const bottom = (e) => { let y = e.offsetHeight; for (; e && e !== card; e = e.offsetParent) y += e.offsetTop; return y; };
          T.facts.levelCard = { top: top - T.scrollTo, cardBottom: bottom(info) - T.scrollTo, diffBottom: diff ? bottom(diff) - T.scrollTo : null, startBottom: start ? bottom(start) - T.scrollTo : null, panel: card.clientHeight };
        }
        card.scrollTop = T.scrollTo * ease((t - 1.5) / 0.8);
      }
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'can-hit', secs: 6, map: 'dacha', hud: 'clean',
    what: 'level 5: Petrovych keeps watch on the hall bench — a can on his head: "Ouch! Who is throwing things?!" — he gets up',
    setupSecs: 25,
    setup(T) {
      T.play({ level: 'clock' });
      T.at(8, 10.4, Math.PI);
      for (let i = 0; i < 60 && !T.G.patrol.sitting; i++) T.sim(0.5);
      const g = T.g, can = g.loot.items.find((x) => x.def && x.def.kind === 'can' && x.state === 'rest' && x.takeable);
      const p = can.mesh.position;
      T.at(p.x, p.z + 0.9, 0, Math.atan2(p.y - 1.65, 0.9));
      T.sim(0.2);
      T.press('KeyE');   // the can in hand
      T.sim(0.3);
      // the crew's start line (go-banner's) and Petrovych's «Ну що, хато…» (dacha-sneak's): this shot begins after both
      T.facts.pastLines = T.pastLine([crewLine, houseLine], 18);
      T.facts.can = !!(g.hands.desk && g.hands.desk.def.kind === 'can');
      const G = T.G;
      T.at(0.0, -4.6, T.yawTo(0.0, -4.6, G.patrol.x, G.patrol.z), 0.05);   // the hall's back, behind him
      T.press('KeyC');
      T.sim(0.4);
    },
    update(T, t) {
      T.keys(t > 0.9 && t < 2.0 ? 'KeyG' : '');   // G held: the arc; let go: the throw
      if (T.G.guardLineT > 0 && T.G.guardSaid === S.throw.ouch && !T.facts.ouchAt) T.facts.ouchAt = +t.toFixed(2);
      if (!T.G.patrol.sitting && !T.facts.upAt) T.facts.upAt = +t.toFixed(2);
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'go-banner', secs: 5, map: 'dacha', hud: 'clean',
    what: 'from the van through the gate: over the chalk START line the clock starts — GO!',
    setup(T) {
      T.play({ level: 'first' });
      T.at(3.0, 10.2, 0);   // outside the gate: the clock has not started
      openDoor(3.0, 9.0);   // the gate (slowly: no creak), swung into the yard
      T.sim(4);
      T.at(5.2, 10.6, T.yawTo(5.2, 10.6, 3.0, 9.6), -0.08);   // on the street beside the van, the round not started
      T.way = [[3.0, 10.0], [3.0, 7.4], [2.6, 5.0]];
      T.sim(0.3);
      T.facts.phase0 = T.G.round.phase;
    },
    update(T, t) {
      steer(T, T.way, 0.14, -0.06);
      T.keys(...(t > 0.4 ? ['KeyW', 'Space'] : []));
      if (T.G.round.phase === 'heist' && !T.facts.goAt) T.facts.goAt = +t.toFixed(2);
    },
  },
];
