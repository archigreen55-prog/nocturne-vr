// Where the three domovyks live in the dacha (?demo=domovyk): a lit niche in the standing clock, a sink with a dripping
// tap on the kitchen counter, a stool with folded clothes in the wardrobe. The places are lit by themselves (baked colours,
// style/domovyky.js bake), so a player sees them from the room's door. Nothing here is solid: they stand on what is.
import * as THREE from 'three';
import { kit } from '../style/toon.js';
import { bake } from '../style/domovyky.js';

const K = kit(true), { P, M } = K, box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export const props = {
  // in front of the clock's case (x -1.85..-1.35, its front at z -13.45): a frame with a lit back and a shelf
  clock() {
    const r = new THREE.Group();
    P(box(0.62, 0.78, 0.03), M('#5b3516'), r, [0, 0.31, -0.225], { ol: 0 });
    P(box(0.5, 0.66, 0.02), K.glow('#8a4f1c'), r, [0, 0.31, -0.205], { ol: 0 });
    P(box(0.3, 0.46, 0.02), K.glow('#b56c25'), r, [0, 0.29, -0.2], { ol: 0 });
    for (const s of [-1, 1]) P(box(0.05, 0.8, 0.09), M('#e0a34c'), r, [s * 0.3, 0.31, -0.19], { ol: 0.008 });
    P(box(0.7, 0.06, 0.12), M('#e0a34c'), r, [0, 0.73, -0.18], { ol: 0.008 });
    P(box(0.7, 0.05, 0.42), M('#c98a3a'), r, [0, -0.027, -0.03], { ol: 0.008 });
    return bake(r).root;
  },
  drop() {
    const r = new THREE.Group();
    P(box(0.62, 0.035, 0.46), M('#c9d6e6'), r, [0, -0.012, 0.02], { ol: 0.008 });
    P(box(0.5, 0.01, 0.2), K.glow('#3f7fa8'), r, [0, 0.009, 0.12], { ol: 0 });
    P(box(0.66, 0.5, 0.02), K.glow('#1d4d6e'), r, [0, 0.26, -0.3], { ol: 0 });
    for (let i = -1; i <= 1; i++) for (let j = 0; j < 2; j++) P(box(0.19, 0.2, 0.02), K.glow((i + j) % 2 ? '#2a6890' : '#337aa6'), r, [i * 0.205, 0.14 + j * 0.215, -0.29], { ol: 0 });
    P(new THREE.CylinderGeometry(0.022, 0.028, 0.3, 10), M('#e4ecf6'), r, [0.22, 0.15, -0.16], { ol: 0.007 });
    P(new THREE.TorusGeometry(0.075, 0.02, 7, 12, Math.PI), M('#e4ecf6'), r, [0.145, 0.3, -0.16], { ol: 0.007 });
    P(new THREE.SphereGeometry(0.03, 8, 6), M('#ff5a66'), r, [0.22, 0.32, -0.16], { ol: 0.006 });
    return bake(r).root;
  },
  ward() {
    const r = new THREE.Group();
    P(box(1.3, 1.9, 0.02), K.glow('#2c1f58'), r, [0, 0.22, -0.27], { ol: 0 });
    P(box(0.9, 0.9, 0.02), K.glow('#3f2c7c'), r, [0, 0.3, -0.26], { ol: 0 });
    for (const [y, w, c] of [[-0.75, 0.86, '#6a4bb0'], [-0.6, 0.74, '#d8a05a'], [-0.44, 0.8, '#4a83c4'], [-0.28, 0.66, '#d9576a'], [-0.12, 0.72, '#7f64c8']]) P(box(w, 0.13, 0.42), M(c), r, [0.02 * Math.sin(y * 20), y + 0.055, -0.04], { ol: 0.01 });
    P(new THREE.CylinderGeometry(0.018, 0.018, 1.4, 8), M('#e0b070'), r, [0, 1.02, -0.05], { r: [0, 0, Math.PI / 2], ol: 0.006 });
    for (const [x, c] of [[-0.52, '#4f6fb0'], [0.52, '#a85a78']]) P(box(0.12, 0.8, 0.34), M(c), r, [x, 0.56, -0.06], { ol: 0.01 });
    return bake(r).root;
  },
};
