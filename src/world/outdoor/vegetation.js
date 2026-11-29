// Vegetation of the estate, all instanced: five tree species built from
// leaf-card canopies (wind sway in the vertex shader, shadow-matched depth),
// shrubs, clipped hedges, grass tufts, flowers, river reeds and rocks, tall
// weeds for the locked (neglected) zones, plus simplified low-poly forest
// belts on the hills and around the property (the "far LOD").
import * as THREE from 'three';
import { MAT, metreUV } from '../../render/matlib.js';
import { terrainHeight } from './terrain.js';
import { isPaved, inFacadeView, RIVER, DOCK } from './plan.js';
import {
  rand, merge, mesh, tint, applyWind, foliageMaterial, cardCanopy, fillInstances, fbm2, zoneKeyAt,
  hedgeTextures, boxMetreUV, U,
} from './util.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// ------------------------------------------------------------------ trees
function trunkGeo(R, { h, r0, branches, spread, bh, top }) {
  const geos = [];
  const t = new THREE.CylinderGeometry(r0 * 0.55, r0, h, 14, 8, false);
  const p = t.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + 0.08 * Math.sin(a * 5 + y * 2) + (y < -h / 2 + 0.6 ? 0.35 * (1 - (y + h / 2) / 0.6) : 0);
    p.setX(i, p.getX(i) * k + Math.sin(y * 1.3) * 0.05);
    p.setZ(i, p.getZ(i) * k);
  }
  t.translate(0, h / 2, 0);
  t.computeVertexNormals();
  geos.push(t);
  for (let b = 0; b < branches; b++) {
    const a = (b / branches) * Math.PI * 2 + R() * 0.8;
    const y0 = bh + R() * (h - bh) * 0.8;
    const sp = spread * (0.6 + R() * 0.5);
    const pts = [
      new THREE.Vector3(0, y0, 0),
      new THREE.Vector3(Math.cos(a) * sp * 0.4, y0 + (top - y0) * 0.45, Math.sin(a) * sp * 0.4),
      new THREE.Vector3(Math.cos(a) * sp, top * (0.82 + R() * 0.15), Math.sin(a) * sp),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 8, r0 * (0.28 + R() * 0.12), 6, false);
    // taper along the tube (vertices are ordered by segment, 7 per ring)
    const tp = tube.attributes.position, c = new THREE.Vector3();
    for (let i = 0; i < tp.count; i++) {
      const seg = Math.min(1, Math.floor(i / 7) / 8);
      curve.getPoint(seg, c);
      const k = 1 - seg * 0.7;
      tp.setXYZ(i, c.x + (tp.getX(i) - c.x) * k, c.y + (tp.getY(i) - c.y) * k, c.z + (tp.getZ(i) - c.z) * k);
    }
    tube.computeVertexNormals();
    geos.push(tube);
  }
  return metreUV(merge(geos));
}

const SPECIES = {
  oak: {
    leaf: 'broad', color: 0xc9dcae, cards: 230, size: [1.6, 2.4],
    trunk: { h: 3.6, r0: 0.42, branches: 6, spread: 3.6, bh: 2.4, top: 7.2 },
    clusters: (R) => [
      { x: 0, y: 7.4, z: 0, rx: 4.2, ry: 2.6, rz: 4.2, weight: 1 },
      { x: 2.6, y: 6.4, z: 1.0, rx: 2.6, ry: 1.8, rz: 2.4, weight: 0.4 },
      { x: -2.4, y: 6.6, z: -1.4, rx: 2.6, ry: 1.9, rz: 2.6, weight: 0.4 },
      { x: 0.6, y: 9.2, z: -0.8, rx: 2.6, ry: 1.6, rz: 2.6, weight: 0.35 },
    ],
    wind: { amount: 0.22, height: 6, base: 3.5, speed: 0.8 },
  },
  lime: {
    leaf: 'broad', color: 0xd4e6a8, cards: 150, size: [1.3, 2.0],
    trunk: { h: 4.2, r0: 0.28, branches: 5, spread: 1.6, bh: 2.8, top: 7.5 },
    clusters: () => [
      { x: 0, y: 7.0, z: 0, rx: 2.5, ry: 3.6, rz: 2.5, weight: 1 },
      { x: 0, y: 9.8, z: 0, rx: 1.7, ry: 1.6, rz: 1.7, weight: 0.3 },
    ],
    wind: { amount: 0.2, height: 7, base: 3.5, speed: 0.9 },
  },
  cypress: {
    leaf: 'needle', color: 0xa9c79a, cards: 130, size: [0.9, 1.4],
    trunk: { h: 2.0, r0: 0.18, branches: 0, spread: 0, bh: 1, top: 2 },
    clusters: () => [
      { x: 0, y: 4.4, z: 0, rx: 0.95, ry: 3.9, rz: 0.95, weight: 1 },
      { x: 0, y: 8.2, z: 0, rx: 0.5, ry: 0.9, rz: 0.5, weight: 0.12 },
    ],
    wind: { amount: 0.12, height: 8, base: 1.0, speed: 0.7 },
  },
  blossom: {
    leaf: 'blossom', color: 0xffffff, cards: 150, size: [1.2, 1.9],
    trunk: { h: 1.8, r0: 0.22, branches: 6, spread: 2.6, bh: 1.2, top: 3.8 },
    clusters: () => [
      { x: 0, y: 4.2, z: 0, rx: 3.2, ry: 1.5, rz: 3.2, weight: 1 },
      { x: 0.8, y: 5.0, z: -0.6, rx: 2.0, ry: 1.1, rz: 2.0, weight: 0.35 },
    ],
    wind: { amount: 0.18, height: 3.5, base: 2.0, speed: 1.0 },
  },
  maple: {
    leaf: 'maple', color: 0xffffff, cards: 120, size: [1.0, 1.6],
    trunk: { h: 1.2, r0: 0.16, branches: 5, spread: 1.8, bh: 0.6, top: 2.8 },
    clusters: () => [
      { x: 0, y: 3.0, z: 0, rx: 2.4, ry: 1.2, rz: 2.4, weight: 1 },
      { x: -0.6, y: 3.7, z: 0.4, rx: 1.5, ry: 0.8, rz: 1.5, weight: 0.4 },
    ],
    wind: { amount: 0.16, height: 2.5, base: 1.2, speed: 1.1 },
  },
};

// Estate tree positions [x, z, scale]
const TREES = {
  oak: [[-24, 50, 1.25], [-58, 22, 1.0], [-62, 56, 1.1], [-48, 84, 0.95], [-26, 90, 1.0], [-64, 92, 1.0],
    [-30, -14, 1.05], [-52, -8, 1.1], [62, -12, 1.0], [86, -16, 1.15], [-64, -18, 0.95], [100, 8, 1.0],
    [96, 72, 1.1], [80, 88, 0.95], [52, 82, 1.0], [-6, 88, 0.9], [104, 40, 0.9]],
  lime: [],
  cypress: [],
  blossom: [[-2, 37, 0.9], [-29, 62, 1.0], [-45, 62, 0.9], [-14, 80, 1.05], [-38, 12, 0.95], [4, 58, 0.85],
    [-52, 36, 0.8], [36, 60, 0.9], [44, -4, 0.85], [-14, -6, 0.9]],
  maple: [[-39, 23.5, 0.95], [-25, 37.5, 0.85], [-41, 34, 0.8], [-12, 22, 0.8], [74, 26, 0.85]],
};
for (let z = 56; z <= 96; z += 10) { TREES.lime.push([12.4, z, 0.95 + (z % 20) * 0.004], [27.6, z, 0.95 + (z % 30) * 0.003]); }
for (let x = -66; x <= -6; x += 7.5) TREES.cypress.push([x, 97.2, 0.9 + ((x * 7) % 3) * 0.04]);
for (let x = 34; x <= 106; x += 7.5) TREES.cypress.push([x, 97.2, 0.9 + ((x * 3) % 3) * 0.04]);
for (let z = 28; z <= 52; z += 6) TREES.cypress.push([74, z, 0.85]);
for (let z = 6; z <= 90; z += 12) { TREES.cypress.push([-67.5, z, 0.95], [107.5, z, 0.95]); }
TREES.cypress.push([-8.4, 1.6, 0.8], [-3.6, 1.6, 0.8], [6.6, 26.2, 0.7], [33.4, 26.2, 0.7]);

function buildTrees(R, quality) {
  const group = new THREE.Group();
  const colliders = [], birds = [];
  const bark = MAT.bark();
  for (const [name, sp] of Object.entries(SPECIES)) {
    const list = TREES[name].filter(([x, z]) => !inFacadeView(x, z));
    if (!list.length) continue;
    const trunk = trunkGeo(R, sp.trunk);
    const canopy = cardCanopy(R, sp.clusters(R), { cards: quality === 'low' ? Math.round(sp.cards * 0.6) : sp.cards, size: sp.size });
    const mat = foliageMaterial(sp.leaf, sp.color, sp.wind);
    const items = list.map(([x, z, s]) => ({ x, z, y: terrainHeight(x, z) - 0.05, s, ry: R() * Math.PI * 2 }));
    const ti = fillInstances(new THREE.InstancedMesh(trunk, bark, items.length), items);
    const ci = fillInstances(new THREE.InstancedMesh(canopy, mat, items.length), items, () => new THREE.Color().setHSL(0.25 + (R() - 0.5) * 0.05, 0.25, 0.75 + R() * 0.2));
    ti.castShadow = ti.receiveShadow = true;
    ci.castShadow = true; ci.receiveShadow = true;
    ci.customDepthMaterial = mat.userData.depth;
    ci.name = `trees-${name}`;
    group.add(ti, ci);
    for (const it of items) {
      const r = sp.trunk.r0 * it.s * 1.1;
      colliders.push({ x0: it.x - r, x1: it.x + r, z0: it.z - r, z1: it.z + r, y0: it.y, y1: it.y + 4 });
      if (name === 'oak' || name === 'lime') birds.push(new THREE.Vector3(it.x, it.y + sp.trunk.top * it.s, it.z));
    }
  }
  return { group, colliders, birds };
}

// ------------------------------------------------------------------ far forest (LOD)
function buildForest(R, quality) {
  const group = new THREE.Group();
  // conifer: stacked cones with vertex colours; broadleaf: lumpy blob.
  const con = merge([
    tint(new THREE.CylinderGeometry(0.15, 0.25, 2, 5).translate(0, 1, 0), 0x4a3a2c),
    tint(new THREE.ConeGeometry(2.2, 5, 7).translate(0, 4, 0), 0x2c4a2c),
    tint(new THREE.ConeGeometry(1.7, 4, 7).translate(0, 6.4, 0), 0x335532),
    tint(new THREE.ConeGeometry(1.1, 3, 7).translate(0, 8.4, 0), 0x3a5e36),
  ], { color: true });
  const blobG = new THREE.IcosahedronGeometry(3, 1);
  const bp = blobG.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
    const k = 1 + 0.18 * Math.sin(x * 2.1 + z * 1.7) + 0.12 * Math.cos(y * 2.7);
    bp.setXYZ(i, x * k, y * k * 0.85, z * k);
  }
  blobG.translate(0, 5.2, 0);
  const blob = merge([tint(new THREE.CylinderGeometry(0.2, 0.32, 3, 5).translate(0, 1.5, 0), 0x4a3a2c), tint(blobG, 0x3d5a30)], { color: true });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: false });
  const cons = [], blobs = [];
  const total = quality === 'low' ? 1500 : 3200;
  let tries = 0;
  while (cons.length + blobs.length < total && tries++ < total * 12) {
    // sample a ring between 90 m and 900 m around the estate
    const a = R() * Math.PI * 2, r = 95 + Math.pow(R(), 0.7) * 800;
    const x = 20 + Math.cos(a) * r * 1.25, z = 12 + Math.sin(a) * r;
    if (Math.abs(z - RIVER.zCenter) < 17) continue;
    if (z > 97 && z < 118) continue; // road
    if (x > -78 && x < 118 && z > -60 && z < 104) continue; // property
    const dens = fbm2(x * 0.006, z * 0.006, 3);
    if (dens < 0.47 + (z > 0 ? 0.06 : 0)) continue;
    const y = terrainHeight(x, z);
    if (y < -0.5) continue;
    const it = { x, y: y - 0.3, z, s: 0.8 + R() * 0.7, ry: R() * 6.28, sy: 0.85 + R() * 0.35 };
    (z < RIVER.zCenter ? (R() < 0.6 ? cons : blobs) : (R() < 0.35 ? cons : blobs)).push(it);
  }
  const col = () => new THREE.Color().setHSL(0.27 + (R() - 0.5) * 0.06, 0.3 + R() * 0.2, 0.42 + R() * 0.18);
  const ci = fillInstances(new THREE.InstancedMesh(con, mat, cons.length), cons, col);
  const bi = fillInstances(new THREE.InstancedMesh(blob, mat, blobs.length), blobs, col);
  ci.receiveShadow = bi.receiveShadow = false;
  ci.name = 'forest-conifer'; bi.name = 'forest-broad';
  group.add(ci, bi);
  return group;
}

// ------------------------------------------------------------------ shrubs / hedges
function shrubItems(R) {
  const out = [];
  const push = (x, z, s = 1) => { if (!isPaved(x, z, 0.4)) out.push({ x, z, y: terrainHeight(x, z) - 0.05, s: s * (0.75 + R() * 0.5), ry: R() * 6.28 }); };
  // foundation planting along the house (except doors / terraces)
  for (let x = 26.5; x < 39.5; x += 1.6) push(x, 25.2, 0.8);
  for (let x = -0.9, z = 1; z < 23; z += 1.8) push(x, z, 0.8);
  for (let x = 40.9, z = 1; z < 23; z += 1.8) push(x, z, 0.8);
  // entrance planter groups / porch sides
  for (const [x, z] of [[13.4, 31.6], [26.6, 31.6], [13.2, 26], [26.8, 26]]) for (let i = 0; i < 3; i++) push(x + (R() - 0.5) * 1.5, z + (R() - 0.5) * 1.5, 0.9);
  // garden borders and riverside clusters
  for (let i = 0; i < 70; i++) push(-68 + R() * 4, 4 + R() * 92, 1.1);
  for (let i = 0; i < 60; i++) push(-66 + R() * 60, 93 + R() * 3.5, 1.0);
  for (let i = 0; i < 40; i++) push(76 + R() * 30, 28 + R() * 66, 1.0);
  for (let i = 0; i < 40; i++) push(-68 + R() * 176, -26 + R() * 18, 1.0);
  for (let i = 0; i < 26; i++) push(45 + R() * 26, 53.5 + R() * 2.5, 0.9);
  return out;
}

function buildShrubs(R) {
  const geo = cardCanopy(R, [{ x: 0, y: 0.6, z: 0, rx: 0.8, ry: 0.6, rz: 0.8 }], { cards: 34, size: [0.55, 0.85] });
  const mat = foliageMaterial('broad', 0xb3cc96, { amount: 0.05, height: 1.2, base: 0.2, speed: 1.3 });
  const items = shrubItems(R);
  const im = fillInstances(new THREE.InstancedMesh(geo, mat, items.length), items,
    () => new THREE.Color().setHSL(0.24 + (R() - 0.5) * 0.08, 0.3 + R() * 0.2, 0.6 + R() * 0.25));
  im.castShadow = true; im.receiveShadow = true; im.customDepthMaterial = mat.userData.depth;
  im.name = 'shrubs';
  return im;
}

// Clipped hedge runs: [x0, z0, x1, z1, height, width]
export const HEDGES = [
  [14.6, 54, 14.6, 99, 0.7, 0.8], [25.4, 54, 25.4, 99, 0.7, 0.8], // drive ribbons
  [26.0, 24.8, 31.5, 24.8, 0.6, 0.7], // bedroom front foundation (front court side)
  [72.6, 28, 72.6, 52.6, 1.3, 0.9], [44, 52.6, 72.6, 52.6, 1.3, 0.9], // car court enclosure
  [4, -8.9, 14.4, -8.9, 0.7, 0.7], [17.6, -8.9, 36, -8.9, 0.7, 0.7], // rear terrace edge
  [-21, 26.5, -17, 26.5, 1.0, 0.7], [-7, 26.5, -3, 26.5, 1.0, 0.7], // pergola wings
];

export function buildHedgeRuns(runs) {
  const ht = hedgeTextures();
  ht.map.repeat.set(1, 1); ht.normalMap.repeat.set(1, 1);
  const mat = new THREE.MeshStandardMaterial({ map: ht.map, normalMap: ht.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.9, color: 0xd6e6c8 });
  applyWind(mat, { amount: 0.012, height: 1.5, base: 0.3, lush: true, key: 'hedge' });
  const geos = [], colliders = [];
  for (const [x0, z0, x1, z1, h, w] of runs) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const g = new RoundedBoxGeometry(len, h, w, 3, Math.min(0.18, w * 0.3));
    boxMetreUV(g, len, h, w);
    g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
    g.translate((x0 + x1) / 2, h / 2 - 0.02, (z0 + z1) / 2);
    geos.push(g);
    colliders.push({ x0: Math.min(x0, x1) - w / 2, x1: Math.max(x0, x1) + w / 2, z0: Math.min(z0, z1) - w / 2, z1: Math.max(z0, z1) + w / 2, y0: 0, y1: h + 0.3 });
  }
  const m = mesh(merge(geos), mat);
  m.name = 'hedges';
  return { mesh: m, colliders };
}

// ------------------------------------------------------------------ grass, flowers, weeds
function grassGeo(R) {
  const geos = [];
  for (let b = 0; b < 11; b++) {
    const h = 0.22 + R() * 0.28, w = 0.025 + R() * 0.02, a = R() * Math.PI * 2, lean = (R() - 0.3) * 0.25;
    const g = new THREE.PlaneGeometry(w, h, 1, 3);
    const p = g.attributes.position;
    const cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / h + 0.5;
      p.setX(i, p.getX(i) * (1 - t * 0.9));
      p.setZ(i, lean * t * t * h * 2);
      const c = new THREE.Color().setHSL(0.24 + R() * 0.03, 0.55, 0.12 + t * 0.32);
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.translate((R() - 0.5) * 0.25, h / 2, (R() - 0.5) * 0.25);
    g.rotateY(a);
    geos.push(g);
  }
  return merge(geos, { color: true });
}

function scatter(R, n, box, accept) {
  const out = [];
  let tries = 0;
  while (out.length < n && tries++ < n * 8) {
    const x = box[0] + R() * (box[1] - box[0]), z = box[2] + R() * (box[3] - box[2]);
    if (accept(x, z)) out.push({ x, z, y: terrainHeight(x, z) - 0.02, s: 0.7 + R() * 0.6, ry: R() * 6.28 });
  }
  return out;
}

function buildGrass(R, quality) {
  const geo = grassGeo(R);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 });
  applyWind(mat, { amount: 0.09, height: 0.45, base: 0.02, speed: 1.6, lush: true, key: 'grass' });
  const n = quality === 'low' ? 5000 : 16000;
  const items = scatter(R, n, [-68, 108, -28, 99], (x, z) => {
    if (isPaved(x, z, 0.25)) return false;
    const y = terrainHeight(x, z);
    if (y < -0.75) return false;
    const d = Math.hypot(x - 20, z - 30);
    return R() < 1.2 - d / 110; // denser near the house
  });
  const im = fillInstances(new THREE.InstancedMesh(geo, mat, n), items, () => new THREE.Color().setHSL(0.22 + R() * 0.06, 0.5, 0.55 + R() * 0.35));
  im.castShadow = false; im.receiveShadow = true;
  im.name = 'grass';
  im.userData.full = items.length;
  return im;
}

function flowerGeo(R, spike) {
  const geos = [];
  const stems = spike ? 7 : 5;
  for (let s = 0; s < stems; s++) {
    const h = (spike ? 0.4 : 0.32) + R() * 0.2, ox = (R() - 0.5) * 0.3, oz = (R() - 0.5) * 0.3;
    const stem = new THREE.CylinderGeometry(0.005, 0.007, h, 4).translate(ox, h / 2, oz);
    geos.push([stem, 0]);
    const leaf = new THREE.PlaneGeometry(0.05, 0.12).rotateX(-0.6).rotateY(R() * 6).translate(ox, h * 0.35, oz);
    geos.push([leaf, 0]);
    if (spike) {
      geos.push([new THREE.CylinderGeometry(0.008, 0.022, 0.16, 6).translate(ox, h + 0.07, oz), 1]);
    } else {
      const head = new THREE.IcosahedronGeometry(0.035, 1).scale(1, 0.6, 1).translate(ox, h, oz);
      geos.push([head, 1]);
      for (let k = 0; k < 6; k++) {
        const pet = new THREE.CircleGeometry(0.035, 6).scale(1, 0.55, 1).translate(0.035, 0, 0)
          .rotateX(-Math.PI / 2 + 0.35).rotateY((k / 6) * Math.PI * 2).translate(ox, h + 0.005, oz);
        geos.push([pet, 1]);
      }
    }
  }
  const list = geos.map(([g, head]) => {
    const n = (g.index ? g.toNonIndexed() : g).attributes.position.count;
    return [g, head, n];
  });
  const merged = merge(list.map((l) => l[0]));
  const a = new Float32Array(merged.attributes.position.count);
  let o = 0;
  for (const [, head, n] of list) { a.fill(head, o, o + n); o += n; }
  merged.setAttribute('aHead', new THREE.BufferAttribute(a, 1));
  return merged;
}

function flowerMaterial() {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.7 });
  applyWind(m, {
    amount: 0.05, height: 0.5, base: 0.05, speed: 1.5, lush: true, key: 'flower',
    extra: (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aHead;')
        .replace('#include <color_vertex>', `#include <color_vertex>
#ifdef USE_INSTANCING_COLOR
vColor = mix(vec3(0.16, 0.34, 0.1), instanceColor, aHead);
#endif`);
    },
  });
  return m;
}

const FLOWER_COLORS = [0xd8324a, 0xf4f0e6, 0xf2c14e, 0xe98cb4, 0xff7a3d, 0xb23a6e];
const SPIKE_COLORS = [0x7d62c9, 0x9a7fd8, 0x5b4aa8, 0xe8e4f4];

function flowerItems(R) {
  const out = [];
  const add = (x, z) => { if (!isPaved(x, z, 0.15)) out.push({ x, z, y: terrainHeight(x, z) - 0.02, s: 0.8 + R() * 0.5, ry: R() * 6.28 }); };
  // drifts along the drive hedges and the house front, entrance planting
  for (let z = 54; z < 99; z += 0.55) { add(13.7 + R() * 0.5, z); add(26.3 - R() * 0.5, z); }
  for (let x = 26.2; x < 31.5; x += 0.35) add(x, 25.5 + R() * 0.6);
  // garden meadow drifts and riverside wild flowers
  for (let i = 0; i < 520; i++) {
    const cx = -60 + R() * 50, cz = 74 + R() * 18;
    add(cx, cz);
  }
  for (let i = 0; i < 300; i++) add(-66 + R() * 170, -26 + R() * 14);
  for (let i = 0; i < 160; i++) add(-20 + R() * 16, 26 + R() * 2.0);
  return out;
}

function buildFlowers(R) {
  const mat = flowerMaterial();
  const items = flowerItems(R);
  const bloom = [], spike = [];
  for (const it of items) (R() < 0.35 ? spike : bloom).push(it);
  const bi = fillInstances(new THREE.InstancedMesh(flowerGeo(R, false), mat, bloom.length), bloom, () => FLOWER_COLORS[(R() * FLOWER_COLORS.length) | 0]);
  const si = fillInstances(new THREE.InstancedMesh(flowerGeo(R, true), mat, spike.length), spike, () => SPIKE_COLORS[(R() * SPIKE_COLORS.length) | 0]);
  bi.castShadow = si.castShadow = false;
  bi.receiveShadow = si.receiveShadow = true;
  bi.name = 'flowers'; si.name = 'flowers-spike';
  return [bi, si];
}

function crossCard(w, h, n = 3) {
  const geos = [];
  for (let i = 0; i < n; i++) geos.push(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY((i / n) * Math.PI));
  const g = merge(geos);
  // soften normals upwards
  const nn = g.attributes.normal;
  for (let i = 0; i < nn.count; i++) { nn.setXYZ(i, nn.getX(i) * 0.4, 0.9, nn.getZ(i) * 0.4); }
  return g;
}

// Tall weeds in the locked zones (removed when the zone is restored).
function buildWeeds(R, quality) {
  const geo = crossCard(1.1, 1.0);
  const mat = foliageMaterial('weed', 0xd8d0a8, { amount: 0.18, height: 1.0, base: 0.05, speed: 1.4 }, { lush: false });
  const zones = {
    garden: [[-68, 7.5, 1, 99], (x, z) => zoneKeyAt(x, z) === 'garden'],
    parking: [[33, 108, 1, 99], (x, z) => zoneKeyAt(x, z) === 'parking'],
    riverside: [[-68, 108, -29, -1], (x, z) => zoneKeyAt(x, z) === 'riverside' && terrainHeight(x, z) > -0.7],
  };
  const out = {};
  for (const [id, [box, fn]] of Object.entries(zones)) {
    const n = (quality === 'low' ? 0.5 : 1) * (id === 'garden' ? 1300 : 800);
    const items = scatter(R, n, box, (x, z) => fn(x, z) && (!isPaved(x, z, 0.1) || R() < 0.06));
    for (const it of items) { it.s = 0.6 + R() * 0.9; it.sy = 0.7 + R() * 0.8; }
    const im = fillInstances(new THREE.InstancedMesh(geo, mat, items.length), items, () => new THREE.Color().setHSL(0.15 + R() * 0.08, 0.3, 0.55 + R() * 0.3));
    im.customDepthMaterial = mat.userData.depth;
    im.castShadow = false; im.receiveShadow = true;
    im.name = `weeds-${id}`;
    out[id] = im;
  }
  return out;
}

// ------------------------------------------------------------------ river reeds + rocks
function buildReeds(R) {
  const geo = crossCard(0.9, 1.6, 3);
  const mat = foliageMaterial('reed', 0xd6dcb0, { amount: 0.16, height: 1.6, base: 0.1, speed: 1.2 });
  const items = [];
  let tries = 0;
  while (items.length < 420 && tries++ < 6000) {
    const x = -140 + R() * 300;
    if (x > 9 && x < 28) continue; // dock + mooring
    const south = R() < 0.65;
    const z = south ? -29 - R() * 2.5 : -51 + R() * 2.5;
    const y = terrainHeight(x, z);
    if (y > -0.5 || y < -1.4) continue;
    if (fbm2(x * 0.08, z * 0.08, 2) < 0.45) continue;
    items.push({ x, z, y: y - 0.05, s: 0.7 + R() * 0.6, sy: 0.8 + R() * 0.5, ry: R() * 6.28 });
  }
  const im = fillInstances(new THREE.InstancedMesh(geo, mat, items.length), items, () => new THREE.Color().setHSL(0.18 + R() * 0.06, 0.35, 0.6 + R() * 0.3));
  im.customDepthMaterial = mat.userData.depth;
  im.castShadow = true; im.receiveShadow = true;
  im.name = 'reeds';
  return im;
}

function rockGeo(R) {
  const g = new THREE.IcosahedronGeometry(0.5, 2);
  const p = g.attributes.position;
  const seedA = R() * 10, seedB = R() * 10;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.22 * Math.sin(x * 4 + seedA) * Math.cos(z * 3.6 + seedB) + 0.1 * Math.sin(y * 7);
    p.setXYZ(i, x * k * 1.2, Math.max(y * k * 0.7, -0.2), z * k);
  }
  g.computeVertexNormals();
  return metreUV(g);
}

function buildRocks(R) {
  const items = [];
  const add = (x, z, s) => items.push({ x, z, y: terrainHeight(x, z) - 0.08 * s, s, ry: R() * 6.28 });
  for (let i = 0; i < 160; i++) {
    const x = -160 + R() * 340;
    if (x > 11 && x < 27) continue;
    const z = R() < 0.7 ? -27 - R() * 4.5 : -49 - R() * 6;
    add(x, z, 0.3 + Math.pow(R(), 2) * 1.6);
  }
  // garden boulders / rockery accents
  for (const [x, z, s] of [[-44, 30, 1.2], [-45.5, 31.5, 0.7], [-20, 36, 0.8], [-58, 70, 1.4], [-56.5, 71.5, 0.8], [8.8, 37.3, 0.6], [31.5, 50, 0.6], [78, 30, 1.0], [-3, -12, 0.9], [36, -20, 1.1], [-40, -22, 1.3]]) add(x, z, s);
  const im = fillInstances(new THREE.InstancedMesh(rockGeo(R), MAT.stone('riverRock'), items.length), items, () => new THREE.Color().setHSL(0.1, 0.06, 0.6 + R() * 0.35));
  im.castShadow = true; im.receiveShadow = true;
  im.name = 'rocks';
  return im;
}

// ------------------------------------------------------------------ install
export function buildVegetation(quality = 'high') {
  const R = rand(2024);
  const group = new THREE.Group();
  group.name = 'vegetation';
  const trees = buildTrees(R, quality);
  const forest = buildForest(R, quality);
  const shrubs = buildShrubs(R);
  const hedges = buildHedgeRuns(HEDGES);
  const grass = buildGrass(R, quality);
  const flowers = buildFlowers(R);
  const weeds = buildWeeds(R, quality);
  const reeds = buildReeds(R);
  const rocks = buildRocks(R);
  group.add(trees.group, forest, shrubs, hedges.mesh, grass, ...flowers, ...Object.values(weeds), reeds, rocks);

  const weedState = Object.fromEntries(Object.keys(weeds).map((k) => [k, { t: 1, target: 1 }]));
  return {
    group,
    colliders: [...trees.colliders, ...hedges.colliders],
    birds: trees.birds,
    setWeeds(zone, visible, instant = false) {
      const s = weedState[zone];
      if (!s) return;
      s.target = visible ? 1 : 0;
      if (instant) { s.t = s.target; weeds[zone].visible = s.t > 0.01; weeds[zone].scale.set(1, s.t, 1); }
    },
    update(dt) {
      for (const [k, s] of Object.entries(weedState)) {
        if (s.t === s.target) continue;
        s.t = s.target > s.t ? Math.min(s.target, s.t + dt * 0.6) : Math.max(s.target, s.t - dt * 0.6);
        weeds[k].scale.set(1, Math.max(0.001, s.t), 1);
        weeds[k].visible = s.t > 0.01;
      }
    },
    setQuality(q) {
      grass.count = q === 'low' ? Math.min(grass.userData.full, 5000) : grass.userData.full;
      for (const f of flowers) f.visible = true;
      reeds.castShadow = q !== 'low';
      shrubs.castShadow = q !== 'low';
      rocks.castShadow = q !== 'low';
    },
  };
}

export { U };
