// The trial night «Домовики» (?demo=domovyk; src/systems/domovykDemo.js): the rhythm and the sleep (plain rules, run here in
// node), the recordings and their licences, a whole night, the drawing with real touches, and that the normal game stays as
// it is. The page steps the game itself (g.sim), so nothing here waits on the machine's speed.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { newContext, ROOT } from './harness.mjs';
import { browser, open, test, base, LAND, tp, frames, MIC_CAL } from './runner.mjs';

const load = (f) => import(pathToFileURL(join(ROOT, f)));
const { Catch, offBeat, carriedRadius, starsOf } = await load('src/game/domovyk.js');
const { Doze } = await load('src/game/doze.js');
const { domovyk: D } = await load('src/config/domovyk.js');
const demo = base + '?demo=domovyk';

// the trial opened, its recordings in, «Грати» tapped
async function play(ctxOpts = {}, more = {}) {
  const ctx = await newContext(browser, ctxOpts, more);
  const { page, errors } = await open(ctx, demo);
  await page.waitForFunction(() => window.__domovyk && window.__domovyk.local.ready && !document.getElementById('dmplay').disabled, null, { timeout: 60000 });
  await page.click('#dmplay');
  await page.evaluate(() => {
    const g = window.__game, X = window.__domovyk, L = X.local, dt = 1 / 60;
    window.H = {
      g, X, L, item: (id) => L.items.find((i) => i.id === id),
      run(s, each) { for (let t = 0; t < s; t += dt) { g.sim(dt, dt); if (each) each(); } },
      // stands before it and presses on its beats, `lag` s late every time
      take(id, lag = 0.06) {
        const it = H.item(id), l = it.L; g.player.teleport(l.stand[0], l.stand[1], Math.atan2(-(l.x - l.stand[0]), -(l.z - l.stand[1])));
        for (let k = 0; k < 12 && it.state === 'home'; k++) { const at = l.at + (Math.floor((L.t - l.at) / l.period) + 1) * l.period + lag; while (L.t < at) g.sim(dt, dt); X.press(it); }
        return it.state;
      },
      van() { g.player.teleport(7.3, 9.7, Math.PI); H.run(1.2); },
      log: (what) => L.log.filter((e) => e.what === what),
    };
  });
  return { ctx, page, errors };
}

test('domovyk: catching — a steady hand catches however late its headphones are (0–250 ms), mashing does not, a miss takes one hit, never all', () => {
  for (const [id, L] of Object.entries(D.list)) {
    for (const lag of [-0.05, 0, 0.1, 0.2, 0.25]) {
      const c = new Catch(D.catch, L); let r;
      for (let i = 0; i < L.hits; i++) r = c.press(10 * L.period + L.at + i * L.period + lag + (i % 2 ? 0.06 : -0.06));
      assert.equal(r, 'caught', `${id}, ${lag * 1000} ms late, ±60 ms by hand`);
    }
    // four quick taps a second, whatever the sound does: not caught in 6 s
    const m = new Catch(D.catch, L); const got = [];
    for (let t = 0; t < 6; t += 0.19) got.push(m.press(30 + t));
    assert.ok(!got.includes('caught'), `${id}: mashing (${got.join()})`);
  }
  // a slow hand that misses again and again: he gets patient, and forgets it at the first hit
  const w = new Catch(D.catch, D.list.ward), lateBy = (s) => w.press(18 + 1.8 * n++ + 0.6 + s); let n = 0;
  assert.deepEqual([lateBy(0.6), lateBy(0.6), lateBy(0.6)], ['miss', 'miss', 'miss']); assert.ok(w.ease > 1);
  while (lateBy(0.6) === 'miss') assert.ok(n < 8, 'late by 0.6 s: caught in the end'); assert.equal(w.ease, 1);
  const L = D.list.clock, c = new Catch(D.catch, L);
  assert.deepEqual([c.press(6), c.press(6.6), c.press(7.2)], ['hit', 'hit', 'hit']);
  assert.equal(c.press(7.5), 'miss'); assert.equal(c.hits, 2, 'one hit back');
  assert.deepEqual([c.press(8.4), c.press(9)], ['hit', 'caught']);
  const d = new Catch(D.catch, L); d.press(6); assert.equal(d.update(7), false); assert.equal(d.update(6 + D.catch.idle + 0.1), true); assert.equal(d.hits, 0, 'left alone it forgets');
  assert.ok(Math.abs(offBeat(5.9, 0.6, 0) + 0.1) < 1e-9 && Math.abs(offBeat(6.1, 0.6, 0) - 0.1) < 1e-9);
});

test('domovyk: Petrovych\'s sleep — he snores, hears less while he does, wakes at a full measure, comes back, nods off and sleeps again; the stars count each for itself', () => {
  const d = new Doze(D.doze); assert.ok(d.asleep && d.blind && d.snoring);
  const once = (breath) => { const q = new Doze(D.doze); q.breath = breath; q.hear('domovyk', 1); return q.wake; };
  const rest = D.doze.snore.in + D.doze.snore.hold + D.doze.snore.out + 0.5;
  assert.ok(once(0.5) < once(rest) * 0.6, 'the snore covers a noise');
  d.breath = rest; let n = 0; while (!d.hear('domovyk', 1, { x: 1, z: 2 })) assert.ok(++n < 10);
  assert.ok(n >= 2, 'never at the first sound'); assert.deepEqual([d.state, d.wakes, d.why], ['waking', 1, { x: 1, z: 2 }]);
  const run = (s, seated) => { const out = []; for (let t = 0; t < s; t += 0.05) { const r = d.update(0.05, seated); if (r) out.push(r); } return out; };
  assert.deepEqual(run(D.doze.waking + 0.1, true), ['up', 'drowsy']); assert.ok(d.blind);
  assert.deepEqual(run(D.doze.drowsy + 0.1, true), ['asleep']); assert.equal(d.wake, 0);
  d.breath = rest; d.hear('domovyk', 1); assert.ok(d.wake > 0 && d.wake < once(rest) * 0.7, 'woken once, he sleeps deeper');
  d.disturb(0.5); run(60, true); assert.equal(d.wake, 0, 'quiet: he calms down');
  const r1 = carriedRadius(3, 1, false, D.carry), r3 = carriedRadius(3, 3, false, D.carry);
  assert.ok(r1 === 3 && r3 > r1 * 1.5 && carriedRadius(3, 3, true, D.carry) < r3 / 2, 'three are louder than one, the hat makes them quieter');
  assert.deepEqual(starsOf({ inVan: 3, wakes: 0, drawn: true }), [true, true, true]);
  assert.deepEqual(starsOf({ inVan: 3, wakes: 2, drawn: true }), [true, false, true], 'woken, but drawn on: two stars');
  assert.deepEqual(starsOf({ inVan: 3, wakes: 0, drawn: false }), [true, true, false]);
});

test('domovyk: the recordings — audio/domovyk/ holds exactly what the trial plays, each with its row in the licence table (CC0, the page it comes from)', async () => {
  const dir = join(ROOT, 'audio/domovyk'), have = readdirSync(dir).filter((f) => f.endsWith('.mp3')).sort(), lic = readFileSync(join(dir, 'LICENSES.md'), 'utf8');
  execFileSync('node', [join(ROOT, 'tools/make-domovyk-audio.mjs'), '--check'], { stdio: 'pipe' });
  for (const f of have) {
    const row = lic.split('\n').find((l) => l.startsWith(`| ${f} |`));
    assert.ok(row, f); assert.match(row, /\| Creative Commons 0 \(https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/\) \| 20\d\d-\d\d-\d\d \|/); assert.match(row, /https:\/\/freesound\.org\/people\/[^/]+\/sounds\/\d+\//);
  }
  const { ctx, page, errors } = await play();
  const s = await page.evaluate(async () => { const B = await import('./src/audio/domovykBand.js'); H.run(8); return { files: B.fileList(), state: B.bandState }; });
  assert.deepEqual([...s.files].sort(), have); assert.deepEqual([s.state.loaded, s.state.failed], [have.length, []]);
  for (const k of ['tick', 'tock', 'drip', 'creak', 'snoreIn', 'snoreOut']) assert.ok(s.state.played[k] > 0, `${k} is heard`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('domovyk: a whole night — three caught in their rhythm, carried, in the van; he sleeps; drawn on; «Миші. Точно миші.»; three stars; «Ще раз» starts clean', async () => {
  const { ctx, page, errors } = await play();
  const r = await page.evaluate(() => {
    const { g, X, L } = H, out = {};
    out.loot = g.loot.items.filter((i) => !i.gone).length; out.lurker = X.G.lurkers.every((l) => !l.creature.visible); out.mic = g.mic.state;
    out.sit = [X.G.patrol.sitting, L.doze.state];
    out.first = H.take('drop'); H.run(0.6); out.noises = X.G.noise.log.filter((e) => e.kind === 'domovyk').length; H.run(3);
    const heard = X.G.noise.log.filter((e) => e.kind === 'domovyk'); out.heard = [heard.length > out.noises, heard.at(-1).radius];
    g.touch || 0; X.G.keys.pressed.add('KeyX'); H.run(2.6); out.covered = [L.covered, X.G.noise.log.filter((e) => e.kind === 'domovyk').at(-1).radius, L.items.find((i) => i.id === 'drop').hat.visible];
    const walk = () => { X.G.keys.down.add('KeyW'); g.player.teleport(3, 6, 0); g.sim(0.02); const z0 = g.player.head.z; H.run(1); X.G.keys.down.delete('KeyW'); return Math.abs(g.player.head.z - z0); };
    out.slow = walk(); L.covered = false; out.fast = walk(); L.covered = true;
    H.van(); out.van = X.inVan();
    out.ward = H.take('ward'); H.van();
    L.doze.reset(); out.clock = H.take('clock'); H.van(); out.van3 = X.inVan();
    g.player.teleport(0.6, -11.6, Math.PI / 2); L.doze.reset(); H.run(0.1); out.act = L.act && L.act.kind; X.G.keys.pressed.add('KeyE'); H.run(0.6); out.mode = L.mode;
    L.draw.twitchIn = 99; L.paint.down('#17202e', [0.3, 0.5]); for (let i = 1; i <= 20; i++) L.paint.move([0.3 + i * 0.02, 0.5]); L.paint.up(); H.run(0.1); X.stopDraw(); H.run(0.6);
    out.drawn = [L.drawn, L.doze.state, L.paint.strokes.length];
    H.van(); out.go = L.act && L.act.kind; X.G.keys.pressed.add('KeyE'); H.run(3.2); out.says = document.querySelector('#dmhud .says') && L.fin.key; H.run(4);
    out.end = [L.fin.card, X.stars(), L.paint.strokes.length, L.paint.mesh.parent === X.G.patrol.fig.bones.head];
    return out;
  });
  assert.deepEqual([r.loot, r.lurker, r.mic === 'on', r.sit], [0, true, false, [true, 'asleep']], 'nothing to steal, no lurker, no microphone, he sleeps');
  assert.equal(r.first, 'held'); assert.ok(r.heard[0], 'in the arms it goes on sounding'); assert.equal(r.heard[1], D.list.drop.loud);
  assert.deepEqual([r.covered[0], +r.covered[1].toFixed(3), r.covered[2]], [true, +(D.list.drop.loud * D.carry.cover).toFixed(3), true]);
  assert.ok(r.slow > 0.4 && Math.abs(r.slow / r.fast - D.carry.coverMove) < 0.12, `under the hat at half the pace (${r.slow} m in 1 s, ${r.fast} without it)`);
  assert.deepEqual([r.van, r.ward, r.clock, r.van3, r.act, r.mode], [1, 'held', 'held', 3, 'draw', 'draw']);
  assert.deepEqual(r.drawn, [true, 'asleep', 1]); assert.equal(r.go, 'go'); assert.equal(r.says, 'petrovych.givesUp.1');
  assert.deepEqual(r.end, [true, [true, true, true], 1, true], 'the drawing is on his face to the end');
  await frames(page, 3).catch(() => {});
  await page.waitForFunction(() => !document.getElementById('dmend').hidden);
  assert.match(await page.textContent('#dmhud .says'), /Миші\. Точно миші\./);
  assert.equal(await page.locator('#dmend .st.y').count(), 3);
  await page.click('#dmend button');
  const a = await page.evaluate(() => { H.run(0.2); return [H.L.items.map((i) => i.state), H.L.drawn, H.L.paint.strokes.length, H.X.stars(), H.L.mode, H.X.G.playingDesktop, document.getElementById('dmend').hidden]; });
  // the pause's button and the R key: the night anew, never a jump to the van with the three in the arms
  const h = await page.evaluate(() => { H.take('drop'); H.X.G.keys.pressed.add('KeyR'); H.run(0.3); const p = H.g.player.head; return [H.L.items.map((i) => i.state).join(), p.z < 4, H.X.G.wrist.mesh.visible]; });
  assert.deepEqual(h, ['home,home,home', true, false]);
  assert.deepEqual(a, [['home', 'home', 'home'], false, 0, [false, false, false], 'play', true, true]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('domovyk: woken — he comes to look, catches, the one in the arms runs home, the night goes on; back in the chair he sleeps again; no alarm', async () => {
  const { ctx, page, errors } = await play();
  const r = await page.evaluate(() => {
    const { g, X, L } = H, p = X.G.patrol, out = {};
    H.take('clock'); g.player.teleport(0.4, -12.2, 1.2);
    let t = 0; while (L.doze.state !== 'waking' && t < 40) { H.run(0.1); t += 0.1; } out.woke = [L.doze.wakes, +t.toFixed(1)];
    t = 0; while (!H.log('caught').length && t < 30) { H.run(0.1); t += 0.1; } out.caught = [H.log('caught').length, H.log('caught')[0] && H.log('caught')[0].lost];
    out.after = [L.items.map((i) => i.state), g.player.head.z > 0.5, X.G.caughtT, X.G.round.phase, X.G.alert.full, X.stars()[1]];
    t = 0; while (!L.doze.asleep && t < 90) { H.run(0.25); t += 0.25; } out.again = [L.doze.state, p.sitting, H.log('caught').length];
    out.next = H.take('drop'); return out;
  });
  assert.equal(r.woke[0], 1); assert.ok(r.woke[1] > 1.5, `not at once (${r.woke[1]} s)`);
  assert.deepEqual(r.caught, [1, ['clock']]); assert.deepEqual(r.after, [['home', 'home', 'home'], true, -1, 'heist', false, false]);
  assert.deepEqual(r.again, ['asleep', true, 1], 'standing on the porch the player is not caught again: he goes back to the chair'); assert.equal(r.next, 'held');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('domovyk: a phone — one button and no question about the microphone; «Лови», «Прикрити»; the finger draws, a second one is ignored, the page neither scrolls nor zooms; no sound: the waves and the arrows are there', async () => {
  const { ctx, page, errors } = await play(LAND);
  const cdp = await ctx.newCDPSession(page);
  const s = await page.evaluate(() => {
    const vis = (q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; };
    H.run(3); return { mic: vis('#micask'), breath: vis('#touch .breath'), hud: vis('#hud'), ways: document.querySelectorAll('#dmhud .ways .w:not([hidden])').length, waves: H.X.G.noise.ripples.length };
  });
  assert.deepEqual([s.mic, s.breath, s.hud, s.ways], [false, false, false, 3]); assert.ok(s.waves > 0);
  // «Лови» with a finger
  await page.evaluate(() => { const l = H.item('drop').L; H.g.player.teleport(l.stand[0], l.stand[1], Math.PI / 2); });
  await page.waitForSelector('#touch .dmact:not([hidden])');
  const centre = async (q) => { const b = await page.locator(q).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const tap = async (p) => { await tp(cdp, 'touchStart', [p]); await tp(cdp, 'touchEnd', []); await frames(page, 2); };
  await tap(await centre('#touch .dmact'));
  assert.ok(await page.evaluate(() => H.log('hit').length + H.log('miss').length) === 1, 'a tap is a press');
  assert.equal(await page.evaluate(() => H.take('drop')), 'held'); await frames(page, 3);
  await tap(await centre('#touch .dmcover')); assert.equal(await page.evaluate(() => H.L.covered), true);
  await page.evaluate(() => H.van());
  // drawing
  await page.evaluate(() => { H.L.doze.reset(); H.g.player.teleport(0.6, -11.6, Math.PI / 2); }); await frames(page, 3);
  assert.equal(await page.textContent('#touch .dmact span'), 'Малюй'); await tap(await centre('#touch .dmact'));
  await page.evaluate(() => { H.run(0.6); H.L.draw.twitchIn = 99; }); await frames(page, 2);
  const { width: w, height: h } = page.viewportSize();
  await tp(cdp, 'touchStart', [{ x: w * 0.42, y: h * 0.45 }]);
  for (let i = 1; i <= 8; i++) await tp(cdp, 'touchMove', [{ x: w * (0.42 + i * 0.02), y: h * 0.45 }]);
  await tp(cdp, 'touchStart', [{ x: w * 0.58, y: h * 0.45 }, { x: w * 0.3, y: h * 0.7, id: 1 }]);
  await tp(cdp, 'touchMove', [{ x: w * 0.6, y: h * 0.5 }, { x: w * 0.2, y: h * 0.2, id: 1 }]);
  await tp(cdp, 'touchEnd', []);
  const d = await page.evaluate(() => ({ n: H.L.paint.strokes.length, len: H.L.paint.length, scroll: [scrollX, scrollY, document.documentElement.scrollTop], zoom: visualViewport.scale, own: H.L.paint.g.getImageData(0, 0, 768, 768).data.some((v, i) => i % 4 === 3 && v > 200) }));
  assert.ok(d.len > 0.1 && d.own, `drawn: ${d.len} m`); assert.ok(d.n <= 2, `one finger, one line (${d.n})`); assert.deepEqual([d.scroll, d.zoom], [[0, 0, 0], 1]);
  await tap(await centre('#dmdraw .undo')); assert.equal(await page.evaluate(() => H.L.paint.strokes.length), 0);
  // his nose: a finger on the face then tickles him
  const k = await page.evaluate(() => { const L = H.L; L.doze.reset(); L.draw.twitchIn = 0; H.run(D0().warn * 0.5); const quiet = L.doze.wake; L.draw.finger = true; H.run(D0().warn + 0.2); return [quiet, L.doze.wake]; function D0() { return H.X.D.draw.twitch; } });
  assert.ok(k[0] === 0 && k[1] > 0.3, `${k}`);
  await tap(await centre('#dmdraw .done')); assert.equal(await page.evaluate(() => H.L.mode), 'play');
  assert.deepEqual(errors, []);
  await ctx.close();
});

const SAVED = {
  'nocturne.wallet2': JSON.stringify({ cash: 1234, earned: 2000, spent: 766, owned: [], paid: {}, log: [], stock: {}, best: {} }),
  'nocturne.stars2': JSON.stringify({ rehearsal: [1, 1, 0] }), 'nocturne.difficulty': '"hard"', 'nocturne.contract': '"rehearsal"', 'nocturne.lookSpeed': '"fast"',
  'nocturne.mic': JSON.stringify(MIC_CAL), 'nocturne.lang': '"uk"', 'nocturne.somethingOfTomorrow': '"kept"',
};
const mine = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('nocturne.')).sort().map((k) => [k, localStorage.getItem(k)])));

test('domovyk: the normal game stays as it is — its saves, stars, money and settings are not touched by the trial, and it loads and runs nothing of the trial', async () => {
  const ctx = await newContext(browser, {}, { menu: true });
  await ctx.addInitScript((S) => { if (!localStorage.getItem('seeded')) { for (const [k, v] of Object.entries(S)) localStorage.setItem(k, v); localStorage.setItem('seeded', '1'); } }, SAVED);
  const { page, errors } = await open(ctx, demo);
  const sorted = Object.fromEntries(Object.entries(SAVED).sort(([a], [b]) => (a < b ? -1 : 1)));
  await page.waitForFunction(() => !document.getElementById('dmplay').disabled, null, { timeout: 60000 });
  await page.click('#dmplay');
  const own = await page.evaluate(async () => {
    const g = window.__game, X = window.__domovyk, set = await import('./src/settings.js'), out = [set.loadSetting('lookSpeed', 'normal'), set.loadSetting('stars2', null), set.loadSetting('difficulty', null)];
    for (const i of X.local.items) i.state = 'van';
    g.sim(0.1); X.startFinale(); for (let i = 0; i < 80; i++) g.sim(0.1);
    set.saveSetting('lookSpeed', 'slow'); X.again(); g.sim(0.1); return out;
  });
  assert.deepEqual(own, ['fast', null, 'medium'], 'how the device is set up is read, the progress is not');
  assert.deepEqual(await mine(page), sorted, 'a night played to its end: the normal game\'s storage is the same');
  assert.deepEqual(errors, []);
  await page.close();
  const { page: p2, errors: e2 } = await open(ctx, base);
  const n = await p2.evaluate(async () => {
    const { SYSTEMS } = await import('./src/systems/index.js'), { MAPS } = await import('./src/world/maps.js');
    return {
      demo: !!window.__domovyk, dom: document.querySelectorAll('[id^=dm]').length, cls: document.body.classList.contains('demo'), ids: SYSTEMS.map((s) => s.id), maps: Object.keys(MAPS),
      files: performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /domovykDemo|domovykUi|domovykBand|domovykProps|domovyky|facePaint|audio\/domovyk|game\/(domovyk|doze)/.test(u)),
      contracts: window.__game.CFG.contracts.map((c) => c.id), points: 'domovyk' in window.__game.CFG.alert.points, diff: window.__game.difficulty, cash: JSON.parse(localStorage.getItem('nocturne.wallet2')).cash, items: window.__game.loot.items.length,
    };
  });
  assert.deepEqual([n.demo, n.dom, n.cls, n.points, n.files], [false, 0, false, false, []]);
  assert.ok(!n.ids.includes('domovykDemo') && ['net', 'board', 'campaign', 'levelStars', 'economy', 'tutorial', 'micAuto'].every((id) => n.ids.includes(id)), n.ids.join());
  assert.ok(n.maps.includes('mansion') && !n.contracts.includes('domovyk') && n.items > 3); assert.deepEqual([n.diff, n.cash], ['hard', 1234]);
  assert.deepEqual(e2, []);
  await ctx.close();
});
