// Entry point: creates the renderer and the shared context, installs every
// module in the order fixed by docs/ARCHITECTURE.md §3, routes pause/escape,
// and runs the frame loop. Modules are loaded through import.meta.glob so a
// missing or failing module is reported and skipped instead of breaking the app.
import './style.css';
import * as THREE from 'three';
import WebGL from 'three/examples/jsm/capabilities/WebGL.js';

import { bus } from './core/events.js';
import { input } from './core/input.js';
import { ground } from './core/ground.js';
import { state, settings, requestSave, saveNow, saveSettings } from './core/state.js';
import { setMatlibAnisotropy } from './render/matlib.js';
import { setMaxAnisotropy } from './world/textures.js';

const canvas = document.getElementById('scene');

if (!WebGL.isWebGL2Available()) {
  const note = document.getElementById('load-note');
  if (note) note.textContent = 'This browser or GPU does not support WebGL 2. Try a current Chrome, Edge, Firefox or Safari.';
  throw new Error('WebGL2 not available');
}

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
const aniso = renderer.capabilities.getMaxAnisotropy();
setMaxAnisotropy(aniso);
setMatlibAnisotropy(aniso);

function gpuName() {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}
const GPU = gpuName();
const LOW_END_GPU = /swiftshader|llvmpipe|basic render|microsoft basic|mali|adreno|intel(?!.*arc)|radeon\(tm\) graphics|radeon graphics|vega \d/i.test(GPU);
if (!settings.qualityChosen) settings.quality = LOW_END_GPU ? 'low' : 'high';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 3000);
camera.position.set(20, 3, 75);
camera.lookAt(20, 3, 20);
scene.add(camera);

// ------------------------------------------------------------------ context
const ctx = {
  THREE, renderer, scene, camera, canvas,
  state, settings, requestSave, saveNow, saveSettings,
  bus, input, ground,
  quality: settings.quality,
  GPU,
  started: false,
  startGame, pauseGame, resumeGame, setQuality,
};
input.attach(canvas);

const MODULES = import.meta.glob([
  './audio/audio.js', './world/house.js', './world/outdoor/index.js', './env/index.js',
  './systems/furniture.js', './systems/interaction.js', './systems/activities/index.js',
  './systems/vehicles.js', './player/index.js', './ui/index.js',
]);

const ORDER = [
  ['./audio/audio.js', 'installAudio'],
  ['./env/index.js', 'installEnvironment'],
  ['./world/house.js', 'installHouse'],
  ['./world/outdoor/index.js', 'installOutdoor'],
  ['./systems/furniture.js', 'installFurniture'],
  ['./systems/interaction.js', 'installInteraction'],
  ['./systems/activities/index.js', 'installActivities'],
  ['./systems/vehicles.js', 'installVehicles'],
  ['./player/index.js', 'installPlayer'],
  ['./ui/index.js', 'installUI'],
];

const updaters = [];
const failures = [];

function setLoading(text) {
  bus.emit('loading', text);
  const btn = document.getElementById('start-btn');
  if (btn && btn.disabled) btn.textContent = text;
}

async function installAll() {
  let i = 0;
  for (const [path, fn] of ORDER) {
    i++;
    setLoading(`Building the estate… ${Math.round((i / ORDER.length) * 100)}%`);
    await new Promise((r) => setTimeout(r, 0)); // let the loading text paint
    const load = MODULES[path];
    if (!load) { failures.push(`${path} missing`); continue; }
    try {
      const mod = await load();
      if (typeof mod[fn] !== 'function') { failures.push(`${path} has no ${fn}()`); continue; }
      const t0 = performance.now();
      const api = await mod[fn](ctx);
      if (api && typeof api.update === 'function') updaters.push({ name: fn, api });
      if (import.meta.env.DEV) console.info(`[main] ${fn} ${Math.round(performance.now() - t0)} ms`);
    } catch (err) {
      console.error(`[main] ${fn} failed`, err);
      failures.push(`${fn}: ${err.message}`);
    }
  }
  if (failures.length) console.warn('[main] modules skipped:', failures);
  setQuality(settings.quality, false);
  bus.emit('loaded', { failures });
  const btn = document.getElementById('start-btn');
  if (btn && !ctx.ui) { // fallback when the UI module is missing
    btn.disabled = false;
    btn.textContent = 'Start exploring';
    btn.onclick = () => startGame();
  }
}

// ------------------------------------------------------------------ game flow
async function startGame() {
  if (!ctx.started) {
    ctx.started = true;
    try { await ctx.audio?.start?.(); } catch (err) { console.warn('[audio] failed to start', err); }
    ctx.audio?.setVolumes?.(settings);
    bus.emit('game:start');
  }
  resumeGame();
}

function pauseGame() {
  if (!input.playing) return;
  input.playing = false;
  input.keys.clear();
  if (document.pointerLockElement) document.exitPointerLock();
  saveNow();
  bus.emit('game:pause');
}

function resumeGame() {
  input.playing = true;
  canvas.focus();
  input.requestLock();
  bus.emit('game:resume');
}

function setQuality(q, user = true) {
  settings.quality = q;
  if (user) settings.qualityChosen = true;
  ctx.quality = q;
  saveSettings();
  for (const key of ['env', 'lighting', 'house', 'outdoor', 'furniture', 'player', 'vehicles']) {
    try { ctx[key]?.setQuality?.(q); } catch (err) { console.warn(`[quality] ${key}`, err); }
  }
  if (!ctx.env?.resize) renderer.setPixelRatio(q === 'high' ? Math.min(window.devicePixelRatio, 1.5) : 1);
  bus.emit('quality', q);
}

// Escape priority: open panel -> current activity -> pause menu.
bus.on('input:key', ({ code, repeat }) => {
  if (code !== 'Escape' || repeat) return;
  if (input.modal > 0) { bus.emit('ui:escape'); return; }
  if (!ctx.started) return;
  if (input.playing && ctx.activities?.current) { ctx.activities.stop(); return; }
  if (input.playing) pauseGame();
  else if (!ctx.ui?.menuOpen || ctx.ui?.menuOpen()) resumeGame();
});

// Losing pointer lock (the browser eats Esc) while freely playing -> pause,
// unless a panel took the mouse on purpose or an activity is running.
bus.on('input:lock', (locked) => {
  if (locked || !input.playing || input.modal > 0) return;
  if (ctx.activities?.current) { ctx.activities.stop(); return; }
  pauseGame();
});

bus.on('input:key', ({ code, repeat }) => {
  if (repeat || !input.active) return;
  if (code === 'KeyN') {
    settings.muted = !settings.muted;
    ctx.audio?.setMuted?.(settings.muted);
    saveSettings();
    bus.emit('toast', settings.muted ? 'Audio muted' : 'Audio on');
    bus.emit('settings:changed', settings);
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (ctx.env?.resize) ctx.env.resize();
  else renderer.setSize(window.innerWidth, window.innerHeight);
});

// Step down to Low once if High cannot hold a playable frame rate.
const perf = { time: 0, frames: 0, done: false, fps: 0 };
function checkPerformance(dt) {
  perf.time += dt;
  perf.frames++;
  if (perf.time >= 1) { perf.fps = perf.frames / perf.time; perf.time = 0; perf.frames = 0; checkPerformance.samples = (checkPerformance.samples || 0) + 1; }
  if (perf.done || settings.qualityChosen || settings.quality !== 'high') return;
  if ((checkPerformance.samples || 0) < 6) return; // skip shader warm-up
  perf.done = true;
  if (perf.fps < 30) {
    setQuality('low', false);
    bus.emit('toast', `Switched to Low graphics for smoother play (${Math.round(perf.fps)} fps). Change it in the menu.`);
  }
}

// ------------------------------------------------------------------ frame loop
const clock = new THREE.Clock();
let playSeconds = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  for (const u of updaters) {
    try {
      u.api.update(dt);
    } catch (err) {
      if (!u.failed) console.error(`[main] update of ${u.name} failed`, err);
      u.failed = true;
    }
  }
  if (input.playing) {
    checkPerformance(dt);
    playSeconds += dt;
    if (playSeconds > 5) { state.progress.stats.playSeconds += playSeconds; playSeconds = 0; requestSave(); }
  }
  if (ctx.env?.render) ctx.env.render(dt);
  else renderer.render(scene, camera);
}

installAll().then(() => frame());

if (import.meta.env.DEV) {
  window.__game = ctx;
  window.__game.perf = perf;
}
