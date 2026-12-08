// The board at the van. Present: pointer hover; checked 4 times a second (8 on the microphone page:
// a live level bar), redrawn (and re-uploaded to the GPU) only when what it shows changed, and on a
// flat screen only while it is in view (plan-phone-mode §4: every canvas upload is a hitch on a phone).
import * as THREE from 'three';
import { CFG } from '../config/index.js';
import { LEVELS } from '../audio/mic.js';
import { goalLabel, bonusText, progress, bestStars, bestBits, isLevel, starRows, starChecklist, againLabel } from '../game/contracts.js';
import { G } from './state.js';
import { summaryState } from './phone.js';
import { wallet, lootRecord } from '../game/economy.js';
import { money, fmtTime } from '../ui/board.js';
import { shopPageRows, shopPages, lockText, incomeText } from './economy.js';
import { S } from '../i18n/index.js';
import { mapsForBoard } from '../world/maps.js';
import { mischiefText } from './traps.js';
import { beforeNow, afterNow } from './story.js';
import { campaignNote, nextOpen, nextLabel } from './campaign.js';
import { howCards } from './howCard.js';
import { roundNoMic, noMicText, loudFriendsText } from './micAuto.js';
import { screamBy, heardByLine, lurkerCards, lurkersMet, papers, notesCount, thief } from '../game/story.js';

// Everything the board shows, as one string: the same string = nothing to redraw.
function boardSignature(T, lv) {
  const { round, alert, scream, contract, board, loot, mic } = G;
  const R = round.result, V = G.verdict, onMic = round.phase === 'ready' && G.boardPage === 'mic', calib = G.calib;
  return JSON.stringify([
    round.phase, Math.ceil(round.clock), alert.level, T.sum, T.inVan, T.list.length, T.damaged, R && R.kind, R && R.sum,
    !!scream.best, scream.best && scream.best.t, scream.best && scream.best.heard, !!scream.playing, scream.modeName, G.boardPage, contract.id, G.difficulty, bestStars(contract.id),
    V && V.stars, V && V.newBest, mic.noMic, mic.state, mic.calibrated, !!G.micOffRound, !!G.micLoudRound, loudFriendsText(), mic.permission, board.hover, progress(contract, T, loot).text,
    calib && [calib.i, calib.phase, calib.left.toFixed(1)], G.calibNotes,
    onMic ? [Math.round(mic.env), Math.round(mic.overFloor), mic.noise, Math.round(mic.whisperDb), Math.round(mic.shoutDb), lv.label] : 0,
    wallet().cash, wallet().owned.length, JSON.stringify(wallet().stock || {}), G.shopPage, lockText(contract), incomeText(), mischiefText(), G.boardPage === 'map' ? mapsForBoard(G.level.id).map((m) => m.lock) : 0,
    G.storyPage || 0, lurkersMet().n, notesCount().n, thief(),   // W7: Домовики, «Папери»
    !!G.inVR, (nextOpen() || {}).n, !!G.isGuest, G.net && G.net.hostName, JSON.stringify(bestBits(contract.id)), lootRecord(contract.id),   // T5   // W19: the note on a phone / PC, «Далі: рівень N»
  ]);
}
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4();
function boardInView() {
  const { camera } = G;
  camera.updateMatrixWorld();
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_pv);
  return _frustum.intersectsObject(G.board.mesh);
}

// Campaign v2 (plan §3.5, §4.3): what the board draws for a level of the ladder (nothing for the classic game)
function levelBoard(c) {
  if (!isLevel(c)) return {};
  const items = G.loot.items, V = G.verdict, n = nextOpen();
  const meta = [];
  if (c.mods && c.mods.levelTime) meta.push(S.campaign2.card.time(fmtTime(Math.round(c.mods.levelTime * (CFG.campaign.levelTimeK[G.difficulty] || 1)))));
  if (lootRecord(c.id) > 0 && c.bonus !== 'none') meta.push(S.campaign2.card.record(money(lootRecord(c.id))));
  if (c.bonus === 'none') meta.push(S.campaign2.star.practice);
  return {
    stars3: { rows: starRows(c, items), got: bestBits(c.id), meta: meta.join(' · ') },
    checklist: G.round.phase === 'result' && V && V.bits ? starChecklist(c, items, V, (G.income && G.income.fresh) || []) : null,
    againLabel: againLabel(c, V), nextLabel: n ? nextLabel(n) : '',
    how: howCards(c),   // «Як це?»: the button on the note, the board's page 'how' (VR reads it there)
  };
}

export const board = {
  id: 'board',
  present(dt) {
    const { pointer, camera, summary, round, loot, mic, scream, alert, perf } = G;
    if (pointer.update(G.inVR, camera)) G.boardDirty = true;
    G.boardT -= dt;
    if (summary && summary.isOpen && (G.boardDirty || G.boardT <= 0)) summary.update(summaryState());
    if (G.boardDirty || G.boardT <= 0) {
      G.boardT = round.phase === 'ready' && G.boardPage === 'mic' ? 0.125 : 0.25; G.boardDirty = false;
      const T = loot.tally(), lv = LEVELS[mic.level];
      const sig = boardSignature(T, lv);
      if (sig === G.lastBoardSig || (!G.inVR && !boardInView())) return;
      G.lastBoardSig = sig;
      perf.boardDraws = (perf.boardDraws || 0) + 1;
      const contract = G.contract, difficulty = G.difficulty;
      G.board.draw({
        phase: round.phase, clock: round.clock, alertLevel: alert.level, tally: T, result: round.result,
        clip: scream.best, playing: !!scream.playing, recMode: scream.modeName,
        page: G.isGuest ? 'contract' : G.boardPage, guest: G.isGuest ? (G.net && G.net.hostName) || '?' : null, contract,   // T5: a guest sees the host's board contractIndex: CFG.contracts.indexOf(contract), contractCount: CFG.contracts.length,
        goalText: goalLabel(contract, loot.items), bonusText: bonusText(contract), best: bestStars(contract.id),
        diffName: CFG.difficulties[difficulty].name, difficulty, progress: progress(contract, T, loot), verdict: G.verdict,
        noMic: roundNoMic(), noMicText: noMicText(), loudFriends: loudFriendsText(), mic, calib: G.calib, calibNotes: G.calibNotes, levelColor: lv.color, levelLabel: lv.label, calSteps: 5,   // mic v2: noMic = the round without a microphone (also refused / switched off); «Звуки гри» on every device
        wallet: S.shop.wallet(money(wallet().cash)), lock: lockText(contract), income: incomeText(),
        shop: G.boardPage === 'shop' ? { rows: shopPageRows(), page: G.shopPage, pages: shopPages() } : null,
        maps: mapsForBoard(G.level.id),   // W6
        story: beforeNow(contract), storyAfter: afterNow(), mischief: mischiefText(), screamBy: screamBy(), heardBy: heardByLine(scream.best),   // W2b, W7; 22.11: «Цей крик почув …»
        lurkers: G.boardPage === 'lurkers' ? { cards: lurkerCards(), met: lurkersMet(), page: G.storyPage || 0, noMic: G.mic.noMic || G.mic.state !== 'on' } : null,   // W7
        papers: G.boardPage === 'papers' ? { rows: papers(), count: notesCount() } : null,
        note: campaignNote(contract), vr: !!G.inVR, next: nextOpen(),   // W19: the level's note, the next level
        ...levelBoard(contract),   // campaign v2: the star rows, the checklist, «Ще раз за ★★★», «Далі»
      });
    }
  },
};
