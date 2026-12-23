// The trial night «Домовики» (?demo=domovyk; systems/domovykDemo.js): every number of it. The normal game reads none.
// Units: metres, seconds, m/s (see src/config/index.js). Angles: rad, 0 looks to -Z, + turns left.
export const domovyk = {
  difficulty: 'medium',
  start: { x: 0.35, z: 2.6, yaw: 0 },          // on the porch, facing the front door
  porch: { x: 0.6, z: 1.9, yaw: 0 },           // where Petrovych puts a caught thief
  beat: 0.6,                                   // one common clock (100 beats a minute): the three always fit together

  // the three: where they live (x, y, z = the soles), which way they look, when they sound (every `period` s, `at` s into
  // it), how many hits catch them, how far one in the arms is heard (m, in the open), the colour of their waves and glow
  list: {
    clock: { x: -1.6, y: 0.86, z: -13.2, ry: 0, scale: 1.2, period: 0.6, at: 0, hits: 4, loud: 3.0, color: 0xffb347, stand: [-1.35, -12.35] },
    drop: { x: -9.4, y: 0.925, z: -2.1, ry: Math.PI / 2, scale: 1.15, period: 1.2, at: 0.3, hits: 3, loud: 3.2, color: 0x7fd0ff, stand: [-8.55, -2.1] },
    ward: { x: 9.5, y: 0.8, z: -9.4, ry: -Math.PI / 2, scale: 1.45, period: 1.8, at: 0.6, hits: 3, loud: 3.8, color: 0xc79bff, stand: [8.5, -9.4] },
  },
  home: { ring: 5.5, hear: 9 },                // at home: the wave on the floor (only a picture: he is used to them)
  reach: 2.15, face: 0.75,                     // «Лови» works this near and within this angle of the view
  // catching: the first press sets how late this player (or these headphones) is, the next ones must keep that lag
  catch: { early: 0.2, late: 0.42, tol: 0.15, tolSlow: 0.24, repeat: 0.14, idle: 4.5, missNoise: 4.2,
    easeAfter: 3, ease: 0.25, easeMax: 1.7 },   // from the 3rd miss in a row on: the limits grow by a quarter each time, up to x1.7

  carry: { more: 0.35, cover: 0.38, coverMove: 0.5 },   // each next one adds `more`; under the hat: heard at x cover, walking at x coverMove
  // Petrovych's sleep: a noise he hears adds k (0..1, how loud it is to him) x gain[kind]; it drains by `calm` a second; 1 = he wakes
  doze: {
    gain: { domovyk: 0.3, squeak: 0.42, step: 0.3, run: 0.55, door: 0.4, other: 0.4 },
    calm: 0.055, snoreK: 0.4,                  // while he snores he hears that much of it
    snore: { in: 1.7, hold: 0.25, out: 1.1, rest: 2.35 },   // one breath: in (snore), hold, out (snore), silence
    waking: 2.0, drowsy: 6, drowsyK: 1.3,      // s of blinking before he gets up; s of nodding off in the chair again
    lookAround: 3.2,
    grace: 14,                                 // s after a catch: he walks back to the chair and minds nobody (or until he sits)
    deeper: 0.65, deepest: 0.2,                // woken once, he then hears that much of a noise, twice — that much again; never less than `deepest`
  },
  chair: { go: [-0.2, -12.55], stand: [-0.55, -11.6], face: [1.5, -11.6], look: [0.75, -11.6] },
  suspicion: { domovyk: 26, squeak: 26, max: 60 },   // while he is up: a heard one brings him; never the full alarm

  draw: {
    near: 1.75,                                // «Намалювати» this near his face
    dist: 1.06, fov: 40, glide: 0.45,          // the camera before the face
    size: 768, face: 0.62,                     // the drawing's canvas (px) and how much of the head it covers (m)
    width: 0.034,                              // a line's width (m)
    enough: 0.16,                              // m of lines for the third star (a dot is not a drawing)
    twitch: { every: [4.5, 7.5], warn: 0.8, itch: 0.9, add: 0.5 },   // his nose: a warning, then a finger on the face disturbs him
    colors: ['#17202e', '#e0334c', '#1f86e0'],
  },
  finale: { black: 0.7, open: 1.6, line: 2.7, card: 6.2, dist: 1.2, fov: 40 },
};
