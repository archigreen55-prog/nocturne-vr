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

// =====================================================================================================
// PR B: the clip without the game (plan §3.2 + §3.3 + §3.4)
//
// The filter learns on more than the clip: the recorder hands over `learn` s of the microphone ending
// where the clip ends (the seconds before a shout are usually quiet — this is a stealth game) and the
// bus over the same span plus MAX_DELAY. Nothing of it is kept: only the cleaned clip.
//
//   1. the delay over the clip (findDelay); no echo found (headphones, a silent game) = the clip stays
//      exactly as it was (§3.4)
//   2. the echo path at 16 kHz, 2048 taps (128 ms after the direct sound): weighted least squares over
//      the whole span (the normal equations are Toeplitz: Levinson), solved twice — the second time the
//      blocks where the first estimate does not explain the microphone (the voice) count for little.
//      The voice is not correlated with the bus, so it does not bias the estimate; a one-off clip needs
//      no adaptive filter (the plan's PBFDAF learnt too little in 3 s of mostly shouting)
//   3. what the filter leaves (the speaker's distortion, the tail) is taken down per frequency where the
//      echo estimate explains it (spectral subtraction with a -25 dB floor, as WebRTC's suppressor does)
//   4. §3.3: a frame with no voice left in it is lowered by a further 25 dB, in 16 ms steps
//   5. above 7 kHz (the filter works at 16 kHz) the microphone's own high band is kept where the voice
//      is and lowered where the bus explains it
// =====================================================================================================
const LF = 2048, SEG = 2048, FS = 4096, PRE = 32;   // echo path taps, segment, its FFT; 2 ms of slack before the direct sound
const N = 256, F = 512;                              // suppression: hop and frame (16 / 32 ms)
const FLOOR_DB = -25, DUCK_DB = -25;

// band-limited interpolation from 16 kHz to `to`: a Hann-windowed sinc, from a table of 256 phases
const UP_HALF = 12, UP_PH = 256, UP_FC = 0.47;
let upTable = null;
export function fromRate(x, to, from = RATE) {
  if (from === to) return Float32Array.from(x);
  if (!upTable) {
    upTable = new Float32Array((UP_PH + 1) * 2 * UP_HALF);
    for (let ph = 0; ph <= UP_PH; ph++) {
      for (let j = 0; j < 2 * UP_HALF; j++) {
        const t = ph / UP_PH + UP_HALF - 1 - j, w = 0.5 + 0.5 * Math.cos(Math.PI * t / UP_HALF);   // t = p - k for k = floor(p) - UP_HALF + 1 + j
        upTable[ph * 2 * UP_HALF + j] = (Math.abs(t) < 1e-9 ? 2 * UP_FC : Math.sin(2 * Math.PI * UP_FC * t) / (Math.PI * t)) * (Math.abs(t) < UP_HALF ? w : 0);
      }
    }
  }
  const step = from / to, n = Math.round(x.length / step), out = new Float32Array(n), W = 2 * UP_HALF;
  for (let i = 0; i < n; i++) {
    const p = i * step, j0 = Math.floor(p), o = Math.round((p - j0) * UP_PH) * W, k0 = j0 - UP_HALF + 1;
    let s = 0;
    if (k0 >= 0 && k0 + W <= x.length) for (let j = 0; j < W; j++) s += x[k0 + j] * upTable[o + j];
    else for (let j = 0; j < W; j++) { const k = k0 + j; if (k >= 0 && k < x.length) s += x[k] * upTable[o + j]; }
    out[i] = s;
  }
  return out;
}

const pct = (arr, q) => { if (!arr.length) return 0; const a = Float64Array.from(arr).sort(); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; };

// Toeplitz system T h = b, T's first column r (symmetric, positive definite): Levinson's recursion
// (Golub & Van Loan, Algorithm 4.7.2), O(n²)
export function levinson(r, b) {
  const n = b.length, r0 = r[0], x = new Float64Array(n), y = new Float64Array(n), v = new Float64Array(n);
  const rr = (k) => r[k] / r0;
  y[0] = -rr(1); x[0] = b[0] / r0;
  let beta = 1, alpha = -rr(1);
  for (let k = 1; k < n; k++) {
    beta = (1 - alpha * alpha) * beta;
    let s = 0;
    for (let i = 0; i < k; i++) s += rr(i + 1) * x[k - 1 - i];
    const mu = (b[k] / r0 - s) / beta;
    for (let i = 0; i < k; i++) v[i] = x[i] + mu * y[k - 1 - i];
    for (let i = 0; i < k; i++) x[i] = v[i];
    x[k] = mu;
    if (k < n - 1) {
      let t = 0;
      for (let i = 0; i < k; i++) t += rr(i + 1) * y[k - 1 - i];
      alpha = (-rr(k + 1) - t) / beta;
      for (let i = 0; i < k; i++) v[i] = y[i] + alpha * y[k - 1 - i];
      for (let i = 0; i < k; i++) y[i] = v[i];
      y[k] = alpha;
    }
  }
  return x;
}

// The echo path. d: the microphone (L samples at 16 kHz); x: the bus aligned to it, x[LF + t] being
// what the microphone hears at t through the path's first tap (LF samples of history before d[0]).
// Segments of SEG samples, FFTs of SEG + LF: cross- and auto-correlations up to LF lags, summed over
// the span in the frequency domain.
export function echoPath(d, x, iterations = 2) {
  const L = d.length, segs = Math.ceil(L / SEG), X = [];
  for (let s = 0; s < segs; s++) {
    const re = new Float64Array(FS), im = new Float64Array(FS), o = s * SEG;   // x[o .. o + FS) = x(t - LF .. t + SEG)
    for (let u = 0; u < FS; u++) re[u] = o + u < x.length ? x[o + u] : 0;
    fft(re, im); X.push([re, im]);
  }
  const w = new Float64Array(L).fill(1), y = new Float32Array(L);
  const ar = new Float64Array(FS), ai = new Float64Array(FS), br = new Float64Array(FS), bi = new Float64Array(FS);
  const Cr = new Float64Array(FS), Ci = new Float64Array(FS), Ar = new Float64Array(FS), Ai = new Float64Array(FS);
  let h = null;
  for (let it = 0; it < iterations; it++) {
    Cr.fill(0); Ci.fill(0); Ar.fill(0); Ai.fill(0);
    for (let s = 0; s < segs; s++) {
      const o = s * SEG, [xr, xi] = X[s];
      ar.fill(0); ai.fill(0); br.fill(0); bi.fill(0);
      for (let t = 0; t < SEG && o + t < L; t++) { ar[t] = w[o + t] * d[o + t]; br[t] = w[o + t] * x[o + LF + t]; }
      fft(ar, ai); fft(br, bi);
      for (let k = 0; k < FS; k++) {   // conj(·) · X
        Cr[k] += ar[k] * xr[k] + ai[k] * xi[k]; Ci[k] += ar[k] * xi[k] - ai[k] * xr[k];
        Ar[k] += br[k] * xr[k] + bi[k] * xi[k]; Ai[k] += br[k] * xi[k] - bi[k] * xr[k];
      }
    }
    fft(Cr, Ci, true); fft(Ar, Ai, true);
    // lag k sits at LF - k
    const rxd = new Float64Array(LF), rxx = new Float64Array(LF);
    for (let k = 0; k < LF; k++) { rxd[k] = Cr[LF - k]; rxx[k] = Ar[LF - k]; }
    rxx[0] = rxx[0] * 1.001 + 1e-9;   // a little diagonal loading: silence in the bus stays solvable
    h = levinson(rxx, rxd);
    // the estimate: y = h * x (overlap-save on the same segments)
    br.fill(0); bi.fill(0);
    for (let k = 0; k < LF; k++) br[k] = h[k];
    fft(br, bi);
    for (let s = 0; s < segs; s++) {
      const o = s * SEG, [xr, xi] = X[s];
      for (let k = 0; k < FS; k++) { ar[k] = xr[k] * br[k] - xi[k] * bi[k]; ai[k] = xr[k] * bi[k] + xi[k] * br[k]; }
      fft(ar, ai, true);
      for (let t = 0; t < SEG && o + t < L; t++) y[o + t] = ar[LF + t];
    }
    // the next round's weights: the share of each block the estimate explains (squared)
    for (let k = 0; k < L; k += N) {
      let py = 0, pe = 0;
      const e = Math.min(L, k + N);
      for (let i = k; i < e; i++) { py += y[i] * y[i]; const q = d[i] - y[i]; pe += q * q; }
      const g = py / (py + pe + 1e-20);
      for (let i = k; i < e; i++) w[i] = Math.max(0.01, g * g);
    }
  }
  return { y, h, w };
}

// STFT window for the suppression: sqrt-Hann in and out (sums to 1 at 50 % overlap)
const SQH = Float64Array.from({ length: F }, (_, i) => Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / F)));

// mic: the microphone over the learning span (its last `clipLen` samples are the clip); bus: the bus
// over the same span plus MAX_DELAY s before it. Returns { out (the clip to keep: `clipLen` samples at
// `rate`; the very clip, untouched, when nothing was done), info (the report's numbers) }.
export function clean(mic, bus, rate, { clipLen = mic.length, sure = 20, now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) } = {}) {
  const t0 = now();
  const clip = mic.length === clipLen ? mic : mic.subarray(mic.length - clipLen);
  const m = toRate(mic, rate), b = toRate(bus, rate), lead = Math.max(0, b.length - m.length);
  const L = m.length, C = Math.min(L, Math.round(clipLen * RATE / rate)), c0 = L - C;   // the clip at 16 kHz: m[c0 ..]
  const info = { delayMs: null, sure: 0, game: false, micDb: +db(power(m, c0)).toFixed(1), busDb: +db(power(b, lead + c0)).toFixed(1), learnS: +(L / RATE).toFixed(1) };
  const done = (out, why) => { info.done = why; info.ms = +(now() - t0).toFixed(1); return { out, info }; };
  if (info.busDb <= -80 || info.micDb <= -90) return done(clip, 'quiet game');
  // 1. the delay, over the clip
  const dl = findDelay(m.subarray(c0), b.subarray(c0), lead);
  info.delayMs = +(dl.lag / RATE * 1000).toFixed(1); info.sure = +dl.sharp.toFixed(1);
  const D = Math.round(dl.lag), ref = aligned(b.subarray(c0), C, lead, dl.lag);
  info.corr = +Math.abs(corr(m.subarray(c0), ref)).toFixed(3);
  if (dl.sharp < sure) return done(clip, 'no echo');   // §3.4: headphones — the clip is not touched
  info.game = true;

  // 2. the echo path over the whole span: x[LF + t] = bus PRE samples ahead of the direct sound at t
  const x = new Float32Array(LF + L + SEG);
  for (let i = 0; i < x.length; i++) { const j = lead - D + PRE - LF + i; if (j >= 0 && j < b.length) x[i] = b[j]; }
  const { y, w } = echoPath(m, x);
  const e = Float32Array.from(m, (v, i) => v - y[i]);

  // 3 + 4. what is left of the echo, per frequency and per frame, over the clip
  const frames = Math.max(1, Math.floor((C - F) / N) + 1), Q = new Float64Array(F / 2 + 1), Gs = new Float64Array(F / 2 + 1).fill(1);
  const rr = new Float64Array(F), ri = new Float64Array(F), yr = new Float64Array(F), yi = new Float64Array(F);
  const quiet = (k) => w[Math.min(L - 1, k)] > 0.8;   // the estimate explains this block (≥ 90 %): no voice in it
  // the residual's share of the echo estimate where there is no voice (over the whole span; ×2 to be safe)
  let sumR = 0, sumY = 0;
  for (let k = 0; k + N <= L; k += N) if (quiet(k)) { sumR += power(e, k, k + N); sumY += power(y, k, k + N); }
  const rho = 2 * Math.min(1, Math.max(1e-3, sumY > 0 ? sumR / sumY : 0.1));
  info.rho = +rho.toFixed(3);
  const out16 = new Float32Array(C), floor = 10 ** (FLOOR_DB / 20), duck = 10 ** (DUCK_DB / 20), frameGain = new Float64Array(frames);
  let gF = 1;
  for (let f = 0; f < frames; f++) {
    const o = c0 + f * N;
    for (let i = 0; i < F; i++) { rr[i] = (e[o + i] || 0) * SQH[i]; ri[i] = 0; yr[i] = (y[o + i] || 0) * SQH[i]; yi[i] = 0; }
    fft(rr, ri); fft(yr, yi);
    let pr = 0, pq = 0;
    for (let i = 0; i <= F / 2; i++) {
      const py = yr[i] * yr[i] + yi[i] * yi[i];
      Q[i] = Math.max(rho * py, 0.6 * Q[i]);   // the echo's tail decays, it does not stop
      const p = rr[i] * rr[i] + ri[i] * ri[i];
      pr += p; pq += Q[i];
      const g = Math.max(floor, 1 - Q[i] / (p + 1e-20));
      Gs[i] = g < Gs[i] ? g : 0.5 * Gs[i] + 0.5 * g;   // down at once, up over a couple of frames
    }
    const voice = pr > 3 * pq;
    gF = voice ? 1 : Math.max(duck, gF * 0.25);   // the voice comes back at once, the game goes down over ~3 frames
    frameGain[f] = gF;
    for (let i = 0; i <= F / 2; i++) {
      const g = Gs[i] * gF;
      rr[i] *= g; ri[i] *= g;
      if (i > 0 && i < F / 2) { rr[F - i] = rr[i]; ri[F - i] = -ri[i]; }
    }
    fft(rr, ri, true);
    for (let i = 0; i < F && f * N + i < C; i++) out16[f * N + i] += rr[i] * SQH[i];
  }
  // the first half frame (one window only) takes the linear filter's output with the first frame's gain
  for (let i = 0; i < Math.min(N, C); i++) out16[i] = e[c0 + i] * frameGain[0];
  for (let i = (frames - 1) * N + N; i < C; i++) out16[i] = e[c0 + i] * frameGain[frames - 1];

  // 5. back to the clip's rate; above ~7 kHz the microphone's own band, lowered where the bus explains it
  let out = out16;
  if (rate !== RATE) {
    const ratio = rate / RATE, up = fromRate(out16, rate), mlow = fromRate(m.subarray(c0), rate);
    const busC = bus.subarray(bus.length - clipLen - Math.round(lead * ratio)), bLow = fromRate(b.subarray(c0), rate), leadR = busC.length - clipLen, D48 = Math.round(dl.lag * ratio);
    const hop = Math.round(N * ratio), nF = Math.ceil(clipLen / hop), hm = [], hb = [];
    const hfM = (i) => clip[i] - (mlow[i] || 0);
    const hfB = (i) => { const j = leadR + i - D48; return j >= 0 && j < busC.length ? busC[j] - (bLow[j] || 0) : 0; };
    for (let f = 0; f < nF; f++) {
      let a = 0, c = 0;
      for (let i = f * hop; i < Math.min(clipLen, f * hop + hop); i++) { const u = hfM(i), v = hfB(i); a += u * u; c += v * v; }
      hm.push(a); hb.push(c);
    }
    const hbMax = Math.max(...hb), qb = (f) => quiet(c0 + f * N);
    const cH = pct(hm.map((v, f) => (hb[f] > hbMax * 1e-4 && qb(f) ? v / hb[f] : Infinity)).filter(Number.isFinite), 0.5);
    const gH = hm.map((v, f) => Math.max(floor * duck, Math.min(1, Math.max(floor, 1 - 2 * cH * hb[f] / (v + 1e-20))) * frameGain[Math.min(frames - 1, f)]));
    out = new Float32Array(clipLen);
    for (let i = 0; i < clipLen; i++) {
      const p = i / hop - 0.5, f = Math.max(0, Math.min(nF - 1, Math.floor(p))), f2 = Math.min(nF - 1, f + 1), t = Math.max(0, Math.min(1, p - f));
      out[i] = (up[i] || 0) + hfM(i) * (gH[f] * (1 - t) + gH[f2] * t);
    }
  }
  // the numbers the report can know without the truth: how much quieter the voice-free blocks of the
  // clip got, and how much of the bus is left in it
  const o16 = rate === RATE ? out : toRate(out, rate);
  let pin = 0, pout = 0;
  for (let k = 0; k + N <= C; k += N) if (quiet(c0 + k)) { pin += power(m, c0 + k, c0 + k + N); pout += power(o16, k, k + N); }
  info.erle = pout > 0 && pin > 0 ? +(10 * Math.log10(pin / pout)).toFixed(1) : null;
  info.corrAfter = +Math.abs(corr(o16.subarray(0, C), ref.subarray(0, Math.min(C, o16.length)))).toFixed(3);
  return done(out, 'cleaned');
}
