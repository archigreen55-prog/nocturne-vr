// The game's music (owner's pick 2026-12-16, docs PR #15 «music-set»): every file in audio/music/ is made here from the
// ElevenLabs Music takes on branch `music-files` (incoming/music-set/), and audio/music/LICENSES.md is written from
// the same list. Run it again after changing a cut, a level or a source:
//
//   node tools/make-music.mjs --src <dir>      sources from <dir> (incoming/music-set/: the .mp3 files and music-set.csv)
//   node tools/make-music.mjs --check          only check that audio/music/ and its LICENSES.md match this list
//
// Needs ffmpeg. What happens to a loop:
//   1. the first beat: the first sample over 1 % of the peak (the takes start on the beat, ~10-30 ms in)
//   2. the length: whole bars at the measured tempo, exactly (MUSIC[key].len): the tension layer's 6 bars must stay
//      in step with the sneaking loop's 24 over any number of rounds; the report shows how well the loop's first bar
//      matches what the take plays after its end
//   3. a seamless join: the first `XF` s of the loop are crossfaded (equal power) with what the take plays right after
//      the loop's end — so the loop's end runs into its own start as the take ran into its next bar
//   4. bars evened out (`even`): each bar's level moved part of the way to the loop's median, smoothly, around the loop
//   5. levelled: integrated loudness at LUFS (EBU R128, ffmpeg's ebur128); the game sets each track's level with
//      `gain` in src/audio/musicList.js
//   6. rolls: ROLL s of the loop's own end before it and of its own start after it, so the file plays the loop
//      continuously over [0, ROLL + len + ROLL]. The game loops [ROLL, ROLL + len] (systems/music.js): any window of
//      that length inside the file is the same seamless loop, so an MP3 decoder's leading silence (Safari does not
//      trim the encoder's delay) shifts the music by a few ms and leaves the join exact
//   7. mono, 32 kHz, MP3 at `kbps`
// A sting: from its first sound to where it falls under -50 dB of its peak, plus a short fade.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MUSIC, MUSIC_ROLL as ROLL, musicLen } from '../src/audio/musicList.js';
const MUSIC_LEN = (c) => musicLen({ bpm: c.bpm, bars: c.bars });

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'audio/music');
const RATE = 44100, OUT_RATE = 32000, XF = 0.08, LUFS = -16;
const LICENCE = 'ElevenLabs Music Terms, Starter plan: commercial use in the game allowed (owner, music-files/incoming/music-set/README.md); itch.io AI disclosure: «Music»';

// file -> source take, how it is cut. bars / bpm for a loop (bpm: the CSV's measured tempo), tail for a sting
export const CUTS = {
  sneak: { src: 'music_sneak_alt', bpm: 99.99, bars: 24, kbps: 56, even: 0, what: 'sneaking loop: comedic tiptoe pizzicato, 100 BPM, D minor (take B); the 25th bar fades in the take, so 24' },
  tension: { src: 'music_tension_alt', bpm: 99.99, bars: 6, kbps: 40, even: 0.6, what: 'tension layer over the sneaking loop: string tremolo and shaker, 100 BPM (take B); its figure is 3 bars, and 6 bars fit the sneaking loop\'s 24 (9 would not keep in step)' },
  chase: { src: 'music_chase_alt', bpm: 109.98, bars: 16, kbps: 48, even: 0.5, what: 'chase loop: brass and racing strings, 110 BPM, D minor (take B); the 17th bar falls away in the take, so 16' },
  alert: { src: 'sting_alert', kbps: 48, what: 'sting: a guard has seen you (sneaking → chase)' },
  caught: { src: 'sting_caught', kbps: 48, what: 'sting: caught (trombone «wah-wah»)' },
  lost: { src: 'sting_lost', kbps: 48, what: 'sting: the guard lost you (chase → sneaking)' },
  win: { src: 'sting_win', kbps: 48, what: 'sting: away with the loot' },
};

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const sha = (b) => createHash('sha256').update(b).digest('hex');
const pcm = (file) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const rms = (x, a, b) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const peakOf = (x) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; };
function measureLufs(x) {   // integrated loudness of mono samples at RATE (EBU R128, ffmpeg's ebur128 filter)
  const r = spawnSync('ffmpeg', ['-v', 'info', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-af', 'ebur128=framelog=quiet', '-f', 'null', '-'], { input: Buffer.from(x.buffer, x.byteOffset, x.byteLength), maxBuffer: 1 << 26 });
  const m = /I:\s*(-?[\d.]+)\s*LUFS/.exec(String(r.stderr).split('Summary:').pop());
  if (!m) throw new Error('no loudness measured');
  return +m[1];
}

function loop(x, c) {
  const peak = peakOf(x);
  let on = 0;
  while (on < x.length && Math.abs(x[on]) < peak * 0.01) on++;
  const bar = 240 / c.bpm, win = Math.round(bar * RATE), xf = Math.round(XF * RATE);
  // where the take's next bar really starts: its loudness envelope (2 ms) against the loop's first bar, ±40 ms.
  // The seam crossfades with the take from there, so the two downbeats coincide (no flam); the loop keeps its exact
  // length, which only skips or repeats those few ms of the previous bar's decay
  const env = (a, from, n) => { const e = new Float32Array(n), k = Math.round(0.002 * RATE); let s = 0; for (let i = 0; i < n; i++) { const v = a[from + i] || 0; s += v * v; if (i >= k) { const w = a[from + i - k] || 0; s -= w * w; } e[i] = Math.sqrt(Math.max(0, s) / k); } return e; };
  const best = Math.round(MUSIC_LEN(c) * RATE), first = env(x, on, win), m = (e) => e.reduce((q, v) => q + v, 0) / e.length;
  const score = (off) => { const e = env(x, on + best + off, win), ma = m(first), mb = m(e); let ab = 0, aa = 0, bb = 0; for (let i = 0; i < win; i += 8) { const a = first[i] - ma, b = e[i] - mb; ab += a * b; aa += a * a; bb += b * b; } return ab / Math.sqrt(aa * bb + 1e-30); };
  let off = 0, bs = score(0);
  for (let d = -Math.round(0.04 * RATE); d <= Math.round(0.04 * RATE); d += 22) { const q = score(d); if (q > bs) { bs = q; off = d; } }
  for (let d = off - 22; d <= off + 22; d += 2) { const q = score(d); if (q > bs) { bs = q; off = d; } }
  if (bs < 0.5) { off = 0; bs = score(0); }   // no clear match (the take's next bar is a different one): the exact length as it is
  if (on + best + off + xf > x.length) throw new Error(`${c.src}: the take ends before the loop's end + the crossfade`);
  const y = x.slice(on, on + best);
  // the seam: the loop's start crossfaded with what the take plays after the loop's end
  for (let i = 0; i < xf; i++) { const t = (i + 0.5) / xf; y[i] = y[i] * Math.sin(t * Math.PI / 2) + x[on + best + off + i] * Math.cos(t * Math.PI / 2); }
  // bars evened out, part of the way to the median, around the loop
  if (c.even) {
    const n = c.bars, per = best / n, lv = [];
    for (let b = 0; b < n; b++) lv.push(20 * Math.log10(rms(y, Math.round(b * per), Math.round((b + 1) * per)) + 1e-12));
    const med = [...lv].sort((a, b) => a - b)[n >> 1], g = lv.map((l) => (med - l) * c.even);
    for (let i = 0; i < y.length; i++) {
      const p = i / per - 0.5, b0 = Math.floor(p), t = p - b0, ga = g[(b0 + n) % n], gb = g[(b0 + 1) % n];
      y[i] *= 10 ** ((ga * (1 - t) + gb * t) / 20);
    }
  }
  return { y, info: { start: +(on / RATE).toFixed(4), len: +(best / RATE).toFixed(4), match: +bs.toFixed(3), offMs: +(off / RATE * 1000).toFixed(1) } };
}

function sting(x) {
  const peak = peakOf(x);
  let on = 0;
  while (on < x.length && Math.abs(x[on]) < peak * 0.01) on++;
  let end = x.length - 1;
  const step = Math.round(0.01 * RATE);
  while (end > on && rms(x, Math.max(on, end - step), end) < peak * 10 ** (-50 / 20)) end -= step;
  const fade = Math.round(0.25 * RATE), stop = Math.min(x.length, end + fade);
  const y = x.slice(Math.max(0, on - Math.round(0.002 * RATE)), stop);
  for (let i = 0; i < fade && i < y.length; i++) y[y.length - 1 - i] *= i / fade;
  return { y, info: { start: +(on / RATE).toFixed(4), len: +(y.length / RATE).toFixed(3) } };
}

function encode(y, kbps, file) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-af', 'alimiter=limit=0.95:level=false', '-ar', String(OUT_RATE), '-ac', '1', '-c:a', 'libmp3lame', '-b:a', `${kbps}k`, '-map_metadata', '-1', file],
    { input: Buffer.from(y.buffer, y.byteOffset, y.byteLength), maxBuffer: 1 << 26 });
}

const table = (rows) => [
  '# The music\'s sources and licence',
  '',
  'Written by `tools/make-music.mjs` (do not edit by hand). Source takes: branch `music-files`, `incoming/music-set/` (ElevenLabs Music, picked by the owner on 2026-12-16 from docs PR #15; `music-set.csv` there has every prompt).',
  '',
  '| File | Source take | Model | Made | Licence | What was done | Size |',
  '|---|---|---|---|---|---|---|',
  ...rows,
  '',
].join('\n');

if (args.includes('--check')) {
  const lic = readFileSync(join(OUT, 'LICENSES.md'), 'utf8');
  const files = readdirSync(OUT).filter((f) => f.endsWith('.mp3')).sort();
  const want = Object.keys(MUSIC).map((k) => MUSIC[k].file).sort();
  if (JSON.stringify(files) !== JSON.stringify(want)) throw new Error(`audio/music/: ${files} != ${want}`);
  for (const f of want) {
    const row = lic.split('\n').find((l) => l.startsWith(`| ${f} |`));
    if (!row) throw new Error(`${f}: no row in audio/music/LICENSES.md`);
    if (!row.includes(`| ${readFileSync(join(OUT, f)).length} B |`)) throw new Error(`${f}: its size in LICENSES.md is not the file's`);
  }
  console.log(`✓ ${want.length} music files, each with its licence row`);
} else {
  const src = opt('--src');
  if (!src) throw new Error('--src <dir> (incoming/music-set/ of branch music-files)');
  const csv = readFileSync(join(src, 'music-set.csv'), 'utf8').split('\n');
  const row = (key) => {
    const l = csv.find((r) => r.startsWith(`${key},`));
    const m = l && /^([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),/.exec(l);
    return m ? { model: m[4], date: m[7] } : { model: '?', date: '?' };
  };
  mkdirSync(OUT, { recursive: true });
  const rows = [];
  for (const [key, c] of Object.entries(CUTS)) {
    const srcFile = join(src, `${c.src}.mp3`), bytes = readFileSync(srcFile);
    const x = pcm(srcFile);
    const { y, info } = c.bars ? loop(x, c) : sting(x);
    const L = measureLufs(c.bars ? Float32Array.from({ length: y.length * 2 }, (_, i) => y[i % y.length]) : y);
    const target = c.bars ? LUFS : LUFS + 2;
    const g = 10 ** ((target - L) / 20);
    for (let i = 0; i < y.length; i++) y[i] *= g;
    const file = MUSIC[key].file, out = join(OUT, file);
    let z = y;
    if (c.bars) {   // the rolls
      const R = Math.round(ROLL * RATE), n = y.length;
      z = new Float32Array(n + 2 * R);
      for (let i = 0; i < z.length; i++) z[i] = y[(((i - R) % n) + n) % n];
    }
    encode(z, c.kbps, out);
    const size = readFileSync(out).length, r = row(c.src);
    const done = c.bars
      ? `first beat at ${info.start} s; ${c.bars} bars = ${info.len} s; the take's next bar starts ${info.offMs} ms off that (its loudness matches the first bar's ${info.match}); seam crossfaded ${XF * 1000} ms with the take from there${c.even ? `; bars evened ${Math.round(c.even * 100)} % to the median` : ''}; ${ROLL} s rolls each side; ${target} LUFS; mono ${OUT_RATE / 1000} kHz MP3 ${c.kbps} kbps`
      : `from ${info.start} s, ${info.len} s to -50 dB + 0.25 s fade; ${target} LUFS; mono ${OUT_RATE / 1000} kHz MP3 ${c.kbps} kbps`;
    rows.push(`| ${file} | ${c.src}.mp3 (sha256 ${sha(bytes).slice(0, 16)}…): ${c.what} | ${r.model} | ${r.date} | ${LICENCE} | ${done} | ${size} B |`);
    console.log(`${file}: ${done}; ${(size / 1024).toFixed(0)} KB`);
  }
  writeFileSync(join(OUT, 'LICENSES.md'), table(rows));
  if (!existsSync(join(OUT, 'LICENSES.md'))) throw new Error('LICENSES.md not written');
}
