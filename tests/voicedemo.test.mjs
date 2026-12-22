// The demo «Голос рухає» (?demo=voice): a piano on a trolley rolls only while the player is heard, the guard hears the
// same (src/systems/voiceDemo.js; the rule: src/game/voiceMove.js, the thing: src/game/cart.js, numbers: src/config/voiceDemo.js).
// The page steps the game itself (g.sim), so nothing here waits on the machine's speed.
import assert from 'node:assert/strict';
import { newContext } from './harness.mjs';
import { browser, open, test, base, LAND, tp, frames, MIC_CAL } from './runner.mjs';

const demo = (q = '') => `${base}?demo=voice${q}`;
// the demo opened and playing on a computer, with helpers in the page: say(dB | null), hold(keys, seconds), park the guard
async function playDemo(q = '', opts = {}, ctxOpts = {}) {
  const ctx = await newContext(browser, opts, ctxOpts);
  const { page, errors } = await open(ctx, demo(q));
  await page.evaluate((CAL) => {
    const g = window.__game, D = window.__voiceDemo, m = g.mic;
    window.H = {
      g, L: D.local, D,
      // a calibrated microphone that hears `db` (a number or a function of the seconds since say()), the room otherwise
      mic() { m.cal = { ...CAL }; m.calibrated = true; m.stale = false; m.noMic = false; m.state = 'on'; m.feed = () => { const v = window.__v; return v === null ? -62 + (Math.random() - 0.5) * 2 : typeof v === 'function' ? v(m.t - window.__t0) : v + (Math.random() - 0.5) * 2; }; },
      say(v) { window.__v = v; window.__t0 = m.t; },
      hold(keys, secs, each) { for (const k of keys) g.keys.down.add(k); for (let t = 0; t < secs; t += 1 / 72) { g.sim(1 / 144, 1 / 72); if (each) each(t); } for (const k of keys) g.keys.down.delete(k); },
      // the guard far away and deaf, for the tests that are not about him
      park(on = true) { for (const p of g.guards) { p.hear = on ? () => {} : Object.getPrototypeOf(p).hear; p.runTask = on ? () => false : Object.getPrototypeOf(p).runTask; } },
      pos() { return [window.__voiceDemo.local.cart.x, window.__voiceDemo.local.cart.z]; },
    };
    window.__v = null; window.__t0 = 0;
    H.mic(); g.playing = true; g.sim(6);   // a quiet room first: the live floor settles
  }, MIC_CAL);
  return { ctx, page, errors };
}

test('voice demo: the rule — silence stands, louder is faster, a whisper has to breathe in syllables, a steady «ааа» counts to the end', async () => {
  const ctx = await newContext(browser);
  const { page, errors } = await open(ctx, base + '?map=dacha');
  const r = await page.evaluate(async () => {
    const { VoiceMove, swingOf } = await import('./src/game/voiceMove.js'), { CFG } = await import('./src/config/index.js'), { barEdges } = await import('./src/audio/mic.js');
    const R = CFG.voiceDemo.rule, Z = barEdges(), make = () => new VoiceMove(R, Z), quiet = { live: true, level: 'quiet', whispering: false, swing: 0, bar: 0, button: null };
    const run = (v, secs, s) => { for (let t = 0; t < secs; t += 0.02) v.update(0.02, { ...quiet, ...s }); return v.speed; };
    const out = { R, Z };
    out.silence = run(make(), 2, {});
    const voice = (bar) => run(make(), 1, { level: 'normal', bar });
    out.voice = [Z.whisper, (Z.whisper + Z.shout) / 2, Z.shout].map(voice);
    out.shout = run(make(), 1, { level: 'shout', bar: 0.9 });
    out.whisper = run(make(), 1, { whispering: true, swing: 8, bar: 0.3 });
    out.hiss = run(make(), 5, { whispering: true, swing: 2, bar: 0.3 });
    out.aaa = run(make(), 30, { level: 'normal', bar: 0.5, swing: 1 });
    // it brakes: 0.15 s of a pause between two syllables do not, then it stops
    const v = make(); run(v, 1, { level: 'normal', bar: 0.5 }); const v0 = v.speed; run(v, 0.12, {}); out.gap = v.speed / v0; run(v, 0.5, {}); out.stopped = v.speed;
    out.buttons = ['whisper', 'shout'].map((button) => run(make(), 1, { live: false, button }));
    out.off = run(make(), 1, { live: false, level: 'normal', bar: 0.6 });
    out.swing = [swingOf([]), swingOf([0, -50, 0.1, -42, 0.2, -47])];
    // no house in it: neither file imports anything
    out.imports = (await Promise.all(['voiceMove', 'cart'].map((f) => fetch(`./src/game/${f}.js`).then((x) => x.text())))).map((s) => /^\s*import\b/m.test(s));
    return out;
  });
  const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.005, `${msg}: ${a} vs ${b}`);
  assert.equal(r.silence, 0);
  near(r.voice[0], r.R.voice[0], 'the quietest voice'); near(r.voice[2], r.R.voice[1], 'the loudest voice');
  assert.ok(r.voice[0] < r.voice[1] && r.voice[1] < r.voice[2], `louder is faster (${r.voice})`);
  near(r.shout, r.R.shout[1], 'a shout'); assert.ok(r.shout > r.voice[2]);
  assert.ok(r.whisper >= r.R.whisper[0] && r.whisper <= r.R.whisper[1] && r.whisper < r.voice[0], `a whisper creeps (${r.whisper})`);
  assert.equal(r.hiss, 0, 'a steady hiss (a fan) does not move it');
  near(r.aaa, r.voice[1] + (r.R.voice[1] - r.R.voice[0]) * (0.5 - (r.Z.whisper + r.Z.shout) / 2) / (r.Z.shout - r.Z.whisper), '30 s of one steady voice: still the full speed');
  assert.equal(r.gap, 1, 'a pause between syllables does not brake'); assert.equal(r.stopped, 0);
  assert.ok(r.buttons[0] > 0 && r.buttons[0] < r.buttons[1], 'the buttons'); assert.equal(r.off, 0, 'the microphone off: nothing');
  assert.deepEqual(r.swing, [0, 8]);
  assert.deepEqual(r.imports, [false, false], 'the rule and the thing know no house');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('voice demo: a long «ааа» rolls the piano to the end of the breath; silence, a fan and the microphone off do not', async () => {
  const { ctx, page, errors } = await playDemo();
  const r = await page.evaluate(() => {
    const { g, L } = H, out = {};
    H.park();
    // each case: a fresh round, 4 s of silence, then the sound for `secs` with W held; back at the start when it runs out of room
    const run = (secs, v, keys = ['KeyW']) => {
      H.D.begin(); H.say(null); g.sim(4); H.say(v);
      let moving = 0, metres = 0, last = 0;
      H.hold(keys, secs, (t) => {
        if (L.cart.moved > 0) { moving += 1 / 72; last = t; } metres += L.cart.moved;
        if (L.cart.rolled > 1) { const C = L.house.cart; L.cart.place(C.x, C.z, C.yaw); }   // the 24 m of a long breath need more room than a library
        g.player.lookYaw = L.house.cart.yaw;
      });
      H.say(null); let stop = 0; H.hold(keys, 1.5, (t) => { if (L.cart.moved > 0) stop = t + 1 / 72; });
      return { secs, moving: +moving.toFixed(2), last: +last.toFixed(2), metres: +metres.toFixed(2), stop: +stop.toFixed(2), noise: g.mic.noise };
    };
    out.aaa10 = run(10, -32); out.aaa20 = run(20, -32); out.again = run(20, -32); out.quiet = run(20, -37);
    out.fade = run(15, (t) => -30 - t * 0.6 + (Math.random() - 0.5) * 2);   // a breath runs out: 9 dB quieter at its end
    out.shout = run(8, -14);
    out.silence = run(10, null);
    out.whisper = run(20, (t) => ((t * 4) % 1 < 0.6 ? -46 : -55) + (Math.random() - 0.5) * 2);
    out.hiss = run(20, -47);
    out.fan = run(20, -52);      // a fan switched on beside you: +10 dB
    out.vacuum = run(60, -36);   // a vacuum cleaner: +26 dB, as loud as a voice — longer than any breath, so it is learned
    out.noKey = run(5, -32, []);
    g.keys.pressed.add('KeyM'); g.sim(0.05); out.muted = [g.mic.noMic, run(5, -32)];
    return out;
  });
  console.log('    «ааа»:', JSON.stringify({ '10 s': r.aaa10, '20 s': r.aaa20, 'again': r.again, 'quiet 20 s': r.quiet, fading: r.fade, shout: r.shout, whisper: r.whisper, fan: r.fan, vacuum: r.vacuum }));
  for (const k of ['aaa10', 'aaa20', 'again', 'quiet', 'fade', 'shout']) {
    assert.ok(r[k].moving > r[k].secs - 0.6, `${k}: rolls ${r[k].moving} s of ${r[k].secs}`);
    assert.ok(r[k].last > r[k].secs - 0.1, `${k}: still rolling at the end`);
    assert.ok(r[k].stop < 1, `${k}: stands ${r[k].stop} s after the voice`);
  }
  assert.ok(Math.abs(r.aaa20.metres / 2 - r.aaa10.metres) < 0.4, `as fast at the end as at the start: ${r.aaa10.metres} m in 10 s, ${r.aaa20.metres} m in 20 s`);
  assert.ok(r.whisper.moving > 17, `a whisper in syllables: ${r.whisper.moving} s of 20`);
  assert.equal(r.silence.moving, 0); assert.equal(r.noKey.moving, 0);
  assert.ok(r.hiss.moving < 2, `a steady «шшш»: ${r.hiss.moving} s`);
  assert.ok(r.fan.moving < 3, `a fan switched on beside you: ${r.fan.moving} s of 20`);
  assert.ok(r.vacuum.last < 45, `a vacuum cleaner is learned in the end: it rolled until ${r.vacuum.last} s of 60`);
  assert.deepEqual([r.muted[0], r.muted[1].moving], [true, 0], 'M: the microphone is off and moves nothing');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('voice demo: the waves — louder is a wider ring; the buttons Z and X make the same ones; the guard comes to them, a noise alone never raises the alarm', async () => {
  const { ctx, page, errors } = await playDemo();
  const r = await page.evaluate(() => {
    const { g, L } = H, out = {};
    const waves = (secs, set, unset) => { H.D.begin(); H.say(null); g.sim(4); const got = [], emit = g.noise.emit; g.noise.emit = function (x, z, radius, kind, o) { if (['whisper', 'voice', 'shout'].includes(kind)) got.push([kind, radius]); return emit.call(this, x, z, radius, kind, o); }; set(); H.hold(['KeyW'], secs); unset(); g.noise.emit = emit; return got; };
    H.park();
    const key = (k) => [() => g.keys.down.add(k), () => g.keys.down.delete(k)], voice = (v) => [() => H.say(v), () => H.say(null)];
    out.silence = waves(3, () => {}, () => {});
    out.soft = waves(3, ...voice(-35)); out.loud = waves(3, ...voice(-27)); out.shout = waves(3, ...voice(-12));
    out.whisper = waves(3, ...voice((t) => ((t * 4) % 1 < 0.6 ? -46 : -55)));
    out.z = waves(3, ...key('KeyZ')); out.x = waves(3, ...key('KeyX'));
    // the guard in the corridor hears a shout from the library and comes; more of them do not fill the alarm
    H.park(false); H.D.begin(); g.patrol.x = 2; g.patrol.z = -6;
    g.keys.down.add('KeyX'); g.sim(0.2); out.goes = g.patrol.state; const d0 = Math.hypot(g.patrol.x - g.player.head.x, g.patrol.z - g.player.head.z);
    for (let i = 0; i < 6 && !g.patrol.visible && g.patrol.state !== 'chase'; i++) { g.sim(1); if (g.patrol.state !== 'task') out.goes = g.patrol.state; out.max = Math.max(out.max || 0, g.alert.suspicion); }
    g.keys.down.delete('KeyX'); out.closer = d0 - Math.hypot(g.patrol.x - g.player.head.x, g.patrol.z - g.player.head.z); out.full = g.alert.full;
    return out;
  });
  const radius = (w) => Math.max(...w.map((x) => x[1]));
  assert.deepEqual(r.silence, []);
  const main = (w) => w[w.length - 1][0];   // (a voice begins as a whisper for a moment: the level climbs)
  assert.deepEqual([r.soft, r.loud, r.shout, r.whisper, r.z, r.x].map(main), ['voice', 'voice', 'shout', 'whisper', 'whisper', 'shout']);
  assert.ok(radius(r.whisper) < radius(r.soft) && radius(r.soft) < radius(r.loud) && radius(r.loud) < radius(r.shout), `the rings: ${[r.whisper, r.soft, r.loud, r.shout].map(radius)}`);
  assert.ok(Math.abs(radius(r.z) - radius(r.whisper)) < 0.4 && Math.abs(radius(r.x) - radius(r.shout)) < 2, 'a button is as loud as a voice');
  assert.ok(r.soft.length >= 3 && r.soft.length <= 5, `about one ring a second (${r.soft.length} in 3 s)`);
  assert.equal(r.goes, 'investigate', 'a shout: he comes to look'); assert.ok(r.closer > 2, `closer by ${r.closer} m`);
  assert.ok(r.max > 25 && r.max <= 90, `suspicion ${r.max}`); assert.equal(r.full, false);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// drives the thing along the house's way with one button held (the page's own driver)
const drive = (page, key, max) => page.evaluate(([key, max]) => {
  const { g, L } = H, R = L.house.route; let i = 1, stuck = 0, back = 0, backs = 0;
  g.keys.down.add(key);
  while (g.round.phase === 'heist' && g.round.t < max) {
    const c = L.cart;
    if (i < R.length) {
      const [tx, tz] = R[i], [fx, fz] = c.at(0.3), [px, pz] = c.handle;
      if (Math.hypot(tx - fx, tz - fz) < 0.45) { i++; continue; }
      const want = Math.atan2(-(tx - px), -(tz - pz)), d = Math.atan2(Math.sin(want - g.player.lookYaw), Math.cos(want - g.player.lookYaw));
      g.player.lookYaw += Math.max(-0.05, Math.min(0.05, d));
    }
    if (back > 0) back -= 1 / 72; else if (c.blocked && L.rule.speed > 0.05 && (stuck += 1 / 72) > 0.6) { back = 0.8; stuck = 0; backs++; } else if (!c.blocked) stuck = 0;
    g.keys.down[back > 0 ? 'delete' : 'add']('KeyW'); g.keys.down[back > 0 ? 'add' : 'delete']('KeyS');
    g.sim(1 / 144, 1 / 72);
  }
  for (const k of [key, 'KeyW', 'KeyS']) g.keys.down.delete(k);
  return { phase: g.round.phase, kind: g.round.result && g.round.result.kind, t: g.round.t, rolled: L.cart.rolled, backs };
}, [key, max]);

test('voice demo: a whole round — whispering all the way takes minutes, «Виніс!» with the time and the loudest moment, «Ще раз» starts at once', async () => {
  const { ctx, page, errors } = await playDemo();
  await page.evaluate(() => { H.park(); H.D.begin(); });
  const slow = await drive(page, 'KeyZ', 300);
  assert.deepEqual([slow.phase, slow.kind], ['result', 'left'], JSON.stringify(slow));
  assert.ok(slow.rolled > 30, `the way: ${slow.rolled.toFixed(1)} m`);
  assert.ok(slow.t > 120 && slow.t < 210, `whispering: ${slow.t.toFixed(0)} s`);
  assert.ok(slow.backs <= 2, `wedged ${slow.backs} times`);
  const end = await page.evaluate(() => { const e = document.getElementById('demoend'); return { hidden: e.hidden, text: e.innerText, playing: H.g.playing, summary: !!(H.g.summary && H.g.summary.isOpen), board: H.g.board.mesh.position.y }; });
  assert.equal(end.hidden, false); assert.equal(end.playing, false);
  assert.match(end.text, /Виніс!/); assert.match(end.text, /Час: [23]:\d\d/); assert.match(end.text, /Найгучніший момент: шепіт, 30 %/); assert.match(end.text, /Ще раз/);
  assert.ok(end.board < -10, 'no board of the normal game');
  await page.click('#demoagain');
  const again = await page.evaluate(() => { const C = H.L.house.cart; return { hidden: document.getElementById('demoend').hidden, overlay: getComputedStyle(document.getElementById('overlay')).display, phase: H.g.round.phase, t: H.g.round.t, playing: H.g.playing, home: Math.hypot(H.L.cart.x - C.x, H.L.cart.z - C.z), hold: H.L.hold, cal: H.g.calib }; });
  assert.ok(again.t < 1.5 && again.home < 0.3, `a new round: ${JSON.stringify(again)}`);
  assert.deepEqual([again.hidden, again.overlay, again.phase, again.playing, again.hold], [true, 'none', 'heist', true, true]);
  await page.evaluate(() => { H.park(); H.D.begin(); });
  const fast = await drive(page, 'KeyX', 120);
  assert.equal(fast.kind, 'left'); assert.ok(fast.t < 45, `shouting: ${fast.t.toFixed(0)} s`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('voice demo: the guard — sees you standing, not crouched behind the piano; a chase takes the hands off it; caught = «Спіймали!»; out of sight he calms down', async () => {
  const { ctx, page, errors } = await playDemo();
  const r = await page.evaluate(() => {
    const { g, L } = H, out = {}, P = g.patrol;
    const put = (crouch) => {   // the corridor: the piano between them, he looks along it
      H.D.begin(); H.park(); L.cart.place(-2.5, -5.95, -Math.PI / 2); const [hx, hz] = L.cart.handle;
      g.player.teleport(hx, hz, -Math.PI / 2); g.player.lookYaw = -Math.PI / 2; g.player.virtualCrouch = crouch;
      P.x = 7.5; P.z = -10.2; g.sim(0.6);   // down first, then he comes
      P.x = 0.2; P.z = -5.95; P.heading = Math.PI / 2; P.path = []; P.queue.length = 0;
      let seen = 0; for (let i = 0; i < 30; i++) { P.x = 0.2; P.z = -5.95; P.heading = Math.PI / 2; g.sim(0.05); if (P.visible) seen++; if (P.state === 'chase') break; }
      return seen;
    };
    out.standing = put(false); out.crouched = put(true);
    // the chase: hands off, then he gets there
    put(false); P.startChase(g.player); g.sim(0.1); out.chase = P.state; out.hold = L.hold; out.tip = document.querySelector('#demohud .tip') !== null;
    g.player.teleport(P.x - 1.2, P.z, 0); for (let t = 0; t < 12 && g.round.phase !== 'result'; t += 0.1) { g.player.vel.set(0, 0); g.sim(0.1); }
    out.end = [g.round.phase, g.round.result && g.round.result.kind]; out.text = document.getElementById('demoend').innerText;
    // seen, then gone: the alarm is over after a while and the round goes on
    H.D.again(); g.playing = true; H.park(false); P.startChase(g.player); g.alert.full = true; g.sim(0.1); out.alarm = g.alert.full;
    let t = 0; for (; t < 90 && g.alert.full; t += 0.5) { P.x = 7.5; P.z = -10.2; g.player.teleport(-7.4, -12.2, 0); g.sim(0.5); } out.calm = [g.alert.full, g.round.phase, t];
    return out;
  });
  assert.ok(r.standing > 3, `standing behind it: seen ${r.standing}`); assert.equal(r.crouched, 0, 'crouched behind it: not seen');
  assert.deepEqual([r.chase, r.hold], ['chase', false]);
  assert.deepEqual(r.end, ['result', 'caught']); assert.match(r.text, /Спіймали!/); assert.match(r.text, /Ще раз/);
  assert.equal(r.alarm, true); assert.deepEqual(r.calm.slice(0, 2), [false, 'heist'], `calm after ${r.calm[2]} s`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('voice demo: the piano in a doorway is no wall for the guard — he climbs over it', async () => {
  const { ctx, page, errors } = await playDemo();
  const r = await page.evaluate(() => {
    const { g, L } = H, P = g.patrol, front = g.level.doors[0];
    H.D.begin(); front.toggle(0, -1); front.angle = front.target; front.updateTip();
    L.cart.place(0, 0.1, Math.PI); L.hold = false;                  // plugs the front door
    P.x = 0; P.z = -2.4; g.player.teleport(0, 2.2, 0);
    P.startChase(g.player); let climbed = false, high = 0;
    for (let t = 0; t < 14 && g.round.phase !== 'result' && P.z < 1; t += 0.05) {
      if (P.state !== 'chase') P.startChase(g.player); P.visible = true; P.lostT = 0; g.player.teleport(0, 2.2, 0); g.sim(0.05); climbed = climbed || !!L.climber;
    }
    return { climbed, z: P.z, phase: g.round.phase };
  });
  assert.ok(r.climbed && (r.z > 0.6 || r.phase === 'result'), JSON.stringify(r));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('voice demo: the first seconds say «Говори, щоб їхало» (EN: «Speak to make it roll»), without a microphone — which key; the start card', async () => {
  for (const [q, speak, press, title, setup] of [['', 'Говори, щоб їхало', 'Тримай Z, щоб їхало', 'Голос рухає', 'Налаштувати мікрофон'], ['&lang=en', 'Speak to make it roll', 'Hold Z to make it roll', 'Voice moves it', 'Set up the microphone']]) {
    const ctx = await newContext(browser, {}, { menu: true });
    const { page, errors } = await open(ctx, demo(q));
    await page.waitForFunction(() => !document.getElementById('demoplay').disabled, null, { timeout: 60000 });
    const card = await page.evaluate(() => ({ text: document.getElementById('demostart').innerText, first: document.querySelector('#demostart .row button').id, menu: [...document.querySelectorAll('#overlay .mm')].filter((b) => b.offsetParent).length }));
    assert.ok(card.text.includes(title) && card.text.includes(setup), card.text);
    assert.deepEqual([card.first, card.menu], ['demosetup', 0], 'the microphone first; none of the normal menu');
    await page.click('#demoplay');
    const tip = () => page.evaluate(() => { const t = document.querySelector('#demohud .tip'); return t.hidden ? '' : t.querySelector('b').textContent; });
    await page.waitForFunction(() => window.__game.playing && !document.getElementById('demohud').hidden, null, { timeout: 20000 });
    assert.equal(await tip(), press);
    await page.evaluate(() => { const g = window.__game; g.mic.calibrated = true; g.mic.state = 'on'; g.mic.feed = () => -62; });
    await page.waitForFunction((t) => document.querySelector('#demohud .tip b').textContent === t, speak, { timeout: 10000 });
    // two metres later it is gone
    await page.evaluate(() => { const g = window.__game; g.keys.down.add('KeyX'); g.keys.down.add('KeyW'); g.sim(3); g.keys.down.clear(); });
    await page.waitForFunction(() => document.querySelector('#demohud .tip').hidden, null, { timeout: 10000 });
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('voice demo: the rolling is seen and heard — the piano trembles, the wheels turn and squeak; standing, all is still', async () => {
  const { ctx, page, errors } = await playDemo();
  const r = await page.evaluate(() => {
    const { g, L } = H, w = L.piano.wheels[0]; H.park(); H.D.begin();
    let squeaks = 0; const set = []; L.wheels = { ok: true, set: (v) => set.push(v), stop() {} };
    const sample = (secs) => { let rock = 0; const a = w.rotation.x; H.hold(['KeyW'], secs, () => { rock = Math.max(rock, Math.abs(L.piano.body.rotation.z)); }); return { rock, turn: Math.abs(w.rotation.x - a) }; };
    const still = sample(2); g.keys.down.add('KeyX'); const roll = sample(1.5); g.keys.down.delete('KeyX'); sample(2); const after = sample(1);
    return { still, roll, after, sound: [Math.max(...set), set[set.length - 1]] };
  });
  assert.ok(r.still.rock < 0.0005 && r.still.turn === 0, JSON.stringify(r.still));
  assert.ok(r.roll.rock > 0.004 && r.roll.rock < 0.03 && r.roll.turn > 5, JSON.stringify(r.roll));
  assert.ok(r.after.rock < 0.001 && r.after.turn === 0, JSON.stringify(r.after));
  assert.ok(r.sound[0] > 0.8 && r.sound[1] === 0, `the wheels' sound follows the speed (${r.sound})`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('voice demo: a phone opens it; the stick and the «Шепнути» button roll the piano; the pause has none of the shop', async () => {
  const ctx = await newContext(browser, LAND, { menu: true });
  const { page, errors } = await open(ctx, demo());
  await page.waitForFunction(() => !document.getElementById('demoplay').disabled, null, { timeout: 60000 });
  await page.tap('#demoplay');
  await page.waitForFunction(() => window.__game.playing && !document.getElementById('demohud').hidden, null, { timeout: 20000 });
  const cdp = await ctx.newCDPSession(page), b = await page.locator('#demohud .whisper').boundingBox(), vp = page.viewportSize();
  // the buttons do not cover each other
  const over = await page.evaluate(() => { const R = [...document.querySelectorAll('#demohud button, #touch .tbtn')].filter((e) => e.offsetParent && !e.hidden).map((e) => [e.className, e.getBoundingClientRect()]); const bad = []; for (let i = 0; i < R.length; i++) for (let j = 0; j < i; j++) { const [a, p] = R[i], [c, q] = R[j]; if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) bad.push([a, c]); } return bad; });
  assert.deepEqual(over, []);
  const stick = { x: vp.width * 0.18, y: vp.height * 0.6, id: 1 }, up = { ...stick, y: stick.y - 60 }, btn = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 2 };
  const rolled = () => page.evaluate(() => window.__voiceDemo.local.cart.rolled);
  await tp(cdp, 'touchStart', [stick]); await tp(cdp, 'touchMove', [up]); await frames(page, 100);
  assert.equal(await rolled(), 0, 'the stick alone: silence, it stands');
  await tp(cdp, 'touchStart', [up, btn]); await page.waitForFunction(() => window.__voiceDemo.local.cart.rolled > 0.15, null, { timeout: 30000 });
  await tp(cdp, 'touchEnd', []);
  await frames(page, 100); const a = await rolled(); await frames(page, 60);
  assert.equal(await rolled(), a, 'the fingers off: it stands');
  await page.tap('#touch .pause');
  const pause = await page.evaluate(() => [...document.querySelectorAll('#pausemenu .pm-btn, #pausemenu .pm-info')].filter((e) => e.offsetParent).map((e) => e.textContent));
  assert.deepEqual(pause, ['Продовжити', 'Налаштування', 'Вийти в меню']);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// what the player has in the normal game, before and after the demo
const SAVED = {
  'nocturne.wallet2': JSON.stringify({ cash: 1234, earned: 2000, spent: 766, owned: [], paid: {}, log: [], stock: {}, best: {} }),
  'nocturne.stars2': JSON.stringify({ rehearsal: [1, 1, 0] }), 'nocturne.difficulty': '"hard"', 'nocturne.contract': '"rehearsal"', 'nocturne.lookSpeed': '"fast"',
  'nocturne.mic': JSON.stringify(MIC_CAL), 'nocturne.lang': '"uk"', 'nocturne.somethingOfTomorrow': '"kept"',
};
const mine = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('nocturne.')).sort().map((k) => [k, localStorage.getItem(k)])));

test('voice demo: the normal game stays as it is — its saves, stars, money and settings are not touched by the demo, and it loads and runs nothing of the demo', async () => {
  const ctx = await newContext(browser, {}, { menu: true });
  await ctx.addInitScript((S) => { if (!localStorage.getItem('seeded')) { for (const [k, v] of Object.entries(S)) localStorage.setItem(k, v); localStorage.setItem('seeded', '1'); } }, SAVED);
  const { page, errors } = await open(ctx, demo());
  const sorted = Object.fromEntries(Object.entries(SAVED).sort(([a], [b]) => (a < b ? -1 : 1)));
  assert.deepEqual(await mine(page), sorted, 'the demo opened');
  await page.waitForFunction(() => !document.getElementById('demoplay').disabled, null, { timeout: 60000 });
  await page.click('#demoplay');
  const won = await page.evaluate(async () => {
    const g = window.__game, L = window.__voiceDemo.local, D = window.__voiceDemo, set = await import('./src/settings.js');
    const speed = set.loadSetting('lookSpeed', 'normal');                          // how the device is set up: read
    const hidden = [set.loadSetting('stars2', null), set.loadSetting('difficulty', null)];   // the progress: not even read
    L.cart.place(6.2, 10.4, -Math.PI / 2); g.keys.down.add('KeyX'); g.keys.down.add('KeyW'); g.player.lookYaw = -Math.PI / 2; g.sim(2); g.keys.down.clear();
    const kind = g.round.result && g.round.result.kind;
    set.saveSetting('lookSpeed', 'slow'); D.mute(); D.again(); g.round.finish('caught'); g.sim(0.2);
    return { kind, speed, hidden, own: Object.keys(localStorage).filter((k) => k.startsWith('nocturne-demo.')).length };
  });
  assert.deepEqual([won.kind, won.speed, won.hidden[0], won.hidden[1]], ['left', 'fast', null, 'easy']); assert.ok(won.own > 0);
  assert.deepEqual(await mine(page), sorted, 'a round won, one lost, a setting changed, the microphone off: the normal game\'s storage is the same');
  assert.deepEqual(errors, []);
  await page.close();
  // the normal game after it
  const { page: p2, errors: e2 } = await open(ctx, base);
  const n = await p2.evaluate(async () => {
    const { SYSTEMS } = await import('./src/systems/index.js'), { MAPS } = await import('./src/world/maps.js'), { G } = await import('./src/systems/state.js');
    return {
      demo: !!window.__voiceDemo, dom: document.querySelectorAll('[id^=demo]').length, cls: document.body.classList.contains('demo'), ids: SYSTEMS.map((s) => s.id), maps: Object.keys(MAPS), hook: 'voiceWaves' in G,
      files: performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /systems\/voiceDemo|voiceDemoUi|wheelSfx|world\/piano|game\/(cart|voiceMove)/.test(u)),
      contracts: window.__game.CFG.contracts.map((c) => c.id), diff: window.__game.difficulty, cash: JSON.parse(localStorage.getItem('nocturne.wallet2')).cash, stars: localStorage.getItem('nocturne.stars2'),
    };
  });
  assert.deepEqual([n.demo, n.dom, n.cls, n.hook, n.files], [false, 0, false, false, []]);
  assert.ok(!n.ids.includes('voiceDemo') && ['net', 'board', 'campaign', 'levelStars', 'economy', 'tutorial'].every((id) => n.ids.includes(id)), n.ids.join());
  assert.deepEqual(n.maps.includes('mansion') && n.maps.includes('dacha'), true); assert.ok(!n.contracts.includes('voiceDemo'));
  assert.deepEqual([n.diff, n.cash, n.stars], ['hard', 1234, SAVED['nocturne.stars2']]);
  assert.deepEqual(e2, []);
  await ctx.close();
});
