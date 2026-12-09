// Dev only (trailer mode): the security-camera shots. A fixed camera in a corner of a room watches the real game: the
// thieves (the player drawn as the figure a co-op friend would see, and a second thief: the game's own co-op figure
// fed poses as the network feeds them), the guard, the noise rings, the lights. The camera is the trailer's own; nothing
// in the picture is. Its look («A — noir», the owner's choice): the game's own colours (the rings keep theirs), a light
// barrel, a soft vignette, fine grain — one pass over the drawn frame. Its caption: «КАМ 02 · КУХНЯ · 03:14:07 ● REC».
//
// Layouts (T.cctv.layout): 'full' — one camera fills the frame; 'split' — a camera over the top half, the player's own
// eyes (the game's camera, the phone HUD's microphone) under it; 'grid' — four cameras 2 x 2.
// The game's own guard card (src/ui/hud.js .gsus: portrait, name, the house's suspicion bar, «?» / «!») is pinned beside
// the guard in the camera's picture, a thin line from it to his head; the game's own microphone block (.hud-tr) beside
// the thief who speaks (the player). Both are the HUD's real elements, updated by the game as always (systems/panel.js);
// only where they stand on the screen is the trailer's. The rest of the HUD is hidden.
import * as THREE from 'three';
import { G } from '../systems/state.js';
import { S } from '../i18n/index.js';
import { CFG } from '../config/index.js';
import { RemotePlayer } from '../net/remotePlayer.js';
import { animateThief } from '../style/anim.js';
import { MAX_SPEED } from '../xr/player.js';

// The cameras (metres, the dacha's own map). h: a 16:9 frame; v: a 9:16 one (a vertical camera sees the room its own way).
// Each one high in a corner, as a real one hangs.
export const CAMS = {
  yard: { n: '01', room: 'yard',
    h: { pos: [0.6, 4.6, 6.6], look: [6.6, 0, 10.6], fov: 70 },
    v: { pos: [0.4, 4.4, 5.4], look: [4.6, 0.2, 10.8], fov: 84 } },
  kitchen: { n: '02', room: 'kitchen',
    h: { pos: [-2.25, 2.45, -0.3], look: [-8.0, 0.2, -3.6], fov: 74 },
    v: { pos: [-2.25, 2.45, -0.3], look: [-7.2, 0.0, -3.4], fov: 88 } },
  living: { n: '03', room: 'living',
    h: { pos: [4.6, 2.45, -7.45], look: [-0.2, 0.3, -11.6], fov: 78 },
    v: { pos: [4.7, 2.45, -13.7], look: [-0.4, 0.1, -8.9], fov: 92 } },   // the south-east corner: him, the north wall, the doorway
  corridor: { n: '04', room: 'corridor',
    h: { pos: [4.6, 2.4, -5.15], look: [-6, 0.2, -6.3], fov: 62 },
    v: { pos: [5.5, 2.4, -5.15], look: [-6, 0, -6.3], fov: 70 } },
};

// the caption's clock: a night time (s from midnight) + the shot's own seconds
const hms = (s) => [s / 3600, (s / 60) % 60, s % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':');

const STYLE = `
body.trailer-cctv #hud .hud-eye, body.trailer-cctv #hud .hud-sub, body.trailer-cctv #hud .hud-tc, body.trailer-cctv #hud .hud-msg,
body.trailer-cctv #hud .gminis, body.trailer-cctv #gobanner { display: none !important; }
body.trailer-cctv #hud .gsus { position: fixed; width: 132px; }
body.trailer-cctv #hud .hud-tr { position: fixed; left: 0; top: 0; right: auto; bottom: auto; width: 128px; transform: none; }
body.trailer-cctv #hud .micdb { display: none; }
#cctv { position: fixed; inset: 0; z-index: 7; pointer-events: none; font: 700 13px/1 "DejaVu Sans Mono", ui-monospace, monospace; color: #fff; }
#cctv .cap { position: absolute; white-space: nowrap; padding: 4px 7px; background: rgba(11, 15, 26, .55); text-shadow: 1px 1px 2px #000; letter-spacing: .02em; }
#cctv .rec { color: #ff3b3b; }
#cctv .seam { position: absolute; background: #05070d; }
#cctv svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
#cctv line { stroke: #efe6d4; stroke-width: 1.5; stroke-linecap: round; filter: drop-shadow(0 0 2px #000); }
#cctv circle { fill: #efe6d4; }
`;

// the cells of a layout, CSS px from the top left (W x H: the window)
function cellsOf(layout, W, H) {
  if (layout === 'split') return [{ x: 0, y: 0, w: W, h: H / 2 }, { x: 0, y: H / 2, w: W, h: H / 2 }];
  if (layout === 'grid') return [0, 1, 2, 3].map((i) => ({ x: (i % 2) * W / 2, y: Math.floor(i / 2) * H / 2, w: W / 2, h: H / 2 }));
  return [{ x: 0, y: 0, w: W, h: H }];
}

const K = 0.12;   // the barrel's strength (the post pass and the tags' projection share it)
const POST_V = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const POST_F = `
uniform sampler2D tex; uniform vec2 res; uniform vec4 cells[4]; uniform float on[4]; uniform float seed;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed * 0.6180339) * 43758.5453); }
void main() {
  vec2 fc = vUv * res;
  vec3 col = texture2D(tex, vUv).rgb;
  for (int i = 0; i < 4; i++) {
    vec4 c = cells[i];
    if (on[i] > 0.5 && fc.x >= c.x && fc.x < c.x + c.z && fc.y >= c.y && fc.y < c.y + c.w) {
      vec2 p = (fc - c.xy) / c.zw * 2.0 - 1.0;
      float a = c.z / c.w, rr = (p.x * p.x * a * a + p.y * p.y) / (1.0 + a * a);   // 0 in the middle, 1 in a corner
      vec2 s = p * (1.0 + ${K.toFixed(3)} * rr) / (1.0 + ${K.toFixed(3)});              // barrel: the corners stay, the middle swells
      col = texture2D(tex, ((s * 0.5 + 0.5) * c.zw + c.xy) / res).rgb;
      col *= 1.0 - 0.55 * smoothstep(0.3, 1.0, rr);                                    // vignette
      col += (hash(floor(fc / 1.5)) - 0.5) * 0.075;                                     // grain
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export class Cctv {
  // spec: { layout, cams: [names, or null for the player's own eyes], night (s from midnight), tags: { card, mic } }
  constructor(T, spec) {
    this.T = T; this.spec = spec;
    this.cams = [0, 1, 2, 3].map(() => new THREE.PerspectiveCamera(60, 1, 0.05, 200));
    this.post = new THREE.ShaderMaterial({
      vertexShader: POST_V, fragmentShader: POST_F, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tex: { value: null }, res: { value: new THREE.Vector2() }, cells: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, on: { value: [0, 0, 0, 0] }, seed: { value: 0 } },
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post);
    quad.frustumCulled = false;
    this.postScene = new THREE.Scene(); this.postScene.add(quad);
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fb = null; this.frame = 0; this.t0 = null;
    this.dom();
  }

  dom() {
    if (!document.getElementById('cctvstyle')) {
      const st = document.createElement('style'); st.id = 'cctvstyle'; st.textContent = STYLE; document.head.append(st);
    }
    document.body.classList.add('trailer-cctv');
    const el = this.el = document.createElement('div');
    el.id = 'cctv';
    el.innerHTML = '<svg><line class="lc"/><circle class="cc" r="3"/><line class="lm"/><circle class="cm" r="3"/></svg>';
    document.body.append(el);
    this.caps = [];
  }

  // the captions of the layout's cells (rebuilt when the layout changes)
  captions(cells) {
    const key = this.spec.layout + this.spec.cams.join();
    if (this.capKey === key) return;
    this.capKey = key;
    for (const c of this.caps) c.remove();
    this.el.querySelectorAll('.seam').forEach((s) => s.remove());
    this.caps = [];
    const tall = innerHeight > innerWidth, W = innerWidth, H = innerHeight;
    this.spec.cams.forEach((name, i) => {
      const cell = cells[i], cam = name && CAMS[name];
      if (!cam) return;
      // inside the promo kit's safe box (vertical: x 60…960, y from 288 of 1920) and out of the subtitle band
      const small = this.spec.layout === 'grid';
      const left = cell.x + (tall ? (cell.x ? 8 : W * 60 / 1080) : 24), right = cell.x + cell.w - (tall ? (cell.x ? W * 120 / 1080 : 8) : 24);
      const top = cell.y + (tall && cell.y === 0 ? H * 300 / 1920 : 14) + (tall && cell.y > 0 && small ? 6 : 0);
      const a = document.createElement('div'); a.className = 'cap';
      a.textContent = `${S.trailer.cam(cam.n)} · ${S.trailer.rooms[cam.room]} · `;
      a.append(this.clock = document.createElement('span'));
      const b = document.createElement('div'); b.className = 'cap rec'; b.textContent = `● ${S.trailer.rec}`;
      const fs = small ? 10 : tall ? 13 : 18;
      for (const x of [a, b]) { x.style.top = `${top}px`; x.style.fontSize = `${fs}px`; }
      a.style.left = `${left}px`; b.style.left = 'auto'; b.style.right = `${W - right}px`;
      if (small) { b.style.top = `${top + fs * 2.2}px`; b.style.right = 'auto'; b.style.left = `${left}px`; }   // a narrow monitor: under the caption
      a.clocks = this.clock;
      this.el.append(a, b); this.caps.push(a, b);
    });
    if (cells.length > 1) for (const c of cells.slice(1)) {   // the seams between the monitors
      const s = document.createElement('div'); s.className = 'seam';
      Object.assign(s.style, c.x ? { left: `${c.x - 2}px`, top: `${c.y}px`, width: '4px', height: `${c.h}px` } : { left: '0', top: `${c.y - 2}px`, width: `${W}px`, height: '4px' });
      this.el.append(s);
    }
  }

  // the camera of cell i (its CAMS entry, sized to the cell)
  aim(i, name, cell) {
    const tall = cell.h > cell.w, def = CAMS[name][tall ? 'v' : 'h'], c = this.cams[i];
    c.fov = def.fov; c.aspect = cell.w / cell.h; c.updateProjectionMatrix();
    c.position.set(...def.pos); c.lookAt(...def.look); c.updateMatrixWorld(true);
    return c;
  }

  // the frame: each cell drawn by its camera into its part of the screen, then the look over the camera cells
  draw(draw, scene) {
    const r = G.renderer, W = innerWidth, H = innerHeight, pr = r.getPixelRatio();
    const cells = cellsOf(this.spec.layout, W, H);
    this.captions(cells);
    if (this.t0 === null) this.t0 = G.simT;
    this.frame++;
    const me = this.T.me;
    if (me) mirror(me, this.T);
    r.setScissorTest(true);
    this.drawn = [];
    cells.forEach((cell, i) => {
      const name = this.spec.cams[i];
      r.setViewport(cell.x, H - cell.y - cell.h, cell.w, cell.h);
      r.setScissor(cell.x, H - cell.y - cell.h, cell.w, cell.h);
      if (name) { const c = this.aim(i, name, cell); if (me) me.group.visible = true; draw(scene, c); this.drawn[i] = c; }
      else {   // the player's own eyes: the game's camera at this cell's shape; the player's own figure not drawn
        const c = G.camera, a = c.aspect;
        c.aspect = cell.w / cell.h; c.updateProjectionMatrix();
        if (me) me.group.visible = false;
        draw(scene, c);
        if (me) me.group.visible = true;
        c.aspect = a; c.updateProjectionMatrix();
        this.drawn[i] = null;
      }
    });
    r.setScissorTest(false);
    r.setViewport(0, 0, W, H);
    // the look: the drawn frame copied, then drawn again through the pass
    const bw = Math.round(W * pr), bh = Math.round(H * pr);
    if (!this.fb || this.fb.image.width !== bw || this.fb.image.height !== bh) {
      if (this.fb) this.fb.dispose();
      this.fb = new THREE.FramebufferTexture(bw, bh);
    }
    r.copyFramebufferToTexture(this.fb);
    const U = this.post.uniforms;
    U.tex.value = this.fb; U.res.value.set(bw, bh); U.seed.value = this.frame % 97;
    cells.forEach((cell, i) => { U.cells.value[i].set(cell.x * pr, (H - cell.y - cell.h) * pr, cell.w * pr, cell.h * pr); U.on.value[i] = this.spec.cams[i] ? 1 : 0; });
    for (let i = cells.length; i < 4; i++) U.on.value[i] = 0;
    const ac = r.autoClear; r.autoClear = false;
    draw(this.postScene, this.postCam);
    r.autoClear = ac;
    // the captions' clock, the pinned HUD elements
    const now = hms((this.spec.night || 3 * 3600 + 14 * 60) + (G.simT - this.t0));
    for (const c of this.caps) if (c.clocks) c.clocks.textContent = now;
    this.cells = cells;
    this.pin();
  }

  // a world point -> the screen (CSS px) through cell i's camera and the barrel; null: behind it or outside the cell
  toScreen(i, v) {
    const c = this.drawn[i], cell = this.cells[i];
    if (!c) return null;
    const p = v.clone().project(c);
    if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) return null;
    // the pass shows at q what was drawn at q (1 + K rr(q)) / (1 + K): find q for the drawn point p (a few steps)
    const a = cell.w / cell.h;
    let qx = p.x, qy = p.y;
    for (let k = 0; k < 6; k++) { const rr = (qx * qx * a * a + qy * qy) / (1 + a * a), f = (1 + K * rr) / (1 + K); qx = p.x / f; qy = p.y / f; }
    return { x: cell.x + (qx * 0.5 + 0.5) * cell.w, y: cell.y + (0.5 - qy * 0.5) * cell.h };
  }

  // the guard card and the microphone block where the shot wants them; a line from each to whom it belongs
  pin() {
    const tags = this.spec.tags || {}, hud = document.getElementById('hud');
    const svg = this.el.querySelector('svg');
    const one = (sel, tag, line, dot) => {
      const el = hud && hud.querySelector(sel), L = svg.querySelector(line), D = svg.querySelector(dot);
      // drawn as the game draws it (the game's own rules decide whether it is on the screen)
      const shown = el && tag && getComputedStyle(el).display !== 'none' && el.offsetWidth > 0;
      if (!el) return;
      if (!tag) { el.style.visibility = 'hidden'; L.style.display = D.style.display = 'none'; return; }
      el.style.visibility = '';
      const z = tag.zoom || 2, cell = this.cells[tag.cell || 0];
      el.style.zoom = z;
      // tag.at: the element's top left in the cell (shares of its width / height); right: from the cell's right edge
      const bw = el.offsetWidth * z, bh = el.offsetHeight * z;
      const x = cell.x + (tag.right ? cell.w * (1 - tag.at[0]) - bw : cell.w * tag.at[0]), y = cell.y + cell.h * tag.at[1];
      el.style.left = `${x / z}px`; el.style.top = `${y / z}px`;
      const who = shown && tag.to ? tag.to() : null, s = who ? this.toScreen(tag.cell || 0, who) : null;
      if (!s) { L.style.display = D.style.display = 'none'; return; }
      // from the element's edge nearest to the point
      const ex = Math.max(x, Math.min(x + bw, s.x)), ey = s.y > y + bh ? y + bh : s.y < y ? y : Math.max(y, Math.min(y + bh, s.y));
      L.style.display = D.style.display = '';
      L.setAttribute('x1', ex); L.setAttribute('y1', ey); L.setAttribute('x2', s.x); L.setAttribute('y2', s.y);
      D.setAttribute('cx', s.x); D.setAttribute('cy', s.y);
    };
    one('.gsus', tags.card, '.lc', '.cc');
    one('.hud-tr', tags.mic, '.lm', '.cm');
  }

  dispose() { this.el.remove(); document.body.classList.remove('trailer-cctv'); }
}

// where a figure's head is (a point a little over it: the tag's line ends there)
export const headOf = (g, up = 0.25) => () => new THREE.Vector3(g.x, (g.y || 0) + 1.75 + up, g.z);
export const thiefHead = (p, up = 0.2) => () => new THREE.Vector3(p.head.x, p.head.y + up, p.head.z);

// ---------------------------------------------------------------------------------------------------------------
// The thieves on camera.
// The player, drawn: the game draws no body for its own player (first person); a co-op friend's game draws this
// player as its figure (net/remotePlayer.js). That figure, fed this player's own pose each frame, is what the camera
// sees. It is not one of G.players (the player is already there, as itself): it makes no noise and no guard sees it twice.
export function playerFigure(T, thief = 'zoya') {
  const me = new RemotePlayer({ id: 'me', name: '', thief });
  T.G.scene.add(me.group);
  me.last = null;
  return me;
}
function mirror(me, T) {
  const p = G.player, h = p.head;
  const dt = 1 / T.fps;
  me.speed = me.last ? Math.hypot(h.x - me.last.x, h.z - me.last.z) / dt : 0;
  me.last = { x: h.x, z: h.z };
  me.head.copy(h); me.floorY = p.floorY || 0;
  me.yaw = p.yaw ?? p.lookYaw ?? 0; me.lookPitch = p.lookPitch || 0;
  me.crouched = !!(p.crouched || p.virtualCrouch);
  me.desk = G.hands && G.hands.desk || null;
  me.place();
  if (me.fig) animateThief(me, dt);
}

// The second thief: the game's own co-op figure (net/remotePlayer.js) — in G.players, so the guards see it and its
// steps are noise (systems/heist.js), as a friend's are in a real round — fed poses along a path as the network feeds
// them. Its loot it carries as the host keeps a friend's (systems/net.js: the item in front of it).
export function secondThief(T, thief = 'rita') {
  const f = new RemotePlayer({ id: 'friend', name: S.crew.names[thief] || '', thief });
  T.G.scene.add(f.group);
  T.G.players.push(f);
  f.go = null;
  return f;
}
// a way for it: points [x, z], speed (m/s), crouched, running; from the shot's second `at`
export function walk(f, path, { speed = 1.0, crouch = false, run = false, at = 0 } = {}) {
  f.go = { path: path.map((p) => p.slice()), speed, crouch, run, at, d: 0 };
}
// it takes an item as the host takes one for a friend (systems/net.js 'take')
export function take(f, it) {
  f.desk = it; it.netHolder = f.id; it.thrown = false;
  it.holders.length = 0; it.holders.push('friend'); it.state = 'held';
}
// before each frame: the pose along its way (the network's pose: x, z, eye height, yaw, crouch, speed, run)
export function drive(T, f, t) {
  const g = f.go, dt = 1 / T.fps;
  let x = f.head.x, z = f.head.z, yaw = f.yaw, sp = 0;
  if (g && t >= g.at && g.path.length > 1) {
    let step = g.speed * dt;
    while (step > 0 && g.path.length > 1) {
      const [a, b] = g.path, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      const left = len - g.d;
      if (step < left) { g.d += step; step = 0; } else { step -= left; g.path.shift(); g.d = 0; }
    }
    const [a, b = a] = g.path, len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = g.d / len;
    x = a[0] + (b[0] - a[0]) * u; z = a[1] + (b[1] - a[1]) * u;
    if (len > 0.01 && g.path.length > 1) yaw = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
    sp = g.path.length > 1 ? g.speed : 0;
  } else if (g && g.path.length) { x = g.path[0][0]; z = g.path[0][1]; }
  const crouch = !!(g && g.crouch);
  f.push({ x, z, y: crouch ? 1.05 : 1.6, fy: 0, yaw, pitch: -0.1, cr: crouch ? 1 : 0, sp, run: g && g.run ? 1 : 0 }, performance.now());
  f.update(dt, performance.now() + CFG.net.interpDelay * 1000, true);   // drawn where it is now (no network lag here)
  // its item in front of it (systems/net.js: the way the host keeps a friend's)
  const it = f.desk;
  if (it) {
    const fwd = it.twoHanded ? 0.6 : 0.5, down = it.twoHanded ? 0.75 : 0.45;
    it.mesh.position.set(f.head.x - Math.sin(f.yaw) * fwd, f.head.y - down, f.head.z - Math.cos(f.yaw) * fwd);
    it.mesh.quaternion.setFromAxisAngle(UP, f.yaw);
  }
}
const UP = new THREE.Vector3(0, 1, 0);
export const QUIET = () => CFG.player.quietSpeed;   // under this a thief's steps make no noise (xr/player.js)
export const FAST = MAX_SPEED;
