// The itch.io upload (2026-12-04): one ZIP with only what the game needs, index.html at its root.
// itch.io shows it in a frame from its own file server (html-classic.itch.zone/html/<upload>/index.html),
// so every address must be relative; folders answer 403 there, and names are case-sensitive.
//
//   node tools/build-itch.mjs                  -> dist/hush-job-itch-<version>.zip (and its file list)
//   node tools/build-itch.mjs --out game.zip   another file name
//   node tools/build-itch.mjs --check          only the checks, no file written
//   node tools/build-itch.mjs --allow-dirty    build although the game's files have uncommitted changes
//
// Needs only Node 18+ and git (no zip program, no npm install). Run it on the commit you publish
// (normally main after the owner merged): the files are the ones git tracks, read from the working tree,
// and it stops if any of them has uncommitted changes. Same commit = the same bytes (the zip's file times
// are the commit's time).
//
// In the zip: index.html, privacy.html, privacy-en.html, manifest.webmanifest, version.json and the folders src/, vendor/,
// fonts/ (with the fonts' licence), icons/, audio/ (the recorded sounds, with their licences). Not: tests/, tools/, docs/, .github/, README, package files,
// og.png (the link card's picture is on the main site), sw.js (on itch.io the game does not register it:
// src/platform/embed.js).
// Checked before writing: index.html at the root; itch.io's limits (at most 1000 files, a path at most 240
// characters, 200 MB a file, 500 MB in all); every address in index.html (attributes, the import map),
// both privacy pages, the manifest, the modules' imports, CSS url()s and the crew pictures is relative and names a
// file in the zip with the same letter case.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const ROOT_FILES = ['index.html', 'privacy.html', 'privacy-en.html', 'manifest.webmanifest', 'version.json'];
export const DIRS = ['src', 'vendor', 'fonts', 'icons', 'audio'];
export const LIMITS = { files: 1000, path: 240, file: 200 * 1024 * 1024, total: 500 * 1024 * 1024 };
const NEVER = /^(tests|tools|docs|\.github|node_modules|dist|_site)\/|^(sw\.js|og\.png|package(-lock)?\.json|README\.md|CONTRIBUTING-agents\.md|\.gitignore|\.nojekyll)$/;

const git = (args, root) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });

// The files of the zip: git-tracked, under ROOT_FILES / DIRS. -> [{ name, data }]
export function collect(root = ROOT, { allowDirty = false } = {}) {
  const paths = [...ROOT_FILES, ...DIRS];
  const names = git(['ls-files', '-z', '--', ...paths], root).split('\0').filter(Boolean).sort();
  const dirty = git(['status', '--porcelain', '--untracked-files=no', '--', ...paths], root).replace(/\s+$/, '');
  if (dirty && !allowDirty) throw new Error(`uncommitted changes in the game's files (commit them, or --allow-dirty):\n${dirty}`);
  return names.map((name) => ({ name, data: readFileSync(join(root, name)) }));
}

// ---------- checks ----------
const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|$)/i;   // https:, data:, mailto:, //host, #anchor, ''
const clean = (u) => u.split('#')[0].split('?')[0];
// an address used by `from` (a file in the zip) -> the file it names, or an error text
function resolveIn(set, from, ref) {
  if (ref.startsWith('/')) return { error: `absolute path "${ref}" (itch.io serves the game from a sub-folder)` };
  const path = posix.normalize(posix.join(posix.dirname(from), clean(ref)));
  if (path.startsWith('..')) return { error: `"${ref}" leaves the game's folder` };
  if (path.endsWith('/') || path === '.') return { error: `"${ref}" is a folder (itch.io answers 403 for folders)` };
  if (set.has(path)) return { path };
  const other = [...set].find((f) => f.toLowerCase() === path.toLowerCase());
  return { error: other ? `"${ref}": the file is "${other}" (letter case matters on itch.io)` : `"${ref}": no such file in the zip` };
}

export function check(files) {
  const errors = [], set = new Set(files.map((f) => f.name)), byName = new Map(files.map((f) => [f.name, f]));
  const text = (n) => byName.get(n).data.toString('utf8');
  const ref = (from, r, what) => { if (EXTERNAL.test(r)) return; const x = resolveIn(set, from, r); if (x.error) errors.push(`${from}: ${what} ${x.error}`); };

  if (!set.has('index.html')) errors.push('no index.html at the root of the zip');
  for (const f of set) if (NEVER.test(f)) errors.push(`${f}: must not be in the zip`);
  if (files.length > LIMITS.files) errors.push(`${files.length} files (itch.io: at most ${LIMITS.files})`);
  let total = 0;
  for (const f of files) {
    total += f.data.length;
    if (f.name.length > LIMITS.path) errors.push(`${f.name}: path longer than ${LIMITS.path} characters`);
    if (f.data.length > LIMITS.file) errors.push(`${f.name}: larger than 200 MB`);
  }
  if (total > LIMITS.total) errors.push(`${(total / 1048576).toFixed(1)} MB in all (itch.io: at most 500 MB)`);
  if (errors.length) return errors;

  // index.html and the privacy pages: src= / href= attributes; index.html's import map (keys and addresses)
  const imports = {};
  for (const page of ['index.html', 'privacy.html', 'privacy-en.html'].filter((p) => set.has(p))) {
    const html = text(page);
    for (const m of html.matchAll(/\s(?:src|href)="([^"]*)"/g)) ref(page, m[1], 'link');
    for (const m of html.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) ref(page, m[1], 'url()');
    const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
    if (map) {
      for (const [k, v] of Object.entries(JSON.parse(map[1]).imports || {})) {
        imports[k] = v;
        ref(page, v, `import map "${k}" ->`);
        if (k.startsWith('./')) ref(page, k, 'import map key');
      }
    }
  }
  if (set.has('manifest.webmanifest')) {
    const man = JSON.parse(text('manifest.webmanifest'));
    for (const ic of man.icons || []) ref('manifest.webmanifest', ic.src, 'icon');
  }
  // the modules: static and dynamic imports, new URL(…, import.meta.url), CSS url()
  for (const f of files) {
    if (f.name.startsWith('src/') && f.name.endsWith('.js')) {
      const js = text(f.name);
      const specs = [...js.matchAll(/(?:^|[\s;}])(?:import|export)\s[^'"`;]*?\sfrom\s*(['"])([^'"]+)\1|(?:^|[\s;}])import\s*(['"])([^'"]+)\3|\bimport\(\s*(['"])([^'"]+)\5\s*\)|new URL\(\s*(['"`])([^'"`$]+)(?:\$\{[^}]*\})?[^'"`]*\7\s*,\s*import\.meta\.url/gm)]
        .map((m) => m[2] || m[4] || m[6] || m[8]);
      for (const s of specs) {
        if (s.startsWith('./') || s.startsWith('../') || s.startsWith('/')) ref(f.name, s, 'import');
        else if (!(s in imports)) errors.push(`${f.name}: import "${s}" is neither relative nor in index.html's import map`);
      }
      // a few literal file addresses used at run time (privacy*.html in any letter case, icons/…, fonts/…), relative to the page
      for (const m of js.matchAll(/['"`]((?:icons|fonts|vendor)\/[\w./-]+\.\w+|privacy[\w-]*\.html|version\.json)['"`]/gi)) ref('index.html', m[1], 'address');
    }
    if (f.name.endsWith('.css')) for (const m of text(f.name).matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) ref(f.name, m[1], 'url()');
  }
  // the crew pictures: CFG.crewTools.imgDir + each card's img
  if (set.has('src/config/crewTools.js')) {
    const js = text('src/config/crewTools.js'), dir = /imgDir:\s*'([^']+)'/.exec(js);
    if (dir) for (const m of js.matchAll(/\bimg:\s*'([^']+)'/g)) ref('index.html', dir[1] + m[1], 'crew picture');
  }
  // the recorded sounds (src/audio/sfxList.js: name: { files: v('<name>', <n>) } = <name>-1.mp3 … <name>-<n>.mp3 in SFX_DIR):
  // each is in the zip with this letter case, and nothing in the sounds' folder is left unnamed
  if (set.has('src/audio/sfxList.js')) {
    const js = text('src/audio/sfxList.js'), dir = (/SFX_DIR = '([^']+)'/.exec(js) || [])[1];
    const named = new Set();
    if (!dir) errors.push('src/audio/sfxList.js: no SFX_DIR');
    else {
      if (js.split(/\bfiles:/).length - 1 !== [...js.matchAll(/\bfiles:\s*v\('([\w-]+)',\s*(\d+)\)/g)].length) errors.push("src/audio/sfxList.js: every files: must be v('<name>', <n>) (the zip check reads them)");
      for (const m of js.matchAll(/\bfiles:\s*v\('([\w-]+)',\s*(\d+)\)/g)) for (let i = 1; i <= +m[2]; i++) { named.add(`${dir}${m[1]}-${i}.mp3`); ref('index.html', `${dir}${m[1]}-${i}.mp3`, 'sound'); }
      for (const f of set) if (f.startsWith(dir) && !named.has(f)) errors.push(`${f}: a sound file src/audio/sfxList.js does not name`);
    }
  }
  // the voiced lines (src/audio/voiceList.js, PR 2; it imports nothing, so it is read here as it is): every language's
  // pack is in the zip with this letter case, and nothing under the voices' folder is left unnamed
  if (set.has('src/audio/voiceList.js')) {
    let V = null;
    try { V = new Function(`${text('src/audio/voiceList.js').replace(/^export /gm, '')}\nreturn { VOICE_DIR, VOICE_LANGS, voiceFiles, allVoiceFiles };`)(); }
    catch (e) { errors.push(`src/audio/voiceList.js: cannot be read here (${e.message}); it must import nothing`); }
    if (V) {
      const named = new Set(V.allVoiceFiles().map((f) => V.VOICE_DIR + f));
      for (const f of named) ref('index.html', f, 'voiced line');
      for (const f of set) if (f.startsWith(V.VOICE_DIR) && f.endsWith('.mp3') && !named.has(f)) errors.push(`${f}: a voice file src/audio/voiceList.js does not name`);
    }
  }
  // the music (src/audio/musicList.js, imports nothing): every file in the zip with this letter case, nothing unnamed
  if (set.has('src/audio/musicList.js')) {
    let M = null;
    try { M = new Function(`${text('src/audio/musicList.js').replace(/^export /gm, '')}\nreturn { MUSIC_DIR, musicFiles };`)(); }
    catch (e) { errors.push(`src/audio/musicList.js: cannot be read here (${e.message}); it must import nothing`); }
    if (M) {
      const named = new Set(M.musicFiles().map((f) => M.MUSIC_DIR + f));
      for (const f of named) ref('index.html', f, 'music');
      for (const f of set) if (f.startsWith(M.MUSIC_DIR) && f.endsWith('.mp3') && !named.has(f)) errors.push(`${f}: a music file src/audio/musicList.js does not name`);
    }
  }
  return errors;
}

// ---------- zip (store / deflate, no dependencies) ----------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function dosTime(d) {
  return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
}
export function zip(files, when = new Date(2026, 0, 1)) {
  const { time, date } = dosTime(when), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'), crc = crc32(f.data), packed = deflateRawSync(f.data, { level: 9 });
    const deflate = packed.length < f.data.length, body = deflate ? packed : f.data;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(deflate ? 8 : 0, 8);
    head.writeUInt16LE(time, 10); head.writeUInt16LE(date, 12); head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(body.length, 18); head.writeUInt32LE(f.data.length, 22); head.writeUInt16LE(name.length, 26); head.writeUInt16LE(0, 28);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(0x031e, 4); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0x0800, 8); cd.writeUInt16LE(deflate ? 8 : 0, 10);
    cd.writeUInt16LE(time, 12); cd.writeUInt16LE(date, 14); cd.writeUInt32LE(crc, 16); cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(f.data.length, 24);
    cd.writeUInt16LE(name.length, 28); cd.writeUInt32LE((0o100644 << 16) >>> 0, 38); cd.writeUInt32LE(offset, 42);
    parts.push(head, name, body); central.push(cd, name);
    offset += head.length + name.length + body.length;
  }
  const cdSize = central.reduce((n, b) => n + b.length, 0), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}

// ---------- the command ----------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2), has = (a) => args.includes(a);
  const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
  let files;
  try { files = collect(ROOT, { allowDirty: has('--allow-dirty') }); } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
  const errors = check(files);
  if (errors.length) { console.error(`✗ ${errors.length} problem(s):\n  ${errors.join('\n  ')}`); process.exit(1); }
  const version = JSON.parse(files.find((f) => f.name === 'version.json').data).version;
  const size = files.reduce((n, f) => n + f.data.length, 0);
  console.log(`✓ ${files.length} files, ${(size / 1048576).toFixed(2)} MB unpacked, version ${version}; all addresses relative and found`);
  if (has('--check')) process.exit(0);
  const when = new Date(git(['log', '-1', '--format=%cI'], ROOT).trim() || Date.now());
  const data = zip(files, when);
  const file = out || join(ROOT, 'dist', `hush-job-itch-${version}.zip`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
  writeFileSync(file.replace(/\.zip$/, '') + '.files.txt', files.map((f) => `${String(f.data.length).padStart(9)}  ${f.name}`).join('\n') + '\n');
  console.log(`✓ ${file} (${(statSync(file).size / 1048576).toFixed(2)} MB, sha256 ${createHash('sha256').update(data).digest('hex').slice(0, 16)})`);
  console.log('  Upload it on the itch.io page: Edit game -> Uploads -> Upload files, tick «This file will be played in the browser».');
}
