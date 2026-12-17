// The recorded sounds (plan 2026-12-10-real-sounds, PR 1): src/audio/sfxList.js, audio/sfx/, audio/samples.js.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { newContext, ROOT } from './harness.mjs';
import { installBusMeter } from './busMeter.mjs';
import { browser, open, test, base, VERSION } from './runner.mjs';

const { SFX, SFX_DIR } = await import(pathToFileURL(join(ROOT, 'src/audio/sfxList.js')));
const listed = Object.values(SFX).flatMap((s) => s.files);
const BUDGET = 2.5 * 1024 * 1024;   // all the game's sound files together (plan §5: the hard limit)

test('sounds: every file the list names exists, nothing else is in audio/sfx/, each has its row in audio/LICENSES.md (CC0 only) and is in the service worker\'s list; all together under 2.5 MB', async () => {
  const dir = join(ROOT, SFX_DIR), have = readdirSync(dir).filter((f) => !f.startsWith('.'));
  assert.deepEqual([...have].sort(), [...listed].sort(), 'audio/sfx/ holds exactly the files src/audio/sfxList.js names');
  const total = have.reduce((s, f) => s + statSync(join(dir, f)).size, 0);
  assert.ok(total <= BUDGET, `${(total / 1024).toFixed(0)} KB of sounds (limit ${BUDGET / 1024} KB)`);
  const lic = readFileSync(join(ROOT, 'audio/LICENSES.md'), 'utf8');
  for (const f of listed) {
    const row = lic.split('\n').find((l) => l.startsWith(`| ${f} |`));
    assert.ok(row, `${f}: a row in audio/LICENSES.md`);
    assert.match(row, /\| Creative Commons 0 \(https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/\) \||\| own recording \|/, `${f}: CC0 or our own recording`);
    assert.match(row, /https:\/\/freesound\.org\/people\/[^/]+\/sounds\/\d+\/|own recording/, `${f}: the page it comes from`);
  }
  // the licence table is the one tools/make-audio.mjs writes from its list (cuts, sources, hashes), file sizes included
  execFileSync('node', [join(ROOT, 'tools/make-audio.mjs'), '--check'], { stdio: 'pipe' });
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  for (const f of listed) assert.ok(sw.includes(`"./${SFX_DIR}${f}?v=${VERSION}"`), `sw.js keeps ${f} for offline play (versioned)`);
});

test('sounds: loaded at boot, nothing played before a tap, every file decodes; the five recordings stand where the synthesised sounds stood on the bus (+-1.5 dB), the grab 6 dB over the old beep; never the same variant twice in a row', async () => {
  const ctx = await newContext(browser);
  await ctx.addInitScript(installBusMeter);
  const { page, errors } = await open(ctx, base + '?map=dacha');
  await page.waitForFunction(() => document.querySelector('#start').dataset.ready === '1', null, { timeout: 60000 });
  const r = await page.evaluate(async () => {
    const A = await import('./src/audio/audio.js'), D = await import('./src/audio/distractSfx.js'), Sm = await import('./src/audio/samples.js');
    const c0 = A.existingAudioContext(), out = { before: { ctx: c0 ? c0.state : 'none', played: Sm.sampleState.played, state: Sm.sampleState.state, loaded: Sm.sampleState.loaded, files: Sm.sampleState.files, failed: Sm.sampleState.failed.slice() } };
    A.unlockAudio(); await new Promise((x) => setTimeout(x, 300));
    const lvl = async (fn, ms) => { const a = []; for (let i = 0; i < 4; i++) { a.push((await window.__busMeter.measure(fn, ms)).peak); await new Promise((x) => setTimeout(x, 120)); } return a.reduce((s, x) => s + x, 0) / a.length; };
    const v = new A.Voice3D(1, false);
    out.step = await lvl(() => A.playStep(v, 1), 500);
    out.grab = await lvl(() => A.playTick(), 400);
    out.cash = await lvl(() => A.playCash(), 900);
    out.thud = await lvl(() => A.playThud(null, false, 1, false), 700);
    out.thudLow = await lvl(() => A.playThud(null, false, 0.3, false), 700);
    out.heavy = await lvl(() => A.playThud(null, false, 1, true), 900);
    out.can = await lvl(() => D.playCan(null, false, 1), 1500);
    out.silence = (await window.__busMeter.measure(() => {}, 600)).peak;
    const seq = []; for (let i = 0; i < 30; i++) { A.playStep(v, 0.01); seq.push(Sm.sampleState.last); }
    out.seq = seq; out.missed = Sm.sampleState.missed;
    return out;
  });
  // (the test browser runs with autoplay allowed, so the context's own state says nothing here: what matters is that
  // loading plays nothing and does not need it: the sounds are decoded by an OfflineAudioContext)
  assert.equal(r.before.played, 0, 'nothing played before a tap');
  assert.equal(r.before.state, 'ready', `all sounds in before «Грати» is enabled: ${JSON.stringify(r.before)}`);
  // PR 2: and the voice pack of the voice language (audio/voiceList.js): the dacha's speakers only — Petrovych's 20
  // lines, Zoya's 4 and Petrovych's 4 short sounds («Гм?», yawn, «Ай!», muttering); and the music's 7 files («Музика» on)
  assert.equal(r.before.loaded, listed.length + 24 + 4 + 7);
  // the synthesised sounds' levels on the bus, measured the same way before they were removed (2026-12-13)
  const was = { step: -20.2, cash: -23.1, thud: -14.8, thudLow: -24.9, heavy: -13.8, can: -17.2 };
  for (const [k, db] of Object.entries(was)) assert.ok(Math.abs(r[k] - db) <= 1.5, `${k}: ${r[k].toFixed(1)} dB on the bus, the synthesised one was ${db}`);
  assert.ok(Math.abs(r.grab - (-39 + 6)) <= 1.5, `the grab: ${r.grab.toFixed(1)} dB (the beep was -39: hard to hear)`);
  assert.ok(r.grab < r.step - 10, 'and far under a step');
  assert.ok(r.silence < -70, `then silence: ${r.silence.toFixed(1)}`);
  for (let i = 1; i < r.seq.length; i++) assert.notEqual(r.seq[i], r.seq[i - 1], `never the same step twice in a row: ${r.seq.join(' ')}`);
  assert.ok(new Set(r.seq).size >= 5, `the variants are all used: ${[...new Set(r.seq)]}`);
  assert.equal(r.missed, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sounds: on a slow connection «Грати» and the headset\'s button wait for them («Заводимо фургон…»); a file that never comes leaves the button working, that sound silent and a message for the player', async () => {
  const ctx = await newContext(browser);
  let held = 0;
  await ctx.route(/\/audio\/sfx\/.*\.mp3/, async (route) => { held++; await new Promise((x) => setTimeout(x, 2500)); await route.continue(); });
  const { page, errors } = await open(ctx, base + '?map=dacha');
  await page.waitForFunction(() => window.__game && window.__game.start, null, { timeout: 60000 });
  const during = await page.evaluate(() => ({ disabled: document.querySelector('#start').disabled, text: document.querySelector('#start').textContent, vr: document.querySelector('#vrbutton') ? document.querySelector('#vrbutton').disabled : null }));
  await page.waitForFunction(() => document.querySelector('#start').dataset.ready === '1', null, { timeout: 60000 });
  const after = await page.evaluate(async () => ({ disabled: document.querySelector('#start').disabled, text: document.querySelector('#start').textContent, vr: document.querySelector('#vrbutton') ? document.querySelector('#vrbutton').disabled : null, state: (await import('./src/audio/samples.js')).sampleState.state }));
  assert.ok(held > 0);
  assert.equal(during.disabled, true, 'held while the sounds are on the way');
  assert.equal(during.text, 'Заводимо фургон…');
  if (during.vr !== null) assert.equal(during.vr, true, 'the headset\'s button too');
  assert.equal(after.disabled, false); assert.equal(after.text, 'Грати'); assert.equal(after.state, 'ready');
  if (after.vr !== null) assert.equal(after.vr, false);
  assert.deepEqual(errors, []);
  await ctx.close();

  // one file never comes (3 tries): the game still starts; that variant is missing, the others play; the player is told
  const ctx2 = await newContext(browser);
  let tries = 0;
  await ctx2.route(/\/audio\/sfx\/step-1\.mp3/, (route) => { tries++; return route.abort(); });
  const p2 = await open(ctx2, base + '?map=dacha');
  await p2.page.waitForFunction(() => document.querySelector('#start').dataset.ready === '1', null, { timeout: 60000 });
  const r2 = await p2.page.evaluate(async () => {
    const A = await import('./src/audio/audio.js'), Sm = await import('./src/audio/samples.js');
    A.unlockAudio(); await new Promise((x) => setTimeout(x, 300));
    const v = new A.Voice3D(0.01, false), seq = [];
    for (let i = 0; i < 20; i++) { A.playStep(v, 1); seq.push(Sm.sampleState.last); }
    return { state: Sm.sampleState.state, failed: Sm.sampleState.failed, retries: Sm.sampleState.retries, seq, missed: Sm.sampleState.missed, disabled: document.querySelector('#start').disabled, flash: window.__game.flashText };
  });
  assert.equal(tries, 3, 'tried three times');
  assert.equal(r2.state, 'partial');
  assert.match(r2.failed.join(), /step-1\.mp3/);
  assert.equal(r2.disabled, false, '«Грати» works');
  assert.ok(!r2.seq.includes('step-1') && r2.missed === 0, `the other steps play: ${[...new Set(r2.seq)]}`);
  assert.match(r2.flash, /Частина звуків гри не завантажилась/);
  await ctx2.close();
});
