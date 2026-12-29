// F-49: what a passing train sounds like, without playing (npm run railsound): renders your car and
// the train through the game's own AudioEngine, faster than real time, and measures them apart, in dB(A).
// Usage: node tools/railsound.js [folder]   writes a .wav of each case there when you name one.
// The rules: in the cockpit the train stays below your own tyres from 80 up; standing still you hear
// it well over the engine; it swells and dies away; no clipping.
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
import { browserPath } from './lib/browser.js';

const out = process.argv[2];
const CASES = [
  ['cruise-100', { kmh: 100, kind: 'intercity', inside: true }],
  ['cruise-80', { kmh: 80, kind: 'intercity', inside: true }],
  ['queue', { kmh: 0, kind: 'intercity', inside: true }],
  ['queue-oncoming', { kmh: 0, kind: 'intercity', inside: true, dir: -1 }],
  ['cruise-100-freight', { kmh: 100, kind: 'freight', inside: true }],
  ['queue-freight', { kmh: 0, kind: 'freight', inside: true }],
  ['queue-outside', { kmh: 0, kind: 'intercity', inside: false }],
];

/** In the page: 40 s around the meeting. what: 'car', 'train' or 'both'. */
async function render(o, what, wav) {
  const [{ AudioEngine }, { Route }, { Rails, RAIL, TRAIN, FREIGHT, heard }] = await Promise.all(['/src/audio.js', '/src/route.js', '/src/rail.js'].map((f) => import(f)));
  const route = new Route(7, { splits: true }), st = new Rails(route, 7).next(0);
  const T = 40, sr = 32000, dt = 0.05, dir = o.dir || 1, v = o.kmh / 3.6, V = (o.kind === 'freight' ? FREIGHT : TRAIN).kmh / 3.6;
  const sMeet = st.near[0] + (st.near[1] - st.near[0]) * 0.45, uMeet = st.uAt(sMeet);
  const ctx = new OfflineAudioContext(2, T * sr, sr), a = new AudioEngine();
  a.init(ctx);
  const step = (t) => {
    const s = sMeet + v * (t - T / 2), me = route.toWorld(s, 0, {}), fx = Math.sin(me.h), fz = Math.cos(me.h);
    a.update(dt, { rpm: v ? 2200 : 850, throttle: v ? 0.3 : 0, speed: v, interior: o.inside, scrape: false }, { fx, fz }, []);
    if (what === 'train') for (const n of [a.engGain, a.road.g, a.road2.g, a.wind.g]) { n.gain.cancelScheduledValues(0); n.gain.value = 0; }
    a.updateTrains(what === 'car' ? [] : [{ ...heard({ st, u: uMeet + dir * V * (t - T / 2), dir, kind: o.kind }, me.x, me.z, fx * v, fz * v), id: 1 }], o.inside);
  };
  step(0);
  for (let t = dt; t < T; t += dt) ctx.suspend(t).then(() => { step(t); ctx.resume(); });
  const buf = await ctx.startRendering(), L = buf.getChannelData(0), R = buf.getChannelData(1);
  // as the ear weighs it: dB(A), its four high-passes
  const weigh = (x) => {
    let y = x;
    for (const hz of [20.6, 20.6, 107.7, 737.9]) {
      const c = 1 / (1 + (2 * Math.PI * hz) / sr), z = new Float32Array(y.length);
      for (let i = 1; i < y.length; i++) z[i] = c * (z[i - 1] + y[i] - y[i - 1]);
      y = z;
    }
    return y;
  };
  const LA = weigh(L), RA = weigh(R), rms = [];
  let peak = 0;
  for (let i = 0; i < T; i++) {
    let e = 0;
    for (let k = i * sr; k < (i + 1) * sr; k++) {
      e += LA[k] * LA[k] + RA[k] * RA[k];
      peak = Math.max(peak, Math.abs(L[k]), Math.abs(R[k]));
    }
    rms.push(10 * Math.log10(e / (2 * sr) + 1e-12) + 2);
  }
  if (!wav) return { rms, peak };
  const d = new Int16Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { d[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; d[2 * i + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
  let bin = '';
  const by = new Uint8Array(d.buffer);
  for (let i = 0; i < by.length; i += 32768) bin += String.fromCharCode(...by.subarray(i, i + 32768));
  return { rms, peak, sr, data: btoa(bin) };
}

const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false } });
await server.listen();
const browser = await puppeteer.launch({ executablePath: browserPath(), headless: 'new' });
let bad = 0;
try {
  const url = `http://127.0.0.1:${server.httpServer.address().port}/README.md`;
  const one = async ([name, o]) => {
    const page = await browser.newPage();
    await page.goto(url);
    const run = (what, wav) => page.evaluate(`(${render})(${JSON.stringify(o)}, '${what}', ${!!wav})`);
    const car = await run('car'), train = await run('train'), both = await run('both', out);
    if (both.data) {
      const pcm = Buffer.from(both.data, 'base64'), h = Buffer.alloc(44);
      h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
      h.writeUInt32LE(both.sr, 24); h.writeUInt32LE(both.sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
      mkdirSync(out, { recursive: true });
      writeFileSync(`${out}/${name}.wav`, Buffer.concat([h, pcm]));
    }
    await page.close();
    const top = Math.max(...train.rms), own = car.rms[20], start = train.rms[2];
    const wrong = [];
    if (o.kmh >= 80 && o.inside && top > own - 2) wrong.push('not below your tyres');
    if (o.kmh >= 80 && o.inside && top < own - 14) wrong.push('you would not hear it');
    if (!o.kmh && top < own + 6) wrong.push('not clear over the engine');
    if (!o.kmh && top < start + 12) wrong.push('it does not swell');
    if (both.peak > 0.98) wrong.push('clips');
    bad += wrong.length;
    return `${wrong.length ? 'FAIL' : 'ok  '} ${name}: your car ${own.toFixed(0)} dB, the train ${top.toFixed(0)} at its loudest, ${start.toFixed(0)} when 18 s off, peak ${both.peak.toFixed(2)} ${wrong.join(', ')}`;
  };
  // (three at a time)
  for (let i = 0; i < CASES.length; i += 3) for (const l of await Promise.all(CASES.slice(i, i + 3).map(one))) console.log(l);
} finally {
  await browser.close();
  await server.close();
}
process.exit(bad ? 1 : 0);
