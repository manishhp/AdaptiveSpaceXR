// Music-room instruments: piano, keyboard (synth), guitar, drums, microphone.
// Everything is played live from the computer keyboard (or by clicking the
// on-screen keys) through the Web Audio synth in synth.js, routed into
// ctx.audio.buses.music. Builders expose (see catalog/music.js):
//   piano / keyboard: userData.pressKey(midi, down), userData.keyRange
//   guitars: parts.body, parts.strings
//   drumKit: userData.hit(name), parts.pads
import { el, icon } from '../../ui/activity/base.js';
import { getSynth } from './synth.js';
import { musicPlayer, partsList, clamp } from './helpers.js';

// Computer-keyboard piano layout (two rows, DAW style).
const WHITE = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'];
const WHITE_OFF = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17];
const BLACK = { KeyW: 1, KeyE: 3, KeyT: 6, KeyY: 8, KeyU: 10, KeyO: 13, KeyP: 15 };
const KEY_LABEL = { Semicolon: ';', Quote: '\'' };
const label = (code) => KEY_LABEL[code] || code.replace('Key', '');

// Public-domain melody (Beethoven, Ode to Joy) as [semitone offset, beats].
const ODE = [[4, 1], [4, 1], [5, 1], [7, 1], [7, 1], [5, 1], [4, 1], [2, 1], [0, 1], [0, 1], [2, 1], [4, 1], [4, 1.5], [2, 0.5], [2, 2],
  [4, 1], [4, 1], [5, 1], [7, 1], [7, 1], [5, 1], [4, 1], [2, 1], [0, 1], [0, 1], [2, 1], [4, 1], [2, 1.5], [0, 0.5], [0, 2]];

const VOICES = [
  { id: 'epiano', name: 'Electric piano' },
  { id: 'saw', name: 'Analog lead' },
  { id: 'pad', name: 'Warm pad' },
  { id: 'bell', name: 'Glass bells' },
  { id: 'square', name: 'Retro square' },
];

const LYRICS = [
  'Golden light across the river,',
  'every window open wide,',
  'all the rooms we built together',
  'singing softly back inside.',
  'Hold the evening, hold the morning,',
  'let the music carry on —',
  'in the house beside the water',
  'there is always one more song.',
];

function voiceOut(A, syn) {
  if (!syn) return null;
  const g = syn.ac.createGain();
  g.gain.value = 1;
  g.connect(syn.out);
  A.onStop(() => setTimeout(() => g.disconnect(), 3000));
  return g;
}

// ------------------------------------------------------------------ on-screen keys
function keysPanel(A, { title, kicker, ic, extra = '', onDown, onUp }) {
  const p = A.panel({ title, kicker, icon: ic, position: 'bottom', modal: false, cls: 'act-w-lg act-instrument', closeButton: false });
  const kb = el('div', 'act-keys-board');
  kb.style.cssText = 'position:relative;display:flex;height:120px;gap:3px;user-select:none;margin:4px 0 8px';
  const keyEls = new Map();
  WHITE.forEach((code, i) => {
    const k = el('button', 'act-wkey', `<span>${label(code)}</span>`);
    k.type = 'button';
    k.style.cssText = 'flex:1;border:0;border-radius:0 0 7px 7px;background:linear-gradient(#fbf8f1,#e8e1d3);color:#6b6358;font:600 11px var(--font-ui,system-ui);display:flex;align-items:flex-end;justify-content:center;padding-bottom:8px;cursor:pointer;transition:background .08s';
    k.addEventListener('pointerdown', (e) => { e.preventDefault(); onDown(WHITE_OFF[i], code); });
    k.addEventListener('pointerup', () => onUp(WHITE_OFF[i], code));
    k.addEventListener('pointerleave', () => onUp(WHITE_OFF[i], code));
    kb.appendChild(k);
    keyEls.set(code, k);
  });
  const wW = 100 / WHITE.length;
  for (const [code, off] of Object.entries(BLACK)) {
    const wi = WHITE_OFF.findIndex((o) => o > off); // white key to the right
    const k = el('button', 'act-bkey', `<span>${label(code)}</span>`);
    k.type = 'button';
    k.style.cssText = `position:absolute;top:0;left:calc(${wi * wW}% - ${wW * 0.32}%);width:${wW * 0.64}%;height:62%;border:0;border-radius:0 0 5px 5px;background:linear-gradient(#2a2622,#111);color:#a59f95;font:600 10px var(--font-ui,system-ui);display:flex;align-items:flex-end;justify-content:center;padding-bottom:6px;cursor:pointer;z-index:2`;
    k.addEventListener('pointerdown', (e) => { e.preventDefault(); onDown(off, code); });
    k.addEventListener('pointerup', () => onUp(off, code));
    k.addEventListener('pointerleave', () => onUp(off, code));
    kb.appendChild(k);
    keyEls.set(code, k);
  }
  const info = el('div', 'act-step-d');
  p.body.append(kb, info);
  p.footer.innerHTML = `<div class="act-keys"><span><kbd>A</kbd>–<kbd>'</kbd> white keys</span><span><kbd>W</kbd><kbd>E</kbd><kbd>T</kbd><kbd>Y</kbd><kbd>U</kbd> black keys</span><span><kbd>Z</kbd><kbd>X</kbd> octave</span>${extra}<span><kbd>Esc</kbd> stop</span></div>`;
  p.open();
  return {
    panel: p, info,
    light(code, on) {
      const k = keyEls.get(code);
      if (!k) return;
      const black = code in BLACK;
      k.style.background = on ? 'linear-gradient(#e8c995,#d6b27c)' : black ? 'linear-gradient(#2a2622,#111)' : 'linear-gradient(#fbf8f1,#e8e1d3)';
    },
  };
}

// Shared keyboard-instrument session (piano, synth keyboard, microphone).
function keyboardInstrument(A, cfg) {
  const { ctx, object } = A;
  A.lock(A.spec.anchor || cfg.anchor, A.spec.pose || cfg.pose);
  A.focusChar(cfg.camera);
  const syn = getSynth(ctx);
  const out = voiceOut(A, syn);
  const st = { octave: 0, sustain: false, voice: 0, notes: 0, demo: null };
  const held = new Map(); // code -> { midi, rel }
  const sustained = [];
  const range = object?.userData?.keyRange || [21, 108];
  const press = (m, down) => { if (m >= range[0] && m <= range[1]) object?.userData?.pressKey?.(m, down); };

  function play(midi, hold = true) {
    if (syn) {
      if (cfg.vocal) return syn.vocal(midi, { vel: 0.7, dest: out, hold });
      const type = cfg.voices ? VOICES[st.voice].id : cfg.type;
      return hold ? syn.hold(midi, { type, vel: 0.72, dest: out }) : syn.note(midi, { type, vel: 0.7, dest: out, dur: 0.45 });
    }
    A.sfx(`${cfg.sample || 'piano'}:${clamp(midi, 48, 84)}`, { volume: 0.8 });
    return null;
  }
  function down(off, code) {
    if (held.has(code)) return;
    const midi = cfg.base + st.octave * 12 + off;
    const v = play(midi, true);
    held.set(code, { midi, v });
    press(midi, true);
    ui.light(code, true);
    st.notes++;
    if (st.notes === 16) { A.complete(); A.toast(cfg.praise, cfg.ic); }
    cfg.onNote?.(midi);
  }
  function up(off, code) {
    const h = held.get(code);
    if (!h) return;
    held.delete(code);
    press(h.midi, false);
    ui.light(code, false);
    if (st.sustain && !cfg.vocal) sustained.push(h.v);
    else h.v?.release?.();
  }
  function releaseAll() {
    for (const [code, h] of held) { h.v?.release?.(); press(h.midi, false); ui.light(code, false); }
    held.clear();
    for (const v of sustained) v?.release?.();
    sustained.length = 0;
  }
  function demo() {
    if (st.demo) { for (const t of st.demo) A.cancel(t); st.demo = null; ui.info.textContent = status(); return; }
    st.demo = [];
    let beat = 0;
    const spb = 0.42;
    for (const [off, len] of ODE) {
      const at = beat * spb;
      const midi = cfg.base + st.octave * 12 + off;
      st.demo.push(A.after(at, () => {
        if (syn) { if (cfg.vocal) syn.vocal(midi, { vel: 0.6, dest: out, dur: len * spb * 0.9 }); else syn.note(midi, { type: cfg.voices ? VOICES[st.voice].id : cfg.type, vel: 0.6, dest: out, dur: len * spb * 0.9 }); } else A.sfx(`piano:${midi}`);
        press(midi, true);
        A.after(len * spb * 0.8, () => press(midi, false));
      }));
      beat += len;
    }
    st.demo.push(A.after(beat * spb, () => { st.demo = null; ui.info.textContent = status(); }));
    ui.info.textContent = 'Playing “Ode to Joy” (Beethoven) — press Q to stop';
  }
  const status = () => `${cfg.voices ? `${VOICES[st.voice].name} · ` : ''}Octave ${st.octave >= 0 ? '+' : ''}${st.octave}${cfg.vocal ? '' : ` · Sustain ${st.sustain ? 'on' : 'off'}`}`;
  const extra = `${cfg.vocal ? '' : '<span><kbd>Space</kbd> sustain</span>'}${cfg.voices ? '<span><kbd>1</kbd>–<kbd>5</kbd> sound</span>' : ''}<span><kbd>Q</kbd> ${cfg.demoLabel || 'demo song'}</span>`;
  const ui = keysPanel(A, { title: cfg.title, kicker: A.slot?.label || cfg.kicker, ic: cfg.ic, extra, onDown: down, onUp: up });
  ui.info.textContent = status();
  cfg.setup?.(A, ui);
  A.hint(null);
  A.onKey((code, ev) => {
    if (ev.repeat) return WHITE.includes(code) || code in BLACK || code === 'Space';
    const wi = WHITE.indexOf(code);
    if (wi >= 0) { down(WHITE_OFF[wi], code); return true; }
    if (code in BLACK) { down(BLACK[code], code); return true; }
    if (code === 'KeyZ' || code === 'KeyX') { releaseAll(); st.octave = clamp(st.octave + (code === 'KeyZ' ? -1 : 1), -2, 2); ui.info.textContent = status(); return true; }
    if (code === 'Space' && !cfg.vocal) { st.sustain = !st.sustain; if (!st.sustain) { for (const v of sustained) v?.release?.(); sustained.length = 0; } ui.info.textContent = status(); return true; }
    if (cfg.voices && /^Digit[1-5]$/.test(code)) { releaseAll(); st.voice = +code.slice(5) - 1; ui.info.textContent = status(); A.sfx('select', { volume: 0.4 }); return true; }
    if (code === 'KeyQ') { (cfg.onQ || demo)(); return true; }
    return false;
  });
  A.onKeyUp((code) => {
    const wi = WHITE.indexOf(code);
    if (wi >= 0) up(WHITE_OFF[wi], code);
    else if (code in BLACK) up(BLACK[code], code);
  });
  A.onStop(releaseAll);
  return { st, ui, syn, out };
}

// ------------------------------------------------------------------ piano / keyboard
function piano(A) {
  keyboardInstrument(A, {
    anchor: 'seat', pose: 'piano', type: 'epiano', base: 60, title: 'Grand piano', kicker: 'Piano', ic: 'piano',
    camera: { view: 'side', distance: 2.4, height: 1.2, pitch: -0.32, ahead: 0.35 },
    praise: 'Beautiful playing', sample: 'piano',
  });
}

function keyboard(A) {
  keyboardInstrument(A, {
    anchor: 'use', pose: 'piano', type: 'epiano', voices: true, base: 60, title: 'Synth keyboard', kicker: 'Keyboard', ic: 'piano',
    camera: { view: 'side', distance: 2.2, height: 1.3, pitch: -0.35, ahead: 0.3 },
    praise: 'Great groove', sample: 'piano',
  });
}

function microphone(A) {
  const { ctx } = A;
  const player = musicPlayer(ctx);
  let started = false;
  let line = 0;
  let lyric = null;
  keyboardInstrument(A, {
    anchor: 'use', pose: 'mic', vocal: true, base: 60, title: 'Vocal booth', kicker: 'Microphone', ic: 'mic',
    camera: { view: 'face', distance: 2.6, height: 1.45, pitch: -0.05 },
    praise: 'What a voice!', demoLabel: 'backing track',
    setup(S, ui) {
      lyric = el('div', 'act-lyric');
      lyric.style.cssText = 'font:500 20px var(--font-display,Georgia,serif);color:var(--ui-text,#f3efe8);text-align:center;margin:2px 0 8px;min-height:28px;transition:opacity .3s';
      lyric.textContent = LYRICS[0];
      ui.panel.body.insertBefore(lyric, ui.panel.body.firstChild);
    },
    onNote() {
      if (!lyric) return;
      if (Math.random() < 0.25) { line = (line + 1) % LYRICS.length; lyric.textContent = LYRICS[line]; }
    },
    onQ() {
      if (player.playing && started) { player.pause(); started = false; A.toast('Backing track stopped', 'music'); return; }
      player.playTrack('lounge');
      if (!player.playing) player.play();
      player.setVolume(0.45);
      started = true;
      A.toast('Backing track: Golden Hour Lounge', 'music');
    },
  });
  A.onStop(() => { if (started) player.pause(); });
}

// ------------------------------------------------------------------ guitar
const CHORDS = [
  { name: 'C', n: [-1, 48, 52, 55, 60, 64] },
  { name: 'G', n: [43, 47, 50, 55, 59, 67] },
  { name: 'Am', n: [-1, 45, 52, 57, 60, 64] },
  { name: 'F', n: [41, 48, 53, 57, 60, 65] },
  { name: 'Em', n: [40, 47, 52, 55, 59, 64] },
  { name: 'D', n: [-1, -1, 50, 57, 62, 66] },
  { name: 'A', n: [-1, 45, 52, 57, 61, 64] },
  { name: 'E', n: [40, 47, 52, 56, 59, 64] },
];
const STRING_KEYS = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH'];
const OPEN = [40, 45, 50, 55, 59, 64];

function guitar(A) {
  const { ctx, object } = A;
  A.lock(A.spec.anchor || 'use', A.spec.pose || 'guitar');
  A.focusChar({ view: 'face', distance: 2.4, height: 1.2, pitch: -0.1, yawOffset: 0.35 });
  const syn = getSynth(ctx);
  const out = voiceOut(A, syn);
  const electric = /electric/i.test(A.slot?.category || '');
  const strings = partsList(object, 'strings');
  const body = object?.userData?.parts?.body || null;
  const bodyRot = body ? body.rotation.z : 0;
  let chord = 0, strums = 0, vib = 0, auto = null;
  const p = A.panel({ title: electric ? 'Electric guitar' : 'Acoustic guitar', kicker: A.slot?.label || 'Guitar', icon: 'guitar', position: 'bottom', modal: false, cls: 'act-w-lg', closeButton: false });
  const row = el('div', 'act-row');
  row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:4px 0 10px';
  const chips = CHORDS.map((c, i) => {
    const b = el('button', 'act-chip', `<b>${c.name}</b> <kbd>${i + 1}</kbd>`);
    b.type = 'button';
    b.addEventListener('click', () => setChord(i));
    row.appendChild(b);
    return b;
  });
  const strum = el('button', 'act-btn act-primary', `${icon('guitar', 18)}<span>Strum</span><kbd>Space</kbd>`);
  strum.type = 'button';
  strum.addEventListener('pointerdown', (e) => { e.preventDefault(); doStrum(true); });
  const info = el('div', 'act-step-d');
  p.body.append(row, strum, info);
  p.footer.innerHTML = '<div class="act-keys"><span><kbd>1</kbd>–<kbd>8</kbd> chord</span><span><kbd>Space</kbd>/<kbd>J</kbd> strum down</span><span><kbd>K</kbd> strum up</span><span><kbd>A</kbd>–<kbd>H</kbd> pick strings</span><span><kbd>Q</kbd> auto-strum</span><span><kbd>Esc</kbd> stop</span></div>';
  p.open();
  A.hint(null);
  function setChord(i) {
    chord = i;
    chips.forEach((c, k) => c.classList.toggle('on', k === i));
    info.textContent = `Chord ${CHORDS[i].name}${auto ? ' · auto-strum on' : ''}`;
  }
  setChord(0);
  function pluck(midi, t, vel) {
    if (midi < 0) return;
    if (syn) {
      syn.note(midi, { type: 'pluck', t, vel, dest: out, dur: electric ? 1.2 : 0.9, rev: electric ? 0.35 : 0.22, echo: electric ? 0.2 : 0 });
      if (electric) syn.note(midi + 12, { type: 'saw', t, vel: vel * 0.25, dest: out, dur: 0.5 });
    } else A.sfx(`guitar:${clamp(midi, 40, 76)}`, { volume: vel });
  }
  function doStrum(downStroke, vel = 0.75) {
    const n = CHORDS[chord].n;
    const order = downStroke ? n : [...n].reverse();
    const t0 = syn ? syn.now() + 0.01 : 0;
    order.forEach((m, i) => pluck(m, t0 + i * 0.016, vel * (0.85 + Math.random() * 0.15)));
    vib = 1;
    strums++;
    if (strums === 12) { A.complete(); A.toast('Sounding great', 'guitar'); }
  }
  function toggleAuto() {
    if (auto) { for (const t of auto) A.cancel(t); auto = null; setChord(chord); return; }
    auto = [];
    const pattern = [[0, true], [1, true], [1.5, false], [2.5, false], [3, true], [3.5, false]];
    const prog = [0, 1, 2, 3];
    const spb = 0.5;
    let bar = 0;
    const schedule = () => {
      if (!auto) return;
      setChord(prog[bar % 4]);
      for (const [b, d] of pattern) auto.push(A.after(b * spb, () => doStrum(d, 0.6)));
      auto.push(A.after(4 * spb, () => { bar++; schedule(); }));
    };
    schedule();
  }
  A.onKey((code, ev) => {
    if (ev.repeat) return true;
    const d = /^Digit([1-8])$/.exec(code);
    if (d) { setChord(+d[1] - 1); return true; }
    if (code === 'Space' || code === 'KeyJ') { doStrum(true); return true; }
    if (code === 'KeyK') { doStrum(false); return true; }
    const si = STRING_KEYS.indexOf(code);
    if (si >= 0) {
      const m = CHORDS[chord].n[si];
      pluck(m >= 0 ? m : OPEN[si], syn ? syn.now() : 0, 0.8);
      vib = Math.max(vib, 0.6);
      return true;
    }
    if (code === 'KeyQ') { toggleAuto(); return true; }
    return code === 'KeyE'; // keep E from ending mid-song; Esc stops
  });
  A.onUpdate((dt, t) => {
    vib = Math.max(0, vib - dt * 2.2);
    for (const s of strings) { const k = 1 + Math.sin(t * 90) * 0.04 * vib; s.scale.x = k; s.scale.z = k; }
    if (body) body.rotation.z = bodyRot + Math.sin(t * 2.2) * 0.02 + vib * 0.015;
  });
  A.onStop(() => {
    for (const s of strings) { s.scale.x = 1; s.scale.z = 1; }
    if (body) body.rotation.z = bodyRot;
  });
}

// ------------------------------------------------------------------ drums
const PADS = [
  { id: 'kick', key: 'Space', label: 'Kick', kbd: 'Space' },
  { id: 'snare', key: 'KeyF', label: 'Snare', kbd: 'F' },
  { id: 'hat', key: 'KeyJ', label: 'Hi-hat', kbd: 'J' },
  { id: 'tom1', key: 'KeyD', label: 'Tom 1', kbd: 'D' },
  { id: 'tom2', key: 'KeyK', label: 'Tom 2', kbd: 'K' },
  { id: 'floorTom', key: 'KeyL', label: 'Floor tom', kbd: 'L' },
  { id: 'crash', key: 'KeyU', label: 'Crash', kbd: 'U' },
  { id: 'ride', key: 'KeyI', label: 'Ride', kbd: 'I' },
];

function drumVoice(syn, out, id, vel = 0.8) {
  const ac = syn.ac, t = ac.currentTime + 0.005;
  if (id === 'kick' || id === 'snare' || id === 'hat') { syn.drum(id, { t, vel, dest: out }); return; }
  const g = ac.createGain();
  g.connect(out);
  if (id.startsWith('tom') || id === 'floorTom') {
    const f = id === 'tom1' ? 210 : id === 'tom2' ? 160 : 105;
    const o = ac.createOscillator();
    o.frequency.setValueAtTime(f * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
    g.gain.setValueAtTime(vel * 0.6, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); o.start(t); o.stop(t + 0.55);
    return;
  }
  // cymbals: filtered noise + inharmonic partials
  const len = id === 'crash' ? 2.2 : 1.2;
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * len), ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = ac.createBufferSource();
  n.buffer = buf;
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = id === 'crash' ? 4200 : 6500;
  g.gain.setValueAtTime(vel * (id === 'crash' ? 0.35 : 0.16), t);
  g.gain.exponentialRampToValueAtTime(0.001, t + len);
  n.connect(hp).connect(g);
  n.start(t); n.stop(t + len);
  if (id === 'ride') syn.note(88, { type: 'bell', t, vel: 0.25, dest: out, dur: 0.6, rev: 0.2 });
}

function drums(A) {
  const { ctx, object } = A;
  A.lock(A.spec.anchor || 'seat', A.spec.pose || 'drums');
  A.focusChar({ view: 'face', distance: 3.0, height: 1.3, pitch: -0.22, yawOffset: 0.5 });
  const syn = getSynth(ctx);
  const out = voiceOut(A, syn);
  let hits = 0, groove = null, bpm = 96;
  const p = A.panel({ title: 'Drum kit', kicker: A.slot?.label || 'Drums', icon: 'drum', position: 'bottom', modal: false, cls: 'act-w-lg', closeButton: false });
  const grid = el('div', 'act-pads');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:4px 0 10px';
  const padEls = {};
  for (const pd of PADS) {
    const b = el('button', 'act-btn act-pad', `<span>${pd.label}</span><kbd>${pd.kbd}</kbd>`);
    b.type = 'button';
    b.style.cssText = 'height:56px;justify-content:space-between;transition:transform .06s,background .1s';
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); hit(pd.id); });
    grid.appendChild(b);
    padEls[pd.id] = b;
  }
  const info = el('div', 'act-step-d', 'Play along — press Q for a metronome groove.');
  p.body.append(grid, info);
  p.footer.innerHTML = '<div class="act-keys"><span><kbd>Q</kbd> metronome</span><span><kbd>−</kbd><kbd>+</kbd> tempo</span><span><kbd>Esc</kbd> stop</span></div>';
  p.open();
  A.hint(null);
  function hit(id, vel = 0.85, quiet = false) {
    if (syn) drumVoice(syn, out, id, vel);
    else A.sfx(`drum:${id === 'tom1' || id === 'tom2' || id === 'floorTom' ? 'tom' : id === 'ride' ? 'hat' : id}`, { volume: vel });
    object?.userData?.hit?.(id);
    if (quiet) return;
    const b = padEls[id];
    if (b) { b.style.transform = 'scale(.94)'; b.style.background = 'rgba(214,178,124,.35)'; setTimeout(() => { b.style.transform = ''; b.style.background = ''; }, 90); }
    hits++;
    if (hits === 24) { A.complete(); A.toast('Rock solid rhythm', 'drum'); }
  }
  function toggleGroove() {
    if (groove) { for (const t of groove) A.cancel(t); groove = null; info.textContent = 'Metronome off'; return; }
    groove = [];
    const beat = () => {
      if (!groove) return;
      const spb = 60 / bpm;
      for (let i = 0; i < 4; i++) {
        groove.push(A.after(i * spb, () => { hit('hat', i === 0 ? 0.5 : 0.3, true); if (i === 0 && syn) syn.note(84, { type: 'bell', vel: 0.15, dest: out, dur: 0.1, rev: 0 }); }));
      }
      groove.push(A.after(4 * spb, beat));
    };
    beat();
    info.textContent = `Metronome ${bpm} bpm`;
  }
  A.onKey((code, ev) => {
    const pd = PADS.find((x) => x.key === code);
    if (pd) { if (!ev.repeat) hit(pd.id); return true; }
    if (ev.repeat) return false;
    if (code === 'KeyQ') { toggleGroove(); return true; }
    if (code === 'Minus' || code === 'Equal' || code === 'NumpadAdd' || code === 'NumpadSubtract') {
      bpm = clamp(bpm + (code === 'Minus' || code === 'NumpadSubtract' ? -6 : 6), 60, 180);
      if (groove) info.textContent = `Metronome ${bpm} bpm`;
      return true;
    }
    return code === 'KeyE';
  });
}

export default {
  defs: {
    piano: { start: piano },
    keyboard: { start: keyboard },
    guitar: { start: guitar },
    drums: { start: drums },
    microphone: { start: microphone },
  },
};
