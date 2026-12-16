// The voiced lines (PR 2, plan 2026-12-12-real-sounds-v2-voice §В): the files and their texts, the rules of who says what
// and when (src/audio/barks.js), and in the game: the table «state × cause», the subtitles, the voice's language, a
// friend's line, Zoya's hints, a guard with no pack, the level on the bus. The microphone: tests/barks-mic.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { newContext, ROOT } from './harness.mjs';
import { installBusMeter } from './busMeter.mjs';
import { VERSION, browser, open, test, base } from './runner.mjs';
import { VOICES, VOICE_DIR, VOICE_LANGS, allVoiceFiles } from '../src/audio/voiceList.js';
import { Barks, causeOf } from '../src/audio/barks.js';
import { barks as CFGB } from '../src/config/voice.js';
import uk from '../src/i18n/uk.js';
import en from '../src/i18n/en.js';

test('voiced lines: every file of both languages is there, decodable size, a licence row; its text in both languages; in the worker\'s list and the zip; make-voice --check; all the game\'s sound <= 2.5 MB', async () => {
  for (const f of allVoiceFiles()) {
    const p = join(ROOT, VOICE_DIR, f);
    assert.ok(existsSync(p), p);
    assert.ok(statSync(p).size > 2000, `${f}: ${statSync(p).size} bytes`);
  }
  const files = readdirSync(join(ROOT, VOICE_DIR), { recursive: true }).filter((f) => f.endsWith('.mp3')).map((f) => f.split('\\').join('/')).sort();
  assert.deepEqual(files, allVoiceFiles().sort(), 'no file the list does not name');
  const lic = readFileSync(join(ROOT, VOICE_DIR, 'LICENSES.md'), 'utf8');
  for (const f of files) assert.match(lic, new RegExp(`\\| ${f.replace(/[.]/g, '\\.')} \\|`), `${f}: a licence row`);
  assert.match(lic, /ElevenLabs/);
  // the texts: one per line, in both languages, the same count as the pack
  for (const [who, p] of Object.entries(VOICES)) for (const [st, l] of Object.entries(p.lines)) for (const S of [uk, en]) {
    const t = S.voice[who] && S.voice[who][st];
    assert.ok(Array.isArray(t) && t.length === l.length && t.every((x) => typeof x === 'string' && x.length > 1), `${who}.${st}: ${JSON.stringify(t)}`);
  }
  assert.equal(uk.voice.petrovych.hears[1], 'Миші так не тупають.');
  assert.equal(en.voice.petrovych.alarm[1], 'Mice don’t scream!');
  execFileSync('node', [join(ROOT, 'tools/make-voice.mjs'), '--check']);
  const sw = readFileSync(join(ROOT, 'sw.js'), 'utf8');
  for (const f of files) assert.ok(sw.includes(`"./${VOICE_DIR}${f}?v=${VERSION}"`), `sw.js lists ${f}`);
  // the budget (owner, 14.12): what one player loads — the sounds, one language's lines, the small sounds — <= 2.5 MB;
  // everything in the itch.io zip (both languages) <= 3.5 MB
  const size = (d) => readdirSync(join(ROOT, d), { recursive: true }).filter((f) => f.endsWith('.mp3')).reduce((s, f) => s + statSync(join(ROOT, d, f)).size, 0);
  const total = size('audio'), MB = 1024 * 1024;
  for (const lang of VOICE_LANGS) {
    const one = total - VOICE_LANGS.filter((l) => l !== lang).reduce((s, l) => s + size(`${VOICE_DIR}${l}`), 0);
    assert.ok(one <= 2.5 * MB, `${lang}: ${(one / 1024).toFixed(0)} KB <= 2.5 MB`);
  }
  assert.ok(total <= 3.5 * MB, `all the game's sound ${(total / 1024).toFixed(0)} KB <= 3.5 MB`);
});

test('the rules (src/audio/barks.js): the cause picks the line («Миші так не тупають.» for steps, «Миші не кричать!» for a shout, «Тут стояло…» only for a missing item); 2.5 s between lines; a state\'s own pause; never the same line twice in a row nor within 45 s; jokes <= 2 a round; a more important line cuts, a lesser one waits 1.5 s or is dropped; all lines of a state come round', () => {
  let seed = 7; const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const B = new Barks(CFGB, rand), dur = () => 1.5;
  // the cause
  assert.equal(causeOf('run'), 'step'); assert.equal(causeOf('drop'), 'quiet'); assert.equal(causeOf('shout'), 'shout');
  let r = B.request('petrovych', 'hears', 'step', 0, dur);
  assert.deepEqual(r, { i: 1, cut: false }, 'steps: «Миші так не тупають.»');
  // within the gap: waits (or is dropped when the gap is longer than the wait)
  assert.equal(B.request('petrovych', 'searching', '', 0.5, dur), null, 'still playing + 2.5 s after: too long to wait');
  assert.equal(B.request('petrovych', 'searching', '', 2.8, dur), 'wait', 'the gap ends within 1.5 s: it waits');
  assert.equal(B.update(3.5), null, 'not yet (the line ended at 1.5 s, the gap at 4.0 s)');
  const q = B.update(4.05);
  assert.equal(q && q.state, 'searching', 'its turn');
  r = B.request(q.who, q.state, q.cause, 4.05, dur);
  assert.ok(r && r.i >= 0 && r.i !== 2, `searching with no cause: not the missing-item line (${JSON.stringify(r)})`);
  B.reset(100);
  r = B.request('petrovych', 'hears', 'quiet', 100, dur);
  assert.ok(r && (r.i === 0 || r.i === 2), `a quiet noise: «Шкребеться… Миші?» or «Кіт?..» (${JSON.stringify(r)})`);
  assert.equal(B.request('petrovych', 'hears', 'quiet', 104.5, dur), null, 'hears: 6 s apart');
  r = B.request('petrovych', 'hears', 'quiet', 106.1, dur);
  assert.ok(r && (r.i === 0 || r.i === 2), JSON.stringify(r));
  const first = B.log[0].i;
  assert.notEqual(r.i, first, 'never the same line twice in a row');
  // a quiet noise after both quiet lines were said: not the joke for steps, nothing (within 45 s)
  assert.equal(B.request('petrovych', 'hears', 'quiet', 112.2, dur), null, 'both quiet lines said within 45 s: silent rather than a joke for another cause');
  // the shout: «Миші не кричать!», a missing item: «Тут стояло…»
  B.reset(200);
  assert.deepEqual(B.request('petrovych', 'alarm', 'shout', 200, dur), { i: 1, cut: false });
  assert.deepEqual(B.request('petrovych', 'searching', 'missing', 204, dur), { i: 2, cut: false });
  // jokes: at most 2 a round
  B.reset(300);
  assert.equal(B.request('petrovych', 'hears', 'step', 300, dur).i, 1);
  assert.equal(B.request('petrovych', 'alarm', 'shout', 310, dur).i, 1);
  B.lineT.clear(); B.lastLine = '';
  const third = B.request('petrovych', 'hears', 'step', 320, dur);
  assert.ok(third && third.i !== 1, `a third joke in the round: a plain line instead (${JSON.stringify(third)})`);
  assert.equal(B.jokes, 2);
  // the same line: not within 45 s
  B.reset(400);
  assert.equal(B.request('petrovych', 'catches', '', 400, dur).i !== undefined, true);
  const c1 = B.log[0].i;
  const c2 = B.request('petrovych', 'catches', '', 410, dur);
  assert.ok(c2 && c2.i !== c1, 'the other catch line');
  assert.equal(B.request('petrovych', 'catches', '', 420, dur), null, 'both said within 45 s');
  assert.ok(B.request('petrovych', 'catches', '', 446, dur), '45 s later: again');
  // priority: the chase cuts a calm line; a calm line waits for the chase and is dropped after 1.5 s
  B.reset(500);
  assert.deepEqual(B.request('petrovych', 'calm', '', 500, () => 3), { i: B.log[0].i, cut: false });
  const cut = B.request('petrovych', 'chase', 'seen', 501, dur);
  assert.equal(cut.cut, true, 'the chase cuts the calm line');
  assert.equal(B.request('petrovych', 'givesUp', '', 501.5, dur), null, 'it could start only at 505 (the chase ends at 502.5, then 2.5 s): dropped');
  assert.equal(B.request('petrovych', 'givesUp', '', 504, dur), 'wait', 'it can start within 1.5 s: it waits');
  assert.equal(B.update(504.5), null, 'not yet');
  assert.equal((B.update(505.05) || {}).state, 'givesUp', 'its turn');
  // «catches» goes even right after another line, and cuts it
  assert.ok(B.request('petrovych', 'searching', '', 505.05, dur));
  assert.equal(B.request('petrovych', 'catches', '', 505.2, dur).cut, true);
  // every line of a state comes round (the bag), none twice in a row
  B.reset(600); const seen = new Set(); let last = -1, t = 600;
  for (let k = 0; k < 9; k++) { t += 46; const x = B.request('petrovych', 'chase', 'seen', t, dur); assert.notEqual(x.i, last); seen.add(x.i); last = x.i; }
  assert.equal(seen.size, 3, 'all three chase lines');
  // no pack: nothing (the game plays the old grunt for such a guard)
  assert.equal(B.request('gena', 'hears', 'step', t + 100, dur), null);
  // Valera and Zhora (14.12): the same table — steps get their own line, a shout its own, a missing item its own
  B.reset(800);
  assert.deepEqual(B.request('valera', 'hears', 'step', 800, dur), { i: 1, cut: false }, 'Valera, steps: «Хтось тупцяє. Жоро, це ти?»');
  assert.deepEqual(B.request('zhora', 'alarm', 'shout', 810, dur), { i: 1, cut: false }, 'Zhora, a shout: «Валеро, це верещав не я!»');
  assert.deepEqual(B.request('zhora', 'searching', 'missing', 830, dur), { i: 2, cut: false }, 'Zhora, an item gone: «…не кавоварка.»');
});

// a round on the dacha with the guard working; the voices' state and the subtitles
async function voicedRound(url, opts = {}) {
  const ctx = await newContext(browser, opts.ctx);
  if (opts.init) await ctx.addInitScript(opts.init[0], opts.init[1]);
  await ctx.addInitScript(installBusMeter);
  const { page, errors } = await open(ctx, url);
  await page.waitForSelector('#start[data-ready]', { state: 'attached' });
  await page.evaluate(() => { const g = window.__game; g.newRound(); g.playing = true; g.player.teleport(0, -2.5, 0); g.sim(0.3); });
  return { ctx, page, errors };
}

test('in the game: steps near Petrovych → «Петрович: Миші так не тупають.» in his voice (from his place); a shout → «Миші не кричать!»; seen → a chase line; caught → a catch line; subtitles stay while a line is said; a calm line only near a player; the start line «Ну що, хато…» voiced', async () => {
  const { ctx, page, errors } = await voicedRound(base);
  const r = await page.evaluate(async () => {
    const g = window.__game, P = g.patrol, out = {};
    const { G } = await import('./src/systems/state.js'), S = await import('./src/audio/samples.js');
    const calm = () => { P.interrupt(); P.state = 'task'; P.queue.length = 0; P.queue.push({ type: 'wait', t: 999, label: 'test' }); g.alert.reset(); };
    calm(); g.player.teleport(P.x + 6, P.z, 0);
    const v0 = S.sampleState.voiced;
    g.noise.emit(P.x + 3, P.z, 12, 'step'); g.sim(0.05);
    out.step = { line: g.guardLine, t: g.guardLineT, file: S.sampleState.lastVoice, played: S.sampleState.voiced - v0, state: P.state };
    // a shout heard from afar (not the full alarm): «Миші не кричать!»
    for (let i = 0; i < 40; i++) g.sim(0.25);
    calm(); g.player.teleport(P.x + 10, P.z, 0);
    P.heardShout(P.x + 8, P.z); g.sim(0.05);
    out.shout = g.guardLine;
    out.log = G.voices.state().log;
    return out;
  });
  assert.equal(r.step.line, 'Петрович: Миші так не тупають.');
  assert.equal(r.step.played, 1, 'played once, in his voice');
  assert.equal(r.step.file, 'uk/petrovych-hears-2.mp3', 'the Ukrainian file (the game\'s language)');
  assert.ok(r.step.t >= 3.5, `the subtitle stays >= 3.5 s (${r.step.t})`);
  assert.equal(r.shout, 'Петрович: Миші не кричать!', JSON.stringify(r.log));
  // seen and caught
  const c = await page.evaluate(async () => {
    const g = window.__game, P = g.patrol, out = { lines: [] };
    g.newRound(); g.playing = true; g.player.teleport(0, -2.5, 0); g.sim(0.3);   // a fresh round (the last one may be over)
    g.alert.reset(); P.interrupt(); P.state = 'task';
    g.player.teleport(P.x, P.z + 3, Math.PI); P.yaw = 0;
    P.startChase(g.player); g.sim(0.05); out.chase = g.guardLine;   // (the full alarm's radio call is written only: it waits)
    g.player.teleport(P.x + 0.2, P.z, 0);   // it reaches you
    for (let i = 0; i < 20 && g.caughtT < 0; i++) { g.sim(0.05); }
    out.caught = g.guardLine; out.caughtT = g.caughtT;
    return out;
  });
  assert.match(c.chase, /^Петрович: (Стій! Чай же холоне!|Постав, де стояло!|Не тупай! Хату розбудиш!)$/);
  assert.ok(c.caughtT >= 0, 'caught');
  assert.match(c.caught, /^Петрович: (То це ти — мій кіт\?|Є! Чаю хочеш\?)$/);
  // a calm line: only within 12 m of a player, and not in the round's first 30 s
  const calm = await page.evaluate(async () => {
    const g = window.__game, P = g.patrol, S = await import('./src/audio/samples.js');
    g.newRound(); g.playing = true; g.sim(0.3);
    P.interrupt(); P.state = 'task'; P.queue.length = 0; P.queue.push({ type: 'wait', t: 999, label: 'test' }); P.update = () => null;
    g.player.teleport(P.x + 20, P.z, 0);
    const v0 = S.sampleState.voiced;
    for (let i = 0; i < 140; i++) g.sim(0.5);   // 70 s far away
    const far = S.sampleState.voiced - v0;
    // near: a calm line once the calm pause (90 s) after the start line — itself a calm line — is over
    g.player.teleport(P.x + 5, P.z, 0);
    let waited = 0; while (S.sampleState.voiced - v0 === far && waited < 120) { g.sim(0.5); waited += 0.5; }
    return { far, near: S.sampleState.voiced - v0, line: g.guardLine, waited };
  });
  assert.equal(calm.far, 1, `far away: only the start line «Ну що, хато, подрімаємо?» (story.js), no calm line (${calm.far})`);
  assert.ok(calm.near >= 2, `near: a calm line (${JSON.stringify(calm)})`);
  assert.match(calm.line, /^Петрович: /);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// The owner's phone (14.12): Petrovych's subtitle showed but his voice was not heard. A line went the steps' way — behind
// a wall -12 dB and nothing over 650 Hz, far off the inverse fall-off — 25–30 dB under the line right by you: silent on a
// phone speaker. Now a line has its own gentler path (CFG.barks.speech). This fails if a guard's subtitle shows while its
// file is loaded and nothing (or next to nothing) comes out of the speakers.
test('a subtitle means a sound: a guard\'s line with its file loaded plays on the bus, near and far, in the open and behind a wall — never more than 16 dB under the same line said right by you, never louder than it; no line is silent', async () => {
  const { ctx, page, errors } = await voicedRound(base);
  const r = await page.evaluate(async () => {
    const g = window.__game, P = g.patrol, A = await import('./src/audio/audio.js'), S = await import('./src/audio/samples.js'), { G } = await import('./src/systems/state.js');
    A.unlockAudio(); await new Promise((x) => setTimeout(x, 300));
    P.interrupt(); P.state = 'task'; P.queue.length = 0; P.queue.push({ type: 'wait', t: 999, label: 'test' }); P.update = () => null;
    const out = { cases: {} }, silent0 = S.sampleState.voiceSilent;
    for (const [name, d, wall] of [['near', 1, false], ['6 m', 6, false], ['10 m', 10, false], ['near, a wall', 1, true], ['6 m, a wall', 6, true], ['12 m, a wall', 12, true]]) {
      g.newRound(); g.playing = true; g.sim(0.05); g.alert.reset();
      g.player.teleport(P.x + d, P.z, Math.PI / 2); g.sim(0.05);
      P.voice.setOccluded(wall); await new Promise((x) => setTimeout(x, 250));
      const v0 = S.sampleState.voiced; let said;
      const m = await window.__busMeter.measure(() => { said = G.voices.bark(P.env, 'searching', '', { line: 0 }); }, 2600);
      out.cases[name] = { said, played: S.sampleState.voiced - v0, line: g.guardLine, db: +m.peak.toFixed(1), file: S.sampleState.lastVoice };
    }
    out.silent = S.sampleState.voiceSilent - silent0;
    return out;
  });
  const near = r.cases.near.db;
  console.log(`    ${Object.entries(r.cases).map(([k, c]) => `${k} ${c.db} dB`).join(' · ')}`);
  for (const [k, c] of Object.entries(r.cases)) {
    assert.equal(c.said, 'said', `${k}: the line is said (${JSON.stringify(c)})`);
    assert.match(c.line, /^Петрович: /, `${k}: its subtitle`);
    assert.equal(c.played, 1, `${k}: its file played (${c.file})`);
    assert.ok(c.db >= near - 16, `${k}: ${c.db} dB is more than 16 dB under the line right by you (${near} dB): not heard on a phone`);
    // (right by you the head's shape (HRTF) takes 1–3 dB off a voice from below the ears; the fall-off itself never adds)
    assert.ok(c.db <= near + 3.5, `${k}: ${c.db} dB louder than right by you (${near} dB): the microphone test covers only that`);
  }
  assert.ok(near >= -30, `right by you: ${near} dB`);
  assert.equal(r.silent, 0, 'no subtitle without its sound');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('«Мова голосу»: as the game (UK game → UK voice, EN game → EN voice); English game + Ukrainian voice = Ukrainian file, English subtitle; saved; the start button waits for the new pack', async () => {
  // an English game, the voice as the game
  let { ctx, page, errors } = await voicedRound(base + '?lang=en');
  const en1 = await page.evaluate(async () => {
    const g = window.__game, P = g.patrol, S = await import('./src/audio/samples.js');
    P.interrupt(); P.state = 'task'; P.queue.length = 0; g.alert.reset(); g.player.teleport(P.x + 6, P.z, 0);
    g.noise.emit(P.x + 3, P.z, 12, 'step'); g.sim(0.05);
    return { line: g.guardLine, file: S.sampleState.lastVoice, sel: document.getElementById('voicelang').value };
  });
  assert.deepEqual(en1, { line: 'Petrovych: Mice don’t stomp.', file: 'en/petrovych-hears-2.mp3', sel: 'game' });
  // the setting: Ukrainian voice
  const sw = await page.evaluate(async () => {
    const sel = document.getElementById('voicelang'), st = document.getElementById('start');
    // the header's button goes round: as the game → УКР
    const btn = document.getElementById('voicelangbtn'), t0 = btn.textContent;
    btn.click();
    const during = st.disabled, t1 = btn.textContent;
    const S = await import('./src/audio/samples.js'); await S.loadSamples();
    await new Promise((r) => setTimeout(r, 50));
    return { during, after: st.disabled, saved: localStorage.getItem('nocturne.voiceLang'), t0, t1, sel: sel.value };
  });
  assert.equal(sw.during, true, 'the start button waits for the Ukrainian pack');
  assert.equal(sw.after, false);
  assert.equal(sw.saved, '"uk"');
  assert.deepEqual([sw.t0, sw.t1, sw.sel], ['Voice: as game', 'Voice: УКР', 'uk'], 'the button says the choice');
  const en2 = await page.evaluate(async () => {
    const g = window.__game, P = g.patrol, S = await import('./src/audio/samples.js');
    g.newRound(); g.playing = true; g.sim(0.3);
    P.interrupt(); P.state = 'task'; P.queue.length = 0; g.alert.reset(); g.player.teleport(P.x + 6, P.z, 0);
    g.noise.emit(P.x + 3, P.z, 12, 'step'); g.sim(0.05);
    return { line: g.guardLine, file: S.sampleState.lastVoice };
  });
  assert.deepEqual(en2, { line: 'Petrovych: Mice don’t stomp.', file: 'uk/petrovych-hears-2.mp3' }, 'Ukrainian voice, English subtitle');
  assert.deepEqual(errors, []);
  await ctx.close();
  // a Ukrainian game, the voice as the game: Ukrainian
  ({ ctx, page, errors } = await voicedRound(base + '?lang=uk'));
  const uk1 = await page.evaluate(async () => (await import('./src/audio/voiceLang.js')).voiceLang());
  assert.equal(uk1, 'uk');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('with friends: the host\'s `say` carries the line\'s key: the guest plays it from the guard in its own voice language and shows it in its own game language; Zoya\'s hints (the kettle, a voice the guard heard) are once a round, «in the earpiece»; the mansion: Valera and Zhora each in his own voice, his «Гм?», yawn and «Ой!» recorded, no other house\'s voices loaded', async () => {
  const { ctx, page, errors } = await voicedRound(base + '?lang=en');
  const r = await page.evaluate(async () => {
    const g = window.__game, P = g.patrol, S = await import('./src/audio/samples.js'), { G } = await import('./src/systems/state.js'), out = {};
    // a guest receiving the host's line (systems/net.js `say`): the text it shows is its own language's
    const v0 = S.sampleState.voiced;
    P.env.say('Миші не кричать!', true, 'petrovych.alarm.1');
    out.guest = { line: g.guardLine, file: S.sampleState.lastVoice, played: S.sampleState.voiced - v0, t: g.guardLineT };
    // Zoya: the kettle (once), a voice the guard heard (once)
    // (a new round: the guard's kettle may be its first task; the crew's written start line must not cover her voiced one)
    g.newRound(); g.playing = true; g.player.teleport(0, -2.5, 0); g.sim(0.3); const v1 = S.sampleState.voiced;
    P.env.event('kettle'); for (let i = 0; i < 4; i++) g.sim(0.1);
    out.kettle = { crew: G.crewLine, file: S.sampleState.lastVoice };
    const seen = new Set(); for (let i = 0; i < 40; i++) { g.sim(0.1); if (G.crewLine) seen.add(G.crewLine.line); }
    out.kettle.later = [...seen]; out.kettle.voiced = S.sampleState.voiced - v1;
    for (let i = 0; i < 40; i++) g.sim(0.25);
    // (the guard's own small sounds — a yawn, a «Гм?» — may play meanwhile: only Zoya's file counts)
    let again = 0; const watch = () => { if (/zoya-start/.test(S.sampleState.lastVoice) && S.sampleState.voiced !== seenN) again++; seenN = S.sampleState.voiced; };
    let seenN = S.sampleState.voiced;
    P.env.event('kettle'); for (let i = 0; i < 4; i++) { g.sim(0.1); watch(); }
    out.kettleAgain = again;
    return out;
  });
  assert.equal(r.guest.line, 'Petrovych: Mice don’t scream!');
  assert.equal(r.guest.file, 'en/petrovych-alarm-2.mp3');
  assert.equal(r.guest.played, 1);
  assert.ok(r.guest.t >= 3.5);
  assert.deepEqual(r.kettle.crew && { name: r.kettle.crew.name, line: r.kettle.crew.line }, { name: 'Zoya', line: 'Shhh. He\'s putting the kettle on. Move.'.replace("'", '’') });
  assert.equal(r.kettle.file, 'en/zoya-start-1.mp3');
  assert.deepEqual(r.kettle.later, ['Shhh. He’s putting the kettle on. Move.'], 'no written start line over her voiced one');
  assert.equal(r.kettleAgain, 0, 'once a round');
  assert.deepEqual(errors, []);
  await ctx.close();
  // the mansion (14.12): Valera and Zhora speak in their own voices; their small sounds are recordings; this page loads
  // only the mansion's voices (no Petrovych)
  const c2 = await newContext(browser);
  await c2.addInitScript(() => { try { localStorage.setItem('nocturne.preview.openAll', 'true'); } catch { /* opaque origin */ } });
  const m = await open(c2, base + 'preview/test/?map=mansion');
  await m.page.waitForSelector('#start[data-ready]', { state: 'attached' });
  const v = await m.page.evaluate(async () => {
    const g = window.__game, S = await import('./src/audio/samples.js'), { G } = await import('./src/systems/state.js');
    const [V, Z] = G.guards, out = { ids: [V.env.guard.id, Z.env.guard.id] };
    g.newRound(); g.playing = true; g.sim(0.3);
    const still = (P) => { P.interrupt(); P.state = 'task'; P.queue.length = 0; P.queue.push({ type: 'wait', t: 999, label: 'test' }); };
    still(V); still(Z); g.alert.reset(); g.player.teleport(V.x + 6, V.z, 0);
    let v0 = S.sampleState.voiced;
    g.noise.emit(V.x + 3, V.z, 12, 'step'); g.sim(0.05);
    out.valera = { line: g.guardLine, file: S.sampleState.lastVoice, played: S.sampleState.voiced - v0 };
    // a second noise at once: no line may come yet — his «Гм.» instead (a small sound, no subtitle)
    for (let i = 0; i < 32; i++) g.sim(0.25);   // past the hears pause (6 s)
    still(V); g.alert.reset(); v0 = S.sampleState.voiced;
    V.state = 'task'; G.voices.bark(V.env, 'hears', 'quiet');   // a line now; then the next noise finds him still talking
    const shown = g.guardLine;
    for (let i = 0; i < 22; i++) g.sim(0.25);   // past the line and the 2.5 s gap (5.5 s); the hears pause (6 s) is not over
    still(V); g.noise.emit(V.x + 2, V.z, 12, 'drop'); g.sim(0.05);
    out.hm = { file: S.sampleState.lastVoice, line: g.guardLine === shown };
    // his yawn and «Ой!» (a can on the head): recordings
    still(V); g.alert.reset(); for (let i = 0; i < 40; i++) g.sim(0.25);   // quiet (no line playing: a small sound never covers one)
    V.env.sound('yawn'); out.yawn = S.sampleState.lastVoice;
    V.env.small('ouch'); out.ouch = S.sampleState.lastVoice;
    // Zhora
    for (let i = 0; i < 40; i++) g.sim(0.25);
    still(Z); g.alert.reset(); g.player.teleport(Z.x + 5, Z.z, 0, Z.y || 0); g.sim(0.05);
    v0 = S.sampleState.voiced; G.voices.bark(Z.env, 'chase', 'seen');
    out.zhora = { line: g.guardLine, file: S.sampleState.lastVoice, played: S.sampleState.voiced - v0 };
    out.petrovychLoaded = !!S.voiceBuffer('uk/petrovych-hears-2.mp3');
    out.silent = S.sampleState.voiceSilent;
    return out;
  });
  assert.deepEqual(v.ids, ['valera', 'zhora']);
  assert.deepEqual(v.valera, { line: 'Валера: Хтось тупцяє. Жоро, це ти?', file: 'uk/valera-hears-2.mp3', played: 1 }, JSON.stringify(v));
  assert.equal(v.hm.file, 'common/valera-hm.mp3', JSON.stringify(v.hm));
  assert.equal(v.yawn, 'common/valera-yawn.mp3');
  assert.equal(v.ouch, 'common/valera-ouch.mp3');
  assert.match(v.zhora.line, /^Жора: (Стій! Бо я сам утечу!|Облиш! З мене ж вирахують!|Зажди! Я ж лише студент!)$/, JSON.stringify(v.zhora));
  assert.match(v.zhora.file, /^uk\/zhora-chase-[123]\.mp3$/);
  assert.equal(v.petrovychLoaded, false, 'the mansion\'s page loads only the mansion\'s voices');
  assert.equal(v.silent, 0);
  assert.deepEqual(m.errors, []);
  await c2.close();
});

test('the level: every voiced line on the bus <= the old synthesised «Гей!» + 1 dB (plan §В.5), both languages; the calibration sample «Звуки гри» says a line', async () => {
  for (const lang of ['uk', 'en']) {
    // no round: nothing else plays on the bus
    const ctx = await newContext(browser);
    await ctx.addInitScript(installBusMeter);
    const { page, errors } = await open(ctx, base + `?lang=${lang}`);
    await page.waitForSelector('#start[data-ready]', { state: 'attached' });
    const r = await page.evaluate(async () => {
      const A = await import('./src/audio/audio.js'), L = await import('./src/audio/voiceList.js'), VL = await import('./src/audio/voiceLang.js'), C = await import('./src/config/index.js'), S = await import('./src/audio/samples.js');
      A.unlockAudio(); await new Promise((x) => setTimeout(x, 300));
      S.setVoiceSpeakers(null); await S.loadSamples();   // every guard's pack (this page loads only its house's)
      const v = new A.Voice3D(1, false), out = { lines: {} };
      out.grunt = (await window.__busMeter.measure(() => A.playGrunt(v, 'alarm'), 800)).peak;
      for (const [who, p] of Object.entries(L.VOICES)) for (const [st, l] of Object.entries(p.lines)) for (let i = 0; i < l.length; i++) {
        const f = L.voiceFile(VL.voiceLang(), who, st, i), b = S.voiceBuffer(f);
        out.lines[`${who}.${st}.${i}`] = (await window.__busMeter.measure(() => A.playVoiceLine(p.radio ? null : v, f, p.gain, p.radio ? C.CFG.barks.radio : null), b ? b.duration * 1000 + 250 : 400)).peak;
      }
      for (const [who, x] of Object.entries(L.SMALL)) for (const role of Object.keys(x.roles)) {
        const f = L.smallFile(who, role), b = S.voiceBuffer(f);
        out.lines[`${who}:${role}`] = (await window.__busMeter.measure(() => A.playVoiceLine(v, f, x.gain), b ? b.duration * 1000 + 250 : 400)).peak;
      }
      const v0 = S.sampleState.voiced; A.playSampleSounds(); await new Promise((x) => setTimeout(x, 1500));
      out.sample = { played: S.sampleState.voiced - v0, file: S.sampleState.lastVoice };
      return out;
    });
    const worst = Object.entries(r.lines).sort((a, b) => b[1] - a[1])[0];
    console.log(`    ${lang}: «Гей!» ${r.grunt.toFixed(1)} dB; the loudest line ${worst[0]} ${worst[1].toFixed(1)} dB`);
    for (const [k, db] of Object.entries(r.lines)) assert.ok(db <= r.grunt + 1, `${lang} ${k}: ${db.toFixed(1)} dB > «Гей!» ${r.grunt.toFixed(1)} + 1`);
    for (const [k, db] of Object.entries(r.lines)) assert.ok(db >= r.grunt - 4, `${lang} ${k}: ${db.toFixed(1)} dB — too quiet to hear`);
    assert.deepEqual(r.sample, { played: 1, file: `${lang}/petrovych-alarm-2.mp3` });
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
