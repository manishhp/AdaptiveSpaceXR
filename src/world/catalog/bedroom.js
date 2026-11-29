// FURN-C: master bedroom catalog (bed, nightstand, wardrobe, dressing table,
// lounge chair, bedroom sofa, bed-end bench, dresser) plus the shared
// procedural "kit" (geometry helpers + per-material merging) that study.js and
// outdoorFurniture.js import as named exports.
// Every builder returns a THREE.Group, origin on the floor at the item centre,
// front facing +Z, fitted to slot.size. See docs/ARCHITECTURE.md §8.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAT, metreUV, rand } from '../../render/matlib.js';

// =====================================================================
// KIT — shared helpers (named exports)
// =====================================================================
export const PI = Math.PI;
export const TAU = Math.PI * 2;
export { THREE, MAT, rand };

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export { clamp };

const KEEP = ['position', 'normal', 'uv'];
function clean(g) {
  for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) metreUV(g);
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

function mergeList(list) {
  if (list.length === 1) return clean(list[0]);
  const nonIdx = list.some((g) => !g.index);
  const gs = list.map((g) => clean(nonIdx && g.index ? g.toNonIndexed() : g));
  return mergeGeometries(gs, false) || gs[0];
}

// --- geometry primitives (UVs in metres) ------------------------------
export const box = (w, h, d) => metreUV(new THREE.BoxGeometry(w, h, d));
export function rbox(w, h, d, r = 0.012, seg = 2) {
  const rr = Math.max(0.0005, Math.min(r, Math.min(w, h, d) / 2 - 0.0005));
  return metreUV(new RoundedBoxGeometry(w, h, d, seg, rr));
}
export const cyl = (rt, rb, h, seg = 24, open = false) => metreUV(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
export const sphere = (r, ws = 20, hs = 14) => metreUV(new THREE.SphereGeometry(r, ws, hs));
export const torus = (R, r, rs = 10, ts = 32, arc = TAU) => metreUV(new THREE.TorusGeometry(R, r, rs, ts, arc));
// pts: [[radius, y], ...] bottom to top
export const lathe = (pts, seg = 32) => metreUV(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
// pts: [[x,y,z], ...]
export function tube(pts, r, segs = 0, rs = 8, closed = false, tension = 0.5) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', tension);
  return metreUV(new THREE.TubeGeometry(curve, segs || Math.max(8, pts.length * 10), r, rs, closed));
}
// 2D outline [[x,y],...] extruded along +z by depth (centred), bevelled.
export function extrude(outline, depth, bevel = 0.004, curveSegments = 16) {
  const shape = outline instanceof THREE.Shape ? outline : new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.0005, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 3, curveSegments,
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return metreUV(g);
}
// Rounded-rectangle Shape (for extruded panels, mirrors, table tops).
export function roundRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
export function ellipseShape(rx, ry) {
  const s = new THREE.Shape();
  s.absellipse(0, 0, rx, ry, 0, TAU, false, 0);
  return s;
}

// Soft upholstered block: subdivided rounded box, optional pillowy bulge,
// edge pinch, tufting dents and a custom warp(v, n) callback (n = normalised
// coords -1..1). Vertices are welded so it shades smoothly.
export function soft(w, h, d, o = {}) {
  const r = Math.max(0.001, Math.min(o.r ?? Math.min(w, h, d) * 0.3, Math.min(w, h, d) / 2 - 0.0005));
  const nx = o.nx ?? clamp(Math.round(w / 0.05), 6, 44);
  const ny = o.ny ?? clamp(Math.round(h / 0.05), 3, 30);
  const nz = o.nz ?? clamp(Math.round(d / 0.05), 4, 44);
  const g = new THREE.BoxGeometry(w, h, d, nx, ny, nz);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const p = g.attributes.position;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  const puff = o.puff || 0, pinch = o.pinch ?? 1;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(clamp(v.x, -hx, hx), clamp(v.y, -hy, hy), clamp(v.z, -hz, hz));
    const dx = v.x - c.x, dy = v.y - c.y, dz = v.z - c.z;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-7) v.set(c.x + (dx / len) * r, c.y + (dy / len) * r, c.z + (dz / len) * r);
    n.set(v.x / (w / 2), v.y / (h / 2), v.z / (d / 2));
    if (puff || pinch !== 1) {
      const f = Math.max(0, 1 - n.x * n.x) * Math.max(0, 1 - n.z * n.z);
      v.y *= pinch + (1 + puff - pinch) * Math.sqrt(f);
    }
    if (o.tufts) {
      const t = o.tufts;
      for (const [a, b] of t.pts) {
        if (t.face === 'top' && v.y > 0) v.y -= t.depth * Math.exp(-((v.x - a) ** 2 + (v.z - b) ** 2) / (t.r * t.r));
        else if (t.face !== 'top' && v.z > 0) v.z -= t.depth * Math.exp(-((v.x - a) ** 2 + (v.y - b) ** 2) / (t.r * t.r));
      }
    }
    if (o.warp) o.warp(v, n);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  return metreUV(m);
}

// Thin cloth sheet hanging from a rectangle: a duvet / throw / cover that lies
// on a w x d top at height `top` and drapes `drop` down the sides/front/back.
// sides: { l, r, f, b } booleans. Gentle folds on the drops, ruffles on top.
export function drape(w, d, drop, o = {}) {
  const sides = { l: true, r: true, f: true, b: false, ...(o.sides || {}) };
  const th = o.thick ?? 0.035;
  const seed = rand(o.seed ?? 7);
  const ph = [seed() * 6, seed() * 6, seed() * 6, seed() * 6];
  const W = w + (sides.l ? drop : 0) + (sides.r ? drop : 0);
  const D = d + (sides.f ? drop : 0) + (sides.b ? drop : 0);
  const sx = Math.round(W / 0.035), sz = Math.round(D / 0.035);
  const g = new THREE.BoxGeometry(W, th, D, clamp(sx, 8, 90), 1, clamp(sz, 8, 90));
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const p = g.attributes.position;
  const x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2;
  const offX = ((sides.l ? drop : 0) - (sides.r ? drop : 0)) / 2;
  const offZ = ((sides.b ? drop : 0) - (sides.f ? drop : 0)) / 2;
  const R = o.round ?? 0.06;
  const amp = o.folds ?? 0.018;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - offX, z = p.getZ(i) - offZ; // flat sheet coords
    const yo = p.getY(i); // +-th/2
    // flat coordinates (x, z) on the unfolded sheet -> fold over edges
    let X = clamp(x, x0, x1), Z = clamp(z, z0, z1), Y = 0;
    const ex = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
    const ez = z < z0 ? z0 - z : z > z1 ? z - z1 : 0;
    const e = Math.max(ex, ez);
    const sgx = x < x0 ? -1 : x > x1 ? 1 : 0, sgz = z < z0 ? -1 : z > z1 ? 1 : 0;
    // roll over the rounded edge (quarter circle of radius R), then hang down
    const along = e;
    let out, down;
    if (along < (PI / 2) * R) { const a = along / R; out = Math.sin(a) * R; down = (1 - Math.cos(a)) * R; }
    else { out = R; down = R + (along - (PI / 2) * R); }
    // hem flare: drops kick out slightly at the bottom
    out += Math.max(0, down - drop * 0.6) * 0.08;
    const len = Math.hypot(ex, ez) || 1;
    X += sgx * out * (ex / len || (sgx ? 1 : 0));
    Z += sgz * out * (ez / len || (sgz ? 1 : 0));
    Y = -down;
    // thickness offset along the outward normal of the surface
    const t = yo; // +-th/2
    if (e > 0.0001) {
      const a = Math.min(along / R, PI / 2);
      const nx = sgx * Math.sin(a) * (ex / len), nz = sgz * Math.sin(a) * (ez / len);
      X += nx * t; Z += nz * t; Y += Math.cos(a) * t;
    } else Y += t;
    // folds: vertical waves on the drops, soft ripples on top
    if (e > 0.0001) {
      const k = Math.min(1, down / (drop * 0.5 + 1e-6));
      const wave = Math.sin((ez > ex ? X : Z) * 9 + ph[0]) * 0.6 + Math.sin((ez > ex ? X : Z) * 23 + ph[1]) * 0.4;
      const f = wave * amp * k;
      if (ex >= ez) X += sgx * f; else Z += sgz * f;
    } else {
      Y += (Math.sin(X * 7 + Z * 3 + ph[2]) * 0.5 + Math.sin(Z * 11 - X * 5 + ph[3]) * 0.5) * amp * 0.25;
    }
    p.setXYZ(i, X, Math.max(Y, -drop + yo), Z);
  }
  const m = mergeVertices(g, 1e-5);
  m.computeVertexNormals();
  return metreUV(m);
}

// --- Kit: collects geometry per material and merges into few meshes ---
export class Kit {
  constructor() {
    this.group = new THREE.Group();
    this.buckets = new Map();
  }
  // Merged static geometry. Rotations in radians, s = number|[x,y,z].
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    const g = geo.clone();
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    if (Array.isArray(s)) _s.set(s[0], s[1], s[2]); else _s.set(s, s, s);
    _m4.compose(_p.set(x, y, z), _q, _s);
    g.applyMatrix4(_m4);
    const key = mat.uuid;
    if (!this.buckets.has(key)) this.buckets.set(key, { mat, list: [] });
    this.buckets.get(key).list.push(g);
    return this;
  }
  // Separate mesh (for animated parts / unique materials). Returns the mesh.
  mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = this.group) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  pivot(x = 0, y = 0, z = 0, parent = this.group) {
    const p = new THREE.Group();
    p.position.set(x, y, z);
    parent.add(p);
    return p;
  }
  build() {
    for (const { mat, list } of this.buckets.values()) {
      const m = new THREE.Mesh(mergeList(list), mat);
      m.castShadow = !(mat.transparent);
      m.receiveShadow = true;
      this.group.add(m);
    }
    this.buckets.clear();
    return this.group;
  }
}

// InstancedMesh from a list of { x,y,z, rx,ry,rz, sx,sy,sz, color }.
export function instanced(geo, mat, items, parent) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
  const c = new THREE.Color();
  items.forEach((it, i) => {
    _e.set(it.rx || 0, it.ry || 0, it.rz || 0);
    _q.setFromEuler(_e);
    _m4.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.sx ?? 1, it.sy ?? 1, it.sz ?? 1));
    im.setMatrixAt(i, _m4);
    if (it.color !== undefined) im.setColorAt(i, c.set(it.color));
  });
  im.count = items.length;
  im.castShadow = true;
  im.receiveShadow = true;
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  if (parent) parent.add(im);
  return im;
}

// Slot size with defaults.
export function dims(slot, w, d, h) {
  const s = slot?.size || {};
  return { w: s.w || w, d: s.d || d, h: s.h || h };
}

// Finalises a builder: applies userData and, if the nominal design is larger
// than the slot (beyond 3%), scales it uniformly inside a wrapper while
// scaling anchors / footprint / fixture positions to match.
export function finish(group, slot, nominal, ud = {}) {
  let k = 1;
  const s = slot?.size;
  if (s && nominal) {
    if (s.w && nominal.w) k = Math.min(k, (s.w * 1.03) / nominal.w);
    if (s.d && nominal.d) k = Math.min(k, (s.d * 1.03) / nominal.d);
    if (s.h && nominal.h) k = Math.min(k, (s.h * 1.03) / nominal.h);
  }
  let out = group;
  if (k < 0.999) {
    out = new THREE.Group();
    group.scale.setScalar(k);
    out.add(group);
    if (ud.footprint) ud.footprint = ud.footprint.map((v) => v * k);
    if (ud.anchors) for (const a of Object.values(ud.anchors)) { a.x *= k; a.y *= k; a.z *= k; }
    if (ud.fixtures) for (const f of ud.fixtures) { f.position.multiplyScalar(k); if (f.distance) f.distance *= Math.max(k, 0.7); }
  }
  Object.assign(out.userData, ud);
  return out;
}

export const pickVariant = (variants, id) => (variants || []).find((v) => v.id === id) || (variants || [])[0] || null;
export const hex = (s) => (typeof s === 'string' ? parseInt(s.replace('#', ''), 16) : s);

// Grime decal plane lying on a surface (top) — for damaged items.
export function dustTop(kit, w, d, y, x = 0, z = 0) {
  kit.add(new THREE.PlaneGeometry(w, d), MAT.grime(), x, y + 0.002, z, -PI / 2);
}
// Grime decal on a vertical face facing +Z.
export function dustFront(kit, w, h, x, y, z, ry = 0) {
  kit.add(new THREE.PlaneGeometry(w, h), MAT.grime(), x, y, z + 0.002, 0, ry);
}
// Scattered debris on the floor: splinters, flakes, paper.
export function debris(kit, w, d, n, seed, mat) {
  const R = rand(seed);
  const m = mat || MAT.dirty(MAT.wood('oak'), 0.8);
  for (let i = 0; i < n; i++) {
    const l = 0.05 + R() * 0.25;
    kit.add(box(l, 0.012 + R() * 0.02, 0.02 + R() * 0.05), m, (R() - 0.5) * Math.max(0, w - l), 0.01, (R() - 0.5) * Math.max(0, d - l), 0, R() * PI, (R() - 0.5) * 0.2);
  }
  const paper = MAT.dirty(MAT.paint(0xe9e2d2), 0.5);
  for (let i = 0; i < Math.ceil(n / 3); i++) {
    kit.add(box(0.21, 0.002, 0.29), paper, (R() - 0.5) * Math.max(0, w - 0.36), 0.004, (R() - 0.5) * Math.max(0, d - 0.36), 0, R() * TAU, 0);
  }
}

// Leaf geometry: a bent, tapered blade (length l, width wd).
export function leafGeo(l = 0.16, wd = 0.06, bend = 0.25) {
  const g = new THREE.PlaneGeometry(wd, l, 2, 4);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + l / 2; // 0..l
    const t = y / l;
    const taper = Math.sin(Math.min(1, t * 1.05) * PI) * 0.95 + 0.05;
    p.setXYZ(i, x * taper, y, -bend * l * t * t + Math.abs(x) * 0.25);
  }
  g.computeVertexNormals();
  return metreUV(g);
}
// Bushy foliage cluster into the kit: n leaves around (x,y,z) in a
// hemisphere-ish volume of radius r and height h.
export function foliage(kit, x, y, z, r, h, n, seed, mat, o = {}) {
  const R = rand(seed);
  const lg = leafGeo(o.leafL ?? 0.16, o.leafW ?? 0.06, o.bend ?? 0.3);
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, rr = Math.sqrt(R()) * r, hh = R() * h;
    const tilt = 0.3 + R() * 1.0;
    const sc = 0.7 + R() * 0.6;
    kit.add(lg, mat, x + Math.cos(a) * rr * (0.4 + hh / h * 0.6), y + hh, z + Math.sin(a) * rr * (0.4 + hh / h * 0.6),
      (R() - 0.5) * 0.4, -a + PI / 2, tilt * (Math.cos(a) > 0 ? -1 : 1) * 0.6, sc);
  }
}
// Simple flowers (petal discs + centre) scattered over a cluster top.
export function flowers(kit, x, y, z, r, n, seed, petalMat, centreMat) {
  const R = rand(seed);
  const petal = sphere(0.022, 8, 6);
  const centre = sphere(0.009, 6, 5);
  for (let i = 0; i < n; i++) {
    const a = R() * TAU, rr = Math.sqrt(R()) * r;
    const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr, py = y + R() * 0.08;
    for (let k = 0; k < 5; k++) {
      const b = (k / 5) * TAU;
      kit.add(petal, petalMat, px + Math.cos(b) * 0.018, py, pz + Math.sin(b) * 0.018, 0, 0, 0, [1, 0.35, 0.7]);
    }
    kit.add(centre, centreMat, px, py + 0.006, pz);
  }
}

// Tapered turned leg (lathe) for classic furniture.
export function turnedLeg(h, r = 0.03) {
  return lathe([[0.0, 0], [r * 0.6, 0], [r * 0.7, h * 0.05], [r * 0.55, h * 0.12], [r * 0.9, h * 0.2], [r * 0.6, h * 0.3],
    [r * 0.75, h * 0.55], [r * 1.0, h * 0.72], [r * 0.7, h * 0.82], [r * 1.05, h * 0.9], [r * 1.05, h], [0, h]], 20);
}
// Panel with a raised field (classic cabinet door / drawer front), front at +z.
export function panelDoor(kit, w, h, t, mat, x, y, z, ry = 0, inset = 0.05) {
  kit.add(rbox(w, h, t, 0.004), mat, x, y, z, 0, ry);
  const iw = w - inset * 2, ih = h - inset * 2;
  if (iw > 0.04 && ih > 0.04) {
    // moulding frame
    const m = 0.012;
    const dz = Math.cos(ry) * (t / 2 + m / 2), dx = Math.sin(ry) * (t / 2 + m / 2);
    kit.add(rbox(iw, m, m, 0.004), mat, x + dx, y + ih / 2, z + dz, 0, ry);
    kit.add(rbox(iw, m, m, 0.004), mat, x + dx, y - ih / 2, z + dz, 0, ry);
    const ox = Math.cos(ry) * (iw / 2), oz = -Math.sin(ry) * (iw / 2);
    kit.add(rbox(m, ih, m, 0.004), mat, x + dx - ox, y, z + dz - oz, 0, ry);
    kit.add(rbox(m, ih, m, 0.004), mat, x + dx + ox, y, z + dz + oz, 0, ry);
    kit.add(rbox(iw - 0.05, ih - 0.05, 0.01, 0.006), mat, x + dx * 0.6, y, z + dz * 0.6, 0, ry);
  }
}
// Bar pull / knob helpers (front faces +z at the given position).
export function barPull(kit, len, mat, x, y, z, vertical = false) {
  const r = 0.006;
  const g = tube([[-len / 2, 0, 0], [-len / 2, 0, 0.025], [len / 2, 0, 0.025], [len / 2, 0, 0]], r, 24, 8, false, 0.1);
  kit.add(g, mat, x, y, z, 0, 0, vertical ? PI / 2 : 0);
}
export function knob(kit, mat, x, y, z, r = 0.014) {
  kit.add(lathe([[0, 0], [r * 0.45, 0], [r * 0.4, r * 0.8], [r, r * 1.3], [r * 0.9, r * 1.9], [0, r * 2]], 16), mat, x, y, z, PI / 2);
}

// Books for shelves: returns an InstancedMesh (spines in varied colours,
// heights, thickness; some leaning, some stacked). shelves: [{ x0, x1, y, z, depth }].
const BOOK_COLORS = [0x6b2a24, 0x203a4f, 0x2f4b3a, 0x8a6b3a, 0xc9b99a, 0x1d1d22, 0x7a3b52, 0x3e5f73, 0xb05a32,
  0xe5ddd0, 0x4a4036, 0x5d6b4a, 0x99271f, 0x23324a, 0xd4a64a, 0x6f7f86];
export function bookRows(shelves, seed = 3, o = {}) {
  const R = rand(seed);
  const items = [];
  const bands = [];
  for (const s of shelves) {
    let x = s.x0 + 0.01;
    const maxH = s.maxH ?? 0.3;
    while (x < s.x1 - 0.03) {
      const r = R();
      if (o.gaps !== false && r < 0.06) { x += 0.08 + R() * 0.15; continue; } // gap for decor
      if (r < 0.14 && s.x1 - x > 0.3) { // horizontal stack
        const n = 2 + Math.floor(R() * 4);
        let y = s.y;
        const bw = 0.17 + R() * 0.07;
        for (let k = 0; k < n; k++) {
          const t = 0.025 + R() * 0.03;
          items.push({ x: x + bw / 2, y: y + t / 2, z: s.z, ry: (R() - 0.5) * 0.15, sx: bw, sy: t, sz: s.depth * (0.75 + R() * 0.2), color: BOOK_COLORS[Math.floor(R() * BOOK_COLORS.length)] });
          y += t;
        }
        x += bw + 0.02;
        continue;
      }
      const t = 0.018 + R() * 0.035, h = Math.min(maxH, 0.17 + R() * 0.13), dd = s.depth * (0.7 + R() * 0.25);
      const lean = r > 0.93 ? 0.22 : 0;
      const c = BOOK_COLORS[Math.floor(R() * BOOK_COLORS.length)];
      items.push({ x: x + t / 2 + (lean ? h * 0.1 : 0), y: s.y + h / 2 - (lean ? h * 0.012 : 0), z: s.z + (s.depth - dd) / 2 * (R() > 0.5 ? 1 : 0.4), rz: -lean, sx: t, sy: h, sz: dd, color: c });
      if (R() < 0.45) bands.push({ x: x + t / 2, y: s.y + h * (0.78 + R() * 0.1), z: s.z + dd / 2 + 0.0015, sx: t * 1.02, sy: 0.006, sz: 0.003, color: 0xd8b56a });
      x += t + (lean ? 0.06 : 0.001);
    }
  }
  const geo = rbox(1, 1, 1, 0.06, 1);
  const mat = o.mat || MAT.fabric(0xffffff, { weave: 'cotton' });
  const g = new THREE.Group();
  instanced(geo, mat, items, g);
  if (bands.length) instanced(box(1, 1, 1), MAT.metal('gold'), bands, g);
  g.userData.bookCount = items.length;
  return g;
}
// Paper block / pages edge used on open books & notebooks.
export const paperMat = () => MAT.paint(0xf1ebdd, { gloss: 0.05 });

// =====================================================================
// BEDROOM CATALOG
// =====================================================================
// Tapered tube: like tube() but the radius goes from r0 to r1 along the curve.
export function taperTube(pts, r0, r1, segs = 32, rs = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, segs, 1, rs, false);
  const p = g.attributes.position;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, c);
    const r = r0 + (r1 - r0) * (i / segs);
    for (let j = 0; j <= rs; j++) {
      const idx = i * (rs + 1) + j;
      v.fromBufferAttribute(p, idx).sub(c).multiplyScalar(r).add(c);
      p.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return metreUV(g);
}
// Cabriole leg (classic S-curve), foot at y=0, top at y=h, knee towards +z.
export const cabriole = (h, r = 0.035) => taperTube([[0, h, 0], [0, h * 0.82, 0.018], [0, h * 0.5, -0.012], [0, h * 0.18, -0.006], [0, 0.03, 0.022], [0, 0, 0.03]], r, r * 0.55, 28, 10);

// Closed elliptical ring (tube) in the XY plane.
export function ellipseRing(rx, ry, r, n = 64) {
  const pts = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU; pts.push([Math.cos(a) * rx, Math.sin(a) * ry, 0]); }
  return tube(pts, r, n * 2, 8, true);
}
// Pillow: thin pinched edges, plump centre. Lies in xz (w x d), thickness t.
export function pillow(k, mat, w, d, t, x, y, z, rx = 0, ry = 0, rz = 0) {
  k.add(soft(w, t, d, { r: t * 0.46, puff: 0.22, pinch: 0.3, nx: 16, ny: 4, nz: 12 }), mat, x, y, z, rx, ry, rz);
}
// Decorative perfume bottle / vase / small objects.
export function perfume(k, x, y, z, s = 1, cap = MAT.metal('gold')) {
  k.add(lathe([[0, 0], [0.028 * s, 0], [0.03 * s, 0.01 * s], [0.03 * s, 0.07 * s], [0.012 * s, 0.085 * s], [0.008 * s, 0.095 * s], [0, 0.095 * s]], 20), MAT.glass({ tint: 0xf1d9b8, opacity: 0.55 }), x, y, z);
  k.add(cyl(0.012 * s, 0.012 * s, 0.03 * s, 16), cap, x, y + 0.11 * s, z);
}
export function bookStack(k, x, y, z, n, seed, ry = 0) {
  const R = rand(seed);
  let yy = y;
  for (let i = 0; i < n; i++) {
    const t = 0.03 + R() * 0.025, w = 0.2 + R() * 0.06, d = 0.15 + R() * 0.05;
    const c = [0x2c3a4a, 0x7a3b2e, 0xd8cdb8, 0x3b4a3a, 0x1e1e22, 0xb89a62][Math.floor(R() * 6)];
    k.add(rbox(w, t, d, 0.004), MAT.fabric(c, { weave: 'cotton' }), x, yy + t / 2, z, 0, ry + (R() - 0.5) * 0.25);
    k.add(box(w - 0.012, t * 0.8, d - 0.006), paperMat(), x + 0.004, yy + t / 2, z, 0, ry + (R() - 0.5) * 0.02);
    yy += t;
  }
  return yy;
}
export function vaseStems(k, x, y, z, s = 1, vaseMat = MAT.ceramic(0xe8e2d6), seed = 4) {
  k.add(lathe([[0, 0], [0.05 * s, 0], [0.075 * s, 0.06 * s], [0.07 * s, 0.14 * s], [0.035 * s, 0.2 * s], [0.03 * s, 0.24 * s], [0.038 * s, 0.25 * s], [0, 0.25 * s]], 28), vaseMat, x, y, z);
  const R = rand(seed);
  const stem = MAT.leaf(0x56603e);
  for (let i = 0; i < 5; i++) {
    const a = R() * TAU, l = (0.3 + R() * 0.2) * s;
    k.add(tube([[0, 0, 0], [Math.cos(a) * 0.03, l * 0.5, Math.sin(a) * 0.03], [Math.cos(a) * 0.09, l, Math.sin(a) * 0.09]], 0.003, 12, 5), stem, x, y + 0.2 * s, z);
    k.add(sphere(0.02 * s, 10, 8), MAT.fabric(0xf1ece2, { weave: 'boucle' }), x + Math.cos(a) * 0.09, y + 0.2 * s + l, z + Math.sin(a) * 0.09);
  }
}

// Drawer as an animatable part: pivot at the closed position, slides +z.
// Front face of the drawer at z = 0 of the pivot.
export function drawer(k, w, h, depth, frontMat, bodyMat, x, y, z, pull) {
  const p = k.pivot(x, y, z);
  const dk = new Kit();
  dk.add(rbox(w, h, 0.02, 0.004), frontMat, 0, 0, -0.01);
  dk.add(box(w - 0.04, h - 0.04, 0.012), bodyMat, 0, -0.005, -depth + 0.02);
  dk.add(box(0.012, h - 0.04, depth - 0.03), bodyMat, -w / 2 + 0.026, -0.005, -depth / 2);
  dk.add(box(0.012, h - 0.04, depth - 0.03), bodyMat, w / 2 - 0.026, -0.005, -depth / 2);
  dk.add(box(w - 0.04, 0.01, depth - 0.03), bodyMat, 0, -h / 2 + 0.03, -depth / 2);
  if (pull) pull(dk);
  p.add(dk.build());
  return p;
}

const WOOD = (sp, finish = 'satin') => MAT.wood(sp, { finish });
const velvet = (c) => MAT.fabric(c, { weave: 'velvet' });
const linen = (c) => MAT.fabric(c, { weave: 'linen' });
const boucle = (c) => MAT.fabric(c, { weave: 'boucle' });
const cotton = (c) => MAT.fabric(c, { weave: 'cotton' });

// ---------------------------------------------------------------- bedding
// Mattress + fitted sheet + duvet (draped) + fold-back + throw + pillows.
// top: mattress top y; z0: head end z of the mattress.
function bedding(k, o) {
  const { mw = 1.93, ml = 2.03, top, z0, mth = 0.26 } = o;
  const sheet = o.sheet || cotton(0xf6f3ec);
  k.add(soft(mw, mth, ml, { r: 0.07, puff: 0.03 }), sheet, 0, top - mth / 2, z0 + ml / 2);
  const dl = ml * (o.cover ?? 0.74);
  const th = 0.05;
  k.add(drape(mw + 0.02, dl, o.drop ?? 0.3, { thick: th, folds: o.folds ?? 0.016, seed: o.seed ?? 3, sides: { l: true, r: true, f: o.foot !== false } }),
    o.duvet, 0, top + th / 2, z0 + ml - dl / 2);
  const edge = z0 + ml - dl;
  // turned-down cuff of the duvet + sheet fold
  k.add(soft(mw + 0.08, 0.07, 0.3, { r: 0.034, puff: 0.25, pinch: 0.7 }), o.duvet, 0, top + 0.065, edge + 0.13);
  k.add(soft(mw + 0.09, 0.026, 0.15, { r: 0.012, puff: 0.2 }), sheet, 0, top + 0.104, edge + 0.07);
  if (o.throwMat) {
    k.add(drape(mw + 0.06, 0.5, (o.drop ?? 0.3) + 0.04, { thick: 0.02, folds: 0.03, seed: 11, sides: { l: true, r: true, f: false } }),
      o.throwMat, 0, top + th + 0.012, z0 + ml - 0.42);
  }
  // pillows
  const P = o.pillows || [sheet, sheet, sheet];
  const spread = mw / 4 + 0.02;
  if (o.euro !== false) for (const s of [-1, 1]) pillow(k, P[0], 0.66, 0.66, 0.2, s * spread, top + 0.33, z0 + 0.12, 1.32);
  for (const s of [-1, 1]) pillow(k, P[1], 0.74, 0.5, 0.18, s * spread, top + 0.2, z0 + 0.32, 1.05, 0, s * 0.02);
  if (P[2]) {
    pillow(k, P[2], 0.46, 0.46, 0.15, -0.26, top + 0.2, z0 + 0.55, 0.9, 0.12, 0.06);
    pillow(k, P[2], 0.46, 0.46, 0.15, 0.26, top + 0.2, z0 + 0.55, 0.9, -0.12, -0.06);
  }
  if (P[3]) pillow(k, P[3], 0.6, 0.3, 0.14, 0, top + 0.15, z0 + 0.7, 0.8);
}

function bedAnchors(top, mw, z0, ml) {
  return {
    sleep: { x: -mw / 4, y: top + 0.04, z: z0 + ml * 0.45, yaw: 0 }, // lying on the back, head towards the headboard (-z)
    seat: { x: mw / 2 - 0.12, y: top - 0.04, z: z0 + ml * 0.6, yaw: PI / 2 }, // sitting on the right edge, facing +x
  };
}

// ---------------------------------------------------------------- bed
const BED_ROYAL = [
  { id: 'navy', name: 'Royal navy velvet', swatch: '#24324f' },
  { id: 'emerald', name: 'Emerald velvet', swatch: '#235246' },
  { id: 'champagne', name: 'Champagne velvet', swatch: '#cbb48f' },
  { id: 'burgundy', name: 'Burgundy velvet', swatch: '#5e1f2a' },
];
const BED_MODERN = [
  { id: 'taupe', name: 'Taupe leather', swatch: '#8b7867' },
  { id: 'charcoal', name: 'Charcoal boucle', swatch: '#3f3f42' },
  { id: 'sand', name: 'Sand linen', swatch: '#cdbca2' },
];
const BED_MIN = [
  { id: 'oak', name: 'Natural oak', swatch: '#c49b68' },
  { id: 'smoked', name: 'Smoked oak', swatch: '#5e4a3a' },
  { id: 'ash', name: 'Pale ash', swatch: '#dccbab' },
];

function bedRoyal(ctx, slot, vid) {
  const { w, d, h } = dims(slot, 2.3, 2.4, 1.65);
  const v = pickVariant(BED_ROYAL, vid);
  const vel = velvet(hex(v.swatch));
  const wood = WOOD('walnut', 'gloss'), gold = MAT.metal('gold');
  const k = new Kit();
  const mw = 1.93, ml = 2.03, W = Math.min(w, 2.25);
  const hbT = 0.16, z0 = -d / 2 + hbT + 0.02;
  // headboard: crowned, diamond-tufted velvet panel in a carved walnut frame
  const H = h - 0.5, drop = 0.22, hy = 0.3 + H / 2, hz = -d / 2 + hbT / 2;
  const pts = [];
  const cols = 8, rows = 4;
  for (let r = 0; r < rows; r++) for (let c = 0; c <= cols - (r % 2); c++) {
    const x = -W / 2 + 0.18 + ((c + (r % 2) * 0.5) / cols) * (W - 0.36);
    const y = -H / 2 + 0.22 + (r / (rows - 1)) * (H - 0.62);
    pts.push([x, y]);
  }
  const archY = (x, y) => -H / 2 + (y + H / 2) * (1 - (drop / H) * (x / (W / 2)) ** 2);
  k.add(soft(W - 0.1, H, 0.12, { r: 0.05, nx: 56, ny: 36, nz: 4, tufts: { pts, r: 0.05, depth: 0.028 },
    warp: (p) => { p.y = archY(p.x, p.y); } }), vel, 0, hy, hz + 0.01);
  const btn = sphere(0.013, 10, 8);
  for (const [x, y] of pts) {
    const yy = archY(x, y);
    if (yy < archY(x, H / 2) - 0.06) k.add(btn, vel, x, hy + yy, hz + 0.01 + 0.06 - 0.024);
  }
  const outline = [];
  for (let i = 0; i <= 28; i++) {
    const x = -W / 2 + 0.02 + (i / 28) * (W - 0.04);
    outline.push([x, hy + H / 2 + 0.02 - drop * (x / (W / 2)) ** 2, hz + 0.055]);
  }
  k.add(tube(outline, 0.03, 80, 10), wood, 0, 0, 0);
  k.add(tube(outline.map(([x, y, z]) => [x * 0.985, y - 0.05, z + 0.02]), 0.007, 80, 6), gold, 0, 0, 0);
  k.add(rbox(W - 0.08, 0.08, 0.14, 0.02), wood, 0, 0.32, hz);
  // carved posts with finials
  for (const s of [-1, 1]) {
    const px = s * (W / 2 - 0.03), ph = hy + H / 2 - drop + 0.12;
    k.add(lathe([[0.045, 0], [0.05, 0.05], [0.038, 0.12], [0.036, ph * 0.5], [0.048, ph * 0.55], [0.036, ph * 0.6], [0.036, ph - 0.12], [0.05, ph - 0.08], [0.05, ph], [0, ph]], 24), wood, px, 0, hz);
    k.add(lathe([[0, 0], [0.03, 0], [0.042, 0.04], [0.02, 0.09], [0.012, 0.12], [0, 0.13]], 20), gold, px, ph, hz);
  }
  // crest ornament
  k.add(extrude([[-0.22, 0], [-0.12, 0.05], [-0.05, 0.11], [0, 0.16], [0.05, 0.11], [0.12, 0.05], [0.22, 0], [0, 0.03]], 0.03, 0.006), gold, 0, hy + H / 2 + 0.03, hz + 0.06);
  // upholstered base with gold beading, turned legs
  const baseTop = 0.4;
  k.add(soft(mw + 0.1, 0.26, ml + 0.02, { r: 0.04 }), vel, 0, baseTop - 0.13, z0 + ml / 2);
  for (const s of [-1, 1]) k.add(box(0.006, 0.006, ml), gold, s * (mw / 2 + 0.052), baseTop - 0.2, z0 + ml / 2);
  const leg = turnedLeg(0.14, 0.04);
  for (const sx of [-1, 1]) for (const zz of [z0 + 0.08, z0 + ml - 0.08]) {
    k.add(leg, wood, sx * (mw / 2 - 0.02), 0, zz);
    k.add(cyl(0.03, 0.026, 0.02, 16), gold, sx * (mw / 2 - 0.02), 0.01, zz);
  }
  // low footboard: tufted velvet with a walnut roll top
  const fz = z0 + ml + 0.07;
  k.add(soft(W - 0.1, 0.5, 0.1, { r: 0.04, nx: 40, ny: 12, tufts: { pts: [-0.6, -0.2, 0.2, 0.6].map((x) => [x, 0]), r: 0.05, depth: 0.02 } }), vel, 0, 0.35, fz);
  k.add(tube([[-W / 2 + 0.03, 0.62, fz], [0, 0.635, fz], [W / 2 - 0.03, 0.62, fz]], 0.032, 40, 10), wood, 0, 0, 0);
  for (const s of [-1, 1]) {
    k.add(lathe([[0.045, 0], [0.05, 0.04], [0.036, 0.1], [0.036, 0.5], [0.05, 0.56], [0.05, 0.66], [0, 0.68]], 20), wood, s * (W / 2 - 0.03), 0, fz);
    k.add(sphere(0.03, 14, 10), gold, s * (W / 2 - 0.03), 0.7, fz);
  }
  const top = baseTop + 0.26;
  bedding(k, { top, z0, foot: false, duvet: cotton(0xf3ede1), sheet: cotton(0xfbf8f2), throwMat: velvet(0xb8934c),
    pillows: [vel, cotton(0xfbf8f2), velvet(0xc9a65f), velvet(hex(v.swatch))], folds: 0.012, drop: 0.28 });
  const g = k.build();
  return finish(g, slot, { w: 2.3, d: 2.4, h: 1.65 }, { footprint: [Math.min(w, 2.3), d], anchors: bedAnchors(top, mw, z0, ml) });
}

function bedModern(ctx, slot, vid) {
  const { w, d, h } = dims(slot, 2.3, 2.4, 1.45);
  const v = pickVariant(BED_MODERN, vid);
  const c = hex(v.swatch);
  const up = v.id === 'taupe' ? MAT.leather(c) : v.id === 'charcoal' ? boucle(c) : linen(c);
  const bronze = MAT.metal('bronze'), black = MAT.metal('blackSteel');
  const k = new Kit();
  const mw = 1.93, ml = 2.03, W = w;
  const hbT = 0.14, z0 = -d / 2 + hbT + 0.04;
  // floating backing panel with bronze edge
  const H = Math.min(h, 1.45) - 0.1;
  k.add(rbox(W, H + 0.06, 0.05, 0.01), WOOD('walnut', 'satin'), 0, 0.12 + H / 2, -d / 2 + 0.025);
  k.add(rbox(W + 0.012, 0.012, 0.055, 0.003), bronze, 0, 0.12 + H + 0.036, -d / 2 + 0.026);
  // vertical channel tufting
  const n = Math.max(6, Math.round((W - 0.1) / 0.19));
  const cw = (W - 0.1) / n;
  const ch = soft(cw - 0.006, H - 0.12, 0.1, { r: 0.045, nx: 8, ny: 20, nz: 4, warp: (p, q) => { if (p.z > 0) p.z += 0.012 * (1 - q.x * q.x); } });
  for (let i = 0; i < n; i++) k.add(ch, up, -W / 2 + 0.05 + cw * (i + 0.5), 0.15 + H / 2, -d / 2 + 0.1);
  // floating upholstered platform on a recessed plinth with a warm LED glow
  const baseTop = 0.42;
  k.add(soft(mw + 0.22, 0.3, ml + 0.14, { r: 0.05, puff: 0.02 }), up, 0, baseTop - 0.15, z0 + ml / 2 + 0.03);
  k.add(rbox(mw - 0.3, 0.1, ml - 0.4, 0.01), black, 0, 0.05, z0 + ml / 2);
  const led = MAT.emissive(0xffcf96, 0.9);
  k.add(box(mw - 0.28, 0.008, 0.008), led, 0, 0.098, z0 + ml / 2 + (ml - 0.4) / 2);
  k.add(box(mw - 0.28, 0.008, 0.008), led, 0, 0.098, z0 + ml / 2 - (ml - 0.4) / 2);
  for (const s of [-1, 1]) k.add(box(0.008, 0.008, ml - 0.42), led, s * (mw - 0.3) / 2, 0.098, z0 + ml / 2);
  // piping along the platform top edge
  const pz0 = z0 - 0.04, pz1 = z0 + ml + 0.1, px = (mw + 0.22) / 2 - 0.01;
  k.add(tube([[-px, baseTop - 0.005, pz0], [-px, baseTop - 0.005, pz1]], 0.008, 8, 6), up);
  k.add(tube([[px, baseTop - 0.005, pz0], [px, baseTop - 0.005, pz1]], 0.008, 8, 6), up);
  k.add(tube([[-px, baseTop - 0.005, pz1], [px, baseTop - 0.005, pz1]], 0.008, 8, 6), up);
  const top = baseTop + 0.28;
  bedding(k, { top, z0, mth: 0.28, duvet: cotton(0xe7e5e1), sheet: cotton(0xfafafa), throwMat: MAT.fabric(0x2f3134, { weave: 'wool' }),
    pillows: [cotton(0xd9d7d2), cotton(0xfafafa), velvet(0x8a6a48), linen(0xbdb6aa)], drop: 0.32, folds: 0.014, seed: 5 });
  const g = k.build();
  return finish(g, slot, { w: 2.3, d: 2.4, h: 1.45 }, { footprint: [w, d], anchors: bedAnchors(top, mw, z0, ml) });
}

function bedMinimal(ctx, slot, vid) {
  const { w, d, h } = dims(slot, 2.3, 2.4, 1.05);
  const v = pickVariant(BED_MIN, vid);
  const sp = v.id === 'smoked' ? 'smokedOak' : v.id === 'ash' ? 'ash' : 'oak';
  const wood = WOOD(sp, 'matte');
  const k = new Kit();
  const mw = 1.93, ml = 2.03;
  const W = Math.min(w, 2.3);
  const z0 = -d / 2 + 0.12;
  // Japanese-style low platform with generous overhang on a recessed base
  const pTop = 0.22;
  k.add(rbox(W, 0.06, ml + 0.22, 0.012), wood, 0, pTop - 0.03, z0 + ml / 2 + 0.06);
  k.add(rbox(W - 0.5, 0.16, ml - 0.3, 0.008), WOOD(sp, 'matte'), 0, 0.08, z0 + ml / 2);
  k.add(box(W - 0.52, 0.002, ml - 0.32), MAT.paint(0x1a1a1a), 0, 0.001, z0 + ml / 2);
  // frame lip around the mattress
  for (const s of [-1, 1]) k.add(rbox(0.04, 0.05, ml + 0.02, 0.008), wood, s * (mw / 2 + 0.03), pTop + 0.025, z0 + ml / 2);
  k.add(rbox(mw + 0.1, 0.05, 0.04, 0.008), wood, 0, pTop + 0.025, z0 + ml + 0.03);
  // horizontal-slatted headboard
  const H = Math.min(h, 1.05) - pTop;
  const hz = -d / 2 + 0.05;
  k.add(rbox(W, H, 0.025, 0.006), WOOD(sp, 'matte'), 0, pTop + H / 2, hz - 0.03);
  const slats = Math.floor(H / 0.085);
  for (let i = 0; i < slats; i++) k.add(rbox(W - 0.02, 0.058, 0.03, 0.01), wood, 0, pTop + 0.04 + i * 0.085, hz);
  // slim brass line detail
  k.add(box(W - 0.02, 0.006, 0.006), MAT.metal('brass'), 0, pTop + H - 0.01, hz + 0.018);
  const top = pTop + 0.03 + 0.24;
  bedding(k, { top, z0, mth: 0.24, duvet: linen(0xd9cdb8), sheet: linen(0xf2eee6), throwMat: linen(0x9a8b74),
    pillows: [linen(0xe4dccd), linen(0xf2eee6), null, linen(0xb7a68a)], euro: false, drop: 0.24, folds: 0.03, seed: 9, cover: 0.7 });
  const g = k.build();
  return finish(g, slot, { w: 2.3, d: 2.4, h: 1.05 }, { footprint: [W, d], anchors: bedAnchors(top, mw, z0, ml) });
}

function bedDamaged(ctx, slot) {
  const { w, d } = dims(slot, 2.3, 2.4, 1.4);
  const k = new Kit();
  const oak = MAT.dirty(WOOD('oak'), 0.85), rust = MAT.dirty(MAT.metal('bronze'), 0.9);
  const mw = 1.9, ml = 2.0, z0 = -d / 2 + 0.12;
  // cracked headboard: two planks, one split and slanted
  k.add(rbox(w * 0.55, 0.9, 0.05, 0.01), oak, -w * 0.21, 0.75, -d / 2 + 0.05, 0, 0, 0.015);
  k.add(rbox(w * 0.4, 0.62, 0.05, 0.01), oak, w * 0.28, 0.56, -d / 2 + 0.08, -0.12, 0.05, -0.12);
  k.add(rbox(w * 0.08, 0.4, 0.05, 0.01), oak, w * 0.05, 0.22, -d / 2 + 0.25, -0.6, 0.6, 0.9);
  for (const s of [-1, 1]) k.add(rbox(0.08, 1.15, 0.08, 0.01), oak, s * (w / 2 - 0.05), 0.575, -d / 2 + 0.06);
  // side rails: left intact, right snapped in the middle and collapsed
  k.add(rbox(0.06, 0.18, ml, 0.008), oak, -mw / 2 - 0.03, 0.26, z0 + ml / 2);
  k.add(rbox(0.06, 0.18, ml * 0.55, 0.008), oak, mw / 2 + 0.03, 0.22, z0 + ml * 0.27, 0.14);
  k.add(rbox(0.06, 0.18, ml * 0.47, 0.008), oak, mw / 2 + 0.03, 0.14, z0 + ml * 0.76, -0.22);
  k.add(rbox(mw + 0.1, 0.18, 0.06, 0.008), oak, 0, 0.18, z0 + ml + 0.03, 0, 0, 0.06);
  // rusty box spring with exposed coils
  const coil = torus(0.04, 0.005, 6, 16);
  const R = rand(17);
  for (let i = 0; i < 10; i++) {
    const x = (R() - 0.5) * (mw - 0.3), z = z0 + 0.3 + R() * (ml - 0.6);
    for (let j = 0; j < 3; j++) k.add(coil, rust, x, 0.5 + j * 0.03 + (x > 0 ? -0.06 : 0), z, PI / 2);
  }
  // torn, sagging, stained mattress (tilted towards the broken rail)
  const stained = MAT.dirty(cotton(0xe8dfcc), 0.75);
  k.add(soft(mw, 0.24, ml, { r: 0.06, warp: (p, q) => {
    p.y -= 0.07 * (1 - q.x * q.x) * (1 - q.z * q.z);
    if (q.x > 0.3 && q.z > -0.3 && q.z < 0.4 && p.y > 0) p.y -= 0.05; // torn hollow
  } }), stained, 0, 0.5, z0 + ml / 2, 0.01, 0, -0.05);
  const hole = MAT.dirty(MAT.paint(0x4a3c2c), 0.6);
  k.add(new THREE.CircleGeometry(0.22, 9), hole, 0.45, 0.6, z0 + ml * 0.55, -PI / 2 + 0.05, 0, -0.05);
  const stuffing = MAT.dirty(boucle(0xd8cfba), 0.5);
  for (let i = 0; i < 9; i++) k.add(sphere(0.03 + R() * 0.04, 10, 8), stuffing, 0.35 + R() * 0.25, 0.6 + R() * 0.04, z0 + ml * 0.5 + (R() - 0.5) * 0.35, 0, 0, 0, [1, 0.6, 1]);
  dustTop(k, mw, ml, 0.62, 0, z0 + ml / 2);
  // crumpled old blanket sliding off
  k.add(drape(1.0, 0.9, 0.45, { thick: 0.025, folds: 0.05, seed: 23, sides: { l: false, r: true, f: true } }), MAT.dirty(MAT.fabric(0x6d5a48, { weave: 'wool' }), 0.6), 0.5, 0.64, z0 + ml * 0.7, 0, 0.3, -0.05);
  pillow(k, MAT.dirty(cotton(0xe2d8c4), 0.8), 0.7, 0.48, 0.15, -0.5, 0.68, z0 + 0.35, 0.3, 0.4, 0.1);
  debris(k, w, d, 14, 31);
  const g = k.build();
  return finish(g, slot, { w: 2.3, d: 2.4, h: 1.4 }, { footprint: [w, d], anchors: bedAnchors(0.62, mw, z0, ml) });
}

// ---------------------------------------------------------------- nightstand
function nsClassic(ctx, slot) {
  const { w, d, h } = dims(slot, 0.6, 0.45, 0.62);
  const k = new Kit();
  const wood = WOOD('walnut', 'gloss'), brass = MAT.metal('brass');
  const legH = 0.16;
  // carcass with serpentine-look top (marble) and raised-panel drawers
  k.add(rbox(w - 0.04, h - legH - 0.03, d - 0.03, 0.01), wood, 0, legH + (h - legH - 0.03) / 2, -0.01);
  k.add(extrude(roundRect(w, d, 0.05), 0.03, 0.008), MAT.marble('emperador'), 0, h - 0.015, 0, -PI / 2);
  k.add(rbox(w - 0.01, 0.025, d - 0.01, 0.008), wood, 0, h - 0.042, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cabriole(legH + 0.02, 0.026);
    k.add(leg, wood, sx * (w / 2 - 0.05), 0, sz * (d / 2 - 0.05), 0, sz > 0 ? 0 : PI);
  }
  k.add(rbox(w - 0.06, 0.04, 0.02, 0.006), wood, 0, legH + 0.02, d / 2 - 0.03); // apron
  const fh = (h - legH - 0.1) / 2;
  const fz = d / 2 - 0.022;
  const mk = (y) => drawer(k, w - 0.08, fh - 0.015, d - 0.08, wood, WOOD('oak'), 0, y, fz, (dk) => {
    panelDoor(dk, w - 0.12, fh - 0.05, 0.004, wood, 0, 0, 0.002, 0, 0.03);
    knob(dk, brass, -0.12, 0, 0.006, 0.013);
    knob(dk, brass, 0.12, 0, 0.006, 0.013);
  });
  const top = mk(legH + 0.05 + fh * 1.5);
  mk(legH + 0.04 + fh * 0.5);
  const g = k.build();
  return finish(g, slot, { w: 0.6, d: 0.45, h: 0.62 }, { footprint: [w, d], parts: { drawer: top } });
}
function nsModern(ctx, slot) {
  const { w, d, h } = dims(slot, 0.6, 0.45, 0.6);
  const k = new Kit();
  const lac = MAT.paint(0x2a2826, { gloss: 0.7 }), oak = WOOD('oak', 'satin'), brass = MAT.metal('brass');
  const H = h - 0.06;
  // lacquered box on a slim brass plinth, open niche over a fluted drawer
  k.add(rbox(w, 0.025, d, 0.008), lac, 0, h - 0.0125, 0);
  k.add(rbox(w, 0.025, d, 0.008), lac, 0, 0.0725, 0);
  for (const s of [-1, 1]) k.add(rbox(0.025, H - 0.05, d, 0.008), lac, s * (w / 2 - 0.0125), 0.06 + H / 2, 0);
  k.add(box(w - 0.04, H - 0.05, 0.012), lac, 0, 0.06 + H / 2, -d / 2 + 0.01);
  k.add(rbox(w - 0.06, 0.05, d - 0.06, 0.004), brass, 0, 0.03, 0);
  const shelfY = 0.06 + H * 0.52;
  k.add(box(w - 0.05, 0.018, d - 0.02), lac, 0, shelfY, 0);
  // warm LED in the niche
  const led = MAT.emissive(0xffd6a0, 0.8);
  k.add(box(w - 0.08, 0.006, 0.01), led, 0, h - 0.03, d / 2 - 0.05);
  bookStack(k, -0.08, shelfY + 0.009, -0.02, 3, 12, 0.1);
  k.add(sphere(0.045, 18, 12), MAT.ceramic(0xd9cfc0), 0.16, shelfY + 0.054, 0);
  const dh = shelfY - 0.09;
  const dr = drawer(k, w - 0.05, dh, d - 0.06, oak, oak, 0, 0.085 + dh / 2, d / 2 - 0.004, (dk) => {
    const fl = cyl(0.009, 0.009, dh - 0.02, 10);
    const n = Math.floor((w - 0.08) / 0.022);
    for (let i = 0; i < n; i++) dk.add(fl, oak, -(w - 0.08) / 2 + 0.011 + i * 0.022, 0, 0.002);
    dk.add(rbox(0.12, 0.012, 0.02, 0.005), brass, 0, dh / 2 - 0.018, 0.02);
  });
  const g = k.build();
  return finish(g, slot, { w: 0.6, d: 0.45, h: 0.6 }, { footprint: [w, d], parts: { drawer: dr } });
}
function nsRound(ctx, slot) {
  const { w, d, h } = dims(slot, 0.55, 0.45, 0.6);
  const r = Math.min(w, d) / 2 - 0.01;
  const k = new Kit();
  const trav = MAT.marble('travertine'), brass = MAT.metal('brass');
  // sculptural fluted travertine drum with a bronze-glass top and brass ring
  k.add(lathe([[0, 0], [r * 0.96, 0], [r, 0.02], [r, h - 0.06], [r * 0.98, h - 0.04], [0, h - 0.04]], 48), trav, 0, 0, 0);
  const fl = cyl(0.012, 0.012, h - 0.1, 8);
  const n = Math.floor((TAU * r) / 0.04);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    k.add(fl, trav, Math.cos(a) * r, 0.03 + (h - 0.1) / 2, Math.sin(a) * r);
  }
  k.add(torus(r + 0.005, 0.006, 8, 64), brass, 0, h - 0.045, 0, PI / 2);
  k.add(cyl(r + 0.01, r + 0.01, 0.012, 64), MAT.glass({ tint: 0x6e5a48, opacity: 0.6 }), 0, h - 0.034, 0);
  k.add(cyl(r + 0.01, r + 0.01, 0.006, 64), brass, 0, h - 0.025, 0);
  k.add(cyl(r * 0.9, r * 0.95, 0.02, 48), MAT.metal('bronze'), 0, 0.01, 0);
  const g = k.build();
  return finish(g, slot, { w: 0.55, d: 0.45, h: 0.6 }, { footprint: [r * 2, r * 2] });
}
function nsDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 0.6, 0.45, 0.6);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('cherry'), 0.85);
  k.add(rbox(w - 0.04, h - 0.12, d - 0.03, 0.01), wood, 0, 0.1 + (h - 0.12) / 2, 0, 0, 0, 0.025);
  k.add(rbox(w, 0.03, d, 0.006), wood, 0.02, h - 0.01, 0.01, 0.02, 0.06, 0.03);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(box(0.035, sx > 0 && sz > 0 ? 0.06 : 0.11, 0.035), wood, sx * (w / 2 - 0.05), sx > 0 && sz > 0 ? 0.03 : 0.055, sz * (d / 2 - 0.05));
  // drawer hanging half out, missing a knob
  k.add(rbox(w - 0.1, 0.16, d - 0.12, 0.006), wood, 0.01, 0.42, 0.04, 0.12, 0.05);
  knob(k, MAT.dirty(MAT.metal('brass'), 0.9), -0.15, 0.005, d / 2 - 0.05);
  dustTop(k, w, d, h, 0.02);
  dustFront(k, w - 0.04, h - 0.15, 0, 0.35, d / 2 - 0.01);
  debris(k, w, d, 4, 41);
  const g = k.build();
  return finish(g, slot, { w: 0.6, d: 0.45, h: 0.6 }, { footprint: [w, d] });
}

// ---------------------------------------------------------------- wardrobe helpers
const GARMENT = [0xf2efe8, 0x2a3346, 0x8b98a6, 0x6e4d3a, 0x1f1f22, 0xc7b79e, 0x4d5b47, 0x9a3c34, 0xe3d6c1, 0x384a63];
// Hanging clothes along x from x0..x1 on a rail at y (garments ~depth 0.5 wide).
function hangingClothes(k, x0, x1, railY, z, seed, long = false, depthMax = 0.5) {
  const R = rand(seed);
  const items = [];
  const hanger = tube([[0, 0, -0.2], [0, 0.06, -0.02], [0, 0.08, 0], [0, 0.06, 0.02], [0, 0, 0.2], [0, 0, -0.2]], 0.004, 24, 4);
  const hook = torus(0.018, 0.003, 4, 12, PI * 1.4);
  const wood = WOOD('walnut');
  let x = x0 + 0.04;
  while (x < x1 - 0.03) {
    const t = 0.03 + R() * 0.04;
    const len = long ? 1.0 + R() * 0.35 : 0.68 + R() * 0.25;
    items.push({ x, y: railY - 0.09 - len / 2, z, sx: t, sy: len, sz: Math.min(depthMax, 0.42 + R() * 0.08), color: GARMENT[Math.floor(R() * GARMENT.length)], rz: (R() - 0.5) * 0.04 });
    k.add(hanger, wood, x, railY - 0.09, z);
    k.add(hook, MAT.metal('chrome'), x, railY, z, 0, PI / 2);
    x += t + 0.012 + R() * 0.02;
  }
  const g = soft(1, 1, 1, { r: 0.35, nx: 4, ny: 8, nz: 8, warp: (p, q) => { const s = 1 + 0.25 * Math.max(0, -q.y); p.z *= s * (q.y > 0.4 ? 1 - (q.y - 0.4) * 0.9 : 1); } });
  return instanced(g, cotton(0xffffff), items, k.group);
}
function foldedStack(k, x, y, z, n, seed, w = 0.32, d = 0.32) {
  const R = rand(seed);
  let yy = y;
  for (let i = 0; i < n; i++) {
    const t = 0.045 + R() * 0.02;
    k.add(soft(w, t, d, { r: t * 0.45, nx: 6, ny: 2, nz: 6 }), MAT.fabric(GARMENT[Math.floor(R() * GARMENT.length)], { weave: 'wool' }), x + (R() - 0.5) * 0.015, yy + t / 2, z);
    yy += t;
  }
}
function shoes(k, x, y, z, color, ry = 0) {
  const m = MAT.leather(color);
  for (const s of [-1, 1]) {
    k.add(soft(0.085, 0.07, 0.26, { r: 0.034, warp: (p, q) => { if (q.z < -0.2) p.y *= 0.6 + 0.4 * (1 + q.z); } }), m, x + s * 0.055, y + 0.035, z, 0, ry);
    k.add(box(0.085, 0.012, 0.26), MAT.rubber(0x2a2420), x + s * 0.055, y + 0.006, z, 0, ry);
  }
}
function handbag(k, x, y, z, color) {
  const m = MAT.leather(color);
  k.add(soft(0.28, 0.2, 0.12, { r: 0.03, warp: (p, q) => { p.x *= 1 - 0.12 * (q.y + 1) / 2; } }), m, x, y + 0.1, z);
  k.add(torus(0.08, 0.007, 6, 24, PI), m, x, y + 0.2, z);
  k.add(box(0.05, 0.02, 0.008), MAT.metal('gold'), x, y + 0.16, z + 0.062);
}

function wardrobeClassic(ctx, slot) {
  const { w, d, h } = dims(slot, 3.0, 0.62, 2.5);
  const k = new Kit();
  const wood = WOOD('cherry', 'satin'), brass = MAT.metal('brass'), inner = WOOD('oak', 'matte');
  const plinth = 0.1, cornice = 0.12;
  const bodyH = h - plinth - cornice;
  // carcass
  k.add(rbox(w - 0.02, bodyH, d - 0.04, 0.006), wood, 0, plinth + bodyH / 2, -0.02);
  k.add(box(w - 0.08, bodyH - 0.04, 0.01), inner, 0, plinth + bodyH / 2, d / 2 - 0.06);
  // stepped crown moulding
  k.add(rbox(w + 0.04, 0.04, d + 0.02, 0.008), wood, 0, h - 0.02, 0);
  k.add(rbox(w + 0.01, 0.05, d, 0.02), wood, 0, h - 0.065, -0.005);
  k.add(rbox(w - 0.01, 0.03, d - 0.02, 0.012), wood, 0, h - 0.105, -0.01);
  k.add(box(w - 0.06, 0.012, 0.01), MAT.metal('gold'), 0, h - 0.13, d / 2 - 0.02);
  // plinth with bracket feet
  k.add(rbox(w, plinth - 0.02, d, 0.008), wood, 0, plinth / 2 + 0.01, 0);
  for (const s of [-1, 1]) k.add(extrude([[0, 0], [0.14, 0], [0.14, 0.02], [0.05, 0.04], [0.02, 0.12], [0, 0.12]], 0.04, 0.004), wood, s * (w / 2 - 0.0), 0, d / 2 - 0.02, 0, s > 0 ? PI : 0);
  // interior (visible when doors open): rail + clothes + shelf
  const nd = w > 2.2 ? 4 : 2;
  const dw = (w - 0.06) / nd;
  k.add(cyl(0.012, 0.012, w - 0.12, 12), MAT.metal('chrome'), 0, plinth + bodyH - 0.3, 0, 0, 0, PI / 2);
  k.add(box(w - 0.08, 0.02, d - 0.1), inner, 0, plinth + bodyH - 0.2, -0.03);
  hangingClothes(k, -w / 2 + 0.06, w / 2 - 0.06, plinth + bodyH - 0.3, -0.02, 7, false, d - 0.18);
  // doors on hinges (pivots at outer edges of each pair)
  const doors = [];
  const doorH = bodyH - 0.04, dz = d / 2 - 0.03;
  for (let i = 0; i < nd; i++) {
    const left = i % 2 === 0;
    const hx = -w / 2 + 0.03 + (left ? i : i + 1) * dw;
    const pv = k.pivot(hx, plinth + 0.02 + doorH / 2, dz);
    const dk = new Kit();
    const cx = left ? dw / 2 - 0.002 : -dw / 2 + 0.002;
    panelDoor(dk, dw - 0.006, doorH * 0.62, 0.022, wood, cx, doorH * 0.17, 0.011, 0, 0.07);
    panelDoor(dk, dw - 0.006, doorH * 0.37, 0.022, wood, cx, -doorH * 0.31, 0.011, 0, 0.07);
    barPull(dk, 0.22, brass, left ? dw - 0.06 : -dw + 0.06, 0, 0.022, true);
    // keyhole escutcheon
    dk.add(cyl(0.012, 0.012, 0.004, 14), brass, left ? dw - 0.06 : -dw + 0.06, -0.18, 0.024, PI / 2);
    pv.add(dk.build());
    pv.userData.hinge = left ? 'left' : 'right';
    pv.userData.openAngle = left ? -1.9 : 1.9;
    doors.push(pv);
  }
  const g = k.build();
  return finish(g, slot, { w: 3.0, d: 0.62, h: 2.5 }, {
    footprint: [w, d], parts: { doors, door: doors[0] },
    anchors: { use: { x: 0, y: 0, z: d / 2 + 0.65, yaw: PI } },
  });
}
function wardrobeSliding(ctx, slot) {
  const { w, d, h } = dims(slot, 3.0, 0.65, 2.5);
  const k = new Kit();
  const frame = MAT.metal('blackSteel'), oak = WOOD('smokedOak', 'satin'), inner = WOOD('walnut', 'matte');
  const glass = MAT.glass({ tint: 0x5b4a3a, opacity: 0.42 });
  // carcass with walnut interior
  k.add(box(w, 0.03, d), oak, 0, h - 0.015, 0);
  k.add(box(w, 0.06, d), oak, 0, 0.03, 0);
  for (const s of [-1, 1]) k.add(box(0.03, h, d), oak, s * (w / 2 - 0.015), h / 2, 0);
  k.add(box(w - 0.06, h - 0.09, 0.015), inner, 0, h / 2, -d / 2 + 0.008);
  // interior: 3 bays — hanging, shelves + drawers, long hanging
  const bw = (w - 0.06) / 3;
  for (const i of [1, 2]) k.add(box(0.02, h - 0.09, d - 0.12), inner, -w / 2 + 0.03 + bw * i, h / 2, -0.04);
  const rail = cyl(0.01, 0.01, bw - 0.04, 12);
  k.add(rail, MAT.metal('brass'), -w / 2 + 0.03 + bw / 2, h - 0.35, -0.05, 0, 0, PI / 2);
  k.add(rail, MAT.metal('brass'), -w / 2 + 0.03 + bw / 2, h * 0.5 - 0.15, -0.05, 0, 0, PI / 2);
  hangingClothes(k, -w / 2 + 0.03, -w / 2 + 0.03 + bw, h - 0.35, -0.05, 3, false, d - 0.22);
  hangingClothes(k, -w / 2 + 0.03, -w / 2 + 0.03 + bw, h * 0.5 - 0.15, -0.05, 5, false, d - 0.22);
  const mx = -w / 2 + 0.03 + bw * 1.5;
  for (let s = 0; s < 4; s++) {
    const y = 1.0 + s * 0.36;
    k.add(box(bw - 0.03, 0.02, d - 0.14), inner, mx, y, -0.05);
    if (y < h - 0.3) foldedStack(k, mx - 0.18 + (s % 2) * 0.1, y + 0.01, -0.05, 3 + (s % 3), 40 + s);
    if (s % 2 === 0 && y < h - 0.3) foldedStack(k, mx + 0.2, y + 0.01, -0.05, 2 + s, 60 + s, 0.26, 0.3);
  }
  for (let j = 0; j < 3; j++) {
    k.add(rbox(bw - 0.04, 0.26, 0.02, 0.004), inner, mx, 0.2 + j * 0.28, d / 2 - 0.12);
    k.add(rbox(0.16, 0.012, 0.016, 0.004), MAT.metal('brass'), mx, 0.3 + j * 0.28, d / 2 - 0.1);
  }
  k.add(rail, MAT.metal('brass'), w / 2 - 0.03 - bw / 2, h - 0.35, -0.05, 0, 0, PI / 2);
  hangingClothes(k, w / 2 - 0.03 - bw, w / 2 - 0.03, h - 0.35, -0.05, 9, true, d - 0.22);
  for (let j = 0; j < 3; j++) shoes(k, w / 2 - 0.03 - bw / 2 - 0.25 + j * 0.25, 0.06, 0.02, [0x2a1d16, 0x7a5236, 0x111111][j]);
  // LED line at the top of each bay
  const led = MAT.emissive(0xffe1b5, 1.4);
  k.add(box(w - 0.1, 0.008, 0.01), led, 0, h - 0.05, d / 2 - 0.16);
  // top track
  k.add(box(w, 0.035, 0.07), frame, 0, h - 0.04, d / 2 - 0.035);
  k.add(box(w, 0.02, 0.07), frame, 0, 0.07, d / 2 - 0.035);
  // three sliding framed bronze-glass panels (two tracks)
  const n = 3, pw = (w - 0.04) / n + 0.04;
  const sliders = [];
  for (let i = 0; i < n; i++) {
    const front = i % 2 === 1;
    const x = -w / 2 + 0.02 + (w - 0.04) / n * (i + 0.5);
    const pv = k.pivot(x, 0.08, d / 2 - (front ? 0.02 : 0.05));
    const sk = new Kit();
    const ph = h - 0.14;
    sk.add(box(pw - 0.05, ph - 0.05, 0.006), glass, 0, ph / 2, 0);
    sk.add(rbox(0.025, ph, 0.025, 0.004), frame, -pw / 2 + 0.0125, ph / 2, 0);
    sk.add(rbox(0.025, ph, 0.025, 0.004), frame, pw / 2 - 0.0125, ph / 2, 0);
    sk.add(rbox(pw, 0.025, 0.025, 0.004), frame, 0, 0.0125, 0);
    sk.add(rbox(pw, 0.025, 0.025, 0.004), frame, 0, ph - 0.0125, 0);
    sk.add(rbox(pw, 0.014, 0.02, 0.004), frame, 0, ph * 0.52, 0);
    sk.add(rbox(0.016, 0.5, 0.03, 0.006), MAT.metal('bronze'), (i === 0 ? 1 : -1) * (pw / 2 - 0.045), ph * 0.48, 0.02);
    pv.add(sk.build());
    pv.userData.slideAxis = 'x';
    pv.userData.slideDistance = (i === 0 ? 1 : i === n - 1 ? -1 : 1) * (pw - 0.05);
    sliders.push(pv);
  }
  const g = k.build();
  return finish(g, slot, { w: 3.0, d: 0.65, h: 2.5 }, {
    footprint: [w, d], parts: { sliders, doors: sliders, door: sliders[0] },
    anchors: { use: { x: 0, y: 0, z: d / 2 + 0.65, yaw: PI } },
  });
}
function wardrobeBoutique(ctx, slot) {
  const { w, d, h } = dims(slot, 3.0, 0.62, 2.5);
  const k = new Kit();
  const wal = WOOD('walnut', 'satin'), bronze = MAT.metal('bronze'), lea = MAT.leather(0x3a2c22);
  const glass = MAT.glass({ tint: 0xf3ede4, opacity: 0.25 });
  // open boutique wall: walnut frame, 4 bays, leather-lined drawers, glass shelves
  k.add(box(w, 0.04, d), wal, 0, h - 0.02, 0);
  k.add(box(w, 0.08, d - 0.04), wal, 0, 0.04, -0.02);
  k.add(box(w, h, 0.02), WOOD('walnut', 'matte'), 0, h / 2, -d / 2 + 0.01);
  const nb = 4, bw = w / nb;
  for (let i = 0; i <= nb; i++) k.add(rbox(0.04, h - 0.04, d, 0.006), wal, -w / 2 + 0.02 + i * (w - 0.04) / nb, h / 2, 0);
  const bx = (i) => -w / 2 + 0.02 + (w - 0.04) / nb * (i + 0.5);
  const rail = cyl(0.011, 0.011, bw - 0.06, 14);
  // bay 0: long dresses
  k.add(rail, bronze, bx(0), h - 0.3, 0, 0, 0, PI / 2);
  hangingClothes(k, bx(0) - bw / 2 + 0.03, bx(0) + bw / 2 - 0.03, h - 0.3, 0, 13, true, d - 0.12);
  // bay 1: glass shelves with handbags, shoe display below
  for (let s = 0; s < 4; s++) {
    const y = 1.05 + s * 0.36;
    k.add(box(bw - 0.05, 0.01, d - 0.06), glass, bx(1), y, 0);
    if (y < h - 0.3) handbag(k, bx(1) + (s % 2 ? 0.1 : -0.1), y + 0.005, 0, [0x7a2e2a, 0xd8c3a5, 0x1c1c1c, 0x8a6a48][s]);
  }
  for (let s = 0; s < 3; s++) {
    const y = 0.15 + s * 0.28;
    k.add(box(bw - 0.05, 0.012, d - 0.1), wal, bx(1), y, 0, 0.18);
    shoes(k, bx(1) - 0.12, y + 0.02, 0, [0x111111, 0x7a5236, 0xb9a48a][s], 0);
    shoes(k, bx(1) + 0.14, y + 0.02, 0, [0x5c2020, 0x222831, 0xe8e1d4][s], 0);
  }
  // bay 2: island drawers with glass-topped watch display + shirts above
  const dTop = 0.9;
  k.add(box(bw - 0.05, 0.02, d - 0.04), wal, bx(2), dTop, 0);
  k.add(box(bw - 0.07, 0.01, d - 0.08), glass, bx(2), dTop + 0.015, 0);
  k.add(box(bw - 0.08, 0.004, d - 0.1), MAT.fabric(0x1f2a26, { weave: 'velvet' }), bx(2), dTop - 0.01, 0);
  for (let j = 0; j < 6; j++) {
    k.add(torus(0.02, 0.005, 6, 20), MAT.metal(j % 2 ? 'gold' : 'chrome'), bx(2) - 0.2 + j * 0.08, dTop - 0.003, -0.05, PI / 2);
    k.add(cyl(0.017, 0.017, 0.006, 20), MAT.glass({ tint: 0xffffff, opacity: 0.5 }), bx(2) - 0.2 + j * 0.08, dTop - 0.002, -0.05);
  }
  let topDrawer = null;
  for (let j = 0; j < 3; j++) {
    const p = drawer(k, bw - 0.06, 0.26, d - 0.06, wal, lea, bx(2), 0.22 + j * 0.28, d / 2 - 0.005, (dk) => {
      dk.add(rbox(0.2, 0.012, 0.012, 0.005), bronze, 0, 0.09, 0.012);
      dk.add(box(bw - 0.12, 0.2, 0.004), lea, 0, -0.01, 0.002);
    });
    if (j === 2) topDrawer = p;
  }
  k.add(rail, bronze, bx(2), h - 0.3, 0, 0, 0, PI / 2);
  hangingClothes(k, bx(2) - bw / 2 + 0.03, bx(2) + bw / 2 - 0.03, h - 0.3, 0, 19, false, d - 0.12);
  // bay 3: folded knitwear cubbies + hat box
  for (let s = 0; s < 6; s++) {
    const y = 0.1 + s * 0.38;
    k.add(box(bw - 0.05, 0.02, d - 0.04), wal, bx(3), y, 0);
    if (y < h - 0.4) {
      foldedStack(k, bx(3) - 0.17, y + 0.01, 0.02, 3 + (s % 2), 70 + s, 0.3, 0.3);
      foldedStack(k, bx(3) + 0.17, y + 0.01, 0.02, 2 + (s % 3), 80 + s, 0.3, 0.3);
    }
  }
  k.add(cyl(0.16, 0.16, 0.2, 32), MAT.paint(0xe8ddca, { gloss: 0.3 }), bx(3), h - 0.04 - 0.11, 0);
  k.add(cyl(0.165, 0.165, 0.03, 32), MAT.paint(0x2b2b2b, { gloss: 0.4 }), bx(3), h - 0.04 - 0.02, 0);
  // LED profile lights (fixture)
  const led = MAT.emissive(0xffd9a8, 1.5);
  for (let i = 0; i < nb; i++) k.add(box(bw - 0.08, 0.008, 0.012), led, bx(i), h - 0.05, d / 2 - 0.06);
  const g = k.build();
  return finish(g, slot, { w: 3.0, d: 0.62, h: 2.5 }, {
    footprint: [w, d], parts: { drawer: topDrawer },
    anchors: { use: { x: 0, y: 0, z: d / 2 + 0.65, yaw: PI } },
    fixtures: [{ position: new THREE.Vector3(0, h - 0.1, d / 2 + 0.1), color: 0xffd9a8, intensity: 1.2, distance: 3.5, mats: [led], kind: 'point' }],
  });
}
function wardrobeDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 3.0, 0.62, 2.5);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('oak'), 0.85), inner = MAT.dirty(WOOD('ash'), 0.7);
  k.add(rbox(w - 0.02, h - 0.2, d - 0.04, 0.006), wood, 0, 0.1 + (h - 0.2) / 2, -0.02);
  k.add(box(w - 0.08, h - 0.28, 0.01), inner, 0, h / 2, d / 2 - 0.07);
  k.add(rbox(w * 0.7, 0.1, d + 0.02, 0.01), wood, -w * 0.15, h - 0.05, 0);
  k.add(rbox(w * 0.3, 0.1, d - 0.06, 0.01), wood, w * 0.36, h - 0.12, 0, 0.08, 0, -0.25); // broken cornice piece
  k.add(rbox(w, 0.1, d, 0.006), wood, 0, 0.05, 0);
  // left door hanging askew on one hinge, centre doors shut, right door missing (lies on the floor)
  const dw = (w - 0.06) / 3;
  k.add(rbox(dw, h - 0.3, 0.025, 0.004), wood, -w / 2 + 0.03 + Math.cos(0.14) * dw / 2, h / 2 - 0.03, d / 2 + Math.sin(0.14) * dw / 2 - 0.01, 0, -0.14, 0.025);
  k.add(rbox(dw, h - 0.3, 0.025, 0.004), wood, 0, h / 2, d / 2 - 0.02);
  barPull(k, 0.2, MAT.dirty(MAT.metal('brass'), 0.9), dw / 2 - 0.08, h / 2, d / 2 - 0.007, true);
  for (const y of [0.4, h - 0.45]) k.add(box(0.03, 0.08, 0.004), MAT.dirty(MAT.metal('brass'), 0.9), w / 2 - 0.05, y, d / 2 - 0.02); // hinges of the missing door
  // sad interior: bent rail with two empty hangers, a heap of old clothes
  k.add(cyl(0.01, 0.01, w - 0.2, 8), MAT.dirty(MAT.metal('chrome'), 0.9), 0, h - 0.5, 0, 0, 0, PI / 2 - 0.05);
  const hanger = tube([[0, 0, -0.2], [0, 0.07, 0], [0, 0, 0.2], [0, 0, -0.2]], 0.004, 16, 4);
  k.add(hanger, MAT.dirty(WOOD('walnut'), 0.8), 0.6, h - 0.58, 0, 0.3);
  k.add(hanger, MAT.dirty(WOOD('walnut'), 0.8), 0.9, h - 0.6, 0, -0.2, 0, 0.3);
  k.add(drape(0.6, 0.35, 0.12, { thick: 0.04, folds: 0.05, seed: 3 }), MAT.dirty(MAT.fabric(0x5c5248, { weave: 'wool' }), 0.6), w * 0.3, 0.2, 0.05);
  dustFront(k, w - 0.1, h - 0.4, 0, h / 2, d / 2);
  dustTop(k, w, d, h, 0);
  debris(k, w, d, 12, 51);
  const g = k.build();
  return finish(g, slot, { w: 3.0, d: 0.62, h: 2.5 }, { footprint: [w, d], anchors: { use: { x: 0, y: 0, z: d / 2 + 0.65, yaw: PI } } });
}

// ---------------------------------------------------------------- dressing table (+ mirror + stool)
// Slot depth covers table (back) + stool (front). Table back at -d/2.
function stoolRound(k, x, z, top) {
  const round = (p, q) => { const rr = Math.hypot(q.x, q.z); if (rr > 0.0001) { const m = Math.max(Math.abs(q.x), Math.abs(q.z)) / rr; p.x *= m; p.z *= m; } };
  k.add(soft(0.44, 0.12, 0.44, { r: 0.055, puff: 0.12, tufts: { face: 'top', pts: [[0, 0]], r: 0.04, depth: 0.025 }, warp: round }), top, x, 0.42, z);
  k.add(sphere(0.012, 10, 8), top, x, 0.462, z);
}
function dtClassic(ctx, slot) {
  const { w, d, h } = dims(slot, 1.3, 0.95, 1.75);
  const k = new Kit();
  const ivory = MAT.paint(0xefe7d8, { gloss: 0.45 }), gilt = MAT.metal('gold');
  const td = 0.5, tz = -d / 2 + td / 2, th = 0.76;
  // Louis-style vanity: cabriole legs, serpentine apron, three drawers
  k.add(extrude(roundRect(w, td, 0.04), 0.035, 0.01), ivory, 0, th - 0.0175, tz, -PI / 2);
  k.add(box(w - 0.02, 0.006, 0.006), gilt, 0, th - 0.036, tz + td / 2 - 0.004);
  k.add(rbox(w - 0.1, 0.15, td - 0.06, 0.01), ivory, 0, th - 0.11, tz - 0.01);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.add(cabriole(th - 0.18, 0.03), ivory, sx * (w / 2 - 0.08), 0, tz + sz * (td / 2 - 0.06), 0, sz > 0 ? 0 : PI);
    k.add(sphere(0.02, 10, 8), gilt, sx * (w / 2 - 0.08), 0.015, tz + sz * (td / 2 - 0.06) + sz * 0.03);
  }
  const dws = [w * 0.28, w * 0.34, w * 0.28];
  let x = -(dws[0] + dws[1] + dws[2] + 0.02) / 2;
  let centre = null;
  dws.forEach((dw, i) => {
    const p = drawer(k, dw, 0.12, td - 0.1, ivory, WOOD('oak'), x + dw / 2, th - 0.11, tz + td / 2 - 0.02, (dk) => {
      dk.add(tube([[-dw / 2 + 0.03, -0.04, 0.004], [-dw / 2 + 0.03, 0.04, 0.004], [dw / 2 - 0.03, 0.04, 0.004], [dw / 2 - 0.03, -0.04, 0.004], [-dw / 2 + 0.03, -0.04, 0.004]], 0.003, 40, 4, false, 0), gilt);
      dk.add(torus(0.014, 0.003, 6, 16), gilt, 0, -0.005, 0.01);
    });
    if (i === 1) centre = p;
    x += dw + 0.01;
  });
  // oval mirror in a carved gilt frame on a stand
  const mry = (h - th - 0.32) / 2, my = th + 0.12 + mry, mrx = Math.min(0.38, w * 0.3);
  k.add(extrude(ellipseShape(mrx, mry), 0.012, 0.002), MAT.metal('chrome'), 0, my, tz - td / 2 + 0.06);
  k.add(ellipseRing(mrx + 0.02, mry + 0.02, 0.028), gilt, 0, my, tz - td / 2 + 0.07);
  k.add(ellipseRing(mrx - 0.012, mry - 0.012, 0.01), gilt, 0, my, tz - td / 2 + 0.085);
  k.add(lathe([[0, 0], [0.05, 0], [0.02, 0.06], [0.04, 0.12], [0, 0.16]], 16), gilt, 0, my + mry + 0.01, tz - td / 2 + 0.07);
  for (const s of [-1, 1]) k.add(tube([[s * (mrx + 0.04), th, tz - td / 2 + 0.07], [s * (mrx + 0.05), my, tz - td / 2 + 0.07], [s * (mrx * 0.7), my + mry * 0.85, tz - td / 2 + 0.07]], 0.012, 20, 6), gilt);
  // vanity decor
  perfume(k, -w / 2 + 0.2, th, tz - 0.05);
  perfume(k, -w / 2 + 0.28, th, tz - 0.1, 0.8);
  k.add(rbox(0.22, 0.09, 0.14, 0.01), velvet(0x6b2c3a), w / 2 - 0.22, th + 0.045, tz - 0.05);
  k.add(rbox(0.23, 0.012, 0.15, 0.004), gilt, w / 2 - 0.22, th + 0.095, tz - 0.05);
  // tufted round stool with gilt legs
  const sz = d / 2 - 0.24;
  stoolRound(k, 0, sz, velvet(0xc8a7a0));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4;
    k.add(cabriole(0.36, 0.018), gilt, Math.cos(a) * 0.15, 0, sz + Math.sin(a) * 0.15, 0, -a + PI / 2);
  }
  const g = k.build();
  return finish(g, slot, { w: 1.3, d: 0.95, h: 1.75 }, {
    footprint: [w, d * 0.85], parts: { drawer: centre },
    anchors: { seat: { x: 0, y: 0.47, z: sz, yaw: PI } },
  });
}
function dtModern(ctx, slot) {
  const { w, d, h } = dims(slot, 1.3, 0.95, 1.75);
  const k = new Kit();
  const wal = WOOD('walnut', 'satin'), brass = MAT.metal('brass');
  const td = 0.45, tz = -d / 2 + td / 2, th = 0.76;
  // floating fluted walnut console with a leather-pull drawer
  k.add(rbox(w, 0.035, td, 0.008), wal, 0, th - 0.0175, tz);
  k.add(rbox(w, 0.2, td - 0.02, 0.008), wal, 0, th - 0.135, tz - 0.01);
  const fl = cyl(0.01, 0.01, 0.19, 10);
  const n = Math.floor(w / 0.021);
  for (let i = 0; i < n; i++) k.add(fl, wal, -w / 2 + 0.0105 + i * 0.021, th - 0.135, tz + td / 2 - 0.02);
  const dr = drawer(k, w * 0.5, 0.17, td - 0.08, wal, WOOD('oak'), 0, th - 0.14, tz + td / 2 - 0.006, (dk) => {
    dk.add(tube([[-0.06, 0, 0.004], [0, -0.03, 0.02], [0.06, 0, 0.004]], 0.007, 16, 6), MAT.leather(0x7b4a2a));
  });
  // slim brass sled legs
  for (const s of [-1, 1]) {
    k.add(tube([[s * (w / 2 - 0.05), th - 0.235, tz - td / 2 + 0.04], [s * (w / 2 - 0.05), 0.012, tz - td / 2 + 0.04], [s * (w / 2 - 0.05), 0.012, tz + td / 2 - 0.04], [s * (w / 2 - 0.05), th - 0.235, tz + td / 2 - 0.04]], 0.011, 40, 8, false, 0.02), brass);
  }
  // large round backlit mirror
  const mr = Math.min(0.42, w * 0.33, (h - th) / 2 - 0.04);
  const my = th + 0.06 + mr + 0.04, mz = tz - td / 2 + 0.03;
  k.add(cyl(mr, mr, 0.012, 64), MAT.metal('chrome'), 0, my, mz, PI / 2);
  k.add(torus(mr + 0.006, 0.008, 8, 64), brass, 0, my, mz + 0.006);
  const halo = MAT.emissive(0xffe3bf, 2.0);
  k.add(torus(mr - 0.02, 0.01, 6, 64), halo, 0, my, mz - 0.012);
  // decor: tray, perfume, jewellery dish
  k.add(rbox(0.32, 0.015, 0.18, 0.006), MAT.marble('nero'), w / 2 - 0.25, th + 0.0075, tz);
  perfume(k, w / 2 - 0.3, th + 0.015, tz, 0.9, MAT.metal('chrome'));
  perfume(k, w / 2 - 0.2, th + 0.015, tz + 0.02, 0.75, MAT.metal('chrome'));
  k.add(lathe([[0, 0], [0.05, 0], [0.07, 0.025], [0.066, 0.028], [0.046, 0.006], [0, 0.006]], 24), MAT.ceramic(0xe8ddd0), -w / 2 + 0.2, th, tz + 0.05);
  // velvet drum stool on a brass plinth
  const sz = d / 2 - 0.24;
  k.add(cyl(0.2, 0.2, 0.36, 40), velvet(0x9a6f5a), 0, 0.21, sz);
  k.add(soft(0.42, 0.08, 0.42, { r: 0.04, puff: 0.1, warp: (p, q) => { const rr = Math.hypot(q.x, q.z); if (rr > 0.0001) { const m = Math.max(Math.abs(q.x), Math.abs(q.z)) / rr; p.x *= m; p.z *= m; } } }), velvet(0x9a6f5a), 0, 0.42, sz);
  k.add(cyl(0.205, 0.205, 0.03, 40), brass, 0, 0.015, sz);
  const g = k.build();
  return finish(g, slot, { w: 1.3, d: 0.95, h: 1.75 }, {
    footprint: [w, d * 0.85], parts: { drawer: dr },
    anchors: { seat: { x: 0, y: 0.46, z: sz, yaw: PI } },
    fixtures: [{ position: new THREE.Vector3(0, my, mz + 0.15), color: 0xffe3bf, intensity: 0.8, distance: 2.5, mats: [halo], kind: 'point' }],
  });
}
function dtGlam(ctx, slot) {
  const { w, d, h } = dims(slot, 1.3, 0.95, 1.75);
  const k = new Kit();
  const marble = MAT.marble('calacatta'), brass = MAT.metal('brass'), lac = MAT.paint(0xd8cbbb, { gloss: 0.6 });
  const td = 0.48, tz = -d / 2 + td / 2, th = 0.76;
  // calacatta top on fluted lacquer pedestals with a brass kick
  k.add(extrude(roundRect(w, td, 0.08), 0.03, 0.008), marble, 0, th - 0.015, tz, -PI / 2);
  const pw = 0.34;
  let dr = null;
  for (const s of [-1, 1]) {
    const px = s * (w / 2 - pw / 2 - 0.02);
    k.add(rbox(pw, th - 0.07, td - 0.06, 0.03), lac, px, 0.02 + (th - 0.07) / 2, tz - 0.01);
    k.add(rbox(pw - 0.01, 0.02, td - 0.07, 0.006), brass, px, 0.01, tz - 0.01);
    const n = Math.floor((pw - 0.04) / 0.025);
    for (let i = 0; i < n; i++) k.add(cyl(0.011, 0.011, th - 0.28, 10), lac, px - (pw - 0.04) / 2 + 0.0125 + i * 0.025, 0.04 + (th - 0.28) / 2, tz + td / 2 - 0.04);
    const p = drawer(k, pw - 0.02, 0.16, td - 0.1, lac, WOOD('oak'), px, th - 0.13, tz + td / 2 - 0.035, (dk) => {
      dk.add(sphere(0.016, 14, 10), brass, 0, 0, 0.012);
    });
    if (s > 0) dr = p;
  }
  // tall arched (pill) mirror with bronze frame, Hollywood bulbs at the sides
  const mw = Math.min(0.7, w * 0.55), mh = h - th - 0.06;
  const arch = new THREE.Shape();
  arch.moveTo(-mw / 2, 0); arch.lineTo(mw / 2, 0); arch.lineTo(mw / 2, mh - mw / 2);
  arch.absarc(0, mh - mw / 2, mw / 2, 0, PI, false); arch.lineTo(-mw / 2, 0);
  const mz = tz - td / 2 + 0.03;
  k.add(extrude(arch, 0.03, 0.008, 32), MAT.metal('bronze'), 0, th + 0.02, mz);
  const inner = new THREE.Shape();
  const iw = mw - 0.05;
  inner.moveTo(-iw / 2, 0); inner.lineTo(iw / 2, 0); inner.lineTo(iw / 2, mh - 0.05 - iw / 2);
  inner.absarc(0, mh - 0.05 - iw / 2, iw / 2, 0, PI, false); inner.lineTo(-iw / 2, 0);
  k.add(extrude(inner, 0.004, 0, 32), MAT.metal('chrome'), 0, th + 0.045, mz + 0.017);
  const bulbs = MAT.emissive(0xfff0d8, 2.2);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const by = th + 0.25 + i * (mh - 0.5) / 3;
    k.add(cyl(0.012, 0.012, 0.02, 12), brass, s * (mw / 2 + 0.035), by, mz + 0.02, PI / 2);
    k.add(sphere(0.026, 16, 12), bulbs, s * (mw / 2 + 0.035), by, mz + 0.05);
  }
  perfume(k, -w / 2 + 0.17, th, tz);
  perfume(k, -w / 2 + 0.26, th, tz + 0.04, 0.7);
  vaseStems(k, w / 2 - 0.2, th, tz - 0.05, 0.8, MAT.glass({ tint: 0xe7d3c2, opacity: 0.5 }), 9);
  // boucle bench stool with brass legs
  const sz = d / 2 - 0.22;
  k.add(soft(0.62, 0.12, 0.38, { r: 0.055, puff: 0.08 }), boucle(0xf0ebe1), 0, 0.42, sz);
  for (const sx of [-1, 1]) k.add(tube([[sx * 0.26, 0.36, sz - 0.14], [sx * 0.28, 0.01, sz - 0.14], [sx * 0.28, 0.01, sz + 0.14], [sx * 0.26, 0.36, sz + 0.14]], 0.009, 30, 6, false, 0.05), brass);
  const g = k.build();
  return finish(g, slot, { w: 1.3, d: 0.95, h: 1.75 }, {
    footprint: [w, d * 0.85], parts: { drawer: dr },
    anchors: { seat: { x: 0, y: 0.47, z: sz, yaw: PI } },
    fixtures: [{ position: new THREE.Vector3(0, th + mh * 0.6, mz + 0.25), color: 0xfff0d8, intensity: 1.0, distance: 2.6, mats: [bulbs], kind: 'point' }],
  });
}
function dtDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 1.3, 0.95, 1.75);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('cherry'), 0.85);
  const td = 0.5, tz = -d / 2 + td / 2, th = 0.76;
  k.add(rbox(w, 0.035, td, 0.006), wood, 0, th - 0.02, tz, 0, 0, -0.03);
  k.add(rbox(w - 0.1, 0.14, td - 0.06, 0.006), wood, 0, th - 0.11, tz - 0.01, 0, 0, -0.03);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(cyl(0.022, 0.018, sx > 0 && sz > 0 ? th - 0.3 : th - 0.18, 8), wood, sx * (w / 2 - 0.08), sx > 0 && sz > 0 ? (th - 0.3) / 2 : (th - 0.18) / 2, tz + sz * (td / 2 - 0.06));
  k.add(cyl(0.02, 0.02, 0.4, 8), wood, w / 2 - 0.2, 0.02, tz + 0.3, 0, 0.4, PI / 2); // snapped leg on the floor
  // cracked, clouded mirror
  const frame = MAT.dirty(MAT.metal('gold'), 0.9);
  const mx = 0, my = th + 0.45, mrx = 0.32, mry = 0.4;
  k.add(ellipseRing(mrx, mry, 0.025), frame, mx, my, tz - td / 2 + 0.07, 0.05, 0, 0.1);
  k.add(extrude(ellipseShape(mrx - 0.01, mry - 0.01), 0.01, 0), MAT.dirty(MAT.metal('chrome'), 0.95), mx, my, tz - td / 2 + 0.06, 0.05, 0, 0.1);
  const crack = MAT.paint(0x1d1a16);
  for (let i = 0; i < 5; i++) k.add(box(0.004, 0.3 + i * 0.04, 0.002), crack, mx + 0.04, my + 0.05, tz - td / 2 + 0.068, 0.05, 0, -0.9 + i * 0.45);
  // stool on its side with torn seat
  const sz = d / 2 - 0.25;
  k.add(cyl(0.2, 0.2, 0.1, 20), MAT.dirty(velvet(0x8a6a64), 0.8), 0.3, 0.2, sz, 0, 0, PI / 2 - 0.1);
  for (let i = 0; i < 3; i++) k.add(cyl(0.015, 0.012, 0.38, 8), frame, 0.1, 0.04 + i * 0.04, sz - 0.12 + i * 0.12, 0, 0, PI / 2 - 0.1);
  dustTop(k, w, td, th, 0, tz);
  debris(k, w, d, 8, 61);
  const g = k.build();
  return finish(g, slot, { w: 1.3, d: 0.95, h: 1.75 }, { footprint: [w, d * 0.85], anchors: { seat: { x: 0, y: 0.45, z: sz, yaw: PI } } });
}

// ---------------------------------------------------------------- lounge chair
const LOUNGE_V = [
  { id: 'sage', name: 'Sage', swatch: '#7d8b72' },
  { id: 'rust', name: 'Rust', swatch: '#9a4f32' },
  { id: 'ink', name: 'Ink blue', swatch: '#26354a' },
];
function lcWingback(ctx, slot, vid) {
  const { w, d, h } = dims(slot, 0.85, 0.9, 1.15);
  const v = pickVariant(LOUNGE_V, vid);
  const f = velvet(hex(v.swatch)), wood = WOOD('walnut', 'gloss');
  const k = new Kit();
  const W = Math.min(w, 0.85), D = Math.min(d, 0.9);
  // seat deck + plump cushion
  k.add(soft(W - 0.06, 0.2, D - 0.1, { r: 0.04 }), f, 0, 0.3, 0.02);
  k.add(soft(W - 0.26, 0.13, D - 0.24, { r: 0.05, puff: 0.12 }), f, 0, 0.46, 0.06);
  k.add(tube([[-W / 2 + 0.03, 0.2, D / 2 - 0.04], [W / 2 - 0.03, 0.2, D / 2 - 0.04]], 0.008, 8, 6), f);
  // tall button-tufted back with wings
  const bh = h - 0.38;
  const pts = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3 + (r % 2); c++) pts.push([(-0.18 + (c - (r % 2) * 0.5) * 0.18) * (W / 0.85), -bh / 2 + 0.2 + r * 0.2]);
  k.add(soft(W - 0.2, bh, 0.14, { r: 0.05, nx: 24, ny: 28, tufts: { pts, r: 0.045, depth: 0.022 }, warp: (p, q) => { p.y += (1 - q.x * q.x) * 0.04 * Math.max(0, q.y); } }), f, 0, 0.38 + bh / 2, -D / 2 + 0.12, -0.12);
  for (const [x, y] of pts) k.add(sphere(0.011, 8, 6), f, x, 0.38 + bh / 2 + y * Math.cos(0.12), -D / 2 + 0.12 + 0.05 - y * Math.sin(0.12) * 1.0, 0, 0, 0);
  for (const s of [-1, 1]) {
    // wings with rolled arms
    k.add(soft(0.1, bh * 0.75, D * 0.45, { r: 0.045, warp: (p, q) => { p.z += q.y * 0.06; } }), f, s * (W / 2 - 0.06), 0.65 + bh * 0.3, -D / 2 + 0.24, 0, s * 0.18);
    k.add(soft(0.12, 0.3, D - 0.14, { r: 0.05 }), f, s * (W / 2 - 0.06), 0.43, 0.0);
    k.add(cyl(0.065, 0.065, 0.13, 24), f, s * (W / 2 - 0.06), 0.56, D / 2 - 0.1, PI / 2);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(sz > 0 ? turnedLeg(0.2, 0.028) : cyl(0.022, 0.016, 0.2, 12), wood, sx * (W / 2 - 0.07), sz > 0 ? 0 : 0.1, sz * (D / 2 - 0.08), sz > 0 ? 0 : -0.15 * sz);
  pillow(k, linen(0xe8dfcf), 0.4, 0.3, 0.12, 0, 0.62, -D / 2 + 0.28, 1.25);
  const g = k.build();
  return finish(g, slot, { w: 0.85, d: 0.9, h: 1.15 }, { footprint: [W, D], anchors: { seat: { x: 0, y: 0.47, z: 0.08, yaw: 0 } } });
}
function lcShell(ctx, slot) {
  const { w, d, h } = dims(slot, 0.85, 0.9, 0.95);
  const k = new Kit();
  const ply = WOOD('walnut', 'gloss'), lea = MAT.leather(0x1f1a17), alu = MAT.metal('aluminium'), black = MAT.metal('blackSteel');
  const W = Math.min(w, 0.84), D = Math.min(d, 0.86);
  // moulded plywood seat shell (curved), backrest shell, headrest
  const shell = (sw, sd, curve) => soft(sw, 0.022, sd, { r: 0.01, nx: 24, ny: 1, nz: 20, warp: (p, q) => { p.y += curve * q.x * q.x + 0.02 * q.z; } });
  k.add(shell(W - 0.06, D * 0.55, 0.05), ply, 0, 0.36, 0.06, -0.12);
  k.add(soft(W - 0.12, 0.11, D * 0.5, { r: 0.045, puff: 0.15, tufts: { face: 'top', pts: [[-0.12, 0], [0.12, 0]], r: 0.04, depth: 0.02 } }), lea, 0, 0.43, 0.07, -0.12);
  k.add(shell(W - 0.1, 0.48, 0.05), ply, 0, 0.62, -D / 2 + 0.12, 1.35);
  k.add(soft(W - 0.16, 0.1, 0.44, { r: 0.04, puff: 0.12 }), lea, 0, 0.64, -D / 2 + 0.17, 1.35);
  k.add(shell(W - 0.2, 0.24, 0.04), ply, 0, 0.94 * Math.min(1, h / 0.95), -D / 2 + 0.03, 1.48);
  k.add(soft(W - 0.26, 0.08, 0.22, { r: 0.035, puff: 0.14 }), lea, 0, 0.94 * Math.min(1, h / 0.95), -D / 2 + 0.075, 1.48);
  // armrests: aluminium spines with leather pads
  for (const s of [-1, 1]) {
    k.add(tube([[s * (W / 2 - 0.04), 0.4, -D / 2 + 0.15], [s * (W / 2 - 0.03), 0.6, -D / 2 + 0.25], [s * (W / 2 - 0.03), 0.6, D / 2 - 0.22]], 0.012, 20, 8), alu);
    k.add(soft(0.07, 0.05, 0.36, { r: 0.022, puff: 0.1 }), lea, s * (W / 2 - 0.03), 0.63, 0.02);
  }
  // swivel column + five-star base
  k.add(cyl(0.035, 0.04, 0.22, 20), black, 0, 0.21, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    k.add(rbox(0.34, 0.03, 0.06, 0.012), alu, Math.cos(a) * 0.16, 0.05, Math.sin(a) * 0.16, 0, -a, 0);
    k.add(cyl(0.02, 0.024, 0.02, 12), black, Math.cos(a) * 0.32, 0.01, Math.sin(a) * 0.32);
  }
  const g = k.build();
  return finish(g, slot, { w: 0.85, d: 0.9, h: 0.95 }, { footprint: [W, D], anchors: { seat: { x: 0, y: 0.45, z: 0.06, yaw: 0 } } });
}
function lcBarrel(ctx, slot, vid) {
  const { w, d, h } = dims(slot, 0.85, 0.85, 0.78);
  const V = [{ id: 'ivory', name: 'Ivory boucle', swatch: '#efe9dd' }, { id: 'oat', name: 'Oatmeal boucle', swatch: '#cdbfa8' }, { id: 'moss', name: 'Moss boucle', swatch: '#6d7155' }];
  const v = pickVariant(V, vid);
  const f = boucle(hex(v.swatch));
  const k = new Kit();
  const R = Math.min(w, d) / 2 - 0.02;
  // curved barrel back that wraps into the arms (torus arc), round seat cushion
  const ring = new THREE.TorusGeometry(R - 0.11, 0.11, 18, 64, PI * 1.25);
  ring.rotateX(PI / 2);
  ring.rotateY(PI * 1.125); // opening centred on the front (+z)
  const sc = (h - 0.3) / 0.22;
  k.add(metreUV(ring), f, 0, 0.3 + (h - 0.3) / 2, 0, 0, 0, 0, [1, sc, 1]);
  k.add(cyl(R - 0.04, R - 0.06, 0.26, 48), f, 0, 0.17, 0);
  k.add(soft(2 * (R - 0.07), 0.14, 2 * (R - 0.07), { r: 0.06, puff: 0.12, warp: (p, q) => { const rr = Math.hypot(q.x, q.z); if (rr > 0.0001) { const m = Math.max(Math.abs(q.x), Math.abs(q.z)) / rr; p.x *= m; p.z *= m; } } }), f, 0, 0.36, 0.02);
  k.add(cyl(R - 0.1, R - 0.08, 0.04, 48), WOOD('oak', 'matte'), 0, 0.02, 0);
  pillow(k, linen(0x9a8466), 0.42, 0.3, 0.12, 0, 0.56, -R + 0.25, 1.2);
  const g = k.build();
  return finish(g, slot, { w: 0.85, d: 0.85, h: 0.78 }, { footprint: [2 * R, 2 * R], anchors: { seat: { x: 0, y: 0.44, z: 0.06, yaw: 0 } } });
}
function lcDamaged(ctx, slot) {
  const { w, d } = dims(slot, 0.85, 0.9, 1.1);
  const k = new Kit();
  const f = MAT.dirty(velvet(0x6a5a48), 0.85), wood = MAT.dirty(WOOD('oak'), 0.85);
  const W = Math.min(w, 0.85), D = Math.min(d, 0.9);
  k.add(soft(W - 0.06, 0.2, D - 0.1, { r: 0.04, warp: (p, q) => { p.y -= 0.04 * (1 - q.x * q.x) * (1 - q.z * q.z); } }), f, 0, 0.27, 0.02, 0, 0, 0.06);
  k.add(soft(W - 0.2, 0.75, 0.14, { r: 0.05, warp: (p, q) => { if (q.x > 0.2 && q.y > 0.1) p.z -= 0.05; } }), f, 0, 0.75, -D / 2 + 0.16, -0.12, 0, 0.06);
  k.add(soft(0.12, 0.3, D - 0.14, { r: 0.05 }), f, -W / 2 + 0.06, 0.42, 0, 0, 0, 0.06);
  const stuffing = MAT.dirty(boucle(0xd8cfba), 0.5);
  const R = rand(5);
  for (let i = 0; i < 7; i++) k.add(sphere(0.03 + R() * 0.03, 8, 6), stuffing, 0.12 + R() * 0.15, 0.85 + R() * 0.2, -D / 2 + 0.17, 0, 0, 0, [1, 0.7, 0.8]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (!(sx > 0 && sz > 0)) k.add(cyl(0.022, 0.016, 0.18, 8), wood, sx * (W / 2 - 0.07), 0.09, sz * (D / 2 - 0.08));
  k.add(cyl(0.022, 0.016, 0.18, 8), wood, W / 2 - 0.12, 0.022, D / 2 - 0.1, 0, 0.6, PI / 2);
  k.add(rbox(0.1, 0.18, D * 0.7, 0.03), MAT.dirty(WOOD('oak'), 0.7), W / 2 - 0.1, 0.2, 0.0, 0, 0, 0.5);
  debris(k, W, D, 6, 71);
  const g = k.build();
  return finish(g, slot, { w: 0.85, d: 0.9, h: 1.1 }, { footprint: [W, D], anchors: { seat: { x: 0, y: 0.4, z: 0.05, yaw: 0 } } });
}

// ---------------------------------------------------------------- bedroom sofa / chaise
function sofaCamelback(ctx, slot) {
  const { w, d, h } = dims(slot, 1.7, 0.85, 0.92);
  const k = new Kit();
  const f = velvet(0x2e4a5a), wood = WOOD('walnut', 'gloss'), gilt = MAT.metal('brass');
  // camelback loveseat: serpentine tufted back, scroll arms, carved apron, bun feet
  const bw = w - 0.24, bh = h - 0.56;
  const pts = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 6 - r; c++) pts.push([-bw / 2 + 0.16 + (c + r * 0.5) * (bw - 0.32) / 5, -bh / 2 + 0.16 + r * 0.18]);
  k.add(soft(bw, bh, 0.14, { r: 0.05, nx: 40, ny: 20, tufts: { pts, r: 0.04, depth: 0.02 }, warp: (p, q) => { p.y += Math.max(0, q.y) * 0.12 * Math.cos(q.x * PI * 0.5) ** 2 * (1 - Math.abs(q.x) * 0.3); } }), f, 0, 0.4 + bh / 2, -d / 2 + 0.1, -0.1);
  k.add(soft(w - 0.08, 0.18, d - 0.1, { r: 0.04 }), f, 0, 0.28, 0.02);
  k.add(soft(bw - 0.04, 0.14, d - 0.26, { r: 0.05, puff: 0.1 }), f, 0, 0.43, 0.06);
  for (const s of [-1, 1]) {
    k.add(soft(0.13, 0.36, d - 0.14, { r: 0.05 }), f, s * (w / 2 - 0.08), 0.42, 0);
    k.add(cyl(0.085, 0.085, d - 0.1, 28), f, s * (w / 2 - 0.1), 0.6, 0.0, PI / 2, 0, 0, 1);
    k.add(cyl(0.07, 0.07, 0.012, 24), wood, s * (w / 2 - 0.1), 0.6, d / 2 - 0.045, PI / 2);
  }
  // carved apron rail
  k.add(rbox(w - 0.1, 0.06, 0.03, 0.01), wood, 0, 0.18, d / 2 - 0.03);
  k.add(extrude([[-0.12, 0], [0, -0.05], [0.12, 0], [0, 0.01]], 0.02, 0.004), wood, 0, 0.16, d / 2 - 0.015);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.add(lathe([[0, 0], [0.035, 0], [0.05, 0.04], [0.035, 0.09], [0.04, 0.15], [0, 0.15]], 20), wood, sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.08));
    k.add(cyl(0.03, 0.03, 0.012, 16), gilt, sx * (w / 2 - 0.08), 0.006, sz * (d / 2 - 0.08));
  }
  pillow(k, velvet(0xc9a65f), 0.42, 0.42, 0.14, -bw / 2 + 0.3, 0.64, -d / 2 + 0.28, 1.15, 0.2, 0.1);
  pillow(k, linen(0xeae3d3), 0.42, 0.42, 0.14, bw / 2 - 0.3, 0.64, -d / 2 + 0.28, 1.15, -0.2, -0.1);
  const g = k.build();
  return finish(g, slot, { w: 1.7, d: 0.85, h: 0.92 }, { footprint: [w, d], anchors: { seat: { x: -w / 4 + 0.1, y: 0.46, z: 0.08, yaw: 0 } } });
}
function sofaModern(ctx, slot, vid) {
  const { w, d, h } = dims(slot, 1.7, 0.85, 0.8);
  const V = [{ id: 'stone', name: 'Stone linen', swatch: '#bdb3a3' }, { id: 'graphite', name: 'Graphite', swatch: '#4a4b4e' }, { id: 'blush', name: 'Blush', swatch: '#c9a59a' }];
  const v = pickVariant(V, vid);
  const f = linen(hex(v.swatch)), brass = MAT.metal('brass');
  const k = new Kit();
  // low-arm loveseat: box base, two seat + back cushions with piping, slim brass legs
  k.add(rbox(w, 0.22, d, 0.03), f, 0, 0.27, 0);
  k.add(rbox(w, 0.38, 0.16, 0.04), f, 0, 0.55, -d / 2 + 0.08);
  for (const s of [-1, 1]) k.add(rbox(0.14, 0.24, d, 0.04), f, s * (w / 2 - 0.07), 0.5, 0);
  const cw = (w - 0.28) / 2;
  for (const s of [-1, 1]) {
    const x = s * cw / 2;
    k.add(soft(cw - 0.01, 0.14, d - 0.2, { r: 0.04, puff: 0.06 }), f, x, 0.45, 0.04);
    k.add(tube([[x - cw / 2 + 0.03, 0.455, d / 2 - 0.06], [x + cw / 2 - 0.03, 0.455, d / 2 - 0.06]], 0.006, 8, 6), MAT.fabric(0x3a3a3a, { weave: 'cotton' }));
    k.add(soft(cw - 0.02, 0.42, 0.17, { r: 0.06, puff: 0.05 }), f, x, 0.68, -d / 2 + 0.22, -0.15);
  }
  pillow(k, velvet(0x6b4a34), 0.4, 0.4, 0.13, -cw / 2 - 0.05, 0.66, -d / 2 + 0.34, 1.1, 0.3, 0.12);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.add(cyl(0.014, 0.01, 0.16, 12), brass, sx * (w / 2 - 0.06), 0.08, sz * (d / 2 - 0.06), sz * 0.12, 0, -sx * 0.12);
  }
  const g = k.build();
  return finish(g, slot, { w: 1.7, d: 0.85, h: 0.8 }, { footprint: [w, d], anchors: { seat: { x: -cw / 2, y: 0.47, z: 0.08, yaw: 0 } } });
}
function sofaChaise(ctx, slot) {
  const { w, d, h } = dims(slot, 1.7, 0.8, 0.8);
  const k = new Kit();
  const f = boucle(0xe8e1d4), wal = WOOD('walnut', 'satin');
  // sculpted chaise longue: one rising curved end, low wraparound back, walnut plinth
  k.add(soft(w - 0.04, 0.3, d - 0.08, { r: 0.1, nx: 40, ny: 10, nz: 16, warp: (p, q) => {
    const t = Math.max(0, (q.x - 0.3) / 0.7);
    if (p.y > 0) p.y += t * t * 0.32;
    p.y += t * t * 0.08;
  } }), f, 0, 0.27, 0.02);
  k.add(soft(w * 0.55, 0.32, 0.14, { r: 0.065, nx: 30, warp: (p, q) => { p.y *= 1 - 0.5 * Math.max(0, -q.x); } }), f, w * 0.15, 0.55, -d / 2 + 0.09, -0.08);
  k.add(rbox(w - 0.2, 0.1, d - 0.24, 0.02), wal, 0, 0.06, 0.02);
  k.add(rbox(w - 0.22, 0.012, d - 0.26, 0.004), MAT.metal('bronze'), 0, 0.005, 0.02);
  pillow(k, linen(0x8f7b63), 0.45, 0.3, 0.12, w / 2 - 0.28, 0.72, -0.05, 0.7, 0, 0.5);
  k.add(drape(0.4, 0.5, 0.3, { thick: 0.018, folds: 0.03, seed: 4, sides: { l: false, r: false, f: true } }), MAT.fabric(0x5d5348, { weave: 'wool' }), -w / 2 + 0.4, 0.43, 0.05);
  const g = k.build();
  return finish(g, slot, { w: 1.7, d: 0.8, h: 0.8 }, { footprint: [w, d], anchors: { seat: { x: -w / 4, y: 0.44, z: 0.05, yaw: 0 }, lie: { x: 0, y: 0.45, z: 0.02, yaw: -PI / 2 } } });
}
function sofaDamaged(ctx, slot) {
  const { w, d } = dims(slot, 1.7, 0.85, 0.85);
  const k = new Kit();
  const f = MAT.dirty(velvet(0x5e5a3e), 0.85), wood = MAT.dirty(WOOD('oak'), 0.8);
  k.add(soft(w - 0.08, 0.2, d - 0.1, { r: 0.04 }), f, 0, 0.25, 0.02, 0, 0, 0.04);
  k.add(soft(w - 0.3, 0.12, d - 0.26, { r: 0.05, warp: (p, q) => { if (q.x < -0.2 && p.y > 0) p.y -= 0.04; } }), f, 0.05, 0.4, 0.06, 0, 0, 0.04);
  k.add(soft(w - 0.24, 0.42, 0.14, { r: 0.05, warp: (p, q) => { if (q.x > 0.3 && q.y > 0) p.y -= 0.12 * q.y; } }), f, 0, 0.6, -d / 2 + 0.1, -0.15, 0, 0.04);
  k.add(soft(0.13, 0.34, d - 0.14, { r: 0.05 }), f, -w / 2 + 0.08, 0.4, 0, 0, 0, 0.04);
  k.add(soft(0.13, 0.34, d - 0.24, { r: 0.05 }), f, w / 2 - 0.4, 0.53, 0.08, 0, 0.5, PI / 2);
  const stuffing = MAT.dirty(boucle(0xd8cfba), 0.5);
  const R = rand(8);
  for (let i = 0; i < 8; i++) k.add(sphere(0.03 + R() * 0.03, 8, 6), stuffing, -0.3 + R() * 0.3, 0.47, 0.05 + R() * 0.2, 0, 0, 0, [1, 0.6, 1]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(cyl(0.025, 0.02, 0.14, 8), wood, sx * (w / 2 - 0.08), 0.07, sz * (d / 2 - 0.08));
  dustTop(k, w - 0.2, d - 0.2, 0.47, 0, 0.05);
  const g = k.build();
  return finish(g, slot, { w: 1.7, d: 0.85, h: 0.85 }, { footprint: [w, d], anchors: { seat: { x: 0, y: 0.45, z: 0.05, yaw: 0 } } });
}

// ---------------------------------------------------------------- bed-end bench
function benchClassic(ctx, slot) {
  const { w, d, h } = dims(slot, 1.5, 0.45, 0.48);
  const k = new Kit();
  const f = velvet(0xb79b7a), wood = WOOD('walnut', 'gloss');
  const pts = [];
  for (let c = 0; c < 6; c++) pts.push([-w / 2 + 0.17 + c * (w - 0.34) / 5, 0]);
  for (let c = 0; c < 5; c++) pts.push([-w / 2 + 0.17 + (c + 0.5) * (w - 0.34) / 5, d * 0.25], [-w / 2 + 0.17 + (c + 0.5) * (w - 0.34) / 5, -d * 0.25]);
  k.add(soft(w, 0.14, d, { r: 0.05, puff: 0.08, nx: 40, nz: 14, tufts: { face: 'top', pts, r: 0.035, depth: 0.02 } }), f, 0, h - 0.07, 0);
  k.add(rbox(w - 0.04, 0.07, d - 0.04, 0.012), wood, 0, h - 0.17, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(turnedLeg(h - 0.2, 0.03), wood, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06));
  k.add(cyl(0.012, 0.012, w - 0.14, 12), wood, 0, 0.1, 0, 0, 0, PI / 2);
  for (const s of [-1, 1]) k.add(cyl(0.012, 0.012, d - 0.12, 12), wood, s * (w / 2 - 0.06), 0.1, 0, PI / 2);
  const g = k.build();
  return finish(g, slot, { w: 1.5, d: 0.45, h: 0.48 }, { footprint: [w, d], anchors: { seat: { x: 0, y: h, z: 0.02, yaw: 0 } } });
}
function benchModern(ctx, slot) {
  const { w, d, h } = dims(slot, 1.5, 0.45, 0.46);
  const k = new Kit();
  const lea = MAT.leather(0x6e4b33), steel = MAT.metal('blackSteel');
  // channel-quilted leather pad on a black steel sled frame
  const n = Math.round(w / 0.14);
  const cw = w / n;
  for (let i = 0; i < n; i++) k.add(soft(cw - 0.004, 0.1, d, { r: 0.04, puff: 0.08 }), lea, -w / 2 + cw * (i + 0.5), h - 0.05, 0);
  k.add(rbox(w - 0.02, 0.02, d - 0.02, 0.006), steel, 0, h - 0.11, 0);
  for (const s of [-1, 1]) k.add(tube([[s * (w / 2 - 0.05), h - 0.12, -d / 2 + 0.03], [s * (w / 2 - 0.05), 0.012, -d / 2 + 0.03], [s * (w / 2 - 0.05), 0.012, d / 2 - 0.03], [s * (w / 2 - 0.05), h - 0.12, d / 2 - 0.03]], 0.012, 40, 8, false, 0.02), steel);
  const g = k.build();
  return finish(g, slot, { w: 1.5, d: 0.45, h: 0.46 }, { footprint: [w, d], anchors: { seat: { x: 0, y: h, z: 0.02, yaw: 0 } } });
}
function benchCane(ctx, slot) {
  const { w, d, h } = dims(slot, 1.5, 0.45, 0.47);
  const k = new Kit();
  const oak = WOOD('oak', 'matte');
  // solid oak frame, woven cane lower shelf, loose linen squab with a tie-back
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.05, h - 0.06, 0.05, 0.012), oak, sx * (w / 2 - 0.03), (h - 0.06) / 2, sz * (d / 2 - 0.03));
  for (const sz of [-1, 1]) {
    k.add(rbox(w - 0.02, 0.05, 0.035, 0.01), oak, 0, h - 0.085, sz * (d / 2 - 0.03));
    k.add(rbox(w - 0.02, 0.035, 0.035, 0.01), oak, 0, 0.14, sz * (d / 2 - 0.03));
  }
  for (const sx of [-1, 1]) k.add(rbox(0.035, 0.035, d - 0.02, 0.01), oak, sx * (w / 2 - 0.03), 0.14, 0);
  k.add(rbox(w - 0.02, 0.02, d - 0.02, 0.006), oak, 0, h - 0.07, 0);
  // cane weave: crossing thin strands
  const cane = MAT.wood('ash', { finish: 'matte' });
  const strand = cyl(0.003, 0.003, 1, 4);
  for (let x = -w / 2 + 0.07; x < w / 2 - 0.06; x += 0.025) k.add(strand, cane, x, 0.145, 0, PI / 2, 0, 0, [1, d - 0.08, 1]);
  for (let z = -d / 2 + 0.06; z < d / 2 - 0.05; z += 0.025) k.add(strand, cane, 0, 0.148, z, 0, 0, PI / 2, [1, w - 0.1, 1]);
  k.add(soft(w - 0.04, 0.07, d - 0.03, { r: 0.03, puff: 0.06 }), linen(0xd6cab4), 0, h - 0.025, 0);
  foldedStack(k, w / 2 - 0.3, 0.16, 0, 2, 4, 0.35, 0.3);
  const g = k.build();
  return finish(g, slot, { w: 1.5, d: 0.45, h: 0.47 }, { footprint: [w, d], anchors: { seat: { x: 0, y: h, z: 0.02, yaw: 0 } } });
}
function benchDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 1.5, 0.45, 0.48);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('oak'), 0.85);
  k.add(rbox(w * 0.6, 0.05, d, 0.008), wood, -w * 0.2, h - 0.05, 0, 0, 0, 0.03);
  k.add(rbox(w * 0.38, 0.05, d - 0.04, 0.008), wood, w * 0.3, h * 0.6, 0.0, 0.05, 0.05, -0.45);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (!(sx > 0 && sz < 0)) k.add(box(0.045, h - 0.08, 0.045), wood, sx * (w / 2 - 0.05), (h - 0.08) / 2, sz * (d / 2 - 0.05));
  k.add(drape(w * 0.5, d - 0.16, 0.1, { thick: 0.03, folds: 0.04, seed: 9 }), MAT.dirty(linen(0x9b8b72), 0.7), -w * 0.2, h - 0.01, -0.04);
  debris(k, w, d, 8, 81);
  const g = k.build();
  return finish(g, slot, { w: 1.5, d: 0.45, h: 0.48 }, { footprint: [w, d] });
}

// ---------------------------------------------------------------- dresser
function dresserClassic(ctx, slot) {
  const { w, d, h: hs } = dims(slot, 1.6, 0.52, 1.3);
  const h = Math.min(hs, 0.88), ds = clamp((hs - h) / 0.7, 0.4, 1); // body height / decor scale
  const k = new Kit();
  const wood = WOOD('walnut', 'gloss'), brass = MAT.metal('brass');
  const foot = 0.1;
  k.add(rbox(w - 0.04, h - foot - 0.03, d - 0.04, 0.01), wood, 0, foot + (h - foot - 0.03) / 2, -0.01);
  k.add(extrude(roundRect(w, d, 0.03), 0.03, 0.008), MAT.marble('carrara'), 0, h - 0.015, 0, -PI / 2);
  k.add(rbox(w, 0.04, d, 0.012), wood, 0, foot + 0.02, 0);
  for (const s of [-1, 1]) {
    k.add(extrude([[0, 0], [0.12, 0], [0.12, 0.02], [0.06, 0.03], [0.02, 0.1], [0, 0.1]], 0.04, 0.004), wood, s * (w / 2), 0, d / 2 - 0.02, 0, s > 0 ? PI : 0);
    k.add(rbox(0.1, 0.1, 0.1, 0.01), wood, s * (w / 2 - 0.05), 0.05, -d / 2 + 0.05);
  }
  const rows = 3, cols = 2, fh = (h - foot - 0.1) / rows, fw = (w - 0.08) / cols;
  let first = null;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = drawer(k, fw - 0.012, fh - 0.012, d - 0.1, wood, WOOD('oak'), -w / 2 + 0.04 + fw * (c + 0.5), foot + 0.06 + fh * (r + 0.5), d / 2 - 0.022, (dk) => {
      panelDoor(dk, fw - 0.05, fh - 0.05, 0.004, wood, 0, 0, 0.002, 0, 0.025);
      // bail pull: plate + drop handle
      dk.add(rbox(0.12, 0.035, 0.004, 0.002), brass, 0, 0.01, 0.006);
      dk.add(torus(0.05, 0.005, 6, 24, PI), brass, 0, 0.005, 0.014, PI, 0, 0);
    });
    if (r === rows - 1 && c === 0) first = p;
  }
  vaseStems(k, w / 2 - 0.3, h, 0, ds, MAT.porcelain(0xf3efe7), 12);
  bookStack(k, -w / 2 + 0.3, h, 0.02, 3, 15, 0.15);
  const g = k.build();
  return finish(g, slot, { w: 1.6, d: 0.52, h: h + 0.7 * ds }, { footprint: [w, d], parts: { drawer: first } });
}
function dresserCredenza(ctx, slot) {
  const { w, d, h: hs } = dims(slot, 1.6, 0.5, 1.3);
  const h = Math.min(hs, 0.8);
  const k = new Kit();
  const lac = MAT.paint(0x3c4a45, { gloss: 0.7 }), brass = MAT.metal('brass');
  // fluted lacquer three-door credenza on a brass frame
  const legH = 0.16, bodyH = h - legH;
  k.add(rbox(w, bodyH, d, 0.012), lac, 0, legH + bodyH / 2, 0);
  k.add(rbox(w + 0.01, 0.02, d + 0.01, 0.006), brass, 0, legH + 0.01, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.025, legH, 0.025, 0.004), brass, sx * (w / 2 - 0.04), legH / 2, sz * (d / 2 - 0.04));
  const nd = 3, dw = (w - 0.04) / nd;
  const fl = cyl(0.011, 0.011, bodyH - 0.06, 10);
  const doors = [];
  for (let i = 0; i < nd; i++) {
    const hx = -w / 2 + 0.02 + dw * i;
    const pv = k.pivot(hx, legH + bodyH / 2, d / 2 - 0.02);
    const dk = new Kit();
    const n = Math.floor((dw - 0.02) / 0.024);
    for (let j = 0; j < n; j++) dk.add(fl, lac, 0.01 + 0.012 + j * 0.024, 0, 0.006);
    dk.add(rbox(0.012, 0.2, 0.03, 0.005), brass, dw - 0.05, 0.12, 0.025);
    pv.add(dk.build());
    pv.userData.openAngle = -1.7;
    doors.push(pv);
  }
  k.add(rbox(0.5, 0.012, 0.25, 0.004), MAT.marble('nero'), w / 2 - 0.38, h + 0.006, 0);
  k.add(sphere(0.09, 24, 16), MAT.ceramic(0xd8c9b2), w / 2 - 0.38, h + 0.1, 0, 0, 0, 0, [1, 1.1, 1]);
  bookStack(k, -w / 2 + 0.3, h, 0, 2, 33, -0.2);
  const g = k.build();
  return finish(g, slot, { w: 1.6, d: 0.5, h: h + 0.2 }, { footprint: [w, d], parts: { doors, door: doors[0] } });
}
function dresserOak(ctx, slot) {
  const { w, d, h: hs } = dims(slot, 1.6, 0.5, 1.3);
  const h = Math.min(hs, 0.86), ds = clamp((hs - h) / 0.7, 0.4, 0.9);
  const k = new Kit();
  const oak = WOOD('whiteOak', 'matte'), lea = MAT.leather(0x7b4a2a), trav = MAT.marble('travertine');
  // soft-cornered white-oak chest, travertine top, leather tab pulls, recessed plinth
  k.add(rbox(w, h - 0.08, d, 0.04, 3), oak, 0, 0.08 + (h - 0.08) / 2 - 0.02, 0);
  k.add(rbox(w + 0.01, 0.035, d + 0.01, 0.015), trav, 0, h - 0.0175, 0);
  k.add(rbox(w - 0.12, 0.08, d - 0.1, 0.01), WOOD('smokedOak', 'matte'), 0, 0.04, 0);
  const rows = 4, fh = (h - 0.16) / rows;
  let first = null;
  for (let r = 0; r < rows; r++) {
    const p = drawer(k, w - 0.06, fh - 0.01, d - 0.1, oak, oak, 0, 0.1 + fh * (r + 0.5), d / 2 + 0.002, (dk) => {
      for (const s of [-1, 1]) {
        dk.add(rbox(0.05, 0.06, 0.006, 0.003), lea, s * (w / 4), 0.01, 0.004);
        dk.add(cyl(0.004, 0.004, 0.004, 8), MAT.metal('brass'), s * (w / 4), 0.03, 0.009, PI / 2);
      }
    });
    if (r === rows - 1) first = p;
  }
  vaseStems(k, -w / 2 + 0.25, h, 0, ds, MAT.ceramic(0x8a7a66), 14);
  k.add(lathe([[0, 0], [0.12, 0], [0.13, 0.02], [0.12, 0.022], [0, 0.01]], 32), MAT.marble('nero'), w / 2 - 0.3, h, 0);
  const g = k.build();
  return finish(g, slot, { w: 1.6, d: 0.5, h: h + 0.7 * ds }, { footprint: [w, d], parts: { drawer: first } });
}
function dresserDamaged(ctx, slot) {
  const { w, d, h: hs } = dims(slot, 1.6, 0.52, 1.3);
  const h = Math.min(hs, 0.86);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('walnut'), 0.85);
  k.add(rbox(w - 0.04, h - 0.1, d - 0.04, 0.01), wood, 0, 0.08 + (h - 0.1) / 2, 0, 0, 0, 0.015);
  k.add(rbox(w, 0.03, d, 0.006), wood, 0, h - 0.005, 0, 0, 0, 0.015);
  const fh = (h - 0.16) / 3;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
    if (r === 1 && c === 1) continue; // missing drawer
    const out = r === 0 && c === 0 ? 0.06 : 0;
    k.add(rbox(w / 2 - 0.05, fh - 0.015, 0.02, 0.004), wood, -w / 4 + c * w / 2, 0.12 + fh * (r + 0.5), d / 2 - 0.01 + out, 0, 0, (r - 1) * 0.01);
  }
  k.add(rbox(w / 2 - 0.05, 0.16, 0.02, 0.004), wood, w * 0.22, 0.1, d / 2 - 0.02, -0.25, 0.04, 0.05); // fallen drawer front
  dustTop(k, w, d, h + 0.01, 0);
  dustFront(k, w - 0.05, h - 0.15, 0, h / 2, d / 2 + 0.01);
  debris(k, w, d, 8, 91);
  const g = k.build();
  return finish(g, slot, { w: 1.6, d: 0.52, h: 0.86 }, { footprint: [w, d] });
}

export default {
  bed: {
    label: 'Bed',
    damaged: bedDamaged,
    options: [
      { id: 'bed-royal', name: 'Royal Crown Bed', style: 'Classic', theme: 'classic', material: 'Diamond-tufted velvet, carved walnut, gold leaf', color: 'Royal navy', colorHex: '#24324f',
        description: 'A crowned, diamond-tufted velvet headboard framed in hand-carved walnut with gilded finials.', variants: BED_ROYAL, build: bedRoyal },
      { id: 'bed-modern', name: 'Floating Channel Bed', style: 'Modern', theme: 'modern', material: 'Channel-tufted leather, walnut, bronze', color: 'Taupe', colorHex: '#8b7867',
        description: 'A wide channel-quilted headboard over a floating platform with a warm LED halo.', variants: BED_MODERN, build: bedModern },
      { id: 'bed-minimal', name: 'Kyoto Platform Bed', style: 'Minimalist', theme: 'minimal', material: 'Solid oak slats, washed linen', color: 'Natural oak', colorHex: '#c49b68',
        description: 'A low Japanese-inspired oak platform with a slatted headboard and relaxed washed-linen bedding.', variants: BED_MIN, build: bedMinimal },
    ],
  },
  nightstand: {
    label: 'Nightstand',
    damaged: nsDamaged,
    options: [
      { id: 'nightstand-classic', name: 'Louis Bedside Chest', style: 'Classic', theme: 'classic', material: 'Walnut, Emperador marble, brass', color: 'Walnut', colorHex: '#6b4a32',
        description: 'Two raised-panel drawers on cabriole legs under an Emperador marble top.', build: nsClassic },
      { id: 'nightstand-modern', name: 'Fluted Niche Table', style: 'Modern', theme: 'modern', material: 'Lacquer, fluted oak, brass', color: 'Espresso', colorHex: '#2a2826',
        description: 'Gloss lacquer box with a lit open niche and a fluted oak drawer on a brass plinth.', build: nsModern },
      { id: 'nightstand-drum', name: 'Travertine Drum', style: 'Contemporary', theme: 'contemporary', material: 'Fluted travertine, bronze glass', color: 'Travertine', colorHex: '#d9c7a6',
        description: 'A sculptural fluted travertine drum crowned with bronze-tinted glass and a brass ring.', build: nsRound },
    ],
  },
  wardrobe: {
    label: 'Wardrobe',
    damaged: wardrobeDamaged,
    options: [
      { id: 'wardrobe-classic', name: 'Heritage Armoire', style: 'Classic', theme: 'classic', material: 'Cherry wood, brass', color: 'Cherry', colorHex: '#8f4a2c',
        description: 'A four-door cherry armoire with raised panels, crown moulding and brass pulls.', build: wardrobeClassic },
      { id: 'wardrobe-sliding', name: 'Bronze Glass Slider', style: 'Modern', theme: 'modern', material: 'Bronze glass, black aluminium, walnut', color: 'Bronze', colorHex: '#5b4a3a',
        description: 'Sliding bronze-glass panels reveal a lit walnut interior with drawers and shelves.', build: wardrobeSliding },
      { id: 'wardrobe-boutique', name: 'Boutique Dressing Wall', style: 'Luxury', theme: 'contemporary', material: 'Walnut, glass, leather, bronze', color: 'Walnut', colorHex: '#6b4a32',
        description: 'An open walk-in style display with glass shelves, a watch drawer and LED-lit bays.', build: wardrobeBoutique },
    ],
  },
  dressingTable: {
    label: 'Dressing table',
    damaged: dtDamaged,
    options: [
      { id: 'dressing-classic', name: 'Versailles Vanity', style: 'Classic', theme: 'classic', material: 'Ivory lacquer, gilt, velvet', color: 'Ivory', colorHex: '#efe7d8',
        description: 'An ivory Louis vanity with an oval gilt mirror and tufted round stool.', build: dtClassic },
      { id: 'dressing-modern', name: 'Halo Console', style: 'Modern', theme: 'modern', material: 'Fluted walnut, brass, velvet', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A floating fluted walnut console with a backlit round mirror and velvet drum stool.', build: dtModern },
      { id: 'dressing-glam', name: 'Calacatta Hollywood Vanity', style: 'Luxury', theme: 'contemporary', material: 'Calacatta marble, lacquer, bronze', color: 'Calacatta', colorHex: '#f6f3ec',
        description: 'Calacatta top on fluted pedestals with an arched bronze mirror ringed by bulbs.', build: dtGlam },
    ],
  },
  loungeChair: {
    label: 'Lounge chair',
    damaged: lcDamaged,
    options: [
      { id: 'lounge-wingback', name: 'Button Wingback', style: 'Classic', theme: 'classic', material: 'Velvet, walnut', color: 'Sage', colorHex: '#7d8b72',
        description: 'A tall button-tufted wingback with rolled arms, made for long reads.', variants: LOUNGE_V, build: lcWingback },
      { id: 'lounge-shell', name: 'Moulded Shell Lounger', style: 'Modern', theme: 'modern', material: 'Walnut plywood, black leather, aluminium', color: 'Black / walnut', colorHex: '#1f1a17',
        description: 'Moulded walnut shells with plump leather cushions on a swivel aluminium base.', build: lcShell },
      { id: 'lounge-barrel', name: 'Teddy Barrel Chair', style: 'Contemporary', theme: 'contemporary', material: 'Boucle, oak', color: 'Ivory', colorHex: '#efe9dd',
        description: 'A soft wraparound boucle barrel chair on a low oak plinth.', variants: [{ id: 'ivory', name: 'Ivory boucle', swatch: '#efe9dd' }, { id: 'oat', name: 'Oatmeal boucle', swatch: '#cdbfa8' }, { id: 'moss', name: 'Moss boucle', swatch: '#6d7155' }], build: lcBarrel },
    ],
  },
  bedroomSofa: {
    label: 'Bedroom sofa',
    damaged: sofaDamaged,
    options: [
      { id: 'bsofa-camel', name: 'Camelback Loveseat', style: 'Classic', theme: 'classic', material: 'Velvet, carved walnut', color: 'Teal', colorHex: '#2e4a5a',
        description: 'A serpentine camelback loveseat with scroll arms and a carved apron.', build: sofaCamelback },
      { id: 'bsofa-modern', name: 'Tailored Loveseat', style: 'Modern', theme: 'modern', material: 'Linen, brass', color: 'Stone', colorHex: '#bdb3a3',
        description: 'Crisp box cushions with contrast piping on slim splayed brass legs.', variants: [{ id: 'stone', name: 'Stone linen', swatch: '#bdb3a3' }, { id: 'graphite', name: 'Graphite', swatch: '#4a4b4e' }, { id: 'blush', name: 'Blush', swatch: '#c9a59a' }], build: sofaModern },
      { id: 'bsofa-chaise', name: 'Sculpted Chaise', style: 'Contemporary', theme: 'contemporary', material: 'Boucle, walnut, bronze', color: 'Cream', colorHex: '#e8e1d4',
        description: 'A sculpted boucle chaise longue that rises into a soft curved backrest.', build: sofaChaise },
    ],
  },
  bench: {
    label: 'Bed-end bench',
    damaged: benchDamaged,
    options: [
      { id: 'bench-classic', name: 'Tufted Ottoman Bench', style: 'Classic', theme: 'classic', material: 'Velvet, turned walnut', color: 'Camel', colorHex: '#b79b7a',
        description: 'A deep-buttoned velvet bench on turned walnut legs with stretchers.', build: benchClassic },
      { id: 'bench-modern', name: 'Channel Leather Bench', style: 'Modern', theme: 'modern', material: 'Saddle leather, black steel', color: 'Cognac', colorHex: '#6e4b33',
        description: 'Channel-quilted cognac leather on a slim black steel sled frame.', build: benchModern },
      { id: 'bench-cane', name: 'Oak & Cane Bench', style: 'Contemporary', theme: 'warm', material: 'Solid oak, woven cane, linen', color: 'Oak', colorHex: '#b48a5a',
        description: 'Solid oak with a hand-woven cane shelf and a loose linen squab.', build: benchCane },
    ],
  },
  dresser: {
    label: 'Dresser',
    damaged: dresserDamaged,
    options: [
      { id: 'dresser-classic', name: 'Georgian Chest of Drawers', style: 'Classic', theme: 'classic', material: 'Walnut, Carrara marble, brass', color: 'Walnut', colorHex: '#6b4a32',
        description: 'Six panelled drawers with brass bail pulls on bracket feet, topped in Carrara.', build: dresserClassic },
      { id: 'dresser-credenza', name: 'Fluted Credenza', style: 'Modern', theme: 'modern', material: 'Green lacquer, brass', color: 'Forest', colorHex: '#3c4a45',
        description: 'A deep green fluted lacquer credenza with three doors on a brass frame.', build: dresserCredenza },
      { id: 'dresser-oak', name: 'Soft Oak Chest', style: 'Contemporary', theme: 'warm', material: 'White oak, travertine, leather', color: 'White oak', colorHex: '#d2bb97',
        description: 'A soft-cornered white-oak chest with leather tab pulls and a travertine top.', build: dresserOak },
    ],
  },
};
