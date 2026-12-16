// The English version (owner's decision d4: English before itch.io): src/i18n/en.js has every key of
// uk.js and nothing else; the language follows the browser until the player picks one in the settings;
// the page before the modules load, the van's sign and the privacy page have it too.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { newContext, ROOT } from './harness.mjs';
import { browser, open, test, LAND, base, fingerPressEl, reloadGame } from './runner.mjs';

const load = async (f) => (await import(pathToFileURL(join(ROOT, 'src/i18n', f)))).default;
// key -> value, arrays as one value (a list of lines)
const flat = (o, pre = '', out = {}) => {
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, pre + k + '.', out); else out[pre + k] = v;
  }
  return out;
};
const kind = (v) => (Array.isArray(v) ? `array of ${v.length}` : typeof v === 'function' ? `function of ${v.length}` : typeof v);
const CYR = /[А-Яа-яІіЇїЄєҐґ]/;
const langFiles = async () => (await readdir(join(ROOT, 'src/i18n'))).filter((f) => /^[a-z]{2,3}(-[A-Za-z]+)?\.js$/.test(f));

test('texts: en.js and uk.js have the same keys, of the same kind (text / function with as many arguments / list as long), the same {placeholders}; no Ukrainian left in en.js', async () => {
  const uk = flat(await load('uk.js')), en = flat(await load('en.js'));
  const onlyUk = Object.keys(uk).filter((k) => !(k in en)), onlyEn = Object.keys(en).filter((k) => !(k in uk));
  assert.deepEqual(onlyUk, [], 'keys of uk.js missing in en.js');
  assert.deepEqual(onlyEn, [], 'keys of en.js that uk.js does not have');
  for (const k of Object.keys(uk)) {
    assert.equal(kind(en[k]), kind(uk[k]), `${k}: ${kind(uk[k])} in uk.js`);
    if (typeof uk[k] === 'string') assert.deepEqual(en[k].match(/\{\w+\}/g), uk[k].match(/\{\w+\}/g), `${k}: placeholders`);
  }
  // the only Ukrainian in en.js: the languages' own names (the settings name every language in itself)
  for (const [k, v] of Object.entries(en)) {
    if (k.startsWith('lang.') || k === 'voice.lang.uk') continue;   // (PR 2: the voice's «УКР», like the game's)
    const text = typeof v === 'function' ? v.toString() : JSON.stringify(v);
    assert.equal(CYR.test(text), false, `en.js ${k}: ${text.slice(0, 80)}`);
  }
  // the functions answer in English for the arguments the game passes (no «undefined», no Ukrainian)
  const E = await load('en.js');
  assert.equal(E.guard.say.whereIsItem('Painting'), 'Where’s the painting?!');
  assert.equal(E.guard.say.whereIsItem(E.mansion.items.trophy), 'Where’s Zhora’s trophy?!');
  assert.equal(E.micState.line('problem', 'muted'), 'Microphone on, but the game can’t hear it: muted');
  assert.equal(E.micState.row('nomic'), 'Playing without a mic');
  assert.match(E.board.records({ easy: 2, hard: 3 }), /^Records: {2}easy ★★☆ {3}medium ☆☆☆ {3}hard ★★★$/);
});

test('texts: every language has its name in every file, its «boot» texts in index.html (tools/bump-version.mjs) and every letter of its van sign (world/vans.js draws them from shapes)', async () => {
  const files = await langFiles(), codes = files.map((f) => f.slice(0, -3)).sort();
  const html = await readFile(join(ROOT, 'index.html'), 'utf8');
  const BOOT = JSON.parse(html.match(/const BOOT = (\{.*\});/)[1]);
  const vans = await readFile(join(ROOT, 'src/world/vans.js'), 'utf8');
  const letters = new Set([...vans.slice(vans.indexOf('const FONT = {'), vans.indexOf('const SX =')).matchAll(/^\s*(\d+): \[/gm)].map((m) => +m[1]));
  for (const f of files) {
    const t = await load(f), code = f.slice(0, -3);
    assert.deepEqual(Object.keys(t.lang.names).sort(), codes, `${f}: lang.names`);
    assert.deepEqual(BOOT[code], t.boot, `index.html BOOT.${code} = ${f} boot (run tools/bump-version.mjs)`);
    for (const ch of t.van.sign + t.van.crew) if (ch !== ' ') assert.ok(letters.has(ch.codePointAt(0)), `${f}: the van has no letter «${ch}»`);
  }
  const en = await readFile(join(ROOT, 'privacy-en.html'), 'utf8');
  assert.match(en, /<html lang="en">/);
  assert.ok(en.includes((await load('en.js')).privacy.whisper), 'privacy-en.html: the whisperer line');
  assert.doesNotMatch(en.replace(/<a [^>]*lang="uk"[^>]*>[^<]*<\/a>/, '').replace(/<style>[\s\S]*?<\/style>/, ''), CYR, 'privacy-en.html: no Ukrainian left');
  assert.match(await readFile(join(ROOT, 'sw.js'), 'utf8'), /"\.\/privacy-en\.html"/, 'kept for offline play');
});

test('language: an English browser gets English (and keeps it), a Ukrainian or Russian one Ukrainian; a device that played before stays Ukrainian; the settings switch it and remember it', async () => {
  // a new player, English browser
  let ctx = await newContext(browser, { ...LAND, locale: 'en-US' }, { menu: true });
  let { page, errors } = await open(ctx, base + '?page=settings');   // a page link: no splash, no microphone card
  const cdp = await ctx.newCDPSession(page);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
  await page.waitForSelector('#start[data-ready]', { state: 'attached' });   // the sounds load first
  assert.equal(await page.textContent('#start'), 'Play');
  assert.equal(await page.textContent('[data-go="settings"]'), 'Settings');
  assert.equal(await page.getAttribute('#privacylink', 'href'), 'privacy-en.html');
  assert.equal(await page.evaluate(() => localStorage.getItem('nocturne.lang')), '"en"', 'the browser\'s choice is kept: a saved star must not turn it Ukrainian');
  // the settings: the language row, each language in itself; Українська reloads in Ukrainian, on the settings
  assert.equal(await page.getAttribute('.set-lang', 'aria-label'), 'Language:');
  assert.deepEqual(await page.$$eval('#langsel + .seg button', (bs) => bs.map((b) => [b.dataset.value, b.textContent, b.classList.contains('on')])),
    [['uk', 'УКР', false], ['en', 'ENG', true]]);
  // in the settings' heading, inside the screen, not one of the rows (the 12 rows keep their two columns: tests/settings.test.mjs)
  const box = await page.locator('.set-lang').boundingBox();
  assert.ok(box && box.x + box.width <= 863 && box.y >= 0 && box.y + box.height <= 80, JSON.stringify(box));
  await Promise.all([page.waitForNavigation({ timeout: 90000 }), fingerPressEl(page, cdp, '#langsel + .seg button[data-value="uk"]')]);
  await page.waitForFunction(() => window.__game, null, { timeout: 90000, polling: 200 });
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'uk');
  assert.equal(await page.isVisible('section[data-page="settings"]'), true, 'back on the settings');
  assert.equal(await page.getAttribute('.set-lang', 'aria-label'), 'Мова:');
  assert.equal(await page.evaluate(() => localStorage.getItem('nocturne.lang')), '"uk"');
  await reloadGame(page);
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'uk', 'remembered over the English browser');
  assert.deepEqual(errors, []);
  await ctx.close();
  // Russian and Ukrainian browsers; a player from before the English version (saved data, no language) with an English browser
  for (const [locale, seed, want] of [['ru-RU', null, 'uk'], ['uk-UA', null, 'uk'], ['en-GB', null, 'en'], ['de-DE', null, 'en'], ['en-US', { 'nocturne.stars2': '{}' }, 'uk']]) {
    ctx = await newContext(browser, { ...LAND, locale });
    if (seed) await ctx.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); sessionStorage.setItem('seeded', '1'); } }, seed);
    ({ page } = await open(ctx, base));
    assert.equal(await page.evaluate(() => document.documentElement.lang), want, `${locale}${seed ? ' with saved data' : ''}`);
    await page.waitForSelector('#start[data-ready]', { state: 'attached' });   // the sounds load first
    assert.equal(await page.textContent('#start'), want === 'en' ? 'Play' : 'Грати');
    await ctx.close();
  }
});

test('language: English in a round on the phone (HUD, pause, board) and the boot-failure panel in English', async () => {
  let ctx = await newContext(browser, { ...LAND, locale: 'en-US' });
  let { page, errors } = await open(ctx, base);
  await page.tap('#start');
  await page.waitForFunction(() => window.__game.playing);
  await page.evaluate(() => window.__game.pauseOpen('user'));
  const pause = await page.textContent('#pausemenu');
  assert.match(pause, /Resume/);
  assert.equal(/[А-Яа-яІіЇїЄєҐґ]/.test(pause), false, `pause menu: ${pause.slice(0, 120)}`);
  assert.deepEqual(errors, []);
  await ctx.close();
  // the game's modules never load: the panel speaks the browser's language
  ctx = await newContext(browser, { ...LAND, locale: 'en-US' });
  await ctx.route('**/src/main.js*', (r) => r.abort('connectionrefused'));
  page = await ctx.newPage();
  await page.goto(base);
  await page.waitForSelector('#bootfail', { timeout: 60000 });
  assert.equal(await page.textContent('#start'), 'The game didn’t load');
  assert.equal(await page.textContent('#bootretry'), 'Try again');
  assert.match(await page.textContent('#bootfail'), /^The game didn’t load\. Check your internet/);
  await ctx.close();
});
