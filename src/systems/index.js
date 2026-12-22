// The registry: every system of the game, one line each. A new system = a new file in src/systems/
// and one line here.
//
// The order matters twice:
//   init      runs top to bottom when the page loads (a system may use what the systems above built)
//   phases    every frame of game logic runs the phases in this order, and inside a phase the systems
//             in the order of this list:
//               pre      the head pose, the microphone's audio
//               input    the controls of this frame
//               act      the player acts (breath, walking, hands, doors, the drop-off ring)
//               world    the world answers (doors, noise, the guard, the round clock)
//               result   the end of the round
//               present  what the world shows (noise ripples, the board)
//             then, after the frame is drawn:
//               frame    HUD / wrist panel, messages, the start screen
// A system is { id, init(), pre(dt, now, xrFrame), input(...), act(...), world(...), result(...),
// present(...), frame(dt, now) }, every part optional; the shared state is G (src/systems/state.js).
import { render } from './render.js';
import { messages } from './messages.js';
import { contract } from './contract.js';
import { world } from './world.js';
import { rig } from './rig.js';
import { doors } from './doors.js';
import { vr } from './vr.js';
import { flatScreen } from './flatScreen.js';
import { phone } from './phone.js';
import { desktop } from './desktop.js';
import { stats } from './stats.js';
import { controls } from './controls.js';
import { sprint } from './sprint.js';
import { player } from './player.js';
import { tutorial } from './tutorial.js';
import { economy } from './economy.js';
import { heist } from './heist.js';
import { board } from './board.js';
import { panel } from './panel.js';
import { startScreen } from './startScreen.js';
import { flashlight } from './flashlight.js';
import { progressCode } from './progressCode.js';
import { distract } from './distract.js';
import { trapsSystem } from './traps.js';
import { mapView } from './mapView.js';
import { guards } from './guards.js';
import { brightness } from './brightness.js';
import { net } from './net.js';
import { style } from './style.js';
import { language } from './language.js';
import { story } from './story.js';
import { menu } from './menu.js';
import { campaign } from './campaign.js';
import { humanGuard } from './humanGuard.js';
import { backWindow } from './backWindow.js';
import { micAuto } from './micAuto.js';
import { puddles } from './puddles.js';
import { goBanner } from './goBanner.js';
import { startLine } from './startLine.js';
import { placeSound } from './placeSound.js';
import { yardGuide } from './yardGuide.js';
import { levelStars } from './levelStars.js';
import { howCard } from './howCard.js';
import { levelHints } from './levelHints.js';
import { travel } from './travel.js';
import { voices } from './voices.js';
import { DEMO } from '../demo.js';

const ALL = [
  render,        // renderer, scene, lights, quality (phone), resize
  messages,      // flash() / fx()
  contract,      // contract, difficulty, round control; act: caught; result: the result board
  world,         // the house, player, loot, guard, lurker, board, mic, round; pre: mic
  rig,           // controllers, wrist, hands, pointer, comfort, keyboard
  doors,         // doors; world: drags and creaks
  vr,            // the VR session; pre: head pose
  flatScreen,    // phone touch controls and HUD, portrait
  phone,         // phone pause, menu, settings, summary, feedback
  desktop,       // laptop mouse, back to the start screen
  stats,         // FPS, GPU / CPU time, battery
  controls,      // input: keyboard, touch, VR controllers
  sprint,        // input: running (stamina, doors, crystal, breath); world: running steps, breathing
  player,        // act: breath, walking, hands, doors, the drop-off ring
  backWindow,    // the dacha's back window: input: no walking while climbing; act: climbing through (after the player's step)
  net,           // W8a: friends — pre: what arrived; act / world (host): friends' hands, ring, voices; present: what goes out
  tutorial,      // act: the first-run tutorial (phone, PC)
  economy,       // the wallet and the shop; world: a closed contract is not played; result: the round's money
  trapsSystem,   // W2b: traps from the van (placing, springing, the alarm clock), mischief points and combos
  distract,      // W2a: throwing (phone, PC: aim, arc), the devices (radio, phone, breaker), a can on the guard's head
  campaign,      // W19: what this level has (cans, devices), the board's note and its buttons
  levelStars,    // campaign v2: present: «★★ втрачено: тривога» the moment a star of the level is lost
  howCard,       // campaign v2: the cards «Як це?» — once per mechanic at the van; again from the card, the pause, the board
  levelHints,    // campaign v2: world: a puzzle level's hints in steps (Зоя's whisper, then the chalk) when the player does not get on
  travel,        // campaign v2: frame: a change of house — «Їдемо в …», then «Поїхали ▶» (no splash)
  startLine,     // world: the chalk start line (the dacha's gate, the mansion's ring round the van) before the clock starts
  puddles,       // the dacha's puddles: a step in one splashes (noise + sound, after the player's step, before the guard hears)
  heist,         // world: noise, voice, guard, lurker, alarm, round clock; present: ripples
  board,         // present: the board
  panel,         // frame: wrist panel / HUD
  goBanner,      // frame: the big «ПІШЛИ!» and its sound when the clock starts (phone, PC; the sound in VR too)
  startScreen,   // the start screen, report, PWA
  flashlight,    // the flashlight's room mask (after everything is in the scene)
  style,         // W17: the style — sky and fog, lamps' circles, shadows, water; frame: its uniforms (before brightness)
  language,      // the settings' language row (a choice reloads the page)
  progressCode,  // start screen: progress as a code, «Навчання ще раз»
  mapView,       // W6: the player's floor decides which rooms are drawn; the point lights follow the nearest lamps
  story,         // W7: the customer's and the crew's lines, notes, Домовики, Шепотун, the wardrobe's box
  menu,          // W17 S3: the main menu and its pages, ?page= links, the first-run microphone card
  guards,        // W6: the second guard (its step of the frame, its lamp's mask) and the radio chatter between the two
  voices,        // PR 2: the voiced lines — the guards' calm lines and the lines that waited, Zoya's hints (after the guards)
  brightness,    // display brightness and «Надворі» (phone, PC): the picture only
  humanGuard,    // W15: «За сторожа» — the guard's pose and view, the bench, who won (after net and guards)
  micAuto,       // mic v2 stage 1 (Б1): the microphone back by itself (a tap), whether the round went without it
  placeSound,    // the dacha's ambience (headphones / no microphone only)
  yardGuide,     // level 0: chalk arrows, the beacon over the gate, the gate's hint
];

// ?demo=voice («Голос рухає»): the demo picks which of these it needs and adds its own (systems/voiceDemo.js, loaded only there)
export const SYSTEMS = DEMO === 'voice' ? (await import('./voiceDemo.js')).demoSystems(ALL) : ALL;

export const PHASES = ['pre', 'input', 'act', 'world', 'result', 'present'];
