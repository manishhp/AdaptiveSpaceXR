// Horizontal structure of the mansion: room floors and ceilings, the first-floor
// slab edges, the cantilevered roof plate with parapets, coping, soffit lights
// and the stair-hall skylight, the east-wing roof terrace (balcony) slab with
// planted ledges, frameless glass balustrade and a cantilevered louvred canopy,
// the plinth / base course, the stone porch with steps and the entrance canopy.
import * as THREE from 'three';
import { rooms, LEVEL_Y, CEIL } from '../zones.js';
import {
  ROOF_Y0, ROOF_Y1, PARAPET, SKYLIGHT, PORCH, STEPS, BALUSTRADE, SLAB_BOTTOM, SLAB_TOP,
} from '../layout.js';
import { box, rbox, hplane, quad, cyl, rod, prng, metreUV } from './geo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Extruded horizontal plate from an (x, z) polygon, between y0 and y1.
function plate(pts, y0, y1, holes = []) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, z))));
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false });
  g.rotateX(Math.PI / 2).translate(0, y1, 0);
  return metreUV(g);
}
function flat(pts, y, holes = []) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, z))));
  const g = new THREE.ShapeGeometry(s).rotateX(Math.PI / 2);
  // ShapeGeometry faces +z; after the rotation they face -y. Flip to face up.
  const idx = g.index.array;
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  g.translate(0, y, 0);
  return metreUV(g);
}
const rectPts = (r) => [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]];

export const MAIN_ROOF = [[-0.95, -1.15], [16.85, -1.15], [16.85, 4.2], [24.8, 4.2], [24.8, 25.75], [-0.95, 25.75]];
export const WING_SLAB = [[16.22, -0.85], [41.0, -0.85], [41.0, 25.2], [24.22, 25.2], [24.22, 4.78], [16.22, 4.78]];
export const PERGOLA = { x0: 24.22, x1: 28.6, z0: 12.6, z1: 23.4, y: 6.85 };

export function buildStructure(acc, ground) {
  const lights = { soffit: [], terrace: [], canopy: [] }; // fixture anchor points
  const balCols = [];

  // ---------------------------------------------------------------- floors & ceilings
  for (const r of rooms) {
    const y = LEVEL_Y[r.level];
    acc.add(`floor:${r.id}`, hplane(r.x0, r.x1, r.z0, r.z1, y + 0.001, true));
    ground.addSurface({ kind: 'rect', x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y, id: `floor:${r.id}` });
    if (r.level === 0 && r.id !== 'foyer' && r.id !== 'stairhall') acc.add(`ceil:${r.id}`, hplane(r.x0, r.x1, r.z0, r.z1, CEIL[0], false));
    if (r.level === 1 && r.id !== 'balcony') acc.add(`ceil:${r.id}`, hplane(r.x0, r.x1, r.z0, r.z1, CEIL[1], false));
  }
  // double-height voids: ceilings at 7.4 (stair hall around the skylight)
  acc.add('ceil:foyer', hplane(16, 24, 16, 24, CEIL[1], false));
  const S = SKYLIGHT;
  acc.add('ceil:stairhall', hplane(16, 24, 5, S.z0, CEIL[1], false));
  acc.add('ceil:stairhall', hplane(16, 24, S.z1, 13, CEIL[1], false));
  acc.add('ceil:stairhall', hplane(16, S.x0, S.z0, S.z1, CEIL[1], false));
  acc.add('ceil:stairhall', hplane(S.x1, 24, S.z0, S.z1, CEIL[1], false));
  // skylight well
  const wy0 = CEIL[1], wy1 = ROOF_Y1 + 0.3;
  acc.add('reveal', quad(V(S.x0, wy0, S.z0), V(S.x1, wy0, S.z0), V(S.x1, wy1, S.z0), V(S.x0, wy1, S.z0), V(0, 0, 1)));
  acc.add('reveal', quad(V(S.x0, wy0, S.z1), V(S.x1, wy0, S.z1), V(S.x1, wy1, S.z1), V(S.x0, wy1, S.z1), V(0, 0, -1)));
  acc.add('reveal', quad(V(S.x0, wy0, S.z0), V(S.x0, wy0, S.z1), V(S.x0, wy1, S.z1), V(S.x0, wy1, S.z0), V(1, 0, 0)));
  acc.add('reveal', quad(V(S.x1, wy0, S.z0), V(S.x1, wy0, S.z1), V(S.x1, wy1, S.z1), V(S.x1, wy1, S.z0), V(-1, 0, 0)));

  // gallery bridge: underside + exposed slab edges with a brass shadow line
  acc.add('ceil:stairhall', hplane(16, 24, 13, 16, SLAB_BOTTOM, false));
  for (const [z, n] of [[13, -1], [16, 1]]) {
    acc.add('band', quad(V(16.08, SLAB_BOTTOM, z), V(23.92, SLAB_BOTTOM, z), V(23.92, SLAB_TOP, z), V(16.08, SLAB_TOP, z), V(0, 0, n)));
    acc.box('brass', 16.08, 23.92, SLAB_BOTTOM + 0.05, SLAB_BOTTOM + 0.065, z - 0.006, z + 0.006);
  }

  // ---------------------------------------------------------------- main roof
  const sky = [[S.x0, S.z0], [S.x1, S.z0], [S.x1, S.z1], [S.x0, S.z1]];
  acc.add('fascia', plate(MAIN_ROOF, ROOF_Y0, ROOF_Y1, [sky]));
  acc.add('roof', flat(MAIN_ROOF, ROOF_Y1 + 0.004, [sky]));
  parapet(acc, MAIN_ROOF, ROOF_Y1, PARAPET);
  // shadow-gap reveal under the plate edge (dark metal) + soffit lights
  for (let x = 1.2; x <= 23.6; x += 2.2) { lights.soffit.push(V(x, ROOF_Y0 - 0.01, 25.0)); downlight(acc, x, ROOF_Y0, 25.0, 'soffitLed'); }
  for (let x = 1.2; x <= 16; x += 2.4) downlight(acc, x, ROOF_Y0, -0.62, 'soffitLed');
  for (let z = 1.5; z <= 23; z += 2.4) downlight(acc, -0.55, ROOF_Y0, z, 'soffitLed');
  acc.box('soffitLed', -0.9, 24.75, ROOF_Y0 - 0.012, ROOF_Y0, 25.62, 25.66);
  // skylight lantern
  skylight(acc, S);
  // roof hatch & louvred plant enclosure
  acc.rbox('fascia', 5.4, 6.6, ROOF_Y1, ROOF_Y1 + 0.55, 6.4, 7.6, 0.02);
  acc.box('coping', 5.35, 6.65, ROOF_Y1 + 0.55, ROOF_Y1 + 0.6, 6.35, 7.65);
  for (let x = 9.6; x <= 13.4; x += 0.12) acc.box('coping', x, x + 0.03, ROOF_Y1, ROOF_Y1 + 0.9, 1.4, 1.43), acc.box('coping', x, x + 0.03, ROOF_Y1, ROOF_Y1 + 0.9, 3.6, 3.63);
  for (let z = 1.4; z <= 3.6; z += 0.12) acc.box('coping', 9.6, 9.63, ROOF_Y1, ROOF_Y1 + 0.9, z, z + 0.03), acc.box('coping', 13.4, 13.43, ROOF_Y1, ROOF_Y1 + 0.9, z, z + 0.03);

  // ---------------------------------------------------------------- east wing slab / balcony
  acc.add('fascia', plate(WING_SLAB, SLAB_BOTTOM + 0.02, SLAB_TOP - 0.02));
  acc.add('roof', hplane(16.22, 24.0, -0.85, 4.78, SLAB_TOP - 0.01, true)); // rear-lobby roof
  acc.add('roof', hplane(24.0, 41.0, -0.85, 0, SLAB_TOP - 0.01, true));
  acc.add('roof', hplane(24.22, 41.0, 24, 25.2, SLAB_TOP - 0.01, true));
  acc.add('roof', hplane(40, 41.0, 0, 24, SLAB_TOP - 0.01, true));
  // coping strip on the slab edge
  for (const [x0, x1, z0, z1] of [[16.17, 41.05, -0.9, -0.82], [24.22, 41.05, 25.12, 25.25], [40.97, 41.05, -0.9, 25.25], [16.17, 16.25, -0.9, 4.78]]) {
    acc.box('coping', x0, x1, SLAB_TOP - 0.02, SLAB_TOP + 0.03, z0, z1);
  }
  for (let x = 25.2; x <= 40.5; x += 2.1) { downlight(acc, x, SLAB_BOTTOM + 0.02, 24.75, 'soffitLed'); lights.soffit.push(V(x, SLAB_BOTTOM, 24.75)); }
  for (let z = 1.2; z <= 23.5; z += 2.4) downlight(acc, 40.6, SLAB_BOTTOM + 0.02, z, 'soffitLed');
  // planted ledges outside the balustrade
  const R = prng(77);
  const ledge = (x0, x1, z0, z1) => {
    acc.rbox('planter', x0, x1, SLAB_TOP, SLAB_TOP + 0.34, z0, z1, 0.015);
    const alongX = x1 - x0 > z1 - z0;
    const L = alongX ? x1 - x0 : z1 - z0;
    for (let s = 0.2; s < L - 0.2; s += 0.42 + R() * 0.2) {
      const h = 0.22 + R() * 0.18, r = 0.2 + R() * 0.1;
      const cx = alongX ? x0 + s : (x0 + x1) / 2, cz = alongX ? (z0 + z1) / 2 : z0 + s;
      acc.add('hedge', rbox(cx - r, cx + r, SLAB_TOP + 0.3, SLAB_TOP + 0.3 + h, cz - r * 0.8, cz + r * 0.8, 0.12, 3));
    }
  };
  ledge(24.3, 40.95, 24.25, 25.05);
  ledge(24.3, 40.95, -0.78, -0.08);
  ledge(40.25, 40.95, 0.1, 23.9);
  // frameless glass balustrade (collidable)
  const balRuns = [
    { a: [24.0, 0.06], b: [40.0, 0.06] }, { a: [24.22, 23.94], b: [40.0, 23.94] },
    { a: [39.94, 0.06], b: [39.94, 23.94] }, { a: [24.06, 0.06], b: [24.06, 4.78] },
  ];
  for (const r of balRuns) balColsAdd(acc, balCols, r.a, r.b, SLAB_TOP);

  // louvred canopy cantilevered from the east wall over part of the terrace
  const P = PERGOLA;
  acc.box('steel', P.x0, P.x1, P.y, P.y + 0.26, P.z0, P.z0 + 0.12);
  acc.box('steel', P.x0, P.x1, P.y, P.y + 0.26, P.z1 - 0.12, P.z1);
  acc.box('steel', P.x1 - 0.12, P.x1, P.y, P.y + 0.26, P.z0, P.z1);
  acc.box('steel', P.x0, P.x0 + 0.1, P.y - 0.05, P.y + 0.31, P.z0, P.z1); // wall plate
  for (let x = P.x0 + 0.25; x < P.x1 - 0.2; x += 0.24) acc.rbox('slat', x, x + 0.07, P.y + 0.04, P.y + 0.22, P.z0 + 0.12, P.z1 - 0.12, 0.012);
  for (const z of [P.z0 + 0.06, P.z1 - 0.06]) acc.add('steel', rod(V(P.x1 - 0.06, P.y + 0.26, z), V(P.x0, 7.3, z), 0.012));
  acc.box('terraceLed', P.x0 + 0.1, P.x1 - 0.12, P.y - 0.012, P.y, P.z0 + 0.04, P.z0 + 0.08);
  acc.box('terraceLed', P.x0 + 0.1, P.x1 - 0.12, P.y - 0.012, P.y, P.z1 - 0.08, P.z1 - 0.04);
  lights.terrace.push(V((P.x0 + P.x1) / 2, P.y - 0.2, (P.z0 + P.z1) / 2));

  // ---------------------------------------------------------------- plinth, porch, canopy
  const PL = -0.9, o = 0.21;
  acc.box('base', -o, PORCH.x0, PL, 0, 24.0, 24 + o);
  acc.box('base', PORCH.x1, 40 + o, PL, 0, 24.0, 24 + o);
  acc.box('base', -o, 40 + o, PL, 0, -o, 0);
  acc.box('base', -o, 0, PL, 0, 0, 24);
  acc.box('base', 40, 40 + o, PL, 0, 0, 24);
  acc.rbox('porch', PORCH.x0, PORCH.x1, PL, 0, PORCH.z0, PORCH.z1, 0.012);
  ground.addSurface({ kind: 'rect', x0: PORCH.x0, x1: PORCH.x1, z0: 24, z1: PORCH.z1, y: 0, id: 'porch' });
  STEPS.forEach((s, i) => {
    const inset = 0.25 * (i + 1);
    acc.rbox('porch', PORCH.x0 + inset, PORCH.x1 - inset, PL, s.y, s.z0 - 0.02, s.z1, 0.015);
    ground.addSurface({ kind: 'rect', x0: PORCH.x0 + inset, x1: PORCH.x1 - inset, z0: s.z0, z1: s.z1, y: s.y, id: `step${i}` });
  });
  // bronze-lined planters flanking the steps
  for (const x of [PORCH.x0 + 0.1, PORCH.x1 - 1.1]) {
    acc.rbox('planter', x, x + 1.0, 0, 0.6, 25.9, 26.9, 0.02);
    acc.add('hedge', rbox(x + 0.08, x + 0.92, 0.55, 1.05, 25.98, 26.82, 0.2, 3));
  }
  // entrance canopy: thin cantilevered plate with bronze fascia and downlights
  const C = { x0: 15.6, x1: 24.8, z0: 24.15, z1: 28.6, y0: 3.3, y1: 3.62 };
  acc.box('fascia', C.x0, C.x1, C.y0, C.y1, C.z0, C.z1);
  acc.box('bronze', C.x0 - 0.02, C.x1 + 0.02, C.y0 - 0.01, C.y1 + 0.01, C.z1, C.z1 + 0.025);
  acc.box('bronze', C.x0 - 0.025, C.x0, C.y0 - 0.01, C.y1 + 0.01, C.z0, C.z1 + 0.025);
  acc.box('bronze', C.x1, C.x1 + 0.025, C.y0 - 0.01, C.y1 + 0.01, C.z0, C.z1 + 0.025);
  acc.box('roof', C.x0 + 0.05, C.x1 - 0.05, C.y1, C.y1 + 0.005, C.z0, C.z1 - 0.05);
  for (const x of [16.6, 20, 23.4]) for (const z of [25.6, 27.6]) { downlight(acc, x, C.y0, z, 'canopyLed'); lights.canopy.push(V(x, C.y0 - 0.1, z)); }
  // facade uplights in the plinth ledge (stone volumes)
  for (const x of [16.3, 23.7]) acc.add('canopyLed', cyl(x, 0, 24.22, 0.05, 0.05, 0.012, 16));

  return { lights, balCols };
}

function parapet(acc, poly, y0, y1) {
  const T = 0.22;
  const n = poly.length;
  // signed area to know which side is inside
  let area = 0;
  for (let i = 0; i < n; i++) { const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % n]; area += x0 * z1 - x1 * z0; }
  const sgn = area > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % n];
    // inward normal of edge (x0,z0)->(x1,z1)
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
    const nx = (-dz / L) * sgn, nz = (dx / L) * sgn;
    const ax = Math.min(x0, x1, x0 + nx * T, x1 + nx * T), bx = Math.max(x0, x1, x0 + nx * T, x1 + nx * T);
    const az = Math.min(z0, z1, z0 + nz * T, z1 + nz * T), bz = Math.max(z0, z1, z0 + nz * T, z1 + nz * T);
    acc.box('fascia', ax, bx, y0, y1 - 0.045, az, bz);
    acc.box('coping', ax - Math.abs(nx) * 0.03, bx + Math.abs(nx) * 0.03, y1 - 0.045, y1, az - Math.abs(nz) * 0.03, bz + Math.abs(nz) * 0.03);
  }
}

// Recessed downlight: bevelled trim ring + emissive lens flush with a soffit at y.
export function downlight(acc, x, y, z, key, r = 0.06) {
  acc.add('trim', new THREE.CylinderGeometry(r + 0.018, r + 0.018, 0.012, 20).translate(x, y - 0.006, z));
  acc.add(key, new THREE.CylinderGeometry(r, r * 0.9, 0.006, 20).translate(x, y - 0.013, z));
}

function balColsAdd(acc, cols, a, b, y) {
  const [ax, az] = a, [bx, bz] = b;
  const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
  const L = alongX ? bx - ax : bz - az;
  const n = Math.max(1, Math.round(L / 1.5));
  const H = BALUSTRADE, T = 0.017;
  for (let i = 0; i < n; i++) {
    const s0 = (L * i) / n + 0.006, s1 = (L * (i + 1)) / n - 0.006;
    if (alongX) acc.box('balGlass', ax + s0, ax + s1, y + 0.08, y + H, az - T / 2, az + T / 2);
    else acc.box('balGlass', ax - T / 2, ax + T / 2, y + 0.08, y + H, az + s0, az + s1);
  }
  const w = 0.035;
  if (alongX) {
    acc.rbox('shoe', ax, bx, y, y + 0.11, az - w, az + w, 0.006);
    acc.rbox('capRail', ax, bx, y + H, y + H + 0.03, az - 0.022, az + 0.022, 0.01);
    cols.push({ x0: ax, x1: bx, z0: az - 0.08, z1: az + 0.08, y0: y, y1: y + H + 0.05 });
  } else {
    acc.rbox('shoe', ax - w, ax + w, y, y + 0.11, az, bz, 0.006);
    acc.rbox('capRail', ax - 0.022, ax + 0.022, y + H, y + H + 0.03, az, bz, 0.01);
    cols.push({ x0: ax - 0.08, x1: ax + 0.08, z0: az, z1: bz, y0: y, y1: y + H + 0.05 });
  }
}
export { balColsAdd as glassBalustrade };

function skylight(acc, S) {
  const y0 = ROOF_Y1, yc = ROOF_Y1 + 0.32, ridge = yc + 0.55;
  const T = 0.14;
  acc.box('fascia', S.x0 - T, S.x1 + T, y0, yc, S.z0 - T, S.z0);
  acc.box('fascia', S.x0 - T, S.x1 + T, y0, yc, S.z1, S.z1 + T);
  acc.box('fascia', S.x0 - T, S.x0, y0, yc, S.z0, S.z1);
  acc.box('fascia', S.x1, S.x1 + T, y0, yc, S.z0, S.z1);
  acc.box('coping', S.x0 - T - 0.02, S.x1 + T + 0.02, yc, yc + 0.03, S.z0 - T - 0.02, S.z1 + T + 0.02);
  const xm = (S.x0 + S.x1) / 2;
  const g = (a, b, c, d, n) => acc.add('skyGlass', quad(a, b, c, d, n));
  g(V(S.x0, yc + 0.03, S.z0), V(S.x0, yc + 0.03, S.z1), V(xm, ridge, S.z1), V(xm, ridge, S.z0), V(-0.55, 1, 0).normalize());
  g(V(S.x1, yc + 0.03, S.z0), V(S.x1, yc + 0.03, S.z1), V(xm, ridge, S.z1), V(xm, ridge, S.z0), V(0.55, 1, 0).normalize());
  for (const z of [S.z0, S.z1]) {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([S.x0, yc + 0.03, z, S.x1, yc + 0.03, z, xm, ridge, z], 3));
    tri.computeVertexNormals();
    acc.add('skyGlass', metreUV(tri));
  }
  acc.add('coping', rod(V(xm, ridge, S.z0), V(xm, ridge, S.z1), 0.03, 8));
  for (let z = S.z0; z <= S.z1 + 1e-3; z += (S.z1 - S.z0) / 5) {
    acc.add('coping', rod(V(S.x0, yc + 0.04, z), V(xm, ridge, z), 0.018, 6));
    acc.add('coping', rod(V(S.x1, yc + 0.04, z), V(xm, ridge, z), 0.018, 6));
  }
}
