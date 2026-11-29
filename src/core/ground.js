// Walkable surfaces and colliders for the whole property (multi-level).
// See docs/ARCHITECTURE.md ("Ground & collision").
//
// Surfaces:  { kind: 'rect', x0, x1, z0, z1, y, id? }
//            { kind: 'ramp', x0, x1, z0, z1, axis: 'x'|'z', from, to, y0, y1, id? }
//               (height y0 at coordinate `from`, y1 at `to`, linear in between)
// Terrain:   a function (x, z) => y used where no surface applies.
// Colliders: { x0, x1, z0, z1, y0, y1, id?, tag? } axis-aligned boxes.
import { bus } from './events.js';

export const STEP_UP = 0.45; // max height the player can step up onto
const surfaces = [];
const staticBoxes = [];
const groups = new Map(); // id -> { boxes, enabled }
let terrain = () => 0;

export const ground = {
  addSurface(s) {
    surfaces.push(s);
    return s;
  },
  removeSurface(s) {
    const i = surfaces.indexOf(s);
    if (i >= 0) surfaces.splice(i, 1);
  },
  setTerrain(fn) {
    terrain = fn;
  },
  terrainAt(x, z) {
    return terrain(x, z);
  },

  // Height of the floor under (x, z) for something currently at height y:
  // the highest surface that is not more than STEP_UP above y. Falls back to
  // the terrain. Returns -Infinity if nothing is below.
  heightAt(x, z, y = 0) {
    let best = -Infinity;
    for (const s of surfaces) {
      if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
      let h;
      if (s.kind === 'ramp') {
        const c = s.axis === 'x' ? x : z;
        const t = Math.min(1, Math.max(0, (c - s.from) / (s.to - s.from)));
        h = s.y0 + (s.y1 - s.y0) * t;
      } else h = s.y;
      if (h <= y + STEP_UP && h > best) best = h;
    }
    const t = terrain(x, z);
    if (t <= y + STEP_UP && t > best) best = t;
    return best;
  },

  // Static colliders (walls, fixed objects). Pass boxes with y0/y1.
  addStatic(...boxes) {
    for (const b of boxes) staticBoxes.push(normalise(b));
  },

  // Named, switchable collider groups (locked-area barriers, furniture in a
  // slot, a parked car...). set() replaces the group's boxes.
  setGroup(id, boxes, enabled = true) {
    groups.set(id, { boxes: boxes.map(normalise), enabled });
    bus.emit('ground:changed', id);
  },
  enableGroup(id, enabled) {
    const g = groups.get(id);
    if (g) g.enabled = enabled;
  },
  removeGroup(id) {
    groups.delete(id);
  },

  // All boxes that overlap the vertical span [y0, y1].
  collidersFor(y0, y1, out = []) {
    out.length = 0;
    for (const b of staticBoxes) if (b.y1 > y0 && b.y0 < y1) out.push(b);
    for (const g of groups.values()) {
      if (!g.enabled) continue;
      for (const b of g.boxes) if (b.y1 > y0 && b.y0 < y1) out.push(b);
    }
    return out;
  },

  get surfaces() { return surfaces; },
  get statics() { return staticBoxes; },
  get groups() { return groups; },
};

function normalise(b) {
  return { y0: 0, y1: 3.6, ...b };
}
