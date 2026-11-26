// Entry point: builds the world, wires input/UI/audio, and runs the frame loop.
import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import WebGL from 'three/examples/jsm/capabilities/WebGL.js';

import { furniture, spawn, roomAt, isIndoors, porch, path } from './world/layout.js';
import { setMaxAnisotropy } from './world/textures.js';
import { buildHouse, updateDoors } from './world/house.js';
import { buildFurniture, footprintAABB } from './world/furniture.js';
import { buildExterior } from './world/exterior.js';
import { Lighting, SUN_DIR } from './world/lighting.js';
import { createDust } from './world/dust.js';
import { loadCharacter } from './player/character.js';
import { PlayerController } from './player/controller.js';
import { CameraRig } from './player/cameraRig.js';
import { AudioSystem } from './audio/audio.js';
import { PostFX } from './render/postfx.js';
import { Hud } from './ui/hud.js';

const $ = (id) => document.getElementById(id);
const ui = {
  canvas: $('scene'), overlay: $('overlay'), title: $('panel-title'), lede: $('panel-lede'),
  start: $('start-btn'), note: $('load-note'), muteBtn: $('mute-btn'),
  master: $('vol-master'), ambience: $('vol-ambience'), effects: $('vol-effects'),
  mute: $('mute'), sensitivity: $('sensitivity'), quality: $('quality'), view: $('view'), viewBtn: $('view-btn'),
};

if (!WebGL.isWebGL2Available()) {
  ui.start.textContent = 'WebGL 2 unavailable';
  ui.note.textContent = 'This browser or GPU does not support WebGL 2. Try a current Chrome, Edge, Firefox or Safari.';
  throw new Error('WebGL2 not available');
}

// ------------------------------------------------------------------ settings
const SETTINGS_KEY = 'adaptive-space-house-tour';
const settings = {
  master: 0.8, ambience: 0.7, effects: 0.8, muted: false, sensitivity: 1, quality: 'high', qualityChosen: false, view: 'third',
  ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'),
};
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));

// ------------------------------------------------------------------ renderer & scene
const renderer = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

// Integrated or software GPUs (most Windows laptops) start on Low unless the user
// has picked a quality themselves; a frame-rate check later can also step down.
function gpuName() {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}
const GPU = gpuName();
const LOW_END_GPU = /swiftshader|llvmpipe|basic render|microsoft basic|mali|adreno|intel(?!.*arc)|radeon\(tm\) graphics|radeon graphics|vega \d/i.test(GPU);
if (!settings.qualityChosen) settings.quality = LOW_END_GPU ? 'low' : 'high';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 2000);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;

const lighting = new Lighting(scene);
const updaters = [];
const anchors = {};
const buildCtx = {
  addRoomLight: (room, light, mats) => lighting.addRoomLight(room, light, mats),
  onUpdate: (fn) => updaters.push(fn),
  anchor: (name, object, offset) => { anchors[name] = { object, offset }; },
};

const house = buildHouse();
scene.add(house.group);
const staticBoxes = [...house.colliders];
for (const spec of furniture) {
  const g = buildFurniture(spec, buildCtx);
  if (!g) continue;
  scene.add(g);
  const b = footprintAABB(g, 0.02);
  if (b) staticBoxes.push(b);
}
const exterior = buildExterior(SUN_DIR);
scene.add(exterior.group);
staticBoxes.push(...exterior.colliders);
const dust = createDust();
scene.add(dust.points);

const post = new PostFX(renderer, scene, camera);

// ------------------------------------------------------------------ audio (optional)
let audio;
try {
  const listener = new THREE.AudioListener();
  camera.add(listener);
  audio = new AudioSystem(listener);
} catch (err) {
  console.warn('[audio] Web Audio unavailable, continuing silently:', err);
  audio = null;
}

// ------------------------------------------------------------------ player & camera
const hud = new Hud();
const rig = new CameraRig(camera, house.occluders);
let player = null;
let character = null;

// Initial view (before the character finishes loading)
camera.position.set(spawn.x, 1.9, spawn.z + 3);
camera.lookAt(spawn.x, 1.6, spawn.z - 4);

loadCharacter((p) => { ui.start.textContent = `Loading… ${Math.round(p * 100)}%`; }).then(({ character: c, fallback }) => {
  character = c;
  scene.add(character.object);
  player = new PlayerController(character.object, spawn);
  rig.yaw = spawn.yaw;
  rig.snap(player.position);
  character.onStep = (speed) => audio?.footstep(surfaceAt(player.position), speed);
  ui.start.disabled = false;
  ui.start.textContent = 'Start exploring';
  if (fallback) ui.note.textContent = 'Character model not found, so a built-in stand-in is used. Run "npm run character" to rebuild it.';
  if (!audio) ui.note.textContent += ' Audio is not supported in this browser.';
});

function surfaceAt(p) {
  const room = roomAt(p.x, p.z);
  if (room) return room.step;
  const inRect = (r) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1;
  return inRect(porch) || inRect(path) || (p.z > 11.9 && p.z < 12.2) ? 'stone' : 'grass';
}

// ------------------------------------------------------------------ settings UI
function syncSettingsUI() {
  ui.master.value = settings.master;
  ui.ambience.value = settings.ambience;
  ui.effects.value = settings.effects;
  ui.mute.checked = settings.muted;
  ui.sensitivity.value = settings.sensitivity;
  ui.quality.value = settings.quality;
  ui.view.value = settings.view;
  ui.viewBtn.textContent = settings.view === 'first' ? '1st person' : '3rd person';
  ui.muteBtn.classList.toggle('muted', settings.muted);
  ui.muteBtn.setAttribute('aria-label', settings.muted ? 'Unmute audio' : 'Mute audio');
}

function applySettings() {
  if (audio) {
    audio.volumes.master = settings.master;
    audio.volumes.ambience = settings.ambience;
    audio.volumes.effects = settings.effects;
    audio.setMuted(settings.muted);
  }
  rig.sensitivity = settings.sensitivity;
  if (rig.firstPerson !== (settings.view === 'first')) rig.setFirstPerson(settings.view === 'first');
  syncSettingsUI();
  saveSettings();
}

function applyQuality() {
  const high = settings.quality === 'high';
  lighting.setQuality(high);
  post.setQuality(high);
}

for (const key of ['master', 'ambience', 'effects', 'sensitivity']) {
  ui[key].addEventListener('input', () => { settings[key] = Number(ui[key].value); applySettings(); });
}
ui.mute.addEventListener('change', () => { settings.muted = ui.mute.checked; applySettings(); });
ui.quality.addEventListener('change', () => {
  settings.quality = ui.quality.value;
  settings.qualityChosen = true;
  saveSettings();
  applyQuality();
});

function toggleMute() {
  settings.muted = !settings.muted;
  applySettings();
  hud.toast(settings.muted ? 'Audio muted' : 'Audio on');
}
ui.muteBtn.addEventListener('click', toggleMute);
ui.view.addEventListener('change', () => { settings.view = ui.view.value; applySettings(); });

function toggleView() {
  settings.view = settings.view === 'first' ? 'third' : 'first';
  applySettings();
  hud.toast(settings.view === 'first' ? 'First-person view' : 'Third-person view');
}
ui.viewBtn.addEventListener('click', toggleView);

applySettings();
applyQuality();

// ------------------------------------------------------------------ game state & input
let started = false;
let playing = false;
let locked = false;
let wasIndoors = false;
let shownLightTip = false;
const keys = new Set();

function setPlaying(p) {
  playing = p;
  ui.overlay.hidden = p;
  hud.show(started);
  if (!p) {
    keys.clear();
    ui.title.textContent = 'Paused';
    ui.lede.textContent = 'Take a breather. Adjust audio or graphics below, then resume your tour.';
    ui.start.textContent = 'Resume';
  } else {
    ui.canvas.focus();
  }
}

// Raw (unaccelerated) mouse input avoids the jumpy look that OS pointer
// acceleration and Chrome-on-Windows movement spikes cause. Browsers that do
// not support it reject the request, and we fall back to a normal lock.
let rawMouse = true;
function requestLock() {
  const plain = () => {
    try {
      const r = ui.canvas.requestPointerLock();
      if (r && r.catch) r.catch((err) => console.info('[input] pointer lock refused (drag to look instead):', err?.name));
    } catch {
      /* pointer lock unsupported: drag-to-look still works */
    }
  };
  if (!rawMouse) return plain();
  try {
    const r = ui.canvas.requestPointerLock({ unadjustedMovement: true });
    if (r && r.catch) {
      r.catch((err) => {
        console.info('[input] raw mouse unavailable, using standard pointer lock:', err?.name);
        rawMouse = false;
        plain();
      });
    } else rawMouse = false;
  } catch {
    rawMouse = false;
    plain();
  }
}

ui.start.addEventListener('click', async () => {
  if (!player) return;
  if (!started && audio) {
    try {
      await audio.start(anchors);
      applySettings();
    } catch (err) {
      console.warn('[audio] failed to start', err);
    }
  }
  started = true;
  setPlaying(true);
  requestLock();
});

document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === ui.canvas;
  if (!locked && playing) setPlaying(false);
});

ui.canvas.addEventListener('click', () => {
  if (playing && !locked) requestLock();
});

window.addEventListener('mousemove', (e) => {
  if (!playing) return;
  // ignore the occasional bogus jump some drivers report under pointer lock
  if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
  if (locked || (e.buttons & 1)) rig.look(e.movementX, e.movementY);
});

ui.canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (playing) rig.zoom(e.deltaY);
}, { passive: false });

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
    if (e.code !== 'Escape') return;
  }
  if (e.code === 'KeyM' && started) { toggleMute(); return; }
  if (e.code === 'Escape') {
    if (playing) setPlaying(false);
    else if (started) { setPlaying(true); requestLock(); }
    return;
  }
  if (!playing) return;
  if (MOVE_KEYS.includes(e.code)) { e.preventDefault(); keys.add(e.code); }
  if (e.repeat) return;
  if (e.code === 'KeyE') interact();
  if (e.code === 'KeyL') toggleLights();
  if (e.code === 'KeyV') toggleView();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

function readInput() {
  const k = (...c) => (c.some((x) => keys.has(x)) ? 1 : 0);
  return {
    forward: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'),
    right: k('KeyD') - k('KeyA'),
    // Left/Right arrows turn the camera, so the keyboard alone is enough when a
    // laptop touchpad is paused while keys are held (Windows palm rejection).
    turn: k('ArrowLeft') - k('ArrowRight'),
    run: keys.has('ShiftLeft') || keys.has('ShiftRight'),
  };
}

const IDLE_INPUT = { forward: 0, right: 0, run: false, turn: 0 };

function nearestDoor() {
  if (!player) return null;
  let best = null, bestD = 1.8;
  for (const d of house.doors) {
    const dist = Math.hypot(d.center.x - player.position.x, d.center.z - player.position.z);
    if (dist < bestD) { best = d; bestD = dist; }
  }
  return best;
}

function interact() {
  const d = nearestDoor();
  if (!d) return;
  const opening = d.target < 0.5;
  d.target = opening ? 1 : 0;
  d.pendingThud = !opening;
  audio?.door(opening);
}

function toggleLights() {
  const room = roomAt(player.position.x, player.position.z);
  if (!room) {
    hud.toast('There is no light switch out here');
    return;
  }
  const on = lighting.toggleRoom(room.id);
  audio?.lightSwitch(on);
  hud.toast(`${room.name} lights ${on ? 'on' : 'off'}`);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  post.resize();
});

// If High graphics cannot hold a playable frame rate in the first seconds of play
// (and the user has not chosen a quality themselves), step down to Low once.
const perf = { time: 0, frames: 0, done: false };
function checkPerformance(dt) {
  if (perf.done || settings.qualityChosen || settings.quality !== 'high') return;
  perf.time += dt;
  if (perf.time < 2) return; // skip shader warm-up
  perf.frames++;
  if (perf.time < 7) return;
  perf.done = true;
  const fps = perf.frames / (perf.time - 2);
  if (fps < 32) {
    settings.quality = 'low';
    applyQuality();
    syncSettingsUI();
    saveSettings();
    hud.toast(`Switched to Low graphics for smoother play (${Math.round(fps)} fps). Change it in the menu.`);
  }
}

// ------------------------------------------------------------------ frame loop
const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);

  const doorBoxes = updateDoors(house.doors, dt);
  for (const d of house.doors) {
    if (d.pendingThud && d.t < 0.04) {
      d.pendingThud = false;
      audio?.doorClosed();
    }
  }

  if (player) {
    const input = playing ? readInput() : IDLE_INPUT;
    rig.yaw += input.turn * 2.2 * rig.sensitivity * dt;
    player.update(dt, input, rig.yaw, staticBoxes.concat(doorBoxes), rig.firstPerson);
    character.update(dt, player.speed);
    const camDist = rig.update(dt, player.position, character.bob(player.speed));
    character.object.visible = camDist > 0.45;

    const { x, z } = player.position;
    const indoors = isIndoors(x, z);
    audio?.update(indoors);
    if (started) {
      hud.setRoom(roomAt(x, z));
      const door = nearestDoor();
      hud.setPrompt(door && playing ? [['E', `${door.target > 0.5 ? 'Close' : 'Open'} the ${door.label}`]] : []);
      hud.drawMap(player.position, player.heading, rig.yaw, house.doors);
      if (indoors && !wasIndoors && !shownLightTip) {
        shownLightTip = true;
        hud.toast('Tip: press L to switch the lights in any room');
      }
      wasIndoors = indoors;
    }
  }

  lighting.update(dt);
  if (playing) checkPerformance(dt);
  for (const u of updaters) u(dt);
  dust.update(dt);
  post.render();
}
frame();

// Dev-only handle for automated checks (stripped from production builds).
if (import.meta.env.DEV) {
  window.__tour = { get player() { return player; }, rig, house, lighting, staticBoxes, interact, keys, settings, perf, GPU };
}
