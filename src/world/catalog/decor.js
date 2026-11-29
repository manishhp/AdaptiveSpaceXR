// FURN-A shared soft decor: plants, art, sculpture, vases, rugs, curtains and
// mirrors (shared categories, usable by every slot file — docs/ARCHITECTURE.md §8).
//
// This file also exports the procedural furniture toolkit used by living.js and
// lighting.js: a batching "Kit" that merges every part per material (few draw
// calls per item), upholstery helpers (soft cushions with sag, piping, tufting),
// turned legs, drape/dust-sheet generator, ageing helpers for damaged states and
// cached canvas textures (art, rugs, leaves).
//
// Conventions (all builders): origin on the floor at the item centre, front +Z.
// Wall items (painting, hallMirror): origin at the wall surface, slot.y = bottom
// of the frame, the object extends towards +Z. Curtains: origin at the wall
// surface at floor level, fabric hangs from params.top (absolute, default
// slot.y + size.h) down to the floor.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MAT, metreUV, rand } from '../../render/matlib.js';

export { THREE, MAT, rand };
export const PI = Math.PI;
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const V2 = (x, y) => new THREE.Vector2(x, y);
export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ slot helpers
export function sz(slot, w, d, h) {
  const s = (slot && slot.size) || {};
  return { w: s.w ?? w, d: s.d ?? d, h: s.h ?? h };
}
export const prm = (slot) => (slot && slot.params) || {};
// height of the ceiling above the slot origin (ceiling-hung items)
export function ceilingAbove(slot, fallback = 3.6) {
  const y = (slot && slot.y) || 0;
  const c = prm(slot).ceilingY;
  return c != null ? Math.max(0.6, c - y) : fallback;
}

// ------------------------------------------------------------------ transforms
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
export function xf(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz2 = sx, order = 'XYZ') {
  _e.set(rx, ry, rz, order);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz2));
}

const KEEP = new Set(['position', 'normal', 'uv']);
function prep(geo, uvMode) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!KEEP.has(k)) g.deleteAttribute(k);
  g.morphAttributes = {};
  if (!g.attributes.normal) g.computeVertexNormals();
  if (uvMode !== 'keep' || !g.attributes.uv) metreUV(g);
  g.clearGroups();
  return g;
}

const isGlow = (m) => !!(m && m.emissive && m.emissiveIntensity > 0 && m.emissive.getHex() !== 0);

// Batching builder: parts are transformed into one merged geometry per material.
export class Kit {
  constructor() {
    this.group = new THREE.Group();
    this.buckets = new Map();
    this.stack = [new THREE.Matrix4()];
  }
  get top() { return this.stack[this.stack.length - 1]; }
  push(m) { this.stack.push(this.top.clone().multiply(m)); return this; }
  pop() { if (this.stack.length > 1) this.stack.pop(); return this; }
  at(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) { return this.push(xf(x, y, z, rx, ry, rz, s)); }
  // merge a part (geometry is copied, never mutated)
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    return this.addM(geo, mat, xf(x, y, z, rx, ry, rz, s));
  }
  addM(geo, mat, m, uvMode) {
    const g = prep(geo, uvMode);
    g.applyMatrix4(this.top.clone().multiply(m || new THREE.Matrix4()));
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
    return this;
  }
  addKeepUV(geo, mat, m) { return this.addM(geo, mat, m, 'keep'); }
  // separate mesh (animated / named parts)
  mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = null, uvMode = 'keep') {
    const g = uvMode === 'keep' ? geo : prep(geo, uvMode);
    const mesh = new THREE.Mesh(g, mat);
    this.top.clone().multiply(xf(x, y, z, rx, ry, rz)).decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.castShadow = !isGlow(mat) && !mat.transparent;
    mesh.receiveShadow = true;
    (parent || this.group).add(mesh);
    return mesh;
  }
  build() {
    for (const [mat, geos] of this.buckets) {
      let merged = null;
      try { merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false); } catch (e) { merged = null; }
      const list = merged ? [merged] : geos;
      for (const g of list) {
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, mat);
        m.castShadow = !isGlow(mat) && !(mat.transparent && mat.opacity < 0.6) && !mat.userData?.noShadow;
        m.receiveShadow = true;
        this.group.add(m);
      }
    }
    this.buckets.clear();
    return this.group;
  }
}
export const kit = () => new Kit();

// ------------------------------------------------------------------ geometry
export function rbox(w, h, d, r = 0.02, seg = 3) {
  const rr = Math.max(0.0005, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
  return new RoundedBoxGeometry(w, h, d, seg, rr);
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg = 24, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
export const sph = (r, ws = 20, hs = 14) => new THREE.SphereGeometry(r, ws, hs);
export const tor = (R, r, rs = 10, ts = 40, arc = TAU) => new THREE.TorusGeometry(R, r, rs, ts, arc);
export const lathe = (pts, seg = 36, phiStart = 0, phiLen = TAU) =>
  new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg, phiStart, phiLen);
export function curve(pts, closed = false) {
  return new THREE.CatmullRomCurve3(pts.map((p) => (p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2]))), closed, 'catmullrom', 0.5);
}
export function tube(pts, r, { closed = false, seg = 0, rs = 8 } = {}) {
  const c = pts.getPoint ? pts : curve(pts, closed);
  const n = seg || Math.max(8, Math.round(c.getLength() / 0.03));
  return new THREE.TubeGeometry(c, Math.min(n, 200), r, rs, closed);
}
export function rrectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export function ovalShape(w, h, n = 48) {
  const s = new THREE.Shape();
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * TAU;
    const px = Math.cos(a) * w / 2, py = Math.sin(a) * h / 2;
    if (i) s.lineTo(px, py); else s.moveTo(px, py);
  }
  return s;
}
// shape (XY) extruded along +Z, centred on z
export function extrude(shape, depth, bevel = 0.004, curveSegments = 16) {
  const b = Math.min(bevel, depth * 0.45);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments,
  });
  g.translate(0, 0, -(depth - 2 * b) / 2);
  return g;
}
// flat plate lying in XZ (thickness along Y), from a shape drawn in XY (y -> -z)
export function plate(shape, t, bevel = 0.004) {
  const g = extrude(shape, t, bevel);
  g.rotateX(-PI / 2);
  return g;
}
export const slab = (w, d, t, r = 0.02, bevel = 0.004) => plate(rrectShape(w - 2 * Math.min(bevel, t * 0.45), d - 2 * Math.min(bevel, t * 0.45), r), t, bevel);
export const ovalSlab = (w, d, t, bevel = 0.004) => plate(ovalShape(w - 2 * bevel, d - 2 * bevel), t, bevel);

// Soft upholstered block: subdivided rounded box with a sagging top, gently
// bulging sides and a little irregularity — cushions, seats, backs, arms.
export function softBox(w, h, d, r = 0.04, { sag = 0, bulge = 0, seed = 0, wrinkle = 0.0025, n = 6 } = {}) {
  r = Math.max(0.002, Math.min(r, w / 2, h / 2, d / 2) * 0.999);
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const nx = n * 2, ny = Math.max(4, Math.round(n * 2 * Math.min(1, h / Math.max(w, d) * 2.5))), nz = n * 2;
  let g = new THREE.BoxGeometry(2, 2, 2, nx, ny, nz);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-5);
  const p = g.attributes.position;
  const remap = (t, half) => { // t in [-1,1] -> denser near the rounded rim
    const a = Math.abs(t), s = Math.sign(t);
    const inner = half - r;
    return s * (a < 0.5 ? (a / 0.5) * inner : inner + ((a - 0.5) / 0.5) * r);
  };
  const ph = seed * 1.37;
  for (let i = 0; i < p.count; i++) {
    let x = remap(p.getX(i), hw), y = remap(p.getY(i), hh), z = remap(p.getZ(i), hd);
    const ix = clamp(x, -(hw - r), hw - r), iy = clamp(y, -(hh - r), hh - r), iz = clamp(z, -(hd - r), hd - r);
    let dx = x - ix, dy = y - iy, dz = z - iz;
    const l = Math.hypot(dx, dy, dz);
    if (l > 1e-9) { dx = (dx / l) * r; dy = (dy / l) * r; dz = (dz / l) * r; x = ix + dx; y = iy + dy; z = iz + dz; }
    const u = x / hw, v = z / hd, t = y / hh;
    const fall = Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v);
    if (sag && y > 0) y -= sag * fall * (y / hh);
    if (bulge) {
      const mid = Math.max(0, 1 - t * t);
      x += u * bulge * mid * (1 - 0.6 * v * v);
      z += v * bulge * mid * (1 - 0.6 * u * u);
    }
    if (wrinkle) {
      const k = wrinkle * fall;
      y += Math.sin(x * 23 + ph) * Math.cos(z * 19 - ph) * k * (y > 0 ? 1 : 0.3);
      x += Math.sin(y * 31 + z * 7 + ph) * k * 0.5;
    }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// points around a rounded rectangle (XZ plane) at height y — piping, rails
export function rrectPts(w, d, r, y = 0, perCorner = 6) {
  const pts = [];
  r = Math.min(r, w / 2 - 1e-3, d / 2 - 1e-3);
  const cs = [[w / 2 - r, d / 2 - r, 0], [-(w / 2 - r), d / 2 - r, PI / 2], [-(w / 2 - r), -(d / 2 - r), PI], [w / 2 - r, -(d / 2 - r), PI * 1.5]];
  for (const [cx, cz, a0] of cs) {
    for (let i = 0; i <= perCorner; i++) {
      const a = a0 + (i / perCorner) * (PI / 2);
      pts.push(new THREE.Vector3(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r));
    }
  }
  return pts;
}
export function piping(w, d, r, y, rad = 0.0055) {
  return tube(rrectPts(w, d, r, y, 5), rad, { closed: true, rs: 6 });
}
// piping that runs around the vertical front face of a block (XY plane at z)
export function pipingXY(w, h, r, z, rad = 0.0055) {
  const g = piping(w, h, r, 0, rad);
  g.rotateX(PI / 2);
  g.translate(0, 0, z);
  return g;
}

// Classic turned leg (lathe), origin at floor, height h.
export function turnedLeg(h, r = 0.028, style = 'bun') {
  const P = style === 'bun'
    ? [[0, 0], [r * 0.7, 0], [r * 1.25, h * 0.12], [r * 1.35, h * 0.3], [r * 1.05, h * 0.5], [r * 0.75, h * 0.62], [r * 0.9, h * 0.75], [r * 1.15, h * 0.85], [r * 1.15, h], [0, h]]
    : [[0, 0], [r * 0.45, 0], [r * 0.5, h * 0.05], [r * 0.55, h * 0.4], [r * 0.85, h * 0.7], [r, h * 0.86], [r * 1.18, h * 0.9], [r * 1.18, h], [0, h]];
  return lathe(P, 20);
}
export function taperLeg(h, rTop = 0.02, rBot = 0.012, seg = 14) {
  const g = cyl(rTop, rBot, h, seg);
  g.translate(0, h / 2, 0);
  return g;
}
// tapered leg tilted outwards (mid-century), returns geometry, origin at top centre
export function splayLeg(h, rTop, rBot, ax = 0.12, az = 0.12) {
  const g = taperLeg(h, rTop, rBot);
  g.translate(0, -h, 0);
  g.rotateX(az);
  g.rotateZ(-ax);
  return g;
}

// tufting buttons over a rectangle on a vertical (XY) face at depth z
export function buttonsXY(k, mat, x0, x1, y0, y1, z, cols, rows, r = 0.011, diamond = true) {
  const b = sph(r, 10, 6);
  b.scale(1, 1, 0.55);
  for (let j = 0; j < rows; j++) {
    const off = diamond && j % 2 ? 0.5 : 0;
    const n = cols - (off ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const x = lerp(x0, x1, cols > 1 ? (i + off) / (cols - 1) : 0.5), y = lerp(y0, y1, rows > 1 ? j / (rows - 1) : 0.5);
      k.add(b, mat, x, y, z);
    }
  }
}
export function buttonsXZ(k, mat, x0, x1, z0, z1, y, cols, rows, r = 0.011) {
  const b = sph(r, 10, 6);
  b.scale(1, 0.55, 1);
  for (let j = 0; j < rows; j++) {
    const off = j % 2 ? 0.5 : 0;
    for (let i = 0; i < cols - (off ? 1 : 0); i++) {
      k.add(b, mat, lerp(x0, x1, cols > 1 ? (i + off) / (cols - 1) : 0.5), y, lerp(z0, z1, rows > 1 ? j / (rows - 1) : 0.5));
    }
  }
}
// stitched seam (row of tiny dashes) along a straight line
export function stitches(k, mat, a, b, step = 0.012) {
  const A = a.isVector3 ? a : V3(...a), B = b.isVector3 ? b : V3(...b);
  const len = A.distanceTo(B), n = Math.floor(len / step);
  const g = box(0.0016, 0.0016, step * 0.55);
  const dir = B.clone().sub(A).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), dir);
  const m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    const p = A.clone().lerp(B, (i + 0.5) / n);
    m.compose(p, q, _s.set(1, 1, 1));
    k.addM(g, mat, m);
  }
}

// ------------------------------------------------------------------ canvas textures
const texCache = new Map();
export function canvasTex(key, w, h, paint, { repeat = false, srgb = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  paint(g, w, h, rand(hashStr(key)));
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  texCache.set(key, t);
  return t;
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const matCache = new Map();
export const cachedMat = (key, make) => {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
};
export const hex = (c) => '#' + new THREE.Color(c).getHexString();
export function rgba(c, a = 1) {
  const k = new THREE.Color(c);
  return `rgba(${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)},${a})`;
}
export function tone(c, f) {
  const k = new THREE.Color(c), hsl = {};
  k.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h, hsl.s, clamp(hsl.l * f, 0, 1));
}

// ------------------------------------------------------------------ ageing / damage
const deadBulb = () => cachedMat('deadBulb', () => MAT.dirty(MAT.glass({ tint: 0xd8d0bd, frosted: true, opacity: 0.85 }), 0.7));
// Replace every material with a dull, dusty copy; glowing parts become dead bulbs.
export function age(obj, amount = 0.6) {
  obj.traverse((o) => {
    if (!o.isMesh || o.userData.noAge) return;
    o.material = isGlow(o.material) ? deadBulb() : MAT.dirty(o.material, amount);
  });
  return obj;
}
export const sheetMat = () => cachedMat('dustSheet', () => MAT.dirty(MAT.fabric(0xe6dfcf, { weave: 'cotton' }), 0.45));

// Dust sheet draped over an object of footprint w x d whose top height at a
// point is topFn(x, z). Sides hang with folds and pool on the floor.
export function drape(w, d, topFn, { seed = 1, amp = 0.035, flare = 0.07, res = 0.045, folds = 0.22 } = {}) {
  const sx = clamp(Math.ceil(w / res), 6, 70), sz2 = clamp(Math.ceil(d / res), 6, 50), sy = 12;
  let g = new THREE.BoxGeometry(1, 1, 1, sx, sy, sz2);
  const grp = g.groups[3]; // -Y face: open bottom
  const idx = g.index.array, keep = [];
  for (let i = 0; i < idx.length; i++) if (i < grp.start || i >= grp.start + grp.count) keep.push(idx[i]);
  g.setIndex(keep);
  g.clearGroups();
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-6);
  const R = rand(seed * 7919 + 13), ph1 = R() * 10, ph2 = R() * 10, ph3 = R() * 10;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const ux = p.getX(i), uy = p.getY(i), uz = p.getZ(i);
    let x = ux * w, z = uz * d;
    const t = uy + 0.5;
    const nx = Math.abs(ux) > 0.4999 ? Math.sign(ux) : 0, nz = Math.abs(uz) > 0.4999 ? Math.sign(uz) : 0;
    const H = Math.max(0.02, topFn(x, z)) + 0.012;
    let y, off;
    if (uy > 0.4999) {
      const mask = (1 - Math.pow(Math.abs(2 * ux), 8)) * (1 - Math.pow(Math.abs(2 * uz), 8));
      y = H + mask * (Math.sin(x * 9 + ph1) * Math.cos(z * 11 + ph2) * 0.008 + Math.sin(x * 23 - z * 17 + ph3) * 0.003);
      off = 0.012;
    } else {
      const f = 1 - t;
      const s = nx ? z * nx : x * -nz; // perimeter coordinate
      const wav = 0.5 + 0.5 * Math.sin((s / folds) * TAU + ph1 + Math.sin(s * 3 + ph2) * 1.5);
      y = Math.max(0.004, t * H + Math.sin(s * 13 + ph3) * 0.006 * f);
      off = 0.012 + amp * Math.pow(f, 1.1) * wav + flare * f * f * f;
    }
    x += nx * off; z += nz * off;
    if (nx && nz) { x += nx * off * 0.3; z += nz * off * 0.3; }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// grime decal patch lying on a horizontal surface (or vertical if vertical=true)
export function stain(k, x, y, z, s = 0.3, seed = 1, vertical = false, ry = 0) {
  const R = rand(seed);
  const g = new THREE.PlaneGeometry(s, s * (0.6 + R() * 0.5));
  g.translate(R() * 3, R() * 3, 0);
  metreUV(g);
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  g.translate(-c.x, -c.y, 0);
  if (!vertical) g.rotateX(-PI / 2);
  k.addKeepUV(g, MAT.grime(), xf(x, y, z, 0, ry + R() * (vertical ? 0 : PI), 0));
}
// torn upholstery on a horizontal surface: dark gash with foam showing
export function tear(k, x, y, z, w = 0.22, d = 0.1, seed = 3, ry = 0) {
  const R = rand(seed);
  const s = new THREE.Shape();
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, rr = 0.55 + R() * 0.45;
    const px = Math.cos(a) * w / 2 * rr, py = Math.sin(a) * d / 2 * rr;
    if (i) s.lineTo(px, py); else s.moveTo(px, py);
  }
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-PI / 2);
  k.add(g, cachedMat('tearDark', () => MAT.fabric(0x2a241d, { weave: 'wool' })), x, y + 0.003, z, 0, ry);
  const foam = cachedMat('foam', () => MAT.dirty(MAT.fabric(0xd9c27a, { weave: 'boucle' }), 0.4));
  for (let i = 0; i < 4; i++) {
    const f = sph(0.02 + R() * 0.025, 10, 7);
    f.scale(1.3, 0.5, 1);
    k.add(f, foam, x + (R() - 0.5) * w * 0.5, y + 0.004, z + (R() - 0.5) * d * 0.4, 0, ry);
  }
}
// cobweb texture plane material
export const webMat = () => cachedMat('cobweb', () => {
  const t = canvasTex('cobweb', 256, 256, (g, w, h, R) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(235,235,230,0.55)';
    g.lineWidth = 0.8;
    const cx = w * 0.1, cy = h * 0.1, spokes = 11;
    for (let i = 0; i < spokes; i++) {
      const a = (i / (spokes - 1)) * PI / 2;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * w * 1.1, cy + Math.sin(a) * h * 1.1); g.stroke();
    }
    for (let r = 12; r < w; r += 9 + R() * 8) {
      g.globalAlpha = 0.35 + R() * 0.5;
      g.beginPath();
      for (let i = 0; i < spokes; i++) {
        const a = (i / (spokes - 1)) * PI / 2, rr = r * (0.9 + R() * 0.15);
        const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
        if (i) g.quadraticCurveTo(cx + Math.cos(a - 0.07) * rr * 0.93, cy + Math.sin(a - 0.07) * rr * 0.93, px, py); else g.moveTo(px, py);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  });
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xcfcac0 });
  m.userData.noShadow = true;
  return m;
});
export function cobweb(k, x, y, z, s = 0.4, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.PlaneGeometry(s, s);
  g.translate(s / 2, -s / 2, 0);
  k.addKeepUV(g, webMat(), xf(x, y, z, rx, ry, rz));
}
// tilt an object as if one leg broke: wraps it in a pivot group
export function tilt(obj, rx, rz, px = 0, pz = 0) {
  const outer = new THREE.Group(), pivot = new THREE.Group();
  pivot.position.set(px, 0, pz);
  obj.position.set(-px, 0, -pz);
  pivot.rotation.set(rx, 0, rz);
  pivot.add(obj);
  outer.add(pivot);
  outer.userData = obj.userData;
  return outer;
}
// a few chips / debris bits on the floor
export function debris(k, mat, cx, cz, spread, n = 8, seed = 5, maxS = 0.05) {
  const R = rand(seed);
  for (let i = 0; i < n; i++) {
    const s = 0.01 + R() * maxS;
    const g = new THREE.DodecahedronGeometry(s, 0);
    g.scale(1, 0.45, 0.8);
    k.add(g, mat, cx + (R() - 0.5) * spread, s * 0.3, cz + (R() - 0.5) * spread, R(), R() * 3, R());
  }
}
export function wrap(group, userData = {}) {
  Object.assign(group.userData, userData);
  return group;
}

// ------------------------------------------------------------------ art
const ART = {
  landscape(g, w, h, R) {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.6);
    sky.addColorStop(0, '#6d8aa6'); sky.addColorStop(0.55, '#d9c9a3'); sky.addColorStop(1, '#efd9a8');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { // clouds
      g.fillStyle = `rgba(255,246,230,${0.05 + R() * 0.12})`;
      g.beginPath(); g.ellipse(R() * w, R() * h * 0.35, 40 + R() * 160, 10 + R() * 30, 0, 0, TAU); g.fill();
    }
    const layers = [['#8b99a3', 0.42], ['#6f7d72', 0.5], ['#4c5a44', 0.58], ['#33402c', 0.66]];
    layers.forEach(([c, base], li) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const y = h * base - Math.sin(x / w * (3 + li) + li * 2) * h * 0.06 - Math.sin(x / w * 13 + li) * h * 0.015 - R() * 3;
        g.lineTo(x, y);
      }
      g.lineTo(w, h); g.fill();
    });
    const lake = g.createLinearGradient(0, h * 0.68, 0, h);
    lake.addColorStop(0, '#a7b5b0'); lake.addColorStop(1, '#4e6461');
    g.fillStyle = lake; g.fillRect(0, h * 0.7, w, h * 0.12);
    g.fillStyle = '#2e3a24'; g.fillRect(0, h * 0.8, w, h * 0.2);
    for (let i = 0; i < 18; i++) { // trees
      const x = R() * w, th = h * (0.08 + R() * 0.16), y = h * (0.8 + R() * 0.06);
      g.fillStyle = `rgba(${30 + R() * 30},${45 + R() * 30},${25 + R() * 15},0.9)`;
      g.beginPath(); g.ellipse(x, y - th * 0.6, th * 0.28, th * 0.6, 0, 0, TAU); g.fill();
    }
    brushTexture(g, w, h, R, 2600);
  },
  abstract(g, w, h, R) {
    g.fillStyle = '#e9e2d6'; g.fillRect(0, 0, w, h);
    const pal = ['#c46a3c', '#2f4858', '#d9a441', '#8c3b3b', '#e6d3b3', '#3e5f53'];
    const n = 3 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) { // soft colour fields
      g.fillStyle = pal[Math.floor(R() * pal.length)];
      g.globalAlpha = 0.85;
      const y0 = (i / n) * h + h * 0.04, bh = h / n - h * 0.06;
      g.filter = 'blur(3px)';
      g.fillRect(w * 0.07, y0, w * 0.86, bh);
    }
    g.filter = 'none';
    g.globalAlpha = 1;
    for (let i = 0; i < 7; i++) { // gestural strokes
      g.strokeStyle = R() < 0.5 ? 'rgba(25,25,28,0.8)' : 'rgba(250,246,238,0.85)';
      g.lineWidth = 4 + R() * 18; g.lineCap = 'round';
      g.beginPath();
      let x = R() * w, y = R() * h; g.moveTo(x, y);
      for (let s = 0; s < 4; s++) { const nx = x + (R() - 0.5) * w * 0.5, ny = y + (R() - 0.5) * h * 0.5; g.quadraticCurveTo((x + nx) / 2 + (R() - 0.5) * 80, (y + ny) / 2, nx, ny); x = nx; y = ny; }
      g.stroke();
    }
    brushTexture(g, w, h, R, 1600);
  },
  gold(g, w, h, R) {
    g.fillStyle = '#e4ddd0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${R() < 0.5 ? 255 : 170},${R() < 0.5 ? 250 : 160},${R() < 0.5 ? 240 : 150},0.06)`; g.beginPath(); g.ellipse(R() * w, R() * h, 20 + R() * 90, 6 + R() * 30, R() * PI, 0, TAU); g.fill(); }
    const arcs = 4;
    for (let i = 0; i < arcs; i++) { // sweeping charcoal arcs
      g.strokeStyle = i % 2 ? 'rgba(46,42,40,0.85)' : 'rgba(120,92,62,0.75)';
      g.lineWidth = w * (0.02 + R() * 0.05); g.lineCap = 'round';
      g.beginPath();
      const cx = w * (0.2 + R() * 0.6), cy = h * (0.6 + R() * 0.6), rr = Math.min(w, h) * (0.35 + R() * 0.4);
      g.arc(cx, cy, rr, PI * (1.05 + R() * 0.2), PI * (1.7 + R() * 0.25));
      g.stroke();
    }
    for (let i = 0; i < 60; i++) { // gold leaf flakes
      g.fillStyle = `rgba(${200 + R() * 40},${160 + R() * 30},${70 + R() * 30},${0.75 + R() * 0.25})`;
      const x = w * (0.3 + R() * 0.5), y = h * (0.2 + R() * 0.5), s = 6 + R() * 40;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + R() * 8); g.lineTo(x + s * 0.8, y + s * 0.6); g.lineTo(x - R() * 6, y + s * 0.5); g.fill();
    }
    brushTexture(g, w, h, R, 2200);
  },
  geometric(g, w, h, R) {
    g.fillStyle = '#efe8da'; g.fillRect(0, 0, w, h);
    const pal = ['#1f3b4d', '#c8553d', '#e0b25b', '#5b7f6e', '#2b2b2b'];
    for (let i = 0; i < 9; i++) {
      g.fillStyle = pal[i % pal.length]; g.globalAlpha = 0.92;
      const x = R() * w, y = R() * h, r = Math.min(w, h) * (0.08 + R() * 0.22);
      if (i % 3 === 0) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
      else if (i % 3 === 1) g.fillRect(x - r, y - r * 0.4, r * 2, r * 0.8);
      else { g.beginPath(); g.arc(x, y, r, 0, PI); g.fill(); }
    }
    g.globalAlpha = 1;
    brushTexture(g, w, h, R, 900);
  },
};
function brushTexture(g, w, h, R, n) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${R() < 0.5 ? 255 : 0},${R() < 0.5 ? 255 : 0},${R() < 0.5 ? 255 : 0},${R() * 0.05})`;
    g.fillRect(R() * w, R() * h, 4 + R() * 18, 1 + R() * 2);
  }
}
function damageArt(g, w, h, R) {
  g.fillStyle = 'rgba(120,96,60,0.35)'; g.fillRect(0, 0, w, h); // yellowed varnish
  g.globalCompositeOperation = 'saturation';
  g.fillStyle = 'rgba(128,128,128,0.55)'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 5; i++) { // water stains
    const x = R() * w, y = R() * h, r = 40 + R() * 140;
    const grd = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    grd.addColorStop(0, 'rgba(110,84,48,0.05)'); grd.addColorStop(0.85, 'rgba(110,80,40,0.25)'); grd.addColorStop(1, 'rgba(90,64,30,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  g.strokeStyle = 'rgba(40,30,20,0.25)'; g.lineWidth = 0.7; // craquelure
  for (let i = 0; i < 260; i++) { const x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 30, y + (R() - 0.5) * 30); g.lineTo(x + (R() - 0.5) * 40, y + (R() - 0.5) * 40); g.stroke(); }
  // a tear
  g.fillStyle = 'rgba(30,24,18,0.95)';
  const tx = w * (0.25 + R() * 0.5), ty = h * (0.2 + R() * 0.4);
  g.beginPath(); g.moveTo(tx, ty);
  for (let i = 0; i < 8; i++) g.lineTo(tx + i * w * 0.025 + R() * 6, ty + i * h * 0.03 + (R() - 0.5) * 8);
  for (let i = 7; i >= 0; i--) g.lineTo(tx + i * w * 0.025 + 6 + R() * 6, ty + i * h * 0.03 + 6 + (R() - 0.5) * 6);
  g.fill();
}
export function artMat(style, seed, aspect, damaged = false) {
  const key = `art-${style}-${seed}-${aspect.toFixed(2)}-${damaged}`;
  return cachedMat(key, () => {
    const W = 1024, H = clamp(Math.round(1024 / aspect), 192, 2048);
    const t = canvasTex(key, W, H, (g, w, h, R) => { ART[style](g, w, h, R); if (damaged) damageArt(g, w, h, R); });
    return new THREE.MeshPhysicalMaterial({ map: t, roughness: damaged ? 0.95 : 0.62, clearcoat: damaged ? 0 : 0.25, clearcoatRoughness: 0.4 });
  });
}

// rectangular frame (moulding layers), in XY, back at z=0, around an opening w x h centred at (0, cy)
export function frameRect(k, mat, w, h, fw, depth, cy, z0 = 0, r = 0.004) {
  const ow = w + fw * 2;
  k.add(rbox(ow, fw, depth, r), mat, 0, cy + h / 2 + fw / 2, z0 + depth / 2);
  k.add(rbox(ow, fw, depth, r), mat, 0, cy - h / 2 - fw / 2, z0 + depth / 2);
  k.add(rbox(fw, h, depth, r), mat, -(w / 2 + fw / 2), cy, z0 + depth / 2);
  k.add(rbox(fw, h, depth, r), mat, w / 2 + fw / 2, cy, z0 + depth / 2);
}
function canvasPanel(k, artM, w, h, cy, z0, depth = 0.035) {
  const edge = MAT.fabric(0xe9e2d2, { weave: 'linen' });
  k.add(box(w, h, depth), edge, 0, cy, z0 + depth / 2);
  const face = new THREE.PlaneGeometry(w, h);
  k.addKeepUV(face, artM, xf(0, cy, z0 + depth + 0.0008));
}

// ------------------------------------------------------------------ leaves & plants
const LEAF = {
  fiddle: { color: '#3d6b2f', vein: 'rgba(196,214,150,0.55)', w: (s) => (0.32 + 0.68 * Math.pow(s, 0.7)) * (1 - Math.pow(s, 5)) * (1 - 0.14 * Math.exp(-Math.pow((s - 0.42) / 0.12, 2))) },
  monstera: { color: '#24532b', vein: 'rgba(150,190,120,0.5)', w: (s) => Math.pow(Math.sin(PI * Math.pow(s, 0.8)), 0.7) * (s < 0.08 ? 0.75 : 1) },
  paradise: { color: '#3b6b4c', vein: 'rgba(215,225,190,0.6)', w: (s) => Math.pow(Math.sin(PI * s), 0.55) * 0.92 },
  snake: { color: '#2e5a36', vein: 'rgba(150,180,110,0.35)', w: (s) => Math.pow(1 - Math.pow(s, 3), 0.6) * (0.6 + 0.4 * Math.sin(PI * Math.min(1, s * 1.6))) },
  fern: { color: '#4c7f34', vein: 'rgba(200,220,150,0.5)', w: (s) => Math.pow(Math.sin(PI * s), 0.8) },
};
function leafPaint(sp, dead) {
  return (g, w, h, R) => {
    const L = LEAF[sp];
    g.clearRect(0, 0, w, h);
    if (sp === 'olive') { // a sprig of small leaves
      g.strokeStyle = dead ? '#5a4630' : '#5b5239'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(w / 2, h); g.quadraticCurveTo(w * 0.45, h * 0.5, w * 0.52, 0); g.stroke();
      for (let i = 0; i < 14; i++) {
        const s = i / 14, y = h * (1 - s * 0.95), x = w / 2 + Math.sin(s * 2) * 6, side = i % 2 ? 1 : -1;
        g.save(); g.translate(x, y); g.rotate(side * (0.7 + R() * 0.3) - 0.1);
        const ll = h * (0.13 + R() * 0.05), lw = w * 0.07;
        const grd = g.createLinearGradient(-lw, 0, lw, 0);
        const c1 = dead ? '#8c7346' : '#6f8256', c2 = dead ? '#a88a55' : '#a7b597';
        grd.addColorStop(0, c1); grd.addColorStop(1, c2);
        g.fillStyle = grd;
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(lw, -ll * 0.5, 0, -ll); g.quadraticCurveTo(-lw, -ll * 0.5, 0, 0); g.fill();
        g.restore();
      }
      return;
    }
    const cx = w / 2, pts = 64;
    const edge = (s) => L.w(s) * (w / 2 - 4) * (dead ? 0.8 + 0.2 * Math.sin(s * 40) : 1) * (1 + (sp === 'fiddle' ? 0.03 * Math.sin(s * 34) : 0));
    const outline = new Path2D();
    for (let i = 0; i <= pts; i++) { const s = i / pts; outline.lineTo(cx + edge(s), h * (1 - s)); }
    for (let i = pts; i >= 0; i--) { const s = i / pts; outline.lineTo(cx - edge(s), h * (1 - s)); }
    outline.closePath();
    const grd = g.createLinearGradient(0, 0, w, 0);
    const base = dead ? '#8a6a3c' : L.color;
    grd.addColorStop(0, rgba(tone(base, 0.75))); grd.addColorStop(0.5, rgba(tone(base, 1.15))); grd.addColorStop(1, rgba(tone(base, 0.8)));
    g.fillStyle = grd; g.fill(outline);
    if (sp === 'snake' && !dead) { // banding + yellow margins
      g.save(); g.clip(outline);
      for (let y = 0; y < h; y += 10 + R() * 14) { g.strokeStyle = 'rgba(160,190,120,0.35)'; g.lineWidth = 3 + R() * 4; g.beginPath(); g.moveTo(0, y); for (let x = 0; x < w; x += 10) g.lineTo(x, y + Math.sin(x * 0.2 + y) * 4); g.stroke(); }
      g.strokeStyle = 'rgba(214,196,90,0.9)'; g.lineWidth = 12; g.stroke(outline);
      g.restore();
    }
    if (dead) for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(60,40,20,${0.2 + R() * 0.4})`; g.beginPath(); g.arc(R() * w, R() * h, 3 + R() * 14, 0, TAU); g.fill(); }
    // veins
    g.strokeStyle = L.vein; g.lineWidth = sp === 'paradise' || sp === 'snake' ? 3 : 5;
    g.beginPath(); g.moveTo(cx, h); g.lineTo(cx, h * 0.03); g.stroke();
    g.lineWidth = 1.6;
    const step = sp === 'paradise' ? 0.025 : 0.07;
    if (sp !== 'snake') for (let s = 0.06; s < 0.94; s += step) {
      for (const side of [-1, 1]) {
        g.beginPath(); g.moveTo(cx, h * (1 - s));
        const ex = cx + side * edge(Math.min(1, s + 0.06)) * 0.95;
        g.quadraticCurveTo(cx + side * edge(s) * 0.5, h * (1 - s - 0.015), ex, h * (1 - s - (sp === 'paradise' ? 0.02 : 0.08)));
        g.stroke();
      }
    }
    g.globalCompositeOperation = 'destination-out';
    if (sp === 'monstera') { // splits and fenestrations
      for (let s = 0.18; s < 0.9; s += 0.11 + R() * 0.03) for (const side of [-1, 1]) {
        g.beginPath();
        const y = h * (1 - s), depth = edge(s) * (0.45 + R() * 0.3);
        g.moveTo(cx + side * (edge(s) + 6), y - 6);
        g.lineTo(cx + side * (edge(s) - depth), y + 2);
        g.lineTo(cx + side * (edge(s) + 6), y + 10 + R() * 6);
        g.fill();
        if (R() < 0.8) { g.beginPath(); g.ellipse(cx + side * edge(s) * 0.28, y + 8, 5 + R() * 4, 10 + R() * 6, side * 0.4, 0, TAU); g.fill(); }
      }
    }
    if (sp === 'paradise' || sp === 'fern') {
      const cuts = sp === 'fern' ? 40 : 5;
      for (let i = 0; i < cuts; i++) {
        const s = sp === 'fern' ? i / cuts : 0.2 + R() * 0.7, side = sp === 'fern' ? (i % 2 ? 1 : -1) : (R() < 0.5 ? -1 : 1);
        const y = h * (1 - s);
        g.lineWidth = sp === 'fern' ? 4 : 2;
        g.strokeStyle = '#000';
        g.beginPath(); g.moveTo(cx + side * (edge(s) + 4), y - 4); g.lineTo(cx + side * (sp === 'fern' ? 6 : edge(s) * (0.2 + R() * 0.4)), y + 6); g.stroke();
      }
    }
    g.globalCompositeOperation = 'source-over';
  };
}
export function leafMat(sp, dead = false) {
  return cachedMat(`leaf-${sp}-${dead}`, () => {
    const t = canvasTex(`leaftex-${sp}-${dead}`, 256, 512, leafPaint(sp, dead));
    const m = MAT.leaf(0xffffff).clone();
    m.map = t;
    m.alphaTest = 0.45;
    m.color.set(0xffffff);
    m.sheenColor = new THREE.Color(dead ? 0x806040 : 0x9fcf80);
    m.sheen = 0.25;
    m.roughness = dead ? 0.85 : 0.5;
    return m;
  });
}
// Leaf strip: base at origin, extends along +Y, upper face +Z, V-folded along the
// midrib and curling backwards towards the tip.
export function leafGeo(len, wid, { fold = 0.18, curl = 0.25, twist = 0, segL = 8, segW = 4 } = {}) {
  const g = new THREE.PlaneGeometry(wid, len, segW, segL);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), s = p.getY(i) / len + 0.5, t = x / (wid / 2);
    const z = fold * Math.abs(t) * wid * 0.5 - curl * len * s * s;
    const y = s * len * (1 - curl * 0.25 * s * s);
    const a = twist * s;
    p.setXYZ(i, x * Math.cos(a), y, z + x * Math.sin(a));
  }
  g.computeVertexNormals();
  return g;
}
// orient a leaf: yaw around the plant, pitch from vertical (0 up .. PI/2 horizontal)
export const leafM = (x, y, z, yaw, pitch, roll = 0, s = 1) => xf(x, y, z, -pitch, yaw + PI, roll, s, s, s, 'YXZ');

const stemMat = () => MAT.leaf(0x4f6e35);
const deadStemMat = () => MAT.leaf(0x6e5a3a);

// Planter: returns { top, r } (soil height, inner radius)
export function pot(k, style, r, h, { dead = false, seed = 1 } = {}) {
  const soilM = dead ? MAT.concrete(0x6b5642) : MAT.stone('riverRock');
  let mat, P;
  if (style === 'urn') {
    mat = MAT.ceramic(0x23383a);
    P = [[0, 0], [r * 0.55, 0], [r * 0.6, h * 0.06], [r * 0.52, h * 0.1], [r * 0.85, h * 0.35], [r, h * 0.62], [r * 0.9, h * 0.86], [r * 0.95, h * 0.94], [r * 1.02, h], [r * 0.9, h], [r * 0.85, h * 0.9]];
  } else if (style === 'cylinder') {
    mat = MAT.concrete(0x9d978d);
    P = [[0, 0], [r * 0.9, 0], [r * 0.97, h * 0.02], [r, h * 0.08], [r, h * 0.97], [r * 0.97, h], [r * 0.88, h], [r * 0.87, h * 0.9]];
  } else if (style === 'ribbed') {
    mat = MAT.concrete(0xb47a58);
    P = [[0, 0], [r * 0.7, 0], [r * 0.78, h * 0.06]];
    for (let i = 1; i <= 8; i++) P.push([r * (0.82 + 0.18 * (i / 8)) + (i % 2 ? r * 0.035 : 0), h * (0.06 + 0.92 * (i / 8))]);
    P.push([r * 0.9, h], [r * 0.88, h * 0.9]);
  } else if (style === 'bowl') {
    mat = MAT.marble('travertine');
    P = [[0, 0], [r * 0.6, 0], [r * 0.64, h * 0.05], [r * 0.9, h * 0.35], [r, h * 0.75], [r, h], [r * 0.9, h], [r * 0.88, h * 0.85]];
  } else { // brass
    mat = MAT.metal('brass');
    P = [[0, 0], [r * 0.75, 0], [r * 0.8, h * 0.04], [r * 0.95, h * 0.5], [r, h * 0.96], [r * 1.02, h], [r * 0.92, h], [r * 0.9, h * 0.9]];
  }
  const innerTop = P[P.length - 1];
  if (dead) { // cracked: a wedge missing, shard on the floor
    k.add(lathe(P, 40, 0.5, TAU - 0.5), mat);
    const shard = new THREE.CylinderGeometry(r * 0.95, r * 0.9, h * 0.35, 8, 1, true, 0, 0.5);
    shard.rotateZ(PI / 2);
    k.add(shard, mat, r * 1.5, r * 0.3, r * 0.5, 0, 0.6, 0);
    k.add(cyl(innerTop[0] * 0.98, innerTop[0] * 0.98, 0.02, 28), soilM, 0, innerTop[1] - 0.02, 0);
    const spill = new THREE.SphereGeometry(r * 0.55, 14, 6, 0, TAU, 0, PI / 2);
    spill.scale(1, 0.12, 0.7);
    k.add(spill, soilM, r * 1.05, 0, r * 0.25);
  } else {
    k.add(lathe(P, 40), mat);
    k.add(cyl(innerTop[0] * 0.99, innerTop[0] * 0.99, 0.02, 32), soilM, 0, innerTop[1] - 0.01, 0);
  }
  return { top: innerTop[1], r: innerTop[0], mat };
}

function fiddleLeafFig(k, H, R, dead) {
  const trunkTop = H * 0.62;
  const bark = MAT.bark();
  const trunk = [[0, 0, 0], [0.03, trunkTop * 0.4, 0.01], [-0.02, trunkTop * 0.8, 0.02], [0.01, trunkTop, 0]];
  k.add(tube(trunk, 0.028, { rs: 8 }), bark);
  const leafM2 = leafMat('fiddle', dead);
  const branches = 3;
  for (let b = 0; b < branches; b++) {
    const yaw = (b / branches) * TAU + R() * 0.6;
    const len = H * (0.22 + R() * 0.12);
    const p0 = V3(0, trunkTop * (0.75 + b * 0.1), 0);
    const p1 = V3(Math.cos(yaw) * len * 0.5, p0.y + len * 0.55, Math.sin(yaw) * len * 0.5);
    const p2 = V3(Math.cos(yaw) * len * 0.7, Math.min(H - 0.35, p0.y + len * 1.2), Math.sin(yaw) * len * 0.7);
    k.add(tube([p0, p1, p2], 0.016, { rs: 6 }), bark);
    const c = curve([p0, p1, p2]);
    const n = dead ? 4 : 11;
    for (let i = 0; i < n; i++) {
      const s = 0.2 + (i / n) * 0.8, q = c.getPoint(s);
      const ll = 0.26 + R() * 0.1;
      const pitch = dead ? 2.3 + R() * 0.5 : 0.55 + R() * 0.55 - s * 0.3;
      k.addKeepUV(leafGeo(ll, ll * 0.72, { fold: 0.2, curl: dead ? 0.6 : 0.12 + R() * 0.1, twist: (R() - 0.5) * 0.4 }), leafM2, leafM(q.x, q.y, q.z, i * 2.4 + yaw, pitch, (R() - 0.5) * 0.5));
    }
  }
  // crown leaves on the trunk top
  for (let i = 0; i < (dead ? 2 : 7); i++) {
    k.addKeepUV(leafGeo(0.3, 0.22, { fold: 0.2, curl: dead ? 0.7 : 0.15 }), leafM2, leafM(0, trunkTop + i * 0.05, 0, i * 2.4, dead ? 2.4 : 0.35 + i * 0.08));
  }
}
function birdOfParadise(k, H, R, dead, top) {
  const lm = leafMat('paradise', dead), sm = dead ? deadStemMat() : stemMat();
  const n = dead ? 5 : 11;
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * TAU + R() * 0.5, lean = 0.08 + R() * 0.22;
    const hh = (H - top) * (0.45 + R() * 0.25);
    const end = V3(Math.cos(yaw) * hh * lean, top + hh, Math.sin(yaw) * hh * lean);
    const mid = V3(end.x * 0.4, top + hh * 0.5, end.z * 0.4);
    if (dead) { end.y = top + hh * 0.5; end.x *= 2.4; end.z *= 2.4; }
    k.add(tube([[0, top, 0], mid, end], 0.008, { rs: 5 }), sm);
    const ll = Math.min(H - end.y, 0.55 + R() * 0.15);
    k.addKeepUV(leafGeo(Math.max(0.25, ll), 0.22, { fold: 0.12, curl: dead ? 0.8 : 0.1, twist: (R() - 0.5) * 0.6, segL: 10 }), lm,
      leafM(end.x, end.y, end.z, yaw + PI + (R() - 0.5) * 0.4, dead ? 2.0 + R() * 0.6 : lean * 1.4 + 0.1, (R() - 0.5) * 0.4));
  }
}
function oliveTree(k, H, R, dead, top, spread = 1) {
  const bark = MAT.bark();
  const trunkTop = top + (H - top) * 0.45;
  for (let s = 0; s < 3; s++) { // three twisted stems = gnarled trunk
    const a = (s / 3) * TAU;
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6, ang = a + t * 2.2;
      pts.push(V3(Math.cos(ang) * 0.022 + Math.sin(t * 5) * 0.015, top + (trunkTop - top) * t, Math.sin(ang) * 0.022));
    }
    k.add(tube(pts, 0.02 - s * 0.003, { rs: 6 }), bark);
  }
  const sm = leafMat('olive', dead);
  const crownR = (H - trunkTop) * 0.55 * spread;
  const nb = 5;
  for (let b = 0; b < nb; b++) {
    const yaw = (b / nb) * TAU + R();
    const end = V3(Math.cos(yaw) * crownR * 0.75, trunkTop + (H - trunkTop) * (0.35 + R() * 0.3), Math.sin(yaw) * crownR * 0.75);
    k.add(tube([[0, trunkTop - 0.02, 0], [end.x * 0.4, (trunkTop + end.y) / 2, end.z * 0.4], end], 0.011, { rs: 5 }), bark);
  }
  const sprigs = dead ? 25 : 150;
  const cy = trunkTop + (H - trunkTop) * 0.55;
  for (let i = 0; i < sprigs; i++) {
    const u = R() * TAU, v = Math.acos(2 * R() - 1);
    const rr = crownR * (0.55 + R() * 0.45);
    const x = Math.cos(u) * Math.sin(v) * rr, y = cy + Math.cos(v) * rr * 0.62, z = Math.sin(u) * Math.sin(v) * rr;
    if (dead && R() < 0.4) continue;
    k.addKeepUV(leafGeo(0.2, 0.1, { fold: 0.05, curl: dead ? 0.5 : 0.15, segL: 3, segW: 1 }), sm, leafM(x, dead ? y - 0.1 : y, z, u + PI / 2 + R(), 0.9 + R() * 1.1, R() * 2));
  }
}
function snakePlant(k, H, R, dead, top) {
  const lm = leafMat('snake', dead);
  const n = dead ? 6 : 13;
  for (let i = 0; i < n; i++) {
    const yaw = R() * TAU, rr = R() * 0.07;
    const ll = (H - top) * (0.55 + R() * 0.45);
    k.addKeepUV(leafGeo(ll, 0.075, { fold: 0.35, curl: dead ? 0.9 : 0.04, twist: (R() - 0.5) * 1.2, segL: 6, segW: 2 }), lm,
      leafM(Math.cos(yaw) * rr, top - 0.02, Math.sin(yaw) * rr, yaw, dead ? 1.2 + R() * 0.8 : 0.05 + R() * 0.18));
  }
}
function monsteraPlant(k, H, R, dead, top) {
  const lm = leafMat('monstera', dead), sm = dead ? deadStemMat() : stemMat();
  const n = dead ? 3 : 8;
  for (let i = 0; i < n; i++) {
    const yaw = (i / n) * TAU + R() * 0.4;
    const hh = (H - top) * (0.35 + R() * 0.35), lean = 0.35 + R() * 0.3;
    const end = V3(Math.cos(yaw) * hh * lean, top + hh * (dead ? 0.5 : 1), Math.sin(yaw) * hh * lean);
    k.add(tube([[0, top, 0], [end.x * 0.3, top + hh * 0.6, end.z * 0.3], end], 0.007, { rs: 5 }), sm);
    const ll = Math.min(0.42, (H - top) * 0.45);
    k.addKeepUV(leafGeo(ll, ll * 0.92, { fold: 0.1, curl: dead ? 0.7 : 0.18, segL: 8, segW: 6 }), lm,
      leafM(end.x, end.y - 0.02, end.z, yaw + PI, dead ? 2.4 : 1.0 + R() * 0.35, (R() - 0.5) * 0.3));
  }
}
function fallenLeaves(k, sp, n, spread, seed) {
  const R = rand(seed), lm = leafMat(sp, true);
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, r = spread * (0.5 + R() * 0.6);
    k.addKeepUV(leafGeo(0.18 + R() * 0.1, 0.13, { fold: -0.15, curl: -0.12, segL: 4, segW: 2 }), lm, leafM(Math.cos(a) * r, 0.015, Math.sin(a) * r, R() * TAU, PI / 2 - 0.06, (R() - 0.5) * 0.2));
  }
}

function plantBuild(kind, potStyle, { dead = false, seed = 7 } = {}) {
  return (ctx, slot) => {
    const { w, h } = sz(slot, 0.6, 0.6, kind === 'snake' || kind === 'monstera' || kind === 'bonsai' ? 1.0 : 2.0);
    const k = kit(), R = rand(seed);
    const pr = Math.min(w * 0.36, kind === 'fiddle' || kind === 'olive' ? 0.3 : 0.22);
    const ph = Math.min(h * 0.28, kind === 'bonsai' ? 0.16 : pr * 1.6);
    const P = pot(k, potStyle, pr, ph, { dead, seed });
    if (kind === 'fiddle') k.push(xf(0, P.top, 0)), fiddleLeafFig(k, h - P.top, R, dead), k.pop();
    else if (kind === 'paradise') birdOfParadise(k, h, R, dead, P.top);
    else if (kind === 'olive') oliveTree(k, h, R, dead, P.top, Math.min(1.2, w / 0.7));
    else if (kind === 'bonsai') oliveTree(k, h, R, dead, P.top, 0.7);
    else if (kind === 'snake') snakePlant(k, h, R, dead, P.top);
    else monsteraPlant(k, h, R, dead, P.top);
    if (dead) fallenLeaves(k, kind === 'olive' || kind === 'bonsai' ? 'fiddle' : kind === 'snake' ? 'snake' : kind === 'paradise' ? 'paradise' : 'fiddle', 6, pr * 1.4, seed + 1);
    if (dead) cobweb(k, -pr * 0.6, h * 0.55, 0, 0.25, 0.2, 0.8, 0);
    const g = k.build();
    g.userData.footprint = [pr * 2.1, pr * 2.1];
    return g;
  };
}

// ------------------------------------------------------------------ flowers
export function bouquet(k, x, y, z, H, kind = 'peony', seed = 3) {
  const R = rand(seed);
  if (kind === 'orchid') {
    const petal = MAT.leaf(0xf5f1f4), lip = MAT.leaf(0xc85a8a), sm = stemMat();
    for (let s = 0; s < 3; s++) {
      const yaw = (s / 3) * TAU + R() * 0.5;
      const top = V3(x + Math.cos(yaw) * H * 0.25, y + H * (0.8 + R() * 0.2), z + Math.sin(yaw) * H * 0.25);
      const c = curve([[x, y, z], [x + Math.cos(yaw) * 0.02, y + H * 0.6, z + Math.sin(yaw) * 0.02], top]);
      k.add(tube(c, 0.003, { rs: 4 }), sm);
      for (let i = 0; i < 7; i++) {
        const q = c.getPoint(0.5 + i * 0.075);
        for (let p = 0; p < 5; p++) {
          const g = sph(0.022, 8, 4); g.scale(1, 0.25, 0.6);
          k.add(g, p === 4 ? lip : petal, q.x, q.y - 0.02, q.z, 0.3, yaw + (p / 5) * TAU, 1.2);
        }
      }
    }
    for (let i = 0; i < 4; i++) k.addKeepUV(leafGeo(0.18, 0.07, { fold: 0.2, curl: 0.3 }), leafMat('paradise'), leafM(x, y - 0.02, z, i * 1.6, 1.3));
    return;
  }
  if (kind === 'branch') {
    const bark = MAT.bark(), bloom = MAT.leaf(0xf2c6cf);
    for (let s = 0; s < 4; s++) {
      const yaw = R() * TAU;
      const pts = [[x, y, z], [x + Math.cos(yaw) * H * 0.15, y + H * 0.5, z + Math.sin(yaw) * H * 0.15], [x + Math.cos(yaw) * H * 0.35, y + H * (0.85 + R() * 0.15), z + Math.sin(yaw) * H * 0.35]];
      const c = curve(pts);
      k.add(tube(c, 0.005, { rs: 4 }), bark);
      for (let i = 0; i < 18; i++) {
        const q = c.getPoint(0.35 + R() * 0.65);
        k.add(sph(0.014 + R() * 0.008, 7, 5), bloom, q.x + (R() - 0.5) * 0.05, q.y + (R() - 0.5) * 0.04, q.z + (R() - 0.5) * 0.05);
      }
    }
    return;
  }
  // peony / garden roses dome
  const cols = [0xf4d7d9, 0xfaf3ea, 0xe7a7b3, 0xf0e1c8];
  const sm = stemMat();
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + R(), rr = i === 0 ? 0 : H * 0.18 * (0.6 + R() * 0.4);
    const bx = x + Math.cos(a) * rr, bz = z + Math.sin(a) * rr, by = y + H * (0.75 + R() * 0.15) - rr * 0.4;
    k.add(tube([[x, y, z], [bx * 0.5 + x * 0.5, (y + by) / 2, bz * 0.5 + z * 0.5], [bx, by, bz]], 0.003, { rs: 4 }), sm);
    const pm = MAT.leaf(cols[i % cols.length]);
    const br = H * (0.07 + R() * 0.03);
    for (let l = 0; l < 3; l++) {
      const g = sph(br * (1 - l * 0.25), 12, 8); g.scale(1, 0.62, 1);
      k.add(g, pm, bx, by + l * br * 0.18, bz, R() * 0.3, R() * 3, 0);
    }
  }
  for (let i = 0; i < 7; i++) k.addKeepUV(leafGeo(H * 0.25, H * 0.12, { fold: 0.25, curl: 0.4 }), leafMat('fiddle'), leafM(x, y + H * 0.45, z, i * 0.9, 1.2 + R() * 0.3));
}

// ------------------------------------------------------------------ rugs
function rugPaint(pattern, a, b, c, damaged, aspect) {
  return (g, w, h, R) => {
    if (pattern === 'persian') {
      g.fillStyle = a; g.fillRect(0, 0, w, h);
      const bw = Math.min(w, h) * 0.1;
      g.fillStyle = b; g.fillRect(bw * 0.3, bw * 0.3, w - bw * 0.6, h - bw * 0.6);
      g.fillStyle = a; g.fillRect(bw * 0.55, bw * 0.55, w - bw * 1.1, h - bw * 1.1);
      g.fillStyle = c; g.fillRect(bw, bw, w - bw * 2, h - bw * 2);
      // border motifs
      g.fillStyle = b;
      for (let x = bw; x < w - bw; x += bw * 0.6) for (const y of [bw * 0.62, h - bw * 0.62]) { g.beginPath(); g.ellipse(x, y, bw * 0.14, bw * 0.1, 0, 0, TAU); g.fill(); }
      for (let y = bw; y < h - bw; y += bw * 0.6) for (const x of [bw * 0.62, w - bw * 0.62]) { g.beginPath(); g.ellipse(x, y, bw * 0.1, bw * 0.14, 0, 0, TAU); g.fill(); }
      // field lattice
      g.strokeStyle = rgba(tone(c, 0.7), 0.6); g.lineWidth = 2;
      const cell = bw * 0.9;
      for (let x = bw; x < w - bw; x += cell) for (let y = bw; y < h - bw; y += cell) { g.beginPath(); g.moveTo(x + cell / 2, y); g.lineTo(x + cell, y + cell / 2); g.lineTo(x + cell / 2, y + cell); g.lineTo(x, y + cell / 2); g.closePath(); g.stroke(); g.fillStyle = rgba(tone(c, 1.35), 0.55); g.fillRect(x + cell / 2 - 2, y + cell / 2 - 2, 4, 4); }
      // central medallion
      const cx = w / 2, cy = h / 2, mr = Math.min(w, h) * 0.24;
      for (let i = 0; i < 4; i++) {
        g.fillStyle = [a, b, c, a][i];
        g.beginPath();
        for (let s = 0; s <= 32; s++) { const ang = (s / 32) * TAU, rr = mr * (1 - i * 0.22) * (1 + 0.12 * Math.cos(ang * 8)); g.lineTo(cx + Math.cos(ang) * rr * (aspect > 1 ? 1.3 : 1), cy + Math.sin(ang) * rr * (aspect > 1 ? 1 : 1.3)); }
        g.fill();
      }
    } else if (pattern === 'geometric') {
      g.fillStyle = a; g.fillRect(0, 0, w, h);
      g.strokeStyle = b; g.lineWidth = Math.max(3, w * 0.006);
      const n = 9;
      for (let i = -n; i < n * 2; i++) { g.beginPath(); g.moveTo((i / n) * w, 0); g.lineTo((i / n) * w + h * 0.6, h); g.stroke(); g.beginPath(); g.moveTo((i / n) * w + h * 0.6, 0); g.lineTo((i / n) * w, h); g.stroke(); }
      g.fillStyle = c;
      for (let i = 0; i < 6; i++) g.fillRect(w * (0.1 + R() * 0.7), h * (0.1 + R() * 0.7), w * 0.06, h * 0.06);
      g.strokeStyle = b; g.lineWidth = w * 0.02; g.strokeRect(w * 0.03, h * 0.03, w * 0.94, h * 0.94);
    } else if (pattern === 'runner') {
      g.fillStyle = a; g.fillRect(0, 0, w, h);
      g.fillStyle = b; g.fillRect(0, 0, w * 0.1, h); g.fillRect(w * 0.9, 0, w * 0.1, h);
      g.fillStyle = c; g.fillRect(w * 0.13, 0, w * 0.025, h); g.fillRect(w * 0.845, 0, w * 0.025, h);
      for (let y = 0; y < h; y += h / 4) { g.fillStyle = rgba(tone(a, 0.75), 0.8); g.beginPath(); g.moveTo(w / 2, y + h * 0.04); g.lineTo(w * 0.7, y + h * 0.125); g.lineTo(w / 2, y + h * 0.21); g.lineTo(w * 0.3, y + h * 0.125); g.fill(); }
    } else { // abstract plush (tonal clouds)
      g.fillStyle = a; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        g.fillStyle = rgba(R() < 0.5 ? b : c, 0.08 + R() * 0.12);
        g.beginPath(); g.ellipse(R() * w, R() * h, w * (0.05 + R() * 0.2), h * (0.03 + R() * 0.12), R() * PI, 0, TAU); g.fill();
      }
      g.strokeStyle = rgba(c, 0.35); g.lineWidth = 3;
      for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, R() * h); g.bezierCurveTo(w * 0.3, R() * h, w * 0.6, R() * h, w, R() * h); g.stroke(); }
    }
    for (let i = 0; i < 20000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? 255 : 0},${R() < 0.5 ? 255 : 0},${R() < 0.5 ? 255 : 0},${R() * 0.07})`; g.fillRect(R() * w, R() * h, 1.5, 1.5); }
    if (damaged) {
      g.fillStyle = 'rgba(140,120,90,0.4)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(70,52,30,${0.2 + R() * 0.3})`; g.beginPath(); g.ellipse(R() * w, R() * h, 20 + R() * 90, 14 + R() * 60, R() * 3, 0, TAU); g.fill(); }
      g.fillStyle = 'rgba(200,190,170,0.4)';
      for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(R() * w, R() * h, 10 + R() * 50, 5 + R() * 20, R() * 3, 0, TAU); g.fill(); } // worn bald patches
    }
  };
}
function rugMat(pattern, cols, damaged, aspect, repeatV = 0) {
  const key = `rug-${pattern}-${cols.join('-')}-${damaged}-${aspect.toFixed(2)}`;
  return cachedMat(key + repeatV, () => {
    const W = 1024, H = clamp(Math.round(1024 / aspect), 256, 2048);
    const t = canvasTex(key, W, H, rugPaint(pattern, ...cols.map((c) => hex(c)), damaged, aspect), { repeat: !!repeatV });
    const pile = MAT.carpet(0xffffff).normalMap.clone();
    pile.needsUpdate = true;
    pile.repeat.set(4 * Math.max(1, aspect), 4 * Math.max(1, 1 / aspect));
    const m = new THREE.MeshStandardMaterial({ map: t, normalMap: pile, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1 });
    return m;
  });
}
function planarUV(g, w, d) {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) / w + 0.5; uv[i * 2 + 1] = 0.5 - p.getZ(i) / d; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function stairRunner(k, w, mat, { steps = 12, rise = 2 / 12, run = 4 / 12, rods = MAT.metal('brass') } = {}) {
  // profile in (z, y); local +Z runs up the flight
  const pts = [[-0.02, 0.006]];
  for (let i = 0; i < steps; i++) {
    const z = i * run, y0 = i * rise, y1 = (i + 1) * rise;
    pts.push([z - 0.008, y0 + 0.006], [z - 0.008, y1 - 0.01], [z + 0.006, y1 + 0.006], [z + run, y1 + 0.006]);
  }
  const pos = [], uvs = [];
  let L = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [z0, y0] = pts[i], [z1, y1] = pts[i + 1];
    const l = Math.hypot(z1 - z0, y1 - y0);
    const v0 = L / w, v1 = (L + l) / w;
    pos.push(-w / 2, y0, z0, w / 2, y0, z0, w / 2, y1, z1, -w / 2, y0, z0, w / 2, y1, z1, -w / 2, y1, z1);
    uvs.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
    L += l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.computeVertexNormals();
  k.addKeepUV(g, mat);
  for (let i = 1; i < steps; i++) {
    const rod = cyl(0.007, 0.007, w + 0.12, 12);
    rod.rotateZ(PI / 2);
    k.add(rod, rods, 0, i * rise + 0.014, i * run - 0.022);
    for (const s of [-1, 1]) k.add(sph(0.012, 10, 8), rods, s * (w / 2 + 0.07), i * rise + 0.014, i * run - 0.022);
  }
}
function rugBuild(pattern, cols, { damaged = false, plush = false, fringe = false } = {}) {
  return (ctx, slot) => {
    const P = prm(slot);
    const { w, d } = sz(slot, 2.4, 1.7, 0);
    const k = kit();
    if (P.runner) {
      const steps = P.steps ?? 12;
      const mat = rugMat('runner', cols, damaged, 1, 1);
      stairRunner(k, Math.min(w, 1.4), mat, { steps, rise: P.rise ?? 2 / steps, run: P.run ?? 4 / steps });
      return k.build();
    }
    const t = plush ? 0.024 : 0.012;
    const round = !!P.round;
    const mat = rugMat(pattern, cols, damaged, round ? 1 : w / d);
    let g;
    if (round) g = cyl(w / 2, w / 2, t, 72);
    else g = rbox(w, t, d, plush ? 0.012 : 0.005, 2);
    g.translate(0, t / 2, 0);
    if (plush && !round) { // softly rounded corners
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), cr = 0.12;
        const ex = Math.abs(x) - (w / 2 - cr), ez = Math.abs(z) - (d / 2 - cr);
        if (ex > 0 && ez > 0) { const l = Math.hypot(ex, ez); if (l > cr) { const f = cr / l; p.setX(i, Math.sign(x) * (w / 2 - cr + ex * f)); p.setZ(i, Math.sign(z) * (d / 2 - cr + ez * f)); } }
      }
      g.computeVertexNormals();
    }
    planarUV(g, w, round ? w : d);
    k.addKeepUV(g, mat);
    if (fringe && !round) {
      const fm = damaged ? MAT.dirty(MAT.fabric(0xe9dfc8, { weave: 'cotton' }), 0.7) : MAT.fabric(0xeee5cf, { weave: 'cotton' });
      const strand = box(0.008, 0.003, 0.07);
      const R = rand(4);
      for (const s of [-1, 1]) for (let x = -w / 2 + 0.01; x < w / 2; x += 0.014) {
        k.add(strand, fm, x, 0.003, s * (d / 2 + 0.032), 0, (R() - 0.5) * (damaged ? 0.9 : 0.15), 0);
      }
    }
    if (damaged) {
      stain(k, w * 0.15, t + 0.002, -d * 0.1, 0.5, 11);
      stain(k, -w * 0.25, t + 0.002, d * 0.2, 0.35, 12);
      const curl = rbox(Math.min(0.6, w * 0.25), t, Math.min(0.4, d * 0.2), 0.004, 2); // corner curled up
      planarUV(curl, w, d);
      k.addKeepUV(curl, mat, xf(w / 2 - Math.min(0.3, w * 0.12), 0.075, d / 2 - Math.min(0.2, d * 0.1), -0.22, 0.2, 0.18));
    }
    return k.build();
  };
}

// ------------------------------------------------------------------ painting & mirror
function paintingBuild(style, frame, seed, damaged = false) {
  return (ctx, slot) => {
    const { w, h } = sz(slot, 1.2, 0.06, 0.9);
    const k = kit();
    if (style === 'gold' && w > 2.2 && !damaged) { // premium triptych
      const gap = 0.08, pw = (w - gap * 2) / 3;
      for (let i = 0; i < 3; i++) {
        k.push(xf(-w / 2 + pw / 2 + i * (pw + gap), 0, 0));
        floatFrame(k, MAT.wood('whiteOak', { finish: 'matte' }), pw, h, 0.045);
        canvasPanel(k, artMat(style, seed + i, (pw - 0.06) / (h - 0.06)), pw - 0.06, h - 0.06, h / 2, 0.012, 0.04);
        k.pop();
      }
      return k.build();
    }
    let fw = 0;
    if (frame === 'gilt') {
      fw = clamp(Math.min(w, h) * 0.085, 0.06, 0.14);
      const gold = damaged ? MAT.dirty(MAT.metal('gold'), 0.6) : MAT.metal('gold');
      const iw = w - fw * 2, ih = h - fw * 2;
      frameRect(k, gold, iw + fw * 0.9, ih + fw * 0.9, fw * 0.55, 0.05, h / 2, 0, 0.008);
      frameRect(k, gold, iw + fw * 0.15, ih + fw * 0.15, fw * 0.35, 0.065, h / 2, 0, 0.012);
      frameRect(k, MAT.wood('walnut'), iw, ih, fw * 0.08, 0.055, h / 2, 0, 0.002);
      const bead = piping(iw + fw * 1.2, ih + fw * 1.2, 0.01, 0, 0.007);
      bead.rotateX(PI / 2);
      k.add(bead, gold, 0, h / 2, 0.072);
      canvasPanel(k, artMat(style, seed, iw / ih, damaged), iw, ih, h / 2, 0.01, 0.03);
      if (damaged) { // frame corner broken off, cobweb in corner
        cobweb(k, -w / 2, h, 0.06, Math.min(0.35, w * 0.3));
      }
    } else if (frame === 'float') {
      floatFrame(k, MAT.metal('blackSteel'), w, h, 0.035);
      canvasPanel(k, artMat(style, seed, (w - 0.05) / (h - 0.05), damaged), w - 0.05, h - 0.05, h / 2, 0.01, 0.04);
    } else {
      floatFrame(k, MAT.wood('whiteOak', { finish: 'matte' }), w, h, 0.05);
      canvasPanel(k, artMat(style, seed, (w - 0.07) / (h - 0.07), damaged), w - 0.07, h - 0.07, h / 2, 0.012, 0.045);
    }
    const g = k.build();
    if (damaged) g.rotation.z = 0.045; // hanging askew
    return g;
  };
}
function floatFrame(k, mat, w, h, depth) {
  const t = 0.012;
  frameRect(k, mat, w - t * 2, h - t * 2, t, depth, h / 2, 0, 0.002);
  k.add(box(w - t * 2, h - t * 2, 0.008), MAT.paint(0x1c1c1c), 0, h / 2, 0.004);
}

function mirrorBuild(kind, damaged = false) {
  return (ctx, slot) => {
    const { w, h } = sz(slot, 1.1, 0.06, 1.5);
    const k = kit();
    const glass = damaged ? cachedMat('oldMirror', () => MAT.dirty(MAT.metal('chrome'), 0.75)) : MAT.metal('chrome');
    if (kind === 'gilt') {
      const fw = clamp(w * 0.09, 0.07, 0.13), gold = MAT.metal('gold');
      const iw = w - fw * 2, ih = h - fw * 2.6;
      k.add(box(iw + 0.02, ih + 0.02, 0.01), glass, 0, fw * 1.3 + ih / 2, 0.02);
      frameRect(k, gold, iw, ih, fw, 0.05, fw * 1.3 + ih / 2, 0, 0.012);
      const bead = piping(iw + fw * 0.6, ih + fw * 0.6, 0.01, 0, 0.008);
      bead.rotateX(PI / 2);
      k.add(bead, gold, 0, fw * 1.3 + ih / 2, 0.055);
      // carved crest
      const crest = new THREE.Shape();
      crest.moveTo(-w * 0.3, 0); crest.quadraticCurveTo(-w * 0.15, fw * 1.4, 0, fw * 1.6); crest.quadraticCurveTo(w * 0.15, fw * 1.4, w * 0.3, 0); crest.lineTo(-w * 0.3, 0);
      k.add(extrude(crest, 0.035, 0.008), gold, 0, h - fw * 1.3, 0.025);
      k.add(sph(fw * 0.35, 14, 10), gold, 0, h - fw * 0.4, 0.04);
    } else if (kind === 'round') {
      const r = Math.min(w, h) / 2;
      const disc = new THREE.CircleGeometry(r - 0.02, 64);
      k.add(disc, glass, 0, h / 2, 0.022);
      const rim = tor(r - 0.015, 0.016, 12, 72);
      k.add(rim, MAT.metal('brass'), 0, h / 2, 0.022);
      k.add(cyl(r - 0.03, r - 0.03, 0.02, 48), MAT.wood('walnut'), 0, h / 2, 0.01, PI / 2);
      const strap = rbox(0.05, 0.3, 0.008, 0.004);
      k.add(strap, MAT.leather(0x5a3a26), 0, h - 0.05, 0.03);
    } else { // arched bronze
      const s = new THREE.Shape(), ar = w / 2;
      s.moveTo(-ar, 0); s.lineTo(ar, 0); s.lineTo(ar, h - ar); s.absarc(0, h - ar, ar, 0, PI, false); s.lineTo(-ar, 0);
      const hole = new THREE.Path(), hr = ar - 0.035;
      hole.moveTo(-hr, 0.035); hole.lineTo(hr, 0.035); hole.lineTo(hr, h - ar); hole.absarc(0, h - ar, hr, 0, PI, false); hole.lineTo(-hr, 0.035);
      s.holes.push(hole);
      k.add(extrude(s, 0.04, 0.006, 32), MAT.metal('bronze'), 0, 0, 0.02);
      const gs = new THREE.Shape();
      gs.moveTo(-hr, 0.035); gs.lineTo(hr, 0.035); gs.lineTo(hr, h - ar); gs.absarc(0, h - ar, hr, 0, PI, false); gs.lineTo(-hr, 0.035);
      k.add(new THREE.ShapeGeometry(gs, 32), glass, 0, 0, 0.012);
    }
    if (damaged) {
      const crack = cachedMat('crackLine', () => MAT.paint(0x2a2a2a));
      const R = rand(8);
      let x = -w * 0.1, y = h * 0.6;
      for (let i = 0; i < 9; i++) { const nx = x + (R() - 0.4) * 0.12, ny = y - 0.05 - R() * 0.06; const len = Math.hypot(nx - x, ny - y); k.add(box(0.003, len, 0.002), crack, (x + nx) / 2, (y + ny) / 2, 0.05, 0, 0, Math.atan2(x - nx, ny - y)); x = nx; y = ny; }
      for (let i = 0; i < 4; i++) stain(k, (R() - 0.5) * w * 0.6, h * (0.3 + R() * 0.5), 0.052, 0.3, 30 + i, true);
      cobweb(k, w / 2 - 0.02, h - 0.02, 0.06, 0.3, 0, 0, PI / 2);
    }
    return k.build();
  };
}

// ------------------------------------------------------------------ sculpture & vases
function plinth(k, style, w, h) {
  if (style === 'column') {
    const m = MAT.marble('carrara');
    k.add(rbox(w, 0.08, w, 0.01), m, 0, 0.04, 0);
    k.add(lathe([[0, 0], [w * 0.38, 0], [w * 0.38, 0.03], [w * 0.32, 0.06], [w * 0.3, h - 0.18], [w * 0.36, h - 0.12], [w * 0.36, h - 0.1], [0, h - 0.1]], 40), m, 0, 0.08, 0);
    k.add(rbox(w * 0.92, 0.1, w * 0.92, 0.01), m, 0, h - 0.05, 0);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU; k.add(cyl(0.008, 0.008, h - 0.36, 6), MAT.dirty(m, 0.15), Math.cos(a) * w * 0.305, 0.08 + 0.06 + (h - 0.36) / 2, Math.sin(a) * w * 0.305); }
  } else if (style === 'steel') {
    k.add(rbox(w, h, w, 0.006), MAT.metal('blackSteel'), 0, h / 2, 0);
    k.add(rbox(w + 0.01, 0.012, w + 0.01, 0.004), MAT.metal('brass'), 0, h - 0.006, 0);
  } else {
    k.add(cyl(w / 2, w / 2, h, 48), MAT.marble('travertine'), 0, h / 2, 0);
    k.add(cyl(w / 2 + 0.005, w / 2 + 0.005, 0.02, 48), MAT.metal('bronze'), 0, 0.01, 0);
  }
}
function sculptureBuild(kind, damaged = false) {
  return (ctx, slot) => {
    const { w, d, h } = sz(slot, 0.6, 0.6, 1.5);
    const base = Math.min(w, d) * 0.85;
    const ph = prm(slot).plinth === false ? 0 : Math.min(h * 0.6, 1.0);
    const sh = h - ph;
    const k = kit();
    if (ph) plinth(k, kind === 'urn' ? 'column' : kind === 'loop' ? 'steel' : 'stone', base, ph);
    k.push(xf(0, ph, 0));
    if (kind === 'urn') { // classical amphora
      const m = damaged ? MAT.stone('limestone') : MAT.marble('carrara');
      const r = Math.min(base * 0.42, sh * 0.3);
      const P = [[0, 0], [r * 0.55, 0], [r * 0.58, sh * 0.04], [r * 0.3, sh * 0.1], [r * 0.32, sh * 0.15], [r * 0.85, sh * 0.35], [r, sh * 0.52], [r * 0.8, sh * 0.72], [r * 0.38, sh * 0.85], [r * 0.34, sh * 0.92], [r * 0.5, sh * 0.97], [r * 0.48, sh], [r * 0.3, sh]];
      k.add(lathe(P, 48), m);
      for (const s of [-1, 1]) k.add(tube([[s * r * 0.36, sh * 0.9, 0], [s * r * 0.95, sh * 0.92, 0], [s * r * 0.98, sh * 0.72, 0], [s * r * 0.82, sh * 0.62, 0]], r * 0.07, { rs: 8 }), m);
      if (damaged) { debris(k, m, r * 1.6, r * 0.4, 0.4, 7, 21, 0.04); k.add(lathe(P.slice(-4), 16, 0, 1.2), m, r * 0.8, -ph + 0.03, r, 1.3, 0.3, 0); }
    } else if (kind === 'loop') { // abstract bronze knot
      const m = MAT.metal('bronze');
      const R = Math.min(sh * 0.32, base * 0.45);
      const knot = new THREE.TorusKnotGeometry(R * 0.62, R * 0.17, 180, 16, 2, 3);
      k.add(knot, m, 0, sh * 0.5 + 0.02, 0, 0.3, 0.4, 0);
      k.add(cyl(0.018, 0.018, sh * 0.5 - R * 0.4, 12), MAT.metal('blackSteel'), 0, (sh * 0.5 - R * 0.4) / 2, 0);
    } else { // stacked polished river stones + ribbon (contemporary)
      const m = MAT.marble('nero'), m2 = MAT.metal('chrome');
      let y = 0;
      const n = 4;
      for (let i = 0; i < n; i++) {
        const r = base * (0.42 - i * 0.07), hh = Math.min(r * 0.75, (sh * 0.55) / n);
        const g = sph(r, 32, 16); g.scale(1, hh / r, 0.85);
        k.add(g, i % 2 ? MAT.marble('calacatta') : m, (i % 2 ? 0.02 : -0.015), y + hh * 0.9, 0, 0, i * 0.7, 0);
        y += hh * 1.75;
      }
      const ribbon = [];
      for (let i = 0; i <= 40; i++) { const t = i / 40; ribbon.push(V3(Math.sin(t * PI * 2.2) * base * 0.22, y + t * (sh - y - 0.04), Math.cos(t * PI * 2.2) * base * 0.12)); }
      k.add(tube(ribbon, 0.022, { rs: 10 }), m2);
    }
    k.pop();
    const g = k.build();
    g.userData.footprint = [Math.max(base, 0.3), Math.max(base, 0.3)];
    return g;
  };
}
function vaseBuild(kind, damaged = false) {
  return (ctx, slot) => {
    const { w, h } = sz(slot, 0.5, 0.5, 1.1);
    const k = kit();
    if (kind === 'jar') { // blue & white style ginger jar on stand + peonies
      const r = Math.min(w * 0.4, 0.24), jh = Math.min(h * 0.5, r * 2.4);
      const por = damaged ? MAT.dirty(MAT.porcelain(0xeef1f5), 0.5) : MAT.porcelain(0xeef1f5);
      const blue = MAT.ceramic(0x1f3f7a);
      k.add(lathe([[0, 0], [r * 1.05, 0], [r * 1.05, 0.06], [0, 0.06]], 40), MAT.wood('ebony', { finish: 'gloss' }));
      const P = [[0, 0.06], [r * 0.65, 0.06], [r * 0.95, jh * 0.3], [r, jh * 0.55], [r * 0.75, jh * 0.85], [r * 0.45, jh * 0.95], [r * 0.42, jh], [0, jh]];
      k.add(lathe(P, 48), por);
      for (let i = 0; i < 3; i++) k.add(tor(r * (0.97 - i * 0.12), 0.004, 6, 60), blue, 0, jh * (0.4 + i * 0.17), 0, PI / 2);
      if (!damaged) bouquet(k, 0, jh - 0.01, 0, Math.min(h - jh, 0.6), 'peony', 4);
      else { stain(k, 0, 0.002, 0, 0.5, 40); bouquet(k, 0, jh - 0.01, 0, Math.min(h - jh, 0.5) * 0.6, 'branch', 9); }
    } else if (kind === 'pampas') { // pair of matte vessels with dried grasses
      const m = MAT.ceramic(0xd8cfc0), m2 = MAT.concrete(0x6e665c);
      const r1 = Math.min(w * 0.22, 0.16);
      k.add(lathe([[0, 0], [r1 * 0.8, 0], [r1, h * 0.2], [r1 * 0.65, h * 0.42], [r1 * 0.35, h * 0.52], [r1 * 0.4, h * 0.55], [r1 * 0.3, h * 0.55]], 40), m, -w * 0.18, 0, 0);
      k.add(lathe([[0, 0], [r1 * 0.9, 0], [r1 * 1.1, h * 0.12], [r1 * 0.9, h * 0.28], [r1 * 0.45, h * 0.32], [r1 * 0.35, h * 0.32]], 40), m2, w * 0.2, 0, w * 0.05);
      const plume = MAT.fabric(0xe9dcc2, { weave: 'boucle' }), stalk = MAT.leaf(0xc2ad85);
      const R = rand(17);
      for (let i = 0; i < 9; i++) {
        const a = R() * TAU, lean = 0.1 + R() * 0.25, L = h * (0.2 + R() * 0.2);
        const end = V3(-w * 0.18 + Math.cos(a) * L * lean, h * 0.5 + L, Math.sin(a) * L * lean);
        k.add(tube([[-w * 0.18, h * 0.5, 0], [-w * 0.18 + Math.cos(a) * L * lean * 0.4, h * 0.5 + L * 0.5, Math.sin(a) * L * lean * 0.4], end], 0.003, { rs: 4 }), stalk);
        const p = sph(0.035, 10, 8); p.scale(1, 3.2, 1);
        k.add(p, plume, end.x, end.y + 0.06, end.z, Math.sin(a) * lean, 0, -Math.cos(a) * lean);
      }
    } else { // tall smoked glass + bronze collar with orchid / branches
      const r = Math.min(w * 0.3, 0.17);
      const vh = Math.min(h * 0.55, 0.7);
      k.add(lathe([[0, 0], [r * 0.9, 0], [r, 0.02], [r * 0.85, vh * 0.5], [r * 0.6, vh * 0.92], [r * 0.62, vh], [r * 0.55, vh], [r * 0.5, 0.03], [0, 0.03]], 48), MAT.glass({ tint: 0x5a4a3c, opacity: 0.55 }));
      k.add(tor(r * 0.61, 0.008, 8, 48), MAT.metal('bronze'), 0, vh - 0.01, 0, PI / 2);
      k.add(cyl(r * 0.85, r * 0.9, 0.012, 40), MAT.metal('bronze'), 0, 0.006, 0);
      bouquet(k, 0, vh - 0.03, 0, Math.min(h - vh, 0.75), 'branch', 5);
    }
    if (damaged) cobweb(k, 0, h * 0.6, 0, 0.3, 0, 0.6, 0);
    const g = k.build();
    g.userData.footprint = [Math.min(w, 0.5), Math.min(w, 0.5)];
    return g;
  };
}

// ------------------------------------------------------------------ curtains
// pleated fabric panel in XY: width = flat width at the top, origin top centre
function drapeGeo(pw, ph, { folds = 8, depth = 0.07, flare = 0.04, seed = 1, sweep = 0 } = {}) {
  const sx = Math.max(16, folds * 6), sy = 24;
  const g = new THREE.PlaneGeometry(pw, ph, sx, sy);
  const p = g.attributes.position;
  const R = rand(seed), ph1 = R() * 6;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + ph / 2; // y: 0 top .. -ph bottom after shift
    const t = (ph / 2 - p.getY(i)) / ph; // 0 at top, 1 at bottom
    const u = x / pw + 0.5;
    const z = Math.sin(u * folds * TAU + ph1) * depth * (0.85 + 0.25 * t) + Math.sin(u * folds * 2.7 * TAU) * depth * 0.12;
    const nx = x * (1 + flare * t * t) + sweep * t * t * (1 - u);
    p.setXYZ(i, nx, y - ph, z + depth + t * t * 0.02);
  }
  g.computeVertexNormals();
  return g;
}
function curtainBuild(kind, damaged = false) {
  return (ctx, slot) => {
    const { w, h } = sz(slot, 2.4, 0.2, 2.8);
    const P = prm(slot);
    const top = P.top != null ? P.top - ((slot && slot.y) || 0) : h;
    const k = kit();
    const panelW = clamp(w * 0.16, 0.45, 1.5);
    const xs = [-w / 2 + panelW / 2 + 0.05, w / 2 - panelW / 2 - 0.05];
    const dropH = top - 0.12;
    let heavy, sheer, hw;
    if (kind === 'velvet') {
      heavy = MAT.fabric(0x5b2a33, { weave: 'velvet' });
      hw = MAT.metal('brass');
      const rod = cyl(0.018, 0.018, w + 0.2, 16); rod.rotateZ(PI / 2);
      k.add(rod, hw, 0, top - 0.06, 0.16);
      for (const s of [-1, 1]) {
        k.add(lathe([[0, 0], [0.03, 0], [0.045, 0.04], [0.02, 0.08], [0.035, 0.11], [0, 0.13]], 20), hw, s * (w / 2 + 0.1), top - 0.06, 0.16, 0, 0, -s * PI / 2);
        k.add(cyl(0.012, 0.012, 0.16, 10), hw, s * (w / 2 - 0.02), top - 0.06, 0.08, PI / 2);
      }
      for (const x of xs) for (let i = 0; i < 9; i++) k.add(tor(0.028, 0.005, 6, 20), hw, x - panelW / 2 + (i / 8) * panelW, top - 0.06, 0.16);
    } else if (kind === 'linen') {
      heavy = MAT.fabric(0xcfc6b6, { weave: 'linen' });
      hw = MAT.metal('aluminium');
      k.add(rbox(w + 0.06, 0.035, 0.08, 0.008), hw, 0, top - 0.0175, 0.1);
    } else {
      heavy = MAT.fabric(0x3c4149, { weave: 'wool' });
      hw = MAT.paint(0xf1ede6);
      k.add(rbox(w + 0.12, 0.16, 0.26, 0.005), hw, 0, top - 0.08, 0.13); // pelmet / recess box
      const led = MAT.emissive(0xffe3bd, 0.8);
      k.add(box(w, 0.012, 0.02), led, 0, top - 0.165, 0.24);
    }
    sheer = cachedMat(`sheer-${kind}`, () => {
      const m = MAT.fabric(kind === 'velvet' ? 0xf3ece0 : 0xf6f3ee, { weave: 'linen' }).clone();
      m.transparent = true; m.opacity = 0.5; m.side = THREE.DoubleSide; m.depthWrite = false;
      return m;
    });
    const sheerW = clamp(w * 0.22, 0.6, 2.2);
    if (damaged) {
      heavy = MAT.dirty(heavy, 0.75);
      const R = rand(23);
      // one panel fallen and torn, the other sagging off a broken rod
      k.add(drapeGeo(panelW * 1.6, dropH * 0.55, { folds: 6, depth: 0.05, seed: 3, sweep: 0.3 }), heavy, xs[0], dropH * 0.55 + 0.02, 0.05, -0.15, 0, 0.12);
      k.add(drapeGeo(panelW * 1.8, dropH, { folds: 9, depth: 0.08, seed: 5, flare: 0.1 }), heavy, xs[1], top - 0.12, 0.05, 0, 0, -0.04);
      k.add(drape(panelW * 1.1, 0.5, (x, z) => 0.05 + Math.max(0, 0.08 - Math.abs(x) * 0.1), { seed: 7, amp: 0.03 }), heavy, xs[0] + 0.2, 0, 0.4, 0, 0.2, 0);
      for (let i = 0; i < 5; i++) cobweb(k, xs[1] + (R() - 0.5) * panelW, top - 0.15 - R() * 0.5, 0.12, 0.35, 0, R() * 2, R() * 2);
      return k.build();
    }
    xs.forEach((x, i) => {
      const s = i ? -1 : 1;
      k.add(drapeGeo(sheerW, dropH, { folds: Math.round(sheerW * 7), depth: 0.035, seed: 10 + i }), sheer, x + s * (sheerW - panelW) / 2, top - 0.12, 0.0);
      k.add(drapeGeo(panelW * 1.0, dropH, { folds: Math.max(5, Math.round(panelW * 6)), depth: kind === 'velvet' ? 0.075 : 0.06, seed: 20 + i, flare: kind === 'velvet' ? 0.12 : 0.04 }), heavy, x, top - 0.12, 0.06);
      if (kind === 'velvet') { // tieback with tassel
        const tb = tube([[x - panelW * 0.55, dropH * 0.4, 0.12], [x, dropH * 0.38, 0.22], [x + panelW * 0.55, dropH * 0.4, 0.12]], 0.012, { rs: 6 });
        k.add(tb, MAT.metal('gold'));
        k.add(lathe([[0, 0], [0.025, 0.02], [0.03, 0.12], [0.012, 0.15], [0, 0.16]], 16), MAT.fabric(0xc9a54b, { weave: 'wool' }), x, dropH * 0.38 - 0.17, 0.22);
      }
    });
    return k.build();
  };
}

// ------------------------------------------------------------------ catalog
const W = (id, name, style, theme, material, color, colorHex, description, build, variants) =>
  ({ id, name, style, theme, material, color, colorHex, description, build, ...(variants ? { variants } : {}) });
const withVariant = (map, fallback) => (ctx, slot, v) => (map[v] || fallback)(ctx, slot);

export default {
  plant: {
    label: 'Plant',
    damaged: plantBuild('monstera', 'cylinder', { dead: true, seed: 3 }),
    options: [
      W('plant-classic', 'Snake Plant Jardinière', 'Classic', 'classic', 'Glazed ceramic urn', 'Deep teal', '#23383a', 'Architectural sansevieria in a glazed teal jardinière.', plantBuild('snake', 'urn', { seed: 11 })),
      W('plant-modern', 'Monstera in Concrete', 'Modern', 'modern', 'Hand-cast concrete planter', 'Stone grey', '#9d978d', 'Split-leaf monstera spilling out of a cast-concrete cylinder.', plantBuild('monstera', 'cylinder', { seed: 12 })),
      W('plant-premium', 'Olive Bonsai', 'Contemporary', 'contemporary', 'Brushed brass bowl', 'Silver olive', '#a7b597', 'A sculpted miniature olive in a brushed brass bowl.', plantBuild('bonsai', 'brass', { seed: 13 })),
    ],
  },
  largePlant: {
    label: 'Large plant',
    damaged: plantBuild('fiddle', 'urn', { dead: true, seed: 5 }),
    options: [
      W('largeplant-classic', 'Fiddle-Leaf Fig', 'Classic', 'classic', 'Glazed ceramic urn', 'Glossy green', '#3d6b2f', 'A full fiddle-leaf fig tree in a classic glazed urn.', plantBuild('fiddle', 'urn', { seed: 21 })),
      W('largeplant-modern', 'Bird of Paradise', 'Modern', 'modern', 'Ribbed terracotta planter', 'Blue-green', '#3b6b4c', 'Sweeping paddle leaves in a ribbed terracotta planter.', plantBuild('paradise', 'ribbed', { seed: 22 })),
      W('largeplant-premium', 'Ancient Olive Tree', 'Luxury', 'contemporary', 'Travertine bowl planter', 'Silver olive', '#a7b597', 'A gnarled olive tree in a honed travertine bowl.', plantBuild('olive', 'bowl', { seed: 23 })),
    ],
  },
  painting: {
    label: 'Artwork',
    damaged: paintingBuild('landscape', 'gilt', 31, true),
    options: [
      W('art-classic', 'Gilded Landscape', 'Classic', 'classic', 'Oil on canvas, gilt moulding', 'Golden dusk', '#d9c9a3', 'A misty lakeside landscape in a carved gilt frame.', paintingBuild('landscape', 'gilt', 32)),
      W('art-modern', 'Colour Field Study', 'Modern', 'modern', 'Acrylic on canvas, black float frame', 'Terracotta & ink', '#c46a3c', 'Layered colour fields with gestural strokes in a slim float frame.', paintingBuild('abstract', 'float', 33)),
      W('art-premium', 'Gold Leaf Abstraction', 'Luxury', 'contemporary', 'Mixed media with gold leaf, oak frame', 'Ivory & gold', '#c9a45a', 'Sweeping charcoal arcs with gold leaf in a pale oak frame.', paintingBuild('gold', 'oak', 34)),
    ],
  },
  hallMirror: {
    label: 'Mirror',
    damaged: mirrorBuild('gilt', true),
    options: [
      W('mirror-classic', 'Carved Gilt Mirror', 'Classic', 'classic', 'Gilded frame, bevelled glass', 'Gold', '#e6c06a', 'A carved gilt pier mirror with a crest.', mirrorBuild('gilt')),
      W('mirror-modern', 'Round Brass Mirror', 'Modern', 'modern', 'Brass rim, leather strap', 'Brass', '#d2a85c', 'A round mirror with a fine brass rim on a leather strap.', mirrorBuild('round')),
      W('mirror-premium', 'Arched Bronze Mirror', 'Contemporary', 'contemporary', 'Patinated bronze', 'Bronze', '#9c6b3e', 'A tall arched mirror in a slender bronze frame.', mirrorBuild('arch')),
    ],
  },
  sculpture: {
    label: 'Sculpture',
    damaged: sculptureBuild('urn', true),
    options: [
      W('sculpture-classic', 'Marble Amphora', 'Classic', 'classic', 'Carrara marble on fluted column', 'White marble', '#eeedea', 'A classical marble amphora on a fluted column.', sculptureBuild('urn')),
      W('sculpture-modern', 'Bronze Infinity Knot', 'Modern', 'modern', 'Cast bronze on blackened steel', 'Bronze', '#9c6b3e', 'An endless cast-bronze knot on a blackened steel plinth.', sculptureBuild('loop')),
      W('sculpture-premium', 'Balanced Stones', 'Contemporary', 'contemporary', 'Nero & Calacatta marble, chrome ribbon', 'Black & white', '#1b1b1d', 'Polished marble pebbles balanced under a chrome ribbon.', sculptureBuild('stones')),
    ],
  },
  vase: {
    label: 'Vase',
    damaged: vaseBuild('jar', true),
    options: [
      W('vase-classic', 'Ginger Jar & Peonies', 'Classic', 'classic', 'Porcelain on ebony stand', 'Blue & white', '#1f3f7a', 'A porcelain ginger jar with a dome of garden peonies.', vaseBuild('jar')),
      W('vase-modern', 'Pampas Vessels', 'Modern', 'modern', 'Matte stoneware', 'Sand', '#d8cfc0', 'A pair of matte vessels with dried pampas plumes.', vaseBuild('pampas')),
      W('vase-premium', 'Smoked Glass Blossom', 'Contemporary', 'contemporary', 'Smoked glass, bronze collar', 'Smoke & blush', '#5a4a3c', 'A tall smoked-glass vase with cherry-blossom branches.', vaseBuild('glass')),
    ],
  },
  rug: {
    label: 'Rug',
    damaged: rugBuild('persian', [0x6b2a24, 0x1f2f4a, 0x9b4a32], { damaged: true, fringe: true }),
    options: [
      W('rug-classic', 'Heriz Persian Rug', 'Classic', 'classic', 'Hand-knotted wool', 'Madder red', '#8b2f2a', 'A hand-knotted Persian rug with a central medallion and fringe.',
        withVariant({
          red: rugBuild('persian', [0x7c2b25, 0x1f2f4a, 0xa65638], { fringe: true }),
          blue: rugBuild('persian', [0x1f3150, 0xc9a66b, 0x2e4a6e], { fringe: true }),
        }, rugBuild('persian', [0x7c2b25, 0x1f2f4a, 0xa65638], { fringe: true })),
        [{ id: 'red', name: 'Madder red', swatch: '#7c2b25' }, { id: 'blue', name: 'Indigo', swatch: '#1f3150' }]),
      W('rug-modern', 'Geometric Wool Rug', 'Modern', 'modern', 'Hand-tufted wool', 'Ivory & charcoal', '#ece6da', 'A hand-tufted rug with a crisp lattice in ivory and charcoal.',
        withVariant({
          charcoal: rugBuild('geometric', [0xe8e1d4, 0x3b3b3d, 0xc8553d]),
          sage: rugBuild('geometric', [0xdfe3d6, 0x5b7f6e, 0xd9a441]),
        }, rugBuild('geometric', [0xe8e1d4, 0x3b3b3d, 0xc8553d])),
        [{ id: 'charcoal', name: 'Charcoal', swatch: '#3b3b3d' }, { id: 'sage', name: 'Sage', swatch: '#5b7f6e' }]),
      W('rug-premium', 'Silk Cloud Rug', 'Luxury', 'contemporary', 'Silk-blend high pile', 'Champagne', '#d8c6a8', 'A plush silk-blend rug with tonal cloud patterns and soft corners.',
        withVariant({
          champagne: rugBuild('abstract', [0xd9c8aa, 0xf1e6d2, 0xa88d66], { plush: true }),
          slate: rugBuild('abstract', [0x6f747a, 0x9aa0a6, 0x41464c], { plush: true }),
        }, rugBuild('abstract', [0xd9c8aa, 0xf1e6d2, 0xa88d66], { plush: true })),
        [{ id: 'champagne', name: 'Champagne', swatch: '#d9c8aa' }, { id: 'slate', name: 'Slate', swatch: '#6f747a' }]),
    ],
  },
  curtains: {
    label: 'Curtains',
    damaged: curtainBuild('velvet', true),
    options: [
      W('curtains-classic', 'Velvet Drapes & Brass Rod', 'Classic', 'classic', 'Silk velvet, brass rod, sheer voile', 'Burgundy', '#5b2a33', 'Heavy velvet drapes with tasselled tiebacks over ivory sheers.', curtainBuild('velvet')),
      W('curtains-modern', 'Ripplefold Linen', 'Modern', 'modern', 'Belgian linen on ceiling track', 'Oat', '#cfc6b6', 'Soft ripplefold linen panels on a slim ceiling track.', curtainBuild('linen')),
      W('curtains-premium', 'Motorised Layered Drapes', 'Luxury', 'contemporary', 'Wool blackout + sheer, LED pelmet', 'Graphite', '#3c4149', 'Motorised blackout and sheer layers in a lit recessed pelmet.', curtainBuild('pelmet')),
    ],
  },
};
