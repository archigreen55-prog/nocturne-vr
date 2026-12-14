// The voiced lines (plan 2026-12-12-real-sounds-v2-voice, PR 2): every file in audio/voice/ is made here from the voice
// agent's files, and audio/voice/LICENSES.md is written from the same list. Run it again when a pack is added or changed:
//
//   node tools/make-voice.mjs --src <dir> [--src <dir> …]
//                                             <dir>: the voice agent's MP3s and its CSV (branch voice-files:
//                                             incoming/voice/ demo-lines.csv — Petrovych and Zoya; incoming/voice-guards/
//                                             guards-lines.csv — Valera, Zhora and the guards' small sounds). Give all of
//                                             them: every file is made again.
//   node tools/make-voice.mjs --check         only check that audio/voice/ and its LICENSES.md match src/audio/voiceList.js
//
// The CSV says which file is which line: its i18n key (guard.bark.<who>.<state>[i] or crew.hint.<who>.<state>), the
// language and the text. Each file: silence at both ends trimmed to 30 ms, mono, levelled like the sound effects (the
// loudest 23 ms at REF dBFS), MP3 24 kHz 48 kbit/s (a voice needs no more). The game sets each pack's level on its bus
// with `gain` in voiceList.js. Needs ffmpeg.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'audio/voice');
const REF = -12, RATE = 24000, KBPS = 48, PAD = 0.03;
const { VOICES, VOICE_LANGS, voiceFile, SMALL, smallFile } = await import(pathToFileURL(join(ROOT, 'src/audio/voiceList.js')));

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const CHECK = args.includes('--check');
const SRCS = args.flatMap((a, i) => (a === '--src' ? [args[i + 1]] : []));
const sha = (b) => createHash('sha256').update(b).digest('hex');

// every file the game loads: [path under audio/voice/, who, state, i (0-based), lang]
const wanted = [];
for (const lang of VOICE_LANGS) for (const [who, states] of Object.entries(VOICES)) for (const [state, lines] of Object.entries(states.lines)) lines.forEach((_, i) => wanted.push([voiceFile(lang, who, state, i), who, state, i, lang]));
// the small sounds: one file for every language (state = the role, i = -1, lang = 'all')
for (const [who, s] of Object.entries(SMALL)) for (const role of Object.keys(s.roles)) wanted.push([smallFile(who, role), who, role, -1, 'all']);

// a CSV line: commas, "quoted, fields"
function csvRow(s) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out;
}
// the key in the CSV -> [who, state, i]: guard.bark.petrovych.hears[1], crew.hint.zoya.tooLoud
function parseKey(k) {
  let m = /^guard\.bark\.(\w+)\.(\w+)\[(\d+)\]$/.exec(k);
  if (m) return [m[1], m[2], +m[3]];
  m = /^crew\.hint\.(\w+)\.(\w+)$/.exec(k);
  return m ? [m[1], m[2], 0] : null;
}

const pcm = (a) => { const b = execFileSync('ffmpeg', ['-v', 'error', ...a, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
function loudest(x) {
  const n = 1024; let s = 0, best = 0;
  for (let i = 0; i < x.length; i++) { s += x[i] * x[i]; if (i >= n) s -= x[i - n] * x[i - n]; if (i >= n - 1) best = Math.max(best, s / n); }
  return 10 * Math.log10(best + 1e-12);
}

function licences(rows) {
  return `# Voice licences

The voiced lines the game ships (audio/voice/). Written by \`tools/make-voice.mjs\` (do not edit by hand: change the
source files or the list in src/audio/voiceList.js and run it again).

All of them were generated for HUSH JOB with ElevenLabs text-to-speech on the owner's paid plan, which includes the
right to use the output commercially; the models and the voices are named in the voice agent's notes (nocturne-vr-docs).
The voices are ElevenLabs library or designed voices, not a copy of a real person's voice. No attribution is required;
CREDITS.md says they were made with ElevenLabs, and the itch.io page declares AI-generated voices.

| File (audio/voice/) | Who | Line | Language | Text (the subtitle) | Source file | SHA-256 of the source | Changes | Bytes |
|---|---|---|---|---|---|---|---|---|
${rows.map((r) => `| ${r.file} | ${r.who} | ${r.i < 0 ? r.state : `${r.state}[${r.i}]`} | ${r.lang} | ${r.text.replace(/\|/g, '\\|')} | ${r.src} | ${r.sha.slice(0, 16)}… | silence trimmed to ${PAD * 1000} ms, mono, levelled, MP3 ${RATE / 1000} kHz ${KBPS} kbit/s | ${r.bytes} |`).join('\n')}
`;
}

if (CHECK) {
  const have = existsSync(OUT) ? readdirSync(OUT, { recursive: true }).filter((f) => f.endsWith('.mp3')).map((f) => f.split('\\').join('/')) : [];
  const want = new Set(wanted.map((w) => w[0])), hav = new Set(have);
  const missing = [...want].filter((f) => !hav.has(f)), extra = [...hav].filter((f) => !want.has(f));
  const lic = existsSync(join(OUT, 'LICENSES.md')) ? readFileSync(join(OUT, 'LICENSES.md'), 'utf8') : '';
  const unlisted = [...want].filter((f) => !lic.includes(`| ${f} |`));
  if (missing.length || extra.length || unlisted.length) { console.log('audio/voice/: missing', missing, 'not in the list', extra, 'no licence row', unlisted); process.exit(1); }
  console.log(`audio/voice/: ${want.size} files, as listed`); process.exit(0);
}
if (!SRCS.length) { console.log('usage: node tools/make-voice.mjs --src <dir> | --check'); process.exit(2); }

const byPath = new Map();
for (const SRC of SRCS) for (const name of readdirSync(SRC).filter((f) => f.endsWith('.csv'))) {
  const csv = readFileSync(join(SRC, name), 'utf8').split(/\r?\n/).filter(Boolean);
  const head = csvRow(csv[0]), col = (n) => head.indexOf(n);
  for (const line of csv.slice(1)) {
    const r = csvRow(line), key = r[col('key')], src = join(SRC, r[col('file')]);
    if (/^sound:/.test(key)) {   // a small sound: the role whose source name is the CSV's `line`
      const who = r[col('character')], roles = (SMALL[who] || { roles: {} }).roles;
      const role = Object.keys(roles).find((k) => roles[k] === r[col('line')]);
      if (role) byPath.set(smallFile(who, role), { who, state: role, i: -1, lang: 'all', text: r[col('text')], src });
      continue;
    }
    const k = parseKey(key);
    if (!k) throw new Error(`unknown key ${key}`);
    const [who, state, i] = k, lang = r[col('language')];
    byPath.set(voiceFile(lang, who, state, i), { who, state, i, lang, text: r[col('text')], src });
  }
}
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT, { recursive: true }).filter((f) => f.endsWith('.mp3'))) unlinkSync(join(OUT, f));
const rows = [];
for (const [file, who, state, i, lang] of wanted) {
  const r = byPath.get(file);
  if (!r) throw new Error(`no source for ${file} (${who}.${state}[${i}], ${lang}) in the CSV`);
  const src = r.src, out = join(OUT, file);
  mkdirSync(join(out, '..'), { recursive: true });
  // trim the silence at both ends (to -50 dB), then put PAD back
  const trim = `silenceremove=start_periods=1:start_threshold=-50dB:start_silence=${PAD},areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=${PAD},areverse`;
  const gain = REF - loudest(pcm(['-i', src, '-af', trim]));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-af', `${trim},volume=${gain.toFixed(2)}dB,alimiter=limit=0.98:level=false`,
    '-ac', '1', '-ar', String(RATE), '-c:a', 'libmp3lame', '-b:a', `${KBPS}k`, '-map_metadata', '-1', '-id3v2_version', '0', out]);
  rows.push({ file, ...r, src: r.src.split(/[\\/]/).pop(), sha: sha(readFileSync(src)), bytes: statSync(out).size });
  console.log(`${file}  ${statSync(out).size} bytes  (${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB)  ${r.text}`);
}
writeFileSync(join(OUT, 'LICENSES.md'), licences(rows));
const total = rows.reduce((s, r) => s + r.bytes, 0);
console.log(`${rows.length} files, ${(total / 1024).toFixed(0)} KB; ${relative(ROOT, join(OUT, 'LICENSES.md'))} written`);
