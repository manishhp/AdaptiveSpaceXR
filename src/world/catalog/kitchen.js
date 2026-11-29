// Kitchen & dining + rear lobby catalog (FURN-B). Contract: docs/ARCHITECTURE.md §8.
//
// Every builder returns a THREE.Group with its origin on the floor at the item's
// centre, front facing +Z, fitted to slot.size. Static geometry is merged per
// material through `Kit`; animated parts (door pivots, water, burners) stay
// separate objects and are exposed in group.userData.parts.
//
// Conventions shared with SYSTEMS (activities):
//   * Door / drawer pivots carry userData.openAngle (radians) and userData.axis
//     ('x' | 'y'): set pivot.rotation[axis] = openAngle to open, 0 to close.
//     Sliding drawers carry userData.openOffset (metres along +Z) instead.
//   * parts.door is the primary pivot, parts.doors lists every openable pivot.
//   * parts.water / parts.burners / parts.light start hidden (visible = false).
//   * Countertop appliances (sink, coffee machine, microwave, decor) keep their
//     origin on the floor and lift themselves to slot.params.baseY (0.9 m).
//   * anchors are local {x, y, z, yaw}; yaw 0 = character faces +Z, so standing
//     in front of an item and facing it is yaw = PI.
//
// The helpers below are exported for bath.js (same owner).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAT, metreUV, rand } from '../../render/matlib.js';

export const PI = Math.PI;
export const HP = PI / 2;

// ------------------------------------------------------------------ geometry
function rrPath(p, x0, y0, x1, y1, r) {
  r = Math.min(r, (x1 - x0) / 2 - 1e-4, (y1 - y0) / 2 - 1e-4);
  if (r <= 0.0005) {
    p.moveTo(x0, y0); p.lineTo(x1, y0); p.lineTo(x1, y1); p.lineTo(x0, y1);
    return p;
  }
  p.moveTo(x0 + r, y0);
  p.lineTo(x1 - r, y0); p.quadraticCurveTo(x1, y0, x1, y0 + r);
  p.lineTo(x1, y1 - r); p.quadraticCurveTo(x1, y1, x1 - r, y1);
  p.lineTo(x0 + r, y1); p.quadraticCurveTo(x0, y1, x0, y1 - r);
  p.lineTo(x0, y0 + r); p.quadraticCurveTo(x0, y0, x0 + r, y0);
  return p;
}

export const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  rbox: (w, h, d, r = 0.01, seg = 2) =>
    new RoundedBoxGeometry(w, h, d, seg, Math.max(0.0004, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4))),
  cyl: (rt, rb, h, seg = 24, open = false, ts = 0, tl = PI * 2) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open, ts, tl),
  sph: (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h),
  tor: (R, r, rs = 8, ts = 32, arc = PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc),
  lathe: (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y)), seg),
  tube: (pts, r, seg = 48, rs = 10, closed = false) =>
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), closed), seg, r, rs, closed),
  plane: (w, h) => new THREE.PlaneGeometry(w, h),
  circle: (r, seg = 32) => new THREE.CircleGeometry(r, seg),
  ring: (r0, r1, seg = 40) => new THREE.RingGeometry(r0, r1, seg),
  // Horizontal slab x0..x1, z0..z1, y 0..t with eased (bevelled) edges, rounded
  // plan corners r and rectangular cut-outs holes [{x0,x1,z0,z1,r}].
  slab(x0, z0, x1, z1, t, { r = 0, bevel = 0.004, holes = [] } = {}) {
    const b = Math.min(bevel, t / 2.2);
    const sh = rrPath(new THREE.Shape(), x0 + b, -z1 + b, x1 - b, -z0 - b, Math.max(0, r - b));
    for (const h of holes) sh.holes.push(rrPath(new THREE.Path(), h.x0 - b, -h.z1 - b, h.x1 + b, -h.z0 + b, (h.r || 0) + b));
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.0005, t - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 10 });
    g.rotateX(-HP);
    g.translate(0, b, 0);
    return g;
  },
  // Generic horizontal extrusion of a THREE.Shape drawn in (x, -z); y 0..t.
  shapeSlab(shape, t, bevel = 0.004) {
    const b = Math.min(bevel, t / 2.2);
    const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.0005, t - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 24 });
    g.rotateX(-HP);
    g.translate(0, b, 0);
    return g;
  },
  // Side profile [[z, y], ...] extruded along X over width w (centred).
  extrudeX(profile, w, bevel = 0.003) {
    const sh = new THREE.Shape();
    profile.forEach(([z, y], i) => (i ? sh.lineTo(-z, y) : sh.moveTo(-z, y)));
    const b = Math.min(bevel, w / 4);
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.0005, w - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 8 });
    g.rotateY(HP);
    g.translate(-w / 2 + b, 0, 0);
    return g;
  },
  // Front profile [[x, y], ...] extruded along Z over depth d (centred).
  extrudeZ(profile, d, bevel = 0.003) {
    const sh = new THREE.Shape();
    profile.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    const b = Math.min(bevel, d / 4);
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.0005, d - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 12 });
    g.translate(0, 0, -d / 2 + b);
    return g;
  },
  // Curved band (annulus sector in plan) extruded upwards: chair backs, tub rims.
  arcBand(r0, r1, a0, a1, h, bevel = 0.004) {
    const sh = new THREE.Shape();
    sh.absarc(0, 0, r1, a0, a1, false);
    sh.absarc(0, 0, r0, a1, a0, true);
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.0005, h - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 24 });
    g.rotateX(-HP);
    g.translate(0, bevel, 0);
    return g;
  },
};

// Merges geometry per material: kit.add(geo, mat, x, y, z, rx, ry, rz, sx, sy, sz).
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
export class Kit {
  constructor() { this.m = new Map(); }
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
    if (!g.attributes.normal) g.computeVertexNormals();
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    g.applyMatrix4(_m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)));
    metreUV(g);
    g.clearGroups();
    if (!this.m.has(mat)) this.m.set(mat, []);
    this.m.get(mat).push(g);
    return this;
  }
  into(parent, { cast = true } = {}) {
    for (const [mat, list] of this.m) {
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (list.length > 1) list.forEach((l) => l.dispose());
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = cast && !mat.transparent;
      mesh.receiveShadow = !mat.transparent;
      parent.add(mesh);
    }
    this.m.clear();
    return parent;
  }
}

// Stand-alone mesh (for animated / toggled parts).
export function mesh(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, uv = true) {
  const m = new THREE.Mesh(uv ? metreUV(geo) : geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = !mat.transparent;
  m.receiveShadow = !mat.transparent;
  parent.add(m);
  return m;
}

export function pivot(parent, x, y, z, openAngle, axis = 'y') {
  const p = new THREE.Group();
  p.position.set(x, y, z);
  p.userData.openAngle = openAngle;
  p.userData.axis = axis;
  parent.add(p);
  return p;
}

export function anchor(parent, name, x, y, z) {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}

export const dims = (slot, w, d, h) => {
  const s = slot?.size || {};
  return { w: s.w ?? w, d: s.d ?? d, h: s.h ?? h };
};
export const P = (slot) => slot?.params || {};
export const pickV = (list, id) => list.find((v) => v.id === id) || list[0];
export const use = (z, x = 0, yaw = PI) => ({ x, y: 0, z, yaw });

export function subtract(segs, cuts) {
  let out = segs.map((s) => [...s]);
  for (const [c0, c1] of cuts) {
    const n = [];
    for (const [a, b] of out) {
      if (c1 <= a || c0 >= b) { n.push([a, b]); continue; }
      if (c0 > a) n.push([a, c0]);
      if (c1 < b) n.push([c1, b]);
    }
    out = n;
  }
  return out.filter(([a, b]) => b - a > 0.02);
}

// ------------------------------------------------------------------ materials
export const M = {
  steel: () => MAT.metal('brushedSteel'),
  chrome: () => MAT.metal('chrome'),
  brass: () => MAT.metal('brass'),
  gold: () => MAT.metal('gold'),
  blackSteel: () => MAT.metal('blackSteel'),
  gunmetal: () => MAT.metal('gunmetal'),
  alu: () => MAT.metal('aluminium'),
  black: () => MAT.plastic(0x0c0d0e, { gloss: 1 }),
  satinBlack: () => MAT.plastic(0x1a1b1c, { gloss: 0.4 }),
  rubber: () => MAT.rubber(0x151515),
  liner: () => MAT.plastic(0xf1f2f0, { gloss: 0.35 }),
  cavity: () => MAT.plastic(0x2a2c2e, { gloss: 0.5 }),
  glass: () => MAT.glass({ tint: 0xe4f0f2, opacity: 0.2 }),
  shelfGlass: () => MAT.glass({ tint: 0xd6ebee, opacity: 0.35 }),
  smoked: () => MAT.glass({ tint: 0x16191b, opacity: 0.82 }),
  reeded: () => MAT.glass({ tint: 0xe9efe9, frosted: true, opacity: 0.6 }),
  water: () => MAT.glass({ tint: 0xd2ecf6, opacity: 0.5 }),
  white: () => MAT.paint(0xf4f2ed, { gloss: 0.4 }),
  shadow: () => MAT.paint(0x141210, { gloss: 0 }),
  crack: () => MAT.paint(0x241e18, { gloss: 0 }),
};

export const OLD = {
  rust: () => MAT.dirty(MAT.metal('copper'), 1),
  steel: () => MAT.dirty(MAT.metal('brushedSteel'), 0.75),
  chrome: () => MAT.dirty(MAT.metal('chrome'), 0.65),
  enamel: () => MAT.dirty(MAT.plastic(0xefe6c8, { gloss: 0.4 }), 0.55),
  paint: (c) => MAT.dirty(MAT.paint(c, { gloss: 0.3 }), 0.65),
  wood: (s = 'oak') => MAT.dirty(MAT.wood(s), 0.7),
  ceramic: () => MAT.dirty(MAT.ceramic(0xf3efe4), 0.6),
  fabric: (c) => MAT.dirty(MAT.fabric(c), 0.75),
};

// ------------------------------------------------------------------ wear & tear
let webMatCache = null;
function webMaterial() {
  if (webMatCache) return webMatCache;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const R = rand(7);
  g.strokeStyle = 'rgba(236,234,226,0.6)';
  g.lineWidth = 1;
  const spokes = 10;
  for (let i = 0; i <= spokes; i++) {
    const a = (i / spokes) * HP;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 256, Math.sin(a) * 256); g.stroke();
  }
  for (let r = 12; r < 250; r += 9 + R() * 9) {
    g.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const a = (i / spokes) * HP, rr = r * (0.9 + R() * 0.14);
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  webMatCache = new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 1, alphaTest: 0.03 });
  return webMatCache;
}

// Quarter cobweb with its hub at (x, y, z), spreading towards +x / -y before rotation.
export function cobweb(parent, x, y, z, s = 0.4, rx = 0, ry = 0, rz = 0) {
  const geo = G.plane(s, s);
  geo.translate(s / 2, -s / 2, 0);
  const m = new THREE.Mesh(geo, webMaterial());
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.renderOrder = 2;
  parent.add(m);
  return m;
}

// Grime decal plane (faces +Z before rotation).
export function stain(k, w, h, x, y, z, rx = 0, ry = 0) {
  k.add(G.plane(w, h), MAT.grime(), x, y, z, rx, ry);
}

// Jagged crack line in the XY plane at depth z.
export function crack(k, R, x, y, z, len = 0.4, ang = -1.2) {
  let px = x, py = y;
  const steps = 5 + Math.floor(R() * 4);
  for (let i = 0; i < steps; i++) {
    const a = ang + (R() - 0.5) * 1.1, l = len / steps;
    const nx = px + Math.cos(a) * l, ny = py + Math.sin(a) * l;
    k.add(G.box(l * 1.05, 0.0025, 0.002), M.crack(), (px + nx) / 2, (py + ny) / 2, z, 0, 0, a);
    if (R() < 0.3) {
      const b = a + (R() < 0.5 ? 0.8 : -0.8), bl = l * 0.8;
      k.add(G.box(bl, 0.0018, 0.002), M.crack(), px + Math.cos(b) * bl / 2, py + Math.sin(b) * bl / 2, z, 0, 0, b);
    }
    px = nx; py = ny;
  }
}

// ------------------------------------------------------------------ hardware
export function knob(k, m, x, y, z, s = 1) {
  const pts = [[0, 0], [0.011, 0], [0.007, 0.01], [0.008, 0.016], [0.016, 0.022], [0.017, 0.028], [0.012, 0.034], [0, 0.035]];
  k.add(G.lathe(pts.map(([a, b]) => [a * s, b * s]), 20), m, x, y, z, HP, 0, 0);
}

export function barPull(k, m, x, y, z, len, vertical = true, r = 0.006, off = 0.032) {
  k.add(G.cyl(r, r, len, 14), m, x, y, z + off, 0, 0, vertical ? 0 : HP);
  for (const s of [-1, 1]) {
    const e = len / 2 - Math.min(0.03, len * 0.12);
    k.add(G.cyl(r * 0.75, r * 0.95, off, 10), m, x + (vertical ? 0 : s * e), y + (vertical ? s * e : 0), z + off / 2, HP, 0, 0);
  }
}

export function cupPull(k, m, x, y, z, len = 0.095) {
  k.add(G.cyl(0.017, 0.017, len, 18, false, -HP, PI), m, x, y, z, 0, 0, HP);
  k.add(G.box(len + 0.02, 0.012, 0.005), m, x, y + 0.017, z + 0.0025);
}

// Cabinet front between (x0, y0)-(x1, y1); back face on plane z, faces +Z.
// st: { front: 'shaker'|'slab'|'frame', door, handle: 'classic'|'bar'|'none', hm, glass?, edgeR? }
export function front(k, st, x0, y0, x1, y1, z, { kind = 'door', hinge = 'L', upper = false, glass = false, barLen } = {}) {
  const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, t = 0.019;
  if (st.front === 'shaker') {
    const s = Math.min(0.068, w * 0.22, h * 0.3);
    if (glass) {
      k.add(G.box(w - 2 * s + 0.01, h - 2 * s + 0.01, 0.004), M.glass(), cx, cy, z + 0.009);
      k.add(G.box(0.018, h - 2 * s, 0.014), st.door, cx, cy, z + 0.008);
      k.add(G.box(w - 2 * s, 0.018, 0.014), st.door, cx, cy, z + 0.008);
    } else {
      k.add(G.box(w - 2 * s + 0.01, h - 2 * s + 0.01, 0.01), st.door, cx, cy, z + 0.005);
      // bevel bead around the raised field
      k.add(G.rbox(w - 2 * s - 0.03, h - 2 * s - 0.03, 0.006, 0.002), st.door, cx, cy, z + 0.011);
    }
    k.add(G.rbox(s, h, t, 0.003), st.door, x0 + s / 2, cy, z + t / 2);
    k.add(G.rbox(s, h, t, 0.003), st.door, x1 - s / 2, cy, z + t / 2);
    k.add(G.rbox(w - 2 * s + 0.002, s, t, 0.003), st.door, cx, y0 + s / 2, z + t / 2);
    k.add(G.rbox(w - 2 * s + 0.002, s, t, 0.003), st.door, cx, y1 - s / 2, z + t / 2);
  } else if (glass) {
    const s = 0.032;
    const fm = st.frame || st.door;
    k.add(G.box(w - 0.02, h - 0.02, 0.005), st.glassMat || M.glass(), cx, cy, z + 0.009);
    k.add(G.rbox(s, h, t, 0.002), fm, x0 + s / 2, cy, z + t / 2);
    k.add(G.rbox(s, h, t, 0.002), fm, x1 - s / 2, cy, z + t / 2);
    k.add(G.rbox(w - 2 * s + 0.002, s, t, 0.002), fm, cx, y0 + s / 2, z + t / 2);
    k.add(G.rbox(w - 2 * s + 0.002, s, t, 0.002), fm, cx, y1 - s / 2, z + t / 2);
  } else {
    k.add(G.rbox(w, h, t, st.edgeR ?? 0.0025), st.door, cx, cy, z + t / 2);
  }
  const hz = z + t;
  if (!st.handle || st.handle === 'none') return;
  if (kind === 'drawer') {
    if (st.handle === 'bar') barPull(k, st.hm, cx, y1 - Math.min(0.045, h / 2), hz, Math.min(w * 0.55, 0.42), false, 0.0055, 0.03);
    else if (w > 0.32) cupPull(k, st.hm, cx, y1 - Math.min(0.055, h / 2), hz);
    else knob(k, st.hm, cx, cy, hz);
  } else {
    const hx = hinge === 'L' ? x1 - 0.045 : x0 + 0.045;
    if (st.handle === 'bar') {
      const len = barLen || Math.min(0.32, h * 0.5);
      barPull(k, st.hm, hx, upper ? y0 + len / 2 + 0.04 : y1 - len / 2 - 0.04, hz, len, true);
    } else knob(k, st.hm, hx, upper ? y0 + 0.065 : y1 - 0.065, hz);
  }
}

// Open-top box (sink basins, tubs, drawers): inner opening x0..x1, z0..z1, top y, depth.
export function basin(k, mat, x0, x1, z0, z1, y, depth, t = 0.012, r = 0.004) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  k.add(G.rbox(w, t, d, r), mat, cx, y - depth + t / 2, cz);
  k.add(G.rbox(w, depth, t, r), mat, cx, y - depth / 2, z0 + t / 2);
  k.add(G.rbox(w, depth, t, r), mat, cx, y - depth / 2, z1 - t / 2);
  k.add(G.rbox(t, depth, d, r), mat, x0 + t / 2, y - depth / 2, cz);
  k.add(G.rbox(t, depth, d, r), mat, x1 - t / 2, y - depth / 2, cz);
}

export function drain(k, x, y, z, m = M.chrome()) {
  k.add(G.cyl(0.042, 0.044, 0.004, 28), m, x, y + 0.002, z);
  k.add(G.cyl(0.03, 0.03, 0.0045, 24), M.shadow(), x, y + 0.0025, z);
  for (let i = 0; i < 4; i++) k.add(G.box(0.06, 0.005, 0.004), m, x, y + 0.003, z, 0, i * PI / 4, 0);
}

// ------------------------------------------------------------------ food & tableware
const FOOD = {
  milk: () => MAT.plastic(0xf6f6f2, { gloss: 0.6 }),
  cap: (c) => MAT.plastic(c, { gloss: 0.7 }),
  red: () => MAT.plastic(0xb3271f, { gloss: 0.8 }),
  green: () => MAT.plastic(0x6f9a32, { gloss: 0.7 }),
  lemon: () => MAT.plastic(0xe9c93c, { gloss: 0.5 }),
  orange: () => MAT.plastic(0xe0801f, { gloss: 0.45 }),
  bottleG: () => MAT.plastic(0x1e3a26, { gloss: 1 }),
  bottleB: () => MAT.plastic(0x3a1a14, { gloss: 1 }),
  cheese: () => MAT.plastic(0xe8c25c, { gloss: 0.2 }),
  cake: () => MAT.plastic(0xf2dccb, { gloss: 0.3 }),
  jam: () => MAT.plastic(0x7a1622, { gloss: 0.9 }),
  leaf: () => MAT.leaf(0x4f8a35),
  egg: () => MAT.plastic(0xe9dcc4, { gloss: 0.25 }),
  carton: (c) => MAT.plastic(c, { gloss: 0.3 }),
};

// Upright bottle; lying = true lays it along +Z (neck to the front, base at z).
export function bottle(k, x, y, z, s = 1, mat = FOOD.bottleG(), capMat = MAT.metal('gold'), lying = false) {
  const pts = [[0, 0], [0.036, 0], [0.037, 0.005], [0.037, 0.2], [0.03, 0.235], [0.013, 0.27], [0.012, 0.31], [0, 0.31]];
  const geo = G.lathe(pts.map(([a, b]) => [a * s, b * s]), 18);
  if (lying) {
    k.add(geo, mat, x, y + 0.037 * s, z, HP, 0, 0);
    k.add(G.cyl(0.0135 * s, 0.0135 * s, 0.03 * s, 12), capMat, x, y + 0.037 * s, z + 0.3 * s, HP, 0, 0);
  } else {
    k.add(geo, mat, x, y, z);
    k.add(G.cyl(0.0135 * s, 0.0135 * s, 0.03 * s, 12), capMat, x, y + 0.3 * s, z);
  }
}

export function glassware(k, x, y, z, kind = 'tumbler', m = M.glass()) {
  if (kind === 'wine') {
    k.add(G.lathe([[0, 0], [0.035, 0], [0.034, 0.004], [0.004, 0.01], [0.004, 0.1], [0.025, 0.12], [0.038, 0.17], [0.033, 0.22], [0.031, 0.22], [0.035, 0.17], [0, 0.13]], 18), m, x, y, z);
  } else {
    k.add(G.lathe([[0, 0], [0.032, 0], [0.036, 0.1], [0.034, 0.1], [0.03, 0.006], [0, 0.006]], 18), m, x, y, z);
  }
}

export function plateStack(k, x, y, z, n = 5, r = 0.13, m = MAT.porcelain(0xf8f7f3)) {
  for (let i = 0; i < n; i++) k.add(G.lathe([[0, 0], [r * 0.55, 0], [r * 0.62, 0.006], [r, 0.016], [r, 0.019], [r * 0.6, 0.011], [0, 0.011]], 32), m, x, y + i * 0.016, z);
}

export function mug(k, x, y, z, m = MAT.ceramic(0xf3f0ea), ry = 0) {
  k.add(G.lathe([[0, 0], [0.04, 0], [0.042, 0.09], [0.038, 0.09], [0.036, 0.008], [0, 0.008]], 20), m, x, y, z);
  k.add(G.tor(0.022, 0.006, 8, 16, PI), m, x + Math.cos(ry) * 0.042, y + 0.045, z - Math.sin(ry) * 0.042, 0, ry, -HP);
}

// Random grocery items on a shelf area.
export function groceries(k, R, x0, x1, y, z0, z1, { cold = true } = {}) {
  let x = x0 + 0.03;
  const zc = (z0 + z1) / 2;
  while (x < x1 - 0.06) {
    const t = R();
    const z = zc + (R() - 0.5) * (z1 - z0) * 0.5;
    if (t < 0.14 && cold) {
      k.add(G.lathe([[0, 0], [0.04, 0], [0.042, 0.012], [0.042, 0.17], [0.024, 0.21], [0.018, 0.24], [0, 0.24]], 16), FOOD.milk(), x + 0.04, y, z);
      k.add(G.cyl(0.02, 0.02, 0.02, 12), FOOD.cap(0x2f63b8), x + 0.04, y + 0.25, z);
      x += 0.1;
    } else if (t < 0.26) {
      const c = [0xe8872a, 0x3b7d3a, 0xd9c23a, 0xc2392f][Math.floor(R() * 4)];
      k.add(G.box(0.07, 0.19, 0.07), FOOD.carton(c), x + 0.035, y + 0.095, z);
      k.add(G.box(0.07, 0.03, 0.025), FOOD.carton(0xf2f2ee), x + 0.035, y + 0.2, z, HP / 2);
      x += 0.09;
    } else if (t < 0.4) {
      const jm = R() < 0.5 ? FOOD.jam() : FOOD.lemon();
      k.add(G.cyl(0.032, 0.032, 0.08, 18), jm, x + 0.035, y + 0.04, z);
      k.add(G.cyl(0.036, 0.036, 0.09, 18), M.glass(), x + 0.035, y + 0.045, z);
      k.add(G.cyl(0.037, 0.037, 0.014, 18), MAT.metal(R() < 0.5 ? 'gold' : 'chrome'), x + 0.035, y + 0.097, z);
      x += 0.085;
    } else if (t < 0.52) {
      for (let i = 0; i < 3; i++) k.add(G.sph(0.034, 14, 10), R() < 0.5 ? FOOD.red() : FOOD.green(), x + 0.04 + i * 0.05, y + 0.033, z + (i % 2) * 0.04);
      x += 0.17;
    } else if (t < 0.62 && cold) {
      k.add(G.box(0.16, 0.025, 0.11), FOOD.carton(0xd9cfb8), x + 0.08, y + 0.0125, z);
      for (let i = 0; i < 6; i++) k.add(G.sph(0.021, 12, 8), FOOD.egg(), x + 0.03 + (i % 3) * 0.05, y + 0.04, z - 0.025 + Math.floor(i / 3) * 0.05, 0, 0, 0, 1, 1.3, 1);
      x += 0.18;
    } else if (t < 0.72) {
      bottle(k, x + 0.04, y, z, 0.9, R() < 0.5 ? FOOD.bottleG() : FOOD.bottleB());
      x += 0.09;
    } else if (t < 0.8 && cold) {
      k.add(G.cyl(0.1, 0.1, 0.08, 28), FOOD.cake(), x + 0.1, y + 0.04, z);
      k.add(G.cyl(0.11, 0.11, 0.008, 28), MAT.porcelain(0xffffff), x + 0.1, y + 0.004, z);
      for (let i = 0; i < 6; i++) k.add(G.sph(0.012, 8, 6), FOOD.red(), x + 0.1 + Math.cos(i) * 0.06, y + 0.085, z + Math.sin(i) * 0.06);
      x += 0.22;
    } else if (t < 0.88) {
      k.add(G.sph(0.06, 12, 10), FOOD.leaf(), x + 0.07, y + 0.05, z, 0, 0, 0, 1, 0.8, 1);
      x += 0.15;
    } else {
      k.add(G.rbox(0.15, 0.07, 0.11, 0.012), M.shelfGlass(), x + 0.08, y + 0.035, z);
      k.add(G.box(0.13, 0.04, 0.09), R() < 0.5 ? FOOD.cheese() : FOOD.orange(), x + 0.08, y + 0.025, z);
      x += 0.18;
    }
    x += 0.015 + R() * 0.04;
  }
}

// Pantry dry goods: cereal boxes, jars, cans, baskets.
export function dryGoods(k, R, x0, x1, y, zc, depth = 0.3) {
  let x = x0 + 0.02;
  while (x < x1 - 0.08) {
    const t = R();
    if (t < 0.3) {
      const c = [0xc94b2f, 0xe0b54a, 0x3e6a8f, 0x6c8f3e, 0xf0ece0][Math.floor(R() * 5)];
      const h = 0.22 + R() * 0.08;
      k.add(G.box(0.06, h, 0.19), FOOD.carton(c), x + 0.03, y + h / 2, zc);
      x += 0.07;
    } else if (t < 0.6) {
      const fill = [0xe9dcc0, 0x8a5a33, 0xd8a24a, 0xf3f1ea, 0x6b3a1d][Math.floor(R() * 5)];
      const h = 0.14 + R() * 0.1;
      k.add(G.cyl(0.05, 0.05, h * 0.75, 18), FOOD.carton(fill), x + 0.055, y + h * 0.375, zc);
      k.add(G.cyl(0.055, 0.055, h, 18), M.glass(), x + 0.055, y + h / 2, zc);
      k.add(G.cyl(0.056, 0.056, 0.02, 18), MAT.wood('oak'), x + 0.055, y + h + 0.01, zc);
      x += 0.12;
    } else if (t < 0.8) {
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++)
        k.add(G.cyl(0.037, 0.037, 0.11, 16), MAT.metal('aluminium'), x + 0.04 + i * 0.077, y + 0.055 + j * 0.11, zc);
      x += 0.16;
    } else {
      const bw = Math.min(0.3, x1 - x - 0.02);
      if (bw < 0.15) break;
      basin(k, MAT.fabric(0xb89a6a, { weave: 'wool' }), x, x + bw, zc - depth / 2, zc + depth / 2, y + 0.16, 0.16, 0.012, 0.01);
      k.add(G.sph(0.04, 10, 8), FOOD.orange(), x + bw * 0.3, y + 0.15, zc);
      k.add(G.sph(0.04, 10, 8), FOOD.lemon(), x + bw * 0.6, y + 0.15, zc + 0.03);
      x += bw + 0.02;
    }
    x += 0.012 + R() * 0.02;
  }
}

// ================================================================== CABINETRY
const RUN_V = {
  classic: [
    { id: 'sage', name: 'Sage green', swatch: '#8b9a84' },
    { id: 'cream', name: 'Antique cream', swatch: '#e8e1cf' },
    { id: 'navy', name: 'Hague navy', swatch: '#2f3c4f' },
  ],
  modern: [
    { id: 'white', name: 'Gloss white', swatch: '#f3f2ee' },
    { id: 'greige', name: 'Soft greige', swatch: '#cbc4b8' },
    { id: 'graphite', name: 'Graphite', swatch: '#3b3d40' },
  ],
  premium: [
    { id: 'smoked', name: 'Smoked oak', swatch: '#5e4a3a' },
    { id: 'ebony', name: 'Macassar ebony', swatch: '#2b211c' },
    { id: 'midnight', name: 'Midnight lacquer', swatch: '#1c2329' },
  ],
};

export function cabStyle(kind, vid, dmg = false) {
  if (dmg) {
    return {
      kind: 'classic', front: 'shaker', door: OLD.paint(0xc9c1a6), carcass: OLD.paint(0xd8d0bb),
      handle: 'classic', hm: OLD.rust(), plinth: OLD.paint(0x8d8573), crown: true, dmg: true, top: 2.3,
    };
  }
  if (kind === 'classic') {
    const v = pickV(RUN_V.classic, vid);
    return {
      kind, front: 'shaker', door: MAT.paint(new THREE.Color(v.swatch).getHex(), { gloss: 0.35 }),
      carcass: MAT.paint(0xefebe2, { gloss: 0.3 }), interior: MAT.wood('oak'), handle: 'classic',
      hm: MAT.metal(v.id === 'navy' ? 'brass' : 'bronze'), plinth: MAT.paint(new THREE.Color(v.swatch).getHex(), { gloss: 0.35 }),
      crown: true, top: 2.3,
    };
  }
  if (kind === 'modern') {
    const v = pickV(RUN_V.modern, vid);
    return {
      kind, front: 'slab', door: MAT.paint(new THREE.Color(v.swatch).getHex(), { gloss: 0.75 }), edgeR: 0.002,
      carcass: MAT.paint(0xf1f0ec, { gloss: 0.4 }), interior: MAT.paint(0xf1f0ec, { gloss: 0.4 }), handle: 'none', gola: true,
      hm: M.alu(), plinth: M.alu(), led: true, top: 2.35,
    };
  }
  const v = pickV(RUN_V.premium, vid);
  const door = v.id === 'midnight' ? MAT.paint(0x1c2329, { gloss: 0.85 }) : MAT.wood(v.id === 'ebony' ? 'ebony' : 'smokedOak', { finish: 'satin' });
  return {
    kind, front: 'slab', door, edgeR: 0.004, carcass: MAT.wood('smokedOak'), interior: MAT.wood('walnut'),
    handle: 'bar', hm: M.brass(), plinth: M.brass(), frame: M.brass(), glassUppers: true, led: true, top: 2.4, glassMat: M.smoked(),
  };
}

const TK = 0.1; // toe kick height
const CT = 0.86; // carcass top (countertop sits on it, top surface 0.9)

// Base module fronts for one module x0..x1.
function baseModule(k, st, m, zf, R) {
  const g = 0.0015, x0 = m.x0 + g, x1 = m.x1 - g, w = x1 - x0;
  const top = st.gola ? CT - 0.034 : CT - 0.003, bot = TK + 0.003;
  const gola = (y) => {
    k.add(G.box(m.x1 - m.x0, 0.03, 0.004), M.alu(), (m.x0 + m.x1) / 2, y, zf - 0.024);
    k.add(G.box(m.x1 - m.x0, 0.003, 0.026), M.alu(), (m.x0 + m.x1) / 2, y - 0.0135, zf - 0.011);
  };
  if (st.gola) gola(CT - 0.017);
  if (st.dmg && m.missing) {
    k.add(G.box(w - 0.02, top - bot - 0.02, 0.004), M.shadow(), (x0 + x1) / 2, (top + bot) / 2, zf - 0.015);
    return;
  }
  if (m.type === 'drawers') {
    const hs = [0.2, 0.34, 0.46], H = top - bot;
    let y = top;
    hs.forEach((f, i) => {
      const h = H * f;
      const yb = y - h + (i < 2 ? (st.gola ? 0.034 : 0.003) : 0);
      front(k, st, x0, yb, x1, y, zf, { kind: 'drawer' });
      if (st.gola && i < 2) gola(yb - 0.017);
      y -= h;
    });
  } else {
    const dTop = top - 0.165;
    const fst = m.type === 'sink' && st.handle === 'classic' ? { ...st, handle: 'none' } : st;
    front(k, fst, x0, dTop + (st.gola ? 0.034 : 0.003), x1, top, zf, { kind: 'drawer' });
    if (st.gola) gola(dTop + 0.017);
    const yTop = dTop;
    if (w > 0.62) {
      front(k, st, x0, bot, (x0 + x1) / 2 - g, yTop, zf, { hinge: 'L' });
      front(k, st, (x0 + x1) / 2 + g, bot, x1, yTop, zf, { hinge: 'R' });
    } else front(k, st, x0, bot, x1, yTop, zf, { hinge: R() < 0.5 ? 'L' : 'R' });
  }
}

function buildRun(slot, st) {
  const S = dims(slot, 9.4, 0.65, 2.4), p = P(slot);
  const W = S.w, D = S.d, zb = -D / 2, cd = Math.min(0.58, D - 0.06), zf = zb + cd;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(Math.round(W * 1000) + (st.dmg ? 7 : 0));
  const gaps = [p.range, p.dish].filter(Boolean).map((o) => [o.x - o.w / 2, o.x + o.w / 2]);
  const segs = subtract([[-W / 2, W / 2]], gaps);

  // carcass, toe kick, visible end panels
  for (const [a, b] of segs) {
    k.add(G.box(b - a, CT - TK, cd), st.carcass, (a + b) / 2, TK + (CT - TK) / 2, zb + cd / 2);
    if (!(st.dmg && b - a > 2)) k.add(G.box(b - a - 0.01, TK, 0.018), st.plinth, (a + b) / 2, TK / 2, zf - 0.055);
    else {
      k.add(G.box((b - a) * 0.6, TK, 0.018), st.plinth, a + (b - a) * 0.3, TK / 2, zf - 0.055);
      k.add(G.box((b - a) * 0.3, TK * 0.9, 0.018), st.plinth, a + (b - a) * 0.82, TK * 0.45, zf - 0.02, -0.35, 0.1, 0.04);
    }
    k.add(G.box(b - a, TK, 0.01), M.shadow(), (a + b) / 2, TK / 2, zf - 0.07);
  }
  if (p.endR !== false) k.add(G.rbox(0.02, CT, cd + 0.02, 0.003), st.door, W / 2 - 0.01, CT / 2, zb + (cd + 0.02) / 2);
  if (p.endL) k.add(G.rbox(0.02, CT, cd + 0.02, 0.003), st.door, -W / 2 + 0.01, CT / 2, zb + (cd + 0.02) / 2);
  if (st.kind === 'premium') for (const [a, b] of segs) k.add(G.box(b - a, 0.008, 0.004), M.brass(), (a + b) / 2, TK + 0.002, zf + 0.0215);

  // base modules
  const mods = [];
  let idx = 0;
  for (const [a, b] of segs) {
    let parts = [[a, b]];
    const s = p.sink;
    if (s && s.x - s.w / 2 > a - 0.01 && s.x + s.w / 2 < b + 0.01) {
      mods.push({ x0: s.x - s.w / 2, x1: s.x + s.w / 2, type: 'sink' });
      parts = subtract(parts, [[s.x - s.w / 2, s.x + s.w / 2]]);
    }
    for (const [c, d] of parts) {
      const n = Math.max(1, Math.round((d - c) / 0.6));
      for (let i = 0; i < n; i++) mods.push({ x0: c + ((d - c) * i) / n, x1: c + ((d - c) * (i + 1)) / n, type: idx++ % 2 ? 'door' : 'drawers' });
    }
  }
  if (st.dmg && mods.length > 3) mods[2].missing = true;
  mods.forEach((m) => baseModule(k, st, m, zf, R));

  // wall (upper) cabinets
  const UB = p.upperBottom ?? 1.45, UT = Math.min(st.top, (p.ceilingY ?? 3.6) - 0.05), ud = 0.35, H = UT - UB;
  const excl = [];
  if (p.window) excl.push([p.window.x0, p.window.x1]);
  if (p.hood) excl.push([p.hood.x - p.hood.w / 2, p.hood.x + p.hood.w / 2]);
  const banks = subtract([[-W / 2, W / 2]], excl).filter(([a, b]) => b - a >= 0.3);
  const openZone = p.openZone ? [p.openZone.x0, p.openZone.x1] : banks[0];
  const parts = { doors: [] };
  const zU = zb + ud - 0.02;
  const ledMat = st.led ? MAT.emissive(0xfff0d8, 2.2) : null;
  const fixtures = [];
  banks.forEach(([a, b], bi) => {
    const L = b - a, cx = (a + b) / 2;
    const glassy = !!st.glassUppers && bi === banks.length - 1;
    // carcass shell
    k.add(G.box(L, H, 0.016), st.carcass, cx, UB + H / 2, zb + 0.008);
    k.add(G.box(L, 0.018, ud - 0.02), st.carcass, cx, UB + 0.009, zb + (ud - 0.02) / 2);
    k.add(G.box(L, 0.018, ud - 0.02), st.carcass, cx, UT - 0.009, zb + (ud - 0.02) / 2);
    k.add(G.box(0.018, H, ud - 0.02), st.carcass, a + 0.009, UB + H / 2, zb + (ud - 0.02) / 2);
    k.add(G.box(0.018, H, ud - 0.02), st.carcass, b - 0.009, UB + H / 2, zb + (ud - 0.02) / 2);
    const shelfMat = glassy ? M.shelfGlass() : (st.interior || st.carcass);
    const nShelf = H > 0.85 ? 2 : 1;
    for (let i = 1; i <= nShelf; i++) {
      const y = UB + (H * i) / (nShelf + 1);
      k.add(G.box(L - 0.04, 0.016, ud - 0.06), shelfMat, cx, y, zb + (ud - 0.04) / 2);
      if (!st.dmg) {
        if (i === 1) for (let x = a + 0.15; x < b - 0.12; x += 0.3) plateStack(k, x, y + 0.008, zb + 0.16, 4, 0.11);
        else for (let x = a + 0.09; x < b - 0.06; x += 0.11) glassware(k, x, y + 0.008, zb + 0.15 + ((x * 10) % 2) * 0.02, R() < 0.5 ? 'wine' : 'tumbler');
      }
    }
    if (!st.dmg) for (let x = a + 0.1; x < b - 0.08; x += 0.12) mug(k, x, UB + 0.018, zb + 0.15, MAT.ceramic([0xf3f0ea, 0x9fb7b0, 0x2f3c4f][Math.floor(R() * 3)]), R() * 2);
    if (glassy && ledMat) {
      for (let i = 0; i <= nShelf; i++) k.add(G.box(L - 0.06, 0.006, 0.012), ledMat, cx, UB + (H * i) / (nShelf + 1) + (i ? -0.004 : 0.022), zb + 0.3);
    }
    // under-cabinet light strip
    if (ledMat) {
      k.add(G.box(L - 0.06, 0.008, 0.016), ledMat, cx, UB - 0.004, zb + ud - 0.05);
      if (L > 0.6) fixtures.push({ position: new THREE.Vector3(cx, UB - 0.06, zb + 0.3), color: 0xfff0d8, intensity: 1.2, distance: 2.6, mats: [ledMat], kind: 'point' });
    } else if (st.kind === 'classic') {
      k.add(G.box(L + 0.02, 0.04, 0.02), st.door, cx, UB - 0.02 + 0.02, zU + 0.03); // light rail
    }
    // crown / top trim
    if (st.crown) {
      k.add(G.box(L + 0.04, 0.05, 0.03), st.door, cx, UT + 0.025, zU + 0.035);
      k.add(G.box(L + 0.08, 0.025, ud + 0.06), st.door, cx, UT + 0.0625, zb + (ud + 0.06) / 2);
      k.add(G.cyl(0.018, 0.018, L + 0.06, 10, false, 0, PI), st.door, cx, UT + 0.05, zU + 0.05, 0, 0, HP);
    } else if (st.kind === 'premium') {
      k.add(G.box(L, 0.012, 0.006), M.brass(), cx, UT - 0.006, zU + 0.024);
    }
    // doors
    const n = Math.max(1, Math.round(L / 0.5)), dw = L / n;
    const isOpen = openZone && cx > openZone[0] - 0.01 && cx < openZone[1] + 0.01 && !st.dmg;
    for (let i = 0; i < n; i++) {
      const x0 = a + i * dw, x1 = x0 + dw, hinge = n === 1 ? 'L' : i % 2 ? 'R' : 'L';
      const gap = 0.0015;
      if (isOpen) {
        const hx = hinge === 'L' ? x0 + gap : x1 - gap;
        const pv = pivot(g, hx, UB, zU, hinge === 'L' ? -1.75 : 1.75);
        const dk = new Kit();
        const ox = hinge === 'L' ? 0 : -(dw - 2 * gap);
        front(dk, st, ox, gap, ox + dw - 2 * gap, H - gap, 0, { hinge, upper: true, glass: glassy });
        dk.into(pv);
        parts.doors.push(pv);
      } else if (st.dmg && bi === 0 && i === n - 1) {
        // door hanging from its top hinge
        const pv = new THREE.Group();
        pv.position.set(x1 - gap, UT - 0.05, zU + 0.02);
        pv.rotation.set(0.1, 0.55, -0.32);
        const dk = new Kit();
        front(dk, st, -(dw - 2 * gap), -(H - 0.05) + gap, 0, 0.05 - gap, -0.02, { hinge: 'R', upper: true });
        dk.into(pv);
        g.add(pv);
      } else {
        front(k, st, x0 + gap, UB + gap, x1 - gap, UT - gap, zU, { hinge, upper: true, glass: glassy });
      }
    }
    if (st.dmg) {
      cobweb(g, a + 0.02, UT + 0.08, zb + 0.02, 0.35 + R() * 0.2, 0, 0.6, 0);
      stain(k, L * 0.7, H * 0.6, cx, UB + H * 0.5, zU + 0.0215);
    }
  });

  if (st.dmg) {
    for (let i = 0; i < 4; i++) stain(k, 0.5 + R() * 0.6, 0.4, -W / 2 + R() * W, 0.3 + R() * 0.4, zf + 0.0215);
    cobweb(g, -W / 2 + 0.02, CT - 0.02, zf + 0.03, 0.25, 0, 0, -HP);
  }
  k.into(g);
  if (fixtures.length) g.userData.fixtures = fixtures.slice(0, 2);
  parts.door = parts.doors[0] || null;
  g.userData.parts = parts;
  const ux = openZone ? (openZone[0] + openZone[1]) / 2 : 0;
  g.userData.anchors = { use: use(D / 2 + 0.45, ux) };
  g.userData.footprint = [W, D];
  return g;
}

// ------------------------------------------------------------------ countertop
const TOP_V = {
  classic: [
    { id: 'carrara', name: 'Honed Carrara', swatch: '#e9e8e4' },
    { id: 'calacatta', name: 'Calacatta', swatch: '#f4efe4' },
    { id: 'emperador', name: 'Emperador', swatch: '#5a3f2d' },
  ],
  modern: [
    { id: 'quartz', name: 'Snow quartz', swatch: '#f0eee9' },
    { id: 'concrete', name: 'Micro-concrete', swatch: '#b9b5ae' },
    { id: 'granite', name: 'Absolute granite', swatch: '#5e5b57' },
  ],
  premium: [
    { id: 'nero', name: 'Nero Marquina', swatch: '#1b1b1d' },
    { id: 'calacatta', name: 'Calacatta Gold', swatch: '#f6f3ec' },
    { id: 'verde', name: 'Verde Alpi', swatch: '#1f3d33' },
  ],
};

function topMaterial(kind, vid) {
  const v = pickV(TOP_V[kind], vid).id;
  if (kind === 'modern') return v === 'concrete' ? MAT.concrete(0xb9b5ae) : v === 'granite' ? MAT.stone('granite') : MAT.terrazzo(0xf0eee9);
  return MAT.marble(v);
}

function buildCountertop(slot, kind, vid, dmg = false) {
  const S = dims(slot, 9.4, 0.65, 0.05), p = P(slot);
  const W = S.w, D = S.d, zb = -D / 2;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(31);
  const mat = dmg ? MAT.dirty(MAT.plastic(0xd9ccb0, { gloss: 0.25 }), 0.6) : topMaterial(kind, vid);
  const spec = { classic: { t: 0.04, bevel: 0.012 }, modern: { t: 0.025, bevel: 0.0025 }, premium: { t: 0.04, bevel: 0.004 } }[kind];
  const t = dmg ? 0.035 : spec.t, bevel = dmg ? 0.006 : spec.bevel;
  const top = 0.9;
  const segs = subtract([[-W / 2, W / 2]], p.range ? [[p.range.x - p.range.w / 2 + 0.002, p.range.x + p.range.w / 2 - 0.002]] : []);
  for (const [a, b] of segs) {
    const holes = [];
    const s = p.sink;
    if (s && s.x > a && s.x < b) holes.push({ x0: s.x - s.w / 2 + 0.06, x1: s.x + s.w / 2 - 0.06, z0: -0.21, z1: 0.21, r: 0.02 });
    if (dmg && b - a > 2.5) {
      // chipped front corner: split the slab and leave a notch
      const cx = a + (b - a) * 0.72;
      k.add(G.slab(a, zb, cx, D / 2, t, { bevel, holes: holes.filter((h) => h.x1 < cx) }), mat, 0, top - t, 0);
      k.add(G.slab(cx + 0.09, zb, b, D / 2, t, { bevel, holes: holes.filter((h) => h.x0 > cx) }), mat, 0, top - t, 0);
      k.add(G.slab(cx, zb, cx + 0.09, D / 2 - 0.06, t, { bevel }), mat, 0, top - t, 0);
      k.add(G.box(0.09, t * 0.6, 0.06), MAT.dirty(MAT.wood('oak'), 0.9), cx + 0.045, top - t * 0.6, D / 2 - 0.03); // swollen chipboard
    } else {
      k.add(G.slab(a, zb, b, D / 2, t, { bevel, holes }), mat, 0, top - t, 0);
    }
    if (kind === 'premium' && !dmg) {
      // mitred 6 cm apron
      k.add(G.rbox(b - a, 0.03, 0.02, 0.003), mat, (a + b) / 2, top - t - 0.015, D / 2 - 0.01);
    }
    if (kind === 'classic' && !dmg) {
      // ogee nosing under the eased edge
      k.add(G.cyl(0.008, 0.008, b - a - 0.01, 12, false, 0, PI), mat, (a + b) / 2, top - t, D / 2 - 0.009, 0, 0, HP);
    }
    if (kind === 'modern' && !dmg) k.add(G.box(b - a, 0.002, 0.012), M.alu(), (a + b) / 2, top - t - 0.001, D / 2 - 0.03);
  }
  if (dmg) {
    for (let i = 0; i < 6; i++) stain(k, 0.3 + R() * 0.5, 0.25 + R() * 0.2, -W / 2 + R() * W, top + 0.0015, (R() - 0.5) * 0.3, -HP);
    // scorch ring and water rings
    for (let i = 0; i < 3; i++) k.add(G.ring(0.06 + i * 0.01, 0.075 + i * 0.01, 24), MAT.dirty(MAT.paint(0x2e2418), 0.9), -W / 2 + 1 + i * 2.3, top + 0.0012, 0.05, -HP);
    // delaminated edge strip
    k.add(G.box(0.6, t, 0.003), mat, W / 2 - 1.2, top - t / 2 - 0.02, D / 2 + 0.03, 0.4, 0.1, 0);
  }
  k.into(g);
  return g;
}

// ------------------------------------------------------------------ backsplash
function buildBacksplash(slot, kind, vid, dmg = false) {
  const S = dims(slot, 9.4, 0.02, 0.7), p = P(slot);
  const W = S.w, th = 0.012;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(53);
  const y0 = 0.9, upTop = p.upperBottom ?? 1.45;
  const winTop = (p.window?.y0 ?? 1.1) - 0.02, hoodTop = p.hood?.bottom ?? 1.6;
  const xs = new Set([-W / 2, W / 2]);
  if (p.window) { xs.add(p.window.x0); xs.add(p.window.x1); }
  if (p.hood) { xs.add(p.hood.x - p.hood.w / 2 - 0.05); xs.add(p.hood.x + p.hood.w / 2 + 0.05); }
  const cuts = [...xs].sort((a, b) => a - b);
  const vName = dmg ? 'subway' : pickV(BS_V[kind], vid).id;
  let mat;
  if (dmg) mat = MAT.dirty(MAT.tile('subway'), 0.55);
  else if (kind === 'classic') mat = MAT.tile(vName);
  else if (kind === 'modern') mat = vName === 'porcelain' ? MAT.tile('largeFormat') : MAT.paint(vName === 'smoke' ? 0x3a3f44 : 0xf4f3ee, { gloss: 1 });
  else mat = MAT.marble(vName);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1], cx = (a + b) / 2;
    if (b - a < 0.01) continue;
    const inWin = p.window && cx > p.window.x0 && cx < p.window.x1;
    const inHood = p.hood && Math.abs(cx - p.hood.x) < p.hood.w / 2 + 0.06;
    const top = inWin ? winTop : inHood ? hoodTop : upTop;
    const h = top - y0;
    k.add(G.box(b - a, h, th), mat, cx, y0 + h / 2, 0);
    if (kind === 'classic' && !dmg) k.add(G.rbox(b - a, 0.016, 0.016, 0.006), MAT.ceramic(0xf3f1ec), cx, top - 0.008, 0.008);
    if (kind === 'premium' && !dmg && !inWin) k.add(G.box(b - a, 0.006, 0.004), M.brass(), cx, top - 0.003, th / 2 + 0.002);
    if (inWin && kind !== 'classic' && !dmg) k.add(G.rbox(b - a, 0.02, 0.1, 0.004), kind === 'premium' ? mat : MAT.terrazzo(0xf0eee9), cx, winTop + 0.01, 0.045);
    if (inHood && kind === 'premium' && !dmg) {
      // brass pot ledge behind the range
      k.add(G.rbox(b - a - 0.1, 0.012, 0.07, 0.003), M.brass(), cx, 1.28, th / 2 + 0.035);
      for (let j = 0; j < 3; j++) k.add(G.cyl(0.012, 0.014, 0.12, 14), [M.brass(), MAT.wood('walnut'), MAT.ceramic(0xf2efe8)][j], cx - 0.2 + j * 0.2, 1.346, th / 2 + 0.035);
    }
    if (dmg) {
      // missing tiles showing the adhesive, cracks and grime
      const n = Math.floor((b - a) * 1.2);
      for (let j = 0; j < n; j++) {
        const tx = a + 0.1 + R() * Math.max(0.01, b - a - 0.25), ty = y0 + 0.08 + R() * Math.max(0.01, h - 0.2);
        if (R() < 0.6) k.add(G.box(0.15, 0.075, 0.003), MAT.concrete(0x8f877a), tx, ty, th / 2 + 0.0005);
        crack(k, R, tx + 0.1, ty + 0.05, th / 2 + 0.0012, 0.3 + R() * 0.3, -0.6 - R() * 1.5);
      }
      stain(k, b - a, h, cx, y0 + h / 2, th / 2 + 0.002);
    }
  }
  k.into(g);
  return g;
}
const BS_V = {
  classic: [
    { id: 'subway', name: 'White subway', swatch: '#f3f1ec' },
    { id: 'zellige', name: 'Green zellige', swatch: '#2f6f6a' },
    { id: 'hex', name: 'Hexagon', swatch: '#e9e6e0' },
  ],
  modern: [
    { id: 'porcelain', name: 'Large-format porcelain', swatch: '#d9d5cd' },
    { id: 'white', name: 'White back-painted glass', swatch: '#f4f3ee' },
    { id: 'smoke', name: 'Smoke back-painted glass', swatch: '#3a3f44' },
  ],
  premium: [
    { id: 'calacatta', name: 'Book-matched Calacatta', swatch: '#f6f3ec' },
    { id: 'nero', name: 'Nero Marquina', swatch: '#1b1b1d' },
    { id: 'onyx', name: 'Honey onyx', swatch: '#e8d9b0' },
  ],
};

// ================================================================== SINK
function bridgeFaucet(k, m, y, zc, accent = null) {
  for (const s of [-1, 1]) {
    k.add(G.cyl(0.026, 0.029, 0.012, 24), m, s * 0.1, y + 0.006, zc);
    k.add(G.cyl(0.015, 0.018, 0.09, 18), m, s * 0.1, y + 0.057, zc);
    k.add(G.sph(0.016, 14, 10), m, s * 0.1, y + 0.11, zc);
    for (let i = 0; i < 4; i++) {
      const a = i * HP + PI / 4;
      k.add(G.cyl(0.0045, 0.006, 0.05, 10), m, s * 0.1 + Math.cos(a) * 0.025, y + 0.112, zc + Math.sin(a) * 0.025, 0, -a, HP);
      k.add(G.sph(0.008, 10, 8), m, s * 0.1 + Math.cos(a) * 0.05, y + 0.112, zc + Math.sin(a) * 0.05);
    }
    k.add(G.cyl(0.008, 0.008, 0.006, 14), accent || MAT.porcelain(0xffffff), s * 0.1, y + 0.128, zc);
  }
  k.add(G.cyl(0.012, 0.012, 0.2, 16), m, 0, y + 0.075, zc, 0, 0, HP);
  const pts = [[0, y + 0.075, zc], [0, y + 0.2, zc], [0, y + 0.3, zc + 0.04], [0, y + 0.3, zc + 0.14], [0, y + 0.23, zc + 0.19]];
  k.add(G.tube(pts, 0.011, 40, 12), m);
  k.add(G.cyl(0.013, 0.012, 0.024, 16), m, 0, y + 0.218, zc + 0.192);
  // side spray
  k.add(G.cyl(0.02, 0.022, 0.012, 18), m, 0.22, y + 0.006, zc);
  k.add(G.cyl(0.014, 0.017, 0.11, 18), m, 0.22, y + 0.065, zc);
  return [0, y + 0.205, zc + 0.192];
}

function pullFaucet(k, m, y, zc, lever = m) {
  k.add(G.cyl(0.028, 0.031, 0.045, 24), m, 0, y + 0.0225, zc);
  const pts = [[0, y + 0.04, zc], [0, y + 0.34, zc], [0, y + 0.43, zc + 0.05], [0, y + 0.42, zc + 0.16], [0, y + 0.37, zc + 0.2]];
  k.add(G.tube(pts, 0.0145, 48, 14), m);
  k.add(G.cyl(0.02, 0.018, 0.09, 20), m, 0, y + 0.33, zc + 0.205);
  k.add(G.cyl(0.016, 0.016, 0.004, 20), M.satinBlack(), 0, y + 0.284, zc + 0.205);
  k.add(G.cyl(0.0055, 0.006, 0.08, 10), lever, 0.035, y + 0.06, zc, 0, 0, -1.2);
  k.add(G.cyl(0.026, 0.028, 0.09, 22), m, 0.25, y + 0.045, zc); // soap dispenser
  k.add(G.tube([[0.25, y + 0.09, zc], [0.25, y + 0.11, zc + 0.02], [0.25, y + 0.105, zc + 0.05]], 0.005, 12, 8), m);
  return [0, y + 0.285, zc + 0.205];
}

function springFaucet(k, m, y, zc, accent) {
  k.add(G.cyl(0.03, 0.033, 0.03, 24), m, 0, y + 0.015, zc);
  k.add(G.cyl(0.016, 0.017, 0.5, 18), m, 0, y + 0.27, zc);
  const coil = [];
  for (let i = 0; i <= 140; i++) {
    const t = i / 140, a = t * PI * 2 * 11;
    coil.push([Math.cos(a) * 0.032, y + 0.12 + t * 0.34, zc + Math.sin(a) * 0.032]);
  }
  k.add(G.tube(coil, 0.0042, 560, 6), accent);
  k.add(G.tube([[0, y + 0.5, zc], [0, y + 0.535, zc + 0.03], [0, y + 0.52, zc + 0.12], [0, y + 0.46, zc + 0.2]], 0.012, 30, 12), m);
  k.add(G.cyl(0.022, 0.02, 0.11, 20), accent, 0, y + 0.42, zc + 0.2);
  k.add(G.box(0.01, 0.06, 0.04), m, 0, y + 0.45, zc + 0.17);
  k.add(G.cyl(0.006, 0.007, 0.09, 10), m, 0.04, y + 0.08, zc, 0, 0, -1.25);
  return [0, y + 0.365, zc + 0.2];
}

const SINK_V = [
  { id: 'chrome', name: 'Polished chrome', swatch: '#e8e8e8' },
  { id: 'brass', name: 'Unlacquered brass', swatch: '#d2a85c' },
  { id: 'nickel', name: 'Brushed nickel', swatch: '#b8b5ad' },
];
const SINK_V2 = [
  { id: 'steel', name: 'Stainless steel', swatch: '#c8c9cb' },
  { id: 'black', name: 'Matte black', swatch: '#1d1e20' },
  { id: 'gunmetal', name: 'Gunmetal', swatch: '#4a4d52' },
];
const SINK_V3 = [
  { id: 'brass', name: 'Brushed brass', swatch: '#d2a85c' },
  { id: 'gold', name: 'Champagne gold', swatch: '#e6c06a' },
  { id: 'bronze', name: 'Oil-rubbed bronze', swatch: '#9c6b3e' },
];
const finishMat = (id) => ({ chrome: 'chrome', brass: 'brass', nickel: 'aluminium', steel: 'brushedSteel', black: 'blackSteel', gunmetal: 'gunmetal', gold: 'gold', bronze: 'bronze' }[id] || 'chrome');

function buildSink(slot, kind, vid, dmg) {
  const S = dims(slot, 0.9, 0.65, 0.55), p = P(slot), y = p.baseY ?? 0.9;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(5);
  const hw = S.w / 2 - 0.06, z0 = -0.21, z1 = 0.21, zc = -0.265;
  let tip, bottomY;
  if (dmg) {
    const bm = OLD.steel();
    basin(k, bm, -hw, hw, z0, z1, y, 0.19, 0.01, 0.006);
    k.add(G.box(2 * hw + 0.06, 0.004, 0.48), bm, 0, y + 0.002, 0); // old drop-in rim
    drain(k, 0, y - 0.19, 0, OLD.rust());
    tip = bridgeFaucet(k, OLD.chrome(), y, zc, OLD.rust());
    bottomY = y - 0.19;
    stain(k, 2 * hw - 0.04, 0.4, 0, y - 0.185, 0, -HP);
    stain(k, 2 * hw, 0.18, 0, y - 0.1, z0 + 0.012);
    // dirty dishes piled in the basin
    for (let i = 0; i < 5; i++) k.add(G.cyl(0.12, 0.09, 0.016, 26), OLD.ceramic(), -0.1 + R() * 0.12, y - 0.17 + i * 0.022, (R() - 0.5) * 0.1, R() * 0.5, 0, R() * 0.4);
    mug(k, 0.18, y - 0.18, 0.08, OLD.ceramic(), 1);
    k.add(G.box(0.12, 0.004, 0.06), OLD.rust(), 0.12, y - 0.004, -0.02, 0, 0, 0.6); // rust streak
    cobweb(g, -hw, y - 0.01, z0 + 0.02, 0.18, -HP, 0, 0);
  } else if (kind === 'classic') {
    const bm = MAT.ceramic(0xf7f5ef), xm = -hw + 2 * hw * 0.58;
    basin(k, bm, -hw, xm - 0.02, z0, z1, y, 0.22, 0.016, 0.012);
    basin(k, bm, xm + 0.02, hw, z0, z1, y, 0.18, 0.016, 0.012);
    k.add(G.rbox(0.04, 0.03, z1 - z0, 0.01), bm, xm, y - 0.015, 0);
    drain(k, (-hw + xm) / 2, y - 0.22, 0);
    drain(k, (xm + hw) / 2, y - 0.18, 0);
    const fm = MAT.metal(finishMat(pickV(SINK_V, vid).id));
    tip = bridgeFaucet(k, fm, y, zc);
    tip[0] = 0;
    bottomY = y - 0.2;
  } else if (kind === 'modern') {
    const bm = M.steel();
    basin(k, bm, -hw, hw, z0, z1, y, 0.23, 0.01, 0.02);
    drain(k, hw * 0.4, y - 0.23, 0.04, bm);
    k.add(G.box(2 * hw - 0.06, 0.002, z1 - z0 - 0.06), MAT.metal('aluminium'), 0, y - 0.226, 0); // bottom grid
    const fm = MAT.metal(finishMat(pickV(SINK_V2, vid).id));
    tip = pullFaucet(k, fm, y, zc);
    bottomY = y - 0.23;
  } else {
    const fv = pickV(SINK_V3, vid).id, fm = MAT.metal(finishMat(fv));
    const bm = M.gunmetal();
    basin(k, bm, -hw, hw, z0, z1, y, 0.24, 0.012, 0.01);
    // workstation ledges with a walnut board and a brass colander
    k.add(G.box(2 * hw - 0.02, 0.006, 0.018), bm, 0, y - 0.035, z0 + 0.021);
    k.add(G.box(2 * hw - 0.02, 0.006, 0.018), bm, 0, y - 0.035, z1 - 0.021);
    k.add(G.rbox(0.36, 0.028, z1 - z0 - 0.02, 0.006), MAT.wood('walnut'), -hw + 0.2, y - 0.018, 0);
    k.add(G.lathe([[0, 0], [0.09, 0.0], [0.13, 0.08], [0.125, 0.08], [0.085, 0.006], [0, 0.006]], 28), fm, hw - 0.18, y - 0.2, 0);
    drain(k, hw - 0.18, y - 0.24, 0, fm);
    tip = springFaucet(k, M.chrome(), y, zc, fm);
    bottomY = y - 0.24;
  }
  k.into(g);
  // hidden water stream
  const water = new THREE.Group();
  const L = Math.max(0.05, tip[1] - bottomY);
  mesh(water, G.cyl(0.0055, 0.008, L, 12, true), M.water(), tip[0], tip[1] - L / 2, tip[2], 0, 0, 0, false);
  mesh(water, G.cyl(0.05, 0.05, 0.004, 20), M.water(), tip[0], bottomY + 0.004, tip[2], 0, 0, 0, false);
  water.visible = false;
  g.add(water);
  g.userData.parts = { water };
  g.userData.anchors = { use: use(S.d / 2 + 0.38) };
  return g;
}

// ================================================================== STOVE / RANGE
const STOVE_V = [
  { id: 'noir', name: 'Noir enamel', swatch: '#15171a' },
  { id: 'bleu', name: 'Bleu nuit', swatch: '#1f2f4a' },
  { id: 'ivory', name: 'Ivory', swatch: '#efe8d8' },
];
const STOVE_V0 = [
  { id: 'steel', name: 'Stainless steel', swatch: '#c8c9cb' },
  { id: 'cream', name: 'Cream enamel', swatch: '#efe6cc' },
  { id: 'sage', name: 'Sage enamel', swatch: '#8b9a84' },
];

function gasBurner(k, x, y, z, s, crown, cap, flames, flameMat) {
  k.add(G.cyl(0.05 * s, 0.054 * s, 0.01, 28), M.blackSteel(), x, y + 0.005, z);
  k.add(G.cyl(0.04 * s, 0.043 * s, 0.012, 28), crown, x, y + 0.016, z);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * PI * 2;
    k.add(G.box(0.004, 0.005, 0.006), M.shadow(), x + Math.cos(a) * 0.041 * s, y + 0.016, z + Math.sin(a) * 0.041 * s, 0, -a, 0);
  }
  k.add(G.cyl(0.031 * s, 0.034 * s, 0.008, 28), cap, x, y + 0.026, z);
  if (flames) {
    const f = mesh(flames, G.tor(0.045 * s, 0.006, 6, 32), flameMat, x, y + 0.022, z, HP, 0, 0, false);
    f.castShadow = false;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      const t = mesh(flames, G.cyl(0.0005, 0.004, 0.02, 6), flameMat, x + Math.cos(a) * 0.05 * s, y + 0.026, z + Math.sin(a) * 0.05 * s, Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9, false);
      t.castShadow = false;
    }
  }
}

function grate(k, m, x0, x1, z0, z1, y, burners) {
  const b = 0.014, h = 0.022, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  k.add(G.rbox(x1 - x0, h, b, 0.003), m, cx, y + h / 2, z0 + b / 2);
  k.add(G.rbox(x1 - x0, h, b, 0.003), m, cx, y + h / 2, z1 - b / 2);
  k.add(G.rbox(b, h, z1 - z0, 0.003), m, x0 + b / 2, y + h / 2, cz);
  k.add(G.rbox(b, h, z1 - z0, 0.003), m, x1 - b / 2, y + h / 2, cz);
  for (const [bx, bz] of burners) {
    k.add(G.rbox(x1 - x0 - 0.02, h * 0.8, 0.012, 0.003), m, cx, y + h * 0.6, bz);
    k.add(G.rbox(0.012, h * 0.8, z1 - z0 - 0.02, 0.003), m, bx, y + h * 0.6, cz);
    for (const s of [-1, 1]) k.add(G.box(0.012, 0.014, 0.012), m, bx + s * 0.06, y + 0.007, bz);
  }
}

function buildStove(slot, kind, vid, dmg) {
  const S = dims(slot, 0.9, 0.65, 0.95);
  const W = S.w - 0.006, D = S.d, zb = -D / 2 + 0.01, bd = Math.min(0.6, D - 0.03), zf = zb + bd, zc = zb + bd / 2;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(13);
  const style = dmg ? 'classic' : kind;
  let body, trim, knobM, deck;
  if (dmg) { body = OLD.enamel(); trim = OLD.chrome(); knobM = OLD.enamel(); deck = OLD.steel(); }
  else if (kind === 'classic') {
    const v = pickV(STOVE_V0, vid).id;
    body = v === 'steel' ? M.steel() : MAT.plastic(new THREE.Color(pickV(STOVE_V0, vid).swatch).getHex(), { gloss: 0.85 });
    trim = M.chrome(); knobM = M.chrome(); deck = M.steel();
  } else if (kind === 'modern') { body = M.steel(); trim = M.steel(); knobM = M.steel(); deck = M.black(); }
  else {
    body = MAT.plastic(new THREE.Color(pickV(STOVE_V, vid).swatch).getHex(), { gloss: 0.9 });
    trim = M.brass(); knobM = M.brass(); deck = M.black();
  }
  const ovenY0 = 0.125, ovenY1 = 0.765;
  // carcass with an open oven cavity
  for (const s of [-1, 1]) k.add(G.rbox(0.03, 0.8 - TK + 0.02, bd, 0.004), body, s * (W / 2 - 0.015), TK - 0.02 + (0.8 - TK + 0.02) / 2, zc);
  k.add(G.box(W - 0.06, 0.8 - ovenY1, bd), body, 0, (ovenY1 + 0.8) / 2, zc);
  k.add(G.box(W - 0.06, ovenY0 - TK + 0.02, bd), body, 0, (ovenY0 + TK - 0.02) / 2, zc);
  k.add(G.box(W - 0.02, TK - 0.02, 0.02), M.satinBlack(), 0, (TK - 0.02) / 2, zf - 0.035);
  k.add(G.box(W - 0.06, ovenY1 - ovenY0, 0.01), M.cavity(), 0, (ovenY0 + ovenY1) / 2, zb + 0.005);
  for (const s of [-1, 1]) k.add(G.box(0.004, ovenY1 - ovenY0, bd - 0.02), M.cavity(), s * (W / 2 - 0.032), (ovenY0 + ovenY1) / 2, zc);
  k.add(G.box(W - 0.06, 0.004, bd - 0.02), M.cavity(), 0, ovenY1 - 0.002, zc);
  k.add(G.box(W - 0.06, 0.004, bd - 0.02), M.cavity(), 0, ovenY0 + 0.002, zc);
  for (const ry of [0.33, 0.52]) {
    for (let i = 0; i < 9; i++) k.add(G.cyl(0.003, 0.003, bd - 0.08, 6), M.chrome(), -W / 2 + 0.08 + i * ((W - 0.16) / 8), ovenY0 + ry * (ovenY1 - ovenY0) * 1.3, zc, HP, 0, 0);
    for (const zz of [-1, 1]) k.add(G.cyl(0.004, 0.004, W - 0.1, 6), M.chrome(), 0, ovenY0 + ry * (ovenY1 - ovenY0) * 1.3, zc + zz * (bd / 2 - 0.05), 0, 0, HP);
  }
  // control panel
  const nk = style === 'premium' ? 6 : 6;
  if (style !== 'modern') {
    k.add(G.rbox(W, 0.09, 0.05, 0.006), body, 0, 0.845, zf - 0.018);
    for (let i = 0; i < nk; i++) {
      if (dmg && i === 2) continue;
      const x = -W / 2 + 0.08 + i * ((W - 0.16) / (nk - 1));
      k.add(G.cyl(0.026, 0.026, 0.006, 24), trim, x, 0.845, zf + 0.008, HP, 0, 0);
      k.add(G.lathe([[0, 0], [0.019, 0], [0.02, 0.012], [0.017, 0.03], [0, 0.032]], 20), knobM, x, 0.845, zf + 0.01, HP, 0, 0);
      k.add(G.box(0.006, 0.026, 0.008), style === 'premium' ? M.black() : knobM, x, 0.845, zf + 0.04);
    }
    if (style === 'premium') {
      k.add(G.box(W - 0.02, 0.008, 0.006), M.brass(), 0, 0.8, zf + 0.009);
      k.add(G.box(W - 0.02, 0.008, 0.006), M.brass(), 0, 0.888, zf + 0.009);
    }
  } else {
    k.add(G.rbox(W, 0.09, 0.022, 0.004), M.black(), 0, 0.845, zf - 0.006);
  }
  // cooktop
  const flames = new THREE.Group();
  const burners = [];
  if (style === 'modern') {
    k.add(G.rbox(W, 0.012, bd, 0.003), M.black(), 0, 0.894, zc);
    k.add(G.box(W + 0.004, 0.008, 0.006), M.steel(), 0, 0.896, zf + 0.002);
    const zones = [[-0.22, -0.12, 0.11], [-0.22, 0.13, 0.08], [0.2, -0.1, 0.13], [0.22, 0.14, 0.075]];
    const hot = MAT.emissive(0xff3a16, 2.2);
    for (const [x, z, r] of zones) {
      const sx = x * (W / 0.9);
      k.add(G.ring(r - 0.003, r, 48), MAT.plastic(0x77797c, { gloss: 0.6 }), sx, 0.9005, zc + z, -HP);
      k.add(G.ring(0.012, 0.015, 4), MAT.plastic(0x77797c, { gloss: 0.6 }), sx, 0.9005, zc + z, -HP);
      const hz = mesh(flames, G.ring(r * 0.3, r - 0.008, 48), hot, sx, 0.9008, zc + z, -HP, 0, 0, false);
      hz.castShadow = false;
    }
    // touch slider strip with display
    k.add(G.box(0.3, 0.0012, 0.03), MAT.plastic(0x2a2c2e, { gloss: 1 }), 0, 0.9006, zf - 0.04);
    const disp = mesh(g, G.plane(0.12, 0.02), MAT.emissive(0xff8a3a, 1.2), 0.12, 0.845, zf + 0.0062, 0, 0, 0, false);
    disp.castShadow = false;
    for (let i = 0; i < 6; i++) k.add(G.circle(0.006, 12), MAT.emissive(0xd8dde0, 0.6), -0.3 + i * 0.05, 0.845, zf + 0.0062);
  } else {
    k.add(G.box(W, 0.015, bd), deck, 0, 0.8925, zc);
    const crown = style === 'premium' ? M.brass() : dmg ? OLD.rust() : M.steel();
    const cap = dmg ? OLD.rust() : M.black();
    const flameMat = MAT.emissive(0x4f8cff, 3);
    const sx = W / 0.9;
    const pos = [[-0.27, -0.13, 1], [-0.27, 0.13, 0.85], [0.27, -0.13, 1], [0.27, 0.13, 0.85], [0, 0, 1.3]];
    for (const [x, z, s] of pos) gasBurner(k, x * sx, 0.9, zc + z, s, crown, cap, flames, flameMat);
    const gm = dmg ? OLD.rust() : M.blackSteel();
    const gy = 0.9;
    grate(k, gm, -W / 2 + 0.02, -0.15 * sx, zc - bd / 2 + 0.03, zc + bd / 2 - 0.03, gy, [[-0.27 * sx, zc - 0.13], [-0.27 * sx, zc + 0.13]]);
    grate(k, gm, -0.15 * sx + 0.006, 0.15 * sx - 0.006, zc - bd / 2 + 0.03, zc + bd / 2 - 0.03, gy, [[0, zc]]);
    grate(k, gm, 0.15 * sx, W / 2 - 0.02, zc - bd / 2 + 0.03, zc + bd / 2 - 0.03, gy, [[0.27 * sx, zc - 0.13], [0.27 * sx, zc + 0.13]]);
    // backguard
    k.add(G.rbox(W, style === 'premium' ? 0.16 : 0.1, 0.035, 0.005), style === 'premium' ? body : deck === M.black() ? body : M.steel(), 0, 0.9 + (style === 'premium' ? 0.08 : 0.05), zb + 0.0175);
    if (style === 'premium') k.add(G.box(W, 0.01, 0.04), M.brass(), 0, 1.065, zb + 0.02);
  }
  flames.visible = false;
  g.add(flames);
  flames.children.forEach((c) => burners.push(c));

  // oven door(s)
  const doors = [];
  const doorH = ovenY1 - ovenY0 + 0.012;
  const mkDoor = (x0, x1, main) => {
    const dw = x1 - x0;
    const pv = pivot(g, (x0 + x1) / 2, ovenY0 - 0.006, zf, 1.4, 'x');
    const dk = new Kit();
    const dmat = style === 'modern' ? M.black() : body;
    dk.add(G.rbox(dw, doorH, 0.04, 0.006), dmat, 0, doorH / 2, 0.02);
    if (main) {
      const ww = dw * 0.66, wh = doorH * 0.42;
      dk.add(G.box(ww, wh, 0.004), M.smoked(), 0, doorH * 0.5, 0.0415);
      if (style !== 'modern') {
        for (const s of [-1, 1]) {
          dk.add(G.rbox(ww + 0.03, 0.014, 0.006, 0.002), trim, 0, doorH * 0.5 + s * (wh / 2 + 0.007), 0.043);
          dk.add(G.rbox(0.014, wh + 0.03, 0.006, 0.002), trim, s * (ww / 2 + 0.007), doorH * 0.5, 0.043);
        }
      } else {
        dk.add(G.box(dw, 0.03, 0.006), M.steel(), 0, doorH - 0.015, 0.042);
      }
      barPull(dk, trim, 0, doorH - 0.07, 0.04, dw - 0.1, false, style === 'modern' ? 0.009 : 0.011, 0.05);
    } else {
      knob(dk, trim, 0, doorH - 0.07, 0.04, 1.2);
    }
    dk.into(pv);
    if (dmg) pv.rotation.x = 0.16;
    doors.push(pv);
  };
  if (style === 'premium') {
    const split = -W / 2 + W * 0.62;
    mkDoor(-W / 2 + 0.003, split - 0.002, true);
    mkDoor(split + 0.002, W / 2 - 0.003, false);
  } else mkDoor(-W / 2 + 0.003, W / 2 - 0.003, true);
  if (style !== 'modern') k.add(G.cyl(0.012, 0.012, W, 10), body, 0, 0.11, zf + 0.012, 0, 0, HP);
  // feet / adjustable legs for the pro look
  if (style === 'premium') for (const s of [-1, 1]) k.add(G.cyl(0.02, 0.025, TK - 0.02, 16), M.brass(), s * (W / 2 - 0.05), (TK - 0.02) / 2, zf - 0.04);

  if (dmg) {
    for (let i = 0; i < 3; i++) stain(k, 0.25 + R() * 0.3, 0.2 + R() * 0.2, (R() - 0.5) * 0.6, 0.905 + i * 0.0005, zc + (R() - 0.5) * 0.3, -HP);
    stain(k, W * 0.9, 0.5, 0, 0.45, zf + 0.042);
    cobweb(g, -W / 2, 1.0, zb + 0.04, 0.22, 0, 0.3, 0);
  }
  k.into(g);
  const parts = { burners: dmg ? [] : burners, ovenDoor: dmg ? null : doors[0], door: dmg ? null : doors[0], doors: dmg ? [] : doors };
  g.userData.parts = parts;
  g.userData.anchors = { use: use(D / 2 + 0.42) };
  g.userData.footprint = [S.w, D];
  return g;
}

// ================================================================== CHIMNEY / RANGE HOOD
const HOOD_V0 = [
  { id: 'chalk', name: 'Chalk plaster', swatch: '#efebe2' },
  { id: 'sage', name: 'Sage', swatch: '#8b9a84' },
  { id: 'navy', name: 'Navy', swatch: '#2f3c4f' },
];
const HOOD_V2 = [
  { id: 'black', name: 'Blackened steel', swatch: '#1d1e20' },
  { id: 'plaster', name: 'Stone plaster', swatch: '#cfc6b6' },
  { id: 'brass', name: 'Solid brass', swatch: '#d2a85c' },
];

function buildHood(slot, kind, vid, dmg) {
  const S = dims(slot, 0.9, 0.5, 2.0), p = P(slot);
  const W = S.w, D = S.d, zb = -D / 2, b = p.bottom ?? 1.6, top = (p.ceilingY ?? 3.6) - 0.002;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(3);
  const lamp = MAT.emissive(0xfff1d6, 2.2);
  const lamps = (y) => {
    for (const s of [-1, 1]) {
      k.add(G.cyl(0.03, 0.03, 0.006, 20), M.chrome(), s * W * 0.28, y - 0.003, zb + D * 0.55);
      k.add(G.circle(0.022, 20), lamp, s * W * 0.28, y - 0.0065, zb + D * 0.55, HP, 0, 0);
    }
  };
  if (dmg || kind === 'classic') {
    const pm = dmg ? OLD.paint(0xd5cdb8) : MAT.plaster(new THREE.Color(pickV(HOOD_V0, vid).swatch).getHex());
    const wood = dmg ? OLD.wood('oak') : MAT.wood('oak');
    const prof = [[zb, b], [D / 2, b], [D / 2, b + 0.1], [zb + 0.27, b + 0.62], [zb, b + 0.62]];
    k.add(G.extrudeX(prof, W, 0.006), pm);
    // mantle shelf and crown
    k.add(G.rbox(W + 0.06, 0.07, 0.07, 0.008), wood, 0, b + 0.035, D / 2 - 0.02);
    for (const s of [-1, 1]) k.add(G.rbox(0.07, 0.07, D + 0.02, 0.008), wood, s * (W / 2 + 0.005), b + 0.035, (zb + D / 2) / 2 + 0.01);
    k.add(G.rbox(W + 0.1, 0.03, 0.09, 0.006), wood, 0, b + 0.085, D / 2 - 0.01);
    // chimney breast to the ceiling
    const cw = W * 0.62, cdp = 0.27;
    k.add(G.box(cw, top - (b + 0.6), cdp), pm, 0, (top + b + 0.6) / 2, zb + cdp / 2);
    k.add(G.box(cw + 0.06, 0.05, cdp + 0.03), wood, 0, top - 0.025, zb + (cdp + 0.03) / 2);
    // underside liner + baffle filters
    k.add(G.box(W - 0.02, 0.004, D - 0.02), dmg ? OLD.steel() : M.steel(), 0, b + 0.012, 0);
    if (!dmg) lamps(b + 0.01);
    if (dmg) {
      // greasy filter hanging down and an exposed flexible duct
      k.add(G.box(0.3, 0.004, 0.25), OLD.rust(), -0.12, b - 0.08, 0.02, 0.9, 0, 0.2);
      for (let i = 0; i < 4; i++) stain(k, 0.4, 0.5, -0.3 + i * 0.2, b + 0.3, D / 2 + 0.012 - i * 0.001);
      stain(k, cw, 0.8, 0, b + 1.1, zb + cdp + 0.002);
      crack(k, R, -cw / 3, b + 1.2, zb + cdp + 0.003, 0.5, -1.1);
      cobweb(g, cw / 2, top - 0.02, zb + cdp, 0.35, 0, 0, 0);
    }
  } else if (kind === 'modern') {
    const sm = M.steel();
    k.add(G.rbox(W, 0.05, D, 0.006), sm, 0, b + 0.025, 0);
    k.add(G.box(W - 0.04, 0.004, D - 0.04), MAT.metal('aluminium'), 0, b - 0.001, 0);
    for (let i = 0; i < 9; i++) k.add(G.box(0.004, 0.003, D - 0.08), M.shadow(), -W / 2 + 0.08 + i * ((W - 0.16) / 8), b - 0.002, 0);
    k.add(G.extrudeX([[zb, b + 0.05], [zb + 0.42, b + 0.05], [zb + 0.29, b + 0.2], [zb, b + 0.2]], 0.42, 0.003), sm);
    k.add(G.rbox(0.3, top - b - 0.2, 0.27, 0.004), sm, 0, (top + b + 0.2) / 2, zb + 0.135);
    k.add(G.box(0.12, 0.02, 0.004), MAT.plastic(0x101112, { gloss: 1 }), 0, b + 0.025, D / 2 + 0.001);
    const disp = mesh(g, G.plane(0.05, 0.008), MAT.emissive(0x8fd8ff, 1.4), 0, b + 0.025, D / 2 + 0.0035, 0, 0, 0, false);
    disp.castShadow = false;
    lamps(b);
  } else {
    const v = pickV(HOOD_V2, vid).id;
    const hm = v === 'brass' ? M.brass() : v === 'plaster' ? MAT.venetian(0xcfc6b6) : M.blackSteel();
    const band = v === 'brass' ? M.blackSteel() : M.brass();
    const lowH = 0.62;
    k.add(G.extrudeX([[zb, b], [D / 2, b], [D / 2, b + lowH * 0.35], [zb + D * 0.72, b + lowH], [zb, b + lowH]], W, 0.006), hm);
    k.add(G.box(W * 0.8, top - b - lowH, D * 0.72), hm, 0, (top + b + lowH) / 2, zb + D * 0.36);
    for (const yy of [b + 0.04, b + lowH * 0.35 - 0.03]) {
      k.add(G.box(W + 0.008, 0.035, 0.006), band, 0, yy, D / 2 + 0.003);
      for (const s of [-1, 1]) k.add(G.box(0.006, 0.035, D + 0.004), band, s * (W / 2 + 0.003), yy, 0);
      for (let i = 0; i < 7; i++) k.add(G.sph(0.006, 10, 8), band, -W / 2 + 0.06 + i * ((W - 0.12) / 6), yy, D / 2 + 0.008);
    }
    k.add(G.box(W * 0.8 + 0.008, 0.03, D * 0.72 + 0.004), band, 0, top - 0.25, zb + D * 0.36);
    k.add(G.box(W - 0.03, 0.004, D - 0.03), M.steel(), 0, b + 0.002, 0);
    lamps(b);
  }
  k.into(g);
  if (!dmg) g.userData.fixtures = [{ position: new THREE.Vector3(0, b - 0.08, zb + D * 0.55), color: 0xfff1d6, intensity: 0.7, distance: 2.2, mats: [lamp], kind: 'point' }];
  return g;
}

// ================================================================== MICROWAVE
function buildMicrowave(slot, kind, vid, dmg) {
  const S = dims(slot, 0.56, 0.42, 0.34), y0 = P(slot).baseY ?? 0.9;
  const W = S.w - 0.01, H = Math.min(S.h, 0.33) - 0.012, D = S.d - 0.02, zb = -D / 2, zf = D / 2 - 0.02;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(21);
  const style = dmg ? 'classic' : kind;
  const shell = dmg ? OLD.enamel() : style === 'modern' ? M.satinBlack() : style === 'premium' ? MAT.wood(pickV(RUN_V.premium, vid).id === 'ebony' ? 'ebony' : 'smokedOak') : M.steel();
  const panelW = W * 0.27, cavW = W - panelW - 0.03, yb = y0 + 0.012;
  const cav = { x0: -W / 2 + 0.02, x1: -W / 2 + 0.02 + cavW };
  // shell pieces (leave the cavity open at the front)
  k.add(G.rbox(W, 0.022, D, 0.006), shell, 0, yb + H - 0.011, 0);
  k.add(G.rbox(W, 0.022, D, 0.004), shell, 0, yb + 0.011, 0);
  k.add(G.rbox(0.022, H, D, 0.004), shell, -W / 2 + 0.011, yb + H / 2, 0);
  k.add(G.rbox(panelW + 0.03, H, D, 0.004), shell, W / 2 - (panelW + 0.03) / 2, yb + H / 2, 0);
  k.add(G.box(W - 0.02, H - 0.02, 0.02), shell, 0, yb + H / 2, zb + 0.01);
  const liner = dmg ? MAT.dirty(M.liner(), 0.8) : M.liner();
  k.add(G.box(cavW, H - 0.05, 0.004), liner, (cav.x0 + cav.x1) / 2, yb + H / 2, zb + 0.022);
  k.add(G.box(cavW, 0.004, D - 0.06), liner, (cav.x0 + cav.x1) / 2, yb + 0.024, 0);
  k.add(G.box(cavW, 0.004, D - 0.06), liner, (cav.x0 + cav.x1) / 2, yb + H - 0.024, 0);
  k.add(G.cyl(Math.min(0.14, cavW / 2 - 0.02), Math.min(0.14, cavW / 2 - 0.02), 0.006, 36), M.glass(), (cav.x0 + cav.x1) / 2, yb + 0.034, 0);
  for (const s of [-1, 1]) k.add(G.cyl(0.008, 0.008, 0.012, 10), M.rubber(), s * (W / 2 - 0.05), y0 + 0.006, zf - 0.04);
  for (const s of [-1, 1]) k.add(G.cyl(0.008, 0.008, 0.012, 10), M.rubber(), s * (W / 2 - 0.05), y0 + 0.006, zb + 0.04);
  const lightMat = MAT.emissive(0xfff2c8, 1.2);
  const lamp = mesh(g, G.box(0.04, 0.004, 0.03), lightMat, cav.x1 - 0.04, yb + H - 0.027, -0.05, 0, 0, 0, false);
  lamp.visible = false;
  // control panel
  const px = W / 2 - panelW / 2 - 0.005, pz = zf + 0.002;
  let displayMat;
  if (style === 'modern') {
    k.add(G.box(panelW, H - 0.01, 0.006), M.black(), px, yb + H / 2, pz);
    displayMat = MAT.emissive(0x7fd7ff, 1.4);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) k.add(G.circle(0.006, 10), MAT.emissive(0xbfc6cc, 0.35), px - 0.035 + c * 0.035, yb + H * 0.55 - r * 0.04, pz + 0.0032);
  } else {
    k.add(G.box(panelW, H - 0.01, 0.006), style === 'premium' ? M.black() : dmg ? OLD.enamel() : M.steel(), px, yb + H / 2, pz);
    displayMat = MAT.emissive(dmg ? 0x7fae6a : style === 'premium' ? 0xffb560 : 0x8ff0b0, dmg ? 0.2 : 1.2);
    const km = dmg ? OLD.chrome() : style === 'premium' ? M.brass() : M.chrome();
    knob(k, km, px, yb + H * 0.48, pz + 0.003, 1.4);
    if (!dmg) knob(k, km, px, yb + H * 0.22, pz + 0.003, 1.4);
    k.add(G.box(0.05, 0.012, 0.004), M.black(), px, yb + H * 0.08, pz + 0.004);
  }
  const display = mesh(g, G.plane(panelW * 0.7, 0.022), displayMat, px, yb + H * 0.82, pz + 0.0035, 0, 0, 0, false);
  display.castShadow = false;
  if (style === 'premium') {
    for (const s of [-1, 1]) {
      k.add(G.box(W + 0.006, 0.008, 0.006), M.brass(), 0, s > 0 ? yb + H : yb, zf + 0.004);
      k.add(G.box(0.008, H, 0.006), M.brass(), s * (W / 2 + 0.003), yb + H / 2, zf + 0.004);
    }
  }
  // door
  const dw = cavW + 0.02, dh = H - 0.008;
  const pv = pivot(g, -W / 2 + 0.001, yb + 0.004, zf, -1.75);
  const dk = new Kit();
  const dmat = style === 'modern' || style === 'premium' ? M.black() : dmg ? OLD.enamel() : M.steel();
  dk.add(G.rbox(dw, dh, 0.022, 0.004), dmat, dw / 2, dh / 2, 0.011);
  dk.add(G.box(dw * 0.7, dh * 0.68, 0.004), dmg ? MAT.dirty(M.smoked(), 0.9) : M.smoked(), dw * 0.44, dh / 2, 0.0225);
  if (style !== 'modern') barPull(dk, dmg ? OLD.chrome() : style === 'premium' ? M.brass() : M.chrome(), dw - 0.03, dh / 2, 0.022, dh * 0.75, true, 0.006, 0.025);
  else dk.add(G.box(0.012, dh * 0.8, 0.006), M.alu(), dw - 0.012, dh / 2, 0.025);
  dk.into(pv);
  if (dmg) {
    stain(k, W, H, 0, yb + H / 2, zf + 0.03);
    stain(k, W, D, 0, yb + H + 0.001, 0, -HP);
    cobweb(g, W / 2, yb + H, zb, 0.2, 0, -0.6, 0);
  }
  k.into(g);
  g.userData.parts = dmg ? {} : { door: pv, doors: [pv], display, light: lamp };
  g.userData.anchors = { use: use(S.d / 2 + 0.55) };
  return g;
}

// ================================================================== DISHWASHER
function rack(k, m, x0, x1, z0, z1, y, h) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = 0.003;
  for (const yy of [y, y + h]) {
    k.add(G.cyl(r, r, x1 - x0, 6), m, cx, yy, z0, 0, 0, HP);
    k.add(G.cyl(r, r, x1 - x0, 6), m, cx, yy, z1, 0, 0, HP);
    k.add(G.cyl(r, r, z1 - z0, 6), m, x0, yy, cz, HP, 0, 0);
    k.add(G.cyl(r, r, z1 - z0, 6), m, x1, yy, cz, HP, 0, 0);
  }
  for (let i = 1; i < 10; i++) k.add(G.cyl(r * 0.8, r * 0.8, z1 - z0, 6), m, x0 + ((x1 - x0) * i) / 10, y, cz, HP, 0, 0);
  for (const xx of [x0, x1]) for (const zz of [z0, z1]) k.add(G.cyl(r, r, h, 6), m, xx, y + h / 2, zz);
}

function buildDishwasher(slot, kind, vid, dmg) {
  const S = dims(slot, 0.6, 0.65, 0.86);
  const W = S.w - 0.004, D = S.d, zb = -D / 2, bd = Math.min(0.58, D - 0.06), zf = zb + bd;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(17);
  const tub = dmg ? OLD.steel() : M.steel();
  const H = CT - 0.006;
  // tub shell (open front)
  for (const s of [-1, 1]) k.add(G.box(0.02, H - TK, bd), tub, s * (W / 2 - 0.01), TK + (H - TK) / 2, zb + bd / 2);
  k.add(G.box(W, 0.02, bd), tub, 0, H - 0.01, zb + bd / 2);
  k.add(G.box(W, 0.02, bd), tub, 0, TK + 0.01, zb + bd / 2);
  k.add(G.box(W, H - TK, 0.02), tub, 0, TK + (H - TK) / 2, zb + 0.01);
  k.add(G.box(W - 0.02, TK - 0.01, 0.018), M.satinBlack(), 0, (TK - 0.01) / 2, zf - 0.05);
  const rm = dmg ? OLD.rust() : MAT.plastic(0x9aa3a8, { gloss: 0.5 });
  rack(k, rm, -W / 2 + 0.05, W / 2 - 0.05, zb + 0.05, zf - 0.04, TK + 0.08, 0.14);
  rack(k, rm, -W / 2 + 0.05, W / 2 - 0.05, zb + 0.05, zf - 0.04, TK + 0.44, 0.1);
  k.add(G.cyl(0.012, 0.012, W - 0.12, 8), tub, 0, TK + 0.4, zb + bd / 2, 0, 0, HP); // spray arm
  if (!dmg) {
    for (let i = 0; i < 9; i++) k.add(G.cyl(0.12, 0.1, 0.012, 28), MAT.porcelain(0xf8f7f3), -W / 2 + 0.1 + i * 0.045, TK + 0.21, zb + bd / 2 - 0.05, 0, 0, HP);
    for (let i = 0; i < 6; i++) glassware(k, -W / 2 + 0.1 + (i % 3) * 0.13, TK + 0.62, zb + 0.15 + Math.floor(i / 3) * 0.18, 'tumbler');
  } else {
    for (let i = 0; i < 3; i++) k.add(G.cyl(0.12, 0.1, 0.012, 28), OLD.ceramic(), -0.1 + i * 0.05, TK + 0.21, zb + 0.25, 0.3, 0, HP + 0.3);
    stain(k, W, 0.4, 0, TK + 0.3, zb + 0.022);
  }
  // door (bottom hinged)
  let dmat, handle = null;
  if (dmg) { dmat = OLD.enamel(); handle = OLD.chrome(); }
  else if (kind === 'classic') { dmat = M.steel(); handle = M.chrome(); }
  else if (kind === 'modern') dmat = MAT.paint(new THREE.Color(pickV(RUN_V.modern, vid).swatch).getHex(), { gloss: 0.75 });
  else { const st = cabStyle('premium', vid); dmat = st.door; handle = M.brass(); }
  const dH = H - TK;
  const pv = pivot(g, 0, TK, zf, 1.45, 'x');
  const dk = new Kit();
  dk.add(G.rbox(W, dH, 0.02, 0.003), dmat, 0, dH / 2, 0.01);
  dk.add(G.box(W - 0.04, dH - 0.04, 0.02), tub, 0, dH / 2, -0.012);
  dk.add(G.box(W - 0.02, 0.012, 0.012), M.rubber(), 0, dH - 0.01, -0.004);
  if (kind === 'classic' || dmg) {
    dk.add(G.box(W, 0.075, 0.022), dmat, 0, dH - 0.0375, 0.011);
    dk.add(G.box(W - 0.1, 0.05, 0.002), M.black(), 0, dH - 0.0375, 0.0225);
    for (let i = 0; i < 5; i++) dk.add(G.cyl(0.006, 0.006, 0.004, 12), dmg ? OLD.chrome() : M.chrome(), -0.2 + i * 0.05, dH - 0.0375, 0.024, HP, 0, 0);
    barPull(dk, handle, 0, dH - 0.11, 0.022, W - 0.12, false, 0.009, 0.04);
  } else if (kind === 'premium') {
    barPull(dk, handle, 0, dH - 0.06, 0.02, W - 0.2, false, 0.0065, 0.032);
  } else {
    dk.add(G.box(W, 0.03, 0.004), M.alu(), 0, dH + 0.019, -0.006); // gola channel
  }
  dk.into(pv);
  let display = null;
  if (!dmg) {
    display = mesh(g, G.plane(0.14, 0.018), MAT.emissive(kind === 'premium' ? 0xffb560 : 0x8fd8ff, 1.2), kind === 'classic' ? 0.15 : 0, kind === 'classic' ? TK + dH - 0.0375 : H + 0.0005, kind === 'classic' ? zf + 0.0235 : zf - 0.01, kind === 'classic' ? 0 : -HP, 0, 0, false);
    display.castShadow = false;
    if (kind === 'classic') { pv.add(display); display.position.set(0.15, dH - 0.0375, 0.0235); }
  }
  if (dmg) {
    pv.rotation.x = 0.06;
    stain(k, W, dH, 0, TK + dH / 2, zf + 0.024);
  }
  k.into(g);
  g.userData.parts = dmg ? {} : { door: pv, doors: [pv], display };
  g.userData.anchors = { use: use(D / 2 + 0.5) };
  g.userData.footprint = [S.w, D];
  return g;
}

// ================================================================== REFRIGERATOR
// Builds the insulated body with an open front and a lit, stocked interior.
function fridgeBody(k, ext, x0, x1, y0, y1, zb, zf, { liner = M.liner(), wall = 0.045 } = {}) {
  const w = x1 - x0, h = y1 - y0, d = zf - zb, cx = (x0 + x1) / 2, cz = (zb + zf) / 2;
  k.add(G.box(wall, h, d), ext, x0 + wall / 2, y0 + h / 2, cz);
  k.add(G.box(wall, h, d), ext, x1 - wall / 2, y0 + h / 2, cz);
  k.add(G.box(w, wall, d), ext, cx, y1 - wall / 2, cz);
  k.add(G.box(w, wall, d), ext, cx, y0 + wall / 2, cz);
  k.add(G.box(w, h, wall), ext, cx, y0 + h / 2, zb + wall / 2);
  // inner liner
  k.add(G.box(w - 2 * wall, h - 2 * wall, 0.004), liner, cx, y0 + h / 2, zb + wall + 0.002);
  k.add(G.box(0.004, h - 2 * wall, d - wall), liner, x0 + wall + 0.002, y0 + h / 2, cz + wall / 2);
  k.add(G.box(0.004, h - 2 * wall, d - wall), liner, x1 - wall - 0.002, y0 + h / 2, cz + wall / 2);
  k.add(G.box(w - 2 * wall, 0.004, d - wall), liner, cx, y1 - wall - 0.002, cz + wall / 2);
  k.add(G.box(w - 2 * wall, 0.004, d - wall), liner, cx, y0 + wall + 0.002, cz + wall / 2);
  return { ix0: x0 + wall + 0.004, ix1: x1 - wall - 0.004, iy0: y0 + wall + 0.004, iy1: y1 - wall - 0.004, iz0: zb + wall + 0.004, iz1: zf - 0.01 };
}

function stockFridge(k, R, inn, shelves, { crisper = true } = {}) {
  const sx0 = inn.ix0, sx1 = inn.ix1, z0 = inn.iz0, z1 = inn.iz1 - 0.12;
  let base = inn.iy0;
  if (crisper) {
    const ch = 0.2, cw = (sx1 - sx0 - 0.02) / 2;
    for (let i = 0; i < 2; i++) {
      const cx0 = sx0 + 0.005 + i * (cw + 0.01);
      basin(k, M.shelfGlass(), cx0, cx0 + cw, z0 + 0.01, z1, base + ch, ch, 0.006, 0.01);
      for (let j = 0; j < 4; j++) k.add(G.sph(0.04, 12, 10), i ? FOOD.orange() : FOOD.leaf(), cx0 + 0.06 + j * (cw - 0.1) / 3, base + 0.05, (z0 + z1) / 2 + (j % 2) * 0.06);
    }
    base += ch + 0.012;
    k.add(G.box(sx1 - sx0, 0.008, z1 - z0 + 0.04), M.shelfGlass(), (sx0 + sx1) / 2, base - 0.004, (z0 + z1) / 2 + 0.02);
  }
  const ys = [base, ...shelves];
  ys.forEach((y, i) => {
    if (i > 0) {
      k.add(G.box(sx1 - sx0, 0.008, z1 - z0 + 0.04), M.shelfGlass(), (sx0 + sx1) / 2, y - 0.004, (z0 + z1) / 2 + 0.02);
      k.add(G.box(sx1 - sx0, 0.014, 0.012), MAT.metal('aluminium'), (sx0 + sx1) / 2, y - 0.003, z1 + 0.04);
    }
    const next = ys[i + 1] ?? inn.iy1;
    if (next - y > 0.12) groceries(k, R, sx0, sx1, y, z0 + 0.02, z1);
  });
}

// Door with inner liner + bins + bottles; x from 0 (hinge) towards +dir.
function fridgeDoor(pv, ext, dw, dh, dt, dir, R, { handle = null, bins = 3, handleKind = 'tube', frameMat = null } = {}) {
  const dk = new Kit();
  const cx = (dir * dw) / 2;
  dk.add(G.rbox(dw, dh, dt, 0.012), ext, cx, dh / 2, dt / 2);
  if (frameMat) {
    for (const s of [-1, 1]) dk.add(G.box(0.006, dh, dt * 0.9), frameMat, cx + s * (dw / 2 - 0.003), dh / 2, dt / 2);
  }
  dk.add(G.box(dw - 0.02, dh - 0.02, 0.008), M.rubber(), cx, dh / 2, -0.004);
  dk.add(G.box(dw - 0.07, dh - 0.07, 0.025), M.liner(), cx, dh / 2, -0.012);
  for (let i = 0; i < bins; i++) {
    const y = dh * (0.12 + i * (0.8 / bins));
    const bw = dw - 0.11;
    dk.add(G.box(bw, 0.07, 0.006), M.shelfGlass(), cx, y + 0.035, -0.11);
    dk.add(G.box(bw, 0.006, 0.08), M.shelfGlass(), cx, y, -0.068);
    for (let x = -bw / 2 + 0.05; x < bw / 2 - 0.03; x += 0.09) {
      const t = R();
      if (t < 0.45) bottle(dk, cx + x, y + 0.003, -0.07, 0.75, t < 0.2 ? FOOD.bottleG() : FOOD.bottleB());
      else if (t < 0.75) { dk.add(G.cyl(0.03, 0.03, 0.12, 14), FOOD.carton([0xc2392f, 0xe8c25c, 0xf3f1ea][Math.floor(R() * 3)]), cx + x, y + 0.063, -0.07); dk.add(G.cyl(0.018, 0.022, 0.03, 12), FOOD.cap(0xf2f2ee), cx + x, y + 0.138, -0.07); }
      else { dk.add(G.cyl(0.032, 0.032, 0.09, 14), M.glass(), cx + x, y + 0.048, -0.07); dk.add(G.cyl(0.028, 0.028, 0.07, 14), FOOD.jam(), cx + x, y + 0.04, -0.07); }
    }
  }
  const hx = dir * (dw - 0.05);
  if (handle) {
    if (handleKind === 'tube') barPull(dk, handle, hx, dh * 0.52, dt, Math.min(0.9, dh * 0.62), true, 0.012, 0.055);
    else if (handleKind === 'edge') dk.add(G.box(0.022, dh * 0.55, 0.014), handle, dir * (dw - 0.011), dh * 0.55, dt + 0.007);
    else barPull(dk, handle, hx, dh * 0.5, dt, Math.min(1.1, dh * 0.5), true, 0.008, 0.04);
  }
  dk.into(pv);
}

const FRIDGE_V0 = [
  { id: 'steel', name: 'Stainless steel', swatch: '#c8c9cb' },
  { id: 'black', name: 'Black stainless', swatch: '#3a3b3d' },
  { id: 'cream', name: 'Heritage cream', swatch: '#efe6cc' },
];
const FRIDGE_V1 = [
  { id: 'black', name: 'Black glass', swatch: '#0c0d0e' },
  { id: 'white', name: 'White glass', swatch: '#f2f3f1' },
  { id: 'mirror', name: 'Mirror steel', swatch: '#d6d8da' },
];

function buildFridge(slot, kind, vid, dmg) {
  const S = dims(slot, 1.0, 0.7, 2.4);
  const W = S.w - 0.01, D = S.d, zb = -D / 2;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(77 + (kind === 'modern' ? 3 : 0));
  const dt = 0.065, zf = D / 2 - dt - 0.003;
  const parts = { doors: [] };
  const light = MAT.emissive(0xeef6ff, 1.6);
  const lightStrip = (inn) => k.add(G.box(inn.ix1 - inn.ix0 - 0.1, 0.01, 0.03), light, (inn.ix0 + inn.ix1) / 2, inn.iy1 - 0.006, inn.iz1 - 0.14);

  if (dmg) {
    // 1980s top-freezer fridge, yellowed and rusting
    const FH = Math.min(S.h, 1.72), w = Math.min(W, 0.78), ext = OLD.enamel();
    const inn = fridgeBody(k, ext, -w / 2, w / 2, 0.06, FH - 0.45, zb, zf, { liner: MAT.dirty(M.liner(), 0.8) });
    fridgeBody(k, ext, -w / 2, w / 2, FH - 0.46, FH, zb, zf, { liner: MAT.dirty(M.liner(), 0.9) });
    k.add(G.box(w - 0.04, 0.06, 0.03), OLD.rust(), 0, 0.03, zf - 0.03);
    for (let i = 0; i < 2; i++) k.add(G.box(inn.ix1 - inn.ix0, 0.006, inn.iz1 - inn.iz0 - 0.1), MAT.dirty(M.shelfGlass(), 0.8), 0, 0.5 + i * 0.4, (inn.iz0 + inn.iz1) / 2);
    k.add(G.cyl(0.05, 0.05, 0.12, 12), MAT.dirty(FOOD.carton(0xd8cfb0), 0.9), -0.15, 0.55, -0.05);
    const top = pivot(g, -w / 2, FH - 0.455, zf, 0);
    fridgeDoor(top, ext, w - 0.004, 0.45, dt, 1, R, { handle: OLD.chrome(), bins: 1 });
    const bot = pivot(g, -w / 2, 0.065, zf, 0);
    fridgeDoor(bot, ext, w - 0.004, FH - 0.53, dt, 1, R, { handle: OLD.rust(), bins: 2 });
    bot.rotation.y = -0.22;
    // fridge magnets & taped notes, rust blooms, grime
    for (let i = 0; i < 5; i++) k.add(G.plane(0.08 + R() * 0.05, 0.1 + R() * 0.04), MAT.dirty(MAT.paint([0xf2e9c8, 0xe7d7a0, 0xd7e2ea][i % 3]), 0.5), -0.25 + R() * 0.4, FH - 0.3 + R() * 0.1, zf + dt + 0.002, 0, 0, (R() - 0.5) * 0.4);
    stain(k, w, 0.4, 0, FH - 0.22, zf + dt + 0.004);
    for (let i = 0; i < 4; i++) k.add(G.circle(0.03 + R() * 0.04, 12), OLD.rust(), -w / 2 + R() * w, 0.12 + R() * 0.25, zb - 0.001, 0, PI, 0);
    stain(k, w + 0.02, 0.6, 0, 0.3, D / 2 + 0.002);
    cobweb(g, -w / 2, FH, zb + 0.02, 0.35, 0, 0.4, 0);
    k.into(g);
    g.userData.footprint = [w, D];
    return g;
  }

  if (kind === 'classic') {
    const v = pickV(FRIDGE_V0, vid).id;
    const ext = v === 'black' ? M.gunmetal() : v === 'cream' ? MAT.plastic(0xefe6cc, { gloss: 0.85 }) : M.steel();
    const FH = Math.min(S.h, 1.84), split = 0.68;
    const inn = fridgeBody(k, ext, -W / 2, W / 2, split, FH, zb, zf);
    fridgeBody(k, ext, -W / 2, W / 2, 0.06, split, zb, zf, { liner: MAT.plastic(0xdfe7ea, { gloss: 0.3 }) });
    stockFridge(k, R, inn, [inn.iy0 + 0.46, inn.iy0 + 0.74, inn.iy0 + 0.98]);
    lightStrip(inn);
    k.add(G.box(W - 0.02, 0.06, 0.02), M.satinBlack(), 0, 0.03, zf - 0.02);
    for (let i = 0; i < 12; i++) k.add(G.box(0.03, 0.03, 0.004), M.shadow(), -W / 2 + 0.08 + i * ((W - 0.16) / 11), 0.03, zf - 0.009);
    const dw = W / 2 - 0.003, dh = FH - split - 0.006;
    const L = pivot(g, -W / 2 + 0.001, split + 0.003, zf, -1.9);
    fridgeDoor(L, ext, dw, dh, dt, 1, R, { handle: M.chrome() });
    const Rr = pivot(g, W / 2 - 0.001, split + 0.003, zf, 1.9);
    fridgeDoor(Rr, ext, dw, dh, dt, -1, R, { handle: M.chrome() });
    parts.doors.push(L, Rr);
    // freezer drawer
    const drawer = new THREE.Group();
    drawer.position.set(0, 0.065, zf);
    drawer.userData.openOffset = 0.42;
    const fk = new Kit();
    fk.add(G.rbox(W - 0.004, split - 0.07, dt, 0.012), ext, 0, (split - 0.07) / 2, dt / 2);
    barPull(fk, M.chrome(), 0, split - 0.13, dt, W * 0.7, false, 0.012, 0.055);
    basin(fk, MAT.plastic(0xdfe7ea, { gloss: 0.3 }), -W / 2 + 0.07, W / 2 - 0.07, -0.5, -0.01, 0.4, 0.34, 0.008, 0.01);
    for (let i = 0; i < 5; i++) fk.add(G.box(0.16, 0.05, 0.12), FOOD.carton([0xf3f1ea, 0x6f9a32, 0xd9a24a, 0x2f63b8][i % 4]), -W / 2 + 0.17 + (i % 4) * 0.18, 0.1 + Math.floor(i / 4) * 0.06, -0.25 + (i % 2) * 0.1);
    fk.into(drawer);
    g.add(drawer);
    parts.drawer = drawer;
    k.add(G.box(0.12, 0.016, 0.004), M.chrome(), 0, FH - 0.04, D / 2 + 0.001);
  } else if (kind === 'modern') {
    const v = pickV(FRIDGE_V1, vid).id;
    const ext = v === 'white' ? MAT.plastic(0xf2f3f1, { gloss: 1 }) : v === 'mirror' ? MAT.metal('chrome') : M.black();
    const body = M.satinBlack();
    const FH = Math.min(S.h, 1.9), split = 0.86;
    const inn = fridgeBody(k, body, -W / 2, W / 2, split, FH, zb, zf);
    const fz = fridgeBody(k, body, -W / 2, W / 2, 0.05, split, zb, zf, { liner: MAT.plastic(0xdfe7ea, { gloss: 0.3 }) });
    stockFridge(k, R, inn, [inn.iy0 + 0.44, inn.iy0 + 0.7]);
    lightStrip(inn);
    for (const s of [-1, 1]) k.add(G.box(0.008, FH - split - 0.12, 0.012), light, s * (W / 2 - 0.055), (split + FH) / 2, zf - 0.08);
    // freezer drawers inside the lower doors
    for (let i = 0; i < 2; i++) basin(k, MAT.plastic(0xdfe7ea, { gloss: 0.3 }), fz.ix0 + 0.02, fz.ix1 - 0.02, fz.iz0 + 0.02, fz.iz1 - 0.1, fz.iy0 + 0.17 + i * 0.36, 0.16, 0.006, 0.008);
    k.add(G.box(W - 0.02, 0.05, 0.02), M.satinBlack(), 0, 0.025, zf - 0.02);
    const edge = MAT.metal('aluminium');
    const dw = W / 2 - 0.003;
    const mk = (x, y, h, dir, bins) => {
      const pv = pivot(g, x, y, zf, dir * -1.85);
      fridgeDoor(pv, ext, dw, h, dt, dir, R, { handle: edge, handleKind: 'edge', bins, frameMat: edge });
      parts.doors.push(pv);
      return pv;
    };
    const tl = mk(-W / 2 + 0.001, split + 0.003, FH - split - 0.006, 1, 3);
    mk(W / 2 - 0.001, split + 0.003, FH - split - 0.006, -1, 3);
    mk(-W / 2 + 0.001, 0.053, split - 0.059, 1, 1);
    mk(W / 2 - 0.001, 0.053, split - 0.059, -1, 1);
    // dispenser + display on the upper left door
    const dk = new Kit();
    dk.add(G.rbox(0.16, 0.26, 0.02, 0.01), M.satinBlack(), dw / 2, (FH - split) * 0.32, dt - 0.005);
    dk.add(G.box(0.05, 0.06, 0.012), M.alu(), dw / 2, (FH - split) * 0.38, dt + 0.002);
    dk.into(tl);
    const disp = mesh(tl, G.plane(0.1, 0.03), MAT.emissive(0x9fdcff, 1.3), dw / 2, (FH - split) * 0.55, dt + 0.0015, 0, 0, 0, false);
    disp.castShadow = false;
    parts.display = disp;
  } else {
    // integrated fresh column + glass wine column in a full-height surround
    const st = cabStyle('premium', vid);
    const FH = S.h - 0.005;
    const fw = W * 0.58, ww = W - fw;
    const xs = -W / 2 + fw;
    const inn = fridgeBody(k, st.carcass, -W / 2, xs, TK, FH, zb, zf);
    stockFridge(k, R, inn, [inn.iy0 + 0.5, inn.iy0 + 0.8, inn.iy0 + 1.1, inn.iy0 + 1.42, inn.iy0 + 1.75], { crisper: true });
    lightStrip(inn);
    for (const xx of [inn.ix0 + 0.01, inn.ix1 - 0.01]) k.add(G.box(0.008, inn.iy1 - inn.iy0 - 0.2, 0.012), light, xx, (inn.iy0 + inn.iy1) / 2, inn.iz1 - 0.15);
    const wine = fridgeBody(k, st.carcass, xs, W / 2, TK, FH, zb, zf, { liner: M.cavity() });
    const amber = MAT.emissive(0xffc27a, 1.4);
    for (const xx of [wine.ix0 + 0.01, wine.ix1 - 0.01]) k.add(G.box(0.008, wine.iy1 - wine.iy0 - 0.1, 0.012), amber, xx, (wine.iy0 + wine.iy1) / 2, wine.iz1 - 0.04);
    const rows = Math.floor((wine.iy1 - wine.iy0 - 0.05) / 0.115);
    for (let r = 0; r < rows; r++) {
      const y = wine.iy0 + 0.04 + r * 0.115;
      k.add(G.box(wine.ix1 - wine.ix0, 0.012, wine.iz1 - wine.iz0 - 0.02), MAT.wood('walnut'), (wine.ix0 + wine.ix1) / 2, y, (wine.iz0 + wine.iz1) / 2);
      k.add(G.box(wine.ix1 - wine.ix0, 0.02, 0.012), M.brass(), (wine.ix0 + wine.ix1) / 2, y + 0.01, wine.iz1 - 0.02);
      const n = Math.max(1, Math.floor((wine.ix1 - wine.ix0) / 0.085));
      for (let i = 0; i < n; i++) {
        const bx = wine.ix0 + (wine.ix1 - wine.ix0) * ((i + 0.5) / n);
        bottle(k, bx, y + 0.006, wine.iz0 + 0.04, 0.98, (r + i) % 3 ? FOOD.bottleG() : FOOD.bottleB(), (r + i) % 2 ? MAT.metal('gold') : MAT.plastic(0x7a1622, { gloss: 0.6 }), true);
      }
    }
    k.add(G.box(W, TK, 0.02), st.plinth, 0, TK / 2, zf - 0.04);
    const dh = FH - TK - 0.006;
    const fdoor = pivot(g, -W / 2 + 0.001, TK + 0.003, zf, -1.85);
    fridgeDoor(fdoor, st.door, fw - 0.004, dh, dt, 1, R, { handle: M.brass(), handleKind: 'bar', bins: 4 });
    parts.doors.push(fdoor);
    const wdoor = pivot(g, W / 2 - 0.001, TK + 0.003, zf, 1.85);
    const wk = new Kit();
    const wdw = ww - 0.004;
    for (const [w0, h0, x, y] of [[wdw, 0.05, -wdw / 2, dh - 0.025], [wdw, 0.05, -wdw / 2, 0.025], [0.04, dh, -wdw + 0.02, dh / 2], [0.04, dh, -0.02, dh / 2]]) wk.add(G.rbox(w0, h0, dt, 0.004), M.blackSteel(), x, y, dt / 2);
    wk.add(G.box(wdw - 0.06, dh - 0.08, 0.006), M.smoked(), -wdw / 2, dh / 2, dt * 0.7);
    barPull(wk, M.brass(), -wdw + 0.05, dh * 0.5, dt, Math.min(1.1, dh * 0.5), true, 0.008, 0.04);
    wk.into(wdoor);
    parts.doors.push(wdoor);
    parts.wineLight = amber;
  }
  k.into(g);
  parts.door = parts.doors[0];
  parts.light = light;
  g.userData.parts = parts;
  g.userData.anchors = { use: use(D / 2 + 0.6) };
  g.userData.footprint = [S.w, D];
  return g;
}

// ================================================================== COFFEE MACHINE
function buildCoffee(slot, kind, vid, dmg) {
  const S = dims(slot, 0.45, 0.42, 0.45), y0 = P(slot).baseY ?? 0.9;
  const W = S.w, D = S.d;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(9);
  let cup = [0, y0 + 0.04, 0.1];
  if (dmg) {
    const pl = OLD.enamel();
    k.add(G.rbox(0.24, 0.05, 0.26, 0.01), pl, 0, y0 + 0.025, 0.0);
    k.add(G.rbox(0.24, 0.34, 0.1, 0.02), pl, 0, y0 + 0.17, -0.09);
    k.add(G.rbox(0.24, 0.07, 0.26, 0.02), pl, 0, y0 + 0.37, 0.0);
    k.add(G.cyl(0.07, 0.07, 0.006, 24), OLD.rust(), 0, y0 + 0.053, 0.05);
    k.add(G.lathe([[0, 0], [0.07, 0], [0.075, 0.05], [0.065, 0.13], [0.05, 0.15], [0.055, 0.16], [0, 0.16]], 24), MAT.dirty(M.glass(), 0.9), 0, y0 + 0.056, 0.05);
    k.add(G.cyl(0.066, 0.07, 0.035, 24), MAT.plastic(0x2a1a10, { gloss: 0.8 }), 0, y0 + 0.075, 0.05);
    k.add(G.tor(0.05, 0.008, 8, 16, PI), pl, 0.08, y0 + 0.13, 0.05, 0, 0, -HP);
    stain(k, 0.24, 0.3, 0, y0 + 0.2, -0.038);
    cobweb(g, -0.12, y0 + 0.4, -0.14, 0.2, 0, 0.5, 0);
    k.into(g);
    return g;
  }
  if (kind === 'classic') {
    const fm = pickV(COFFEE_V0, vid).id === 'brass' ? M.brass() : M.chrome();
    const bw = Math.min(W - 0.04, 0.38), bd = Math.min(D - 0.04, 0.36), bh = 0.38;
    k.add(G.rbox(bw, bh, bd, 0.012), M.chrome(), 0, y0 + 0.02 + bh / 2, -0.01);
    k.add(G.rbox(bw * 0.8, bh * 0.55, 0.006, 0.004), fm, 0, y0 + 0.02 + bh * 0.58, bd / 2 - 0.007);
    for (const s of [-1, 1]) for (const zz of [-1, 1]) k.add(G.cyl(0.012, 0.016, 0.02, 12), M.rubber(), s * (bw / 2 - 0.03), y0 + 0.01, -0.01 + zz * (bd / 2 - 0.03));
    // cup warmer gallery
    const gy = y0 + 0.02 + bh + 0.05;
    k.add(G.tube([[-bw / 2 + 0.02, gy, -bd / 2 + 0.01], [bw / 2 - 0.02, gy, -bd / 2 + 0.01], [bw / 2 - 0.02, gy, bd / 2 - 0.03], [-bw / 2 + 0.02, gy, bd / 2 - 0.03]], 0.004, 40, 6, true), fm, 0, 0, -0.01);
    for (const s of [-1, 1]) for (const zz of [-1, 1]) k.add(G.cyl(0.004, 0.004, 0.05, 6), fm, s * (bw / 2 - 0.02), gy - 0.025, -0.01 + zz * (bd / 2 - 0.02));
    for (let i = 0; i < 3; i++) k.add(G.lathe([[0, 0], [0.032, 0], [0.036, 0.06], [0.034, 0.06], [0.03, 0.004], [0, 0.004]], 18), MAT.porcelain(0xf8f6f1), -0.08 + i * 0.08, y0 + 0.02 + bh + 0.065, -0.02, PI, 0, 0);
    // group head + portafilter with wooden handle
    const gz = bd / 2 - 0.01;
    k.add(G.cyl(0.042, 0.048, 0.05, 24), M.chrome(), 0, y0 + 0.24, gz + 0.02);
    k.add(G.cyl(0.035, 0.03, 0.03, 24), M.chrome(), 0, y0 + 0.2, gz + 0.02);
    k.add(G.cyl(0.01, 0.012, 0.13, 12), M.chrome(), 0, y0 + 0.2, gz + 0.1, HP - 0.15, 0, 0);
    k.add(G.cyl(0.016, 0.013, 0.1, 14), MAT.wood('walnut'), 0, y0 + 0.207, gz + 0.19, HP - 0.15, 0, 0);
    // pressure gauge
    k.add(G.cyl(0.032, 0.032, 0.02, 28), fm, -0.11, y0 + 0.33, bd / 2 - 0.005, HP, 0, 0);
    k.add(G.circle(0.027, 28), MAT.porcelain(0xfbfaf5), -0.11, y0 + 0.33, bd / 2 + 0.0055);
    k.add(G.box(0.002, 0.022, 0.002), MAT.plastic(0xb3271f), -0.11 + 0.005, y0 + 0.335, bd / 2 + 0.007, 0, 0, -0.6);
    // steam wand & knobs
    k.add(G.tube([[0.12, y0 + 0.3, gz], [0.13, y0 + 0.28, gz + 0.04], [0.14, y0 + 0.18, gz + 0.05], [0.14, y0 + 0.12, gz + 0.05]], 0.005, 20, 8), M.chrome());
    for (const s of [-1, 1]) k.add(G.lathe([[0, 0], [0.014, 0], [0.018, 0.02], [0.01, 0.03], [0, 0.032]], 14), MAT.wood('walnut'), s * 0.13, y0 + 0.36, bd / 2 - 0.02, HP, 0, 0);
    // drip tray
    k.add(G.rbox(bw - 0.04, 0.02, 0.12, 0.004), M.steel(), 0, y0 + 0.04, bd / 2 - 0.02);
    for (let i = 0; i < 10; i++) k.add(G.box(0.006, 0.002, 0.1), M.shadow(), -0.12 + i * 0.027, y0 + 0.0505, bd / 2 - 0.02);
    cup = [0, y0 + 0.051, gz + 0.02];
  } else if (kind === 'modern') {
    const body = pickV(COFFEE_V1, vid).id === 'white' ? MAT.plastic(0xf1f1ee, { gloss: 0.9 }) : M.black();
    const bw = Math.min(W - 0.06, 0.3), bd = Math.min(D - 0.02, 0.4), bh = 0.4;
    k.add(G.rbox(bw, bh, bd, 0.035, 3), body, 0, y0 + bh / 2, -0.01);
    k.add(G.rbox(bw - 0.03, bh * 0.55, 0.01, 0.01), M.steel(), 0, y0 + bh * 0.42, bd / 2 - 0.012);
    // recessed brew bay
    k.add(G.box(bw * 0.55, bh * 0.38, 0.06), M.satinBlack(), 0, y0 + bh * 0.24, bd / 2 - 0.035);
    k.add(G.rbox(0.09, 0.04, 0.07, 0.01), M.steel(), 0, y0 + bh * 0.42, bd / 2 - 0.02);
    for (const s of [-1, 1]) k.add(G.cyl(0.006, 0.005, 0.015, 10), M.chrome(), s * 0.015, y0 + bh * 0.39, bd / 2 - 0.0);
    k.add(G.rbox(bw * 0.6, 0.018, 0.1, 0.004), M.steel(), 0, y0 + 0.012, bd / 2 - 0.03);
    // bean hopper dome
    k.add(G.sph(0.07, 20, 10), M.smoked(), 0.05, y0 + bh - 0.01, -0.08, 0, 0, 0, 1, 0.4, 1);
    const scr = mesh(g, G.plane(0.1, 0.065), MAT.emissive(0x9fd8ff, 1.1), 0, y0 + bh * 0.82, bd / 2 - 0.009, 0, 0, 0, false);
    scr.castShadow = false;
    g.userData.screen = scr;
    cup = [0, y0 + 0.022, bd / 2 - 0.03];
  } else {
    const wood = MAT.wood(pickV(COFFEE_V2, vid).id === 'oak' ? 'oak' : 'walnut');
    const mx = -W / 2 + 0.16, bw = 0.28, bd = Math.min(D - 0.04, 0.36), bh = 0.38;
    k.add(G.rbox(bw, bh, bd, 0.008), M.chrome(), mx, y0 + 0.03 + bh / 2, -0.01);
    for (const s of [-1, 1]) k.add(G.rbox(0.012, bh * 0.75, bd * 0.8, 0.004), wood, mx + s * (bw / 2 + 0.006), y0 + 0.03 + bh * 0.5, -0.01);
    k.add(G.box(bw, 0.01, bd), M.brass(), mx, y0 + 0.03 + bh + 0.005, -0.01);
    for (const s of [-1, 1]) {
      k.add(G.cyl(0.03, 0.03, 0.018, 28), M.brass(), mx + s * 0.065, y0 + 0.34, bd / 2 - 0.005, HP, 0, 0);
      k.add(G.circle(0.025, 28), MAT.porcelain(0x161616), mx + s * 0.065, y0 + 0.34, bd / 2 + 0.0045);
      k.add(G.box(0.002, 0.02, 0.002), M.brass(), mx + s * 0.065, y0 + 0.345, bd / 2 + 0.006, 0, 0, s * 0.7);
    }
    const gz = bd / 2 - 0.01;
    k.add(G.cyl(0.042, 0.048, 0.05, 24), M.chrome(), mx, y0 + 0.24, gz + 0.02);
    k.add(G.cyl(0.035, 0.03, 0.03, 24), M.chrome(), mx, y0 + 0.2, gz + 0.02);
    k.add(G.cyl(0.016, 0.013, 0.11, 14), wood, mx, y0 + 0.205, gz + 0.13, HP - 0.15, 0, 0);
    k.add(G.cyl(0.017, 0.015, 0.05, 12), wood, mx + 0.11, y0 + 0.38, gz - 0.01);
    k.add(G.tube([[mx + 0.11, y0 + 0.3, gz], [mx + 0.12, y0 + 0.27, gz + 0.04], [mx + 0.12, y0 + 0.13, gz + 0.05]], 0.005, 20, 8), M.chrome());
    k.add(G.rbox(bw + 0.03, 0.03, bd + 0.03, 0.006), M.blackSteel(), mx, y0 + 0.015, -0.01);
    k.add(G.rbox(bw - 0.04, 0.012, 0.12, 0.004), M.steel(), mx, y0 + 0.036, gz - 0.03);
    // conical burr grinder
    const gx = W / 2 - 0.08;
    k.add(G.rbox(0.13, 0.22, 0.16, 0.02), M.chrome(), gx, y0 + 0.11, -0.02);
    k.add(G.cyl(0.04, 0.045, 0.06, 24), wood, gx, y0 + 0.25, -0.02);
    k.add(G.lathe([[0.03, 0], [0.05, 0.04], [0.065, 0.14], [0.062, 0.14], [0.047, 0.04], [0.027, 0.004]], 24), M.glass(), gx, y0 + 0.28, -0.02);
    k.add(G.cyl(0.045, 0.028, 0.08, 20), MAT.plastic(0x3b2416, { gloss: 0.4 }), gx, y0 + 0.33, -0.02);
    k.add(G.cyl(0.067, 0.067, 0.012, 24), wood, gx, y0 + 0.425, -0.02);
    k.add(G.cyl(0.02, 0.02, 0.02, 16), M.brass(), gx, y0 + 0.16, 0.065, HP, 0, 0);
    cup = [mx, y0 + 0.043, gz - 0.02];
  }
  k.into(g);
  const cupA = anchor(g, 'cup', cup[0], cup[1], cup[2]);
  g.userData.parts = { cup: cupA, screen: g.userData.screen || null };
  g.userData.anchors = { use: use(D / 2 + 0.55, cup[0]), cup: { x: cup[0], y: cup[1], z: cup[2], yaw: 0 } };
  return g;
}
const COFFEE_V0 = [
  { id: 'chrome', name: 'Polished chrome', swatch: '#e8e8e8' },
  { id: 'brass', name: 'Brass fascia', swatch: '#d2a85c' },
];
const COFFEE_V1 = [
  { id: 'black', name: 'Piano black', swatch: '#0c0d0e' },
  { id: 'white', name: 'Gloss white', swatch: '#f1f1ee' },
];
const COFFEE_V2 = [
  { id: 'walnut', name: 'Walnut accents', swatch: '#6b4a32' },
  { id: 'oak', name: 'Oak accents', swatch: '#b48a5a' },
];

// ================================================================== PANTRY / TALL CABINET
function buildTall(slot, st, { glass = false, coat = false } = {}) {
  const S = dims(slot, 1.2, 0.65, 2.4);
  const W = S.w, D = S.d, H = Math.min(S.h, (P(slot).ceilingY ?? 3.6) - 0.05), zb = -D / 2, zf = D / 2 - 0.02;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(Math.round(W * 100) + (coat ? 5 : 0));
  const top = st.crown ? H - 0.08 : H;
  const t = 0.019;
  const ledMat = st.led && !st.dmg && !coat ? MAT.emissive(0xfff0d8, 2) : null;
  // carcass
  for (const s of [-1, 1]) k.add(G.rbox(t, top, D - 0.02, 0.003), st.door, s * (W / 2 - t / 2), top / 2, zb + (D - 0.02) / 2);
  k.add(G.box(W - 2 * t, t, D - 0.02), st.carcass, 0, top - t / 2, zb + (D - 0.02) / 2);
  k.add(G.box(W - 2 * t, t, D - 0.02), st.carcass, 0, TK + t / 2, zb + (D - 0.02) / 2);
  k.add(G.box(W - 2 * t, top - TK, 0.012), st.interior || st.carcass, 0, TK + (top - TK) / 2, zb + 0.006);
  k.add(G.box(W - 0.01, TK, 0.018), st.plinth, 0, TK / 2, zf - 0.06);
  const inner = st.interior || st.carcass;
  const ix0 = -W / 2 + t, ix1 = W / 2 - t;
  if (coat) {
    // hanging rail with coats + hat shelf + shoe rack
    const hy = top - 0.32;
    k.add(G.box(ix1 - ix0, t, D - 0.04), inner, 0, hy + 0.06, zb + (D - 0.04) / 2);
    k.add(G.cyl(0.012, 0.012, ix1 - ix0, 14), st.hm, 0, hy, zb + D / 2 - 0.02, 0, 0, HP);
    const cols = [0x3b3f46, 0x7a6450, 0x2f3c4f, 0xb7a58c, 0x4a3b30];
    for (let i = 0; i < Math.floor((ix1 - ix0) / 0.2); i++) {
      const x = ix0 + 0.12 + i * 0.2;
      k.add(G.tor(0.025, 0.003, 6, 12, PI), st.hm, x, hy + 0.02, zb + D / 2 - 0.02, 0, HP, 0);
      k.add(G.rbox(0.42, 0.03, 0.05, 0.012), MAT.wood('walnut'), x, hy - 0.04, zb + D / 2 - 0.02, 0, HP, 0);
      k.add(G.rbox(0.09 + R() * 0.03, 0.9 + R() * 0.25, 0.4, 0.04), MAT.fabric(cols[i % cols.length], { weave: 'wool' }), x, hy - 0.5 - R() * 0.1, zb + D / 2 - 0.02, 0, 0, (R() - 0.5) * 0.05);
    }
    for (let i = 0; i < 2; i++) {
      const y = TK + 0.18 + i * 0.25;
      k.add(G.box(ix1 - ix0, 0.014, D - 0.08), inner, 0, y, zb + (D - 0.06) / 2, 0.18, 0, 0);
      for (let x = ix0 + 0.1; x < ix1 - 0.1; x += 0.24) {
        const sc = [0x2b211c, 0x6b4a32, 0xe8e3d8, 0x1d1e20][Math.floor(R() * 4)];
        for (const s of [-1, 1]) k.add(G.rbox(0.085, 0.07, 0.26, 0.03), MAT.leather(sc), x + s * 0.05, y + 0.045, zb + D / 2 - 0.05, 0.18, 0, 0);
      }
    }
  } else {
    const shelfYs = [];
    for (let y = TK + 0.35; y < top - 0.2; y += 0.34) shelfYs.push(y);
    shelfYs.forEach((y, i) => {
      k.add(G.box(ix1 - ix0, 0.022, D - 0.08), glass ? M.shelfGlass() : inner, 0, y, zb + (D - 0.06) / 2);
      if (!st.dmg) dryGoods(k, R, ix0, ix1, y + 0.011, zb + 0.22, 0.28);
      else if (i % 2 === 0) for (let j = 0; j < 3; j++) k.add(G.cyl(0.045, 0.045, 0.1, 12), MAT.dirty(M.glass(), 0.9), ix0 + 0.15 + j * 0.3, y + 0.06, zb + 0.2, j === 1 ? HP : 0, 0, j === 1 ? 0.3 : 0);
    });
    if (ledMat) for (const y of [top - 0.02, ...shelfYs]) k.add(G.box(ix1 - ix0 - 0.04, 0.006, 0.012), ledMat, 0, y - 0.015, zf - 0.08);
  }
  if (st.crown) {
    k.add(G.box(W + 0.03, 0.05, 0.03), st.door, 0, top + 0.025, zf + 0.015);
    k.add(G.box(W + 0.07, 0.03, D + 0.03), st.door, 0, top + 0.065, zb + (D + 0.03) / 2);
    k.add(G.cyl(0.018, 0.018, W + 0.05, 10, false, 0, PI), st.door, 0, top + 0.05, zf + 0.03, 0, 0, HP);
  }
  // doors
  const doors = [];
  const dw = (W - 0.006) / 2, dh = top - TK - 0.006;
  for (const side of [-1, 1]) {
    const hinge = side < 0 ? 'L' : 'R';
    const pv = pivot(g, side * (W / 2 - 0.002), TK + 0.003, zf, side < 0 ? -1.7 : 1.7);
    const dk = new Kit();
    const x0 = side < 0 ? 0 : -dw, x1 = side < 0 ? dw : 0;
    front(dk, { ...st, glassMat: glass ? M.reeded() : st.glassMat }, x0, 0, x1, dh, 0, { hinge, glass, barLen: Math.min(0.9, dh * 0.4) });
    if (st.handle === 'none' && st.gola) dk.add(G.box(0.02, dh, 0.004), M.alu(), side < 0 ? dw - 0.01 : -dw + 0.01, dh / 2, -0.002);
    if (!coat && st.kind === 'classic' && !st.dmg) {
      // spice racks on the door backs
      for (let i = 0; i < 4; i++) {
        const y = dh * (0.25 + i * 0.17);
        dk.add(G.box(dw - 0.12, 0.012, 0.08), st.interior || st.carcass, (x0 + x1) / 2, y, -0.05);
        dk.add(G.box(dw - 0.12, 0.03, 0.006), st.interior || st.carcass, (x0 + x1) / 2, y + 0.02, -0.088);
        for (let x = x0 + 0.1; x < x1 - 0.08; x += 0.055) {
          dk.add(G.cyl(0.02, 0.02, 0.08, 12), M.glass(), x, y + 0.046, -0.05);
          dk.add(G.cyl(0.018, 0.018, 0.06, 12), FOOD.carton([0xb3271f, 0xd9a24a, 0x6f9a32, 0x6b3a1d][Math.floor(R() * 4)]), x, y + 0.036, -0.05);
          dk.add(G.cyl(0.021, 0.021, 0.012, 12), MAT.metal('chrome'), x, y + 0.092, -0.05);
        }
      }
    }
    dk.into(pv);
    if (st.dmg && side > 0) { pv.rotation.set(0.04, 0.5, 0.08); pv.position.y -= 0.03; }
    else doors.push(pv);
  }
  if (st.dmg) {
    stain(k, W * 0.8, 1.0, 0, 1.2, zf + 0.022);
    cobweb(g, -W / 2, top, zf, 0.4, 0, 0, 0);
    cobweb(g, W / 2 - 0.02, top - 0.02, zb + 0.02, 0.3, 0, -HP, 0);
  }
  k.into(g);
  g.userData.parts = st.dmg ? {} : { door: doors[0], doors };
  g.userData.anchors = { use: use(D / 2 + 0.5) };
  g.userData.footprint = [W, D];
  if (ledMat) g.userData.fixtures = [{ position: new THREE.Vector3(0, top * 0.6, zf + 0.2), color: 0xfff0d8, intensity: 0.6, distance: 2.2, mats: [ledMat], kind: 'point' }];
  return g;
}

// ================================================================== ISLAND
// Cabinetry faces +Z (the cook's side); the worktop overhangs on -Z for stools.
function buildIsland(slot, kind, vid, dmg) {
  const S = dims(slot, 3.2, 1.1, 0.9);
  const W = S.w, D = S.d, cd = Math.min(0.65, D - 0.3), oh = D - cd;
  const st = cabStyle(kind, vid, dmg);
  const g = new THREE.Group();
  const run = buildRun({ size: { w: W - 0.04, d: cd, h: 0.9 }, params: { window: { x0: -W, x1: W, y0: 0.9 }, endL: true } }, st);
  run.position.z = D / 2 - cd / 2;
  g.add(run);
  const k = new Kit();
  const zBack = D / 2 - cd;
  k.add(G.rbox(W - 0.04, CT, 0.02, 0.003), st.door, 0, CT / 2, zBack + 0.01); // back panel
  if (kind === 'premium' && !dmg) for (let x = -W / 2 + 0.12; x < W / 2 - 0.08; x += 0.06) k.add(G.cyl(0.018, 0.018, CT - 0.04, 10), st.door, x, CT / 2, zBack - 0.012);
  if (kind === 'classic' || dmg) for (const s of [-1, 1]) k.add(G.lathe([[0.04, 0], [0.05, 0.08], [0.035, 0.3], [0.045, 0.5], [0.03, 0.76], [0.04, 0.86]]), st.door, s * (W / 2 - 0.06), 0, -D / 2 + 0.07);
  if (kind === 'modern' && !dmg) k.add(G.box(0.03, CT, oh), M.alu(), -W / 2 + 0.035, CT / 2, -D / 2 + oh / 2);
  k.into(g);
  const top = buildCountertop({ size: { w: W, d: D, h: 0.05 }, params: {} }, dmg ? 'classic' : kind, vid, dmg);
  g.add(top);
  if (!dmg) {
    const k2 = new Kit();
    k2.add(G.cyl(0.16, 0.12, 0.09, 28), MAT.ceramic(0xf3f0ea), W * 0.2, 0.945, 0.05);
    k2.add(G.sph(0.045, 12, 10), MAT.plastic(0xd9a24a, { gloss: 0.6 }), W * 0.2 - 0.04, 0.99, 0.04);
    k2.add(G.sph(0.045, 12, 10), MAT.plastic(0x6f9a32, { gloss: 0.6 }), W * 0.2 + 0.04, 0.99, 0.07);
    k2.add(G.rbox(0.42, 0.025, 0.28, 0.008), MAT.wood('walnut'), -W * 0.22, 0.912, 0.1);
    k2.into(g);
  }
  g.userData.parts = run.userData.parts;
  g.userData.anchors = { use: use(D / 2 + 0.45), seat: { x: 0, y: 0.68, z: -D / 2 - 0.25, yaw: PI } };
  g.userData.footprint = [W, D];
  return g;
}

// ================================================================== DINING TABLE
const TABLE_V = [
  { id: 'walnut', name: 'Walnut', swatch: '#6b4a32' },
  { id: 'oak', name: 'Natural oak', swatch: '#b48a5a' },
  { id: 'ebony', name: 'Ebonised', swatch: '#2b211c' },
];
const TABLE_V2 = [
  { id: 'calacatta', name: 'Calacatta Gold', swatch: '#f6f3ec' },
  { id: 'nero', name: 'Nero Marquina', swatch: '#1b1b1d' },
  { id: 'verde', name: 'Verde Alpi', swatch: '#1f3d33' },
];
function buildDiningTable(slot, kind, vid, dmg) {
  const S = dims(slot, 2.6, 1.1, 0.76);
  const W = S.w, D = S.d, H = 0.76;
  const g = new THREE.Group(), k = new Kit();
  if (kind === 'classic' || dmg) {
    const wood = dmg ? OLD.wood('walnut') : MAT.wood(pickV(TABLE_V, vid).id, { finish: 'gloss' });
    k.add(G.slab(-W / 2, -D / 2, W / 2, D / 2, 0.045, { r: 0.04, bevel: 0.012 }), wood, 0, H - 0.045, 0);
    k.add(G.box(W - 0.24, 0.1, D - 0.24), wood, 0, H - 0.095, 0); // apron
    const leg = G.lathe([[0.045, 0], [0.03, 0.02], [0.04, 0.12], [0.028, 0.3], [0.05, 0.45], [0.035, 0.58], [0.045, 0.66]]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const tilt = dmg && sx > 0 && sz > 0;
      k.add(leg, wood, sx * (W / 2 - 0.16), tilt ? -0.03 : 0, sz * (D / 2 - 0.16), 0, 0, tilt ? 0.08 : 0);
    }
    if (dmg) { stain(k, W * 0.5, D * 0.4, 0, H + 0.001, 0, -HP); cobweb(g, -W / 2 + 0.16, H - 0.15, -D / 2 + 0.16, 0.3, 0, 0, -HP); }
    else for (let i = -1; i <= 1; i++) k.add(G.lathe([[0.03, 0], [0.04, 0.02], [0.012, 0.06], [0.012, 0.22], [0.025, 0.24]]), M.brass(), i * W * 0.22, H, 0);
  } else if (kind === 'modern') {
    const wood = MAT.wood(pickV(TABLE_V, vid).id, { finish: 'matte' });
    k.add(G.slab(-W / 2, -D / 2, W / 2, D / 2, 0.06, { r: 0.01, bevel: 0.004 }), wood, 0, H - 0.06, 0);
    for (const sx of [-1, 1]) {
      const x = sx * (W / 2 - 0.3);
      k.add(G.box(0.05, 0.05, D - 0.12), M.blackSteel(), x, 0.025, 0);
      k.add(G.box(0.05, 0.05, D - 0.12), M.blackSteel(), x, H - 0.085, 0);
      for (const sz of [-1, 1]) k.add(G.box(0.05, H - 0.06, 0.05), M.blackSteel(), x, (H - 0.06) / 2, sz * (D / 2 - 0.085));
    }
    k.add(G.box(W - 0.65, 0.04, 0.04), M.blackSteel(), 0, H - 0.08, 0);
    k.add(G.rbox(0.9, 0.012, 0.3, 0.005), MAT.fabric(0x8a8073, { weave: 'linen' }), 0, H + 0.006, 0);
  } else {
    const stone = MAT.marble(pickV(TABLE_V2, vid).id);
    k.add(G.slab(-W / 2, -D / 2, W / 2, D / 2, 0.04, { r: D / 2 - 0.01, bevel: 0.008 }), stone, 0, H - 0.04, 0);
    const ped = G.lathe([[0.32, 0], [0.32, 0.02], [0.2, 0.06], [0.11, 0.25], [0.09, 0.45], [0.14, 0.66], [0.26, 0.7], [0.26, 0.72]], 40);
    for (const sx of [-1, 1]) {
      k.add(ped, stone, sx * W * 0.25, 0, 0, 0, 0, 0, 1, 1, Math.min(1, D / 0.9));
      k.add(G.tor(0.115, 0.008, 8, 40), M.brass(), sx * W * 0.25, 0.4, 0, HP);
    }
    k.add(G.lathe([[0.06, 0], [0.11, 0.04], [0.13, 0.14], [0.08, 0.26], [0.05, 0.3]]), MAT.ceramic(0x1f3d33), 0, H, 0);
  }
  k.into(g);
  g.userData.footprint = [W, D];
  return g;
}

// ================================================================== DINING CHAIR
const CHAIR_V = [
  { id: 'linen', name: 'Oatmeal linen', swatch: '#cbbfa8' },
  { id: 'green', name: 'Forest velvet', swatch: '#2f5d4f' },
  { id: 'rust', name: 'Rust velvet', swatch: '#9a4a2e' },
];
const CHAIR_V2 = [
  { id: 'blush', name: 'Blush bouclé', swatch: '#e2c7bb' },
  { id: 'ivory', name: 'Ivory bouclé', swatch: '#efe9dd' },
  { id: 'charcoal', name: 'Charcoal velvet', swatch: '#34363a' },
];
function buildDiningChair(slot, kind, vid, dmg) {
  const S = dims(slot, 0.5, 0.55, 0.95);
  const W = Math.min(S.w, 0.56), D = Math.min(S.d, 0.6), SY = 0.47;
  const g = new THREE.Group(), k = new Kit();
  if (kind === 'classic' || dmg) {
    const wood = dmg ? OLD.wood('walnut') : MAT.wood('walnut', { finish: 'satin' });
    const fab = dmg ? OLD.fabric(0x9a8f78) : MAT.fabric(new THREE.Color(pickV(CHAIR_V, vid).swatch).getHex(), { weave: 'velvet' });
    k.add(G.rbox(W - 0.04, 0.08, D - 0.06, 0.03), fab, 0, SY - 0.04, 0.01);
    k.add(G.box(W - 0.06, 0.06, D - 0.08), wood, 0, SY - 0.11, 0.01);
    for (const sx of [-1, 1]) {
      k.add(G.lathe([[0.022, 0], [0.018, 0.1], [0.026, 0.25], [0.02, SY - 0.08]]), wood, sx * (W / 2 - 0.04), 0, D / 2 - 0.05);
      k.add(G.box(0.035, S.h, 0.035), wood, sx * (W / 2 - 0.04), S.h / 2, -D / 2 + 0.04, -0.08, 0, 0);
    }
    k.add(G.box(W - 0.08, 0.06, 0.03), wood, 0, S.h - 0.05, -D / 2 + 0.005, -0.08, 0, 0);
    for (let i = -2; i <= 2; i++) k.add(G.cyl(0.011, 0.011, S.h - SY - 0.1, 8), wood, i * (W - 0.12) / 5, (S.h + SY) / 2 - 0.03, -D / 2 + 0.025, -0.08, 0, 0);
    if (dmg) k.add(G.box(0.12, 0.03, 0.1), M.crack(), 0.08, SY + 0.002, 0.06);
  } else if (kind === 'modern') {
    const wood = MAT.wood('oak', { finish: 'matte' });
    const seat = MAT.leather(new THREE.Color(pickV(CHAIR_V, vid).swatch).getHex());
    k.add(G.rbox(W - 0.06, 0.04, D - 0.1, 0.015), seat, 0, SY - 0.02, 0.02);
    for (const sx of [-1, 1]) {
      k.add(G.cyl(0.018, 0.014, SY, 12), wood, sx * (W / 2 - 0.05), SY / 2, D / 2 - 0.06, 0.06, 0, -sx * 0.04);
      k.add(G.tube([[sx * (W / 2 - 0.05), 0, -D / 2 + 0.07], [sx * (W / 2 - 0.05), SY, -D / 2 + 0.06], [sx * (W / 2 - 0.07), 0.74, -D / 2 + 0.03]], 0.017, 16, 8), wood);
    }
    k.add(G.tube([[-(W / 2 - 0.07), 0.74, -D / 2 + 0.03], [0, 0.78, -D / 2 - 0.01], [W / 2 - 0.07, 0.74, -D / 2 + 0.03]], 0.02, 24, 8), wood);
    k.add(G.tube([[0, SY - 0.04, -D / 2 + 0.07], [0, 0.6, -D / 2 + 0.03], [0, 0.76, -D / 2 - 0.005]], 0.012, 12, 6), wood);
  } else {
    const fab = MAT.fabric(new THREE.Color(pickV(CHAIR_V2, vid).swatch).getHex(), { weave: 'boucle' });
    const r = W / 2;
    k.add(G.cyl(r - 0.02, r - 0.02, 0.1, 32), fab, 0, SY - 0.05, 0);
    k.add(G.arcBand(r - 0.07, r, PI * 0.05, PI * 0.95, S.h - SY + 0.12, 0.03), fab, 0, SY - 0.12, 0, 0, PI, 0);
    k.add(G.cyl(r - 0.06, r - 0.04, SY - 0.15, 32), fab, 0, (SY - 0.15) / 2 + 0.05, 0);
    k.add(G.cyl(r - 0.04, r - 0.04, 0.05, 32), M.brass(), 0, 0.025, 0);
  }
  k.into(g);
  if (dmg) g.rotation.z = 0.03;
  g.userData.footprint = [W, D];
  g.userData.anchors = { seat: { x: 0, y: SY, z: 0.05, yaw: 0 } };
  return g;
}

// ================================================================== BAR STOOL
function buildBarStool(slot, kind, vid, dmg) {
  const S = dims(slot, 0.45, 0.45, 0.95);
  const SY = 0.66, r = Math.min(S.w, S.d) / 2 - 0.02;
  const g = new THREE.Group(), k = new Kit();
  if (kind === 'classic' || dmg) {
    const wood = dmg ? OLD.wood('oak') : MAT.wood('oak', { finish: 'satin' });
    const fab = dmg ? OLD.fabric(0x8a7a62) : MAT.leather(new THREE.Color(pickV(CHAIR_V, vid).swatch).getHex());
    k.add(G.cyl(r, r - 0.02, 0.07, 28), fab, 0, SY - 0.035, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + PI / 4, x = Math.cos(a) * (r - 0.04), z = Math.sin(a) * (r - 0.04);
      k.add(G.cyl(0.018, 0.022, SY - 0.07, 10), wood, x * 1.1, (SY - 0.07) / 2, z * 1.1, z * 0.12, 0, -x * 0.12);
    }
    k.add(G.tor(r - 0.02, 0.012, 8, 32), wood, 0, 0.25, 0, HP);
    k.add(G.box(r * 1.6, 0.22, 0.03), wood, 0, SY + 0.17, -r + 0.02, -0.1, 0, 0);
    if (dmg) g.rotation.x = 0.05;
  } else if (kind === 'modern') {
    const fab = MAT.leather(new THREE.Color(pickV(CHAIR_V, vid).swatch).getHex());
    k.add(G.rbox(r * 2, 0.06, r * 1.8, 0.025), fab, 0, SY - 0.03, 0);
    k.add(G.cyl(0.03, 0.03, SY - 0.06, 16), M.chrome(), 0, (SY - 0.06) / 2, 0);
    k.add(G.cyl(r * 0.9, r * 0.95, 0.025, 32), M.chrome(), 0, 0.0125, 0);
    k.add(G.tor(r * 0.7, 0.01, 8, 32), M.chrome(), 0, 0.28, 0, HP);
  } else {
    const fab = MAT.fabric(new THREE.Color(pickV(CHAIR_V2, vid).swatch).getHex(), { weave: 'boucle' });
    k.add(G.cyl(r, r, 0.08, 32), fab, 0, SY - 0.04, 0);
    k.add(G.arcBand(r - 0.05, r, PI * 0.1, PI * 0.9, 0.2, 0.02), fab, 0, SY - 0.02, 0, 0, PI, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * PI * 2;
      k.add(G.tube([[0, SY - 0.08, 0], [Math.cos(a) * r * 0.5, SY * 0.5, Math.sin(a) * r * 0.5], [Math.cos(a) * r * 0.95, 0, Math.sin(a) * r * 0.95]], 0.012, 16, 8), M.brass());
    }
    k.add(G.tor(r * 0.62, 0.009, 8, 32), M.brass(), 0, 0.28, 0, HP);
  }
  k.into(g);
  g.userData.footprint = [r * 2, r * 2];
  g.userData.anchors = { seat: { x: 0, y: SY, z: 0.05, yaw: 0 } };
  return g;
}

// ================================================================== CATALOG
const B = (fn, kind) => (ctx, slot, vid) => fn(slot, kind, vid, false);
const DMG = (fn) => (ctx, slot) => fn(slot, 'classic', null, true);
const ST = (fn, opts) => ({
  b: (kind) => (ctx, slot, vid) => fn(slot, cabStyle(kind, vid), opts),
  d: (ctx, slot) => fn(slot, cabStyle('classic', null, true), opts),
});
const opt = (cat, kind, name, style, theme, material, color, colorHex, description, variants, build) => ({
  id: `${cat}-${kind}`, name, style, theme, material, color, colorHex, description, ...(variants ? { variants } : {}), build,
});
const RUN = ST(buildRun), PANTRY = ST(buildTall, {}), COAT = ST(buildTall, { coat: true }), GLASS = ST(buildTall, { glass: true });

export default {
  kitchenRun: {
    label: 'Kitchen cabinets',
    damaged: RUN.d,
    options: [
      opt('kitchenRun', 'classic', 'English Shaker Kitchen', 'Classic', 'classic', 'Painted shaker doors, oak interiors, bronze cup pulls', 'Sage green', '#8b9a84', 'In-frame shaker cabinetry with crown moulding, cup pulls and plate-rack uppers.', RUN_V.classic, RUN.b('classic')),
      opt('kitchenRun', 'modern', 'Handleless Gloss Kitchen', 'Modern', 'modern', 'Gloss lacquer slab doors, aluminium gola channels', 'Gloss white', '#f3f2ee', 'Seamless handleless slabs with recessed channels and under-cabinet LED strips.', RUN_V.modern, RUN.b('modern')),
      opt('kitchenRun', 'premium', 'Smoked Oak & Brass Kitchen', 'Luxury', 'contemporary', 'Smoked oak veneer, brass bar pulls, smoked glass uppers', 'Smoked oak', '#5e4a3a', 'Book-matched smoked oak with brass trims, lit glass display cabinets and bar pulls.', RUN_V.premium, RUN.b('premium')),
    ],
  },
  countertop: {
    label: 'Worktop',
    damaged: DMG(buildCountertop),
    options: [
      opt('countertop', 'classic', 'Honed Marble Worktop', 'Classic', 'classic', 'Honed marble with ogee edge', 'Carrara', '#e9e8e4', 'A softly honed marble worktop with a traditional ogee nosing.', TOP_V.classic, B(buildCountertop, 'classic')),
      opt('countertop', 'modern', 'Slim Quartz Worktop', 'Modern', 'modern', '25 mm engineered quartz', 'Snow quartz', '#f0eee9', 'An ultra-slim quartz worktop with crisp square edges.', TOP_V.modern, B(buildCountertop, 'modern')),
      opt('countertop', 'premium', 'Mitred Stone Worktop', 'Luxury', 'contemporary', 'Natural stone with a mitred apron', 'Nero Marquina', '#1b1b1d', 'A dramatic veined stone worktop with a deep mitred front edge.', TOP_V.premium, B(buildCountertop, 'premium')),
    ],
  },
  backsplash: {
    label: 'Backsplash',
    damaged: DMG(buildBacksplash),
    options: [
      opt('backsplash', 'classic', 'Handmade Tile Splashback', 'Classic', 'classic', 'Glazed ceramic tiles', 'White subway', '#f3f1ec', 'Hand-glazed tiles laid in a timeless pattern.', BS_V.classic, B(buildBacksplash, 'classic')),
      opt('backsplash', 'modern', 'Glass Splashback', 'Modern', 'modern', 'Back-painted glass or porcelain sheet', 'Large-format porcelain', '#d9d5cd', 'A single seamless sheet that wipes clean in one pass.', BS_V.modern, B(buildBacksplash, 'modern')),
      opt('backsplash', 'premium', 'Book-matched Stone Splashback', 'Luxury', 'contemporary', 'Full-height book-matched slab', 'Calacatta', '#f6f3ec', 'A mirrored pair of stone slabs running up to the cabinets.', BS_V.premium, B(buildBacksplash, 'premium')),
    ],
  },
  sink: {
    label: 'Sink & tap',
    damaged: DMG(buildSink),
    options: [
      opt('sink', 'classic', 'Fireclay Butler Sink', 'Classic', 'classic', 'Fireclay basin, bridge mixer', 'Polished chrome', '#e8e8e8', 'A deep fireclay sink with a traditional bridge mixer.', SINK_V, B(buildSink, 'classic')),
      opt('sink', 'modern', 'Undermount Steel Sink', 'Modern', 'modern', 'Stainless steel, pull-down spout', 'Stainless steel', '#c8c9cb', 'A crisp undermount bowl with a pull-down spray tap.', SINK_V2, B(buildSink, 'modern')),
      opt('sink', 'premium', 'Workstation Sink', 'Luxury', 'contemporary', 'Brushed brass, spring spout', 'Brushed brass', '#d2a85c', 'A large workstation sink with a professional spring spout.', SINK_V3, B(buildSink, 'premium')),
    ],
  },
  stove: {
    label: 'Range cooker',
    damaged: DMG(buildStove),
    options: [
      opt('stove', 'classic', 'Heritage Range Cooker', 'Classic', 'classic', 'Enamel and steel, gas burners', 'Stainless steel', '#c8c9cb', 'A sturdy freestanding range with cast-iron grates and twin ovens.', STOVE_V0, B(buildStove, 'classic')),
      opt('stove', 'modern', 'Pro Steel Range', 'Modern', 'modern', 'Brushed stainless steel', 'Stainless steel', '#c8c9cb', 'A professional-grade steel range with sealed burners.', null, B(buildStove, 'modern')),
      opt('stove', 'premium', 'French Enamel Château', 'Luxury', 'contemporary', 'Vitreous enamel, brass trim', 'Noir enamel', '#15171a', 'A hand-built enamel range with brass rails and a griddle.', STOVE_V, B(buildStove, 'premium')),
    ],
  },
  hood: {
    label: 'Range hood',
    damaged: DMG(buildHood),
    options: [
      opt('hood', 'classic', 'Plaster Chimney Hood', 'Classic', 'classic', 'Hand-finished plaster mantel', 'Chalk plaster', '#efebe2', 'A tapered plaster chimney with a moulded mantel shelf.', HOOD_V0, B(buildHood, 'classic')),
      opt('hood', 'modern', 'Glass Canopy Hood', 'Modern', 'modern', 'Stainless steel and glass', 'Steel', '#c8c9cb', 'A slim steel chimney hood with a floating glass canopy.', null, B(buildHood, 'modern')),
      opt('hood', 'premium', 'Sculpted Statement Hood', 'Luxury', 'contemporary', 'Blackened steel or brass', 'Blackened steel', '#1d1e20', 'A sculptural hood with strapping and a soft task light.', HOOD_V2, B(buildHood, 'premium')),
    ],
  },
  microwave: {
    label: 'Microwave',
    damaged: DMG(buildMicrowave),
    options: [
      opt('microwave', 'classic', 'Retro Microwave', 'Classic', 'classic', 'Steel body, dial controls', 'Steel', '#c8c9cb', 'A countertop microwave with chrome dials.', null, B(buildMicrowave, 'classic')),
      opt('microwave', 'modern', 'Touch Microwave', 'Modern', 'modern', 'Satin black glass', 'Black', '#1a1b1c', 'A flush black-glass microwave with touch controls.', null, B(buildMicrowave, 'modern')),
      opt('microwave', 'premium', 'Veneered Speed Oven', 'Luxury', 'contemporary', 'Wood veneer fascia', 'Smoked oak', '#5e4a3a', 'A combination speed oven wrapped to match the cabinetry.', RUN_V.premium, B(buildMicrowave, 'premium')),
    ],
  },
  dishwasher: {
    label: 'Dishwasher',
    damaged: DMG(buildDishwasher),
    options: [
      opt('dishwasher', 'classic', 'Steel Dishwasher', 'Classic', 'classic', 'Stainless steel door', 'Steel', '#c8c9cb', 'A dependable stainless dishwasher with a bar handle.', null, B(buildDishwasher, 'classic')),
      opt('dishwasher', 'modern', 'Integrated Dishwasher', 'Modern', 'modern', 'Lacquered integrated panel', 'Gloss white', '#f3f2ee', 'A fully integrated dishwasher hidden behind a cabinet panel.', RUN_V.modern, B(buildDishwasher, 'modern')),
      opt('dishwasher', 'premium', 'Silent Pro Dishwasher', 'Luxury', 'contemporary', 'Panel-ready with amber display', 'Smoked oak', '#5e4a3a', 'A whisper-quiet dishwasher with an amber floor projection.', null, B(buildDishwasher, 'premium')),
    ],
  },
  fridge: {
    label: 'Refrigerator',
    damaged: DMG(buildFridge),
    options: [
      opt('fridge', 'classic', 'French-door Refrigerator', 'Classic', 'classic', 'Stainless steel, bottom freezer', 'Stainless steel', '#c8c9cb', 'A roomy French-door fridge with a pull-out freezer drawer.', FRIDGE_V0, B(buildFridge, 'classic')),
      opt('fridge', 'modern', 'Glass Side-by-side', 'Modern', 'modern', 'Tempered glass doors', 'Black glass', '#0c0d0e', 'A sleek glass side-by-side with a plumbed water dispenser.', FRIDGE_V1, B(buildFridge, 'modern')),
      opt('fridge', 'premium', 'Built-in Column Refrigerator', 'Luxury', 'contemporary', 'Panelled columns, wine column', 'Smoked oak', '#5e4a3a', 'Built-in fridge and wine columns flush with the cabinetry.', null, B(buildFridge, 'premium')),
    ],
  },
  coffeeMachine: {
    label: 'Coffee machine',
    damaged: DMG(buildCoffee),
    options: [
      opt('coffeeMachine', 'classic', 'Lever Espresso Machine', 'Classic', 'classic', 'Chrome and brass', 'Polished chrome', '#e8e8e8', 'A traditional lever espresso machine with a domed boiler.', COFFEE_V0, B(buildCoffee, 'classic')),
      opt('coffeeMachine', 'modern', 'Bean-to-cup Machine', 'Modern', 'modern', 'Piano-black body, touch screen', 'Piano black', '#0c0d0e', 'An automatic bean-to-cup machine with a colour touch screen.', COFFEE_V1, B(buildCoffee, 'modern')),
      opt('coffeeMachine', 'premium', 'Dual-boiler Espresso Bar', 'Luxury', 'contemporary', 'Steel with wooden accents', 'Walnut accents', '#6b4a32', 'A café-grade dual-boiler machine with wooden paddles and grinder.', COFFEE_V2, B(buildCoffee, 'premium')),
    ],
  },
  pantry: {
    label: 'Pantry cabinet',
    damaged: PANTRY.d,
    options: [
      opt('pantry', 'classic', 'Shaker Larder', 'Classic', 'classic', 'Painted shaker, spice racks', 'Sage green', '#8b9a84', 'A tall larder cupboard with spice racks inside the doors.', RUN_V.classic, PANTRY.b('classic')),
      opt('pantry', 'modern', 'Handleless Tall Pantry', 'Modern', 'modern', 'Gloss slab, internal drawers', 'Gloss white', '#f3f2ee', 'A floor-to-ceiling pantry with lit internal drawers.', RUN_V.modern, PANTRY.b('modern')),
      opt('pantry', 'premium', 'Glazed Display Pantry', 'Luxury', 'contemporary', 'Smoked oak, brass, smoked glass', 'Smoked oak', '#5e4a3a', 'A lit glass-fronted pantry for showing off fine tableware.', RUN_V.premium, GLASS.b('premium')),
    ],
  },
  coatCabinet: {
    label: 'Coat cupboard',
    damaged: COAT.d,
    options: [
      opt('coatCabinet', 'classic', 'Boot-room Cupboard', 'Classic', 'classic', 'Painted shaker, hooks and boot rack', 'Antique cream', '#e8e1cf', 'A boot-room cupboard with coat hooks, hat shelf and boot rack.', RUN_V.classic, COAT.b('classic')),
      opt('coatCabinet', 'modern', 'Flush Coat Cupboard', 'Modern', 'modern', 'Gloss slab doors', 'Soft greige', '#cbc4b8', 'A flush full-height coat cupboard that disappears into the wall.', RUN_V.modern, COAT.b('modern')),
      opt('coatCabinet', 'premium', 'Oak & Brass Cloakroom', 'Luxury', 'contemporary', 'Smoked oak with brass rail', 'Smoked oak', '#5e4a3a', 'A walnut-lined cloakroom cupboard with a brass hanging rail.', RUN_V.premium, COAT.b('premium')),
    ],
  },
  island: {
    label: 'Kitchen island',
    damaged: DMG(buildIsland),
    options: [
      opt('island', 'classic', 'Farmhouse Island', 'Classic', 'classic', 'Painted shaker base, turned legs, marble top', 'Sage green', '#8b9a84', 'A furniture-style island with turned legs and a breakfast overhang.', RUN_V.classic, B(buildIsland, 'classic')),
      opt('island', 'modern', 'Waterfall Island', 'Modern', 'modern', 'Gloss slabs, aluminium end', 'Gloss white', '#f3f2ee', 'A crisp handleless island with an aluminium end and seating ledge.', RUN_V.modern, B(buildIsland, 'modern')),
      opt('island', 'premium', 'Fluted Statement Island', 'Luxury', 'contemporary', 'Fluted oak, brass, natural stone', 'Smoked oak', '#5e4a3a', 'A fluted island with brass detailing under a veined stone top.', RUN_V.premium, B(buildIsland, 'premium')),
    ],
  },
  diningTable: {
    label: 'Dining table',
    damaged: DMG(buildDiningTable),
    options: [
      opt('diningTable', 'classic', 'Regency Dining Table', 'Classic', 'classic', 'Polished hardwood, turned legs', 'Walnut', '#6b4a32', 'A polished banquet table on turned legs with brass candlesticks.', TABLE_V, B(buildDiningTable, 'classic')),
      opt('diningTable', 'modern', 'Slab & Steel Table', 'Modern', 'modern', 'Solid oak slab, black steel frame', 'Natural oak', '#b48a5a', 'A thick solid-wood slab on open black steel frames.', TABLE_V, B(buildDiningTable, 'modern')),
      opt('diningTable', 'premium', 'Racetrack Marble Table', 'Luxury', 'contemporary', 'Natural marble, twin pedestals', 'Calacatta Gold', '#f6f3ec', 'A racetrack marble table on sculpted twin pedestals with brass rings.', TABLE_V2, B(buildDiningTable, 'premium')),
    ],
  },
  diningChair: {
    label: 'Dining chair',
    damaged: DMG(buildDiningChair),
    options: [
      opt('diningChair', 'classic', 'Spindle-back Chair', 'Classic', 'classic', 'Walnut, velvet seat', 'Forest velvet', '#2f5d4f', 'A walnut spindle-back chair with an upholstered seat.', CHAIR_V, B(buildDiningChair, 'classic')),
      opt('diningChair', 'modern', 'Bentwood Chair', 'Modern', 'modern', 'Steam-bent oak, leather seat', 'Oatmeal', '#cbbfa8', 'A light steam-bent oak chair with a curved top rail.', CHAIR_V, B(buildDiningChair, 'modern')),
      opt('diningChair', 'premium', 'Bouclé Barrel Chair', 'Luxury', 'contemporary', 'Bouclé, brass plinth', 'Blush bouclé', '#e2c7bb', 'A fully upholstered barrel chair on a brass plinth.', CHAIR_V2, B(buildDiningChair, 'premium')),
    ],
  },
  barStool: {
    label: 'Bar stool',
    damaged: DMG(buildBarStool),
    options: [
      opt('barStool', 'classic', 'Farmhouse Stool', 'Classic', 'classic', 'Oak, leather seat', 'Forest', '#2f5d4f', 'A splayed-leg oak stool with a low back and leather seat.', CHAIR_V, B(buildBarStool, 'classic')),
      opt('barStool', 'modern', 'Chrome Counter Stool', 'Modern', 'modern', 'Chrome pedestal, leather pad', 'Oatmeal', '#cbbfa8', 'A pedestal stool with a padded leather seat and foot ring.', CHAIR_V, B(buildBarStool, 'modern')),
      opt('barStool', 'premium', 'Bouclé Tripod Stool', 'Luxury', 'contemporary', 'Bouclé, brass tripod', 'Ivory bouclé', '#efe9dd', 'A curved bouclé seat on a sculpted brass tripod.', CHAIR_V2, B(buildBarStool, 'premium')),
    ],
  },
};
