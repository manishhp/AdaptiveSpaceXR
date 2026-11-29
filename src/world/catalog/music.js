// Music room catalog (FURN-D): pianos, guitars, drums, keyboards, microphones,
// monitors, acoustic treatment, listening furniture, record storage and amps.
// See docs/ARCHITECTURE.md §8. Builders return a Group with its origin on the
// floor at the item's centre, front facing +Z.
//
// Animation conventions used by the activity system (SYSTEMS):
//   piano / keyboard : parts.keys = InstancedMesh (instance i = midi keyRange[0] + i)
//                      userData.pressKey(midi, down) visually depresses a key
//                      userData.keyRange = [lowMidi, highMidi]; anchors.seat (piano) / anchors.use (keyboard)
//   guitars          : parts.body (whole guitar group), parts.strings; anchors.use
//   drumKit          : parts.pads = {kick, snare, hat, tom1, tom2, floorTom, crash, ride}
//                      userData.hit(name) -> short bounce / cymbal wobble (decays in animate)
//   speakers / amp   : userData.setOn(bool); parts.leds (emissive mats), parts.cones
//
// The small geometry toolkit at the top (Kit, G, ext*) is also used by gym.js.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAT, metreUV, rand } from '../../render/matlib.js';

const PI = Math.PI;
const V3 = THREE.Vector3;
const V2 = THREE.Vector2;
const UP = new V3(0, 1, 0);
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new V3();
const _s = new V3();

// ------------------------------------------------------------------ toolkit
export function xf(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  if (rx || ry || rz) geo.applyMatrix4(_m4.makeRotationFromEuler(_e.set(rx, ry, rz)));
  if (x || y || z) geo.translate(x, y, z);
  return geo;
}

function prep(geo) {
  let g = geo;
  if (g.index) { g = geo.toNonIndexed(); geo.dispose(); }
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  metreUV(g);
  g.clearGroups();
  g.morphAttributes = {};
  return g;
}

// Collects geometry per material and merges it into one mesh per material.
export class Kit {
  constructor(dirty = 0) { this.dirty = dirty; this.lists = new Map(); }
  m(mat) { return this.dirty ? MAT.dirty(mat, this.dirty) : mat; }
  add(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    xf(geo, x, y, z, rx, ry, rz);
    const m = this.m(mat);
    if (!this.lists.has(m)) this.lists.set(m, []);
    this.lists.get(m).push(prep(geo));
    return this;
  }
  build(parent, { cast = true } = {}) {
    const out = [];
    for (const [m, list] of this.lists) {
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (list.length > 1) for (const l of list) l.dispose();
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = cast && !m.transparent;
      mesh.receiveShadow = true;
      parent.add(mesh);
      out.push(mesh);
    }
    this.lists.clear();
    return out;
  }
}

// Builds a sub-group from a kit callback (for animated / separately placed parts).
export function sub(dirty, fn, x = 0, y = 0, z = 0) {
  const grp = new THREE.Group();
  const K = new Kit(dirty);
  fn(K, grp);
  K.build(grp);
  grp.position.set(x, y, z);
  return grp;
}

export const G = {
  box(w, h, d, r = 0) {
    if (r <= 0) return new THREE.BoxGeometry(w, h, d);
    const rr = Math.max(1e-4, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
    return new RoundedBoxGeometry(w, h, d, 2, rr);
  },
  cyl: (rt, rb, h, s = 24, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open),
  sph: (r, ws = 20, hs = 14) => new THREE.SphereGeometry(r, ws, hs),
  tor: (R, r, rs = 8, ts = 32, arc = PI * 2) => new THREE.TorusGeometry(R, r, rs, ts, arc),
  lathe: (pts, s = 32, phiStart = 0, phiLength = PI * 2) =>
    new THREE.LatheGeometry(pts.map(([x, y]) => new V2(Math.max(0, x), y)), s, phiStart, phiLength),
  tube(pts, r, seg = 0, rs = 8, closed = false) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new V3(p[0], p[1], p[2])), closed, 'centripetal');
    return new THREE.TubeGeometry(c, seg || Math.max(12, pts.length * 10), r, rs, closed);
  },
  // tube along a polyline with rounded (bent) corners
  bent(pts, r, bend = 0.05, rs = 10) {
    const P = pts.map((p) => new V3(p[0], p[1], p[2]));
    const path = new THREE.CurvePath();
    let prev = P[0];
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1];
      const d1 = b.clone().sub(a), d2 = c.clone().sub(b);
      const rr = Math.min(bend, d1.length() * 0.45, d2.length() * 0.45);
      const p1 = b.clone().sub(d1.normalize().multiplyScalar(rr));
      const p2 = b.clone().add(d2.normalize().multiplyScalar(rr));
      if (p1.distanceTo(prev) > 1e-4) path.add(new THREE.LineCurve3(prev, p1));
      path.add(new THREE.QuadraticBezierCurve3(p1, b.clone(), p2));
      prev = p2;
    }
    path.add(new THREE.LineCurve3(prev, P[P.length - 1]));
    return new THREE.TubeGeometry(path, Math.max(16, P.length * 14), r, rs, false);
  },
  rod(a, b, r, s = 12, rb = r) {
    const A = new V3(a[0], a[1], a[2]), B = new V3(b[0], b[1], b[2]);
    const dir = B.clone().sub(A);
    const g = new THREE.CylinderGeometry(rb, r, Math.max(1e-4, dir.length()), s);
    g.applyMatrix4(_m4.makeRotationFromQuaternion(_q.setFromUnitVectors(UP, dir.normalize())));
    g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
    return g;
  },
};

// Extrusions. extY: shape in the XZ plan (shape y -> world -z), thickness y0..y1.
// extZ: shape in XY, thickness z0..z1. extX: shape in (z, y), thickness x0..x1.
function extrude(shape, depth, bevel, segs) {
  return new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0005, depth), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelOffset: bevel > 0 ? -bevel : 0, bevelSegments: 3, curveSegments: segs,
  });
}
export function extY(shape, y0, y1, bevel = 0, segs = 32) {
  const g = extrude(shape, y1 - y0 - 2 * bevel, bevel, segs);
  g.rotateX(-PI / 2);
  g.translate(0, y0 + bevel, 0);
  return g;
}
export function extZ(shape, z0, z1, bevel = 0, segs = 32) {
  const g = extrude(shape, z1 - z0 - 2 * bevel, bevel, segs);
  g.translate(0, 0, z0 + bevel);
  return g;
}
export function extX(shape, x0, x1, bevel = 0, segs = 24) {
  const g = extrude(shape, x1 - x0 - 2 * bevel, bevel, segs);
  g.rotateY(-PI / 2);
  g.translate(x1 - bevel, 0, 0);
  return g;
}

// Smooth closed outline through control points [[x,y],...].
export function smoothPts(pts, n = 96) {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new V3(x, y, 0)), true, 'centripetal');
  return c.getPoints(n).slice(0, -1).map((p) => new V2(p.x, p.y));
}
export const smoothShape = (pts, n) => new THREE.Shape(smoothPts(pts, n));
export function symPts(half) { // half outline from bottom centre (x=0) up to top centre
  const left = half.slice(1, -1).reverse().map(([x, y]) => [-x, y]);
  return [...half, ...left];
}
export function rectShape(w, h, r = 0, cx = 0, cy = 0) {
  const s = new THREE.Shape();
  const x0 = cx - w / 2, y0 = cy - h / 2;
  if (r <= 0) { s.moveTo(x0, y0); s.lineTo(x0 + w, y0); s.lineTo(x0 + w, y0 + h); s.lineTo(x0, y0 + h); s.closePath(); return s; }
  s.moveTo(x0 + r, y0);
  s.lineTo(x0 + w - r, y0); s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r);
  s.lineTo(x0 + w, y0 + h - r); s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h);
  s.lineTo(x0 + r, y0 + h); s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  return s;
}
export function circlePath(x, y, r) { const p = new THREE.Path(); p.absarc(x, y, r, 0, PI * 2, true); return p; }

function cleanPts(pts) {
  const out = [];
  for (const p of pts) if (!out.length || out[out.length - 1].distanceTo(p) > 1e-5) out.push(p.clone());
  if (out.length > 2 && out[0].distanceTo(out[out.length - 1]) < 1e-5) out.pop();
  return out;
}
export function offsetPoly(pts, t) { // inward offset of a closed polygon
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a.x * b.y - b.x * a.y; }
  const sgn = area > 0 ? 1 : -1;
  const nrm = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return new V2((-dy / l) * sgn, (dx / l) * sgn); };
  return pts.map((p, i) => {
    const n1 = nrm(pts[(i - 1 + n) % n], p), n2 = nrm(p, pts[(i + 1) % n]);
    const m = n1.clone().add(n2).normalize();
    const k = t / Math.max(0.35, m.dot(n1));
    return new V2(p.x + m.x * k, p.y + m.y * k);
  });
}
function maxYAt(poly, x) {
  let best = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((x - a.x) * (x - b.x) <= 0 && a.x !== b.x) best = Math.max(best, a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y));
  }
  return best;
}

export const sz = (slot, w, d, h) => ({ w: slot?.size?.w ?? w, d: slot?.size?.d ?? d, h: slot?.size?.h ?? h });
export const pick = (list, id) => list.find((v) => v.id === id) || list[0];
export function finish(group, data) { Object.assign(group.userData, data); return group; }

// Tufting buttons on a cushion face (merged into the kit).
export function buttons(K, mat, cols, rows, w, h, x, y, z, face = 'z', r = 0.009) {
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const u = cols > 1 ? (i / (cols - 1) - 0.5) * w : 0;
    const v = rows > 1 ? (j / (rows - 1) - 0.5) * h : 0;
    const off = (j % 2) * (cols > 1 ? w / (cols - 1) / 2 : 0);
    if (j % 2 && i === cols - 1) continue;
    if (face === 'z') K.add(mat, G.sph(r, 8, 6), x + u + off, y + v, z);
    else K.add(mat, G.sph(r, 8, 6), x + u + off, y, z + v);
  }
}

// ------------------------------------------------------------------ keys
const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
const KEY_IVORY = new THREE.Color(0xf4efe2);
const KEY_EBONY = new THREE.Color(0x0e0e10);

// One InstancedMesh holding every key in midi order, pivoting at the back edge.
export function keyboardKeys({ low = 21, count = 88, pitch = 0.0225, topY, backZ, whiteLen = 0.15, blackLen = 0.095, dirty = 0, missing = [], sunk = [] }) {
  let whites = 0;
  for (let m = low; m < low + count; m++) if (!isBlack(m)) whites++;
  const width = whites * pitch, x0 = -width / 2;
  const geo = G.box(1, 1, 1, 0.12);
  geo.translate(0, -0.5, 0.5);
  const mat = MAT.plastic(0xffffff, { gloss: 0.75 });
  const mesh = new THREE.InstancedMesh(geo, dirty ? MAT.dirty(mat, dirty) : mat, count);
  mesh.receiveShadow = true;
  const keys = [];
  let wi = 0;
  for (let i = 0; i < count; i++) {
    const m = low + i, b = isBlack(m);
    const k = b
      ? { x: x0 + wi * pitch, y: topY + 0.011, z: backZ, w: pitch * 0.55, h: 0.02, l: blackLen, b, rest: 0 }
      : { x: x0 + (wi++ + 0.5) * pitch, y: topY, z: backZ, w: pitch - 0.0011, h: 0.022, l: whiteLen, b, rest: 0 };
    if (missing.includes(i)) k.gone = true;
    if (sunk.includes(i)) k.rest = b ? 0.09 : 0.07;
    keys.push(k);
    mesh.setColorAt(i, b ? KEY_EBONY : KEY_IVORY);
  }
  const set = (i, ang) => {
    const k = keys[i];
    _p.set(k.x, k.y, k.z);
    _q.setFromEuler(_e.set(ang, 0, 0));
    if (k.gone) _s.set(1e-5, 1e-5, 1e-5); else _s.set(k.w, k.h, k.l);
    mesh.setMatrixAt(i, _m4.compose(_p, _q, _s));
  };
  for (let i = 0; i < count; i++) set(i, keys[i].rest);
  mesh.instanceMatrix.needsUpdate = true;
  const press = (midi, down) => {
    const i = Math.round(midi) - low;
    if (i < 0 || i >= count || keys[i].gone) return;
    set(i, down ? (keys[i].b ? 0.075 : 0.06) : keys[i].rest);
    mesh.instanceMatrix.needsUpdate = true;
  };
  return { mesh, press, width, low, high: low + count - 1 };
}

function randomPicks(R, n, max) { const s = new Set(); while (s.size < n) s.add(Math.floor(R() * max)); return [...s]; }

// ------------------------------------------------------------------ benches
function pianoBench(style, dirty, w = 0.78, d = 0.36, h = 0.5) {
  return sub(dirty, (K) => {
    const blackLac = MAT.paint(0x0a0a0b, { gloss: 0.92 });
    if (style === 'modern') {
      const chrome = MAT.metal('chrome');
      K.add(MAT.leather(0x18181a), G.box(w, 0.075, d, 0.03), 0, h - 0.0375, 0);
      K.add(MAT.metal('blackSteel'), G.box(w - 0.04, 0.02, d - 0.04, 0.005), 0, h - 0.085, 0);
      for (const sx of [-1, 1]) {
        K.add(chrome, G.bent([[sx * (w / 2 - 0.06), h - 0.09, -d / 2 + 0.04], [sx * (w / 2 - 0.06), 0.012, -d / 2 + 0.02], [sx * (w / 2 - 0.06), 0.012, d / 2 - 0.02], [sx * (w / 2 - 0.06), h - 0.09, d / 2 - 0.04]], 0.012, 0.06));
      }
      K.add(chrome, G.rod([-(w / 2 - 0.06), 0.15, 0], [w / 2 - 0.06, 0.15, 0], 0.008));
      return;
    }
    const wood = style === 'classic' ? MAT.wood('walnut', { finish: 'gloss' }) : blackLac;
    const top = style === 'classic' ? MAT.leather(0x3a1f17) : MAT.leather(0x111112);
    K.add(top, G.box(w, 0.07, d, 0.028), 0, h - 0.035, 0);
    buttons(K, MAT.leather(style === 'classic' ? 0x2a150f : 0x0a0a0a), 4, 2, w * 0.7, d * 0.5, 0, h + 0.001, 0, 'y', 0.008);
    K.add(wood, G.box(w + 0.01, 0.065, d + 0.01, 0.008), 0, h - 0.1, 0);
    const legs = style === 'classic'
      ? [[0, 0], [0.024, 0], [0.026, 0.02], [0.018, 0.05], [0.016, 0.18], [0.026, 0.27], [0.02, 0.33], [0.03, h - 0.13], [0, h - 0.13]]
      : [[0, 0], [0.016, 0], [0.02, 0.1], [0.026, h - 0.15], [0.03, h - 0.13], [0, h - 0.13]];
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) K.add(wood, G.lathe(legs, 16), sx * (w / 2 - 0.05), 0, sz2 * (d / 2 - 0.05));
    for (const sx of [-1, 1]) {
      K.add(wood, G.cyl(0.026, 0.026, 0.035, 20), sx * (w / 2 + 0.02), h - 0.1, 0, 0, 0, PI / 2);
      K.add(MAT.metal('brass'), G.cyl(0.027, 0.027, 0.006, 20), sx * (w / 2 + 0.005), h - 0.1, 0, 0, 0, PI / 2);
    }
    K.add(wood, G.box(w - 0.1, 0.03, 0.02, 0.005), 0, 0.12, 0);
  });
}

// ------------------------------------------------------------------ pianos
function grandPiano(slot, variant, damaged) {
  const S = sz(slot, 1.7, 2.9, 1.05);
  const g = new THREE.Group();
  const dirty = damaged ? 0.75 : 0;
  const K = new Kit(dirty);
  const R = rand(7);
  const lac = variant === 'white' ? MAT.paint(0xf2f0eb, { gloss: 0.9 })
    : variant === 'walnut' ? MAT.wood('walnut', { finish: 'gloss' }) : MAT.paint(0x09090a, { gloss: 0.92 });
  const brass = MAT.metal('brass'), gold = MAT.metal('gold'), chrome = MAT.metal('chrome');
  const W = Math.min(1.55, S.w - 0.05);
  const zFront = S.d / 2 - 0.72;
  const zRim = zFront - 0.26;
  const caseL = Math.min(2.0, zRim + S.d / 2 - 0.03);
  const outline = () => {
    const s = new THREE.Shape();
    s.moveTo(-W / 2, 0);
    s.lineTo(-W / 2, caseL - 0.3);
    s.quadraticCurveTo(-W / 2, caseL, -W / 2 + 0.3, caseL);
    s.bezierCurveTo(-W / 2 + 0.75, caseL, W * 0.02, caseL * 0.86, W * 0.16, caseL * 0.62);
    s.bezierCurveTo(W * 0.28, caseL * 0.42, W / 2, caseL * 0.4, W / 2, caseL * 0.22);
    s.lineTo(W / 2, 0);
    s.closePath();
    return s;
  };
  const poly = cleanPts(outline().getPoints(24));
  const inner = offsetPoly(poly, 0.045);
  const plate = offsetPoly(inner, 0.035);
  // case body, rim, soundboard, cast plate
  K.add(lac, extY(outline(), 0.6, 0.9, 0.012), 0, 0, zRim);
  const ring = outline(); ring.holes.push(new THREE.Path(inner.slice().reverse()));
  K.add(lac, extY(ring, 0.9, 1.0, 0.006, 32), 0, 0, zRim);
  K.add(MAT.wood('ash'), extY(new THREE.Shape(inner), 0.885, 0.905), 0, 0, zRim);
  const plateShape = new THREE.Shape(plate);
  for (const [hx, hy, hr] of [[-W * 0.22, caseL * 0.36, 0.07], [-W * 0.02, caseL * 0.42, 0.055], [-W * 0.27, caseL * 0.62, 0.065], [-W * 0.3, caseL * 0.8, 0.045]]) plateShape.holes.push(circlePath(hx, hy, hr));
  K.add(gold, extY(plateShape, 0.906, 0.926, 0.004), 0, 0, zRim);
  // strings, tuning pins, dampers
  for (let x = -W / 2 + 0.1; x < W / 2 - 0.08; x += 0.026) {
    const yEnd = maxYAt(plate, x) - 0.06;
    if (!(yEnd > 0.3)) continue;
    const bass = x < -W * 0.18;
    K.add(bass ? MAT.metal('copper') : chrome, G.rod([x, 0.932, zRim - 0.13], [x, 0.932, zRim - yEnd], bass ? 0.0022 : 0.0011, 5));
    K.add(chrome, G.cyl(0.004, 0.004, 0.025, 6), x, 0.94, zRim - 0.09);
    K.add(MAT.paint(0x141414, { gloss: 0.3 }), G.box(0.018, 0.03, 0.05, 0.003), x, 0.955, zRim - 0.36);
  }
  K.add(MAT.fabric(0x7a1f22, { weave: 'velvet' }), G.box(W - 0.1, 0.012, 0.03), 0, 0.93, zRim - 0.11);
  // keybed, slip, cheeks, fallboard, music desk
  K.add(lac, G.box(W, 0.1, zFront - zRim + 0.02, 0.008), 0, 0.655, (zFront + zRim) / 2);
  K.add(lac, G.box(W - 0.02, 0.04, 0.02, 0.004), 0, 0.69, zFront - 0.005);
  const kw = 52 * 0.0225;
  for (const sx of [-1, 1]) K.add(lac, G.box(0.085, 0.1, zFront - zRim + 0.01, 0.012), sx * (kw / 2 + 0.045), 0.755, (zFront + zRim) / 2);
  K.add(lac, G.box(kw + 0.02, 0.065, 0.1, 0.014), 0, 0.78, zRim + 0.05);
  K.add(gold, G.box(0.12, 0.012, 0.002), 0, 0.79, zRim + 0.1);
  K.add(lac, G.box(0.86, 0.3, 0.02, 0.006), 0, 1.07, zRim - 0.3, -0.28);
  K.add(lac, G.box(0.88, 0.02, 0.06, 0.005), 0, 0.93, zRim - 0.26);
  // legs with brass casters
  const legPts = [[0, 0.06], [0.032, 0.06], [0.042, 0.085], [0.032, 0.11], [0.03, 0.3], [0.038, 0.42], [0.05, 0.5], [0.05, 0.53], [0.07, 0.56], [0.07, 0.6], [0, 0.6]];
  const legs = [[-W / 2 + 0.12, zRim - 0.12], [W / 2 - 0.12, zRim - 0.12], [-W / 2 + 0.36, zRim - caseL + 0.3]];
  for (const [lx, lz] of legs) {
    K.add(lac, G.lathe(legPts, 20), lx, 0, lz);
    K.add(brass, G.cyl(0.036, 0.036, 0.012, 16), lx, 0.054, lz);
    K.add(brass, G.cyl(0.026, 0.026, 0.024, 16), lx, 0.026, lz, 0, 0, PI / 2);
  }
  // lyre & pedals
  const zl = zRim - 0.3;
  for (const s of [-1, 1]) {
    K.add(lac, G.tube([[s * 0.09, 0.6, zl], [s * 0.15, 0.45, zl], [s * 0.1, 0.27, zl], [s * 0.13, 0.13, zl]], 0.014));
    K.add(brass, G.rod([s * 0.035, 0.6, zl], [s * 0.035, 0.13, zl], 0.005));
  }
  K.add(lac, G.box(0.38, 0.07, 0.14, 0.02), 0, 0.095, zl);
  for (const px of [-0.075, 0, 0.075]) K.add(brass, G.box(0.04, 0.016, 0.13, 0.007), px, 0.08, zl + 0.1);
  // keys
  const keys = keyboardKeys({
    low: 21, count: 88, topY: 0.735, backZ: zRim + 0.01, whiteLen: zFront - zRim - 0.01, blackLen: zFront - zRim - 0.075, dirty,
    missing: damaged ? randomPicks(R, 13, 88) : [], sunk: damaged ? randomPicks(rand(11), 9, 88) : [],
  });
  g.add(keys.mesh);
  // lid on its hinge (straight bass side) + prop stick
  const lid = new THREE.Group();
  lid.position.set(-W / 2, 1.0, zRim);
  const LK = new Kit(dirty);
  LK.add(lac, extY(outline(), 0, 0.02, 0.005), W / 2, 0, 0);
  if (damaged) LK.add(MAT.grime(), extY(outline(), 0.021, 0.0215), W / 2, 0, 0);
  LK.build(lid);
  g.add(lid);
  const th = 0.52, xr = W - 0.3, zs = zRim - caseL * 0.3;
  if (!damaged) {
    lid.rotation.z = th;
    K.add(lac, G.rod([-W / 2 + xr + 0.09, 1.0, zs], [-W / 2 + xr * Math.cos(th), 1.0 + xr * Math.sin(th) - 0.012, zs], 0.011, 10));
  } else {
    lid.rotation.set(0.05, 0, 0.09); // hinge torn, lid slumped askew
    K.add(lac, G.rod([0.3, 0.012, S.d / 2 - 0.15], [0.95, 0.012, S.d / 2 - 0.45], 0.011, 10));
    const shard = new THREE.Shape([new V2(0, 0), new V2(0.42, 0.05), new V2(0.25, 0.28), new V2(0.05, 0.2)]);
    K.add(lac, extY(shard, 0, 0.02, 0.004), W / 2 - 0.3, 0.02, zRim - caseL * 0.55 + 0.1, 0, 0.3, 0);
    K.add(MAT.grime(), extY(outline(), 0.902, 0.903), 0, 0, zRim);
  }
  K.build(g);
  // bench
  const bench = pianoBench('grand', dirty);
  const benchZ = S.d / 2 - 0.2;
  bench.position.set(0, 0, benchZ);
  if (damaged) { bench.rotation.z = PI / 2; bench.position.set(0.55, 0.18, benchZ); bench.rotation.y = 0.4; }
  g.add(bench);
  return finish(g, {
    footprint: [S.w, S.d - 0.05],
    anchors: { seat: { x: 0, y: 0.5, z: benchZ, yaw: PI } },
    parts: { keys: keys.mesh, lid },
    pressKey: damaged ? () => {} : keys.press,
    keyRange: [keys.low, keys.high],
  });
}

function uprightPiano(slot, variant) {
  const S = sz(slot, 1.7, 2.9, 1.3);
  const g = new THREE.Group();
  const K = new Kit(0);
  const wood = variant === 'ebony' ? MAT.paint(0x0b0a0a, { gloss: 0.9 })
    : variant === 'cherry' ? MAT.wood('cherry', { finish: 'gloss' }) : MAT.wood('walnut', { finish: 'gloss' });
  const brass = MAT.metal('brass');
  const W = Math.min(1.5, S.w - 0.1), H = 1.27;
  const zF = S.d / 2 - 0.72, zB = zF - 0.6, zU = zF - 0.3;
  K.add(wood, G.box(W - 0.1, H - 0.02, zU - zB, 0.01), 0, H / 2, (zB + zU) / 2);
  const side = new THREE.Shape();
  side.moveTo(0, 0); side.lineTo(0.34, 0); side.lineTo(0.34, 0.56); side.lineTo(0.56, 0.6);
  side.quadraticCurveTo(0.61, 0.61, 0.61, 0.66); side.lineTo(0.61, 0.76); side.quadraticCurveTo(0.61, 0.8, 0.56, 0.8);
  side.lineTo(0.37, 0.8); side.quadraticCurveTo(0.31, 0.82, 0.31, 0.9); side.lineTo(0.31, H); side.lineTo(0, H); side.closePath();
  K.add(wood, extX(side, -W / 2, -W / 2 + 0.05, 0.006), 0, 0, zB);
  K.add(wood, extX(side, W / 2 - 0.05, W / 2, 0.006), 0, 0, zB);
  K.add(wood, G.box(W + 0.03, 0.035, 0.36, 0.012), 0, H + 0.0175, zB + 0.16);
  K.add(wood, G.box(W + 0.01, 0.03, 0.34, 0.006), 0, H - 0.02, zB + 0.165);
  // upper panel with brass-inlaid raised fields
  K.add(wood, G.box(W - 0.1, 0.42, 0.03, 0.006), 0, 1.03, zU);
  for (const sx of [-1, 1]) {
    const px = sx * 0.32;
    K.add(wood, G.box(0.5, 0.27, 0.014, 0.006), px, 1.035, zU + 0.018);
    for (const [fx, fy, fw, fh] of [[0, 0.12, 0.44, 0.004], [0, -0.12, 0.44, 0.004], [0.22, 0, 0.004, 0.24], [-0.22, 0, 0.004, 0.24]]) K.add(brass, G.box(fw, fh, 0.003), px + fx, 1.035 + fy, zU + 0.026);
  }
  // candle sconces
  for (const sx of [-1, 1]) {
    const bx = sx * (W / 2 - 0.12);
    K.add(brass, G.bent([[bx, 1.0, zU + 0.015], [bx, 1.0, zU + 0.11], [bx + sx * 0.06, 1.02, zU + 0.15]], 0.006, 0.03));
    K.add(brass, G.lathe([[0, 0], [0.03, 0.005], [0.034, 0.018], [0.012, 0.016], [0, 0.03]], 16), bx + sx * 0.06, 1.02, zU + 0.15);
    K.add(MAT.porcelain(0xf6f1e4), G.cyl(0.011, 0.012, 0.12, 12), bx + sx * 0.06, 1.09, zU + 0.15);
  }
  K.add(wood, G.box(W - 0.14, 0.03, 0.08, 0.008), 0, 0.835, zU + 0.04);
  K.add(wood, G.box(W - 0.1, 0.05, 0.11, 0.012), 0, 0.775, zU + 0.055);
  K.add(MAT.metal('gold'), G.box(0.14, 0.012, 0.002), 0, 0.78, zU + 0.111);
  K.add(wood, G.box(W - 0.1, 0.09, zF - zU + 0.01, 0.008), 0, 0.66, (zF + zU) / 2);
  K.add(wood, G.box(W - 0.1, 0.045, 0.022, 0.004), 0, 0.685, zF - 0.006);
  K.add(MAT.fabric(0x7a1f22, { weave: 'velvet' }), G.box(W - 0.12, 0.01, 0.012), 0, 0.738, zU + 0.012);
  K.add(wood, G.box(W - 0.1, 0.5, 0.025, 0.006), 0, 0.37, zU);
  for (const sx of [-1, 1]) K.add(wood, G.box(0.42, 0.34, 0.012, 0.005), sx * 0.3, 0.37, zU + 0.016);
  K.add(wood, G.box(W - 0.1, 0.1, 0.03, 0.005), 0, 0.05, zU + 0.012);
  const col = [[0, 0], [0.036, 0], [0.042, 0.03], [0.03, 0.06], [0.027, 0.12], [0.036, 0.3], [0.028, 0.47], [0.04, 0.52], [0.04, 0.56], [0, 0.56]];
  for (const sx of [-1, 1]) {
    K.add(wood, G.lathe(col, 20), sx * (W / 2 - 0.025), 0.04, zF - 0.05);
    K.add(wood, G.box(0.07, 0.04, 0.14, 0.01), sx * (W / 2 - 0.025), 0.02, zF - 0.06);
  }
  for (const px of [-0.08, 0, 0.08]) K.add(brass, G.box(0.035, 0.016, 0.12, 0.006), px, 0.055, zU + 0.08);
  K.build(g);
  const keys = keyboardKeys({ low: 21, count: 88, topY: 0.735, backZ: zU + 0.02, whiteLen: zF - zU - 0.02, blackLen: zF - zU - 0.075 });
  g.add(keys.mesh);
  const benchZ = S.d / 2 - 0.2;
  g.add(pianoBench('classic', 0)).children[g.children.length - 1].position.set(0, 0, benchZ);
  return finish(g, {
    footprint: [W + 0.06, S.d - 0.05],
    anchors: { seat: { x: 0, y: 0.5, z: benchZ, yaw: PI } },
    parts: { keys: keys.mesh },
    pressKey: keys.press,
    keyRange: [keys.low, keys.high],
  });
}

function stagePiano(slot, variant) {
  const S = sz(slot, 1.7, 2.9, 1.0);
  const g = new THREE.Group();
  const K = new Kit(0);
  const body = MAT.paint({ red: 0xb5171e, black: 0x17181b, white: 0xeeeeea }[variant] ?? 0xb5171e, { gloss: 0.75 });
  const steel = MAT.metal('blackSteel'), chrome = MAT.metal('chrome');
  const zF = S.d / 2 - 0.72;
  const kw = 52 * 0.0225, bw = kw + 0.1;
  K.add(body, G.box(bw, 0.06, 0.34, 0.012), 0, 0.675, zF - 0.16);
  for (const sx of [-1, 1]) K.add(body, G.box(0.05, 0.07, 0.34, 0.014), sx * (kw / 2 + 0.025), 0.715, zF - 0.16);
  K.add(body, G.box(bw, 0.075, 0.17, 0.012), 0, 0.71, zF - 0.245);
  K.add(MAT.plastic(0x101010, { gloss: 0.6 }), G.box(bw - 0.12, 0.004, 0.13), 0, 0.749, zF - 0.25);
  // control surface
  const knob = MAT.plastic(0x1a1a1a, { gloss: 0.3 }), cap = MAT.metal('aluminium');
  for (let i = 0; i < 14; i++) {
    const x = -kw / 2 + 0.08 + i * 0.05;
    if (i > 4 && i < 9) continue;
    for (const zz of [-0.29, -0.22]) {
      K.add(knob, G.cyl(0.011, 0.013, 0.018, 16), x, 0.759, zF + zz);
      K.add(cap, G.cyl(0.006, 0.006, 0.002, 12), x, 0.769, zF + zz);
    }
  }
  const scr = MAT.emissive(0xff6a3d, 1.4);
  K.add(scr, G.box(0.09, 0.002, 0.035), -0.03, 0.752, zF - 0.27);
  K.add(scr, G.box(0.05, 0.002, 0.02), 0.09, 0.752, zF - 0.27);
  const led = MAT.emissive(0xff2a1a, 2);
  for (let i = 0; i < 8; i++) K.add(i % 3 ? knob : led, G.box(0.018, 0.006, 0.012, 0.002), -0.12 + i * 0.03, 0.753, zF - 0.21);
  K.add(MAT.wood('walnut'), G.box(0.02, 0.014, 0.12, 0.005), -kw / 2 - 0.025, 0.756, zF - 0.08);
  K.add(MAT.rubber(0x222222), G.cyl(0.012, 0.012, 0.03, 16), -kw / 2 - 0.025, 0.756, zF - 0.24, 0, 0, PI / 2);
  // stand: steel panel legs with wide feet, modesty panel, triple pedal unit
  for (const sx of [-1, 1]) {
    const x = sx * (bw / 2 - 0.1);
    K.add(steel, G.box(0.04, 0.6, 0.3, 0.012), x, 0.34, zF - 0.17);
    K.add(steel, G.box(0.07, 0.035, 0.46, 0.015), x, 0.0175, zF - 0.17);
    K.add(MAT.rubber(), G.box(0.07, 0.006, 0.05), x, 0.003, zF + 0.03);
    K.add(MAT.rubber(), G.box(0.07, 0.006, 0.05), x, 0.003, zF - 0.37);
  }
  K.add(steel, G.box(bw - 0.22, 0.28, 0.018, 0.006), 0, 0.42, zF - 0.31);
  K.add(steel, G.box(bw - 0.2, 0.025, 0.3, 0.006), 0, 0.632, zF - 0.17);
  K.add(steel, G.box(0.34, 0.05, 0.2, 0.015), 0, 0.025, zF - 0.13);
  for (const px of [-0.08, 0, 0.08]) K.add(chrome, G.box(0.04, 0.014, 0.12, 0.006), px, 0.055, zF - 0.06, 0.08);
  K.build(g);
  const keys = keyboardKeys({ low: 21, count: 88, topY: 0.73, backZ: zF - 0.2, whiteLen: 0.2, blackLen: 0.14 });
  g.add(keys.mesh);
  const benchZ = S.d / 2 - 0.2;
  const bench = pianoBench('modern', 0); bench.position.set(0, 0, benchZ); g.add(bench);
  return finish(g, {
    footprint: [bw + 0.04, S.d - 0.6],
    anchors: { seat: { x: 0, y: 0.5, z: benchZ, yaw: PI } },
    parts: { keys: keys.mesh, display: scr },
    pressKey: keys.press,
    keyRange: [keys.low, keys.high],
  });
}

// ------------------------------------------------------------------ guitars
const BODY = {
  strat: [[0, -0.24], [0.12, -0.225], [0.16, -0.15], [0.155, -0.06], [0.12, 0.0], [0.13, 0.06], [0.15, 0.13], [0.125, 0.205], [0.095, 0.21], [0.07, 0.165], [0.03, 0.14], [-0.03, 0.14], [-0.06, 0.2], [-0.09, 0.255], [-0.13, 0.225], [-0.15, 0.12], [-0.12, 0.02], [-0.15, -0.07], [-0.16, -0.16], [-0.12, -0.225]],
  lp: [[0, -0.245], [0.12, -0.23], [0.17, -0.15], [0.165, -0.05], [0.12, 0.03], [0.12, 0.09], [0.095, 0.145], [0.06, 0.15], [0.045, 0.115], [0.028, 0.15], [-0.03, 0.165], [-0.09, 0.175], [-0.13, 0.135], [-0.13, 0.06], [-0.15, -0.03], [-0.17, -0.13], [-0.13, -0.22]],
  headless: [[0, -0.2], [0.13, -0.17], [0.15, -0.08], [0.11, 0.0], [0.13, 0.1], [0.095, 0.17], [0.035, 0.125], [-0.03, 0.125], [-0.07, 0.22], [-0.12, 0.18], [-0.12, 0.05], [-0.15, -0.08], [-0.11, -0.18]],
  dread: symPts([[0, -0.255], [0.13, -0.24], [0.195, -0.17], [0.2, -0.08], [0.15, 0.02], [0.135, 0.07], [0.15, 0.15], [0.135, 0.22], [0.07, 0.252], [0, 0.256]]),
  classical: symPts([[0, -0.245], [0.12, -0.23], [0.18, -0.16], [0.18, -0.07], [0.13, 0.03], [0.12, 0.08], [0.14, 0.16], [0.12, 0.22], [0.06, 0.245], [0, 0.25]]),
  jumboCut: [[0, -0.27], [0.15, -0.255], [0.215, -0.17], [0.21, -0.07], [0.13, 0.03], [0.12, 0.075], [0.09, 0.11], [0.055, 0.13], [0.045, 0.2], [0.035, 0.262], [-0.07, 0.262], [-0.14, 0.23], [-0.155, 0.16], [-0.125, 0.08], [-0.13, 0.03], [-0.21, -0.07], [-0.215, -0.17], [-0.15, -0.255]],
};

// Builds a guitar in "guitar space": body centre at origin, neck along +Y, top facing +Z.
function guitar(cfg, dirty) {
  const grp = new THREE.Group();
  const K = new Kit(dirty);
  const SK = new Kit(dirty);
  const R = rand(cfg.seed || 3);
  const T = cfg.t / 2; // body half thickness
  const outline = smoothPts(BODY[cfg.body], 120);
  // body
  if (cfg.acoustic) {
    K.add(cfg.backMat, extZ(new THREE.Shape(outline), -T, T - 0.003, 0.004));
    const top = new THREE.Shape(outline); top.holes.push(circlePath(0, cfg.hole[1], cfg.hole[2]));
    K.add(cfg.topMat, extZ(top, T - 0.003, T, 0));
    K.add(MAT.rubber(0x050403), G.cyl(cfg.hole[2], cfg.hole[2], 0.001, 32), 0, cfg.hole[1], T - 0.0026, PI / 2);
    for (const [rr, m] of [[cfg.hole[2] + 0.008, cfg.rosette], [cfg.hole[2] + 0.016, MAT.wood('ebony')], [cfg.hole[2] + 0.024, cfg.rosette]]) {
      const ring = new THREE.Shape(); ring.absarc(0, 0, rr, 0, PI * 2, false); ring.holes.push(circlePath(0, 0, rr - 0.004));
      K.add(m, extZ(ring, T, T + 0.0006, 0, 48), 0, cfg.hole[1], 0);
    }
    const bind = outline.map((p) => [p.x, p.y, T - 0.001]);
    K.add(cfg.binding, G.tube(bind, 0.0032, 160, 6, true));
    K.add(cfg.binding, G.tube(outline.map((p) => [p.x, p.y, -T + 0.002]), 0.0032, 160, 6, true));
  } else {
    K.add(cfg.bodyMat, extZ(new THREE.Shape(outline), -T, T, 0.007));
    if (cfg.carved) {
      K.add(cfg.bodyMat, extZ(new THREE.Shape(offsetPoly(outline, 0.012)), T - 0.004, T + 0.006, 0.006));
      const ring = new THREE.Shape(outline); ring.holes.push(new THREE.Path(offsetPoly(outline, 0.004).reverse()));
      K.add(cfg.binding, extZ(ring, T - 0.006, T + 0.0005));
    }
  }
  const zTop = cfg.acoustic ? T : T + (cfg.carved ? 0.006 : 0);
  // neck + fretboard
  const { yB, scale, yJoin } = cfg;
  const yN = yB + scale;
  const wAt = (y) => cfg.wNut + ((yN - y) / (yN - (yJoin - 0.1))) * (cfg.wJoin - cfg.wNut);
  const nFret = cfg.frets;
  const fretY = (n) => yN - scale * (1 - Math.pow(2, -n / 12));
  const yFbEnd = fretY(nFret) - 0.012;
  const trap = (y0, y1, ww0, ww1) => new THREE.Shape([new V2(-ww0 / 2, y0), new V2(ww0 / 2, y0), new V2(ww1 / 2, y1), new V2(-ww1 / 2, y1)]);
  K.add(cfg.neckMat, extZ(trap(yJoin - 0.06, yN + 0.005, wAt(yJoin - 0.06), cfg.wNut), zTop - 0.012, zTop + 0.012, 0.005));
  K.add(cfg.fbMat, extZ(trap(yFbEnd, yN, wAt(yFbEnd), cfg.wNut), zTop + 0.012, zTop + 0.018, 0.001));
  const fretMat = cfg.fretMat || MAT.metal('chrome');
  for (let n = 1; n <= nFret; n++) { const y = fretY(n); K.add(fretMat, G.box(wAt(y) - 0.002, 0.0022, 0.0018, 0.0008), 0, y, zTop + 0.0189); }
  const dotMat = cfg.dotMat || MAT.plastic(0xf4efe4, { gloss: 0.8 });
  for (const n of [3, 5, 7, 9, 12, 15, 17, 19, 21]) {
    if (n > nFret) continue;
    const y = (fretY(n) + fretY(n - 1)) / 2;
    for (const dx of n === 12 ? [-0.012, 0.012] : [0]) K.add(dotMat, G.cyl(0.0035, 0.0035, 0.001, 12), dx, y, zTop + 0.0182, PI / 2);
  }
  K.add(MAT.porcelain(0xf2ecd8), G.box(cfg.wNut, 0.005, 0.007, 0.001), 0, yN + 0.003, zTop + 0.019);
  // headstock + tuners
  const hw = cfg.hardware;
  if (cfg.head === 'strat') {
    const hs = smoothShape([[-0.022, 0], [-0.03, 0.05], [-0.046, 0.13], [-0.05, 0.175], [-0.035, 0.195], [0.0, 0.185], [0.022, 0.165], [0.034, 0.14], [0.046, 0.12], [0.04, 0.09], [0.024, 0.05], [0.022, 0.0]], 80);
    K.add(cfg.headMat, extZ(hs, zTop - 0.004, zTop + 0.01, 0.003), 0, yN, 0);
    for (let i = 0; i < 6; i++) {
      const y = yN + 0.035 + i * 0.026, x = -0.022 - i * 0.003;
      K.add(hw, G.cyl(0.0045, 0.0045, 0.014, 10), x, y, zTop + 0.016, PI / 2);
      K.add(hw, G.box(0.012, 0.016, 0.006, 0.002), x - 0.03, y, zTop - 0.006);
      K.add(hw, G.rod([x, y, zTop - 0.006], [x - 0.026, y, zTop - 0.006], 0.0022, 6));
    }
  } else if (cfg.head === 'open' || cfg.head === 'acoustic') {
    const hs = smoothShape(symPts([[0, -0.005], [0.024, 0], [0.03, 0.03], [0.044, 0.15], [0.04, 0.185], [0.02, 0.178], [0, 0.19]]), 80);
    K.add(cfg.headMat, extZ(hs, zTop - 0.004, zTop + 0.011, 0.003), 0, yN, 0);
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
      const y = yN + 0.05 + i * 0.042, x = sx * 0.026;
      K.add(hw, G.cyl(0.0045, 0.0045, 0.014, 10), x, y, zTop + 0.017, PI / 2);
      K.add(cfg.buttonMat || hw, G.box(0.016, 0.014, 0.006, 0.003), sx * 0.066, y, zTop - 0.004);
      K.add(hw, G.rod([sx * 0.04, y, zTop - 0.004], [sx * 0.058, y, zTop - 0.004], 0.0025, 6));
    }
  } else if (cfg.head === 'slotted') {
    const hs = rectShape(0.074, 0.19, 0.012, 0, 0.095);
    for (const sx of [-1, 1]) hs.holes.push(new THREE.Path(rectShape(0.016, 0.125, 0.006, sx * 0.016, 0.1).getPoints(8)));
    K.add(cfg.headMat, extZ(hs, zTop - 0.006, zTop + 0.012, 0.002), 0, yN, 0);
    for (let i = 0; i < 3; i++) {
      const y = yN + 0.06 + i * 0.035;
      K.add(MAT.porcelain(0xf2ecd8), G.rod([-0.04, y, zTop + 0.003], [0.04, y, zTop + 0.003], 0.0035, 10));
      for (const sx of [-1, 1]) {
        K.add(hw, G.rod([sx * 0.037, y, zTop + 0.003], [sx * 0.05, y, zTop + 0.003], 0.002, 6));
        K.add(MAT.porcelain(0xf2ecd8), G.cyl(0.008, 0.008, 0.008, 12), sx * 0.056, y, zTop + 0.003, 0, 0, PI / 2);
      }
    }
  } else { // headless cap
    K.add(cfg.headMat, G.box(cfg.wNut + 0.01, 0.03, 0.02, 0.004), 0, yN + 0.016, zTop + 0.008);
  }
  // pickups / bridge / controls
  const strX = (i, w) => (i / 5 - 0.5) * w;
  const bridgeW = cfg.acoustic ? 0.058 : 0.054;
  if (cfg.pickguard) {
    const pg = smoothShape(cfg.pickguard.pts, 64);
    K.add(cfg.pickguard.mat, extZ(pg, zTop + 0.0005, zTop + 0.0025, 0.0008));
  }
  for (const pu of cfg.pickups || []) {
    const pz = zTop + (cfg.pickguard ? 0.0025 : 0);
    if (pu.type === 'single') {
      K.add(pu.mat, G.box(0.072, 0.018, 0.012, 0.006), 0, pu.y, pz + 0.006, 0, 0, pu.a || 0);
      for (let i = 0; i < 6; i++) K.add(MAT.metal('chrome'), G.cyl(0.0022, 0.0022, 0.002, 8), strX(i, 0.052), pu.y + strX(i, 0.052) * Math.sin(pu.a || 0), pz + 0.0125, PI / 2);
    } else {
      if (pu.ring) K.add(pu.ring, G.box(0.088, 0.05, 0.004, 0.006), 0, pu.y, pz + 0.002);
      K.add(pu.mat, G.box(0.072, 0.04, 0.012, 0.004), 0, pu.y, pz + 0.008);
      if (pu.poles) for (let i = 0; i < 6; i++) for (const dy of [-0.009, 0.009]) K.add(pu.poles, G.cyl(0.0024, 0.0024, 0.002, 8), strX(i, 0.05), pu.y + dy, pz + 0.0145, PI / 2);
    }
  }
  if (cfg.acoustic) {
    K.add(cfg.bridgeMat, G.box(0.15, 0.03, 0.008, 0.004), 0, yB - 0.006, zTop + 0.004);
    K.add(MAT.porcelain(0xf2ecd8), G.box(0.075, 0.003, 0.008, 0.001), 0, yB, zTop + 0.01);
    if (!cfg.tieBlock) for (let i = 0; i < 6; i++) K.add(MAT.porcelain(0xf2ecd8), G.cyl(0.0028, 0.0028, 0.004, 8), strX(i, 0.054), yB - 0.014, zTop + 0.009, PI / 2);
  } else if (cfg.bridge === 'trem') {
    K.add(hw, G.box(0.074, 0.042, 0.004, 0.002), 0, yB - 0.012, zTop + 0.0045);
    for (let i = 0; i < 6; i++) K.add(hw, G.box(0.008, 0.012, 0.007, 0.002), strX(i, bridgeW), yB, zTop + 0.008);
    K.add(hw, G.bent([[0.03, yB - 0.03, zTop + 0.004], [0.05, yB - 0.03, zTop + 0.012], [0.085, yB - 0.08, zTop + 0.014]], 0.0018, 0.01));
  } else if (cfg.bridge === 'tom') {
    K.add(hw, G.box(0.08, 0.01, 0.01, 0.003), 0, yB, zTop + 0.009);
    K.add(hw, G.box(0.086, 0.012, 0.012, 0.005), 0, yB - 0.05, zTop + 0.007);
    for (const sx of [-1, 1]) K.add(hw, G.cyl(0.004, 0.004, 0.014, 10), sx * 0.04, yB, zTop + 0.005, PI / 2);
  } else { // headless bridge with rear tuners
    K.add(hw, G.box(0.07, 0.05, 0.01, 0.003), 0, yB - 0.015, zTop + 0.005);
    for (let i = 0; i < 6; i++) K.add(hw, G.cyl(0.0035, 0.0035, 0.018, 8), strX(i, 0.05), yB - 0.05, zTop + 0.006, 0, 0, 0);
  }
  for (const [kx, ky] of cfg.knobs || []) {
    K.add(cfg.knobMat, G.cyl(0.009, 0.0105, 0.015, 18), kx, ky, zTop + 0.008, PI / 2);
  }
  if (cfg.switchPos) K.add(MAT.porcelain(0xf2ecd8), G.cyl(0.004, 0.003, 0.02, 10), cfg.switchPos[0], cfg.switchPos[1], zTop + 0.012, PI / 2 - 0.3);
  // strings (snapped when damaged)
  const zN = zTop + 0.0215, zBr = zTop + (cfg.acoustic ? 0.011 : 0.012);
  const strMat = cfg.nylon ? MAT.plastic(0xf5f0e2, { gloss: 0.9 }) : MAT.metal('chrome');
  for (let i = 0; i < 6; i++) {
    const xb = strX(i, bridgeW), xn = strX(i, cfg.wNut - 0.008);
    const r = 0.00045 + (5 - i) * 0.00012;
    if (cfg.snapped && cfg.snapped.includes(i)) {
      const cy = yB + 0.06 + R() * 0.05;
      SK.add(strMat, G.tube([[xb, yB, zBr], [xb + 0.005, (yB + cy) / 2, zBr + 0.01], [xb + 0.03 * (R() - 0.5), cy, zBr + 0.04], [xb + 0.05 * (R() - 0.5), cy - 0.04, zBr + 0.07]], r, 20, 4));
      const hy = yN - 0.05 - R() * 0.05;
      SK.add(strMat, G.tube([[xn, yN, zN], [xn, hy, zN + 0.005], [xn + 0.04 * (R() - 0.5), hy - 0.05, zN + 0.04], [xn + 0.03 * (R() - 0.5), hy - 0.02, zN + 0.08]], r, 20, 4));
      continue;
    }
    SK.add(strMat, G.rod([xb, yB, zBr], [xn, yN, zN], r, 5));
  }
  K.build(grp);
  const strings = new THREE.Group();
  SK.build(strings, { cast: false });
  grp.add(strings);
  return { group: grp, strings, yN, yTop: yN + 0.19, yBottom: Math.min(...outline.map((p) => p.y)), zBack: -T };
}

function guitarStand(K, style, cradleZ, neck) {
  const rub = MAT.rubber(0x1a1a1a);
  if (style === 'wood') {
    const wood = MAT.wood('walnut', { finish: 'satin' });
    for (const sx of [-1, 1]) {
      K.add(wood, G.rod([sx * 0.2, 0.01, -0.26], [sx * 0.035, neck.y - 0.03, neck.z - 0.03], 0.016, 12));
      K.add(wood, G.rod([sx * 0.2, 0.03, -0.26], [sx * 0.12, 0.03, cradleZ + 0.02], 0.014, 12));
      K.add(MAT.rubber(0x2a2a2a), G.cyl(0.018, 0.018, 0.012, 12), sx * 0.2, 0.006, -0.26);
    }
    K.add(wood, G.box(0.3, 0.05, 0.05, 0.012), 0, 0.085, cradleZ + 0.02);
    K.add(MAT.fabric(0x2c3b2f, { weave: 'velvet' }), G.box(0.3, 0.008, 0.055, 0.003), 0, 0.112, cradleZ + 0.02);
    K.add(wood, G.rod([-0.12, 0.03, cradleZ + 0.02], [0.12, 0.03, cradleZ + 0.02], 0.012));
    K.add(wood, G.box(0.1, 0.035, 0.035, 0.01), 0, neck.y - 0.03, neck.z - 0.03);
    K.add(MAT.fabric(0x2c3b2f, { weave: 'velvet' }), G.box(0.06, 0.01, 0.04, 0.004), 0, neck.y - 0.01, neck.z - 0.02);
    return;
  }
  const m = style === 'chrome' ? MAT.metal('chrome') : MAT.metal('blackSteel');
  const hub = [0, 0.14, -0.13];
  K.add(m, G.rod(hub, [0, neck.y - 0.04, neck.z - 0.04], 0.011));
  for (const a of [PI * 0.25, PI * 0.75, PI * 1.5]) {
    const lx = Math.cos(a) * 0.26, lz = -0.13 + Math.sin(a) * 0.22;
    K.add(m, G.bent([hub, [lx * 0.5, 0.06, -0.13 + (lz + 0.13) * 0.5], [lx, 0.012, lz]], 0.008, 0.05));
    K.add(rub, G.sph(0.014, 10, 8), lx, 0.012, lz);
  }
  for (const sx of [-1, 1]) {
    K.add(m, G.bent([hub, [sx * 0.1, 0.07, cradleZ - 0.06], [sx * 0.1, 0.07, cradleZ + 0.03], [sx * 0.1, 0.11, cradleZ + 0.05]], 0.008, 0.03));
    K.add(rub, G.cyl(0.013, 0.013, 0.07, 12), sx * 0.1, 0.075, cradleZ, PI / 2);
  }
  K.add(rub, G.bent([[-0.035, neck.y + 0.02, neck.z - 0.03], [-0.035, neck.y - 0.03, neck.z - 0.03], [0.035, neck.y - 0.03, neck.z - 0.03], [0.035, neck.y + 0.02, neck.z - 0.03]], 0.008, 0.025));
}

const ELECTRIC = [
  {
    id: 'eguitar-classic', name: 'Heritage Single-Cut', style: 'Classic', theme: 'classic',
    material: 'Carved maple top, mahogany neck, rosewood board', color: 'Cherry Sunburst', colorHex: '#8f2a1c',
    description: 'A carved-top single-cutaway with twin humbuckers, cream binding and a warm sustaining voice.',
    variants: [{ id: 'cherry', name: 'Cherry Sunburst', swatch: '#8f2a1c' }, { id: 'goldtop', name: 'Goldtop', swatch: '#b8953e' }, { id: 'ebony', name: 'Ebony Custom', swatch: '#111111' }],
    cfg: (v) => ({
      body: 'lp', t: 0.05, carved: true, bodyMat: v === 'goldtop' ? MAT.paint(0xb8953e, { gloss: 0.9 }) : v === 'ebony' ? MAT.paint(0x0c0c0c, { gloss: 0.92 }) : MAT.wood('cherry', { finish: 'gloss' }),
      binding: MAT.plastic(0xefe6cf, { gloss: 0.6 }), neckMat: MAT.wood('cherry', { finish: 'gloss' }), fbMat: MAT.wood('ebony'), headMat: MAT.paint(0x0c0c0c, { gloss: 0.9 }),
      hardware: v === 'ebony' ? MAT.metal('gold') : MAT.metal('chrome'), buttonMat: MAT.plastic(0xe8e1c8, { gloss: 0.6 }), head: 'open',
      yB: -0.12, scale: 0.628, yJoin: 0.15, wNut: 0.043, wJoin: 0.057, frets: 22, bridge: 'tom',
      pickups: [{ type: 'hum', y: -0.085, mat: MAT.metal(v === 'ebony' ? 'gold' : 'chrome'), ring: MAT.plastic(0xefe6cf, { gloss: 0.5 }) }, { type: 'hum', y: 0.045, mat: MAT.metal(v === 'ebony' ? 'gold' : 'chrome'), ring: MAT.plastic(0xefe6cf, { gloss: 0.5 }) }],
      knobs: [[0.07, -0.13], [0.115, -0.11], [0.08, -0.18], [0.125, -0.16]], knobMat: MAT.metal('gold'), switchPos: [-0.1, 0.1],
    }),
    stand: 'wood',
  },
  {
    id: 'eguitar-modern', name: 'Studio Double-Cut', style: 'Modern', theme: 'modern',
    material: 'Alder body, maple neck, three single coils', color: 'Lake Blue', colorHex: '#2a6f9a',
    description: 'A contoured double-cutaway with a tremolo bridge, mint pickguard and bright, glassy single-coil tone.',
    variants: [{ id: 'blue', name: 'Lake Blue', swatch: '#2a6f9a' }, { id: 'red', name: 'Fiesta Red', swatch: '#c8312a' }, { id: 'white', name: 'Olympic White', swatch: '#eeeadf' }],
    cfg: (v) => ({
      body: 'strat', t: 0.045, bodyMat: MAT.paint({ blue: 0x2a6f9a, red: 0xc8312a, white: 0xeeeadf }[v] ?? 0x2a6f9a, { gloss: 0.92 }),
      neckMat: MAT.wood('ash', { finish: 'gloss' }), fbMat: MAT.wood('ash', { finish: 'gloss' }), headMat: MAT.wood('ash', { finish: 'gloss' }),
      dotMat: MAT.plastic(0x1a1a1a), hardware: MAT.metal('chrome'), head: 'strat',
      yB: -0.115, scale: 0.648, yJoin: 0.14, wNut: 0.042, wJoin: 0.056, frets: 22, bridge: 'trem',
      pickguard: { mat: MAT.plastic(v === 'white' ? 0x161616 : 0xf3f0e6, { gloss: 0.6 }), pts: [[-0.03, 0.135], [0.04, 0.135], [0.08, 0.115], [0.1, 0.05], [0.11, -0.04], [0.09, -0.13], [0.035, -0.165], [-0.02, -0.13], [-0.05, -0.08], [-0.07, 0.0], [-0.11, 0.05], [-0.12, 0.1], [-0.085, 0.13]] },
      pickups: [{ type: 'single', y: -0.07, a: 0.12, mat: MAT.plastic(0xf4f1e8, { gloss: 0.5 }) }, { type: 'single', y: -0.01, mat: MAT.plastic(0xf4f1e8, { gloss: 0.5 }) }, { type: 'single', y: 0.045, mat: MAT.plastic(0xf4f1e8, { gloss: 0.5 }) }],
      knobs: [[0.06, -0.07], [0.075, -0.11], [0.085, -0.15]], knobMat: MAT.plastic(0xf4f1e8, { gloss: 0.5 }), switchPos: [0.075, -0.035],
    }),
    stand: 'black',
  },
  {
    id: 'eguitar-premium', name: 'Atelier Headless', style: 'Contemporary', theme: 'contemporary',
    material: 'Roasted walnut, ebony board, stainless frets', color: 'Natural Walnut', colorHex: '#6b4a32',
    description: 'An ergonomic headless instrument with an angular chambered body and black hardware.',
    variants: [{ id: 'walnut', name: 'Natural Walnut', swatch: '#6b4a32' }, { id: 'satin', name: 'Satin Black', swatch: '#161616' }, { id: 'ocean', name: 'Ocean Burst', swatch: '#1e4f66' }],
    cfg: (v) => ({
      body: 'headless', t: 0.042, bodyMat: v === 'satin' ? MAT.paint(0x161616, { gloss: 0.35 }) : v === 'ocean' ? MAT.paint(0x1e4f66, { gloss: 0.92 }) : MAT.wood('walnut', { finish: 'gloss' }),
      neckMat: MAT.wood('smokedOak', { finish: 'satin' }), fbMat: MAT.wood('ebony'), headMat: MAT.metal('blackSteel'), fretMat: MAT.metal('brushedSteel'),
      dotMat: MAT.metal('aluminium'), hardware: MAT.metal('blackSteel'), head: 'headless',
      yB: -0.13, scale: 0.648, yJoin: 0.12, wNut: 0.042, wJoin: 0.055, frets: 24, bridge: 'headless',
      pickups: [{ type: 'hum', y: -0.085, mat: MAT.wood('ebony') }, { type: 'hum', y: 0.03, mat: MAT.wood('ebony') }],
      knobs: [[0.075, -0.1], [0.09, -0.14]], knobMat: MAT.metal('blackSteel'),
    }),
    stand: 'chrome',
  },
];

const ACOUSTIC = [
  {
    id: 'aguitar-classic', name: 'Concert Classical', style: 'Classic', theme: 'classic',
    material: 'Cedar top, rosewood back, nylon strings', color: 'Cedar', colorHex: '#a06a3c',
    description: 'A Spanish-style nylon-string guitar with a slotted headstock and mosaic rosette.',
    cfg: () => ({
      acoustic: true, nylon: true, body: 'classical', t: 0.095, hole: [0, 0.075, 0.042], topMat: MAT.wood('teak', { finish: 'gloss' }), backMat: MAT.wood('walnut', { finish: 'gloss' }),
      rosette: MAT.wood('ash'), binding: MAT.wood('ash', { finish: 'gloss' }), neckMat: MAT.wood('cherry', { finish: 'satin' }), fbMat: MAT.wood('ebony'), headMat: MAT.wood('walnut', { finish: 'gloss' }),
      hardware: MAT.metal('gold'), head: 'slotted', yB: -0.13, scale: 0.65, yJoin: 0.25, wNut: 0.052, wJoin: 0.062, frets: 19, bridgeMat: MAT.wood('walnut'), tieBlock: true, dotMat: MAT.wood('ebony'),
    }),
    stand: 'wood',
  },
  {
    id: 'aguitar-modern', name: 'Dreadnought Studio', style: 'Modern', theme: 'modern',
    material: 'Sitka spruce top, mahogany back', color: 'Natural', colorHex: '#d2bb97',
    description: 'A big-bodied steel-string dreadnought with tortoise guard and black binding.',
    variants: [{ id: 'natural', name: 'Natural', swatch: '#d2bb97' }, { id: 'burst', name: 'Tobacco Burst', swatch: '#6b3f22' }, { id: 'black', name: 'Gloss Black', swatch: '#111111' }],
    cfg: (v) => ({
      acoustic: true, body: 'dread', t: 0.105, hole: [0, 0.1, 0.05],
      topMat: v === 'burst' ? MAT.wood('teak', { finish: 'gloss' }) : v === 'black' ? MAT.paint(0x0d0d0d, { gloss: 0.92 }) : MAT.wood('whiteOak', { finish: 'gloss' }),
      backMat: v === 'black' ? MAT.paint(0x0d0d0d, { gloss: 0.92 }) : MAT.wood('cherry', { finish: 'gloss' }), rosette: MAT.plastic(0x111111),
      binding: v === 'black' ? MAT.plastic(0xefe6cf, { gloss: 0.6 }) : MAT.plastic(0x111111, { gloss: 0.6 }), neckMat: MAT.wood('cherry', { finish: 'satin' }), fbMat: MAT.wood('ebony'), headMat: MAT.paint(0x0d0d0d, { gloss: 0.9 }),
      hardware: MAT.metal('chrome'), head: 'acoustic', yB: -0.13, scale: 0.645, yJoin: 0.256, wNut: 0.043, wJoin: 0.056, frets: 20, bridgeMat: MAT.wood('ebony'),
      pickguard: { mat: MAT.plastic(0x4a2614, { gloss: 0.8 }), pts: [[0.06, 0.06], [0.1, 0.1], [0.135, 0.06], [0.14, -0.02], [0.1, -0.06], [0.06, -0.02], [0.05, 0.02]] },
    }),
    stand: 'black',
  },
  {
    id: 'aguitar-premium', name: 'Koa Cutaway Jumbo', style: 'Luxury', theme: 'contemporary',
    material: 'Figured koa, abalone rosette, gold tuners', color: 'Koa', colorHex: '#a06a3c',
    description: 'A grand jumbo cutaway in figured koa with an abalone rosette and gold hardware.',
    cfg: () => ({
      acoustic: true, body: 'jumboCut', t: 0.11, hole: [0, 0.1, 0.05], topMat: MAT.wood('teak', { finish: 'gloss' }), backMat: MAT.wood('teak', { finish: 'gloss' }),
      rosette: MAT.metal('aluminium'), binding: MAT.plastic(0xefe6cf, { gloss: 0.7 }), neckMat: MAT.wood('cherry', { finish: 'gloss' }), fbMat: MAT.wood('ebony'), headMat: MAT.wood('teak', { finish: 'gloss' }),
      hardware: MAT.metal('gold'), head: 'acoustic', yB: -0.14, scale: 0.648, yJoin: 0.262, wNut: 0.044, wJoin: 0.056, frets: 20, bridgeMat: MAT.wood('ebony'), dotMat: MAT.metal('aluminium'),
    }),
    stand: 'chrome',
  },
];

function guitarOnStand(slot, cfg, standStyle, damaged) {
  const g = new THREE.Group();
  const dirty = damaged ? 0.7 : 0;
  const built = guitar({ ...cfg, snapped: damaged ? [0, 2, 3] : null }, dirty);
  const body = built.group;
  const lean = damaged ? -0.42 : -0.17;
  const y0 = 0.1 - built.yBottom * Math.cos(lean);
  const z0 = 0.06;
  body.position.set(0, y0, z0);
  body.rotation.x = lean;
  if (damaged) { body.rotation.z = 0.12; body.position.set(0.04, y0 - 0.06, 0.12); }
  g.add(body);
  const neckLocal = new V3(0, built.yN - 0.13, built.zBack);
  body.updateMatrix();
  const neck = neckLocal.applyMatrix4(body.matrix);
  const K = new Kit(dirty);
  guitarStand(K, standStyle, z0 + Math.sin(-lean) * 0 + (built.zBack + 0.01), damaged ? { y: neck.y + 0.12, z: neck.z + 0.1 } : neck);
  K.build(g);
  if (damaged) { g.children[g.children.length - 1].rotation.y = 0.3; }
  return finish(g, {
    footprint: [0.5, 0.5],
    anchors: { use: { x: 0, y: 0, z: 0.7, yaw: PI } },
    parts: { body, strings: built.strings },
  });
}

// ------------------------------------------------------------------ drums
function drumShell(r, depth, cfg, dirty, { torn = false, lugs = 8, reso = true, port = false } = {}) {
  const grp = new THREE.Group();
  const K = new Kit(dirty);
  K.add(cfg.wrap, G.cyl(r, r, depth, 40, true));
  if (cfg.inner) K.add(cfg.inner, G.cyl(r - 0.004, r - 0.004, depth - 0.004, 40, true));
  // heads
  if (torn) {
    const s = new THREE.Shape(); s.absarc(0, 0, r - 0.002, 0, PI * 2, false);
    const R = rand(Math.round(r * 1000));
    const hole = [];
    for (let i = 0; i < 14; i++) { const a = (i / 14) * PI * 2; const rr = r * (0.35 + R() * 0.3); hole.push(new V2(r * 0.12 + Math.cos(a) * rr, Math.sin(a) * rr)); }
    s.holes.push(new THREE.Path(hole.reverse()));
    K.add(cfg.head, extY(s, depth / 2 - 0.001, depth / 2 + 0.001, 0, 40));
  } else K.add(cfg.head, G.cyl(r - 0.002, r - 0.002, 0.002, 40), 0, depth / 2, 0);
  if (reso) {
    if (port) {
      const s = new THREE.Shape(); s.absarc(0, 0, r - 0.002, 0, PI * 2, false); s.holes.push(circlePath(r * 0.45, -r * 0.3, r * 0.2));
      K.add(cfg.reso || cfg.head, extY(s, -depth / 2 - 0.001, -depth / 2 + 0.001, 0, 40));
      if (cfg.logo) K.add(cfg.logo, G.cyl(r * 0.32, r * 0.32, 0.002, 32), -r * 0.15, -depth / 2 - 0.0015, r * 0.15);
    } else K.add(cfg.reso || cfg.head, G.cyl(r - 0.002, r - 0.002, 0.002, 40), 0, -depth / 2, 0);
  }
  // hoops, lugs, tension rods
  for (const sy of [-1, 1]) {
    K.add(cfg.hoop, G.tor(r + 0.003, 0.0065, 8, 48), 0, sy * (depth / 2 + 0.002), 0, PI / 2);
    for (let i = 0; i < lugs; i++) {
      const a = (i / lugs) * PI * 2 + PI / lugs;
      K.add(cfg.hoop, G.rod([Math.cos(a) * (r + 0.007), sy * (depth / 2 - 0.012), Math.sin(a) * (r + 0.007)], [Math.cos(a) * (r + 0.007), sy * (depth / 2 + 0.008), Math.sin(a) * (r + 0.007)], 0.0028, 6));
    }
  }
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * PI * 2 + PI / lugs;
    const lugH = Math.min(0.07, depth * 0.45);
    K.add(cfg.lug || cfg.hoop, G.box(0.016, lugH, 0.014, 0.006), Math.cos(a) * (r + 0.006), 0, Math.sin(a) * (r + 0.006), 0, -a, 0);
  }
  K.build(grp);
  return grp;
}

function cymbalGeo(R, cup = 0.03) {
  return G.lathe([[0, cup + 0.003], [0.02, cup], [0.045, cup * 0.75], [0.06, cup * 0.3], [R * 0.6, 0.005], [R, -0.004], [R, -0.007], [R * 0.6, 0.002], [0.06, cup * 0.22], [0.045, cup * 0.6], [0.02, cup - 0.005], [0, cup - 0.002]], 48);
}

function tripod(K, m, x, z, hubY, r = 0.27, rot = 0) {
  for (let i = 0; i < 3; i++) {
    const a = rot + (i / 3) * PI * 2;
    K.add(m, G.rod([x, hubY, z], [x + Math.cos(a) * r, 0.015, z + Math.sin(a) * r], 0.008, 8));
    K.add(m, G.rod([x, hubY - 0.12, z], [x + Math.cos(a) * r * 0.55, 0.11, z + Math.sin(a) * r * 0.55], 0.005, 6));
    K.add(MAT.rubber(), G.sph(0.013, 8, 6), x + Math.cos(a) * r, 0.013, z + Math.sin(a) * r);
  }
}

const DRUM_CFG = [
  { // classic jazz kit
    wrap: () => MAT.plastic(0xf1ede3, { gloss: 0.85 }), inner: () => MAT.wood('whiteOak'), hoop: () => MAT.metal('chrome'), head: () => MAT.plastic(0xeeeae0, { gloss: 0.1 }),
    reso: () => MAT.plastic(0xeeeae0, { gloss: 0.1 }), logo: () => MAT.paint(0x1c2f5a, { gloss: 0.3 }), cym: () => MAT.metal('brass'), rug: 0x6b2b2b,
    kick: [0.255, 0.36], snare: [0.178, 0.13], rack: [[0.165, 0.2, 0, 0.82, 0.04]], floors: [[0.2, 0.36, -0.52, -0.2], [0.18, 0.32, -0.88, 0.1]], crash: 0.22, ride: 0.26,
  },
  { // modern rock kit
    wrap: (v) => MAT.paint({ black: 0x0f1012, wine: 0x5a0f1c, ocean: 0x123a5a }[v] ?? 0x0f1012, { gloss: 0.92 }), inner: () => MAT.wood('ash'), hoop: () => MAT.metal('blackSteel'), lug: () => MAT.metal('chrome'),
    head: () => MAT.plastic(0xeeeae0, { gloss: 0.1 }), reso: () => MAT.plastic(0x111111, { gloss: 0.5 }), logo: () => MAT.plastic(0xd0d0d0, { gloss: 0.5 }), cym: () => MAT.metal('bronze'), rug: 0x2b2d31,
    kick: [0.28, 0.45], snare: [0.178, 0.165], rack: [[0.13, 0.2, 0.15, 0.84, 0.03], [0.15, 0.22, -0.17, 0.84, 0.03]], floors: [[0.2, 0.4, -0.55, -0.2]], crash: 0.23, ride: 0.27,
  },
  { // premium acrylic kit
    wrap: () => MAT.glass({ tint: 0x9fb6c8, opacity: 0.45 }), hoop: () => MAT.metal('gold'), head: () => MAT.plastic(0xf4f1ea, { gloss: 0.1 }),
    reso: () => MAT.glass({ tint: 0xdfe6ea, opacity: 0.35 }), cym: () => MAT.metal('gold'), rug: 0x1f2a33, snareShell: () => MAT.metal('brass'), glow: true,
    kick: [0.3, 0.5], snare: [0.178, 0.14], rack: [[0.13, 0.2, 0.15, 0.86, 0.04], [0.15, 0.22, -0.17, 0.86, 0.04]], floors: [[0.2, 0.4, -0.55, -0.2], [0.23, 0.42, -0.92, 0.06]], crash: 0.24, ride: 0.28,
  },
];

function drumKit(slot, idx, variant, damaged) {
  const S = sz(slot, 2.2, 1.9, 1.5);
  const C = DRUM_CFG[idx];
  const dirty = damaged ? 0.72 : 0;
  const cfg = { wrap: C.wrap(variant), inner: C.inner?.(), hoop: C.hoop(), lug: C.lug?.(), head: C.head(), reso: C.reso?.(), logo: C.logo?.() };
  const g = new THREE.Group();
  const K = new Kit(dirty);
  const hw = cfg.hoop.name === undefined ? cfg.hoop : cfg.hoop;
  const stand = idx === 2 ? MAT.metal('gold') : idx === 1 ? MAT.metal('blackSteel') : MAT.metal('chrome');
  const cymMat = C.cym();
  // drum rug
  K.add(MAT.carpet(C.rug), G.box(Math.min(S.w, 2.1), 0.012, Math.min(S.d, 1.8), 0.005), 0, 0.006, 0);
  const pads = {};
  const add = (name, obj) => { pads[name] = obj; g.add(obj); return obj; };
  // kick
  const [kr, kd] = C.kick;
  const kick = drumShell(kr, kd, cfg, dirty, { lugs: 10, port: true, torn: false });
  kick.rotation.x = PI / 2;
  const kickG = new THREE.Group(); kickG.add(kick); kickG.position.set(0, kr + 0.015, 0.15);
  add('kick', kickG);
  if (C.glow && !damaged) { const ring = new THREE.Mesh(prep(G.tor(kr * 0.6, 0.01, 8, 48)), MAT.emissive(0x7fd6ff, 2.2)); ring.position.z = 0; kickG.add(ring); }
  for (const sx of [-1, 1]) K.add(stand, G.rod([sx * (kr - 0.02), 0.2, 0.32], [sx * (kr + 0.12), 0.012, 0.42], 0.007, 8));
  const backZ = 0.15 - kd / 2;
  // kick pedal + beater
  K.add(stand, G.box(0.1, 0.012, 0.26, 0.004), 0, 0.045, backZ - 0.17, -0.18);
  K.add(stand, G.box(0.14, 0.02, 0.06, 0.004), 0, 0.012, backZ - 0.03);
  for (const sx of [-1, 1]) K.add(stand, G.rod([sx * 0.06, 0.02, backZ - 0.03], [sx * 0.06, 0.2, backZ - 0.04], 0.007, 8));
  K.add(stand, G.rod([0, 0.18, backZ - 0.04], [0, kr + 0.03, backZ - 0.015], 0.004, 6));
  K.add(MAT.fabric(0xe8e2d4, { weave: 'wool' }), G.cyl(0.03, 0.03, 0.03, 16), 0, kr + 0.03, backZ - 0.01, PI / 2);
  // snare on stand
  const [sr, sd] = C.snare;
  const snareCfg = C.snareShell ? { ...cfg, wrap: C.snareShell() } : cfg;
  const snare = drumShell(sr, sd, snareCfg, dirty, { lugs: 10, torn: damaged });
  const snareG = new THREE.Group(); snareG.add(snare); snareG.position.set(0.25, 0.64, -0.3); snare.rotation.x = -0.12;
  add('snare', snareG);
  tripod(K, stand, 0.25, -0.3, 0.3, 0.24, 0.4);
  K.add(stand, G.rod([0.25, 0.3, -0.3], [0.25, 0.64 - sd / 2 - 0.02, -0.3], 0.01));
  for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2; K.add(stand, G.rod([0.25, 0.64 - sd / 2 - 0.02, -0.3], [0.25 + Math.cos(a) * sr * 0.8, 0.64 - sd / 2 - 0.005, -0.3 + Math.sin(a) * sr * 0.8], 0.005, 6)); }
  // rack toms on the kick mount
  const toms = [];
  K.add(stand, G.rod([0, kr * 2 + 0.01, 0.15], [0, 0.66, 0.08], 0.012));
  C.rack.forEach(([r, d, x, y, z], i) => {
    const t = drumShell(r, d, cfg, dirty, { lugs: 6, torn: damaged && i === 0 });
    const tg = new THREE.Group(); tg.add(t); tg.position.set(x, y, z); t.rotation.set(-0.38, 0, -x * 0.9);
    toms.push(tg); g.add(tg);
    K.add(stand, G.rod([0, 0.66, 0.08], [x * 0.75, y - d / 2 + 0.02, z + 0.04], 0.008, 8));
  });
  // floor toms
  const floors = C.floors.map(([r, d, x, z], i) => {
    const t = drumShell(r, d, cfg, dirty, { lugs: 8, torn: damaged && i === 0 });
    const tg = new THREE.Group(); tg.add(t); tg.position.set(x, 0.62 - d / 2, z); g.add(tg);
    for (let k = 0; k < 3; k++) { const a = (k / 3) * PI * 2 + 0.5; K.add(stand, G.rod([x + Math.cos(a) * (r + 0.012), 0.62 - d * 0.25, z + Math.sin(a) * (r + 0.012)], [x + Math.cos(a) * (r + 0.07), 0.012, z + Math.sin(a) * (r + 0.07)], 0.006, 8)); }
    return tg;
  });
  pads.tom1 = toms[0];
  pads.tom2 = toms[1] || floors[1];
  pads.floorTom = floors[0];
  // cymbals
  const cymbal = (R) => { const cg = new THREE.Group(); const CK = new Kit(dirty); CK.add(cymMat, cymbalGeo(R)); CK.add(MAT.fabric(0x8a1d1d, { weave: 'wool' }), G.cyl(0.018, 0.018, 0.012, 12), 0, 0.04, 0); CK.add(stand, G.cyl(0.004, 0.004, 0.08, 8)); CK.build(cg); return cg; };
  const cymStand = (bx, bz, top, at, R, name, tilt) => {
    tripod(K, stand, bx, bz, 0.32, 0.3, bx);
    const mid = [bx, Math.min(top - 0.15, 1.0), bz];
    K.add(stand, G.rod([bx, 0.32, bz], mid, 0.011));
    K.add(stand, G.rod(mid, [at[0], at[1] - 0.04, at[2]], 0.008));
    K.add(stand, G.cyl(0.02, 0.02, 0.04, 12), mid[0], mid[1], mid[2]);
    const c = cymbal(R); c.position.set(at[0], at[1], at[2]); c.rotation.set(tilt[0], 0, tilt[1]);
    c.userData.base = [tilt[0], tilt[1]];
    add(name, c);
  };
  const crashAt = [0.62, 1.28, 0.22], rideAt = [-0.68, 1.12, 0.22];
  if (!damaged) {
    cymStand(0.72, 0.05, crashAt[1], crashAt, C.crash, 'crash', [-0.25, -0.2]);
    cymStand(-0.8, 0.0, rideAt[1], rideAt, C.ride, 'ride', [-0.2, 0.15]);
  } else {
    // toppled crash stand lying across the rug; ride cymbal fallen on the floor
    K.add(stand, G.rod([0.85, 0.03, -0.2], [0.35, 0.03, 0.75], 0.011));
    for (const a of [0.4, 1.2, 2.1]) K.add(stand, G.rod([0.85, 0.03, -0.2], [0.85 + Math.cos(a) * 0.22, 0.18, -0.2 + Math.sin(a) * 0.1], 0.008, 8));
    const c1 = cymbal(C.crash); c1.position.set(0.4, 0.06, 0.72); c1.rotation.set(1.3, 0, 0.4); g.add(c1);
    const c2 = cymbal(C.ride); c2.position.set(-0.75, 0.012, 0.35); c2.rotation.set(PI, 0, 0.05); g.add(c2);
    pads.crash = c1; pads.ride = c2;
  }
  // hi-hat
  const hx = 0.56, hz = -0.24;
  tripod(K, stand, hx, hz, 0.32, 0.26, 1.1);
  K.add(stand, G.rod([hx, 0.32, hz], [hx, 0.92, hz], 0.012));
  K.add(stand, G.rod([hx, 0.92, hz], [hx, 1.0, hz], 0.004, 6));
  K.add(stand, G.box(0.09, 0.012, 0.24, 0.004), hx, 0.05, hz - 0.18, -0.15);
  const hatBottom = cymbal(0.18); hatBottom.position.set(hx, 0.9, hz); hatBottom.rotation.x = PI; g.add(hatBottom);
  const hat = cymbal(0.18); hat.position.set(hx, 0.925, hz); hat.userData.base = [0, 0];
  if (damaged) { hat.position.set(hx + 0.2, 0.02, hz - 0.35); hat.rotation.set(0.1, 0, 0.08); }
  add('hat', hat);
  // throne
  const tz = -0.62, th = damaged ? 0.4 : 0.55;
  const throne = sub(dirty, (TK) => {
    TK.add(MAT.leather(0x121212), G.lathe([[0, 0], [0.17, 0], [0.188, 0.03], [0.182, 0.07], [0.13, 0.092], [0, 0.098]], 40), 0, 0.455, 0);
    TK.add(stand, G.cyl(0.15, 0.15, 0.02, 32), 0, 0.445, 0);
    TK.add(stand, G.rod([0, 0.3, 0], [0, 0.445, 0], 0.016));
    tripod(TK, stand, 0, 0, 0.3, 0.27, 0.3);
  });
  throne.position.set(0, 0, tz);
  if (damaged) { throne.rotation.set(0, 0.6, PI / 2 - 0.1); throne.position.set(-0.35, 0.18, tz - 0.05); }
  g.add(throne);
  K.build(g);
  // hit animation state
  const imp = {}; let t = 0;
  for (const n of Object.keys(pads)) {
    imp[n] = 0;
    const p = pads[n];
    p.userData.baseY = p.position.y;
    if (!p.userData.base) p.userData.base = [p.rotation.x, p.rotation.z];
  }
  const cymbals = new Set(['hat', 'crash', 'ride']);
  return finish(g, {
    footprint: [Math.min(S.w, 2.1), Math.min(S.d, 1.8)],
    anchors: { seat: { x: 0, y: 0.55, z: tz, yaw: 0 } },
    parts: { pads, throne },
    hit(name) { if (!damaged && name in imp) imp[name] = 1; },
    animate(dt) {
      t += dt;
      for (const n in imp) {
        if (imp[n] <= 0.001) continue;
        imp[n] *= Math.exp(-dt * (cymbals.has(n) ? 3.5 : 14));
        const p = pads[n], a = imp[n];
        if (cymbals.has(n)) {
          p.rotation.x = p.userData.base[0] + Math.sin(t * 22) * 0.09 * a;
          p.rotation.z = p.userData.base[1] + Math.cos(t * 17) * 0.07 * a;
        } else p.position.y = p.userData.baseY - Math.abs(Math.sin(t * 40)) * 0.006 * a;
        if (imp[n] <= 0.001) { imp[n] = 0; p.position.y = p.userData.baseY; p.rotation.x = p.userData.base[0]; p.rotation.z = p.userData.base[1]; }
      }
    },
  });
}

// ------------------------------------------------------------------ keyboard (synth on stand)
function synthBody(K, kw, ky, zF, cheek, body, style) {
  const c = 0.05, depth = 0.34;
  K.add(body, G.box(kw + 2 * c, 0.05, depth, 0.01), 0, ky - 0.05, zF - depth / 2 + 0.01);
  for (const sx of [-1, 1]) K.add(cheek, G.box(c, 0.1, depth, 0.012), sx * (kw / 2 + c / 2), ky - 0.01, zF - depth / 2 + 0.01);
  if (style === 'vintage') K.add(body, G.box(kw, 0.03, 0.2, 0.006), 0, ky + 0.03, zF - 0.24, -0.32);
  else K.add(body, G.box(kw, 0.05, 0.17, 0.01), 0, ky + 0.0, zF - 0.245);
}

function keyboardStand(slot, idx, variant, damaged) {
  const S = sz(slot, 1.3, 0.6, 1.15);
  const g = new THREE.Group();
  const dirty = damaged ? 0.7 : 0;
  const K = new Kit(dirty);
  const zF = 0.16;
  const kw = 36 * 0.0225;
  const ky = 0.97;
  const knob = MAT.plastic(0x1a1a1a, { gloss: 0.3 }), alu = MAT.metal('aluminium');
  let display = null;
  if (idx === 0) {
    const body = MAT.paint(0x1b1b1b, { gloss: 0.3 }), walnut = MAT.wood('walnut', { finish: 'satin' });
    synthBody(K, kw, ky, zF, walnut, body, 'vintage');
    for (let i = 0; i < 18; i++) for (let j = 0; j < 3; j++) {
      const x = -kw / 2 + 0.04 + i * (kw - 0.08) / 17, zz = zF - 0.18 - j * 0.05, yy = ky + 0.03 + 0.018 + j * 0.016;
      K.add(knob, G.cyl(0.009, 0.011, 0.016, 14), x, yy, zz, -0.32);
      K.add(j === 1 ? MAT.paint(0xc8312a, { gloss: 0.5 }) : alu, G.cyl(0.004, 0.004, 0.002, 10), x, yy + 0.009, zz - 0.003, -0.32);
    }
    for (const wx of [-0.03, 0.03]) K.add(MAT.wood('ebony'), G.cyl(0.03, 0.03, 0.018, 24), -kw / 2 - 0.05 + wx * 0.01 + (wx < 0 ? -0.0 : 0.0), ky + 0.0, zF - 0.06 + wx * 2, 0, 0, PI / 2);
    // walnut A-frame table stand
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) K.add(walnut, G.rod([sx * 0.44, 0, zF - 0.16 + sz2 * 0.2], [sx * 0.4, ky - 0.08, zF - 0.16 + sz2 * 0.12], 0.018, 12, 0.014));
    for (const sx of [-1, 1]) K.add(walnut, G.box(0.05, 0.04, 0.3, 0.008), sx * 0.4, ky - 0.095, zF - 0.16);
    K.add(walnut, G.rod([-0.42, 0.25, zF - 0.16], [0.42, 0.25, zF - 0.16], 0.012));
  } else if (idx === 1) {
    const body = MAT.metal('gunmetal');
    synthBody(K, kw, ky, zF, MAT.paint(0x141414, { gloss: 0.6 }), body, 'slab');
    display = MAT.screen(); display.emissive.set(0x3a7bd5); display.emissiveIntensity = 0.9;
    K.add(display, G.box(0.22, 0.002, 0.1), 0, ky + 0.026, zF - 0.245);
    for (let i = 0; i < 8; i++) { K.add(knob, G.cyl(0.01, 0.012, 0.016, 16), -kw / 2 + 0.06 + i * 0.035, ky + 0.034, zF - 0.245); K.add(knob, G.box(0.02, 0.008, 0.02, 0.003), kw / 2 - 0.27 + i * 0.03, ky + 0.028, zF - 0.27); }
    // chrome X-stand
    const ch = MAT.metal('chrome');
    for (const sx of [-1, 1]) {
      K.add(ch, G.rod([sx * 0.48, 0.02, zF - 0.32], [sx * 0.36, ky - 0.08, zF - 0.06], 0.017));
      K.add(ch, G.rod([sx * 0.48, 0.02, zF - 0.02], [sx * 0.36, ky - 0.08, zF - 0.3], 0.017));
      for (const zz of [zF - 0.32, zF - 0.02]) K.add(MAT.rubber(), G.cyl(0.02, 0.02, 0.05, 12), sx * 0.48, 0.02, zz, 0, 0, PI / 2);
      K.add(MAT.rubber(), G.box(0.05, 0.02, 0.34, 0.008), sx * 0.36, ky - 0.085, zF - 0.17);
    }
    K.add(MAT.metal('blackSteel'), G.cyl(0.02, 0.02, 0.05, 16), -0.42, 0.42, zF - 0.17, 0, 0, PI / 2);
  } else {
    const body = MAT.paint(0xf1efe9, { gloss: 0.85 }), wood = MAT.wood('walnut', { finish: 'gloss' }), alu2 = MAT.metal('aluminium');
    synthBody(K, kw, ky, zF, wood, body, 'slab');
    display = MAT.screen(); display.emissive.set(0xf0b860); display.emissiveIntensity = 0.8;
    K.add(display, G.box(0.16, 0.002, 0.05), 0, ky + 0.026, zF - 0.245);
    for (let i = 0; i < 10; i++) K.add(alu2, G.cyl(0.009, 0.011, 0.016, 16), -kw / 2 + 0.05 + i * 0.03, ky + 0.034, zF - 0.245);
    // upper tier: 49-key synth
    const kw2 = 29 * 0.0225, ky2 = 1.12, zF2 = -0.06;
    synthBody(K, kw2, ky2, zF2, wood, MAT.paint(0x1a1b1d, { gloss: 0.8 }), 'slab');
    const k2 = keyboardKeys({ low: 36, count: 49, topY: ky2, backZ: zF2 - 0.17, whiteLen: 0.17, blackLen: 0.115, dirty });
    g.add(k2.mesh);
    // aluminium Z-column stand with walnut base
    for (const sx of [-1, 1]) {
      K.add(alu2, G.box(0.05, 0.05, 0.5, 0.01), sx * 0.38, 0.025, zF - 0.16);
      K.add(alu2, G.rod([sx * 0.38, 0.05, zF - 0.3], [sx * 0.38, ky2 - 0.09, zF2 - 0.15], 0.022));
      K.add(alu2, G.box(0.04, 0.03, 0.36, 0.008), sx * 0.38, ky - 0.09, zF - 0.16);
      K.add(alu2, G.box(0.04, 0.03, 0.3, 0.008), sx * 0.28, ky2 - 0.09, zF2 - 0.15);
      K.add(alu2, G.rod([sx * 0.38, ky - 0.1, zF - 0.2], [sx * 0.38, 0.4, zF - 0.27], 0.014));
    }
    K.add(MAT.emissive(0xffd6a0, 1.4), G.box(kw - 0.05, 0.004, 0.008), 0, ky - 0.077, zF + 0.005);
  }
  const keys = keyboardKeys({ low: 36, count: 61, topY: ky, backZ: zF - 0.17, whiteLen: 0.17, blackLen: 0.115, dirty, missing: damaged ? randomPicks(rand(5), 8, 61) : [] });
  g.add(keys.mesh);
  K.build(g);
  if (damaged) { // stand collapsed: whole rig tilted on one side
    const pivot = new THREE.Group();
    while (g.children.length) pivot.add(g.children[0]);
    pivot.rotation.z = 0.32; pivot.position.set(-0.1, -0.2, 0);
    g.add(pivot);
  }
  return finish(g, {
    footprint: [S.w, S.d],
    anchors: { use: { x: 0, y: 0, z: zF + 0.38, yaw: PI } },
    parts: { keys: keys.mesh, display },
    pressKey: damaged ? () => {} : keys.press,
    keyRange: [keys.low, keys.high],
  });
}

// ------------------------------------------------------------------ microphones
function micStand(K, m, top, { boom = null, base = 'round' } = {}) {
  if (base === 'round') {
    K.add(m, G.lathe([[0, 0], [0.14, 0], [0.145, 0.012], [0.125, 0.026], [0.03, 0.036], [0.02, 0.05], [0, 0.05]], 40));
    K.add(MAT.rubber(), G.cyl(0.142, 0.142, 0.004, 40), 0, 0.002, 0);
  } else tripod(K, m, 0, 0, 0.4, 0.33, 0.5);
  const y0 = base === 'round' ? 0.05 : 0.4;
  K.add(m, G.rod([0, y0, 0], [0, 0.95, 0], 0.012));
  K.add(MAT.rubber(0x202020), G.cyl(0.02, 0.02, 0.045, 16), 0, 0.96, 0);
  K.add(m, G.rod([0, 0.98, 0], [0, top, 0], 0.008));
  if (boom) {
    const [b, e] = boom;
    K.add(m, G.rod(b, e, 0.009));
    K.add(MAT.metal('blackSteel'), G.cyl(0.022, 0.022, 0.05, 16), 0, top, 0, 0, 0, PI / 2);
    K.add(m, G.cyl(0.03, 0.03, 0.1, 20), b[0], b[1], b[2], Math.atan2(e[1] - b[1], e[2] - b[2]) - PI / 2 + PI, 0, 0);
  }
}

function microphone(slot, idx, damaged) {
  const g = new THREE.Group();
  const dirty = damaged ? 0.72 : 0;
  const K = new Kit(dirty);
  const chrome = MAT.metal('chrome');
  let useZ = 0.45;
  if (idx === 0) {
    micStand(K, chrome, 1.42);
    const y = 1.55;
    K.add(chrome, G.tor(0.05, 0.005, 8, 24, PI), 0, y - 0.02, 0, 0, PI / 2, PI);
    K.add(chrome, G.rod([0, 1.42, 0], [0, y - 0.07, 0], 0.006));
    K.add(chrome, G.lathe([[0, -0.1], [0.022, -0.095], [0.034, -0.07], [0.042, -0.02], [0.045, 0.03], [0.04, 0.07], [0.025, 0.095], [0, 0.1]], 32), 0, y, 0, -0.15);
    K.add(MAT.paint(0x15130f, { gloss: 0.2 }), G.box(0.062, 0.12, 0.03, 0.01), 0, y + 0.005, 0.03, -0.15);
    for (let i = 0; i < 11; i++) K.add(chrome, G.box(0.066, 0.0035, 0.006, 0.001), 0, y - 0.05 + i * 0.011, 0.045 - i * 0.0017, -0.15);
    K.add(chrome, G.rod([0, y - 0.075, 0.035], [0, y + 0.08, 0.012], 0.0035, 6));
  } else {
    const boomB = [0, 1.32, -0.3], boomE = [0, 1.5, 0.26];
    const m = idx === 1 ? MAT.metal('blackSteel') : chrome;
    micStand(K, m, 1.3, { boom: [boomB, boomE], base: idx === 1 ? 'tripod' : 'round' });
    const body = idx === 1 ? MAT.paint(0x18191b, { gloss: 0.5 }) : MAT.metal('gold');
    const grille = idx === 1 ? MAT.metal('gunmetal') : MAT.metal('brass');
    const [mx, my, mz] = [boomE[0], boomE[1] + 0.06, boomE[2]];
    // shock mount
    for (const dy of [-0.05, 0.05]) K.add(m, G.tor(0.05, 0.004, 8, 32), mx, my + dy, mz, PI / 2);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * PI * 2 + PI / 4; K.add(MAT.rubber(0x2a2a2a), G.tube([[mx + Math.cos(a) * 0.05, my - 0.05, mz + Math.sin(a) * 0.05], [mx + Math.cos(a) * 0.03, my, mz + Math.sin(a) * 0.03], [mx + Math.cos(a) * 0.05, my + 0.05, mz + Math.sin(a) * 0.05]], 0.002, 10, 4)); }
    K.add(m, G.rod([mx, my - 0.05, mz - 0.05], [mx, boomE[1], mz], 0.006));
    // capsule
    K.add(body, G.cyl(0.026, 0.024, 0.14, 28), mx, my, mz);
    K.add(grille, G.lathe([[0, 0], [0.028, 0.0], [0.03, 0.02], [0.03, 0.06], [0.022, 0.085], [0, 0.095]], 28), mx, my + 0.07, mz);
    for (let i = 0; i < 5; i++) K.add(grille, G.tor(0.0305, 0.0012, 4, 28), mx, my + 0.078 + i * 0.01, mz, PI / 2);
    K.add(idx === 1 ? MAT.metal('chrome') : MAT.metal('gold'), G.cyl(0.031, 0.031, 0.008, 28), mx, my + 0.07, mz);
    K.add(MAT.emissive(idx === 1 ? 0x7fd6ff : 0xffc070, 1.2), G.sph(0.0035, 8, 6), mx, my + 0.04, mz + 0.025);
    // pop filter on a gooseneck
    const pz = mz + 0.11, py = my + 0.1;
    const ringM = idx === 1 ? MAT.plastic(0x111111, { gloss: 0.4 }) : MAT.metal('brass');
    K.add(ringM, G.tor(0.075, 0.005, 8, 40), mx, py, pz);
    K.add(MAT.glass({ tint: 0x111111, opacity: 0.55 }), G.cyl(0.074, 0.074, 0.001, 40), mx, py, pz, PI / 2);
    K.add(m, G.tube([[mx, boomE[1] - 0.04, boomE[2] - 0.12], [mx + 0.08, boomE[1] + 0.02, boomE[2] - 0.02], [mx + 0.07, py - 0.06, pz - 0.01], [mx, py - 0.075, pz]], 0.004, 30, 6));
    if (idx === 2) { // tube mic power supply on the floor with cable
      K.add(MAT.metal('gunmetal'), G.box(0.18, 0.09, 0.22, 0.012), 0.22, 0.045, -0.2);
      K.add(MAT.emissive(0xffb050, 1.5), G.sph(0.005, 8, 6), 0.2, 0.06, -0.089);
      K.add(MAT.rubber(0x111111), G.tube([[0.22, 0.05, -0.09], [0.12, 0.01, -0.02], [0.03, 0.06, 0.0], [0.01, 0.9, 0.0], [0, 1.28, 0.0]], 0.004, 40, 5));
    }
    useZ = 0.62;
  }
  K.build(g);
  if (damaged) { // stand knocked over, lying on the floor
    const pivot = new THREE.Group();
    while (g.children.length) pivot.add(g.children[0]);
    pivot.rotation.set(PI / 2 - 0.08, 0.5, 0); pivot.position.set(0, 0.15, 0.05);
    g.add(pivot);
  }
  return finish(g, { footprint: [0.5, 0.5], anchors: { use: { x: 0, y: 0, z: useZ, yaw: PI } } });
}

// ------------------------------------------------------------------ speakers
function woofer(K, r, x, y, z, cone, rim) {
  K.add(MAT.rubber(0x141414), G.tor(r * 0.9, r * 0.09, 8, 40), x, y, z);
  K.add(rim, G.tor(r, r * 0.05, 6, 40), x, y, z);
  K.add(cone, G.lathe([[r * 0.28, -r * 0.34], [r * 0.85, -r * 0.03], [r * 0.85, -r * 0.07], [r * 0.28, -r * 0.38]], 40), x, y, z, PI / 2);
  K.add(cone, G.sph(r * 0.3, 20, 10, 0), x, y, z - r * 0.32);
}
function tweeter(K, r, x, y, z, dome, plate) {
  K.add(plate, G.lathe([[r * 0.9, 0], [r * 2.1, -0.006], [r * 2.2, -0.002], [r * 0.9, 0.004]], 32), x, y, z, PI / 2);
  K.add(dome, G.sph(r, 20, 10), x, y, z - r * 0.4);
}

function speakers(slot, idx, variant, damaged) {
  const S = sz(slot, 3.4, 0.5, 1.3);
  const g = new THREE.Group();
  const dirty = damaged ? 0.72 : 0;
  const K = new Kit(dirty);
  const half = Math.max(0.6, S.w / 2 - 0.3);
  const leds = [], cones = [];
  for (const sx of [-1, 1]) {
    const x = sx * half;
    const ck = new Kit(dirty);
    const coneG = new THREE.Group();
    const led = MAT.emissive(idx === 0 ? 0xffa040 : idx === 1 ? 0x4aa8ff : 0xffffff, 0);
    leds.push(led);
    if (idx === 0) {
      const wal = MAT.wood('walnut', { finish: 'satin' });
      const sh = 0.52, yC = 0.55 + sh / 2;
      K.add(wal, G.box(0.32, sh, 0.28, 0.012), x, yC, 0);
      K.add(MAT.paint(0xe9dfc8, { gloss: 0.2 }), G.box(0.29, sh - 0.03, 0.006, 0.003), x, yC, 0.14);
      woofer(ck, 0.1, 0, -0.07, 0, MAT.paint(0xcbb68f, { gloss: 0.05 }), MAT.metal('brass'));
      tweeter(K, 0.018, x, yC + 0.15, 0.15, MAT.paint(0xcbb68f, { gloss: 0.1 }), MAT.metal('brass'));
      K.add(MAT.metal('brass'), G.box(0.05, 0.012, 0.002), x, yC - sh / 2 + 0.03, 0.145);
      K.add(led, G.sph(0.005, 8, 6), x + 0.11, yC - sh / 2 + 0.03, 0.144);
      coneG.position.set(x, yC, 0.147);
      for (const zz of [-0.08, 0.08]) K.add(wal, G.box(0.05, 0.55, 0.05, 0.008), x, 0.275, zz);
      K.add(wal, G.box(0.3, 0.03, 0.28, 0.008), x, 0.015, 0);
      K.add(wal, G.box(0.28, 0.02, 0.24, 0.006), x, 0.54, 0);
    } else if (idx === 1) {
      const cab = MAT.paint(0x141416, { gloss: 0.25 }), steel = MAT.metal('blackSteel');
      const sh = 0.4, yC = 0.95 + sh / 2;
      K.add(cab, G.box(0.25, sh, 0.3, 0.03), x, yC, 0);
      K.add(MAT.plastic(0x0c0c0c, { gloss: 0.6 }), G.box(0.235, sh - 0.02, 0.006, 0.02), x, yC, 0.15);
      woofer(ck, 0.09, 0, -0.06, 0, MAT.plastic(0xd8b020, { gloss: 0.25 }), MAT.metal('gunmetal'));
      tweeter(K, 0.016, x, yC + 0.12, 0.156, MAT.metal('aluminium'), MAT.plastic(0x1c1c1c, { gloss: 0.5 }));
      for (const px of [-0.07, 0.07]) K.add(MAT.rubber(0x050505), G.box(0.05, 0.012, 0.004, 0.005), x + px, yC - sh / 2 + 0.03, 0.153);
      K.add(led, G.sph(0.005, 8, 6), x, yC - sh / 2 + 0.03, 0.155);
      coneG.position.set(x, yC, 0.156);
      K.add(steel, G.box(0.3, 0.012, 0.32, 0.004), x, 0.945, 0);
      K.add(steel, G.box(0.07, 0.92, 0.07, 0.01), x, 0.48, 0);
      K.add(steel, G.box(0.34, 0.02, 0.36, 0.006), x, 0.01, 0);
      for (const a of [0, 1, 2, 3]) K.add(MAT.metal('chrome'), G.cyl(0.012, 0.004, 0.02, 10), x + (a & 1 ? 0.15 : -0.15), 0.0, a & 2 ? 0.16 : -0.16);
    } else {
      const cab = variant === 'walnut' ? MAT.wood('walnut', { finish: 'gloss' }) : variant === 'white' ? MAT.paint(0xf1efea, { gloss: 0.9 }) : MAT.paint(0x0a0a0b, { gloss: 0.93 });
      const h = Math.min(1.18, S.h - 0.05);
      K.add(cab, G.box(0.27, h - 0.04, 0.38, 0.1), x, 0.04 + (h - 0.04) / 2, 0);
      K.add(MAT.metal('gunmetal'), G.box(0.34, 0.035, 0.44, 0.012), x, 0.0175, 0);
      for (const a of [0, 1, 2, 3]) K.add(MAT.metal('chrome'), G.cyl(0.014, 0.006, 0.03, 12), x + (a & 1 ? 0.14 : -0.14), 0.0, a & 2 ? 0.18 : -0.18);
      K.add(MAT.metal('chrome'), G.box(0.004, h - 0.2, 0.006), x - 0.11, 0.04 + (h - 0.04) / 2, 0.19);
      K.add(MAT.metal('chrome'), G.box(0.004, h - 0.2, 0.006), x + 0.11, 0.04 + (h - 0.04) / 2, 0.19);
      for (const [yy, rr] of [[h - 0.32, 0.075], [h - 0.55, 0.085], [h - 0.8, 0.085]]) woofer(ck, rr, 0, yy - 0.6, 0, MAT.metal('aluminium'), MAT.metal('chrome'));
      tweeter(K, 0.016, x, h - 0.14, 0.19, MAT.metal('gold'), MAT.metal('chrome'));
      K.add(led, G.box(0.16, 0.004, 0.004), x, 0.06, 0.188);
      coneG.position.set(x, 0.6, 0.192);
    }
    ck.build(coneG, { cast: false });
    cones.push(coneG);
    g.add(coneG);
  }
  K.build(g);
  if (damaged) { // one speaker toppled face-down
    const c = cones[1];
    c.visible = false;
    const top = new THREE.Group(); g.add(top);
  }
  let on = false, t = 0;
  return finish(g, {
    footprint: [S.w, Math.min(S.d, 0.48)],
    parts: { leds, cones },
    setOn(v) { on = !!v && !damaged; for (const m of leds) m.emissiveIntensity = on ? 2.5 : 0; if (!on) for (const c of cones) c.scale.z = 1; },
    animate(dt) {
      if (!on) return;
      t += dt;
      const p = 1 + Math.max(0, Math.sin(t * 13.1) * Math.sin(t * 2.3)) * 0.35;
      for (const c of cones) c.scale.z = p;
    },
  });
}

// ------------------------------------------------------------------ acoustic panels
function acousticPanels(slot, idx, variant, damaged) {
  const S = sz(slot, 4.4, 0.12, 1.8);
  const mount = slot?.params?.mount ?? 1.0;
  const g = new THREE.Group();
  const dirty = damaged ? 0.72 : 0;
  const K = new Kit(dirty);
  const R = rand(21);
  const W = S.w, H = S.h;
  const fallen = (i) => damaged && i % 4 === 1;
  const missing = (i) => damaged && i % 5 === 3;
  if (idx === 0) { // quadratic-residue diffusers in walnut, 0.6 m modules
    const wal = MAT.wood('walnut', { finish: 'satin' }), dark = MAT.wood('smokedOak', { finish: 'matte' });
    const cols = Math.max(1, Math.floor(W / 0.62)), rows = Math.max(1, Math.floor(H / 0.62));
    const qr = [0, 1, 4, 2, 2, 4, 1];
    let n = 0;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++, n++) {
      if (missing(n)) continue;
      const cx = (i - (cols - 1) / 2) * 0.62, cy = mount + 0.31 + j * 0.62;
      const tilt = fallen(n) ? 0.3 : 0;
      K.add(dark, G.box(0.6, 0.6, 0.02, 0.004), cx, cy, 0.01, 0, 0, tilt);
      K.add(wal, G.box(0.6, 0.6, 0.012, 0.004), cx, cy, 0.105, 0, 0, tilt);
      for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++) {
        const dpt = 0.012 + ((qr[a] + qr[b]) % 7) * 0.012;
        if (tilt) continue;
        K.add(wal, G.box(0.08, 0.08, dpt, 0.003), cx + (a - 3) * 0.084, cy + (b - 3) * 0.084, 0.02 + dpt / 2);
      }
      if (tilt) for (let a = 0; a < 7; a++) K.add(wal, G.box(0.08, 0.08, 0.05, 0.003), cx + (a - 3) * 0.084, cy, 0.05, 0, 0, tilt);
    }
  } else if (idx === 1) { // fabric-wrapped panels in a staggered composition
    const tones = { slate: [0x3b4450, 0x6b7480, 0xb9b3a8], sand: [0xc9b79a, 0x8f7f68, 0xe8dfcf], sage: [0x6f7f6a, 0x9aa592, 0xd8d6cc] }[variant] || [0x3b4450, 0x6b7480, 0xb9b3a8];
    const pw = 0.58, gap = 0.04;
    const cols = Math.max(1, Math.floor((W + gap) / (pw + gap)));
    for (let i = 0; i < cols; i++) {
      const tall = i % 2 === 0;
      const ph = Math.min(H, tall ? H : H * 0.66);
      const cx = (i - (cols - 1) / 2) * (pw + gap);
      const cy = mount + (tall ? ph / 2 : (H - ph) * (i % 4 === 1 ? 1 : 0) + ph / 2);
      const m = MAT.fabric(tones[i % 3], { weave: 'wool' });
      if (fallen(i)) { K.add(m, G.box(pw, ph, 0.05, 0.02), cx, ph / 2 * Math.cos(0.25), 0.2, 0.25, 0, 0); g.userData.fallenPanel = true; continue; }
      if (missing(i)) { K.add(MAT.metal('blackSteel'), G.box(0.3, 0.02, 0.02), cx, cy + ph / 2 - 0.08, 0.01); continue; }
      K.add(m, G.box(pw, ph, 0.05, 0.02), cx, cy, 0.025 + 0.005, damaged ? 0.02 * (R() - 0.5) : 0, 0, damaged ? 0.06 * (R() - 0.5) : 0);
    }
  } else { // slatted oak on black felt with an LED wash line
    const oak = MAT.wood(variant === 'walnut' ? 'walnut' : variant === 'smoked' ? 'smokedOak' : 'oak', { finish: 'satin' });
    const felt = MAT.fabric(0x141414, { weave: 'wool' });
    const pw = 0.6, cols = Math.max(1, Math.floor(W / pw));
    for (let i = 0; i < cols; i++) {
      const cx = (i - (cols - 1) / 2) * pw;
      if (missing(i)) continue;
      const tilt = fallen(i) ? 0.22 : 0;
      K.add(felt, G.box(pw - 0.004, H, 0.012), cx, mount + H / 2, 0.006, 0, 0, tilt);
      for (let s = 0; s < 15; s++) K.add(oak, G.box(0.027, H - 0.01, 0.02, 0.004), cx - pw / 2 + 0.02 + s * 0.04, mount + H / 2, 0.022, 0, 0, tilt);
    }
    if (!damaged) K.add(MAT.emissive(0xffd9a8, 1.6), G.box(W - 0.1, 0.006, 0.006), 0, mount + H + 0.015, 0.012);
  }
  K.build(g);
  return g;
}

// ------------------------------------------------------------------ sofa & chair
function musicSofa(slot, idx, variant, damaged) {
  const S = sz(slot, 2.4, 0.95, 0.85);
  const g = new THREE.Group();
  const dirty = damaged ? 0.75 : 0;
  const K = new Kit(dirty);
  const W = S.w, D = S.d;
  const sag = damaged ? 0.04 : 0;
  if (idx === 0) { // Chesterfield
    const lea = MAT.leather({ oxblood: 0x5a1d16, cognac: 0x8a4a22, black: 0x161412 }[variant] ?? 0x5a1d16);
    const dark = MAT.leather(0x1a0d09), wood = MAT.wood('walnut', { finish: 'gloss' });
    K.add(lea, G.box(W, 0.3, D, 0.05), 0, 0.27, 0);
    K.add(lea, G.box(W - 0.02, 0.5, 0.2, 0.06), 0, 0.53, -D / 2 + 0.1);
    buttons(K, dark, Math.round(W / 0.14), 3, W - 0.34, 0.3, 0, 0.56, -D / 2 + 0.205, 'z', 0.01);
    for (const sx of [-1, 1]) {
      K.add(lea, G.box(0.18, 0.4, D, 0.05), sx * (W / 2 - 0.09), 0.48, 0);
      K.add(lea, G.cyl(0.1, 0.1, D, 28), sx * (W / 2 - 0.08), 0.68, 0, PI / 2);
      buttons(K, dark, 2, 4, 0.06, D - 0.25, sx * (W / 2 - 0.19), 0.55, 0, 'y', 0.01);
    }
    K.add(lea, G.tube([[-W / 2 + 0.1, 0.76, -D / 2 + 0.06], [0, 0.765, -D / 2 + 0.06], [W / 2 - 0.1, 0.76, -D / 2 + 0.06]], 0.06, 20, 14));
    const nc = W > 2.2 ? 3 : 2, cw = (W - 0.36) / nc;
    for (let i = 0; i < nc; i++) K.add(lea, G.box(cw - 0.01, 0.13, D - 0.3, 0.05), -W / 2 + 0.18 + cw * (i + 0.5), 0.47 - (damaged && i === 1 ? sag : 0), 0.08);
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) K.add(wood, G.lathe([[0, 0], [0.04, 0], [0.05, 0.04], [0.04, 0.09], [0.025, 0.12], [0, 0.12]], 16), sx * (W / 2 - 0.1), 0, sz2 * (D / 2 - 0.1));
    for (let i = 0; i < W / 0.03; i++) K.add(MAT.metal('brass'), G.sph(0.006, 6, 4), -W / 2 + 0.02 + i * 0.03, 0.14, D / 2 + 0.002);
  } else if (idx === 1) { // low boucle modular
    const fab = MAT.fabric({ ivory: 0xe9e3d6, oat: 0xcdbfa6, charcoal: 0x4a4744 }[variant] ?? 0xe9e3d6, { weave: 'boucle' });
    K.add(MAT.wood('smokedOak', { finish: 'matte' }), G.box(W - 0.1, 0.08, D - 0.1, 0.01), 0, 0.04, 0);
    K.add(fab, G.box(W, 0.22, D, 0.08), 0, 0.19, 0);
    const nc = W > 2.2 ? 3 : 2, cw = (W - 0.04) / nc;
    for (let i = 0; i < nc; i++) {
      K.add(fab, G.box(cw - 0.02, 0.16, D - 0.26, 0.07), -W / 2 + 0.02 + cw * (i + 0.5), 0.37 - (damaged && i === 0 ? sag : 0), 0.1);
      K.add(fab, G.box(cw - 0.03, 0.42, 0.22, 0.1), -W / 2 + 0.02 + cw * (i + 0.5), 0.58, -D / 2 + 0.13, -0.12);
    }
    K.add(MAT.fabric(0x8f7f68, { weave: 'linen' }), G.box(0.45, 0.4, 0.13, 0.06), W / 2 - 0.45, 0.6, -D / 2 + 0.3, -0.25, -0.2, 0.1);
  } else { // curved velvet sofa
    const vel = MAT.fabric({ emerald: 0x2f5d4f, rust: 0x8a3e22, navy: 0x1f2c4a }[variant] ?? 0x2f5d4f, { weave: 'velvet' });
    const seatD = 0.82;
    const sagitta = Math.max(0.06, D - seatD);
    const Rr = (W * W / 4 + sagitta * sagitta) / (2 * sagitta);
    const half = Math.asin(Math.min(1, W / 2 / Rr));
    const cz = -D / 2 + Rr; // circle centre in front (concave towards +z)
    const sector = (r0, r1, a0 = -half, a1 = half) => {
      const s = new THREE.Shape();
      const P = (r, a) => new V2(Math.sin(a) * r, -(cz - Math.cos(a) * r));
      const n = 40;
      for (let i = 0; i <= n; i++) { const p = P(r1, a0 + (a1 - a0) * (i / n)); if (i) s.lineTo(p.x, p.y); else s.moveTo(p.x, p.y); }
      for (let i = n; i >= 0; i--) { const p = P(r0, a0 + (a1 - a0) * (i / n)); s.lineTo(p.x, p.y); }
      s.closePath();
      return s;
    };
    K.add(MAT.metal('brass'), extY(sector(Rr - seatD + 0.06, Rr - 0.06), 0, 0.08, 0.01));
    K.add(vel, extY(sector(Rr - seatD, Rr), 0.08, 0.32, 0.04));
    K.add(vel, extY(sector(Rr - seatD + 0.02, Rr - 0.2), 0.32, 0.46 - sag, 0.05));
    K.add(vel, extY(sector(Rr - 0.22, Rr), 0.32, 0.82, 0.06));
    for (let i = -2; i <= 2; i++) {
      const a = (i / 2.4) * half;
      K.add(vel, G.box(0.006, 0.4, 0.006), Math.sin(a) * (Rr - 0.215), 0.6, -(cz - Math.cos(a) * (Rr - 0.215)) - 0.002, 0, a, 0);
    }
  }
  if (damaged) {
    K.add(MAT.grime(), G.box(W * 0.9, 0.002, D * 0.6), 0, 0.53 - sag, 0.05);
    K.add(MAT.fabric(0xc9bfa8, { weave: 'cotton' }), G.box(0.25, 0.02, 0.18, 0.008), W * 0.15, 0.53, 0.12, 0.1, 0.4, 0.05);
  }
  K.build(g);
  return finish(g, { footprint: [W, D], anchors: { seat: { x: 0, y: 0.45, z: 0.12, yaw: 0 } } });
}

function musicChair(slot, idx, variant, damaged) {
  const S = sz(slot, 0.85, 0.85, 1.05);
  const g = new THREE.Group();
  const dirty = damaged ? 0.75 : 0;
  const K = new Kit(dirty);
  const W = Math.min(S.w, 0.85), D = Math.min(S.d, 0.85);
  if (idx === 0) { // leather wingback
    const lea = MAT.leather({ cognac: 0x8a4a22, oxblood: 0x5a1d16, green: 0x2f4a3a }[variant] ?? 0x8a4a22);
    const wood = MAT.wood('walnut', { finish: 'gloss' });
    K.add(lea, G.box(W - 0.1, 0.16, D - 0.12, 0.05), 0, 0.4, 0.04);
    K.add(lea, G.box(W - 0.12, 0.1, D - 0.2, 0.04), 0, 0.51, 0.07);
    K.add(lea, G.box(W - 0.06, 0.72, 0.14, 0.05), 0, 0.72, -D / 2 + 0.08, -0.08);
    buttons(K, MAT.leather(0x2a150f), 4, 4, W - 0.3, 0.42, 0, 0.76, -D / 2 + 0.16, 'z', 0.009);
    const wing = new THREE.Shape();
    wing.moveTo(0, 0); wing.lineTo(0.55, 0); wing.quadraticCurveTo(0.62, 0.02, 0.6, 0.14); wing.lineTo(0.5, 0.22);
    wing.quadraticCurveTo(0.2, 0.3, 0.12, 0.62); wing.quadraticCurveTo(0.06, 0.66, 0, 0.62); wing.closePath();
    for (const sx of [-1, 1]) {
      K.add(lea, extX(wing, -0.05, 0.05, 0.02), sx * (W / 2 - 0.05), 0.34, -D / 2 + 0.02);
      K.add(lea, G.cyl(0.05, 0.05, D - 0.2, 20), sx * (W / 2 - 0.05), 0.6, 0.06, PI / 2);
    }
    const cab = [[0, 0], [0.022, 0], [0.03, 0.04], [0.022, 0.12], [0.026, 0.25], [0.035, 0.32], [0, 0.32]];
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) K.add(wood, G.lathe(cab, 14), sx * (W / 2 - 0.08), 0, sz2 * (D / 2 - 0.08));
  } else if (idx === 1) { // moulded plywood lounge chair on a star base
    const ply = MAT.wood(variant === 'cherry' ? 'cherry' : variant === 'ebony' ? 'ebony' : 'walnut', { finish: 'gloss' });
    const lea = MAT.leather(0x121212);
    const alu = MAT.metal('aluminium');
    const shell = (w, h, d, y, z, rx) => { K.add(ply, G.box(w, h, 0.02, 0.01), 0, y, z, rx); K.add(lea, G.box(w - 0.05, h - 0.04, d, 0.03), 0, y, z + 0.035 * Math.cos(rx), rx); };
    shell(W - 0.1, 0.12, 0.08, 0.4, 0.05, -PI / 2 + 0.1);
    shell(W - 0.12, 0.45, 0.07, 0.68, -D / 2 + 0.16, -0.32);
    shell(W - 0.25, 0.22, 0.07, 0.98, -D / 2 + 0.06, -0.22);
    for (const sx of [-1, 1]) {
      K.add(ply, G.box(0.05, 0.03, 0.5, 0.01), sx * (W / 2 - 0.03), 0.56, 0.02);
      K.add(lea, G.box(0.06, 0.03, 0.4, 0.012), sx * (W / 2 - 0.03), 0.585, 0.04);
      K.add(alu, G.rod([sx * (W / 2 - 0.03), 0.55, -0.1], [sx * 0.15, 0.42, -0.05], 0.01));
    }
    K.add(alu, G.cyl(0.04, 0.05, 0.25, 20), 0, 0.22, 0);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI * 2;
      K.add(alu, G.rod([0, 0.1, 0], [Math.cos(a) * 0.36, 0.035, Math.sin(a) * 0.36], 0.018, 10, 0.012));
      K.add(MAT.rubber(), G.cyl(0.02, 0.02, 0.025, 12), Math.cos(a) * 0.36, 0.012, Math.sin(a) * 0.36);
    }
  } else { // sculptural egg chair
    const shellM = MAT.paint(variant === 'black' ? 0x121212 : 0xf1efea, { gloss: 0.85 });
    const inner = MAT.fabric({ white: 0xc9bfa8, black: 0xa04a2a, grey: 0x6b7480 }[variant] ?? 0xc9bfa8, { weave: 'boucle' });
    const prof = [[0.0, 0.0], [0.25, 0.04], [0.37, 0.18], [0.41, 0.38], [0.4, 0.6], [0.33, 0.8], [0.2, 0.93], [0.0, 0.98]];
    const r = Math.min(W, D) / 0.85;
    const sc = prof.map(([x, y]) => [x * r, y]);
    const egg = new THREE.LatheGeometry(sc.map(([x, y]) => new V2(x, y)), 48, PI * 0.28, PI * 1.44);
    K.add(shellM, egg, 0, 0.36, 0);
    const egg2 = new THREE.LatheGeometry(sc.map(([x, y]) => new V2(Math.max(0, x - 0.025), y + 0.01)).reverse(), 48, PI * 0.28, PI * 1.44);
    K.add(inner, egg2, 0, 0.36, 0);
    K.add(inner, G.cyl(0.3 * r, 0.3 * r, 0.1, 36), 0, 0.46, 0.03);
    K.add(inner, G.box(0.45, 0.32, 0.12, 0.05), 0, 0.72, -0.24, -0.15);
    K.add(MAT.metal('chrome'), G.cyl(0.035, 0.035, 0.3, 20), 0, 0.2, 0);
    K.add(MAT.metal('chrome'), G.lathe([[0, 0], [0.3, 0], [0.31, 0.01], [0.28, 0.025], [0.05, 0.05], [0, 0.05]], 40), 0, 0, 0);
  }
  K.build(g);
  if (damaged) { g.children.forEach((m) => { m.rotation.z = 0.08; m.position.y = -0.01; }); }
  return finish(g, { footprint: [W, D], anchors: { seat: { x: 0, y: 0.46, z: 0.05, yaw: 0 } } });
}

// ------------------------------------------------------------------ record & sheet music storage
const SLEEVES = [0xc8312a, 0x1f2c4a, 0xe8d9b0, 0x2f5d4f, 0x111111, 0xd8b020, 0x8a4a22, 0x6b7480, 0xf1efea, 0x5a1d16, 0x3a7bd5, 0xa04a2a];
function recordsIM(list, dirty) {
  const geo = G.box(0.0045, 0.312, 0.312, 0.0015);
  geo.translate(0, 0.156, 0);
  const mat = MAT.plastic(0xffffff, { gloss: 0.35 });
  const im = new THREE.InstancedMesh(geo, dirty ? MAT.dirty(mat, dirty) : mat, Math.max(1, list.length));
  const c = new THREE.Color();
  list.forEach((r, i) => {
    _q.setFromEuler(_e.set(r.rx || 0, r.ry || 0, r.rz || 0));
    im.setMatrixAt(i, _m4.compose(_p.set(r.x, r.y, r.z), _q, _s.set(1, 1, 1)));
    im.setColorAt(i, c.setHex(SLEEVES[r.c % SLEEVES.length]));
  });
  im.count = list.length;
  im.castShadow = true; im.receiveShadow = true;
  return im;
}
function fillRecords(list, R, x0, x1, y, z, damaged) {
  let x = x0 + 0.01;
  while (x < x1 - 0.02) {
    if (damaged && R() < 0.25) { x += 0.04; continue; }
    list.push({ x, y, z, rz: (R() - 0.5) * 0.04, c: Math.floor(R() * 97) });
    x += 0.0065 + R() * 0.002;
  }
  if (damaged) { // last few lean over
    for (let i = 0; i < 3; i++) list.push({ x: x1 - 0.18 + i * 0.02, y, z, rz: -0.6 - i * 0.05, c: Math.floor(R() * 97) });
  }
}
function books(K, R, x0, x1, y, z, depth, dirty) {
  let x = x0 + 0.01;
  const mats = [MAT.leather(0x5a1d16), MAT.leather(0x1f2c4a), MAT.leather(0x2f4a3a), MAT.paint(0xe8dfcf, { gloss: 0.2 }), MAT.leather(0x3a2a1c)];
  while (x < x1 - 0.03) {
    const w = 0.02 + R() * 0.035, h = 0.22 + R() * 0.1;
    K.add(mats[Math.floor(R() * mats.length)], G.box(w, h, depth * (0.75 + R() * 0.2), 0.003), x + w / 2, y + h / 2, z);
    x += w + 0.002;
    if (R() < 0.08) x += 0.06;
  }
}

function musicStorage(slot, idx, variant, damaged) {
  const S = sz(slot, 2.6, 0.45, 1.9);
  const g = new THREE.Group();
  const dirty = damaged ? 0.75 : 0;
  const K = new Kit(dirty);
  const R = rand(31 + idx);
  const recs = [];
  const W = S.w, D = S.d, H = S.h;
  if (idx === 0) { // walnut bookcase with crown moulding
    const wal = MAT.wood('walnut', { finish: 'satin' });
    const bays = Math.max(2, Math.round(W / 0.85)), bw = (W - 0.04) / bays;
    K.add(wal, G.box(W, 0.1, D, 0.006), 0, 0.05, 0);
    K.add(wal, G.box(W + 0.06, 0.05, D + 0.04, 0.012), 0, H - 0.025, 0.01);
    K.add(wal, G.box(W + 0.03, 0.04, D + 0.02, 0.012), 0, H - 0.07, 0.005);
    K.add(wal, G.box(W, H - 0.1, 0.02), 0, H / 2, -D / 2 + 0.01);
    for (let i = 0; i <= bays; i++) K.add(wal, G.box(0.03, H - 0.1, D, 0.004), -W / 2 + 0.015 + i * bw + (i === bays ? 0.01 : 0), H / 2 - 0.02, 0);
    const shelves = [0.1, 0.46, 0.82, 1.16, 1.5];
    for (const sy of shelves.slice(1)) K.add(wal, G.box(W - 0.03, 0.025, D - 0.03, 0.004), 0, sy, 0.005);
    for (let i = 0; i < bays; i++) {
      const x0 = -W / 2 + 0.03 + i * bw, x1 = x0 + bw - 0.03;
      fillRecords(recs, R, x0, x1, 0.1, 0.02, damaged);
      if (!damaged || i % 2) fillRecords(recs, R, x0, x1, 0.4725, 0.02, damaged);
      books(K, R, x0, x1, 0.8325, 0.02, D - 0.05, dirty);
      books(K, R, x0, x1 - 0.2, 1.1725, 0.02, D - 0.05, dirty);
      if (i === 0) K.add(MAT.metal('brass'), G.lathe([[0, 0], [0.05, 0], [0.06, 0.02], [0.03, 0.1], [0.05, 0.2], [0, 0.22]], 20), x1 - 0.1, 1.5125, 0);
    }
    for (let i = 0; i < bays; i++) K.add(MAT.metal('brass'), G.box(0.06, 0.008, 0.006), -W / 2 + 0.03 + (i + 0.5) * bw, 1.53, D / 2 - 0.005);
  } else if (idx === 1) { // lacquer cube grid
    const lac = MAT.paint({ white: 0xf1efea, black: 0x16171a, sage: 0x9aa592 }[variant] ?? 0xf1efea, { gloss: 0.75 });
    const cell = 0.37, cols = Math.max(2, Math.floor(W / cell)), rows = Math.max(2, Math.floor(H / cell));
    const GW = cols * cell, GH = rows * cell;
    K.add(lac, G.box(GW + 0.03, 0.03, D, 0.006), 0, 0.015, 0);
    K.add(lac, G.box(GW + 0.03, 0.03, D, 0.006), 0, GH + 0.015, 0);
    K.add(lac, G.box(GW, GH, 0.015), 0, GH / 2, -D / 2 + 0.0075);
    for (let i = 0; i <= cols; i++) K.add(lac, G.box(0.025, GH, D, 0.004), -GW / 2 + i * cell, GH / 2 + 0.015, 0);
    for (let j = 1; j < rows; j++) K.add(lac, G.box(GW, 0.025, D, 0.004), 0, j * cell + 0.015, 0);
    const oak = MAT.wood('oak', { finish: 'satin' });
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x0 = -GW / 2 + i * cell + 0.0125, x1 = x0 + cell - 0.025, y = j * cell + 0.0275;
      const k = (i * 7 + j * 3) % 5;
      if (k === 0) { K.add(oak, G.box(cell - 0.035, cell - 0.035, 0.018, 0.004), (x0 + x1) / 2, y + cell / 2 - 0.0125, D / 2 - 0.009); K.add(MAT.metal('brass'), G.cyl(0.008, 0.008, 0.02, 12), (x0 + x1) / 2, y + cell / 2, D / 2 + 0.005, PI / 2); }
      else if (k === 4 && j === rows - 1) recs.push({ x: (x0 + x1) / 2, y: y + 0.0, z: -0.05, rx: -0.12, ry: PI / 2, c: i + j });
      else if (k === 2 && j > 0) books(K, R, x0, x1, y, 0.02, D - 0.05, dirty);
      else if (j < rows - 1 || !damaged) fillRecords(recs, R, x0, x1 - (k === 3 ? 0.12 : 0), y, 0.02, damaged);
    }
  } else { // walnut credenza + turntable + floating display shelves
    const wal = MAT.wood('walnut', { finish: 'gloss' }), brass = MAT.metal('brass');
    const ch = 0.72;
    K.add(wal, G.box(W, ch - 0.12, D, 0.012), 0, 0.12 + (ch - 0.12) / 2, 0);
    const doors = Math.max(3, Math.round(W / 0.62)), dw = (W - 0.02) / doors;
    for (let i = 0; i < doors; i++) {
      const x = -W / 2 + 0.01 + dw * (i + 0.5);
      if (i % 2 === 0) {
        for (let s = 0; s < 14; s++) K.add(wal, G.box(dw / 14 - 0.006, ch - 0.18, 0.016, 0.003), x - dw / 2 + (s + 0.5) * dw / 14, 0.12 + (ch - 0.12) / 2, D / 2 + 0.006);
      } else {
        K.add(MAT.wood('ebony'), G.box(dw - 0.01, ch - 0.18, 0.004), x, 0.12 + (ch - 0.12) / 2, D / 2 - 0.02);
        fillRecords(recs, R, x - dw / 2 + 0.02, x + dw / 2 - 0.02, 0.15, 0.0, damaged);
      }
      K.add(brass, G.box(0.006, 0.12, 0.012, 0.003), x + dw / 2 - 0.03, 0.42, D / 2 + 0.018);
    }
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) K.add(brass, G.rod([sx * (W / 2 - 0.08), 0.12, sz2 * (D / 2 - 0.07)], [sx * (W / 2 - 0.05), 0, sz2 * (D / 2 - 0.05)], 0.012, 10, 0.008));
    // turntable
    const tx = -W / 2 + 0.45;
    K.add(wal, G.box(0.45, 0.08, 0.36, 0.01), tx, ch + 0.04, 0);
    K.add(MAT.metal('aluminium'), G.cyl(0.155, 0.155, 0.02, 48), tx - 0.04, ch + 0.09, 0);
    K.add(MAT.rubber(0x111111), G.cyl(0.15, 0.15, 0.003, 48), tx - 0.04, ch + 0.1015, 0);
    K.add(MAT.paint(0xc8312a, { gloss: 0.4 }), G.cyl(0.045, 0.045, 0.0035, 24), tx - 0.04, ch + 0.102, 0);
    K.add(MAT.metal('chrome'), G.bent([[tx + 0.17, ch + 0.11, -0.12], [tx + 0.17, ch + 0.11, 0.06], [tx + 0.08, ch + 0.105, 0.11]], 0.004, 0.04));
    K.add(MAT.metal('chrome'), G.cyl(0.02, 0.02, 0.03, 16), tx + 0.17, ch + 0.095, -0.12);
    K.add(MAT.glass({ opacity: 0.12 }), G.box(0.44, 0.1, 0.35, 0.008), tx, ch + 0.13, 0);
    // floating shelves with face-out sleeves
    for (const [yy, n] of [[1.18, 4], [1.58, 5]]) {
      if (yy + 0.35 > H + 0.05) continue;
      K.add(wal, G.box(W * 0.85, 0.035, 0.22, 0.008), 0.1, yy, -D / 2 + 0.11);
      K.add(brass, G.box(W * 0.85, 0.008, 0.008), 0.1, yy + 0.04, -D / 2 + 0.21);
      for (let i = 0; i < n; i++) recs.push({ x: 0.1 - W * 0.38 + i * (W * 0.76 / (n - 1)), y: yy + 0.018, z: -D / 2 + 0.08, rx: -0.1, ry: PI / 2, c: i * 5 + n, ...(damaged && i === 1 ? { rz: 0.9 } : {}) });
    }
  }
  if (damaged) { // records scattered on the floor
    for (let i = 0; i < 9; i++) recs.push({ x: (R() - 0.5) * W * 0.8, y: 0.003, z: D / 2 + 0.15 + R() * 0.35, rz: PI / 2, ry: R() * PI, c: i * 3 });
    K.add(MAT.grime(), G.box(W, 0.002, D), 0, H - 0.001, 0);
  }
  K.build(g);
  g.add(recordsIM(recs, dirty));
  return finish(g, { footprint: [W, D] });
}

// ------------------------------------------------------------------ amplifiers
function ampStack(slot, idx, variant, damaged) {
  const S = sz(slot, 0.8, 0.42, 1.1);
  const g = new THREE.Group();
  const dirty = damaged ? 0.75 : 0;
  const K = new Kit(dirty);
  const led = MAT.emissive(idx === 2 ? 0xff8a30 : 0xff2a1a, 0);
  const knobs = (y, z, n, m, x0 = -0.2, dx = 0.04) => { for (let i = 0; i < n; i++) K.add(m, G.cyl(0.011, 0.013, 0.02, 16), x0 + i * dx, y, z, PI / 2); };
  if (idx === 0) { // tweed combo on a tilt-back stand
    const tweed = MAT.fabric(0xc8ad78, { weave: 'linen' }), grille = MAT.fabric(0x5a3b28, { weave: 'wool' });
    const y0 = 0.22;
    K.add(tweed, G.box(0.6, 0.48, 0.26, 0.03), 0, y0 + 0.24, 0);
    K.add(grille, G.box(0.54, 0.34, 0.005, 0.004), 0, y0 + 0.2, 0.131);
    for (let i = 0; i < 4; i++) K.add(MAT.metal('gold'), G.box(0.004, 0.34, 0.003), -0.15 + i * 0.1, y0 + 0.2, 0.135);
    K.add(MAT.metal('chrome'), G.box(0.54, 0.008, 0.07, 0.003), 0, y0 + 0.46, -0.08);
    knobs(y0 + 0.45, -0.04, 6, MAT.plastic(0x1a1a1a, { gloss: 0.4 }), -0.2, 0.06);
    K.add(MAT.leather(0x3a2a1c), G.bent([[-0.1, y0 + 0.48, 0], [-0.08, y0 + 0.52, 0], [0.08, y0 + 0.52, 0], [0.1, y0 + 0.48, 0]], 0.012, 0.03));
    K.add(led, G.sph(0.008, 10, 8), 0.24, y0 + 0.455, -0.04);
    const bl = MAT.metal('blackSteel');
    for (const sx of [-1, 1]) {
      K.add(bl, G.bent([[sx * 0.28, 0.0, 0.18], [sx * 0.28, y0, 0.06], [sx * 0.28, y0, -0.12], [sx * 0.28, 0.0, -0.18]], 0.012, 0.05));
    }
    K.add(bl, G.rod([-0.28, y0, 0.06], [0.28, y0, 0.06], 0.01));
  } else if (idx === 1) { // half stack
    const tolex = MAT.leather(0x121212), cloth = MAT.fabric(0x5b5b58, { weave: 'wool' }), gold = MAT.metal('gold');
    const ch = Math.min(0.75, S.h - 0.3);
    K.add(tolex, G.box(0.76, ch, 0.36, 0.02), 0, ch / 2 + 0.03, 0);
    K.add(cloth, G.box(0.68, ch - 0.1, 0.005), 0, ch / 2 + 0.03, 0.181);
    K.add(MAT.plastic(0xeeeeea, { gloss: 0.5 }), G.box(0.69, 0.006, 0.006), 0, ch - 0.02 + 0.03, 0.182);
    for (const sx of [-1, 1]) for (const sy of [0, 1]) K.add(MAT.metal('chrome'), G.box(0.05, 0.05, 0.05, 0.01), sx * 0.36, 0.05 + sy * (ch - 0.04), 0.16);
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) K.add(MAT.rubber(), G.cyl(0.025, 0.03, 0.03, 12), sx * 0.3, 0.015, sz2 * 0.13);
    const hy = ch + 0.03;
    K.add(tolex, G.box(0.74, 0.26, 0.26, 0.02), 0, hy + 0.13, -0.04);
    K.add(gold, G.box(0.68, 0.08, 0.004), 0, hy + 0.17, 0.091);
    knobs(hy + 0.17, 0.1, 10, MAT.metal('gold'), -0.28, 0.058);
    K.add(cloth, G.box(0.68, 0.07, 0.004), 0, hy + 0.07, 0.091);
    K.add(led, G.sph(0.01, 10, 8), 0.3, hy + 0.17, 0.1);
    K.add(MAT.leather(0x0a0a0a), G.bent([[-0.1, hy + 0.26, -0.04], [-0.08, hy + 0.3, -0.04], [0.08, hy + 0.3, -0.04], [0.1, hy + 0.26, -0.04]], 0.012, 0.03));
  } else { // boutique walnut head on a 2x12 with cane grille and glowing tubes
    const wal = MAT.wood('walnut', { finish: 'gloss' }), cane = MAT.fabric(0xcfb58a, { weave: 'wool' }), brass = MAT.metal('brass');
    K.add(wal, G.box(0.76, 0.6, 0.34, 0.025), 0, 0.33, 0);
    K.add(cane, G.box(0.68, 0.5, 0.005), 0, 0.33, 0.171);
    for (const sx of [-1, 1]) K.add(brass, G.tor(0.13, 0.004, 6, 40), sx * 0.17, 0.33, 0.175);
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) K.add(brass, G.cyl(0.02, 0.025, 0.03, 12), sx * 0.32, 0.015, sz2 * 0.13);
    const hy = 0.63;
    K.add(wal, G.box(0.7, 0.24, 0.26, 0.02), 0, hy + 0.12, -0.04);
    K.add(brass, G.box(0.62, 0.07, 0.004), 0, hy + 0.12, 0.091);
    knobs(hy + 0.12, 0.1, 7, MAT.plastic(0xefe6cf, { gloss: 0.6 }), -0.24, 0.07);
    K.add(led, G.sph(0.012, 10, 8), 0.27, hy + 0.12, 0.1);
    // valve cage on top
    for (let i = 0; i < 4; i++) {
      K.add(led, G.cyl(0.014, 0.014, 0.07, 14), -0.15 + i * 0.1, hy + 0.28, -0.08);
      K.add(MAT.glass({ tint: 0xfff2d8, opacity: 0.3 }), G.lathe([[0, 0], [0.02, 0], [0.021, 0.08], [0.012, 0.1], [0, 0.104]], 16), -0.15 + i * 0.1, hy + 0.24, -0.08);
    }
    for (let i = 0; i < 9; i++) K.add(MAT.metal('chrome'), G.rod([-0.25 + i * 0.0625, hy + 0.24, -0.02], [-0.25 + i * 0.0625, hy + 0.36, -0.02], 0.003, 6));
    K.add(MAT.metal('chrome'), G.box(0.52, 0.006, 0.14, 0.002), 0, hy + 0.36, -0.08);
  }
  if (damaged) {
    K.add(MAT.grime(), G.box(0.6, 0.002, 0.3), 0, idx === 1 ? 1.05 : idx === 0 ? 0.701 : 0.871, -0.02);
  }
  K.build(g);
  if (damaged) { g.rotation.z = 0.03; }
  let on = false;
  return finish(g, {
    footprint: [Math.min(S.w, 0.8), Math.min(S.d, 0.42)],
    parts: { leds: [led] },
    setOn(v) { on = !!v && !damaged; led.emissiveIntensity = on ? 3 : 0; },
  });
}

// ------------------------------------------------------------------ catalog
const opt = (o, build) => ({ ...o, build });

export default {
  piano: {
    label: 'Piano',
    damaged: (ctx, slot) => grandPiano(slot, 'black', true),
    options: [
      opt({ id: 'piano-upright', name: 'Heritage Upright', style: 'Classic', theme: 'classic', material: 'Polished walnut, brass candle sconces', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A full-size parlour upright with inlaid panels, turned columns and a tufted bench.',
        variants: [{ id: 'walnut', name: 'Walnut', swatch: '#6b4a32' }, { id: 'ebony', name: 'Polished Ebony', swatch: '#0b0a0a' }, { id: 'cherry', name: 'Cherry', swatch: '#8f4a2c' }] },
      (ctx, slot, v) => uprightPiano(slot, v)),
      opt({ id: 'piano-stage', name: 'Studio Stage Piano', style: 'Modern', theme: 'modern', material: 'Lacquered steel, weighted 88-key action', color: 'Signal Red', colorHex: '#b5171e',
        description: 'A slim digital stage piano on a steel stand with triple pedals and glowing displays.',
        variants: [{ id: 'red', name: 'Signal Red', swatch: '#b5171e' }, { id: 'black', name: 'Stage Black', swatch: '#17181b' }, { id: 'white', name: 'Gallery White', swatch: '#eeeeea' }] },
      (ctx, slot, v) => stagePiano(slot, v)),
      opt({ id: 'piano-grand', name: 'Concert Grand', style: 'Luxury', theme: 'contemporary', material: 'Hand-rubbed lacquer, gold iron frame', color: 'Piano Black', colorHex: '#09090a',
        description: 'A seven-foot concert grand with its lid raised on the prop and an artist bench.',
        variants: [{ id: 'black', name: 'Piano Black', swatch: '#09090a' }, { id: 'white', name: 'Ivory White', swatch: '#f2f0eb' }, { id: 'walnut', name: 'Satin Walnut', swatch: '#6b4a32' }] },
      (ctx, slot, v) => grandPiano(slot, v, false)),
    ],
  },
  electricGuitar: {
    label: 'Electric guitar',
    damaged: (ctx, slot) => guitarOnStand(slot, ELECTRIC[1].cfg('white'), 'black', true),
    options: ELECTRIC.map((o) => opt(
      { id: o.id, name: o.name, style: o.style, theme: o.theme, material: o.material, color: o.color, colorHex: o.colorHex, description: o.description, variants: o.variants },
      (ctx, slot, v) => guitarOnStand(slot, o.cfg(v || o.variants[0].id), o.stand, false),
    )),
  },
  acousticGuitar: {
    label: 'Acoustic guitar',
    damaged: (ctx, slot) => guitarOnStand(slot, ACOUSTIC[1].cfg('natural'), 'black', true),
    options: ACOUSTIC.map((o) => opt(
      { id: o.id, name: o.name, style: o.style, theme: o.theme, material: o.material, color: o.color, colorHex: o.colorHex, description: o.description, ...(o.variants ? { variants: o.variants } : {}) },
      (ctx, slot, v) => guitarOnStand(slot, o.cfg(v || o.variants?.[0]?.id), o.stand, false),
    )),
  },
  drumKit: {
    label: 'Drum kit',
    damaged: (ctx, slot) => drumKit(slot, 1, 'black', true),
    options: [
      opt({ id: 'drums-classic', name: 'Vintage Jazz Kit', style: 'Classic', theme: 'classic', material: 'White marine pearl, chrome, brass cymbals', color: 'Marine Pearl', colorHex: '#f1ede3',
        description: 'A compact bebop kit with a 20" kick, two floor toms and hand-hammered cymbals.' },
      (ctx, slot) => drumKit(slot, 0, null, false)),
      opt({ id: 'drums-modern', name: 'Studio Rock Kit', style: 'Modern', theme: 'modern', material: 'Maple shells, lacquer, black hardware', color: 'Piano Black', colorHex: '#0f1012',
        description: 'A punchy five-piece in deep lacquer with blacked-out hardware.',
        variants: [{ id: 'black', name: 'Piano Black', swatch: '#0f1012' }, { id: 'wine', name: 'Wine Red', swatch: '#5a0f1c' }, { id: 'ocean', name: 'Ocean Blue', swatch: '#123a5a' }] },
      (ctx, slot, v) => drumKit(slot, 1, v, false)),
      opt({ id: 'drums-premium', name: 'Crystal Acrylic Kit', style: 'Luxury', theme: 'contemporary', material: 'Smoked acrylic, gold hardware, brass snare', color: 'Smoke', colorHex: '#9fb6c8',
        description: 'A six-piece smoked acrylic kit with gold hardware and an ice-blue glow inside the kick.' },
      (ctx, slot) => drumKit(slot, 2, null, false)),
    ],
  },
  keyboard: {
    label: 'Keyboard',
    damaged: (ctx, slot) => keyboardStand(slot, 1, null, true),
    options: [
      opt({ id: 'keys-classic', name: 'Analogue Poly Synth', style: 'Classic', theme: 'classic', material: 'Walnut cheeks, brushed panel', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A vintage-style analogue synthesiser with a wall of knobs on a walnut A-frame.' },
      (ctx, slot) => keyboardStand(slot, 0, null, false)),
      opt({ id: 'keys-modern', name: 'Workstation', style: 'Modern', theme: 'modern', material: 'Gunmetal chassis, touchscreen', color: 'Gunmetal', colorHex: '#4a4d52',
        description: 'A slim 61-key workstation with a glowing touchscreen on a chrome X-stand.' },
      (ctx, slot) => keyboardStand(slot, 1, null, false)),
      opt({ id: 'keys-premium', name: 'Twin-Tier Rig', style: 'Contemporary', theme: 'contemporary', material: 'Aluminium column stand, walnut, gloss white', color: 'White & Walnut', colorHex: '#f1efe9',
        description: 'Two stacked synthesisers on a sculpted aluminium column stand with an LED wash.' },
      (ctx, slot) => keyboardStand(slot, 2, null, false)),
    ],
  },
  microphone: {
    label: 'Microphone',
    damaged: (ctx, slot) => microphone(slot, 1, true),
    options: [
      opt({ id: 'mic-classic', name: 'Vintage Crooner', style: 'Classic', theme: 'classic', material: 'Chrome, cast-iron base', color: 'Chrome', colorHex: '#e6e6e6',
        description: 'The iconic ribbed chrome stage microphone on a heavy round-base stand.' },
      (ctx, slot) => microphone(slot, 0, false)),
      opt({ id: 'mic-modern', name: 'Studio Condenser', style: 'Modern', theme: 'modern', material: 'Matte black, shock mount, pop filter', color: 'Black', colorHex: '#18191b',
        description: 'A large-diaphragm condenser in a shock mount on a tripod boom with pop filter.' },
      (ctx, slot) => microphone(slot, 1, false)),
      opt({ id: 'mic-premium', name: 'Gold Valve Mic', style: 'Luxury', theme: 'contemporary', material: 'Gold body, brass grille, valve supply', color: 'Gold', colorHex: '#e6c06a',
        description: 'A gold tube microphone with its valve power supply, brass pop filter and chrome boom.' },
      (ctx, slot) => microphone(slot, 2, false)),
    ],
  },
  speakers: {
    label: 'Speakers',
    damaged: (ctx, slot) => speakers(slot, 1, null, true),
    options: [
      opt({ id: 'spk-classic', name: 'Heritage Bookshelf Pair', style: 'Classic', theme: 'classic', material: 'Walnut cabinets, paper cones, brass trim', color: 'Walnut', colorHex: '#6b4a32',
        description: 'Warm-sounding walnut two-ways on matching wooden stands.' },
      (ctx, slot) => speakers(slot, 0, null, false)),
      opt({ id: 'spk-modern', name: 'Studio Monitors', style: 'Modern', theme: 'modern', material: 'Matte cabinets, kevlar woofers, steel stands', color: 'Black / Yellow', colorHex: '#141416',
        description: 'Near-field reference monitors with waveguide tweeters on steel column stands.' },
      (ctx, slot) => speakers(slot, 1, null, false)),
      opt({ id: 'spk-premium', name: 'Reference Towers', style: 'Luxury', theme: 'contemporary', material: 'Piano-gloss cabinets, aluminium drivers, chrome', color: 'Piano Black', colorHex: '#0a0a0b',
        description: 'Floor-standing three-way towers with gold tweeters and a soft light line at the plinth.',
        variants: [{ id: 'black', name: 'Piano Black', swatch: '#0a0a0b' }, { id: 'white', name: 'Gloss White', swatch: '#f1efea' }, { id: 'walnut', name: 'Walnut', swatch: '#6b4a32' }] },
      (ctx, slot, v) => speakers(slot, 2, v, false)),
    ],
  },
  acousticPanels: {
    label: 'Acoustic panels',
    damaged: (ctx, slot) => acousticPanels(slot, 1, 'slate', true),
    options: [
      opt({ id: 'panels-classic', name: 'Walnut Diffusers', style: 'Classic', theme: 'warm', material: 'Quadratic-residue walnut blocks', color: 'Walnut', colorHex: '#6b4a32',
        description: 'Sculptural wooden diffuser tiles that scatter sound like a concert hall.' },
      (ctx, slot) => acousticPanels(slot, 0, null, false)),
      opt({ id: 'panels-modern', name: 'Fabric Absorbers', style: 'Modern', theme: 'modern', material: 'Wool-wrapped mineral wool panels', color: 'Slate', colorHex: '#3b4450',
        description: 'A staggered composition of wool-wrapped absorbers in three tones.',
        variants: [{ id: 'slate', name: 'Slate', swatch: '#3b4450' }, { id: 'sand', name: 'Sand', swatch: '#c9b79a' }, { id: 'sage', name: 'Sage', swatch: '#6f7f6a' }] },
      (ctx, slot, v) => acousticPanels(slot, 1, v, false)),
      opt({ id: 'panels-premium', name: 'Slatted Oak Wall', style: 'Contemporary', theme: 'contemporary', material: 'Oak slats on black felt, LED wash', color: 'Oak', colorHex: '#b48a5a',
        description: 'Floor-to-ceiling style oak slats over black acoustic felt with a warm light line.',
        variants: [{ id: 'oak', name: 'Oak', swatch: '#b48a5a' }, { id: 'walnut', name: 'Walnut', swatch: '#6b4a32' }, { id: 'smoked', name: 'Smoked Oak', swatch: '#5e4a3a' }] },
      (ctx, slot, v) => acousticPanels(slot, 2, v, false)),
    ],
  },
  musicSofa: {
    label: 'Listening sofa',
    damaged: (ctx, slot) => musicSofa(slot, 0, 'oxblood', true),
    options: [
      opt({ id: 'msofa-classic', name: 'Chesterfield', style: 'Classic', theme: 'classic', material: 'Deep-buttoned leather, walnut bun feet', color: 'Oxblood', colorHex: '#5a1d16',
        description: 'A deep-buttoned leather Chesterfield with rolled arms and brass nailheads.',
        variants: [{ id: 'oxblood', name: 'Oxblood', swatch: '#5a1d16' }, { id: 'cognac', name: 'Cognac', swatch: '#8a4a22' }, { id: 'black', name: 'Black', swatch: '#161412' }] },
      (ctx, slot, v) => musicSofa(slot, 0, v, false)),
      opt({ id: 'msofa-modern', name: 'Low Boucle Sofa', style: 'Modern', theme: 'modern', material: 'Boucle, smoked oak plinth', color: 'Ivory', colorHex: '#e9e3d6',
        description: 'A deep, low modular sofa in nubby boucle on a recessed oak plinth.',
        variants: [{ id: 'ivory', name: 'Ivory', swatch: '#e9e3d6' }, { id: 'oat', name: 'Oat', swatch: '#cdbfa6' }, { id: 'charcoal', name: 'Charcoal', swatch: '#4a4744' }] },
      (ctx, slot, v) => musicSofa(slot, 1, v, false)),
      opt({ id: 'msofa-premium', name: 'Curved Velvet Sofa', style: 'Luxury', theme: 'contemporary', material: 'Channel-tufted velvet, brass plinth', color: 'Emerald', colorHex: '#2f5d4f',
        description: 'A sweeping curved sofa in channel-tufted velvet on a polished brass plinth.',
        variants: [{ id: 'emerald', name: 'Emerald', swatch: '#2f5d4f' }, { id: 'rust', name: 'Rust', swatch: '#8a3e22' }, { id: 'navy', name: 'Navy', swatch: '#1f2c4a' }] },
      (ctx, slot, v) => musicSofa(slot, 2, v, false)),
    ],
  },
  musicChair: {
    label: 'Lounge chair',
    damaged: (ctx, slot) => musicChair(slot, 0, 'cognac', true),
    options: [
      opt({ id: 'mchair-classic', name: 'Leather Wingback', style: 'Classic', theme: 'classic', material: 'Buttoned leather, turned walnut legs', color: 'Cognac', colorHex: '#8a4a22',
        description: 'A high-backed reading wingback with buttoned leather and rolled arms.',
        variants: [{ id: 'cognac', name: 'Cognac', swatch: '#8a4a22' }, { id: 'oxblood', name: 'Oxblood', swatch: '#5a1d16' }, { id: 'green', name: 'Racing Green', swatch: '#2f4a3a' }] },
      (ctx, slot, v) => musicChair(slot, 0, v, false)),
      opt({ id: 'mchair-modern', name: 'Plywood Lounger', style: 'Modern', theme: 'modern', material: 'Moulded plywood, black leather, aluminium', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A mid-century moulded-plywood lounge chair on a five-star swivel base.',
        variants: [{ id: 'walnut', name: 'Walnut', swatch: '#6b4a32' }, { id: 'cherry', name: 'Cherry', swatch: '#8f4a2c' }, { id: 'ebony', name: 'Ebony', swatch: '#2b211c' }] },
      (ctx, slot, v) => musicChair(slot, 1, v, false)),
      opt({ id: 'mchair-premium', name: 'Egg Chair', style: 'Contemporary', theme: 'contemporary', material: 'Lacquered shell, boucle lining, chrome base', color: 'White', colorHex: '#f1efea',
        description: 'A cocooning egg chair with a lacquered shell and plush boucle interior.',
        variants: [{ id: 'white', name: 'White / Oat', swatch: '#f1efea' }, { id: 'black', name: 'Black / Rust', swatch: '#121212' }, { id: 'grey', name: 'White / Slate', swatch: '#6b7480' }] },
      (ctx, slot, v) => musicChair(slot, 2, v, false)),
    ],
  },
  musicStorage: {
    label: 'Record storage',
    damaged: (ctx, slot) => musicStorage(slot, 0, null, true),
    options: [
      opt({ id: 'mstore-classic', name: 'Walnut Library', style: 'Classic', theme: 'classic', material: 'Walnut, crown moulding, brass', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A tall walnut bookcase holding vinyl, bound scores and a brass metronome.' },
      (ctx, slot) => musicStorage(slot, 0, null, false)),
      opt({ id: 'mstore-modern', name: 'Cube Record Wall', style: 'Modern', theme: 'modern', material: 'Lacquered grid, oak doors', color: 'White', colorHex: '#f1efea',
        description: 'A crisp lacquered cube grid sized exactly for LPs, with oak door accents.',
        variants: [{ id: 'white', name: 'White', swatch: '#f1efea' }, { id: 'black', name: 'Black', swatch: '#16171a' }, { id: 'sage', name: 'Sage', swatch: '#9aa592' }] },
      (ctx, slot, v) => musicStorage(slot, 1, v, false)),
      opt({ id: 'mstore-premium', name: 'Hi-Fi Credenza', style: 'Luxury', theme: 'contemporary', material: 'Fluted walnut, brass, aluminium turntable', color: 'Walnut & Brass', colorHex: '#6b4a32',
        description: 'A fluted walnut credenza with a turntable and floating face-out record shelves.' },
      (ctx, slot) => musicStorage(slot, 2, null, false)),
    ],
  },
  ampStack: {
    label: 'Guitar amp',
    damaged: (ctx, slot) => ampStack(slot, 1, null, true),
    options: [
      opt({ id: 'amp-classic', name: 'Tweed Combo', style: 'Classic', theme: 'classic', material: 'Lacquered tweed, oxblood grille', color: 'Tweed', colorHex: '#c8ad78',
        description: 'A fifties-style tweed combo on a tilt-back stand with chicken-head knobs.' },
      (ctx, slot) => ampStack(slot, 0, null, false)),
      opt({ id: 'amp-modern', name: 'British Half Stack', style: 'Modern', theme: 'modern', material: 'Black tolex, gold panel, 4x12 cabinet', color: 'Black & Gold', colorHex: '#121212',
        description: 'A 100-watt head on a 4x12 cabinet with gold control panel and white piping.' },
      (ctx, slot) => ampStack(slot, 1, null, false)),
      opt({ id: 'amp-premium', name: 'Boutique Valve Amp', style: 'Luxury', theme: 'contemporary', material: 'Walnut, cane grille, exposed valves', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A hand-wired walnut head with glowing exposed valves over a 2x12 cane cabinet.' },
      (ctx, slot) => ampStack(slot, 2, null, false)),
    ],
  },
};
