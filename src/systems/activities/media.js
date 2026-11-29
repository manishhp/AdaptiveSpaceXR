// Media & social activities: watchTv, playMusic, speakers, lights, lampToggle,
// inviteGuests.
import * as THREE from 'three';
import { drawChannel, createRemote, CHANNELS } from '../../ui/activity/tv.js';
import { buildPlayerUI } from '../../ui/activity/player.js';
import { el, icon } from '../../ui/activity/base.js';
import { anchorWorld, findBuilt, nearest, musicPlayer, store, ownMat, disposeTree, clamp } from './helpers.js';
import { getSynth } from './synth.js';

const SCENES = [
  { id: 'bright', label: 'Bright', icon: 'sun' },
  { id: 'warm', label: 'Warm', icon: 'lamp' },
  { id: 'cinema', label: 'Cinema', icon: 'tv' },
  { id: 'night', label: 'Night', icon: 'moon' },
  { id: 'off', label: 'Off', icon: 'power' },
];

const SEAT_RE = /sofa|sectional|couch|armchair|chair|loveseat|chaise|bench|lounge/i;

function screenOf(object) { return object?.userData?.parts?.screen || null; }

// ------------------------------------------------------------------ TV
function watchTv(A) {
  const { ctx, slot } = A;
  let tv = screenOf(A.object) ? { object: A.object, slot } : null;
  let seat = null;
  const pos = A.object ? A.object.getWorldPosition(new THREE.Vector3()) : ctx.player.position;
  if (!tv) tv = nearest(findBuilt(ctx, (s, e) => s.room === slot?.room && !!screenOf(e.object)), pos);
  if (tv && tv.object === A.object) {
    seat = nearest(findBuilt(ctx, (s, e) => s.room === slot?.room && SEAT_RE.test(s.category) && !e.damaged && !!e.object.userData?.anchors?.seat), pos);
  }
  if (seat) {
    const a = anchorWorld(seat.object, 'seat');
    A.anchorPos = a.position; A.anchorYaw = a.yaw;
    ctx.player?.lockTo?.({ position: a.position.clone(), yaw: a.yaw, pose: 'sit' });
    A.locked = true;
  } else {
    A.lock(A.spec.anchor || 'seat', A.spec.pose || 'sit');
  }
  const screen = tv ? screenOf(tv.object) : null;
  if (!screen) {
    A.toast('No screen found here — the TV may need renovating first');
    A.focusChar({ view: 'face', distance: 2.8 });
    return;
  }
  // canvas screen
  const cv = document.createElement('canvas');
  cv.width = 640; cv.height = 360;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = ownMat(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  const oldMat = screen.material;
  screen.material = mat;
  A.sfx('tvOn');
  const sp = screen.getWorldPosition(new THREE.Vector3());
  const from = A.anchorPos || ctx.player.position;
  const d = new THREE.Vector3().subVectors(sp, from);
  const dist = Math.hypot(d.x, d.z);
  A.focus(new THREE.Vector3(sp.x, sp.y - 0.1, sp.z), { distance: dist + 1.4, yaw: Math.atan2(-d.x, -d.z), pitch: -0.08, duration: 1.4 });
  // screen glow into the room via the light pool
  const glow = ctx.lighting?.addFixture?.({ room: slot?.room, position: sp.clone().add(new THREE.Vector3(0, 0, 0).subVectors(from, sp).setY(0).normalize().multiplyScalar(0.6)), color: 0x9ab8ff, intensity: 2.2, distance: 6, mats: [], kind: 'point' });

  const syn = getSynth(ctx);
  const tvGain = syn ? syn.ac.createGain() : null;
  if (tvGain) tvGain.connect(ctx.audio.buses?.effects || syn.out);
  let ch = A.data.ch = (store.tvChannel ?? 0);
  let vol = store.tvVolume ?? 0.6;
  let banner = 3;
  let chanAudio = null;
  let startedMusic = false;
  const player = musicPlayer(ctx);

  function startAudio() {
    stopAudio();
    const id = CHANNELS[ch].id;
    const parts = [];
    if (id === 'nature') {
      const l = A.loop('birds', { volume: vol * 0.6 }); parts.push({ l, k: 0.6 });
      if (syn) parts.push({ bed: syn.noiseBed(tvGain, { freq: 500, q: 0.5, gain: 0.05 }) });
    } else if (id === 'sports') {
      const l = A.loop('crowd', { volume: vol * 0.7 }); parts.push({ l, k: 0.7 });
    } else if (id === 'news' && syn) {
      const bed = syn.noiseBed(tvGain, { freq: 650, q: 3.5, gain: 0 });
      parts.push({ bed, babble: true });
    } else if (id === 'music') {
      if (!player.playing) { player.playTrack('sunset'); startedMusic = true; }
      player.setVolume(vol);
    }
    chanAudio = parts;
    if (tvGain) tvGain.gain.value = vol;
  }
  function stopAudio() {
    if (!chanAudio) return;
    for (const p of chanAudio) { if (p.l) A.stopLoop(p.l); p.bed?.stop(); }
    chanAudio = null;
    if (startedMusic && CHANNELS[ch].id !== 'music') { player.pause(); startedMusic = false; }
  }
  function setChannel(i) {
    const prevCh = ch;
    ch = i === 'next' ? (ch + 1) % CHANNELS.length : i === 'prev' ? (ch + CHANNELS.length - 1) % CHANNELS.length : i;
    store.tvChannel = ch;
    banner = 3;
    A.sfx('click', { volume: 0.5 });
    if (CHANNELS[prevCh].id === 'music' && startedMusic && CHANNELS[ch].id !== 'music') { player.pause(); startedMusic = false; }
    startAudio();
    remote.set(ch, vol);
  }
  function setVolume(dv) {
    vol = clamp(vol + dv, 0, 1);
    store.tvVolume = vol;
    banner = 2.5;
    if (tvGain) tvGain.gain.value = vol;
    for (const p of chanAudio || []) if (p.l) p.l.setVolume?.(vol * p.k);
    if (CHANNELS[ch].id === 'music') player.setVolume(vol);
    remote.set(ch, vol);
  }
  const remote = createRemote({ onChannel: setChannel, onVolume: setVolume });
  remote.show();
  remote.set(ch, vol);
  startAudio();
  A.hint('← → channel · − + volume · E / Esc — turn off');
  ctx.lighting?.setRoomScene?.(slot?.room, 'cinema');

  const spectrum = new Uint8Array(64);
  let acc = 0;
  A.onUpdate((dt, t) => {
    banner = Math.max(0, banner - dt);
    acc += dt;
    if (acc < 1 / 24) return;
    acc = 0;
    if (CHANNELS[ch].id === 'music' && player.analyser) player.analyser.getByteFrequencyData(spectrum);
    drawChannel(g, ch, t, cv.width, cv.height, { spectrum: player.playing ? spectrum : null, volume: vol, banner });
    tex.needsUpdate = true;
    // news babble: syllable-rate envelope
    for (const p of chanAudio || []) {
      if (p.babble) {
        const s = Math.sin(t * 13) * Math.sin(t * 5.3 + 1) > 0.1 && (t % 4) < 3.2 ? 0.09 : 0.0;
        p.bed.gain.gain.setTargetAtTime(s, syn.ac.currentTime, 0.02);
        p.bed.filter.frequency.setTargetAtTime(500 + 500 * Math.abs(Math.sin(t * 7)), syn.ac.currentTime, 0.03);
      }
    }
  });
  A.onKey((code) => {
    if (code === 'ArrowRight' || code === 'KeyF') { setChannel('next'); return true; }
    if (code === 'ArrowLeft' || code === 'KeyQ') { setChannel('prev'); return true; }
    if (code === 'Equal' || code === 'NumpadAdd') { setVolume(0.1); return true; }
    if (code === 'Minus' || code === 'NumpadSubtract') { setVolume(-0.1); return true; }
    if (/^Digit[1-4]$/.test(code)) { setChannel(+code.slice(5) - 1); return true; }
    return false;
  });
  A.onStop(() => {
    stopAudio();
    if (startedMusic) player.pause();
    tvGain?.disconnect();
    remote.hide();
    screen.material = oldMat;
    tex.dispose(); mat.dispose();
    glow?.remove?.();
    A.sfx('tvOff');
    ctx.lighting?.setRoomScene?.(slot?.room, ctx.env?.isNight ? 'warm' : 'bright');
    A.complete();
  });
}

// ------------------------------------------------------------------ music player
function playMusic(A) {
  const { ctx, slot } = A;
  if (A.spec.anchor || A.spec.pose) A.lock(A.spec.anchor, A.spec.pose || 'idle');
  const player = musicPlayer(ctx);
  if (!player.playing) player.play();
  const p = A.panel({ title: 'Music', kicker: slot?.label || 'Sound system', icon: 'music', position: 'right', cls: 'act-w-sm' });
  const ui = buildPlayerUI(player, { scenes: SCENES, onScene: (id) => { ctx.lighting?.setRoomScene?.(slot?.room || ctx.player?.room?.id, id); A.sfx(id === 'off' ? 'lightOff' : 'lightOn', { volume: 0.5 }); } });
  p.body.appendChild(ui.root);
  p.footer.innerHTML = '<div class="act-keys"><span><kbd>Space</kbd> play / pause</span><span><kbd>←</kbd><kbd>→</kbd> track</span><span><kbd>Esc</kbd> close — music keeps playing</span></div>';
  p.open();
  A.hint(null);
  const off = ctx.bus.on('input:key', ({ code, repeat }) => {
    if (!p.isOpen || repeat) return;
    if (code === 'Space') player.toggle();
    else if (code === 'ArrowRight') player.next();
    else if (code === 'ArrowLeft') player.prev();
    else if (code === 'KeyE') p.close('key');
  });
  A.onStop(() => { off(); ui.destroy(); A.complete(); });
}

// ------------------------------------------------------------------ lights
const roomScene = new Map();
function lights(A) {
  const { ctx, slot } = A;
  const room = slot?.room || ctx.player?.room?.id;
  const order = ['bright', 'warm', 'cinema', 'night', 'off'];
  const cur = roomScene.get(room) ?? -1;
  const next = (cur + 1) % order.length;
  roomScene.set(room, next);
  if (ctx.lighting?.setRoomScene) ctx.lighting.setRoomScene(room, order[next]);
  else ctx.lighting?.toggleRoom?.(room);
  A.sfx(order[next] === 'off' ? 'lightOff' : 'lightOn');
  A.toast(`Lighting · ${SCENES[next].label}`, 'lamp');
  return false;
}

// ------------------------------------------------------------------ lamps
const lampState = new WeakMap();
function lampToggle(A) {
  const { ctx, slot } = A;
  const handles = (slot && ctx.furniture?.get?.(slot.id)?.fixtures) || [];
  const isOn = (h) => (typeof h.on === 'boolean' ? h.on : typeof h.isOn === 'function' ? h.isOn() : lampState.get(h)?.on ?? true);
  const setOn = (h, on) => { h.setOn?.(on); const s = lampState.get(h) || { on: true, level: 1 }; s.on = on; lampState.set(h, s); };
  if (!handles.length) {
    const on = ctx.lighting?.toggleRoom?.(slot?.room || ctx.player?.room?.id);
    A.sfx(on === false ? 'lightOff' : 'lightOn');
    return false;
  }
  const desk = /desk|tableLamp|readingLamp/i.test(`${slot.category} ${slot.id}`);
  const anyOn = handles.some(isOn);
  if (!desk) {
    for (const h of handles) setOn(h, !anyOn);
    A.sfx(anyOn ? 'lightOff' : 'lightOn');
    A.toast(`${slot.label || 'Lamp'} ${anyOn ? 'off' : 'on'}`, 'lamp');
    return false;
  }
  // desk lamp: switch on and show a brightness dial
  for (const h of handles) setOn(h, true);
  A.sfx('lightOn');
  const base = (slot.__lampBase ||= handles.map((h) => h.intensity ?? null));
  const level = lampState.get(handles[0])?.level ?? 1;
  const p = A.panel({ title: slot.label || 'Desk lamp', kicker: 'Lighting', icon: 'lamp', position: 'bottom', cls: 'act-w-sm' });
  p.body.innerHTML = `
    <div class="act-row"><button class="act-btn act-toggle on" type="button">${icon('power', 18)}<span>On</span></button>
    <label class="act-slider grow"><span>${icon('moon', 16)}</span><input type="range" min="10" max="150" value="${Math.round(level * 100)}"><span>${icon('sun', 16)}</span></label></div>`;
  p.footer.innerHTML = '<div class="act-keys"><span><kbd>←</kbd><kbd>→</kbd> brightness</span><span><kbd>Space</kbd> on / off</span><span><kbd>E</kbd> / <kbd>Esc</kbd> done</span></div>';
  const tog = p.body.querySelector('.act-toggle');
  const range = p.body.querySelector('input');
  const apply = () => {
    const lv = range.value / 100;
    handles.forEach((h, i) => { const s = lampState.get(h) || { on: true }; s.level = lv; lampState.set(h, s); h.setIntensity?.((base[i] ?? 1.5) * lv); });
  };
  const toggle = () => {
    const on = !tog.classList.contains('on');
    tog.classList.toggle('on', on);
    tog.querySelector('span').textContent = on ? 'On' : 'Off';
    for (const h of handles) setOn(h, on);
    A.sfx(on ? 'lightOn' : 'lightOff');
  };
  tog.addEventListener('click', toggle);
  range.addEventListener('input', apply);
  const off = ctx.bus.on('input:key', ({ code }) => {
    if (!p.isOpen) return;
    if (code === 'ArrowLeft') { range.value = +range.value - 10; apply(); }
    else if (code === 'ArrowRight') { range.value = +range.value + 10; apply(); }
    else if (code === 'Space') toggle();
    else if (code === 'KeyE' || code === 'Enter') p.close('key');
  });
  p.open();
  A.onStop(() => { off(); A.complete(); });
}

// ------------------------------------------------------------------ guests
const OUTFITS = [0x2f4a6b, 0x7b3b3b, 0xd8c7a6, 0x3e5e4c, 0x5b4a6e, 0x262626];
const SKINS = [0xf1c9a5, 0xd9a77e, 0xa8714f, 0x6e4630, 0xe8b996];
const HAIR = [0x2b1d16, 0x5a3a22, 0xc9a26a, 0x111111, 0x8b8178];

function guestFigure(i) {
  const g = new THREE.Group();
  const outfit = ownMat(new THREE.MeshStandardMaterial({ color: OUTFITS[i % OUTFITS.length], roughness: 0.75 }));
  const trousers = ownMat(new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.8 }));
  const skin = ownMat(new THREE.MeshStandardMaterial({ color: SKINS[(i * 3) % SKINS.length], roughness: 0.6 }));
  const hair = ownMat(new THREE.MeshStandardMaterial({ color: HAIR[(i * 2) % HAIR.length], roughness: 0.9 }));
  const shoe = ownMat(new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.5 }));
  const cap = (r, l, m) => { const x = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 6, 12), m); x.castShadow = true; return x; };
  const torso = new THREE.Group();
  torso.position.y = 0.06;
  const body = cap(0.16, 0.34, outfit); body.position.y = 0.3; body.scale.z = 0.72;
  torso.add(body);
  const neck = cap(0.045, 0.05, skin); neck.position.y = 0.58; torso.add(neck);
  const head = new THREE.Group(); head.position.y = 0.72; torso.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 16), skin); skull.scale.set(0.92, 1.08, 1); head.add(skull);
  const hr = new THREE.Mesh(new THREE.SphereGeometry(0.112, 20, 12, 0, Math.PI * 2, 0, Math.PI * (i % 2 ? 0.62 : 0.5)), hair);
  hr.position.y = 0.012; hr.rotation.x = -0.25; head.add(hr);
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.2, 0.47, 0); torso.add(sh);
    const up = cap(0.05, 0.22, outfit); up.position.y = -0.14; sh.add(up);
    const el2 = new THREE.Group(); el2.position.y = -0.27; sh.add(el2);
    const lo = cap(0.042, 0.2, skin); lo.position.y = -0.12; el2.add(lo);
    sh.rotation.x = -0.5; el2.rotation.x = -0.9;
    arms.push({ sh, el: el2 });
  }
  g.add(torso);
  for (const s of [-1, 1]) {
    const th = cap(0.07, 0.34, trousers); th.rotation.x = Math.PI / 2; th.position.set(s * 0.1, 0.05, 0.2); g.add(th);
    const sn = cap(0.055, 0.36, trousers); sn.position.set(s * 0.1, -0.2, 0.42); g.add(sn);
    const sh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.22), shoe); sh.position.set(s * 0.1, -0.41, 0.47); g.add(sh);
  }
  g.userData.rig = { torso, head, arms, phase: i * 1.7 };
  return g;
}

function inviteGuests(A) {
  const { ctx, slot } = A;
  if (store.guests) {
    const gs = store.guests;
    store.guests = null;
    gs.loop?.stop?.();
    gs.offAmbient();
    for (const f of gs.figures) { ctx.scene.remove(f); disposeTree(f); }
    A.toast('Your guests said goodbye — what a lovely evening', 'people');
    A.sfx('doorClose');
    return false;
  }
  const room = slot?.room || ctx.player?.room?.id;
  const seats = [];
  for (const e of findBuilt(ctx, (s, en) => s.room === room && !en.damaged && SEAT_RE.test(s.category))) {
    const anchors = e.object.userData?.anchors || {};
    for (const k of Object.keys(anchors)) if (/seat/i.test(k)) seats.push(anchorWorld(e.object, k));
  }
  // spread: skip seats too close to each other
  const chosen = [];
  for (const s of seats.sort(() => Math.random() - 0.5)) {
    if (chosen.every((c) => c.position.distanceTo(s.position) > 0.6)) chosen.push(s);
    if (chosen.length === 3) break;
  }
  if (!chosen.length) {
    A.toast('Renovate a sofa or chairs here so guests have somewhere to sit', 'people');
    return false;
  }
  const figures = chosen.map((s, i) => {
    const f = guestFigure(i + Math.floor(Math.random() * 4));
    f.position.copy(s.position).add(new THREE.Vector3(0, 0.02, 0));
    f.rotation.y = s.yaw;
    f.userData.baseYaw = s.yaw;
    ctx.scene.add(f);
    return f;
  });
  const center = figures.reduce((v, f) => v.add(f.position), new THREE.Vector3()).divideScalar(figures.length);
  const loop = ctx.audio?.loop?.('crowd', { position: center, volume: 0.32 });
  let speaker = 0, nextSwap = 2;
  const offAmbient = ctx.activities.addAmbient((dt, t) => {
    nextSwap -= dt;
    if (nextSwap <= 0) { speaker = Math.floor(Math.random() * figures.length); nextSwap = 2 + Math.random() * 3; }
    figures.forEach((f, i) => {
      const r = f.userData.rig;
      const talking = i === speaker;
      const ph = t * 1.3 + r.phase;
      r.torso.rotation.x = Math.sin(ph * 0.5) * 0.03;
      r.torso.position.y = 0.06 + Math.sin(ph * 0.8) * 0.004;
      // look towards the speaker
      const target = figures[speaker].position;
      const dx = target.x - f.position.x, dz = target.z - f.position.z;
      const want = talking ? Math.sin(ph * 0.4) * 0.35 : clamp(Math.atan2(dx, dz) - f.userData.baseYaw, -0.7, 0.7);
      r.head.rotation.y += (want - r.head.rotation.y) * Math.min(1, dt * 3);
      r.head.rotation.x = talking ? Math.sin(t * 6 + i) * 0.06 : Math.sin(ph) * 0.03;
      const gest = talking ? Math.max(0, Math.sin(t * 2.2 + i)) : 0;
      r.arms[1].sh.rotation.x = -0.5 - gest * 0.6;
      r.arms[1].el.rotation.x = -0.9 - gest * 0.5;
      r.arms[0].sh.rotation.x = -0.5 - (talking ? Math.max(0, Math.sin(t * 1.7 + 2)) * 0.3 : 0);
    });
  });
  store.guests = { figures, loop, offAmbient };
  A.sfx('door');
  A.toast(`${figures.length} friends arrived — invite again to say goodbye`, 'people');
  return false;
}

export default {
  defs: {
    watchTv: { start: watchTv },
    playMusic: { start: playMusic },
    speakers: { start: playMusic },
    lights: { start: lights },
    lampToggle: { start: lampToggle },
    inviteGuests: { start: inviteGuests },
  },
  install(ctx, api) {
    api.onReset(() => {
      if (store.guests) {
        const gs = store.guests;
        store.guests = null;
        gs.loop?.stop?.(); gs.offAmbient();
        for (const f of gs.figures) { ctx.scene.remove(f); disposeTree(f); }
      }
      store.music?.pause();
    });
    void el;
  },
};
