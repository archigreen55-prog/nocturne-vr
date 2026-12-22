// The heavy thing of the demo «Голос рухає»: an upright piano strapped to a low trolley with a push bar. Drawn along
// its way of rolling: the front looks to -Z (yaw 0), the bar is at +Z. Sizes: CFG.voiceDemo.cart.
import * as THREE from 'three';
import { Builder } from './level.js';
import { lit } from '../style/materials.js';
import { CFG } from '../config/index.js';

const WOOD = 0xa85a3a, DARK = 0x74382a, KEYS = 0xf4ecda, BLACK = 0x1c1c22, METAL = 0xb4bcc8, STRAP = 0xffb347, TYRE = 0x26262c;
const SEEN = { grade: CFG.style.grade.loot, emissive: 0x1c1410 };   // like the loot: it stands out of the night a little

export function buildPiano(C = CFG.voiceDemo.cart) {
  const L = C.length / 2, W = C.width / 2, H = C.height, B = new Builder();
  // the trolley: a deck, two bars, the wheels' forks
  B.box(-W, 0.13, -L, W, 0.19, L, DARK);
  for (const s of [-1, 1]) B.box(s * (W - 0.09), 0.09, -L + 0.04, s * (W - 0.03), 0.13, L - 0.04, METAL);
  // the piano: its back on the left, the keyboard on the right
  B.box(-W + 0.02, 0.19, -L + 0.03, W - 0.2, H, L - 0.03, WOOD);
  B.box(-W, H - 0.04, -L, W - 0.17, H, L, DARK);                                  // the lid
  B.box(W - 0.2, 0.6, -L + 0.03, W, 0.72, L - 0.03, WOOD);                        // the key bed
  B.box(W - 0.19, 0.72, -L + 0.09, W - 0.03, 0.745, L - 0.09, KEYS);
  for (let i = 0, n = 0; i < 24; i++) {                                           // the black keys: 2, then 3
    if ([2, 6].includes(i % 7)) continue;
    const z = -L + 0.13 + i * (2 * L - 0.26) / 24;
    B.box(W - 0.19, 0.745, z, W - 0.1, 0.765, z + 0.025, BLACK); n++;
  }
  for (const z of [-L + 0.03, L - 0.09]) B.box(W - 0.2, 0.19, z, W - 0.02, 0.6, z + 0.06, DARK);   // the legs under the keys
  B.box(W - 0.2, 0.86, -L + 0.2, W - 0.185, 1.08, L - 0.2, DARK);                 // the music panel
  for (const z of [-0.42, 0.36]) {                                                // two straps round it
    B.box(-W - 0.004, 0.19, z, -W + 0.022, H + 0.004, z + 0.06, STRAP);
    B.box(-W, H, z, W - 0.165, H + 0.006, z + 0.06, STRAP);
    B.box(W - 0.2, 0.75, z, W - 0.178, H, z + 0.06, STRAP);
  }
  // the push bar
  for (const s of [-1, 1]) B.box(s * (W - 0.08), 0.19, L, s * (W - 0.04), 1.0, L + 0.04, METAL);
  B.box(-W + 0.04, 0.98, L, W - 0.04, 1.03, L + 0.05, METAL);
  const body = new THREE.Group(), top = B.mesh(lit(SEEN));
  top.name = 'piano';
  body.add(top);
  // the wheels turn on their own
  const wheels = [], mat = lit(SEEN);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const w = new Builder();
    w.add(new THREE.CylinderGeometry(0.065, 0.065, 0.045, 12).rotateZ(Math.PI / 2), TYRE);
    w.add(new THREE.BoxGeometry(0.05, 0.09, 0.02), METAL);
    const m = w.mesh(mat);
    m.position.set(sx * (W - 0.06), 0.065, sz * (L - 0.14));
    wheels.push(m);
  }
  const group = new THREE.Group();
  group.name = 'voice demo: piano';
  group.add(body, ...wheels);
  return { group, body, wheels };
}
