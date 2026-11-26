// All sound is synthesised at runtime with the Web Audio API, so there are no
// audio files to ship or lose. Two buses (ambience, effects) feed the master
// volume of the THREE.AudioListener attached to the camera.
//   Ambience: outdoor wind + birdsong (muffled indoors), indoor room tone, and
//             positional loops for the living-room clock and the kitchen fridge.
//   Effects:  surface-dependent footsteps, door creak/latch/thud, light switches.
import * as THREE from 'three';

const SR_FALLBACK = 44100;

function noiseBuffer(ctx, seconds, color = 'white') {
  const sr = ctx.sampleRate || SR_FALLBACK;
  const buf = ctx.createBuffer(1, Math.floor(sr * seconds), sr);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1;
    if (color === 'brown') {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return buf;
}

// Small helper to render a one-shot into a buffer with a generator function.
function synth(ctx, seconds, fn) {
  const sr = ctx.sampleRate || SR_FALLBACK;
  const buf = ctx.createBuffer(1, Math.floor(sr * seconds), sr);
  const d = buf.getChannelData(0);
  const state = {};
  for (let i = 0; i < d.length; i++) d[i] = fn(i / sr, state);
  return buf;
}

function lowpass(alpha) {
  let y = 0;
  return (x) => (y += alpha * (x - y));
}

function footstepBuffer(ctx, surface, variant) {
  const params = {
    wood: { len: 0.16, lp: 0.12, thud: 90, body: 0.9, click: 0.25 },
    tile: { len: 0.12, lp: 0.45, thud: 130, body: 0.5, click: 0.6 },
    carpet: { len: 0.14, lp: 0.05, thud: 70, body: 0.7, click: 0.0 },
    grass: { len: 0.22, lp: 0.3, thud: 60, body: 0.3, click: 0.0, crunch: true },
    stone: { len: 0.13, lp: 0.3, thud: 110, body: 0.6, click: 0.35, crunch: true },
  }[surface];
  const f = lowpass(params.lp * (0.85 + variant * 0.12));
  const thud = params.thud * (0.9 + variant * 0.1);
  return synth(ctx, params.len, (t) => {
    const envN = Math.exp(-t * (params.crunch ? 22 : 45));
    let n = f(Math.random() * 2 - 1) * envN;
    if (params.crunch) n *= 0.6 + 0.4 * Math.sin(t * 900 + Math.random());
    const body = Math.sin(2 * Math.PI * thud * t) * Math.exp(-t * 38) * params.body;
    const click = t < 0.004 ? (Math.random() * 2 - 1) * params.click : 0;
    return (n * 1.6 + body + click) * 0.6;
  });
}

function clockBuffer(ctx) {
  // two-second loop: tick at 0s, tock at 1s
  return synth(ctx, 2, (t) => {
    const local = t % 1;
    const pitch = t < 1 ? 3200 : 2500;
    return Math.sin(2 * Math.PI * pitch * local) * Math.exp(-local * 260) * 0.5 +
      (local < 0.002 ? (Math.random() * 2 - 1) * 0.4 : 0);
  });
}

function humBuffer(ctx) {
  const f = lowpass(0.02);
  return synth(ctx, 4, (t) => {
    const wob = 1 + 0.08 * Math.sin(2 * Math.PI * 0.25 * t);
    return (Math.sin(2 * Math.PI * 50 * t) * 0.35 + Math.sin(2 * Math.PI * 100 * t) * 0.25 +
      Math.sin(2 * Math.PI * 150 * t) * 0.08) * wob * 0.5 + f(Math.random() * 2 - 1) * 0.6;
  });
}

export class AudioSystem {
  constructor(listener) {
    this.listener = listener;
    this.ctx = listener.context;
    this.ready = false;
    this.muted = false;
    this.volumes = { master: 0.8, ambience: 0.7, effects: 0.8 };
    this.indoor = false;
    this._nextBird = 0;
  }

  // Must run from a user gesture (browser autoplay policy).
  async start(anchors) {
    if (this.ready) return;
    await this.ctx.resume();
    const ctx = this.ctx;
    const out = this.listener.getInput();

    this.ambBus = ctx.createGain();
    this.fxBus = ctx.createGain();
    this.ambBus.connect(out);
    this.fxBus.connect(out);

    // Outdoor bed: wind through a moving band-pass, plus birds, both behind a low-pass
    // that closes when the player is indoors.
    this.outdoorFilter = ctx.createBiquadFilter();
    this.outdoorFilter.type = 'lowpass';
    this.outdoorFilter.frequency.value = 18000;
    this.outdoorGain = ctx.createGain();
    this.outdoorFilter.connect(this.outdoorGain).connect(this.ambBus);

    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer(ctx, 6, 'brown');
    wind.loop = true;
    const windBp = ctx.createBiquadFilter();
    windBp.type = 'bandpass';
    windBp.frequency.value = 500;
    windBp.Q.value = 0.6;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain).connect(windBp.frequency);
    const windGain = ctx.createGain();
    windGain.gain.value = 0.22;
    wind.connect(windBp).connect(windGain).connect(this.outdoorFilter);
    wind.start();
    lfo.start();

    this.birdBus = ctx.createGain();
    this.birdBus.gain.value = 0.14;
    this.birdBus.connect(this.outdoorFilter);

    // Indoor room tone
    const tone = ctx.createBufferSource();
    tone.buffer = noiseBuffer(ctx, 5, 'brown');
    tone.loop = true;
    const toneLp = ctx.createBiquadFilter();
    toneLp.type = 'lowpass';
    toneLp.frequency.value = 220;
    this.roomTone = ctx.createGain();
    this.roomTone.gain.value = 0;
    tone.connect(toneLp).connect(this.roomTone).connect(this.ambBus);
    tone.start();

    // Positional loops
    const positional = (obj, offset, buffer, vol, ref) => {
      if (!obj) return;
      const pa = new THREE.PositionalAudio(this.listener);
      pa.setBuffer(buffer);
      pa.setLoop(true);
      pa.setRefDistance(ref);
      pa.setRolloffFactor(1.6);
      pa.setDistanceModel('inverse');
      pa.setVolume(vol);
      pa.position.copy(offset);
      pa.gain.disconnect();
      pa.gain.connect(this.ambBus);
      obj.add(pa);
      pa.play();
    };
    positional(anchors.clock?.object, anchors.clock?.offset, clockBuffer(ctx), 0.55, 0.8);
    positional(anchors.fridge?.object, anchors.fridge?.offset, humBuffer(ctx), 0.35, 1.0);

    // Footstep variants per surface
    this.steps = {};
    for (const s of ['wood', 'tile', 'carpet', 'grass', 'stone']) {
      this.steps[s] = [0, 1, 2].map((v) => footstepBuffer(ctx, s, v));
    }
    this.ready = true;
    this.applyVolumes();
  }

  applyVolumes() {
    const v = this.volumes;
    this.listener.setMasterVolume(this.muted ? 0 : v.master);
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.ambBus.gain.setTargetAtTime(v.ambience, t, 0.05);
    this.fxBus.gain.setTargetAtTime(v.effects, t, 0.05);
  }

  setVolume(kind, value) {
    this.volumes[kind] = value;
    this.applyVolumes();
  }

  setMuted(m) {
    this.muted = m;
    this.applyVolumes();
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  // Called every frame with whether the listener is inside the house.
  update(indoor) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    if (indoor !== this.indoor) {
      this.indoor = indoor;
      this.outdoorFilter.frequency.setTargetAtTime(indoor ? 700 : 18000, t, 0.4);
      this.outdoorGain.gain.setTargetAtTime(indoor ? 0.35 : 1, t, 0.4);
      this.roomTone.gain.setTargetAtTime(indoor ? 0.06 : 0, t, 0.6);
    }
    if (t > this._nextBird) {
      this.chirp();
      this._nextBird = t + 1.2 + Math.random() * 4.5;
    }
  }

  chirp() {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.birdBus);
    const notes = 2 + Math.floor(Math.random() * 5);
    const base = 2400 + Math.random() * 2200;
    for (let i = 0; i < notes; i++) {
      const s = t0 + i * (0.09 + Math.random() * 0.05);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.3), s);
      o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.5), s + 0.06);
      g.gain.setValueAtTime(0.0001, s);
      g.gain.exponentialRampToValueAtTime(0.5, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, s + 0.08);
      o.connect(g).connect(pan);
      o.start(s);
      o.stop(s + 0.1);
    }
  }

  footstep(surface, speed) {
    if (!this.ready) return;
    const variants = this.steps[surface] || this.steps.wood;
    const src = this.ctx.createBufferSource();
    src.buffer = variants[Math.floor(Math.random() * variants.length)];
    src.playbackRate.value = 0.92 + Math.random() * 0.16;
    const g = this.ctx.createGain();
    g.gain.value = (speed > 2.5 ? 0.75 : 0.5) * (0.85 + Math.random() * 0.3);
    src.connect(g).connect(this.fxBus);
    src.start();
  }

  door(opening) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    // creak: a stick-slip sawtooth sweeping through a resonant band
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    const f0 = 70 + Math.random() * 30;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (opening ? 1.9 : 1.4), t + 0.35);
    o.frequency.linearRampToValueAtTime(f0 * 1.2, t + 0.6);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.65);
    o.connect(bp).connect(g).connect(this.fxBus);
    o.start(t);
    o.stop(t + 0.7);
    if (opening) this.latch(t);
  }

  // Short metallic latch click
  latch(t = this.ctx.currentTime) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = synth(ctx, 0.05, (tt) => (Math.random() * 2 - 1) * Math.exp(-tt * 160) + Math.sin(2 * Math.PI * 2100 * tt) * Math.exp(-tt * 90) * 0.4);
    const g = ctx.createGain();
    g.gain.value = 0.35;
    src.connect(g).connect(this.fxBus);
    src.start(t);
  }

  // Door meets the frame: low thud plus the latch
  doorClosed() {
    if (!this.ready) return;
    const ctx = this.ctx;
    const f = lowpass(0.04);
    const src = ctx.createBufferSource();
    src.buffer = synth(ctx, 0.3, (t) => f(Math.random() * 2 - 1) * Math.exp(-t * 18) * 3 + Math.sin(2 * Math.PI * 65 * t) * Math.exp(-t * 20) * 0.7);
    const g = ctx.createGain();
    g.gain.value = 0.6;
    src.connect(g).connect(this.fxBus);
    src.start();
    this.latch(ctx.currentTime + 0.02);
  }

  lightSwitch(on) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    const pitch = on ? 3000 : 2400;
    src.buffer = synth(ctx, 0.06, (t) => ((Math.random() * 2 - 1) * 0.6 + Math.sin(2 * Math.PI * pitch * t)) * Math.exp(-t * 220));
    const g = ctx.createGain();
    g.gain.value = 0.4;
    src.connect(g).connect(this.fxBus);
    src.start();
  }
}
