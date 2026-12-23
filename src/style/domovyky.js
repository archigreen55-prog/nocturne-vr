// How the three domovyks look (?demo=domovyk): Цокун — a round alarm clock on thin legs, Капка — a drop with a tap for a
// nose, Рипун — a lanky little wardrobe with its doors for a coat. In the manner of the game's figures (style/toon.js: big
// eyes, round parts, an ink outline), but they carry their own light: the shading is baked into the colours, nothing in the
// scene lights them, so they are as bright in a dark corner as under a lamp. One mesh per moving part, no model files.
// Also here: the glow behind them, the woollen hat that covers them, their three little silhouettes for the page.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { kit } from './toon.js';
import { PAL } from './palette.js';

const num = (c) => (typeof c === 'string' ? parseInt(c.slice(1), 16) : c);
const LIGHT = new THREE.Vector3(-0.35, 0.72, 0.6).normalize();   // baked: from the upper left, in front of them
const STEPS = [[0.38, 1], [-0.12, 0.8], [-2, 0.56]];             // three steps of light, as the game's own shading
const INK = new THREE.Color(PAL.ink);

function plain(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  return g;
}
// a part with its colours: lit = baked steps of light; flat = as it is
function painted(g, color, flat, dim) {
  const n = g.attributes.normal.array, N = g.attributes.position.count, c = new THREE.Color(color), out = new Float32Array(N * 3);
  for (let i = 0; i < N; i += 3) {
    let d = 0;
    for (let k = 0; k < 9; k += 3) d += n[i * 3 + k] * LIGHT.x + n[i * 3 + k + 1] * LIGHT.y + n[i * 3 + k + 2] * LIGHT.z;
    const s = (flat ? 1 : STEPS.find(([at]) => d / 3 > at)[1]) * dim;
    for (let k = 0; k < 3; k++) { out[(i + k) * 3] = c.r * s; out[(i + k) * 3 + 1] = c.g * s; out[(i + k) * 3 + 2] = c.b * s; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  g.deleteAttribute('normal');
  return g;
}
function outline(geo, t) {
  const g = plain(geo), p = g.attributes.position.array, n = g.attributes.normal.array;
  for (let i = 0; i < p.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; p[i] += n[i] / l * t; p[i + 1] += n[i + 1] / l * t; p[i + 2] += n[i + 2] / l * t; }
  return g;
}
const turnRound = (g) => { for (const a of Object.values(g.attributes)) { const s = a.itemSize, r = a.array; for (let t = 0; t < a.count; t += 3) for (let k = 0; k < s; k++) { const i = (t + 1) * s + k, j = (t + 2) * s + k, x = r[i]; r[i] = r[j]; r[j] = x; } } };

// the parts of `root` baked: every group with userData.part is a mesh of its own (in its place, so it can move), the rest
// is one mesh. Returns { root, parts: { name: Object3D } }
export function bake(root, dim = 1) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const parts = {}, out = new THREE.Group();
  const walk = (node, holder, inv) => {
    const list = [];
    const visit = (o) => {
      if (o !== node && o.userData.part) {
        const h = new THREE.Group(); h.name = o.userData.part;
        o.updateWorldMatrix(true, false);
        new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld).decompose(h.position, h.quaternion, h.scale);
        holder.add(h); parts[h.name] = h;
        walk(o, h, o.matrixWorld.clone().invert());
        return;
      }
      if (o.isMesh) {
        const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), ol = o.userData.ol || 0;
        if (ol > 0) { const h = outline(o.geometry, ol).applyMatrix4(M); turnRound(h); list.push(painted(h, INK, true, 1)); }
        const g = plain(o.geometry).applyMatrix4(M);
        list.push(painted(g, num(o.material.color), o.material.glow, o.material.glow ? 1 : dim));
      }
      for (const c of o.children) visit(c);
    };
    visit(node);
    if (list.length) { const m = new THREE.Mesh(mergeGeometries(list, false), material); m.name = 'domovyk part'; holder.add(m); list.forEach((g) => g.dispose()); }
  };
  root.updateMatrixWorld(true);
  walk(root, out, root.matrixWorld.clone().invert());
  return { root: out, parts, material };
}

const K = kit(true), { P, M } = K;
const G = { ...K.G,   // seen from half a metre in the arms: rounder than the game's small parts
  sph: (r, w = 16, h = 12) => new THREE.SphereGeometry(r, Math.max(8, Math.round(w * 0.8)), Math.max(6, Math.round(h * 0.75))),
  cyl: (a, b, h, s = 18) => new THREE.CylinderGeometry(a, b, h, Math.max(10, Math.round(s * 0.8))),
  tor: (r, t, a = Math.PI * 2) => new THREE.TorusGeometry(r, t, 6, 18, a) };
const part = (parent, name, pos = [0, 0, 0]) => { const g = new THREE.Group(); g.userData.part = name; g.position.set(...pos); parent.add(g); return g; };
const limb = (par, pts, r, c) => P(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 8, r, 6, false), M(c), par, [0, 0, 0], { ol: 0.006 });
function eye(par, x, y, z, r, look, lid, lidColor) {
  const g = new THREE.Group(); g.position.set(x, y, z); par.add(g);
  P(G.sph(r), K.glow('#fffaf0'), g, [0, 0, 0], { s: [1, 1.12, 0.6], ol: 0.007 });
  P(G.sph(r * 0.5), K.glow('#111725'), g, [look[0] * r * 0.4, look[1] * r * 0.4, r * 0.42], { s: [1, 1.1, 0.5], ol: 0 });
  P(G.sph(r * 0.16, 6, 5), K.glow('#ffffff'), g, [look[0] * r * 0.4 - r * 0.15, look[1] * r * 0.4 + r * 0.2, r * 0.68], { ol: 0 });
  if (lid) P(new THREE.SphereGeometry(r * 1.13, 12, 6, 0, Math.PI * 2, 0, Math.PI * lid), M(lidColor), g, [0, 0, 0], { s: [1, 1.12, 0.68], r: [0.25, 0, 0], ol: 0.005 });
}

const make = {
  clock() {
    const r = new THREE.Group(), b = part(r, 'body', [0, 0.27, 0]);
    P(G.cyl(0.16, 0.16, 0.11, 32), M('#ffbe46'), b, [0, 0, 0], { r: [Math.PI / 2, 0, 0], ol: 0.012 });
    P(G.tor(0.155, 0.018), M('#d08a2c'), b, [0, 0, 0.055], { ol: 0.004 });
    P(G.cyl(0.135, 0.135, 0.012, 32), K.glow('#fff4d8'), b, [0, 0, 0.058], { r: [Math.PI / 2, 0, 0], ol: 0 });
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; P(new THREE.BoxGeometry(0.008, i % 3 ? 0.014 : 0.026, 0.004), M('#5a3b22'), b, [Math.sin(a) * 0.118, Math.cos(a) * 0.118, 0.066], { r: [0, 0, -a], ol: 0 }); }
    const e = part(b, 'eyes', [0, 0.034, 0.066]);
    eye(e, -0.052, 0, 0, 0.045, [0, 0], 0.26, '#e09a34'); eye(e, 0.052, 0, 0, 0.045, [0, 0], 0.26, '#e09a34');
    for (const s of [-1, 1]) { const h = part(b, s < 0 ? 'handL' : 'handR', [0, -0.034, 0.08]); P(new THREE.BoxGeometry(0.085, 0.018, 0.012), M('#2a1b14'), h, [s * 0.045, 0, 0], { r: [0, 0, s * -0.42], ol: 0 }); }   // the hands are his moustache
    P(G.sph(0.017, 10, 8), M('#ff5a66'), b, [0, -0.022, 0.09], { ol: 0.004 });
    P(G.tor(0.022, 0.006, Math.PI), M('#2a1b14'), b, [0, -0.066, 0.07], { r: [0, 0, Math.PI], ol: 0 });
    for (const s of [-1, 1]) {
      const g = part(b, s < 0 ? 'bellL' : 'bellR', [s * 0.095, 0.165, 0]); g.rotation.z = -s * 0.5;
      P(new THREE.SphereGeometry(0.066, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), M('#ffd769'), g, [0, 0, 0], { ol: 0.009 });
      P(G.sph(0.014, 8, 6), M('#d08a2c'), g, [0, 0.07, 0], { ol: 0.004 });
    }
    P(G.cyl(0.008, 0.008, 0.05, 8), M('#7a5a2a'), b, [0, 0.185, 0], { ol: 0.004 }); P(G.sph(0.02, 8, 6), M('#ff5a66'), b, [0, 0.215, 0], { ol: 0.005 });
    for (const s of [-1, 1]) {
      limb(r, [[s * 0.07, 0.14, 0], [s * 0.085, 0.07, 0.02], [s * 0.075, 0.025, 0]], 0.013, '#a8683a'); P(G.sph(0.034, 10, 8), M('#a8683a'), r, [s * 0.08, 0.022, 0.018], { s: [1, 0.6, 1.35], ol: 0.007 });
      limb(b, [[s * 0.155, -0.02, 0], [s * 0.215, -0.05, 0.03], [s * 0.225, 0.02, 0.06]], 0.012, '#a8683a'); P(G.sph(0.024, 10, 8), K.glow('#fff4d8'), b, [s * 0.226, 0.035, 0.065], { ol: 0.006 });
    }
    return r;
  },
  drop() {
    const r = new THREE.Group(), b = part(r, 'body');
    const profile = [[0.09, 0.035], [0.142, 0.09], [0.15, 0.15], [0.125, 0.225], [0.075, 0.31], [0.034, 0.375]];
    const geo = new THREE.LatheGeometry([new THREE.Vector2(0, 0.03), ...new THREE.SplineCurve(profile.map((p) => new THREE.Vector2(...p))).getPoints(12), new THREE.Vector2(0, 0.39)], 20); geo.computeVertexNormals();
    P(geo, M('#4fbdf8'), b, [0, 0, 0], { ol: 0.012 });
    P(G.sph(0.03, 10, 8), K.glow('#d6f1ff'), b, [-0.075, 0.235, 0.085], { s: [0.55, 1.3, 0.4], r: [0, 0, -0.4], ol: 0 });
    P(G.sph(0.105), M('#97dcff'), b, [0, 0.115, 0.052], { s: [0.95, 0.8, 0.95], ol: 0 });
    const e = part(b, 'eyes', [0, 0.225, 0.098]);
    eye(e, -0.052, 0, 0, 0.049, [0, -0.4], 0.16, '#2f8fcb'); eye(e, 0.052, 0, 0, 0.049, [0, -0.4], 0.16, '#2f8fcb');
    P(G.cyl(0.026, 0.03, 0.03, 14), M('#c6d0de'), b, [0, 0.165, 0.14], { r: [Math.PI / 2, 0, 0], ol: 0.006 });
    limb(b, [[0, 0.165, 0.14], [0, 0.172, 0.2], [0, 0.165, 0.235], [0, 0.13, 0.243]], 0.019, '#dbe3ee');
    P(G.cyl(0.026, 0.026, 0.016, 14), M('#c6d0de'), b, [0, 0.124, 0.243], { ol: 0.005 });
    const d = part(b, 'tear', [0, 0.1, 0.243]); P(G.sph(0.018, 10, 8), K.glow('#bfeaff'), d, [0, 0, 0], { s: [1, 1.45, 1], ol: 0.004 });
    P(G.tor(0.03, 0.006, Math.PI), M('#1b3a55'), b, [0, 0.1, 0.147], { r: [0.25, 0, Math.PI], ol: 0 });
    const v = part(b, 'valve', [0, 0.395, 0]);
    P(G.cyl(0.013, 0.013, 0.06, 8), M('#c6d0de'), v, [0, 0, 0], { ol: 0.005 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; P(new THREE.CapsuleGeometry(0.016, 0.05, 3, 8), M('#ff5a66'), v, [Math.cos(a) * 0.045, 0.03, Math.sin(a) * 0.045], { r: [0, -a, Math.PI / 2], ol: 0.006 }); }
    P(G.sph(0.02, 10, 8), M('#fff4d8'), v, [0, 0.037, 0], { ol: 0.004 });
    for (const s of [-1, 1]) {
      P(G.sph(0.042, 10, 8), M('#2f8fcb'), r, [s * 0.062, 0.022, 0.035], { s: [1, 0.5, 1.35], ol: 0.007 });
      limb(b, [[s * 0.14, 0.15, 0.02], [s * 0.185, 0.11, 0.06], [s * 0.165, 0.075, 0.1]], 0.013, '#2f8fcb'); P(G.sph(0.021, 8, 6), M('#97dcff'), b, [s * 0.163, 0.07, 0.105], { ol: 0.005 });
    }
    return r;
  },
  ward() {
    const r = new THREE.Group(), b = part(r, 'body', [0, 0.15, 0]), W = '#9a7bf0', D = '#6f52c4', L = '#f0b070';
    P(new THREE.BoxGeometry(0.2, 0.34, 0.13), M(D), b, [0, 0.17, 0], { ol: 0.012 }); P(new THREE.BoxGeometry(0.172, 0.31, 0.01), M('#2a1c50'), b, [0, 0.17, 0.066], { ol: 0 });
    P(new THREE.BoxGeometry(0.236, 0.028, 0.165), M('#b89cff'), b, [0, 0.352, 0.004], { ol: 0.01 }); P(new THREE.BoxGeometry(0.222, 0.022, 0.15), M('#b89cff'), b, [0, -0.006, 0.004], { ol: 0.009 });
    for (const s of [-1, 1]) {
      const g = part(b, s < 0 ? 'doorL' : 'doorR', [s * 0.1, 0.17, 0.068]);
      P(new THREE.BoxGeometry(0.098, 0.31, 0.014), M(W), g, [-s * 0.049, 0, 0.007], { ol: 0.009 });
      P(new THREE.BoxGeometry(0.066, 0.1, 0.006), M('#c7b1ff'), g, [-s * 0.049, 0.08, 0.016], { ol: 0 }); P(new THREE.BoxGeometry(0.066, 0.13, 0.006), M('#c7b1ff'), g, [-s * 0.049, -0.065, 0.016], { ol: 0 });
      P(G.sph(0.012, 8, 6), M('#ffd769'), g, [-s * 0.085, 0, 0.022], { ol: 0.004 });
    }
    const e = part(b, 'eyes', [0, 0.23, 0.078]);
    eye(e, -0.044, -0.004, 0, 0.044, [0.2, 0.1], 0.1, D); eye(e, 0.044, 0.004, 0, 0.052, [0.2, 0.1], 0, D);
    const h = part(b, 'hanger', [0, 0.4, 0]);
    limb(h, [[-0.13, -0.015, 0], [-0.06, 0.022, 0], [0, 0.045, 0], [0.06, 0.022, 0], [0.13, -0.015, 0]], 0.012, L); limb(h, [[0, 0.045, 0], [0, 0.075, 0], [0.026, 0.098, 0], [0, 0.12, 0], [-0.022, 0.105, 0]], 0.007, '#dbe3ee');
    const s = part(b, 'sock', [0.004, 0.135, 0.07]); limb(s, [[0, 0, 0], [0.004, -0.007, 0.03], [0.008, -0.045, 0.038], [0.008, -0.085, 0.03], [0.026, -0.107, 0.042]], 0.018, '#ff5a66');   // his tongue is a sock
    P(G.cyl(0.0195, 0.0195, 0.012, 10), K.glow('#fff4d8'), s, [0.0085, -0.06, 0.035], { ol: 0 });
    P(G.tor(0.03, 0.007, Math.PI), K.glow('#fff4d8'), b, [0.004, 0.13, 0.076], { ol: 0 });
    for (const q of [-1, 1]) { limb(r, [[q * 0.065, 0.15, 0], [q * 0.08, 0.085, 0.012], [q * 0.066, 0.02, 0]], 0.014, L); P(new THREE.BoxGeometry(0.058, 0.028, 0.085), M(D), r, [q * 0.068, 0.016, 0.016], { ol: 0.007 }); }
    return r;
  },
};
export const DOMOVYKS = Object.keys(make);

// A living figure: { group (feet at 0, face to +Z), move(t, beat, mood) }. beat: 0..1 after its last sound; mood:
// 'home' | 'held' | 'covered' | 'van' | 'cross' (missed) | 'happy' (just caught)
export function makeDomovyk(id) {
  const { root, parts: p, material } = bake(make[id]());
  const group = new THREE.Group(); group.name = `domovyk ${id}`; group.add(root);
  const base = Object.fromEntries(Object.entries(p).map(([k, o]) => [k, { p: o.position.clone(), r: o.rotation.clone() }]));
  const add = (n, x = 0, y = 0, z = 0) => p[n] && p[n].rotation.set(base[n].r.x + x, base[n].r.y + y, base[n].r.z + z);
  let side = 1, was = 1;
  return { id, group, material, move(t, since, mood) {
    // `since` s after its last sound: a quick kick that dies away
    if (since < was) side = -side;
    was = since;
    const kick = Math.exp(-since * 7) * Math.min(1, since * 40 + 0.4), cross = mood === 'cross', glad = mood === 'happy';
    const blink = ((t * 0.37 + id.length) % 1) < 0.035 ? 0.08 : 1;
    if (p.eyes) p.eyes.scale.set(cross ? 1.18 : 1, blink * (cross ? 1.25 : 1), 1);
    root.position.y = (cross ? Math.abs(Math.sin(t * 17)) * 0.07 : glad ? Math.abs(Math.sin(t * 9)) * 0.06 : 0) + kick * 0.012;
    root.rotation.z = cross ? Math.sin(t * 34) * 0.12 : 0;
    if (id === 'clock') {
      add('body', 0, 0, side * (0.05 + 0.15 * (1 - Math.exp(-since * 9))));   // tick — to one side, tock — to the other
      add('handL', 0, 0, kick * 0.5); add('handR', 0, 0, -kick * 0.5);
      add('bellL', 0, 0, kick * 0.25); add('bellR', 0, 0, -kick * 0.25);
    } else if (id === 'drop') {
      const s = 1 - kick * 0.2 + Math.sin(Math.min(1, since * 1.6) * Math.PI) * 0.05;
      p.body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      const fall = Math.min(1, since / 0.28);
      p.tear.position.y = base.tear.p.y - fall * fall * 0.13; p.tear.scale.setScalar(since < 0.28 ? 1 : Math.min(1, (since - 0.28) * 1.1));
      if (since >= 0.28) p.tear.position.y = base.tear.p.y;
      add('valve', 0, t * 0.5 + kick);
    } else {
      const o = 1.3 + 0.55 * Math.sin(Math.min(1, since / 0.7) * Math.PI) + (cross ? 0.4 : 0);   // the doors swing with the creak
      add('doorL', 0, -o); add('doorR', 0, o);
      add('body', 0, Math.sin(t * 1.3) * 0.06, side * 0.08 * Math.min(1, since * 3)); add('hanger', 0, 0, -side * 0.12 * kick); add('sock', kick * 0.6);
    }
  } };
}

// ---------- the glow behind a domovyk and on what it stands on ----------
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,.85)'); r.addColorStop(0.35, 'rgba(255,255,255,.34)'); r.addColorStop(0.7, 'rgba(255,255,255,.09)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return (glowTex = new THREE.CanvasTexture(c));
}
export function makeGlow(color, size) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  m.name = 'domovyk glow'; m.renderOrder = 4;
  return m;
}
// a thief's woollen hat: «Прикрити»
export function makeHat() {
  const r = new THREE.Group();
  P(new THREE.SphereGeometry(0.2, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.56), M('#33507e'), r, [0, 0, 0], { s: [1, 1.05, 1], ol: 0.012 });
  P(G.tor(0.198, 0.036), M('#e8dcc0'), r, [0, -0.045, 0], { r: [Math.PI / 2, 0, 0], ol: 0.01 });
  P(G.tor(0.168, 0.014), M('#ff5a66'), r, [0, 0.11, 0], { r: [Math.PI / 2, 0, 0], ol: 0 });
  P(G.sph(0.05), M('#e8dcc0'), r, [0, 0.225, 0], { ol: 0.01 });
  return bake(r).root;
}

// the three together as a picture (a data URL) for the start card: drawn once by the game's own renderer
export function portraits(renderer, w = 720, h = 330) {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 10), rt = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
  DOMOVYKS.forEach((id, i) => { const f = makeDomovyk(id); f.group.position.x = [-0.46, 0.02, 0.45][i]; f.group.rotation.y = [0.25, 0, -0.3][i]; f.move(0.4, id === 'ward' ? 0.35 : 0.06, 'home'); scene.add(f.group); });
  cam.position.set(0, 0.38, 1.74); cam.lookAt(0, 0.285, 0);
  const old = renderer.getRenderTarget(), c0 = renderer.getClearColor(new THREE.Color()).clone(), a0 = renderer.getClearAlpha();
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, cam);
  const px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px);
  renderer.setRenderTarget(old); renderer.setClearColor(c0, a0); rt.dispose();
  scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), im = g.createImageData(w, h), srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  const lut = Uint8Array.from({ length: 256 }, (_, i) => Math.round(srgb(i / 255) * 255));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 4, a = px[i + 3];
    for (let k = 0; k < 3; k++) im.data[o + k] = a ? lut[Math.min(255, Math.round(px[i + k] * 255 / a))] : 0;
    im.data[o + 3] = a;
  }
  g.putImageData(im, 0, 0);
  return c.toDataURL('image/png');
}

// the three silhouettes for the page (the counter, the arrows): inline SVG, 24 x 24
export const ICONS = {
  clock: '<path d="M12 5.2a7.3 7.3 0 1 0 0 14.6 7.3 7.3 0 0 0 0-14.6Zm0 2v5.5l3.4 2"/><path d="M4.2 7.4a3 3 0 0 1 4.3-3.6M19.8 7.4a3 3 0 0 0-4.3-3.6M7.6 19l-1.6 2.4M16.4 19l1.6 2.4"/>',
  drop: '<path d="M12 2.8c3.6 5 6.2 8 6.2 11.6a6.2 6.2 0 0 1-12.4 0C5.8 10.8 8.4 7.8 12 2.8Z"/><path d="M9 14.6a3.2 3.2 0 0 0 2.6 3.1"/>',
  ward: '<path d="M6 5.4h12v14H6zM12 5.4v14M10.3 11.6v1.8M13.7 11.6v1.8M7.4 19.4V22M16.6 19.4V22"/><path d="M8.4 5.2 12 2.6l3.6 2.6"/>',
};
