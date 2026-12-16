// The contract and the difficulty, round control (new round, the board's buttons, caught, back to
// the van), the microphone from the board (VR). Act: the 1 s of black after being caught.
// Result: the result board, the summary screen (phone), the scream replay.
import { CFG } from '../config/index.js';
import { loadSetting, saveSetting } from '../settings.js';
import { applyDifficulty, DIFFS } from '../game/difficulty.js';
import { contractById } from '../game/contracts.js';
import { runCalibration } from '../audio/calibrate.js';
import { G } from './state.js';
import { flash, fx } from './messages.js';
import { playGame } from './flatScreen.js';
import { syncStartScreen } from './startScreen.js';
import { switchMap, applyMapConfig } from '../world/maps.js';
import { summaryState } from './phone.js';
import { shopPress } from './economy.js';
import { newRoundTraps, reloadVan } from './traps.js';
import { applyLevel, campaignPress } from './campaign.js';
import { CLASSIC, currentLevel } from '../game/campaign.js';
import { whyClosed } from './levels.js';
import { S } from '../i18n/index.js';
import { howCards, markSeen } from './howCard.js';
import { ensureMic } from './micAuto.js';

// fromHost: a guest starts a new round only when the host does (systems/net.js)
export function newRound(fromHost = false) {
  if (G.isGuest && !fromHost) { flash(S.net.hostDecides, 2, '#93a1b8'); return; }
  const { drags, summary, board, loot, hands, level, patrol, lurker, round, scream, breath, noise, siren, player, comfort } = G;
  for (const h of ['left', 'right']) { if (drags[h]) { drags[h].door.release(); drags[h] = null; } }
  applyDifficulty(G.difficulty, G.contract);
  G.verdict = null; G.boardPage = 'contract';
  if (summary) { summary.hide(); board.mesh.visible = true; }
  loot.reset(); hands.reset(); level.reset(); for (const g of G.guards || [patrol]) g.reset(); for (const l of G.lurkers || [lurker]) l.reset(); G.alert.reset();
  round.reset(); scream.clear(); breath.reset(); noise.clear(); siren.set(false);
  newRoundTraps();   // W2b: the van loaded from the stock again, the points from zero
  applyLevel();      // W19: the cans, the devices of this level
  G.caughtT = -1; G.resultT = -1;
  G.micOffRound = false;   // mic v2: a new round, heard from its start (systems/micAuto.js)
  G.micLoudRound = false; G.micLoudT = 0; G.micLoudWarned = false;   // the street: «дуже шумно» counts per round (systems/micAuto.js)
  board.placeAtStand();
  player.virtualCrouch = false;
  const SPAWN = level.spawn;
  player.teleport(SPAWN.x, SPAWN.z, SPAWN.yaw);
  comfort.fadeIn(0.5);
  G.boardDirty = true;
  flash(CLASSIC || !G.contract || G.contract.level === undefined ? S.messages.newRound : S.campaign2.againFlash, 4);   // campaign v2: no «Новий раунд» (the owner's test)
  if (G.netEvent) G.netEvent('newround', {});
}
// Contract / difficulty can change only before the clock starts (at the van, or on the start screen).
export function setContract(id) {
  if (G.round.phase !== 'ready') return;
  if (G.isGuest) { flash(S.net.hostDecides, 2, '#93a1b8'); return; }
  G.contract = contractById(id); G.contractId = G.contract.id; saveSetting('contract', G.contractId);
  applyDifficulty(G.difficulty, G.contract); for (const g of G.guards || [G.patrol]) g.reset(); for (const l of G.lurkers || [G.lurker]) l.reset(); G.round.reset();
  reloadVan();   // W2b: another contract / difficulty: another number of traps
  applyLevel();  // W19
  syncStartScreen(); G.boardDirty = true;
  if (G.netSetup) G.netSetup();   // T4a: the guests see the host's mission at once
}
export function setDifficulty(id) {
  if (G.round.phase !== 'ready') return;
  if (G.isGuest) { flash(S.net.hostDecides, 2, '#93a1b8'); return; }
  G.difficulty = id; saveSetting('difficulty', id);
  applyDifficulty(G.difficulty, G.contract); for (const g of G.guards || [G.patrol]) g.reset(); for (const l of G.lurkers || [G.lurker]) l.reset(); G.round.reset();
  reloadVan();   // W2b: another contract / difficulty: another number of traps
  applyLevel();  // the level's own rules live in the new CFG.run too (the dacha's gate watch was lost here)
  syncStartScreen(); G.boardDirty = true;
  if (G.netSetup) G.netSetup();
}
async function calibrateInVR() {
  const { mic, touch } = G;
  if (G.calib || mic.state !== 'on') return;
  G.calib = { i: 0, step: { title: '', say: '' }, phase: 'prep', left: 1.5, total: 5 };
  const res = await runCalibration(mic, (st) => { G.calib = st; G.boardDirty = true; }, { phone: !!touch, game: true, playGame });   // «Звуки гри» in VR too: the headset's speakers sit by its microphone
  G.calib = null;
  if (res.ok) mic.setCalibration(res.cal);
  G.calibNotes = (res.ok ? S.calib.done : '') + res.notes.join(' ');
  G.start.refresh(); G.boardDirty = true;
}
async function micOnInVR() {
  const { mic, touch } = G;
  await mic.enable();
  if (mic.state === 'on') { G.scream.start(); G.calibNotes = S.board.micOn(!!touch); }
  else G.calibNotes = touch ? S.board.micFailPhone(mic.error || mic.state) : S.board.micFailVr(mic.error || mic.state);
  G.start.refresh(); G.boardDirty = true;
}
export function pressBoard(id) {
  const { round, mic, scream } = G;
  const all = CFG.contracts, i = all.indexOf(G.contract);
  if (id !== 'nomic' && id !== 'micon') ensureMic({ ask: true });   // Б1: in VR the board is the menu — a set-up microphone comes back with a press
  if (G.isGuest && !CFG.net.guestBoard.includes(id)) { G.boardDirty = true; return; }   // T5: the host's board — silently (no «Вирішує хост» every second)
  if (G.role === 'guard' && id === 'leave') { flash(S.net.hostDecides, 2, '#93a1b8'); G.boardDirty = true; return; }   // the host's round (W15: the guard player cannot end it)
  if (id === 'leave' && (round.phase === 'heist' || round.phase === 'ready')) round.finish('left');
  else if (id === 'play') scream.play();
  else if (id === 'again') newRound();
  else if (id === 'cprev' || id === 'cnext') {   // T1: ◀ ▶ step over the closed levels
    const d = id === 'cprev' ? -1 : 1;
    for (let k = 1; k < all.length; k++) { const c = all[(i + d * k + all.length * k) % all.length]; if (!whyClosed(c)) { setContract(c.id); break; } }
  }
  else if (id === 'diff') setDifficulty(DIFFS[(DIFFS.indexOf(G.difficulty) + 1) % DIFFS.length]);
  else if (id === 'micpage') { G.boardPage = 'mic'; G.calibNotes = ''; }
  else if (id === 'mappage') G.boardPage = 'map';
  else if (id === 'lurkers') { G.boardPage = 'lurkers'; G.storyPage = 0; }   // W7: Домовики
  else if (id === 'papers') G.boardPage = 'papers';   // W7: «Папери»
  else if (id === 'how') G.boardPage = 'how';   // campaign v2: the level's card «Як це?»
  else if (id === 'howok') { for (const c of howCards(G.contract)) markSeen(c.id); G.boardPage = 'contract'; }
  else if (id === 'lprev') G.storyPage = Math.max(0, (G.storyPage || 0) - 1);
  else if (id === 'lnext') G.storyPage = Math.min(Math.ceil(CFG.story.lurkers.length / 3) - 1, (G.storyPage || 0) + 1);
  else if (id.startsWith('map:')) { if (round.phase === 'ready') switchMap(id.slice(4)); }
  else if (id === 'back') G.boardPage = 'contract';
  else if (campaignPress(id, { newRound, setContract })) { /* W19: «Поїхали», «Карта…», «Далі: рівень N» (systems/campaign.js) */ }
  else if (shopPress(id)) { /* the shop (systems/economy.js) */ }
  else if (id === 'cal') calibrateInVR();
  else if (id === 'micon') micOnInVR();
  else if (id === 'nomic') { mic.setNoMic(!mic.noMic); G.start.refresh(); }
  else if (id === 'wdn') mic.adjustWhisper(-2);   // (Р-Ш3: the board shows these only on a preview; mic.adjustRange is [0, 0] elsewhere)
  else if (id === 'wup') mic.adjustWhisper(2);
  else if (id === 'sdn') mic.adjustShout(-2);
  else if (id === 'sup') mic.adjustShout(2);
  if (['wdn', 'wup', 'sdn', 'sup'].includes(id)) G.start.refresh();
  G.boardDirty = true;
}
// who: the player a guard caught (G.players); offline always this device's own player
export function caught(who = G.player) {
  const { drags } = G;
  if (G.humanGuard && G.onBench && G.isHost) { G.onBench(who); return; }   // W15: a friend plays the guard — the van for a while (systems/humanGuard.js)
  if (who && who !== G.player) { G.caughtT = 0; if (G.netCaught) G.netCaught(who); return; }   // a friend: its own screen goes black (systems/net.js)
  G.caughtT = 0;
  G.comfort.blackout();
  G.xrIn.pulse('both', 1, 400);
  flash(S.result.caught, 3, '#ff5c5c');
  fx('caught');
  for (const h of ['left', 'right']) { if (drags[h]) { drags[h].door.release(); drags[h] = null; } }
}
export function goHome() {
  const SPAWN = G.level.spawn;
  G.player.teleport(SPAWN.x, SPAWN.z, SPAWN.yaw);
  G.comfort.fadeIn(0.4);
  flash(S.messages.atVan);
}

export const contract = {
  id: 'contract',
  // applied before the guard is built
  init() {
    applyMapConfig();   // W6: the map's contracts and timers
    // W19: a new player starts at the rehearsal (level 0), a returning one where the ladder stands
    G.contractId = loadSetting('contract', CLASSIC ? 'first' : currentLevel().id); G.difficulty = loadSetting('difficulty', 'medium');
    if (!DIFFS.includes(G.difficulty)) G.difficulty = 'medium';
    G.contract = contractById(G.contractId);
    // T1: a remembered level that is closed (or of another map, or gone) is not where a player starts: the
    // campaign's current level when it is on this map, else this map's first open one
    if (G.contract.id !== G.contractId || whyClosed(G.contract)) {
      const cur = !CLASSIC && currentLevel(), here = cur && CFG.contracts.find((c) => c.id === cur.id);
      G.contract = here && !whyClosed(here) ? here : CFG.contracts.find((c) => !whyClosed(c)) || G.contract;
      G.contractId = G.contract.id;
    }
    applyDifficulty(G.difficulty, G.contract);
    G.verdict = null;
  },
  // caught: 1 s of black, then the result at the van
  act(dt) {
    if (G.caughtT >= 0) {
      G.caughtT += dt;
      if (G.caughtT > 1 && G.round.phase !== 'result' && !G.isGuest) {   // a guest: the host ends the round
        G.round.finish('caught');   // onPhase: back to the van, board in front
        G.caughtT = -1;
      }
    }
  },
  result(dt) {
    const { round, board, player, summary, scream } = G;
    if (round.phase === 'result' && G.resultT >= 0) {
      G.resultT += dt;
      if (!board.floating && G.resultT > 0.2) { board.placeInFront(player.head, player.yaw); G.boardDirty = true; }
      if (summary && G.playingDesktop && !summary.isOpen && G.resultT > 0.4 && G.verdict) { summary.show(summaryState()); board.mesh.visible = false; }   // phone: the result is a screen of its own
      if (G.resultT > 0.6 && !scream.pending && !scream.busy && scream.best && !scream.best.echo && !scream.cleaning) scream.process().then(() => { G.boardDirty = true; });   // the round is over: the kept clip without the game in it (scream.js)
      if (!G.autoPlayed && G.resultT > 1.2 && !scream.pending && !scream.busy && !scream.cleaning) {
        G.autoPlayed = true;
        if (scream.best && scream.play()) G.boardDirty = true;
      }
    }
  },
};
