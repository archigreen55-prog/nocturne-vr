// Sets the build version: cache-busting ?v=<version> on every module (index.html import map),
// on main.js, the stylesheets under src/ and the stale-page guard, version.json, and sw.js (its
// version and offline file list). Also writes the game's name (src/i18n/name.js) and its texts
// (src/i18n/uk.js) into the files that cannot import them: index.html <title> and
// apple-mobile-web-app-title, the link card's og tags, manifest.webmanifest, privacy.html and privacy-en.html,
// and every language's «boot» texts (src/i18n/<code>.js) into index.html's first script. Run before every deploy:
//   node tools/bump-version.mjs          # 0.1.0 -> 0.1.1
//   node tools/bump-version.mjs 0.2.0    # explicit
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { GAME_NAME } = await import(pathToFileURL(join(root, 'src/i18n/name.js')));
const uk = (await import(pathToFileURL(join(root, 'src/i18n/uk.js')))).default;
// every language file's texts for the page before the modules load (a missing one: the Ukrainian)
const boot = {};
for (const f of readdirSync(join(root, 'src/i18n')).filter((f) => /^[a-z]{2,3}(-[A-Za-z]+)?\.js$/.test(f)).sort()) {
  const t = (await import(pathToFileURL(join(root, 'src/i18n', f)))).default;
  if (t && t.boot) boot[f.slice(0, -3)] = { ...uk.boot, ...t.boot };
}
// the privacy page in each language (privacy.html is the Ukrainian one)
const PRIVACY = ['privacy.html', 'privacy-en.html'];
const versionFile = join(root, 'version.json');
const htmlFile = join(root, 'index.html');
const swFile = join(root, 'sw.js');

const old = JSON.parse(readFileSync(versionFile, 'utf8')).version;
const next = process.argv[2] || old.replace(/(\d+)$/, (n) => String(+n + 1));
if (!/^[\w.-]+$/.test(next)) throw new Error(`bad version "${next}"`);

const modules = [], styles = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.js')) modules.push(relative(root, p).split('\\').join('/'));
    else if (e.name.endsWith('.css')) styles.push(relative(root, p).split('\\').join('/'));
  }
})(join(root, 'src'));
modules.sort(); styles.sort();

let html = readFileSync(htmlFile, 'utf8');
const checks = [];
let vendor = [];
html = html.replace(/<script type="importmap">([\s\S]*?)<\/script>/, (m, json) => {
  checks.push('importmap');
  const imports = {};
  for (const [k, v] of Object.entries(JSON.parse(json).imports)) if (!k.startsWith('./src/')) imports[k] = v;
  vendor = [...new Set(Object.values(imports).filter((v) => v.startsWith('./')))];
  // relative imports inside modules resolve to these URLs, so the map versions every module
  for (const f of modules) imports['./' + f] = `./${f}?v=${next}`;
  return `<script type="importmap">\n${JSON.stringify({ imports }, null, 2)}\n</script>`;
});
html = html.replace(/const PAGE_VERSION = '[^']*'/, () => { checks.push('guard'); return `const PAGE_VERSION = '${next}'`; });
html = html.replace(/<script type="module" src="src\/main\.js\?v=[^"]*">/, () => { checks.push('main'); return `<script type="module" src="src/main.js?v=${next}">`; });
if (checks.length !== 3) throw new Error('index.html: expected import map, guard and main.js script, found ' + checks.join(', '));
// the game's name where nothing can import it
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(uk.app.pageTitle(GAME_NAME))}</title>`);
html = html.replace(/<meta name="apple-mobile-web-app-title" content="[^"]*">/, `<meta name="apple-mobile-web-app-title" content="${esc(GAME_NAME)}">`);
// the boot texts (index.html's first script, before any module): one line
html = html.replace(/const BOOT = \{.*\};/, () => { checks.push('boot'); return `const BOOT = ${JSON.stringify(boot).replace(/</g, '\\u003c')};`; });
if (!checks.includes('boot')) throw new Error('index.html: no "const BOOT = {...};" in the first script');
// the link card (og tags): the name and one sentence, from the same texts
for (const [attr, v] of [['name="description"', uk.app.description], ['property="og:site_name"', GAME_NAME], ['property="og:title"', GAME_NAME], ['property="og:description"', uk.app.description], ['property="og:image:alt"', uk.app.ogAlt]]) {
  const re = new RegExp(`<meta ${attr} content="[^"]*">`);
  if (!re.test(html)) throw new Error(`index.html: no <meta ${attr}>`);
  html = html.replace(re, `<meta ${attr} content="${esc(v)}">`);
}
const manifestFile = join(root, 'manifest.webmanifest');
let manifest = readFileSync(manifestFile, 'utf8');
for (const [k, v] of [['name', GAME_NAME], ['short_name', GAME_NAME], ['description', uk.app.description]]) {
  manifest = manifest.replace(new RegExp(`"${k}": "(?:[^"\\\\]|\\\\.)*"`), () => `"${k}": ${JSON.stringify(v)}`);
}
JSON.parse(manifest);   // still valid
writeFileSync(manifestFile, manifest);
for (const page of PRIVACY) {
  const privacyFile = join(root, page);
  if (!existsSync(privacyFile)) continue;
  const privacy = readFileSync(privacyFile, 'utf8').replace(/(<span data-game-name>)[^<]*(<\/span>)/g, `$1${esc(GAME_NAME)}$2`).replace(/<title>[^<]*<\/title>/, (t) => t.replace(/<title>[^:<]*/, `<title>${esc(GAME_NAME)}`));
  writeFileSync(privacyFile, privacy);
}

// stylesheets under src/ (a new deploy = a new URL, like the modules)
for (const f of styles) {
  const re = new RegExp(`<link rel="stylesheet" href="${f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\?v=[^"]*)?">`);
  if (!re.test(html)) throw new Error(`index.html: no <link rel="stylesheet" href="${f}?v=…"> for ${f}`);
  html = html.replace(re, `<link rel="stylesheet" href="${f}?v=${next}">`);
}

// the service worker: its version (a new sw.js on every deploy) and the files it keeps for offline play
// icons/ and its folders (the guide's pictures: icons/crew/*.webp, *.svg)
const icons = [];
(function walkIcons(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walkIcons(p);
    else if (/\.(png|webp|svg)$/.test(e.name)) icons.push('./' + relative(root, p).split('\\').join('/'));
  }
})(join(root, 'icons'));
icons.sort();
const pages = PRIVACY.filter((f) => { try { readFileSync(join(root, f)); return true; } catch { return false; } }).map((f) => `./${f}`);
let fonts = [];   // W17: the headings' font (offline)
try { fonts = readdirSync(join(root, 'fonts')).filter((f) => f.endsWith('.woff2')).sort().map((f) => `./fonts/${f}`); } catch { /* no fonts/ */ }
// the recorded sounds (src/audio/sfxList.js, audio/sfx/): versioned like the modules, so the worker keeps them cache-first
const { SFX, SFX_DIR } = await import(pathToFileURL(join(root, 'src/audio/sfxList.js')));
const sounds = Object.values(SFX).flatMap((s) => s.files).sort().map((f) => `./${SFX_DIR}${f}?v=${next}`);
// the voiced lines (src/audio/voiceList.js, PR 2): every language's pack, the same way
const { VOICE_DIR, allVoiceFiles } = await import(pathToFileURL(join(root, 'src/audio/voiceList.js')));
sounds.push(...allVoiceFiles().sort().map((f) => `./${VOICE_DIR}${f}?v=${next}`));
// the music (src/audio/musicList.js): the same way (with «Музика: вимк» the game does not fetch it, offline or not)
const { MUSIC_DIR, musicFiles } = await import(pathToFileURL(join(root, 'src/audio/musicList.js')));
sounds.push(...musicFiles().sort().map((f) => `./${MUSIC_DIR}${f}?v=${next}`));
for (const f of sounds) if (!existsSync(join(root, f.slice(2).split('?')[0]))) throw new Error(`src/audio/sfxList.js or voiceList.js names ${f} (sfxList / voiceList / musicList), which is not in the repository`);
const files = ['./', './index.html', ...pages, './manifest.webmanifest', ...icons, ...fonts, ...vendor, ...sounds, ...styles.map((f) => `./${f}?v=${next}`), ...modules.map((f) => `./${f}?v=${next}`)];
let sw = readFileSync(swFile, 'utf8');
const swChecks = [];
sw = sw.replace(/const VERSION = '[^']*';/, () => { swChecks.push('version'); return `const VERSION = '${next}';`; });
sw = sw.replace(/const FILES = \[[\s\S]*?\];/, () => { swChecks.push('files'); return `const FILES = ${JSON.stringify(files, null, 2)};`; });
if (swChecks.length !== 2) throw new Error('sw.js: expected VERSION and FILES, found ' + swChecks.join(', '));

writeFileSync(htmlFile, html);
writeFileSync(swFile, sw);
writeFileSync(versionFile, JSON.stringify({ version: next }) + '\n');
console.log(`version ${old} -> ${next}; ${modules.length} modules in the import map, ${styles.length} stylesheet(s), ${files.length} files for the service worker`);
