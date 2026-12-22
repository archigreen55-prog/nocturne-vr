// The trolley's wheels (synthesised, through the game's shared bus — so the microphone's own protection from the game's
// sounds counts them too): a low rumble that follows the speed and a dry squeak per turn of a wheel. Quiet on purpose:
// on loudspeakers it must not be taken for a voice.
import { audioContext, Voice3D } from './audio.js';

const PER_TURN = 0.42;   // m a wheel rolls between two squeaks

export class WheelVoice {
  constructor() {
    this.ok = false; this.way = 0;
    const c = audioContext();
    if (!c || c.state !== 'running') return;
    this.v = new Voice3D(1, true);
    if (!this.v.ok) return;
    const buf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0, low = 0; i < d.length; i++) { low += (Math.random() * 2 - 1 - low) * 0.08; d[i] = low * 3; }
    this.src = c.createBufferSource(); this.src.buffer = buf; this.src.loop = true;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 160;
    this.g = c.createGain(); this.g.gain.value = 0;
    this.src.connect(this.lp).connect(this.g).connect(this.v.input);
    this.src.start();
    this.c = c; this.ok = true;
  }
  // every frame: speed (m/s, 0 = stands), pos { x, y, z }
  set(speed, pos, dt) {
    if (!this.ok) return;
    const t = this.c.currentTime, k = Math.min(1, speed / 1.2);
    this.v.setPos(pos.x, pos.y, pos.z);
    this.g.gain.setTargetAtTime(k > 0 ? 0.1 + 0.22 * k : 0, t, 0.05);
    this.lp.frequency.setTargetAtTime(120 + 160 * k, t, 0.08);
    this.way += speed * dt;
    if (speed > 0.05 && this.way >= PER_TURN) { this.way = 0; this.squeak(t, k); }
    if (!speed) this.way = PER_TURN * 0.8;   // the next start squeaks at once
  }
  squeak(t, k) {
    const c = this.c, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), dur = 0.2 - 0.09 * k, f0 = 620 + Math.random() * 120;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * 1.22, t + dur * 0.5);
    o.frequency.linearRampToValueAtTime(f0 * 0.94, t + dur);
    f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 5;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.045 + 0.05 * k, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(f).connect(g).connect(this.v.input);
    o.start(t); o.stop(t + dur + 0.05);
  }
  stop() {
    if (!this.ok) return;
    this.ok = false;
    try { this.src.stop(); } catch { /* already stopped */ }
    this.v.dispose();
  }
}
