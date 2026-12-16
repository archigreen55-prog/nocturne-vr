// Scream replay without the game in it (plan 2026-12-13 scream-echo §5.1): the arithmetic of
// src/audio/screamEcho.js in Node, on the game's own recorded sounds (tests/echoSignals.mjs).
import assert from 'node:assert/strict';
import { newContext } from './harness.mjs';
import { browser, open, base, test } from './runner.mjs';
import { analyse, MAX_DELAY } from '../src/audio/screamEcho.js';
import { scream } from '../src/config/mic.js';
const CFG = { scream };
import { voice, gameBus, micOf, ffmpegHere } from './echoSignals.mjs';

const RATE = 48000, SECS = CFG.scream.before + CFG.scream.after, LEAD = Math.round(MAX_DELAY * RATE);

test('scream echo (PR A, §5.1): the game\'s delay into the microphone is found within ±2 ms at 40 / 120 / 280 ms, the game quieter and louder than the voice, with the speaker\'s clipping; no echo (headphones) = «no game»; one clip in ≤ 150 ms', async () => {
  assert.equal(CFG.scream.busLead, MAX_DELAY, 'the recorder keeps as much bus as the search covers');
  const v = voice(RATE, SECS), bus = gameBus(RATE, SECS + MAX_DELAY), rows = [];
  for (const delayMs of [40, 120, 280]) {
    for (const echoDb of [-6, 6]) {
      for (const soft of [false, true]) {
        const { mic } = micOf({ rate: RATE, voiceSig: v, bus, lead: LEAD, delayMs, echoDb, soft });
        const a = analyse(mic, bus, RATE);
        rows.push({ delayMs, echoDb, soft, found: a.delayMs, sure: a.sure, ms: a.ms });
        assert.ok(Math.abs(a.delayMs - delayMs) <= 2, `delay ${delayMs} ms, echo ${echoDb} dB${soft ? ', clipped' : ''}: found ${a.delayMs} ms`);
        assert.ok(a.sure >= CFG.scream.sure, `…and sure of it: ${a.sure}`);
      }
    }
  }
  // headphones: nothing of the game reaches the microphone
  const hp = analyse(micOf({ rate: RATE, voiceSig: v, bus: new Float32Array(bus.length), lead: LEAD, delayMs: 0, echoDb: -200 }).mic, bus, RATE);
  assert.ok(hp.sure < CFG.scream.sure, `headphones: no echo found (sure ${hp.sure})`);
  // a silent game: nothing to look for
  const quiet = analyse(v, new Float32Array(bus.length), RATE);
  assert.equal(quiet.delayMs, null);
  const ms = Math.max(...rows.map((r) => r.ms));
  console.log(`    ${ffmpegHere() ? 'the game\'s files' : 'synthetic bus (no ffmpeg)'}; ${rows.map((r) => `${r.delayMs}/${r.echoDb > 0 ? '+' : ''}${r.echoDb}${r.soft ? 't' : ''}→${r.found} (${r.sure})`).join(', ')}; headphones sure ${hp.sure}; slowest ${ms} ms`);
  assert.ok(ms <= 150, `one 3 s clip takes ${ms} ms`);
});

// In the page: the game's own recorder taps a made-up microphone = a tone «voice» + the game's bus put
// through a DelayNode (a speaker 90 ms away from the microphone), while the game plays its recorded
// steps, a can and a guard's line. The clip kept for the board knows the delay after process().
const inPage = async (echo) => {
  const A = await import('./src/audio/audio.js'), D = await import('./src/audio/distractSfx.js');
  A.unlockAudio();
  const ctx = A.audioContext(); await ctx.resume();
  const mic = ctx.createGain();
  if (echo) { const dl = ctx.createDelay(1); dl.delayTime.value = 0.09; const k = ctx.createGain(); k.gain.value = 0.7; A.tapBus(dl); dl.connect(k).connect(mic); }
  const osc = ctx.createOscillator(), vg = ctx.createGain(); osc.type = 'sawtooth'; osc.frequency.value = 230; vg.gain.value = 0; osc.connect(vg).connect(mic); osc.start();
  const R = window.__game.scream.constructor, rec = new R({ state: 'on', source: mic });
  const mode = await rec.start();
  const v = new A.Voice3D(1, false), wait = (ms) => new Promise((x) => setTimeout(x, ms));
  const t0 = performance.now();
  const steps = setInterval(() => A.playStep(v, 1), 450);
  await wait(600); D.playCan(null, false, 1);
  await wait(900);
  vg.gain.setValueAtTime(0.25, ctx.currentTime); vg.gain.setValueAtTime(0, ctx.currentTime + 0.6);   // the shout
  rec.onShout(3);
  await wait(1300); clearInterval(steps);
  rec.update();
  const keptBus = !!(rec.best && rec.best.bus), echoNow = rec.best && rec.best.echo;
  const e = rec.process();
  return { mode, keptBus, echoNow, e, again: rec.process() === e, busAfter: rec.best.bus, report: rec.report().echo, ms: performance.now() - t0 };
};

test('scream echo (PR A): in the page the recorder keeps the game\'s bus next to the microphone (one tap, one clock) — the speaker 90 ms off is found ±2 ms after the round, once, the bus copy dropped; headphones = no game; the round\'s end runs it, the report shows it', async () => {
  const ctx = await newContext(browser);
  const { page, errors } = await open(ctx, base + '?map=dacha');
  await page.waitForFunction(() => document.querySelector('#start').dataset.ready === '1', null, { timeout: 60000 });
  const speaker = await page.evaluate(`(${inPage})(true)`);
  console.log('    speaker:', JSON.stringify(speaker.e));
  assert.equal(speaker.mode, 'worklet');
  assert.equal(speaker.keptBus, true, 'the clip carries its bus until the round is over');
  assert.equal(speaker.echoNow, null, 'nothing is worked out during the round');
  assert.ok(Math.abs(speaker.e.delayMs - 90) <= 2, `the delay: ${speaker.e.delayMs} ms`);
  assert.equal(speaker.e.game, true); assert.ok(speaker.e.sure >= 20, String(speaker.e.sure));
  assert.equal(speaker.again, true, 'once'); assert.equal(speaker.busAfter, null, 'the bus copy is dropped');
  assert.deepEqual(speaker.report, speaker.e);
  const phones = await page.evaluate(`(${inPage})(false)`);
  console.log('    headphones:', JSON.stringify(phones.e));
  assert.equal(phones.e.game, false, `headphones: no game in the clip (sure ${phones.e.sure})`);
  // the round's end works out the kept clip by itself, before the replay; the report has it
  const r = await page.evaluate(async () => {
    const g = window.__game, s = g.scream;
    s.clear(); s.ready = true; s.mode = 'worklet'; s.rate = 48000; s.ring = new Float32Array(48000 * 4); s.bus = new Float32Array(48000 * 4.5); s.w = s.bw = 0; s.filled = s.busFilled = 0;
    s.now = () => 5;
    const b = new Float32Array(48000), bb = new Float32Array(48000);
    for (let i = 0; i < b.length; i++) { bb[i] = Math.sin(i * 0.05) * (i % 9000 < 900 ? 0.4 : 0); b[i] = 0.1 * Math.sin(i * 0.2); }
    for (let k = 0; k < 4; k++) s.push(b, bb);
    s.onShout(3); s.now = () => 6.2; s.update();
    const during = s.best.echo;
    g.round.finish('left');
    for (let i = 0; i < 40 && !s.best.echo; i++) g.sim(0.1);
    return { during, after: s.best.echo, report: JSON.parse(g.reportText()).game.scream.echo };
  });
  assert.equal(r.during, null);
  assert.ok(r.after && 'delayMs' in r.after, JSON.stringify(r.after));
  assert.deepEqual(r.report, r.after);
  assert.deepEqual(errors, []);
  await ctx.close();
});
