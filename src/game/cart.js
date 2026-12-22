// A long heavy thing on wheels, pushed or pulled by its handle. Pure logic over a «push this circle out of the walls»
// function, so any house will do (numbers: CFG.voiceDemo.cart). No physics engine: a rigid rod of three circles that
// rolls where the person at its handle walks, turns to where they look and slides along walls.
// Yaw as the player's: 0 looks north (-Z), forward = (-sin yaw, -cos yaw); the handle is at its back end.

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EPS = 0.0008;   // m: touching. Well under a crawl's step (0.18 m/s = 2.5 mm a frame), or it would never get through a door

export class Cart {
  // C: { length, width, skin, handle, turn: [slow, fast], turnAt }; resolve(x, z, r) -> [x, z]: out of walls and doors;
  // person: the radius of the one who pushes
  constructor(C, resolve, person = 0.22) {
    this.C = C; this.resolve = resolve;
    const r = C.width / 2 + C.skin, h = C.length / 2 - C.width / 2;
    this.body = [[h, r], [0, r], [-h, r]];                    // [offset along the axis, radius]
    this.handleAt = -(C.length / 2 + C.handle);
    this.person = person;
    this.inertia = C.length * C.length / 12;
    this.place(0, 0, 0);
  }

  place(x, z, yaw) { this.x = x; this.z = z; this.yaw = yaw; this.moved = 0; this.blocked = false; this.rolled = 0; }
  at(o) { return [this.x - Math.sin(this.yaw) * o, this.z - Math.cos(this.yaw) * o]; }
  // where the one who pushes stands: at the handle, or beside it when a wall or a door post is there
  get handle() { const [x, z] = this.at(this.handleAt); return this.resolve(x, z, this.person); }
  get front() { return this.at(this.C.length / 2); }
  get back() { return this.at(-this.C.length / 2); }

  // One frame at the handle. move: the stick ({ x right, y forward }): only where to, never how fast; look: the
  // person's yaw; speed: what the voice gives (m/s). Returns the metres it really went.
  push(dt, move, look, speed) {
    const m = Math.hypot(move.x, move.y);
    this.moved = 0; this.blocked = false;
    if (!(speed > 0) || m < 0.15 || !(dt > 0)) return 0;
    const v = speed, n = Math.max(1, Math.ceil(v * dt / 0.03));
    const x0 = this.x, z0 = this.z;
    for (let i = 0; i < n; i++) this.step(dt / n, move.x / m, move.y / m, look, v);
    this.moved = Math.hypot(this.x - x0, this.z - z0);
    this.rolled += this.moved;
    this.blocked = this.moved < v * dt * 0.25;
    return this.moved;
  }

  step(dt, mx, my, look, v) {
    // it turns to where the person looks; looking back over it, they pull it behind them
    let to = wrap(look - this.yaw), dir = 1;
    if (Math.abs(to) > 1.9) { to = wrap(look + Math.PI - this.yaw); dir = -1; }
    const T = this.C.turn, w = (T[0] + (T[1] - T[0]) * Math.min(1, v / this.C.turnAt)) * dt;
    const turn = Math.abs(my) > 0.3 ? Math.max(-w, Math.min(w, to)) : 0;
    // walls in the way of the turn (a doorway): it rolls on straight and turns once there is room, so it never
    // wedges itself across a door
    if (turn && this.roomToTurn(turn) && this.roll(turn, my * dir * v * dt, mx * dir * v * dt)) return;
    this.roll(0, my * dir * v * dt, mx * dir * v * dt);
  }

  // would the body itself (the person can step aside) turn this much without touching anything?
  roomToTurn(turn) {
    const o = this.body[2][0], [bx, bz] = this.at(o), yaw = this.yaw + turn;
    for (const [q, r] of this.body) {
      const px = bx - Math.sin(yaw) * (q - o), pz = bz - Math.cos(yaw) * (q - o), [rx, rz] = this.resolve(px, pz, r);
      if (Math.hypot(rx - px, rz - pz) > EPS) return false;
    }
    return true;
  }

  // Turn about its back wheels (the front swings, the person hardly moves), then roll along its own axis and
  // sideways (castors). False: no room, it stays where it was.
  roll(turn, along, right) {
    const x = this.x, z = this.z, yaw = this.yaw, o = this.body[2][0], [bx, bz] = this.at(o);
    this.yaw += turn;
    const [cx, cz] = this.at(o), ax = -Math.sin(this.yaw), az = -Math.cos(this.yaw);
    this.x += bx - cx + ax * along - az * right;
    this.z += bz - cz + az * along + ax * right;
    if (this.settle(this.body)) {
      const [hx, hz] = this.at(this.handleAt), [px, pz] = this.handle;
      if (Math.hypot(px - hx, pz - hz) < this.C.aside) return true;   // the arms are only so long
    }
    this.x = x; this.z = z; this.yaw = yaw;
    return false;
  }

  // Out of the walls as one stiff piece: each circle's push moves the whole body and turns it. False: no room.
  settle(circles) {
    const I = this.inertia;
    for (let it = 0; it < 24; it++) {
      let worst = 0;
      for (const [o, r] of circles) {
        const [px, pz] = this.at(o), [qx, qz] = this.resolve(px, pz, r), dx = qx - px, dz = qz - pz, d = Math.hypot(dx, dz);
        if (d < 1e-5) continue;
        worst = Math.max(worst, d);
        const ax = -Math.sin(this.yaw), az = -Math.cos(this.yaw);
        const along = dx * ax + dz * az, left = dx * az - dz * ax;   // left of forward is (az, -ax): where +yaw swings the front
        const k = left * I / (I + o * o);
        this.x += along * ax + k * az; this.z += along * az - k * ax;
        this.yaw += left * o / (I + o * o);
      }
      if (worst < EPS) return true;
    }
    return false;
  }

  // Keeps another body (the guard, the player beside it) out of the thing. Returns [x, z].
  keepOut(x, z, r) {
    const s = this.body[0][0], ax = -Math.sin(this.yaw), az = -Math.cos(this.yaw);
    const t = Math.max(-s, Math.min(s, (x - this.x) * ax + (z - this.z) * az));
    const cx = this.x + ax * t, cz = this.z + az * t, R = r + this.C.width / 2, dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d >= R) return [x, z];
    if (d < 1e-6) return [cx + az * R, cz - ax * R];
    return [cx + dx / d * R, cz + dz / d * R];
  }

  // the box round it, for the eyes (level.furniture: cover is axis-aligned)
  bounds(out = {}) {
    const [fx, fz] = this.front, [bx, bz] = this.back, w = this.C.width / 2, s = Math.abs(Math.sin(this.yaw)), c = Math.abs(Math.cos(this.yaw));
    out.minX = Math.min(fx, bx) - w * c; out.maxX = Math.max(fx, bx) + w * c;
    out.minZ = Math.min(fz, bz) - w * s; out.maxZ = Math.max(fz, bz) + w * s;
    return out;
  }
}
