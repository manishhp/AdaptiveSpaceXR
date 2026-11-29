// Architectural layout of the mansion derived from zones.js: the wall runs
// (axis-aligned wall bodies with thickness and height) and helpers that tell
// which space a point belongs to. zones.js stays the single source of the
// room/opening coordinates; this file only adds construction details
// (where walls start/stop so corners don't overlap, which heights they reach).
import { rooms, openings, roomById, EXT_T, INT_T, LEVEL_Y, CEIL, HOUSE, outdoor } from './zones.js';

export { rooms, openings, roomById, EXT_T, INT_T };
export const CEILING = CEIL[0];
export const SLAB_BOTTOM = CEIL[0]; // 3.6
export const SLAB_TOP = LEVEL_Y[1]; // 4.0
export const MAIN_TOP = 7.45; // main volume walls run into the roof plate
export const WING_TOP = 3.65; // single storey walls run into the balcony slab
export const ROOF_Y0 = 7.42; // underside of the roof plate
export const ROOF_Y1 = 7.9; // top of the roof plate
export const PARAPET = 8.25; // top of the parapet coping
export const BALUSTRADE = 1.08; // glass balustrade height above walking level

// Wall runs. plane 'z' = wall on the plane z = c running along x (s = x);
// plane 'x' = wall on x = c running along z (s = z). key = zones opening wall id.
const R = (id, plane, c, s0, s1, y0, y1, t, key, ext) => ({ id, plane, c, s0, s1, y0, y1, t, key, ext });
const E = EXT_T, I = INT_T;
export const wallRuns = [
  R('n-west', 'z', 0, -E / 2, 16 + E - I / 2, 0, MAIN_TOP, E, 'z=0', true),
  R('n-east', 'z', 0, 16 + E - I / 2, 40 + E / 2, 0, WING_TOP, E, 'z=0', true),
  R('s-main', 'z', 24, -E / 2, 24 + E - I / 2, 0, MAIN_TOP, E, 'z=24', true),
  R('s-east', 'z', 24, 24 + E - I / 2, 40 + E / 2, 0, WING_TOP, E, 'z=24', true),
  R('w', 'x', 0, E / 2, 24 - E / 2, 0, MAIN_TOP, E, 'x=0', true),
  R('e', 'x', 40, E / 2, 24 - E / 2, 0, WING_TOP, E, 'x=40', true),
  // interior, ground floor
  R('x16-low', 'x', 16, E / 2, 24 - E / 2, 0, WING_TOP, I, 'x=16', false),
  R('x24-low', 'x', 24, E / 2, 24 - E / 2, 0, WING_TOP, I, 'x=24', false),
  R('x32', 'x', 32, E / 2, 12 - I / 2, 0, WING_TOP, I, 'x=32', false),
  R('z5-low', 'z', 5, 16 + I / 2, 24 - I / 2, 0, WING_TOP, I, 'z=5', false),
  R('z12-west', 'z', 12, E / 2, 16 - I / 2, 0, MAIN_TOP, I, 'z=12', false),
  R('z12-east', 'z', 12, 24 + I / 2, 40 - E / 2, 0, WING_TOP, I, 'z=12', false),
  // upper storey (faces towards the voids stay flush with the walls below)
  R('x16-up', 'x', 16, 5 + I / 2, 24 - E / 2, SLAB_BOTTOM, MAIN_TOP, I, 'x=16', false),
  R('x16-up-ext', 'x', 16 - I / 2 + E / 2, E / 2, 5 + I / 2 - E, SLAB_BOTTOM, MAIN_TOP, E, 'x=16', true),
  R('x24-up', 'x', 24 - I / 2 + E / 2, 5 + I / 2, 24 - E / 2, SLAB_BOTTOM, MAIN_TOP, E, 'x=24', true),
  R('z5-up', 'z', 5 + I / 2 - E / 2, 16 - I / 2, 24 - I / 2 + E, SLAB_BOTTOM, MAIN_TOP, E, 'z=5', true),
];

// Visual adjustments of zones openings (documented): the high stair window
// would start below the rear-lobby roof, so its glass starts above the roof.
const VISUAL = { 'stair-high': { y0: 4.35 } };
export function openingVisual(op) {
  return { ...op, ...(VISUAL[op.id] || {}) };
}
export function openingsOnRun(run) {
  const out = [];
  for (const raw of openings) {
    if (raw.wall !== run.key) continue;
    const op = openingVisual(raw);
    const s0 = op.at - op.w / 2, s1 = op.at + op.w / 2;
    if (s1 <= run.s0 + 1e-3 || s0 >= run.s1 - 1e-3) continue;
    const y0 = Math.max(op.y0, run.y0), y1 = Math.min(op.y1, run.y1);
    if (y1 - y0 < 0.05) continue;
    // an opening belongs to the run that contains most of its height
    if (y1 - y0 < (op.y1 - op.y0) * 0.5) continue;
    out.push({ op, s0, s1, y0: op.y0, y1: op.y1 });
  }
  return out;
}

export const VOID_FOYER = { x0: 16, x1: 24, z0: 16, z1: 24 };
export const VOID_STAIR = { x0: 16, x1: 24, z0: 5, z1: 13 };
const inR = (r, x, z) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1;

// Room id of the space at a point (walls are sampled just in front of their faces).
// Double-height spaces (foyer, stair hall) continue above the first floor level.
export function spaceAt(x, y, z) {
  if (y < SLAB_BOTTOM) {
    for (const r of rooms) if (r.level === 0 && inR(r, x, z)) return r.id;
    return null;
  }
  if (inR(VOID_FOYER, x, z)) return 'foyer';
  if (inR(VOID_STAIR, x, z)) return 'stairhall';
  for (const r of rooms) if (r.level === 1 && inR(r, x, z)) return r.id;
  return null;
}
export const isInterior = (id) => !!id && id !== 'balcony';
export const floorY = (id) => (roomById(id)?.level ? LEVEL_Y[1] : 0);
export const ceilY = (id) => roomById(id)?.ceil ?? CEIL[0];

// Exterior cladding zone of a facade point.
export function claddingAt(x, y, z) {
  if (y < 0.35) return 'base';
  const mainVolume = x < 24.3 && !(x > 16.3 && z < 4.7);
  if (mainVolume && y >= SLAB_BOTTOM && y < SLAB_TOP + 0.02) return 'render';
  if (y >= SLAB_TOP) return x < 16.35 ? 'teak' : 'limestone';
  if (x < 16.3) return 'limestone';
  if (x < 24.3 && z > 20) return 'limestone';
  if (x < 24.3) return 'render';
  return 'sandstone';
}

// Skylight over the stair hall (hole in the roof and in the stair-hall ceiling).
export const SKYLIGHT = { x0: 18.2, x1: 21.8, z0: 6.0, z1: 11.6 };

// Porch and steps in front of the main door.
export const PORCH = { x0: 15.0, x1: 25.0, z0: 24 + EXT_T / 2, z1: 27.2, y: 0 };
export const STEPS = [
  { z0: 27.2, z1: 27.6, y: -0.15 },
  { z0: 27.6, z1: 28.0, y: -0.3 },
  { z0: 28.0, z1: 28.4, y: -0.45 },
];

// ---------------------------------------------------------------- legacy exports
// Older modules (HUD minimap, dust) import these names; keep them meaningful.
export const walls = wallRuns.map((w) => ({
  a: w.plane === 'z' ? [w.s0, w.c] : [w.c, w.s0], b: w.plane === 'z' ? [w.s1, w.c] : [w.c, w.s1], t: w.t, ext: w.ext,
  openings: openingsOnRun(w).map((o) => ({ kind: o.op.kind, at: o.op.at, w: o.op.w, y0: o.op.y0, y1: o.op.y1 })),
}));
export const porch = { x0: PORCH.x0, x1: PORCH.x1, z0: PORCH.z0, z1: STEPS[STEPS.length - 1].z1 };
export const path = { x0: outdoor.driveway.x0, x1: outdoor.driveway.x1, z0: porch.z1, z1: outdoor.driveway.z1 };
export const garden = { x0: outdoor.garden.x0, x1: outdoor.garden.x1, z0: outdoor.garden.z0, z1: outdoor.garden.z1 };
export const house = HOUSE;
export const ceilingLights = [];
export function roomAt(x, z, y = 0) {
  const id = spaceAt(x, y, z);
  return id ? roomById(id) : null;
}
