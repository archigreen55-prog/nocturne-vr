// The level of the game's shared bus (src/audio/audio.js `master`, what gameBusDb() reads), measured on the AUDIO thread.
//
// Why: the tests used to poll gameBusDb() from the page every 6–8 ms. gameBusDb() reads the last 1024 samples (23 ms),
// and a patrol step lasts 90 ms — but here the page's main thread is busy drawing frames in software (the menu's live
// scene too) for 100–300 ms at a time, so the polls could miss a short sound entirely (the step read -100 dB, and the
// start-sound test failed). An AudioWorklet sees every sample whatever the main thread is doing.
//
// It measures the same thing as gameBusDb(): the mean square of the last 1024 samples (down-mixed to mono), in dB, floored
// at -100. It takes it after every 128 samples (every 2.9 ms) and gives back the loudest of those (`peak`) and their
// average power (`mean`).
//
// Use: `await ctx.addInitScript(installBusMeter)` before the page opens (it notes the first node the game connects to the
// speakers: `master`); in the page, after the audio is unlocked: `await window.__busMeter.measure(fn, ms)` — fn() is
// called (and awaited) once the meter is reset, then the meter keeps listening for `ms` more; returns { peak, mean } in dB.
export function installBusMeter() {
  const connect = AudioNode.prototype.connect;
  let bus = null, node = null;
  AudioNode.prototype.connect = function (dst, ...rest) {
    if (!bus && dst instanceof AudioDestinationNode) bus = this;   // audio.js: master.connect(ctx.destination), the first one
    return connect.call(this, dst, ...rest);
  };
  const SRC = `registerProcessor('bus-meter', class extends AudioWorkletProcessor {
    constructor() {
      super(); this.sq = new Float64Array(1024); this.i = 0; this.reset();
      this.port.onmessage = (e) => { if (e.data === 'read') this.port.postMessage({ peak: this.peak, sum: this.sum, n: this.n }); else { this.reset(); this.port.postMessage('reset'); } };
    }
    reset() { this.peak = 0; this.sum = 0; this.n = 0; }
    process(inputs) {
      const x = inputs[0] && inputs[0][0];
      for (let k = 0; k < 128; k++) { const v = x ? x[k] : 0; this.sq[this.i] = v * v; this.i = (this.i + 1) & 1023; }
      let s = 0; for (let k = 0; k < 1024; k++) s += this.sq[k];
      const ms = s / 1024; if (ms > this.peak) this.peak = ms; this.sum += ms; this.n++;
      return true;
    }
  });`;
  const db = (p) => Math.max(-100, 10 * Math.log10(p + 1e-12));   // as gameBusDb()
  const ask = (msg, want) => new Promise((done) => { node.port.onmessage = (e) => { if (want(e.data)) done(e.data); }; node.port.postMessage(msg); });
  window.__busMeter = {
    async measure(fn, ms) {
      if (!bus) throw new Error('bus meter: the game has not connected its bus to the speakers yet (unlock the audio first)');
      if (!node) {
        const c = bus.context;
        await c.audioWorklet.addModule(URL.createObjectURL(new Blob([SRC], { type: 'application/javascript' })));
        node = new AudioWorkletNode(c, 'bus-meter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
        const mute = c.createGain(); mute.gain.value = 0;
        bus.connect(node); node.connect(mute).connect(c.destination);   // pulled by the graph; silent
      }
      await ask('reset', (d) => d === 'reset');
      await fn();
      await new Promise((x) => setTimeout(x, ms));
      const r = await ask('read', (d) => d && typeof d === 'object');
      return { peak: db(r.peak), mean: db(r.n ? r.sum / r.n : 0) };
    },
  };
}
