// Promo footage of the real game, rendered frame by frame (the trailer mode: src/debug/trailer.js, its shots).
// Each shot opens the game with ?trailer=<shot>&capture=1: Math.random seeded, the page's clock driven by hand. The tool
// steps the game 1/30 s, takes the frame, again; software WebGL may take a second a frame, the video is still
// 30 fps of game time. Then ffmpeg makes an MP4 (H.264, -preset veryfast) and adds the game's own sound, rendered
// offline from the same clock (src/debug/trailerClock.js) — or leaves the clip silent and says why.
//
//   node tools/capture-trailer.mjs                       every shot, vertical (1080x1920) and horizontal (1920x1080)
//   node tools/capture-trailer.mjs --shots caught,coop   these shots only (names: --list)
//   node tools/capture-trailer.mjs --sizes v             vertical only (v, h, or v,h)
//   node tools/capture-trailer.mjs --hud off             no HUD at all (default: each shot's own: clean or off)
//   node tools/capture-trailer.mjs --no-audio            silent clips
//   node tools/capture-trailer.mjs --seed 7 --out dir    another seed; another folder (default dist/trailer)
//   node tools/capture-trailer.mjs --list                the shots, their length and what they show
//   node tools/capture-trailer.mjs --list --json         their names only, as JSON (.github/workflows/trailer.yml)
//   node tools/capture-trailer.mjs --preview 15          no video: a PNG every 15th frame (quick look while writing a shot)
//   node tools/capture-trailer.mjs --scream voice.wav    the caught shot's shout: this recording goes into the scream
//                                                        recorder as the microphone's samples (the capture has no
//                                                        microphone), the game cuts and replays it its own way; without
//                                                        it a clearly synthetic beep stands in (a placeholder, never a voice)
//   node tools/capture-trailer.mjs --guides --sizes v    a test render with the promo kit's vertical frame map drawn on
//                                                        it (the safe box x 60…960 y 288…1500, the subtitle band
//                                                        y 1160…1380): <shot>-1080x1920-guides.mp4, never a clip to use
//   node tools/capture-trailer.mjs --stall 120           a step (page load, a frame, a screenshot, ffmpeg, the sound)
//                                                        that gives no answer in 120 s stops the whole run, loudly:
//                                                        which shot, which frame, which step; exit code 3
// Progress: one line a frame (shot, size, frame n/N, s a frame, time left), so a run that stops is seen to stop.
// Parallel runs on one machine: NOT supported. Each run has its own server, browser and files, but one run's Chromium
// (software WebGL at 1080x1920) needs about 3-4.5 GB of memory at its peak and all the CPU it can get. Three at once
// on a small machine run out of memory: the system kills a browser process and that page stops answering (0% CPU,
// no output: the hang seen on a 2-CPU machine; reproduced here, 3 runs on 2 CPUs: one renderer killed, one page silent).
// So: one run at a time per machine; several shots go in one run (--shots a,b,c, one after the other), or on several
// machines (the workflow: one machine per shot). A run that stops answering now fails after --stall seconds (exit
// code 3, naming the shot, frame and step); a page that crashes fails at once.
// Writes dist/trailer/<shot>-<1080x1920|1920x1080>.mp4 and dist/trailer/report.json (--report <name>: another name;
// render time per clip, page errors). Needs ffmpeg on the PATH. Chromium: Playwright's own, or CHROMIUM_PATH (as the tests).
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { totalmem, freemem, cpus } from 'node:os';
import { startServer, launch, ROOT } from '../tests/harness.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def; };
const flag = (name) => args.includes(name);
// CSS pixels at 2x: the menus and the HUD keep a phone's proportions (they read on a phone's screen); the 3D is
// drawn at the full 1080x1920 / 1920x1080 (src/debug/trailer.js sets the renderer's pixel ratio to the screen's)
const SIZES = { v: { w: 540, h: 960, dpr: 2, tag: '1080x1920' }, h: { w: 960, h: 540, dpr: 2, tag: '1920x1080' } };
const FPS = 30;
const out = resolve(opt('--out', join(ROOT, 'dist/trailer')));
const sizes = opt('--sizes', 'v,h').split(',').map((s) => s.trim()).filter(Boolean);
for (const s of sizes) if (!SIZES[s]) throw new Error(`--sizes: "${s}" (v = 1080x1920, h = 1920x1080)`);
const seed = +opt('--seed', 1) || 1;
const hud = opt('--hud', '');
const preview = +opt('--preview', 0) || 0;
const guides = flag('--guides');   // the promo kit's vertical frame map drawn over the picture: <shot>-1080x1920-guides.mp4
const audioOn = !flag('--no-audio') && !preview;
const screamFile = opt('--scream', '');
const STALL = Math.max(5, +opt('--stall', 120) || 120) * 1000;
const scream = screamFile ? (await import('node:fs')).readFileSync(resolve(screamFile)).toString('base64') : null;

const ffmpeg = (argv, input) => new Promise((ok, fail) => {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...argv], { stdio: [input ? 'pipe' : 'ignore', 'ignore', 'pipe'] });
  let err = '', fed = null;   // fed: what went wrong while feeding the frames (it wins over ffmpeg's own word)
  p.stderr.on('data', (d) => { err += d; });
  p.on('error', fail);
  p.on('close', (code) => (fed ? fail(fed) : code === 0 ? ok() : fail(new Error(`ffmpeg ${code}: ${err.slice(-800)}`))));
  if (input) Promise.resolve(input(p.stdin)).catch((e) => { fed = e; });
});
const wav = (pcm, rate, channels) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * channels * 2, 28);
  h.writeUInt16LE(channels * 2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};

// every step that waits on the browser or ffmpeg goes through here: no answer in --stall seconds = the run stops
let stage = '';   // where the run is (for the stall message)
class Stall extends Error {}
let crashed = null;   // the page's renderer died (killed for lack of memory, typically): every step fails at once
const step = (what, p, times = 1) => {   // times: a step that is long by nature (staging a shot, the whole sound) gets more
  stage = what;
  let t;
  const ms = STALL * times;
  return Promise.race([p, ...(crashed ? [crashed] : []), new Promise((_, no) => { t = setTimeout(() => no(new Stall(`stalled: no answer in ${ms / 1000} s from ${what}`)), ms); })])
    .finally(() => clearTimeout(t));
};
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// polls from here: in capture mode the page's own timers stand still (Playwright's waitForFunction polls with them)
async function until(page, fn, timeout = 90000) {
  const end = Date.now() + timeout;
  for (;;) {
    try { if (await step(`the page (waiting for ${fn})`, page.evaluate(fn))) return; } catch (e) { if (!/context was destroyed|navigation|Target closed/i.test(e.message)) throw e; }
    if (Date.now() > end) throw new Error(`timed out after ${timeout / 1000} s waiting for ${fn}`);
    await new Promise((r) => setTimeout(r, 150));
  }
}

// memory: one run's Chromium (software WebGL at 1080x1920) takes about 3-4.5 GB at its peak (the first frames); with
// less, the system kills a browser process and its page stops answering (--stall ends the run then). Said up front.
if (!flag('--list') && freemem() < 4.5 * 2 ** 30) console.warn(`note: ${(freemem() / 2 ** 30).toFixed(1)} GB of memory free (${(totalmem() / 2 ** 30).toFixed(1)} GB in all, ${cpus().length} CPUs): one capture needs about 3-4.5 GB; with less (or with other captures running at once) the system may kill the browser.`);

const { server, base } = await startServer();
const browser = await launch();

// the shots, from the game itself (src/debug/trailer.js)
async function shotList() {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(base + '?trailer=list&nosplash=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await until(page, () => !!(window.__trailer && window.__trailer.list));
  const list = await page.evaluate(() => window.__trailer.list());
  await ctx.close();
  return list;
}

// a trailer page, ready: waits through the shot's own reload (a shot in the other house reloads once with &map=)
async function openShot(ctx, name, { size, extra = '' } = {}) {
  const page = await step('a new page', ctx.newPage());
  // the screen's scale set on the page itself (DevTools protocol), before it loads: the game then draws at 2x and a
  // screenshot is the full 1080x1920 (with the context's deviceScaleFactor alone, Page.captureScreenshot gave 540x960)
  const cdp = await step('DevTools', ctx.newCDPSession(page));
  if (size) await step('the screen size (DevTools)', cdp.send('Emulation.setDeviceMetricsOverride', { width: size.w, height: size.h, deviceScaleFactor: size.dpr, mobile: false }));
  const errors = [];
  crashed = new Promise((_, no) => page.on('crash', () => no(new Stall(`the page crashed (its renderer process died: out of memory? ${Math.round(freemem() / 2 ** 20)} MB free now)`))));
  crashed.catch(() => {});
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  const q = new URLSearchParams({ trailer: name, capture: '1', nosplash: '1', seed: String(seed), fps: String(FPS) });
  if (hud) q.set('hud', hud);
  await step('the page load', page.goto(`${base}?${q}${extra}`, { waitUntil: 'domcontentloaded', timeout: 90000 }));
  await until(page, () => !!(window.__trailer && window.__trailer.ready));
  const err = await step('the page', page.evaluate(() => window.__trailer.error || null));
  if (err) throw new Error(err);
  return { page, cdp, errors, size };
}

async function capture(meta, sizeKey) {
  const size = SIZES[sizeKey];
  const stem = `${meta.name}-${size.tag}${guides && sizeKey === 'v' ? '-guides' : ''}`;
  const file = join(out, `${stem}.mp4`);
  const silent = join(out, `.${stem}.video.mp4`);
  const t0 = Date.now();
  const tag = `${meta.name} ${size.tag}`;
  console.log(`${tag}: opening`);
  const ctx = await step('a new browser context', browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: size.dpr, serviceWorkers: 'block' }));
  const audioSecs = Math.ceil(meta.setupSecs + meta.secs + 5);
  const { page, cdp, errors } = await openShot(ctx, meta.name, { size, extra: (audioOn ? `&audio=1&audioSecs=${audioSecs}` : '') + (meta.map ? `&map=${meta.map}` : '') + (guides ? '&guides=1' : '') });
  // a frame of the wrong size would be scaled by ffmpeg without a word: the first one is checked (PNG IHDR)
  const want = `${size.w * size.dpr}x${size.h * size.dpr}`;
  const pngSize = (b64) => { const b = Buffer.from(b64.slice(0, 64), 'base64'); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };
  const shoot = async (i) => {
    const { data } = await step(`${tag} frame ${i}: the screenshot`, cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true }));
    if (i === 0 && pngSize(data) !== want) throw new Error(`a frame is ${pngSize(data)}, not ${want} (devicePixelRatio ${await step('the page', page.evaluate(() => devicePixelRatio))})`);
    return data;
  };
  if (scream) await step('the page (the scream)', page.evaluate((b64) => { window.__trailerScream = b64; }, scream));
  console.log(`${tag}: staging the shot`);
  const setup = await step(`${tag}: staging the shot (prepare)`, page.evaluate(() => window.__trailer.prepare()), 3);   // { frames, fromMs }: the shot is staged, its first frame next
  const tLoaded = Date.now();
  const frames = setup.frames;
  let shotMs = 0;
  // one line a frame: a run that stops is seen to stop (and --stall ends it)
  // (the first frame compiles the shaders: slow in software WebGL, so it gets 3x the time)
  const advance = (i) => step(`${tag} frame ${i}: the game's step and draw`, page.evaluate((i) => window.__trailer.frame(i), i), i === 0 ? 3 : 1);
  const progress = (i) => {
    const per = (Date.now() - tLoaded) / 1000 / (i + 1);
    console.log(`${tag}: frame ${i + 1}/${frames} (${Math.round((i + 1) / frames * 100)}%), ${per.toFixed(2)} s a frame, ${clock(per * (frames - i - 1))} left`);
  };
  if (preview) {
    const dir = join(out, 'preview');
    await mkdir(dir, { recursive: true });
    for (let i = 0; i < frames; i++) {
      await advance(i);
      if (i % preview === 0 || i === frames - 1) {
        const data = await shoot(i);
        await writeFile(join(dir, `${stem}-${String(i).padStart(3, '0')}.png`), Buffer.from(data, 'base64'));
      }
      progress(i);
    }
    const end = await step('the page (finish)', page.evaluate(() => window.__trailer.finish()));
    await step('closing the page', ctx.close());
    return { shot: meta.name, size: size.tag, file: dir, frames, seconds: +(frames / FPS).toFixed(2), renderSecs: +((Date.now() - t0) / 1000).toFixed(1), loadSecs: +((tLoaded - t0) / 1000).toFixed(1), msPerFrame: Math.round((Date.now() - tLoaded) / frames), audio: { on: false, why: 'preview' }, errors, end };
  }
  await ffmpeg(['-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), '-movflags', '+faststart', silent], async (stdin) => {
    try {
      for (let i = 0; i < frames; i++) {
        await advance(i);
        const a = Date.now();
        const data = await shoot(i);
        shotMs += Date.now() - a;
        if (!stdin.write(Buffer.from(data, 'base64'))) await step(`${tag} frame ${i}: ffmpeg taking the frame`, new Promise((r) => stdin.once('drain', r)));
        progress(i);
      }
    } finally { stdin.end(); }
  });
  console.log(`${tag}: frames done, the sound and the MP4`);
  const end = await step('the page (finish)', page.evaluate(() => window.__trailer.finish()));   // what the shot showed (a check that it really happened)
  let audio = { on: false, why: audioOn ? '' : '--no-audio' };
  if (audioOn) {
    const a = await step(`${tag}: the sound (offline render)`, page.evaluate(([from, secs]) => (window.__trailerAudio ? window.__trailerAudio(from, secs) : null), [setup.fromMs, frames / FPS]), 3).catch((e) => { if (e instanceof Stall) throw e; return { error: e.message }; });
    if (!a) audio = { on: false, why: 'the game made no sound in this shot' };
    else if (a.error) audio = { on: false, why: `offline render failed: ${a.error}` };
    else {
      const wavFile = join(out, `.${stem}.wav`);
      await writeFile(wavFile, wav(Buffer.from(a.pcm, 'base64'), a.rate, a.channels));
      const lead = Math.round(a.lead * 1000);
      await step(`${tag}: ffmpeg (adding the sound)`, ffmpeg(['-i', silent, '-i', wavFile, ...(lead > 0 ? ['-af', `adelay=${lead}:all=1`] : []),
        '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-t', String(frames / FPS), '-movflags', '+faststart', file]));
      await rm(wavFile, { force: true });
      audio = { on: true, peak: +a.peak.toFixed(3) };
    }
  }
  if (!audio.on) await step(`${tag}: ffmpeg (the MP4)`, ffmpeg(['-i', silent, '-c', 'copy', '-movflags', '+faststart', file]));
  await rm(silent, { force: true });
  await step('closing the page', ctx.close());
  const secs = (Date.now() - t0) / 1000;
  return { shot: meta.name, size: size.tag, file, frames, seconds: +(frames / FPS).toFixed(2), renderSecs: +secs.toFixed(1), loadSecs: +((tLoaded - t0) / 1000).toFixed(1), msPerFrame: Math.round((Date.now() - tLoaded) / frames), screenshotMsPerFrame: Math.round(shotMs / frames), audio, errors, end };
}

const all = await shotList();
if (flag('--list')) {
  if (flag('--json')) console.log(JSON.stringify(all.map((s) => s.name)));   // the workflow's matrix
  else for (const s of all) console.log(`${s.name.padEnd(18)} ${String(s.secs).padStart(4)} s  ${s.map.padEnd(7)}  ${s.what}`);
  await browser.close(); server.close();
  process.exit(0);
}
const want = opt('--shots', '') ? opt('--shots', '').split(',').map((s) => s.trim()).filter(Boolean) : all.map((s) => s.name);
const unknown = want.filter((n) => !all.some((s) => s.name === n));
if (unknown.length) throw new Error(`unknown shot(s): ${unknown.join(', ')} (known: ${all.map((s) => s.name).join(', ')})`);

await mkdir(out, { recursive: true });
const report = { when: new Date().toISOString(), seed, fps: FPS, clips: [] };
let failed = 0;
for (const name of want) {
  const meta = all.find((s) => s.name === name);
  for (const s of sizes) {
    try {
      const r = await capture(meta, s);
      report.clips.push(r);
      if (r.errors.length) failed++;
      console.log(`${r.shot} ${r.size}: ${r.seconds} s, ${r.frames} frames in ${r.renderSecs} s (${r.msPerFrame} ms/frame), sound: ${r.audio.on ? 'yes' : 'no — ' + r.audio.why}${r.errors.length ? `, ${r.errors.length} page error(s): ${r.errors[0]}` : ''}`);
    } catch (e) {
      failed++;
      report.clips.push({ shot: name, size: SIZES[s].tag, failed: String(e && e.stack || e) });
      console.log(`${name} ${SIZES[s].tag}: FAILED ${e && e.message}`);
      const lost = /Unable to capture screenshot|Target crashed|Target closed|has been closed/i.test(String(e && e.message));
      if (lost) console.error(`  (the browser lost a process: out of memory? ${(freemem() / 2 ** 30).toFixed(1)} GB free now; one capture needs about 3-4.5 GB, see the note on parallel runs at the top of this file)`);
      if (e instanceof Stall || lost) {
        // the browser (or ffmpeg) no longer answers: no later clip would fare better. Loudly, and out (exit 3)
        console.error(lost ? `\nBROWSER LOST: ${name} ${SIZES[s].tag}, ${stage}. The run stops here.` : `\nSTALLED: ${name} ${SIZES[s].tag}, ${stage}. ${e.message}. The run stops here.`);
        await writeFile(join(out, opt('--report', 'report.json')), JSON.stringify({ ...report, stalled: stage }, null, 2)).catch(() => {});
        process.exit(3);
      }
    }
  }
}
await writeFile(join(out, opt('--report', 'report.json')), JSON.stringify(report, null, 2));
await browser.close();
server.close();
console.log(`${report.clips.length - failed} of ${report.clips.length} clip(s) clean -> ${out}`);
process.exit(failed ? 1 : 0);
