// Trailer mode (dev only, ?trailer=<shot>: src/debug/trailer.js, the shots in src/debug/trailerShots.js) and its
// capture tool (tools/capture-trailer.mjs): every shot opens, stages itself and plays its first 2 s, frame by frame
// on the page's own clock as the tool drives it, with no error. A small window at 10 frames a second: the drawing is
// what takes the time here (software WebGL), and the 2 s of the game are the same 2 s either way. With the sound on
// (&audio=1: rendered offline, in step with the frames), as the capture tool runs it.
import assert from 'node:assert/strict';
import { newContext } from './harness.mjs';
import { browser, test, base } from './runner.mjs';

// the page's clock is the trailer's (frozen between steps): a wait in the page (waitForFunction) would never poll
async function until(page, fn, timeout = 90000) {
  const end = Date.now() + timeout;
  for (;;) {
    try { if (await page.evaluate(fn)) return; } catch (e) { if (!/context was destroyed|navigation|Target closed/i.test(e.message)) throw e; }
    if (Date.now() > end) throw new Error(`timed out after ${timeout / 1000} s waiting for ${fn}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

test('trailer: every shot (?trailer=<shot>&capture=1) loads, stages itself and runs 2 s frame by frame with no error', async () => {
  const FPS = 10, SECS = 2;
  const ctx = await newContext(browser, { viewport: { width: 270, height: 480 } }, { menu: true });
  const lp = await ctx.newPage();
  await lp.goto(base + '?trailer=list&nosplash=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await until(lp, () => !!(window.__trailer && window.__trailer.list));
  const shots = await lp.evaluate(() => window.__trailer.list());
  await lp.close();
  assert.ok(shots.length >= 10, `shots: ${shots.map((s) => s.name)}`);
  assert.equal(new Set(shots.map((s) => s.name)).size, shots.length, 'shot names are unique');
  const bad = [];
  for (const s of shots) {
    assert.match(s.name, /^[a-z0-9-]+$/, 'a shot name is a stable file name');
    assert.ok(s.secs >= 3 && s.secs <= 9, `${s.name}: ${s.secs} s (3–8 s a shot, a little over for a cut)`);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.goto(`${base}?trailer=${s.name}&capture=1&nosplash=1&fps=${FPS}&map=${s.map}&audio=1&audioSecs=60`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await until(page, () => !!(window.__trailer && window.__trailer.ready));
    const r = await page.evaluate(async ([n]) => {
      const W = window.__trailer;
      if (W.error) return { error: W.error };
      const p = await W.prepare(), t0 = window.__game.simT;
      for (let i = 0; i < n; i++) await W.frame(i);
      return { frames: p.frames, played: +(window.__game.simT - t0).toFixed(2), facts: W.finish(), phase: window.__game.round.phase };
    }, [FPS * SECS]);
    await page.waitForTimeout(50);   // an error thrown in a page callback comes in a microtask after
    if (r.error || errors.length || !(r.played >= SECS - 0.15)) bad.push(`${s.name}: ${JSON.stringify(r)} ${errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }
  await ctx.close();
  assert.deepEqual(bad, []);
});
