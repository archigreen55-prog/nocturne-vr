// What the trial night «Домовики» (?demo=domovyk) shows over the game: the start card with one button, Petrovych's sleep, the
// arrows to the sounds, the hints, the phone's two buttons, the layer a finger draws on, the last card. Only the page: what
// to show comes from systems/domovykDemo.js. The styles live here, so the normal game's page loads nothing of it.
import { S } from '../i18n/index.js';
import { GAME_NAME } from '../i18n/name.js';
import { ICONS } from '../style/domovyky.js';

const T = S.domovyk;
const CSS = `
body.demo section[data-page="menu"] { display: block; }
body.demo section[data-page="menu"][hidden] { display: none; }
body.demo section[data-page="menu"] > *:not(#dmstart) { display: none !important; }
body.demo #micask, body.demo #vrbutton, body.demo #hint, body.demo #hud, body.demo #touch .breath, body.demo #crosshair { display: none !important; }
body.demo #pausemenu .pm-info { display: none; }
#dmstart h1 { margin: 0 0 8px; font: 800 40px/1.05 "Unbounded", system-ui, sans-serif; color: #ffb347; }
#dmstart .three { float: right; width: min(38%, 380px); margin: 18px 0 0 12px; }
#dmstart p { margin: 0 0 10px; font-size: 17px; line-height: 1.4; max-width: 34em; }
#dmstart .small { font-size: 14px; color: #b9c4d8; }
#overlay #dmplay { display: block; margin: 14px 0; font: 800 24px "Unbounded", system-ui, sans-serif; padding: 15px 40px; border-radius: 14px; border: 2px solid #05070d; background: #ffb347; color: #05070d; box-shadow: 4px 4px 0 #05070d; }
#overlay #dmplay:disabled { opacity: .6; font-size: 16px; }
#dmhud { position: fixed; inset: 0; z-index: 7; pointer-events: none; color: #efe6d4; font: 700 16px/1.25 system-ui, sans-serif; text-align: center; user-select: none; -webkit-user-select: none;
  --l: max(12px, env(safe-area-inset-left)); --r: max(16px, env(safe-area-inset-right)); --t: max(10px, env(safe-area-inset-top)); --b: max(14px, env(safe-area-inset-bottom)); }
#dmhud[hidden], #dmhud [hidden], #dmend[hidden], #dmend [hidden], #dmdraw[hidden], #dmdraw [hidden] { display: none !important; }
#dmhud .card { background: rgba(13, 19, 34, .82); border: 2px solid #05070d; border-radius: 10px; }
#dmhud .guard { position: absolute; left: var(--l); top: var(--t); width: 208px; padding: 6px 10px 8px; text-align: left; }
#dmhud .guard .bar { height: 9px; margin-top: 5px; border-radius: 5px; background: #2a3653; overflow: hidden; }
#dmhud .guard .bar i { display: block; height: 100%; width: 0; background: #ffb347; }
#dmhud .guard.up { border-color: #ff5468; } #dmhud .guard.up b { color: #ff8a97; } #dmhud .guard.up .bar i { background: #ff5468; }
#dmhud .count { position: absolute; right: calc(var(--r) + 58px); top: var(--t); display: flex; gap: 4px; padding: 4px 8px; }
#dmhud .count svg { width: 30px; height: 30px; opacity: .4; }
#dmhud .count svg.held { opacity: 1; filter: drop-shadow(0 0 5px currentColor); } #dmhud .count svg.van { opacity: 1; background: currentColor; border-radius: 7px; } #dmhud .count svg.van * { stroke: #05070d; }
#dmhud svg { fill: none; stroke: currentColor; stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round; }
#dmhud .ways { position: absolute; left: 50%; top: calc(var(--t) + 42px); width: 0; height: 0; }
#dmhud .ways .you { position: absolute; left: -5px; top: -4px; width: 10px; height: 8px; border-radius: 50%; background: #efe6d4; opacity: .75; }
#dmhud .ways .ring { position: absolute; left: -88px; top: -29px; width: 176px; height: 58px; box-sizing: border-box; border-radius: 50%; border: 2px solid rgba(239, 230, 212, .28); background: rgba(13, 19, 34, .45); }
#dmhud .ways .w { position: absolute; left: -17px; top: -17px; width: 34px; height: 34px; border-radius: 50%; background: #0d1322; border: 2px solid currentColor; display: flex; align-items: center; justify-content: center; will-change: transform; }
#dmhud .ways .w svg { width: 22px; height: 22px; }
#dmhud .tip { position: absolute; left: 50%; top: calc(var(--t) + 92px); transform: translateX(-50%); width: max-content; max-width: min(60vw, 520px); padding: 6px 14px; font-size: 17px; }
#dmhud .tip.bad { color: #ff9aa5; } #dmhud .tip.good { color: #ffcf7a; }
#dmhud .says { position: absolute; left: 50%; bottom: calc(var(--b) + 6px); transform: translateX(-50%); width: max-content; max-width: 56vw; padding: 5px 14px; font-size: 18px; }
#dmhud .says b { color: #ffb347; }
#dmhud .pc { position: absolute; right: var(--r); bottom: var(--b); display: flex; gap: 10px; }
#dmhud .pc span { padding: 8px 14px; } #dmhud .pc .now { color: #ffb347; font-size: 20px; }
#touch .dmact { right: var(--sr); bottom: calc(var(--sb) + 96px); width: 104px; height: 104px; border-radius: 50%; border: 3px solid #05070d; background: #ffb347; color: #05070d; font: 800 17px "Unbounded", system-ui, sans-serif; padding: 0; }
#touch .dmact.tbtn.on { background: #fff0cf; }
#touch .dmact i { position: absolute; inset: -4px; border-radius: 50%; border: 5px solid var(--c, #fff); opacity: 0; pointer-events: none; }
#touch .dmact u { position: absolute; left: 0; right: 0; bottom: 17px; display: flex; gap: 4px; justify-content: center; }
#touch .dmact u s { width: 11px; height: 11px; border-radius: 50%; border: 2px solid #05070d; } #touch .dmact u s.y { background: #05070d; }
#touch .dmcover { right: var(--sr); bottom: var(--sb); width: 84px; height: 84px; border-radius: 50%; font-size: 13px; padding: 0; border-color: #7fd0ff; }
#touch .dmcover.active { background: rgba(127, 208, 255, .5); }
body.dm-busy #touch { display: none; } body.dm-busy #dmhud .tip { top: var(--t); max-width: 46vw; } body.dm-busy #dmhud .ways, body.dm-busy #dmhud .count, body.dm-busy #dmhud .pc { display: none; } body.dm-fin #dmhud .guard, body.dm-fin #dmhud .tip { display: none; } body.dm-end #dmhud .says { left: 27%; max-width: 48vw; }
#dmblack { position: fixed; inset: 0; z-index: 9; background: #05070d; opacity: 0; pointer-events: none; }
#dmdraw { position: fixed; inset: 0; z-index: 12; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; cursor: crosshair; font: 700 16px system-ui, sans-serif; }
#dmdraw button { position: absolute; touch-action: none; border: 3px solid #05070d; border-radius: 14px; background: #efe6d4; color: #05070d; font: 700 17px system-ui, sans-serif; width: 104px; height: 58px; padding: 0; }
#dmdraw .done { right: max(18px, env(safe-area-inset-right)); bottom: max(16px, env(safe-area-inset-bottom)); background: #ffb347; height: 72px; }
#dmdraw .undo { right: max(18px, env(safe-area-inset-right)); bottom: calc(max(16px, env(safe-area-inset-bottom)) + 88px); }
#dmdraw .col { left: max(18px, env(safe-area-inset-left)); width: 60px; height: 60px; border-radius: 50%; background: var(--c); border-color: #efe6d4; }
#dmdraw .col.on { box-shadow: 0 0 0 5px #ffb347; }
#dmdraw .cur { position: absolute; width: 14px; height: 14px; margin: -7px; border-radius: 50%; border: 2px solid #efe6d4; pointer-events: none; }
#dmend { position: fixed; inset: 0; z-index: 30; display: flex; align-items: flex-end; justify-content: flex-end; color: #efe6d4; font: 700 17px/1.35 system-ui, sans-serif; padding: max(14px, env(safe-area-inset-top)) max(18px, env(safe-area-inset-right)) max(14px, env(safe-area-inset-bottom)) 18px; pointer-events: none; }
#dmend .box { pointer-events: auto; background: rgba(24, 34, 58, .97); border: 2px solid #05070d; box-shadow: 6px 6px 0 #05070d; border-radius: 14px; padding: 16px 20px; width: min(44vw, 340px); box-sizing: border-box; }
#dmend h2 { margin: 0 0 8px; font: 800 24px/1.1 "Unbounded", system-ui, sans-serif; color: #ffb347; }
#dmend .st { display: flex; gap: 10px; align-items: center; margin: 3px 0; color: #9aa7bf; } #dmend .st b { font-size: 26px; line-height: 1; color: #46536f; } #dmend .st.y { color: #efe6d4; } #dmend .st.y b { color: #ffb347; }
#dmend p { margin: 8px 0 0; font-size: 15px; } #dmend .row { display: flex; gap: 14px; align-items: center; margin-top: 12px; }
#dmend button { border: 2px solid #05070d; border-radius: 12px; background: #ffb347; color: #05070d; font: 800 18px "Unbounded", system-ui, sans-serif; padding: 12px 20px; box-shadow: 3px 3px 0 #05070d; white-space: nowrap; }
#dmend a { color: #7fd0ff; font-size: 14px; }
@media (max-height: 430px) { #dmstart h1 { font-size: 30px; } #dmstart .three { float: right; width: min(38%, 380px); margin: 18px 0 0 12px; }
#dmstart p { font-size: 15px; margin-bottom: 7px; } #overlay #dmplay { margin: 8px 0; padding: 11px 36px; } }
@media (max-width: 720px) { #dmhud .guard { width: 172px; font-size: 14px; } #dmhud .count svg { width: 26px; height: 26px; } #dmhud .tip { font-size: 15px; } }
`;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const put = (e, text) => { if (e.textContent !== text) e.textContent = text; };
const show = (e, on) => { if (e.hidden === !!on) e.hidden = !on; };
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const VAN = '<path d="M2.5 7h11v9.5h-11zM13.5 10h4.2l3.8 3.4v3.1h-8z"/><circle cx="7" cy="17.6" r="1.8"/><circle cx="17" cy="17.6" r="1.8"/>';
const svg = (inner, color) => { const d = el('div'); d.innerHTML = `<svg viewBox="0 0 24 24">${inner}</svg>`; const s = d.firstChild; s.style.color = color; return s; };

export class DomovykUi {
  // list: { id: { color } }; colors: the pencils; on: { play(), again(), stroke(kind, nx, ny), color(i), undo(), done() }
  constructor({ phone, touch, list, picture, colors, on }) {
    this.phone = phone;
    const st = el('style'); st.textContent = CSS; document.head.append(st);
    document.body.classList.add('demo');
    document.title = `${T.title} — ${GAME_NAME}`;
    this.normal = () => { const a = el('a', 'small', T.normal), u = new URL(location.href); for (const k of ['demo', 'page']) u.searchParams.delete(k); a.href = u.pathname + u.search; return a; };
    this.buildStart(on, picture); this.buildHud(list); this.buildDraw(colors, on); this.buildEnd(on);
    if (touch) this.buildTouch(touch.root || document.getElementById('touch'));
    this.black = el('div'); this.black.id = 'dmblack'; document.body.append(this.black);
  }

  buildStart(on, picture) {
    const box = el('div'); box.id = 'dmstart';
    if (picture) { const im = el('img', 'three'); im.src = picture; im.alt = Object.values(T.names).join(', '); box.append(im); }
    this.playBtn = el('button', '', T.loading); this.playBtn.id = 'dmplay'; this.playBtn.disabled = true;
    box.append(el('h1', '', T.title), el('p', '', T.lead), el('p', '', T.dare), this.playBtn, el('p', 'small', T.ears));
    if (!this.phone) box.append(el('p', 'small', T.keys));
    box.append(this.normal());
    document.querySelector('#overlay section[data-page="menu"]').append(box);
    this.playBtn.addEventListener('click', on.play);
  }
  startCard(ready, started) { if (this.playBtn.disabled !== !ready) this.playBtn.disabled = !ready; put(this.playBtn, !ready ? T.loading : started ? T.resume : T.play); }

  buildHud(list) {
    const h = this.hud = el('div'); h.id = 'dmhud'; h.hidden = true;
    this.guard = el('div', 'guard card'); this.mood = el('b'); const bar = el('div', 'bar'); this.fill = el('i'); bar.append(this.fill); this.guard.append(this.mood, bar);
    this.count = el('div', 'count card'); this.icons = {};
    this.ways = el('div', 'ways'); this.ways.append(el('div', 'ring'), el('div', 'you')); this.way = {};
    for (const [id, L] of Object.entries(list)) {
      this.icons[id] = svg(ICONS[id], hex(L.color)); this.count.append(this.icons[id]);
      const w = this.way[id] = el('div', 'w'); w.style.color = hex(L.color); w.append(svg(ICONS[id], hex(L.color))); this.ways.append(w);
    }
    { const w = this.way.vanTo = el('div', 'w'); w.style.color = '#efe6d4'; w.append(svg(VAN, '#efe6d4')); this.ways.append(w); }
    this.tip = el('div', 'tip card'); this.says = el('div', 'says card'); this.who = el('b'); this.words = el('span'); this.says.append(this.who, this.words);
    h.append(this.guard, this.count, this.ways, this.tip, this.says);
    if (!this.phone) { this.pc = el('div', 'pc'); this.pcCover = el('span', 'card'); this.pcAct = el('span', 'card now'); this.pc.append(this.pcCover, this.pcAct); h.append(this.pc); }
    document.body.append(h);
  }
  buildTouch(root) {
    const b = this.act = el('button', 'tbtn dmact'); b.dataset.btn = 'dm'; b.hidden = true;
    this.actText = el('span'); this.pulse = el('i'); this.dots = el('u'); b.append(this.actText, this.pulse, this.dots);
    const c = this.cover = el('button', 'tbtn dmcover', T.act.cover); c.dataset.btn = 'cover'; c.hidden = true;
    root.append(b, c);
  }

  // s: { guard: { text, k, up }, items: { id: { state, a, near, beat } }, van: null | { a }, tip: null | { text, kind }, says: null | [who, words],
  //      act: null | { text, color, beat (0..1, 1 = on the beat), hits, need }, cover: null | { on } }
  frame(s) {
    show(this.hud, true);
    put(this.mood, s.guard.text); this.guard.classList.toggle('up', s.guard.up); this.fill.style.width = `${Math.round(s.guard.k * 100)}%`;
    const place = (w, a, scale, op) => { w.style.transform = `translate(${(-Math.sin(a) * 88).toFixed(1)}px, ${(-Math.cos(a) * 29).toFixed(1)}px) scale(${scale.toFixed(3)})`; w.style.opacity = op.toFixed(2); w.style.zIndex = Math.cos(a) < 0 ? 2 : 1; };
    for (const [id, it] of Object.entries(s.items)) {
      const ic = this.icons[id]; ic.setAttribute('class', it.state === 'home' ? '' : it.state);
      show(this.way[id], it.state === 'home');
      if (it.state === 'home') place(this.way[id], it.a, 0.78 + 0.3 * it.near + 0.34 * it.beat, 0.6 + 0.4 * Math.max(it.near, it.beat));
    }
    show(this.way.vanTo, !!s.van); if (s.van) place(this.way.vanTo, s.van.a, 1.1, 1);
    show(this.tip, !!s.tip); if (s.tip) { put(this.tip, s.tip.text); this.tip.className = `tip card ${s.tip.kind || ''}`; }
    show(this.says, !!s.says); if (s.says) { put(this.who, `${s.says[0]}: `); put(this.words, s.says[1]); }
    const A = s.act;
    if (this.act) {
      show(this.act, !!A); show(this.cover, !!s.cover);
      if (A) {
        put(this.actText, A.text); this.act.style.setProperty('--c', A.color || '#fff');
        this.pulse.style.opacity = A.beat === undefined ? 0 : (0.25 + 0.75 * A.beat).toFixed(2); this.pulse.style.transform = `scale(${A.beat === undefined ? 1 : (1.55 - 0.55 * A.beat).toFixed(3)})`;
        const n = A.need || 0;
        while (this.dots.children.length > n) this.dots.lastChild.remove(); while (this.dots.children.length < n) this.dots.append(el('s'));
        for (let i = 0; i < n; i++) this.dots.children[i].className = i < A.hits ? 'y' : '';
      }
      if (s.cover) { put(this.cover, s.cover.on ? T.act.uncover : T.act.cover); this.cover.classList.toggle('active', s.cover.on); }
    }
    if (this.pc) {
      show(this.pcAct, !!A); if (A) { put(this.pcAct, `E: ${A.text}${A.need ? ` ${'●'.repeat(A.hits)}${'○'.repeat(A.need - A.hits)}` : ''}`); this.pcAct.style.transform = `scale(${(1 + 0.2 * (A.beat || 0)).toFixed(3)})`; }
      show(this.pcCover, !!s.cover); if (s.cover) put(this.pcCover, `X: ${s.cover.on ? T.act.uncover : T.act.cover}`);
    }
  }
  hideHud() { show(this.hud, false); }
  busy(on) { document.body.classList.toggle('dm-busy', on); }
  dark(k) { this.black.style.opacity = k; }

  // the layer over the whole screen while drawing: one finger draws, the second is ignored, nothing scrolls or zooms
  buildDraw(colors, on) {
    const d = this.draw = el('div'); d.id = 'dmdraw'; d.hidden = true;
    let id = null;
    const xy = (e) => [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2];
    d.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const b = e.target.closest('button');
      if (b) { if (b.dataset.color) on.color(+b.dataset.color); else if (b === this.undoBtn) on.undo(); return; }
      if (id !== null || (e.pointerType === 'mouse' && (e.button !== 0 || document.pointerLockElement))) return;
      id = e.pointerId; try { d.setPointerCapture(id); } catch { /* old browsers */ }
      on.stroke('down', ...xy(e));
    });
    d.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; for (const q of e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e]) on.stroke('move', ...xy(q)); });
    const up = (e) => { if (e.pointerId === id) { id = null; on.stroke('up'); } };
    d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
    for (const t of ['touchstart', 'touchmove', 'gesturestart', 'dblclick', 'contextmenu']) d.addEventListener(t, (e) => e.preventDefault(), { passive: false });
    this.release = () => { id = null; };
    this.cols = colors.map((c, i) => { const b = el('button', 'col'); b.dataset.color = i; b.setAttribute('aria-label', String(i + 1)); b.style.setProperty('--c', c); b.style.bottom = `calc(max(16px, env(safe-area-inset-bottom)) + ${i * 76}px)`; d.append(b); return b; });
    this.undoBtn = el('button', 'undo', T.draw.undo); this.doneBtn = el('button', 'done', T.draw.done);
    this.doneBtn.addEventListener('pointerup', (e) => { e.preventDefault(); on.done(); });   // on release: the finger must not land on the game's buttons under it
    this.curDot = el('div', 'cur'); this.curDot.hidden = true;
    d.append(this.undoBtn, this.doneBtn, this.curDot); document.body.append(d);
  }
  drawing(on, color = 0) { show(this.draw, on); this.release(); this.pick(color); }
  pick(i) { this.cols.forEach((b, k) => b.classList.toggle('on', k === i)); }
  cursor(p) { show(this.curDot, !!p); if (p) { this.curDot.style.left = `${(p[0] + 1) * 50}%`; this.curDot.style.top = `${(1 - p[1]) * 50}%`; } }

  buildEnd(on) {
    const d = this.endBox = el('div'), b = el('div', 'box'); d.id = 'dmend'; d.hidden = true;
    this.endTitle = el('h2'); this.starRows = T.end.stars.map((t) => { const r = el('div', 'st'); r.append(el('b', '', '★'), el('span', '', t)); return r; });
    this.endNote = el('p'); this.endTime = el('p'); const row = el('div', 'row'); this.againBtn = el('button', '', T.end.again); row.append(this.againBtn, this.normal());
    b.append(this.endTitle, ...this.starRows, this.endNote, this.endTime, row); d.append(b); document.body.append(d);
    this.againBtn.addEventListener('click', on.again);
  }
  end({ stars, time, drawn }) {
    const n = stars.filter(Boolean).length;
    put(this.endTitle, T.end.title[Math.max(0, n - 1)]);
    this.starRows.forEach((r, i) => r.classList.toggle('y', stars[i]));
    show(this.endNote, !drawn); put(this.endNote, T.end.noDrawing);
    put(this.endTime, T.end.time(`${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`));
    document.body.classList.add('dm-end'); show(this.endBox, true);
  }
  hideEnd() { document.body.classList.remove('dm-end'); show(this.endBox, false); }
}
