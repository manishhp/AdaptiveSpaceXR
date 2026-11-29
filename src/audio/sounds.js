// Offline synthesis of every one-shot sound into AudioBuffers (cached by the
// audio system). Pure JS DSP: noise, oscillators, RBJ biquads, envelopes,
// Karplus-Strong strings and an additive piano model. No audio files.

const TAU = Math.PI * 2;
const rnd = () => Math.random() * 2 - 1;

// RBJ biquad for offline use
class BQ {
  constructor(type, f, q, sr) { this.sr = sr; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(type, f, q); }
  set(type, f, q = 0.707) {
    const w = TAU * Math.min(f, this.sr * 0.45) / this.sr, cs = Math.cos(w), al = Math.sin(w) / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0; }
    else { b0 = al; b1 = 0; b2 = -al; } // band-pass (0 dB peak)
    a0 = 1 + al; a1 = -2 * cs; a2 = 1 - al;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    this.type = type;
    return this;
  }
  p(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

function gen(ac, seconds, fn, channels = 1) {
  const sr = ac.sampleRate;
  const len = Math.max(1, Math.floor(sr * seconds));
  const buf = ac.createBuffer(channels, len, sr);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = fn(i / sr, i);
  // de-click tail + normalise peaks above 1
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  const g = peak > 0.98 ? 0.98 / peak : 1;
  const fade = Math.min(len, Math.floor(sr * 0.01));
  for (let i = 0; i < len; i++) {
    let v = d[i] * g;
    if (i > len - fade) v *= (len - i) / fade;
    d[i] = v;
  }
  for (let c = 1; c < channels; c++) buf.getChannelData(c).set(d);
  return buf;
}

const ad = (t, a, decay) => (t < a ? t / a : Math.exp(-(t - a) * decay));
const sq = (x) => (x % 1 < 0.5 ? 1 : -1);

// ---------------------------------------------------------------- building blocks
function tone(f, t) { return Math.sin(TAU * f * t); }

function bell(ac, freqs, dur, decays, amp = 0.5) {
  return gen(ac, dur, (t) => {
    let s = 0;
    for (let k = 0; k < freqs.length; k++) s += tone(freqs[k], t) * Math.exp(-t * decays[k]) / (k + 1);
    return s * amp * Math.min(1, t / 0.003);
  });
}

function noiseHit(ac, dur, type, f, q, decay, amp = 0.7, attack = 0.002) {
  const sr = ac.sampleRate;
  const bq = new BQ(type, f, q, sr);
  return gen(ac, dur, (t) => bq.p(rnd()) * ad(t, attack, decay) * amp);
}

function thud(ac, f0, f1, dur, decay, noiseAmt = 0.3, lp = 400) {
  const bq = new BQ('lp', lp, 0.7, ac.sampleRate);
  let ph = 0;
  return gen(ac, dur, (t) => {
    const f = f1 + (f0 - f1) * Math.exp(-t * 30);
    ph += TAU * f / ac.sampleRate;
    return (Math.sin(ph) + bq.p(rnd()) * noiseAmt * 3) * Math.exp(-t * decay) * 0.8;
  });
}

function seq(ac, dur, events, voice) {
  // events: [time, ...args]; voice(t - time, ...args) -> sample
  return gen(ac, dur, (t) => {
    let s = 0;
    for (const e of events) if (t >= e[0]) s += voice(t - e[0], ...e.slice(1));
    return s;
  });
}

// ---------------------------------------------------------------- instruments
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function piano(ac, midi) {
  const f0 = midiHz(midi);
  const dur = Math.max(1.4, Math.min(4.2, 4.5 - (midi - 40) * 0.05));
  const B = 0.00025 + Math.max(0, midi - 60) * 0.00002; // inharmonicity
  const parts = [];
  for (let n = 1; n <= 10; n++) {
    const f = n * f0 * Math.sqrt(1 + B * n * n);
    if (f > 9000) break;
    const amp = Math.pow(n, -1.15) * (n === 1 ? 1 : 0.9) * (1 + 0.6 * Math.sin(n * 1.7)); // hammer position comb
    const dec = (0.55 + n * 0.45) * (1 + (midi - 50) * 0.02);
    parts.push([f, Math.abs(amp), Math.max(0.3, dec)]);
  }
  const detune = [0.99935, 1.00065];
  const sr = ac.sampleRate;
  // phasor oscillators (rotation recurrences) + multiplicative decays: no per-sample sin/exp
  const osc = [];
  for (const [f, a, d] of parts) {
    for (let k = 0; k < 2; k++) {
      const w = TAU * f * detune[k] / sr;
      osc.push({ c: Math.cos(k), s: Math.sin(k), cr: Math.cos(w), sr: Math.sin(w), a: a * 0.5, e1: 0.75, e2: 0.25, k1: Math.exp(-d / sr), k2: Math.exp(-d * 0.18 / sr) });
    }
  }
  const ham = new BQ('bp', Math.min(5000, f0 * 6), 0.8, sr);
  const hk = Math.exp(-90 / sr);
  let he = 0.35;
  return gen(ac, dur, (t) => {
    let s = 0;
    for (let n = 0; n < osc.length; n++) {
      const o = osc[n];
      const c = o.c * o.cr - o.s * o.sr;
      o.s = o.s * o.cr + o.c * o.sr;
      o.c = c;
      o.e1 *= o.k1; o.e2 *= o.k2;
      s += o.s * o.a * (o.e1 + o.e2);
    }
    const hammer = ham.p(rnd()) * he;
    he *= hk;
    return (s * 0.45 + hammer) * Math.min(1, t / 0.0025);
  });
}

export function guitar(ac, midi) {
  const sr = ac.sampleRate;
  const f0 = midiHz(midi);
  const N = Math.max(2, Math.round(sr / f0));
  const ring = new Float32Array(N);
  const pick = new BQ('lp', 3500, 0.7, sr);
  for (let i = 0; i < N; i++) ring[i] = pick.p(rnd()) * 1.4;
  let idx = 0, prev = 0;
  const damp = 0.996 - Math.max(0, midi - 52) * 0.0004;
  const body1 = new BQ('bp', 110, 3, sr), body2 = new BQ('bp', 230, 2.5, sr), air = new BQ('hp', 80, 0.7, sr);
  return gen(ac, 3.2, () => {
    const cur = ring[idx];
    const nxt = ring[(idx + 1) % N];
    const v = damp * 0.5 * (cur + nxt);
    ring[idx] = v * 0.7 + prev * 0.3 * damp; // slight extra damping of highs
    prev = v;
    idx = (idx + 1) % N;
    const out = cur + body1.p(cur) * 0.6 + body2.p(cur) * 0.4;
    return air.p(out) * 0.5;
  });
}

export function drum(ac, kind) {
  const sr = ac.sampleRate;
  if (kind === 'kick') {
    let ph = 0;
    return gen(ac, 0.6, (t) => {
      const f = 45 + 110 * Math.exp(-t * 28);
      ph += TAU * f / sr;
      const click = t < 0.004 ? rnd() * 0.5 : 0;
      return (Math.tanh(Math.sin(ph) * 1.6) * Math.exp(-t * 7) + click) * 0.9;
    });
  }
  if (kind === 'snare') {
    const hp = new BQ('hp', 1200, 0.7, sr), bp = new BQ('bp', 3500, 0.8, sr);
    return gen(ac, 0.45, (t) => {
      const body = (Math.sin(TAU * 185 * t) + Math.sin(TAU * 330 * t) * 0.5) * Math.exp(-t * 25);
      const n = rnd();
      const wires = (hp.p(n) * 0.7 + bp.p(n) * 0.6) * Math.exp(-t * 13);
      return (body * 0.55 + wires) * 0.75;
    });
  }
  if (kind === 'hat') {
    const hp = new BQ('hp', 7000, 0.8, sr);
    const fr = [205.3, 304.4, 369.6, 522.7, 540, 800];
    return gen(ac, 0.18, (t) => {
      let m = 0;
      for (const f of fr) m += sq(f * 9.2 * t);
      return hp.p(m / 6 * 0.6 + rnd() * 0.5) * Math.exp(-t * 38) * 0.7;
    });
  }
  if (kind === 'tom') {
    let ph = 0;
    return gen(ac, 0.7, (t) => {
      const f = 95 + 60 * Math.exp(-t * 16);
      ph += TAU * f / sr;
      return (Math.sin(ph) * Math.exp(-t * 6) + rnd() * 0.15 * Math.exp(-t * 40)) * 0.85;
    });
  }
  // crash
  const hp = new BQ('hp', 4000, 0.6, sr), bp = new BQ('bp', 6500, 0.5, sr);
  const fr = [263, 400, 421, 474, 587, 845, 1023, 1310];
  return gen(ac, 3.0, (t) => {
    let m = 0;
    for (const f of fr) m += sq(f * 5.1 * t + Math.sin(t * f * 0.01));
    const n = rnd();
    return (hp.p(m / 8 * 0.5 + n * 0.6) * 0.8 + bp.p(n) * 0.4) * (Math.exp(-t * 1.4) * 0.85 + Math.exp(-t * 12) * 0.4) * 0.7;
  });
}

// ---------------------------------------------------------------- footsteps
const STEP = {
  stone: { lp: 2200, thud: 110, body: 0.5, click: 0.4, decay: 40, crunch: 0.2, len: 0.14 },
  wood: { lp: 900, thud: 85, body: 0.95, click: 0.25, decay: 32, crunch: 0, len: 0.18 },
  tile: { lp: 3800, thud: 140, body: 0.4, click: 0.75, decay: 48, crunch: 0, len: 0.12 },
  carpet: { lp: 420, thud: 70, body: 0.6, click: 0, decay: 30, crunch: 0, len: 0.15 },
  grass: { lp: 2600, thud: 60, body: 0.25, click: 0, decay: 18, crunch: 0.75, len: 0.24 },
  gravel: { lp: 4200, thud: 75, body: 0.25, click: 0, decay: 16, crunch: 1.2, len: 0.26 },
  rubber: { lp: 700, thud: 95, body: 0.7, click: 0.05, decay: 36, crunch: 0, len: 0.14, squeak: true },
  metal: { lp: 3000, thud: 130, body: 0.5, click: 0.5, decay: 30, crunch: 0, len: 0.3, ring: true },
  water: { lp: 1800, thud: 60, body: 0.2, click: 0, decay: 12, crunch: 0, len: 0.3, splash: true },
};

export function footstep(ac, surface, variant) {
  const p = STEP[surface] || STEP.stone;
  const sr = ac.sampleRate;
  const lp = new BQ('lp', p.lp * (0.85 + variant * 0.1), 0.8, sr);
  const bp = new BQ('bp', 900 + variant * 300, 1.5, sr);
  const thudF = p.thud * (0.92 + variant * 0.06);
  const grains = [];
  if (p.crunch) for (let i = 0; i < 26; i++) grains.push([Math.random() * p.len * 0.7, 0.3 + Math.random()]);
  return gen(ac, p.len + (p.ring ? 0.2 : 0), (t) => {
    // heel then toe
    const heel = ad(t, 0.002, p.decay);
    const toe = t > 0.045 ? ad(t - 0.045, 0.002, p.decay * 1.2) * 0.55 : 0;
    const e = heel + toe;
    let s = lp.p(rnd()) * e * 0.9;
    s += Math.sin(TAU * thudF * t) * Math.exp(-t * 35) * p.body;
    if (p.click && t < 0.006) s += rnd() * p.click;
    if (p.crunch) for (const [g0, a] of grains) { const d = t - g0; if (d > 0 && d < 0.012) s += rnd() * a * p.crunch * Math.exp(-d * 400) * 0.5; }
    if (p.squeak) s += Math.sin(TAU * (1800 + 400 * Math.sin(t * 60)) * t) * Math.exp(-((t - 0.05) ** 2) * 6000) * 0.12;
    if (p.ring) s += (Math.sin(TAU * 1150 * t) + Math.sin(TAU * 2730 * t) * 0.5) * Math.exp(-t * 14) * 0.18;
    if (p.splash) s = bp.p(rnd()) * (ad(t, 0.01, 10) + 0.5 * ad(Math.max(0, t - 0.06), 0.01, 14)) * 1.2 + s * 0.3;
    return s * 0.7;
  });
}
export const SURFACES = Object.keys(STEP);

// ---------------------------------------------------------------- one-shots
function chime(ac, notes, spacing, dur = 1.6, amp = 0.35) {
  return seq(ac, dur + notes.length * spacing, notes.map((m, i) => [i * spacing, midiHz(m)]), (t, f) =>
    (Math.sin(TAU * f * t) + Math.sin(TAU * f * 2.0 * t) * 0.3 + Math.sin(TAU * f * 3.01 * t) * 0.12) * Math.exp(-t * 3.2) * Math.min(1, t / 0.004) * amp);
}

function sweepNoise(ac, dur, f0, f1, q, amp, envFn) {
  const sr = ac.sampleRate;
  const bq = new BQ('bp', f0, q, sr);
  let i = 0;
  return gen(ac, dur, (t) => {
    if ((i++ & 31) === 0) bq.set('bp', f0 * Math.pow(f1 / f0, t / dur), q);
    return bq.p(rnd()) * envFn(t) * amp;
  });
}

function latchClick(t, f = 2100) { return (rnd() * Math.exp(-t * 180) + Math.sin(TAU * f * t) * Math.exp(-t * 90) * 0.4); }

function liquid(ac, dur, rate, fLo, fHi, amp, envFn = () => 1) {
  // bubbles: many short resonant chirps
  const bubbles = [];
  for (let k = 0; k < dur * rate; k++) bubbles.push([Math.random() * dur, fLo + Math.random() * (fHi - fLo), 0.02 + Math.random() * 0.04]);
  bubbles.sort((a, b) => a[0] - b[0]);
  let lo = 0;
  return gen(ac, dur, (t) => {
    let s = 0;
    while (lo < bubbles.length && bubbles[lo][0] + 0.07 < t) lo++;
    for (let k = lo; k < bubbles.length; k++) {
      const [s0, f, l] = bubbles[k];
      const d = t - s0;
      if (d < 0) break;
      if (d < l) s += Math.sin(TAU * f * (1 + d * 18) * d) * Math.sin(Math.PI * d / l);
    }
    return s * amp * envFn(t);
  });
}

function rumble(ac, dur, lp, amp, envFn) {
  const bq = new BQ('lp', lp, 0.6, ac.sampleRate);
  const bq2 = new BQ('lp', lp, 0.6, ac.sampleRate);
  return gen(ac, dur, (t) => bq2.p(bq.p(rnd())) * envFn(t) * amp);
}

function motor(ac, dur, f, amp, envFn, harmonics = 4, noise = 0.2) {
  const lp = new BQ('lp', f * 8, 0.7, ac.sampleRate);
  return gen(ac, dur, (t) => {
    let s = 0;
    for (let k = 1; k <= harmonics; k++) s += Math.sin(TAU * f * k * t + k) / k;
    return lp.p(s + rnd() * noise) * envFn(t) * amp;
  });
}

export const RECIPES = {
  click: (ac) => gen(ac, 0.04, (t) => (Math.sin(TAU * 2400 * t) * 0.6 + rnd() * 0.3) * Math.exp(-t * 260) * 0.6),
  uiOpen: (ac) => seq(ac, 0.45, [[0, 660], [0.06, 990]], (t, f) => Math.sin(TAU * f * t) * ad(t, 0.006, 14) * 0.28),
  uiClose: (ac) => seq(ac, 0.45, [[0, 880], [0.06, 587]], (t, f) => Math.sin(TAU * f * t) * ad(t, 0.006, 16) * 0.26),
  select: (ac) => gen(ac, 0.18, (t) => (Math.sin(TAU * 1320 * t) + Math.sin(TAU * 1980 * t) * 0.4) * ad(t, 0.003, 30) * 0.3),
  whoosh: (ac) => sweepNoise(ac, 0.6, 300, 2400, 1.2, 1.4, (t) => Math.sin(Math.PI * Math.min(1, t / 0.6)) ** 2),
  sparkle: (ac) => seq(ac, 1.2, [0, 0.05, 0.1, 0.16, 0.23, 0.3].map((s, i) => [s, midiHz(84 + [0, 4, 7, 12, 16, 19][i])]),
    (t, f) => (Math.sin(TAU * f * t) + Math.sin(TAU * f * 2.76 * t) * 0.3) * ad(t, 0.002, 7) * 0.16),
  hammer: (ac) => seq(ac, 0.9, [[0], [0.32]], (t) => (Math.sin(TAU * 180 * t) * Math.exp(-t * 40) + rnd() * Math.exp(-t * 70) * 0.8 + Math.sin(TAU * 2350 * t) * Math.exp(-t * 18) * 0.25) * 0.6),
  saw: (ac) => { const bp = new BQ('bp', 2600, 1.4, ac.sampleRate); return gen(ac, 1.4, (t) => { const strokes = Math.abs(Math.sin(t * Math.PI * 4.2)); return bp.p(rnd()) * strokes * (0.6 + 0.4 * sq(t * 180)) * 1.1; }); },
  drill: (ac) => { const bp = new BQ('bp', 1800, 2, ac.sampleRate); return gen(ac, 1.3, (t) => { const ramp = Math.min(1, t / 0.15) * (t > 1.15 ? Math.max(0, (1.3 - t) / 0.15) : 1); const f = 160 + 60 * Math.min(1, t * 3); return (Math.sin(TAU * f * t) * 0.4 + sq(f * 2 * t) * 0.15 + bp.p(rnd()) * 0.5) * ramp * 0.6; }); },
  dust: (ac) => rumble(ac, 0.9, 700, 2.2, (t) => ad(t, 0.04, 4.5)),
  success: (ac) => chime(ac, [72, 76, 79, 84], 0.09, 1.4, 0.3),
  unlock: (ac) => { const a = chime(ac, [67, 74, 79, 86], 0.11, 1.6, 0.3); const d = a.getChannelData(0); for (let i = 0; i < 3000; i++) d[i] += latchClick(i / ac.sampleRate) * 0.4; return a; },
  door: (ac) => { const bp = new BQ('bp', 1100, 6, ac.sampleRate); let ph = 0; return gen(ac, 0.8, (t) => { const f0 = 80 * (1 + 0.8 * Math.min(1, t / 0.35)) * (1 + 0.04 * Math.sin(t * 90)); ph += f0 / ac.sampleRate; const creak = bp.p((ph % 1) * 2 - 1) * ad(t, 0.05, 5) * 1.2; return creak + latchClick(t) * 0.5; }); },
  doorClose: (ac) => { const lp = new BQ('lp', 300, 0.7, ac.sampleRate); return gen(ac, 0.45, (t) => (lp.p(rnd()) * 3 * Math.exp(-t * 18) + Math.sin(TAU * 62 * t) * Math.exp(-t * 20) * 0.8 + (t > 0.03 ? latchClick(t - 0.03) * 0.4 : 0)) * 0.7); },
  slide: (ac) => { const lp = new BQ('bp', 500, 0.8, ac.sampleRate); return gen(ac, 1.1, (t) => lp.p(rnd()) * Math.sin(Math.PI * t / 1.1) * (0.8 + 0.2 * Math.sin(t * 50)) * 1.4 + (t > 1.0 ? Math.sin(TAU * 90 * (t - 1)) * Math.exp(-(t - 1) * 30) * 0.4 : 0)); },
  lightOn: (ac) => gen(ac, 0.07, (t) => (rnd() * 0.6 + Math.sin(TAU * 3000 * t)) * Math.exp(-t * 220) * 0.45),
  lightOff: (ac) => gen(ac, 0.07, (t) => (rnd() * 0.6 + Math.sin(TAU * 2300 * t)) * Math.exp(-t * 220) * 0.42),
  tvOn: (ac) => gen(ac, 0.9, (t) => (Math.sin(TAU * 55 * t) * Math.exp(-t * 9) * 0.6 + Math.sin(TAU * 15700 * t) * 0.05 * Math.min(1, t * 4) + rnd() * Math.exp(-t * 30) * 0.3)),
  tvOff: (ac) => { let ph = 0; return gen(ac, 0.35, (t) => { ph += TAU * (1800 * Math.exp(-t * 14) + 60) / ac.sampleRate; return Math.sin(ph) * Math.exp(-t * 9) * 0.35; }); },
  fridgeOpen: (ac) => { const lp = new BQ('lp', 600, 0.7, ac.sampleRate); return gen(ac, 0.6, (t) => (lp.p(rnd()) * (t < 0.05 ? 2 : 0.4) * Math.exp(-t * 6) + Math.sin(TAU * 100 * t) * 0.08 * Math.min(1, t * 5)) * 0.8); },
  fridgeClose: (ac) => thud(ac, 120, 60, 0.4, 16, 0.5, 350),
  drawer: (ac) => { const bp = new BQ('bp', 800, 1.2, ac.sampleRate); return gen(ac, 0.55, (t) => bp.p(rnd()) * (t < 0.4 ? Math.sin(Math.PI * t / 0.4) : 0) * 1.0 + (t > 0.4 ? Math.sin(TAU * 140 * (t - 0.4)) * Math.exp(-(t - 0.4) * 40) * 0.7 : 0)); },
  chop: (ac) => seq(ac, 0.5, [[0], [0.22]], (t) => (Math.sin(TAU * 240 * t) * Math.exp(-t * 60) + rnd() * Math.exp(-t * 120) * 0.6) * 0.7),
  sizzle: (ac) => { const hp = new BQ('hp', 3000, 0.7, ac.sampleRate); return gen(ac, 2.5, (t) => hp.p(rnd() * (Math.random() < 0.02 ? 4 : 0.5)) * 0.55 * Math.min(1, t * 4) * Math.min(1, (2.5 - t) * 4)); },
  boil: (ac) => liquid(ac, 2.5, 120, 200, 700, 0.35, (t) => Math.min(1, t * 3) * Math.min(1, (2.5 - t) * 3)),
  pour: (ac) => { const bp = new BQ('bp', 500, 4, ac.sampleRate); let i = 0; return gen(ac, 1.6, (t) => { if ((i++ & 63) === 0) bp.set('bp', 450 + t * 700, 5); return bp.p(rnd()) * Math.sin(Math.PI * t / 1.6) * 2.2; }); },
  coffee: (ac) => { const hp = new BQ('hp', 1500, 0.7, ac.sampleRate); const l = liquid(ac, 3, 60, 150, 500, 0.4).getChannelData(0); return gen(ac, 3, (t, i) => (l[i] + hp.p(rnd()) * 0.3 * Math.min(1, t)) * Math.min(1, (3 - t) * 3) + Math.sin(TAU * 120 * t) * 0.08); },
  microwave: (ac) => motor(ac, 2.5, 120, 0.4, (t) => Math.min(1, t * 8) * Math.min(1, (2.5 - t) * 8), 5, 0.15),
  ding: (ac) => bell(ac, [2600, 5200, 7020], 1.4, [3.5, 6, 9], 0.45),
  dishes: (ac) => seq(ac, 0.9, [[0, 2900], [0.12, 3600], [0.3, 2500], [0.42, 4100]], (t, f) => (Math.sin(TAU * f * t) + Math.sin(TAU * f * 2.3 * t) * 0.5 + rnd() * Math.exp(-t * 200)) * Math.exp(-t * 25) * 0.25),
  water: (ac) => { const bp = new BQ('bp', 1800, 0.6, ac.sampleRate); return gen(ac, 2, (t) => bp.p(rnd()) * 0.9 * Math.min(1, t * 6) * Math.min(1, (2 - t) * 4)); },
  splash: (ac) => { const bp = new BQ('bp', 1200, 0.7, ac.sampleRate); const l = liquid(ac, 0.9, 50, 300, 1400, 0.25).getChannelData(0); return gen(ac, 0.9, (t, i) => bp.p(rnd()) * ad(t, 0.01, 6) * 1.4 + l[i]); },
  shower: (ac) => { const hp = new BQ('hp', 900, 0.7, ac.sampleRate); return gen(ac, 3, (t) => hp.p(rnd()) * 0.6 * Math.min(1, t * 3) * Math.min(1, (3 - t) * 3)); },
  bath: (ac) => { const bp = new BQ('bp', 600, 0.7, ac.sampleRate); const l = liquid(ac, 3, 40, 200, 600, 0.25).getChannelData(0); return gen(ac, 3, (t, i) => (bp.p(rnd()) * 0.9 + l[i]) * Math.min(1, t * 3) * Math.min(1, (3 - t) * 3)); },
  toilet: (ac) => { const bp = new BQ('bp', 700, 0.8, ac.sampleRate); let i = 0; return gen(ac, 2.6, (t) => { if ((i++ & 63) === 0) bp.set('bp', 900 - t * 250, 1.2); return bp.p(rnd()) * ad(t, 0.08, 1.4) * 1.6 + (t < 0.05 ? latchClick(t) * 0.4 : 0); }); },
  pageTurn: (ac) => { const hp = new BQ('hp', 2500, 0.7, ac.sampleRate); return gen(ac, 0.4, (t) => hp.p(rnd()) * Math.sin(Math.PI * t / 0.4) ** 2 * (0.6 + 0.4 * Math.sin(t * 120)) * 0.6); },
  type: (ac) => seq(ac, 0.8, [0, 0.11, 0.19, 0.33, 0.41, 0.55, 0.64].map((s) => [s, 1800 + Math.random() * 900]), (t, f) => (rnd() * 0.6 + Math.sin(TAU * f * t)) * Math.exp(-t * 300) * 0.35),
  mouseClick: (ac) => gen(ac, 0.04, (t) => (rnd() * 0.5 + Math.sin(TAU * 4200 * t)) * Math.exp(-t * 400) * 0.35),
  bookThump: (ac) => thud(ac, 160, 90, 0.35, 22, 0.6, 600),
  treadmill: (ac) => { const lp = new BQ('lp', 500, 0.7, ac.sampleRate); return gen(ac, 2, (t) => { const step = (t * 2.6) % 1; return lp.p(rnd()) * 0.4 + Math.sin(TAU * 70 * t) * Math.exp(-step * 30) * 0.6 + Math.sin(TAU * 110 * t) * 0.06; }); },
  bike: (ac) => { const bp = new BQ('bp', 900, 3, ac.sampleRate); return gen(ac, 2, (t) => bp.p(rnd()) * (0.5 + 0.3 * Math.sin(TAU * 1.5 * t)) + Math.sin(TAU * 52 * t) * 0.05); },
  weights: (ac) => bell(ac, [520, 1310, 2120, 3500], 0.8, [8, 12, 16, 22], 0.6),
  yogaBell: (ac) => gen(ac, 6, (t) => { const fr = [220, 604, 1144, 1800]; let s = 0; fr.forEach((f, k) => { s += Math.sin(TAU * f * t + Math.sin(TAU * 3.1 * t) * 0.4) * Math.exp(-t * (0.5 + k * 0.5)) / (k + 1); }); return s * 0.45 * Math.min(1, t / 0.01); }),
  gulp: (ac) => { let ph = 0; return gen(ac, 0.25, (t) => { ph += TAU * (280 - t * 600) / ac.sampleRate; return Math.sin(ph) * Math.sin(Math.PI * t / 0.25) * 0.5; }); },
  swing: (ac) => { const bp = new BQ('bp', 1500, 8, ac.sampleRate); let ph = 0; return gen(ac, 1.2, (t) => { ph += (60 + 40 * Math.sin(t * 5)) / ac.sampleRate; return bp.p((ph % 1) * 2 - 1) * Math.sin(Math.PI * t / 1.2) * 1.2; }); },
  fountain: (ac) => liquid(ac, 2, 260, 400, 2400, 0.12, (t) => Math.min(1, t * 4) * Math.min(1, (2 - t) * 4)),
  reel: (ac) => seq(ac, 1.2, Array.from({ length: 28 }, (_, i) => [i * 0.04]), (t) => (rnd() * 0.4 + Math.sin(TAU * 3200 * t)) * Math.exp(-t * 500) * 0.35),
  fishBite: (ac) => { const l = liquid(ac, 0.6, 30, 300, 900, 0.4).getChannelData(0); let ph = 0; return gen(ac, 0.6, (t, i) => { ph += TAU * (900 * Math.exp(-t * 20) + 200) / ac.sampleRate; return Math.sin(ph) * Math.exp(-t * 18) * 0.5 + l[i]; }); },
  carDoor: (ac) => { const lp = new BQ('lp', 250, 0.7, ac.sampleRate); return gen(ac, 0.5, (t) => (lp.p(rnd()) * 3.5 * Math.exp(-t * 14) + Math.sin(TAU * 75 * t) * Math.exp(-t * 16) + latchClick(t, 1600) * 0.3) * 0.7); },
  engineStart: (ac) => { const lp = new BQ('lp', 900, 0.8, ac.sampleRate); let ph = 0; return gen(ac, 2.2, (t) => { const crank = t < 0.8; const f = crank ? 14 : 30 + 50 * Math.exp(-(t - 0.8) * 3) * Math.min(1, (t - 0.8) * 6); ph += f / ac.sampleRate; const pulse = Math.pow(Math.max(0, Math.sin(TAU * ph)), crank ? 6 : 2); return lp.p(pulse * 1.4 + rnd() * 0.15) * (crank ? 0.5 : 0.8) * Math.min(1, (2.2 - t) * 3); }); },
  engine: (ac) => { const lp = new BQ('lp', 700, 0.8, ac.sampleRate); let ph = 0; return gen(ac, 1.6, (t) => { ph += (32 + 40 * Math.sin(Math.PI * t / 1.6)) / ac.sampleRate; return lp.p(Math.pow(Math.max(0, Math.sin(TAU * ph)), 2) * 1.5 + rnd() * 0.1) * Math.min(1, t * 6) * Math.min(1, (1.6 - t) * 6) * 0.8; }); },
  boatEngine: (ac) => { const lp = new BQ('lp', 500, 0.8, ac.sampleRate); const bp = new BQ('bp', 900, 1, ac.sampleRate); let ph = 0; return gen(ac, 1.8, (t) => { ph += 24 / ac.sampleRate; return (lp.p(Math.pow(Math.max(0, Math.sin(TAU * ph)), 3) * 1.6) + bp.p(rnd()) * 0.25) * Math.min(1, t * 5) * Math.min(1, (1.8 - t) * 5) * 0.8; }); },
  horn: (ac) => { const lp = new BQ('lp', 2500, 0.7, ac.sampleRate); return gen(ac, 0.7, (t) => lp.p((sq(400 * t) + sq(500 * t)) * 0.3) * Math.min(1, t * 40) * Math.min(1, (0.7 - t) * 20)); },
  camera: (ac) => seq(ac, 0.25, [[0, 1], [0.09, 0.7]], (t, a) => (rnd() * Math.exp(-t * 120) + Math.sin(TAU * 1700 * t) * Math.exp(-t * 80) * 0.4) * a * 0.6),
  thunder: (ac) => {
    const sr = ac.sampleRate, lp = new BQ('lp', 180, 0.7, sr), lp2 = new BQ('lp', 900, 0.6, sr);
    const cracks = Array.from({ length: 14 }, () => [Math.random() * 1.2, 0.3 + Math.random()]);
    return gen(ac, 7, (t) => {
      let crack = 0;
      for (const [s0, a] of cracks) { const d = t - s0; if (d > 0 && d < 0.25) crack += rnd() * a * Math.exp(-d * 18); }
      const roll = lp.p(rnd()) * 4 * (ad(t, 0.15, 0.7) * (0.6 + 0.4 * Math.sin(t * 3.3) * Math.sin(t * 1.7)));
      return (roll + lp2.p(crack) * 1.2) * 0.9;
    });
  },
  rain: (ac) => { const hp = new BQ('hp', 1200, 0.7, ac.sampleRate); return gen(ac, 2, (t) => hp.p(rnd() * (Math.random() < 0.03 ? 3 : 0.6)) * 0.6 * Math.min(1, t * 4) * Math.min(1, (2 - t) * 4)); },
  birds: (ac) => seq(ac, 1.2, [[0, 3200], [0.12, 3800], [0.24, 3400], [0.4, 4200]], (t, f) => (t < 0.08 ? Math.sin(TAU * f * (1 + t * 3) * t) * Math.sin(Math.PI * t / 0.08) : 0) * 0.3),
  wind: (ac) => sweepNoise(ac, 2.5, 300, 700, 0.7, 1.4, (t) => Math.sin(Math.PI * t / 2.5)),
  river: (ac) => { const lp = new BQ('lp', 900, 0.6, ac.sampleRate); return gen(ac, 2, (t) => lp.p(rnd()) * 1.2 * Math.min(1, t * 3) * Math.min(1, (2 - t) * 3)); },
  // night insects: several crickets with pulsed 4.4-5 kHz carriers (seamless 4 s loop)
  crickets: (ac) => {
    const v = [[4500, 0.0, 1.0], [4870, 0.37, 0.6], [4310, 0.71, 0.45]];
    return gen(ac, 4, (t) => {
      let s = 0;
      for (const [f, off, a] of v) {
        const cyc = ((t + off) * 1.25) % 1;           // chirp every 0.8 s
        if (cyc < 0.24) {
          const pulse = Math.sin(Math.PI * ((cyc * 16.7) % 1)) ** 2; // 4 pulses per chirp
          s += Math.sin(TAU * f * t) * pulse * a;
        }
      }
      return s * 0.16;
    });
  },
  crowd: (ac) => { const b1 = new BQ('bp', 500, 3, ac.sampleRate), b2 = new BQ('bp', 1500, 3, ac.sampleRate); return gen(ac, 2, (t) => (b1.p(rnd()) * (0.6 + 0.4 * Math.sin(t * 13)) + b2.p(rnd()) * (0.5 + 0.5 * Math.sin(t * 7 + 1))) * 1.2 * Math.min(1, t * 3) * Math.min(1, (2 - t) * 3)); },
};

export function build(ac, name) {
  const [base, arg] = name.split(':');
  if (base === 'piano') return piano(ac, Number(arg) || 60);
  if (base === 'guitar') return guitar(ac, Number(arg) || 52);
  if (base === 'drum') return drum(ac, arg || 'kick');
  const r = RECIPES[base];
  return r ? r(ac) : null;
}
