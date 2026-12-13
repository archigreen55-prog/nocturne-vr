// Who says which line, and when (plan 2026-12-12-real-sounds-v2-voice §В.2–В.3). Pure logic: no sound, no game state.
// systems/voices.js asks it «may <who> say a <state> line now, the cause being <cause>?» and plays what it answers.
//
// The table «state × cause»: every speaker with a pack in voiceList.js has lines per state; each line is tagged with
// the cause it answers (or none). The cause is the kind of noise the guard heard (patrol.js reactTo, e.kind) folded by
// CAUSE below. A line tagged with the cause comes first; else an untagged one; else one tagged for another cause (never
// a joke: a joke answers its own cause only).
// The rules (numbers in config/voice.js):
//   - one line at a time for everybody; after a line, `gap` s of silence (except «catches»)
//   - a more important state (priority) cuts the one playing; a less important one waits up to `wait` s, then is dropped
//   - per speaker and state: `stateGap` s before that state speaks again
//   - the same line not within `sameLine` s and never twice in a row; within a state the lines go round a shuffled bag
//   - at most `jokesPerRound` joke lines a round
import { VOICES } from './voiceList.js';

// the noise kinds (noise events' `kind`) as the causes the lines answer
export const CAUSE = {
  drop: 'quiet', door: 'quiet', splash: 'quiet', breath: 'quiet', whisper: 'quiet', can: 'quiet', glass: 'quiet', device: 'quiet',
  step: 'step', run: 'step', voice: 'voice', shout: 'shout', seen: 'seen', missing: 'missing',
};
export const causeOf = (kind) => CAUSE[kind] || kind || '';
const tagOf = (t) => (t || '').replace('!', '');
const isJoke = (t) => (t || '').endsWith('!');
export const hasPack = (who, state) => !!(VOICES[who] && (!state || (VOICES[who].lines[state] && VOICES[who].lines[state].length)));

export class Barks {
  // cfg: CFG.barks; rand: () => [0, 1) (tests pass their own)
  constructor(cfg, rand = Math.random) {
    this.cfg = cfg; this.rand = rand;
    this.reset(0);
  }
  // a new round at time `now` (s)
  reset(now = 0) {
    this.lastEnd = -1e9;          // when the last line ended
    this.cur = null;              // { who, state, end, id } the line playing
    this.queued = null;           // { who, state, cause, until, opts } waiting for the one playing
    this.stateT = new Map();      // `${who}:${state}` -> when it last spoke
    this.lineT = new Map();       // `${who}.${state}.${i}` -> when it was last said
    this.lastLine = '';
    this.jokes = 0;
    this.bags = new Map();
    this.roundT = now;
    this.said = 0;
    this.log = [];                // this round's lines (the debug report, the tests): { t, who, state, i, cause }
  }
  stateReady(who, state, now) {
    const t = this.stateT.get(`${who}:${state}`);
    return t === undefined || now - t >= (this.cfg.stateGap[state] ?? 0);
  }
  // nothing playing and the pause after the last line is over: a line may start now
  free(now, state = '') { return !(this.cur && now < this.cur.end) && (state === 'catches' || now >= this.lastEnd + this.cfg.gap); }
  // which line of who's `state` answers `cause` now (its index), or -1; line: that line only
  pick(who, state, cause, now, line) {
    const tags = hasPack(who, state) ? VOICES[who].lines[state] : [];
    const free = (i) => {
      const id = `${who}.${state}.${i}`, t = this.lineT.get(id);
      return id !== this.lastLine && (t === undefined || now - t >= this.cfg.sameLine) && (!isJoke(tags[i]) || this.jokes < this.cfg.jokesPerRound);
    };
    if (line !== undefined) return line >= 0 && line < tags.length && free(line) ? line : -1;
    const want = cause ? tags.map((t, i) => (tagOf(t) === cause ? i : -1)).filter((i) => i >= 0 && free(i)) : [];
    const plain = tags.map((t, i) => (t ? -1 : i)).filter((i) => i >= 0 && free(i));
    const other = tags.map((t, i) => (t && !isJoke(t) ? i : -1)).filter((i) => i >= 0 && free(i));
    const from = want.length ? want : plain.length ? plain : other;
    if (!from.length) return -1;
    // the bag: the state's lines in a shuffled order, taken in turn (one that is not free now waits for the next round)
    const key = `${who}:${state}`;
    let bag = this.bags.get(key);
    if (!bag || !bag.some((i) => from.includes(i))) {
      bag = tags.map((_, i) => i);
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      this.bags.set(key, bag);
    }
    const i = bag.find((x) => from.includes(x));
    bag.splice(bag.indexOf(i), 1);
    return i;
  }
  // Ask for a line. dur(i): its length in s. Returns
  //   { i, cut }  say line i now (cut: the line playing is to be faded out first)
  //   'wait'      it waits for the one playing (call update() every frame)
  //   null        nothing to say (no pack, too soon, no free line)
  request(who, state, cause, now, dur, opts = {}) {
    if (!hasPack(who, state) || !this.stateReady(who, state, now)) return null;
    const P = this.cfg.priority, pr = P[opts.as || state] ?? 0;
    let cut = false;
    const playing = this.cur && now < this.cur.end;
    if (playing && pr > (P[this.cur.as] ?? 0)) cut = true;   // a more important line cuts the one playing
    else if (playing || (state !== 'catches' && now < this.lastEnd + this.cfg.gap)) {
      // it may start when the line playing has ended and the pause after it is over: waits for that, up to `wait` s
      const startAt = state === 'catches' ? this.lastEnd : this.lastEnd + this.cfg.gap;
      if (startAt - now > this.cfg.wait) return null;   // it would wait too long: dropped
      if (!this.queued || (P[this.queued.opts.as || this.queued.state] ?? 0) < pr) this.queued = { who, state, cause, until: now + this.cfg.wait, dur, opts };
      return 'wait';
    }
    const i = this.pick(who, state, cause, now, opts.line);
    if (i < 0) return null;
    const len = Math.max(0.2, dur(i) || 0);
    this.cur = { who, state, as: opts.as || state, end: now + len };
    this.lastEnd = now + len;
    this.stateT.set(`${who}:${state}`, now);
    this.lineT.set(`${who}.${state}.${i}`, now);
    this.lastLine = `${who}.${state}.${i}`;
    if (isJoke(VOICES[who].lines[state][i])) this.jokes++;
    this.said++;
    this.log.push({ t: +(now - this.roundT).toFixed(2), who, state, i, cause: cause || '' });
    if (this.queued && this.queued.who === who && this.queued.state === state) this.queued = null;
    return { i, cut };
  }
  // the line that waited, if its turn has come: { who, state, cause, dur, opts } (ask request() with it), else null
  update(now) {
    const q = this.queued;
    if (!q) return null;
    if (now > q.until) { this.queued = null; return null; }
    if (this.cur && now < this.cur.end) return null;
    if (q.state !== 'catches' && now < this.lastEnd + this.cfg.gap) return null;
    this.queued = null;
    return q;
  }
  // the line playing was stopped from outside (a new round, the speaker gone)
  stop(now) { if (this.cur) { this.cur.end = Math.min(this.cur.end, now); this.lastEnd = Math.min(this.lastEnd, now); } }
}
