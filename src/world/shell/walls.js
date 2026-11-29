// Walls of the mansion: faces split into cells around every opening (so each
// room gets its own wall bucket and the facade its cladding zones), reveals,
// arch spandrels, door/arch architraves, window frames + mullions + glass,
// sills, skirting, timber slat cladding and the wall colliders.
import * as THREE from 'three';
import {
  wallRuns, openingsOnRun, spaceAt, isInterior, floorY, ceilY, claddingAt, SLAB_BOTTOM, SLAB_TOP,
} from '../layout.js';
import { faceBox, facePoint, faceNormal, faceShape, faceExtrude, quad, archPoints, archRise } from './geo.js';

const ROOM_BREAKS = [0, 5, 12, 13, 16, 24, 32, 40];
const PASSABLE = new Set(['door', 'double', 'slide', 'arch']);

function rectQuad(f, s0, s1, y0, y1, d = 0) {
  return quad(facePoint(f, s0, y0, d), facePoint(f, s1, y0, d), facePoint(f, s1, y1, d), facePoint(f, s0, y1, d), faceNormal(f));
}

function sideKey(f, s, y) {
  const p = facePoint(f, s, y, 0.06);
  const id = spaceAt(p.x, p.y, p.z);
  if (id && isInterior(id)) {
    if ((id === 'foyer' || id === 'stairhall') && y > SLAB_BOTTOM && y < SLAB_TOP) return { key: 'band', room: id };
    return { key: `wall:${id}`, room: id };
  }
  if (id === 'balcony') return { key: 'wall:balcony', room: 'balcony' };
  return { key: `ext:${claddingAt(p.x, p.y, p.z)}`, room: null, zone: claddingAt(p.x, p.y, p.z) };
}

export function buildWalls(acc) {
  const roomFaces = new Map(); // room -> [{ f, run, s0, s1, yFloor, yTop, holes }]
  const colliders = [];
  const windows = []; // { op, room, fExt, fInt, s0, s1, y0, y1 }
  const extCells = []; // large exterior cells (for weathering decals)
  const passages = []; // { op, run, s0, s1, y0, y1 } doors / arches / slides

  for (const run of wallRuns) {
    const holes = openingsOnRun(run);
    const sb = new Set([run.s0, run.s1]);
    const yb = new Set([run.y0, run.y1]);
    for (const h of holes) {
      sb.add(h.s0); sb.add(h.s1);
      yb.add(Math.max(run.y0, Math.min(run.y1, h.y0))); yb.add(Math.max(run.y0, Math.min(run.y1, h.y1)));
    }
    for (const b of ROOM_BREAKS) if (b > run.s0 && b < run.s1) sb.add(b);
    for (const b of [0.35, SLAB_BOTTOM, SLAB_TOP]) if (b > run.y0 && b < run.y1) yb.add(b);
    const S = [...sb].sort((a, b) => a - b), Yv = [...yb].sort((a, b) => a - b);
    const sides = [1, -1].map((n) => ({ plane: run.plane, c: run.c + n * run.t / 2, n }));

    // ---- face cells
    for (let i = 0; i < S.length - 1; i++) {
      const s0 = S[i], s1 = S[i + 1];
      if (s1 - s0 < 1e-4) continue;
      const sm = (s0 + s1) / 2;
      for (let j = 0; j < Yv.length - 1; j++) {
        const y0 = Yv[j], y1 = Yv[j + 1];
        if (y1 - y0 < 1e-4) continue;
        const ym = (y0 + y1) / 2;
        if (holes.some((h) => sm > h.s0 && sm < h.s1 && ym > h.y0 && ym < h.y1)) continue;
        for (const f of sides) {
          const k = sideKey(f, sm, ym);
          acc.add(k.key, rectQuad(f, s0, s1, y0, y1));
          if (k.zone === 'teak') slats(acc, f, s0, s1, y0, y1);
          if (k.room && isInterior(k.room) && Math.abs(y0 - floorY(k.room)) < 1e-3 && y1 - y0 >= 0.12) {
            acc.add(`skirt:${k.room}`, faceBox(f, s0, s1, y0, y0 + 0.12, 0, 0.014));
            acc.add(`skirt:${k.room}`, faceBox(f, s0, s1, y0 + 0.12, y0 + 0.135, 0, 0.007));
          }
          if (!k.room && k.zone !== 'base' && (s1 - s0) > 1.2 && (y1 - y0) > 1.2) extCells.push({ f, s0, s1, y0, y1 });
        }
      }
    }

    // ---- openings
    for (const h of holes) {
      const { op } = h;
      const arch = op.kind === 'arch';
      const rise = arch ? archRise(op.w) : 0;
      const ys = h.y1 - rise;
      const mid = (h.s0 + h.s1) / 2;
      const c = { plane: run.plane, c: run.c, n: 1 }; // centre line for reveals
      const half = run.t / 2;
      const extSide = sides.find((f) => !isInterior(spaceAt(...facePoint(f, mid, (h.y0 + h.y1) / 2, 0.06).toArray())));
      const intSide = sides.find((f) => f !== extSide) || sides[0];
      const pi = facePoint(intSide, mid, Math.min(h.y1 - 0.2, h.y0 + 1.2), 0.06);
      const room = spaceAt(pi.x, pi.y, pi.z);
      let revKey = 'reveal';
      if (run.ext && extSide) {
        const pe = facePoint(extSide, mid, (h.y0 + h.y1) / 2, 0.06);
        const z = claddingAt(pe.x, pe.y, pe.z);
        revKey = PASSABLE.has(op.kind) || z === 'teak' ? 'metal' : `ext:${z === 'base' ? 'limestone' : z}`;
      } else if (op.kind === 'door' || op.kind === 'double') revKey = 'casing';

      // spandrels of arches
      if (arch) {
        const pts = archPoints(h.s0, h.s1, ys, rise, 24);
        for (const f of sides) {
          const k = sideKey(f, mid, ys + rise * 0.5).key;
          acc.add(k, faceShape(f, [...pts.slice(0, 13), [h.s0, h.y1]]));
          acc.add(k, faceShape(f, [...pts.slice(12), [h.s1, h.y1]]));
        }
        for (let i = 0; i < pts.length - 1; i++) {
          const [a, ay] = pts[i], [b, by] = pts[i + 1];
          const mx = (a + b) / 2, my = (ay + by) / 2;
          const nrm = new THREE.Vector3().subVectors(facePoint(c, mid, ys), facePoint(c, mx, my)).normalize();
          acc.add(revKey, quad(facePoint(c, a, ay, -half), facePoint(c, b, by, -half), facePoint(c, b, by, half), facePoint(c, a, ay, half), nrm));
        }
      }
      // jambs, head, sill
      const jTop = arch ? ys : h.y1;
      const sAxis = run.plane === 'z' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
      if (h.s0 > run.s0 + 1e-3) acc.add(revKey, quad(facePoint(c, h.s0, h.y0, -half), facePoint(c, h.s0, jTop, -half), facePoint(c, h.s0, jTop, half), facePoint(c, h.s0, h.y0, half), sAxis));
      if (h.s1 < run.s1 - 1e-3) acc.add(revKey, quad(facePoint(c, h.s1, h.y0, -half), facePoint(c, h.s1, jTop, -half), facePoint(c, h.s1, jTop, half), facePoint(c, h.s1, h.y0, half), sAxis.clone().negate()));
      if (!arch && h.y1 < run.y1 - 1e-3) acc.add(revKey, quad(facePoint(c, h.s0, h.y1, -half), facePoint(c, h.s1, h.y1, -half), facePoint(c, h.s1, h.y1, half), facePoint(c, h.s0, h.y1, half), new THREE.Vector3(0, -1, 0)));
      if (h.y0 > run.y0 + 0.01) acc.add(revKey, quad(facePoint(c, h.s0, h.y0, -half), facePoint(c, h.s1, h.y0, -half), facePoint(c, h.s1, h.y0, half), facePoint(c, h.s0, h.y0, half), new THREE.Vector3(0, 1, 0)));

      // architraves on interior doors and arches
      if (!run.ext && (op.kind === 'door' || op.kind === 'double' || arch)) {
        const b = arch ? 0.14 : 0.085;
        let inner, outer;
        if (arch) {
          inner = [[h.s0, h.y0], ...archPoints(h.s0, h.s1, ys, rise, 28), [h.s1, h.y0]];
          outer = [[h.s1 + b, h.y0], ...archPoints(h.s0, h.s1, ys, rise, 28, b).reverse(), [h.s0 - b, h.y0]];
        } else {
          inner = [[h.s0, h.y0], [h.s0, h.y1], [h.s1, h.y1], [h.s1, h.y0]];
          outer = [[h.s1 + b, h.y0], [h.s1 + b, h.y1 + b], [h.s0 - b, h.y1 + b], [h.s0 - b, h.y0]];
        }
        for (const f of sides) {
          acc.add('casing', faceExtrude(f, [...inner, ...outer], 0.022, { bevel: 0.007 }));
          // plinth blocks at the foot of the casing
          acc.add('casing', faceBox(f, h.s0 - b - 0.01, h.s0, h.y0, h.y0 + 0.2, 0, 0.03));
          acc.add('casing', faceBox(f, h.s1, h.s1 + b + 0.01, h.y0, h.y0 + 0.2, 0, 0.03));
          if (arch) { // keystone
            acc.add('casing', faceExtrude(f, [[mid - 0.09, h.y1 - 0.06], [mid + 0.09, h.y1 - 0.06], [mid + 0.12, h.y1 + b + 0.06], [mid - 0.12, h.y1 + b + 0.06]], 0.04, { bevel: 0.008 }));
          }
        }
      }

      if (PASSABLE.has(op.kind)) passages.push({ op, run, s0: h.s0, s1: h.s1, y0: h.y0, y1: h.y1, extSide, intSide, room });
      if (op.kind === 'window' || op.kind === 'glasswall' || op.kind === 'slide') {
        const fExt = extSide || sides[0];
        const fInt = intSide;
        windowUnit(acc, op, fExt, fInt, run.t, h, room);
        if (op.kind !== 'slide') windows.push({ op, room, fExt, fInt, s0: h.s0, s1: h.s1, y0: h.y0, y1: h.y1 });
      }
    }

    // ---- room faces (for wall finishes, decor and damage)
    const rb = [run.s0, run.s1, ...ROOM_BREAKS.filter((b) => b > run.s0 && b < run.s1)].sort((a, b) => a - b);
    for (const f of sides) {
      const seen = new Set();
      for (let i = 0; i < rb.length - 1; i++) {
        const s0 = rb[i], s1 = rb[i + 1], sm = (s0 + s1) / 2;
        for (const ly of [1.2, 5.2]) {
          if (ly < run.y0 || ly > run.y1) continue;
          const p = facePoint(f, sm, ly, 0.06);
          const id = spaceAt(p.x, p.y, p.z);
          if (!id || seen.has(`${id}:${i}`)) continue;
          seen.add(`${id}:${i}`);
          const yFloor = floorY(id);
          const yTop = Math.min(run.y1, id === 'balcony' ? run.y1 : ceilY(id));
          if (yTop - Math.max(yFloor, run.y0) < 0.5) continue;
          if (!roomFaces.has(id)) roomFaces.set(id, []);
          roomFaces.get(id).push({ f, run, s0, s1, yFloor: Math.max(yFloor, run.y0), yTop, holes: holes.filter((h) => h.s1 > s0 && h.s0 < s1) });
        }
      }
    }

    // ---- colliders
    const pass = holes.filter((h) => PASSABLE.has(h.op.kind));
    const cuts = [...new Set([run.s0, run.s1, ...pass.flatMap((h) => [h.s0, h.s1])])].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1], sm = (s0 + s1) / 2;
      const hole = pass.find((h) => sm > h.s0 && sm < h.s1);
      const y0 = hole ? hole.y1 : run.y0;
      if (run.y1 - y0 < 0.05) continue;
      const a = run.c - run.t / 2, b = run.c + run.t / 2;
      colliders.push(run.plane === 'z' ? { x0: s0, x1: s1, z0: a, z1: b, y0, y1: run.y1 } : { x0: a, x1: b, z0: s0, z1: s1, y0, y1: run.y1 });
    }
  }
  return { roomFaces, colliders, windows, extCells, passages };
}

// Vertical timber battens over the dark backing of the teak-clad volume.
function slats(acc, f, s0, s1, y0, y1) {
  const P = 0.1, W = 0.045;
  for (let k = Math.ceil((s0 + W / 2) / P); k * P + W / 2 <= s1; k++) {
    const s = k * P;
    if (s - W / 2 < s0) continue;
    acc.add('slat', faceBox(f, s - W / 2, s + W / 2, y0, y1, 0.004, 0.04));
  }
}

// Window / glass wall / slide frame: slim metal frame set back in the reveal,
// mullions, glass, exterior stone sill with drip and an interior sill board.
function windowUnit(acc, op, fExt, fInt, t, h, room) {
  const fk = `frame:${room || 'exterior'}`;
  const FW = op.kind === 'glasswall' ? 0.05 : 0.06;
  const d0 = -0.16, d1 = -0.07; // depth inside the reveal from the exterior face
  const { s0, s1, y0, y1 } = h;
  acc.add(fk, faceBox(fExt, s0, s0 + FW, y0, y1, d0, d1));
  acc.add(fk, faceBox(fExt, s1 - FW, s1, y0, y1, d0, d1));
  acc.add(fk, faceBox(fExt, s0 + FW, s1 - FW, y1 - FW, y1, d0, d1));
  acc.add(fk, faceBox(fExt, s0 + FW, s1 - FW, y0, y0 + FW * (op.kind === 'slide' ? 0.6 : 1), d0, d1));
  if (op.kind === 'slide') return;
  const w = s1 - s0, hgt = y1 - y0;
  const panes = Math.max(1, Math.round(w / (op.kind === 'glasswall' ? 2.15 : 1.45)));
  for (let i = 1; i < panes; i++) {
    const s = s0 + (w * i) / panes;
    acc.add(fk, faceBox(fExt, s - 0.025, s + 0.025, y0 + FW, y1 - FW, d0 - 0.01, d1 + 0.005));
  }
  if (op.kind === 'window' && hgt > 2.6) {
    const yt = y0 + hgt * 0.74;
    acc.add(fk, faceBox(fExt, s0 + FW, s1 - FW, yt - 0.025, yt + 0.025, d0 - 0.01, d1 + 0.005));
  }
  const gk = op.frosted ? `frost:${room}` : `glass:${room || 'exterior'}`;
  acc.add(gk, rectQuad(fExt, s0 + 0.01, s1 - 0.01, y0 + 0.01, y1 - 0.01, (d0 + d1) / 2));
  if (y0 > 0.2) {
    acc.add('sill', faceBox(fExt, s0 - 0.05, s1 + 0.05, y0 - 0.06, y0, d0, 0.06));
    acc.add('sill', faceBox(fExt, s0 - 0.05, s1 + 0.05, y0 - 0.075, y0 - 0.06, 0.03, 0.06)); // drip
  }
  if (y0 > 0.3 && room) {
    acc.add('sill', faceBox(fInt, s0 - 0.04, s1 + 0.04, y0 - 0.035, y0 + 0.005, -(t + d0) - 0.005, 0.035));
  }
}
