// ONE settings screen (claude/settings-breath): the same page in the menu and in the pause, two columns of equal rows, no scrolling on a
// landscape phone; every row acts at once (also the crickets' switch, in the pause); the microphone is one row that leads to its own page.
import assert from 'node:assert/strict';
import { newContext } from './harness.mjs';
import { browser, open, test, base, LAND, preview, playPhone, fingerPressEl, pm, frames } from './runner.mjs';

const VP = { ...LAND, viewport: { width: 667, height: 375 }, screen: { width: 667, height: 375 } };
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('#setsheet .set-row')].filter((r) => r.getBoundingClientRect().width > 0).map((r) => { const b = r.getBoundingClientRect(); return { t: r.firstElementChild.textContent.trim().replace(/\s+/g, ' '), x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; }));

test('settings in the menu (phone, 667x375): 12 rows of one height in two columns (PR 2: «Мова голосу» is a button in the header; the music: one row with the street sounds’ switch), all inside the screen, nothing scrolls', async () => {
  const ctx = await newContext(browser, VP);
  const { page, errors } = await open(ctx, base + '?page=settings');
  await page.waitForFunction(() => !document.querySelector('#overlay section[data-page="settings"]').hidden, null, { timeout: 10000 });
  await frames(page, 2);
  const R = await rows(page);
  assert.equal(R.length, 12, `12 rows: ${R.map((r) => r.t)}`);
  assert.deepEqual([...new Set(R.map((r) => r.h))], [44], `all rows one height: ${JSON.stringify(R.map((r) => [r.t, r.h]))}`);
  assert.equal(new Set(R.map((r) => r.x)).size, 2, `two columns: ${JSON.stringify(R.map((r) => [r.t, r.x, r.y, r.w]))}`);
  assert.ok(R.every((r) => r.r <= 667 && r.b <= 375 && r.x >= 0 && r.y >= 0), `inside the screen: ${JSON.stringify(R.filter((r) => r.r > 667 || r.b > 375))}`);
  const sc = await page.evaluate(() => { const c = document.querySelector('#overlay .card'); return { sh: c.scrollHeight, ch: c.clientHeight, doc: document.documentElement.scrollHeight }; });
  assert.ok(sc.sh <= sc.ch + 1, `the card does not scroll (${sc.sh} > ${sc.ch})`);
  const labels = R.map((r) => r.t).join('|');
  for (const w of ['Музика', 'Швидкість огляду', 'Затамувати подих', 'Огляд нахилом', 'Підказки на екрані', 'Вібрація', 'Яскравість', 'Якість', 'Плавність', 'ікрофон', 'Навчання']) assert.ok(labels.includes(w), `a row «${w}»`);
  // the segmented controls fit their rows (no row is taller than 44, no label cut by the control)
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#setsheet .set-row')].filter((r) => r.getBoundingClientRect().width > 0).every((r) => r.scrollWidth <= r.clientWidth + 1)), true, 'nothing overflows a row');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('settings on a PC: the PC rows (vignette, snap, the headset run) and the shared ones, rows of one height', async () => {
  const ctx = await newContext(browser);
  const { page, errors } = await open(ctx, base + '?page=settings');
  await page.waitForFunction(() => !document.querySelector('#overlay section[data-page="settings"]').hidden, null, { timeout: 10000 });
  const R = await rows(page), labels = R.map((r) => r.t).join('|');
  assert.ok(R.length >= 7 && R.length <= 9, `PC rows: ${R.map((r) => r.t)}`);
  assert.deepEqual([...new Set(R.map((r) => r.h))], [44], JSON.stringify(R.map((r) => [r.t, r.h])));
  assert.ok(labels.includes('Музика') && /[Мм]ікрофон/.test(labels), labels);
  assert.equal(await page.textContent('#streetbtn'), 'Вулиця: увімк', 'the street sounds\' switch is in the music\'s row');
  assert.ok(!labels.includes('Огляд нахилом') && !labels.includes('Вібрація'), 'the phone rows are not there');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the pause opens the SAME settings page over the game: the same rows, «Продовжити» only there, «←» back to the pause, «Продовжити» resumes; every row acts at once (the crickets\' switch included)', async () => {
  const { ctx, page, errors, cdp } = await playPhone(VP);
  await page.evaluate(() => document.body.classList.remove('pages-all'));   // the tests show every menu page at once; a player sees one
  await page.evaluate(() => { const g = window.__game; g.player.teleport(0, 2, 0); g.sim(0.3); for (const p of g.guards) p.update = () => null; });
  const menuRows = await (async () => {   // the menu's page, read in another page of the same size
    const c2 = await newContext(browser, VP); const o = await open(c2, base + '?page=settings');
    await o.page.waitForFunction(() => !document.querySelector('#overlay section[data-page="settings"]').hidden); const R = await rows(o.page); await c2.close(); return R;
  })();
  await fingerPressEl(page, cdp, '#touch .pause');
  await page.waitForFunction(() => window.__game.paused);
  await fingerPressEl(page, cdp, pm('Налаштування'));
  await page.waitForFunction(() => document.body.classList.contains('set-over-pause') && !document.querySelector('#overlay section[data-page="settings"]').hidden, null, { timeout: 8000 });
  await page.waitForTimeout(400);   // the game is paused: no frames to count
  const pauseRows = await rows(page);
  assert.deepEqual(pauseRows.map((r) => [r.t, r.x, r.y, r.w, r.h]), menuRows.map((r) => [r.t, r.x, r.y, r.w, r.h]), 'the same rows in the same places as in the menu: ' + JSON.stringify(pauseRows.map((r, i) => [r.t, r.x, r.y, r.w]).filter((r, i) => JSON.stringify(r) !== JSON.stringify([menuRows[i].t, menuRows[i].x, menuRows[i].y, menuRows[i].w]))));
  assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('setresume')).display !== 'none'), true, '«Продовжити» is in the pause\'s header');
  assert.equal(menuRows.length, 12);
  // every row acts at once: the look speed, the crickets
  const r = await page.evaluate(async () => {
    const g = window.__game, { G } = await import('./src/systems/state.js'), out = {};
    const set = (id, v) => { const s = document.getElementById(id); s.value = v; s.dispatchEvent(new Event('change')); };
    set('lookspeed', 'fast'); out.look = g.touch.lookSpeed;
    set('lookspeed', 'slow'); out.lookSlow = g.touch.lookSpeed;
    set('streetsounds', 'on'); const A = await import('./src/audio/audio.js'); A.unlockAudio(); await new Promise((x) => setTimeout(x, 200));
    G.placeAmbience.update(0.1, 'yard', true); out.levelOn = G.placeAmbience.level.crickets;
    set('streetsounds', 'off'); out.off = [G.streetSounds, G.placeAmbience.level.crickets];
    out.paused = g.paused;
    return out;
  });
  assert.ok(r.look > r.lookSlow, `the look speed changed at once (${r.look} vs ${r.lookSlow})`);
  assert.ok(r.levelOn > 0, 'the crickets were asked for'); assert.deepEqual(r.off, [false, 0], 'off: silent at once, in the pause');
  assert.equal(r.paused, true, 'and the game is still paused: nothing started');
  // the microphone: one row, its own page, back
  await page.evaluate(() => document.getElementById('microwgo').click());
  await page.waitForFunction(() => !document.querySelector('#overlay section[data-page="mic"]').hidden);
  assert.equal(await page.evaluate(() => document.getElementById('micbox').getBoundingClientRect().width > 0), true, 'the calibration page');
  await page.evaluate(() => document.querySelector('#overlay section[data-page="mic"] [data-back]').click());
  await page.waitForFunction(() => !document.querySelector('#overlay section[data-page="settings"]').hidden && document.body.classList.contains('set-over-pause'));
  // «←» closes it: the pause is underneath; then again and «Продовжити»
  await page.evaluate(() => document.querySelector('#overlay section[data-page="settings"] [data-back]').click());
  await page.waitForFunction(() => !document.body.classList.contains('set-over-pause') && getComputedStyle(document.getElementById('overlay')).display === 'none');
  assert.equal(await page.evaluate(() => window.__game.paused), true, 'back in the pause');
  await fingerPressEl(page, cdp, pm('Налаштування'));
  await page.waitForFunction(() => document.body.classList.contains('set-over-pause'));
  await fingerPressEl(page, cdp, '#setresume');
  await page.waitForFunction(() => !window.__game.paused && !document.body.classList.contains('set-over-pause'), null, { timeout: 8000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('the microphone row says its state, quality and frame rate moved from «Для тестерів» to the settings', async () => {
  const ctx = await newContext(browser, VP);
  const { page, errors } = await open(ctx, base + '?page=settings');
  await page.waitForFunction(() => !document.querySelector('#overlay section[data-page="settings"]').hidden);
  assert.match(await page.evaluate(() => document.getElementById('microwtext').textContent), /[Мм]ікрофон/);
  assert.deepEqual(await page.evaluate(() => ['quality', 'fpscap'].map((id) => !!document.getElementById(id).closest('#setsheet'))), [true, true]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// the owner's decision of 1.12: the difficulty is chosen on «Грати»; the settings keep the row — the same choice
test('settings (1.12): the «Складність» row is still there, three buttons; a press there lights the same button on «Грати» (one choice, two places)', async () => {
  const ctx = await newContext(browser, VP, { menu: true });
  // (as a player sees the game: the campaign, not the tests' classic one)
  const { page, errors } = await open(ctx, preview + '?nosplash=1&page=settings');
  await page.waitForFunction(() => !document.querySelector('#overlay section[data-page="settings"]').hidden && window.__game, null, { timeout: 15000 });
  await page.waitForSelector('#diffpick2 button', { state: 'attached', timeout: 30000 });   // built with the world
  await frames(page, 2);
  const row = await page.evaluate(() => { const b = document.getElementById('diffbox'); return { shown: !b.hidden && b.getBoundingClientRect().width > 0, n: b.querySelectorAll('button').length, label: b.firstElementChild.textContent }; });
  assert.deepEqual(row, { shown: true, n: 3, label: 'Складність' });
  await page.evaluate(() => document.querySelector('#diffpick2 [data-diff="hard"]').click());
  const r = await page.evaluate(() => ({ g: window.__game.difficulty, play: document.querySelector('#diffpick button.on').dataset.diff, set: document.querySelector('#diffpick2 button.on').dataset.diff }));
  assert.deepEqual(r, { g: 'hard', play: 'hard', set: 'hard' });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('settings (owner 18.12): the music row with its note under it (its longest status, English too) keeps its height, fits its row and is not cut, under the buttons (phone 667x375)', async () => {
  for (const lang of ['uk', 'en']) {
    const ctx = await newContext(browser, VP);
    const { page, errors } = await open(ctx, base + `?page=settings&lang=${lang}`);
    await page.waitForFunction(() => !document.querySelector('#overlay section[data-page="settings"]').hidden, null, { timeout: 10000 });
    await frames(page, 2);
    const r = await page.evaluate(async () => {
      const { S } = await import('./src/i18n/index.js');
      const w = document.getElementById('musicwhy'); w.textContent = Object.values(S.music.status).sort((a, b) => b.length - a.length)[0]; document.getElementById('soundrow').classList.add('why');
      await new Promise((x) => requestAnimationFrame(() => requestAnimationFrame(x)));
      const row = document.getElementById('soundrow'), b = row.getBoundingClientRect(), wb = w.getBoundingClientRect(), dn = document.getElementById('musicdn').getBoundingClientRect();
      return { wbH: Math.round(wb.height), wbW: Math.round(wb.width), lab: Math.round(w.parentElement.getBoundingClientRect().height), ctl: Math.round(document.querySelector('#soundrow .set-ctl').getBoundingClientRect().width), h: Math.round(b.height), over: row.scrollWidth > row.clientWidth + 1, inside: wb.bottom <= b.bottom + 0.5 && wb.top >= b.top - 0.5, clear: wb.top >= dn.bottom - 0.5, whole: w.scrollWidth <= w.clientWidth + 1, text: w.textContent };
    });
    assert.equal(r.h, 44, `${lang}: one row height (${JSON.stringify(r)})`);
    assert.ok(!r.over && r.inside && r.clear && r.whole, `${lang}: the note fits, whole, under the buttons (${JSON.stringify(r)})`);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
