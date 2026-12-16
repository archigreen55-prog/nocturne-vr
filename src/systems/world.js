// The world: the house, the player, noise, loot and the drop-off ring, the guard and the lurker, the
// board, the microphone, the scream replay, the breath, the siren, the round. Who hears a noise; the
// full alarm. Pre: the microphone and the scream recorder take this frame's audio.
import { CFG } from '../config/index.js';
import { buildCurrentLevel } from '../world/maps.js';
import { setMapBase } from '../game/difficulty.js';
import { Player } from '../xr/player.js';
import { Board, money } from '../ui/board.js';
import { Mic, Breath } from '../audio/mic.js';
import { ScreamRecorder } from '../audio/scream.js';
import { setVoiceSpeakers } from '../audio/samples.js';
import { playCash, Siren, playGrunt, playKettle, playFlush, playRing, playRadio } from '../audio/audio.js';
import { evaluate, recordStars, recordBits } from '../game/contracts.js';
import { NoiseSystem } from '../noise/noise.js';
import { Loot } from '../loot/items.js';
import { Nav } from '../enemies/nav.js';
import { Alert } from '../enemies/alert.js';
import { Patrol } from '../enemies/patrol.js';
import { Lurker } from '../enemies/lurker.js';
import { Round } from '../game/round.js';
import { DropZone } from '../game/dropzone.js';
import { G } from './state.js';
import { flash, fx } from './messages.js';
import { S } from '../i18n/index.js';
import { throwablesFor } from '../loot/throw.js';
import { unlocked } from '../game/campaign.js';
import { score } from './traps.js';
import { storyLurkerWake, storyLurkerLost } from './story.js';
import { roundNoMic } from './micAuto.js';
import { nearest } from '../game/players.js';

// A shout (plan «голос і кільця», 15.11; owner's decision Р1 A): heard close by (within CFG.mic.shout.alarmK
// of the way to its ring's edge) it is the full alarm (medium, hard); farther it adds CFG.mic.shout.points of
// suspicion and that guard comes to look at once; out of every guard's hearing it is only a shout (the
// «без жодного крику» contracts still count it). k: how loud it was to the guard who heard it best.
function shoutHeard(guard, k, e, ey) {
  const { alert } = G;
  if (!guard) { if (e.source === 'player' && !alert.manualOnly && !alert.full) flash(S.messages.shoutUnheard, 3, '#ff9f43'); return; }
  screamHeard(guard, e);
  if (alert.manualOnly || alert.full) { guard.reactTo(e, ey); return; }   // W15: the friend playing the guard decides; an alarm already: it hunts there
  if (k >= CFG.mic.shout.alarmK && CFG.run.shoutFull) { alert.setFull(S.cause.shout, e.x, e.z); flash(S.messages.shoutFull, 3, '#ff4d4d'); return; }
  alert.add(CFG.mic.shout.points, e.x, e.z);
  if (!alert.full) { guard.heardShout(e.x, e.z, G.level.floorIndex ? G.level.floorIndex(ey) : undefined); flash(S.messages.shoutEasy, 3, '#ff4d4d'); }
}

// A guard came to a shout (it looks, or it is the alarm): the replay of that shout is «the one with the guard»
// (plan 22.11 §4, decision Р5 A). This device's own shout: marked here; a friend's: its device is told (the clip
// stays in its memory and is nowhere sent).
function screamHeard(guard, e) {
  const who = e.who;
  if (!who || e.kind !== 'shout') return;
  const name = guard.name || S.guard.name;
  if (who === G.player) G.scream.markHeard(G.round.t, name);
  else if (who.id && G.netShoutHeard) G.netShoutHeard(who.id, G.round.t, name);
}

export const world = {
  id: 'world',
  init() {
    const { renderer, camera, scene } = G;
    const t0 = performance.now();
    const level = G.level = buildCurrentLevel();
    // the voices this house needs (audio/samples.js loads only theirs): its guards and Zoya
    setVoiceSpeakers([(level.guard && level.guard.id) || 'petrovych', ...(level.guard2 ? [level.guard2.id || 'petrovych'] : []), 'zoya']);
    scene.add(level.group);
    const SPAWN = level.spawn;
    // the map's own van: the drop-off ring and the "at the van" zone (kept across difficulty resets)
    if (level.dropZone) setMapBase({ dropZone: level.dropZone, round: { vanZone: level.vanZone, ...(level.startRegion ? { startRegion: level.startRegion } : {}) } });   // startRegion: the clock starts inside this box (the dacha: through the gate); none = startDist from the van
    if (level.lamps) CFG.stealth.lamps = level.lamps;
    // the three point lights go where this map's lamps are
    if (level.lights) G.points.forEach((l, i) => {
      const [x, y, z, color, intensity, dist] = level.lights[i] || level.lights[0];
      l.position.set(x, y, z); l.color.setHex(color); l.intensity = intensity; l.distance = dist; l.userData.base = intensity;
    });

    const player = G.player = new Player(renderer, camera);
    G.players = [player];   // everybody in the round (game/players.js); offline just this device's player
    scene.add(player.rig);
    player.teleport(SPAWN.x, SPAWN.z, SPAWN.yaw);
    const listener = () => player.head;

    const noise = G.noise = new NoiseSystem();
    scene.add(noise.mesh);
    const loot = G.loot = new Loot({
      level, noise, listener, throwables: throwablesFor(level.id),   // W2a: the map's cans and bottles
      onMessage: (t, c) => flash(t, 2, c),
      onDeliver: (it) => {
        playCash(); fx('deliver');
        const delay = Math.max(0, G.lastPop + 0.35 - G.simT);   // several items: the labels rise one after another
        G.lastPop = G.simT + delay;
        G.zone.pop('+' + money(it.value), delay);
        flash(S.messages.delivered(it.name, it.damaged, money(it.value)), 2.5, it.damaged ? '#ffb347' : '#5fd38d');
        G.boardDirty = true;
      },
    });
    scene.add(loot.group);
    const zone = G.zone = new DropZone();
    scene.add(zone.group);
    G.simT = 0; G.lastPop = -1;
    const nav = G.nav = new Nav(level);
    const alert = G.alert = new Alert({ hemi: G.hemi, moon: G.moonLight, points: G.points, glow: level.glowMaterial });
    const guardEnv = (guard, secondary) => {
      const env = {
        level, nav, alert, listener, loot, guard, secondary,
        roundTime: () => (G.round.phase === 'heist' ? G.round.t : null),
        onMischief: (kind) => score(kind),   // W2b: a trick that worked (device, throw)
        // key, dur: a voiced line (systems/voices.js): its key goes to the friends, who hear it in their own voice
        // language and read it in their own game language; its subtitle stays while it is said
        say: (text, fromHost, key, dur) => {
          if (key && fromHost) { text = (G.voices && G.voices.keyText(key)) || text; dur = G.voices ? G.voices.playKey(env, key) : 0; }
          const t = G.simT || 0;
          // a line said aloud keeps its subtitle until it ends: a written-only line (the radio call) does not cover it
          if (!key && G.voicedUntil > t) { if (G.netEvent && !fromHost) G.netEvent('say', { g: G.guards.indexOf(env.self), text }); return; }
          if (key) G.voicedUntil = t + (dur || 0);
          G.guardName = (guard && guard.name) || S.guard.name;   // W7: «Петрович: …» (the mansion: Валера / Жора)
          G.guardSaid = text; G.guardLine = `${G.guardName}: ${text}`; G.guardLineT = Math.max(CFG.barks.minShow, (dur || 0) + 0.5); G.wristTimer = 0;
          if (G.netEvent && !fromHost) G.netEvent('say', key ? { g: G.guards.indexOf(env.self), text, key } : { g: G.guards.indexOf(env.self), text });   // the friends hear it too
        },
        // PR 2: a voiced line of the table «state × cause» (false: this guard has no voice pack — a grunt instead)
        bark: (state, cause, opts) => (G.voices ? G.voices.bark(env, state, cause, opts) : false),
        small: (role) => !!(G.voices && G.voices.small(env, role)),
        voiced: () => !!(G.voices && G.voices.voiced(env)),
        event: (kind) => { if (G.voices) G.voices.guardEvent(env, kind); },
        sound: (kind, x, z, o) => {
          if (G.netEvent) G.netEvent('gsnd', { g: G.guards.indexOf(env.self), kind, x, z, o });
          const L = player.head, v = env.self.voice;
          const at = (px, pz) => ({ pos: { x: px, y: 1, z: pz }, occ: level.soundOccluded(L.x, L.z, px, pz) });
          if (kind === 'kettle') { const a = at(x, z); playKettle(a.pos, a.occ, o.dur, o.whistleAt, o.whistleFor); }
          else if (kind === 'flush') { const a = at(x, z); playFlush(a.pos, a.occ); }
          else if (kind === 'ring') playRing(v);
          else if (kind === 'murmur') env.small('mutter');   // recorded (14.12): his muttering / Zhora's humming
          else if (kind === 'yawn') env.small('yawn');
          else if (kind === 'radio') { if (env.small('ahem')) setTimeout(() => playRadio(v), 700); else playRadio(v); }   // Valera clears his throat first
          else if (kind === 'grunt' && !env.voiced()) playGrunt(v, 'alarm');   // a voiced guard: its own lines (systems/voices.js)
        },
      };
      return env;
    };
    const env1 = guardEnv(level.guard, false);
    const patrol = G.patrol = env1.self = new Patrol(env1);
    scene.add(patrol.group);
    // the second guard of a map that has one (W6: the mansion)
    G.patrol2 = null;
    if (level.guard2) {
      const env2 = guardEnv(level.guard2, true);
      G.patrol2 = env2.self = new Patrol(env2);
      scene.add(G.patrol2.group);
    }
    const guards = G.guards = [patrol, G.patrol2].filter(Boolean);
    const onScare = (who) => { if (who && who !== player) return;   // a friend was scared: its own screen flashes (systems/net.js)
      if (!(CFG.run.scareK < 1)) G.comfort.flashColor(0xffffff, 0.55);   // the mask (shop): no white flash
      G.xrIn.pulse('both', 1, 250); fx('scare'); };
    // W7: the player holds the breath (a friend's comes with its state); the dacha wardrobe has a box inside: ajar while it sleeps
    const breathOf = (p) => (p === player ? G.breath.holding : !!(p && p.mic && p.mic.breath));
    const boxInside = (level.items || CFG.items).some((i) => i.inWardrobe);
    const asleep = () => !unlocked('wardrobe', G.contract);   // W19: Шафник from level 3 on (config/campaign.js)
    const lurkers = G.lurkers = (level.lurkers || [level.wardrobe]).map((spec) => new Lurker({ level, onScare, spec, breathOf, asleep,
      ajar: boxInside && spec === level.wardrobe ? CFG.story.wardrobe.ajar : 0, onWake: (p) => storyLurkerWake(p), onLost: (p) => storyLurkerLost(p) }));
    const lurker = G.lurker = lurkers[0];
    for (const l of lurkers) scene.add(l.group);
    const board = G.board = new Board(level.board);
    scene.add(board.mesh);
    const mic = G.mic = new Mic();
    const scream = G.scream = new ScreamRecorder(mic);
    scream.onEnded = () => { G.boardDirty = true; };
    scream.onCleanPlay = () => { G.boardDirty = true; };   // «Послухати» pressed while the clip was being cleaned: it plays now
    G.breath = new Breath();
    const siren = G.siren = new Siren();
    const round = G.round = new Round({
      loot, alert, patrol, lurker, lurkers, scream,
      get hands() { return G.hands; },
      get guards() { return G.guards; },
      friendsHeld: () => (G.netHeld ? G.netHeld() : []),
      // vrOnly: the start's words — a flat screen has the banner (systems/goBanner.js), only the headset needs the flash (plan 2026-11-17 §4.1)
      onMessage: (t, c, s, vrOnly) => { if (!vrOnly || G.inVR) flash(t, s || 3, c); if (G.netEvent) G.netEvent('flash', { t, c, s: s || 3, vr: !!vrOnly }); },
      onPhase: (phase) => {
        G.boardDirty = true;
        if (phase === 'result') {
          siren.set(false);
          for (const g of guards) g.reset();
          for (const l of lurkers) l.reset();
          alert.reset();
          const R = round.result;
          if (R.kind === 'caught' || R.kind === 'late') {   // back at the van, facing it
            player.teleport(SPAWN.x, SPAWN.z, Math.atan2(-(CFG.dropZone.x - SPAWN.x), -(CFG.dropZone.z - SPAWN.z)));
            G.comfort.fadeIn(0.8);
          }
          G.resultT = 0; G.autoPlayed = false;
          const verdict = G.verdict = evaluate(G.contract, R, { alarmed: round.alarmed, noMic: roundNoMic(), difficulty: G.difficulty, loot, guards: G.guards || [patrol] });
          verdict.newBest = G.role === 'guard' ? false : recordStars(G.contract.id, G.difficulty, verdict.stars, G.net ? 'coop' : G.MODE.mode);   // with friends: the coop table (plan-multiplayer §5); the guard (W15) wins no stars
          if (verdict.bits && G.role !== 'guard') { verdict.fresh = recordBits(G.contract.id, verdict.bits); verdict.newBest = verdict.fresh.some(Boolean); }   // campaign v2: star by star
          if (G.netEvent) G.netEvent('result', { R, alarmed: round.alarmed });
          flash(`${R.title} ${'★'.repeat(verdict.stars)}${'☆'.repeat(3 - verdict.stars)}`, 4, R.kind === 'left' || R.kind === 'escaped' ? '#5fd38d' : '#ff5c5c');
        }
      },
    });
    console.log(`Level built in ${(performance.now() - t0).toFixed(0)} ms, ${level.triangles} triangles, ${level.world.edgeCount} collision edges, ${level.doors.length} doors`);

    // the ground under a noise that has no height of its own (a player's step, voice, door): the floor of the
    // player who made it, the way the player stands on it (the mansion's upper floor, the stairs) — its rings lie there
    noise.groundAt = (x, z, who) => { const p = who || player, f = p.floorY || 0; return level.floorY ? level.floorY(x, z, f) : f; };
    // noise -> who hears it: with two guards, the one it is louder to (plan-W6 §3.2)
    noise.on((e) => {
      if (round.phase === 'result' || G.isGuest) return;   // a guest: the host's guards hear (systems/net.js)
      const ey = e.source === 'world' ? e.y : (e.who || player).floorY;   // a dropped item's noise is at its height; a player's noises on that player's floor
      let best = null, bestK = 0;
      for (const g of guards) { const k = g.audible(e, ey); if (k > bestK) { bestK = k; best = g; } }
      if (best) best.heard(e.kind);   // the cause of what it says next (systems/voices.js)
      // Zoya: a guard heard your voice — that was no whisper
      if (best && e.kind === 'voice' && e.source === 'player' && (e.who || player) === G.player && G.voices) G.voices.hint('tooLoud');
      if (e.kind === 'shout') shoutHeard(best, bestK, e, ey);
      // the suspicion first: a small noise (still under CFG.alert.investigateAt) only gets a glance and a «?»
      else if (best) { alert.add(CFG.alert.points[e.kind] ?? 20, e.x, e.z); best.reactTo(e, ey); }
      for (const l of lurkers) l.hear(e);
    });
    alert.onFull = (cause, x, z) => {
      if (round.phase === 'result') return;
      const f = x === undefined ? undefined : level.floorIndex((nearest(G.players, x, z) || player).floorY);
      const chaser = guards.find((g) => g.state === 'chase');
      const posts = level.alarmPosts;
      guards.forEach((g, i) => {
        // two guards: the one who saw you (or the first) hunts; the other stands at the exit nearest
        // to the alarm and watches it (plan-W6 §3.2)
        if (guards.length > 1 && posts && g !== chaser && (chaser || i > 0)) {
          const px = x === undefined ? g.x : x, pz = z === undefined ? g.z : z;
          const post = posts.map((p) => ({ p, d: Math.hypot(p[0] - px, p[1] - pz) })).sort((a, b) => a.d - b.d)[0].p;
          g.env.sound('radio'); g.env.say(S.mansion.radio.coming);
          g.post(post[0], post[1], post[2]);
        } else g.onAlarm(x, z, f);
      });
      round.startEscape(cause);
      siren.set(true);
      fx('alarm');
    };
  },
  pre(dt) {
    G.mic.hold = !!(G.breath && G.breath.holding);   // a held breath: the live noise floor does not learn (plan 2026-11-22-mic-noise)
    G.mic.update(dt);
    G.scream.update();
  },
};
