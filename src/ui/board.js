// Scoreboard. During the round it stands next to the van: the clock, the sum in the van with the
// list of delivered items, the alarm. When the round ends it moves in front of the player (drawn on
// top of everything) with the result, the list, and the scream replay ("Ось як ти кричав о 3:12" is
// played once by itself, then "Ще раз послухати"). Buttons: controller ray + trigger; laptop:
// crosshair + click.
import * as THREE from 'three';
import { S } from '../i18n/index.js';
import { HEAD } from '../style/palette.js';
import { CFG } from '../config/index.js';   // W17 S4: the headings' font for the titles and the clock (decision 10: the palette's colours)
import { micDbLine, adjustAllowed, barEdges } from '../audio/mic.js';

const W = 1024, H = 640;
const SIZE_W = 1.1, SIZE_H = SIZE_W * H / W;

// countdowns round up (never show 0:00 while time is left), elapsed times round down
export const fmtTime = (s, down = false) => { s = Math.max(0, down ? Math.floor(s) : Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const money = (v) => '$' + v.toLocaleString('en-US');

export class Board {
  constructor(stand) {
    this.stand = stand;
    this.canvas = document.createElement('canvas');
    this.canvas.width = W; this.canvas.height = H;
    this.g = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE_W, SIZE_H), new THREE.MeshBasicMaterial({ map: this.texture, fog: false }));
    this.mesh.name = 'scoreboard';
    this.buttons = [];
    this.hover = null;
    this.placeAtStand();
  }

  placeAtStand() {
    this.mesh.position.set(this.stand.x, 1.1 + SIZE_H / 2, this.stand.z);
    this.mesh.rotation.set(0, this.stand.yaw, 0);
    this.mesh.material.depthTest = true;
    this.mesh.renderOrder = 0;
    this.floating = false;
  }

  // 1.3 m in front of the eyes, facing them, drawn over walls and the van.
  placeInFront(head, yaw) {
    const d = 1.3;
    this.mesh.position.set(head.x - Math.sin(yaw) * d, Math.max(1.0, Math.min(1.9, head.y - 0.12)), head.z - Math.cos(yaw) * d);
    this.mesh.rotation.set(0, yaw, 0);
    this.mesh.material.depthTest = false;
    this.mesh.renderOrder = 50;
    this.floating = true;
  }

  // Button under a uv point on the board, or null.
  hit(uv) {
    const x = uv.x * W, y = (1 - uv.y) * H;
    for (const b of this.buttons) if (b.enabled !== false && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
    return null;
  }

  // s: { phase, clock, alertLevel, tally, result, clip: { t } | null, playing, recMode }
  draw(s) {
    const g = this.g;
    g.fillStyle = '#0d1322'; g.fillRect(0, 0, W, H);
    g.strokeStyle = s.phase === 'escape' ? '#ff5468' : s.phase === 'result' ? '#ffb347' : '#2b3858';
    g.lineWidth = 12; g.strokeRect(6, 6, W - 12, H - 12);
    g.textBaseline = 'alphabetic';
    this.buttons = [];
    if (s.phase === 'result') this.drawResult(s);
    else if (s.phase === 'ready' && s.page === 'mic') this.drawMic(s);
    else if (s.phase === 'ready' && s.page === 'shop') this.drawShop(s);
    else if (s.phase === 'ready' && s.page === 'map' && s.maps) this.drawMap(s);
    else if (s.phase === 'ready' && s.page === 'lurkers' && s.lurkers) this.drawLurkers(s);   // W7
    else if (s.phase === 'ready' && s.page === 'papers' && s.papers) this.drawPapers(s);
    else if (s.phase === 'ready' && s.page === 'how' && s.how && s.how.length) this.drawHow(s);   // campaign v2
    else if (s.phase === 'ready') this.drawContract(s);
    else this.drawRound(s);
    if (s.guest) {   // T5: with friends the board is the host's — no control buttons, who runs it
      this.buttons = this.buttons.filter((b) => CFG.net.guestBoard.includes(b.id));
      g.textAlign = 'right'; g.fillStyle = '#9aa7bf'; g.font = 'bold 24px system-ui, sans-serif';
      g.fillText(S.net.boardBy(s.guest), W - 30, H - 16);
    }
    for (const b of this.buttons) {
      if (b.enabled === undefined) b.enabled = true;
      const on = this.hover === b.id && b.enabled;
      g.fillStyle = !b.enabled ? '#141b2e' : on ? '#ffb347' : '#18223a';
      roundRect(g, b.x, b.y, b.w, b.h, 18); g.fill();
      g.strokeStyle = b.enabled ? '#ffb347' : '#3a4560'; g.lineWidth = 4; g.stroke();
      g.fillStyle = on ? '#0d1322' : b.enabled ? '#ffb347' : '#5a6680';
      g.font = `bold ${b.font || 36}px system-ui, sans-serif`; g.textAlign = 'center';
      g.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + (b.font || 36) * 0.36);
    }
    this.texture.needsUpdate = true;
  }

  // delivered items in two columns: "✓ Скриня  $1,200" (damaged ones in orange)
  drawList(list, y0, rows, step = 38) {
    const g = this.g;
    g.font = step < 38 ? '25px system-ui, sans-serif' : '28px system-ui, sans-serif';
    if (!list.length) {
      g.textAlign = 'left'; g.fillStyle = '#5a6680';
      g.fillText(S.board.emptyVan, 50, y0 + 30);
      return;
    }
    list.forEach((it, i) => {
      const col = Math.floor(i / rows), row = i % rows;
      const x = 50 + col * 470, y = y0 + 30 + row * step;
      g.textAlign = 'left'; g.fillStyle = it.damaged ? '#ffb347' : '#d6cfbf';
      g.fillText(`${it.damaged ? '✗' : '✓'} ${it.name}${it.damaged ? S.hud.damagedMark : ''}`, x, y);
      g.textAlign = 'right'; g.fillStyle = '#ffb347';   // W17: money is the lamp
      g.fillText(money(it.value), x + 420, y);
    });
  }

  drawRound(s) {
    const g = this.g, T = s.tally;
    g.textAlign = 'left';
    g.fillStyle = '#9aa7bf'; g.font = 'bold 30px system-ui, sans-serif';
    g.fillText(s.phase === 'escape' ? S.board.toVan : s.phase === 'ready' ? S.board.contract : S.board.time, 50, 70);
    g.font = `800 104px ${HEAD}`;
    g.fillStyle = s.phase === 'escape' ? '#ff5468' : s.clock < 60 ? '#ffb347' : '#efe6d4';
    g.fillText(fmtTime(s.clock), 44, 180);
    g.textAlign = 'right';
    g.font = 'bold 30px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
    g.fillText(S.board.inVan, W - 50, 70);
    g.font = `800 76px ${HEAD}`; g.fillStyle = '#ffb347';
    g.fillText(money(T.sum), W - 50, 160);
    g.font = '28px system-ui, sans-serif'; g.fillStyle = '#d6cfbf';
    g.fillText(S.board.items(T.inVan, T.total), W - 50, 200);
    this.drawList(T.list, 215, 4);
    const al = [S.board.alert.calm, S.board.alert.check, S.board.alert.alarm][s.alertLevel];
    g.textAlign = 'left'; g.font = 'bold 30px system-ui, sans-serif';
    g.fillStyle = ['#7fd0ff', '#ffb347', '#ff5468'][s.alertLevel];
    g.fillText(S.board.house(al), 50, 420);
    g.fillStyle = s.progress && s.progress.done ? '#efe6d4' : '#d6cfbf'; g.font = 'bold 26px system-ui, sans-serif';
    g.fillText(`${s.contract.name}: ${s.progress ? s.progress.text : ''}${s.progress && s.progress.done ? ' ✓' : ''}`, 50, 462);
    g.textAlign = 'right'; g.fillStyle = '#9aa7bf'; g.font = '24px system-ui, sans-serif';
    g.fillText(s.phase === 'escape' ? S.board.runToVan : `${s.diffName}`, W - 50, 420);
    this.buttons.push({ id: 'leave', label: S.board.leave, x: 50, y: 500, w: 330, h: 100, enabled: s.phase !== 'escape' });
    this.buttons.push({ id: 'play', label: s.playing ? S.board.playing : S.board.listen, x: 410, y: 500, w: 564, h: 100, enabled: !!s.clip && !s.playing });
  }

  // W19 (plan-W19-campaign.md §2.4): on a phone / PC the contract page is the customer's note from the Collector —
  // the level, the lines, the crew's line, the goal, what is new, the records; «Поїхали» and «Карта…».
  // The level is picked in the menu (VR keeps the old page until the board's map, stage E2).
  drawNote(s) {
    const g = this.g, C = s.contract, N = s.note, st = s.story;
    g.textAlign = 'left'; g.font = 'bold 26px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
    g.fillText(`${S.campaign.level(N.n)} · ${N.act}`.toUpperCase(), 50, 62);
    g.textAlign = 'right'; g.fillText(N.noClock ? S.campaign.noClock : S.board.timeLeft(fmtTime(s.clock)), W - 50, 62, 440);
    g.textAlign = 'left'; g.font = `800 44px ${HEAD}`; g.fillStyle = '#ffb347';
    g.fillText(C.name, 50, 128);
    let y = 172;
    g.font = 'italic 25px system-ui, sans-serif'; g.fillStyle = '#e6d8b0';
    y = wrap(g, st && st.lines.length ? st.lines.join(' ') : C.brief, 50, y, W - 100, 31) + 34;
    if (st && st.crew) { g.font = 'italic 23px system-ui, sans-serif'; g.fillStyle = '#ffb347'; g.fillText(st.crew, 50, y, W - 100); y += 40; }
    g.font = '25px system-ui, sans-serif'; g.fillStyle = '#d6cfbf';
    if (s.stars3) y = this.drawStars(s.stars3, Math.max(y, 262)) + 4;   // campaign v2: ★ / ★★ / ★★★ with their money
    else {
      g.fillText(S.board.goal(s.goalText), 50, Math.max(y, 290), W - 100); y = Math.max(y, 290) + 34;
      if (C.bonus !== 'none') { g.fillText(S.board.bonus(s.bonusText), 50, y, W - 100); y += 34; }
    }
    if (N.isNew.length) { g.textAlign = 'left'; g.font = 'bold 24px system-ui, sans-serif'; g.fillStyle = '#7fc8ff'; g.fillText(S.campaign.isNew(N.isNew.join(', ')), 50, y, W - 100); }
    g.textAlign = 'left'; g.fillStyle = '#9aa7bf'; g.font = '24px system-ui, sans-serif';
    g.fillText(s.stars3 ? s.stars3.meta : S.board.records(s.best || {}), 50, 408, W - 340);
    if (s.wallet) { g.textAlign = 'right'; g.fillStyle = '#ffb347'; g.font = 'bold 26px system-ui, sans-serif'; g.fillText(s.wallet, W - 50, 408); g.textAlign = 'left'; }
    if (s.lock) { g.fillStyle = '#ffb347'; g.font = 'bold 24px system-ui, sans-serif'; g.fillText(s.lock, 50, 448, W - 100); }
    else if (C.needsMic && s.noMic) { g.fillStyle = '#ffb347'; g.font = '24px system-ui, sans-serif'; g.fillText(S.board.needsMic, 50, 448, W - 100); }
    else { g.fillStyle = '#6f8396'; g.font = '22px system-ui, sans-serif'; g.fillText(S.campaign.goHint, 50, 448, W - 100); }
    this.buttons.push({ id: 'go', label: S.campaign.go, x: 50, y: 470, w: 600, h: 120, font: 44, enabled: !s.lock });
    this.buttons.push({ id: 'levels', label: S.campaign.map, x: 670, y: 470, w: 304, h: 120, font: 32 });
    if (s.how && s.how.length) this.buttons.push({ id: 'how', label: S.campaign2.how.button, x: 774, y: 84, w: 200, h: 56, font: 24 });   // campaign v2
  }

  // Campaign v2 (plan §3.5 A): the level's star rows — the stars, the condition, its money, ✓ when won.
  // S3: { rows: [{ n, text, price }], got: [bool x3] }. Returns the baseline after the last row.
  drawStars(S3, y) {
    const g = this.g;
    for (const r of S3.rows) {
      const got = S3.got[r.n - 1];
      g.textAlign = 'left'; g.font = '24px system-ui, sans-serif';
      g.fillStyle = '#ffb347'; g.fillText('★'.repeat(r.n), 50, y);
      g.fillStyle = got ? '#efe6d4' : '#d6cfbf'; g.fillText(r.text, 130, y, W - 130 - 200);
      g.textAlign = 'right'; g.font = 'bold 24px system-ui, sans-serif'; g.fillStyle = '#ffb347';
      g.fillText(S.campaign2.star.money(money(r.price)), W - 90, y);
      if (got) { g.fillStyle = '#efe6d4'; g.fillText(S.campaign2.star.got, W - 50, y); }
      y += 32;
    }
    g.textAlign = 'left';
    return y;
  }

  // Before the round (at the van): pick the contract and the difficulty; the microphone page.
  drawContract(s) {
    if (s.note && !s.vr) { this.drawNote(s); return; }   // W19
    const g = this.g, C = s.contract;
    g.textAlign = 'left';
    g.font = 'bold 26px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
    g.fillText(s.note ? `${S.campaign.level(s.note.n)} · ${s.note.act}`.toUpperCase() : S.board.contractN(s.contractIndex + 1, s.contractCount), 50, 62);   // W19: the level's number
    g.textAlign = 'right'; g.fillText(S.board.timeLeft(fmtTime(s.clock)), W - 50, 62);
    g.textAlign = 'left'; g.font = `800 44px ${HEAD}`; g.fillStyle = C.locked ? '#6f8396' : '#ffb347';   // W6: a locked placeholder is grey
    g.fillText(C.name, 50, 128);
    g.font = '27px system-ui, sans-serif'; g.fillStyle = C.locked ? '#9aa7bf' : '#efe6d4';
    if (s.story && !C.locked) {
      g.font = 'italic 23px system-ui, sans-serif';
      const yEnd = wrap(g, `${s.story.lines.join(' ')} ${C.brief}`, 50, 166, W - 100, 28);
      if (s.story.sign) { g.font = 'italic 20px system-ui, sans-serif'; g.fillStyle = '#9aa7bf'; g.textAlign = 'right'; g.fillText(s.story.sign, W - 50, Math.min(yEnd + 24, 246)); g.textAlign = 'left'; }   // the Collector's signature, apart from the lines
    }   // W2b, W7: the customer's lines
    else wrap(g, C.brief, 50, 172, W - 100, 34);
    g.font = '25px system-ui, sans-serif'; g.fillStyle = '#d6cfbf';
    if (s.stars3) this.drawStars(s.stars3, 262);   // campaign v2 (VR keeps this page)
    else {
      g.fillText(S.board.goal(s.goalText), 50, 262);
      g.fillText(S.board.bonus(s.bonusText), 50, 296);
      g.fillText(S.board.hard, 50, 330);
    }
    const B = s.best || {};
    g.textAlign = 'left'; g.fillStyle = '#9aa7bf'; g.font = '24px system-ui, sans-serif';
    g.fillText(s.stars3 ? s.stars3.meta : S.board.records(B), 50, 374);
    if (C.needsMic && s.noMic) { g.fillStyle = '#ffb347'; g.fillText(S.board.needsMic, 50, 408); }
    // a closed contract says what opens it (W3); the wallet on the right
    if (s.lock) { g.fillStyle = '#ffb347'; g.font = 'bold 24px system-ui, sans-serif'; g.fillText(s.lock, 50, 440, 490); }
    else if (s.story && s.story.crew) { g.fillStyle = '#ffb347'; g.font = 'italic 22px system-ui, sans-serif'; g.fillText(s.story.crew, 50, 440, 490); }   // W2b, W7: the crew's yellow line
    else { g.fillStyle = '#6f8396'; g.font = '22px system-ui, sans-serif'; g.fillText(S.board.pickHere, 50, 440, 490); }
    // W7 (decision R2 A): Домовики and «Папери», small, above the bottom row
    this.buttons.push({ id: 'lurkers', label: S.board.lurkersPage, x: 560, y: 418, w: 200, h: 44, font: 22 });
    this.buttons.push({ id: 'papers', label: S.board.papersPage, x: 774, y: 418, w: 200, h: 44, font: 22 });
    if (s.how && s.how.length) this.buttons.push({ id: 'how', label: S.campaign2.how.button, x: 774, y: 362, w: 200, h: 44, font: 22 });   // campaign v2 (VR reads the card here)
    if (s.wallet) { g.textAlign = 'right'; g.fillStyle = '#ffb347'; g.font = 'bold 26px system-ui, sans-serif'; g.fillText(s.wallet, W - 50, 408); g.textAlign = 'left'; }
    this.buttons.push({ id: 'cprev', label: '◀', x: 50, y: 470, w: 90, h: 120, font: 48 });
    this.buttons.push({ id: 'cnext', label: '▶', x: 150, y: 470, w: 90, h: 120, font: 48 });
    if (s.maps) {   // W6: more than one map: a «Карта…» page
      this.buttons.push({ id: 'diff', label: S.board.difficulty(s.diffName), x: 250, y: 470, w: 250, h: 120, font: 22 });
      this.buttons.push({ id: 'mappage', label: S.board.mapPage, x: 510, y: 470, w: 140, h: 120, font: 26 });
      this.buttons.push({ id: 'micpage', label: S.board.micPage, x: 660, y: 470, w: 160, h: 120, font: 26 });
      this.buttons.push({ id: 'shop', label: S.shop.button, x: 830, y: 470, w: 144, h: 120, font: 26 });
    } else {
      this.buttons.push({ id: 'diff', label: S.board.difficulty(s.diffName), x: 250, y: 470, w: 320, h: 120, font: 24 });
      this.buttons.push({ id: 'micpage', label: S.board.micPage, x: 580, y: 470, w: 190, h: 120, font: 28 });
      this.buttons.push({ id: 'shop', label: S.shop.button, x: 780, y: 470, w: 194, h: 120, font: 28 });
    }
  }

  // W7: Домовики — three cards a page (game/story.js lurkerCards): a card met has its three lines, the others «???»
  drawLurkers(s) {
    const g = this.g, L = s.lurkers, per = 3, pages = Math.ceil(L.cards.length / per), page = Math.min(L.page, pages - 1);
    g.textAlign = 'left'; g.font = `800 34px ${HEAD}`; g.fillStyle = '#ffb347';
    g.fillText(S.lurkers.title, 50, 80);
    g.textAlign = 'right'; g.font = '24px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
    g.fillText(S.lurkers.met(L.met.n, L.met.total), W - 50, 80);
    L.cards.slice(page * per, page * per + per).forEach((c, i) => {
      const y = 118 + i * 116;
      g.textAlign = 'left'; g.font = 'bold 28px system-ui, sans-serif'; g.fillStyle = c.met ? '#efe6d4' : '#5a6680';
      g.fillText(c.name, 50, y + 26);
      g.font = '21px system-ui, sans-serif'; g.fillStyle = '#d6cfbf';
      if (c.met) {
        const Lb = S.lurkers.labels;
        g.fillText(`${Lb.wants}: ${c.wants}`, 70, y + 54, W - 120);
        g.fillText(`${Lb.warns}: ${c.warns}`, 70, y + 80, W - 120);
        g.fillText(`${Lb.avoid}: ${c.avoid}`, 70, y + 106, W - 120);
      } else { g.fillStyle = '#6f8396'; g.fillText(c.hint || S.lurkers.lockedHint, 70, y + 54); }
    });
    if (L.noMic) { g.textAlign = 'left'; g.font = '20px system-ui, sans-serif'; g.fillStyle = '#ffb347'; g.fillText(S.lurkers.noMic, 305, 560); }
    if (pages > 1) {
      this.buttons.push({ id: 'lprev', label: '◀', x: 50, y: 500, w: 110, h: 100, font: 44, enabled: page > 0 });
      this.buttons.push({ id: 'lnext', label: '▶', x: 175, y: 500, w: 110, h: 100, font: 44, enabled: page < pages - 1 });
    }
    this.buttons.push({ id: 'back', label: S.menu.back, x: 744, y: 500, w: 230, h: 100, font: 30 });
  }
  // Campaign v2: «Як це?» — the level's new mechanic in three numbered steps (the first card; most levels have one)
  drawHow(s) {
    const g = this.g;
    let y = 80;
    for (const c of s.how.slice(0, 2)) {
      g.textAlign = 'left'; g.font = `800 34px ${HEAD}`; g.fillStyle = '#ffb347';
      g.fillText(c.title, 50, y, W - 100); y += 54;
      c.lines.forEach((t, i) => {
        g.font = `800 30px ${HEAD}`; g.fillStyle = '#ffb347'; g.fillText(`${i + 1}`, 50, y);
        g.font = '27px system-ui, sans-serif'; g.fillStyle = '#efe6d4'; g.fillText(t, 100, y, W - 150); y += 44;
      });
      y += 30;
    }
    this.buttons.push({ id: 'howok', label: S.hints.ok, x: 674, y: 500, w: 300, h: 100, font: 32 });
  }

  // W7: «Папери» — the notes found (place — text)
  drawPapers(s) {
    const g = this.g, P = s.papers;
    g.textAlign = 'left'; g.font = `800 34px ${HEAD}`; g.fillStyle = '#ffb347';
    g.fillText(S.notes.title, 50, 80);
    g.textAlign = 'right'; g.font = '24px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
    g.fillText(S.notes.count(P.count.n, P.count.total), W - 50, 80);
    g.textAlign = 'left';
    if (!P.rows.length) { g.font = '26px system-ui, sans-serif'; g.fillStyle = '#9aa7bf'; g.fillText(S.notes.empty, 50, 150); }
    P.rows.slice(0, 6).forEach((r, i) => {
      const y = 130 + i * 60;
      g.font = '19px system-ui, sans-serif'; g.fillStyle = '#9aa7bf'; g.fillText(r.where, 50, y);
      g.font = 'italic 25px system-ui, sans-serif'; g.fillStyle = '#efe6d4'; g.fillText(`«${r.text}»`, 50, y + 28, W - 100);
    });
    this.buttons.push({ id: 'back', label: S.menu.back, x: 744, y: 500, w: 230, h: 100, font: 30 });
  }

  // W6: the maps of the game; picking another one reloads the page with ?map=<id>
  drawMap(s) {
    const g = this.g;
    g.textAlign = 'left';
    g.font = `800 34px ${HEAD}`; g.fillStyle = '#ffb347';
    g.fillText(S.board.mapTitle, 50, 80);
    g.font = '25px system-ui, sans-serif'; g.fillStyle = '#d6cfbf';
    wrap(g, S.board.mapHint, 50, 130, W - 100, 32);
    let y = 230;
    for (const m of s.maps) {
      const label = m.current ? S.board.mapCurrent(m.name) : m.open ? m.name : m.lock ? `${m.name} — ${m.lock}` : S.board.mapSoon(m.name);
      this.buttons.push({ id: 'map:' + m.id, label, x: 50, y, w: 640, h: 90, font: 32, enabled: m.open && !m.current });
      g.font = '24px system-ui, sans-serif'; g.fillStyle = '#9aa7bf'; g.textAlign = 'left';
      g.fillText(m.blurb || '', 720, y + 55);
      y += 110;
    }
    this.buttons.push({ id: 'back', label: '◀', x: 858, y: 510, w: 116, h: 90, font: 44 });
  }

  drawMic(s) {
    const g = this.g, M = s.mic;
    g.textAlign = 'left';
    g.font = `800 34px ${HEAD}`; g.fillStyle = '#ffb347';
    g.fillText(S.board.micTitle, 50, 80);
    g.font = '26px system-ui, sans-serif'; g.fillStyle = '#d6cfbf';
    const status = S.micState.line(M.status, M.problem);   // Б1: the honest state, the same words everywhere (plan 2026-11-17)
    g.fillText(status, 320, 78, W - 370);   // the longer words are squeezed, not cut off
    if (s.calib) {   // the wizard is running
      g.font = 'bold 40px system-ui, sans-serif'; g.fillStyle = s.calib.phase === 'rec' ? '#ffb347' : '#9aa7bf';
      g.fillText(S.board.calibStep(s.calib.i + 1, s.calib.total || 4, s.calib.step.title.toUpperCase(), s.calib.left.toFixed(1)), 50, 150);
      g.font = '28px system-ui, sans-serif'; g.fillStyle = '#efe6d4';
      wrap(g, s.calib.phase === 'rec' ? s.calib.step.say : S.board.getReady, 50, 196, W - 100, 34);
    } else if (s.calibNotes) {
      g.font = '24px system-ui, sans-serif'; g.fillStyle = '#d6cfbf';
      wrap(g, s.calibNotes, 50, 140, W - 100, 30);
    }
    // live level with both boundaries
    if (M.state === 'on' && !M.noMic) {
      const x0 = 50, bw = W - 100, y = 262, h = 48;
      const { whisper: pw, shout: ps } = barEdges();   // fixed zones (plan 2026-12-01-mic-bar-fixed-zones)
      g.fillStyle = '#1d3446'; g.fillRect(x0, y, bw * pw, h);
      g.fillStyle = '#4a3a1f'; g.fillRect(x0 + bw * pw, y, bw * (ps - pw), h);
      g.fillStyle = '#4d1f2a'; g.fillRect(x0 + bw * ps, y, bw * (1 - ps), h);
      g.fillStyle = s.levelColor; g.fillRect(x0, y + 10, bw * M.barPos(M.env), h - 20);
      g.fillStyle = '#fff'; g.fillRect(x0 + bw * pw - 2, y - 6, 4, h + 12); g.fillRect(x0 + bw * ps - 2, y - 6, 4, h + 12);
      g.font = '24px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
      g.fillText(S.board.whisperDb(M.whisperDb.toFixed(0)), 50, 346);
      g.textAlign = 'right'; g.fillText(S.board.shoutDb(M.shoutDb.toFixed(0)), W - 50, 346);
      g.textAlign = 'left'; g.font = 'bold 28px system-ui, sans-serif'; g.fillStyle = s.levelColor;
      g.fillText(S.board.levelDb(s.levelLabel, micDbLine(M, false)), 50, 386);
    }
    const on = M.state === 'on' && !M.noMic, busy = !!s.calib;
    if (!on && !M.noMic) this.buttons.push({ id: 'micon', label: S.board.micOnButton, x: 50, y: 410, w: 420, h: 80, font: 30 });
    else this.buttons.push({ id: 'cal', label: s.calSteps === 5 ? S.board.calibrate5 : S.board.calibrate4, x: 50, y: 410, w: 420, h: 80, font: 30, enabled: on && !busy });
    this.buttons.push({ id: 'nomic', label: M.noMic ? S.board.noMicYes : S.board.noMicNo, x: 490, y: 410, w: 484, h: 80, font: 30, enabled: !busy });
    if (adjustAllowed()) {   // Р-Ш3: the ± corrections only on a preview (the owner's tests), never for the players
      this.buttons.push({ id: 'wdn', label: S.board.whisperDown, x: 50, y: 510, w: 200, h: 90, font: 30, enabled: on && !busy });
      this.buttons.push({ id: 'wup', label: S.board.whisperUp, x: 262, y: 510, w: 200, h: 90, font: 30, enabled: on && !busy });
      this.buttons.push({ id: 'sdn', label: S.board.shoutDown, x: 474, y: 510, w: 180, h: 90, font: 30, enabled: on && !busy });
      this.buttons.push({ id: 'sup', label: S.board.shoutUp, x: 666, y: 510, w: 180, h: 90, font: 30, enabled: on && !busy });
    }
    this.buttons.push({ id: 'back', label: '◀', x: 858, y: 510, w: 116, h: 90, font: 44, enabled: !busy });
  }

  // The shop (W3): upgrades, ROWS per page, a buy button each; the wallet on top.
  drawShop(s) {
    const g = this.g, P = s.shop;
    g.textAlign = 'left'; g.font = `800 38px ${HEAD}`; g.fillStyle = '#ffb347';
    g.fillText(S.shop.title, 50, 72);
    g.textAlign = 'right'; g.font = 'bold 32px system-ui, sans-serif'; g.fillText(s.wallet, W - 50, 70);
    P.rows.forEach((r, i) => {
      const y = 100 + i * 96;
      g.textAlign = 'left'; g.font = 'bold 30px system-ui, sans-serif'; g.fillStyle = r.state === 'owned' ? '#efe6d4' : r.state === 'soon' ? '#6f8396' : '#efe6d4';
      g.fillText(r.name, 50, y + 34);
      g.font = '23px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
      g.fillText(r.effect, 50, y + 68);
      this.buttons.push({ id: 'buy:' + r.id, label: r.button, x: 664, y: y + 6, w: 310, h: 78, font: 26, enabled: r.enabled });
    });
    if (P.pages > 1) {
      this.buttons.push({ id: 'sprev', label: '◀', x: 50, y: 500, w: 110, h: 100, font: 44 });
      this.buttons.push({ id: 'snext', label: '▶', x: 175, y: 500, w: 110, h: 100, font: 44 });
      g.textAlign = 'left'; g.font = '24px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
      g.fillText(S.shop.page(P.page + 1, P.pages), 305, 560);
    }
    this.buttons.push({ id: 'back', label: S.menu.back, x: 744, y: 500, w: 230, h: 100, font: 30 });
  }

  // Campaign v2 (plan §4.3 A «Чекліст зірок»): the items, the money (the loot against the record, the wallet),
  // each star with ✓ +$ нова / ✗ why, then «Ще раз за ★★★» and «Далі»
  drawResult2(s) {
    const g = this.g, R = s.result, V = s.verdict, good = R.kind === 'left' || R.kind === 'escaped';
    g.textAlign = 'left';
    g.font = `800 58px ${HEAD}`; g.fillStyle = good ? '#ffb347' : '#ff5468';
    g.fillText(R.title, 50, 95);
    g.textAlign = 'right'; g.font = 'bold 56px system-ui, sans-serif'; g.fillStyle = good ? '#efe6d4' : '#ffb347';
    g.fillText(good ? money(R.sum) : `−${money(R.lostLoot)}`, W - 50, 90);
    g.font = '26px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
    g.fillText(good ? S.board.res.kept(R.inVan, R.total, fmtTime(R.time, true)) : S.board.res.lost(fmtTime(R.time, true)), W - 50, 126);
    this.drawList(R.list, 136, 3, 32);
    g.textAlign = 'center';
    if (s.income) { g.font = 'bold 24px system-ui, sans-serif'; g.fillStyle = '#ffb347'; g.fillText(s.income, W / 2, 268, W - 80); }
    let y = 304;
    for (const r of s.checklist) {
      g.textAlign = 'left'; g.font = '25px system-ui, sans-serif';
      g.fillStyle = '#ffb347'; g.fillText('★'.repeat(r.n), 50, y);
      g.fillStyle = r.got ? '#efe6d4' : '#9aa7bf'; g.fillText(r.text, 130, y, 540);
      g.textAlign = 'right'; g.font = 'bold 25px system-ui, sans-serif';
      g.fillStyle = r.got ? '#efe6d4' : '#ff9f43';
      g.fillText(`${r.got ? S.campaign2.star.got : S.campaign2.star.missed}${r.note ? ' ' + r.note : ''}`, W - 50, y, 300);
      y += 32;
    }
    if (s.storyAfter && s.storyAfter.line) {
      g.textAlign = 'center'; g.font = 'italic 21px system-ui, sans-serif'; g.fillStyle = '#e6d8b0';
      g.fillText(s.storyAfter.line + (s.storyAfter.crew ? '  ' + s.storyAfter.crew : ''), W / 2, 404, W - 100);
      if (s.storyAfter.sign) { g.textAlign = 'right'; g.font = 'italic 18px system-ui, sans-serif'; g.fillStyle = '#9aa7bf'; g.fillText(s.storyAfter.sign, W - 50, 426); }   // the Collector's signature, apart from the line
    }
    g.textAlign = 'center'; g.font = 'bold 24px system-ui, sans-serif';
    if (s.playing && s.clip) { g.fillStyle = '#ffb347'; g.fillText(S.board.res.screamAt(fmtTime(s.clip.t, true)), W / 2, 448); }
    else if (R.shouts > 0) { g.fillStyle = '#ffb347'; g.fillText(s.clip ? S.board.res.shouts(R.shouts, fmtTime(s.clip.t, true)) : S.board.res.shoutsNoClip(R.shouts, s.recMode || '—'), W / 2, 448); }
    else { g.fillStyle = '#7fc8ff'; g.fillText((s.noMic ? s.noMicText || S.micState.line('nomic') : S.board.res.noShouts) + (s.loudFriends ? ` ${s.loudFriends}` : ''), W / 2, 448, W - 60); }
    this.buttons.push({ id: 'play', label: s.playing ? S.board.playing : S.board.listen, x: 50, y: 480, w: 250, h: 110, font: 24, enabled: !!s.clip && !s.playing });
    if (s.next) {
      this.buttons.push({ id: 'again', label: s.againLabel, x: 315, y: 480, w: 320, h: 110, font: 24, enabled: true });
      this.buttons.push({ id: 'nextlvl', label: s.nextLabel, x: 650, y: 480, w: 324, h: 110, font: 30 });
    } else this.buttons.push({ id: 'again', label: s.againLabel, x: 315, y: 480, w: 659, h: 110, font: 30, enabled: true });
  }

  drawResult(s) {
    if (s.checklist) { this.drawResult2(s); return; }
    const g = this.g, R = s.result;
    const good = R.kind === 'left' || R.kind === 'escaped';
    g.textAlign = 'left';
    g.font = `800 58px ${HEAD}`; g.fillStyle = good ? '#ffb347' : '#ff5468';
    g.fillText(R.title, 50, 95);
    g.textAlign = 'right'; g.font = 'bold 56px system-ui, sans-serif'; g.fillStyle = good ? '#efe6d4' : '#ffb347';
    g.fillText(good ? money(R.sum) : `−${money(R.lostLoot)}`, W - 50, 90);
    g.font = '26px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
    g.fillText(good ? S.board.res.kept(R.inVan, R.total, fmtTime(R.time, true)) : S.board.res.lost(fmtTime(R.time, true)), W - 50, 126);
    this.drawList(R.list, 140, 4, 34);
    g.textAlign = 'center';
    g.font = '26px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
    const extra = [];
    if (R.broken) extra.push(S.board.res.broken(R.broken));
    if (R.seen) extra.push(S.board.res.seen(R.seen));
    if (R.scares) extra.push(S.board.res.scared(R.scares));
    if (s.mischief) extra.push(s.mischief);   // W2b: mischief points, the best combo
    if (extra.length) g.fillText(extra.join(' · '), W / 2, 330);
    // the money for the wallet (W3)
    if (s.income) { g.font = 'bold 26px system-ui, sans-serif'; g.fillStyle = '#ffb347'; g.fillText(s.income, W / 2, 300); }
    // the contract
    if (s.verdict) {
      const V = s.verdict;
      g.font = 'bold 34px system-ui, sans-serif'; g.fillStyle = V.stars ? '#ffb347' : '#ffb347';
      g.fillText(`${s.contract.name}: ${'★'.repeat(V.stars)}${'☆'.repeat(3 - V.stars)}${V.newBest ? S.board.res.newBest : ''}`, W / 2, 368);
      g.font = '22px system-ui, sans-serif'; g.fillStyle = '#9aa7bf';
      g.fillText(V.goal && s.contract.bonus === 'none' && s.next ? S.campaign.accepted(s.next.n)   // W19: the rehearsal
        : V.goal ? S.board.res.goalOk(s.bonusText, V.bonus, V.bonus && s.difficulty !== 'hard') : S.board.res.goalFail(V.why.join(', ')), W / 2, 396);
    }
    // W7: the customer's line after the round (every contract) and the crew's (the goal met), in yellow
    if (s.storyAfter && s.storyAfter.line) {
      const A = s.storyAfter, a = A.line + (A.crew ? '  ' : '');
      g.font = 'italic 21px system-ui, sans-serif';
      const wa = g.measureText(a).width, wc = A.crew ? g.measureText(A.crew).width : 0, k = Math.min(1, (W - 100) / (wa + wc)), x0 = W / 2 - (wa + wc) * k / 2;
      g.textAlign = 'left'; g.fillStyle = '#e6d8b0'; g.fillText(a, x0, 414, wa * k);
      if (A.crew) { g.fillStyle = '#ffb347'; g.fillText(A.crew, x0 + wa * k, 414, wc * k); }
      if (A.sign) { g.textAlign = 'right'; g.font = 'italic 18px system-ui, sans-serif'; g.fillStyle = '#9aa7bf'; g.fillText(A.sign, W - 50, 436); }   // the Collector's signature, apart from the line
      g.textAlign = 'center';
    }
    // the scream
    g.font = 'bold 30px system-ui, sans-serif';
    if (s.playing && s.clip) { g.fillStyle = '#ffb347'; g.fillText(S.board.res.screamAt(fmtTime(s.clip.t, true)), W / 2, 458); }
    else if (R.shouts > 0) {
      g.fillStyle = '#ffb347';
      g.fillText(s.clip ? S.board.res.shouts(R.shouts, fmtTime(s.clip.t, true)) : S.board.res.shoutsNoClip(R.shouts, s.recMode || '—'), W / 2, 458);
    } else { g.fillStyle = '#7fc8ff'; g.fillText((s.noMic ? s.noMicText || S.board.res.noMic : S.board.res.noShouts) + (s.loudFriends ? ` ${s.loudFriends}` : ''), W / 2, 458, W - 60); }
    g.font = '18px system-ui, sans-serif'; g.fillStyle = '#6f8396';
    g.fillText([R.shouts > 0 && s.clip ? s.heardBy : '', R.shouts > 0 ? s.screamBy : '', S.board.res.memoryOnly].filter(Boolean).join(' · '), W / 2, 484, W - 80);   // W7: the thief's line under the replay
    this.buttons.push({ id: 'play', label: s.playing ? S.board.playing : S.board.res.listenAgain, x: 50, y: 495, w: 560, h: 105, enabled: !!s.clip && !s.playing });
    if (s.next) this.buttons.push({ id: 'nextlvl', label: S.campaign.next(s.next.n), x: 640, y: 495, w: 334, h: 105, font: 32 });   // W19: the next level
    else this.buttons.push({ id: 'again', label: S.board.res.newRound, x: 640, y: 495, w: 334, h: 105, enabled: true });
  }
}

function wrap(g, text, x, y, maxW, lh) {
  let line = '';
  for (const word of text.split(' ')) {
    const t = line ? line + ' ' + word : word;
    if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y); y += lh; line = word; } else line = t;
  }
  if (line) g.fillText(line, x, y);
  return y;   // the last line's baseline (W19)
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
