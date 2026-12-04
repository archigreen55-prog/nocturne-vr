// W8a: playing with friends (plan-multiplayer §1, §6.1). Two tabs of one Chromium are the host and a
// guest; they talk through BroadcastChannel (?net=local: the public relays are out of reach from the
// cloud), with the host's world sent 15 times a second and the guest's pose 20 times a second, exactly
// as over WebRTC. What is checked: the code and the link, the libraries load, no secrets in the code,
// the guest joins from the link, both see each other, the host's guard watches and catches the guest,
// doors and loot go through the host, a lost packet stream and its return, a lost host, lag and loss.
// Real phones, NAT, TURN and the public relays are for people (plan §6.2).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { newContext, ROOT } from './harness.mjs';
import { browser, open, test, base, preview, LAND, UA, fingerPressEl, quickTap, hostHasGuest } from './runner.mjs';

const wait = (page, ms) => page.waitForTimeout(ms);
// real time passes (the network) while the game steps (its clock): n steps of 1/72 s, 20 ms apart
async function run(pages, seconds) {
  for (let t = 0; t < seconds; t += 0.1) {
    for (const p of pages) await p.evaluate(() => window.__game.sim(0.1));
    await wait(pages[0], 30);
  }
}

test('net: room code, invitation link, libraries, no secrets in the code', async () => {
  // no keys, tokens or passwords in the game's code (it is public)
  const files = [];
  (function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|mjs|html|json)$/.test(f)) files.push(p); } })(join(ROOT, 'src'));
  files.push(join(ROOT, 'tools/turn-worker/worker.js'), join(ROOT, 'tools/turn-worker/deploy.mjs'), join(ROOT, '.github/workflows/turn-worker.yml'));   // W8c: the TURN Worker too
  const bad = [];
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/(api[_-]?key|token|secret|credential|password)\s*[:=]\s*['"`]([^'"`]{12,})['"`]/gi)) bad.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(bad, [], 'secrets in src/ or the TURN Worker');
  // the workflow takes the keys only from GitHub's secrets
  const wf = readFileSync(join(ROOT, '.github/workflows/turn-worker.yml'), 'utf8');
  for (const k of ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN', 'TURN_KEY_ID', 'TURN_KEY_API_TOKEN']) assert.ok(wf.includes('${{ secrets.' + k + ' }}'), k);
  const net = readFileSync(join(ROOT, 'src/config/net.js'), 'utf8');
  for (const url of net.match(/['"](?:wss?|stun|turns?|https?):[^'"]*['"]/g) || []) assert.ok(!/[?&](key|token|secret)=/i.test(url), url);

  const ctx = await newContext(browser);
  const { page, errors } = await open(ctx, preview + '?map=dacha');
  const r = await page.evaluate(async () => {
    const room = await import('./src/net/room.js');
    const code = room.newCode();
    const link = room.roomLink('483921', 'mansion');
    const nostr = await import('trystero-nostr'), torrent = await import('trystero-torrent');
    const { default: qrcode } = await import('qrcode-generator');
    const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
    return {
      code, codeOk: /^\d{6}$/.test(code), pretty: room.prettyCode('483921'), clean: room.cleanCode(' 483-921 '),
      link, back: room.roomFromUrl(new URL(link).search), bad: room.roomFromUrl('?room=12'),
      libs: typeof nostr.joinRoom === 'function' && typeof torrent.joinRoom === 'function' && typeof nostr.selfId === 'string',
      relays: typeof nostr.getRelaySockets === 'function' && typeof torrent.getRelaySockets === 'function',   // Б10
      qr: qr.getModuleCount() >= 21,
      lobby: !!document.querySelector('#netbox #netcreate') && !!document.querySelector('#netbox #netjoin'),
    };
  });
  assert.equal(r.codeOk, true, r.code);
  assert.equal(r.pretty, '483 921');
  assert.equal(r.clean, '483921');
  assert.ok(r.link.includes('/preview/test/') && r.link.includes('room=483921') && r.link.includes('map=mansion'), r.link);
  assert.equal(r.back, '483921');
  assert.equal(r.bad, null);
  assert.equal(r.libs, true, 'Trystero (nostr, torrent) loads from vendor/');
  assert.equal(r.relays, true, 'the libraries say which relays answered (Б10)');
  assert.equal(r.qr, true);
  assert.equal(r.lobby, true);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('net: two tabs — the guest joins from the link, the guard sees and catches it, doors and loot go through the host', async () => {
  const ctx = await newContext(browser, { viewport: { width: 1000, height: 700 } });
  const host = await open(ctx, base + '?net=local');
  const code = '271828';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  // the guest opens the invitation link: the card «Приєднатись»
  const guest = await open(ctx, base + `?room=${code}&net=local`);
  const card = await guest.page.evaluate(() => ({ card: !document.querySelector('#netcard').hidden, code: document.querySelector('#netcode').value }));
  assert.equal(card.card, true, 'the link shows the join card');
  assert.equal(card.code, '271 828');
  await guest.page.fill('#netname', 'Оля');
  await guest.page.click('#netjoin');
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  const pages = [host.page, guest.page];
  for (const p of pages) await p.evaluate(() => { const g = window.__game; g.playing = true; for (const l of g.lurkers) l.update = () => {}; });
  await run(pages, 0.6);
  const lobby = await host.page.evaluate(() => window.__game.net.state());
  assert.equal(lobby.players.length, 2, JSON.stringify(lobby.players));
  assert.ok(lobby.players.some((p) => p.name === 'Оля'), 'the host lists the guest');
  const gl = await guest.page.evaluate(() => ({ s: window.__game.net.state(), text: document.querySelector('#netlist').textContent, isGuest: window.__game.net.isGuest }));
  assert.equal(gl.isGuest, true);
  assert.ok(gl.text.includes('Аня') && gl.text.includes('Оля'), gl.text);

  // 1. the guest walks into the yard: the host sees it there (its pose, interpolated)
  await guest.page.evaluate(() => window.__game.player.teleport(-4, 1.6, 0));
  await run(pages, 1);
  const seen = await host.page.evaluate(() => window.__game.net.state().remotes[0]);
  assert.ok(Math.abs(seen.x + 4) < 0.3 && Math.abs(seen.z - 1.6) < 0.3, JSON.stringify(seen));
  assert.equal(seen.inGame, true, 'the guest is in G.players on the host');
  // and the guest sees the host (at the van)
  const hostOnGuest = await guest.page.evaluate(() => window.__game.net.state().remotes.find((r) => r.pid));
  assert.ok(hostOnGuest, 'the guest draws the host');

  // 2. a door: the guest asks, the host swings it, the guest's copy follows
  const door = await guest.page.evaluate(() => {
    const g = window.__game, d = g.level.doors.find((x) => !x.locked && x.floor === 0);
    g.useDoor(d);
    return g.level.doors.indexOf(d);
  });
  await run(pages, 1.2);
  const doorState = await Promise.all(pages.map((p) => p.evaluate((i) => +window.__game.level.doors[i].target.toFixed(2), door)));
  assert.notEqual(doorState[0], 0, 'the host opened the door for the guest');
  assert.equal(doorState[0], doorState[1], 'the guest shows the host’s door');

  // 2b. plan 2026-11-19: the guest on the street behind the north wall asks for the dacha's big vase — the host says no
  const vase = await guest.page.evaluate(() => { const g = window.__game; g.player.teleport(4.3, -14.75, Math.PI); return g.loot.items.findIndex((x) => x.id === 'vase'); });
  await run(pages, 0.6);
  // the host has the guest there (tests/runner.mjs hostHasGuest): its no is for the wall, not for where the guest was
  assert.ok(await hostHasGuest(host.page, guest.page, () => run(pages, 0.1)) <= 0.5, 'the host has the guest behind the wall');
  await guest.page.evaluate(async (i) => { const { G } = await import('./src/systems/state.js'); G.netIntent('take', { i }); }, vase);
  await run(pages, 0.8);
  assert.equal(await host.page.evaluate((i) => window.__game.loot.items[i].netHolder || '', vase), '', 'not through the wall');

  // 3. loot: the guest takes an item (the host decides), carries it and puts it in the van
  const item = await guest.page.evaluate(() => {
    const g = window.__game, it = g.loot.items.find((x) => x.takeable && !x.twoHanded && !x.throwable && !x.trap && !x.heavy && !x.prop);
    const p = it.mesh.position;
    g.player.teleport(p.x + 0.6, p.z, Math.PI / 2, it.floor ? 3 : 0);
    window.__item = g.loot.items.indexOf(it);
    return window.__item;
  });
  await run(pages, 0.6);
  await hostHasGuest(host.page, guest.page, () => run(pages, 0.1));   // the host has the guest by the item (runner.mjs)
  await guest.page.evaluate(async (i) => { const { G } = await import('./src/systems/state.js'); G.netIntent('take', { i }); }, item);
  await run(pages, 0.8);
  const held = await Promise.all([
    host.page.evaluate((i) => window.__game.loot.items[i].netHolder || '', item),
    guest.page.evaluate((i) => window.__game.hands.desk === window.__game.loot.items[i], item),
  ]);
  assert.ok(held[0].startsWith('p'), 'the host gave the item to the guest: ' + held[0]);
  assert.equal(held[1], true, 'the guest carries it (in front of its eyes)');
  await guest.page.evaluate(() => { const g = window.__game, V = g.CFG.round.vanZone; g.player.teleport(V.x, V.z, 0); });
  await run(pages, 0.8);
  await guest.page.evaluate(async () => { const { G } = await import('./src/systems/state.js'); G.netIntent('put', { atVan: true }); });
  await run(pages, 2.5);
  const delivered = await Promise.all(pages.map((p) => p.evaluate((i) => window.__game.loot.items[i].delivered, item)));
  assert.deepEqual(delivered, [true, true], 'delivered on the host and on the guest');

  // 4. the host's guard: the guest in the yard in front of it is the one it watches; then it catches it
  await guest.page.evaluate(() => window.__game.player.teleport(-4, 1.6, 0));
  await run(pages, 0.6);
  await host.page.evaluate(() => {
    const g = window.__game, P = g.patrol, S0 = g.level.spawn;
    g.player.teleport(S0.x, S0.z, S0.yaw);
    P.interrupt(); P.state = 'task'; P.path = []; P.timer = 0; P.queue.length = 0; P.queue.push({ type: 'wait', t: 999, label: 'test' });
    P.x = -4; P.z = 4.2; P.y = 0; P.heading = 0; P.headYaw = 0;
  });
  let chase = null;
  const trace = [];   // what the guard did, step by step (shown if it never chased the guest)
  for (let i = 0; i < 40 && !chase; i++) {
    await run(pages, 0.25);
    const st = await host.page.evaluate(() => {
      const g = window.__game, P = g.patrol, r = g.net.state().remotes[0] || {};
      return { s: P.state, m: +P.meter.toFixed(2), v: P.visible, tgt: P.target ? (P.target.remote ? 'guest' : 'host') : null, at: [+P.x.toFixed(1), +P.z.toFixed(1)], guest: [r.x, r.z, r.inGame ? 'in' : 'out'], ph: g.round.phase, caught: g.caughtT >= 0 };
    });
    trace.push(st);
    chase = st.s === 'chase' && st.tgt === 'guest' ? 'remote' : null;
  }
  assert.equal(chase, 'remote', `the guard chases the guest: ${JSON.stringify(trace.slice(-8))}`);
  let onGuest = null;   // the next state packet brings it (the network is real time)
  for (let i = 0; i < 20 && onGuest !== 'chase'; i++) { await wait(guest.page, 50); onGuest = await guest.page.evaluate(() => window.__game.guards[0].state); }
  assert.equal(onGuest, 'chase', 'the guest sees the guard chasing');
  let caught = null;
  for (let i = 0; i < 60 && !caught; i++) {
    await run(pages, 0.25);
    caught = await guest.page.evaluate(() => (window.__game.caughtT >= 0 || window.__game.round.phase === 'result' ? window.__game.round.phase : null));
  }
  assert.ok(caught, 'the guest was caught');
  await run(pages, 2);
  const result = await Promise.all(pages.map((p) => p.evaluate(() => ({ phase: window.__game.round.phase, kind: window.__game.round.result && window.__game.round.result.kind, verdict: !!window.__game.verdict }))));
  assert.deepEqual(result.map((x) => x.phase), ['result', 'result']);
  assert.equal(result[1].kind, 'caught');
  assert.equal(result[1].verdict, true, 'the guest has its result board');

  // 5. a new round from the host: the guest follows
  await host.page.evaluate(() => window.__game.newRound());
  await run(pages, 1);
  const again = await guest.page.evaluate(() => window.__game.round.phase);
  assert.equal(again, 'ready');
  // a guest cannot start a round or change the contract
  const refused = await guest.page.evaluate(() => { window.__game.newRound(); return window.__game.flashText; });
  assert.ok(/ведучий/.test(refused), refused);

  assert.deepEqual(host.errors, [], 'host errors');
  assert.deepEqual(guest.errors, [], 'guest errors');
  await ctx.close();
});

test('net: lag and loss, a guest that drops out and comes back, a lost host', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 600 } });
  const host = await open(ctx, base + '?net=local');
  const code = '314159';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'frol'), code);
  const guest = await open(ctx, base + '?net=local');
  await guest.page.evaluate((code) => { window.__game.CFG.net.hostLostAfter = 2; return window.__game.net.open(code, 'guest', 'Оля', 'rita'); }, code);
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  const pages = [host.page, guest.page];
  for (const p of pages) await p.evaluate(() => { window.__game.playing = true; for (const l of window.__game.lurkers) l.update = () => {}; for (const g of window.__game.guards) g.update = () => null; });

  // lag 150 ms ± 40 and 5 % loss on the host's side: the guest's body still moves smoothly there
  await host.page.evaluate(() => Object.assign(window.__game.net.sim, { lag: 150, jitter: 40, loss: 0.05 }));
  const xs = [];
  for (let i = 0; i < 24; i++) {
    await guest.page.evaluate((i) => window.__game.player.teleport(-6 + i * 0.1, 3, 0), i);
    await run(pages, 0.1);
    xs.push(await host.page.evaluate(() => { const r = window.__game.net.state().remotes[0]; return r ? r.x : null; }));
  }
  const moving = xs.slice(xs.findIndex((x) => x !== null && x < -5));   // from the moment it reached the teleport (the jump from the van is the teleport)
  let back = 0;
  for (let i = 1; i < moving.length; i++) if (moving[i] < moving[i - 1] - 0.05) back++;
  assert.ok(moving.length > 10 && moving.at(-1) > -5, JSON.stringify(xs));
  assert.equal(back, 0, 'no jumps backwards: ' + JSON.stringify(xs));
  await host.page.evaluate(() => Object.assign(window.__game.net.sim, { lag: 0, jitter: 0, loss: 0 }));

  // the guest goes silent: «зв'язок…», out of the guards' sight; it comes back as itself
  await guest.page.evaluate(() => { window.__game.net.sim.cut = true; });
  await wait(host.page, 3600);
  await run([host.page], 0.3);
  const lost = await host.page.evaluate(() => ({ r: window.__game.net.state().remotes[0], n: window.__game.net.players.length, flash: window.__game.flashText }));
  assert.equal(lost.r.lost, true);
  assert.equal(lost.n, 1, 'out of G.players while silent');
  await guest.page.evaluate(() => { window.__game.net.sim.cut = false; });
  await run(pages, 1);
  const back2 = await host.page.evaluate(() => ({ r: window.__game.net.state().remotes, n: window.__game.net.players.length }));
  assert.equal(back2.r.length, 1, 'the same player, not a second one');
  assert.equal(back2.r[0].lost, false);
  assert.equal(back2.n, 2);

  // the host goes silent: the guest says so and offers solo play
  await host.page.evaluate(() => { window.__game.net.sim.cut = true; });
  await wait(guest.page, 2600);
  await run([guest.page], 0.3);
  const gone = await guest.page.evaluate(() => ({ s: window.__game.net.state(), solo: !document.querySelector('#netsolo').hidden }));
  assert.equal(gone.s.hostLost, true);
  assert.equal(gone.solo, true, '«Грати самому» is offered');
  assert.deepEqual(host.errors, []);
  assert.deepEqual(guest.errors, []);
  await ctx.close();
});

test('net: two phones — the lobby and «Приєднатись» by finger, «Взяти» / «Покласти» go through the host (Pixel landscape)', async () => {
  const ctx = await newContext(browser, LAND);
  const host = await open(ctx, base + '?net=local');
  const code = '161803';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + `?room=${code}&net=local`);
  const cdp = await ctx.newCDPSession(guest.page);
  // the lobby fits the small screen: the join button is reachable by finger
  await guest.page.locator('#netjoin').scrollIntoViewIfNeeded();
  await fingerPressEl(guest.page, cdp, '#netjoin');
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  await guest.page.locator('#start').scrollIntoViewIfNeeded();
  await guest.page.tap('#start');
  await guest.page.waitForFunction(() => window.__game.playing);
  await host.page.evaluate(() => { const g = window.__game; g.playing = true; for (const l of g.lurkers) l.update = () => {}; for (const p of g.guards) p.update = () => null; });
  await guest.page.evaluate(() => { for (const l of window.__game.lurkers) l.update = () => {}; });
  const pages = [host.page, guest.page];
  // stand in front of a small item: the context button says «Взяти»
  const item = await guest.page.evaluate(() => {
    const g = window.__game, it = g.loot.items.find((x) => x.takeable && !x.twoHanded && !x.throwable && !x.trap && !x.heavy && !x.prop && x.mesh.position.y < 1.2);
    const p = it.mesh.position;
    g.player.teleport(p.x, p.z + 0.9, 0); g.player.lookYaw = 0; g.player.lookPitch = -0.45; g.sim(0.2);
    return g.loot.items.indexOf(it);
  });
  await run(pages, 0.5);
  const label = await guest.page.evaluate(() => document.querySelector('#touch .act').textContent);
  assert.equal(label, 'Взяти', 'aimed at the item');
  await quickTap(cdp, await guest.page.evaluate(() => { const b = document.querySelector('#touch .act').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }));
  await run(pages, 1);
  const held = await Promise.all([host.page.evaluate((i) => !!window.__game.loot.items[i].netHolder, item), guest.page.evaluate((i) => window.__game.hands.desk === window.__game.loot.items[i], item)]);
  assert.deepEqual(held, [true, true], 'the host gave it; the guest carries it');
  await run(pages, 0.3);
  await quickTap(cdp, await guest.page.evaluate(() => { const b = document.querySelector('#touch .act').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }));
  await run(pages, 1.5);
  const put = await Promise.all([host.page.evaluate((i) => ({ holder: window.__game.loot.items[i].netHolder || '', state: window.__game.loot.items[i].state }), item), guest.page.evaluate(() => window.__game.hands.desk)]);
  assert.equal(put[0].holder, '', 'put down');
  assert.equal(put[1], null);
  assert.deepEqual(host.errors, []);
  assert.deepEqual(guest.errors, []);
  await ctx.close();
});

test('net: a guest in the VR emulator (IWER Quest 3) walks with the stick; the host sees it move', async () => {
  const ctx = await newContext(browser, { userAgent: UA.quest });
  await ctx.addInitScript({ content: (readFileSync(join(ROOT, 'node_modules/iwer/build/iwer.min.js'), 'utf8')) + `
    window.__xrDevice = new IWER.XRDevice(IWER.metaQuest3);
    window.__xrDevice.installRuntime({ forceInstall: true });` });
  const host = await open(ctx, base + '?net=local');
  const code = '577215';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + '?net=local');
  await guest.page.evaluate((code) => window.__game.net.open(code, 'guest', 'Оля', 'nazar'), code);
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  await guest.page.waitForFunction(() => /ENTER VR/i.test(document.getElementById('vrbutton').textContent));
  await guest.page.click('#vrbutton');
  await guest.page.waitForFunction(() => window.__game.inVR, null, { timeout: 10000 });
  await host.page.evaluate(() => { window.__game.playing = true; for (const p of window.__game.guards) p.update = () => null; });
  await wait(guest.page, 800);
  const g0 = await guest.page.evaluate(() => ({ x: window.__game.player.head.x, z: window.__game.player.head.z }));
  await guest.page.evaluate(() => window.__xrDevice.controllers.left.updateAxes('thumbstick', 0, -1));
  await wait(guest.page, 2500);
  // software rendering of a stereo frame is slow and a frame's step is capped: walk on until 0.4 m (≤ 10 s more), the check is the same (W17)
  await guest.page.waitForFunction((g0) => Math.hypot(window.__game.player.head.x - g0.x, window.__game.player.head.z - g0.z) > 0.4, g0, { timeout: 10000 }).catch(() => {});
  await guest.page.evaluate(() => window.__xrDevice.controllers.left.updateAxes('thumbstick', 0, 0));
  await wait(guest.page, 800);
  const g1 = await guest.page.evaluate(() => ({ x: window.__game.player.head.x, z: window.__game.player.head.z }));
  const seen = await host.page.evaluate(() => window.__game.net.state().remotes[0]);
  assert.ok(Math.hypot(g1.x - g0.x, g1.z - g0.z) > 0.3, `the guest walked: ${JSON.stringify([g0, g1])}`);
  assert.ok(Math.hypot(seen.x - g1.x, seen.z - g1.z) < 0.15, `the host sees it where it is: ${JSON.stringify([g1, seen])}`);
  await guest.page.evaluate(() => window.__game.renderer.xr.getSession().end());
  assert.deepEqual(host.errors, []);
  assert.deepEqual(guest.errors, []);
  await ctx.close();
});

test('net: a minimized host is «на паузі» for the guest, not lost', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 600 } });
  const host = await open(ctx, base + '?net=local');
  const code = '141421';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + '?net=local');
  await guest.page.evaluate((code) => { window.__game.CFG.net.hostLostAfter = 2; return window.__game.net.open(code, 'guest', 'Оля', 'rita'); }, code);
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  // the host's page goes to the background: no frames, only timers
  await host.page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    window.__game.renderer.setAnimationLoop(null);
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await wait(guest.page, 3500);
  await guest.page.evaluate(() => window.__game.sim(0.2));
  const st = await guest.page.evaluate(() => ({ lost: window.__game.net.state().hostLost, flash: window.__game.flashText }));
  assert.equal(st.lost, false, 'still there');
  assert.deepEqual(host.errors, []);
  assert.deepEqual(guest.errors, []);
  await ctx.close();
});

// T3: the host listens on every kind of relay; a guest that found nobody on the first one finds it on the next
test('net: the guest finds the host after its first relay found nobody (T3)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 600 } });
  const host = await open(ctx, base + '?net=local');
  const code = '173205';
  await host.page.evaluate((code) => { window.__game.net.sim.strategies = true; return window.__game.net.open(code, 'host', 'Аня', 'zoya'); }, code);
  const guest = await open(ctx, base + '?net=local');
  await guest.page.evaluate((code) => {
    const g = window.__game; g.net.sim.strategies = true; g.net.sim.blockStrategy = 'nostr'; g.CFG.net.findTimeout = 1;
    return g.net.open(code, 'guest', 'Оля', 'rita');
  }, code);
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  const h = await host.page.evaluate(() => window.__game.net.state().transport);
  const g = await guest.page.evaluate(() => window.__game.net.state().transport);
  assert.deepEqual(h.strategies, ['nostr', 'torrent'], JSON.stringify(h));
  assert.deepEqual(g.tried, ['nostr', 'torrent'], JSON.stringify(g));
  assert.deepEqual(host.errors, []);
  assert.deepEqual(guest.errors, []);
  await ctx.close();
});

// T3: honest messages instead of one «не знайдено»; the build's version in the room
test('net: honest messages — no host, found but not connected, another version; the version in the room (T3)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 600 } });
  const status = (p) => p.evaluate(() => document.querySelector('#netstatus').textContent);
  // 1. nobody opened the room
  const a = await open(ctx, base + '?net=local');
  await a.page.evaluate(() => { const g = window.__game; g.net.sim.strategies = true; g.CFG.net.findTimeout = 0.5; return g.net.open('100001', 'guest', 'Оля', 'rita'); });
  await run([a.page], 1.5);
  assert.match(await status(a.page), /Не бачу ведучого кімнати 100 001/);
  // 2. the host is there, the connection fails (different networks)
  const host = await open(ctx, base + '?net=local');
  await host.page.evaluate(() => window.__game.net.open('100002', 'host', 'Аня', 'zoya'));
  const b = await open(ctx, base + '?net=local');
  await b.page.evaluate(() => { const g = window.__game; g.net.sim.failConnect = true; g.CFG.net.findTimeout = 0.5; return g.net.open('100002', 'guest', 'Оля', 'rita'); });
  await run([b.page, host.page], 1.5);
  assert.match(await status(b.page), /Ведучого знайдено, але з'єднатися не вдалося/);
  // 3. another build
  const c = await open(ctx, base + '?net=local');
  await c.page.evaluate(() => { const g = window.__game; g.net.fakeVersion('0.0.0-old'); return g.net.open('100002', 'guest', 'Оля', 'rita'); });
  await c.page.waitForFunction(() => /різні версії гри/.test(document.querySelector('#netstatus').textContent), null, { timeout: 10000 });
  // 4. the host's room shows the version
  const ver = await host.page.evaluate(() => ({ t: document.querySelector('#netver').textContent, v: window.__game.VERSION }));
  assert.equal(ver.t, `Версія гри: ${ver.v}`);
  for (const p of [a, host, b, c]) assert.deepEqual(p.errors, []);
  await ctx.close();
});

// B01: a guest that found nobody is back at the join form, not in a room that does not exist
test('net: a guest that found nobody sees the join form, not a room (B01)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 600 } });
  const { page, errors } = await open(ctx, base + '?net=local');
  await page.evaluate(() => { window.__game.CFG.net.findTimeout = 0.5; return window.__game.net.open('999999', 'guest', 'Оля', 'zoya'); });
  await run([page], 1.5);
  const r = await page.evaluate(() => ({ s: window.__game.net.state(), inn: document.querySelector('#netin').hidden, out: document.querySelector('#netout').hidden, status: document.querySelector('#netstatus').textContent, code: document.querySelector('#netcode').value }));
  assert.equal(r.s.role, null, 'not a guest any more');
  assert.equal(r.s.transport, null, 'the connection is closed');
  assert.equal(r.inn, true, 'no room on the screen');
  assert.equal(r.out, false, 'the join form is back');
  assert.match(r.status, /Не бачу ведучого/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

// T4a: the host picks the mission in the room (the levels of this house, 🔒 closed, the difficulty); the guest sees it
test('net: the host picks the level and the difficulty in the room, the guest sees the choice as text (T4a; decision 7.11)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 700 } });
  const host = await open(ctx, base + '?net=local');
  const code = '161803';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + `?room=${code}&net=local`);
  await guest.page.fill('#netname', 'Оля');
  await guest.page.click('#netjoin');
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  // the host's room: a button per contract of this house; the closed ones are disabled and marked 🔒
  const list = await host.page.evaluate(() => [...document.querySelectorAll('#netlevels button')].map((b) => ({ id: b.dataset.level, t: b.querySelector('.lv-name').textContent, n: b.querySelector('.lv-n').textContent, off: b.disabled })));
  assert.ok(list.length >= 2, JSON.stringify(list));
  assert.ok(list.filter((b) => b.off).every((b) => b.n === '🔒'), 'closed levels say 🔒');
  const pick = list.find((b) => !b.off && b.id !== 'first') || list.find((b) => !b.off);
  await host.page.click(`#netlevels button[data-level="${pick.id}"]`);
  await host.page.click('#netdiffs button[data-id="hard"]');
  await run([host.page, guest.page], 0.6);
  const h = await host.page.evaluate(() => ({ c: window.__game.contract.id, d: window.__game.difficulty, pressed: document.querySelector('#netlevels button[aria-pressed="true"]').dataset.level }));
  assert.equal(h.c, pick.id); assert.equal(h.d, 'hard'); assert.equal(h.pressed, pick.id);
  const g = await guest.page.evaluate(() => ({ c: window.__game.contract.id, d: window.__game.difficulty, text: document.querySelector('#netchoice').textContent, pick: document.querySelector('#netpick').hidden }));
  assert.equal(g.c, pick.id, 'the guest plays the host’s contract');
  assert.equal(g.d, 'hard');
  // the owner's decision of 7.11 (live test 19.11): a guest gets no cards and no difficulty buttons — only the host's choice as text
  assert.equal(g.pick, true, 'a guest has no level cards or difficulty buttons');
  const gv = await guest.page.evaluate(() => ({ goal: document.querySelector('#netgoal').textContent }));
  const hg = await host.page.evaluate(() => document.querySelector('#netgoal').textContent);
  assert.ok(/^Мета: .+/.test(gv.goal) && gv.goal === hg, `the goal line, the same for both: ${gv.goal} / ${hg}`);
  assert.ok(g.text.startsWith('Ведучий обрав: ') && g.text.includes(pick.t) && /важк/i.test(g.text), g.text);
  assert.deepEqual(host.errors, []); assert.deepEqual(guest.errors, []);
  await ctx.close();
});

// T4b: «Почати» in the host's room puts everybody into the round, no «Грати» page; nobody new joins a round under way
test('net: the host presses «Почати» — both are in the round on the same mission; a late guest is turned away (T4b)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 700 } });
  const host = await open(ctx, base + '?net=local');
  const code = '235711';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + `?room=${code}&net=local`);
  await guest.page.click('#netjoin');
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  const before = await guest.page.evaluate(() => ({ start: document.querySelector('#netstart').hidden, wait: document.querySelector('#netwait').hidden, playing: window.__game.playing }));
  assert.deepEqual(before, { start: true, wait: false, playing: false }, 'a guest waits for the host');
  await host.page.click('#netdiffs button[data-id="easy"]');
  await run([host.page, guest.page], 0.4);
  await host.page.waitForFunction(() => !document.querySelector('#netstart').disabled);
  await host.page.click('#netstart');
  await run([host.page, guest.page], 0.5);
  const st = await Promise.all([host.page, guest.page].map((p) => p.evaluate(() => ({ playing: window.__game.playing, c: window.__game.contract.id, d: window.__game.difficulty, overlay: document.querySelector('#overlay').style.display }))));
  assert.equal(st[0].playing, true, 'the host is in the round');
  assert.equal(st[1].playing, true, 'the guest is in the round by itself');
  assert.equal(st[1].overlay, 'none');
  assert.equal(st[0].c, st[1].c); assert.equal(st[1].d, 'easy');
  // the round under way: a new friend is turned away
  await host.page.evaluate(() => { window.__game.round.phase = 'heist'; });
  const late = await open(ctx, base + `?room=${code}&net=local`);
  await late.page.click('#netjoin');
  await late.page.waitForFunction(() => /Вилазка вже йде/.test(document.querySelector('#netstatus').textContent), null, { timeout: 10000 });
  for (const p of [host, guest, late]) assert.deepEqual(p.errors, []);
  await ctx.close();
});

// T4c: after the round everybody is back in the room (not the main menu); the host picks the next mission there
test('net: after the round both are back in the room screen (T4c)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 700 } });
  const host = await open(ctx, base + '?net=local');
  const code = '314271';
  // the host goes to «Грати з друзями» (the splash out of the way) and opens the room there
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + `?room=${code}&net=local`);
  await guest.page.click('#netjoin');
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  await host.page.click('#netstart');
  await run([host.page, guest.page], 0.5);
  // the round ends; both leave the round screen (a phone's summary «До кімнати», Esc on a PC: the overlay comes back)
  await host.page.evaluate(() => window.__game.round.finish('left'));
  await run([host.page, guest.page], 1.5);
  for (const p of [host.page, guest.page]) await p.evaluate(async () => { document.body.classList.remove('pages-all'); document.exitPointerLock(); const { pause2D } = await import('./src/systems/desktop.js'); pause2D(); });
  await run([host.page, guest.page], 0.2);
  const seen = await Promise.all([host.page, guest.page].map((p) => p.evaluate(() => [...document.querySelectorAll('#overlay section[data-page]')].filter((s) => !s.hidden).map((s) => s.dataset.page))));
  assert.deepEqual(seen, [['friends'], ['friends']], JSON.stringify(seen));
  // the host picks again: the round is back at the van for both
  const lv = await host.page.evaluate(() => [...document.querySelectorAll('#netlevels button')].find((b) => !b.disabled).dataset.level);
  await host.page.click(`#netlevels button[data-level="${lv}"]`);
  await run([host.page, guest.page], 0.6);
  const ph = await Promise.all([host.page, guest.page].map((p) => p.evaluate(() => window.__game.round.phase)));
  assert.deepEqual(ph, ['ready', 'ready'], JSON.stringify(ph));
  for (const p of [host, guest]) assert.deepEqual(p.errors, []);
  await ctx.close();
});

// T5 (decision R-11.3): the board at the van is the host's — the guest's has no control buttons and says who runs it
test('net: the guest presses every board button — nothing changes on the host; the guest’s board has no control buttons (T5)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 700 } });
  const host = await open(ctx, base + '?net=local');
  const code = '271801';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + `?room=${code}&net=local`);
  await guest.page.click('#netjoin');
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  for (const p of [host.page, guest.page]) await p.evaluate(() => { window.__game.playing = true; });
  await run([host.page, guest.page], 0.5);
  const snap = () => host.page.evaluate(() => ({ c: window.__game.contract.id, d: window.__game.difficulty, ph: window.__game.round.phase, page: window.__game.boardPage }));
  const before = await snap(), url = guest.page.url();
  const ids = ['leave', 'again', 'cprev', 'cnext', 'diff', 'mappage', 'nextlvl', 'go', 'levels', 'shop', 'sprev', 'snext', 'buy:sneakers', 'buy:trap:soap', 'micpage', 'lurkers', 'papers', 'map:mansion', 'back'];
  const flashes = [];
  for (const id of ids) {
    await guest.page.evaluate((id) => window.__game.pressBoard(id), id);
    await run([host.page, guest.page], 0.2);
    flashes.push(await guest.page.evaluate(() => window.__game.flashText));
  }
  assert.deepEqual(await snap(), before, 'the host’s round is as it was');
  assert.equal(guest.page.url(), url, 'the guest did not reload (no map change)');
  const g = await guest.page.evaluate(() => ({ welcomed: window.__game.net.state().welcomed, buttons: window.__game.board.buttons.map((b) => b.id), page: window.__game.boardPage, playing: window.__game.playing }));
  assert.equal(g.welcomed, true);
  assert.ok(g.buttons.every((id) => id === 'play'), JSON.stringify(g.buttons));
  assert.equal(g.playing, true, '«Карта…» did not throw the guest into the menu');
  assert.ok(!flashes.some((t) => t === 'Це вирішує ведучий'), JSON.stringify(flashes));
  for (const p of [host, guest]) assert.deepEqual(p.errors, []);
  await ctx.close();
});

// B03: a double tap on «Увійти в кімнату» (two open() at once) leaves one working connection
test('net: a double tap on «Увійти в кімнату» opens one connection (B03)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 600 } });
  const host = await open(ctx, base + '?net=local');
  const code = '314159';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + '?net=local');
  await guest.page.evaluate((code) => Promise.all([window.__game.net.open(code, 'guest', 'Оля', 'rita'), window.__game.net.open(code, 'guest', 'Оля', 'rita')]), code);
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  const pages = [host.page, guest.page];
  for (const p of pages) await p.evaluate(() => { const g = window.__game; g.playing = true; for (const l of g.lurkers) l.update = () => {}; });
  await run(pages, 1);
  await guest.page.evaluate(() => window.__game.player.teleport(-4, 1.6, 0));
  await run(pages, 4);
  const r = await host.page.evaluate(() => window.__game.net.state().remotes);
  assert.equal(r.length, 1, JSON.stringify(r));
  assert.ok(Math.abs(r[0].x + 4) < 0.3 && Math.abs(r[0].z - 1.6) < 0.3 && !r[0].lost, JSON.stringify(r[0]));
  const peers = await guest.page.evaluate(() => window.__game.net.state().transport.peers);
  assert.equal(peers, 1, 'the guest has one connection to the host');
  for (const p of [host, guest]) assert.deepEqual(p.errors, []);
  await ctx.close();
});

// B04: the guest has the devices of the host's level (campaign v2: none on its ladder yet — the guest's page is given them
// from level 5 for the test), and the host does not run a device its level has not got
test('net: the guest has the host’s devices for the level; a guest cannot switch on a device the level has not got (B04)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 600 } });
  await ctx.addInitScript(() => { window.__NOCTURNE_TEST = { ...(window.__NOCTURNE_TEST || {}), campaign: true }; });
  const host = await open(ctx, base + '?net=local');
  const code = '577215';
  await host.page.evaluate((code) => { window.__game.setContract('chest'); return window.__game.net.open(code, 'host', 'Аня', 'zoya'); }, code);
  const guest = await open(ctx, base + '?net=local');
  const before = await guest.page.evaluate(() => { window.__game.CFG.campaign.mechanics.devices = 5; window.__game.setContract('clock'); return window.__game.devices.enabled; });
  assert.equal(before, true, 'the guest alone on level 5 (devices from 5 on this page) has the devices');
  await guest.page.evaluate((code) => window.__game.net.open(code, 'guest', 'Оля', 'rita'), code);
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  await run([host.page, guest.page], 0.5);
  const g = await guest.page.evaluate(() => ({ c: window.__game.contract.id, dev: window.__game.devices.enabled }));
  assert.deepEqual(g, { c: 'chest', dev: false }, 'level 2 of the host: no devices on the guest either');
  // a guest asks anyway (an old build): the host does not switch it on
  await host.page.evaluate(() => { window.__game.round.phase = 'heist'; });
  await guest.page.evaluate(async () => { const { useDevice } = await import('./src/systems/distract.js'); useDevice(window.__game.devices.list[0]); });
  await run([host.page, guest.page], 0.5);
  assert.equal(await host.page.evaluate(() => window.__game.devices.list.some((d) => d.on || d.ringing || d.uses)), false, 'nothing switched on at the host');
  for (const p of [host, guest]) assert.deepEqual(p.errors, []);
  await ctx.close();
});

// B05: a guest that leaves the room in the middle of a round gets a clean solo game, not the host's half-world
test('net: a guest that leaves mid-round gets a clean solo game (B05)', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 700 } });
  const host = await open(ctx, base + '?net=local');
  const code = '662607';
  await host.page.evaluate((code) => window.__game.net.open(code, 'host', 'Аня', 'zoya'), code);
  const guest = await open(ctx, base + `?room=${code}&net=local`);
  await guest.page.click('#netjoin');
  await guest.page.waitForFunction(() => window.__game.net.state().welcomed, null, { timeout: 15000 });
  await host.page.evaluate(() => { window.__game.round.phase = 'heist'; });
  await run([host.page, guest.page], 0.5);
  assert.equal(await guest.page.evaluate(() => window.__game.round.phase), 'heist', 'the guest is in the host’s round');
  await guest.page.click('#netleave');
  const reloaded = await guest.page.waitForURL((u) => !u.search.includes('room='), { timeout: 15000, waitUntil: 'commit' }).then(() => true, () => false);
  // the reloaded page's game: 90 s, as open() / reloadGame() (tests/runner.mjs; 30 s ran out on GitHub's machines once)
  if (reloaded) await guest.page.waitForFunction(() => window.__game && window.__game.round, null, { timeout: 90000, polling: 200 });
  const g = await guest.page.evaluate(() => ({ phase: window.__game.round.phase, url: location.search, role: window.__game.net.state().role }));
  assert.ok(reloaded, `the page reloads (now: ${JSON.stringify(g)})`);
  assert.equal(g.phase, 'ready', 'a clean round of its own');
  assert.ok(!g.url.includes('room='), g.url);
  assert.equal(g.role, null);
  assert.deepEqual(host.errors, []);
  await ctx.close();
});

// W8c: the TURN Worker (tools/turn-worker/worker.js) run here in Node with a fake Cloudflare: only the game's
// site gets a permission, OPTIONS for the browser's preflight, a brake per address, Cloudflare's answer passed on
test('net (W8c): the TURN Worker — only the game’s pages, a brake per address, the permission from Cloudflare', async () => {
  const { default: W } = await import(pathToFileURL(join(ROOT, 'tools/turn-worker/worker.js')).href + '?t=' + Date.now());
  const env = { TURN_KEY_ID: 'kid', TURN_KEY_API_TOKEN: 'tok' };
  const asked = [];
  const fetch0 = globalThis.fetch;
  globalThis.fetch = async (url, init) => { asked.push({ url: String(url), auth: init.headers.Authorization, body: JSON.parse(init.body) }); return Response.json({ iceServers: { urls: ['stun:stun.cloudflare.com:3478', 'turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' } }); };
  try {
    const SITE = 'https://archigreen55-prog.github.io';
    const req = (origin, ip = '1.1.1.1', method = 'GET') => new Request('https://w.example/', { method, headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': ip } });
    assert.equal((await W.fetch(req('https://evil.example'), env)).status, 403, 'another site');
    assert.equal((await W.fetch(req(null), env)).status, 403, 'no Origin');
    const pre = await W.fetch(req(SITE, '1.1.1.1', 'OPTIONS'), env);
    assert.equal(pre.status, 204); assert.equal(pre.headers.get('Access-Control-Allow-Origin'), SITE);
    const ok = await W.fetch(req(SITE), env);
    assert.equal(ok.status, 200);
    const j = await ok.json();
    assert.equal(j.ttl, 14400, '4 hours');
    assert.equal(j.iceServers.username, 'u');
    assert.equal(asked[0].url, 'https://rtc.live.cloudflare.com/v1/turn/keys/kid/credentials/generate');
    assert.equal(asked[0].auth, 'Bearer tok'); assert.equal(asked[0].body.ttl, 14400);
    // the brake: 6 a minute from one address (the OPTIONS did not count)
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await W.fetch(req(SITE), env)).status);
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429]);
    assert.equal((await W.fetch(req(SITE, '2.2.2.2'), env)).status, 200, 'another address is not braked');
    // Cloudflare down: 502, no keys in the answer
    globalThis.fetch = async () => new Response('x', { status: 500 });
    const bad = await W.fetch(req(SITE, '3.3.3.3'), env);
    assert.equal(bad.status, 502); assert.doesNotMatch(await bad.text(), /tok|kid/);
  } finally { globalThis.fetch = fetch0; }
});

// W8c: the game asks the Worker for a permission and adds its TURN addresses (not port 53) to the ICE servers;
// a Worker that is down or slow = STUN only, nothing for the player; the report has the «net» block
test('net (W8c): the game takes a TURN permission (kept), plays on without one; the report says directly or through TURN', async () => {
  const ctx = await newContext(browser, { viewport: { width: 900, height: 600 } });
  let hits = 0, mode = 'ok';
  await ctx.route('**/__turn', async (route) => {
    hits++;
    if (mode === 'down') return route.fulfill({ status: 502, body: 'x' });
    if (mode === 'slow') { await new Promise((res) => setTimeout(res, 4000)); return route.abort().catch(() => {}); }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ iceServers: { urls: ['stun:stun.cloudflare.com:3478', 'turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:5349?transport=tcp', 'turn:turn.cloudflare.com:53?transport=udp'], username: 'u', credential: 'c' }, ttl: 14400 }) });
  });
  const { page, errors } = await open(ctx, base + '?net=local');
  // the module the game uses (its ?v= address)
  const ask = (fresh) => page.evaluate(async (fresh) => {
    const M = await import(performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.includes('/src/net/transport.js')));
    const N = window.__game.CFG.net;
    N.turnOrigin = location.origin; N.turnWorker = location.origin + '/__turn'; N.turnTimeout = 1;
    if (fresh) M.forgetTurn();
    const t0 = performance.now(), servers = await M.turnServers();
    return { servers, state: { ...M.turnState }, ms: performance.now() - t0 };
  }, fresh);
  const a = await ask(true);
  assert.equal(a.servers.length, 1);
  assert.deepEqual(a.servers[0].urls, ['stun:stun.cloudflare.com:3478', 'turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:5349?transport=tcp'], 'port 53 left out: ' + JSON.stringify(a.servers));
  assert.equal(a.servers[0].username, 'u');
  assert.equal(a.state.got, true);
  await ask(false);
  assert.equal(hits, 1, 'kept for its 4 hours (less 10 min): asked once');
  for (const m of ['down', 'slow']) {   // no TURN, no error for the player, at most the time-out
    mode = m;
    const r = await ask(true);
    assert.deepEqual(r.servers, [], m + ': ' + JSON.stringify(r));
    assert.ok(r.state.error, `${m}: the reason kept for the report`);
    assert.ok(r.ms < 2500, `${m}: ${r.ms} ms`);
  }
  // another site never asks (the Worker would refuse it anyway)
  const other = await page.evaluate(async () => {
    const M = await import(performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.includes('/src/net/transport.js')));
    M.forgetTurn(); window.__game.CFG.net.turnOrigin = 'https://archigreen55-prog.github.io';
    return { servers: await M.turnServers(), asked: M.turnState.asked };
  });
  assert.deepEqual(other, { servers: [], asked: 0 }, JSON.stringify(other));
  // the report's «net» block: no room, then a room (nobody joined yet)
  const rep = async () => JSON.parse(await page.evaluate(async () => (await import(performance.getEntriesByType('resource').map((e) => e.name).find((u) => u.includes('/src/systems/startScreen.js')))).reportText()));
  const r0 = await rep();
  assert.equal(r0.net.room, false); assert.equal(r0.net.turn.configured, true);
  await page.evaluate(() => window.__game.net.open('606060', 'host', 'Аня', 'zoya'));
  const r1 = await rep();
  assert.equal(r1.net.room, true); assert.equal(r1.net.role, 'host');
  assert.equal(r1.net.link, 'none'); assert.equal(r1.net.connection, 'ще не з\'єдналось');
  // the browser's own line for the Worker's 502 / the aborted request is in the console; nothing else
  assert.deepEqual(errors.filter((e) => !/Failed to load resource|__turn/.test(e)), [], JSON.stringify(errors));
  await ctx.close();
});
