// Boundaries and zone borders: the stone boundary wall with the main gate on
// the road, wrought-iron railings on stone plinths (riverside line, property
// sides), tall clipped hedge walls between the front court and the garden /
// car court, stone gate piers with lanterns, and animated iron gates. Gates of
// locked zones stay shut (collider group `zone:<id>`) and open when the zone
// is unlocked. Static parts are merged (a few draw calls for the whole estate).
import * as THREE from 'three';
import { MAT, metreUV } from '../../render/matlib.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { terrainHeight } from './terrain.js';
import { merge, mesh, segmentBox, boxMetreUV } from './util.js';

// Tall clipped hedge walls along the zone borders [x0, z0, x1, z1, h, w]
// (gaps are left for the gates).
export const ZONE_HEDGES = [
  [14, 24.4, 14, 31.2, 1.7, 0.9], [14, 31.2, 8, 31.2, 1.7, 0.9], [8, 31.2, 8, 39.6, 1.7, 0.9], [8, 45.4, 8, 99.2, 1.7, 0.9],
  [32, 24.4, 32, 37.1, 1.7, 0.9], [32, 44.4, 32, 99.2, 1.7, 0.9],
];

// Gates: hinge line from (x0,z0) to (x1,z1); zone = what it guards.
export const GATES = [
  { id: 'gate-garden', zone: 'garden', x0: 8, z0: 39.8, x1: 8, z1: 45.2, leaves: 2, h: 1.9, swing: 1 },
  { id: 'gate-parking', zone: 'parking', x0: 32, z0: 37.3, x1: 32, z1: 44.2, leaves: 2, h: 1.9, swing: -1 },
  { id: 'gate-river-west', zone: 'riverside', x0: -7.3, z0: 0, x1: -4.7, z1: 0, leaves: 1, h: 1.6, swing: 1 },
  { id: 'gate-river-east', zone: 'riverside', x0: 44.7, z0: 0, x1: 47.3, z1: 0, leaves: 1, h: 1.6, swing: 1 },
  { id: 'gate-main', zone: null, x0: 16.6, z0: 100, x1: 23.4, z1: 100, leaves: 2, h: 2.6, swing: -1 },
];

const PIER = 0.6;

export function buildFences() {
  const group = new THREE.Group();
  group.name = 'fences';
  const colliders = [];
  const stone = [], coping = [], iron = [], gild = [];
  const lime = MAT.stone('limestone'), granite = MAT.stone('granite');
  const ironMat = MAT.metal('blackSteel'), brass = MAT.metal('brass');

  const pier = (x, z, h, lantern = false) => {
    const y = terrainHeight(x, z);
    const g = new RoundedBoxGeometry(PIER, h, PIER, 2, 0.03);
    boxMetreUV(g, PIER, h, PIER);
    stone.push(g.translate(x, y + h / 2, z));
    const cap = new RoundedBoxGeometry(PIER + 0.16, 0.14, PIER + 0.16, 2, 0.03);
    coping.push(cap.translate(x, y + h + 0.07, z));
    coping.push(new THREE.SphereGeometry(0.17, 16, 10).translate(x, y + h + 0.3, z));
    colliders.push({ x0: x - PIER / 2, x1: x + PIER / 2, z0: z - PIER / 2, z1: z + PIER / 2, y0: y - 0.5, y1: y + h + 0.5 });
    return lantern ? new THREE.Vector3(x, y + h + 0.3, z) : null;
  };

  // Iron railing on a plinth between two points, following the terrain.
  const railing = (x0, z0, x1, z1, { h = 1.35, plinth = 0.4, post = 3 } = {}) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / post));
    for (let i = 0; i < n; i++) {
      const ax = x0 + ((x1 - x0) * i) / n, az = z0 + ((z1 - z0) * i) / n;
      const bx = x0 + ((x1 - x0) * (i + 1)) / n, bz = z0 + ((z1 - z0) * (i + 1)) / n;
      const y = Math.min(terrainHeight(ax, az), terrainHeight(bx, bz));
      stone.push(segmentBox(ax, az, bx, bz, 0.36, y - 0.3, y + plinth));
      coping.push(segmentBox(ax, az, bx, bz, 0.44, y + plinth, y + plinth + 0.06));
      const seg = Math.hypot(bx - ax, bz - az), pk = Math.floor(seg / 0.14);
      for (let k = 0; k < pk; k++) {
        const t = (k + 0.5) / pk, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        iron.push(new THREE.BoxGeometry(0.022, h, 0.022).translate(px, y + plinth + h / 2, pz));
        if (k % 2 === 0) gild.push(new THREE.ConeGeometry(0.03, 0.1, 6).translate(px, y + plinth + h + 0.05, pz));
      }
      for (const ry of [0.12, h - 0.12]) iron.push(segmentBox(ax, az, bx, bz, 0.035, y + plinth + ry - 0.02, y + plinth + ry + 0.02));
      iron.push(new THREE.BoxGeometry(0.08, h + 0.1, 0.08).translate(ax, y + plinth + (h + 0.1) / 2, az));
      gild.push(new THREE.SphereGeometry(0.05, 10, 8).translate(ax, y + plinth + h + 0.15, az));
    }
    const pad = 0.25;
    colliders.push({ x0: Math.min(x0, x1) - pad, x1: Math.max(x0, x1) + pad, z0: Math.min(z0, z1) - pad, z1: Math.max(z0, z1) + pad, y0: -3, y1: 4 });
  };

  // Solid ashlar boundary wall with piers.
  const wall = (x0, x1, z, h = 1.5) => {
    const n = Math.max(1, Math.round((x1 - x0) / 6));
    for (let i = 0; i < n; i++) {
      const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n;
      stone.push(segmentBox(a, z, b, z, 0.45, -0.2, h));
      coping.push(segmentBox(a, z, b, z, 0.58, h, h + 0.1));
      if (i) pier(a, z, h + 0.35);
    }
    colliders.push({ x0, x1, z0: z - 0.35, z1: z + 0.35, y0: -1, y1: 4 });
  };

  const lanterns = [];
  // ---- south boundary wall + main gate piers
  wall(-70, 16.3, 100);
  wall(23.7, 110, 100);
  for (const x of [-70, 110]) pier(x, 100, 1.9);
  lanterns.push(pier(16.0, 100, 2.9, true), pier(24.0, 100, 2.9, true));
  // ---- property sides (railings on plinths down to the river bank)
  railing(-70, 99.6, -70, -26);
  railing(110, 99.6, 110, -26);
  // ---- riverside line along z = 0, outside the house (gaps for the gates)
  railing(-70, 0, -7.6, 0);
  railing(-4.4, 0, -0.15, 0);
  railing(40.15, 0, 44.4, 0);
  railing(47.6, 0, 110, 0);
  // ---- zone gate piers (stone, lanterns on the front-court gates)
  for (const g of GATES) {
    if (g.zone === null) continue;
    const big = g.leaves === 2;
    const dx = Math.sign(g.x1 - g.x0) * (PIER / 2 - 0.05), dz = Math.sign(g.z1 - g.z0) * (PIER / 2 - 0.05);
    const p0 = pier(g.x0 - dx, g.z0 - dz, big ? 2.2 : 1.9, big);
    const p1 = pier(g.x1 + dx, g.z1 + dz, big ? 2.2 : 1.9, big);
    if (big) lanterns.push(p0, p1);
  }

  const stoneMesh = mesh(merge(stone), lime);
  const copingG = merge(coping);
  metreUV(copingG);
  group.add(stoneMesh, mesh(copingG, granite), mesh(merge(iron), ironMat), mesh(merge(gild), brass, { cast: false }));

  // ---- gates
  const gates = GATES.map((spec) => buildGate(spec, ironMat, brass));
  for (const g of gates) group.add(g.object);

  return { group, colliders, gates, lanterns: lanterns.filter(Boolean) };
}

// A wrought-iron gate leaf of length L along local +x from its hinge.
function leafGeometry(L, h, arch) {
  const iron = [], gild = [];
  const bottom = 0.08;
  iron.push(new THREE.BoxGeometry(0.06, h, 0.06).translate(0.03, h / 2, 0)); // hinge stile
  iron.push(new THREE.BoxGeometry(0.05, h * 0.85, 0.05).translate(L - 0.03, (h * 0.85) / 2, 0)); // meeting stile
  for (const y of [bottom + 0.05, 0.45, h * 0.68]) iron.push(new THREE.BoxGeometry(L, 0.045, 0.045).translate(L / 2, y, 0));
  const bars = Math.floor(L / 0.12);
  for (let i = 1; i < bars; i++) {
    const x = (i / bars) * L;
    const t = x / L;
    const top = arch > 0 ? h * 0.78 + arch * Math.sin(t * Math.PI * 0.5) * (1 - t * 0.2) : h * 0.82;
    iron.push(new THREE.BoxGeometry(0.02, top - bottom, 0.02).translate(x, bottom + (top - bottom) / 2, 0));
    gild.push(new THREE.ConeGeometry(0.025, 0.09, 6).translate(x, top + 0.04, 0));
  }
  // top arch rail
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push(new THREE.Vector3(t * L, h * 0.78 + (arch > 0 ? arch * Math.sin(t * Math.PI * 0.5) * (1 - t * 0.2) : h * 0.04) - 0.03, 0));
  }
  iron.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.022, 6, false));
  // scrolls in the lower panel
  for (let i = 0; i < Math.max(1, Math.floor(L / 0.7)); i++) {
    const cx = (i + 0.5) * (L / Math.max(1, Math.floor(L / 0.7)));
    const ring = new THREE.TorusGeometry(0.14, 0.014, 6, 24).translate(cx, 0.27, 0);
    iron.push(ring);
    gild.push(new THREE.SphereGeometry(0.035, 10, 8).translate(cx, 0.27, 0));
  }
  return { iron: merge(iron), gild: merge(gild) };
}

function buildGate(spec, ironMat, brass) {
  const object = new THREE.Group();
  object.name = spec.id;
  const dx = spec.x1 - spec.x0, dz = spec.z1 - spec.z0;
  const width = Math.hypot(dx, dz), theta = Math.atan2(dz, dx);
  const y = terrainHeight((spec.x0 + spec.x1) / 2, (spec.z0 + spec.z1) / 2);
  const L = spec.leaves === 2 ? width / 2 - 0.02 : width - 0.04;
  const geo = leafGeometry(L, spec.h, spec.leaves === 2 ? 0.35 : 0.15);
  const leaves = [];
  const mk = (hx, hz, base, mirror) => {
    const pivot = new THREE.Group();
    pivot.position.set(hx, y, hz);
    pivot.rotation.y = base;
    const inner = new THREE.Group();
    if (mirror) inner.scale.z = -1;
    inner.add(mesh(geo.iron, ironMat), mesh(geo.gild, brass, { cast: false }));
    pivot.add(inner);
    object.add(pivot);
    leaves.push({ pivot, base, dir: mirror ? -1 : 1 });
  };
  mk(spec.x0, spec.z0, -theta, false);
  if (spec.leaves === 2) mk(spec.x1, spec.z1, -(theta + Math.PI), true);

  const box = {
    x0: Math.min(spec.x0, spec.x1) - 0.15, x1: Math.max(spec.x0, spec.x1) + 0.15,
    z0: Math.min(spec.z0, spec.z1) - 0.15, z1: Math.max(spec.z0, spec.z1) + 0.15, y0: y - 1, y1: y + 3,
  };
  const gate = {
    spec, object, box, open: 0, target: 0,
    centre: new THREE.Vector3((spec.x0 + spec.x1) / 2, y + 1.2, (spec.z0 + spec.z1) / 2),
    setOpen(o) { gate.target = o ? 1 : 0; },
    update(dt) {
      if (gate.open === gate.target) return false;
      const s = dt * 0.55;
      gate.open = gate.target > gate.open ? Math.min(1, gate.open + s) : Math.max(0, gate.open - s);
      const e = gate.open * gate.open * (3 - 2 * gate.open);
      for (const l of leaves) l.pivot.rotation.y = l.base + l.dir * spec.swing * e * 1.75;
      return true;
    },
    snap(o) {
      gate.target = gate.open = o ? 1 : 0;
      for (const l of leaves) l.pivot.rotation.y = l.base + l.dir * spec.swing * gate.open * 1.75;
    },
  };
  return gate;
}
