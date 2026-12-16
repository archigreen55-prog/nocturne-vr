// Audio worklet: passes the microphone samples (channel 0) and the game's bus (channel 1, when the
// scream recorder connects it) to the main thread in blocks of 2048, both from the same callback, so
// they share one clock (the scream recorder keeps the last few seconds of each in memory).
class RingTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.m = new Float32Array(2048);
    this.b = new Float32Array(2048);
    this.n = 0;
  }
  process(inputs) {
    const inp = inputs[0], mic = inp && inp[0], bus = inp && inp[1];
    if (mic) {
      for (let i = 0; i < mic.length; i++) {
        this.m[this.n] = mic[i];
        this.b[this.n] = bus ? bus[i] : 0;
        if (++this.n === this.m.length) {
          this.port.postMessage({ m: this.m, b: this.b }, [this.m.buffer, this.b.buffer]);
          this.m = new Float32Array(2048);
          this.b = new Float32Array(2048);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('ring-tap', RingTap);
