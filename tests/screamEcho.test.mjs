// Scream replay without the game in it (plan 2026-12-13 scream-echo §5.1): the arithmetic of
// src/audio/screamEcho.js in Node, on the game's own recorded sounds (tests/echoSignals.mjs).
import assert from 'node:assert/strict';
import { newContext } from './harness.mjs';
import { browser, open, base, test } from './runner.mjs';
import { analyse, clean, MAX_DELAY } from '../src/audio/screamEcho.js';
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

// ---------- PR B (§5.1): the clip without the game ----------
// The microphone over the filter's learning span (CFG.scream.learn s): the game going on all the time,
// the player quiet before the clip, the shout inside it (0.6-2.5 s of the 3 s clip)
const LEARN = scream.learn, CLIP = SECS * RATE;
const span = () => {
  const one = gameBus(RATE, SECS + MAX_DELAY), bus = new Float32Array(Math.round(RATE * (LEARN + MAX_DELAY)));
  for (let i = 0; i < bus.length; i++) bus[i] = one[i % one.length];   // the game goes on before the clip
  const v3 = voice(RATE, SECS), v = new Float32Array(RATE * LEARN);
  v.set(v3, RATE * (LEARN - SECS));
  return { bus, v, v3 };
};
const P = (a, s = 0, e = a.length) => { let x = 0; for (let i = s; i < e; i++) x += a[i] * a[i]; return x; };
const dB = (x) => 10 * Math.log10(x);
const loudest = (a) => { const n = Math.round(0.05 * RATE); let s = 0, b = 0; for (let i = 0; i < a.length; i++) { s += a[i] * a[i]; if (i >= n) s -= a[i - n] * a[i - n]; b = Math.max(b, s); } return dB(b / n); };

test('scream echo (PR B, §5.1): the clip without the game — delay ±2 ms; the voice-free parts ≥ 25 dB quieter (≥ 18 with the speaker\'s clipping), the echo under the voice ≥ 12 dB; the voice kept (SDR ≥ 15 dB, ≥ 12 when the game is louder and clipped), its loudest 50 ms within ±1 dB; headphones: the clip untouched; ≤ 600 ms in Node (a Worker in the page)', async () => {
  const { bus, v, v3 } = span(), vs = Math.round(0.6 * RATE), ve = Math.round((SECS - 0.5) * RATE), rows = [];
  for (const delayMs of [40, 120, 280]) {
    for (const echoDb of [-6, 6]) {
      for (const soft of [false, true]) {
        const { mic, echo } = micOf({ rate: RATE, voiceSig: v, bus, lead: LEAD, delayMs, echoDb, soft });
        const { out, info } = clean(mic, bus, RATE, { clipLen: CLIP, sure: scream.sure });
        const ec = echo.subarray(echo.length - CLIP), res = Float32Array.from(out, (o, i) => o - v3[i]);
        const r = {
          delayMs, echoDb, soft, found: info.delayMs, ms: info.ms,
          quiet: dB((P(ec, 0, vs) + P(ec, ve)) / (P(res, 0, vs) + P(res, ve))),
          under: dB(P(ec, vs, ve) / P(res, vs, ve)),
          sdr: dB(P(v3, vs, ve) / P(res, vs, ve)),
          loud: loudest(out) - loudest(v3),
          erle: info.erle, corr: info.corr, corrAfter: info.corrAfter,
        };
        rows.push(r);
        const what = `delay ${delayMs} ms, the game ${echoDb > 0 ? '+' : ''}${echoDb} dB${soft ? ', clipped' : ''}`;
        assert.equal(out.length, CLIP, what);
        assert.ok(Math.abs(info.delayMs - delayMs) <= 2, `${what}: delay ${info.delayMs}`);
        assert.ok(r.quiet >= (soft ? 18 : 25), `${what}: voice-free ${r.quiet.toFixed(1)} dB`);
        assert.ok(r.under >= 12, `${what}: under the voice ${r.under.toFixed(1)} dB`);
        assert.ok(r.sdr >= (soft && echoDb > 0 ? 12 : 15), `${what}: SDR ${r.sdr.toFixed(1)} dB`);
        assert.ok(Math.abs(r.loud) <= 1, `${what}: loudest 50 ms ${r.loud.toFixed(2)} dB`);
        assert.ok(info.corrAfter < 0.1, `${what}: correlation with the bus after ${info.corrAfter}`);
      }
    }
  }
  // §3.4 headphones: nothing of the game in the microphone — the very same clip comes back
  const quietMic = micOf({ rate: RATE, voiceSig: v, bus: new Float32Array(bus.length), lead: LEAD, delayMs: 0, echoDb: -200 }).mic;
  const hp = clean(quietMic, bus, RATE, { clipLen: CLIP, sure: scream.sure });
  assert.equal(hp.info.done, 'no echo');
  assert.equal(hp.out.length, CLIP);
  assert.ok(hp.out.every((x, i) => x === quietMic[quietMic.length - CLIP + i]), 'bit for bit the clip as recorded');
  const ms = Math.max(...rows.map((r) => r.ms)), f = (x) => x.toFixed(1);
  console.log('    delay/game: voice-free · under the voice · SDR · loudest Δ (dB); erle in the report; corr before → after');
  for (const r of rows) console.log(`    ${r.delayMs}/${r.echoDb > 0 ? '+' : ''}${r.echoDb}${r.soft ? ' clipped' : ''}: ${f(r.quiet)} · ${f(r.under)} · ${f(r.sdr)} · ${r.loud.toFixed(2)}; erle ${r.erle}; corr ${r.corr} → ${r.corrAfter}; ${r.ms} ms`);
  console.log(`    headphones: ${hp.info.done}, sure ${hp.info.sure}; slowest ${ms} ms`);
  assert.ok(ms <= 600, `one clip takes ${ms} ms`);   // in the page it runs in a Worker: no frame waits for it (§5.2)
});

// ---------- PR B (§5.2): in the page, a round's clip ----------
// The game's own recorder taps a made-up microphone: a «voice» (a vowel-like tone) + the game's bus
// through a speaker 90 ms away (DelayNode), a room (ConvolverNode, 150 ms) and the speaker's clipping
// (WaveShaper). A second recorder hears the voice alone (the truth). The game plays its recorded steps,
// cans and a guard's line all along; the player is quiet, then shouts.
const inPage = async (echo) => {
  const A = await import('./src/audio/audio.js'), D = await import('./src/audio/distractSfx.js'), Sm = await import('./src/audio/samples.js');
  A.unlockAudio();
  const ctx = A.audioContext(); await ctx.resume();
  const mic = ctx.createGain(), vo = ctx.createGain();
  if (echo) {
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.09;
    const room = ctx.createConvolver(), ir = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.15), ctx.sampleRate), d = ir.getChannelData(0);
    let s = 7; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
    d[0] = 1; for (let i = 41; i < d.length; i += 41) d[i] = 0.35 * Math.exp(-i / (0.05 * ctx.sampleRate)) * (rnd() - 0.5);
    room.normalize = false; room.buffer = ir;
    const clip = ctx.createWaveShaper(), cv = new Float32Array(1025);
    for (let i = 0; i < cv.length; i++) { const x = i / 512 - 1; cv[i] = Math.tanh(x * 2.5) / 2.5; }   // the same soft clipping as micOf()
    clip.curve = cv;
    const k = ctx.createGain(); k.gain.value = 1.4;
    A.tapBus(dl); dl.connect(room).connect(k).connect(clip).connect(mic);
  }
  // the voice: a sawtooth through two formants, 160-280 Hz, silent until the shout
  const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 220;
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.7; lg.gain.value = 60; lfo.connect(lg).connect(osc.frequency); lfo.start();
  const f1 = ctx.createBiquadFilter(), f2 = ctx.createBiquadFilter(); f1.type = f2.type = 'bandpass'; f1.frequency.value = 700; f2.frequency.value = 1200; f1.Q.value = f2.Q.value = 4;
  const vg = ctx.createGain(); vg.gain.value = 0;
  osc.connect(f1).connect(vg); osc.connect(f2).connect(vg); osc.start();
  vg.connect(mic); vg.connect(vo);
  const R = window.__game.scream.constructor, rec = new R({ state: 'on', source: mic }), truth = new R({ state: 'on', source: vo });
  const mode = await rec.start(); await truth.start();
  const v = new A.Voice3D(1, false), wait = (ms) => new Promise((x) => setTimeout(x, ms));
  const steps = setInterval(() => A.playStep(v, 1), 450), cans = setInterval(() => D.playCan(null, false, 1), 2100);
  const line = () => { const b = Sm.voiceBuffer && Sm.voiceBuffer('uk/petrovych-alarm-1.mp3'); if (b) { const s2 = ctx.createBufferSource(); s2.buffer = b; s2.connect(v.input || ctx.destination); s2.start(); } };
  await wait(5200); line();
  await wait(400);
  vg.gain.setValueAtTime(1, ctx.currentTime); vg.gain.setValueAtTime(0, ctx.currentTime + 1.6);   // the shout: about as loud as the game on average (the cans and the guard's line louder)
  rec.onShout(3); truth.onShout(3);
  await wait(2300); clearInterval(steps); clearInterval(cans);
  rec.update(); truth.update();
  const raw = rec.best.samples.slice(), during = rec.best.echo, hasLearn = !!rec.best.learn;
  // frames: the same span without cleaning (this machine's own frame time), then while it is cleaned
  const frameWorst = async (ms) => { let l = performance.now(), w = 0; const t1 = l + ms; await new Promise((done) => { const f = () => { const t = performance.now(); w = Math.max(w, t - l); l = t; if (t < t1) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); }); return w; };
  const baseline = await frameWorst(1500);
  let last = performance.now(), worst = 0, run = true;
  const tick = () => { const t = performance.now(); worst = Math.max(worst, t - last); last = t; if (run) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const t0 = performance.now(), job = rec.process(), sync = performance.now() - t0, info = await job; run = false;
  const out = rec.best.samples, ref = truth.best.samples;
  // correlations, with the two recorders up to a block apart
  const xc = (a, b) => { let best = 0; for (let lag = -4096; lag <= 4096; lag += 1) { let ab = 0, aa = 0, bb = 0; for (let i = 8192; i < a.length - 8192; i += 4) { const j = i + lag; ab += a[i] * b[j]; aa += a[i] * a[i]; bb += b[j] * b[j]; } const c = ab / Math.sqrt(aa * bb + 1e-30); if (Math.abs(c) > Math.abs(best)) best = c; } return Math.abs(best); };
  return { mode, during, hasLearn, info, sameArray: out === rec.best.samples && out !== raw, unchanged: out.every((x, i) => x === raw[i]), learnAfter: rec.best.learn, busAfter: rec.best.bus,
    voiceDb: +(10 * Math.log10(ref.reduce((q, x) => q + x * x, 0) / ref.length)).toFixed(1), echoDb: +(10 * Math.log10(raw.subarray(0, 24000).reduce((q, x) => q + x * x, 0) / 24000)).toFixed(1),
    voiceRaw: +xc(raw, ref).toFixed(3), voiceOut: +xc(out, ref).toFixed(3), sync: +sync.toFixed(1), worst: +worst.toFixed(1), baseline: +baseline.toFixed(1), wall: +(performance.now() - t0).toFixed(1) };
};

test('scream echo (PR B, §5.2): in the page — a speaker 90 ms off through a room and its clipping: after the round the kept clip loses the game (correlation with the bus < 0.1, the voice-free parts ≥ 18 dB quieter), keeps the voice (correlation with the clean voice ≥ 0.9), in a Worker (≤ 20 ms on the main thread); headphones: the clip as recorded; the round\'s end cleans it before the replay', async () => {
  const ctx = await newContext(browser);
  const { page, errors } = await open(ctx, base + '?map=dacha');
  await page.waitForFunction(() => document.querySelector('#start').dataset.ready === '1', null, { timeout: 60000 });
  const sp = await page.evaluate(`(${inPage})(true)`);
  console.log('    speaker:', JSON.stringify({ ...sp.info, voiceDb: sp.voiceDb, echoDb: sp.echoDb, voiceRaw: sp.voiceRaw, voiceOut: sp.voiceOut, mainThreadMs: sp.sync, worstFrame: sp.worst, framesWithout: sp.baseline, wall: sp.wall }));
  assert.equal(sp.mode, 'worklet');
  assert.equal(sp.during, null, 'nothing is worked out during the round'); assert.equal(sp.hasLearn, true);
  assert.equal(sp.info.where, 'worker');
  assert.ok(Math.abs(sp.info.delayMs - 90) <= 2, `delay ${sp.info.delayMs}`);
  assert.equal(sp.info.done, 'cleaned');
  assert.ok(sp.info.corr >= 0.2, `before: the game is in the clip (${sp.info.corr})`);
  assert.ok(sp.info.corrAfter < 0.1, `after: correlation with the bus ${sp.info.corrAfter}`);
  assert.ok(sp.info.erle >= 18, `the voice-free parts ${sp.info.erle} dB quieter`);
  assert.ok(sp.voiceOut >= 0.9, `the voice kept: ${sp.voiceOut} (raw ${sp.voiceRaw})`);
  assert.ok(sp.voiceOut > sp.voiceRaw, 'closer to the voice than the raw clip');
  assert.ok(sp.sync <= 20, `the main thread spends ${sp.sync} ms handing the clip over; the rest is the Worker's (frames ${sp.worst} ms with it, ${sp.baseline} ms without: this machine's own)`);
  assert.equal(sp.unchanged, false); assert.equal(sp.learnAfter, null); assert.equal(sp.busAfter, null);
  const hp = await page.evaluate(`(${inPage})(false)`);
  console.log('    headphones:', JSON.stringify(hp.info));
  assert.equal(hp.info.done, 'no echo'); assert.equal(hp.unchanged, true, 'headphones: the clip exactly as recorded');
  // the round's end cleans the kept clip before the replay; the report has the numbers
  const r = await page.evaluate(async () => {
    const g = window.__game, s = g.scream, wait = (ms) => new Promise((x) => setTimeout(x, ms));
    s.clear(); s.ready = true; s.mode = 'worklet'; s.rate = 48000; s.ring = new Float32Array(48000 * 8); s.bus = new Float32Array(48000 * 8.5); s.w = s.bw = 0; s.filled = s.busFilled = 0;
    s.now = () => 9;
    const b = new Float32Array(48000), bb = new Float32Array(48000);
    for (let k = 0; k < 8; k++) {
      for (let i = 0; i < b.length; i++) { bb[i] = (i % 9000 < 900 ? 0.4 : 0) * Math.sin(i * 0.05 + k); const j = i - 2400; b[i] = 0.5 * (j >= 0 && j % 9000 < 900 ? 0.4 : 0) * Math.sin(j * 0.05 + k) + (k === 6 ? 0.2 * Math.sin(i * 0.2) : 0); }
      s.push(b, bb);
    }
    s.onShout(3); s.now = () => 10.2; s.update();
    const during = s.best.echo, play = s.play.bind(s);
    let played = 0; s.play = () => { const r2 = play(); if (r2) played++; return r2; };
    g.round.finish('left');
    for (let i = 0; i < 80 && !played; i++) { g.sim(0.1); await wait(30); }
    s.play = play;
    return { dbg: { cleaning: s.cleaning, phase: g.round.phase }, during, after: s.best.echo, played, report: JSON.parse(g.reportText()).game.scream.echo };
  });
  assert.equal(r.during, null);
  assert.ok(r.after && r.after.done, JSON.stringify(r.after));
  assert.equal(r.played, 1, `the replay plays (once) after it is clean: ${JSON.stringify(r.dbg)}`);
  assert.deepEqual(r.report, r.after);
  assert.deepEqual(errors, []);
  await ctx.close();
});
