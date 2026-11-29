// Vehicle models (OUTDOOR module): three luxury cars parked in the carport bays
// and a motor launch moored at the dock. Models only — driving is done by
// src/systems/vehicles.js, which reads ctx.outdoor.vehicles (contract in
// docs/ARCHITECTURE.md §14).
//
// Bodies are lofted from superellipse cross-sections along the car's length
// (z), with per-station width / sill / beltline splines, a narrower lower
// section around the axles (so the wheels sit in arches) and rounded nose /
// tail. Static geometry is merged per material to keep draw calls low.
//
// Local frame of every vehicle: forward = +Z, up = +Y, origin on the ground
// (cars) or at the waterline (boat), at the vehicle centre. Left-hand drive:
// the driver sits on the +X side (the left when facing +Z).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MAT } from '../../render/matlib.js';
import { outdoor } from '../zones.js';
import { mesh, merge, topUV } from './util.js';

const TAU = Math.PI * 2;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ math helpers
function spline(keys) {
  const n = keys.length;
  return (z) => {
    if (z <= keys[0][0]) return keys[0][1];
    if (z >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (z > keys[i + 1][0]) i++;
    const t = (z - keys[i][0]) / (keys[i + 1][0] - keys[i][0]);
    const p0 = keys[Math.max(i - 1, 0)][1], p1 = keys[i][1], p2 = keys[i + 1][1], p3 = keys[Math.min(i + 2, n - 1)][1];
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  };
}

function endF(z, z0, z1, r0, r1) {
  let f = 1;
  if (r1 > 0 && z > z1 - r1) { const q = (z - (z1 - r1)) / r1; f = Math.sqrt(Math.max(0, 1 - q * q)); }
  if (r0 > 0 && z < z0 + r0) { const q = (z0 + r0 - z) / r0; f = Math.min(f, Math.sqrt(Math.max(0, 1 - q * q))); }
  return f;
}

// Width of a section at normalised height ey (-1 bottom .. 1 top).
function secWidth(S, ey) {
  const taper = S.taper ?? 0.85, wl = S.wl ?? S.w;
  return ey >= 0 ? S.w * (1 - (1 - taper) * ey * ey) : wl + (S.w - wl) * Math.pow(1 + ey, 3);
}

// Point of section S at angle th (0 = +x mid, PI/2 = top), end factor f, grow g.
function secPoint(S, th, f, g, out) {
  const n = S.n ?? 4;
  const c = Math.cos(th), s = Math.sin(th);
  const ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
  const ey = Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
  const w = secWidth(S, ey);
  const mid = (S.b + S.t) / 2, hh = (S.t - S.b) / 2;
  const fh = 0.35 + 0.65 * f;
  out[0] = (S.xo ?? 0) + ex * w * f * g;
  out[1] = mid + ey * hh * fh * g;
  return out;
}

// Lofted surface. sec(z) -> { w, wl?, b, t, taper?, n?, xo? }.
function loft(sec, z0, z1, o = {}) {
  const {
    nz = 48, nr = 48, th0 = -Math.PI / 2, th1 = th0 + TAU, round0 = 0, round1 = 0, grow = 1,
    cap0 = false, cap1 = false, spacing = 'cos',
  } = o;
  const cols = nr + 1;
  const pos = [], idx = [], pt = [0, 0];
  const rows = [];
  for (let i = 0; i <= nz; i++) {
    const u = i / nz;
    const z = spacing === 'cos' ? z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(Math.PI * u)) : z0 + (z1 - z0) * u;
    const S = sec(z);
    const f = endF(z, z0, z1, round0, round1);
    const row = [];
    for (let j = 0; j <= nr; j++) {
      secPoint(S, th0 + ((th1 - th0) * j) / nr, f, grow, pt);
      pos.push(pt[0], pt[1], z);
      row.push([pt[0], pt[1], z]);
    }
    rows.push(row);
  }
  for (let i = 0; i < nz; i++) for (let j = 0; j < nr; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (!cap0 && !cap1) return geo;
  const caps = [];
  const cap = (row, front) => {
    let cx = 0, cy = 0;
    for (const p of row) { cx += p[0]; cy += p[1]; }
    cx /= row.length; cy /= row.length;
    const z = row[0][2], cp = [];
    for (let j = 0; j < row.length - 1; j++) {
      const a = row[j], b = row[j + 1];
      if (front) cp.push(cx, cy, z, a[0], a[1], z, b[0], b[1], z);
      else cp.push(cx, cy, z, b[0], b[1], z, a[0], a[1], z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    g.computeVertexNormals();
    caps.push(g);
  };
  if (cap0) cap(rows[0], false);
  if (cap1) cap(rows[rows.length - 1], true);
  return merge([geo, ...caps]);
}

// Shape queries on a lofted body (to place lights, mirrors, handles on it).
function shapeOf(sec, z0, z1, r0, r1) {
  const inside = (x, y, z) => {
    const S = sec(z), f = endF(z, z0, z1, r0, r1);
    if (f <= 0) return false;
    const fh = 0.35 + 0.65 * f;
    const mid = (S.b + S.t) / 2, hh = ((S.t - S.b) / 2) * fh;
    const ey = (y - mid) / hh;
    if (Math.abs(ey) >= 1) return false;
    const n = S.n ?? 4;
    const ex = Math.pow(1 - Math.pow(Math.abs(ey), n), 1 / n);
    return Math.abs(x - (S.xo ?? 0)) < ex * secWidth(S, ey) * f;
  };
  return {
    inside,
    // z where the nose (front) / tail surface passes through (x, y)
    surfZ(x, y, front) {
      let a = front ? z1 - 0.9 : z0 + 0.9, b = front ? z1 : z0;
      if (!inside(x, y, a)) return a;
      for (let i = 0; i < 26; i++) {
        const m = (a + b) / 2;
        if (inside(x, y, m)) a = m; else b = m;
      }
      return (a + b) / 2;
    },
    // half width of the body at height y and station z
    surfX(y, z) {
      const S = sec(z), f = endF(z, z0, z1, r0, r1);
      const fh = 0.35 + 0.65 * f;
      const mid = (S.b + S.t) / 2, hh = ((S.t - S.b) / 2) * fh;
      const ey = (y - mid) / hh;
      if (Math.abs(ey) >= 1) return 0;
      const n = S.n ?? 4;
      return (S.xo ?? 0) + Math.pow(1 - Math.pow(Math.abs(ey), n), 1 / n) * secWidth(S, ey) * f;
    },
  };
}

// ------------------------------------------------------------------ geometry helpers
function rbox(w, h, d, r = 0.03, seg = 3) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, Math.min(w, h, d) / 2 - 0.0005));
}
function cylBetween(a, b, r, seg = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
function tube(points, r, segs = 64, radial = 8) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), segs, r, radial, false);
}
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  return g.translate(x, y, z);
};

// Narrow lower section around the axles so the tyres show in "arches".
function archWl(z, w, axles, R, inner) {
  let k = 0;
  for (const a of axles) {
    const d = (z - a) / (R + 0.14);
    if (Math.abs(d) < 1) k = Math.max(k, 1 - Math.pow(Math.abs(d), 4));
  }
  const base = w * 0.965;
  return base + (inner - base) * k;
}

// ------------------------------------------------------------------ wheels
function tyreGeometry(R, tw, rimR) {
  const h = tw / 2;
  const prof = [
    [rimR + 0.01, -h + 0.012], [R - 0.05, -h], [R - 0.018, -h + 0.018], [R - 0.002, -h + 0.05],
    [R, -0.06], [R - 0.009, -0.052], [R - 0.009, -0.038], [R, -0.03], [R, 0.03], [R - 0.009, 0.038],
    [R - 0.009, 0.052], [R, 0.06], [R - 0.002, h - 0.05], [R - 0.018, h - 0.018], [R - 0.05, h], [rimR + 0.01, h - 0.012],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 56);
  g.computeVertexNormals();
  return g.rotateZ(-Math.PI / 2); // axis along x, outer face +x
}

function rimGeometry(style, R, tw, rimR) {
  const h = tw / 2, g = [];
  const prof = [
    [rimR * 0.9, -h + 0.02], [rimR + 0.01, -h + 0.015], [rimR + 0.014, -h + 0.035], [rimR * 0.97, -h + 0.05],
    [rimR * 0.95, h - 0.06], [rimR * 0.99, h - 0.035], [rimR + 0.016, h - 0.02], [rimR + 0.016, h - 0.004], [rimR * 0.93, h],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  g.push(new THREE.LatheGeometry(prof, 56));
  const face = h - 0.045;
  if (style === 'wire') {
    // laced wire spokes, chrome hub and two-eared knock-off spinner
    const n = 40;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU, side = k % 2 ? 1 : -1;
      const hub = V3(Math.cos(a) * 0.07, side * 0.035, Math.sin(a) * 0.07);
      const a2 = a + side * 0.55;
      const rim = V3(Math.cos(a2) * rimR * 0.95, side > 0 ? h * 0.3 : -h * 0.45, Math.sin(a2) * rimR * 0.95);
      g.push(cylBetween(hub, rim, 0.0035, 4));
    }
    g.push(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 24).translate(0, 0, 0));
    g.push(new THREE.CylinderGeometry(0.05, 0.06, 0.04, 8).translate(0, h + 0.01, 0));
    for (const s of [-1, 1]) g.push(at(rbox(0.11, 0.025, 0.03, 0.01), s * 0.07, h + 0.02, 0));
    g.push(new THREE.CylinderGeometry(rimR * 0.62, rimR * 0.62, 0.05, 32).translate(0, -h * 0.4, 0)); // drum
  } else {
    g.push(new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, 0.026, 40).translate(0, -h * 0.2, 0)); // disc
    g.push(new THREE.CylinderGeometry(rimR * 0.4, rimR * 0.4, 0.03, 32).translate(0, -h * 0.2 + 0.02, 0)); // disc hat
    g.push(new THREE.CylinderGeometry(0.078, 0.095, 0.06, 24).translate(0, face - 0.005, 0));
    if (style === 'twin') {
      for (let k = 0; k < 5; k++) for (const s of [-1, 1]) {
        const len = rimR * 0.95 - 0.07;
        const sp = new THREE.BoxGeometry(0.03, 0.032, len);
        sp.translate(0, face, 0.07 + len / 2);
        sp.rotateX(-0.06); // dished
        sp.rotateY((k / 5) * TAU + s * 0.12);
        g.push(sp);
      }
    } else { // aero: six wide blades and an outer ring
      for (let k = 0; k < 6; k++) {
        const len = rimR * 0.95 - 0.08;
        const sp = rbox(0.085, 0.03, len, 0.012, 2);
        sp.translate(0, face, 0.08 + len / 2);
        sp.rotateY((k / 6) * TAU + 0.26);
        g.push(sp);
      }
      const ring = new THREE.TorusGeometry(rimR * 0.9, 0.012, 6, 56).rotateX(Math.PI / 2).translate(0, face, 0);
      g.push(ring);
    }
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      g.push(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 6).translate(Math.cos(a) * 0.052, face + 0.03, Math.sin(a) * 0.052));
    }
    g.push(new THREE.CylinderGeometry(0.036, 0.036, 0.014, 16).translate(0, face + 0.034, 0));
  }
  return merge(g).rotateZ(-Math.PI / 2);
}

function addWheels(root, lists, o) {
  const { R, tw, rimR, style, track, axles, tyreMat, rimMat, caliper = true } = o;
  const tyreGeo = tyreGeometry(R, tw, rimR), rimGeo = rimGeometry(style, R, tw, rimR);
  const wheels = [], steer = [], meshes = [];
  const spots = [[track, axles[0], true], [-track, axles[0], true], [track, axles[1], false], [-track, axles[1], false]];
  for (const [x, z, front] of spots) {
    const pivot = new THREE.Group();
    pivot.position.set(x, R, z);
    root.add(pivot);
    const spin = new THREE.Group();
    pivot.add(spin);
    const ty = mesh(tyreGeo, tyreMat), rm = mesh(rimGeo, rimMat);
    if (x < 0) { ty.rotation.y = Math.PI; rm.rotation.y = Math.PI; }
    spin.add(ty, rm);
    meshes.push(ty, rm);
    wheels.push(spin);
    if (front) steer.push(pivot);
    const sx = Math.sign(x);
    lists.trim.push(new THREE.CylinderGeometry(R + 0.05, R + 0.05, tw + 0.14, 28, 1, true, 0, Math.PI)
      .rotateZ(Math.PI / 2).translate(x - sx * 0.02, R, z));
    if (caliper) {
      const cg = rbox(0.06, 0.17, 0.09, 0.02, 2);
      cg.rotateX(0.7);
      cg.translate(x - sx * tw * 0.12, R + rimR * 0.5, z - rimR * 0.5);
      lists.caliper.push(cg);
    }
  }
  return { wheels, steer, meshes };
}

// ------------------------------------------------------------------ interior helpers
function seat(list, x, y, z, { w = 0.52, d = 0.54, back = 0.66, bolster = true, head = true } = {}) {
  list.push(at(rbox(w, 0.13, d, 0.05), x, y, z));
  if (bolster) for (const s of [-1, 1]) list.push(at(rbox(0.09, 0.1, d * 0.9, 0.04), x + s * (w / 2 - 0.04), y + 0.07, z));
  const b = rbox(w * 0.96, back, 0.13, 0.05);
  b.translate(0, back / 2, 0);
  if (bolster) for (const s of [-1, 1]) list.push(at(rbox(0.08, back * 0.8, 0.12, 0.035).translate(0, back * 0.4, 0.05).rotateX(-0.22), x + s * (w / 2 - 0.05), y + 0.04, z - d / 2 + 0.06));
  b.rotateX(-0.22);
  list.push(b.translate(x, y + 0.04, z - d / 2 + 0.05));
  if (head) list.push(at(rbox(w * 0.55, 0.18, 0.11, 0.05).translate(0, back + 0.12, 0).rotateX(-0.22), x, y + 0.04, z - d / 2 + 0.05));
}

function steeringWheel(rimMat, R = 0.18) {
  const holder = new THREE.Group();
  const wheel = new THREE.Group();
  holder.add(wheel);
  const rim = new THREE.TorusGeometry(R, 0.019, 10, 48);
  const sp = [];
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const s = new THREE.BoxGeometry(R - 0.03, 0.026, 0.012).translate((R - 0.03) / 2 + 0.03, 0, 0);
    s.rotateZ(a);
    sp.push(s);
  }
  sp.push(new THREE.CylinderGeometry(0.045, 0.05, 0.04, 20).rotateX(Math.PI / 2));
  // column is rotationally symmetric about the wheel axis, so it can spin with it
  sp.push(new THREE.CylinderGeometry(0.025, 0.03, 0.3, 10).rotateX(Math.PI / 2).translate(0, 0, 0.17));
  wheel.add(mesh(merge([rim, ...sp]), rimMat, { cast: false }));
  return { holder, wheel };
}

// Lights following the nose / tail surface (curved light bars).
function lightBar(list, sh, x0, x1, y, h, front, n = 14, depth = 0.07) {
  const seg = (x1 - x0) / n;
  for (let k = 0; k < n; k++) {
    const x = x0 + seg * (k + 0.5);
    const z = sh.surfZ(x, y, front);
    list.push(at(new THREE.BoxGeometry(seg * 1.04, h, depth), x, y, z - (front ? 1 : -1) * depth * 0.3));
  }
}

function makeDoor(root, sec, z0, z1, side, thLow, thHigh, mat, chromeGeos, chromeMat) {
  const th0 = side > 0 ? thLow : Math.PI - thHigh, th1 = side > 0 ? thHigh : Math.PI - thLow;
  const geo = loft(sec, z0, z1, { th0, th1, nz: 20, nr: 22, grow: 1.006, spacing: 'lin' });
  const S = sec(z1);
  const px = side * S.w * 0.97, py = (S.b + S.t) / 2, pz = z1;
  geo.translate(-px, -py, -pz);
  const pivot = new THREE.Group();
  pivot.position.set(px, py, pz);
  pivot.name = side > 0 ? 'door-left' : 'door-right';
  pivot.userData.openAngle = side > 0 ? -1.05 : 1.05;
  pivot.add(mesh(geo, mat));
  if (chromeGeos?.length) {
    const cg = merge(chromeGeos);
    cg.translate(-px, -py, -pz);
    pivot.add(mesh(cg, chromeMat));
  }
  root.add(pivot);
  return pivot;
}

function lightMats(headColor = 0xfff3e2, tailColor = 0xff1612) {
  return {
    head: new THREE.MeshStandardMaterial({ color: 0xf2f4f8, emissive: headColor, emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.3 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x4a0406, emissive: tailColor, emissiveIntensity: 0.28, roughness: 0.15, metalness: 0.1 }),
  };
}

function carPaint(color, metallic = true, doubleSide = false) {
  const m = MAT.paint(color, { gloss: 0.95 }).clone();
  m.clearcoat = 1;
  m.clearcoatRoughness = 0.03;
  m.metalness = metallic ? 0.55 : 0.05;
  m.roughness = metallic ? 0.32 : 0.22;
  m.envMapIntensity = 1.3;
  if (doubleSide) m.side = THREE.DoubleSide;
  return m;
}
function ds(m) {
  const c = m.clone();
  c.side = THREE.DoubleSide;
  return c;
}

// Common material set and list buckets for a car.
function carKit(o) {
  const lights = lightMats();
  const M = {
    paint: carPaint(o.color, o.metallic ?? true, o.doubleSide),
    glass: MAT.glass({ tint: o.glassTint ?? 0x27323a, opacity: o.glassOpacity ?? 0.5 }),
    chrome: MAT.metal('chrome'),
    trim: ds(MAT.plastic(0x0c0d0f, { gloss: 0.35 })),
    leather: o.doubleSide ? ds(MAT.leather(o.leather)) : MAT.leather(o.leather),
    rim: ds(MAT.metal(o.rim ?? 'aluminium')),
    tyre: ds(MAT.rubber(0x151515)),
    caliper: MAT.paint(o.caliper ?? 0xb5121b, { gloss: 0.8 }),
    wood: MAT.wood('walnut', { finish: 'gloss' }),
    head: lights.head,
    tail: lights.tail,
  };
  const L = { paint: [], glass: [], chrome: [], trim: [], leather: [], caliper: [], wood: [], head: [], tail: [] };
  return { M, L };
}

function flush(root, L, M, { interior = [] } = {}) {
  const out = {};
  for (const k of Object.keys(L)) {
    if (!L[k].length) continue;
    const cast = k !== 'glass' && k !== 'head' && k !== 'tail';
    const m = mesh(merge(L[k]), M[k], { cast });
    m.name = k;
    root.add(m);
    out[k] = m;
  }
  for (const k of interior) if (out[k]) out[k].userData.interior = true;
  return out;
}

// ------------------------------------------------------------------ Aurelia GT (grand tourer coupe)
function buildGT() {
  const root = new THREE.Group();
  root.name = 'car-gt';
  const { M, L } = carKit({ color: 0x14263a, leather: 0x6b3a22, rim: 'gunmetal', caliper: 0xc8a24a });
  const axles = [1.47, -1.5], R = 0.355, tw = 0.27, track = 0.975 - 0.15, rimR = 0.255;
  const W = spline([[-2.4, 0.84], [-2.1, 0.93], [-1.5, 0.975], [-0.6, 0.945], [0.4, 0.95], [1.4, 0.968], [2.0, 0.9], [2.4, 0.76]]);
  const B = spline([[-2.4, 0.36], [-2.15, 0.25], [-1.2, 0.18], [1.2, 0.18], [2.15, 0.21], [2.4, 0.3]]);
  const T = spline([[-2.4, 0.7], [-2.25, 0.84], [-1.8, 0.93], [-1.1, 0.92], [-0.3, 0.88], [0.5, 0.84], [1.2, 0.78], [1.9, 0.71], [2.4, 0.55]]);
  const inner = track - tw / 2 - 0.03;
  const sec = (z) => { const w = W(z); return { w, wl: archWl(z, w, axles, R, inner), b: B(z), t: T(z), taper: 0.8, n: 3.4 }; };
  const sh = shapeOf(sec, -2.4, 2.4, 0.18, 0.2);
  L.paint.push(loft(sec, -2.4, 2.4, { nz: 90, nr: 64, round0: 0.18, round1: 0.2 }));

  // greenhouse (tinted glass) and painted roof
  const RF = spline([[-1.85, 0.9], [-1.55, 1.02], [-1.1, 1.18], [-0.6, 1.275], [-0.15, 1.29], [0.15, 1.2], [0.52, 0.86]]);
  const GW = spline([[-1.85, 0.6], [-1.3, 0.72], [-0.2, 0.75], [0.52, 0.69]]);
  const gsec = (z) => ({ w: GW(z), b: 0.8, t: RF(z), taper: 0.7, n: 3 });
  L.glass.push(loft(gsec, -1.85, 0.52, { nz: 40, nr: 48 }));
  L.paint.push(loft((z) => ({ w: GW(z) * 0.74, b: RF(z) - 0.045, t: RF(z) + 0.012, taper: 0.95, n: 6 }), -1.3, 0.05, { nz: 30, nr: 40, round0: 0.22, round1: 0.22 }));
  // black B-pillar blades
  for (const s of [-1, 1]) L.trim.push(at(rbox(0.02, 0.34, 0.16, 0.008), s * 0.7, 1.05, -0.78, 0, 0, -s * 0.33));

  // mirrors
  for (const s of [-1, 1]) {
    const x = s * (sh.surfX(0.86, 0.35) + 0.08);
    L.paint.push(at(rbox(0.2, 0.11, 0.09, 0.04), x + s * 0.06, 0.98, 0.32));
    L.trim.push(at(rbox(0.12, 0.03, 0.05, 0.01), x - s * 0.02, 0.93, 0.34));
    L.chrome.push(at(new THREE.BoxGeometry(0.17, 0.085, 0.005), x + s * 0.06, 0.98, 0.275));
  }

  // front: grille, splitter, headlights, badge
  const gz = sh.surfZ(0, 0.4, true);
  L.trim.push(at(rbox(0.82, 0.2, 0.16, 0.05), 0, 0.4, gz - 0.05));
  for (let k = 0; k < 6; k++) L.chrome.push(at(new THREE.BoxGeometry(0.76, 0.008, 0.02), 0, 0.33 + k * 0.028, gz + 0.02));
  L.chrome.push(at(new THREE.TorusGeometry(0.11, 0.008, 6, 40).scale(3.8, 1, 1), 0, 0.4, gz + 0.025));
  L.trim.push(at(rbox(1.6, 0.04, 0.3, 0.015), 0, 0.2, sh.surfZ(0, 0.24, true) - 0.1));
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const x = s * (0.42 + k * 0.07), y = 0.63 - k * 0.012;
      L.head.push(at(new THREE.BoxGeometry(0.075, 0.045, 0.06), x, y, sh.surfZ(x, y, true) - 0.015, 0, -s * 0.25, 0));
    }
    L.chrome.push(at(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 16).rotateX(Math.PI / 2), s * 0.55, 0.57, sh.surfZ(s * 0.55, 0.57, true)));
    // side gills
    for (let k = 0; k < 3; k++) L.chrome.push(at(new THREE.BoxGeometry(0.01, 0.02, 0.22), s * (sh.surfX(0.6, 1.0) + 0.002), 0.58 + k * 0.05, 1.0));
  }
  L.chrome.push(at(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 20).rotateX(Math.PI / 2), 0, 0.6, sh.surfZ(0, 0.6, true) + 0.004));

  // rear: full-width light bar, diffuser, quad exhausts
  lightBar(L.tail, sh, -0.82, 0.82, 0.82, 0.045, false, 18, 0.06);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const x = s * (0.66 + k * 0.05);
    L.tail.push(at(new THREE.BoxGeometry(0.05, 0.12, 0.05), x, 0.77, sh.surfZ(x, 0.77, false) + 0.01));
  }
  const dz = sh.surfZ(0, 0.3, false);
  L.trim.push(at(rbox(1.5, 0.16, 0.3, 0.04), 0, 0.27, dz + 0.1));
  for (let k = -3; k <= 3; k++) L.trim.push(at(new THREE.BoxGeometry(0.01, 0.12, 0.25), k * 0.12, 0.24, dz + 0.02));
  for (const x of [-0.62, -0.5, 0.5, 0.62]) L.chrome.push(at(new THREE.CylinderGeometry(0.042, 0.046, 0.14, 20).rotateX(Math.PI / 2), x, 0.27, dz - 0.03));
  // underbody
  L.trim.push(at(new THREE.BoxGeometry(1.7, 0.04, 3.9), 0, 0.17, 0));

  // interior
  seat(L.leather, 0.38, 0.38, -0.42);
  seat(L.leather, -0.38, 0.38, -0.42);
  L.trim.push(at(rbox(1.62, 0.2, 0.45, 0.06), 0, 0.74, 0.32));
  L.leather.push(at(rbox(1.64, 0.06, 0.4, 0.03), 0, 0.85, 0.3));
  L.trim.push(at(rbox(0.26, 0.28, 1.1, 0.05), 0, 0.42, -0.1));
  L.wood.push(at(rbox(0.2, 0.012, 0.6, 0.005), 0, 0.565, -0.05));
  L.trim.push(at(new THREE.BoxGeometry(1.7, 0.04, 2.4), 0, 0.27, -0.3));
  for (const s of [-1, 1]) L.leather.push(at(rbox(0.05, 0.38, 1.2, 0.02), s * 0.86, 0.6, -0.15)); // door cards
  L.leather.push(at(rbox(1.3, 0.3, 0.35, 0.05), 0, 0.5, -1.15)); // +2 bench
  L.trim.push(at(new THREE.BoxGeometry(0.3, 0.14, 0.02), 0.38, 0.9, 0.38)); // cluster
  L.trim.push(at(new THREE.BoxGeometry(0.28, 0.16, 0.02), 0, 0.82, 0.54, -0.4));

  const { wheels, steer, meshes } = addWheels(root, L, { R, tw, rimR, style: 'twin', track, axles, tyreMat: M.tyre, rimMat: M.rim });
  const doors = [];
  for (const s of [1, -1]) doors.push(makeDoor(root, sec, -0.95, 0.42, s, -0.85, 0.95, M.paint));
  const out = flush(root, L, M, { interior: ['leather', 'wood'] });
  const sw = steeringWheel(M.leather, 0.18);
  sw.holder.position.set(0.38, 0.86, 0.04);
  sw.holder.rotation.x = -0.35;
  root.add(sw.holder);
  return {
    root, wheels, steer, doors, steering: sw.wheel, lights: { head: M.head, tail: M.tail },
    seat: { x: 0.38, y: 1.04, z: -0.5 }, exitOffset: { x: 1.7, z: -0.2 }, footprint: [1.95, 4.8],
    shadowMeshes: [...meshes, out.leather, out.wood].filter(Boolean),
  };
}

// ------------------------------------------------------------------ Voltera EV (electric SUV)
function buildSUV() {
  const root = new THREE.Group();
  root.name = 'car-suv';
  const { M, L } = carKit({ color: 0xe8e6e1, metallic: false, leather: 0xd9cfc0, rim: 'gunmetal', caliper: 0x2f6fb5, glassTint: 0x1a2026, glassOpacity: 0.6 });
  const axles = [1.55, -1.55], R = 0.39, tw = 0.29, track = 1.0 - 0.16, rimR = 0.29;
  const W = spline([[-2.5, 0.9], [-2.3, 0.975], [-1.6, 1.0], [0, 0.99], [1.6, 1.0], [2.3, 0.97], [2.5, 0.88]]);
  const B = spline([[-2.5, 0.5], [-2.3, 0.37], [-1.8, 0.31], [1.8, 0.31], [2.3, 0.37], [2.5, 0.48]]);
  const T = spline([[-2.5, 1.0], [-2.3, 1.08], [-1.0, 1.065], [0.6, 1.03], [1.5, 0.99], [2.2, 0.93], [2.5, 0.8]]);
  const inner = track - tw / 2 - 0.03;
  const sec = (z) => { const w = W(z); return { w, wl: archWl(z, w, axles, R, inner), b: B(z), t: T(z), taper: 0.86, n: 4.2 }; };
  const sh = shapeOf(sec, -2.5, 2.5, 0.15, 0.22);
  L.paint.push(loft(sec, -2.5, 2.5, { nz: 90, nr: 64, round0: 0.15, round1: 0.22 }));
  // black lower cladding around the arches and sills
  L.trim.push(loft(sec, -2.5, 2.5, { nz: 90, nr: 30, th0: Math.PI + 0.42, th1: TAU - 0.42, round0: 0.15, round1: 0.22, grow: 1.008 }));

  const RF = spline([[-2.3, 1.06], [-2.18, 1.5], [-1.9, 1.665], [-0.5, 1.72], [0.3, 1.68], [0.65, 1.45], [1.0, 1.04]]);
  const GW = spline([[-2.3, 0.76], [-1.8, 0.83], [0.2, 0.85], [1.0, 0.79]]);
  L.glass.push(loft((z) => ({ w: GW(z), b: 0.98, t: RF(z), taper: 0.8, n: 4 }), -2.3, 1.0, { nz: 44, nr: 48 }));
  // gloss black panoramic roof, body coloured roof edges
  L.trim.push(loft((z) => ({ w: GW(z) * 0.72, b: RF(z) - 0.04, t: RF(z) + 0.012, taper: 0.96, n: 6 }), -1.95, 0.4, { nz: 30, nr: 40, round0: 0.2, round1: 0.2 }));
  for (const s of [-1, 1]) {
    const pts = [];
    for (let z = -1.85; z <= 0.25; z += 0.15) pts.push(V3(s * 0.64, RF(z) + 0.06, z));
    L.chrome.push(tube(pts, 0.018, 40, 8));
    for (const z of [-1.75, -0.8, 0.15]) L.trim.push(at(rbox(0.05, 0.07, 0.1, 0.015), s * 0.64, RF(z) + 0.025, z));
    // D-pillar and A-pillar blades
    L.paint.push(at(rbox(0.03, 0.55, 0.32, 0.012), s * 0.79, 1.33, -2.0, 0, 0, -s * 0.12));
    // mirrors
    const x = s * (sh.surfX(1.0, 0.8) + 0.08);
    L.paint.push(at(rbox(0.22, 0.13, 0.1, 0.045), x + s * 0.06, 1.12, 0.78));
    L.trim.push(at(rbox(0.12, 0.035, 0.05, 0.01), x - s * 0.02, 1.07, 0.8));
    L.head.push(at(new THREE.BoxGeometry(0.16, 0.012, 0.02), x + s * 0.06, 1.07, 0.83)); // indicator strip
  }

  // front: light bar, matrix headlamps, closed grille panel, intake
  lightBar(L.head, sh, -0.86, 0.86, 0.86, 0.028, true, 20, 0.06);
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
    const x = s * (0.55 + k * 0.08), y = 0.76;
    L.head.push(at(new THREE.BoxGeometry(0.06, 0.05, 0.05), x, y, sh.surfZ(x, y, true) - 0.008));
  }
  const fz = sh.surfZ(0, 0.7, true);
  L.trim.push(at(rbox(1.0, 0.18, 0.12, 0.05), 0, 0.7, fz - 0.04));
  L.trim.push(at(rbox(1.3, 0.14, 0.2, 0.05), 0, 0.5, sh.surfZ(0, 0.5, true) - 0.07));
  L.chrome.push(at(new THREE.BoxGeometry(1.0, 0.012, 0.02), 0, 0.6, sh.surfZ(0, 0.6, true) + 0.002));
  // rear: light bar, plate recess, diffuser
  lightBar(L.tail, sh, -0.9, 0.9, 1.0, 0.04, false, 22, 0.06);
  for (const s of [-1, 1]) L.tail.push(at(new THREE.BoxGeometry(0.2, 0.12, 0.05), s * 0.78, 0.94, sh.surfZ(s * 0.78, 0.94, false) + 0.012));
  L.trim.push(at(rbox(1.4, 0.16, 0.2, 0.05), 0, 0.5, sh.surfZ(0, 0.5, false) + 0.06));
  L.chrome.push(at(new THREE.BoxGeometry(1.1, 0.012, 0.02), 0, 0.6, sh.surfZ(0, 0.6, false) - 0.002));
  L.trim.push(at(new THREE.BoxGeometry(1.8, 0.04, 4.2), 0, 0.3, 0));

  // interior
  seat(L.leather, 0.42, 0.66, 0.1, { w: 0.56, back: 0.7 });
  seat(L.leather, -0.42, 0.66, 0.1, { w: 0.56, back: 0.7 });
  L.leather.push(at(rbox(1.55, 0.18, 0.55, 0.06), 0, 0.68, -0.95));
  L.leather.push(at(rbox(1.55, 0.6, 0.14, 0.06).rotateX(-0.15), 0, 1.02, -1.28));
  L.trim.push(at(rbox(1.75, 0.22, 0.45, 0.07), 0, 1.0, 0.82));
  L.wood.push(at(rbox(1.6, 0.04, 0.02, 0.01), 0, 0.96, 0.6));
  L.trim.push(at(new THREE.BoxGeometry(0.6, 0.22, 0.015), 0.1, 1.17, 0.66, -0.25)); // floating display
  L.trim.push(at(rbox(0.28, 0.3, 0.8, 0.05), 0, 0.68, 0.3));
  L.trim.push(at(new THREE.BoxGeometry(1.8, 0.04, 2.8), 0, 0.5, -0.3));
  for (const s of [-1, 1]) L.leather.push(at(rbox(0.05, 0.38, 2.3, 0.02), s * 0.9, 0.85, -0.3));

  const { wheels, steer, meshes } = addWheels(root, L, { R, tw, rimR, style: 'aero', track, axles, tyreMat: M.tyre, rimMat: M.rim });
  const doors = [];
  for (const s of [1, -1]) {
    const hx = s * (sh.surfX(0.9, -0.05) + 0.006);
    doors.push(makeDoor(root, sec, -0.15, 1.0, s, -0.8, 1.15, M.paint, [at(rbox(0.012, 0.03, 0.22, 0.006), hx, 0.9, 0.05)], M.chrome));
  }
  // rear doors (static) : handle + seam
  for (const s of [-1, 1]) {
    L.chrome.push(at(rbox(0.012, 0.03, 0.22, 0.006), s * (sh.surfX(0.9, -1.05) + 0.006), 0.9, -1.0));
    L.trim.push(loft(sec, -1.215, -1.2, { th0: s > 0 ? -0.8 : Math.PI - 1.15, th1: s > 0 ? 1.15 : Math.PI + 0.8, nz: 1, nr: 20, grow: 1.004, spacing: 'lin' }));
  }
  const out = flush(root, L, M, { interior: ['leather', 'wood'] });
  const sw = steeringWheel(M.trim, 0.19);
  sw.holder.position.set(0.42, 1.12, 0.6);
  sw.holder.rotation.x = -0.4;
  root.add(sw.holder);
  return {
    root, wheels, steer, doors, steering: sw.wheel, lights: { head: M.head, tail: M.tail },
    seat: { x: 0.42, y: 1.38, z: 0.02 }, exitOffset: { x: 1.75, z: 0.1 }, footprint: [2.0, 5.0],
    shadowMeshes: [...meshes, out.leather, out.wood].filter(Boolean),
  };
}

// ------------------------------------------------------------------ Riviera Roadster (1960s open two-seater)
function buildRoadster() {
  const root = new THREE.Group();
  root.name = 'car-roadster';
  const { M, L } = carKit({ color: 0x1f3d2b, metallic: false, leather: 0x9a6a3c, rim: 'chrome', doubleSide: true, glassTint: 0xdfe8ea, glassOpacity: 0.18 });
  const axles = [1.3, -1.32], R = 0.33, tw = 0.19, track = 0.84 - 0.11, rimR = 0.215;
  const W = spline([[-2.1, 0.7], [-1.9, 0.79], [-1.3, 0.84], [-0.4, 0.79], [0.4, 0.8], [1.3, 0.84], [1.9, 0.77], [2.1, 0.64]]);
  const B = spline([[-2.1, 0.36], [-1.9, 0.25], [-1.2, 0.19], [1.2, 0.19], [1.9, 0.25], [2.1, 0.34]]);
  const T = spline([[-2.1, 0.6], [-1.85, 0.76], [-1.3, 0.82], [-0.7, 0.78], [0.2, 0.76], [1.0, 0.8], [1.7, 0.74], [2.1, 0.56]]);
  const inner = track - tw / 2 - 0.03;
  const sec = (z) => { const w = W(z); return { w, wl: archWl(z, w, axles, R, inner), b: B(z), t: T(z), taper: 0.78, n: 3.0 }; };
  const sh = shapeOf(sec, -2.1, 2.1, 0.25, 0.25);
  const open = 0.62, thA = Math.PI / 2 + open, thB = Math.PI / 2 - open + TAU;
  L.paint.push(loft(sec, 0.2, 2.1, { nz: 50, nr: 64, round1: 0.25, cap0: true }));
  L.paint.push(loft(sec, -2.1, -0.95, { nz: 36, nr: 64, round0: 0.25, cap1: true }));
  L.paint.push(loft(sec, -0.95, 0.2, { nz: 24, nr: 56, th0: thA, th1: thB, spacing: 'lin' }));
  L.leather.push(loft(sec, -0.95, 0.2, { nz: 24, nr: 56, th0: thA, th1: thB, spacing: 'lin', grow: 0.955 }));
  // padded cockpit rim
  for (const th of [Math.PI / 2 - open, Math.PI / 2 + open]) {
    const pts = [], p = [0, 0];
    for (let z = -0.95; z <= 0.2001; z += 0.1) { secPoint(sec(z), th, 1, 0.99, p); pts.push(V3(p[0], p[1], z)); }
    L.leather.push(tube(pts, 0.022, 30, 8));
  }
  // tonneau humps behind the seats
  for (const s of [-1, 1]) L.paint.push(at(rbox(0.32, 0.14, 0.7, 0.07), s * 0.36, 0.8, -1.25, 0.06));
  L.leather.push(at(rbox(1.3, 0.28, 0.12, 0.04), 0, 0.68, -0.93));

  // windscreen: curved glass with chrome frame
  {
    const wsW = 1.3, wsH = 0.4, segs = 20, pos = [], idx = [];
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= segs; i++) {
      const u = i / segs * 2 - 1, x = u * wsW / 2;
      const y = 0.78 + j * wsH * Math.cos(0.42);
      const z = 0.28 - 0.1 * u * u - j * wsH * Math.sin(0.42);
      pos.push(x, y, z);
    }
    for (let i = 0; i < segs; i++) { const a = i, b = i + 1, c = i + segs + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    L.glass.push(g);
    const top = [], P = (i, j) => V3(pos[(j * (segs + 1) + i) * 3], pos[(j * (segs + 1) + i) * 3 + 1], pos[(j * (segs + 1) + i) * 3 + 2]);
    for (let i = 0; i <= segs; i += 2) top.push(P(i, 1));
    L.chrome.push(tube(top, 0.012, 40, 6));
    for (const i of [0, segs]) L.chrome.push(cylBetween(P(i, 0).add(V3(0, -0.03, 0)), P(i, 1), 0.013, 8));
  }

  // nose: oval grille, round headlamps with chrome bezels, bumpers
  const gz = sh.surfZ(0, 0.44, true);
  L.trim.push(at(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 32).scale(1.4, 1, 0.55).rotateX(Math.PI / 2), 0, 0.44, gz - 0.035));
  L.chrome.push(at(new THREE.TorusGeometry(0.2, 0.014, 8, 48).scale(1.4, 0.55, 1), 0, 0.44, gz + 0.012));
  for (let k = -3; k <= 3; k++) L.chrome.push(at(new THREE.BoxGeometry(0.008, 0.2, 0.012), k * 0.07, 0.44, gz + 0.005));
  for (const s of [-1, 1]) {
    const x = s * 0.55, y = 0.6, z = sh.surfZ(x, y, true);
    L.head.push(at(new THREE.SphereGeometry(0.09, 24, 12, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2), x, y, z - 0.03));
    L.chrome.push(at(new THREE.TorusGeometry(0.093, 0.016, 8, 32), x, y, z - 0.02));
    L.trim.push(at(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 24).rotateX(Math.PI / 2), x, y, z - 0.06));
    // tail lamps
    const tz = sh.surfZ(s * 0.56, 0.6, false);
    L.tail.push(at(new THREE.SphereGeometry(0.05, 16, 10, 0, TAU, 0, Math.PI / 2).rotateX(-Math.PI / 2), s * 0.56, 0.6, tz + 0.01));
    L.chrome.push(at(new THREE.TorusGeometry(0.052, 0.01, 6, 24), s * 0.56, 0.6, tz + 0.005));
    // chrome side mirror and door handle
    L.chrome.push(at(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 6), s * 0.62, 0.82, 0.22));
    L.chrome.push(at(new THREE.SphereGeometry(0.05, 16, 10).scale(1, 0.7, 0.5), s * 0.64, 0.89, 0.22));
    // side chrome strake
    const pts = [];
    for (let z = -1.8; z <= 1.8; z += 0.2) pts.push(V3(s * (sh.surfX(0.5, z) + 0.004), 0.5, z));
    L.chrome.push(tube(pts, 0.006, 60, 5));
  }
  for (const front of [true, false]) {
    const pts = [], y = 0.34;
    for (let k = 0; k <= 12; k++) {
      const x = -0.78 + (1.56 * k) / 12;
      const z = sh.surfZ(x * 0.92, y + 0.03, front) + (front ? 0.06 : -0.06);
      pts.push(V3(x, y, z));
    }
    L.chrome.push(tube(pts, 0.03, 48, 10));
    for (const s of [-1, 1]) L.chrome.push(at(rbox(0.06, 0.12, 0.08, 0.025), s * 0.32, y + 0.08, pts[s > 0 ? 9 : 3].z));
  }
  L.chrome.push(at(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 16).rotateX(Math.PI / 2), 0.35, 0.25, sh.surfZ(0.35, 0.28, false) - 0.04));
  L.chrome.push(at(new THREE.BoxGeometry(0.02, 0.01, 1.4), 0, T(1.15) + 0.004, 1.15)); // bonnet strip
  L.trim.push(at(new THREE.BoxGeometry(1.4, 0.04, 3.4), 0, 0.19, 0));

  // interior: wood fascia with dials, leather buckets
  L.wood.push(at(rbox(1.3, 0.2, 0.06, 0.02), 0, 0.68, 0.17, 0.25));
  L.leather.push(at(rbox(1.36, 0.07, 0.28, 0.03), 0, 0.79, 0.26));
  for (const [x, r] of [[0.36, 0.055], [0.22, 0.055], [-0.02, 0.035], [0.08, 0.035], [-0.12, 0.035]]) {
    L.chrome.push(at(new THREE.TorusGeometry(r, 0.006, 6, 24), x, 0.7, 0.13, 0.25));
    L.trim.push(at(new THREE.CylinderGeometry(r, r, 0.01, 20).rotateX(Math.PI / 2 + 0.25), x, 0.7, 0.135));
  }
  seat(L.leather, 0.36, 0.34, -0.45, { w: 0.48, back: 0.52, head: false });
  seat(L.leather, -0.36, 0.34, -0.45, { w: 0.48, back: 0.52, head: false });
  L.trim.push(at(rbox(0.22, 0.2, 0.8, 0.04), 0, 0.36, -0.2));
  L.chrome.push(at(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 6), 0, 0.5, -0.05, 0.3));
  L.wood.push(at(new THREE.SphereGeometry(0.03, 12, 8), 0, 0.62, -0.01));

  const { wheels, steer, meshes } = addWheels(root, L, { R, tw, rimR, style: 'wire', track, axles, tyreMat: M.tyre, rimMat: M.rim, caliper: false });
  const doors = [];
  for (const s of [1, -1]) {
    const hx = s * (sh.surfX(0.72, -0.7) + 0.01);
    doors.push(makeDoor(root, sec, -0.82, 0.15, s, -0.85, Math.PI / 2 - open, M.paint,
      [at(rbox(0.02, 0.025, 0.12, 0.008), hx, 0.72, -0.7)], M.chrome));
  }
  const out = flush(root, L, M, { interior: ['leather', 'wood'] });
  const sw = steeringWheel(M.wood, 0.2);
  sw.holder.position.set(0.36, 0.82, -0.06);
  sw.holder.rotation.x = -0.3;
  root.add(sw.holder);
  return {
    root, wheels, steer, doors, steering: sw.wheel, lights: { head: M.head, tail: M.tail },
    seat: { x: 0.36, y: 0.98, z: -0.5 }, exitOffset: { x: 1.55, z: -0.4 }, footprint: [1.7, 4.2],
    shadowMeshes: [...meshes, out.leather, out.wood].filter(Boolean),
  };
}

// ------------------------------------------------------------------ Serenity (motor launch)
function buildBoat() {
  const root = new THREE.Group();
  root.name = 'boat';
  root.rotation.order = 'YXZ';
  const white = carPaint(0xf4f2ec, false, true);
  white.metalness = 0;
  const M = {
    white,
    navy: carPaint(0x14233d, false, true),
    teak: MAT.wood('teak', { finish: 'satin' }),
    glass: MAT.glass({ tint: 0x9fb4bd, opacity: 0.28 }),
    chrome: MAT.metal('chrome'),
    leather: MAT.leather(0xece4d4),
    black: ds(MAT.paint(0x111214, { gloss: 0.9 })),
    head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 0.4, roughness: 0.1 }),
    port: new THREE.MeshStandardMaterial({ color: 0x6a0a0a, emissive: 0xff2010, emissiveIntensity: 0.45, roughness: 0.1 }),
    starboard: new THREE.MeshStandardMaterial({ color: 0x0a5a1a, emissive: 0x20ff50, emissiveIntensity: 0.45, roughness: 0.1 }),
  };
  const L = { white: [], navy: [], teak: [], glass: [], chrome: [], leather: [], black: [], head: [], port: [], starboard: [] };

  const B = spline([[-3.5, 1.12], [-2.0, 1.2], [0, 1.2], [1.4, 1.08], [2.4, 0.8], [3.0, 0.48], [3.5, 0.03]]);
  const S = spline([[-3.5, 0.74], [-1, 0.8], [1.5, 0.9], [3.5, 1.08]]);
  const K = spline([[-3.5, -0.4], [-1, -0.48], [1.2, -0.44], [2.4, -0.25], [3.1, 0.15], [3.5, 0.7]]);
  const halfSection = (z) => {
    const b = B(z), s = S(z), k = K(z);
    const chY = Math.min(s - 0.05, k + 0.38 * b * 0.86);
    const pts = [[0, k]];
    for (const t of [0.25, 0.5, 0.75]) pts.push([0.86 * b * t, k + (chY - k) * t + 0.02 * Math.sin(Math.PI * t)]);
    pts.push([0.86 * b, chY], [0.9 * b, chY + 0.02]);
    for (const t of [0.2, 0.4, 0.6, 0.8, 1]) pts.push([0.9 * b + 0.1 * b * Math.sin((t * Math.PI) / 2), chY + 0.02 + (s - chY - 0.02) * t]);
    return pts;
  };
  const section = (z) => {
    const h = halfSection(z);
    const full = [];
    for (let i = h.length - 1; i >= 1; i--) full.push([-h[i][0], h[i][1]]);
    for (const p of h) full.push(p);
    return full;
  };
  // hull shell
  {
    const nz = 70, z0 = -3.5, z1 = 3.5, pos = [], idx = [];
    let cols = 0;
    const rows = [];
    for (let i = 0; i <= nz; i++) {
      const z = z0 + ((z1 - z0) * i) / nz;
      const sec = section(z);
      cols = sec.length;
      rows.push(sec.map((p) => [p[0], p[1], z]));
      for (const p of sec) pos.push(p[0], p[1], z);
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    L.white.push(g);
    // transom
    const r0 = rows[0], cy = (K(z0) + S(z0)) / 2, tp = [];
    for (let j = 0; j < r0.length - 1; j++) tp.push(0, cy, z0, r0[j + 1][0], r0[j + 1][1], z0, r0[j][0], r0[j][1], z0);
    tp.push(0, cy, z0, r0[0][0], r0[0][1], z0, r0[r0.length - 1][0], r0[r0.length - 1][1], z0);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
    tg.computeVertexNormals();
    L.white.push(tg);
  }
  // boot stripe (navy) on both sides
  {
    const pos = [], nz = 60;
    const sideX = (z, y) => {
      const h = halfSection(z);
      for (let i = 4; i < h.length - 1; i++) {
        const a = h[i], b = h[i + 1];
        if (y >= a[1] && y <= b[1]) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1] || 1);
      }
      return null;
    };
    for (let i = 0; i < nz; i++) {
      const za = -3.48 + (6.3 * i) / nz, zb = -3.48 + (6.3 * (i + 1)) / nz;
      const ya0 = 0.1, ya1 = 0.24 + 0.05 * Math.max(0, za) / 3;
      const yb1 = 0.24 + 0.05 * Math.max(0, zb) / 3;
      const p = [sideX(za, ya0), sideX(za, ya1), sideX(zb, ya0), sideX(zb, yb1)];
      if (p.some((v) => v == null)) continue;
      for (const s of [-1, 1]) {
        const g = 1.006;
        const A = [s * p[0] * g, ya0, za], Bq = [s * p[1] * g, ya1, za], C = [s * p[2] * g, ya0, zb], D = [s * p[3] * g, yb1, zb];
        if (s > 0) pos.push(...A, ...C, ...Bq, ...Bq, ...C, ...D);
        else pos.push(...A, ...Bq, ...C, ...Bq, ...D, ...C);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    L.navy.push(g);
  }
  // foredeck (white, crowned)
  {
    const nz = 30, nx = 12, pos = [], idx = [];
    for (let i = 0; i <= nz; i++) {
      const z = 0.9 + ((3.48 - 0.9) * i) / nz, b = B(z) * 0.995, s = S(z);
      for (let j = 0; j <= nx; j++) { const u = (j / nx) * 2 - 1; pos.push(u * b, s + 0.05 * (1 - u * u) * Math.min(1, b), z); }
    }
    for (let i = 0; i < nz; i++) for (let j = 0; j < nx; j++) {
      const a = i * (nx + 1) + j, b = a + 1, c = a + nx + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    L.white.push(g);
    // teak hatch & bow cleat
    L.teak.push(topUV(at(rbox(0.6, 0.04, 0.6, 0.02), 0, S(1.9) + 0.07, 1.9)));
    L.chrome.push(at(rbox(0.22, 0.04, 0.05, 0.02), 0, S(3.0) + 0.06, 3.0));
  }
  // cockpit floor and gunwale caps (teak)
  {
    const nz = 24, pos = [], idx = [];
    for (let i = 0; i <= nz; i++) {
      const z = -3.38 + ((0.9 + 3.38) * i) / nz, b = B(z) * 0.93;
      pos.push(-b, 0.3, z, b, 0.3, z);
    }
    for (let i = 0; i < nz; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    L.teak.push(topUV(g));
    for (const s of [-1, 1]) {
      const cp = [], ci = [];
      for (let i = 0; i <= nz; i++) {
        const z = -3.48 + ((0.95 + 3.48) * i) / nz, b = B(z), y = S(z) + 0.012;
        cp.push(s * (b - 0.15), y, z, s * (b + 0.01), y, z);
      }
      for (let i = 0; i < nz; i++) { const a = i * 2; if (s > 0) ci.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else ci.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
      cg.setIndex(ci);
      cg.computeVertexNormals();
      L.teak.push(topUV(cg));
      L.teak.push(topUV(at(new THREE.BoxGeometry(0.75, 0.06, 0.5), s * 0.72, 0.16, -3.72))); // swim platform
      for (const z of [-3.2, -0.3]) L.chrome.push(at(rbox(0.05, 0.04, 0.2, 0.015), s * (B(z) - 0.07), S(z) + 0.04, z));
    }
    // swim ladder
    for (const s of [-1, 1]) L.chrome.push(cylBetween(V3(0.72 + s * 0.15, 0.2, -3.9), V3(0.72 + s * 0.15, -0.5, -3.95), 0.012, 6));
    for (const y of [-0.05, -0.3]) L.chrome.push(cylBetween(V3(0.57, y, -3.92), V3(0.87, y, -3.92), 0.012, 6));
  }
  // seating
  L.white.push(at(rbox(2.0, 0.32, 0.6, 0.05), 0, 0.46, -2.85));
  L.leather.push(at(rbox(2.0, 0.17, 0.62, 0.07), 0, 0.7, -2.85));
  L.leather.push(at(rbox(2.0, 0.44, 0.16, 0.07).rotateX(-0.18), 0, 1.0, -3.22));
  for (const s of [-1, 1]) {
    L.leather.push(at(rbox(0.5, 0.16, 1.0, 0.06), s * 0.82, 0.7, -2.0));
    const x = s * 0.45;
    L.chrome.push(at(new THREE.CylinderGeometry(0.05, 0.12, 0.42, 16), x, 0.51, -0.5));
    L.leather.push(at(rbox(0.56, 0.14, 0.52, 0.06), x, 0.8, -0.5));
    L.leather.push(at(rbox(0.56, 0.52, 0.13, 0.06).translate(0, 0.26, 0).rotateX(-0.2), x, 0.84, -0.78));
    // consoles
    L.white.push(at(rbox(0.68, 0.8, 0.52, 0.08), x, 0.7, 0.42));
    L.black.push(at(rbox(0.62, 0.05, 0.42, 0.02).rotateX(-0.3), x, 1.12, 0.4));
  }
  L.black.push(at(new THREE.BoxGeometry(0.38, 0.2, 0.01).rotateX(-0.6), -0.45, 1.2, 0.5)); // chart plotter
  L.chrome.push(at(rbox(0.06, 0.18, 0.06, 0.02).rotateX(0.4), -0.2, 1.2, 0.4)); // throttle
  // windscreen
  {
    const segs = 24, pos = [], idx = [], top = [];
    for (let j = 0; j <= 1; j++) for (let i = 0; i <= segs; i++) {
      const phi = (i / segs * 2 - 1) * 1.15;
      const x = Math.sin(phi) * 1.05, zb = 0.95 - 0.55 * (1 - Math.cos(phi));
      const y = S(zb) + 0.03 + j * 0.55, z = zb - j * 0.22;
      pos.push(x, y, z);
      if (j === 1) top.push(V3(x, y, z));
    }
    for (let i = 0; i < segs; i++) { const a = i, b = i + 1, c = i + segs + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    L.glass.push(g);
    L.chrome.push(tube(top, 0.016, 48, 6));
  }
  // radar arch, masthead and nav lights
  L.chrome.push(tube([V3(-1.0, S(-1.2), -1.2), V3(-0.92, 1.5, -1.3), V3(-0.6, 1.95, -1.38), V3(0, 2.0, -1.4), V3(0.6, 1.95, -1.38), V3(0.92, 1.5, -1.3), V3(1.0, S(-1.2), -1.2)], 0.04, 80, 10));
  L.head.push(at(new THREE.SphereGeometry(0.05, 12, 8), 0, 2.09, -1.4));
  L.chrome.push(at(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 6), 0, 2.04, -1.4));
  L.port.push(at(rbox(0.04, 0.06, 0.14, 0.015), B(2.2) - 0.02, S(2.2) + 0.08, 2.2));
  L.starboard.push(at(rbox(0.04, 0.06, 0.14, 0.015), -(B(2.2) - 0.02), S(2.2) + 0.08, 2.2));
  // bow rails & stanchions
  {
    const pts = [];
    for (let z = 1.0; z <= 3.2; z += 0.2) pts.push(V3(B(z) - 0.06, S(z) + 0.32, z));
    pts.push(V3(0, S(3.38) + 0.32, 3.4));
    for (let z = 3.2; z >= 1.0; z -= 0.2) pts.push(V3(-(B(z) - 0.06), S(z) + 0.32, z));
    L.chrome.push(tube(pts, 0.016, 90, 6));
    for (let z = 1.1; z <= 3.1; z += 0.5) for (const s of [-1, 1]) {
      const x = s * (B(z) - 0.06);
      L.chrome.push(cylBetween(V3(x, S(z), z), V3(x, S(z) + 0.32, z), 0.011, 6));
    }
  }
  // outboard engine
  L.black.push(at(rbox(0.52, 0.66, 0.62, 0.14, 4), 0, 0.92, -3.88));
  L.white.push(at(rbox(0.5, 0.06, 0.6, 0.02), 0, 0.62, -3.88));
  L.black.push(at(rbox(0.16, 0.95, 0.3, 0.05), 0, 0.14, -3.95));
  L.black.push(at(new THREE.BoxGeometry(0.34, 0.02, 0.4), 0, -0.24, -3.98));
  L.black.push(at(new THREE.CylinderGeometry(0.075, 0.06, 0.44, 16).rotateX(Math.PI / 2), 0, -0.42, -3.98));
  L.black.push(at(new THREE.BoxGeometry(0.02, 0.16, 0.2), 0, -0.55, -3.98));
  L.chrome.push(at(new THREE.BoxGeometry(0.3, 0.012, 0.12), 0, 1.12, -3.6)); // cowl trim
  const prop = new THREE.Group();
  prop.position.set(0, -0.42, -4.22);
  {
    const pg = [new THREE.ConeGeometry(0.05, 0.12, 16).rotateX(-Math.PI / 2)];
    for (let k = 0; k < 3; k++) {
      const bl = rbox(0.11, 0.17, 0.012, 0.005, 2);
      bl.translate(0, 0.11, 0);
      bl.rotateY(0.45);
      bl.rotateZ((k / 3) * TAU);
      pg.push(bl);
    }
    prop.add(mesh(merge(pg), M.chrome));
  }
  root.add(prop);

  const out = {};
  for (const k of Object.keys(L)) {
    if (!L[k].length) continue;
    const m = mesh(merge(L[k]), M[k], { cast: !['glass', 'head', 'port', 'starboard'].includes(k) });
    m.name = k;
    root.add(m);
    out[k] = m;
  }
  const sw = steeringWheel(M.chrome, 0.18);
  sw.holder.position.set(-0.45, 1.2, 0.16);
  sw.holder.rotation.x = -0.55;
  root.add(sw.holder);
  return {
    root, propeller: prop, steering: sw.wheel,
    lights: { head: M.head, tail: M.port, port: M.port, starboard: M.starboard },
    seat: { x: -0.45, y: 1.45, z: -0.5 }, exitOffset: { x: 0, z: -4.3 }, footprint: [2.4, 7.0],
    shadowMeshes: [out.leather, out.chrome].filter(Boolean),
  };
}

// ------------------------------------------------------------------ install
export function buildVehicles(ctx) {
  const group = new THREE.Group();
  group.name = 'vehicles';
  const list = [];
  const shadowMeshes = [];
  const cars = [
    { id: 'car-gt', name: 'Aurelia GT', build: buildGT, x: 49, unlock: { stage: 13 } },
    { id: 'car-suv', name: 'Voltera EV', build: buildSUV, x: 57, unlock: { reward: 'car-suv' } },
    { id: 'car-roadster', name: 'Riviera Roadster', build: buildRoadster, x: 65, unlock: { reward: 'car-roadster' } },
  ];
  for (const c of cars) {
    const v = c.build();
    v.root.position.set(c.x, 0, 33.5);
    v.root.rotation.y = 0;
    group.add(v.root);
    shadowMeshes.push(...v.shadowMeshes);
    const [w, d] = v.footprint;
    ctx.ground?.setGroup?.(`vehicle:${c.id}`, [{ x0: c.x - w / 2, x1: c.x + w / 2, z0: 33.5 - d / 2, z1: 33.5 + d / 2, y0: 0, y1: 1.6 }], true);
    v.root.userData.vehicleId = c.id;
    list.push({
      id: c.id, kind: 'car', name: c.name, object: v.root,
      parts: { wheels: v.wheels, steerPivots: v.steer, steering: v.steering, doors: v.doors, lights: v.lights },
      seat: v.seat, exitOffset: v.exitOffset, unlock: c.unlock, footprint: v.footprint,
    });
  }

  const boatV = buildBoat();
  const moor = outdoor.boatMooring, waterY = outdoor.river.waterY;
  boatV.root.position.set(moor.x, waterY, moor.z);
  boatV.root.rotation.y = moor.yaw;
  boatV.root.userData.vehicleId = 'boat';
  group.add(boatV.root);
  shadowMeshes.push(...boatV.shadowMeshes);
  const boat = {
    id: 'boat', kind: 'boat', name: 'Serenity', object: boatV.root,
    parts: { wheels: [], steerPivots: [], steering: boatV.steering, doors: [], propeller: boatV.propeller, lights: boatV.lights },
    seat: boatV.seat, exitOffset: boatV.exitOffset, unlock: { stage: 14 }, footprint: boatV.footprint,
  };
  list.push(boat);

  const phase = Math.random() * 10;
  return {
    group,
    list,
    update(dt, time) {
      const o = boat.object;
      if (o.userData.driven === true) return;
      const t = time + phase;
      o.position.y = waterY + 0.04 * Math.sin(t * 1.3) + 0.015 * Math.sin(t * 2.7 + 1.0);
      o.rotation.x = 0.0105 * Math.sin(t * 1.1 + 0.6);
      o.rotation.z = 0.0105 * Math.sin(t * 0.83 + 2.1);
    },
    setQuality(q) {
      const on = q !== 'low';
      for (const m of shadowMeshes) m.castShadow = on;
    },
  };
}
