// itch.io (2026-12-04): the upload zip (tools/build-itch.mjs) and the game inside itch.io's frame. The zip
// is unpacked onto a server that answers like itch.io's file server (the game in /html/<upload>/, 403 for a
// folder or a missing file) and shown in an <iframe> of another site with itch.io's allow= list.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { inflateRawSync } from 'node:zlib';
import { extname } from 'node:path';
import { devices } from 'playwright';
import { newContext, watchErrors, ROOT } from './harness.mjs';
import { collect, check, zip } from '../tools/build-itch.mjs';
import { browser, test, open, base, LAND } from './runner.mjs';

// itch.io's frame (forum, 2022: https://itch.io/post/6634851)
const ITCH_ALLOW = 'autoplay; fullscreen *; geolocation; microphone; camera; midi; monetization; xr-spatial-tracking; gamepad; gyroscope; accelerometer; xr; cross-origin-isolated';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain' };

// the zip's files back: name -> bytes (central directory, stored or deflated)
function unzip(buf) {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const n = buf.readUInt16LE(end + 10), out = new Map();
  for (let i = 0, p = buf.readUInt32LE(end + 16); i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), note = buf.readUInt16LE(p + 32), at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const body = buf.subarray(at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28), at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28) + size);
    out.set(name, method === 8 ? inflateRawSync(body) : Buffer.from(body));
    p += 46 + nameLen + extra + note;
  }
  return out;
}

const listen = (handler) => new Promise((r) => { const s = createServer(handler); s.listen(0, '127.0.0.1', () => r(s)); });

test('itch.io: the zip (tools/build-itch.mjs) holds only the game (no tests/tools/docs/.github/sw.js), every address relative; in a cross-site frame like itch.io\'s it starts with no 403, no service worker, no install line, an iPhone warned that Safari may wipe the frame\'s progress; «Відкрити гру в окремій вкладці» in the menu; the microphone works with allow="microphone", and where the frame forbids it the page says to open a tab of its own', async () => {
  const files = collect(ROOT, { allowDirty: true });
  assert.deepEqual(check(files), [], 'the checks');
  const got = unzip(zip(files));
  assert.ok(got.has('index.html'), 'index.html at the root');
  assert.deepEqual([...got.keys()], files.map((f) => f.name), 'the same files');
  for (const f of files) assert.ok(got.get(f.name).equals(f.data), `${f.name}: the same bytes`);
  for (const name of got.keys()) assert.doesNotMatch(name, /^(tests|tools|docs|\.github|node_modules)\/|^(sw\.js|og\.png|package\.json|README\.md)$/, name);
  for (const want of ['src/main.js', 'src/i18n/en.js', 'vendor/three-0.186.1.min.js', 'fonts/OFL.txt', 'icons/crew/lock.svg', 'privacy.html', 'privacy-en.html', 'version.json']) assert.ok(got.has(want), want);
  // a planted mistake is caught: an absolute path, a folder link, a name in the wrong letter case
  const plant = (name, fn) => check(files.map((f) => (f.name === name ? { ...f, data: Buffer.from(fn(f.data.toString())) } : f)));
  assert.match(plant('src/ui/start.js', (s) => s.replace("from './press.js'", "from '/src/ui/press.js'")).join(), /absolute path/);
  assert.match(plant('privacy.html', (s) => s.replace('href="index.html"', 'href="./"')).join(), /is a folder/);
  assert.match(plant('privacy-en.html', (s) => s.replace('href="index.html"', 'href="./"')).join(), /is a folder/);
  assert.match(plant('src/i18n/en.js', (s) => s.replace("href: 'privacy-en.html'", "href: 'privacy-EN.html'")).join(), /letter case/);
  assert.match(plant('src/ui/start.js', (s) => s.replace("from './press.js'", "from './Press.js'")).join(), /letter case/);

  // itch.io's file server: the upload in /html/4242/; a folder or a missing file = 403
  const asked = [];
  const zone = await listen((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), m = /^\/html\/4242\/(.*)$/.exec(path), body = m && got.get(m[1]);
    asked.push({ path: m ? m[1] : path, status: body ? 200 : 403 });
    if (!body) { res.writeHead(403); res.end('Forbidden'); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(m[1])] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  });
  const game = `http://127.0.0.1:${zone.address().port}/html/4242/index.html`;
  // the itch.io page: another site (localhost, not 127.0.0.1), the game in its frame
  const page = await listen((req, res) => {
    const allow = new URL(req.url, 'http://x').searchParams.get('allow') || '';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>itch</title><body style="margin:0"><iframe src="${game}" allow="${allow}" allowfullscreen style="width:960px;height:540px;border:0"></iframe>`);
  });
  const itchPage = (allow) => `http://localhost:${page.address().port}/?allow=${encodeURIComponent(allow)}`;
  const inFrame = async (ctx, allow) => {
    const p = await ctx.newPage(), errors = watchErrors(p);
    await p.goto(itchPage(allow), { waitUntil: 'domcontentloaded' });
    const fr = await (await p.waitForSelector('iframe')).contentFrame();
    await fr.waitForFunction(() => window.__game, null, { timeout: 90000, polling: 200 });
    return { p, fr, errors };
  };
  const report = (fr) => fr.evaluate(async () => JSON.parse(await (await import(performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.includes('/src/systems/startScreen.js')))).reportText()));
  try {
    // 1. itch.io's allow= list: the game starts, every file is there, the way out is in the menu, the microphone opens
    let ctx = await newContext(browser, { viewport: { width: 1000, height: 600 } }, { sw: true });
    let { p, fr, errors } = await inFrame(ctx, ITCH_ALLOW);
    assert.deepEqual(asked.filter((a) => a.status !== 200), [], 'no 403 (a folder, a missing file)');
    assert.ok(!asked.some((a) => a.path === 'sw.js'), 'no service worker asked for');
    assert.equal(await fr.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)), 0);
    assert.equal(await fr.isVisible('#owntab'), true, 'the menu\'s foot: open in a tab of its own');
    assert.equal(await fr.getAttribute('#owntab', 'href'), game + '?lang=uk', 'the tab gets the frame\'s language');
    assert.equal(await fr.getAttribute('#owntab', 'target'), '_blank');
    assert.equal(await fr.textContent('#owntab'), 'Відкрити гру в окремій вкладці ↗');
    assert.equal(await fr.isVisible('#embednote'), true, 'by the microphone, before it is on');
    await fr.click('#micbtn');
    await fr.waitForFunction(() => window.__game.mic.state === 'on', null, { timeout: 20000 });
    assert.equal(await fr.isVisible('#embednote'), false, 'the microphone is on: no note');
    assert.deepEqual(errors, []);
    await ctx.close();

    // 2. a frame without «microphone» (another site, or a browser that refuses): the page says what to do
    ctx = await newContext(browser, { viewport: { width: 1000, height: 600 } });
    ({ p, fr, errors } = await inFrame(ctx, ITCH_ALLOW.replace('microphone; ', '')));
    await fr.click('#micbtn');
    await fr.waitForFunction(() => window.__game.mic.state === 'denied' || window.__game.mic.state === 'none', null, { timeout: 20000 });
    assert.match(await fr.textContent('#michelp'), /^Браузер не дав мікрофон грі всередині сторінки\. Відкрий гру в окремій вкладці/);
    assert.equal(await fr.isVisible('#embedopen'), true);
    assert.equal(await fr.getAttribute('#embedopen', 'href'), game + '?lang=uk');
    // the link opens the game in a tab of its own: there it is not in a frame (no way out shown)
    const [own] = await Promise.all([ctx.waitForEvent('page'), fr.click('#embedopen')]);
    await own.waitForFunction(() => window.__game, null, { timeout: 90000, polling: 200 });
    assert.equal(own.url(), game + '?lang=uk');
    assert.equal(await own.evaluate(() => document.documentElement.lang), 'uk');
    assert.equal(await own.isVisible('#owntab'), false);
    assert.deepEqual(errors.filter((e) => !/microphone|Permissions policy|permissions policy/i.test(e)), [], JSON.stringify(errors));
    await ctx.close();

    // 3. a phone in the frame: no service worker, no «install the app» line (the next upload has a new address)
    ctx = await newContext(browser, LAND, { sw: true });
    ({ fr } = await inFrame(ctx, ITCH_ALLOW));
    assert.equal((await report(fr)).phone.pwa.sw, 'off (in a frame)');
    assert.equal(await fr.isVisible('#installrow'), false);
    assert.equal(await fr.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)), 0);
    const saved = (f) => f.evaluate(async () => (await import(performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.includes('/src/systems/progressCode.js')))).savedNote());
    assert.deepEqual(await saved(fr), { text: '✓ Прогрес збережено на цьому телефоні', warn: false }, 'Android: saved as anywhere');
    await ctx.close();
    // an iPhone in the frame: Safari keeps a frame's storage only until it is closed — the round's line says so
    ctx = await newContext(browser, { ...devices['iPhone 15 landscape'] });
    ({ fr } = await inFrame(ctx, ITCH_ALLOW));
    assert.deepEqual(await saved(fr), { text: 'На iPhone Safari може стерти прогрес гри всередині сторінки, коли його закриєш. Щоб не втратити: грай в окремій вкладці (посилання внизу меню) або збережи код: меню → «Перенести».', warn: true });
    await ctx.close();

    // 3b. an English browser: the game in the frame picks English by itself (no ?lang= on itch.io), its links
    // too (the English privacy page, the own tab with ?lang=en); another itch.io game's data on the shared
    // html-classic.itch.zone origin does not count as "played before the English version"
    ctx = await newContext(browser, { viewport: { width: 1000, height: 600 }, locale: 'en-US' });
    await ctx.addInitScript(() => { if (location.pathname.startsWith('/html/')) try { localStorage.setItem('someOtherGame.save', '{"level":3}'); } catch { /* opaque */ } });
    ({ p, fr, errors } = await inFrame(ctx, ITCH_ALLOW));
    assert.deepEqual(await fr.evaluate(() => [navigator.language, document.documentElement.lang]), ['en-US', 'en']);
    assert.equal(await fr.textContent('#owntab'), 'Open the game in its own tab ↗');
    assert.equal(await fr.getAttribute('#owntab', 'href'), game + '?lang=en');
    assert.equal(await fr.textContent('#embednote span'), 'The game is open inside a web page (itch.io). If the microphone won’t turn on, open the game in its own tab: there the browser asks as usual.');
    assert.equal(await fr.getAttribute('#privacylink', 'href'), 'privacy-en.html');
    assert.equal(await fr.evaluate(() => fetch('privacy-en.html').then((r) => r.status)), 200, 'privacy-en.html is in the upload');
    assert.equal(await fr.evaluate(() => JSON.parse(localStorage.getItem('nocturne.lang'))), 'en', 'the choice is remembered in the frame');
    assert.ok(!asked.some((a) => a.status !== 200), 'no 403');
    assert.deepEqual(errors, []);
    await ctx.close();

    // 4. the game's own site (not in a frame): nothing of this shows
    ctx = await newContext(browser);
    const o = await open(ctx, base);
    assert.equal(await o.page.isVisible('#owntab'), false);
    assert.equal(await o.page.isVisible('#embednote'), false);
    assert.deepEqual(o.errors, []);
    await ctx.close();
  } finally { zone.close(); page.close(); }
});

// The TURN Worker (tools/turn-worker/worker.js) run in Node with Cloudflare's TURN API faked: it answers
// exactly the game's three origins (GitHub Pages, itch.io's html-classic and html servers) and names the
// asking page's own origin in Access-Control-Allow-Origin, never "*" or another; anything else is 403.
test('TURN Worker: GitHub Pages and itch.io\'s two servers get a permission with their own origin in the CORS header; other origins, a look-alike and no Origin = 403; the preflight answers the same way', async () => {
  const { default: worker } = await import(`../tools/turn-worker/worker.js?t=${Date.now()}`);
  const env = { TURN_KEY_ID: 'test-id', TURN_KEY_API_TOKEN: 'test-token' };
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = async (url) => {
    asked++;
    assert.match(String(url), /^https:\/\/rtc\.live\.cloudflare\.com\/v1\/turn\/keys\/test-id\/credentials\/generate$/);
    return Response.json({ iceServers: { urls: ['stun:stun.cloudflare.com:3478', 'turn:turn.cloudflare.com:3478'], username: 'u', credential: 'c' } });
  };
  let ip = 0;
  const ask = (origin, method = 'GET') => worker.fetch(new Request('https://nocturne-turn.example.workers.dev/', {
    method, headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': `10.0.0.${++ip}` },
  }), env);
  try {
    for (const o of ['https://archigreen55-prog.github.io', 'https://html-classic.itch.zone', 'https://html.itch.zone']) {
      const r = await ask(o);
      assert.equal(r.status, 200, o);
      assert.equal(r.headers.get('Access-Control-Allow-Origin'), o, o);
      assert.equal(r.headers.get('Vary'), 'Origin');
      assert.ok((await r.json()).iceServers, o);
      const pre = await ask(o, 'OPTIONS');
      assert.equal(pre.status, 204, 'preflight ' + o);
      assert.equal(pre.headers.get('Access-Control-Allow-Origin'), o);
    }
    const before = asked;
    for (const o of ['https://evil.example', 'https://itch.io', 'https://someone.itch.io', 'http://html-classic.itch.zone',
      'https://html-classic.itch.zone.evil.example', 'https://archigreen55-prog.github.io.evil.example', 'null', '*', undefined]) {
      const r = await ask(o);
      assert.equal(r.status, 403, String(o));
      assert.equal(r.headers.get('Access-Control-Allow-Origin'), null, String(o));
      assert.equal((await ask(o, 'OPTIONS')).status, 403, 'preflight ' + o);
    }
    assert.equal(asked, before, 'a refused origin never reaches the TURN API');
  } finally { globalThis.fetch = real; }
});
