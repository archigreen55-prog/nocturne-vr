// Petrovych's sleep: he snores in the chair, a noise he hears adds to `wake`, at 1 he wakes, goes to look, comes back,
// nods off and sleeps again, each time a little deeper (a careless player still gets to the end). Plain rules (tests/domovyk.test.mjs): what he hears and where he walks comes from outside.
export class Doze {
  constructor(rules) { this.R = rules; this.reset(); }
  reset() { this.state = 'asleep'; this.wake = 0; this.t = 0; this.breath = 0; this.wakes = 0; this.why = null; }
  get asleep() { return this.state === 'asleep'; }
  get blind() { return this.state !== 'up'; }          // asleep, blinking, nodding off: he sees nothing
  // where in one breath: { part: 'in' | 'hold' | 'out' | 'rest', k: 0..1 }
  get phase() {
    const S = this.R.snore; let b = this.breath;
    for (const p of ['in', 'hold', 'out', 'rest']) { if (b < S[p]) return { part: p, k: b / S[p] }; b -= S[p]; }
    return { part: 'rest', k: 1 };
  }
  get snoring() { return this.asleep && (this.phase.part === 'in' || this.phase.part === 'out'); }
  // k: how loud it is to him (0..1); where: the noise. True: that one woke him
  hear(kind, k, where = null) {
    if (this.state !== 'asleep' && this.state !== 'drowsy') return false;
    const R = this.R, add = k * (R.gain[kind] ?? R.gain.other) * Math.max(R.deepest, R.deeper ** this.wakes) * (this.snoring ? R.snoreK : this.state === 'drowsy' ? R.drowsyK : 1);
    return this.disturb(add, where);
  }
  disturb(add, where = null) {
    if (this.state !== 'asleep' && this.state !== 'drowsy') return false;
    this.wake += add;
    if (this.wake < 1) return false;
    if (this.state === 'asleep') this.wakes++;
    this.wake = 1; this.state = 'waking'; this.t = 0; this.why = where;
    return true;
  }
  // seated: he sits in his chair with nothing on his mind. Returns the state he has just come to, or null
  update(dt, seated) {
    const R = this.R; this.t += dt;
    if (this.state === 'asleep') {
      const total = R.snore.in + R.snore.hold + R.snore.out + R.snore.rest;
      this.breath = (this.breath + dt) % total;
    }
    if (this.state === 'asleep' || this.state === 'drowsy') this.wake = Math.max(0, this.wake - R.calm * dt);
    const go = (s) => { this.state = s; this.t = 0; return s; };
    if (this.state === 'waking' && this.t >= R.waking) { this.wake = 0; return go('up'); }
    if (this.state === 'up' && seated) return go('drowsy');
    if (this.state === 'drowsy' && this.t >= R.drowsy) { this.breath = 0; this.wake = 0; return go('asleep'); }
    return null;
  }
}
