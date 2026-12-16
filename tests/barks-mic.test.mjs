// The guard's voice must not wake the guard (plan 2026-12-12-real-sounds-v2-voice §В.5, PR 2). A phone on the table,
// no headphones: the microphone hears the room and the game's own sound from the speaker (the bus, `leak` dB under it).
// Petrovych stands 1 m from the player and says his lines through his own voice (the real chain: Voice3D, HRTF, the
// bus); Zoya's hints «in the earpiece». The player is silent, except for the probes: a whisper 1 s after a line (must be
// heard) and a shout in the middle of a line (must be heard).
//
// Cases: the leak the calibration measured (cal.bleed) -30 / -34 / -40 dB, and a speaker 6 dB worse than measured; a
// quiet room (-62 dB) and a noisy one (-50 dB). Each case says 8 lines; together they say all 24 at least once.
import assert from 'node:assert/strict';
import { newContext } from './harness.mjs';
import { browser, open, test, MIC_CAL, micPhone, micOn, base } from './runner.mjs';

const CASES = [
  { bleed: -30, leak: -30, room: -62 },
  { bleed: -34, leak: -34, room: -62 },
  { bleed: -40, leak: -40, room: -62 },
  { bleed: -34, leak: -28, room: -62, note: 'the speaker 6 dB worse than measured' },
  { bleed: -34, leak: -34, room: -50, note: 'a noisy room' },
];

for (const [n, C] of CASES.entries()) {
  test(`voiced lines and the microphone (§В.5), case ${n + 1}: calibrated leak ${C.bleed} dB, real leak ${C.leak} dB, room ${C.room} dB${C.note ? ` (${C.note})` : ''} — the player silent: no voice / whisper / shout noise, the floor moves <= 1 dB, the whisper boundary back within 0.6 s; a whisper 1 s after a line is heard, a shout during a line is heard`, async () => {
    const ctx = await newContext(browser, micPhone);
    await ctx.addInitScript((cal) => localStorage.setItem('nocturne.mic', JSON.stringify(cal)), { ...MIC_CAL, bleed: C.bleed });
    const { page, errors } = await open(ctx, base);
    const cdp = await ctx.newCDPSession(page);
    await micOn(page, cdp);
    // the test's microphone from the first moment (Chromium's fake device beeps: those beeps are not the game's)
    await page.evaluate((C) => { window.__voice = null; window.__game.mic.feed = (mm) => window.__voice ?? Math.max(C.room + (Math.random() - 0.5) * 2, mm.gameDb + C.leak); }, C);
    await page.waitForSelector('#start[data-ready]', { state: 'attached' });
    await page.evaluate(() => { const g = window.__game; g.newRound(); g.playing = true; });
    await page.waitForFunction(() => window.__game.playing);
    const r = await page.evaluate(async ({ C, n }) => {
      const g = window.__game, m = g.mic, P = g.patrol;
      const A = await import('./src/audio/audio.js'), L = await import('./src/audio/voiceList.js'), VL = await import('./src/audio/voiceLang.js'), K = await import('./src/config/index.js'), SM = await import('./src/audio/samples.js');
      SM.setVoiceSpeakers(null); await SM.loadSamples();   // every guard's voice (the dacha's page loads only Petrovych's)
      // the microphone: the room, or the game's sound from the speaker, or the player's probe
      window.__voice = null;
      m.feed = (mm) => window.__voice ?? Math.max(C.room + (Math.random() - 0.5) * 2, mm.gameDb + C.leak);
      // the guard stands still 1 m in front of the player (its voice placed there), the round's clock held
      g.player.teleport(0, 2, 0);
      for (const q of g.guards) q.update = () => null;
      P.x = 0; P.z = 1; P.voice.setPos(0, 1.6, 1); P.voice.setOccluded(false);
      A.setListener(0, 1.6, 2, 0);
      // the player's noises while the player is silent: no probe on and none in the last 1.5 s (a probe's own noises do not count)
      let noises = 0; const kinds = []; window.__probeEnd = -1e9;
      const probing = () => window.__voice !== null || m.t - window.__probeEnd < 1.5;
      g.noise.on((e) => { if (e.source === 'player' && (e.kind === 'voice' || e.kind === 'shout' || e.kind === 'whisper') && !probing()) { noises++; kinds.push(`${e.kind}@${m.t.toFixed(1)}`); } });
      const probeOff = () => { window.__voice = null; window.__probeEnd = m.t; };
      const lines = [];
      for (const [who, p] of Object.entries(L.VOICES)) for (const [st, l] of Object.entries(p.lines)) l.forEach((_, i) => lines.push([who, st, i]));
      for (const [who, x] of Object.entries(L.SMALL)) for (const role of Object.keys(x.roles)) lines.push([who, role, -1]);   // the small sounds too
      // the 5 cases x 8 lines spread over every voice (Petrovych, Valera, Zhora, Zoya, the small sounds)
      const mine = Array.from({ length: 8 }, (_, k) => lines[Math.floor(((n * 8 + k) * lines.length) / 40) % lines.length]);
      const wait = (ms) => new Promise((x) => setTimeout(x, ms));
      const micWait = async (s) => { const t0 = m.t, w0 = performance.now(); while (m.t - t0 < s && performance.now() - w0 < 20000) await wait(20); };
      // the live floor settles in the room (a noisy room: from the calibrated -62 up to its own level; no line yet)
      await micWait(2.5);
      { const w0 = performance.now(); while (Math.abs(m.floorDb - C.room) > 1.5 && performance.now() - w0 < 30000) await wait(50); }
      await micWait(1.5); noises = 0; kinds.length = 0;   // counted from here: the lines
      const out = { lines: [], floorMoves: [], back: [], whispers: 0, whisperTries: 0, shouts: 0, shoutTries: 0, levels: { quiet: 0, other: 0 }, bus: -100 };
      for (const [k, [who, st, i]] of mine.entries()) {
        const f0 = m.floorDb, p = i < 0 ? L.SMALL[who] : L.VOICES[who];
        const h = A.playVoiceLine(p.radio ? null : P.voice, i < 0 ? L.smallFile(who, st) : L.voiceFile(VL.voiceLang(), who, st, i), p.gain, p.radio ? K.CFG.barks.radio : null);
        if (!h) { out.lines.push(`${who}.${st}.${i}: not played`); continue; }
        out.lines.push(`${who}.${st}.${i}`);
        const shoutProbe = k % 2 === 1;
        const tEnd = m.t + h.dur;
        let shoutSeen = false;
        while (m.t < tEnd) {
          await wait(20);
          out.bus = Math.max(out.bus, m.gameDb);
          if (shoutProbe && window.__voice === null && !shoutSeen && out.shoutTries < Math.ceil((k + 1) / 2) && m.t > tEnd - h.dur / 2) { window.__voice = -3; out.shoutTries++; }
          if (window.__voice === -3 && m.level === 'shout') shoutSeen = true;
          if (!probing()) out.levels[m.level === 'quiet' && !m.whispering ? 'quiet' : 'other']++;
        }
        if (shoutProbe) { const t1 = m.t; while (!shoutSeen && m.t - t1 < 0.6) { await wait(20); if (m.level === 'shout') shoutSeen = true; } if (shoutSeen) out.shouts++; probeOff(); await micWait(3.5); }   // the floor's 5 s window refills with the room after a shout (it does not learn a shout)
        else {
          // after a line (no probe in it): the whisper boundary back on the player's own (within 0.6 s), the floor where it was
          const t1 = m.t; let back = null;
          while (m.t - t1 < 2) { await wait(20); if (back === null && m.whisperEff - m.whisperDb <= 0.5) back = m.t - tEnd; if (m.t - t1 < 1) out.levels[m.level === 'quiet' && !m.whispering ? 'quiet' : 'other']++; if (m.t - t1 >= 1 && back !== null) break; }
          out.back.push(back === null ? 99 : +back.toFixed(2));
          out.floorMoves.push(+Math.abs(m.floorDb - f0).toFixed(2));
        }
        // a whisper (+10 dB over the room's floor) 1 s after the line: heard
        out.whisperTries++;
        window.__voice = m.floorDb + 10;
        let w = false; const t2 = m.t;
        while (m.t - t2 < 1.2) { await wait(20); if (m.whispering) w = true; }
        probeOff();
        if (w) out.whispers++;
        await micWait(2.5);
      }
      out.noises = noises; out.kinds = [...new Set(kinds)];
      // the probes make noise of their own (a whisper, a shout): only the rest counts as «the guard's voice taken for the player»
      return out;
    }, { C, n });
    console.log(`    case ${n + 1}: ${JSON.stringify({ bus: +r.bus.toFixed(1), back: r.back, floorMoves: r.floorMoves, whispers: `${r.whispers}/${r.whisperTries}`, shouts: `${r.shouts}/${r.shoutTries}`, levels: r.levels, noises: r.noises, kinds: r.kinds })}`);
    assert.equal(r.lines.filter((l) => /not played/.test(l)).length, 0, `every line played: ${r.lines}`);
    assert.ok(r.bus > -45, `the lines were loud on the bus (${r.bus.toFixed(1)} dB)`);
    // the bar: «тиша» while the guard speaks when the calibration is right; a speaker louder than calibrated may flicker
    // the bar (reported), but the guard never hears it (no noise, the floor stays)
    if (C.leak <= C.bleed) assert.equal(r.levels.other, 0, `the player silent: the microphone bar stays «тиша» while the guard speaks (${JSON.stringify(r.levels)})`);
    else assert.ok(r.levels.other / (r.levels.quiet + r.levels.other) <= 0.05, `the bar flickers on <= 5 % of the frames (${JSON.stringify(r.levels)})`);
    assert.equal(r.noises, 0, `no voice / whisper / shout noise from the guard's lines (the guard would come): ${r.kinds}`);
    for (const d of r.floorMoves) assert.ok(d <= 1.0, `the live floor moves <= 1 dB over a line: ${r.floorMoves}`);
    for (const b of r.back) assert.ok(b <= 0.6, `the whisper boundary back within 0.6 s of a line's end: ${r.back}`);
    assert.ok(r.whispers / r.whisperTries >= 0.95, `a whisper 1 s after a line is heard (${r.whispers}/${r.whisperTries})`);
    assert.equal(r.shouts, r.shoutTries, `a shout during a line is heard every time (${r.shouts}/${r.shoutTries})`);
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
