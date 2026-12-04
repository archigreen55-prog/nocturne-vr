// W17 «Стиль» S3 (plan-W17-style.md §3.2–3.5, §4.4 item 6): the splash, the main menu and its pages, the
// ?page= links, Android's «Назад», the first-run microphone card, the small phone, Домовики from W7.
// These tests ask for the menu a player gets ({ menu: true }); every other test sees all pages at once.
import assert from 'node:assert/strict';
import { newContext } from './harness.mjs';
import { browser, open, test, LAND, preview } from './runner.mjs';
import { GAME_NAME } from '../src/i18n/name.js';

const shown = (page) => page.evaluate(() => [...document.querySelectorAll('#overlay section[data-page]')].filter((s) => !s.hidden && getComputedStyle(s).display !== 'none').map((s) => s.dataset.page));
const PAGES = ['play', 'friends', 'shop', 'lurkers', 'settings'];

test('menu (S3): the splash (the loading screen; a tap skips it), then the main menu — the logo, five buttons; each page opens and «←» / «Назад» comes back; ?page= links; an invitation (?room=) skips the splash', async () => {
  const ctx = await newContext(browser, LAND, { menu: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(preview, { waitUntil: 'commit' });
  await page.waitForSelector('#splash');
  assert.ok(await page.$eval('#splash', (s) => getComputedStyle(s).display !== 'none'), 'the splash shows at once');
  await page.waitForFunction(() => window.__game, null, { timeout: 30000 });
  await page.mouse.click(400, 200);   // a tap skips it (the game is up)
  await page.waitForFunction(() => window.__splashDone && !document.getElementById('splash'), null, { timeout: 5000 });
  if (await page.$('#micask:not([hidden])')) await page.click('#asklater');
  assert.deepEqual(await shown(page), ['menu']);
  assert.equal((await page.textContent('h1')).trim(), GAME_NAME, 'the logo is the game\'s name');
  assert.deepEqual(await page.$$eval('#mmnav [data-go]', (b) => b.map((x) => x.dataset.go)), PAGES, 'Грати · Грати з друзями · Магазин · Домовики · Налаштування');
  assert.ok(await page.evaluate(() => document.fonts.check('800 20px Unbounded', 'HUSH JOB ЇЄҐ')), 'the headings\' font is there, with і ї є ґ');
  for (const p of PAGES) {
    await page.click(`#mmnav [data-go="${p}"]`);
    assert.deepEqual(await shown(page), [p], `«${p}» opens`);
    assert.match(page.url(), new RegExp(`page=${p}`));
    if (p === 'play') { await page.goBack(); assert.deepEqual(await shown(page), ['menu'], 'the browser\'s «Назад» comes back'); }
    else { await page.click(`section[data-page="${p}"] [data-back]`); await page.waitForFunction(() => !location.search.includes('page=')); assert.deepEqual(await shown(page), ['menu'], `«←» from «${p}»`); }
  }
  // «Для тестерів» from «Налаштування» → «Ще»: the style, the report, «Відкрити все»
  await page.click('#mmnav [data-go="settings"]');
  await page.click('section[data-page="settings"] [data-go="more"]');
  await page.click('section[data-page="more"] [data-go="testers"]');
  assert.deepEqual(await shown(page), ['testers']);
  assert.deepEqual(await page.evaluate(() => ['stylesel', 'report', 'openall', 'shoutrow', 'recstate', 'modeline'].filter((id) => document.getElementById(id).closest('section').dataset.page === 'testers')),
    ['stylesel', 'report', 'openall', 'shoutrow', 'recstate', 'modeline']);   // the quality and the frame rate are on the settings page now
  assert.deepEqual(errors, []);
  // the links: ?page=testers opens it without the splash; ?room= opens «Грати з друзями»
  for (const [q, want] of [['?page=testers', 'testers'], ['?page=lurkers', 'lurkers'], ['?room=ABCD', 'friends']]) {
    const p2 = await ctx.newPage();
    await p2.goto(preview + q);
    await p2.waitForFunction(() => window.__game && window.__splashDone, null, { timeout: 30000 });
    assert.equal(!!(await p2.$('#splash')), false, `${q}: no splash`);
    assert.deepEqual(await shown(p2), [want], q);
    assert.equal(!!(await p2.$('#micask:not([hidden])')), false, `${q}: no microphone card over an invitation or a link`);
    await p2.close();
  }
  await ctx.close();
});

// the microphone not refused (a context with only clipboard permissions reads it as refused: «Мікрофон заборонено»)
const MICLAND = { ...LAND, permissions: [...LAND.permissions, 'microphone'] };
test('menu (S3): the first run offers the microphone — «Пізніше» closes it for this visit, «Грати без мікрофона» ticks the box; a calibrated microphone is not asked about; Домовики shows W7\'s cards and opens one met', async () => {
  const ctx = await newContext(browser, MICLAND, { menu: true });
  let { page, errors } = await open(ctx, preview + '?nosplash=1');
  await page.waitForSelector('#micask:not([hidden])');
  await page.click('#asklater');
  assert.equal(!!(await page.$('#micask:not([hidden])')), false);
  assert.equal(await page.isVisible('#mmmic'), true, 'the menu still says «Мікрофон: не налаштовано»');
  assert.equal(await page.textContent('#mmmicline'), 'Мікрофон не налаштовано');
  assert.equal(await page.isVisible('#mmmic button'), true, '«Налаштувати (30 с)»');
  await page.reload(); await page.waitForFunction(() => window.__game);
  assert.equal(!!(await page.$('#micask:not([hidden])')), false, '«Пізніше»: not again on this visit');
  await page.close();
  // a new visit: «Грати без мікрофона»
  ({ page, errors } = await open(await newContext(browser, MICLAND, { menu: true }), preview + '?nosplash=1'));
  await page.waitForSelector('#micask:not([hidden])');
  await page.click('#asknone');
  assert.equal(await page.evaluate(() => window.__game.mic.noMic), true, 'no microphone');
  assert.equal(await page.isVisible('#mmmic'), false);
  assert.deepEqual(errors, []);
  await page.context().close();
  // calibrated before: no card
  const c3 = await newContext(browser, MICLAND, { menu: true });
  await c3.addInitScript(() => { try { localStorage.setItem('nocturne.preview.mic', JSON.stringify({ floor: -60, normal: -30, whisper: -45, shout: -15, band: 1 })); } catch { /* opaque */ } });
  const p3 = (await open(c3, preview + '?nosplash=1')).page;
  await p3.waitForTimeout(500);
  assert.equal(!!(await p3.$('#micask:not([hidden])')), false, 'calibrated: nothing to ask');
  // Б1 (mic v2): not «Мікрофон ✓» from an old calibration while the microphone is off — it opens on «Грати»
  assert.equal(await p3.textContent('#mmmicline'), 'Мікрофон увімкнеться, коли натиснеш «Грати»');
  assert.equal(await p3.evaluate(() => window.__game.mic.state), 'off', 'not opened while the page loads');
  // Домовики (campaign v2, plan §2.5: no wall of «???»): only the lurkers this ladder has — Шафник; «???» until met
  await p3.click('#mmnav [data-go="lurkers"]');
  const cards = () => p3.$$eval('#lurkerlist .lcard', (c) => c.map((x) => `${x.dataset.lurker}:${x.classList.contains('locked') ? 'locked' : 'open'}`));
  assert.deepEqual(await cards(), ['wardrobe:locked']);
  // a closed card says where to meet it (the house and the level; no name)
  const hints = await p3.$$eval('#lurkerlist .lcard', (c) => c.map((x) => `${x.dataset.lurker}: ${x.querySelector('span').textContent}`));
  assert.deepEqual(hints, ['wardrobe: Дача, з рівня 4. Прислухайся до шафи.']);
  await p3.evaluate(async () => { const { meetLurker } = await import('./src/game/story.js'); meetLurker('wardrobe'); });
  await p3.click('section[data-page="lurkers"] [data-back]');
  await p3.click('#mmnav [data-go="lurkers"]');
  assert.ok((await cards()).includes('wardrobe:open'), 'Шафник\'s card is open');
  assert.match(await p3.textContent('#lurkercount'), /1/);
  await c3.close();
});

test('menu (S3): a small phone (667 x 280, landscape) — the main menu fits without scrolling; «Грати» → «Грати» starts the round', async () => {
  const ctx = await newContext(browser, { ...LAND, viewport: { width: 667, height: 280 } }, { menu: true });
  const { page, errors } = await open(ctx, preview + '?nosplash=1');
  if (await page.$('#micask:not([hidden])')) await page.click('#asklater');
  const fit = await page.evaluate(() => { const c = document.querySelector('#overlay .card'); return [c.scrollHeight, c.clientHeight]; });
  assert.ok(fit[0] <= fit[1] + 1, `no scrolling: ${fit}`);
  await page.tap('#mmnav [data-go="play"]');
  await page.waitForFunction(() => !document.getElementById('start').disabled, null, { timeout: 30000 });
  await page.tap('#start');
  await page.waitForFunction(() => window.__game.playing);
  assert.equal(await page.$eval('#overlay', (o) => o.style.display), 'none');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// the owner's decision of 1.12: the difficulty is chosen on the level's card, above «Грати» (it was moved to the settings on 17.11)
test('menu (1.12): «Грати» has the three difficulty buttons right above the big «Грати», on a phone too (667 x 280) without pushing «Грати» off the screen; a press changes the round and the settings\' row follows', async () => {
  const ctx = await newContext(browser, { ...LAND, viewport: { width: 667, height: 280 } }, { menu: true });
  const { page, errors } = await open(ctx, preview + '?nosplash=1&page=play');
  if (await page.$('#micask:not([hidden])')) await page.click('#asklater');
  await page.waitForFunction(() => !document.getElementById('start').disabled, null, { timeout: 30000 });
  const look = () => page.evaluate(() => {
    const r = (el) => el.getBoundingClientRect(), b = [...document.querySelectorAll('#diffpick button')], st = r(document.getElementById('start'));
    return { names: b.map((x) => x.textContent), vis: b.every((x) => r(x).width > 0 && r(x).height >= 30), above: Math.max(...b.map((x) => r(x).bottom)) <= st.top + 1, startIn: st.bottom <= innerHeight + 1,
      on: b.filter((x) => x.classList.contains('on')).map((x) => x.dataset.diff).join(), setOn: [...document.querySelectorAll('#diffpick2 button.on')].map((x) => x.dataset.diff).join(), game: window.__game.difficulty };
  });
  let r = await look();
  assert.equal(r.names.length, 3, r.names.join());
  assert.deepEqual([r.vis, r.above, r.startIn], [true, true, true], JSON.stringify(r));
  assert.equal(r.on, r.game, 'the lit button is the game\'s difficulty');
  await page.tap('#diffpick [data-diff="hard"]');
  r = await look();
  assert.deepEqual([r.game, r.on, r.setOn], ['hard', 'hard', 'hard'], JSON.stringify(r));
  await page.tap('#diffpick [data-diff="easy"]');
  assert.equal((await look()).game, 'easy');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// B02: the pause menu's «Мікрофон…» and «Прогрес: код» open the «Налаштування» page (they lived on it), not the main menu
test('menu: the small pause (T6) — «Вийти в меню» opens the new main menu; the summary’s «Меню» too; no old screens', async () => {
  const ctx = await newContext(browser, LAND, { menu: true });
  const { page, errors } = await open(ctx, preview + '?nosplash=1');
  if (await page.$('#micask:not([hidden])')) await page.click('#asklater');
  const shown = () => page.evaluate(() => [...document.querySelectorAll('#overlay section[data-page]')].filter((s) => !s.hidden).map((s) => s.dataset.page));
  const play = async () => {
    if (!(await shown()).includes('play')) await page.tap('#mmnav [data-go="play"]');
    await page.waitForFunction(() => !document.getElementById('start').disabled, null, { timeout: 30000 });
    await page.tap('#start');
    await page.waitForFunction(() => window.__game.playing);
    await page.waitForTimeout(300);   // campaign v2: a level's new thing comes as a card «Як це?» at the van — a player reads it, «Зрозуміло»
    if (await page.$('#howcard:not([hidden])')) await page.tap('#howok');
    await page.tap('#touch .pause');
    await page.waitForFunction(() => window.__game.paused);
  };
  await play();
  await page.tap('#pausemenu .pm-btn:has-text("Вийти в меню")');
  await page.waitForFunction(() => document.querySelector('#overlay').style.display !== 'none');
  await page.waitForTimeout(100);
  assert.deepEqual(await shown(), ['menu'], 'the new main menu');
  assert.equal(await page.isVisible('#pausemenu'), false, 'not the old pause menu');
  // a round ends: the summary's «Меню» opens the new main menu, not the pause menu
  await play();
  await page.tap('#pausemenu .pm-btn:has-text("Продовжити")');
  await page.evaluate(() => { const g = window.__game; g.round.finish('left'); g.sim(0.5); });
  await page.waitForFunction(() => window.__game.summary && window.__game.summary.isOpen, null, { timeout: 20000 });
  await page.tap('#summary .sm-btn:has-text("Меню")');
  await page.waitForTimeout(150);
  assert.equal(await page.isVisible('#pausemenu'), false, 'not the old pause menu');
  assert.deepEqual(await shown(), ['menu']);
  assert.deepEqual(errors, []);
  await ctx.close();
});
