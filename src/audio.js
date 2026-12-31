// Fully synthesized sound (no assets): engine, tyre/road roar, wind,
// positional rumble of nearby vehicles, indicator relay, cruise beeps, crashes.
import { CrashSound } from './crashSound.js';
import { CONFIG } from './config.js';

function noiseBuffer(ctx, seconds, brown = false) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return buf;
}

/** One coach or wagon rolling over a rail joint, again and again: its two bogies, two axles each. Axles in m along it. */
function jointBuffer(ctx, pitch, axles, v) {
  const sr = ctx.sampleRate, n = Math.floor((sr * pitch) / v), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0);
  for (const a of axles) {
    const at = Math.floor((sr * a) / v), len = Math.floor(sr * 0.09);
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      // a dull knock with a little of the rail's ring in it
      d[(at + i) % n] += Math.min(1, t / 0.002) * (Math.exp(-t / 0.018) * Math.sin(2 * Math.PI * 92 * t) + 0.3 * Math.exp(-t / 0.01) * Math.sin(2 * Math.PI * 610 * t) + 0.25 * Math.exp(-t / 0.006) * (Math.random() * 2 - 1));
    }
  }
  return buf;
}

// F-49: how each kind of train sounds: its joints, its hum (Hz), and how much of each layer
const TRAINS = {
  intercity: { pitch: 25, axles: [2.6, 5.2, 19.8, 22.4], v: 140 / 3.6, hum: 104, k: [0.055, 0.32, 0.2, 0.045] },
  freight: { pitch: 16, axles: [2.1, 3.9, 12.1, 13.9], v: 95 / 3.6, hum: 58, k: [0.04, 0.33, 0.2, 0.024] },
};
const TRAIN_IN = 0.28; // what the closed windows let through

/** F-48: what a concrete tube answers: 1.6 s of dying noise with a few early slaps. */
function tubeEcho(ctx) {
  const n = Math.round(ctx.sampleRate * 1.6), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.6) * 0.5;
    for (const [at, k] of [[0.011, 0.9], [0.023, 0.7], [0.041, 0.5]]) d[Math.round((at + c * 0.003) * ctx.sampleRate)] += k;
  }
  return b;
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.voices = [];
    this.trains = [];
  }

  /** `into`: another context than the speakers' (tools/railsound.js renders to a file). */
  init(into = null) {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC && !into) return;
    const ctx = (this.ctx = into || new AC());
    this.master = ctx.createGain();
    this.master.gain.value = CONFIG.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.white = noiseBuffer(ctx, 3);
    this.brown = noiseBuffer(ctx, 4, true);

    // engine: two detuned oscillators through a lowpass
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0;
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 400;
    this.engFilter.Q.value = 2;
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'triangle';
    this.osc3 = ctx.createOscillator();
    this.osc3.type = 'sine';
    const g2 = ctx.createGain();
    g2.gain.value = 0.6;
    const g3 = ctx.createGain();
    g3.gain.value = 0.8;
    this.osc1.connect(this.engFilter);
    this.osc2.connect(g2).connect(this.engFilter);
    this.osc3.connect(g3).connect(this.engGain);
    this.engFilter.connect(this.engGain).connect(this.master);
    this.osc1.start();
    this.osc2.start();
    this.osc3.start();

    this.boom = new CrashSound(ctx, this.master); // F-70: a real crash; `crash()` below is a mere touch

    // road / tyre roar
    this.road = this.loop(this.brown, 'lowpass', 520, 0.7);
    this.road2 = this.loop(this.white, 'bandpass', 900, 0.6);
    // wind
    this.wind = this.loop(this.white, 'bandpass', 1500, 0.5);
    // F-48: a tunnel gives it all back: longer, darker, louder. And the rain on the roof, which stops in one
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    const hall = ctx.createConvolver(), dark = ctx.createBiquadFilter();
    hall.buffer = tubeEcho(ctx);
    dark.type = 'lowpass';
    dark.frequency.value = 900;
    this.wet.connect(hall).connect(dark).connect(this.master);
    for (const g of [this.road.g, this.road2.g, this.engGain]) g.connect(this.wet);
    this.rain = this.loop(this.white, 'highpass', 2400, 0.4);
    // scrape
    this.scrape = this.loop(this.white, 'bandpass', 2600, 3);

    // traffic voices (nearest vehicles)
    for (let i = 0; i < 6; i++) {
      const src = ctx.createBufferSource();
      src.buffer = this.brown;
      src.loop = true;
      src.playbackRate.value = 1;
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 700;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createPanner();
      pan.panningModel = 'equalpower';
      pan.distanceModel = 'inverse';
      pan.refDistance = 6;
      pan.rolloffFactor = 1.4;
      pan.maxDistance = 400;
      src.connect(filt).connect(gain).connect(pan).connect(this.master);
      pan.connect(this.wet);
      src.start(0, Math.random() * 3);
      this.voices.push({ src, filt, gain, pan, veh: null });
    }
    for (let i = 0; i < 2; i++) this.trains.push(this.trainVoice());
    this.air = this.airVoice();
  }

  /** F-48: the airliner's rush: a deep roll, the air torn behind the engines, and a low note under them. */
  airVoice() {
    const ctx = this.ctx, cabin = ctx.createBiquadFilter(), pan = ctx.createPanner(), srcs = [];
    cabin.type = 'lowpass';
    pan.panningModel = 'equalpower';
    pan.rolloffFactor = 0; // (how loud it is comes from farAirliner.js)
    cabin.connect(pan).connect(this.master);
    const noise = (buffer, type, freq, q) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buffer;
      src.loop = true;
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      g.gain.value = 0;
      src.connect(f).connect(g).connect(cabin);
      src.start(0, Math.random() * 2);
      srcs.push(src);
      return g;
    };
    const roll = noise(this.brown, 'lowpass', 240, 0.4), tear = noise(this.white, 'bandpass', 520, 0.35);
    const note = ctx.createOscillator(), low = ctx.createGain();
    note.type = 'triangle';
    note.frequency.value = 52;
    low.gain.value = 0;
    note.connect(low).connect(cabin);
    note.start();
    return { cabin, pan, srcs, roll, tear, note, low, on: false };
  }

  /** `n`: what farAirliner.js `heardAt` gives ({ k, x, z, closing }), or null when there is none. */
  updateAir(n, inside) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, a = this.air;
    if (!n && !a.on) return;
    a.on = !!n;
    const k = n ? n.k * (inside ? 0.6 : 1) : 0;
    a.roll.gain.setTargetAtTime(k * 0.8, t, 0.2);
    a.tear.gain.setTargetAtTime(k * k * 0.16, t, 0.2); // (the air's own noise is gone first, far off)
    a.low.gain.setTargetAtTime(k * 0.05, t, 0.2);
    if (!n) return;
    const rate = Math.min(1.25, Math.max(0.8, 343 / (343 - n.closing)));
    for (const s of a.srcs) s.playbackRate.setTargetAtTime(rate, t, 0.1);
    a.note.frequency.setTargetAtTime(52 * rate, t, 0.1);
    a.cabin.frequency.setTargetAtTime(inside ? 700 : 5000, t, 0.1);
    if (a.pan.positionX) {
      a.pan.positionX.setTargetAtTime(n.x, t, 0.05);
      a.pan.positionY.setTargetAtTime(120, t, 0.05); // (from above: hardly to one side when it is over you)
      a.pan.positionZ.setTargetAtTime(n.z, t, 0.05);
    } else a.pan.setPosition(n.x, 120, n.z);
  }

  /** A train: a hum, the wheels over the joints and the air, heard from its front, middle and rear. */
  trainVoice() {
    const ctx = this.ctx, v = { kind: null, joints: {}, layers: [], srcs: [] };
    v.cabin = ctx.createBiquadFilter(); // the car around you
    v.cabin.type = 'lowpass';
    v.cabin.frequency.value = 900;
    const layer = (node) => {
      const g = ctx.createGain();
      g.gain.value = 0;
      node.connect(g).connect(v.cabin);
      return g;
    };
    const noise = (buffer, type, freq, q) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      src.buffer = buffer;
      src.loop = true;
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      src.connect(f);
      src.start(0, Math.random() * 2);
      v.srcs.push(src);
      return f;
    };
    const tones = ctx.createGain();
    v.hum = [1, 1.503, 2.01].map((m, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      g.gain.value = [1, 0.5, 0.3][i];
      o.connect(g).connect(tones);
      o.start();
      return { o, m };
    });
    const joint = ctx.createGain();
    for (const [kind, K] of Object.entries(TRAINS)) {
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = jointBuffer(ctx, K.pitch, K.axles, K.v);
      src.loop = true;
      g.gain.value = 0;
      src.connect(g).connect(joint);
      src.start();
      v.srcs.push(src);
      v.joints[kind] = g;
    }
    // hum, rolling, joints, air
    v.layers = [layer(tones), layer(noise(this.brown, 'lowpass', 260, 0.5)), layer(joint), layer(noise(this.white, 'bandpass', 1100, 0.5))];
    v.spots = [0, 1, 2].map(() => {
      const g = ctx.createGain(), pan = ctx.createPanner();
      g.gain.value = 0;
      pan.panningModel = 'equalpower';
      pan.rolloffFactor = 0; // (how loud it is comes from rail.js: only the side it is on, from here)
      v.cabin.connect(g).connect(pan).connect(this.master);
      return { g, pan };
    });
    return v;
  }

  /** @param {Array} list the trains near you, as rail.js `heard` gives them; `id` tells them apart */
  updateTrains(list, inside) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const loud = [...list].sort((a, b) => b.k - a.k).slice(0, this.trains.length);
    for (const v of this.trains) if (v.id && !loud.some((n) => n.id === v.id)) {
      v.id = null;
      v.free = t + 1.5; // (it dies away before another train takes this voice)
    }
    for (const n of loud) {
      if (this.trains.some((v) => v.id === n.id)) continue;
      const v = this.trains.find((x) => !x.id && !(x.free > t));
      if (!v) continue;
      v.id = n.id;
      v.kind = n.kind;
      for (const [kind, g] of Object.entries(v.joints)) g.gain.setValueAtTime(kind === n.kind ? 1 : 0, t);
    }
    for (const v of this.trains) {
      const n = v.id && loud.find((x) => x.id === v.id);
      if (!n) {
        for (const s of v.spots) s.g.gain.setTargetAtTime(0, t, 0.3);
        continue;
      }
      const K = TRAINS[v.kind], rate = Math.min(1.25, Math.max(0.8, 343 / (343 - n.closing)));
      for (const h of v.hum) h.o.frequency.setTargetAtTime(K.hum * h.m * rate, t, 0.1);
      for (const s of v.srcs) s.playbackRate.setTargetAtTime(rate, t, 0.1);
      // far off only the low part is left: the air comes with it, and goes first
      const near = Math.min(1, n.k);
      v.layers.forEach((g, i) => g.gain.setTargetAtTime(K.k[i] * (i === 3 ? near : 1), t, 0.2));
      v.cabin.frequency.setTargetAtTime(inside ? 850 : 6000, t, 0.1);
      n.spots.forEach((p, i) => {
        const { g, pan } = v.spots[i];
        g.gain.setTargetAtTime(p.k * (inside ? TRAIN_IN : 1), t, 0.25);
        if (pan.positionX) {
          pan.positionX.setTargetAtTime(p.x, t, 0.05);
          pan.positionZ.setTargetAtTime(p.z, t, 0.05);
        } else pan.setPosition(p.x, 0, p.z);
      });
    }
  }

  loop(buffer, type, freq, q) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.master);
    src.start(0, Math.random() * 2);
    return { src, f, g };
  }

  resume() {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : CONFIG.volume, this.ctx.currentTime, 0.05);
  }

  setVolume(v) {
    if (this.master && !this.muted) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /**
   * @param {object} st player state {rpm, throttle, speed (m/s), interior (bool), scrape (bool), off (bool: the engine stalled)}
   * @param {Array} near list of {x,y,z, vx,vz, v, type} relative positions (listener space)
   */
  update(dt, st, listener, near) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const sp = st.speed;
    const inside = st.interior;
    // engine
    const fire = (st.rpm / 60) * 2; // 4-cyl firing frequency
    this.osc1.frequency.setTargetAtTime(fire, t, 0.05);
    this.osc2.frequency.setTargetAtTime(fire * 0.5, t, 0.05);
    this.osc3.frequency.setTargetAtTime(fire * 0.25, t, 0.05);
    const load = 0.25 + st.throttle * 0.75;
    this.engFilter.frequency.setTargetAtTime(180 + st.rpm * 0.09 * load + st.throttle * 300, t, 0.08);
    this.engGain.gain.setTargetAtTime(st.off ? 0 : (inside ? 0.045 : 0.075) * (0.45 + load * 0.8), t, 0.08);
    // road + wind
    const v = sp / 36; // ~1 at 130 km/h
    const tube = st.tube || 0; // F-48: 1 inside a tunnel
    this.wet.gain.setTargetAtTime(tube * 0.9, t, 0.05);
    this.rain.g.gain.setTargetAtTime(st.rain ? (inside ? 0.014 : 0.008) : 0, t, 0.04);
    const ride = st.ride || 0, tyres = 1 - 0.75 * ride; // F-89 E.5: 1 on the guideway: the tyres fall back, a hum comes up
    if (!this.rideHum && ride > 0) this.rideHum = this.makeRideHum();
    if (this.rideHum) this.rideHum.gain.setTargetAtTime((inside ? 0.02 : 0.014) * ride * Math.min(1, v), t, 0.25);
    this.road.g.gain.setTargetAtTime((inside ? 0.16 : 0.22) * Math.min(1.4, v) * (1 + 0.5 * tube) * tyres, t, 0.1);
    this.road.f.frequency.setTargetAtTime(300 + sp * 6, t, 0.1);
    this.road2.g.gain.setTargetAtTime((inside ? 0.012 : 0.03) * Math.min(1.4, v * v) * tyres, t, 0.1);
    this.wind.g.gain.setTargetAtTime((inside ? 0.025 : 0.06) * Math.min(2, v * v) * (1 - 0.6 * tube), t, 0.1);
    this.wind.f.frequency.setTargetAtTime(700 + sp * 18, t, 0.2);
    this.scrape.g.gain.setTargetAtTime(st.scrape ? 0.18 : 0, t, 0.03);

    // listener
    const L = this.ctx.listener;
    if (L.positionX) {
      L.positionX.setValueAtTime(0, t);
      L.positionY.setValueAtTime(0, t);
      L.positionZ.setValueAtTime(0, t);
      L.forwardX.setValueAtTime(listener.fx, t);
      L.forwardY.setValueAtTime(0, t);
      L.forwardZ.setValueAtTime(listener.fz, t);
      L.upX.setValueAtTime(0, t);
      L.upY.setValueAtTime(1, t);
      L.upZ.setValueAtTime(0, t);
    } else {
      L.setPosition(0, 0, 0);
      L.setOrientation(listener.fx, 0, listener.fz, 0, 1, 0);
    }

    // assign voices to nearest vehicles, keeping existing assignments
    const keep = new Set(near.map((n) => n.veh));
    for (const vc of this.voices) if (vc.veh && !keep.has(vc.veh)) vc.veh = null;
    for (const n of near) {
      if (this.voices.some((vc) => vc.veh === n.veh)) continue;
      const free = this.voices.find((vc) => !vc.veh);
      if (free) free.veh = n.veh;
    }
    for (const vc of this.voices) {
      const n = vc.veh ? near.find((q) => q.veh === vc.veh) : null;
      if (!n) {
        vc.gain.gain.setTargetAtTime(0, t, 0.2);
        continue;
      }
      const heavy = n.type === 'truck' || n.type === 'tractor';
      const level = (heavy ? 0.6 : 0.28) * Math.min(1.3, n.v / 30) * (inside ? 0.6 : 1);
      vc.gain.gain.setTargetAtTime(level, t, 0.15);
      vc.filt.frequency.setTargetAtTime(heavy ? 380 : 650 + n.v * 6, t, 0.15);
      // doppler-ish: radial closing speed
      const d = Math.hypot(n.x, n.z) || 1;
      const closing = -(n.x * n.rvx + n.z * n.rvz) / d;
      vc.src.playbackRate.setTargetAtTime(Math.min(1.25, Math.max(0.8, 343 / (343 - closing))), t, 0.1);
      if (vc.pan.positionX) {
        vc.pan.positionX.setTargetAtTime(n.x, t, 0.03);
        vc.pan.positionY.setTargetAtTime(0, t, 0.03);
        vc.pan.positionZ.setTargetAtTime(n.z, t, 0.03);
      } else vc.pan.setPosition(n.x, 0, n.z);
    }
  }

  /** F-89 E.5: the guideway's hum: 90 Hz and its fifth, both sines. */
  makeRideHum() {
    const out = this.ctx.createGain();
    out.gain.value = 0;
    for (const [hz, k] of [[90, 1], [135, 0.5]]) {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.frequency.value = hz;
      g.gain.value = k;
      o.connect(g).connect(out);
      o.start();
    }
    out.connect(this.master);
    return out;
  }

  /** Car horn while held: two detuned square tones through a horn-ish bandpass. */
  horn(on) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (!this.hornGain) {
      this.hornGain = ctx.createGain();
      this.hornGain.gain.value = 0;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 900;
      f.Q.value = 0.9;
      for (const hz of [415, 495]) {
        const o = ctx.createOscillator();
        o.type = 'square';
        o.frequency.value = hz;
        o.connect(f);
        o.start();
      }
      f.connect(this.hornGain).connect(this.master);
    }
    const t = ctx.currentTime;
    this.hornGain.gain.cancelScheduledValues(t);
    this.hornGain.gain.setTargetAtTime(on && !this.muted ? 0.11 : 0, t, on ? 0.012 : 0.03);
  }

  tick(on) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = on ? 2400 : 1700;
    f.Q.value = 4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random());
    src.stop(t + 0.05);
  }

  beep(freq = 1250, dur = 0.07, n = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + i * (dur + 0.05);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  crash(strength = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(1, 0.4 + strength * 0.3), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + 0.7);
  }
}
