// All gameplay numbers in one place, one file per topic. Starting values, to be tuned after device
// tests: change a number in src/config/<topic>.js, run tools/bump-version.mjs, push.
// Units: metres, seconds, m/s; radii are how far a noise carries in the open (walls halve it).
// CFG is the one object the game reads (game/difficulty.js writes the difficulty's numbers into it);
// a new topic = a new file here + its keys below.
import { round, dropZone } from './round.js';
import { player, breath } from './player.js';
import { mic, scream } from './mic.js';
import { doors } from './doors.js';
import { loot, items } from './items.js';
import { hearing, ripple } from './noise.js';
import { patrol, stealth, alert, lurker, guard } from './guard.js';
import { difficulties } from './difficulty.js';
import { contracts } from './contracts.js';
import { maps } from './maps.js';
import { mansion } from './mansion.js';
import { sprint } from './sprint.js';
import { shop } from './shop.js';
import { throwing } from './throw.js';
import { devices } from './devices.js';
import { traps } from './traps.js';
import { net } from './net.js';
import { coop } from './coop.js';
import { style } from './style.js';
import { story } from './story.js';
import { campaign } from './campaign.js';
import { humanGuard } from './humanGuard.js';
import { backWindow } from './backWindow.js';
import { puddle, gate, placeSound } from './placeSound.js';
import { hud } from './hud.js';
import { start } from './start.js';
import { reach } from './reach.js';
import { crewTools } from './crewTools.js';
import { barks } from './voice.js';
import { voiceDemo } from './voiceDemo.js';

export const CFG = {
  round, dropZone, player, mic, breath, doors, loot, items, patrol, hearing, stealth, alert, lurker, scream, ripple, guard,
  difficulties, contracts, sprint, shop,
  maps, mansion,
  throw: throwing, devices, traps,
  net, humanGuard,
  coop,   // the co-op campaign: the goal by the number of thieves
  style,
  story,   // W7
  campaign,   // W19
  backWindow,   // the dacha's back window
  puddle, gate, placeSound,   // the dacha's yard: a puddle's splash, the gate, the place's sounds
  hud,   // the phone HUD's guards panel
  start,   // the round's start: the banner, the sound, the chalk line
  reach,   // taking / pressing / opening only with no wall between (plan 2026-11-19)
  crewTools,   // the menu's guide to the helpers («Засоби бригади»)
  voiceDemo,   // ?demo=voice: the voice moves a heavy thing
  barks,   // the voiced lines: pauses, priorities (plan 2026-12-12 §В.3)
};
