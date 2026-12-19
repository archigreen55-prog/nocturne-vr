// The music (owner 2026-12-15/16: sneak / tension / chase take B, four stings; src/audio/music.js, src/systems/music.js,
// tools/make-music.mjs). The files and their joins, the moods by the guards' states, the stings, the ducking under a
// voiced line, the settings «Музика» and its volume (saved), and the microphone: music from a phone's speaker must not
// lift the live noise floor, move the whisper boundary, or be taken for the player.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { newContext, ROOT } from './harness.mjs';
import { VERSION, browser, open, test, MIC_CAL, micPhone, micOn, base, LAND } from './runner.mjs';
import { MUSIC, MUSIC_DIR, MUSIC_ROLL, musicFiles, musicLen } from '../src/audio/musicList.js';
const S_LATER = 'Пізніше';   // the microphone's first offer (uk.js)

test('music: every file is there with a licence row, in the worker\'s list; make-music --check; loops are whole bars and tension keeps in step with sneak', () => {
  for (const f of musicFiles()) assert.ok(existsSync(join(ROOT, MUSIC_DIR, f)) && statSync(join(ROOT, MUSIC_DIR, f)).size > 5000, f);
  const lic = readFileSync(join(ROOT, MUSIC_DIR, 'LICENSES.md'), 'utf8');
  for (const f of musicFiles()) assert.match(lic, new RegExp(`\\| ${f.replace('.', '\\.')} \\|`), `${f}: a licence row`);
  assert.match(lic, /ElevenLabs Music/);
  execFileSync('node', [join(ROOT, 'tools/make-music.mjs'), '--check']);
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  for (const f of musicFiles()) assert.ok(sw.includes(`"./${MUSIC_DIR}${f}?v=${VERSION}"`), `sw.js lists ${f}`);
  assert.equal(MUSIC.tension.bpm, MUSIC.sneak.bpm);
  assert.equal(MUSIC.sneak.bars % MUSIC.tension.bars, 0, 'tension\'s bars divide sneak\'s');
  assert.ok(Math.abs(musicLen(MUSIC.sneak) - 4 * musicLen(MUSIC.tension)) < 1e-9);
  assert.match(readFileSync(join(ROOT, 'CREDITS.md'), 'utf8'), /## Music/);
});

// What really reaches the speakers: every node the page connects to an AudioContext's destination also feeds one
// analyser (installed before the game's scripts). Not the game's own meters: owner 19.12, «prove it end to end».
const SPEAKERS = () => {
  const orig = AudioNode.prototype.connect; const ctxs = [];
  AudioNode.prototype.connect = function (dst, ...r) {
    if (dst instanceof AudioDestinationNode) { const c = dst.context; if (!c.__tap) { c.__tap = c.createAnalyser(); c.__tap.fftSize = 2048; ctxs.push(c); } orig.call(this, c.__tap); }
    return orig.call(this, dst, ...r);
  };
  const b = new Float32Array(2048);
  window.__speakersDb = () => { const c = ctxs[0]; if (!c) return -120; c.__tap.getFloatTimeDomainData(b); let s = 0; for (const x of b) s += x * x; return 10 * Math.log10(s / b.length + 1e-12); };
};
// the page, the microphone on (a phone), the round started; opts: headphones (the rule lets the music play as set)
async function round(C = {}) {
  const ctx = await newContext(browser, micPhone);
  await ctx.addInitScript(SPEAKERS);
  await ctx.addInitScript(({ cal, hp, set }) => {
    localStorage.setItem('nocturne.mic', JSON.stringify(cal));
    if (hp) localStorage.setItem('nocturne.headphones', 'true');
    for (const [k, v] of Object.entries(set || {})) localStorage.setItem('nocturne.' + k, JSON.stringify(v));
  }, { cal: { ...MIC_CAL, ...(C.floor ? { floor: C.floor } : {}), ...(C.noBleed ? {} : { bleed: C.bleed ?? -34 }) }, hp: C.headphones !== false, set: C.set });
  const fetched = [];
  ctx.on('request', (r) => { if (r.url().includes('/audio/music/')) fetched.push(r.url()); });
  const { page, errors } = await open(ctx, base);
  const cdp = await ctx.newCDPSession(page);
  await micOn(page, cdp);
  await page.evaluate((C) => { window.__voice = null; window.__game.mic.feed = (mm) => window.__voice ?? (C.leak === undefined ? C.room ?? -62 : 10 * Math.log10(10 ** ((C.room + (Math.random() - 0.5) * 2) / 10) + 10 ** ((mm.gameDb + C.leak) / 10))); }, C);
  await page.waitForSelector('#start[data-ready]', { state: 'attached' });
  await page.evaluate(() => { const g = window.__game; g.newRound(); g.playing = true; });
  await page.waitForFunction(() => window.__game.playing);
  return { ctx, page, errors, fetched };
}
// the music bus's level in the page, dBFS (an analyser on audio.js musicBus)
const METER = `(async () => {
  const A = await import('./src/audio/audio.js'); const c = A.audioContext(), an = c.createAnalyser(); an.fftSize = 2048; A.musicBus().connect(an);
  const b = new Float32Array(an.fftSize);
  window.__musicDb = () => { an.getFloatTimeDomainData(b); let s = 0; for (const x of b) s += x * x; return 10 * Math.log10(s / b.length + 1e-12); };
})()`;

test('music in a round: sneak at the start; a guard\'s doubt brings tension in on a bar line; a chase = «alert» then chase; the chase over = «lost» then sneak; a voiced line ducks it ~8 dB; caught = «caught»; the loops join without a gap', async () => {
  const { ctx, page, errors } = await round();
  await page.evaluate(METER);
  const r = await page.evaluate(async () => {
    const g = window.__game, M = g.music, wait = (ms) => new Promise((x) => setTimeout(x, ms));
    const SM = await import('./src/audio/samples.js'), L = await import('./src/audio/musicList.js'), A = await import('./src/audio/audio.js'), VL = await import('./src/audio/voiceList.js'), LG = await import('./src/audio/voiceLang.js');
    const level = async (ms) => { let s = 0, n = 0; const t0 = performance.now(); while (performance.now() - t0 < ms) { s += 10 ** (window.__musicDb() / 10); n++; await wait(30); } return 10 * Math.log10(s / n); };
    const until = async (f, ms = 8000) => { const t0 = performance.now(); while (!f() && performance.now() - t0 < ms) await wait(30); return f(); };
    const out = {};
    // the joins: each loop's rolls are its own end before it and its own start after it (decoded as the game decodes)
    out.joins = {};
    for (const k of ['sneak', 'tension', 'chase']) {
      const b = SM.musicBuffer(k), d = b.getChannelData(0), sr = b.sampleRate, len = Math.round(L.musicLen(L.MUSIC[k]) * sr), roll = Math.round(L.MUSIC_ROLL * sr);
      const corr = (a0, b0, n) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { const x = d[a0 + i], y = d[b0 + i]; ab += x * y; aa += x * x; bb += y * y; } return ab / Math.sqrt(aa * bb + 1e-20); };
      // the jump the loop makes (the sample before loopEnd, then the one at loopStart) against the music's own
      // sample-to-sample steps around it (99th percentile): a click would stand far out
      const w = Math.round(0.05 * sr), at = roll + len, steps = [];
      for (let i = at - w; i < at - 1; i++) steps.push(Math.abs(d[i + 1] - d[i]));
      for (let i = roll; i < roll + w; i++) steps.push(Math.abs(d[i + 1] - d[i]));
      steps.sort((x, y) => x - y);
      const click = Math.abs(d[roll] - d[at - 1]) / (steps[Math.floor(steps.length * 0.99)] + 1e-9);
      out.joins[k] = { secs: +(b.duration).toFixed(3), want: +(L.musicLen(L.MUSIC[k]) + 2 * L.MUSIC_ROLL).toFixed(3), before: +corr(0, len, roll - 200).toFixed(4), after: +corr(roll + len, roll, roll - 200).toFixed(4), click: +click.toFixed(2) };
    }
    await until(() => M.state().base !== 'none');   // the first frames with the audio running (a slow machine: later)
    out.start = M.state().base;
    out.startDb = await level(1500);
    // a doubt: tension comes in at sneak's next bar line
    const P = g.guards[0];
    for (const q of g.guards) q.update = () => null;
    P.state = 'investigate';
    await until(() => M.state().tension);
    const s1 = M.state();
    out.tensionOnBar = +(((s1.tensionAt - s1.t0) / s1.bar) % 1).toFixed(4);
    out.tensionWait = +(s1.tensionAt - s1.now).toFixed(2);
    await wait((s1.tensionAt - s1.now + s1.bar) * 1000 + 300);
    out.tensionDb = await level(1500);
    // a chase
    P.state = 'chase';
    await until(() => M.state().base === 'chase');
    out.chaseLog = M.state().log.map((x) => x[1]).slice(-2);
    await wait(800);
    out.chaseDb = await level(1500);
    // a voiced line ducks it
    const h = A.playVoiceLine(null, VL.voiceFile(LG.voiceLang(), 'zoya', Object.keys(VL.VOICES.zoya.lines)[0], 0), VL.VOICES.zoya.gain, g.CFG.barks.radio);
    await wait(400);
    out.ducked = M.state().ducked;
    out.duckDb = await level(500);
    out.duckGain = M.state().duckDb;   // the ducking gain itself: the music's own passages vary by several dB
    if (h) h.stop(0.05);
    await until(() => !M.state().ducked);
    await wait(1500);
    out.afterDuckDb = await level(800);
    // the chase over: «lost», sneak again
    P.state = 'task';
    const t0 = performance.now();
    await until(() => M.state().base === 'sneak', 9000);
    out.backAfter = +((performance.now() - t0) / 1000).toFixed(1);
    out.backWhy = { phase: g.round.phase, states: g.guards.map((q) => q.state) };
    out.backLog = M.state().log.map((x) => x[1]).slice(-2);
    // caught
    g.round.finish('caught');
    await until(() => M.state().base === 'none');
    out.endLog = M.state().log.map((x) => x[1]).slice(-2);
    await wait(900);
    out.endDb = await level(400);
    const MS = await import('./src/systems/music.js');
    out.stings = [MS.endSting({ result: { kind: 'caught' } }), MS.endSting({ result: { kind: 'late' } }), MS.endSting({ result: { kind: 'escaped', sum: 120 } }), MS.endSting({ result: { kind: 'left', sum: 0 } })];
    return out;
  });
  console.log(`    ${JSON.stringify(r)}`);
  for (const [k, j] of Object.entries(r.joins)) {
    assert.ok(Math.abs(j.secs - j.want) < 0.06, `${k}: ${j.secs} s, about ${j.want} s`);
    assert.ok(j.before > 0.93 && j.after > 0.95, `${k}: the rolls are the loop's own end / start (${j.before}, ${j.after}): the join is the music itself`);
    assert.ok(j.click < 1, `${k}: no click where it loops (the jump is ${j.click} x the music's own steps)`);
  }
  assert.equal(r.start, 'sneak');
  assert.ok(r.startDb > -45 && r.startDb < -22, `sneak plays, quietly (${r.startDb.toFixed(1)} dB on the bus)`);
  assert.ok(r.tensionOnBar < 0.001 || r.tensionOnBar > 0.999, `tension starts on a bar line (${r.tensionOnBar})`);
  assert.ok(r.tensionWait >= 0 && r.tensionWait < 2.45, `within one bar (${r.tensionWait} s)`);
  assert.ok(r.tensionDb > r.startDb, `tension adds to sneak (${r.startDb.toFixed(1)} -> ${r.tensionDb.toFixed(1)} dB)`);
  assert.deepEqual(r.chaseLog, ['alert', 'chase']);
  assert.ok(r.chaseDb > -40, `chase plays (${r.chaseDb.toFixed(1)} dB)`);
  assert.ok(r.ducked, 'ducked under the line');
  assert.ok(r.duckGain <= -7, `the ducking gain under a voiced line: ${r.duckGain} dB`);
  assert.ok(r.afterDuckDb - r.duckDb > 2, `a voiced line takes the heard music down (${r.afterDuckDb.toFixed(1)} -> ${r.duckDb.toFixed(1)} dB)`);
  assert.ok(r.backAfter >= 3 && r.backAfter < 7, `the chase music holds a few seconds, then gives way (${r.backAfter} s)`);
  assert.deepEqual(r.backLog, ['lost', 'sneak (after the chase)']);
  assert.deepEqual(r.endLog, ['off', 'caught']);
  assert.ok(r.endDb > -50, `the «caught» sting is heard (${r.endDb.toFixed(1)} dB)`);
  assert.deepEqual(r.stings, ['caught', 'caught', 'win', null]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('music settings: one row «Музика: 70%» with − / + (10 % a press; below 10 % = «вимк», + from «вимк» = on at its volume) and the street sounds\' switch, both languages, saved between visits; off = no music file fetched and none plays', async () => {
  const { ctx, page, errors, fetched } = await round();
  await page.evaluate(METER);
  const a = await page.evaluate(async () => {
    const wait = (ms) => new Promise((x) => setTimeout(x, ms));
    const lv = async () => { let s = 0; for (let i = 0; i < 25; i++) { s += 10 ** (window.__musicDb() / 10); await wait(30); } return 10 * Math.log10(s / 25); };
    const g = window.__game, before = await lv(), k0 = g.music.state().k;
    for (let i = 0; i < 3; i++) g.music.step(-1);
    await wait(900);
    return { vol: g.music.vol, val: document.getElementById('musicval').textContent, label: document.querySelector('[data-t="music.label"]').textContent, before, after: await lv(), k0, k1: g.music.state().k };
  });
  assert.equal(a.vol, 40);
  assert.equal(a.val, '40%');
  assert.equal(a.label, 'Музика:');
  // the gain 70 % -> 40 % is -9.7 dB exactly; the music measured over 0.75 s moves with the passage, so a looser bound
  assert.ok(Math.abs(20 * Math.log10(a.k1 / a.k0) + 9.72) < 0.1, `70 % -> 40 %: the gain ${a.k0} -> ${a.k1}`);
  assert.ok(a.before - a.after > 4, `70 % -> 40 %: quieter on the bus (${a.before.toFixed(1)} -> ${a.after.toFixed(1)} dB)`);
  assert.ok(fetched.length === 7, `the 7 music files fetched (${fetched.length})`);
  // − down to the bottom: «вимк», saved, silent
  await page.evaluate(() => { for (let i = 0; i < 4; i++) window.__game.music.step(-1); });
  await page.waitForTimeout(1200);
  const off = await page.evaluate(() => ({ db: window.__musicDb(), st: window.__game.music.state(), val: document.getElementById('musicval').textContent, dn: document.getElementById('musicdn').disabled, up: document.getElementById('musicup').disabled, street: document.getElementById('streetbtn').textContent }));
  assert.ok(off.db < -80, `off: silent (${off.db.toFixed(1)})`);
  assert.equal(off.st.base, 'none');
  assert.equal(off.st.vol, 10, 'the volume it had is kept');
  assert.equal(off.val, 'вимк');
  assert.ok(off.dn && !off.up, 'off: − greyed, + turns it on');
  assert.equal(off.street, 'Вулиця: увімк', 'the street sounds\' switch shares the row');
  await ctx.close();
  // a new visit: off and 40 % kept; English texts; not a byte of music fetched
  const b = await round({ set: { music: 'off', musicVol: 40, lang: 'en' } });
  await b.page.waitForTimeout(1500);
  const s = await b.page.evaluate(() => ({ on: window.__game.music.on, val: document.getElementById('musicval').textContent, label: document.querySelector('[data-t="music.label"]').textContent, btn: document.getElementById('streetbtn').textContent, st: window.__game.music.state() }));
  assert.equal(s.on, false);
  assert.equal(s.val, 'off');
  assert.equal(await b.page.evaluate(() => window.__game.music.vol), 40);
  assert.equal(s.label, 'Music:');
  assert.equal(s.btn, 'Street: on');
  assert.equal(s.st.base, 'none');
  assert.deepEqual(b.fetched, [], 'music off: no music file fetched');
  // + : on again at its 40 %, fetched now, plays
  await b.page.evaluate(() => window.__game.music.step(1));
  await b.page.waitForFunction(() => window.__game.music.state().base === 'sneak', null, { timeout: 15000 });
  assert.equal(b.fetched.length, 7);
  assert.equal(await b.page.evaluate(() => [window.__game.music.vol, document.getElementById('musicval').textContent].join(' ')), '40 40%');
  assert.deepEqual([...errors, ...b.errors], []);
  await b.ctx.close();
});

// The microphone (the owner's rule): a phone on the table, no headphones; the microphone hears the room plus the game's
// bus `leak` dB under it (added as power, not the louder of the two). The music runs through sneak, tension and a chase
// (with its stings) for ~20 s; the player is silent but for two probes.
const CASES = [
  { bleed: -30, leak: -30, room: -62 },
  { bleed: -34, leak: -34, room: -62 },
  { bleed: -40, leak: -40, room: -62 },
  { bleed: -34, leak: -28, room: -62, note: 'the speaker 6 dB worse than measured' },
  { bleed: -34, leak: -34, room: -50, note: 'a noisy room' },
  { bleed: -34, leak: -34, room: -62, vol: 100, note: 'music at 100 %' },
  // owner 19.12: the music is never switched off, however big the leak; the microphone then raises its boundaries above
  // the music in it (as for the guards' voices) — no noise, the floor stays, a shout is heard. A whisper is heard when it
  // is over the music in the microphone: in a -62 dB room yes; in a phone-quiet room (-85 dB) a whisper 10 dB over the
  // room is ~27 dB under the music in the microphone, which no rule can tell from it (whisperUnder: not asserted)
  { bleed: -10, leak: -10, room: -62, vol: 100, big: true, note: 'a big measured leak: the speaker at the microphone, music never off' },
  { bleed: -10, leak: -10, room: -85, floor: -85, vol: 100, big: true, whisperUnder: true, note: 'the same in a phone-quiet room' },
];
for (const [n, C] of CASES.entries()) {
  test(`music and the microphone, case ${n + 1}: calibrated leak ${C.bleed} dB, real leak ${C.leak} dB, room ${C.room} dB${C.note ? ` (${C.note})` : ''} — ${C.big ? `never off; no noise from the music, the floor moves <= 1 dB, the boundaries rise above the music, ${C.whisperUnder ? 'a shout is heard (a whisper under the music is not)' : 'a whisper and a shout are heard'}` : 'no noise from the music, the floor moves <= 1 dB, the whisper boundary stays, a whisper and a shout are heard'}`, async () => {
    const { ctx, page, errors } = await round({ ...C, headphones: false, set: C.vol ? { musicVol: C.vol } : {} });
    const r = await page.evaluate(async (C) => {
      const g = window.__game, m = g.mic, M = g.music, wait = (ms) => new Promise((x) => setTimeout(x, ms));
      const micWait = async (s) => { const t0 = m.t, w0 = performance.now(); while (m.t - t0 < s && performance.now() - w0 < 20000) await wait(20); };
      for (const q of g.guards) q.update = () => null;
      g.player.teleport(0, 2, 0);
      // the room settles first (the music is on from the round's start, at the rule's level)
      await micWait(3);
      { const w0 = performance.now(); while (Math.abs(m.floorDb - C.room) > 1.5 && performance.now() - w0 < 30000) await wait(50); }
      await micWait(1.5);
      const f0 = m.floorDb, rule = M.state().rule;
      let noises = 0; const kinds = []; window.__probeEnd = -1e9;
      const probing = () => window.__voice !== null || m.t - window.__probeEnd < 1.5;
      g.noise.on((e) => { if (e.source === 'player' && (e.kind === 'voice' || e.kind === 'shout' || e.kind === 'whisper') && !probing()) { noises++; kinds.push(`${e.kind}@${m.t.toFixed(1)}`); } });
      const out = { rule, f0, bus: -100, maxRaise: 0, levels: { quiet: 0, other: 0 }, moods: [] };
      const watch = async (s) => { const t0 = m.t; while (m.t - t0 < s) { await wait(25); out.bus = Math.max(out.bus, m.gameDb); out.maxRaise = Math.max(out.maxRaise, m.whisperEff - m.whisperDb); if (!probing()) out.levels[m.level === 'quiet' && !m.whispering ? 'quiet' : 'other']++; } out.moods.push(M.state().base + (M.state().tension ? '+t' : '')); };
      await watch(5);
      g.guards[0].state = 'investigate'; await watch(6);
      g.guards[0].state = 'chase'; await watch(6);
      g.guards[0].state = 'task'; await watch(7);
      out.floorMove = +(m.floorDb - f0).toFixed(2);
      // a whisper (+10 dB over the floor) and a shout, with the music on
      window.__voice = m.floorDb + 10; let w = false; let t = m.t; while (m.t - t < 1.2) { await wait(20); if (m.whispering) w = true; }
      window.__voice = null; window.__probeEnd = m.t; await micWait(2);
      window.__voice = -3; let sh = false; t = m.t; while (m.t - t < 1) { await wait(20); if (m.level === 'shout') sh = true; }
      window.__voice = null; window.__probeEnd = m.t;
      out.whisper = w; out.shout = sh; out.noises = noises; out.kinds = kinds;
      out.k = M.state().k;
      return out;
    }, C);
    console.log(`    case ${n + 1}: ${JSON.stringify({ rule: { cutDb: r.rule.cutDb, off: r.rule.off, bus: r.rule.bus }, k: r.k, busPeak: +r.bus.toFixed(1), floorMove: r.floorMove, maxRaise: +r.maxRaise.toFixed(2), levels: r.levels, moods: r.moods, whisper: r.whisper, shout: r.shout, noises: r.noises })}`);
    assert.equal(r.rule.risk, 'speaker');
    if (!r.rule.off) assert.deepEqual(r.moods, ['sneak', 'sneak+t', 'chase', 'sneak'], 'the music went through its moods');
    assert.equal(r.noises, 0, `no voice / whisper / shout noise from the music: ${r.kinds}`);
    assert.ok(Math.abs(r.floorMove) <= 1, `the live floor moves <= 1 dB over 24 s of music (${r.floorMove})`);
    if (C.big) {
      assert.equal(r.rule.off, false, 'never off');
      assert.ok(r.k > 0.1, `the music plays (k ${r.k})`);
      assert.ok(r.levels.other / (r.levels.quiet + r.levels.other) <= 0.05, `the bar flickers on <= 5 % of the frames (${JSON.stringify(r.levels)})`);
    } else if (C.leak <= C.bleed) {
      assert.ok(r.maxRaise <= 0.5, `the whisper boundary stays where it was (raised at most ${r.maxRaise.toFixed(2)} dB)`);
      assert.equal(r.levels.other, 0, `the bar stays «тиша» (${JSON.stringify(r.levels)})`);
    } else assert.ok(r.levels.other / (r.levels.quiet + r.levels.other) <= 0.05, `the bar flickers on <= 5 % of the frames (${JSON.stringify(r.levels)})`);
    if (!C.whisperUnder) assert.ok(r.whisper, 'a whisper is heard with the music on');
    assert.ok(r.shout, 'a shout is heard with the music on');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}

test('music and the microphone: headphones — the rule leaves the music as set (k = 1)', async () => {
  const { ctx, page, errors } = await round({ headphones: true, bleed: -60 });
  await page.waitForFunction(() => window.__game.music.state().base === 'sneak', null, { timeout: 10000 });
  const s = await page.evaluate(() => window.__game.music.state());
  assert.equal(s.rule.risk, 'headphones');
  assert.equal(s.rule.k, 1);
  assert.equal(s.k, 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// Owner 18.12 (Android, «Музика: 100%»): no music at all. The rule switched it off for every round: a phone's noise
// suppression reads its quiet room at -80…-90 dB, so «7 dB under the room» needed more than 20 dB off — with no leak even
// measured, and more at a higher volume. Owner 19.12 (v.14, a measured leak over -15 dB: «вимкнена: мікрофон чує
// динамік»): the rule never switches the music off; it makes it quieter, down to CFG.music.minBus, and the row says so.
const why = (page) => page.evaluate(() => document.getElementById('musicwhy').textContent);
test('music by default: the microphone on, a phone-quiet room (-85 dB), no «Звуки гри» measured, no headphones, 100 % — the music bus is not silent within the first 5 s of a round, and the row says «тихіше через мікрофон»', async () => {
  const { ctx, page, errors } = await round({ headphones: false, noBleed: true, floor: -85, room: -85, set: { musicVol: 100 } });
  await page.evaluate(METER);
  const r = await page.evaluate(async () => {
    const SM = await import('./src/audio/samples.js');
    const t0 = performance.now(); let peak = -200;
    while (performance.now() - t0 < 5000) { peak = Math.max(peak, window.__musicDb()); await new Promise((x) => setTimeout(x, 40)); }
    return { peak, loaded: !!SM.musicBuffer('sneak'), st: window.__game.music.state() };
  });
  console.log(`    ${JSON.stringify({ peak: +r.peak.toFixed(1), rule: r.st.rule, k: r.st.k, base: r.st.base })}`);
  assert.ok(r.loaded, 'the music\'s files are loaded');
  assert.equal(r.st.rule.risk, 'speaker');
  assert.equal(r.st.rule.measured, false);
  assert.equal(r.st.rule.off, false, 'not measured: never off');
  assert.ok(r.peak > -45, `the music bus is heard in the first 5 s (peak ${r.peak.toFixed(1)} dBFS)`);
  assert.ok(r.st.rule.cutDb >= 1, 'made quieter');
  assert.equal(await why(page), '· грає тихіше через мікрофон');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('music and a MEASURED leak that is very high (the speaker right at the microphone, -10 dB, music 100 %): never off — 10 s of the speakers carry the music; with the guards awake and the player silent, 0 noise events and 0 guard reactions; the row says «тихіше через мікрофон» (English «quieter because of the mic»)', async () => {
  for (const lang of ['uk', 'en']) {
    const { ctx, page, errors } = await round({ headphones: false, bleed: -10, leak: -10, room: -62, set: { lang, musicVol: 100 } });
    await page.evaluate(() => {
      const g = window.__game; window.__heard = []; window.__states = new Set();
      g.noise.on((e) => { if (e.source === 'player') window.__heard.push(e.kind); });
      window.__watch = setInterval(() => { for (const q of g.guards) window.__states.add(q.state); }, 50);
    });
    const r = await output10s(page);
    const w = await page.evaluate(() => ({ heard: window.__heard, states: [...window.__states] }));
    console.log(`    ${lang}: ${JSON.stringify({ speakers: r.speakers, music: r.music, musicMin: r.musicMin, step: r.step, rule: { cutDb: r.rule.cutDb, off: r.rule.off, cap: r.rule.cap }, status: r.status, ...w })}`);
    assert.equal(r.rule.measured, true);
    assert.equal(r.rule.off, false, 'never off');
    assert.ok(r.speakers > -45, `the speakers carry the music for 10 s: ${r.speakers} dBFS`);
    assert.ok(r.musicMin > -70, `never silent (lowest ${r.musicMin} dBFS)`);
    assert.deepEqual(w.heard, [], 'no noise from the player while silent');
    assert.ok(!w.states.some((x) => ['react', 'glance', 'investigate', 'look', 'hunt', 'chase'].includes(x)), `no guard reaction: ${w.states}`);
    assert.equal(r.status, 'quieter');
    assert.equal(await why(page), lang === 'uk' ? '· грає тихіше через мікрофон' : '· playing, quieter because of the mic');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('music in headphones with a phone-quiet room: as set (k = 1), the row says «· грає»', async () => {
  const { ctx, page, errors } = await round({ headphones: true, floor: -85, room: -85, set: { musicVol: 100 } });
  await page.waitForFunction(() => window.__game.music.state().base === 'sneak', null, { timeout: 10000 });
  const s = await page.evaluate(() => window.__game.music.state());
  assert.equal(s.rule.risk, 'headphones');
  assert.equal(s.rule.k, 1, 'the rule takes nothing off');
  await page.waitForFunction(() => window.__game.music.state().status === 'playing', null, { timeout: 5000 });
  assert.ok(Math.abs(s.k - (100 / 70) ** 2) < 0.01, `100 % as set (${s.k})`);
  assert.equal(await why(page), '· грає');
  assert.deepEqual(errors, []);
  await ctx.close();
});

// Owner 19.12 (Android, v.13): still no music. End to end, as a new player: the real «Грати» (a tap), no calibration, no
// word about headphones; 10 s of the game's output (the shared bus) and the music's own bus, against a guard's step.
// Then a phone that WAS calibrated the way an Android reads: a quiet room at -80 dB, «Звуки гри» measured the speaker
// at -30 dB in the microphone — v.13 turned the music off there; it must play (quieter) and say so.
async function output10s(page) {
  return page.evaluate(async () => {
    const A = await import('./src/audio/audio.js'), c = A.audioContext(), mus = c.createAnalyser(); mus.fftSize = 2048; A.musicBus().connect(mus);
    const b = new Float32Array(2048), rms = () => { mus.getFloatTimeDomainData(b); let s = 0; for (const x of b) s += x * x; return 10 * Math.log10(s / b.length + 1e-12); };
    const pw = (l) => 10 * Math.log10(l.reduce((s, x) => s + 10 ** (x / 10), 0) / l.length);
    const music = [], game = [], spk = []; const t0 = performance.now();
    while (performance.now() - t0 < 10000) { music.push(rms()); game.push(A.gameBusDb()); spk.push(window.__speakersDb()); await new Promise((x) => setTimeout(x, 100)); }
    // a guard's step 2 m away, measured on the shared bus the same way (its loudest moment)
    const v = new A.Voice3D(1, true); A.setListener(0, 1.6, 0, 0); v.setPos(0, 0.1, -2); v.setOccluded(false);
    let step = -120; A.playStep(v, 1); const t1 = performance.now();
    while (performance.now() - t1 < 500) { step = Math.max(step, A.gameBusDb()); await new Promise((x) => setTimeout(x, 10)); }
    v.dispose();
    const st = window.__game.music.state();
    return { speakers: +pw(spk).toFixed(1), music: +pw(music).toFixed(1), musicMin: +Math.min(...music.slice(10)).toFixed(1), game: +pw(game).toFixed(1), step: +step.toFixed(1), status: st.status, why: document.getElementById('musicwhy').textContent, rule: st.rule, base: st.base };
  });
}
test('music end to end (owner 19.12): a new player through the real menu («Пізніше», «Грати», «Грати»; no calibration, nothing said about headphones) — 10 s of what reaches the speakers: the music is there from the first second, it is most of the output, and the row says «· грає»', async () => {
  const ctx = await newContext(browser, LAND, { menu: true });
  await ctx.addInitScript(SPEAKERS);
  const { page, errors } = await open(ctx, base);
  await page.getByRole('button', { name: S_LATER }).click({ timeout: 5000 }).catch(() => {});   // the microphone's offer, when it shows
  await page.getByRole('button', { name: 'Грати', exact: true }).first().click();
  await page.waitForSelector('#start[data-ready]', { state: 'attached', timeout: 30000 });
  await page.locator('#start').click();
  await page.waitForFunction(() => window.__game.playing, null, { timeout: 20000 });
  const r = await output10s(page);
  console.log(`    ${JSON.stringify(r)}`);
  assert.equal(r.status, 'playing');
  assert.equal(r.why, '· грає');
  assert.ok(r.music > -45, `the music bus over 10 s: ${r.music} dBFS`);
  assert.ok(r.musicMin > -70, `never silent after the first second (lowest ${r.musicMin} dBFS)`);
  assert.ok(r.speakers > -45, `the speakers carry it: ${r.speakers} dBFS`);
  assert.ok(r.speakers >= r.music - 1, `the music is in what the speakers play (${r.speakers} vs ${r.music})`);
  assert.deepEqual(errors, []);
  await ctx.close();
});
test('music end to end: an Android calibrated as it reads (noise suppression: room -85 dB, «Звуки гри» measured -30 dB, the microphone on, a speaker, music 100 %) — v.13 switched the music off here (cap -47 < -46); now it plays, quieter, from the speakers, and the row says «· грає тихіше через мікрофон»', async () => {
  const { ctx, page, errors } = await round({ headphones: false, bleed: -30, floor: -85, room: -85, set: { musicVol: 100 } });
  const r = await output10s(page);
  console.log(`    ${JSON.stringify(r)}`);
  assert.equal(r.rule.measured, true);
  assert.equal(r.rule.off, false);
  assert.equal(r.status, 'quieter');
  assert.equal(r.why, '· грає тихіше через мікрофон');
  assert.ok(r.music > -55, `heard: ${r.music} dBFS on its bus`);
  assert.ok(r.speakers > -55, `from the speakers: ${r.speakers} dBFS`);
  assert.deepEqual(errors, []);
  await ctx.close();
});
