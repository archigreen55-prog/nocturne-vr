// The scream replay's cleaning (screamEcho.js clean()) off the main thread: the board appears and the
// game goes on while the clip is worked out. The module is imported with the page's version (the page's
// import map does not reach a worker).
const v = new URL(self.location.href).searchParams.get('v');
const mod = import(`./screamEcho.js${v ? `?v=${v}` : ''}`);
self.onmessage = async (e) => {
  const { id, mic, bus, rate, clipLen, sure } = e.data;
  const { clean } = await mod;
  const r = clean(mic, bus, rate, { clipLen, sure });
  const out = r.info.done === 'cleaned' ? r.out : null;
  self.postMessage({ id, out, info: r.info }, out ? [out.buffer] : []);
};
