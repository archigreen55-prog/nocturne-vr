// Start screen (2D, before Enter VR): microphone permission, calibration and a live level meter.
// Asking here matters: inside an immersive session the permission dialog may not be reachable.
import { LEVELS, adjustAllowed, barEdges } from '../audio/mic.js';
import { runCalibration, verifyMic } from '../audio/calibrate.js';
import { deniedHelp, promptHelp, HOLD_TEXT, IOS_SOUND } from '../audio/micHelp.js';
import { bindPress } from './press.js';
import { EMBEDDED, ownTabUrl } from '../platform/embed.js';
import { S, LANG } from '../i18n/index.js';
import { loadSamples } from '../audio/samples.js';

const $ = (id) => document.getElementById(id);

// phone: the "Звуки гри" step, the check after the wizard, the sound test (plan-phone-mode §2.3);
// dev: the device (for the permission instructions); playGame: plays the sample of game sounds
export function setupStartScreen({ mic, onPlay, onMicOn, onChange, phone = false, dev = null, playGame = null }) {
  const micBtn = $('micbtn'), calBtn = $('calbtn'), state = $('micstate'), step = $('calstep');
  const startBtn = $('start');
  let calibrating = false, meterT = 0;
  const ios = dev && (dev.device === 'iPhone' || dev.device === 'iPad');
  if (phone) $('michold').textContent = HOLD_TEXT;
  if (ios) { $('iosnote').textContent = IOS_SOUND; $('iosnote').hidden = false; }
  // in a frame of another page (itch.io): the way out to a tab of its own, in the menu's foot and by the microphone
  if (EMBEDDED) { for (const id of ['owntab', 'embedopen']) $(id).href = ownTabUrl(LANG); $('owntab').hidden = false; }

  function showState() {
    const s = mic.state;
    micBtn.disabled = s === 'on' || s === 'pending' || mic.noMic;
    calBtn.disabled = s !== 'on' || calibrating || mic.noMic;
    $('nomic').checked = mic.noMic;
    micBtn.textContent = s === 'on' ? S.start.micOn : S.start.allowMic;
    calBtn.textContent = mic.calibrated ? S.start.recalibrate() : S.start.calibrate();
    if (phone) $('verifybtn').disabled = s !== 'on' || calibrating || mic.noMic || !mic.calibrated;
    // permission help: refused -> where to allow it; not asked yet -> what the dialogs will be
    const refused = s === 'denied' || mic.permission === 'denied';
    const help = mic.noMic ? '' : refused ? deniedHelp(dev) : s !== 'on' && phone ? promptHelp(dev) : '';
    // in a frame (itch.io) a refusal is most often the frame's, not the player's: a tab of its own asks afresh
    // (not when there is no microphone at all, or another app holds it: a tab of its own would not help)
    const blocked = EMBEDDED && !mic.noMic && (refused || (s === 'none' && mic.error !== S.mic.err.notFound && mic.error !== S.mic.err.busy));
    $('michelp').textContent = blocked ? S.embed.blocked : help;
    $('michelp').style.color = refused || blocked ? '#ffb347' : '';
    $('embednote').hidden = !EMBEDDED || mic.noMic || s === 'on';
    $('embednote').firstElementChild.hidden = blocked;   // the long line only before a refusal: then michelp says it
    // things to redo: another microphone / headphones, a calibration from before the "game sounds" step
    const notes = [];
    if (s === 'on' && mic.deviceChanged) notes.push(S.start.note.deviceChanged);
    if (s === 'on' && mic.calibrated && !mic.bleedMeasured) notes.push(S.start.note.noGameStep);   // every device (mic v2 stage 1)
    if (phone && s === 'on' && mic.agc) notes.push(S.start.note.agc);
    if (s === 'on' && mic.problem) notes.push(mic.problem);
    $('micnote').textContent = notes.join(' ');
    if (mic.noMic) state.textContent = S.start.state.noMic;
    else if (s === 'on' || s === 'denied') state.textContent = S.micState.line(mic.status, mic.problem);   // one set of words (plan 2026-11-17)
    else if (s === 'none') state.textContent = S.start.state.none(mic.error);
    else if (s === 'pending') state.textContent = S.start.state.pending;
    else state.textContent = mic.calibrated ? S.micState.willStart : S.start.state.ask;   // Б1: a set-up microphone opens on «Грати»
    const z = (id, a, b, color) => { const e = $(id); e.style.left = a * 100 + '%'; e.style.width = (b - a) * 100 + '%'; e.style.background = color; };
    const { whisper: pw, shout: ps } = barEdges();   // fixed zones (plan 2026-12-01-mic-bar-fixed-zones)
    z('zq', 0, pw, '#1f3b2b'); z('zn', pw, ps, '#3f3a1c'); z('zs', ps, 1, '#4a1c1c');
    $('tw').style.left = pw * 100 + '%'; $('ts').style.left = ps * 100 + '%';
    $('shoutrow').style.display = s === 'on' && !mic.noMic ? 'block' : 'none';
    const shift = (v) => (v ? S.start.shift(v > 0 ? '+' : '−', Math.abs(v)) : '');
    // your own boundaries (what the ± on a preview move); the ones in effect follow the live floor (the testers' line)
    $('whisperdb').textContent = S.start.db(mic.whisperOwn.toFixed(0), shift(mic.cal.adjW || 0));
    $('shoutdb').textContent = S.start.db(mic.shoutOwn.toFixed(0), shift(mic.cal.adj || 0));
    const [wlo, whi] = mic.adjustRange('adjW'), [slo, shi] = mic.adjustRange('adj');
    $('wdn').disabled = (mic.cal.adjW || 0) <= wlo; $('wup').disabled = (mic.cal.adjW || 0) >= whi;
    $('sdn').disabled = (mic.cal.adj || 0) <= slo; $('sup').disabled = (mic.cal.adj || 0) >= shi;
    $('adjreset').disabled = !mic.cal.adj && !mic.cal.adjW;
  }
  // ± 1 dB; at a limit the button greys out and the note says why (the sane limit or the end of the range)
  const note = (t) => { $('adjnote').textContent = t; };
  const WHY = {
    adjW: { down: S.start.limit.whisperDown, up: S.start.limit.whisperUp, ui: [-10, 10] },
    adj: { down: S.start.limit.shoutDown, up: '', ui: [-12, 18] },
  };
  for (const [id, key, d] of [['wdn', 'adjW', -1], ['wup', 'adjW', 1], ['sdn', 'adj', -1], ['sup', 'adj', 1]]) {
    $(id).addEventListener('click', () => {
      mic.setAdjust(key, (mic.cal[key] || 0) + d);
      const v = mic.cal[key] || 0, [lo, hi] = mic.adjustRange(key), w = WHY[key];
      if (d < 0 && v <= lo) note(lo > w.ui[0] ? w.down : S.start.limit.minShift);
      else if (d > 0 && v >= hi) note(hi < w.ui[1] && w.up ? w.up : S.start.limit.maxShift);
      else note('');
      showState(); if (onChange) onChange();
    });
  }
  if (mic.clampedOnLoad) note(S.start.limit.clamped);
  // Р-Ш3 (owner 12–13.11): no sensitivity knob for the players — the ± rows only on a preview (like «Відкрити все»)
  const tools = adjustAllowed();
  for (const id of ['wdn', 'wup', 'sdn', 'sup']) { $(id).hidden = !tools; const h = $(id).parentElement.querySelector('.muted'); if (h) h.hidden = !tools; }
  $('adjreset').parentElement.hidden = !tools;
  $('adjreset').addEventListener('click', () => { mic.resetAdjust(); note(S.start.limit.reset); showState(); if (onChange) onChange(); });
  $('nomic').addEventListener('change', () => { mic.setNoMic($('nomic').checked); showState(); if (onChange) onChange(); });

  // the microphone is on (this button, or Б1's automatic start: systems/micAuto.js): the scream recorder
  async function micReady() {
    if (mic.state !== 'on' || !onMicOn) return;
    const rec = $('recstate');
    rec.textContent = S.start.rec.checking;
    const mode = await onMicOn();
    rec.textContent = mode === 'none'
      ? S.start.rec.none
      : S.start.rec.works({ worklet: 'AudioWorklet', script: 'ScriptProcessor', recorder: 'MediaRecorder' }[mode] || mode);
    rec.style.color = mode === 'none' ? '#ffb347' : '#7fd0ff';   // W17: the microphone is the whisper's colour
  }
  bindPress(micBtn, async () => {
    showState();
    await mic.enable();
    showState();
    if (mic.state === 'on' && !mic.calibrated) step.textContent = S.start.pressCalibrate;
    await micReady();
  });

  bindPress(calBtn, async () => {
    if (calibrating || mic.state !== 'on') return;
    calibrating = true; showState();
    $('verifyres').textContent = '';
    const res = await runCalibration(mic, ({ i, step: st, phase, left, total }) => {
      step.textContent = phase === 'prep'
        ? S.start.cal.prep(i + 1, total, st.title, left.toFixed(1))
        : S.start.cal.rec(i + 1, total, st.title.toUpperCase(), st.say, left.toFixed(1));
    }, { phone, game: true, playGame });   // «Звуки гри» on every device (mic v2 stage 1)
    calibrating = false;
    if (res.ok) { mic.setCalibration(res.cal); step.textContent = S.calib.done + res.notes.join(' ') + (phone ? S.start.cal.nextPhone : S.start.cal.nextPc); }
    else step.textContent = res.notes.join(' ');
    showState();
    if (onChange) onChange();
  });

  // phone: the check after the wizard (three phrases, the game says what it heard) and a sound test
  if (phone) {
    bindPress($('verifybtn'), async () => {
      if (calibrating || mic.state !== 'on') return;
      calibrating = true; showState();
      const LBL = { quiet: S.mic.level.quiet, normal: S.mic.level.normal, shout: S.mic.level.shout };
      const res = await verifyMic(mic, ({ i, check, phase, left, total, level }) => {
        step.textContent = phase === 'prep' ? S.start.verify.prep(i + 1, total, check.title, left.toFixed(1))
          : S.start.verify.rec(i + 1, total, check.say, left.toFixed(1), LBL[level]);
      });
      calibrating = false;
      step.textContent = '';
      const line = (r) => S.start.verify.line({ quiet: S.start.verify.quiet, normal: S.start.verify.normal, shout: S.start.verify.shout }[r.id], r.skipped, LBL[r.got], r.ok);
      $('verifyres').textContent = `${res.results.map(line).join(' · ')}. ${res.notes.join(' ')}`;
      $('verifyres').style.color = res.results.every((r) => r.ok) ? '#7fd0ff' : '#ffb347';
      showState();
    });
    bindPress($('soundtest'), () => { if (playGame) playGame(); });
  }
  mic.onChange = () => { showState(); if (onChange) onChange(); };

  const play = () => { if (!startBtn.disabled) onPlay(); };
  startBtn.addEventListener('click', play);
  // loaded once the recorded sounds are in too (audio/samples.js: no round starts without its sounds); until then the
  // button keeps «Заводимо фургон…". systems/playPage.js may still disable it: a closed level
  const sounds = loadSamples().then((st) => {
    startBtn.disabled = false; startBtn.dataset.ready = '1';
    startBtn.textContent = S.start.playPc;
    return st;
  });
  showState();

  let lastStatus = mic.status;
  return {
    play,
    sounds,   // resolves with audio/samples.js sampleState once the sounds are in (or failed)
    refresh: showState,
    micReady,
    // live meter while the start screen is visible (~15 Hz)
    tick(dt) {
      meterT -= dt;
      if (meterT > 0 || $('overlay').style.display === 'none') return;
      meterT = 1 / 15;
      // the street: «шумно» / «дуже шумно» come and go with the place — the menu's microphone line follows
      if (mic.status !== lastStatus) { lastStatus = mic.status; if (mic.onChange) mic.onChange(); }
      // «Для тестерів» on a preview: the live floor, the boundaries, the syllables' pulse, the noise state
      const tl = $('micnoise');
      if (tl) {
        tl.hidden = !tools || mic.state !== 'on';
        if (!tl.hidden) tl.textContent = S.micNoise.testers(mic.floorDb.toFixed(0), mic.whisperDb.toFixed(0), mic.shoutDb.toFixed(0), mic.pulse, S.micNoise.noiseWord[mic.noise]);
      }
      const lv = LEVELS[mic.level];
      const on = mic.state === 'on';
      $('fill').style.width = on ? mic.barPos(mic.env) * 100 + '%' : '0';
      $('fill').style.background = lv.color;
      $('level').textContent = on ? S.start.level(lv.label, mic.env.toFixed(0)) : '';
      $('level').style.color = lv.color;
      // Б1: the main menu's microphone line — a dot that lights up with your voice (only while it really hears)
      const dot = $('mmmicdot');
      if (dot) { dot.hidden = !(on && !mic.noMic); dot.style.opacity = on ? (0.25 + 0.75 * mic.barPos(mic.env)).toFixed(2) : '0'; dot.style.background = lv.color; }
    },
  };
}
