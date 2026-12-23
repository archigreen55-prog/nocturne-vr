// A domovyk («a sound that came alive»): its rhythm, catching it in that rhythm, how loud the ones in the arms are.
// Plain rules: no house, no page, no three.js (tests/domovyk.test.mjs runs them as they are).

// how far (s) moment t is from the nearest beat of a sound that comes every `period` s, `at` s into it: - before, + after
export function offBeat(t, period, at) {
  const p = (((t - at) / period) % 1 + 1) % 1;
  return (p > 0.5 ? p - 1 : p) * period;
}
// the number of the last beat at or before t
export const beatNo = (t, period, at) => Math.floor((t - at) / period + 1e-6);

// Catching: `hits` presses in the domovyk's own rhythm. Wireless headphones and slow hands are late by the same amount
// every time, so the first press sets the lag and the next ones have to keep it. A miss takes one hit away, never all.
export class Catch {
  constructor(rules, { period, at, hits }) { Object.assign(this, { R: rules, period, at, need: hits }); this.fails = 0; this.reset(); }
  reset() { this.hits = 0; this.lag = null; this.last = -1e9; this.lastBeat = null; }
  // after a few misses in a row it is patient: wider and wider, until a hit
  get ease() { const R = this.R; return Math.min(R.easeMax, 1 + R.ease * Math.max(0, this.fails - R.easeAfter + 1)); }
  get progress() { return this.hits / this.need; }
  // a press at t: 'hit' | 'caught' | 'miss' | null (the same finger bounced)
  press(t) {
    const R = this.R;
    if (t - this.last < R.repeat) return null;
    this.last = t;
    const ease = this.ease, tol = (this.period > 1 ? R.tolSlow : R.tol) * ease, late = R.late * ease, early = R.early * ease;
    if (this.lag === null) {
      let d = offBeat(t, this.period, this.at);
      if (d < -early && d + this.period <= late) d += this.period;
      if (d < -early || d > late) return this.miss();
      this.lag = d;
    } else {
      const d = offBeat(t - this.lag, this.period, this.at);
      if (Math.abs(d) > tol) return this.miss();
    }
    const beat = Math.round((t - this.lag - this.at) / this.period);
    if (beat === this.lastBeat) return this.miss();
    if (this.lastBeat !== null) this.lag += offBeat(t - this.lag, this.period, this.at) * 0.35;   // the hand drifts a little
    this.lastBeat = beat; this.fails = 0;
    return ++this.hits >= this.need ? 'caught' : 'hit';
  }
  miss() { this.fails++; this.hits = Math.max(0, this.hits - 1); if (!this.hits) { this.lag = null; this.lastBeat = null; } return 'miss'; }
  // no press for a while: it forgets (true once)
  update(t) { if (this.hits && t - this.last > Math.max(this.R.idle, this.period * 2.6)) { this.reset(); return true; } return false; }
}

// how far one of `n` in the arms is heard (m)
export const carriedRadius = (loud, n, covered, C) => loud * (1 + C.more * Math.max(0, n - 1)) * (covered ? C.cover : 1);

// the stars, each for itself: [all three in the van, he never woke, a drawing on his face]
export const starsOf = ({ inVan, wakes, drawn }) => [inVan >= 3, inVan >= 3 && wakes === 0, inVan >= 3 && !!drawn];
