// The recorded sounds of the trial night «Домовики» (?demo=domovyk): every file in audio/domovyk/ is cut here from the
// sources below, and audio/domovyk/LICENSES.md is written from the same list. They are kept apart from the game's own
// sounds (tools/make-audio.mjs, audio/sfx/): only the trial loads them.
//
//   node tools/make-domovyk-audio.mjs [--src <dir>]    sources from <dir> (<id>.mp3), else downloaded to ~/.cache/hush-job-audio
//   node tools/make-domovyk-audio.mjs --check          only check that audio/domovyk/ matches this list
//
// Needs ffmpeg. The sources are the Freesound HQ previews (MP3) of sounds whose own page says «Creative Commons 0» (the
// owner's decision of 2026-12-12: the preview is taken under the same licence). Each page was opened and its licence read
// on the day in `read`; each source is checked against its SHA-256. The sources are not committed.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), OUT = join(ROOT, 'audio/domovyk');
const REF = -12, RATE = 44100, KBPS = 64;   // the loudest 23 ms of every cut at REF dBFS, as in tools/make-audio.mjs
const LICENCE = 'Creative Commons 0 (https://creativecommons.org/publicdomain/zero/1.0/)';

export const SOURCES = {
  237210: { author: 'Mortifreshman', title: 'Clock ticking', read: '2026-12-23', preview: 'https://cdn.freesound.org/previews/237/237210_4280150-hq.mp3', sha256: 'bcd1c9c483699b6dd66b1d1efbd98495dfd211667a9100b2b608dd372d200668' },
  177958: { author: 'Sclolex', title: 'Water Dripping in Cave.wav', read: '2026-12-23', preview: 'https://cdn.freesound.org/previews/177/177958_985466-hq.mp3', sha256: '22f25fcc66c6cb66af9e1583f4891911654425ca6cfea7b96285aa39dde99f40' },
  377552: { author: 'Mafon2', title: 'Wooden Creak', read: '2026-12-23', preview: 'https://cdn.freesound.org/previews/377/377552_1196472-hq.mp3', sha256: '46493945ec68ab6dcfcecbf308d715592a4d72ebbb50fdd8110340a01a36e750' },
  114609: { author: 'Daxter31', title: 'snoring', read: '2026-12-23', preview: 'https://cdn.freesound.org/previews/114/114609_1858592-hq.mp3', sha256: '8efb5f51876285ab1460c50cde3a115a2142f5f9676dfd7888f65a22ca20ccdd' },
};
const page = (id) => `https://freesound.org/people/${SOURCES[id].author}/sounds/${id}/`;

// [name, source id, from s, to s, what it is, an extra filter]
const HP = 'highpass=f=1100', LOW = 'highpass=f=60';
export const CUTS = [
  ['tick-1', 237210, 2.1, 2.27, 'a clock: tick', HP], ['tick-2', 237210, 4.5, 4.67, 'a clock: tick', HP], ['tick-3', 237210, 5.7, 5.87, 'a clock: tick', HP],
  ['tock-1', 237210, 2.3, 2.47, 'a clock: tock', HP], ['tock-2', 237210, 3.1, 3.27, 'a clock: tock', HP],
  ['drip-1', 177958, 1.375, 2.2, 'a drop of water'], ['drip-2', 177958, 5.83, 6.18, 'a drop of water'], ['drip-3', 177958, 25.125, 25.95, 'a drop of water'], ['drip-4', 177958, 34.865, 35.7, 'a drop of water'],
  ['creak-1', 377552, 0.27, 0.9, 'an old door creaks'], ['creak-2', 377552, 0.03, 0.27, 'an old door creaks, short'], ['creak-3', 377552, 0.35, 0.72, 'an old door creaks, the middle'],
  ['snoreIn-1', 114609, 5.93, 7.68, 'a snore, breathing in', LOW], ['snoreIn-2', 114609, 10.88, 12.5, 'a snore, breathing in', LOW], ['snoreIn-3', 114609, 28.52, 29.98, 'a snore, breathing in', LOW],
  ['snoreOut-1', 114609, 8.02, 9.2, 'a snore, breathing out', LOW], ['snoreOut-2', 114609, 12.82, 13.5, 'a snore, breathing out', LOW], ['snoreOut-3', 114609, 25.92, 26.7, 'a snore, breathing out', LOW],
];

const args = process.argv.slice(2), src = args.includes('--src') ? args[args.indexOf('--src') + 1] : join(homedir(), '.cache/hush-job-audio');
const pcm = (a) => { const b = execFileSync('ffmpeg', ['-v', 'error', ...a, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
function loudest(x) {
  const n = 1024; let s = 0, best = 0;
  for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; if (i >= n) s -= x[i - n] * x[i - n]; if (i >= n - 1) best = Math.max(best, s / n); }
  return 10 * Math.log10(best + 1e-12);
}
async function source(id) {
  const s = SOURCES[id], f = join(src, `${id}.mp3`);
  if (!existsSync(f)) {
    mkdirSync(src, { recursive: true });
    const r = await fetch(s.preview);
    if (!r.ok) throw new Error(`${s.preview}: ${r.status}`);
    writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  const got = createHash('sha256').update(readFileSync(f)).digest('hex');
  if (got !== s.sha256) throw new Error(`${f}: SHA-256 ${got}, expected ${s.sha256} (a different file: open its page and read the licence again)`);
  return f;
}
const licences = (made) => `# Sound licences: the trial night «Домовики» (?demo=domovyk)

Every file in audio/domovyk/: where it comes from and under which licence. Written by \`tools/make-domovyk-audio.mjs\`
(do not edit by hand). Only Creative Commons 0 (public domain) sources. Each sound's own page was opened and its licence
read on the day in the table; the files were cut from the Freesound HQ preview of the same sound, not from the original
WAV (that needs a Freesound account). CC0 asks for no credit; the authors are named anyway.

| File | What | Source | Author | Page | Licence on the page | Page read | SHA-256 of the preview | Changes | Bytes |
|---|---|---|---|---|---|---|---|---|---|
${CUTS.map(([name, id, a, b, what, f]) => { const s = SOURCES[id]; return `| ${name}.mp3 | ${what} | «${s.title}» | ${s.author} | ${page(id)} | ${LICENCE} | ${s.read} | ${s.sha256.slice(0, 16)}… | cut ${a}–${b} s, mono, levelled${f ? `, ${f}` : ''}, MP3 ${KBPS} kbit/s | ${made[name] ?? ''} |`; }).join('\n')}
`;

const made = {};
if (args.includes('--check')) {
  for (const f of readdirSync(OUT).filter((x) => x.endsWith('.mp3'))) made[f.slice(0, -4)] = readFileSync(join(OUT, f)).length;
  const ok = CUTS.every(([n]) => made[n]) && Object.keys(made).length === CUTS.length && readFileSync(join(OUT, 'LICENSES.md'), 'utf8') === licences(made);
  console.log(ok ? `audio/domovyk/: ${CUTS.length} files, as listed` : 'audio/domovyk/ or its LICENSES.md does not match this list');
  process.exit(ok ? 0 : 1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync(OUT, { recursive: true });
  for (const [name, id, a, b, , extra] of CUTS) {
    const f = await source(id), dur = b - a, fade = Math.min(0.15, dur * 0.35);
    const af = `${extra ? `${extra},` : ''}afade=t=in:d=0.003,afade=t=out:st=${(dur - fade).toFixed(3)}:d=${fade.toFixed(3)}`, cut = ['-ss', String(a), '-t', String(dur), '-i', f];
    const gain = REF - loudest(pcm([...cut, '-af', af])), out = join(OUT, `${name}.mp3`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...cut, '-af', `${af},volume=${gain.toFixed(2)}dB,alimiter=limit=0.98:level=false`, '-ac', '1', '-ar', String(RATE), '-c:a', 'libmp3lame', '-b:a', `${KBPS}k`, '-map_metadata', '-1', '-id3v2_version', '0', out]);
    made[name] = readFileSync(out).length;
    console.log(`${name}.mp3  ${made[name]} bytes  (${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB)`);
  }
  writeFileSync(join(OUT, 'LICENSES.md'), licences(made));
  console.log(`${CUTS.length} files, ${(Object.values(made).reduce((s, n) => s + n, 0) / 1024).toFixed(0)} KB`);
}
