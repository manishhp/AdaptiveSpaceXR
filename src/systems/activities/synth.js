// Web Audio synthesis for SYSTEMS: instrument voices (electric piano, synth
// keyboard, vocal "la", plucks, soft drums) and a generative lounge / ambient
// music player. Everything routes into ctx.audio.buses.music (or a given node)
// through a shared echo + reverb send. No samples, no network.

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

let shared = null;

export function getSynth(ctx) {
  const ac = ctx.audio?.ctx;
  if (!ac) return null;
  if (shared && shared.ac === ac) return shared;
  shared = makeSynth(ctx, ac);
  return shared;
}

function impulse(ac, seconds = 2.4, decay = 2.6) {
  const len = Math.floor(ac.sampleRate * seconds);
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

function makeSynth(ctx, ac) {
  const out = ac.createGain();
  out.gain.value = 0.9;
  out.connect(ctx.audio.buses?.music || ac.destination);

  const verb = ac.createConvolver();
  verb.buffer = impulse(ac);
  const verbGain = ac.createGain();
  verbGain.gain.value = 0.28;
  verb.connect(verbGain).connect(out);

  const delay = ac.createDelay(1.5);
  delay.delayTime.value = 0.32;
  const fb = ac.createGain();
  fb.gain.value = 0.35;
  const dlp = ac.createBiquadFilter();
  dlp.type = 'lowpass';
  dlp.frequency.value = 2600;
  delay.connect(dlp).connect(fb).connect(delay);
  const delayOut = ac.createGain();
  delayOut.gain.value = 0.5;
  dlp.connect(delayOut).connect(out);

  let noiseBuf = null;
  const noise = () => {
    if (noiseBuf) return noiseBuf;
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  };

  // Connects a voice output to dry + sends.
  function route(node, dest, { rev = 0.25, echo = 0 } = {}) {
    node.connect(dest || out);
    if (rev) { const g = ac.createGain(); g.gain.value = rev; node.connect(g).connect(verb); }
    if (echo) { const g = ac.createGain(); g.gain.value = echo; node.connect(g).connect(delay); }
  }

  const api = {
    ac, out, verb, delay,
    now: () => ac.currentTime,
    midiHz,

    // Generic subtractive / FM-ish voice. type: 'epiano'|'saw'|'square'|'pad'|'bell'|'pluck'|'bass'|'sub'
    note(midi, { type = 'epiano', t = ac.currentTime, dur = 0.6, vel = 0.7, dest, rev, echo, detune = 0 } = {}) {
      const f = midiHz(midi);
      const g = ac.createGain();
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      const oscs = [];
      const mk = (wave, freq, det = 0, gain = 1) => {
        const o = ac.createOscillator();
        o.type = wave;
        o.frequency.value = freq;
        o.detune.value = det + detune;
        const og = ac.createGain();
        og.gain.value = gain;
        o.connect(og).connect(lp);
        oscs.push(o);
        return o;
      };
      let a = 0.005, rel = 0.4, peak = vel * 0.32, sus = 0.0;
      if (type === 'epiano') {
        mk('sine', f, 0, 1); mk('sine', f * 2, 3, 0.25); mk('triangle', f, -4, 0.35);
        // bell-ish tine
        const tine = mk('sine', f * 4.01, 0, 0.08);
        lp.frequency.value = 3200; a = 0.004; rel = 0.9; sus = 0.25;
        tine.frequency.setTargetAtTime(f * 4, t, 0.1);
      } else if (type === 'saw') {
        mk('sawtooth', f, -7, 0.6); mk('sawtooth', f, 7, 0.6);
        lp.frequency.setValueAtTime(400 + vel * 2600, t);
        lp.frequency.exponentialRampToValueAtTime(900, t + dur + 0.1);
        lp.Q.value = 4; a = 0.01; rel = 0.25; sus = 0.6; peak = vel * 0.16;
      } else if (type === 'square') {
        mk('square', f, 0, 0.5); mk('square', f * 0.5, 5, 0.25);
        lp.frequency.value = 2200; a = 0.005; rel = 0.18; sus = 0.5; peak = vel * 0.13;
      } else if (type === 'pad') {
        mk('sawtooth', f, -9, 0.4); mk('sawtooth', f, 9, 0.4); mk('triangle', f * 0.5, 0, 0.6);
        lp.frequency.value = 1300; lp.Q.value = 0.7; a = Math.min(0.9, dur * 0.4); rel = 1.6; sus = 0.8; peak = vel * 0.1;
      } else if (type === 'bell') {
        mk('sine', f, 0, 1); mk('sine', f * 2.76, 0, 0.35); mk('sine', f * 5.4, 0, 0.12);
        lp.frequency.value = 6000; a = 0.002; rel = 1.8; sus = 0.0; peak = vel * 0.22;
      } else if (type === 'pluck') {
        mk('triangle', f, 0, 1); mk('sawtooth', f, 4, 0.18);
        lp.frequency.setValueAtTime(3800, t);
        lp.frequency.exponentialRampToValueAtTime(500, t + 0.35);
        a = 0.002; rel = 0.5; sus = 0.0; peak = vel * 0.26;
      } else if (type === 'bass') {
        mk('sine', f, 0, 1); mk('triangle', f * 2, 0, 0.25);
        lp.frequency.value = 900; a = 0.008; rel = 0.18; sus = 0.6; peak = vel * 0.42;
      } else {
        mk('sine', f, 0, 1);
        lp.frequency.value = 4000;
      }
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + a);
      if (sus > 0) g.gain.setTargetAtTime(peak * sus, t + a, 0.25);
      else g.gain.setTargetAtTime(0.0001, t + a, rel * 0.35);
      const end = t + Math.max(dur, a + 0.02);
      g.gain.setTargetAtTime(0, end, rel * 0.3);
      lp.connect(g);
      route(g, dest, { rev: rev ?? 0.3, echo: echo ?? 0 });
      for (const o of oscs) { o.start(t); o.stop(end + rel * 2 + 0.1); }
      return {
        release(at = ac.currentTime) {
          g.gain.cancelScheduledValues(at);
          g.gain.setTargetAtTime(0, at, rel * 0.3);
          for (const o of oscs) { try { o.stop(at + rel * 2 + 0.1); } catch { /* already stopped */ } }
        },
      };
    },

    // Held note: returns release(); used by keyboard synth and vocal.
    hold(midi, opts = {}) {
      return api.note(midi, { ...opts, dur: 30 });
    },

    // Vocal "la": sawtooth + formant filters with an 'l' onset and vibrato.
    vocal(midi, { t = ac.currentTime, dur = 0.7, vel = 0.7, dest, hold = false } = {}) {
      const f = midiHz(midi);
      const src = ac.createOscillator();
      src.type = 'sawtooth';
      src.frequency.value = f;
      const vib = ac.createOscillator();
      vib.frequency.value = 5.2;
      const vibG = ac.createGain();
      vibG.gain.setValueAtTime(0, t);
      vibG.gain.linearRampToValueAtTime(f * 0.012, t + 0.35);
      vib.connect(vibG).connect(src.frequency);
      const mix = ac.createGain();
      mix.gain.value = 0;
      const formants = [[800, 1, 9], [1150, 0.5, 10], [2900, 0.25, 12]];
      for (const [freq, gain, q] of formants) {
        const bp = ac.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = q;
        // 'l' onset: formants start low and open into 'a'
        bp.frequency.setValueAtTime(freq * 0.45, t);
        bp.frequency.exponentialRampToValueAtTime(freq, t + 0.09);
        const g = ac.createGain();
        g.gain.value = gain * 3.2;
        src.connect(bp).connect(g).connect(mix);
      }
      const amp = vel * 0.5;
      mix.gain.setValueAtTime(0, t);
      mix.gain.linearRampToValueAtTime(amp, t + 0.05);
      const end = t + (hold ? 30 : dur);
      mix.gain.setTargetAtTime(0, end, 0.12);
      route(mix, dest, { rev: 0.45, echo: 0.55 });
      src.start(t); vib.start(t);
      src.stop(end + 1); vib.stop(end + 1);
      return {
        node: mix,
        release(at = ac.currentTime) {
          mix.gain.cancelScheduledValues(at);
          mix.gain.setTargetAtTime(0, at, 0.12);
          try { src.stop(at + 1); vib.stop(at + 1); } catch { /* stopped */ }
        },
      };
    },

    drum(kind, { t = ac.currentTime, vel = 0.7, dest } = {}) {
      const g = ac.createGain();
      route(g, dest, { rev: 0.12 });
      if (kind === 'kick') {
        const o = ac.createOscillator();
        o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.18);
        g.gain.setValueAtTime(vel * 0.7, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
        o.connect(g); o.start(t); o.stop(t + 0.4);
      } else {
        const n = ac.createBufferSource();
        n.buffer = noise();
        const f = ac.createBiquadFilter();
        if (kind === 'hat') { f.type = 'highpass'; f.frequency.value = 7500; }
        else if (kind === 'shaker') { f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 1.2; }
        else { f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.8; }
        const len = kind === 'hat' ? 0.05 : kind === 'shaker' ? 0.07 : 0.16;
        g.gain.setValueAtTime(vel * (kind === 'hat' ? 0.16 : kind === 'shaker' ? 0.1 : 0.3), t);
        g.gain.exponentialRampToValueAtTime(0.001, t + len);
        n.connect(f).connect(g); n.start(t); n.stop(t + len + 0.05);
        if (kind === 'snare' || kind === 'rim') {
          const o = ac.createOscillator();
          o.frequency.value = kind === 'rim' ? 820 : 190;
          const og = ac.createGain();
          og.gain.setValueAtTime(vel * 0.2, t);
          og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
          o.connect(og).connect(g); o.start(t); o.stop(t + 0.1);
        }
      }
    },

    // Wind / water texture for TV nature channel and similar.
    noiseBed(dest, { freq = 600, q = 0.6, gain = 0.05 } = {}) {
      const n = ac.createBufferSource();
      n.buffer = noise();
      n.loop = true;
      const f = ac.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = ac.createGain();
      g.gain.value = gain;
      n.connect(f).connect(g).connect(dest || out);
      n.start();
      return { filter: f, gain: g, stop() { try { n.stop(); } catch { /* stopped */ } g.disconnect(); } };
    },

    analyser() {
      const an = ac.createAnalyser();
      an.fftSize = 256;
      out.connect(an);
      return an;
    },
  };
  return api;
}

// ------------------------------------------------------------ generative tracks
// Chords as scale-degree midi offsets from the key root.
const PROG = {
  lounge: [[2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11], [9, 12, 16, 19]], // ii9 V13 Imaj7 vi7 feel
  ambient: [[0, 7, 12, 16], [5, 9, 12, 19], [9, 12, 16, 21], [7, 11, 14, 19]],
  jazz: [[2, 5, 9, 12], [7, 11, 14, 17], [0, 4, 7, 11], [0, 4, 7, 11]],
  piano: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]],
  focus: [[0, 3, 7, 10], [5, 8, 12, 15], [10, 14, 17, 21], [7, 10, 14, 17]],
  sunset: [[0, 4, 7, 14], [-3, 0, 4, 11], [5, 9, 12, 16], [7, 11, 14, 17]],
};

export const TRACKS = [
  { id: 'lounge', title: 'Golden Hour Lounge', artist: 'Estate Sessions', key: 50, bpm: 84, prog: 'lounge', lead: 'epiano', pad: 'pad', drums: 'lounge', scale: [0, 2, 4, 7, 9], color: '#d6b27c' },
  { id: 'ambient', title: 'Riverside Ambient', artist: 'Slow Water', key: 52, bpm: 64, prog: 'ambient', lead: 'bell', pad: 'pad', drums: null, scale: [0, 2, 4, 7, 9, 11], color: '#8fb3a6' },
  { id: 'jazz', title: 'Midnight Library Jazz', artist: 'The Study Trio', key: 53, bpm: 108, prog: 'jazz', lead: 'epiano', pad: null, drums: 'swing', scale: [0, 2, 3, 5, 7, 9, 10], color: '#b88ad6' },
  { id: 'piano', title: 'Morning Piano', artist: 'Glasshouse', key: 55, bpm: 76, prog: 'piano', lead: 'epiano', pad: null, drums: null, scale: [0, 2, 4, 7, 9], arp: true, color: '#e8d6b0' },
  { id: 'focus', title: 'Focus Flow', artist: 'Lo-fi Atelier', key: 48, bpm: 72, prog: 'focus', lead: 'pluck', pad: 'pad', drums: 'lofi', scale: [0, 3, 5, 7, 10], color: '#7fa7d9' },
  { id: 'sunset', title: 'Sunset Terrace', artist: 'Balcony Club', key: 49, bpm: 96, prog: 'sunset', lead: 'pluck', pad: 'pad', drums: 'house', scale: [0, 2, 4, 7, 9], color: '#e09a6a' },
];

// A generative player: schedules notes with a lookahead timer.
export function createMusicPlayer(ctx) {
  const syn = getSynth(ctx);
  const listeners = new Set();
  const st = { playing: false, index: 0, volume: 0.8, beat: 0, nextTime: 0, timer: null, bar: 0, gain: null, analyser: null };
  if (syn) {
    st.gain = syn.ac.createGain();
    st.gain.gain.value = st.volume;
    st.gain.connect(syn.out);
    st.analyser = syn.ac.createAnalyser();
    st.analyser.fftSize = 128;
    st.gain.connect(st.analyser);
  }
  const emit = () => { for (const fn of listeners) fn(api); };

  function scheduleBeat(t) {
    const tr = TRACKS[st.index];
    const spb = 60 / tr.bpm;
    const chord = PROG[tr.prog][st.bar % 4];
    const beatInBar = st.beat % 4;
    const root = tr.key;
    const d = st.gain;
    if (beatInBar === 0) {
      if (tr.pad) for (const n of chord) syn.note(root + n, { type: tr.pad, t, dur: spb * 3.8, vel: 0.55, dest: d, rev: 0.5 });
      syn.note(root - 12 + chord[0], { type: 'bass', t, dur: spb * 1.6, vel: 0.6, dest: d, rev: 0.05 });
      if (!tr.pad && !tr.arp) for (const n of chord) syn.note(root + n, { type: tr.lead, t: t + Math.random() * 0.02, dur: spb * 1.8, vel: 0.42, dest: d, rev: 0.35 });
    }
    if (tr.prog === 'jazz') { // walking bass
      const walk = [chord[0], chord[1], chord[2], chord[1] + 1][beatInBar];
      if (beatInBar) syn.note(root - 12 + walk, { type: 'bass', t, dur: spb * 0.9, vel: 0.5, dest: d, rev: 0.05 });
      if (beatInBar === 1 || beatInBar === 3) for (const n of chord) syn.note(root + n, { type: 'epiano', t: t + spb * 0.66, dur: spb * 0.4, vel: 0.3, dest: d });
    } else if (beatInBar === 2) {
      syn.note(root - 12 + chord[(st.bar + 1) % 2 ? 0 : 2], { type: 'bass', t, dur: spb * 0.9, vel: 0.45, dest: d, rev: 0.05 });
    }
    if (tr.arp) {
      for (let k = 0; k < 2; k++) {
        const n = chord[(beatInBar * 2 + k) % chord.length] + (k && beatInBar === 3 ? 12 : 0);
        syn.note(root + 12 + n, { type: 'epiano', t: t + k * spb / 2, dur: spb * 1.2, vel: 0.36 + Math.random() * 0.1, dest: d, rev: 0.4 });
      }
    }
    // melody fragments: sparse notes from the scale, phrase-shaped
    if (Math.random() < (tr.arp ? 0.2 : 0.42)) {
      const deg = tr.scale[Math.floor(Math.random() * tr.scale.length)];
      const off = Math.random() < 0.5 ? spb / 2 : 0;
      syn.note(root + 12 + deg + (Math.random() < 0.25 ? 12 : 0), { type: tr.lead, t: t + off, dur: spb * (0.5 + Math.random()), vel: 0.36, dest: d, echo: 0.35, rev: 0.35 });
    }
    // drums
    const dr = tr.drums;
    if (dr === 'lounge' || dr === 'lofi' || dr === 'house') {
      if (beatInBar === 0 || (dr === 'house') || (dr === 'lofi' && beatInBar === 2 && Math.random() < 0.6)) syn.drum('kick', { t, vel: dr === 'house' ? 0.55 : 0.5, dest: d });
      if (beatInBar === 1 || beatInBar === 3) syn.drum(dr === 'lounge' ? 'rim' : 'snare', { t, vel: 0.35, dest: d });
      syn.drum(dr === 'lounge' ? 'shaker' : 'hat', { t: t + spb / 2, vel: 0.4, dest: d });
      if (dr === 'house') syn.drum('hat', { t: t + spb * 0.5, vel: 0.5, dest: d });
    } else if (dr === 'swing') {
      syn.drum('hat', { t, vel: 0.35, dest: d });
      syn.drum('hat', { t: t + spb * 0.66, vel: 0.25, dest: d });
      if (beatInBar === 1 || beatInBar === 3) syn.drum('rim', { t, vel: 0.2, dest: d });
    }
    st.beat++;
    if (st.beat % 4 === 0) st.bar++;
    return spb;
  }

  function tick() {
    if (!syn || !st.playing) return;
    while (st.nextTime < syn.ac.currentTime + 0.25) st.nextTime += scheduleBeat(st.nextTime);
  }

  const api = {
    tracks: TRACKS,
    get playing() { return st.playing; },
    get index() { return st.index; },
    get track() { return TRACKS[st.index]; },
    get volume() { return st.volume; },
    get analyser() { return st.analyser; },
    available: !!syn,
    play(i) {
      if (!syn) return;
      if (typeof i === 'number') { st.index = (i + TRACKS.length) % TRACKS.length; st.beat = 0; st.bar = 0; }
      if (syn.ac.state === 'suspended') syn.ac.resume?.();
      if (!st.playing) {
        st.playing = true;
        st.nextTime = syn.ac.currentTime + 0.08;
        st.gain.gain.cancelScheduledValues(syn.ac.currentTime);
        st.gain.gain.setTargetAtTime(st.volume, syn.ac.currentTime, 0.05);
        st.timer = setInterval(tick, 60);
        tick();
      }
      emit();
    },
    pause() {
      if (!st.playing) return;
      st.playing = false;
      clearInterval(st.timer);
      st.timer = null;
      if (st.gain) st.gain.gain.setTargetAtTime(0, syn.ac.currentTime, 0.15);
      emit();
    },
    toggle() { st.playing ? api.pause() : api.play(); },
    next() { api.pause(); st.index = (st.index + 1) % TRACKS.length; st.beat = 0; st.bar = 0; setTimeout(() => api.play(), 200); emit(); },
    prev() { api.pause(); st.index = (st.index - 1 + TRACKS.length) % TRACKS.length; st.beat = 0; st.bar = 0; setTimeout(() => api.play(), 200); emit(); },
    select(i) { api.pause(); setTimeout(() => api.play(i), 200); },
    setVolume(v) { st.volume = Math.max(0, Math.min(1, v)); if (st.gain && st.playing) st.gain.gain.setTargetAtTime(st.volume, syn.ac.currentTime, 0.05); emit(); },
    playTrack(id) { const i = TRACKS.findIndex((t) => t.id === id); if (i >= 0) { if (st.playing && st.index === i) return; api.select(i); } },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  return api;
}
