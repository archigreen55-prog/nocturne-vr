// The voiced lines (plan 2026-12-12-real-sounds-v2-voice, PR 2): the guards' barks and Zoya's hints.
//
// A guard speaks where its state changes (enemies/patrol.js calls env.bark(state, cause): it heard something, it goes to
// look, the alarm, the chase, it gives up; systems/heist.js and guards.js: it caught you); its calm lines come from here,
// while it goes about its business near a player. Which line, and whether now at all: src/audio/barks.js (the table
// «state × cause», the pauses, the priorities). The line is played through the guard's own Voice3D (from its place, muffled
// behind a wall) and shown as its subtitle («Петрович: …», at least CFG.barks.minShow s); with friends the host picks it
// and sends its key with the `say` event (systems/net.js), and each player hears it in the voice's language of their own
// device («Мова голосу», audio/voiceLang.js) with the subtitle in their game's language.
//
// A guard with no pack (voiceList.js: Valera and Zhora until their files come) says nothing here: patrol.js keeps the
// old «Гм?» / «Гей!» for him. A friend playing the guard (W15) is never voiced by the game.
//
// Zoya's hints «in the earpiece» (not from a place, band-passed like a radio), each once a round, on this device only:
//   start      the guard puts the kettle on (enemies/brain.js, env.event('kettle'))
//   listening  a guard stops to listen within CFG.barks.listenNear m of you
//   tooLoud    a guard heard your voice (not a whisper) (systems/world.js)
//   calm       a guard gives up after «listening» or «tooLoud» this round
// Their subtitle is the crew line (G.crewLine), like her written hints.
import { G } from './state.js';
import { CFG } from '../config/index.js';
import { S } from '../i18n/index.js';
import { Barks, causeOf, hasPack } from '../audio/barks.js';
import { VOICES, voiceFile } from '../audio/voiceList.js';
import { voiceLang, voiceChoice, setVoiceChoice, VOICE_CHOICES } from '../audio/voiceLang.js';
import { voiceBuffer, loadSamples } from '../audio/samples.js';
import { playVoiceLine } from '../audio/audio.js';
import { SMALL, smallFile } from '../audio/voiceList.js';

const local = { barks: null, phase: null, playing: null, hints: new Set(), pendingHint: null, calmT: new Map(), hintT: -1e9, smallT: new Map(), smallQ: null, chaseT: new Map() };
const whoOf = (env) => (env && env.guard && env.guard.id) || 'petrovych';
const now = () => G.simT || 0;
const textOf = (who, state, i) => (S.voice[who] && S.voice[who][state] && S.voice[who][state][i]) || '';
const lenOf = (who, state) => (i) => { const b = voiceBuffer(voiceFile(voiceLang(), who, state, i)); return b ? b.duration : 1.5; };
export const parseKey = (key) => { const m = /^(\w+)\.(\w+)\.(\d+)$/.exec(key || ''); return m ? { who: m[1], state: m[2], i: +m[3] } : null; };

// does this guard speak with a voice (then no «Гм?» / «Гей!»)
export const voiced = (env) => !!env && !(env.self && env.self.manual) && hasPack(whoOf(env));

function play(voice, who, state, i, cut) {
  if (cut && local.playing) local.playing.stop(CFG.barks.fade);
  const h = playVoiceLine(voice, voiceFile(voiceLang(), who, state, i), VOICES[who].gain, VOICES[who].radio ? CFG.barks.radio : null);
  local.playing = h;
  return h;
}

// A guard's line: env (its guardEnv), the state of the table, the cause (a noise kind or a cause), opts.line: that line
// only. Returns 'said' (it speaks now), 'voiced' (a voiced guard that says nothing now: too soon, or it waits for the
// line playing) or false (no voice pack: the caller plays its grunt).
export function bark(env, state, cause = '', opts = {}) {
  if (!voiced(env)) return false;
  if (G.isGuest) return 'voiced';   // the host decides; its `say` brings the line here
  const who = whoOf(env), B = local.barks;
  if (!B) return 'voiced';
  const r = B.request(who, state, causeOf(cause), now(), lenOf(who, state), { ...opts, env });
  if (!r || r === 'wait') return 'voiced';   // a line that waits is said from world() when its turn comes
  speak(env, who, state, r.i, r.cut);
  if (state === 'chase') local.chaseT.set(who, now());
  if (state === 'searching' && causeOf(cause) === 'missing') later(env, 'tsk');   // Valera: «тц-тц» after «Бракує речі…»
  return 'said';
}
function speak(env, who, state, i, cut) {
  const h = play(env.self && env.self.voice, who, state, i, cut);
  env.say(textOf(who, state, i), false, `${who}.${state}.${i}`, h ? h.dur : 0);
}
// A guard's small sound (voiceList.js SMALL: «Гм?», a yawn, «Ай!», muttering, «Фух», «Кхм», «тц-тц»): no subtitle, from
// his place like his lines, never over a line (it is dropped then), each role at most once in CFG.barks.smallGap[role] s
// per guard. Returns true if it plays. Every device decides its own (they are not sent to friends: the host's
// gsnd 'yawn' / 'murmur' / … already reach them, see systems/world.js env.sound).
export function small(env, role) {
  const who = whoOf(env), s = SMALL[who];
  if (!s || !s.roles[role] || !env || !env.self || env.self.manual) return false;
  const B = local.barks, t = now(), k = `${who}:${role}`;
  if (B && !B.free(t) && role !== 'ouch') return false;   // «Ай!» comes whatever is being said: the can hit now
  if (t < (local.smallT.get(k) ?? -1e9) + ((CFG.barks.smallGap || {})[role] || 0)) return false;
  const h = playVoiceLine(env.self.voice, smallFile(who, role), s.gain);
  if (!h) return false;
  local.smallT.set(k, t);
  return true;
}
// a line the host chose (systems/net.js `say` with a key): play it here, in this device's voice language
export function playKey(env, key) {
  const k = parseKey(key);
  if (!k || !VOICES[k.who]) return 0;
  const h = play(env && env.self && env.self.voice, k.who, k.state, k.i, true);
  return h ? h.dur : 0;
}
export const keyText = (key) => { const k = parseKey(key); return k ? textOf(k.who, k.state, k.i) : ''; };

// one of Zoya's hints (each once a round)
export function hint(situation) {
  if (local.hints.has(situation) || !hasPack('zoya', situation) || !local.barks) return;
  local.pendingHint = { situation, until: now() + 3 };
}
function tryHint() {
  const p = local.pendingHint;
  if (!p) return;
  if (now() > p.until || local.hints.has(p.situation)) { local.pendingHint = null; return; }
  if (!local.barks.free(now())) return;   // another line is playing or just ended: tried again next frame
  const r = local.barks.request('zoya', p.situation, '', now(), lenOf('zoya', p.situation), { as: 'hint' });
  if (!r || r === 'wait') return;
  local.pendingHint = null; local.hints.add(p.situation); local.hintT = now();
  const h = play(null, 'zoya', p.situation, r.i, r.cut);
  G.crewLine = { name: S.crew.names.zoya, line: textOf('zoya', p.situation, r.i) };
  G.crewLineT = Math.max(CFG.story.crew.show, (h ? h.dur : 0) + 0.5); G.wristTimer = 0;
}
// a guard's event that a hint follows (brain.js: 'kettle'; patrol.js: 'givesUp')
export function guardEvent(env, kind) {
  if (kind === 'kettle') hint('start');
  if (kind === 'givesUp' && (local.hints.has('listening') || local.hints.has('tooLoud'))) hint('calm');
  if (kind === 'givesUp' && now() - (local.chaseT.get(whoOf(env)) ?? -1e9) < 60) later(env, 'phew');   // a chase he gave up on
}

// a small sound once the line playing has ended (or dropped if one is still going after 4 s)
function later(env, role) { local.smallQ = { env, role, until: now() + 4 }; }
function trySmallQ() {
  const q = local.smallQ;
  if (!q) return;
  if (now() > q.until) { local.smallQ = null; return; }
  if (local.barks && local.barks.free(now())) { local.smallQ = null; small(q.env, q.role); }
}

function newRound() {
  if (local.playing) local.playing.stop(0.05);
  local.playing = null;
  local.barks = local.barks || new Barks(CFG.barks);
  local.barks.reset(now());
  local.hints = new Set(); local.pendingHint = null; local.calmT = new Map(); local.smallT = new Map(); local.smallQ = null; local.chaseT = new Map();
  G.voicedUntil = 0;
}

export const voices = {
  id: 'voices',
  init() {
    local.barks = new Barks(CFG.barks);
    G.voices = { bark, small, hint, guardEvent, hintBusy: () => !!local.pendingHint || now() - local.hintT < CFG.story.crew.show, playKey, keyText, voiced, lang: voiceLang, state: () => ({ lang: voiceLang(), choice: voiceChoice(), said: local.barks.said, log: local.barks.log.slice(-20), hints: [...local.hints], jokes: local.barks.jokes }) };
    // «Мова голосу / Voice language» (settings): as the game / Ukrainian / English; a new language's pack is loaded at
    // once, and the start buttons wait for it, as they wait for the sounds at boot (ui/start.js)
    const sel = typeof document !== 'undefined' && document.getElementById('voicelang');
    if (!sel) return;
    sel.value = voiceChoice();
    // the header's button: «Голос: як у грі» → «Голос: УКР» → «Голос: ENG» → …
    const btn = document.getElementById('voicelangbtn');
    const show = () => { if (btn) btn.textContent = `${S.voice.langLabel} ${S.voice.lang[sel.value] || sel.value}`; };
    show();
    if (btn) btn.addEventListener('click', () => { sel.value = VOICE_CHOICES[(VOICE_CHOICES.indexOf(sel.value) + 1) % VOICE_CHOICES.length]; sel.dispatchEvent(new Event('change')); });
    sel.addEventListener('change', show);
    sel.addEventListener('change', () => {
      setVoiceChoice(sel.value);
      const btns = ['start', 'vrbutton'].map((id) => document.getElementById(id)).filter((b) => b && !b.disabled);
      const start = document.getElementById('start'), was = start && start.textContent;
      for (const b of btns) b.disabled = true;
      if (start && btns.includes(start)) start.textContent = S.boot.loading;
      loadSamples().then(() => { for (const b of btns) b.disabled = false; if (start && btns.includes(start)) start.textContent = was; });
    });
  },
  world() {
    const round = G.round;
    if (!round) return;
    if (round.phase !== local.phase) {
      if (round.phase === 'ready' || (round.phase === 'heist' && local.phase !== 'ready')) newRound();
      if (round.phase === 'result' && local.playing && !(G.caughtT >= 0)) { local.playing.stop(0.3); local.playing = null; }
      local.phase = round.phase;
    }
    if ((round.phase !== 'heist' && round.phase !== 'escape') || !G.player) return;
    const B = local.barks, t = now();
    // a line that waited for the one playing
    const q = B.update(t);
    if (q) {
      if (q.opts && q.opts.env) { const r = B.request(q.who, q.state, q.cause, t, q.dur, q.opts); if (r && r !== 'wait') speak(q.opts.env, q.who, q.state, r.i, r.cut); }
    }
    tryHint();
    if (G.isGuest) return;
    trySmallQ();
    const P = G.player.head;
    for (const g of G.guards || []) {
      if (!g || g.manual || !voiced(g.env)) continue;
      // calm lines: going about its business, a player within CFG.barks.calmNear m, not in the round's first seconds
      if (g.state === 'task' && !(G.alert && G.alert.full) && t - B.roundT >= CFG.barks.calmFirst) {
        const near = (G.players || [G.player]).some((p) => Math.hypot(p.head.x - g.x, p.head.z - g.z) < CFG.barks.calmNear);
        if (near) bark(g.env, 'calm');
      }
      // Zoya: it stopped to listen close to you
      if ((g.state === 'glance' || g.state === 'react') && Math.hypot(P.x - g.x, P.z - g.z) < CFG.barks.listenNear) hint('listening');
    }
  },
};
