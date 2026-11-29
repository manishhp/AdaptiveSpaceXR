// Geometry helpers for the mansion shell. Everything static is accumulated into
// buckets (one per material key) and merged into a single mesh per bucket, so
// the whole house is a few dozen draw calls. All helpers work in world space
// with metre UVs (matlib textures keep their real-world scale).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { metreUV } from '../../render/matlib.js';

const Y = new THREE.Vector3(0, 1, 0);

// Strips a geometry down to position/normal/uv, non-indexed, so any two can merge.
export function clean(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) metreUV(g);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  g.clearGroups();
  return g;
}

export class Acc {
  constructor() { this.map = new Map(); }
  add(key, geo) {
    if (!geo) return;
    if (!this.map.has(key)) this.map.set(key, []);
    this.map.get(key).push(clean(geo));
  }
  box(key, x0, x1, y0, y1, z0, z1) { this.add(key, box(x0, x1, y0, y1, z0, z1)); }
  rbox(key, x0, x1, y0, y1, z0, z1, r = 0.01) { this.add(key, rbox(x0, x1, y0, y1, z0, z1, r)); }
  has(key) { return this.map.has(key); }
  keys() { return [...this.map.keys()]; }
  // -> Map key -> merged BufferGeometry
  merge() {
    const out = new Map();
    for (const [k, list] of this.map) {
      if (!list.length) continue;
      const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (g) { g.computeBoundingSphere(); g.computeBoundingBox(); out.set(k, g); }
      for (const l of list) if (l !== g) l.dispose();
    }
    this.map.clear();
    return out;
  }
  // Builds meshes into `parent` using matFor(key) -> material. Returns Map key -> mesh.
  build(parent, matFor, { cast = true, receive = true, castFor } = {}) {
    const meshes = new Map();
    for (const [k, g] of this.merge()) {
      const m = new THREE.Mesh(g, matFor(k));
      m.name = k;
      m.castShadow = castFor ? castFor(k) : cast;
      m.receiveShadow = receive;
      parent.add(m);
      meshes.set(k, m);
    }
    return meshes;
  }
}

export function box(x0, x1, y0, y1, z0, z1) {
  const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
  if (w < 1e-4 || h < 1e-4 || d < 1e-4) return null;
  const g = new THREE.BoxGeometry(w, h, d).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return metreUV(g);
}

export function rbox(x0, x1, y0, y1, z0, z1, r = 0.01, seg = 2) {
  const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0), d = Math.abs(z1 - z0);
  if (w < 1e-4 || h < 1e-4 || d < 1e-4) return null;
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  if (rr <= 0.0005) return box(x0, x1, y0, y1, z0, z1);
  const g = new RoundedBoxGeometry(w, h, d, seg, rr).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return metreUV(g);
}

// Quad from 4 world points; flipped if needed so its normal points along `normal`.
export function quad(p0, p1, p2, p3, normal) {
  const a = new THREE.Vector3().subVectors(p1, p0), b = new THREE.Vector3().subVectors(p2, p0);
  const n = new THREE.Vector3().crossVectors(a, b);
  let pts = [p0, p1, p2, p0, p2, p3];
  if (normal && n.dot(normal) < 0) pts = [p0, p2, p1, p0, p3, p2];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.computeVertexNormals();
  return metreUV(g);
}

// Horizontal rectangle (floor faces up, ceiling faces down).
export function hplane(x0, x1, z0, z1, y, up = true) {
  const v = (x, z) => new THREE.Vector3(x, y, z);
  return quad(v(x0, z0), v(x1, z0), v(x1, z1), v(x0, z1), new THREE.Vector3(0, up ? 1 : -1, 0));
}

// ---------------------------------------------------------------- wall faces
// A face is { plane: 'x'|'z', c: world coordinate of the surface, n: +1|-1 }.
// s = coordinate along the wall (x for plane 'z', z for plane 'x').
export function faceBox(f, s0, s1, y0, y1, d0, d1) {
  const a = f.c + f.n * d0, b = f.c + f.n * d1;
  const c0 = Math.min(a, b), c1 = Math.max(a, b);
  return f.plane === 'z' ? box(Math.min(s0, s1), Math.max(s0, s1), y0, y1, c0, c1) : box(c0, c1, y0, y1, Math.min(s0, s1), Math.max(s0, s1));
}
export function faceRBox(f, s0, s1, y0, y1, d0, d1, r) {
  const a = f.c + f.n * d0, b = f.c + f.n * d1;
  const c0 = Math.min(a, b), c1 = Math.max(a, b);
  return f.plane === 'z' ? rbox(Math.min(s0, s1), Math.max(s0, s1), y0, y1, c0, c1, r) : rbox(c0, c1, y0, y1, Math.min(s0, s1), Math.max(s0, s1), r);
}
export function faceNormal(f) {
  return f.plane === 'z' ? new THREE.Vector3(0, 0, f.n) : new THREE.Vector3(f.n, 0, 0);
}
export function facePoint(f, s, y, d = 0) {
  const c = f.c + f.n * d;
  return f.plane === 'z' ? new THREE.Vector3(s, y, c) : new THREE.Vector3(c, y, s);
}
// Matrix mapping local (U, y, d) to world, with U = s * sgn (det +1).
export function faceMatrix(f, d = 0) {
  const N = faceNormal(f);
  const U = new THREE.Vector3().crossVectors(Y, N);
  const o = f.plane === 'z' ? new THREE.Vector3(0, 0, f.c + f.n * d) : new THREE.Vector3(f.c + f.n * d, 0, 0);
  return { m: new THREE.Matrix4().makeBasis(U, Y, N).setPosition(o), sgn: f.plane === 'z' ? f.n : -f.n };
}
// Flat polygon on a face; pts are [s, y] pairs.
export function faceShape(f, pts, d = 0, holes = []) {
  const { m, sgn } = faceMatrix(f, d);
  const shape = new THREE.Shape(pts.map(([s, y]) => new THREE.Vector2(s * sgn, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([s, y]) => new THREE.Vector2(s * sgn, y))));
  const g = new THREE.ShapeGeometry(shape, 8).applyMatrix4(m);
  return metreUV(g);
}
// Extruded (bevelled) polygon standing proud of a face by `depth`.
export function faceExtrude(f, pts, depth, { d = 0, bevel = 0.006, holes = [], steps = 1 } = {}) {
  const { m, sgn } = faceMatrix(f, d);
  const shape = new THREE.Shape(pts.map(([s, y]) => new THREE.Vector2(s * sgn, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([s, y]) => new THREE.Vector2(s * sgn, y))));
  const bev = Math.min(bevel, depth * 0.45);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - bev * 2), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, steps, curveSegments: 12,
  });
  g.translate(0, 0, bev);
  g.applyMatrix4(m);
  return metreUV(g);
}

// Elliptical arch profile: points from the left spring to the right spring.
export function archRise(w) { return Math.min(w / 2, 0.35 + w * 0.07); }
export function archPoints(s0, s1, ys, rise, n = 24, grow = 0) {
  const mid = (s0 + s1) / 2, a = (s1 - s0) / 2 + grow, r = rise + grow;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.PI - (i / n) * Math.PI;
    out.push([mid + Math.cos(t) * a, ys + Math.sin(t) * r]);
  }
  return out;
}

// Polyline tube (handrails etc.).
export function tube(points, radius, radial = 10) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.0);
  const g = new THREE.TubeGeometry(curve, Math.max(2, points.length * 4), radius, radial, false);
  return metreUV(g);
}
export function rod(a, b, radius, radial = 10) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(radius, radius, len, radial, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return metreUV(g);
}
export function cyl(x, y0, z, rTop, rBot, h, seg = 24) {
  return metreUV(new THREE.CylinderGeometry(rTop, rBot, h, seg).translate(x, y0 + h / 2, z));
}

// Deterministic pseudo random.
export function prng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Subtracts intervals from [a, b] -> list of [s0, s1].
export function subtract(a, b, cuts, minLen = 0.001) {
  let parts = [[a, b]];
  for (const [c0, c1] of cuts) {
    const next = [];
    for (const [p0, p1] of parts) {
      if (c1 <= p0 || c0 >= p1) { next.push([p0, p1]); continue; }
      if (c0 > p0) next.push([p0, c0]);
      if (c1 < p1) next.push([c1, p1]);
    }
    parts = next;
  }
  return parts.filter(([p0, p1]) => p1 - p0 > minLen);
}

// Merges the meshes of a group by material (for small dynamic objects like door leaves).
export function mergeGroupByMaterial(group) {
  group.updateMatrixWorld(true);
  const byMat = new Map();
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(clean(g));
  });
  const out = new THREE.Group();
  for (const [mat, list] of byMat) {
    const m = new THREE.Mesh(list.length === 1 ? list[0] : mergeGeometries(list, false), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    out.add(m);
  }
  return out;
}

export function disposeTree(obj) {
  obj.traverse((o) => { if (o.isMesh) o.geometry?.dispose(); });
}

export { metreUV };
