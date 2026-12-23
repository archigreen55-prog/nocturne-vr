// Drawing with a finger on a sleeping face (?demo=domovyk). A thin copy of the front of the head lies 3 mm over it and turns
// with the head's bone, so the drawing stays on him when he walks; a finger's ray hits that copy and gives a point of the
// picture. The lines are a list in memory, never saved and never sent. Here too: his closed eyelids and the Z's over him.
import * as THREE from 'three';
import { quietRandom } from '../style/quiet.js';
import { lit } from '../style/materials.js';
import { CFG } from '../config/index.js';

const UP = 0.004;

// The front of the head from the figure's own mesh, in the head bone's space (the face looks to -Z)
function shellOf(fig, S, extra) {
  const g = fig.near.mesh.geometry, P = g.attributes.position, B = g.attributes.skinIndex, F = g.attributes.aFlat, bone = fig.bones.head;
  const inv = bone.getWorldPosition(new THREE.Vector3()); fig.root.worldToLocal(inv);   // called in the rest pose
  const head = fig.near.mesh.skeleton.bones.indexOf(bone), idx = g.index;
  const n = idx ? idx.count : P.count, at = (i) => (idx ? idx.getX(i) : i);
  const pos = [], uv = [], v = [0, 1, 2].map(() => new THREE.Vector3()), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), N = new THREE.Vector3();
  const put = () => {
    e1.subVectors(v[1], v[0]); e2.subVectors(v[2], v[0]); N.crossVectors(e1, e2);
    if (N.lengthSq() < 1e-14) return;
    N.normalize();
    if (N.z > -0.08 || Math.max(v[0].z, v[1].z, v[2].z) > 0.06) return;
    // away from the middle of the head, not along each face's own normal: neighbours stay joined, a line has no gaps
    for (const p of v) { const l = Math.hypot(p.x, p.y - 0.23, p.z) || 1; pos.push(p.x + p.x / l * UP, p.y + (p.y - 0.23) / l * UP, p.z + p.z / l * UP); uv.push(0.5 - p.x / S, 0.5 + (p.y - 0.23) / S); }
  };
  for (let i = 0; i < n; i += 3) {
    const a = at(i);
    if (B.getX(a) !== head || F.getX(a) > 0.5) continue;   // the outline and what glows are not skin
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, at(i + k)).sub(inv);
    put();
  }
  if (extra) {
    const p = extra.attributes.position;
    for (let i = 0; i < p.count; i += 3) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, i + k); put(); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

export class FacePaint {
  // fig: his figure (style/figures.js) in its rest pose; D: CFG.domovyk.draw; R: his head's radius (m)
  constructor(fig, D, { R = 0.27, skin = 0xf2dcc0 } = {}) {
    this.D = D; this.strokes = []; this.cur = null;
    quietRandom(() => {
      const c = this.canvas = document.createElement('canvas'); c.width = c.height = D.size;
      this.g = c.getContext('2d'); this.g.lineCap = this.g.lineJoin = 'round';
      this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
      // closed eyelids: a little larger than the eyes, with a line of lashes
      const lids = this.lids = new THREE.Group(), geos = []; lids.name = 'eyelids';
      for (const s of [-1, 1]) {
        const ez = Math.sqrt(1 - 0.34 ** 2 - 0.12 ** 2) * 0.93 * R;   // where style/toon.js puts his eyes
        const geo = new THREE.SphereGeometry(0.285 * R, 20, 14); geo.scale(1, 1.13, 0.74); geo.translate(s * 0.34 * R, 0.97 * R, -ez);
        const n = geo.attributes.position.count, col = new Float32Array(n * 3), k = new THREE.Color(skin).multiplyScalar(0.94);
        for (let i = 0; i < n; i++) col.set([k.r, k.g, k.b], i * 3);
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geos.push(geo.toNonIndexed());
        const m = new THREE.Mesh(geo, lit({ grade: 0, lift: CFG.style.figureLift })); lids.add(m);
        const lash = new THREE.Mesh(new THREE.TorusGeometry(0.17 * R, 0.026 * R, 6, 14, Math.PI * 0.8), new THREE.MeshBasicMaterial({ color: 0x2a1b1a }));
        lash.position.set(s * 0.37 * R, 0.96 * R, -ez - 0.215 * R); lash.rotation.set(-0.25, -s * 0.12, Math.PI * 1.1); lids.add(lash);
      }
      // eyes wide open for the last scene: bright by themselves (his own are half shut, and the fire paints them red)
      const eyes = this.eyes = new THREE.Group(), ez = Math.sqrt(1 - 0.34 ** 2 - 0.12 ** 2) * 0.93 * R, flat = (c) => new THREE.MeshBasicMaterial({ color: c, fog: false });
      eyes.name = 'eyes open'; eyes.visible = false; this.pupils = [];
      for (const s of [-1, 1]) {
        const ball = (r, c, k, z, holder) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r * R, 18, 12), flat(c)); m.scale.set(...k); m.position.z = z * R; holder.add(m); return m; };
        const g = new THREE.Group(), pu = new THREE.Group(); g.position.set(s * 0.34 * R, 0.97 * R, -ez);
        ball(0.29, 0x111725, [1.05, 1.19, 0.66], 0.012, g); ball(0.29, 0xfffaf0, [1, 1.13, 0.76], 0, g);
        ball(0.12, 0x111725, [1, 1.1, 0.4], -0.2, pu); ball(0.035, 0xffffff, [1, 1, 0.4], -0.25, pu).position.set(0.04 * R, 0.05 * R, -0.25 * R);
        g.add(pu); eyes.add(g); this.pupils.push([s, pu]);
      }
      fig.bones.head.add(eyes);
      this.lidMats = lids.children.filter((m) => m.material.userData.lift).map((m) => m.material);
      fig.bones.head.add(lids);
      const all = new THREE.BufferGeometry(), a = geos.flatMap((q) => [...q.attributes.position.array]);
      all.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
      const shell = this.mesh = new THREE.Mesh(shellOf(fig, D.face, all), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: false }));
      shell.name = 'face drawing'; shell.renderOrder = 3; shell.frustumCulled = false;
      fig.bones.head.add(shell);
    });
    this.ray = new THREE.Raycaster(); this.p = new THREE.Vector2();
  }
  // his open eyes: x, y in -1..1; cross: both look at the nose
  stare(on, x = 0, y = 0, cross = false) {
    this.eyes.visible = on; if (!on) return;
    for (const [s, p] of this.pupils) p.position.set((cross ? -s : x) * 0.03, y * 0.03, (Math.abs(x) + Math.abs(y)) * 0.004);
  }
  set asleep(on) { this.lids.visible = on; }
  // the point of the face under a finger: nx, ny in -1..1 of the screen; null: past it
  at(nx, ny, camera) {
    this.ray.setFromCamera(this.p.set(nx, ny), camera);
    const h = this.ray.intersectObject(this.mesh, false)[0];
    return h ? [h.uv.x, h.uv.y] : null;
  }
  down(color, uv) { this.cur = null; this.color = color; if (uv) this.move(uv); }
  // the finger is over uv now (null: off the face: the line breaks and goes on where it comes back)
  move(uv) {
    if (!uv) { this.cur = null; return; }
    const far = this.cur && Math.hypot(uv[0] - this.cur.p.at(-1)[0], uv[1] - this.cur.p.at(-1)[1]);
    if (!this.cur || far > 0.16) { this.cur = { c: this.color, p: [uv], first: !this.held }; this.strokes.push(this.cur); this.held = true; this.line(this.cur, 0); return; }
    if (far < 0.004) return;
    this.cur.p.push(uv); this.line(this.cur, this.cur.p.length - 2);
  }
  up() { this.cur = null; this.held = false; }
  line(s, from) {
    const { g, D } = this, k = D.size;
    g.strokeStyle = g.fillStyle = s.c; g.lineWidth = D.width / D.face * k;
    const xy = ([u, v]) => [u * k, (1 - v) * k];
    g.beginPath();
    if (s.p.length === 1) { const [x, y] = xy(s.p[0]); g.arc(x, y, g.lineWidth / 2, 0, 7); g.fill(); }
    else { g.moveTo(...xy(s.p[from])); for (let i = from + 1; i < s.p.length; i++) g.lineTo(...xy(s.p[i])); g.stroke(); }
    this.tex.needsUpdate = true;
  }
  redraw() { this.g.clearRect(0, 0, this.D.size, this.D.size); for (const s of this.strokes) { this.line({ ...s, p: [s.p[0]] }, 0); if (s.p.length > 1) this.line(s, 0); } this.tex.needsUpdate = true; }
  // the last line, whole: also when it left the face and came back
  undo() { let s; do s = this.strokes.pop(); while (s && !s.first); this.cur = null; this.redraw(); }
  clear() { this.strokes.length = 0; this.cur = null; this.held = false; this.redraw(); }
  // m of lines
  get length() { let L = 0; for (const s of this.strokes) for (let i = 1; i < s.p.length; i++) L += Math.hypot(s.p[i][0] - s.p[i - 1][0], s.p[i][1] - s.p[i - 1][1]); return L * this.D.face; }
  get enough() { return this.length >= this.D.enough; }
}

// the Z's over a sleeper: they rise with his breath
export function makeZs() {
  return quietRandom(() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.font = '900 54px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 9; g.lineJoin = 'round'; g.strokeStyle = '#05070d'; g.fillStyle = '#cfe6ff';
    g.strokeText('Z', 32, 34); g.fillText('Z', 32, 34);
    const map = new THREE.CanvasTexture(c), group = new THREE.Group(); group.name = 'zzz';
    for (let i = 0; i < 3; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false })); group.add(s); }
    return { group, update(t, on) {
      group.children.forEach((s, i) => {
        const k = ((t / 3.6 + i / 3) % 1), a = on ? Math.min(1, k * 5) * Math.min(1, (1 - k) * 3) : 0;
        s.visible = a > 0.01; s.material.opacity = a; s.scale.setScalar(0.1 + k * 0.17); s.position.set(Math.sin(k * 5 + i) * 0.08 + k * 0.12, k * 0.65, 0);
      });
    } };
  });
}
