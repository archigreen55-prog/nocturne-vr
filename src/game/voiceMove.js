// «Голос рухає»: how loud a player is -> how fast the heavy thing rolls. Pure logic: no house, no page, no sound —
// it takes what the microphone (or a held button) says this frame and gives a speed (numbers: CFG.voiceDemo.rule).
//   whisper  slow, and only a whisper that breathes in syllables (a fan's steady hiss is not one)
//   voice    the louder, the faster; a long steady «ааа» counts for as long as the breath lasts
//   shout    the fastest
//   silence  it brakes and stands
// Only loudness: no words are recognised, nothing is kept.

export const KINDS = ['whisper', 'voice', 'shout'];

export class VoiceMove {
  // C: the rule's numbers; zones: the level bar's zone ends (audio/mic.js barEdges: { whisper, shout }, 0..1)
  constructor(C, zones) {
    this.C = C; this.zones = zones;
    this.reset();
  }

  reset() {
    this.kind = null;        // what is heard now: 'whisper' | 'voice' | 'shout' | null
    this.loud = 0;           // 0..1 on the level bar
    this.speed = 0;          // m/s the thing may roll at now
    this.swingT = Infinity;  // s since the level last breathed like syllables
    this.quietT = Infinity;  // s since the last sound that counts
    this.want = 0;
    this.breathT = 0;        // s one unbroken voice of the microphone has lasted
  }

  // One frame. s: { live, level: 'quiet' | 'normal' | 'shout', whispering, swing (dB, the last CFG.mic.pulse.window s),
  // bar (0..1), button: null | 'whisper' | 'shout' }. Returns the speed.
  update(dt, s) {
    const C = this.C;
    this.swingT = s.live && s.swing >= C.whisperSwing ? 0 : this.swingT + dt;
    this.kind = this.hear(s);
    this.loud = this.kind ? (s.button ? C.button[s.button] : s.bar) : 0;
    if (this.kind) { this.quietT = 0; this.want = this.speedOf(this.kind, this.loud); }
    else {
      this.quietT += dt;
      if (this.quietT > C.gap) this.want = 0;
    }
    const voiced = s.live && s.level !== 'quiet';
    if (voiced || (this.breathT && this.quietT <= C.gap)) this.breathT += dt; else this.breathT = 0;
    const top = C.shout[1], up = top / C.rise, down = top / C.fall;
    if (this.want > this.speed) this.speed = Math.min(this.want, this.speed + up * dt);
    else this.speed = Math.max(this.want, this.speed - down * dt);
    return this.speed;
  }

  // a person's voice is going on: the microphone's noise floor must not take it for the background
  get voicing() { return this.breathT > 0 && this.breathT < this.C.breath; }

  hear(s) {
    if (s.button) return s.button;   // a held button sounds the same as a voice of that loudness
    if (!s.live) return null;
    if (s.level === 'shout') return 'shout';
    if (s.level === 'normal') return 'voice';
    return s.whispering && this.swingT <= this.C.whisperHold ? 'whisper' : null;
  }

  speedOf(kind, bar) { return this.between(kind, bar, this.C[kind]); }

  // the place inside its own zone of the bar -> between the two ends of `range` (the speed, the wave's radius)
  between(kind, bar, [a, b]) {
    const Z = this.zones;
    const [lo, hi] = kind === 'whisper' ? [0, Z.whisper] : kind === 'voice' ? [Z.whisper, Z.shout] : [Z.shout, 1];
    const k = Math.min(1, Math.max(0, (bar - lo) / (hi - lo)));
    return a + (b - a) * k;
  }
}

// How much the level breathed: the dB between the loudest and the quietest moment of the microphone's short history
// (audio/mic.js hist: [time, dB, time, dB, …] of the last CFG.mic.pulse.window s)
export function swingOf(hist) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < hist.length; i += 2) { if (hist[i] < lo) lo = hist[i]; if (hist[i] > hi) hi = hist[i]; }
  return hi > lo ? hi - lo : 0;
}
