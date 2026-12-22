// The demo «Голос рухає» (?demo=voice): a heavy thing on wheels rolls only while the player is heard. Everything
// of the demo that is a number lives here. `rule` and `cart` know nothing about a house; what belongs to one house
// (where the piano waits, the guard's round) is in `houses`, so the rule can move to another map with a new entry.
// The normal game does nothing with it (systems/index.js loads the demo only with ?demo=voice).
// Units: metres, seconds, m/s, dB (see src/config/index.js).
import { S } from '../i18n/index.js';

export const voiceDemo = {
  // ---- the rule: how loud -> how fast (game/voiceMove.js) ----
  rule: {
    // the speed at the quiet and at the loud end of each kind (the level bar's zones: CFG.mic.bar)
    whisper: [0.17, 0.25],
    voice: [0.32, 0.54],
    shout: [1, 1],
    // a button stands for a voice of this place on the bar (0..1)
    button: { whisper: 0.3, shout: 0.9 },
    // a whisper has to «breathe» in syllables: at least this many dB between the loudest and the quietest moment of the
    // last CFG.mic.pulse.window s, within the last `whisperHold` s (a fan, the wind: 1–3 dB)
    whisperSwing: 6, whisperHold: 0.5,
    rise: 0.15,            // s from standing to full speed
    gap: 0.15,             // s of silence that do not brake yet (the pause between two syllables)
    fall: 0.3,             // s from full speed to standing
    // one unbroken voice up to this many s is a breath (the longest a person holds a note is about 25 s): the live noise
    // floor does not learn it, so a long «ааа» does not fade into the background. Longer = a machine: it is learned
    breath: 25,
  },
  // ---- what the guard hears of it: one wave at the first sound, then every `every` s while it lasts ----
  // radius: m at the quiet and at the loud end of the kind (the ring on the floor is what he hears); wallK: the share that
  // gets through a wall. The voice carries further than in the normal game (4 m there): here it is what you pay for speed
  waves: {
    whisper: { every: 1.5, radius: [1.2, 1.6], wallK: 0 },
    voice: { every: 1, radius: [5, 8] },
    shout: { every: 1.4, radius: [12, 14], wallK: 0.85 },
  },
  // ---- the thing on wheels (game/cart.js): a rod of circles pushed from behind ----
  cart: {
    length: 1.4, width: 0.6, height: 1.18,
    skin: 0.02,            // m kept free between its side and a wall
    handle: 0.42,          // m from its end to the one who pushes
    aside: 0.4,            // m the one who pushes may stand beside the handle (a door post in the way)
    turn: [0.35, 1.0],     // rad/s: turning at a crawl / at `turnAt` m/s and faster
    turnAt: 0.8,
    grab: 1.1,             // m from the handle where «Взятися» works
    doorAhead: 0.75,       // m from its end to a closed door: it nudges the door open
    doorTime: 1.1,         // s for that swing (it creaks)
  },
  // ---- the guard of the demo, over the game's numbers ----
  guard: {
    difficulty: 'easy',    // CFG.difficulties: the rule is on trial here, not the player's reflexes
    suspicionMax: 90,      // noise alone never raises the alarm (100): only being seen does
    calmAfter: 9,          // s without seeing anybody after a chase until the alarm is over
    calmTo: 20,            // the suspicion left then
    climbAfter: 0.8,       // s pushing against the piano in his way until he climbs over it
  },
  // the end of the round: the replay of the loudest shout starts by itself after this many s
  end: { replayAfter: 1.2, focusAfter: 0.7 },
  hint: { first: 12, silent: 1.2 },   // s the first hint stays at least; s of pushing in silence until «Говори, щоб їхало»

  // ---- one house = one entry: start, the guard's round ----
  houses: {
    dacha: {
      // the piano waits in the far corner of the library, its handle side to the north wall
      cart: { x: -5.55, z: -12.75, yaw: Math.PI / 2 },   // yaw as the player's: 0 = north (-Z), PI/2 = west (-X)
      // the way to the van: the arrow and the metres left on the screen (and the tests' driver)
      route: [[-5.55, -12.75], [-6.9, -12.6], [-7.25, -11.2], [-7.25, -9.2], [-7.0, -7.6], [-6.6, -6.2], [-5.0, -5.95], [-1.4, -5.95], [-0.2, -5.0], [0, -3.2], [0, 0.6], [0.5, 2.4], [1.5, 4.9], [1.9, 6.6], [2.9, 8.4], [3.1, 9.8], [4.6, 10.5], [7.6, 10.4]],
      // Petrovych: from the bedroom, round the rooms on both sides of the corridor, so he keeps crossing the way
      guard: {
        start: [7.5, -10.2],
        rooms: {
          [S.rooms.corridor]: [[-4.6, -6], [0, -6], [6.5, -6]],
          [S.rooms.hall]: [[0, -2.5], [1.5, -1.2]],
          [S.rooms.living]: [[1.5, -8], [-0.9, -12.6], [3.9, -9]],
          [S.rooms.kitchen]: [[-3.6, -3.9], [-7.6, -0.9]],
          [S.rooms.library]: [[-7.4, -10.4]],
          [S.rooms.yard]: [[0, 1.6], [2.0, 3.8]],
        },
        lootWeight: 0, spotChance: 0.15, yawnChance: 0.2,
      },
    },
  },
};
