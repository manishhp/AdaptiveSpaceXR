// Audio system (docs/ARCHITECTURE.md §11, ctx.audio). Everything is
// synthesised with the Web Audio API — no audio files.
//   buses: master <- ambience / effects / music
//   sfx(name, opts)    one-shots (buffers synthesised once, cached; see sounds.js)
//   loop(name, opts)   continuous sounds (live noise+filter graphs, engines, or a
//                      looping one-shot buffer), optionally spatial via PannerNode
//   footstep(surface, speed)
//   Ambience: birds by day near trees, crickets at night, wind, leaves, river
//   along z = -40, fountain, light/heavy rain + roof drumming, thunder, indoor
//   room tone; outdoor sounds are muffled by a low-pass when the camera is inside.
import * as THREE from 'three';
import { isIndoors, outdoor as OUT } from '../world/zones.js';
import { build, footstep as stepBuffer, SURFACES } from './sounds.js';

const AMBIENT = new Set(['thunder', 'rain', 'birds', 'wind', 'river', 'crowd', 'fountain', 'crickets']);
const MUSIC = /^(piano|guitar|drum):/;
const MAX_VOICES = 8;

// Live loop recipes: noise colour, filter chain, base gain, optional LFO.
const LOOPS = {
  rain: { noise: 'white', filters: [['highpass', 900, 0.6], ['lowpass', 9000, 0.6]], gain: 0.32, crackle: true },
  heavyRain: { noise: 'pink', filters: [['highpass', 300, 0.5], ['lowpass', 7000, 0.5]], gain: 0.42 },
  wind: { noise: 'brown', filters: [['bandpass', 480, 0.55]], gain: 0.9, lfo: { rate: 0.07, depth: 300, target: 'freq' }, lfo2: { rate: 0.13, depth: 0.35, target: 'gain' } },
  leaves: { noise: 'white', filters: [['highpass', 2600, 0.6], ['lowpass', 9000, 0.5]], gain: 0.09, lfo: { rate: 0.21, depth: 0.08, target: 'gain' } },
  river: { noise: 'pink', filters: [['lowpass', 1300, 0.5], ['highpass', 90, 0.5]], gain: 0.55, lfo: { rate: 0.11, depth: 0.12, target: 'gain' } },
  fountain: { noise: 'white', filters: [['bandpass', 1900, 0.45], ['highpass', 300, 0.5]], gain: 0.42, lfo: { rate: 2.7, depth: 0.06, target: 'gain' } },
  shower: { noise: 'white', filters: [['highpass', 700, 0.6], ['lowpass', 8000, 0.6]], gain: 0.35 },
  bath: { noise: 'pink', filters: [['bandpass', 600, 0.6]], gain: 0.5 },
  water: { noise: 'white', filters: [['bandpass', 1800, 0.7]], gain: 0.35 },
  sizzle: { noise: 'white', filters: [['highpass', 3500, 0.7]], gain: 0.16, crackle: true },
  roomtone: { noise: 'brown', filters: [['lowpass', 170, 0.6]], gain: 0.6 },
  roof: { noise: 'brown', filters: [['lowpass', 420, 0.6]], gain: 0.9 },
  crowd: { noise: 'pink', filters: [['bandpass', 650, 1.4]], gain: 0.5, lfo: { rate: 3.3, depth: 0.18, target: 'gain' }, lfo2: { rate: 0.4, depth: 200, target: 'freq' } },
};
const ENGINES = { engine: { f: 34, lp: 650, gain: 0.22 }, boatEngine: { f: 26, lp: 480, gain: 0.26 } };

function noiseBuffer(ac, color) {
  const len = ac.sampleRate * 4;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (color === 'pink') {
      b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    } else if (color === 'brown') {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w * 0.5;
  }
  // crossfade the ends for a seamless loop
  const fade = Math.floor(ac.sampleRate * 0.05);
  for (let i = 0; i < fade; i++) {
    const a = i / fade;
    d[i] = d[i] * a + d[len - fade + i] * (1 - a);
  }
  return buf;
}

const toVec = (p, out) => (p ? out.set(p.x || 0, p.y || 0, p.z || 0) : null);

export function installAudio(ctx) {
  const { bus } = ctx;
  let ac = null;
  const buses = {};
  const cache = new Map();
  const steps = new Map();
  const voices = new Map(); // name -> active count
  const noise = {};
  const handles = new Set();
  let muted = !!ctx.settings?.muted;
  let vols = { master: 0.8, ambience: 0.7, effects: 0.8, music: 0.6, ...pick(ctx.settings) };
  let outdoorIn, outdoorLP, outdoorGain;
  const amb = {}; // internal ambience loops
  let nextBird = 0, ambT = 0;
  const v3 = new THREE.Vector3(), fwd = new THREE.Vector3(), up = new THREE.Vector3();
  const listenerPos = new THREE.Vector3();

  function pick(s) {
    if (!s) return {};
    const o = {};
    for (const k of ['master', 'ambience', 'effects', 'music']) if (typeof s[k] === 'number') o[k] = s[k];
    return o;
  }

  function buffer(name) {
    if (!cache.has(name)) {
      let b = null;
      try { b = build(ac, name); } catch (err) { console.warn('[audio] synth failed', name, err); }
      cache.set(name, b);
    }
    return cache.get(name);
  }

  function busFor(name, opts) {
    if (opts?.bus === 'outdoor') return outdoorIn;
    if (opts?.bus && buses[opts.bus]) return buses[opts.bus];
    if (MUSIC.test(name)) return buses.music;
    if (name === 'thunder') return outdoorIn;
    if (AMBIENT.has(name)) return buses.ambience;
    return buses.effects;
  }

  function panner(pos, opts = {}) {
    const p = ac.createPanner();
    p.panningModel = ctx.quality === 'high' ? 'HRTF' : 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = opts.ref ?? 2.5;
    p.rolloffFactor = opts.rolloff ?? 1.1;
    p.maxDistance = 500;
    setPos(p, pos);
    return p;
  }
  function setPos(p, pos) {
    if (!pos) return;
    if (p.positionX) { p.positionX.value = pos.x || 0; p.positionY.value = pos.y || 0; p.positionZ.value = pos.z || 0; }
    else p.setPosition(pos.x || 0, pos.y || 0, pos.z || 0);
  }

  // ------------------------------------------------------------------ one-shots
  function sfx(name, opts = {}) {
    if (!ac || typeof name !== 'string') return null;
    const base = name.split(':')[0];
    const n = voices.get(base) || 0;
    if (n >= MAX_VOICES) return null;
    const buf = buffer(name);
    if (!buf) return null;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (opts.rate ?? 1) * (MUSIC.test(name) ? 1 : 0.96 + Math.random() * 0.08);
    const g = ac.createGain();
    g.gain.value = opts.volume ?? 1;
    src.connect(g);
    let out = g;
    if (opts.position) { const p = panner(opts.position, opts); g.connect(p); out = p; }
    out.connect(busFor(name, opts));
    voices.set(base, n + 1);
    src.onended = () => { voices.set(base, Math.max(0, (voices.get(base) || 1) - 1)); g.disconnect(); out.disconnect(); };
    src.start(ac.currentTime + (opts.delay || 0));
    return { stop() { try { src.stop(); } catch { /* already stopped */ } } };
  }

  function footstep(surface, speed = 1.5) {
    if (!ac) return;
    const s = SURFACES.includes(surface) ? surface : 'stone';
    if (!steps.has(s)) steps.set(s, [0, 1, 2, 3].map((v) => stepBuffer(ac, s, v)));
    const list = steps.get(s);
    const src = ac.createBufferSource();
    src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = 0.9 + Math.random() * 0.18 + Math.min(0.1, speed * 0.015);
    const g = ac.createGain();
    g.gain.value = (0.35 + Math.min(1, speed / 6) * 0.45) * (0.85 + Math.random() * 0.3);
    src.connect(g).connect(buses.effects);
    src.onended = () => g.disconnect();
    src.start();
  }

  // ------------------------------------------------------------------ loops
  function makeLoop(h) {
    const { name, opts } = h;
    const out = ac.createGain();
    out.gain.value = 0;
    const nodes = [];
    let freqParams = [];
    const spec = LOOPS[name];
    const eng = ENGINES[name];
    if (spec) {
      const src = ac.createBufferSource();
      src.buffer = noise[spec.noise];
      src.loop = true;
      let last = src;
      for (const [type, f, q] of spec.filters) {
        const bq = ac.createBiquadFilter();
        bq.type = type; bq.frequency.value = f; bq.Q.value = q;
        last.connect(bq); last = bq; nodes.push(bq);
        freqParams.push([bq.frequency, f]);
      }
      const level = ac.createGain();
      level.gain.value = spec.gain;
      last.connect(level).connect(out);
      for (const l of [spec.lfo, spec.lfo2]) {
        if (!l) continue;
        const o = ac.createOscillator(), og = ac.createGain();
        o.frequency.value = l.rate * (0.85 + Math.random() * 0.3);
        og.gain.value = l.target === 'gain' ? l.depth * spec.gain : l.depth;
        o.connect(og).connect(l.target === 'gain' ? level.gain : nodes[0].frequency);
        o.start(); nodes.push(o);
      }
      if (spec.crackle) {
        // sparse drops/pops on top
        const c = ac.createBufferSource();
        c.buffer = noise.crackle; c.loop = true;
        const cg = ac.createGain(); cg.gain.value = spec.gain * 0.9;
        c.connect(cg).connect(out);
        c.start(0, Math.random() * 3); nodes.push(c);
      }
      src.start(0, Math.random() * 3.5);
      nodes.push(src);
    } else if (eng) {
      const o1 = ac.createOscillator(), o2 = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain();
      o1.type = 'sawtooth'; o2.type = 'square';
      lp.type = 'lowpass'; lp.frequency.value = eng.lp; lp.Q.value = 1.2;
      const n = ac.createBufferSource(); n.buffer = noise.brown; n.loop = true;
      const ng = ac.createGain(); ng.gain.value = 0.25;
      o1.connect(lp); o2.connect(lp); n.connect(ng).connect(lp);
      g.gain.value = eng.gain;
      lp.connect(g).connect(out);
      o1.start(); o2.start(); n.start();
      nodes.push(o1, o2, n, lp);
      h.setEngine = (r) => {
        const t = ac.currentTime, f = eng.f * r;
        o1.frequency.setTargetAtTime(f, t, 0.08);
        o2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
        lp.frequency.setTargetAtTime(eng.lp * (0.7 + r * 0.5), t, 0.08);
      };
      h.setEngine(h.rate);
    } else if (name === 'birds') {
      h.birds = true; // scheduled chirps (see update)
    } else {
      const buf = buffer(name);
      if (buf) {
        const src = ac.createBufferSource();
        src.buffer = buf; src.loop = true;
        src.playbackRate.value = h.rate;
        src.connect(out);
        src.start(0, Math.random() * buf.duration);
        nodes.push(src);
        h.src = src;
      }
    }
    let dest = out;
    if (h.pos) { h.panner = panner(h.pos, opts); out.connect(h.panner); dest = h.panner; }
    dest.connect(busFor(name, opts));
    h.out = out; h.nodes = nodes; h.freqParams = freqParams;
    out.gain.setTargetAtTime(h.vol, ac.currentTime, opts.fade ?? 0.15);
  }

  function loop(name, opts = {}) {
    const h = {
      name, opts, vol: opts.volume ?? 1, rate: opts.rate ?? 1,
      pos: opts.position ? new THREE.Vector3(opts.position.x, opts.position.y, opts.position.z) : null,
      stopped: false,
    };
    const handle = {
      stop() {
        if (h.stopped) return;
        h.stopped = true;
        handles.delete(h);
        if (!h.out) return;
        const t = ac.currentTime;
        h.out.gain.setTargetAtTime(0, t, 0.12);
        setTimeout(() => {
          for (const n of h.nodes) { try { n.stop?.(); } catch { /* not started */ } n.disconnect(); }
          h.out.disconnect(); h.panner?.disconnect();
        }, 700);
      },
      setVolume(v) { h.vol = v; if (h.out) h.out.gain.setTargetAtTime(v, ac.currentTime, 0.1); },
      setRate(r) {
        h.rate = r;
        if (!ac) return;
        if (h.setEngine) h.setEngine(r);
        else if (h.src) h.src.playbackRate.setTargetAtTime(r, ac.currentTime, 0.1);
        else for (const [p, f] of h.freqParams || []) p.setTargetAtTime(f * r, ac.currentTime, 0.1);
      },
      setPosition(p) {
        if (!p) return;
        if (!h.pos) h.pos = new THREE.Vector3();
        h.pos.set(p.x, p.y, p.z);
        if (h.panner) setPos(h.panner, h.pos);
      },
      get playing() { return !h.stopped; },
    };
    h.handle = handle;
    handles.add(h);
    if (ac) makeLoop(h);
    return handle;
  }

  // ------------------------------------------------------------------ birds
  function chirp(pos) {
    const t0 = ac.currentTime + 0.02;
    const p = panner(pos, { ref: 6, rolloff: 1.3 });
    const g = ac.createGain();
    g.gain.value = 0.22;
    g.connect(p).connect(outdoorIn);
    const species = Math.floor(Math.random() * 4);
    const note = (s, f0, f1, len, amp, vib = 0) => {
      const o = ac.createOscillator(), e = ac.createGain();
      o.frequency.setValueAtTime(f0, s);
      o.frequency.exponentialRampToValueAtTime(f1, s + len);
      if (vib) {
        const l = ac.createOscillator(), lg = ac.createGain();
        l.frequency.value = vib; lg.gain.value = f0 * 0.12;
        l.connect(lg).connect(o.frequency); l.start(s); l.stop(s + len + 0.02);
      }
      e.gain.setValueAtTime(0.0001, s);
      e.gain.exponentialRampToValueAtTime(amp, s + Math.min(0.02, len * 0.3));
      e.gain.exponentialRampToValueAtTime(0.0001, s + len);
      o.connect(e).connect(g);
      o.start(s); o.stop(s + len + 0.02);
    };
    let end = t0;
    if (species === 0) { // trill
      const n = 6 + Math.floor(Math.random() * 8), f = 3800 + Math.random() * 1400;
      for (let i = 0; i < n; i++) { const s = t0 + i * 0.055; note(s, f, f * 1.25, 0.04, 0.5); end = s + 0.05; }
    } else if (species === 1) { // whistled phrase
      let s = t0;
      const f = 2100 + Math.random() * 900;
      for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
        const len = 0.12 + Math.random() * 0.18;
        note(s, f * (0.85 + Math.random() * 0.4), f * (0.8 + Math.random() * 0.6), len, 0.45);
        s += len + 0.05; end = s;
      }
    } else if (species === 2) { // warble
      const f = 2800 + Math.random() * 900;
      note(t0, f, f * 1.1, 0.45 + Math.random() * 0.3, 0.35, 28 + Math.random() * 12);
      end = t0 + 0.8;
    } else { // soft two-note dove call
      note(t0, 650, 600, 0.32, 0.5); note(t0 + 0.42, 560, 520, 0.5, 0.45);
      end = t0 + 1;
    }
    setTimeout(() => { g.disconnect(); p.disconnect(); }, (end - ac.currentTime + 0.3) * 1000);
  }

  function birdPosition() {
    const anchors = ctx.outdoor?.anchors?.birds;
    if (Array.isArray(anchors) && anchors.length) {
      const near = [];
      for (const a of anchors) {
        const dx = a.x - listenerPos.x, dz = a.z - listenerPos.z;
        if (dx * dx + dz * dz < 55 * 55) near.push(a);
      }
      if (near.length) {
        const a = near[Math.floor(Math.random() * near.length)];
        return v3.set(a.x + (Math.random() - 0.5) * 3, (a.y ?? 6) + Math.random() * 2, a.z + (Math.random() - 0.5) * 3);
      }
      return null;
    }
    const ang = Math.random() * Math.PI * 2, r = 10 + Math.random() * 25;
    return v3.set(listenerPos.x + Math.cos(ang) * r, 4 + Math.random() * 6, listenerPos.z + Math.sin(ang) * r);
  }

  // ------------------------------------------------------------------ start / volumes
  async function start() {
    if (ac) { if (ac.state !== 'running') await ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC({ latencyHint: 'interactive' });
    api.ctx = ac;
    api.listener = ac.listener;
    if (ac.state !== 'running') await ac.resume();
    noise.white = noiseBuffer(ac, 'white');
    noise.pink = noiseBuffer(ac, 'pink');
    noise.brown = noiseBuffer(ac, 'brown');
    noise.crackle = (() => {
      const b = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() < 0.0016 ? (Math.random() * 2 - 1) * 0.9 : d[i - 1] * 0.82 || 0;
      return b;
    })();

    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    buses.master = ac.createGain();
    buses.master.connect(comp).connect(ac.destination);
    for (const k of ['ambience', 'effects', 'music']) { buses[k] = ac.createGain(); buses[k].connect(buses.master); }
    outdoorIn = ac.createGain();
    outdoorLP = ac.createBiquadFilter();
    outdoorLP.type = 'lowpass'; outdoorLP.frequency.value = 20000; outdoorLP.Q.value = 0.5;
    outdoorGain = ac.createGain();
    outdoorIn.connect(outdoorLP).connect(outdoorGain).connect(buses.ambience);
    api.outdoor = outdoorIn;
    applyVolumes();

    // internal ambience beds (volumes driven in update)
    const mk = (name, o) => { const h = loop(name, { volume: 0, fade: 1, ...o }); return h; };
    amb.wind = mk('wind', { bus: 'outdoor' });
    amb.leaves = mk('leaves', { bus: 'outdoor' });
    amb.rain = mk('rain', { bus: 'outdoor' });
    amb.heavy = mk('heavyRain', { bus: 'outdoor' });
    amb.crickets = mk('crickets', { bus: 'outdoor' });
    amb.river = mk('river', { bus: 'outdoor', position: new THREE.Vector3(20, -0.8, OUT.river.zCenter + OUT.river.halfWidth), ref: 9, rolloff: 1 });
    const f = ctx.outdoor?.anchors?.fountain || OUT.fountain;
    amb.fountain = mk('fountain', { bus: 'outdoor', position: new THREE.Vector3(f.x, f.y ?? 0.9, f.z), ref: 3, rolloff: 1.2 });
    amb.roof = mk('roof', { bus: 'ambience' });
    amb.room = mk('roomtone', { bus: 'ambience' });
    for (const h of handles) if (!h.out) makeLoop(h);
    api.ready = true;

    // warm caches in idle time so the first piano key / footstep has no hitch
    const warm = ['click', 'uiOpen', 'uiClose', 'select', 'door', 'doorClose', 'lightOn', 'lightOff', 'sparkle', 'success'];
    for (let m = 48; m <= 84; m++) warm.push(`piano:${m}`);
    for (const d of ['kick', 'snare', 'hat', 'tom', 'crash']) warm.push(`drum:${d}`);
    for (let m = 40; m <= 76; m += 1) warm.push(`guitar:${m}`);
    let wi = 0;
    const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 250));
    const tick = (deadline) => {
      while (wi < warm.length && deadline.timeRemaining() > 6) buffer(warm[wi++]);
      if (wi < warm.length) idle(tick, { timeout: 4000 });
    };
    setTimeout(() => idle(tick, { timeout: 4000 }), 1500);
  }

  function applyVolumes() {
    if (!ac) return;
    const t = ac.currentTime;
    buses.master.gain.setTargetAtTime(muted ? 0 : vols.master, t, 0.05);
    buses.ambience.gain.setTargetAtTime(vols.ambience, t, 0.05);
    buses.effects.gain.setTargetAtTime(vols.effects, t, 0.05);
    buses.music.gain.setTargetAtTime(vols.music, t, 0.05);
  }

  // ------------------------------------------------------------------ frame update
  const fit = (h, v) => { if (h && Math.abs((h._v ?? -1) - v) > 0.005) { h._v = v; h.setVolume(v); } };
  let indoorState = null;

  function update(dt) {
    if (!ac || ac.state !== 'running') return;
    const cam = ctx.camera;
    cam.getWorldPosition(listenerPos);
    cam.getWorldDirection(fwd);
    up.setFromMatrixColumn(cam.matrixWorld, 1);
    const L = ac.listener;
    if (L.positionX) {
      L.positionX.value = listenerPos.x; L.positionY.value = listenerPos.y; L.positionZ.value = listenerPos.z;
      L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z;
      L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z;
    } else {
      L.setPosition(listenerPos.x, listenerPos.y, listenerPos.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }

    // river: a line source -> follow the nearest point on the water
    const R = OUT.river;
    amb.river?.setPosition(v3.set(listenerPos.x, R.waterY + 0.3, Math.min(R.zCenter + R.halfWidth, Math.max(R.zCenter - R.halfWidth, listenerPos.z))));

    ambT -= dt;
    if (ambT > 0) return;
    ambT = 0.1;
    const env = ctx.env || {};
    const indoor = isIndoors(listenerPos.x, listenerPos.y, listenerPos.z);
    const t = ac.currentTime;
    if (indoor !== indoorState) {
      indoorState = indoor;
      outdoorLP.frequency.setTargetAtTime(indoor ? 700 : 20000, t, 0.35);
      outdoorGain.gain.setTargetAtTime(indoor ? 0.42 : 1, t, 0.35);
    }
    const rain = env.rain || 0;
    const wind = env.wind ?? 0.25;
    const alt = env.sunAltitude ?? 0.5;
    const day = Math.min(1, Math.max(0, (alt + 0.05) / 0.2));
    const night = Math.min(1, Math.max(0, (-alt - 0.03) / 0.12));
    const high = listenerPos.y > 3 ? 1.35 : 1;
    fit(amb.wind, (0.05 + wind * 0.45) * high);
    fit(amb.leaves, (0.15 + wind * 0.9) * (1 - rain * 0.7) * (indoor ? 0.3 : 1));
    fit(amb.rain, Math.min(1, rain * 1.8) * (1 - Math.max(0, rain - 0.6)));
    fit(amb.heavy, Math.max(0, rain - 0.35) * 1.4);
    fit(amb.roof, indoor ? rain * 0.5 : 0);
    fit(amb.room, indoor ? 0.07 : 0);
    fit(amb.crickets, night * (1 - Math.min(1, rain * 3)) * 0.8);
    fit(amb.fountain, 0.9);
    fit(amb.river, 1);

    // birds: dawn chorus, quieter at noon, none at night / in rain
    const hour = env.hour ?? 12;
    const chorus = hour > 5 && hour < 9 ? 1.8 : 1;
    const birdy = day * (1 - Math.min(1, rain * 4)) * (env.weather === 'fog' ? 0.5 : 1);
    if (birdy > 0.05 && t > nextBird) {
      const pos = birdPosition();
      if (pos) chirp(pos);
      nextBird = t + (0.6 + Math.random() * 3.4) / (birdy * chorus);
    }
    for (const h of handles) if (h.birds && h.vol > 0.01 && birdy > 0.05 && Math.random() < 0.04 * h.vol) chirp(h.pos || listenerPos);
  }

  const api = {
    ctx: null, listener: null, buses, ready: false, outdoor: null,
    sfx, loop, footstep, start, update,
    setVolumes(s) { vols = { ...vols, ...pick(s) }; if (typeof s?.muted === 'boolean') muted = s.muted; applyVolumes(); },
    setMuted(m) { muted = !!m; applyVolumes(); },
    get muted() { return muted; },
  };
  ctx.audio = api;

  bus.on('sfx', (e) => {
    if (!e) return;
    if (typeof e === 'string') sfx(e);
    else sfx(e.name, e);
  });
  return { update };
}
