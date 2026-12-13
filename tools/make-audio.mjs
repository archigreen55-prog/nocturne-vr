// The game's recorded sounds (plan 2026-12-10-real-sounds): every file in audio/sfx/ is made here, from the sources below,
// and audio/LICENSES.md is written from the same list. Run it again after changing a cut, a source or a level:
//
//   node tools/make-audio.mjs                    sources from ~/.cache/hush-job-audio (missing ones are downloaded)
//   node tools/make-audio.mjs --src <dir>        sources from <dir> (files named <id>.mp3)
//   node tools/make-audio.mjs --check            only check that audio/sfx/ and audio/LICENSES.md match this list
//
// Needs ffmpeg. The sources are the Freesound HQ previews (MP3) of sounds whose own page says «Creative Commons 0»;
// the owner's decision (2026-12-12): the preview is taken under the same licence. Each source is checked against its
// SHA-256, so a changed upload is noticed. The sources are not committed, only what is cut from them.
//
// Every cut is levelled the same way: the loudest 23 ms of it (RMS, the window of the game's bus meter, gameBusDb())
// at REF dBFS. The game sets each sound's level on its bus with `gain` in src/audio/sfxList.js.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'audio/sfx');
const REF = -12;              // dBFS: the loudest 23 ms of every cut
const RATE = 44100, KBPS = 64;
const LICENCE = 'Creative Commons 0 (https://creativecommons.org/publicdomain/zero/1.0/)';

// id -> the source: author, title and licence as its page shows them (read 2026-12-13), the preview and its SHA-256
export const SOURCES = {
  543685: { author: 'Nox_Sound', title: 'Footsteps_Wood_Walk_Mono.wav', preview: 'https://cdn.freesound.org/previews/543/543685_9250976-hq.mp3', sha256: 'd3800efe4ac23aa265f48e3aea63d0b3b3edec54969142aeedf1fb1035b6dbfd' },
  595827: { author: 'binxa', title: 'Bag Rustle.wav', preview: 'https://cdn.freesound.org/previews/595/595827_9109192-hq.mp3', sha256: 'cb43dde82f39fdc7e8f95d3352c2b8b219e2d45b2cf38fc5c763724138760c90' },
  336571: { author: 'Anthousai', title: 'coins 05.wav', preview: 'https://cdn.freesound.org/previews/336/336571_5923045-hq.mp3', sha256: '866b919cfac9563430d5e4eba1c9a1ccdb48155152a35f2ebe0ef2c9bd77642e' },
  235272: { author: 'Godowan', title: 'coins4.wav', preview: 'https://cdn.freesound.org/previews/235/235272_1662097-hq.mp3', sha256: '355da47a01b37d6edebc6e1da43f03b61313b2377cea3d260c0723b2055966f9' },
  389757: { author: 'buzbe20', title: 'book hits floor.wav', preview: 'https://cdn.freesound.org/previews/389/389757_5111994-hq.mp3', sha256: '6fe4d63d40b0f9615af9492c1e0a12a6f6e9f4616fde12d9cf9e36470207780b' },
  339365: { author: 'newagesoup', title: 'drop05.wav', preview: 'https://cdn.freesound.org/previews/339/339365_4067257-hq.mp3', sha256: 'dbe9446ee031e11ddb14bcc5f9781f59637d591abefec38d2492f37e1d7dc905' },
  500283: { author: 'danlucaz', title: 'Box Falling Down', preview: 'https://cdn.freesound.org/previews/500/500283_9996727-hq.mp3', sha256: '7fd44995379ae8b96b3d47c6ab8d7e0c6e13ad4f2fa8c2d97f0b28ef95ce7513' },
  128103: { author: 'Project_Trident', title: 'Wooden Floor Body Slams', preview: 'https://cdn.freesound.org/previews/128/128103_2338419-hq.mp3', sha256: '56e29c14ca0ec3c6ed7c13117ef7647d9b721c84027eafb73bc02a04d7cca738' },
  658475: { author: 'IENBA', title: 'Drop Can', preview: 'https://cdn.freesound.org/previews/658/658475_9616576-hq.mp3', sha256: '4ab7e06895301612300bc06bf14dcf875727706e4294e0323e043eb6f0fef8fe' },
};
const page = (id) => `https://freesound.org/people/${SOURCES[id].author}/sounds/${id}/`;

// the files: [name, source id, from s, to s, what it is]. A cut gets a 4 ms fade-in and fades out over its last `fade` s.
export const CUTS = [
  // the guard's step: boots (the uploader's 3rd pair of shoes) and combat boots (the 5th), one step each
  ['step-1', 543685, 6.83, 7.25, 'boots'], ['step-2', 543685, 7.84, 8.26, 'boots'], ['step-3', 543685, 8.87, 9.29, 'boots'],
  ['step-4', 543685, 13.495, 13.95, 'combat boots'], ['step-5', 543685, 14.655, 15.1, 'combat boots'], ['step-6', 543685, 15.8, 16.25, 'combat boots'],
  // taking an item in the hand / letting it go: a short rustle of a bag
  ['grab-1', 595827, 0.03, 0.33, 'rustle'], ['grab-2', 595827, 1.02, 1.31, 'rustle'], ['grab-3', 595827, 1.435, 1.735, 'rustle'],
  // loot delivered, a purchase: coins
  ['cash-1', 336571, 0.0, 0.42, 'coins'], ['cash-2', 235272, 0.01, 0.85, 'coins'],
  // a light thing on the floor: a book (twice), a small object
  ['thud-1', 389757, 0.45, 0.85, 'book on the floor'], ['thud-2', 389757, 2.6, 3.0, 'book on the floor'], ['thud-3', 339365, 0.03, 0.4, 'small object dropped'],
  // a heavy one (two-handed loot, a wardrobe's doors slamming): a box, a body on a wooden floor
  ['thudHeavy-1', 500283, 0.0, 0.5, 'box falling'], ['thudHeavy-2', 128103, 0.29, 0.95, 'body on a wooden floor'], ['thudHeavy-3', 128103, 9.985, 10.5, 'body on a wooden floor'],
  // a tin can thrown: hits, bounces and rolls (the dry takes; the uploader's processed «distant» ones are not used)
  ['can-1', 658475, 0.02, 1.0, 'can dropped'], ['can-2', 658475, 3.69, 4.5, 'can dropped'], ['can-3', 658475, 7.775, 8.9, 'can dropped'],
  ['can-4', 658475, 12.46, 13.7, 'can dropped and rolling'], ['can-5', 658475, 16.745, 17.95, 'can dropped and rolling'],
];

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const CHECK = args.includes('--check');
const SRC = opt('--src') || join(homedir(), '.cache/hush-job-audio');

const sha = (b) => createHash('sha256').update(b).digest('hex');
const pcm = (args) => { const b = execFileSync('ffmpeg', ['-v', 'error', ...args, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
// the loudest 23 ms (1024 samples at 44.1 kHz), RMS in dBFS
function loudest(x) {
  const n = 1024; let s = 0, best = 0;
  for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; if (i >= n) s -= x[i - n] * x[i - n]; if (i >= n - 1) best = Math.max(best, s / n); }
  return 10 * Math.log10(best + 1e-12);
}

async function source(id) {
  const s = SOURCES[id], f = join(SRC, `${id}.mp3`);
  if (!existsSync(f)) {
    mkdirSync(SRC, { recursive: true });
    const r = await fetch(s.preview);
    if (!r.ok) throw new Error(`${s.preview}: ${r.status}`);
    writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  const got = sha(readFileSync(f));
  if (got !== s.sha256) throw new Error(`${f}: SHA-256 ${got}, expected ${s.sha256} (a different file: check its page and licence again)`);
  return f;
}

function licences(made) {
  const rows = CUTS.map(([name, id, a, b, what]) => {
    const s = SOURCES[id];
    return `| ${name}.mp3 | ${what} | «${s.title}» | ${s.author} | ${page(id)} | ${LICENCE} | ${s.preview} | ${s.sha256.slice(0, 16)}… | cut ${a}–${b} s, mono, levelled, MP3 ${KBPS} kbit/s | ${made[name] ?? ''} |`;
  });
  return `# Sound licences

Every sound file the game ships, where it comes from and under which licence. Written by \`tools/make-audio.mjs\`
(do not edit by hand: change the list there and run it again).

Only Creative Commons 0 (public domain) sources and our own recordings are allowed here. The licence column is the
licence as the sound's own page shows it (read 2026-12-13). The files were made from the Freesound HQ preview of
each sound (the owner's decision of 2026-12-12: the preview is used under the same licence as the original);
the SHA-256 column identifies the preview that was cut.

CC0 asks for no credit; the authors are named anyway (see also CREDITS.md in the repository).

| File (audio/sfx/) | What | Source | Author | Page | Licence | Preview used | SHA-256 of the preview | Changes | Bytes |
|---|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}
`;
}

const made = {};
if (CHECK) {
  const want = new Set(CUTS.map(([n]) => `${n}.mp3`)), have = new Set(readdirSync(OUT).filter((f) => f.endsWith('.mp3')));
  const missing = [...want].filter((f) => !have.has(f)), extra = [...have].filter((f) => !want.has(f));
  for (const f of have) made[f.slice(0, -4)] = readFileSync(join(OUT, f)).length;
  const lic = readFileSync(join(ROOT, 'audio/LICENSES.md'), 'utf8');
  const stale = lic !== licences(made);
  if (missing.length || extra.length || stale) { console.log('audio/: missing', missing, 'not in the list', extra, stale ? 'LICENSES.md is not up to date' : ''); process.exit(1); }
  console.log(`audio/: ${want.size} files, as listed`); process.exit(0);
}

mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) if (f.endsWith('.mp3')) unlinkSync(join(OUT, f));
for (const [name, id, a, b] of CUTS) {
  const f = await source(id), dur = b - a, fade = Math.min(0.12, dur * 0.3);
  const cut = ['-ss', String(a), '-t', String(dur), '-i', f, '-af', `afade=t=in:d=0.004,afade=t=out:st=${(dur - fade).toFixed(3)}:d=${fade.toFixed(3)}`];
  const gain = REF - loudest(pcm(cut));
  const out = join(OUT, `${name}.mp3`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...cut.slice(0, -2), '-af', `${cut[cut.length - 1]},volume=${gain.toFixed(2)}dB,alimiter=limit=0.98:level=false`,
    '-ac', '1', '-ar', String(RATE), '-c:a', 'libmp3lame', '-b:a', `${KBPS}k`, '-map_metadata', '-1', '-id3v2_version', '0', out]);
  made[name] = readFileSync(out).length;
  console.log(`${name}.mp3  ${made[name]} bytes  (${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB, now ${loudest(pcm(['-i', out])).toFixed(1)} dBFS)`);
}
writeFileSync(join(ROOT, 'audio/LICENSES.md'), licences(made));
const total = Object.values(made).reduce((s, n) => s + n, 0);
console.log(`${CUTS.length} files, ${(total / 1024).toFixed(0)} KB; audio/LICENSES.md written`);
// the list the game loads must name exactly these files
const { SFX } = await import(pathToFileURL(join(ROOT, 'src/audio/sfxList.js')));
const listed = Object.values(SFX).flatMap((s) => s.files).sort(), cut = CUTS.map(([n]) => `${n}.mp3`).sort();
if (JSON.stringify(listed) !== JSON.stringify(cut)) console.log('NOTE: src/audio/sfxList.js does not name exactly these files');
