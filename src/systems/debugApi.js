// Test / debugging hook: window.__game. sim(seconds) runs the game logic with fixed 1/72 s steps
// (no rendering). The tests rely on these names.
import * as THREE from 'three';
import { VERSION } from '../version.js';
import { CFG } from '../config/index.js';
import { existingAudioContext } from '../audio/audio.js';
import { flashUniforms } from '../enemies/flashMask.js';
import { wallUniforms } from '../enemies/flashWalls.js';
import { stealthState, nearLamp } from '../game/stealth.js';
import { goalText, progress, evaluate } from '../game/contracts.js';
import { G } from './state.js';
import { flash } from './messages.js';
import { goHome, newRound, pressBoard, setContract, setDifficulty, caught } from './contract.js';
import { useDoor, nearestDoor } from './doors.js';
import { reportText } from './startScreen.js';
import { pause2D } from './desktop.js';
import { rotateBlocked, playGame } from './flatScreen.js';
import { pauseOpen, pauseResume } from './phone.js';
import { tutorialState, restartTutorial, skipTutorial } from './tutorial.js';
import { brightnessState, brightnessStep, toggleOutdoor } from './brightness.js';
import { netState, netSim, netOpen, netLeave, netFakeVersion } from './net.js';
import { STYLE_ON, lit, styleUniforms, styleZones } from '../style/materials.js';

export function exposeDebugApi(simulate) {
  const g = G;
  window.__game = {
    THREE, CFG, renderer: g.renderer, scene: g.scene, camera: g.camera, player: g.player, level: g.level, mic: g.mic, comfort: g.comfort, xrIn: g.xrIn, wrist: g.wrist, perf: g.perf, VERSION, flash, goHome, useDoor, nearestDoor,
    loot: g.loot, hands: g.hands, noise: g.noise, nav: g.nav, alert: g.alert, patrol: g.patrol, patrol2: g.patrol2, guards: g.guards, lurker: g.lurker, lurkers: g.lurkers, board: g.board, round: g.round, scream: g.scream, breath: g.breath, pointer: g.pointer, newRound, pressBoard, zone: g.zone, flashUniforms, flashWalls: wallUniforms,
    get speakT() { return g.speakT; }, get flashText() { return g.flashT > 0 ? g.flashText : '' ; }, get boardPage() { return g.boardPage; }, get guardLine() { return g.guardLine; }, get guardLineT() { return g.guardLineT; }, get drags() { return g.drags; }, stealthState, goalText, progress, evaluate, setContract, setDifficulty,
    get verdict() { return g.verdict; }, get contract() { return g.contract; }, get difficulty() { return g.difficulty; }, get calib() { return g.calib; }, get calibNotes() { return g.calibNotes; },
    get inVR() { return g.inVR; }, get playing() { return g.playingDesktop; }, set playing(v) { g.playingDesktop = v; },
    get devices() { return g.devices; },   // W2a
    get music() { return g.music; },   // the music (systems/music.js)
    get micOffRound() { return !!g.micOffRound; },   // mic v2: this round went (partly) without the microphone
    get micLoudRound() { return !!g.micLoudRound; },   // the street: ...because it was very noisy
    get MODE() { return g.MODE; }, frameStats: g.frameStats, reportText, touch: g.touch, pause2D, rotateBlocked, hud: g.hud, menu: g.menu, summary: g.summary, feedback: g.feedback, pauseOpen, pauseResume, get paused() { return g.paused; }, get audio() { return existingAudioContext(); }, playGame, siren: g.siren, start: g.start, quality: g.quality, gyro: g.gyro, points: g.points, get simT() { return g.simT; }, caught, get caughtT() { return g.caughtT; },
    tutorial: { state: tutorialState, restart: restartTutorial, skip: skipTutorial },
    get run() { return g.run; }, get runStats() { return g.runStats; }, keys: g.keys, get vrRun() { return g.vrRun; },   // running (systems/sprint.js)
    brightness: { state: brightnessState, step: brightnessStep, outdoor: toggleOutdoor },
    net: { state: netState, sim: netSim, open: netOpen, leave: netLeave, fakeVersion: netFakeVersion, get players() { return g.players; }, get isGuest() { return !!g.isGuest; } },   // W8a: friends
    style: { lampLit: (x, z, y = 0) => nearLamp(x, z, y, G.level), on: STYLE_ON, lit, uniforms: styleUniforms, zones: styleZones, get decor() { return g.decor; }, get sheet() { return g.sheet; } },   // W17: the style switch and the material factory
    sim(seconds, dt = 1 / 72) { for (let t = 0; t < seconds; t += dt) simulate(dt, null, performance.now()); },
  };
}
