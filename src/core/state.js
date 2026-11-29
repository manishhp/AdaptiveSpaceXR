// SaveManager: the single persistent game state. Every system reads and writes
// `state` directly, then calls requestSave(). Saved to localStorage (debounced),
// on page hide, and on demand. See docs/ARCHITECTURE.md ("State & saving").
import { bus } from './events.js';

const KEY = 'adaptive-space-mansion-save';
const SETTINGS_KEY = 'adaptive-space-house-tour'; // kept from v2 so settings survive
const VERSION = 3;

function defaults() {
  return {
    version: VERSION,
    progress: {
      selections: {}, // slotId -> option index (0..2); missing = still damaged
      secondary: {}, // slotId -> variant id (optional colour / material)
      roomFinish: {}, // reserved (shell finishes are ordinary slots)
      stage: 1, // highest unlocked stage (1..14)
      tasksDone: [], // task ids
      rewards: [], // reward ids
      activities: {}, // activityId -> times completed
      theme: null, // 'classic' | 'modern' | 'minimal' | 'warm' | 'contemporary'
      stats: { renovations: 0, playSeconds: 0 },
    },
    character: {
      body: 'male', // 'male' | 'female'
      skin: 0, // index into palette
      hair: 0, // style index
      hairColor: 0,
      outfit: 'casual', // 'casual' | 'formal' | 'gym' | 'sleep'
      outfitColor: 0,
      shoes: 0,
      accessory: 'none',
    },
    player: { x: 20, y: 0, z: 62, yaw: 0, cam: 'third', vehicle: null },
    env: { time: 16.5, autoTime: true, timeScale: 1, weather: 'sunny' },
  };
}

function settingsDefaults() {
  return {
    master: 0.8, ambience: 0.7, effects: 0.8, music: 0.6, muted: false, sensitivity: 1,
    quality: 'high', qualityChosen: false, view: 'third', showGuide: true,
  };
}

function merge(base, saved) {
  if (!saved || typeof saved !== 'object') return base;
  for (const k of Object.keys(saved)) {
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && typeof saved[k] === 'object') merge(base[k], saved[k]);
    else base[k] = saved[k];
  }
  return base;
}

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
}

export const state = merge(defaults(), read(KEY));
export const settings = merge(settingsDefaults(), read(SETTINGS_KEY));
state.version = VERSION;

let timer = null;
export function saveNow() {
  clearTimeout(timer);
  timer = null;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    bus.emit('game:saved');
  } catch (err) {
    console.warn('[save] failed', err);
  }
}

// Debounced save: many systems can call this every frame without cost.
export function requestSave() {
  if (!timer) timer = setTimeout(saveNow, 800);
}

export function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch { /* storage full or blocked */ }
}

export function hasSave() {
  return !!localStorage.getItem(KEY);
}

// Restores the in-memory state from storage (e.g. after "Load progress").
export function loadGame() {
  const saved = read(KEY);
  const fresh = merge(defaults(), saved);
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, fresh);
  bus.emit('game:loaded', state);
}

// Wipes progress (settings are kept). Callers confirm with the user first.
export function resetGame() {
  localStorage.removeItem(KEY);
  const fresh = defaults();
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, fresh);
  bus.emit('game:reset', state);
  saveNow();
}

window.addEventListener('pagehide', saveNow);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
