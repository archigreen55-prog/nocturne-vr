// The trailer's security-camera shots (src/debug/trailerCctv.js draws them; the owner's plan of 2026-12-08/09). The
// story, from outside: two thieves come in → whispers, the small rings end before the guard → a can falls, its ring
// reaches him, «?», his card fills amber, he gets up → split: КРИК!, the red ring hits him, «!», the card red → the
// chase down the corridor → (the `caught` shot: the board, the scream replay).
// Everything in the picture is the round's own: the levels as the menu starts them, the player on the game's own
// controls (keys, the microphone's level), the second thief the game's own co-op figure (its steps are heard as a
// friend's are), the guard's habits and hearing, the rings, the lights, the HUD's own card and microphone block.
// The cameras, their look and where the card and the microphone block stand on the screen are the trailer's.
import { Cctv, playerFigure, secondThief, walk, take, drive, headOf, thiefHead } from './trailerCctv.js';
import { steer, openDoor, houseLine, crewLine, silence, whisper, voice, shout } from './trailerShots.js';
import { CFG } from '../config/index.js';

// the player's eyes turn to a point (gain: how much of the turn a frame)
function eyesTo(T, x, z, gain, pitch) {
  const H = T.G.player.head, want = T.yawTo(H.x, H.z, x, z), y = T.G.player.lookYaw;
  T.look(y + Math.atan2(Math.sin(want - y), Math.cos(want - y)) * gain, pitch);
}
// the house's suspicion the card shows (src/game/watchers.js houseScale), for the shot's facts
const house = (G) => Math.round(Math.max(G.alert.suspicion, ...G.guards.map((g) => 100 * (g.meter || 0))));
// the item, as the game knows it
const item = (T, id) => T.g.loot.items.find((x) => x.id === id);
// a can in the player's hand, picked up the player's way (in front of it, looking at it, E): levels 3+ only
function canInHand(T) {
  const g = T.g, can = g.loot.items.find((x) => x.def && x.def.kind === 'can' && x.state === 'rest' && x.takeable);
  const p = can.mesh.position;
  T.at(p.x, p.z + 0.9, 0, Math.atan2(p.y - 1.65, 0.9));
  T.sim(0.2);
  T.press('KeyE');
  T.sim(0.3);
  return !!(g.hands.desk && g.hands.desk.def.kind === 'can');
}
// the guard in a habit of his own (guard.js CFG.guard.habits: tea, armchair) from now: a cut into the round where he
// is at it (the brain queues it as it queues it at its time)
function habitNow(T, id, x, z, heading) {
  const p = T.G.patrol;
  T.guardAt(x, z, heading);
  p.queue.length = 0;
  p.brain.queueHabit({ id, ...CFG.guard.habits[id] });
}
// the card's and the microphone block's places (shares of the cell; vertical frames keep them in the promo kit's
// safe box x 60…960, y 288…1500 of 1920 and out of the subtitle band y 1160…1380)
const card = (T, g, at, cell = 0, zoom) => ({ cell, at, zoom: zoom || (T.tall ? 2.1 : 2.4), to: headOf(g) });
const mic = (T, who, at, cell = 0, zoom) => ({ cell, at, zoom: zoom || (T.tall ? 1.75 : 2.2), to: who ? thiefHead(who) : null });

export const CCTV_SHOTS = [
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'cctv-enter', cctv: true, bright: 4, secs: 6, map: 'dacha', hud: 'clean',
    what: 'CAM 01, the yard: two thieves come in through the gate from the van — one walks (her steps: small blue rings), the player crouches slow (no rings: the game\'s quiet speed); nobody in the house heard a thing (no card)',
    setup(T) {
      T.play({ level: 'first' });
      T.at(3.0, 10.2, 0);
      openDoor(3.0, 9.0);   // the gate (slowly: no creak)
      T.sim(4);
      T.facts.pastHouseLine = T.pastLine(houseLine);   // dacha-sneak's line: this shot begins after it
      T.at(4.4, 10.9, T.yawTo(4.4, 10.9, 3.0, 9.6), -0.1);
      T.press('KeyC');   // crouched
      T.way = [[3.0, 10.0], [3.0, 7.6], [2.4, 5.6]];
      const f = T.friend = secondThief(T, 'rita');
      walk(f, [[6.4, 10.6], [3.2, 10.0], [3.1, 7.6], [2.0, 4.6]], { speed: 1.5, at: 0.6 });
      T.me = playerFigure(T);
      T.sim(0.3);
      // (no card: Petrovych is in the house, not in this picture)
      T.steps(20);   // the lamps fade to the player's new place frame by frame (systems/mapView.js): no dark first frame
      T.cctv = new Cctv(T, { layout: 'full', cams: ['yard'], night: 3 * 3600 + 12 * 60 + 40, tags: {} });
    },
    update(T, t) {
      drive(T, T.friend, t);
      if (t > 0.3) { steer(T, T.way, 0.12, -0.1); T.keys('KeyW'); }
      T.facts.house = Math.max(T.facts.house || 0, house(T.G));
      T.facts.friendSteps = (T.facts.friendSteps || 0) + (T.friend.stepNoise ? 1 : 0);
      T.facts.playerSteps = (T.facts.playerSteps || 0) + (T.G.player.stepNoise ? 1 : 0);
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'cctv-kitchen', cctv: true, bright: 4, secs: 7, map: 'dacha', hud: 'clean',
    what: 'CAM 02, the kitchen: Petrovych at the kettle (his tea habit; he hears worse there). The player whispers (the microphone block beside her: small cyan rings that end before him); the second thief takes the candelabrum off the table and carries it out behind his back. No card: he heard nothing',
    setup(T) {
      T.play({ level: 'first' });
      T.at(0.2, -1.2, Math.PI / 2, -0.05);
      T.sim(0.2);
      T.facts.pastHouseLine = T.pastLine(houseLine);
      habitNow(T, 'tea', -8.7, -3.1, Math.PI / 2);
      T.sim(1.0);
      T.at(-3.9, -0.9, T.yawTo(-3.9, -0.9, -5.2, -2.5), -0.12);
      T.press('KeyC');
      const f = T.friend = secondThief(T, 'rita');
      walk(f, [[-1.0, -1.6], [-2.8, -2.0], [-4.6, -2.2]], { speed: 0.7, crouch: true, at: 0.2 });
      T.me = playerFigure(T);
      T.sim(0.4);
      T.facts.tea = !!(T.G.patrol.queue[0] && T.G.patrol.queue[0].mask);   // at the kettle (its wait masks his hearing)
      T.steps(20);   // the lamps fade to the player's new place frame by frame (systems/mapView.js): no dark first frame
      T.cctv = new Cctv(T, { layout: 'full', cams: ['kitchen'], night: 3 * 3600 + 13 * 60 + 55, tags: {
        card: card(T, T.G.patrol, [0.07, T.tall ? 0.2 : 0.16]),
        mic: mic(T, T.G.player, T.tall ? [0.5, 0.53] : [0.62, 0.62]),
      } });
    },
    update(T, t) {
      const f = T.friend;
      drive(T, f, t);
      // at the table: the candelabrum, then back out the way it came (crouched: under the quiet speed, no steps)
      if (!f.desk && f.go.path.length === 1 && t > 1) {
        take(f, item(T, 'candelabrum'));
        walk(f, [[-4.6, -2.2], [-2.6, -1.9], [-0.6, -1.4], [1.2, -1.0]], { speed: 0.7, crouch: true, at: t + 0.5 });
        T.facts.tookAt = +t.toFixed(2);
      }
      T.db = t > 0.6 && t < 5.4 ? whisper : silence;
      eyesTo(T, f.head.x, f.head.z, 0.08, -0.12);
      T.facts[T.G.mic.level] = true;
      T.facts.house = Math.max(T.facts.house || 0, house(T.G));
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'cctv-living', cctv: true, bright: 4, secs: 8, map: 'dacha', hud: 'clean',
    what: 'CAM 03, the living room (level 3): Petrovych dozes in his armchair (his habit). The second thief carries a book out — her steps reach him: «?», his card amber. The player throws a can: its ring reaches him, the card fills, he gets up and comes to look',
    setupSecs: 12,
    setup(T) {
      T.play({ level: 'quiet' });
      T.at(0.2, -1.2, Math.PI / 2, -0.05);
      T.sim(0.2);
      T.facts.pastLines = T.pastLine([crewLine, houseLine], 18);
      T.facts.can = canInHand(T);
      habitNow(T, 'armchair', -0.55, -11.6, -Math.PI / 2);
      for (let i = 0; i < 20 && !T.G.patrol.sitting; i++) T.sim(0.25);
      T.sim(1.0);
      T.facts.sitting = T.G.patrol.sitting;
      // he sees 80° ahead of him, toward the fireplace: the thieves keep to the dark along the north wall, out of it
      T.at(0.4, -7.6, T.yawTo(0.4, -7.6, 1.3, -11.0), -0.02);   // crouched inside the doorway from the corridor
      T.press('KeyC');
      const f = T.friend = secondThief(T, 'rita');
      take(f, item(T, 'watch'));   // the wristwatch from the corridor's shelf
      walk(f, [[2.6, -6.2], [1.6, -7.5], [0.0, -8.4], [-1.3, -8.55]], { speed: 2.0, at: 0.3 });   // walking: her steps reach him
      T.me = playerFigure(T);
      T.G.noise.on((e) => { if (e.kind === 'can') T.canHeard = true; });   // (a listener: it only notes when the can's noise came)
      T.sim(0.4);
      T.steps(20);   // the lamps fade to the player's new place frame by frame (systems/mapView.js): no dark first frame
      T.cctv = new Cctv(T, { layout: 'full', cams: ['living'], night: 3 * 3600 + 15 * 60 + 10, tags: {
        card: card(T, T.G.patrol, [0.07, T.tall ? 0.2 : 0.16]),
      } });
    },
    update(T, t) { living(T, t); },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'cctv-grid', cctv: true, bright: 4, secs: 3, map: 'dacha', hud: 'clean',
    what: 'four monitors at one moment (the living room shot, 3 s in: the can flies): CAM 02 the kitchen, CAM 03 Petrovych getting up, CAM 04 the corridor, CAM 01 the yard and the van',
    setupSecs: 60,
    async setup(T) {
      const L = CCTV_SHOTS.find((s) => s.name === 'cctv-living');
      await L.setup(T);
      // the living room shot's first 4 s, run the same way (its script, then the game's time), with no drawing
      // (the game's own frames, as in the living room shot: the lamps fade by the frame; not drawn: a drawn pre-roll ran
      // the browser out of memory, software WebGL queueing every frame)
      T.noDraw = true;
      for (let i = 0; i < 3 * T.fps; i++) { living(T, i / T.fps); T.steps(1); }
      T.noDraw = false;
      T.t0 = 3;
      T.cctv.dispose();
      T.cctv = new Cctv(T, { layout: 'grid', cams: ['kitchen', 'living', 'corridor', 'yard'], night: 3 * 3600 + 15 * 60 + 14, tags: {
        card: card(T, T.G.patrol, [0.06, 0.36], 1, 1.35),
      } });
    },
    update(T, t) { living(T, t + T.t0); },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'cctv-shout', cctv: true, bright: 4, secs: 5, map: 'dacha', hud: 'clean',
    what: 'split: CAM 04 over the player\'s own eyes. Voice, then a shout (the microphone bar below): the red ring runs down the corridor to Petrovych — his card turns red, «!», the house goes red',
    setup(T) {
      T.play({ level: 'first' });
      T.at(0.2, -1.2, Math.PI / 2, -0.05);
      T.sim(0.2);
      T.facts.pastHouseLine = T.pastLine(houseLine);
      T.at(0.5, -6.0, T.yawTo(0.5, -6.0, -6.0, -6.0), -0.04);   // the corridor, looking west at him
      T.guardAt(-5.0, -6.0, Math.PI / 2);                       // his back to them, down the corridor (a shout this close: the full alarm)
      T.G.patrol.queue.length = 0;
      T.G.patrol.queue.push({ type: 'wait', t: 30, face: [-9.5, -6.0], label: '' });
      const f = T.friend = secondThief(T, 'rita');
      walk(f, [[0.1, -6.6]], { crouch: true });   // crouched beside the player, by the wall
      T.me = playerFigure(T);
      T.sim(0.3);
      T.steps(20);   // the lamps fade to the player's new place frame by frame (systems/mapView.js): no dark first frame
      T.cctv = new Cctv(T, { layout: 'split', cams: ['corridor', null], night: 3 * 3600 + 16 * 60 + 2, tags: {
        card: card(T, T.G.patrol, T.tall ? [0.07, 0.36] : [0.04, 0.3]),
        // the player's own block, in the player's own view (no line): under the subtitle band, in the safe box
        mic: { cell: 1, at: T.tall ? [0.3, 0.445] : [0.36, 0.6], zoom: T.tall ? 1.9 : 2.4, right: false },
      } });
    },
    update(T, t) {
      drive(T, T.friend, t);
      T.db = t > 0.4 && t < 1.6 ? voice : t < 2.4 && t >= 1.6 ? shout : silence;
      T.facts[T.G.mic.level] = true;
      if (T.G.alert.full && !T.facts.fullAt) T.facts.fullAt = +t.toFixed(2);
      if (T.G.patrol.state === 'chase' && !T.facts.chaseAt) T.facts.chaseAt = +t.toFixed(2);
      if (T.G.caughtT >= 0 && !T.facts.caughtAt) T.facts.caughtAt = +t.toFixed(2);
      T.facts.house = Math.max(T.facts.house || 0, house(T.G));
    },
  },
  // ---------------------------------------------------------------------------------------------------------------
  {
    name: 'cctv-chase', cctv: true, bright: 4, secs: 5, map: 'dacha', hud: 'clean',
    what: 'CAM 04 full height: after the shout, both thieves run down the corridor at the camera (orange running rings), Petrovych behind them with «!», his card red',
    setup(T) {
      T.play({ level: 'first' });
      T.at(0.2, -1.2, Math.PI / 2, -0.05);
      T.sim(0.2);
      T.facts.pastHouseLine = T.pastLine(houseLine);
      T.at(-2.2, -6.0, T.yawTo(-2.2, -6.0, -6.0, -6.0), -0.04);
      T.way = [[0.4, -6.0], [0.6, -3.6], [0.6, -0.6]];
      T.guardAt(-7.6, -6.0, Math.PI / 2);
      const f = T.friend = secondThief(T, 'rita');
      walk(f, [[-1.2, -5.5]]);
      T.me = playerFigure(T);
      T.sim(0.2);
      T.db = shout;                // the shout (the split's): the full alarm, he turns and sees them
      T.sim(0.5);
      T.db = silence;
      T.sim(0.4);
      T.facts.full0 = !!T.G.alert.full;
      T.steps(20);   // the lamps fade to the player's new place frame by frame (systems/mapView.js): no dark first frame
      T.cctv = new Cctv(T, { layout: 'full', cams: ['corridor'], night: 3 * 3600 + 16 * 60 + 5, tags: {
        card: card(T, T.G.patrol, [0.07, T.tall ? 0.2 : 0.16]),
      } });
    },
    update(T, t) {
      const f = T.friend;
      // down the corridor at the camera, then right into the hall (out of the picture under the camera's side)
      if (T.when(t, 0.2)) walk(f, [[-1.2, -5.5], [0.9, -5.6], [1.3, -3.4], [1.3, -0.6]], { speed: FAST * 0.95, run: true });
      drive(T, f, t);
      if (t > 0.35) { steer(T, T.way, 0.3, -0.04); T.keys('KeyW', 'Space'); }
      if (T.G.patrol.state === 'chase' && !T.facts.chaseAt) T.facts.chaseAt = +t.toFixed(2);
      if (T.G.caughtT >= 0 && !T.facts.caughtAt) T.facts.caughtAt = +t.toFixed(2);
      T.facts.runRings = (T.facts.runRings || 0) + (f.stepNoise && f.stepKind === 'run' ? 1 : 0);
    },
  },
];

// the living room's script (cctv-living; cctv-grid runs its first seconds in its setup)
function living(T, t) {
  const f = T.friend, p = T.G.patrol;
  // in the corner she crouches (under the quiet speed: no more steps)
  if (!T.crept && f.go.path.length === 1) { T.crept = true; walk(f, [[-1.3, -8.55], [-1.6, -9.0]], { speed: 0.6, crouch: true, at: t }); }
  drive(T, f, t);
  // the throw: G held (the arc), let go — the can flies to the floor beside his armchair
  T.keys(t > 2.2 && t < 2.9 ? 'KeyG' : '');
  if (t < 3.0) eyesTo(T, 1.3, -11.0, 0.2, T.aim ?? 0.1);
  else if (!p.sitting) eyesTo(T, p.x, p.z, 0.08, -0.08);
  if (p.state === 'glance' && !T.facts.glanceAt) T.facts.glanceAt = +t.toFixed(2);
  if (!p.sitting && !T.facts.upAt) T.facts.upAt = +t.toFixed(2);
  T.facts.house = Math.max(T.facts.house || 0, house(T.G));
  if (T.canHeard && !T.facts.canRing) T.facts.canRing = +t.toFixed(2);
  T.facts.houseAt = T.facts.houseAt || {};
  if (Math.abs(t * 2 - Math.round(t * 2)) < 1e-6) T.facts.houseAt[t.toFixed(1)] = house(T.G);
}
const FAST = CFG.player.maxSpeed;
