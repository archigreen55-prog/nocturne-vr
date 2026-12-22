// What the demo «Голос рухає» shows over the game: the start card in the menu, the way, the hint and the loudness scale
// while playing, the phone's voice buttons, the end of the round. Only the page: what to show comes from
// systems/voiceDemo.js. Its styles live here, so the normal game's page loads nothing of it.
import { S } from '../i18n/index.js';
import { GAME_NAME } from '../i18n/name.js';
import { bindPress } from './press.js';

const T = S.voiceDemo;
const CSS = `
body.demo section[data-page="menu"] { display: block; }
body.demo section[data-page="menu"][hidden] { display: none; }
body.demo section[data-page="menu"] > *:not(#demostart) { display: none !important; }
body.demo #micask, body.demo #vrbutton, body.demo #hint, body.demo #hud .hud-tc, body.demo #hud .hud-tr { display: none !important; }
body.demo #pausemenu .pm-info, body.demo #pausemenu .pm-grid > .pm-btn:nth-child(2) { display: none; }   /* the round's money and clock; the way back to the van */
#demostart h1 { margin: 0 0 8px; font-size: 34px; color: var(--lamp); }
#demostart p { margin: 0 0 12px; font-size: 16px; line-height: 1.4; max-width: 62ch; }
#demostart .small { font-size: 13px; color: #9aa7bf; }
#demostart .row { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 12px; }
#demostart button, #demoend button { font-size: 17px; padding: 12px 18px; border-radius: 12px; }
#overlay #demostart button.primary { font-size: 20px; }
#demomicdone { display: block; margin: 14px 0 0; font-size: 18px; padding: 12px 20px; border-radius: 12px; }
#demohud { position: fixed; inset: 0; z-index: 9; pointer-events: none; color: #efe6d4; font: 600 15px/1.25 system-ui, sans-serif; text-align: center;
  text-shadow: 0 1px 3px #000, 0 0 7px #000; user-select: none; -webkit-user-select: none; }
#demohud[hidden], #demohud [hidden], #demoend[hidden], #demoend [hidden], #demomicdone[hidden] { display: none !important; }
#demohud .way { position: absolute; left: 50%; top: max(10px, env(safe-area-inset-top)); transform: translateX(-50%); display: flex; align-items: center; gap: 8px;
  background: rgba(13, 19, 34, .78); border: 2px solid #05070d; border-radius: 10px; padding: 4px 12px; white-space: nowrap; font-variant-numeric: tabular-nums; }
#demohud .way i { width: 0; height: 0; border: 7px solid transparent; border-bottom: 13px solid #ffb347; border-top: 0; }
#demohud .guard { position: absolute; left: max(12px, env(safe-area-inset-left)); top: max(10px, env(safe-area-inset-top)); width: 240px; text-align: left; }
#demohud .guard b { color: #efe6d4; }
#demohud .guard .bar { height: 9px; margin: 4px 0; }
#demohud .guard .bar .fill { top: 0; bottom: 0; background: #b07a2a; }
#demohud .guard .says { color: #c9d2e3; font-size: 14px; }
#demohud .guard.sees b, #demohud .guard.seeks b { color: #ff5468; }
#demohud .guard.sees .bar .fill, #demohud .guard.seeks .bar .fill { background: #ff5468; }
#demohud .tip { position: absolute; left: 50%; top: 24%; transform: translateX(-50%); width: max-content; max-width: min(92vw, 760px); }
#demohud .tip b { display: block; font: 800 34px/1.1 "Unbounded", system-ui, sans-serif; color: #ffb347; }
#demohud .tip.bad b { color: #ff5468; }
#demohud .tip span { display: block; margin-top: 6px; font-size: 18px; }
#demohud .scale { position: absolute; left: 50%; bottom: 40px; transform: translateX(-50%); width: min(38vw, 340px); }
#demohud .bar { position: relative; height: 14px; border-radius: 5px; overflow: hidden; background: #0d1322; box-shadow: 0 0 0 2px #05070d; }
#demohud .bar i { position: absolute; top: 0; bottom: 0; }
#demohud .bar .fill { left: 0; top: 4px; bottom: 4px; background: #efe6d4; }
#demohud .pace { margin-bottom: 5px; font-weight: 700; }
#demohud .keys { position: absolute; left: 0; right: 0; bottom: 12px; font-size: 13px; color: #c9d2e3; }
#demohud button { position: absolute; pointer-events: auto; touch-action: none; -webkit-touch-callout: none; width: 76px; height: 76px; border-radius: 50%; padding: 0;
  font: 700 13px system-ui, sans-serif; color: #e6ecf5; background: rgba(16, 22, 36, .62); border: 2px solid #7fd0ff; }
#demohud { --br: calc(max(16px, env(safe-area-inset-right)) + 190px); --bb: max(14px, env(safe-area-inset-bottom)); }
#demohud .whisper { right: var(--br); bottom: var(--bb); }
#demohud .shout { right: var(--br); bottom: calc(var(--bb) + 86px); border-color: #ff5468; }
#demohud .mute { right: max(16px, env(safe-area-inset-right)); top: calc(max(10px, env(safe-area-inset-top)) + 58px); width: 46px; height: 46px; font-size: 20px; border-color: #c9d3e3; }
#demohud .mute.off { opacity: .55; border-style: dashed; }
#demohud button.on { background: rgba(127, 200, 255, .45); }
body.phone-mode #demohud .tip { top: 21%; }
body.phone-mode #demohud .tip b { font-size: 24px; }
body.phone-mode #demohud .tip span { font-size: 15px; }
body.phone-mode #demohud .scale { left: auto; right: calc(max(16px, env(safe-area-inset-right)) + 58px); bottom: auto; top: max(8px, env(safe-area-inset-top)); transform: none; width: 22vw; text-align: right; font-size: 14px; }
body.phone-mode #demohud .bar { height: 10px; }
#demoend { position: fixed; inset: 0; z-index: 30; display: flex; align-items: center; justify-content: center; background: rgba(13, 19, 34, .72); color: #efe6d4;
  font: 600 18px/1.4 system-ui, sans-serif; }
#demoend .box { background: rgba(24, 34, 58, .97); border: 2px solid #05070d; box-shadow: 6px 6px 0 #05070d; border-radius: 14px; padding: 22px 28px; max-width: min(92vw, 560px); }
#demoend h2 { margin: 0 0 10px; font: 800 40px/1.05 "Unbounded", system-ui, sans-serif; color: #ffb347; }
#demoend.lost h2 { color: #ff5468; }
#demoend p { margin: 0 0 4px; }
#demoend .row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 16px; }
#demoend button { border: 2px solid #7fd0ff; background: #0d1322; color: #7fd0ff; font-weight: 700; cursor: pointer; }
#demoend button.primary { background: #ffb347; border-color: #05070d; color: #05070d; font: 800 20px "Unbounded", system-ui, sans-serif; box-shadow: 3px 3px 0 #05070d; }
#demoend .small { font-size: 13px; color: #9aa7bf; }
@media (max-height: 420px) { #demoend h2 { font-size: 28px; } #demoend .box { padding: 14px 20px; } #demostart h1 { font-size: 24px; } #demostart p { font-size: 14px; margin-bottom: 8px; } }
`;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const show = (e, on) => { if (e.hidden === !!on) e.hidden = !on; };
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class VoiceDemoUi {
  // on: { play(), setup(), again(), replay(), home(), mute() }; zones: the level bar's zone ends
  constructor({ phone, zones, on }) {
    this.phone = phone;
    this.pressed = { whisper: false, shout: false };   // the phone's voice buttons, held
    const st = el('style'); st.textContent = CSS; document.head.append(st);
    document.body.classList.add('demo');
    document.title = `${T.title} — ${GAME_NAME}`;
    this.buildStart(on);
    this.buildHud(zones, on);
    this.buildEnd(on);
  }

  buildStart(on) {
    const menu = document.querySelector('#overlay section[data-page="menu"]'), box = this.start = el('div'); box.id = 'demostart';
    const row = el('div', 'row');
    this.playBtn = el('button', 'primary', T.play); this.playBtn.id = 'demoplay';
    this.setupBtn = el('button', '', T.setup); this.setupBtn.id = 'demosetup';
    row.append(this.playBtn, this.setupBtn);
    this.micLine = el('p', 'small');
    const normal = el('a', 'small', T.normal), u = new URL(location.href);
    for (const k of ['demo', 'page']) u.searchParams.delete(k);
    normal.href = u.pathname + u.search;
    box.append(el('h1', '', T.title), el('p', '', T.lead), this.micLine, row, el('p', 'small', T.privacy), normal);
    if (!this.phone) normal.before(el('p', 'small', T.keys));
    menu.append(box);
    this.playBtn.addEventListener('click', on.play);
    this.setupBtn.addEventListener('click', on.setup);
    // on the microphone's page: straight into the game once it is set up
    const page = document.querySelector('#overlay section[data-page="mic"]');
    this.micDone = el('button', 'primary', T.play); this.micDone.id = 'demomicdone'; this.micDone.hidden = true;
    page.append(this.micDone);
    this.micDone.addEventListener('click', on.play);
  }

  // s: { ready (sounds in), started, calibrated, noMic, busy (a calibration runs) }
  startCard(s) {
    const sig = JSON.stringify(s);
    if (sig === this.startSig) return;
    this.startSig = sig;
    const first = !s.calibrated && !s.noMic;   // the microphone first: without it there is no voice
    this.playBtn.disabled = this.micDone.disabled = !s.ready;
    this.playBtn.classList.toggle('primary', !first); this.setupBtn.classList.toggle('primary', first);
    if (first) this.playBtn.before(this.setupBtn); else this.setupBtn.before(this.playBtn);
    put(this.playBtn, first && !s.started ? T.playButtons(this.phone) : s.started ? T.resume : T.play);
    put(this.setupBtn, s.calibrated ? T.setupAgain : T.setup);
    put(this.micLine, s.noMic ? T.mic.off : first ? T.mic.first : T.mic.ready);
    show(this.micDone, s.calibrated && !s.noMic && !s.busy);
  }

  buildHud(zones, on) {
    const h = this.hud = el('div'); h.id = 'demohud'; h.hidden = true;
    this.way = el('div', 'way'); this.arrow = el('i'); this.wayText = el('span'); this.way.append(this.arrow, this.wayText);
    this.tip = el('div', 'tip'); this.tipMain = el('b'); this.tipSub = el('span'); this.tip.append(this.tipMain, this.tipSub);
    const scale = el('div', 'scale'), bar = el('div', 'bar');
    this.pace = el('div', 'pace');
    for (const [a, b, c] of [[0, zones.whisper, '#1d3446'], [zones.whisper, zones.shout, '#4a3a1f'], [zones.shout, 1, '#4d1f2a']]) {
      const z = el('i'); z.style.cssText = `left:${a * 100}%;width:${(b - a) * 100}%;background:${c}`; bar.append(z);
    }
    this.fill = el('i', 'fill'); bar.append(this.fill);
    scale.append(this.pace, bar);
    h.append(this.way, this.tip, scale);
    if (!this.phone) {   // the phone has the game's own guards panel in that corner
      const g = this.guard = el('div', 'guard'), gb = el('div', 'bar');
      this.guardMood = el('b'); this.guardFill = el('i', 'fill'); this.guardSays = el('div', 'says');
      gb.append(this.guardFill); g.append(this.guardMood, gb, this.guardSays); h.append(g);
    }
    if (this.phone) {
      for (const k of ['whisper', 'shout']) {
        const b = el('button', k, T.act[k]);
        const set = (v) => { this.pressed[k] = v; b.classList.toggle('on', v); };
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* old browsers */ } set(true); });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => set(false));
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        h.append(b);
      }
      this.muteBtn = el('button', 'mute', '🎤'); this.muteBtn.setAttribute('aria-label', T.mute.button);
      bindPress(this.muteBtn, on.mute);
      h.append(this.muteBtn);
    } else h.append(el('div', 'keys', T.keys));
    document.body.append(h);
  }

  // s: { on, way: { to: 'van' | 'piano', m, turn (rad, + = left) }, tip: { main, sub, bad } | null, guard: { mood, k, says }, kind, loud, micOff }
  update(s) {
    show(this.hud, s.on);
    if (!s.on) { this.pressed.whisper = this.pressed.shout = false; return; }
    put(this.wayText, T.way[s.way.to](Math.max(0, Math.round(s.way.m))));
    this.arrow.style.transform = `rotate(${(-s.way.turn).toFixed(2)}rad)`;
    show(this.tip, !!s.tip);
    if (s.tip) { put(this.tipMain, s.tip.main); put(this.tipSub, s.tip.sub || ''); this.tip.classList.toggle('bad', !!s.tip.bad); }
    if (this.guard) {
      const c = `guard ${s.guard.mood}`; if (this.guard.className !== c) this.guard.className = c;
      put(this.guardMood, T.guard[s.guard.mood]); put(this.guardSays, s.guard.says);
      this.guardFill.style.width = `${Math.round(s.guard.k * 100)}%`;
    }
    put(this.pace, T.pace[s.kind || 'none']);
    this.fill.style.width = `${(s.loud * 100).toFixed(1)}%`;
    if (this.muteBtn) this.muteBtn.classList.toggle('off', s.micOff);
  }

  buildEnd(on) {
    const e = this.endBox = el('div'); e.id = 'demoend'; e.hidden = true; e.setAttribute('role', 'dialog');
    const box = el('div', 'box'), row = el('div', 'row');
    this.endTitle = el('h2'); this.endTime = el('p'); this.endLoud = el('p');
    this.againBtn = el('button', 'primary', T.end.again); this.againBtn.id = 'demoagain';
    this.replayBtn = el('button', '', T.end.replay); this.replayBtn.id = 'demoreplay';
    this.homeBtn = el('button', '', T.end.menu); this.homeBtn.id = 'demohome';
    row.append(this.againBtn, this.replayBtn, this.homeBtn);
    box.append(this.endTitle, this.endTime, this.endLoud, row);
    if (!this.phone) row.insertBefore(el('span', 'small', T.end.againKey), this.replayBtn);
    e.append(box); document.body.append(e);
    this.againBtn.addEventListener('click', on.again);
    this.replayBtn.addEventListener('click', on.replay);
    this.homeBtn.addEventListener('click', on.home);
  }

  // r: { won, time, top: { kind, loud, t } | null }
  end(r) {
    this.endBox.classList.toggle('lost', !r.won);
    put(this.endTitle, r.won ? T.end.won : T.end.lost);
    put(this.endTime, T.end.time(mmss(r.time)));
    put(this.endLoud, r.top ? T.end.loudest(T.end.kinds[r.top.kind], Math.round(r.top.loud * 100), mmss(r.top.t)) : T.end.silent);
    this.replayBtn.hidden = true;
    this.endBox.hidden = false;
  }
  canReplay(on) { show(this.replayBtn, on); }
  hideEnd() { this.endBox.hidden = true; }
  get ended() { return !this.endBox.hidden; }
}
