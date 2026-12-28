// F-70 crash test, step 3: the sound, made by code. Layers: a thud you feel, the crunch of metal, glass, then
// tyres. After that, nothing: only the hazard relay (the game's own `tick`).
function noise(ctx, secs) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * secs), ctx.sampleRate), d = b.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; d[i] = (s / 0x3fffffff) - 1; }
  return b;
}
/** Metal giving way: many small cracks close together, thinning out. */
function crumple(ctx, secs, perS, seed) {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * secs), sr), d = b.getChannelData(0);
  let s = seed;
  const r = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  let t = 0;
  while (t < secs) {
    const at = Math.floor(t * sr), k = 1 - t / secs, f = 180 + 1500 * r() * r(), a = (0.25 + 0.75 * r()) * k ** 1.4, len = (0.004 + 0.03 * r()) * sr;
    const g = 1 + 5 * r();
    for (let i = 0; i < len * 5 && at + i < d.length; i++) {
      const e = Math.exp(-i / len), w = (2 * Math.PI * f * i) / sr;
      d[at + i] += a * e * (0.5 * Math.sin(w) + 0.3 * Math.sin(w * 2.76 + g) + 0.35 * (r() * 2 - 1));
    }
    t += (0.3 + 1.4 * r()) / (perS * (0.35 + 0.65 * k));
  }
  return b;
}
/** Glass: short high tings, a rush first and then a few late ones. */
function tinkle(ctx, secs, seed) {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.floor(sr * secs), sr), d = b.getChannelData(0);
  let s = seed;
  const r = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let n = 0; n < 130; n++) {
    const t = r() ** 2.6 * secs * 0.9, at = Math.floor(t * sr), f = 2300 + 6500 * r(), a = 0.22 * (1 - t / secs) * (0.3 + r()), len = (0.004 + 0.022 * r()) * sr;
    for (let i = 0; i < len * 5 && at + i < d.length; i++) d[at + i] += a * Math.exp(-i / len) * Math.sin((2 * Math.PI * f * i) / sr) * (0.8 + 0.4 * (r() - 0.5));
  }
  return b;
}

export class CrashSound {
  constructor(ctx, out) {
    this.ctx = ctx;
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -9; press.ratio.value = 5; press.attack.value = 0.002; press.release.value = 0.12;
    this.out = ctx.createGain();
    this.out.gain.value = 0.9;
    // (a soft ceiling: the hardest blow is squeezed, never clipped)
    const roof = ctx.createWaveShaper(), n = 1025;
    roof.curve = Float32Array.from({ length: n }, (_, i) => 0.92 * Math.tanh(1.5 * ((i / (n - 1)) * 2 - 1)));
    roof.oversample = '2x';
    const into = ctx.createGain(); into.gain.value = 0.72;
    this.out.connect(press).connect(into).connect(roof).connect(out);
    this.white = noise(ctx, 2);
    this.metal = [crumple(ctx, 0.55, 130, 77), crumple(ctx, 0.3, 90, 991), crumple(ctx, 0.75, 150, 4242)];
    this.glass = tinkle(ctx, 1.1, 31);
    // tyres: a band of noise and two rough tones that beat against each other
    this.skid = ctx.createGain(); this.skid.gain.value = 0;
    const tone = ctx.createBiquadFilter(); tone.type = 'bandpass'; tone.frequency.value = 950; tone.Q.value = 1.6;
    this.tones = [788, 843, 1190].map((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = f; g.gain.value = [0.12, 0.1, 0.045][i]; o.connect(g).connect(tone); o.start(); return [o, f]; });
    const wob = this.loop(this.white, 'lowpass', 14, 0.7, 260); // the pitch is never steady
    for (const [o] of this.tones) wob.connect(o.frequency);
    this.loop(this.white, 'bandpass', 1050, 2.4, 0.5).connect(tone);
    tone.connect(this.skid).connect(this.out);
    this.hiss = ctx.createGain(); this.hiss.gain.value = 0;
    this.loop(this.white, 'highpass', 1400, 0.5, 0.5).connect(this.hiss);
    this.hiss.connect(this.out);
    // scraping along a rail, a barrier or a flank
    this.scrape = ctx.createGain(); this.scrape.gain.value = 0;
    this.grind = this.loop(this.white, 'bandpass', 2300, 1.6, 0.8);
    this.grind.connect(this.scrape);
    this.loop(this.white, 'bandpass', 420, 1.2, 0.9).connect(this.scrape);
    this.scrape.connect(this.out);
  }
  loop(buffer, type, f, q, gain) {
    const src = this.ctx.createBufferSource(), fl = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = buffer; src.loop = true;
    fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.value = gain;
    src.connect(fl).connect(g);
    src.start();
    return g;
  }
  shot(buffer, t, gain, { type = 'lowpass', f = 20000, q = 0.7, rate = 1, fade = 0 } = {}) {
    const src = this.ctx.createBufferSource(), fl = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = buffer; src.playbackRate.value = rate;
    fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(gain, t);
    if (fade) g.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    src.connect(fl).connect(g).connect(this.out);
    src.start(t);
    if (fade) src.stop(t + fade + 0.02);
  }
  /** `dv` the change of speed to come, m/s; `near` 0..1 how close by; `glass` false for a wall graze. */
  hit(dv, { near = 1, wall = false, t = this.ctx.currentTime + 0.002 } = {}) {
    const k = Math.min(1, dv / 9), ctx = this.ctx;
    if (dv < 0.25) return;
    if (dv < 2.3) { // a touch: a plastic knock, and that is all
      const s = dv / 2.3;
      this.shot(this.white, t, 2 * s * near, { f: 420, fade: 0.09 });
      this.shot(this.metal[1], t, 0.9 * s * near, { type: 'bandpass', f: 520, rate: 0.8, fade: 0.14 });
      return;
    }
    // the thud: low enough to feel
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.16);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((0.35 + 0.95 * k) * near, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26 + 0.2 * k);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.6);
    this.shot(this.white, t, (0.5 + 0.7 * k) * near, { f: 240 + 500 * k, fade: 0.16 + 0.1 * k });
    this.shot(this.white, t, 0.4 * k * near, { type: 'bandpass', f: 1800, q: 0.4, fade: 0.045 }); // the crack on top
    // the crunch
    this.shot(this.metal[0], t + 0.004, (0.25 + 0.75 * k) * near, { f: 2600 + 3000 * k, rate: 1.05 - 0.25 * k });
    if (k > 0.4) this.shot(this.metal[2], t + 0.03, 0.55 * k * near, { f: 1500, rate: 0.62 });
    if (k > 0.55 || (!wall && k > 0.4)) this.shot(this.glass, t + 0.05, 0.75 * k * near, { type: 'highpass', f: 1500 });
  }
  /** Every frame. `slide`: how fast blocked or sideways wheels move, m/s; `rub`: m/s along something hard. */
  update({ slide = 0, rub = 0, wet = false, near = 1 }, t = this.ctx.currentTime) {
    const v = Math.min(1, Math.max(0, slide - 1.2) / 16);
    this.skid.gain.setTargetAtTime((wet ? 0.05 : 0.3) * v ** 0.7 * near, t, 0.035);
    this.hiss.gain.setTargetAtTime((wet ? 0.34 : 0.05) * v * near, t, 0.05);
    for (const [o, f] of this.tones) o.frequency.setTargetAtTime(f * (0.72 + 0.34 * v), t, 0.08);
    this.scrape.gain.setTargetAtTime(Math.min(0.4, rub * 0.022) * near, t, 0.025);
  }
}
