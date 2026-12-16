// Scream replay without the game in it (plan 2026-12-13 scream-echo §3.2). The game knows what it
// played: next to the microphone ring the scream recorder keeps a ring of the game's own bus (`master`,
// audio.js), written in the same audio callback, so both have one clock. When the round is over, the
// one clip that stays on the board is compared with the bus around it.
//
// This module is plain arithmetic (no Web Audio, no DOM): the same code runs in the browser after the
// round and in Node in tests/screamEcho.test.mjs.
//
//   toRate(x, rate, 16000)  low-pass + resample (the voice needs no more than 8 kHz; 3-7 times less work)
//   findDelay(mic, bus, …)  how much later the game's sound reaches the microphone (speaker, air, phone):
//                           GCC-PHAT over 0-500 ms, sub-sample by a parabola through the peak
//   analyse(mic, bus, rate) the numbers for the report: delay, how sure, how much game is in the clip

export const RATE = 16000;
export const MAX_DELAY = 0.5;   // s: the bus ring is this much longer than the clip (Bluetooth: up to ~300 ms)

// ---------- resampling ----------
// Windowed-sinc low-pass at 0.45 of the lower rate, then linear interpolation. Good enough for a
// correlation and a filter at 16 kHz; it is never played back.
export function toRate(x, from, to = RATE) {
  if (from === to) return Float32Array.from(x);
  const fc = 0.45 * Math.min(from, to) / from, half = 24, taps = new Float32Array(2 * half + 1);
  let sum = 0;
  for (let i = -half; i <= half; i++) {
    const s = i === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * i) / (Math.PI * i);
    const w = 0.42 + 0.5 * Math.cos(Math.PI * i / (half + 1)) + 0.08 * Math.cos(2 * Math.PI * i / (half + 1));
    taps[i + half] = s * w; sum += s * w;
  }
  for (let i = 0; i < taps.length; i++) taps[i] /= sum;
  const step = from / to, n = Math.floor((x.length - 1) / step) + 1, out = new Float32Array(n);
  const at = (j) => {   // the low-passed input at integer index j
    let s = 0;
    for (let k = -half; k <= half; k++) { const q = j + k; if (q >= 0 && q < x.length) s += x[q] * taps[k + half]; }
    return s;
  };
  for (let i = 0; i < n; i++) {
    const p = i * step, j = Math.floor(p), f = p - j;
    out[i] = f < 1e-6 ? at(j) : at(j) * (1 - f) + at(j + 1) * f;
  }
  return out;
}

// ---------- FFT (radix 2, in place) ----------
export function fft(re, im, inverse = false) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
export const pow2 = (n) => { let p = 1; while (p < n) p <<= 1; return p; };

// ---------- the delay ----------
// mic: the clip (length L); bus: the game bus over the same moment plus `maxLag` samples before it
// (length L + maxLag), so bus[maxLag + i] was played at the same callback as mic[i] was recorded.
// The game's echo in the microphone is bus delayed by d: mic[i] ≈ h * bus[maxLag + i - d].
// Returns { lag (samples, fractional), peak (PHAT peak, 0..1: how coherent), sharp (peak over the
// correlation's rms in the search range: > ~6 = a real echo) }.
export function findDelay(mic, bus, maxLag) {
  const N = pow2(mic.length + bus.length);
  const ar = new Float64Array(N), ai = new Float64Array(N), br = new Float64Array(N), bi = new Float64Array(N);
  ar.set(mic); br.set(bus);
  fft(ar, ai); fft(br, bi);
  // cross-spectrum conj(A)·B, PHAT-weighted (phase only), with a floor so silent bins add no noise
  let maxMag = 0;
  const cr = new Float64Array(N), ci = new Float64Array(N), mag = new Float64Array(N);
  for (let k = 0; k < N; k++) {
    cr[k] = ar[k] * br[k] + ai[k] * bi[k];
    ci[k] = ar[k] * bi[k] - ai[k] * br[k];
    mag[k] = Math.hypot(cr[k], ci[k]);
    if (mag[k] > maxMag) maxMag = mag[k];
  }
  const floor = maxMag * 1e-4 + 1e-20;
  for (let k = 0; k < N; k++) { const m = Math.max(mag[k], floor); cr[k] /= m; ci[k] /= m; }
  fft(cr, ci, true);
  // c[m] = Σ mic[i]·bus[i + m]; the echo is at m = maxLag - d, d in [0, maxLag]
  let best = -1, bestV = 0, ss = 0;
  for (let m = 0; m <= maxLag; m++) {
    const v = Math.abs(cr[m]); ss += v * v;
    if (v > bestV) { bestV = v; best = m; }
  }
  const rms = Math.sqrt(ss / (maxLag + 1)) || 1e-20;
  let frac = 0;
  if (best > 0 && best < maxLag) {
    const y0 = Math.abs(cr[best - 1]), y1 = bestV, y2 = Math.abs(cr[best + 1]), den = y0 - 2 * y1 + y2;
    if (den < 0) frac = Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / den));
  }
  return { lag: maxLag - (best + frac), peak: bestV, sharp: bestV / rms };
}

// ---------- levels ----------
export const db = (x) => (x > 1e-10 ? 10 * Math.log10(x) : -100);
export function power(x, from = 0, to = x.length) {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i] * x[i];
  return s / Math.max(1, to - from);
}
// the bus as the microphone got it, by integer delay: bus[maxLag + i - d], i over the clip
export function aligned(bus, len, maxLag, lag) {
  const d = Math.round(lag), out = new Float32Array(len);
  for (let i = 0; i < len; i++) { const j = maxLag + i - d; if (j >= 0 && j < bus.length) out[i] = bus[j]; }
  return out;
}
// Pearson correlation of two equally long signals (0 = unrelated, 1 = one is the other scaled)
export function corr(a, b) {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return aa > 0 && bb > 0 ? ab / Math.sqrt(aa * bb) : 0;
}

// ---------- what the report shows (PR A: nothing in the clip changes yet) ----------
// mic: the clip at `rate`; bus: the bus ring cut for it (MAX_DELAY s longer, at the same rate).
export function analyse(mic, bus, rate, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
  const t0 = now();
  const m = toRate(mic, rate), b = toRate(bus, rate), maxLag = Math.max(0, b.length - m.length);
  const busDb = db(power(b, maxLag)), micDb = db(power(m));
  const out = { delayMs: null, sure: 0, corr: 0, micDb: +micDb.toFixed(1), busDb: +busDb.toFixed(1) };
  if (busDb > -80 && micDb > -90) {
    const d = findDelay(m, b, maxLag);
    out.delayMs = +(d.lag / RATE * 1000).toFixed(1);
    out.sure = +d.sharp.toFixed(1);
    out.corr = +Math.abs(corr(m, aligned(b, m.length, maxLag, d.lag))).toFixed(3);
  }
  out.ms = +(now() - t0).toFixed(1);
  return out;
}
