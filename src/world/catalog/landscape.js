// OUTDOOR: landscape catalog for the outdoor renovation slots in
// src/world/slots/outdoor.js — front fountain, koi pond, parterre flower beds,
// herb & vegetable garden, carport and the boat dock. Builders follow
// docs/ARCHITECTURE.md §8: origin on the ground at the item centre, front
// facing +Z, fitted to slot.size. Geometry helpers come from the shared kit in
// ./bedroom.js; water surfaces use the outdoor water shader.
import {
  Kit, soft, rbox, box, cyl, sphere, torus, lathe, tube, extrude, roundRect,
  dims, finish, pickVariant, hex, debris, foliage, flowers, instanced,
  PI, TAU, THREE, MAT, rand,
} from './bedroom.js';
import { metreUV } from '../../render/matlib.js';
import { makeWaterMaterial } from '../outdoor/water.js';

// ------------------------------------------------------------------ materials
const lime = () => MAT.stone('limestone');
const oldStone = () => MAT.dirty(MAT.stone('limestone'), 0.75);
const rock = () => MAT.stone('riverRock');
const teak = () => MAT.wood('teak');
const oak = () => MAT.wood('oak', { finish: 'matte' });
const rotWood = () => MAT.dirty(MAT.wood('weathered', { finish: 'matte' }), 0.85);
const soil = () => MAT.concrete(0x3d2e22);
const deadLeaf = () => MAT.leaf(0x8a7a4c);
const corten = () => MAT.metal('copper');
const steel = () => MAT.paint(0x2b2c2e, { gloss: 0.35 });

const BLOOM_VARIANTS = [
  { id: 'rose', name: 'Rose red', swatch: '#b8323f' },
  { id: 'blush', name: 'Blush pink', swatch: '#e7a0b0' },
  { id: 'white', name: 'Moon white', swatch: '#f2efe6' },
  { id: 'lavender', name: 'Lavender', swatch: '#8e7ab8' },
];
const bloomHex = (vid, def) => hex(pickVariant(BLOOM_VARIANTS, vid)?.swatch || def);

// ------------------------------------------------------------------ helpers
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Closed outline in the xz plane -> Shape (Shape y = -z so it lies flat after rotateX(-PI/2)).
function shapeXZ(pts) {
  return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
}
function flat(shape, y = 0, seg = 16) {
  const g = new THREE.ShapeGeometry(shape, seg);
  g.rotateX(-PI / 2);
  g.translate(0, y, 0);
  return metreUV(g);
}
function disc(r, y = 0, seg = 48) {
  const g = new THREE.CircleGeometry(r, seg);
  g.rotateX(-PI / 2);
  g.translate(0, y, 0);
  return metreUV(g);
}
// Flat ring (annulus) lying on y, extruded `h` up.
function ringSlab(rIn, rOut, y, h, seg = 64) {
  return lathe([[rIn, y], [rOut, y], [rOut, y + h], [rIn, y + h], [rIn, y]], seg);
}
// Vertical band along a closed outline (both faces) from y0 to y1.
function band(pts, y0, y1) {
  const pos = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length];
    pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
    pos.push(ax, y0, az, bx, y1, bz, bx, y0, bz, ax, y0, az, ax, y1, az, bx, y1, bz);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return metreUV(g);
}
// Organic outline (pond / bed): radius rx x rz with gentle lobes.
function blobPts(rx, rz, seed, n = 72, wob = 0.1) {
  const R = rand(seed);
  const p1 = R() * TAU, p2 = R() * TAU;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const k = 1 - wob + wob * Math.sin(3 * a + p1) * 0.8 + wob * 0.5 * Math.sin(5 * a + p2);
    out.push([Math.cos(a) * rx * k, Math.sin(a) * rz * k]);
  }
  return out;
}
function roundRectPts(w, d, r, n = 6) {
  const pts = [];
  const cs = [[w / 2 - r, d / 2 - r, 0], [-(w / 2 - r), d / 2 - r, PI / 2], [-(w / 2 - r), -(d / 2 - r), PI], [w / 2 - r, -(d / 2 - r), PI * 1.5]];
  for (const [cx, cz, a0] of cs) for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * (PI / 2);
    pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return pts;
}
// Lumpy stone.
function boulder(s, seed) {
  const g = new THREE.IcosahedronGeometry(0.5, 2);
  const p = g.attributes.position;
  const R = rand(seed);
  const a = R() * 6, b = R() * 6;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.18 * Math.sin(x * 5 + a) * Math.cos(z * 4.3 + b) + 0.08 * Math.sin(y * 9 + a);
    p.setXYZ(i, x * k * 1.25 * s, Math.max(y * k * 0.75, -0.15) * s, z * k * s);
  }
  g.computeVertexNormals();
  return metreUV(g);
}
// A straight round rod between two points.
function rod(k, p0, p1, r, mat, seg = 10) {
  const a = V(...p0), b = V(...p1);
  const dir = b.clone().sub(a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const m = a.add(b).multiplyScalar(0.5);
  k.add(cyl(r, r, len, seg), mat, m.x, m.y, m.z, e.x, e.y, e.z);
}
// Square beam between two points.
function beam(k, p0, p1, w, h, mat) {
  const a = V(...p0), b = V(...p1);
  const dir = b.clone().sub(a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const m = a.add(b).multiplyScalar(0.5);
  k.add(rbox(w, len, h, Math.min(w, h) * 0.15), mat, m.x, m.y, m.z, e.x, e.y, e.z);
}
// Scattered weeds / tall dead grass clumps over a w x d area.
function weeds(k, w, d, n, seed, mat = deadLeaf(), h = 0.5) {
  const R = rand(seed);
  for (let i = 0; i < n; i++) {
    foliage(k, (R() - 0.5) * w, 0, (R() - 0.5) * d, 0.18 + R() * 0.2, h * (0.5 + R() * 0.8), 10, seed * 31 + i, mat, { leafL: 0.22 + R() * 0.15, leafW: 0.03, bend: 0.35 });
  }
}

// Falling-water sheet material with a scrolling streak texture (shared, animated by time).
let FALL = null;
function fallMat() {
  if (FALL) return FALL;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(220,236,240,0.35)';
  g.fillRect(0, 0, 64, 256);
  const R = rand(901);
  for (let i = 0; i < 90; i++) {
    const x = R() * 64, y = R() * 256, l = 20 + R() * 90;
    g.fillStyle = `rgba(255,255,255,${0.25 + R() * 0.5})`;
    g.fillRect(x, y, 1 + R() * 2, l);
    g.fillRect(x, y - 256, 1 + R() * 2, l);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  FALL = new THREE.MeshStandardMaterial({
    color: 0xe6f2f4, map: tex, alphaMap: tex, transparent: true, opacity: 0.75, roughness: 0.08,
    emissive: 0x1c2a2e, depthWrite: false, side: THREE.DoubleSide,
  });
  return FALL;
}
const jetMat = () => fallMat();
function scrollFall(time) {
  if (FALL) FALL.map.offset.y = (time * 1.3) % 1;
}
const basinWater = (o = {}) => makeWaterMaterial({ deep: 0x1d4a50, shallow: 0x5f9c92, flow: [0.04, 0.02], scale: 3.5, foam: 0.25, opacity: 0.85, depth: 0.45, chop: 0.6, ...o });
const noShadow = (m) => { m.castShadow = false; m.userData.noShadow = true; return m; };

// ================================================================== fountain
// Water (jets / falling sheets) lives in parts.water so the 'fountain'
// activity can switch it off; the basin keeps its water.
function fountainBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 6.4, 6.4, 4.2);
    const R0 = Math.min(w, d) / 2;
    const k = new Kit();
    const water = k.pivot();
    water.name = 'fountain-water';
    const anim = [];
    const fixtures = [];
    let H = 1;
    if (style === 0) { // classical two-tier limestone fountain
      const st = lime();
      const R = R0 - 0.05;
      k.add(lathe([[0, -0.05], [R, -0.05], [R, 0.08], [R - 0.05, 0.12], [R - 0.03, 0.44], [R + 0.03, 0.5], [R + 0.03, 0.6], [R - 0.32, 0.6], [R - 0.34, 0.54], [R - 0.34, 0.12], [0, 0.12]], 72), st);
      k.add(torus(R - 0.02, 0.035, 8, 72), st, 0, 0.3, 0, PI / 2);
      k.mesh(disc(R - 0.34, 0.46, 64), basinWater()).renderOrder = 2;
      // pedestal + lower bowl
      k.add(lathe([[0, 0.1], [0.5, 0.1], [0.5, 0.22], [0.36, 0.3], [0.28, 0.5], [0.24, 1.1], [0.3, 1.2], [0.36, 1.32], [0, 1.32]], 40), st);
      const b1 = [[0.2, 0], [0.55, 0.04], [1.15, 0.22], [1.3, 0.32], [1.32, 0.38], [1.24, 0.38], [1.12, 0.3], [0, 0.26]];
      k.add(lathe(b1, 64), st, 0, 1.32, 0);
      k.mesh(disc(1.2, 1.67, 48), basinWater({ depth: 0.2 }), 0, 0, 0).renderOrder = 2;
      // upper column + bowl
      k.add(lathe([[0, 0], [0.18, 0], [0.13, 0.12], [0.11, 0.7], [0.16, 0.8], [0, 0.8]], 32), st, 0, 1.6, 0);
      const b2 = [[0.1, 0], [0.3, 0.03], [0.62, 0.16], [0.7, 0.24], [0.66, 0.26], [0.58, 0.2], [0, 0.18]];
      k.add(lathe(b2, 48), st, 0, 2.4, 0);
      k.mesh(disc(0.6, 2.61, 32), basinWater({ depth: 0.15 }));
      k.add(lathe([[0, 0], [0.09, 0], [0.12, 0.12], [0.08, 0.3], [0.1, 0.42], [0.03, 0.56], [0, 0.62]], 24), st, 0, 2.6, 0);
      // water: top spout, two falling curtains
      const spout = noShadow(k.mesh(cyl(0.025, 0.04, 0.4, 10, true), jetMat(), 0, 3.4, 0, 0, 0, 0, water));
      const c1 = noShadow(k.mesh(cyl(1.33, 1.38, 1.22, 64, true), fallMat(), 0, 1.7 - 0.61, 0, 0, 0, 0, water));
      const c2 = noShadow(k.mesh(cyl(0.71, 0.76, 0.98, 48, true), fallMat(), 0, 2.64 - 0.49, 0, 0, 0, 0, water));
      for (const m of [spout, c1, c2]) m.renderOrder = 3;
      anim.push((t) => { spout.scale.y = 1 + 0.08 * Math.sin(t * 7); c1.scale.x = c1.scale.z = 1 + 0.006 * Math.sin(t * 3.1); });
      H = 3.6;
    } else if (style === 1) { // low granite basin with a ring of dancing jets around a polished sphere
      const gr = MAT.stone('granite');
      const s = R0 * 1.9;
      const outer = roundRect(s, s, 0.5);
      const hole = roundRect(s - 0.6, s - 0.6, 0.3);
      outer.holes.push(new THREE.Path(hole.getPoints(12)));
      const wall = extrude(outer, 0.45, 0.02, 12);
      wall.rotateX(-PI / 2);
      wall.translate(0, 0.225, 0);
      k.add(wall, gr);
      k.add(box(s - 0.58, 0.06, s - 0.58), MAT.stone('basalt'), 0, 0.03, 0);
      k.mesh(flat(roundRect(s - 0.6, s - 0.6, 0.3), 0.37, 12), basinWater({ deep: 0x10282c, shallow: 0x3b6e6a })).renderOrder = 2;
      k.add(sphere(0.55, 40, 28), MAT.marble('nero'), 0, 0.82, 0);
      k.add(cyl(0.38, 0.45, 0.4, 32), gr, 0, 0.2, 0);
      const jets = [];
      const n = 12;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU, r = s * 0.33;
        k.add(cyl(0.035, 0.045, 0.05, 12), MAT.metal('brushedSteel'), Math.cos(a) * r, 0.385, Math.sin(a) * r);
        const j = noShadow(k.mesh(cyl(0.022, 0.03, 1, 10, true).translate(0, 0.5, 0), jetMat(), Math.cos(a) * r, 0.38, Math.sin(a) * r, 0, 0, 0, water));
        j.userData.ph = i;
        jets.push(j);
      }
      // film over the sphere
      const film = noShadow(k.mesh(sphere(0.57, 32, 20), fallMat(), 0, 0.82, 0, 0, 0, 0, water));
      film.renderOrder = 3;
      anim.push((t) => {
        for (const j of jets) {
          const p = j.userData.ph;
          j.scale.y = 0.7 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.4 + p * (TAU / 6))) + 0.05 * Math.sin(t * 11 + p);
        }
      });
      H = 2.0;
    } else { // marble basin with arching jets onto a bronze sculpture, lit at night
      const tr = MAT.marble('travertine');
      const R = R0 - 0.05;
      k.add(lathe([[0, -0.05], [R, -0.05], [R + 0.05, 0.05], [R + 0.05, 0.46], [R + 0.12, 0.5], [R + 0.12, 0.58], [R - 0.3, 0.58], [R - 0.3, 0.12], [0, 0.12]], 80), tr);
      k.mesh(disc(R - 0.3, 0.45, 64), basinWater({ deep: 0x12384a, shallow: 0x5aa6b0 })).renderOrder = 2;
      // stepped plinth
      k.add(cyl(0.95, 1.0, 0.3, 48), tr, 0, 0.27, 0);
      k.add(cyl(0.7, 0.75, 0.3, 40), tr, 0, 0.57, 0);
      // bronze sculpture: twisting ribbon of two intertwined spirals
      const br = MAT.metal('bronze');
      for (const ph of [0, PI]) {
        const pts = [];
        for (let i = 0; i <= 40; i++) {
          const t = i / 40, a = ph + t * TAU * 1.25, r = 0.42 * (1 - t * 0.7);
          pts.push([Math.cos(a) * r, 0.72 + t * 2.1, Math.sin(a) * r]);
        }
        k.add(tube(pts, 0.07, 120, 12), br);
      }
      k.add(sphere(0.16, 24, 16), MAT.metal('gold'), 0, 2.9, 0);
      // under-water light ring
      const lm = MAT.emissive(0xbfe6ff, 2.5);
      k.mesh(torus(0.98, 0.025, 8, 64), lm, 0, 0.43, 0, PI / 2);
      fixtures.push({ position: V(0, 0.8, 0), color: 0xbfe6ff, intensity: 3.2, distance: 9, mats: [lm], kind: 'point' });
      // arching jets from rim nozzles towards the plinth
      const n = 10;
      const arcs = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const r0 = R - 0.32, r1 = 0.85;
        const pts = [];
        for (let j = 0; j <= 12; j++) {
          const t = j / 12, r = r0 + (r1 - r0) * t;
          pts.push([Math.cos(a) * r, 0.5 + Math.sin(t * PI) * 1.25 - t * 0.1, Math.sin(a) * r]);
        }
        k.add(cyl(0.04, 0.05, 0.06, 12), MAT.metal('brass'), Math.cos(a) * r0, 0.5, Math.sin(a) * r0);
        const m = noShadow(k.mesh(tube(pts, 0.028, 40, 6), jetMat(), 0, 0, 0, 0, 0, 0, water));
        m.renderOrder = 3;
        arcs.push(m);
      }
      anim.push((t) => { for (let i = 0; i < arcs.length; i++) arcs[i].scale.y = 1 + 0.05 * Math.sin(t * 2.2 + i); });
      H = 3.1;
    }
    const group = k.build();
    const animate = (dt, time) => {
      if (!water.visible) return;
      scrollFall(time);
      for (const f of anim) f(time);
    };
    return finish(group, slot, { w: R0 * 2, d: R0 * 2, h: Math.min(H, h) }, {
      footprint: [R0 * 1.7, R0 * 1.7],
      parts: { water },
      animate,
      fixtures,
      anchors: { use: { x: 0, y: 0, z: R0 + 0.5, yaw: PI } },
    });
  };
}
function fountainDamaged(ctx, slot) {
  const { w, d } = dims(slot, 6.4, 6.4, 4.2);
  const R0 = Math.min(w, d) / 2, R = R0 - 0.05;
  const k = new Kit();
  const st = oldStone();
  // cracked basin with a broken section of the rim
  const prof = [[0, -0.05], [R, -0.05], [R, 0.08], [R - 0.03, 0.44], [R + 0.03, 0.5], [R + 0.03, 0.6], [R - 0.32, 0.6], [R - 0.34, 0.12], [0, 0.12]]
    .map(([a, b]) => new THREE.Vector2(a, b));
  k.add(metreUV(new THREE.LatheGeometry(prof, 64, 0.4, TAU - 0.55)), st);
  for (let i = 0; i < 4; i++) k.add(rbox(0.35, 0.22, 0.25, 0.04), st, Math.cos(0.15 + i * 0.1) * (R + 0.4 + i * 0.2), 0.1, Math.sin(0.15 + i * 0.1) * (R + 0.4 + i * 0.2), 0.3 * i, i, 0.2);
  // murky puddle, leaves
  k.mesh(disc(R * 0.55, 0.14, 40), makeWaterMaterial({ murk: 0.85, opacity: 0.9, foam: 0, flow: [0.01, 0], depth: 0.1, rain: true }), -0.4, 0, 0.6).renderOrder = 2;
  debris(k, R * 1.4, R * 1.4, 18, 401, MAT.dirty(MAT.wood('weathered'), 0.8));
  // broken pedestal stub and the toppled bowl
  k.add(lathe([[0, 0.1], [0.5, 0.1], [0.36, 0.3], [0.26, 0.5], [0.24, 0.85], [0, 0.82]], 32), st);
  const bowl = lathe([[0.2, 0], [0.55, 0.04], [1.15, 0.22], [1.3, 0.32], [1.24, 0.38], [1.12, 0.3], [0, 0.26]], 48);
  k.add(bowl, st, 1.25, 0.55, -0.6, 1.1, 0.4, 0.2);
  const R2 = rand(402);
  for (let i = 0; i < 10; i++) foliage(k, (R2() - 0.5) * R * 1.6, 0.12, (R2() - 0.5) * R * 1.6, 0.2, 0.45, 9, 410 + i, deadLeaf(), { leafL: 0.25, leafW: 0.03 });
  weeds(k, R0 * 2.2, R0 * 2.2, 10, 420, MAT.leaf(0x6f7a3c), 0.6);
  return finish(k.build(), slot, { w: R0 * 2, d: R0 * 2, h: 1.6 }, { footprint: [R0 * 1.7, R0 * 1.7], parts: {} });
}

// ================================================================== koi pond
function koiSchool(k, n, rx, rz, y, seed) {
  const R = rand(seed);
  const fish = [];
  const body = sphere(0.5, 14, 10);
  body.scale(0.11, 0.07, 0.36);
  const tail = new THREE.ConeGeometry(0.06, 0.14, 4).rotateX(PI / 2);
  for (let i = 0; i < n; i++) {
    const g = k.pivot(0, y, 0);
    const col = R() < 0.55 ? 0xe2702e : R() < 0.5 ? 0xf2eee6 : 0xd9a23a;
    const m = MAT.plastic(col, { gloss: 0.6 });
    k.mesh(body, m, 0, 0, 0, 0, 0, 0, g).castShadow = false;
    k.mesh(tail, m, 0, 0, -0.22, 0, 0, 0, g).castShadow = false;
    if (R() < 0.5) k.mesh(sphere(0.03, 8, 6).scale(1.2, 0.5, 2), MAT.plastic(0x1c1a18), 0, 0.03, 0.06, 0, 0, 0, g).castShadow = false;
    fish.push({ g, r: 0.35 + R() * 0.5, sp: (0.18 + R() * 0.2) * (R() < 0.5 ? 1 : -1), ph: R() * TAU, cx: (R() - 0.5) * rx * 0.6, cz: (R() - 0.5) * rz * 0.6 });
  }
  return (time) => {
    for (const f of fish) {
      const a = f.ph + time * f.sp;
      const rr = f.r * (rx + rz) * 0.5;
      f.g.position.set(f.cx + Math.cos(a) * rr * 0.9, y + Math.sin(time * 0.7 + f.ph) * 0.03, f.cz + Math.sin(a) * rr * 0.7);
      f.g.rotation.y = Math.atan2(-Math.sin(a) * 0.9 * Math.sign(f.sp), Math.cos(a) * 0.7 * Math.sign(f.sp)) + Math.sin(time * 5 + f.ph) * 0.15;
    }
  };
}
function lilies(k, pts, seed, n = 9) {
  const R = rand(seed);
  const pad = new THREE.CircleGeometry(0.22, 18, 0.3, TAU - 0.3);
  pad.rotateX(-PI / 2);
  metreUV(pad);
  const padMat = MAT.leaf(0x3f6a2e);
  const petal = MAT.fabric(0xf2c6d0, { weave: 'cotton' });
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[(R() * pts.length) | 0];
    const s = 0.7 + R() * 0.6;
    k.add(pad, padMat, x * (0.55 + R() * 0.3), 0, z * (0.55 + R() * 0.3), 0, R() * TAU, 0, [s, 1, s]);
  }
  for (let i = 0; i < Math.ceil(n / 3); i++) {
    const [x, z] = pts[(R() * pts.length) | 0];
    const px = x * 0.65, pz = z * 0.65;
    k.add(lathe([[0, 0], [0.05, 0.02], [0.08, 0.07], [0.04, 0.1], [0, 0.06]], 8), petal, px, 0.0, pz);
    k.add(sphere(0.02, 8, 6), MAT.paint(0xe9c24a), px, 0.07, pz);
  }
}
function pondBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 12, 12, 1.2);
    const k = new Kit();
    const anim = [];
    const fixtures = [];
    const WY = -0.1;
    let rx = w * 0.42, rz = d * 0.42;
    let pts;
    if (style === 1) { // geometric pond with limestone coping and slab stepping stones
      rx = w * 0.4; rz = d * 0.34;
      pts = roundRectPts(rx * 2, rz * 2, 0.8, 5);
      const coping = shapeXZ(roundRectPts(rx * 2 + 1.0, rz * 2 + 1.0, 1.2, 5));
      coping.holes.push(new THREE.Path(pts.map(([x, z]) => new THREE.Vector2(x, -z))));
      const cg = extrude(coping, 0.08, 0.01, 8);
      cg.rotateX(-PI / 2);
      cg.translate(0, 0.04, 0);
      k.add(cg, lime());
      for (let i = 0; i < 6; i++) { // stepping slabs across the narrow side
        const z = -rz + 0.6 + (i / 5) * (rz * 2 - 1.2);
        k.add(rbox(1.2, 0.12, 0.6, 0.02), MAT.stone('granite'), Math.sin(i * 1.3) * 0.15, WY + 0.1, z, 0, 0.06 * Math.sin(i * 2.1), 0);
        k.add(cyl(0.12, 0.14, 0.6, 10), MAT.concrete(0x55534f), 0, WY - 0.25, z);
      }
      // horsetail reed blocks in the corners
      const reed = MAT.leaf(0x56703a);
      for (const [sx, sz] of [[-1, -1], [1, 1]]) {
        const R = rand(sx * 7 + 50);
        for (let i = 0; i < 60; i++) {
          const x = sx * (rx - 0.6) + (R() - 0.5) * 0.8, z = sz * (rz - 0.5) + (R() - 0.5) * 0.6, hh = 0.6 + R() * 0.5;
          k.add(cyl(0.008, 0.01, hh, 5), reed, x, WY + hh / 2, z);
        }
      }
    } else {
      pts = blobPts(rx, rz, style === 0 ? 11 : 23, 72, 0.1);
      // rim of natural stones
      const st = style === 0 ? rock() : MAT.stone('granite');
      const R = rand(30 + style);
      for (let i = 0; i < pts.length; i += 2) {
        const [x, z] = pts[i];
        const l = Math.hypot(x, z), o = 0.18 + R() * 0.15;
        k.add(boulder(0.45 + R() * 0.35, 100 + i), st, x + (x / l) * o, -0.02, z + (z / l) * o, 0, R() * TAU, 0);
      }
    }
    // liner, floor and water
    k.add(band(pts, WY - 0.65, 0.02), MAT.concrete(0x2e2b25));
    k.add(flat(shapeXZ(pts), WY - 0.65, 8), MAT.concrete(0x3a3528));
    k.mesh(flat(shapeXZ(pts), WY, 12), makeWaterMaterial({ deep: 0x173a2c, shallow: 0x3d6f58, flow: [0.03, 0.01], scale: 2.5, foam: 0.2, opacity: 0.78, depth: 0.6, chop: 0.5, murk: 0.12 })).renderOrder = 2;
    anim.push(koiSchool(k, style === 2 ? 9 : 6, rx, rz, WY - 0.22, 60 + style));
    if (style !== 1) lilies(k, pts, 70 + style, style === 0 ? 10 : 7);

    if (style === 0) { // English garden pond: reeds, marginal plants, flat stepping stones on one side
      for (let i = 0; i < 4; i++) {
        const a = 0.6 + i * 1.6, x = Math.cos(a) * rx * 0.88, z = Math.sin(a) * rz * 0.88;
        foliage(k, x, WY, z, 0.4, 0.9, 40, 80 + i, MAT.leaf(0x5d7a3a), { leafL: 0.5, leafW: 0.035, bend: 0.15 });
      }
      for (let i = 0; i < 4; i++) k.add(boulder(0.5, 120 + i).scale(1.3, 0.35, 1), rock(), rx + 0.9 + i * 0.05, -0.02, -1.4 + i * 0.95, 0, i, 0);
    } else if (style === 2) { // Japanese pond: arched bridge, stone lantern, rock waterfall
      const red = MAT.paint(0x9a2b22, { gloss: 0.4 });
      const span = rz * 1.15;
      for (const sx of [-0.6, 0.6]) {
        const pts3 = [];
        for (let i = 0; i <= 16; i++) { const t = i / 16; pts3.push([sx, 0.15 + Math.sin(t * PI) * 0.55, -span + t * span * 2]); }
        k.add(tube(pts3, 0.07, 48, 8), red, 0, 0, 0);
        for (let i = 1; i < 16; i += 3) { const t = i / 16; k.add(cyl(0.03, 0.03, 0.55, 8), red, sx, 0.42 + Math.sin(t * PI) * 0.55, -span + t * span * 2); }
        const rail = [];
        for (let i = 0; i <= 16; i++) { const t = i / 16; rail.push([sx, 0.7 + Math.sin(t * PI) * 0.55, -span + t * span * 2]); }
        k.add(tube(rail, 0.035, 48, 8), red);
      }
      for (let i = 0; i < 14; i++) {
        const t = (i + 0.5) / 14;
        const y = 0.15 + Math.sin(t * PI) * 0.55, dy = Math.cos(t * PI) * 0.55 * PI / (span * 2);
        k.add(rbox(1.25, 0.05, span * 2 / 14 - 0.02, 0.01), MAT.wood('weathered', { finish: 'matte' }), 0, y + 0.03, -span + t * span * 2, -Math.atan(dy), 0, 0);
      }
      // stone lantern (toro)
      const g = MAT.stone('granite');
      const lx = rx + 0.6, lz = rz * 0.2;
      k.add(rbox(0.5, 0.12, 0.5, 0.03), g, lx, 0.06, lz);
      k.add(cyl(0.09, 0.11, 0.42, 12), g, lx, 0.33, lz);
      k.add(rbox(0.42, 0.08, 0.42, 0.02), g, lx, 0.58, lz);
      k.add(rbox(0.32, 0.24, 0.32, 0.02), g, lx, 0.74, lz);
      const lm = MAT.emissive(0xffc27a, 1.8);
      k.mesh(box(0.16, 0.13, 0.33), lm, lx, 0.74, lz);
      fixtures.push({ position: V(lx, 0.8, lz), color: 0xffc27a, intensity: 1.2, distance: 5, mats: [lm], kind: 'point' });
      k.add(lathe([[0.36, 0], [0.32, 0.06], [0.12, 0.2], [0.04, 0.26], [0, 0.27]], 6), g, lx, 0.86, lz, 0, PI / 6, 0);
      k.add(sphere(0.06, 10, 8), g, lx, 1.15, lz);
      // rock waterfall at the back
      const wx = -rx * 0.3, wz = -rz - 0.3;
      for (let i = 0; i < 7; i++) k.add(boulder(0.55 + (i % 3) * 0.2, 140 + i), g, wx + (i - 3) * 0.45, (i % 2) * 0.35, wz - 0.25 - (i % 3) * 0.2, 0, i, 0);
      k.add(boulder(0.6, 150), g, wx, 0.7, wz - 0.4);
      const fall = noShadow(k.mesh(new THREE.PlaneGeometry(0.7, 0.85), fallMat(), wx, WY + 0.45, wz + 0.15, -0.15));
      fall.renderOrder = 3;
      // a dwarf maple
      rod(k, [rx * -0.75, 0, rz * 0.75], [rx * -0.7, 0.7, rz * 0.72], 0.05, MAT.bark());
      foliage(k, rx * -0.7, 0.55, rz * 0.72, 0.6, 0.55, 140, 160, MAT.leaf(0xa8321e), { leafL: 0.09, leafW: 0.06, bend: 0.2 });
    }
    const animate = (dt, time) => { scrollFall(time); for (const f of anim) f(time); };
    return finish(k.build(), slot, { w, d, h: Math.min(h, 1.2) }, {
      footprint: [rx * 1.7, rz * 1.7], animate, fixtures,
      anchors: { use: { x: 0, y: 0, z: rz + 0.8, yaw: PI } },
    });
  };
}
function pondDamaged(ctx, slot) {
  const { w, d } = dims(slot, 12, 12, 1.2);
  const k = new Kit();
  const rx = w * 0.42, rz = d * 0.42;
  const pts = blobPts(rx, rz, 11, 60, 0.1);
  // silted, half-dry hole with sludge, reeds gone wild and a few tumbled stones
  k.add(band(pts, -0.45, 0.02), MAT.dirty(MAT.concrete(0x3a3326), 0.8));
  k.add(flat(shapeXZ(pts), -0.45, 8), MAT.dirty(MAT.concrete(0x4a3d2c), 0.9));
  k.mesh(flat(shapeXZ(blobPts(rx * 0.55, rz * 0.5, 5, 40, 0.15)), -0.38, 8), makeWaterMaterial({ murk: 0.9, opacity: 0.92, foam: 0, depth: 0.08, flow: [0.005, 0], chop: 0.2 })).renderOrder = 2;
  const R = rand(201);
  for (let i = 0; i < pts.length; i += 5) {
    const [x, z] = pts[i];
    k.add(boulder(0.4 + R() * 0.3, 210 + i), MAT.dirty(rock(), 0.6), x * (0.8 + R() * 0.4), -0.1 - R() * 0.2, z * (0.8 + R() * 0.4), R(), R() * TAU, R());
  }
  for (let i = 0; i < 9; i++) {
    const a = R() * TAU;
    foliage(k, Math.cos(a) * rx * 0.85, -0.3, Math.sin(a) * rz * 0.85, 0.5, 1.1, 30, 230 + i, deadLeaf(), { leafL: 0.5, leafW: 0.03, bend: 0.3 });
  }
  debris(k, rx, rz, 10, 240, rotWood());
  return finish(k.build(), slot, { w, d, h: 1.2 }, { footprint: [rx * 1.7, rz * 1.7] });
}

// ================================================================== flower beds
// params.shape: 'long' (w x d parterre bed) | 'round' (circular bed, d = w).
function bedOutline(slot, w, d) {
  if (slot?.params?.shape === 'round') {
    const r = Math.min(w, d) / 2 - 0.1;
    const pts = [];
    for (let i = 0; i < 64; i++) { const a = (i / 64) * TAU; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
    return { pts, round: true, r, iw: r * 2, id: r * 2 };
  }
  return { pts: roundRectPts(w - 0.2, d - 0.2, 0.6, 5), round: false, iw: w - 0.2, id: d - 0.2 };
}
// Plants scattered inside a bed outline with a margin.
function scatterIn(ol, n, margin, seed) {
  const R = rand(seed);
  const out = [];
  let tries = 0;
  while (out.length < n && tries++ < n * 20) {
    const x = (R() - 0.5) * ol.iw, z = (R() - 0.5) * ol.id;
    if (ol.round ? Math.hypot(x, z) > ol.r - margin : Math.abs(x) > ol.iw / 2 - margin || Math.abs(z) > ol.id / 2 - margin) continue;
    out.push([x, z, R()]);
  }
  return out;
}
function bushGeo(r, seed) {
  const g = boulder(r * 1.6, seed);
  return g;
}
// Box hedge edging along an outline.
function boxEdging(k, ol, hgt, wid) {
  const mat = MAT.leaf(0x2f5a2c);
  if (ol.round) {
    k.add(lathe([[ol.r - wid, 0], [ol.r, 0], [ol.r + 0.02, hgt * 0.6], [ol.r - 0.04, hgt], [ol.r - wid + 0.04, hgt], [ol.r - wid - 0.02, hgt * 0.6], [ol.r - wid, 0]], 64), mat);
  } else {
    const W = ol.iw, D = ol.id;
    for (const [x, z, l, ry] of [[0, D / 2 - wid / 2, W, 0], [0, -D / 2 + wid / 2, W, 0], [W / 2 - wid / 2, 0, D - wid * 2, PI / 2], [-W / 2 + wid / 2, 0, D - wid * 2, PI / 2]]) {
      k.add(soft(l, hgt, wid, { r: Math.min(0.1, wid * 0.4), puff: 0.05 }), mat, x, hgt / 2, z, 0, ry, 0);
    }
  }
}
function flowerBedBuild(style, def) {
  return (ctx, slot, vid) => {
    const { w, d, h } = dims(slot, 14, 7, 1.0);
    const k = new Kit();
    const ol = bedOutline(slot, w, d);
    const bloom = MAT.fabric(bloomHex(vid, def), { weave: 'velvet' });
    const area = ol.round ? PI * ol.r * ol.r : ol.iw * ol.id;
    k.add(flat(shapeXZ(ol.pts), 0.025, 8), soil());
    if (style === 0) { // box-edged parterre with standard roses and a central topiary
      boxEdging(k, ol, 0.38, 0.32);
      if (!ol.round) { // diagonal box knots
        const D = ol.id * 0.42, W = ol.iw * 0.42;
        for (const s of [-1, 1]) {
          const len = Math.hypot(W * 2, D * 2) * 0.9;
          k.add(soft(len, 0.3, 0.26, { r: 0.1 }), MAT.leaf(0x2f5a2c), 0, 0.15, 0, 0, s * Math.atan2(D, W), 0);
        }
      }
      const items = scatterIn(ol, Math.round(area * 1.3), 0.5, 301);
      const bush = bushGeo(0.22, 302), bud = sphere(0.045, 8, 6);
      const leaves = [], buds = [];
      for (const [x, z, r] of items) {
        if (!ol.round && Math.abs(Math.abs(x) / (ol.iw * 0.42) - Math.abs(z) / (ol.id * 0.42)) < 0.12) continue;
        const s = 0.8 + r * 0.5;
        leaves.push({ x, y: 0.35 * s, z, sx: s, sy: s, sz: s, ry: r * 6 });
        const R = rand(Math.floor(r * 1e5));
        for (let i = 0; i < 7; i++) {
          const a = R() * TAU, rr = 0.15 + R() * 0.12;
          buds.push({ x: x + Math.cos(a) * rr * s, y: (0.42 + R() * 0.2) * s, z: z + Math.sin(a) * rr * s, sx: 1, sy: 0.8, sz: 1 });
        }
      }
      instanced(bush, MAT.leaf(0x355f2c), leaves, k.group);
      instanced(bud, bloom, buds, k.group);
      // central topiary cone in an urn
      k.add(lathe([[0, 0], [0.32, 0], [0.38, 0.1], [0.3, 0.2], [0.42, 0.5], [0.46, 0.56], [0, 0.54]], 32), lime());
      k.add(new THREE.ConeGeometry(0.38, 1.0, 24).translate(0, 1.04, 0), MAT.leaf(0x2c5428));
    } else if (style === 1) { // corten-edged drifts of ornamental grasses and alliums
      if (ol.round) k.add(ringSlab(ol.r - 0.012, ol.r + 0.012, -0.05, 0.25, 64), corten());
      else k.add(band(ol.pts, -0.05, 0.2), corten());
      const items = scatterIn(ol, Math.round(area * 2.2), 0.3, 311);
      const blade = new THREE.PlaneGeometry(0.014, 1, 1, 5);
      const bp = blade.attributes.position;
      for (let i = 0; i < bp.count; i++) { const y = bp.getY(i) + 0.5; bp.setXYZ(i, bp.getX(i) * (1 - y * 0.9), y, -y * y * 0.3); }
      blade.computeVertexNormals();
      metreUV(blade);
      const grass = [], stems = [], heads = [];
      for (const [x, z, r] of items) {
        const drift = Math.sin(x * 0.6 + z * 0.9) > 0;
        if (drift) {
          for (let i = 0; i < 7; i++) {
            const a = i * 0.9 + r * 5, hh = 0.45 + r * 0.35;
            grass.push({ x: x + Math.cos(a) * 0.06, y: 0.03, z: z + Math.sin(a) * 0.06, ry: a, sx: 1, sy: hh, sz: hh });
          }
        } else if (r < 0.6) {
          const hh = 0.55 + r * 0.4;
          stems.push({ x, y: 0.03 + hh / 2, z, sy: hh });
          heads.push({ x, y: 0.03 + hh, z });
        } else {
          foliage(k, x, 0.03, z, 0.2, 0.3, 14, Math.floor(r * 999), MAT.leaf(0x6d7d4a), { leafL: 0.14, leafW: 0.05 });
        }
      }
      instanced(blade, MAT.leaf(0xb3a36a), grass, k.group);
      instanced(cyl(0.006, 0.006, 1, 5), MAT.leaf(0x6a7d55), stems, k.group);
      instanced(sphere(0.07, 12, 10), bloom, heads, k.group);
    } else { // raised limestone bed with layered perennials around a bronze urn
      if (ol.round) k.add(ringSlab(ol.r - 0.25, ol.r, 0, 0.45, 64), lime());
      else {
        const ring = shapeXZ(roundRectPts(ol.iw, ol.id, 0.6, 5));
        ring.holes.push(new THREE.Path(roundRectPts(ol.iw - 0.5, ol.id - 0.5, 0.4, 5).map(([x, z]) => new THREE.Vector2(x, -z))));
        const g = extrude(ring, 0.45, 0.02, 8);
        g.rotateX(-PI / 2);
        g.translate(0, 0.225, 0);
        k.add(g, lime());
      }
      k.add(flat(shapeXZ(ol.round ? blobPts(ol.r - 0.25, ol.r - 0.25, 3, 48, 0) : roundRectPts(ol.iw - 0.5, ol.id - 0.5, 0.4, 5)), 0.4, 8), soil());
      const inner = { ...ol, iw: ol.iw - 0.6, id: ol.id - 0.6, r: (ol.r || 0) - 0.3 };
      const items = scatterIn(inner, Math.round(area * 1.4), 0.25, 321);
      const spike = [], spikeStem = [], peony = [], bush = [];
      const lav = MAT.fabric(0x8e7ab8, { weave: 'velvet' });
      for (const [x, z, r] of items) {
        const dist = ol.round ? Math.hypot(x, z) / ol.r : Math.max(Math.abs(x) / (ol.iw / 2), Math.abs(z) / (ol.id / 2));
        if (dist > 0.75) { // lavender edge
          bush.push({ x, y: 0.5, z, sx: 0.8, sy: 0.6, sz: 0.8, ry: r * 6 });
          for (let i = 0; i < 4; i++) spike.push({ x: x + Math.cos(i * 1.6 + r) * 0.1, y: 0.75 + r * 0.08, z: z + Math.sin(i * 1.6 + r) * 0.1, sx: 1, sy: 3, sz: 1, mat: 0 });
        } else if (r < 0.45) { // delphinium spikes
          const hh = 0.6 + r * 0.6;
          spikeStem.push({ x, y: 0.42 + hh / 2, z, sy: hh });
          for (let i = 0; i < 6; i++) peony.push({ x: x + Math.cos(i * 2.4) * 0.04, y: 0.42 + hh * (0.55 + i * 0.075), z: z + Math.sin(i * 2.4) * 0.04, sx: 0.6, sy: 0.6, sz: 0.6 });
        } else { // peony clumps
          bush.push({ x, y: 0.55, z, sx: 1.1, sy: 0.8, sz: 1.1, ry: r * 6 });
          for (let i = 0; i < 3; i++) peony.push({ x: x + Math.cos(i * 2.1 + r) * 0.15, y: 0.72, z: z + Math.sin(i * 2.1 + r) * 0.15, sx: 1.4, sy: 1.1, sz: 1.4 });
        }
      }
      instanced(bushGeo(0.2, 322), MAT.leaf(0x4c6b36), bush, k.group);
      instanced(sphere(0.012, 6, 5), lav, spike, k.group);
      instanced(cyl(0.008, 0.008, 1, 5), MAT.leaf(0x5d7a46), spikeStem, k.group);
      instanced(sphere(0.06, 10, 8), bloom, peony, k.group);
      // bronze urn with trailing ivy
      k.add(lathe([[0, 0], [0.22, 0], [0.26, 0.08], [0.2, 0.16], [0.36, 0.42], [0.44, 0.58], [0.46, 0.64], [0, 0.6]], 40), MAT.metal('bronze'), 0, 0.4, 0);
      foliage(k, 0, 1.0, 0, 0.42, 0.25, 70, 330, MAT.leaf(0x3a6b33), { leafL: 0.08, leafW: 0.05 });
      flowers(k, 0, 1.14, 0, 0.32, 14, 331, MAT.fabric(0xf4f0e8, { weave: 'cotton' }), MAT.paint(0xe1b64d));
    }
    return finish(k.build(), slot, { w: ol.iw + 0.2, d: ol.id + 0.2, h: Math.min(h, 1.0) }, {
      footprint: [ol.iw * 0.92, ol.id * 0.92],
      anchors: { use: { x: 0, y: 0, z: ol.id / 2 + 0.45, yaw: PI } },
    });
  };
}
function flowerBedDamaged(ctx, slot) {
  const { w, d } = dims(slot, 14, 7, 1.0);
  const k = new Kit();
  const ol = bedOutline(slot, w, d);
  k.add(flat(shapeXZ(ol.pts), 0.02, 8), MAT.dirty(soil(), 0.7));
  // gappy dead box edging
  const R = rand(341);
  const edge = MAT.dirty(MAT.leaf(0x7c6d3e), 0.5);
  for (let i = 0; i < ol.pts.length; i += 2) {
    if (R() < 0.35) continue;
    const [x, z] = ol.pts[i];
    k.add(boulder(0.25 + R() * 0.15, 350 + i), edge, x, 0.08, z, 0, R() * TAU, 0);
  }
  const area = ol.round ? PI * ol.r * ol.r : ol.iw * ol.id;
  const items = scatterIn(ol, Math.round(area * 0.8), 0.3, 342);
  for (const [x, z, r] of items) {
    if (r < 0.5) foliage(k, x, 0.02, z, 0.18, 0.4 + r * 0.6, 8, Math.floor(r * 1e4), deadLeaf(), { leafL: 0.25, leafW: 0.03, bend: 0.4 });
    else if (r < 0.62) rod(k, [x, 0, z], [x + (r - 0.56) * 2, 0.5 + r * 0.4, z], 0.006, MAT.bark(), 5);
  }
  debris(k, ol.iw * 0.8, ol.id * 0.8, 6, 343, rotWood());
  return finish(k.build(), slot, { w: ol.iw + 0.2, d: ol.id + 0.2, h: 1.0 }, { footprint: [ol.iw * 0.92, ol.id * 0.92] });
}

// ================================================================== herb & vegetable garden
// Front path strip along +Z (local z = d/2 - 1 .. d/2) where the gardener stands.
function herbPlants(k, x, z, w, d, seed, kind) {
  const R = rand(seed);
  if (kind === 'herb') {
    for (let i = 0; i < Math.round(w * d * 9); i++) {
      const px = x + (R() - 0.5) * (w - 0.15), pz = z + (R() - 0.5) * (d - 0.15);
      foliage(k, px, 0, pz, 0.1, 0.15 + R() * 0.12, 8, seed * 13 + i, MAT.leaf(R() < 0.5 ? 0x5f7f45 : 0x7f9363), { leafL: 0.06, leafW: 0.025 });
    }
  } else if (kind === 'cabbage') {
    for (let ix = 0; ix < Math.floor(w / 0.45); ix++) for (let iz = 0; iz < Math.floor(d / 0.45); iz++) {
      const px = x - w / 2 + 0.22 + ix * 0.45, pz = z - d / 2 + 0.22 + iz * 0.45;
      k.add(sphere(0.13, 14, 10), MAT.leaf(0x7d9a6a), px, 0.1, pz, 0, R() * 6, 0, [1, 0.85, 1]);
      foliage(k, px, 0.02, pz, 0.15, 0.12, 6, seed + ix * 7 + iz, MAT.leaf(0x6b8a5a), { leafL: 0.14, leafW: 0.1, bend: 0.4 });
    }
  } else if (kind === 'tomato') {
    for (let i = 0; i < Math.max(2, Math.floor(w / 0.5)); i++) {
      const px = x - w / 2 + 0.25 + i * 0.5;
      rod(k, [px, 0, z], [px, 1.05, z], 0.01, MAT.wood('ash'), 6);
      foliage(k, px, 0.1, z, 0.18, 0.8, 36, seed + i, MAT.leaf(0x4d7a3a), { leafL: 0.09, leafW: 0.05 });
      for (let j = 0; j < 6; j++) k.add(sphere(0.03, 10, 8), MAT.plastic(j % 3 ? 0xc8321f : 0xe8a03a, { gloss: 0.6 }), px + (R() - 0.5) * 0.2, 0.35 + R() * 0.5, z + (R() - 0.5) * 0.2);
    }
  } else { // lettuce rows
    for (let i = 0; i < Math.round(w * d * 4); i++) {
      const px = x + (R() - 0.5) * (w - 0.2), pz = z + (R() - 0.5) * (d - 0.2);
      foliage(k, px, 0, pz, 0.08, 0.1, 9, seed * 5 + i, MAT.leaf(R() < 0.3 ? 0x8a3a4a : 0x9bbf6a), { leafL: 0.09, leafW: 0.07, bend: 0.4 });
    }
  }
}
function herbBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 8, 6, 1.2);
    const k = new Kit();
    const front = d / 2 - 1.0; // beds end here; path in front
    const backD = d - 1.0; // depth available for beds (z from -d/2 to front)
    const cz = -d / 2 + backD / 2;
    k.add(box(w, 0.04, d), MAT.dirty(MAT.stone('flagstone'), 0.2), 0, 0.02, 0);
    if (style === 0) { // four oak raised beds around a stone sundial
      const bw = (w - 1.2) / 2, bd = (backD - 1.0) / 2;
      const kinds = ['herb', 'lettuce', 'cabbage', 'herb'];
      let n = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = sx * (bw / 2 + 0.3), z = cz + sz * (bd / 2 + 0.25);
        k.add(rbox(bw, 0.4, bd, 0.02), oak(), x, 0.2, z);
        k.add(box(bw - 0.1, 0.02, bd - 0.1), soil(), x, 0.41, z);
        const g = k.pivot(0, 0.4, 0);
        const kk = new Kit();
        herbPlants(kk, x, z, bw - 0.1, bd - 0.1, 500 + n, kinds[n++]);
        g.add(kk.build());
      }
      k.add(lathe([[0, 0], [0.3, 0], [0.3, 0.08], [0.16, 0.14], [0.12, 0.8], [0.25, 0.86], [0.25, 0.92], [0, 0.92]], 24), lime(), 0, 0, cz);
      k.add(cyl(0.22, 0.22, 0.01, 32), MAT.metal('bronze'), 0, 0.93, cz);
      k.add(extrude([[0, 0], [0.18, 0], [0, 0.16]], 0.01, 0.002), MAT.metal('bronze'), 0, 0.93, cz, 0, PI / 2, 0);
      // watering can and trug by the path
      k.add(cyl(0.1, 0.11, 0.24, 20), MAT.metal('brushedSteel'), w / 2 - 0.5, 0.12, front + 0.4);
      rod(k, [w / 2 - 0.42, 0.1, front + 0.4], [w / 2 - 0.2, 0.26, front + 0.4], 0.012, MAT.metal('brushedSteel'));
    } else if (style === 1) { // corten raised troughs in rows with a drip line
      const rows = 3, rd = (backD - 0.4 - (rows - 1) * 0.6) / rows;
      const kinds = ['tomato', 'lettuce', 'herb'];
      for (let i = 0; i < rows; i++) {
        const z = -d / 2 + 0.2 + rd / 2 + i * (rd + 0.6);
        const tw = w - 0.8;
        k.add(band(roundRectPts(tw, rd, 0.04, 2), 0, 0.6), corten(), 0, 0, z);
        k.add(box(tw - 0.04, 0.02, rd - 0.04), soil(), 0, 0.57, z);
        const g = k.pivot(0, 0.58, 0);
        const kk = new Kit();
        herbPlants(kk, 0, z, tw - 0.2, rd - 0.1, 520 + i, kinds[i]);
        g.add(kk.build());
        k.add(cyl(0.008, 0.008, tw - 0.2, 6), MAT.rubber(0x1c1c1c), 0, 0.6, z + rd * 0.25, 0, 0, PI / 2);
      }
      // gravel between rows
      k.add(box(w - 0.4, 0.03, backD - 0.2), MAT.stone('limestone'), 0, 0.045, cz);
    } else { // brick raised beds, cold frame, potting bench and water butt
      const brick = MAT.tile('terracotta');
      const bw = w * 0.36, bd = backD - 0.6;
      for (const sx of [-1, 1]) {
        const x = sx * (w / 2 - 0.3 - bw / 2);
        k.add(rbox(bw, 0.55, bd, 0.02), brick, x, 0.275, cz);
        k.add(rbox(bw + 0.08, 0.05, bd + 0.08, 0.01), lime(), x, 0.575, cz);
        k.add(box(bw - 0.1, 0.02, bd - 0.1), soil(), x, 0.59, cz);
        const g = k.pivot(0, 0.6, 0);
        const kk = new Kit();
        herbPlants(kk, x, cz - bd * 0.25, bw - 0.2, bd * 0.45, 540 + sx, sx > 0 ? 'herb' : 'cabbage');
        herbPlants(kk, x, cz + bd * 0.25, bw - 0.2, bd * 0.4, 545 + sx, sx > 0 ? 'lettuce' : 'tomato');
        g.add(kk.build());
      }
      // cold frame (glass lid) in the middle back
      const fx = 0, fz = -d / 2 + 0.6;
      k.add(rbox(1.4, 0.35, 0.9, 0.01), teak(), fx, 0.175, fz);
      k.add(box(1.36, 0.01, 0.86), MAT.glass({ tint: 0xe8f2f0, opacity: 0.3 }), fx, 0.42, fz + 0.02, 0.22, 0, 0);
      // potting bench
      const bx = 0, bz = cz + 0.6;
      k.add(rbox(1.4, 0.05, 0.55, 0.01), teak(), bx, 0.85, bz);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(box(0.05, 0.85, 0.05), teak(), bx + sx * 0.64, 0.425, bz + sz * 0.23);
      k.add(rbox(1.36, 0.03, 0.5, 0.01), teak(), bx, 0.25, bz);
      for (let i = 0; i < 5; i++) k.add(lathe([[0, 0], [0.05, 0], [0.07, 0.11], [0.075, 0.12], [0, 0.11]], 16), MAT.concrete(0xb8673f), bx - 0.5 + i * 0.22, 0.875, bz - 0.1);
      foliage(k, bx - 0.5, 0.98, bz - 0.1, 0.08, 0.15, 10, 560, MAT.leaf(0x4f7a3a), { leafL: 0.07, leafW: 0.03 });
      // water butt
      k.add(cyl(0.3, 0.28, 0.9, 24), MAT.wood('oak'), w / 2 - 0.4, 0.45, front + 0.5);
      for (const y of [0.2, 0.7]) k.add(torus(0.305, 0.015, 6, 32), MAT.metal('blackSteel'), w / 2 - 0.4, y, front + 0.5, PI / 2);
    }
    return finish(k.build(), slot, { w, d, h: Math.min(h, 1.2) }, {
      anchors: { use: { x: 0, y: 0, z: front + 0.45, yaw: PI } },
    });
  };
}
function herbDamaged(ctx, slot) {
  const { w, d } = dims(slot, 8, 6, 1.2);
  const k = new Kit();
  const front = d / 2 - 1.0;
  const R = rand(601);
  k.add(box(w, 0.03, d), MAT.dirty(soil(), 0.8), 0, 0.015, 0);
  // collapsed rotten bed frames
  for (let i = 0; i < 4; i++) {
    const x = (i % 2 ? 1 : -1) * w * 0.24, z = (i < 2 ? -1 : 1) * d * 0.18 - 0.4;
    k.add(rbox(w * 0.38, 0.06, 0.06, 0.01), rotWood(), x, 0.05, z - 0.9, R() * 0.2, R() * 0.3, 0.3);
    k.add(rbox(w * 0.38, 0.06, 0.06, 0.01), rotWood(), x, 0.15, z + 0.9, 0, -R() * 0.2, 0);
    k.add(rbox(0.06, 0.25, 1.8, 0.01), rotWood(), x + w * 0.19, 0.12, z, 0, 0, 0.5);
  }
  // broken trellis and overgrowth
  for (let i = 0; i < 5; i++) rod(k, [-w * 0.3 + i * 0.4, 0, -d / 2 + 0.3], [-w * 0.3 + i * 0.4 + 0.3, 1.0 - i * 0.12, -d / 2 + 0.45], 0.012, rotWood(), 6);
  weeds(k, w * 0.9, (front + d / 2) * 0.9, 34, 610, deadLeaf(), 0.8);
  weeds(k, w * 0.9, d * 0.6, 14, 611, MAT.leaf(0x6f7a3c), 0.5);
  k.add(cyl(0.1, 0.11, 0.24, 16), MAT.dirty(MAT.metal('brushedSteel'), 0.9), w / 2 - 0.6, 0.1, front + 0.3, PI / 2, 0, 0.3);
  return finish(k.build(), slot, { w, d, h: 1.2 }, { anchors: { use: { x: 0, y: 0, z: front + 0.45, yaw: PI } } });
}

// ================================================================== carport (3 bays)
// Cars park at local x = -8, 0, +8 (world 49, 57, 65) facing +Z; posts stand
// between and behind the bays only, so no collider (cars drive in and out).
function carportBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 26, 7, 3.4);
    const k = new Kit();
    const postX = [-w / 2 + 0.3, -4, 4, w / 2 - 0.3];
    const zb = -d / 2 + 0.25, zf = d / 2 - 0.25;
    const H = Math.min(h, 3.4);
    const fixtures = [];
    const lights = [];
    if (style === 0) { // oak frame with a slate pitched roof
      const o = oak();
      const eave = H - 0.75;
      for (const x of postX) for (const z of [zb, zf]) {
        k.add(rbox(0.22, eave, 0.22, 0.02), o, x, eave / 2, z);
        k.add(rbox(0.36, 0.3, 0.36, 0.03), lime(), x, 0.15, z);
        for (const s of [-1, 1]) beam(k, [x, eave - 0.55, z], [x + (Math.abs(x) < w / 2 - 1 ? s * 0.6 : (x < 0 ? 0.6 : -0.6)), eave, z], 0.1, 0.12, o);
      }
      for (const z of [zb, zf]) k.add(rbox(w, 0.28, 0.24, 0.02), o, 0, eave + 0.14, z);
      // trusses + ridge
      for (const x of postX) {
        beam(k, [x, eave + 0.28, zb - 0.3], [x, H - 0.1, 0], 0.12, 0.18, o);
        beam(k, [x, eave + 0.28, zf + 0.3], [x, H - 0.1, 0], 0.12, 0.18, o);
        k.add(rbox(0.12, 0.16, d - 0.4, 0.01), o, x, eave + 0.36, 0);
      }
      k.add(rbox(w + 0.2, 0.2, 0.16, 0.02), o, 0, H - 0.08, 0);
      const slope = Math.atan2(H - eave - 0.1, d / 2 + 0.3);
      const run = Math.hypot(H - eave - 0.1, d / 2 + 0.3) + 0.15;
      for (const s of [-1, 1]) {
        k.add(box(w + 0.5, 0.06, run), MAT.stone('slate'), 0, eave + 0.32 + (H - eave - 0.1) / 2 + 0.05, s * ((d / 2 + 0.3) / 2), s * slope, 0, 0);
      }
      for (const x of [-8, 0, 8]) {
        const lm = MAT.emissive(0xffd9a8, 2.0);
        k.mesh(lathe([[0, 0], [0.18, 0], [0.12, 0.14], [0, 0.16]], 16), lm, x, eave + 0.05, 0, PI, 0, 0);
        lights.push({ x, y: eave - 0.1, lm });
      }
    } else if (style === 1) { // cantilevered flat steel canopy on back posts
      const st = steel();
      const top = H - 0.3;
      for (const x of postX) k.add(rbox(0.2, top, 0.3, 0.02), st, x, top / 2, zb);
      k.add(rbox(w + 0.4, 0.22, 0.4, 0.02), st, 0, top + 0.11, zb);
      for (const x of postX) beam(k, [x, top + 0.11, zb], [x, top + 0.02, d / 2 + 0.2], 0.16, 0.22, st);
      k.add(rbox(w + 0.6, 0.12, d + 0.6, 0.03), MAT.metal('aluminium'), 0, top + 0.3, 0.1);
      k.add(box(w + 0.4, 0.02, d + 0.4), MAT.paint(0xeeece6), 0, top + 0.235, 0.1);
      const strip = MAT.emissive(0xfff2dc, 2.4);
      k.mesh(box(w, 0.02, 0.05), strip, 0, top + 0.22, d / 2 - 0.2);
      for (const x of [-8, 0, 8]) lights.push({ x, y: top, lm: strip });
      // slatted back screen
      for (let i = 0; i < 60; i++) k.add(box(0.06, top - 0.2, 0.04), teak(), -w / 2 + 0.4 + i * ((w - 0.8) / 59), (top - 0.2) / 2 + 0.1, zb - 0.22);
    } else { // stone back wall, timber-slat ceiling, sedum green roof, EV chargers
      const sand = MAT.stone('sandstone');
      const top = H - 0.4;
      k.add(rbox(w, top, 0.4, 0.02), sand, 0, top / 2, zb - 0.05);
      for (const x of postX) if (Math.abs(x) < w / 2 - 1) k.add(cyl(0.12, 0.12, top, 20), MAT.metal('bronze'), x, top / 2, zf);
      for (const x of [postX[0], postX[3]]) k.add(rbox(0.5, top, 0.5, 0.02), sand, x, top / 2, zf);
      k.add(rbox(w + 0.4, 0.35, d + 0.5, 0.03), MAT.concrete(0x8d8a84), 0, top + 0.175, 0);
      k.add(soft(w + 0.1, 0.12, d + 0.2, { r: 0.05, puff: 0.15 }), MAT.leaf(0x6f8a3c), 0, top + 0.4, 0);
      const R = rand(701);
      for (let i = 0; i < 120; i++) k.add(sphere(0.06, 6, 4), MAT.leaf(R() < 0.3 ? 0xb8603a : 0x8aa04a), (R() - 0.5) * w, top + 0.45, (R() - 0.5) * d, 0, 0, 0, [1.4, 0.5, 1.4]);
      for (let i = 0; i < 38; i++) k.add(box(w, 0.04, 0.08), teak(), 0, top - 0.02, -d / 2 + 0.2 + i * ((d - 0.4) / 37));
      const ev = MAT.emissive(0x7fe0b0, 1.6);
      for (const x of [-8, 0, 8]) {
        k.add(rbox(0.32, 0.55, 0.14, 0.03), MAT.paint(0xf2f1ee, { gloss: 0.5 }), x + 1.6, 1.15, zb + 0.22);
        k.mesh(box(0.2, 0.02, 0.01), ev, x + 1.6, 1.3, zb + 0.295);
        const cbl = [[x + 1.6, 0.95, zb + 0.3], [x + 1.7, 0.6, zb + 0.4], [x + 1.6, 0.45, zb + 0.32]];
        k.add(tube(cbl, 0.012, 20, 6), MAT.rubber(0x1c1c1c));
        const lm = MAT.emissive(0xffe2b8, 2.2);
        k.mesh(cyl(0.12, 0.12, 0.02, 20), lm, x, top - 0.05, 0);
        lights.push({ x, y: top - 0.15, lm });
      }
      k.add(new THREE.PlaneGeometry(3, 0.25), MAT.metal('bronze'), 0, top - 0.6, zb + 0.16);
    }
    for (const l of lights) fixtures.push({ position: V(l.x, l.y, 0), color: 0xffe2b8, intensity: 4, distance: 9, mats: [l.lm], kind: 'point' });
    return finish(k.build(), slot, { w, d, h: H }, { fixtures });
  };
}
function carportDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 26, 7, 3.4);
  const k = new Kit();
  const rs = MAT.dirty(MAT.metal('blackSteel'), 0.95);
  const H = Math.min(h, 3.2) - 0.3;
  const zb = -d / 2 + 0.25, zf = d / 2 - 0.25;
  const R = rand(711);
  const posts = [-w / 2 + 0.3, -4, 4, w / 2 - 0.3];
  posts.forEach((x, i) => {
    for (const z of [zb, zf]) {
      const lean = i === 2 && z === zf ? 0.18 : (R() - 0.5) * 0.05;
      k.add(box(0.12, H, 0.12), rs, x, H / 2, z, lean, 0, (R() - 0.5) * 0.04);
    }
  });
  k.add(box(w * 0.6, 0.1, 0.1), rs, -w * 0.2, H, zb);
  k.add(box(w * 0.45, 0.1, 0.1), rs, w * 0.22, H - 0.25, zf, 0, 0, 0.04);
  // sagging, torn tarp over half the bays
  const tarp = new THREE.PlaneGeometry(w * 0.55, d, 24, 8);
  const tp = tarp.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), y = tp.getY(i);
    tp.setZ(i, -0.6 * Math.sin((y / d + 0.5) * PI) - 0.15 * Math.sin(x * 1.3));
  }
  tarp.computeVertexNormals();
  k.add(metreUV(tarp), MAT.dirty(MAT.fabric(0x4f6a7a, { weave: 'cotton' }), 0.8), -w * 0.22, H - 0.05, 0, PI / 2, 0, 0);
  for (let i = 0; i < 5; i++) k.add(box(1.2, 0.02, 0.8), MAT.dirty(MAT.metal('aluminium'), 0.8), (R() - 0.2) * w * 0.6, 0.03, (R() - 0.5) * d, 0, R() * TAU, (R() - 0.5) * 0.2);
  weeds(k, w * 0.9, 1.0, 10, 720, deadLeaf(), 0.6);
  debris(k, w * 0.8, d * 0.6, 14, 721, rotWood());
  return finish(k.build(), slot, { w, d, h: H + 0.2 }, {});
}

// ================================================================== boat dock
// Origin at the deck centre at deck height (slot.y = outdoor.dock.y); local +Z
// points out over the river (slot rot 180). The walkable deck surface is a
// ground rect registered by the outdoor module, so planks top out at y = 0.
function dockBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 4, 10.5, 1.2);
    const pd = slot?.params?.pileDepth ?? 3.2;
    const k = new Kit();
    const fixtures = [];
    const deck = style === 0 ? MAT.wood('weathered', { finish: 'matte' }) : style === 1 ? MAT.wood('smokedOak', { finish: 'matte' }) : teak();
    const frame = style === 1 ? steel() : MAT.wood('weathered', { finish: 'matte' });
    // joists and bearers under the boards
    for (const x of [-w / 2 + 0.2, 0, w / 2 - 0.2]) k.add(box(0.1, 0.18, d), frame, x, -0.14, 0);
    // boards across the dock
    const bw = style === 1 ? 0.14 : 0.18, gap = style === 1 ? 0.006 : 0.012;
    const n = Math.floor(d / (bw + gap));
    for (let i = 0; i < n; i++) {
      const z = -d / 2 + (i + 0.5) * (d / n);
      k.add(rbox(w, 0.04, bw, 0.006), deck, 0, -0.02, z, 0, (style === 0 ? Math.sin(i * 7.1) * 0.004 : 0), 0);
    }
    // piles
    const pileMat = style === 1 ? MAT.metal('gunmetal') : MAT.dirty(MAT.wood('weathered'), 0.4);
    const piles = [];
    for (let z = -d / 2 + 0.3; z <= d / 2 - 0.2; z += 2.5) piles.push(z);
    for (const z of piles) for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - 0.05);
      const top = style === 0 ? 0.75 : style === 1 ? 0.05 : 0.6;
      k.add(cyl(0.12, 0.13, pd + top, 16), pileMat, x, (top - pd) / 2, z);
      if (style === 0) k.add(torus(0.13, 0.025, 6, 20), MAT.fabric(0xcbbd9e, { weave: 'wool' }), x, 0.45, z, PI / 2);
      if (style === 2) k.add(cyl(0.135, 0.135, 0.06, 16), MAT.metal('brass'), x, top + 0.02, z);
    }
    if (style === 0) { // rope rail between the posts, cleats, lantern post at the end
      for (const sx of [-1, 1]) for (let i = 0; i < piles.length - 1; i++) {
        const x = sx * (w / 2 - 0.05), z0 = piles[i], z1 = piles[i + 1];
        k.add(tube([[x, 0.62, z0], [x, 0.5, (z0 + z1) / 2], [x, 0.62, z1]], 0.018, 20, 6), MAT.fabric(0xcbbd9e, { weave: 'wool' }));
      }
      const lp = k.pivot(-w / 2 + 0.2, 0, d / 2 - 0.2);
      const kk = new Kit();
      kk.add(rbox(0.12, 1.15, 0.12, 0.01), MAT.wood('weathered'), 0, 0.575, 0);
      kk.add(rbox(0.22, 0.28, 0.22, 0.01), MAT.metal('blackSteel'), 0, 1.3, 0);
      const lm = MAT.emissive(0xffb867, 1.8);
      kk.mesh(box(0.16, 0.2, 0.16), lm, 0, 1.3, 0);
      lp.add(kk.build());
      fixtures.push({ position: V(-w / 2 + 0.2, 1.3, d / 2 - 0.2), color: 0xffb867, intensity: 2.5, distance: 8, mats: [lm], kind: 'point' });
    } else if (style === 1) { // flush steel edge, recessed LED step lights, stainless cleats, ladder
      for (const sx of [-1, 1]) k.add(box(0.03, 0.12, d), MAT.metal('brushedSteel'), sx * (w / 2 + 0.015), -0.06, 0);
      const led = MAT.emissive(0xdff2ff, 2.2);
      for (let z = -d / 2 + 1; z < d / 2; z += 1.5) for (const sx of [-1, 1]) k.mesh(box(0.08, 0.01, 0.03), led, sx * (w / 2 - 0.12), 0.003, z);
      fixtures.push({ position: V(0, 0.3, d / 4), color: 0xdff2ff, intensity: 1.8, distance: 7, mats: [led], kind: 'point' });
      for (const sx of [-1, 1]) {
        rod(k, [sx * 0.35, 0, d / 2 + 0.05], [sx * 0.35, -1.4, d / 2 + 0.05], 0.018, MAT.metal('chrome'));
        rod(k, [sx * 0.35, 0, d / 2 + 0.05], [sx * 0.35, 0.7, d / 2 - 0.15], 0.018, MAT.metal('chrome'));
      }
      for (let i = 1; i < 5; i++) rod(k, [-0.35, -i * 0.3, d / 2 + 0.05], [0.35, -i * 0.3, d / 2 + 0.05], 0.015, MAT.metal('chrome'));
    } else { // teak deck with white posts, brass cleats, rope coils, bench at the end
      const white = MAT.paint(0xf2f1ee, { gloss: 0.5 });
      for (const sx of [-1, 1]) {
        k.add(rbox(0.12, 0.06, d, 0.01), white, sx * (w / 2 - 0.06), 0.03, 0);
        for (const z of piles) k.add(rbox(0.12, 0.6, 0.12, 0.02), white, sx * (w / 2 - 0.06), 0.3, z + 0.12);
      }
      const r = MAT.fabric(0xe9e3d6, { weave: 'wool' });
      for (let i = 0; i < 3; i++) k.add(torus(0.18 - i * 0.04, 0.022, 6, 24), r, w / 2 - 0.5, 0.025 + i * 0.03, d / 2 - 1.2, PI / 2);
      // bench across the end
      k.add(rbox(w - 1.2, 0.05, 0.42, 0.01), teak(), 0, 0.45, d / 2 - 0.45);
      for (const sx of [-1, 1]) k.add(rbox(0.06, 0.43, 0.38, 0.01), teak(), sx * (w / 2 - 0.8), 0.215, d / 2 - 0.45);
      const lm = MAT.emissive(0xffd9a8, 1.6);
      for (const sx of [-1, 1]) k.mesh(cyl(0.05, 0.05, 0.05, 12), lm, sx * (w / 2 - 0.06), 0.63, d / 2 - 0.1);
      fixtures.push({ position: V(0, 0.8, d / 2 - 0.3), color: 0xffd9a8, intensity: 2.2, distance: 7, mats: [lm], kind: 'point' });
    }
    // mooring cleats on the boat side (east = local -x)
    for (const z of [d / 2 - 1.0, d / 2 - 3.5]) {
      k.add(rbox(0.3, 0.05, 0.08, 0.02), style === 2 ? MAT.metal('brass') : MAT.metal('brushedSteel'), -w / 2 + 0.2, 0.04, z, 0, PI / 2, 0);
      k.add(cyl(0.03, 0.03, 0.06, 8), MAT.metal('brushedSteel'), -w / 2 + 0.2, 0.03, z);
    }
    return finish(k.build(), slot, { w, d, h: Math.min(h, 1.2) }, {
      fixtures,
      anchors: { fish: { x: w / 2 - 0.8, y: 0, z: d / 2 - 0.5, yaw: 0 }, use: { x: 0, y: 0, z: d / 2 - 0.8, yaw: 0 } },
    });
  };
}
function dockDamaged(ctx, slot) {
  const { w, d } = dims(slot, 4, 10.5, 1.2);
  const pd = slot?.params?.pileDepth ?? 3.2;
  const k = new Kit();
  const rot = rotWood();
  const R = rand(801);
  for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) k.add(box(0.1, 0.16, d), rot, x, -0.14, 0, 0, 0, (R() - 0.5) * 0.04);
  const n = Math.floor(d / 0.2);
  for (let i = 0; i < n; i++) {
    if (R() < 0.18) continue; // missing boards
    const z = -d / 2 + (i + 0.5) * (d / n);
    const broken = R() < 0.15;
    k.add(rbox(broken ? w * 0.55 : w, 0.035, 0.17, 0.006), rot, broken ? (R() < 0.5 ? -1 : 1) * w * 0.22 : 0, -0.03 - R() * 0.02, z, (R() - 0.5) * 0.06, (R() - 0.5) * 0.05, (R() - 0.5) * 0.08);
  }
  for (let z = -d / 2 + 0.3; z <= d / 2 - 0.2; z += 2.5) for (const sx of [-1, 1]) {
    k.add(cyl(0.11, 0.13, pd + 0.4, 12), MAT.dirty(MAT.wood('weathered'), 0.95), sx * (w / 2 - 0.05), (0.4 - pd) / 2, z, (R() - 0.5) * 0.1, 0, (R() - 0.5) * 0.12);
  }
  k.add(tube([[-w / 2, 0.3, d / 2 - 2], [-w / 2 - 0.2, -0.3, d / 2 - 1.2], [-w / 2 - 0.4, -0.85, d / 2 - 0.6]], 0.02, 20, 6), MAT.dirty(MAT.fabric(0xcbbd9e, { weave: 'wool' }), 0.9));
  debris(k, w * 0.8, d * 0.8, 10, 802, rot);
  return finish(k.build(), slot, { w, d, h: 1.2 }, {
    anchors: { fish: { x: w / 2 - 0.8, y: 0, z: d / 2 - 0.5, yaw: 0 } },
  });
}

// ================================================================== catalog
export default {
  fountain: {
    label: 'Fountain',
    damaged: fountainDamaged,
    options: [
      { id: 'fountain-tiered', name: 'Classical Tiered Fountain', style: 'Classic', theme: 'classic', material: 'Carved limestone', color: 'Limestone', colorHex: '#d8cfbd',
        description: 'Two-tier limestone fountain with water curtains falling from each bowl.', build: fountainBuild(0) },
      { id: 'fountain-jets', name: 'Granite Jet Fountain', style: 'Modern', theme: 'modern', material: 'Flamed granite, nero marble sphere, steel nozzles', color: 'Graphite', colorHex: '#4a4d52',
        description: 'Low reflecting basin with a ring of dancing jets around a polished black sphere.', build: fountainBuild(1) },
      { id: 'fountain-bronze', name: 'Bronze Sculpture Fountain', style: 'Luxury', theme: 'contemporary', material: 'Travertine basin, bronze sculpture, brass nozzles', color: 'Bronze', colorHex: '#9c6b3e',
        description: 'Arching jets meet over a twisting bronze sculpture, lit from below at night.', build: fountainBuild(2) },
    ],
  },
  pond: {
    label: 'Koi Pond',
    damaged: pondDamaged,
    options: [
      { id: 'pond-natural', name: 'Natural Garden Pond', style: 'Classic', theme: 'classic', material: 'River stone edging, water lilies, reeds', color: 'Moss', colorHex: '#3d6f58',
        description: 'Informal pond ringed with river stones, water lilies and koi.', build: pondBuild(0) },
      { id: 'pond-geometric', name: 'Geometric Reflecting Pond', style: 'Modern', theme: 'minimal', material: 'Limestone coping, granite stepping slabs', color: 'Limestone', colorHex: '#d8cfbd',
        description: 'Crisp rounded-rectangle pond with floating stepping slabs and horsetail reeds.', build: pondBuild(1) },
      { id: 'pond-japanese', name: 'Japanese Koi Garden', style: 'Luxury', theme: 'contemporary', material: 'Granite rocks, lacquered bridge, stone lantern', color: 'Lacquer red', colorHex: '#9a2b22',
        description: 'Koi pond with an arched red bridge, rock waterfall, stone lantern and a dwarf maple.', build: pondBuild(2) },
    ],
  },
  flowerBed: {
    label: 'Flower Bed',
    damaged: flowerBedDamaged,
    options: [
      { id: 'bed-parterre', name: 'Box Parterre with Roses', style: 'Classic', theme: 'classic', material: 'Clipped box hedging, standard roses', color: 'Rose red', colorHex: '#b8323f',
        description: 'Formal box-edged parterre planted with roses around a clipped topiary.', variants: BLOOM_VARIANTS, build: flowerBedBuild(0, '#b8323f') },
      { id: 'bed-prairie', name: 'Corten Prairie Planting', style: 'Modern', theme: 'modern', material: 'Corten steel edging, ornamental grasses, alliums', color: 'Lavender', colorHex: '#8e7ab8',
        description: 'Drifts of feathery grasses and globe alliums inside a weathered steel edge.', variants: BLOOM_VARIANTS, build: flowerBedBuild(1, '#8e7ab8') },
      { id: 'bed-raised', name: 'Raised Perennial Border', style: 'Luxury', theme: 'warm', material: 'Limestone raised bed, peonies, delphiniums, bronze urn', color: 'Blush pink', colorHex: '#e7a0b0',
        description: 'Layered peonies, delphiniums and lavender in a limestone bed around a bronze urn.', variants: BLOOM_VARIANTS, build: flowerBedBuild(2, '#e7a0b0') },
    ],
  },
  herbGarden: {
    label: 'Herb & Vegetable Garden',
    damaged: herbDamaged,
    options: [
      { id: 'herbs-potager', name: 'Oak Potager & Sundial', style: 'Classic', theme: 'classic', material: 'Oak raised beds, limestone sundial', color: 'Oak', colorHex: '#b48a5a',
        description: 'Four oak raised beds of herbs and salads around a bronze sundial.', build: herbBuild(0) },
      { id: 'herbs-troughs', name: 'Corten Kitchen Troughs', style: 'Modern', theme: 'modern', material: 'Corten steel troughs, drip irrigation', color: 'Rust', colorHex: '#9a5a3a',
        description: 'Rows of tall steel troughs with tomatoes, lettuces and herbs on a drip line.', build: herbBuild(1) },
      { id: 'herbs-walled', name: 'Brick Kitchen Garden', style: 'Luxury', theme: 'warm', material: 'Brick beds, teak potting bench, cold frame', color: 'Terracotta', colorHex: '#b8673f',
        description: 'Brick raised beds with a glass cold frame, potting bench and oak water butt.', build: herbBuild(2) },
    ],
  },
  carport: {
    label: 'Carport',
    damaged: carportDamaged,
    options: [
      { id: 'carport-oak', name: 'Oak Frame Carport', style: 'Classic', theme: 'classic', material: 'Green oak frame, slate roof', color: 'Oak', colorHex: '#b48a5a',
        description: 'Pegged oak frame with braced posts under a pitched slate roof.', build: carportBuild(0) },
      { id: 'carport-canopy', name: 'Cantilever Steel Canopy', style: 'Modern', theme: 'modern', material: 'Graphite steel, aluminium roof, teak screen', color: 'Graphite', colorHex: '#2b2c2e',
        description: 'Flat cantilevered canopy with an LED edge and a slatted teak back screen.', build: carportBuild(1) },
      { id: 'carport-green', name: 'Green-Roof Pavilion', style: 'Luxury', theme: 'contemporary', material: 'Sandstone wall, bronze columns, sedum roof, EV chargers', color: 'Sandstone', colorHex: '#c8a27a',
        description: 'Sandstone-backed pavilion with a sedum roof, teak ceiling and EV chargers.', build: carportBuild(2) },
    ],
  },
  dock: {
    label: 'Boat Dock',
    damaged: dockDamaged,
    options: [
      { id: 'dock-timber', name: 'Weathered Timber Jetty', style: 'Classic', theme: 'classic', material: 'Weathered oak boards, rope rails', color: 'Driftwood', colorHex: '#9a8f80',
        description: 'Timber jetty on round piles with rope rails and a lantern post.', build: dockBuild(0) },
      { id: 'dock-composite', name: 'Composite & Steel Dock', style: 'Modern', theme: 'modern', material: 'Smoked oak composite, steel frame, LED step lights', color: 'Smoke', colorHex: '#5b5650',
        description: 'Flush-edged dock with recessed lights and a stainless swim ladder.', build: dockBuild(1) },
      { id: 'dock-teak', name: 'Teak Yacht Pier', style: 'Luxury', theme: 'contemporary', material: 'Teak deck, white posts, brass cleats', color: 'Teak', colorHex: '#a06a3c',
        description: 'Yacht-style teak pier with brass details and a bench at the end.', build: dockBuild(2) },
    ],
  },
};
