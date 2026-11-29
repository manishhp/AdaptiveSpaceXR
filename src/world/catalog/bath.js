// Master bathroom catalog (FURN-B). Contract: docs/ARCHITECTURE.md §8.
//
// Categories: vanity, bathMirror, shower, bathtub, toilet, towelRail, linenCabinet.
// Option index: 0 = classic, 1 = modern, 2 = premium / contemporary.
//
// Conventions (same as kitchen.js, whose helpers are reused here):
//   * Builders return a THREE.Group with its origin on the floor at the item's
//     centre, front facing +Z, fitted to slot.size. The back face is at
//     z = -size.d / 2, so wall-standing / wall-hung items are placed with their
//     slot centre at wall surface + size.d / 2.
//   * bathMirror: the mirror's bottom edge is params.bottom (default 1.15 m)
//     above the slot floor; the origin stays on the floor.
//   * shower: params.wallL / params.wallR say whether the local -X / +X side is
//     a room wall (default wallL = true, wallR = false); the back (-Z) is always
//     a wall. Glass goes on the open sides. params.ceilingY caps the height.
//   * parts.water (Group, starts hidden) is the running water of sink / shower /
//     bath filler; vanity also lists every basin's stream in parts.waters.
//     bathtub: parts.surface (bath water + foam, starts hidden) for filling.
//     Door pivots carry userData.openAngle (rotation.y), drawers userData.openSlide.
//   * anchors (local {x, y, z, yaw}; yaw 0 = character faces +Z):
//       use   - standing in front of the item, facing it (yaw = PI)
//       useB  - vanity: in front of the second basin
//       bath  - bathtub: lying in the water, head towards -X (yaw = PI / 2)
//       shower: `use` is under the shower head, facing out of the enclosure.
import * as THREE from 'three';
import { MAT, rand } from '../../render/matlib.js';
import {
  PI, HP, G, Kit, mesh, pivot, dims, P, pickV, use, M, OLD, cobweb, stain, crack, barPull, front, basin, drain, bottle, glassware,
} from './kitchen.js';

const hex = (v) => new THREE.Color(v.swatch).getHex();
const towelMat = (c) => MAT.fabric(c, { weave: 'cotton' });

// ------------------------------------------------------------------ small parts
// Stack of folded towels resting on y.
function towelFold(k, mat, x, y, z, w = 0.3, d = 0.24, n = 3) {
  for (let i = 0; i < n; i++) k.add(G.rbox(w - (i % 2) * 0.012, 0.052, d, 0.022, 3), mat, x + (i % 2 ? 0.006 : -0.004), y + 0.026 + i * 0.053, z, 0, (i % 2 ? 0.035 : -0.02), 0);
}

// Towel hung over a horizontal bar running along X at (x, y, z).
function towelDrape(k, mat, x, y, z, w = 0.4, drop = 0.45, r = 0.014) {
  k.add(G.cyl(r + 0.011, r + 0.011, w, 18), mat, x, y, z, 0, 0, HP);
  k.add(G.rbox(w, drop, 0.014, 0.006), mat, x, y - drop / 2, z + r + 0.006);
  k.add(G.rbox(w, drop * 0.78, 0.014, 0.006), mat, x, y - drop * 0.39, z - r - 0.006);
}

// Cross-head handle on a stem (classic taps / valves). Axis up.
function crossHandle(k, m, x, y, z, s = 1, cap = MAT.porcelain(0xffffff)) {
  k.add(G.cyl(0.011 * s, 0.014 * s, 0.05 * s, 14), m, x, y + 0.025 * s, z);
  for (let i = 0; i < 4; i++) {
    const a = i * HP + PI / 4;
    k.add(G.cyl(0.004 * s, 0.005 * s, 0.038 * s, 8), m, x + Math.cos(a) * 0.019 * s, y + 0.055 * s, z + Math.sin(a) * 0.019 * s, 0, -a, HP);
    k.add(G.sph(0.0065 * s, 10, 8), m, x + Math.cos(a) * 0.038 * s, y + 0.055 * s, z + Math.sin(a) * 0.038 * s);
  }
  k.add(G.cyl(0.007 * s, 0.007 * s, 0.006, 12), cap, x, y + 0.06 * s, z);
}

// Deck taps. Each returns the spout tip [x, y, z].
function tapClassic(k, m, x, y, z, reach) {
  k.add(G.cyl(0.028, 0.032, 0.014, 24), m, x, y + 0.007, z);
  k.add(G.cyl(0.014, 0.017, 0.15, 18), m, x, y + 0.085, z);
  k.add(G.tube([[x, y + 0.15, z], [x, y + 0.215, z + 0.02], [x, y + 0.225, z + reach * 0.6], [x, y + 0.185, z + reach]], 0.0105, 32, 10), m);
  k.add(G.cyl(0.013, 0.012, 0.02, 14), m, x, y + 0.178, z + reach);
  for (const s of [-1, 1]) {
    k.add(G.cyl(0.022, 0.025, 0.012, 20), m, x + s * 0.085, y + 0.006, z);
    crossHandle(k, m, x + s * 0.085, y + 0.012, z);
  }
  return [x, y + 0.168, z + reach];
}

function tapTall(k, m, x, y, z, reach, h = 0.3) {
  k.add(G.cyl(0.026, 0.03, 0.02, 24), m, x, y + 0.01, z);
  k.add(G.cyl(0.015, 0.018, h, 18), m, x, y + h / 2, z);
  k.add(G.tube([[x, y + h - 0.01, z], [x, y + h + 0.045, z + 0.03], [x, y + h + 0.04, z + reach * 0.7], [x, y + h - 0.02, z + reach]], 0.011, 32, 10), m);
  k.add(G.cyl(0.0055, 0.0065, 0.075, 10), m, x + 0.032, y + h * 0.62, z, 0, 0, -1.2);
  return [x, y + h - 0.03, z + reach];
}

function tapWall(k, m, x, y, zWall, reach = 0.18) {
  k.add(G.rbox(0.075, 0.075, 0.01, 0.004), m, x, y, zWall + 0.005);
  k.add(G.rbox(0.026, 0.018, reach, 0.004), m, x, y, zWall + reach / 2 + 0.01);
  k.add(G.box(0.016, 0.002, 0.01), M.shadow(), x, y - 0.009, zWall + reach + 0.002);
  return [x, y - 0.012, zWall + reach];
}

// Hidden water stream from tip down to bottomY.
function streamGroup(tip, bottomY, r = 0.0055) {
  const w = new THREE.Group();
  const L = Math.max(0.04, tip[1] - bottomY);
  mesh(w, G.cyl(r, r * 1.4, L, 12, true), M.water(), tip[0], tip[1] - L / 2, tip[2], 0, 0, 0, false);
  mesh(w, G.circle(0.045, 20), M.water(), tip[0], bottomY + 0.004, tip[2], -HP, 0, 0, false);
  w.visible = false;
  return w;
}

function ellipsePts(a, b, y, zc = 0, n = 72) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * PI * 2;
    pts.push([Math.cos(t) * a, y, zc + Math.sin(t) * b]);
  }
  return pts;
}

function ellipseShape(a, b, holeA = 0, holeB = 0, holeZ = 0) {
  const s = new THREE.Shape();
  s.absellipse(0, 0, a, b, 0, PI * 2, false);
  if (holeA > 0) {
    const h = new THREE.Path();
    h.absellipse(0, -holeZ, holeA, holeB, 0, PI * 2, true);
    s.holes.push(h);
  }
  return s;
}

// Arched outline (flat bottom at oy, semicircular top), width w, total height h.
function archPath(path, w, h, ox = 0, oy = 0) {
  const r = w / 2;
  path.moveTo(ox - r, oy);
  path.lineTo(ox + r, oy);
  path.lineTo(ox + r, oy + h - r);
  path.absarc(ox, oy + h - r, r, 0, PI, false);
  path.lineTo(ox - r, oy);
  return path;
}

// ================================================================== VANITY
const VAN_V0 = [
  { id: 'sage', name: 'Sage green', swatch: '#8b9a84' },
  { id: 'cream', name: 'Antique cream', swatch: '#e8e1cf' },
  { id: 'navy', name: 'Hague navy', swatch: '#2f3c4f' },
];
const VAN_V1 = [
  { id: 'oak', name: 'Natural oak', swatch: '#b48a5a' },
  { id: 'walnut', name: 'Walnut', swatch: '#6b4a32' },
  { id: 'graphite', name: 'Graphite lacquer', swatch: '#3b3d40' },
];
const STONE_V = [
  { id: 'travertine', name: 'Honed travertine', swatch: '#d9c7a6' },
  { id: 'nero', name: 'Nero Marquina', swatch: '#1b1b1d' },
  { id: 'onyx', name: 'Honey onyx', swatch: '#e8d9b0' },
];

function buildVanity(slot, kind, vid, dmg) {
  const S = dims(slot, 1.8, 0.55, 0.9), p = P(slot);
  const W = S.w, D = S.d, H = Math.min(S.h, 0.92), zb = -D / 2, zf = D / 2;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(Math.round(W * 100) + (dmg ? 9 : 0));
  const n = dmg ? 1 : (p.basins ?? (W >= 1.4 ? 2 : 1));
  const bx = n === 2 ? [-W / 4, W / 4] : [0];
  const doors = [], drawers = [], tips = [];
  let bowlY;

  // Pair of hinged doors filling x0..x1, y0..y1 on plane z; extra(dk, a, b, dh, hinge) decorates a door.
  const doorPair = (st, x0, x1, y0, y1, z, extra) => {
    const dw = (x1 - x0) / 2 - 0.002, dh = y1 - y0;
    for (const side of [-1, 1]) {
      const hinge = side < 0 ? 'L' : 'R';
      const pv = pivot(g, side < 0 ? x0 + 0.001 : x1 - 0.001, y0, z, side < 0 ? -1.6 : 1.6);
      const dk = new Kit();
      const a = side < 0 ? 0 : -dw, b = side < 0 ? dw : 0;
      front(dk, st, a, 0, b, dh, 0, { hinge });
      extra?.(dk, a, b, dh, hinge);
      dk.into(pv);
      doors.push(pv);
    }
  };

  if (dmg || kind === 'classic') {
    // Furniture-style washstand: corner posts on turned feet, marble top, undermount basins.
    const v = pickV(VAN_V0, vid);
    const body = dmg ? OLD.paint(0xd8cfb8) : MAT.paint(hex(v), { gloss: 0.35 });
    const hm = dmg ? OLD.rust() : MAT.metal(v.id === 'navy' ? 'brass' : 'bronze');
    const tapM = dmg ? OLD.chrome() : v.id === 'navy' ? M.brass() : M.chrome();
    const st = { front: 'shaker', door: body, handle: 'classic', hm };
    const topM = dmg ? MAT.dirty(MAT.plastic(0xd9ccb0, { gloss: 0.25 }), 0.7) : MAT.marble(v.id === 'navy' ? 'calacatta' : 'carrara');
    const bowlM = dmg ? OLD.ceramic() : MAT.ceramic(0xf7f5ef);
    const tT = 0.03, legH = 0.2, cTop = H - tT;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const px = sx * (W / 2 - 0.035), pz = sz * (D / 2 - 0.035);
      k.add(G.rbox(0.07, cTop - legH, 0.07, 0.006), body, px, legH + (cTop - legH) / 2, pz);
      k.add(G.lathe([[0, 0], [0.022, 0], [0.026, 0.02], [0.017, 0.06], [0.03, 0.11], [0.02, 0.17], [0.033, 0.2], [0, 0.2]], 18), body, px, 0, pz);
    }
    const cx0 = -W / 2 + 0.07, cx1 = W / 2 - 0.07, fz = zf - 0.07;
    k.add(G.box(cx1 - cx0, cTop - legH - 0.02, D - 0.1), body, 0, legH + 0.02 + (cTop - legH - 0.02) / 2, -0.02);
    k.add(G.rbox(cx1 - cx0, 0.055, 0.022, 0.004), body, 0, legH + 0.0275, fz + 0.011);
    const secW = (cx1 - cx0) / n;
    for (let i = 0; i < n; i++) {
      const sx0 = cx0 + i * secW + (i > 0 ? 0.025 : 0), sx1 = cx0 + (i + 1) * secW - (i < n - 1 ? 0.025 : 0);
      if (i > 0) k.add(G.rbox(0.05, cTop - legH, 0.022, 0.004), body, sx0 - 0.025, legH + (cTop - legH) / 2, fz + 0.011);
      front(k, { ...st, handle: 'none' }, sx0, cTop - 0.17, sx1, cTop - 0.012, fz); // false drawer under the basin
      if (dmg) {
        // one door hanging off its lower hinge, the other missing
        const dw = (sx1 - sx0) / 2 - 0.002, dh = cTop - 0.18 - (legH + 0.06);
        const pv = new THREE.Group();
        pv.position.set(sx0 + 0.001, legH + 0.06, fz);
        pv.rotation.set(0.05, -0.75, -0.12);
        const dk = new Kit();
        front(dk, st, 0, 0, dw, dh, 0, { hinge: 'L' });
        dk.into(pv);
        g.add(pv);
        k.add(G.box(dw, dh, 0.004), M.shadow(), sx1 - dw / 2, legH + 0.06 + dh / 2, fz - 0.01);
      } else doorPair(st, sx0, sx1, legH + 0.06, cTop - 0.18, fz);
    }
    const holes = bx.map((x) => ({ x0: x - 0.2, x1: x + 0.2, z0: -0.13, z1: 0.15, r: 0.1 }));
    if (dmg) {
      k.add(G.slab(-W / 2, zb, W * 0.18, zf, tT, { r: 0.01, bevel: 0.006, holes }), topM, 0, cTop, 0);
      k.add(G.slab(W * 0.18 + 0.07, zb, W / 2, zf, tT, { r: 0.01, bevel: 0.006 }), topM, 0, cTop, 0);
      k.add(G.slab(W * 0.18, zb, W * 0.18 + 0.07, zf - 0.08, tT, { bevel: 0.004 }), topM, 0, cTop, 0);
      crack(k, R, -W / 4, H + 0.0012, 0.12, 0.5, -0.4);
    } else {
      k.add(G.slab(-W / 2, zb, W / 2, zf, tT, { r: 0.012, bevel: 0.008, holes }), topM, 0, cTop, 0);
      k.add(G.cyl(0.007, 0.007, W - 0.02, 12, false, 0, PI), topM, 0, cTop, zf - 0.008, 0, 0, HP); // ogee nosing
    }
    k.add(G.rbox(W, 0.1, 0.02, 0.005), topM, 0, H + 0.05, zb + 0.01); // upstand
    bowlY = cTop - 0.15;
    for (const x of bx) {
      basin(k, bowlM, x - 0.22, x + 0.22, -0.15, 0.17, cTop, 0.15, 0.012, 0.03);
      drain(k, x, bowlY + 0.012, 0.01, tapM);
      tips.push(tapClassic(k, tapM, x, H, zb + 0.075, 0.01 - (zb + 0.075)));
    }
    if (!dmg) {
      const mx = n === 2 ? 0 : W / 2 - 0.2;
      bottle(k, mx - 0.07, H, -0.06, 0.55, MAT.plastic(0x8a5a2b, { gloss: 1 }), M.brass());
      towelFold(k, towelMat(0xf4f1ea), mx + 0.09, H, 0.04, 0.2, 0.2, 2);
    } else {
      for (let i = 0; i < 4; i++) stain(k, 0.3 + R() * 0.3, 0.25, -W / 2 + R() * W, 0.35 + R() * 0.3, fz + 0.022);
      stain(k, 0.3, 0.2, 0, bowlY + 0.014, 0.01, -HP);
      k.add(G.box(0.08, 0.004, 0.12), OLD.rust(), 0.04, bowlY + 0.07, -0.145, 0, 0, 0.3); // rust streak
      cobweb(g, -W / 2 + 0.07, cTop - 0.01, fz + 0.03, 0.22, 0, 0, -HP);
    }
  } else if (kind === 'modern') {
    // Wall-hung floating vanity with an integrated solid-surface trough and wall spouts.
    const v = pickV(VAN_V1, vid);
    const body = v.id === 'graphite' ? MAT.paint(0x3b3d40, { gloss: 0.7 }) : MAT.wood(v.id, { finish: 'satin' });
    const solid = MAT.plastic(0xf3f2ee, { gloss: 0.35 });
    const inner = MAT.paint(0xf1f0ec, { gloss: 0.4 });
    const tapM = v.id === 'graphite' ? M.brass() : M.blackSteel();
    const yb = 0.42, tT = 0.045, cTop = H - tT, fy0 = cTop - 0.16, fz = zf - 0.05;
    k.add(G.box(W - 0.04, fy0 - yb, D - 0.05), body, 0, yb + (fy0 - yb) / 2, -0.025);
    for (const s of [-1, 1]) k.add(G.box(0.02, cTop - yb, D - 0.05), body, s * (W / 2 - 0.01), yb + (cTop - yb) / 2, -0.025);
    k.add(G.rbox(W, 0.155, 0.02, 0.002), body, 0, fy0 + 0.0775, fz + 0.01);
    const secW = W / n;
    for (let i = 0; i < n; i++) {
      const x0 = -W / 2 + i * secW + 0.002, x1 = x0 + secW - 0.004, cx = (x0 + x1) / 2, dh = fy0 - 0.004 - yb;
      const dr = new THREE.Group();
      dr.userData.openSlide = 0.34;
      const dk = new Kit();
      dk.add(G.rbox(x1 - x0, dh, 0.02, 0.002), body, cx, yb + dh / 2, fz + 0.01);
      dk.add(G.box(x1 - x0 - 0.04, 0.01, 0.006), M.shadow(), cx, yb + dh - 0.012, fz + 0.0205); // finger groove
      basin(dk, inner, x0 + 0.03, x1 - 0.03, zb + 0.06, fz, yb + dh - 0.04, dh - 0.06, 0.012, 0.004);
      const tc = [0xd9d6cf, 0x8f9a94, 0xf3f1ec];
      for (let j = 0; j < Math.floor((x1 - x0 - 0.1) / 0.1); j++) {
        dk.add(G.cyl(0.042, 0.042, 0.24, 16), towelMat(tc[j % 3]), x0 + 0.1 + j * 0.1, yb + 0.07, (zb + 0.06 + fz) / 2, HP, 0, 0);
      }
      dk.into(dr);
      g.add(dr);
      drawers.push(dr);
    }
    const hx = n === 2 ? W / 2 - 0.14 : Math.min(0.3, W / 2 - 0.12);
    k.add(G.slab(-W / 2, zb, W / 2, zf - 0.02, tT, { r: 0.006, bevel: 0.004, holes: [{ x0: -hx, x1: hx, z0: -0.12, z1: 0.16, r: 0.03 }] }), solid, 0, cTop, 0);
    basin(k, solid, -hx - 0.01, hx + 0.01, -0.13, 0.17, H - 0.002, 0.12, 0.01, 0.012);
    bowlY = H - 0.12;
    for (const x of bx) {
      drain(k, x, bowlY + 0.01, 0.02, M.chrome());
      tips.push(tapWall(k, tapM, x, H + 0.17, zb, 0.17));
      k.add(G.cyl(0.026, 0.026, 0.01, 20), tapM, x + 0.13, H + 0.17, zb + 0.005, HP, 0, 0);
      k.add(G.cyl(0.0055, 0.0055, 0.07, 10), tapM, x + 0.13, H + 0.17, zb + 0.045, HP, 0, 0);
    }
    const pm = MAT.ceramic(0xe9e4da);
    k.add(G.cyl(0.032, 0.035, 0.14, 20), pm, 0, H + 0.07, zb + 0.07);
    k.add(G.cyl(0.008, 0.008, 0.03, 10), tapM, 0, H + 0.155, zb + 0.07);
    k.add(G.box(0.012, 0.008, 0.05), tapM, 0, H + 0.17, zb + 0.09);
    const led = MAT.emissive(0xfff0d8, 2);
    k.add(G.box(W - 0.1, 0.006, 0.02), led, 0, yb - 0.003, fz - 0.06);
    g.userData.fixtures = [{ position: new THREE.Vector3(0, yb - 0.12, zf), color: 0xfff0d8, intensity: 0.6, distance: 2.0, mats: [led], kind: 'point' }];
  } else {
    // Sculpted stone vanity: fluted doors, brass inlay, vessel basins and tall gold spouts.
    const v = pickV(STONE_V, vid);
    const stone = MAT.marble(v.id);
    const gold = M.gold();
    const vesselM = v.id === 'nero' ? MAT.marble('calacatta') : MAT.porcelain(0xf7f5f0);
    const tT = 0.05, topY = H - 0.14, bTop = topY - tT, fz = zf - 0.06;
    k.add(G.box(W - 0.1, 0.08, D - 0.12), gold, 0, 0.04, -0.04);
    k.add(G.box(W - 0.02, bTop - 0.08, D - 0.06), stone, 0, 0.08 + (bTop - 0.08) / 2, -0.03);
    k.add(G.slab(-W / 2, zb, W / 2, zf, tT, { r: 0.012, bevel: 0.006 }), stone, 0, bTop, 0);
    k.add(G.box(W - 0.02, 0.01, 0.006), gold, 0, bTop - 0.006, fz + 0.003);
    const st = { front: 'slab', door: stone, handle: 'none', edgeR: 0.003 };
    const secW = (W - 0.02) / n;
    for (let i = 0; i < n; i++) {
      const x0 = -W / 2 + 0.01 + i * secW, x1 = x0 + secW;
      doorPair(st, x0 + 0.002, x1 - 0.002, 0.085, bTop - 0.012, fz, (dk, a, b, dh, hinge) => {
        const free = hinge === 'L' ? b : a;
        for (let x = a + 0.03; x < b - 0.02; x += 0.034) {
          if (Math.abs(x - free) < 0.06) continue;
          dk.add(G.cyl(0.014, 0.014, dh - 0.06, 12, false, -HP, PI), stone, x, dh / 2, 0.019);
        }
        barPull(dk, gold, free + (hinge === 'L' ? -0.035 : 0.035), dh * 0.62, 0.019, Math.min(0.3, dh * 0.5), true, 0.006, 0.03);
      });
    }
    bowlY = topY + 0.025;
    for (const x of bx) {
      k.add(G.lathe([[0, 0], [0.07, 0], [0.12, 0.015], [0.19, 0.07], [0.215, 0.135], [0.205, 0.14], [0.19, 0.13], [0.165, 0.075], [0.1, 0.032], [0, 0.025]], 40), vesselM, x, topY, 0.03);
      drain(k, x, bowlY, 0.03, gold);
      tips.push(tapTall(k, gold, x, topY, zb + 0.07, (0.03 - 0.06) - (zb + 0.07), 0.3));
    }
    // brass tray with perfume bottles
    const tx = n === 2 ? 0 : W / 2 - 0.16;
    k.add(G.rbox(0.24, 0.012, 0.14, 0.004), gold, tx, topY + 0.006, -0.06);
    k.add(G.lathe([[0, 0], [0.03, 0], [0.032, 0.08], [0.012, 0.1], [0, 0.1]], 18), M.smoked(), tx - 0.05, topY + 0.012, -0.06);
    k.add(G.sph(0.016, 14, 10), gold, tx - 0.05, topY + 0.125, -0.06);
    k.add(G.rbox(0.06, 0.12, 0.04, 0.01), MAT.glass({ tint: 0xe8c9a0, opacity: 0.45 }), tx + 0.05, topY + 0.072, -0.06);
    k.add(G.cyl(0.012, 0.012, 0.03, 12), gold, tx + 0.05, topY + 0.147, -0.06);
  }

  k.into(g);
  const waters = tips.map((t) => {
    const w = streamGroup(t, bowlY);
    g.add(w);
    return w;
  });
  const parts = {};
  if (!dmg) {
    parts.water = waters[0];
    parts.waters = waters;
    if (doors.length) { parts.doors = doors; parts.door = doors[0]; }
    if (drawers.length) parts.drawers = drawers;
  }
  g.userData.parts = parts;
  g.userData.anchors = { use: use(D / 2 + 0.42, bx[0]) };
  if (bx.length > 1) g.userData.anchors.useB = use(D / 2 + 0.42, bx[1]);
  g.userData.footprint = [W, D];
  return g;
}

// ================================================================== MIRROR
const MIR_V0 = [
  { id: 'gilt', name: 'Antique gilt', swatch: '#c9a45a' },
  { id: 'silver', name: 'Silver leaf', swatch: '#c9c9c4' },
  { id: 'ivory', name: 'Painted ivory', swatch: '#ece6d6' },
];
const MIR_V1 = [
  { id: 'warm', name: 'Warm white light', swatch: '#ffe2b8' },
  { id: 'neutral', name: 'Neutral light', swatch: '#fff4e4' },
  { id: 'cool', name: 'Daylight', swatch: '#e4f0ff' },
];
const MIR_V2 = [
  { id: 'brass', name: 'Brushed brass', swatch: '#d2a85c' },
  { id: 'bronze', name: 'Patinated bronze', swatch: '#9c6b3e' },
  { id: 'black', name: 'Blackened steel', swatch: '#1d1e20' },
];

function buildMirror(slot, kind, vid, dmg) {
  const S = dims(slot, 1.6, 0.06, 1.0), p = P(slot);
  const W = S.w, H = S.h, D = S.d, zb = -D / 2, y0 = p.bottom ?? 1.15;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(61);
  const glassMat = dmg ? OLD.chrome() : M.chrome();
  const glasses = [];
  if (dmg || kind === 'classic') {
    // Bevelled glass in a moulded frame with a carved crest.
    const v = pickV(MIR_V0, vid);
    const fm = dmg ? OLD.paint(0xcfc6b0) : v.id === 'ivory' ? MAT.paint(0xece6d6, { gloss: 0.4 }) : v.id === 'silver' ? M.chrome() : M.gold();
    const fw = Math.min(0.09, W * 0.08), crest = dmg ? 0 : Math.min(0.16, H * 0.16), mh = H - crest;
    const cy = y0 + mh / 2;
    k.add(G.box(W - 2 * fw + 0.02, mh - 2 * fw + 0.02, 0.006), glassMat, 0, cy, zb + 0.012);
    k.add(G.rbox(W - 2 * fw - 0.04, mh - 2 * fw - 0.04, 0.006, 0.002), glassMat, 0, cy, zb + 0.016); // bevel step
    for (const s of [-1, 1]) {
      k.add(G.rbox(fw, mh, 0.04, 0.008), fm, s * (W / 2 - fw / 2), cy, zb + 0.02);
      k.add(G.rbox(W, fw, 0.04, 0.008), fm, 0, cy + s * (mh / 2 - fw / 2), zb + 0.02);
      k.add(G.cyl(0.009, 0.009, mh - fw, 10), fm, s * (W / 2 - fw), cy, zb + 0.042);
      k.add(G.cyl(0.009, 0.009, W - fw * 2, 10), fm, 0, cy + s * (mh / 2 - fw), zb + 0.042, 0, 0, HP);
    }
    for (const s of [-1, 1]) for (const t of [-1, 1]) k.add(G.sph(0.018, 14, 10), fm, s * (W / 2 - fw / 2), cy + t * (mh / 2 - fw / 2), zb + 0.045);
    if (crest > 0) {
      const cw = Math.min(W * 0.5, 0.7);
      k.add(G.extrudeZ([[-cw / 2, 0], [cw / 2, 0], [cw * 0.3, crest * 0.45], [cw * 0.12, crest * 0.7], [0, crest], [-cw * 0.12, crest * 0.7], [-cw * 0.3, crest * 0.45]], 0.035, 0.004), fm, 0, y0 + mh, zb + 0.02);
      k.add(G.sph(0.03, 16, 12), fm, 0, y0 + mh + crest * 0.45, zb + 0.04);
    }
    if (dmg) {
      for (let i = 0; i < 3; i++) crack(k, R, -W * 0.2 + R() * W * 0.3, cy + (R() - 0.5) * mh * 0.4, zb + 0.0165, 0.35 + R() * 0.3, R() * PI * 2);
      for (let i = 0; i < 3; i++) stain(k, 0.3 + R() * 0.3, 0.25 + R() * 0.2, (R() - 0.5) * (W - 0.4), cy + (R() - 0.5) * mh * 0.5, zb + 0.017);
      cobweb(g, -W / 2 + 0.02, y0 + mh, zb + 0.045, 0.3, 0, 0, -HP);
    }
  } else if (kind === 'modern') {
    // Frameless rounded mirror with a backlit LED halo.
    const v = pickV(MIR_V1, vid);
    const col = hex(v);
    const halo = MAT.emissive(col, 2.4);
    const r = Math.min(0.14, W * 0.1, H * 0.1);
    k.add(G.slab(-W / 2 + 0.03, -H / 2 + 0.03, W / 2 - 0.03, H / 2 - 0.03, 0.012, { r, bevel: 0.002 }), MAT.paint(0x1a1b1c, { gloss: 0.2 }), 0, y0 + H / 2, zb, HP, 0, 0);
    k.add(G.slab(-W / 2 + 0.006, -H / 2 + 0.006, W / 2 - 0.006, H / 2 - 0.006, 0.004, { r, bevel: 0 }), halo, 0, y0 + H / 2, zb + 0.013, HP, 0, 0);
    k.add(G.slab(-W / 2 + 0.03, -H / 2 + 0.03, W / 2 - 0.03, H / 2 - 0.03, 0.006, { r: Math.max(0.01, r - 0.02), bevel: 0.0015 }), glassMat, 0, y0 + H / 2, zb + 0.018, HP, 0, 0);
    k.add(G.circle(0.012, 20), MAT.emissive(0xbfe4ff, 1.2), W / 2 - 0.1, y0 + 0.08, zb + 0.0245); // touch sensor
    g.userData.fixtures = [{ position: new THREE.Vector3(0, y0 + H / 2, zb + 0.35), color: col, intensity: 1.1, distance: 3.0, mats: [halo], kind: 'point' }];
  } else {
    // Twin arched mirrors in slim metal frames.
    const v = pickV(MIR_V2, vid);
    const fm = v.id === 'brass' ? M.brass() : v.id === 'bronze' ? MAT.metal('bronze') : M.blackSteel();
    const cnt = W >= 1.3 ? 2 : 1;
    const mw = cnt === 2 ? W / 2 - 0.08 : W, t = 0.022;
    for (let i = 0; i < cnt; i++) {
      const cx = cnt === 2 ? (i ? W / 4 : -W / 4) : 0;
      const outer = archPath(new THREE.Shape(), mw, H);
      outer.holes.push(archPath(new THREE.Path(), mw - 2 * t, H - t, 0, t));
      const fg = new THREE.ExtrudeGeometry(outer, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 40 });
      k.add(fg, fm, cx, y0, zb + 0.008);
      const mg = new THREE.ShapeGeometry(archPath(new THREE.Shape(), mw - 2 * t + 0.01, H - t + 0.005, 0, t - 0.005), 40);
      k.add(mg, glassMat, cx, y0, zb + 0.012);
      k.add(G.rbox(mw - 2 * t, 0.012, 0.05, 0.003), fm, cx, y0 + 0.006, zb + 0.035); // little ledge
    }
  }
  k.into(g);
  if (dmg) g.children.forEach((c) => { if (c.isMesh) { c.rotation.z = 0.025; } });
  g.userData.parts = { glass: glasses[0] || null };
  g.userData.anchors = { use: { x: 0, y: 0, z: D / 2 + 0.75, yaw: PI } };
  return g;
}

// ================================================================== SHOWER
const SH_V0 = [
  { id: 'subway', name: 'White subway', swatch: '#f3f1ec' },
  { id: 'zellige', name: 'Green zellige', swatch: '#2f6f6a' },
  { id: 'hex', name: 'Hexagon', swatch: '#e9e6e0' },
];
const SH_V1 = [
  { id: 'porcelain', name: 'Large-format porcelain', swatch: '#d9d5cd' },
  { id: 'concrete', name: 'Micro-concrete', swatch: '#b9b5ae' },
  { id: 'terrazzo', name: 'Terrazzo', swatch: '#e9e4da' },
];
const SH_V2 = [
  { id: 'calacatta', name: 'Calacatta Gold', swatch: '#f6f3ec' },
  { id: 'nero', name: 'Nero Marquina', swatch: '#1b1b1d' },
  { id: 'verde', name: 'Verde Alpi', swatch: '#1f3d33' },
];

// Glass panel along X (xa..xb) at plane z, with an optional frame.
function glassX(k, gm, fm, xa, xb, z, y0, y1, fw = 0.02) {
  const w = xb - xa, cx = (xa + xb) / 2, h = y1 - y0;
  k.add(G.box(w - (fm ? fw : 0), h - (fm ? fw : 0), 0.008), gm, cx, y0 + h / 2, z);
  if (!fm) return;
  for (const s of [-1, 1]) {
    k.add(G.rbox(fw, h, 0.024, 0.003), fm, cx + s * (w / 2 - fw / 2), y0 + h / 2, z);
    k.add(G.rbox(w, fw, 0.024, 0.003), fm, cx, y0 + h / 2 + s * (h / 2 - fw / 2), z);
  }
}
function glassZ(k, gm, fm, za, zb2, x, y0, y1, fw = 0.02) {
  const d = zb2 - za, cz = (za + zb2) / 2, h = y1 - y0;
  k.add(G.box(0.008, h - (fm ? fw : 0), d - (fm ? fw : 0)), gm, x, y0 + h / 2, cz);
  if (!fm) return;
  for (const s of [-1, 1]) {
    k.add(G.rbox(0.024, h, fw, 0.003), fm, x, y0 + h / 2, cz + s * (d / 2 - fw / 2));
    k.add(G.rbox(0.024, fw, d, 0.003), fm, x, y0 + h / 2 + s * (h / 2 - fw / 2), cz);
  }
}

function buildShower(slot, kind, vid, dmg) {
  const S = dims(slot, 1.8, 1.6, 2.4), p = P(slot);
  const W = S.w, D = S.d, H = Math.min(S.h, (p.ceilingY ?? 3.6) - 0.02);
  const wallL = p.wallL ?? true, wallR = p.wallR ?? false;
  const x0 = -W / 2, x1 = W / 2, zb = -D / 2, zf = D / 2, ct = 0.02;
  const ix0 = x0 + (wallL ? ct : 0), ix1 = x1 - (wallR ? ct : 0), iz0 = zb + ct;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(41 + (dmg ? 3 : 0));
  const style = dmg ? 'classic' : kind;
  const clad = (mat, top) => {
    k.add(G.box(W, top, ct), mat, 0, top / 2, zb + ct / 2);
    if (wallL) k.add(G.box(ct, top, D - ct), mat, x0 + ct / 2, top / 2, iz0 + (D - ct) / 2);
    if (wallR) k.add(G.box(ct, top, D - ct), mat, x1 - ct / 2, top / 2, iz0 + (D - ct) / 2);
  };
  let fT, headY, hx, hz, headR, door = null, fixtures = null;

  if (style === 'classic') {
    const v = pickV(SH_V0, vid);
    const wallM = dmg ? MAT.dirty(MAT.tile('subway'), 0.8) : MAT.tile(v.id);
    const floorM = dmg ? MAT.dirty(MAT.plastic(0xe6dcc2, { gloss: 0.3 }), 0.85) : MAT.ceramic(0xf3f1ec);
    const m = dmg ? OLD.rust() : M.brass();
    fT = dmg ? 0.08 : 0.05;
    clad(wallM, H);
    if (!dmg) k.add(G.rbox(W, 0.03, 0.03, 0.008), MAT.ceramic(0xf3f1ec), 0, 2.1, iz0 + 0.012); // dado cap
    k.add(G.slab(ix0, iz0, ix1, zf, fT, { r: 0.02, bevel: 0.01 }), floorM, 0, 0, 0);
    hx = ix0 + (ix1 - ix0) * 0.45; hz = iz0 + 0.34; headY = 2.0; headR = 0.13;
    const pz = iz0 + 0.06;
    // exposed thermostatic bar valve + riser + rose
    k.add(G.cyl(0.024, 0.024, 0.36, 20), m, hx, 1.05, pz, 0, 0, HP);
    for (const s of [-1, 1]) {
      k.add(G.cyl(0.016, 0.016, 0.06, 14), m, hx + s * 0.13, 1.05, pz - 0.03, HP, 0, 0);
      k.add(G.cyl(0.03, 0.03, 0.03, 20), m, hx + s * 0.2, 1.05, pz, 0, 0, HP);
      crossHandle(k, m, hx + s * 0.215, 1.05, pz, 1.1);
    }
    k.add(G.cyl(0.014, 0.014, 0.97, 14), m, hx, 1.05 + 0.485, pz);
    k.add(G.cyl(0.03, 0.03, 0.02, 16), m, hx, 1.5, pz - 0.035, HP, 0, 0);
    k.add(G.tube([[hx, 2.02, pz], [hx, 2.1, pz + 0.04], [hx, 2.11, hz - 0.1], [hx, 2.08, hz - 0.01], [hx, 2.06, hz]], 0.013, 32, 10), m);
    k.add(G.lathe([[0, 0], [headR, 0], [headR + 0.006, 0.014], [0.06, 0.045], [0.02, 0.06], [0, 0.062]], 40), m, hx, headY, hz);
    k.add(G.circle(headR - 0.01, 40), dmg ? OLD.steel() : M.chrome(), hx, headY - 0.001, hz, HP, 0, 0);
    // hand shower on its hook + hose
    k.add(G.tube([[hx + 0.2, 1.05, pz], [hx + 0.24, 0.8, pz + 0.05], [hx + 0.3, 0.9, pz + 0.04], [hx + 0.32, 1.35, pz + 0.03]], 0.007, 40, 8), dmg ? OLD.chrome() : M.chrome());
    k.add(G.cyl(0.016, 0.012, 0.2, 14), m, hx + 0.32, 1.42, pz + 0.03, 0.12, 0, 0);
    k.add(G.cyl(0.03, 0.026, 0.03, 18), m, hx + 0.32, 1.53, pz + 0.045, 0.12, 0, 0);
    if (dmg) {
      // torn plastic curtain on a sagging rail instead of glass
      const fab = OLD.fabric(0xd8d2c0);
      k.add(G.cyl(0.012, 0.012, ix1 - ix0, 10), OLD.chrome(), (ix0 + ix1) / 2, 2.0, zf - 0.03, 0, 0, HP - 0.01);
      for (let i = 0; i < 5; i++) {
        const cx = ix0 + 0.1 + i * 0.09, hh = 0.9 + R() * 0.6;
        k.add(G.box(0.1, hh, 0.006), fab, cx, 2.0 - hh / 2, zf - 0.03 + (i % 2) * 0.03, 0, (i % 2 ? 0.4 : -0.4), 0);
      }
      for (let i = 0; i < 6; i++) k.add(G.box(0.15, 0.075, 0.003), MAT.concrete(0x8f877a), ix0 + 0.2 + R() * (ix1 - ix0 - 0.4), 0.6 + R() * 1.4, iz0 + 0.0015);
      for (let i = 0; i < 5; i++) stain(k, 0.4 + R() * 0.4, 0.5 + R() * 0.5, ix0 + 0.3 + R() * (ix1 - ix0 - 0.6), 0.4 + R() * 1.2, iz0 + 0.003);
      for (let i = 0; i < 3; i++) crack(k, R, ix0 + 0.4 + R() * 0.6, 1.2 + R() * 0.6, iz0 + 0.0035, 0.5, -1 - R());
      stain(k, ix1 - ix0 - 0.1, D - 0.1, (ix0 + ix1) / 2, fT + 0.002, (iz0 + zf) / 2, -HP);
      cobweb(g, ix0 + 0.01, H - 0.02, iz0 + 0.01, 0.45, 0, 0, 0);
    } else {
      // brass-framed glass: fixed panel + hinged door (+ side panel)
      const gm = M.glass(), mid = ix0 + (ix1 - ix0) * 0.42, gz = zf - 0.015;
      glassX(k, gm, m, ix0, mid, gz, fT, 2.0);
      if (!wallR) glassZ(k, gm, m, iz0, zf - 0.03, x1 - 0.015, fT, 2.0);
      const hingeX = wallR ? ix1 : x1 - 0.03;
      door = pivot(g, hingeX, fT, gz, 1.45);
      const dk = new Kit();
      glassX(dk, gm, m, -(hingeX - mid) + 0.004, 0, 0, 0.005, 2.0 - fT - 0.005);
      barPull(dk, m, -(hingeX - mid) + 0.06, 1.05 - fT, 0.012, 0.3, true, 0.008, 0.035);
      dk.into(door);
      // niche ledge with soaps
      k.add(G.rbox(0.36, 0.025, 0.12, 0.006), MAT.marble('carrara'), ix0 + 0.3, 1.3, iz0 + 0.06);
      bottle(k, ix0 + 0.2, 1.3125, iz0 + 0.06, 0.6, MAT.plastic(0xe9e2d0, { gloss: 0.8 }), M.brass());
      bottle(k, ix0 + 0.28, 1.3125, iz0 + 0.06, 0.55, MAT.plastic(0x2f3c4f, { gloss: 0.8 }), M.brass());
      k.add(G.rbox(0.09, 0.03, 0.06, 0.012), MAT.plastic(0xf2e8d5, { gloss: 0.2 }), ix0 + 0.4, 1.327, iz0 + 0.06);
    }
  } else if (style === 'modern') {
    const v = pickV(SH_V1, vid);
    const wallM = v.id === 'concrete' ? MAT.concrete(0xb9b5ae) : v.id === 'terrazzo' ? MAT.terrazzo(0xe9e4da) : MAT.tile('largeFormat');
    const m = M.blackSteel();
    fT = 0.025;
    clad(wallM, H);
    k.add(G.slab(ix0, iz0, ix1, zf, fT, { bevel: 0.003 }), wallM, 0, 0, 0);
    k.add(G.box(ix1 - ix0 - 0.2, 0.003, 0.05), M.steel(), (ix0 + ix1) / 2, fT + 0.0015, iz0 + 0.08); // linear drain
    hx = ix0 + (ix1 - ix0) * 0.42; hz = iz0 + 0.45; headY = 2.15; headR = 0.17;
    // walk-in: one fixed panel with a stabiliser bar to the back wall
    const gm = M.glass(), xe = ix0 + (ix1 - ix0) * 0.62, gz = zf - 0.02;
    glassX(k, gm, null, ix0, xe, gz, fT, 2.05);
    k.add(G.box(xe - ix0, 0.03, 0.03), m, (ix0 + xe) / 2, fT + 0.015, gz);
    k.add(G.box(0.025, 2.05 - fT, 0.03), m, ix0 + 0.0125, (2.05 + fT) / 2, gz);
    k.add(G.cyl(0.009, 0.009, gz - iz0, 12), m, xe - 0.04, 2.0, (gz + iz0) / 2, HP, 0, 0);
    k.add(G.box(0.03, 0.05, 0.02), m, xe - 0.04, 2.0, gz - 0.01);
    // ceiling-style square rain head on a wall arm
    k.add(G.cyl(0.011, 0.011, hz - iz0, 12), m, hx, headY + 0.03, (hz + iz0) / 2, HP, 0, 0);
    k.add(G.rbox(0.36, 0.014, 0.36, 0.004), m, hx, headY + 0.012, hz);
    k.add(G.box(0.33, 0.002, 0.33), M.steel(), hx, headY + 0.004, hz);
    // recessed controls + hand shower
    k.add(G.rbox(0.13, 0.28, 0.01, 0.003), m, hx, 1.1, iz0 + 0.005);
    for (const yy of [1.03, 1.17]) k.add(G.cyl(0.024, 0.026, 0.03, 20), m, hx, yy, iz0 + 0.025, HP, 0, 0);
    k.add(G.rbox(0.035, 0.24, 0.03, 0.012), m, hx + 0.32, 1.3, iz0 + 0.03);
    k.add(G.tube([[hx + 0.32, 1.18, iz0 + 0.03], [hx + 0.3, 0.9, iz0 + 0.06], [hx + 0.22, 0.95, iz0 + 0.03], [hx + 0.2, 1.08, iz0 + 0.012]], 0.007, 30, 8), m);
    // LED niche with bottles
    const nx = ix0 + 0.38, led = MAT.emissive(0xfff0d8, 2);
    k.add(G.box(0.6, 0.32, 0.004), M.shadow(), nx, 1.36, iz0 + 0.002);
    k.add(G.box(0.6, 0.02, 0.09), wallM, nx, 1.21, iz0 + 0.045);
    k.add(G.box(0.58, 0.006, 0.01), led, nx, 1.515, iz0 + 0.01);
    for (let i = 0; i < 3; i++) bottle(k, nx - 0.16 + i * 0.12, 1.22, iz0 + 0.045, 0.6, MAT.plastic([0x1d1e20, 0xe9e2d0, 0x8f9a94][i], { gloss: 0.6 }), m);
    fixtures = [{ position: new THREE.Vector3(nx, 1.4, iz0 + 0.3), color: 0xfff0d8, intensity: 0.5, distance: 1.8, mats: [led], kind: 'point' }];
  } else {
    const v = pickV(SH_V2, vid);
    const stone = MAT.marble(v.id), gold = M.gold();
    fT = 0.03;
    clad(stone, H);
    k.add(G.slab(ix0, iz0, ix1, zf, fT, { bevel: 0.003 }), stone, 0, 0, 0);
    hx = ix0 + (ix1 - ix0) * 0.35; hz = (iz0 + zf) / 2 - 0.05; headY = 2.2; headR = 0.22;
    // marble bench along the back
    if (ix1 - ix0 > 1.45) {
      k.add(G.rbox(0.8, 0.46, 0.42, 0.012), stone, ix1 - 0.4, 0.23, iz0 + 0.21);
      k.add(G.box(0.8, 0.008, 0.004), gold, ix1 - 0.4, 0.43, iz0 + 0.422);
    }
    // ceiling-hung round rain head
    k.add(G.cyl(0.012, 0.012, H - headY - 0.02, 12), gold, hx, (H + headY) / 2, hz);
    k.add(G.cyl(0.04, 0.04, 0.012, 20), gold, hx, H - 0.006, hz);
    k.add(G.cyl(headR, headR, 0.012, 48), gold, hx, headY + 0.006, hz);
    k.add(G.circle(headR - 0.012, 48), M.chrome(), hx, headY - 0.001, hz, HP, 0, 0);
    // thermostat rosette, body jets, steam outlet
    k.add(G.cyl(0.08, 0.08, 0.012, 32), gold, hx, 1.1, iz0 + 0.006, HP, 0, 0);
    k.add(G.cyl(0.03, 0.034, 0.04, 20), gold, hx, 1.1, iz0 + 0.03, HP, 0, 0);
    k.add(G.box(0.012, 0.09, 0.012), gold, hx, 1.14, iz0 + 0.055);
    if (wallL) for (const yy of [0.9, 1.2, 1.5]) k.add(G.cyl(0.035, 0.035, 0.012, 24), gold, ix0 + 0.006, yy, hz, 0, 0, HP);
    k.add(G.rbox(0.12, 0.06, 0.03, 0.006), gold, ix0 + 0.3, 0.2, iz0 + 0.015);
    // fluted glass, gold frames: fixed panel + door (+ side panel)
    const gm = M.reeded(), mid = ix0 + (ix1 - ix0) * 0.5, gz = zf - 0.015;
    glassX(k, gm, gold, ix0, mid, gz, fT, 2.1, 0.025);
    if (!wallR) glassZ(k, gm, gold, iz0, zf - 0.03, x1 - 0.015, fT, 2.1, 0.025);
    const hingeX = wallR ? ix1 : x1 - 0.03;
    door = pivot(g, hingeX, fT, gz, 1.45);
    const dk = new Kit();
    glassX(dk, gm, gold, -(hingeX - mid) + 0.004, 0, 0, 0.005, 2.1 - fT - 0.005, 0.025);
    barPull(dk, gold, -(hingeX - mid) + 0.07, 1.05 - fT, 0.012, 0.45, true, 0.009, 0.04);
    dk.into(door);
    // lit niche
    const led = MAT.emissive(0xffe2b8, 2.2), nx = ix0 + 0.45;
    k.add(G.box(0.55, 0.3, 0.004), M.shadow(), nx, 1.4, iz0 + 0.002);
    k.add(G.box(0.55, 0.006, 0.01), led, nx, 1.545, iz0 + 0.01);
    k.add(G.box(0.55, 0.012, 0.09), gold, nx, 1.25, iz0 + 0.045);
    for (let i = 0; i < 2; i++) bottle(k, nx - 0.1 + i * 0.14, 1.256, iz0 + 0.045, 0.6, M.smoked(), gold);
    fixtures = [
      { position: new THREE.Vector3(hx, H - 0.2, hz), color: 0xffe2b8, intensity: 0.9, distance: 2.6, mats: [led], kind: 'point' },
    ];
  }

  k.into(g);
  const parts = {};
  if (!dmg) {
    const water = new THREE.Group();
    const wk = new Kit();
    const L = headY - fT;
    for (let i = 0; i < 28; i++) {
      const a = i * 2.39996, rr = Math.sqrt((i + 0.5) / 28) * headR * 0.85;
      wk.add(G.cyl(0.0022, 0.0035, L, 5, true), M.water(), hx + Math.cos(a) * rr, fT + L / 2, hz + Math.sin(a) * rr);
    }
    wk.add(G.circle(headR + 0.12, 32), M.water(), hx, fT + 0.003, hz, -HP, 0, 0);
    wk.into(water, { cast: false });
    water.visible = false;
    g.add(water);
    parts.water = water;
    if (door) { parts.door = door; parts.doors = [door]; }
  }
  g.userData.parts = parts;
  if (fixtures) g.userData.fixtures = fixtures;
  g.userData.anchors = { use: { x: hx, y: fT, z: hz + 0.05, yaw: 0 } };
  g.userData.footprint = [W, D];
  return g;
}

// ================================================================== BATHTUB
const TUB_V0 = [
  { id: 'white', name: 'Gloss white', swatch: '#f4f2ed' },
  { id: 'noir', name: 'Noir, brass feet', swatch: '#1d1e20' },
  { id: 'blush', name: 'Blush, gold feet', swatch: '#d9b3a8' },
];
const TUB_V1 = [
  { id: 'white', name: 'Matte white', swatch: '#f3f1ec' },
  { id: 'stone', name: 'Stone grey', swatch: '#b9b5ae' },
  { id: 'black', name: 'Matte black', swatch: '#1d1e20' },
];
const TUB_V2 = [
  { id: 'calacatta', name: 'Calacatta Gold', swatch: '#f6f3ec' },
  { id: 'nero', name: 'Nero Marquina', swatch: '#1b1b1d' },
  { id: 'travertine', name: 'Travertine', swatch: '#d9c7a6' },
];

function buildTub(slot, kind, vid, dmg) {
  const S = dims(slot, 1.8, 0.85, 0.62);
  const W = S.w, D = S.d, h = Math.min(S.h, 0.68);
  const g = new THREE.Group(), k = new Kit();
  const R = rand(29 + (dmg ? 5 : 0));
  const style = dmg ? 'classic' : kind;
  let tip, surfY, floorY, a, b, zc = 0, surface;
  const foam = (kk, sa, sb, y, zz) => {
    const fm = MAT.plastic(0xfbfbf8, { gloss: 0.1 });
    for (let i = 0; i < 26; i++) {
      const t = R() * PI * 2, rr = 0.35 + R() * 0.6;
      kk.add(G.sph(0.03 + R() * 0.04, 10, 6), fm, Math.cos(t) * sa * rr, y, zz + Math.sin(t) * sb * rr, 0, 0, 0, 1, 0.35, 1);
    }
  };
  const ellipseWater = (sa, sb, y, zz) => {
    const grp = new THREE.Group();
    const wm = mesh(grp, G.circle(1, 48), MAT.glass({ tint: 0xcfe6ee, opacity: 0.55 }), 0, y, zz, -HP, 0, 0, false);
    wm.scale.set(sa, sb, 1);
    const fk = new Kit();
    foam(fk, sa, sb, y, zz);
    fk.into(grp, { cast: false });
    return grp;
  };

  if (style === 'classic') {
    // Cast-iron roll-top on claw feet with a floor-standing filler.
    const v = pickV(TUB_V0, vid);
    const outM = dmg ? OLD.paint(0xe8e1cf) : MAT.paint(hex(v), { gloss: 0.6 });
    const inM = dmg ? MAT.dirty(MAT.ceramic(0xefe6c8), 0.9) : MAT.ceramic(0xfbfaf7);
    const footM = dmg ? OLD.rust() : v.id === 'noir' ? M.brass() : v.id === 'blush' ? M.gold() : M.chrome();
    const m = dmg ? OLD.chrome() : v.id === 'white' ? M.chrome() : footM;
    a = W / 2 - 0.03; b = (D - 0.12) / 2; zc = 0.06;
    k.add(G.lathe([[0, 0.16], [0.8, 0.16], [0.93, 0.22], [0.99, 0.4], [1.0, h - 0.03], [0.975, h - 0.012]], 56), outM, 0, 0, zc, 0, 0, 0, a, 1, b);
    k.add(G.lathe([[0.975, h - 0.012], [0.955, h - 0.02], [0.94, 0.4], [0.86, 0.24], [0.6, 0.2], [0, 0.195]], 56), inM, 0, 0, zc, 0, 0, 0, a, 1, b);
    k.add(G.tube(ellipsePts(a * 0.985, b * 0.975, h - 0.018, zc), 0.022, 120, 10, true), inM);
    floorY = 0.195;
    const feet = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    feet.forEach(([sx, sz], i) => {
      const fx = sx * a * 0.62, fz = zc + sz * b * 0.55;
      if (dmg && i === 3) {
        k.add(G.box(0.2, 0.1, 0.1), MAT.dirty(MAT.paint(0x8a4a32), 0.6), fx, 0.05, fz);
        k.add(G.box(0.2, 0.06, 0.1), MAT.dirty(MAT.paint(0x8a4a32), 0.6), fx, 0.13, fz, 0, 0.3, 0);
        return;
      }
      k.add(G.lathe([[0, 0.03], [0.04, 0.035], [0.034, 0.07], [0.028, 0.12], [0.042, 0.16], [0.05, 0.175], [0, 0.18]], 18), footM, fx, 0, fz);
      k.add(G.sph(0.034, 14, 10), footM, fx + sx * 0.008, 0.034, fz + sz * 0.008);
      for (let j = 0; j < 3; j++) {
        const ang = (j - 1) * 0.6 + (sx > 0 ? 0 : PI);
        k.add(G.cyl(0.006, 0.01, 0.05, 8), footM, fx + Math.cos(ang) * 0.03, 0.03, fz + Math.sin(ang) * 0.03 * sz, 0.4 * sz, -ang, 0.5);
      }
    });
    // floor-standing filler at the back
    const fz = -D / 2 + 0.05, topY = h + 0.05;
    for (const s of [-1, 1]) {
      k.add(G.lathe([[0, 0], [0.04, 0], [0.04, 0.01], [0.022, 0.03], [0, 0.03]], 20), m, s * 0.055, 0, fz);
      k.add(G.cyl(0.013, 0.013, topY, 14), m, s * 0.055, topY / 2, fz);
      crossHandle(k, m, s * 0.09, topY, fz, 1.1);
    }
    k.add(G.cyl(0.022, 0.022, 0.18, 18), m, 0, topY, fz, 0, 0, HP);
    tip = [0, h + 0.07, zc - b + 0.16];
    k.add(G.tube([[0, topY, fz], [0, topY + 0.15, fz + 0.01], [0, topY + 0.2, fz + 0.08], [0, tip[1] + 0.07, tip[2] - 0.03], [0, tip[1] + 0.01, tip[2]]], 0.013, 40, 10), m);
    k.add(G.rbox(0.05, 0.03, 0.2, 0.012), m, 0.12, topY + 0.045, fz + 0.04);
    surfY = h - 0.16;
    if (dmg) {
      stain(k, a * 1.2, b * 1.2, 0, 0.2, zc, -HP);
      for (let i = 0; i < 4; i++) stain(k, 0.12, 0.3, -0.2 + i * 0.12, 0.35, zc - b * 0.93, 0, 0);
      for (let i = 0; i < 4; i++) stain(k, 0.4 + R() * 0.3, 0.3, (R() - 0.5) * a, 0.35 + R() * 0.15, zc + b * 0.99 + 0.01);
      for (let i = 0; i < 6; i++) k.add(G.sph(0.03, 6, 4), MAT.leaf(0x6b5a32), (R() - 0.5) * a, 0.205, zc + (R() - 0.5) * b, 0, 0, 0, 1, 0.15, 0.6);
      cobweb(g, -a * 0.95, h, zc, 0.35, 0, HP, 0);
    }
  } else if (style === 'modern') {
    // Double-ended oval solid-surface tub with a slim floor spout.
    const v = pickV(TUB_V1, vid);
    const outM = v.id === 'stone' ? MAT.concrete(0xb9b5ae) : MAT.plastic(v.id === 'black' ? 0x1d1e20 : 0xf3f1ec, { gloss: 0.2 });
    const inM = MAT.plastic(0xf6f5f1, { gloss: 0.3 });
    const m = v.id === 'black' ? M.gunmetal() : M.blackSteel();
    a = W / 2 - 0.17; b = D / 2 - 0.02;
    k.add(G.lathe([[0, 0.002], [0.9, 0.002], [0.975, 0.04], [1.0, 0.3], [0.995, h]], 56), outM, 0, 0, 0, 0, 0, 0, a, 1, b);
    k.add(G.lathe([[0.995, h], [0.955, h], [0.94, 0.35], [0.85, 0.12], [0.5, 0.07], [0, 0.065]], 56), inM, 0, 0, 0, 0, 0, 0, a, 1, b);
    k.add(G.cyl(0.6, 0.62, 0.006, 40), M.shadow(), 0, 0.003, 0, 0, 0, 0, a / 0.62, 1, b / 0.62); // shadow gap plinth
    floorY = 0.065;
    const sx = W / 2 - 0.07;
    k.add(G.cyl(0.045, 0.05, 0.012, 24), m, sx, 0.006, 0);
    k.add(G.cyl(0.02, 0.02, h + 0.2, 18), m, sx, (h + 0.2) / 2, 0);
    tip = [sx - 0.22, h + 0.17, 0];
    k.add(G.tube([[sx, h + 0.19, 0], [sx, h + 0.26, 0], [sx - 0.12, h + 0.275, 0], [sx - 0.21, h + 0.21, 0], [tip[0], tip[1], 0]], 0.014, 40, 10), m);
    k.add(G.cyl(0.006, 0.007, 0.09, 10), m, sx + 0.04, 0.95, 0, 0, 0, -1.15);
    k.add(G.cyl(0.018, 0.014, 0.22, 14), m, sx, h - 0.05, 0.05, 0, 0, 0); // hand shower in cradle
    surfY = h - 0.14;
  } else {
    // Monolithic carved marble tub with a deck spout and a walnut caddy.
    const v = pickV(TUB_V2, vid);
    const stone = MAT.marble(v.id), gold = M.gold();
    const hx0 = -W / 2 + 0.12, hx1 = W / 2 - 0.12, hz0 = -D / 2 + 0.12, hz1 = D / 2 - 0.12, rr = (hz1 - hz0) / 2;
    k.add(G.slab(-W / 2, -D / 2, W / 2, D / 2, h, { r: 0.06, bevel: 0.01, holes: [{ x0: hx0, x1: hx1, z0: hz0, z1: hz1, r: rr }] }), stone, 0, 0, 0);
    k.add(G.slab(hx0, hz0, hx1, hz1, 0.12, { r: rr, bevel: 0 }), stone, 0, 0, 0);
    k.add(G.box(W - 0.14, 0.04, D - 0.14), M.shadow(), 0, 0.02, 0);
    a = (hx1 - hx0) / 2; b = rr;
    floorY = 0.12;
    const zbk = -D / 2 + 0.06;
    k.add(G.cyl(0.024, 0.028, 0.012, 24), gold, 0, h + 0.006, zbk);
    tip = [0, h + 0.09, zbk + 0.17];
    k.add(G.tube([[0, h, zbk], [0, h + 0.14, zbk], [0, h + 0.17, zbk + 0.08], [0, h + 0.1, zbk + 0.17]], 0.014, 32, 10), gold);
    for (const s of [-1, 1]) {
      k.add(G.cyl(0.02, 0.024, 0.04, 20), gold, s * 0.14, h + 0.02, zbk);
      k.add(G.cyl(0.005, 0.006, 0.06, 10), gold, s * 0.14, h + 0.045, zbk + 0.02, 1.1, 0, 0);
    }
    // caddy with candle, book and a glass of wine
    const cxd = W * 0.22, ty = h + 0.0125;
    k.add(G.rbox(0.22, 0.025, D - 0.06, 0.006), MAT.wood('walnut'), cxd, ty, 0);
    k.add(G.cyl(0.03, 0.03, 0.08, 18), MAT.plastic(0xf2ead8, { gloss: 0.2 }), cxd, ty + 0.0525, -0.12);
    k.add(G.rbox(0.13, 0.025, 0.18, 0.003), MAT.paint(0x6b2a24, { gloss: 0.3 }), cxd, ty + 0.025, 0.08, 0, 0.2, 0);
    glassware(k, cxd + 0.05, ty + 0.0125, -0.02, 'wine');
    const flame = MAT.emissive(0xffb45a, 2.5);
    mesh(g, G.sph(0.008, 10, 8), flame, cxd, ty + 0.105, -0.12, 0, 0, 0, false).scale.set(1, 1.9, 1);
    g.userData.fixtures = [{ position: new THREE.Vector3(cxd, ty + 0.2, -0.12), color: 0xffb45a, intensity: 0.45, distance: 1.8, mats: [flame], kind: 'point' }];
    surfY = h - 0.14;
    surface = new THREE.Group();
    mesh(surface, G.slab(hx0 + 0.004, hz0 + 0.004, hx1 - 0.004, hz1 - 0.004, 0.004, { r: rr - 0.004, bevel: 0 }), MAT.glass({ tint: 0xcfe6ee, opacity: 0.55 }), 0, surfY, 0, 0, 0, 0, false);
    const fk = new Kit();
    foam(fk, a * 0.9, b * 0.85, surfY + 0.004, 0);
    fk.into(surface, { cast: false });
  }

  k.into(g);
  const parts = {};
  if (!dmg) {
    if (!surface) surface = ellipseWater(a * 0.93, b * 0.92, surfY, zc);
    surface.visible = false;
    g.add(surface);
    const water = streamGroup(tip, surfY, 0.009);
    g.add(water);
    parts.water = water;
    parts.surface = surface;
  }
  g.userData.parts = parts;
  g.userData.anchors = {
    bath: { x: -a * 0.3, y: floorY, z: zc, yaw: HP },
    use: use(D / 2 + 0.45),
  };
  g.userData.footprint = [W, D];
  return g;
}

// ================================================================== TOILET
const WC_V0 = [
  { id: 'oak', name: 'Oak seat', swatch: '#b48a5a' },
  { id: 'walnut', name: 'Walnut seat', swatch: '#6b4a32' },
  { id: 'white', name: 'White seat', swatch: '#f4f2ed' },
];
const WC_V1 = [
  { id: 'chrome', name: 'Chrome plate', swatch: '#e8e8e8' },
  { id: 'black', name: 'Matte black plate', swatch: '#1d1e20' },
  { id: 'brass', name: 'Brushed brass plate', swatch: '#d2a85c' },
];
const WC_V2 = [
  { id: 'white', name: 'Gloss white', swatch: '#fbfbf9' },
  { id: 'black', name: 'Piano black', swatch: '#151617' },
  { id: 'stone', name: 'Warm stone', swatch: '#cfc6b6' },
];

function buildToilet(slot, kind, vid, dmg) {
  const S = dims(slot, 0.45, 0.68, 0.8);
  const W = S.w, D = S.d, zb = -D / 2;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(19 + (dmg ? 2 : 0));
  const style = dmg ? 'classic' : kind;
  const waterM = dmg ? MAT.plastic(0x5a4a2a, { gloss: 0.9 }) : MAT.glass({ tint: 0xb9d8e2, opacity: 0.7 });
  const sa = Math.min(0.19, W / 2 - 0.02);
  if (style === 'classic') {
    const v = pickV(WC_V0, vid);
    const cer = dmg ? OLD.ceramic() : MAT.ceramic(0xfbfaf7);
    const seatM = dmg ? OLD.paint(0xe6dcc2) : v.id === 'white' ? MAT.paint(0xf4f2ed, { gloss: 0.6 }) : MAT.wood(v.id, { finish: 'gloss' });
    const m = dmg ? OLD.chrome() : M.chrome();
    const sb = Math.min(0.25, (D - 0.18) / 2 + 0.01), bz = zb + 0.18 + sb - 0.02;
    k.add(G.lathe([[0, 0], [0.62, 0], [0.62, 0.03], [0.5, 0.1], [0.48, 0.2], [0.62, 0.3], [0.9, 0.37], [1.0, 0.4], [0.96, 0.405], [0.84, 0.39], [0.6, 0.3], [0, 0.27]], 40), cer, 0, 0, bz, 0, 0, 0, sa, 1, sb);
    const wm = mesh(g, G.circle(1, 32), waterM, 0, 0.29, bz + 0.02, -HP, 0, 0, false);
    wm.scale.set(sa * 0.55, sb * 0.5, 1);
    // seat (ring) and lid
    const ring = ellipseShape(sa * 0.98, sb * 0.98, sa * 0.62, sb * 0.66, 0.015);
    k.add(G.shapeSlab(ring, 0.022, 0.006), seatM, 0, 0.405, bz, 0, dmg ? 0.12 : 0, 0);
    if (!dmg) k.add(G.shapeSlab(ellipseShape(sa * 0.98, sb * 0.98), 0.02, 0.006), seatM, 0, 0.428, bz);
    for (const s of [-1, 1]) k.add(G.cyl(0.012, 0.012, 0.04, 12), m, s * 0.07, 0.425, bz - sb + 0.02, 0, 0, HP);
    // close-coupled cistern
    k.add(G.rbox(W - 0.04, 0.36, 0.17, 0.02), cer, 0, 0.6, zb + 0.085);
    k.add(G.rbox(W - 0.02, 0.03, 0.19, 0.01), cer, 0, 0.795, zb + 0.095, 0, dmg ? 0.15 : 0, 0);
    k.add(G.cyl(0.018, 0.018, 0.012, 16), m, -W / 2 + 0.08, 0.72, zb + 0.172, HP, 0, 0);
    k.add(G.rbox(0.07, 0.012, 0.012, 0.004), m, -W / 2 + 0.11, 0.72, zb + 0.182, 0, 0, dmg ? -0.6 : -0.1);
    if (dmg) {
      stain(k, 0.12, 0.3, 0.05, 0.25, zb + 0.15);
      stain(k, sa * 1.4, sb * 1.2, 0, 0.0015, bz, -HP);
      crack(k, R, -0.05, 0.7, zb + 0.171, 0.25, -1.0);
      cobweb(g, -W / 2 + 0.02, 0.81, zb + 0.02, 0.25, 0, 0, 0);
    }
  } else if (style === 'modern') {
    // Wall-hung rimless pan on a boxed-in concealed cistern with a stone ledge.
    const v = pickV(WC_V1, vid);
    const cer = MAT.ceramic(0xfbfaf7);
    const pm = v.id === 'black' ? M.blackSteel() : v.id === 'brass' ? M.brass() : M.chrome();
    const box = MAT.plaster(0xe9e5de);
    k.add(G.box(W, 1.0, 0.18), box, 0, 0.5, zb + 0.09);
    k.add(G.rbox(W + 0.02, 0.025, 0.2, 0.004), MAT.stone('limestone'), 0, 1.0125, zb + 0.1);
    k.add(G.rbox(0.24, 0.16, 0.008, 0.004), pm, 0, 0.88, zb + 0.184);
    k.add(G.rbox(0.1, 0.13, 0.004, 0.003), pm, -0.055, 0.88, zb + 0.19);
    k.add(G.rbox(0.1, 0.13, 0.004, 0.003), pm, 0.055, 0.88, zb + 0.19);
    const sb = (D - 0.18) / 2 - 0.005, bz = zb + 0.18 + sb - 0.01;
    k.add(G.lathe([[0, 0.2], [0.55, 0.21], [0.85, 0.27], [0.98, 0.35], [1.0, 0.39], [0.97, 0.4], [0.85, 0.395], [0.6, 0.33], [0, 0.3]], 40), cer, 0, 0, bz, 0, 0, 0, sa * 0.95, 1, sb);
    const wm = mesh(g, G.circle(1, 32), waterM, 0, 0.31, bz + 0.02, -HP, 0, 0, false);
    wm.scale.set(sa * 0.5, sb * 0.45, 1);
    k.add(G.shapeSlab(ellipseShape(sa * 0.94, sb * 0.97), 0.03, 0.01), MAT.plastic(0xfbfbf9, { gloss: 0.8 }), 0, 0.4, bz);
    k.add(G.box(0.12, 0.012, 0.03), M.chrome(), 0, 0.415, bz - sb + 0.005);
  } else {
    // Sculpted skirted smart toilet with a rear console and a night-light ring.
    const v = pickV(WC_V2, vid);
    const body = v.id === 'black' ? MAT.plastic(0x151617, { gloss: 0.9 }) : v.id === 'stone' ? MAT.plastic(0xcfc6b6, { gloss: 0.6 }) : MAT.porcelain(0xfbfbf9);
    const gold = M.gold();
    const sb = Math.min(0.28, (D - 0.12) / 2), bz = zb + 0.12 + sb - 0.02;
    k.add(G.lathe([[0, 0.012], [0.88, 0.012], [0.95, 0.03], [0.97, 0.2], [1.0, 0.38], [0.96, 0.41], [0.85, 0.4], [0.6, 0.32], [0, 0.3]], 48), body, 0, 0, bz, 0, 0, 0, sa, 1, sb);
    k.add(G.lathe([[1.0, 0], [0.98, 0.4], [0.8, 0.75], [0.4, 0.95], [0, 1]], 48), body, 0, 0.41, bz, 0, 0, 0, sa * 0.97, 0.05, sb * 0.97);
    k.add(G.tube(ellipsePts(sa * 0.955, sb * 0.955, 0.0115, bz, 64), 0.006, 96, 8, true), gold);
    k.add(G.rbox(0.38, 0.24, 0.2, 0.06, 3), body, 0, 0.48, zb + 0.1);
    k.add(G.box(0.3, 0.008, 0.004), gold, 0, 0.53, zb + 0.2005);
    const ui = MAT.emissive(0x9fd8ff, 1.2), night = MAT.emissive(0xffc88a, 1.6);
    k.add(G.box(0.08, 0.012, 0.002), ui, 0.1, 0.56, zb + 0.2015);
    k.add(G.tube(ellipsePts(sa * 0.9, sb * 0.9, 0.004, bz, 64), 0.004, 96, 6, true), night);
    g.userData.fixtures = [{ position: new THREE.Vector3(0, 0.08, bz + sb), color: 0xffc88a, intensity: 0.25, distance: 1.4, mats: [night, ui], kind: 'point' }];
  }
  k.into(g);
  g.userData.parts = {};
  g.userData.anchors = { use: use(D / 2 + 0.4) };
  g.userData.footprint = [W, D];
  return g;
}

// ================================================================== TOWEL RAIL
const RAIL_V0 = [
  { id: 'chrome', name: 'Polished chrome', swatch: '#e8e8e8' },
  { id: 'nickel', name: 'Brushed nickel', swatch: '#b8b5ad' },
  { id: 'brass', name: 'Unlacquered brass', swatch: '#d2a85c' },
];
const RAIL_V1 = [
  { id: 'black', name: 'Matte black', swatch: '#1d1e20' },
  { id: 'gunmetal', name: 'Gunmetal', swatch: '#4a4d52' },
  { id: 'white', name: 'Satin white', swatch: '#f1f0ec' },
];
const RAIL_V2 = [
  { id: 'brass', name: 'Brushed brass', swatch: '#d2a85c' },
  { id: 'gold', name: 'Champagne gold', swatch: '#e6c06a' },
  { id: 'bronze', name: 'Oil-rubbed bronze', swatch: '#9c6b3e' },
];
const metalOf = (id) => MAT.metal({ chrome: 'chrome', nickel: 'aluminium', brass: 'brass', black: 'blackSteel', gunmetal: 'gunmetal', gold: 'gold', bronze: 'bronze' }[id] || 'chrome');

function buildTowelRail(slot, kind, vid, dmg) {
  const S = dims(slot, 0.6, 0.12, 1.3);
  const W = S.w, D = S.d, H = S.h, zb = -D / 2;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(23);
  const style = dmg ? 'classic' : kind;
  if (style === 'classic') {
    // Floor-standing column towel radiator with valves and draped towels.
    const m = dmg ? OLD.rust() : metalOf(pickV(RAIL_V0, vid).id);
    const zc = zb + D * 0.55;
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - 0.03);
      k.add(G.cyl(0.022, 0.022, H - 0.1, 16), m, x, 0.1 + (H - 0.1) / 2, zc);
      k.add(G.sph(0.024, 14, 10), m, x, H, zc);
      k.add(G.lathe([[0, 0], [0.03, 0], [0.03, 0.01], [0.016, 0.03], [0.022, 0.1], [0, 0.1]], 18), m, x, 0, zc);
      k.add(G.cyl(0.008, 0.008, zc - zb, 10), m, x, H - 0.15, (zc + zb) / 2, HP, 0, 0);
      k.add(G.cyl(0.026, 0.026, zc - zb, 16), m, x, H - 0.15, zb + 0.004, HP, 0, 0, 1, 0.15, 1);
    }
    k.add(G.cyl(0.014, 0.014, 0.08, 12), m, -W / 2 + 0.03, 0.18, zc + 0.04, HP, 0, 0);
    crossHandle(k, m, -W / 2 + 0.03, 0.15, zc + 0.08, 0.9);
    const bars = [];
    for (let y = 0.35; y < H - 0.04; y += 0.12) bars.push(y);
    bars.forEach((y, i) => {
      if (dmg && i === 2) { k.add(G.cyl(0.011, 0.011, W - 0.06, 12), m, 0.06, y - 0.12, zc + 0.05, 0.3, 0, HP - 0.35); return; }
      k.add(G.cyl(0.011, 0.011, W - 0.06, 12), m, 0, y, zc, 0, 0, HP);
    });
    if (!dmg) {
      towelDrape(k, towelMat(0xf4f1ea), 0, bars[bars.length - 1], zc, W - 0.12, 0.5);
      towelDrape(k, towelMat(0xe2dccd), 0, bars[Math.max(0, bars.length - 4)], zc, W - 0.18, 0.34);
    } else {
      k.add(G.rbox(0.45, 0.06, 0.35, 0.025), OLD.fabric(0xcfc6b0), 0.1, 0.03, zc + 0.22, 0, 0.4, 0.05);
      stain(k, W * 0.8, 0.6, 0, 0.7, zb + 0.002);
      cobweb(g, -W / 2 + 0.03, H, zc, 0.25, 0, 0, 0);
    }
  } else if (style === 'modern') {
    // Wall-hung flat-bar ladder rail.
    const m = metalOf(pickV(RAIL_V1, vid).id);
    const zc = zb + 0.05, y0 = 0.3;
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - 0.02);
      k.add(G.rbox(0.035, H - y0, 0.012, 0.003), m, x, y0 + (H - y0) / 2, zc);
      for (const yy of [y0 + 0.1, H - 0.1]) k.add(G.cyl(0.01, 0.01, zc - zb, 10), m, x, yy, (zc + zb) / 2, HP, 0, 0);
    }
    const bars = [];
    for (let y = y0 + 0.08; y < H - 0.02; y += 0.15) bars.push(y);
    bars.forEach((y) => k.add(G.rbox(W - 0.03, 0.012, 0.028, 0.003), m, 0, y, zc + 0.004));
    towelDrape(k, towelMat(0x9a9d9a), 0, bars[bars.length - 1], zc + 0.004, W - 0.1, 0.55, 0.008);
    towelDrape(k, towelMat(0xd9d6cf), 0, bars[Math.max(0, bars.length - 3)], zc + 0.004, W - 0.16, 0.3, 0.008);
  } else {
    // Bowed brass towel warmer with a top shelf of rolled towels.
    const m = metalOf(pickV(RAIL_V2, vid).id);
    const zc = zb + 0.04, y0 = 0.35;
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - 0.02);
      k.add(G.cyl(0.016, 0.016, H - 0.12 - y0, 16), m, x, y0 + (H - 0.12 - y0) / 2, zc);
      for (const yy of [y0, H - 0.12]) {
        k.add(G.sph(0.018, 14, 10), m, x, yy, zc);
        k.add(G.cyl(0.03, 0.03, 0.01, 18), m, x, yy, zb + 0.005, HP, 0, 0);
        k.add(G.cyl(0.009, 0.009, zc - zb, 10), m, x, yy, (zc + zb) / 2, HP, 0, 0);
      }
    }
    const bars = [];
    for (let y = y0 + 0.07; y < H - 0.16; y += 0.1) bars.push(y);
    bars.forEach((y) => k.add(G.tube([[-W / 2 + 0.02, y, zc], [-W / 4, y, zc + 0.035], [0, y, zc + 0.045], [W / 4, y, zc + 0.035], [W / 2 - 0.02, y, zc]], 0.008, 24, 8), m));
    // shelf with rolled towels
    k.add(G.rbox(W, 0.012, D - 0.01, 0.004), m, 0, H - 0.006, zb + D / 2);
    for (const s of [-1, 1]) k.add(G.box(0.01, 0.1, D - 0.02), m, s * (W / 2 - 0.05), H - 0.06, zb + D / 2);
    const tc = [0xe9dcc4, 0x3b3f46, 0xe9dcc4];
    for (let i = 0; i < 3; i++) k.add(G.cyl(0.045, 0.045, D - 0.02, 16), towelMat(tc[i]), -0.1 + i * 0.1, H + 0.045, zb + D / 2, HP, 0, 0);
    towelDrape(k, towelMat(0xe9dcc4), 0, bars[bars.length - 1], zc + 0.045, W - 0.14, 0.5, 0.008);
  }
  k.into(g);
  g.userData.footprint = [W, D];
  return g;
}

// ================================================================== LINEN CABINET
const LIN_V0 = VAN_V0;
const LIN_V1 = [
  { id: 'oak', name: 'Natural oak', swatch: '#b48a5a' },
  { id: 'white', name: 'Matte white', swatch: '#f1f0ec' },
  { id: 'graphite', name: 'Graphite', swatch: '#3b3d40' },
];
const LIN_V2 = [
  { id: 'walnut', name: 'Fluted walnut', swatch: '#6b4a32' },
  { id: 'smokedOak', name: 'Fluted smoked oak', swatch: '#5e4a3a' },
  { id: 'ebony', name: 'Macassar ebony', swatch: '#2b211c' },
];

function buildLinen(slot, kind, vid, dmg) {
  const S = dims(slot, 0.9, 0.45, 2.2), p = P(slot);
  const W = S.w, D = S.d, H = Math.min(S.h, (p.ceilingY ?? 3.6) - 0.05), zb = -D / 2, zf = D / 2 - 0.02;
  const g = new THREE.Group(), k = new Kit();
  const R = rand(Math.round(W * 100) + 3 + (dmg ? 7 : 0));
  const style = dmg ? 'classic' : kind;
  let st, inner, crown = false, plinth, towels, ledMat = null;
  if (style === 'classic') {
    const v = pickV(LIN_V0, vid);
    const door = dmg ? OLD.paint(0xd8cfb8) : MAT.paint(hex(v), { gloss: 0.35 });
    st = { front: 'shaker', door, handle: 'classic', hm: dmg ? OLD.rust() : MAT.metal(v.id === 'navy' ? 'brass' : 'bronze') };
    inner = dmg ? OLD.paint(0xe6dcc2) : MAT.paint(0xefebe2, { gloss: 0.3 });
    crown = true; plinth = door;
    towels = dmg ? [0x9b927c, 0xb5ab92] : [0xf4f1ea, 0xe8e1cf, 0x8b9a84];
  } else if (style === 'modern') {
    const v = pickV(LIN_V1, vid);
    const door = v.id === 'oak' ? MAT.wood('oak', { finish: 'satin' }) : MAT.paint(hex(v), { gloss: 0.5 });
    st = { front: 'slab', door, handle: 'bar', hm: v.id === 'graphite' ? M.brass() : M.blackSteel(), edgeR: 0.002 };
    inner = MAT.paint(0xf1f0ec, { gloss: 0.4 });
    plinth = M.shadow();
    towels = [0xd9d6cf, 0x9a9d9a, 0xf3f1ec];
  } else {
    const v = pickV(LIN_V2, vid);
    const door = MAT.wood(v.id, { finish: 'satin' });
    st = { front: 'slab', door, handle: 'bar', hm: M.brass(), edgeR: 0.004 };
    inner = MAT.wood('walnut');
    plinth = M.brass();
    towels = [0xe9dcc4, 0x3b3f46, 0xd9c8aa];
    ledMat = MAT.emissive(0xffe2b8, 2);
  }
  const TKH = 0.1, t = 0.019, top = crown ? H - 0.08 : H;
  for (const s of [-1, 1]) k.add(G.rbox(t, top, D - 0.02, 0.003), st.door, s * (W / 2 - t / 2), top / 2, zb + (D - 0.02) / 2);
  k.add(G.box(W - 2 * t, t, D - 0.02), inner, 0, top - t / 2, zb + (D - 0.02) / 2);
  k.add(G.box(W - 2 * t, t, D - 0.02), inner, 0, TKH + t / 2, zb + (D - 0.02) / 2);
  k.add(G.box(W - 2 * t, top - TKH, 0.012), inner, 0, TKH + (top - TKH) / 2, zb + 0.006);
  k.add(G.box(W - 0.01, TKH, 0.018), plinth, 0, TKH / 2, zf - 0.05);
  const ix0 = -W / 2 + t, ix1 = W / 2 - t;
  const shelves = [];
  for (let y = TKH + 0.36; y < top - 0.2; y += 0.34) shelves.push(y);
  [TKH + t, ...shelves].forEach((y, i) => {
    if (i > 0) k.add(G.box(ix1 - ix0, 0.022, D - 0.06), inner, 0, y, zb + (D - 0.04) / 2);
    const yy = y + (i > 0 ? 0.011 : 0);
    if (i === 0) {
      // baskets on the bottom shelf
      const bw = Math.min(0.36, (ix1 - ix0) / 2 - 0.03);
      for (const s of [-1, 1]) basin(k, dmg ? OLD.fabric(0x8f7a5a) : MAT.fabric(0xb89a6a, { weave: 'wool' }), s * (bw / 2 + 0.015) - bw / 2, s * (bw / 2 + 0.015) + bw / 2, zb + 0.04, zf - 0.06, yy + 0.22, 0.22, 0.012, 0.01);
      return;
    }
    const n = Math.max(1, Math.floor((ix1 - ix0) / 0.36));
    for (let j = 0; j < n; j++) {
      const x = ix0 + (ix1 - ix0) * (j + 0.5) / n;
      if (dmg && R() < 0.5) { k.add(G.rbox(0.28, 0.06, 0.22, 0.03), towelMat(towels[j % towels.length]), x, yy + 0.03, zb + D / 2 - 0.02, 0.1, 0.5, 0.15); continue; }
      towelFold(k, towelMat(towels[(i + j) % towels.length]), x, yy, zb + D / 2 - 0.02, 0.3, Math.min(0.26, D - 0.12), 3 + ((i + j) % 2));
    }
  });
  if (ledMat) for (const y of [top - t, ...shelves]) k.add(G.box(ix1 - ix0 - 0.04, 0.006, 0.012), ledMat, 0, y - 0.016, zf - 0.07);
  if (crown) {
    k.add(G.box(W + 0.03, 0.05, 0.03), st.door, 0, top + 0.025, zf + 0.015);
    k.add(G.box(W + 0.07, 0.03, D + 0.03), st.door, 0, top + 0.065, zb + (D + 0.03) / 2);
    k.add(G.cyl(0.018, 0.018, W + 0.05, 10, false, 0, PI), st.door, 0, top + 0.05, zf + 0.03, 0, 0, HP);
  }
  // doors: classic = solid lower pair + glazed upper pair; others = full-height pair
  const doors = [];
  const rows = style === 'classic' ? [[TKH + 0.003, 1.0, false], [1.006, top - 0.003, true]] : [[TKH + 0.003, top - 0.003, false]];
  const dw = (W - 0.006) / 2;
  rows.forEach(([y0, y1, glass], ri) => {
    const dh = y1 - y0;
    for (const side of [-1, 1]) {
      const hinge = side < 0 ? 'L' : 'R';
      const pv = pivot(g, side * (W / 2 - 0.002), y0, zf, side < 0 ? -1.7 : 1.7);
      const dk = new Kit();
      const a = side < 0 ? 0 : -dw, b = side < 0 ? dw : 0;
      front(dk, st, a, 0, b, dh, 0, { hinge, glass, upper: ri > 0, barLen: Math.min(0.8, dh * 0.4) });
      if (style === 'premium') {
        const free = side < 0 ? b : a;
        for (let x = a + 0.03; x < b - 0.02; x += 0.032) {
          if (Math.abs(x - free) < 0.07) continue;
          dk.add(G.cyl(0.013, 0.013, dh - 0.08, 12, false, -HP, PI), st.door, x, dh / 2, 0.019);
        }
      }
      dk.into(pv);
      if (dmg && side > 0 && ri === 0) { pv.rotation.set(0.04, 0.55, 0.07); pv.position.y -= 0.03; }
      else doors.push(pv);
    }
  });
  if (dmg) {
    stain(k, W * 0.8, 1.0, 0, 1.2, zf + 0.022);
    cobweb(g, -W / 2, top, zf, 0.4, 0, 0, 0);
    cobweb(g, W / 2 - 0.02, top - 0.02, zb + 0.02, 0.3, 0, -HP, 0);
  }
  k.into(g);
  g.userData.parts = dmg ? {} : { door: doors[0], doors };
  g.userData.anchors = { use: use(D / 2 + 0.5) };
  g.userData.footprint = [W, D];
  if (ledMat) g.userData.fixtures = [{ position: new THREE.Vector3(0, top * 0.6, zf + 0.2), color: 0xffe2b8, intensity: 0.5, distance: 2.0, mats: [ledMat], kind: 'point' }];
  return g;
}

// ================================================================== CATALOG
const B = (fn, kind) => (ctx, slot, vid) => fn(slot, kind, vid, false);
const DMG = (fn) => (ctx, slot) => fn(slot, 'classic', null, true);

export default {
  vanity: {
    label: 'Vanity',
    damaged: DMG(buildVanity),
    options: [
      { id: 'vanity-classic', name: 'Heritage Washstand', style: 'Classic', theme: 'classic', material: 'Painted hardwood, Carrara marble, ceramic basins', color: 'Sage green', colorHex: '#8b9a84',
        description: 'A furniture-style double washstand on turned feet with a marble top and cross-handle taps.', variants: VAN_V0, build: B(buildVanity, 'classic') },
      { id: 'vanity-modern', name: 'Floating Trough Vanity', style: 'Modern', theme: 'modern', material: 'Oak veneer, solid-surface trough, black steel', color: 'Natural oak', colorHex: '#b48a5a',
        description: 'A wall-hung oak vanity with deep soft-close drawers, a seamless trough sink and wall spouts.', variants: VAN_V1, build: B(buildVanity, 'modern') },
      { id: 'vanity-premium', name: 'Sculpted Stone Vanity', style: 'Luxury', theme: 'contemporary', material: 'Fluted travertine, vessel basins, gold fittings', color: 'Travertine', colorHex: '#d9c7a6',
        description: 'A fluted stone vanity with brass inlay, twin vessel basins and tall gold spouts.', variants: STONE_V, build: B(buildVanity, 'premium') },
    ],
  },
  bathMirror: {
    label: 'Vanity mirror',
    damaged: DMG(buildMirror),
    options: [
      { id: 'bathmirror-classic', name: 'Regency Crested Mirror', style: 'Classic', theme: 'classic', material: 'Bevelled glass, carved giltwood', color: 'Antique gilt', colorHex: '#c9a45a',
        description: 'A bevelled mirror in a beaded giltwood frame crowned with a carved crest.', variants: MIR_V0, build: B(buildMirror, 'classic') },
      { id: 'bathmirror-modern', name: 'Halo LED Mirror', style: 'Modern', theme: 'modern', material: 'Frameless glass, LED backlight', color: 'Warm white', colorHex: '#ffe2b8',
        description: 'A frameless rounded mirror floating on a soft backlit halo with a touch sensor.', variants: MIR_V1, build: B(buildMirror, 'modern') },
      { id: 'bathmirror-premium', name: 'Twin Arched Mirrors', style: 'Contemporary', theme: 'contemporary', material: 'Slim brass frames, bevelled glass', color: 'Brushed brass', colorHex: '#d2a85c',
        description: 'A pair of tall arched mirrors in slender brushed-brass frames with small ledges.', variants: MIR_V2, build: B(buildMirror, 'premium') },
    ],
  },
  shower: {
    label: 'Shower',
    damaged: DMG(buildShower),
    options: [
      { id: 'shower-classic', name: 'Brass Exposed Shower', style: 'Classic', theme: 'classic', material: 'Subway tile, brass-framed glass, exposed valve', color: 'White & brass', colorHex: '#f3f1ec',
        description: 'A tiled enclosure with a brass-framed door, an exposed thermostatic riser and a large rose.', variants: SH_V0, build: B(buildShower, 'classic') },
      { id: 'shower-modern', name: 'Walk-in Rain Shower', style: 'Modern', theme: 'modern', material: 'Large-format porcelain, frameless glass, matte black', color: 'Warm grey', colorHex: '#d9d5cd',
        description: 'A level-access walk-in shower with a frameless screen, square rain head and lit niche.', variants: SH_V1, build: B(buildShower, 'modern') },
      { id: 'shower-premium', name: 'Marble Steam Shower', style: 'Luxury', theme: 'contemporary', material: 'Book-matched marble, fluted glass, gold fittings', color: 'Calacatta & gold', colorHex: '#f6f3ec',
        description: 'A marble-clad steam shower with a stone bench, ceiling rain head and body jets.', variants: SH_V2, build: B(buildShower, 'premium') },
    ],
  },
  bathtub: {
    label: 'Bathtub',
    damaged: DMG(buildTub),
    options: [
      { id: 'bathtub-classic', name: 'Roll-Top Clawfoot Tub', style: 'Classic', theme: 'classic', material: 'Enamelled cast iron, brass claw feet', color: 'Gloss white', colorHex: '#f4f2ed',
        description: 'A deep roll-top cast-iron tub on claw feet with a floor-standing filler.', variants: TUB_V0, build: B(buildTub, 'classic') },
      { id: 'bathtub-modern', name: 'Ovale Freestanding Tub', style: 'Modern', theme: 'modern', material: 'Solid surface, black floor spout', color: 'Matte white', colorHex: '#f3f1ec',
        description: 'A seamless double-ended oval tub with a slim floor-mounted spout and hand shower.', variants: TUB_V1, build: B(buildTub, 'modern') },
      { id: 'bathtub-premium', name: 'Carved Marble Monolith', style: 'Luxury', theme: 'contemporary', material: 'Solid marble, gold deck spout, walnut caddy', color: 'Calacatta Gold', colorHex: '#f6f3ec',
        description: 'A soaking tub carved from a single block of marble, with a gold spout and a candlelit caddy.', variants: TUB_V2, build: B(buildTub, 'premium') },
    ],
  },
  toilet: {
    label: 'Toilet',
    damaged: DMG(buildToilet),
    options: [
      { id: 'toilet-classic', name: 'Close-Coupled Traditional', style: 'Classic', theme: 'classic', material: 'Vitreous china, hardwood seat, chrome lever', color: 'White & oak', colorHex: '#b48a5a',
        description: 'A pedestal toilet with a close-coupled cistern, lever flush and a hardwood seat.', variants: WC_V0, build: B(buildToilet, 'classic') },
      { id: 'toilet-modern', name: 'Wall-Hung Rimless', style: 'Modern', theme: 'modern', material: 'Rimless ceramic pan, concealed cistern, stone ledge', color: 'White', colorHex: '#fbfaf7',
        description: 'A floating rimless pan on a boxed-in cistern with a stone ledge and dual flush plate.', variants: WC_V1, build: B(buildToilet, 'modern') },
      { id: 'toilet-premium', name: 'Sculpted Smart Toilet', style: 'Luxury', theme: 'contemporary', material: 'Skirted porcelain, gold trim, night light', color: 'Gloss white', colorHex: '#fbfbf9',
        description: 'A skirted smart toilet with a heated domed lid, gold base trim and a soft night light.', variants: WC_V2, build: B(buildToilet, 'premium') },
    ],
  },
  towelRail: {
    label: 'Towel rail',
    damaged: DMG(buildTowelRail),
    options: [
      { id: 'towelrail-classic', name: 'Column Towel Radiator', style: 'Classic', theme: 'classic', material: 'Polished chrome, cotton towels', color: 'Chrome', colorHex: '#e8e8e8',
        description: 'A floor-standing heated column rail with cross-head valves and draped cotton towels.', variants: RAIL_V0, build: B(buildTowelRail, 'classic') },
      { id: 'towelrail-modern', name: 'Flat-Bar Ladder Rail', style: 'Modern', theme: 'modern', material: 'Powder-coated steel, waffle towels', color: 'Matte black', colorHex: '#1d1e20',
        description: 'A slim wall-hung ladder of flat bars with soft waffle towels.', variants: RAIL_V1, build: B(buildTowelRail, 'modern') },
      { id: 'towelrail-premium', name: 'Bowed Brass Warmer', style: 'Luxury', theme: 'contemporary', material: 'Brushed brass, Egyptian cotton', color: 'Brushed brass', colorHex: '#d2a85c',
        description: 'A heated rail of gently bowed brass bars under a shelf of rolled spa towels.', variants: RAIL_V2, build: B(buildTowelRail, 'premium') },
    ],
  },
  linenCabinet: {
    label: 'Linen cabinet',
    damaged: DMG(buildLinen),
    options: [
      { id: 'linen-classic', name: 'Glazed Linen Press', style: 'Classic', theme: 'classic', material: 'Painted shaker doors, glazed upper, bronze knobs', color: 'Sage green', colorHex: '#8b9a84',
        description: 'A tall painted linen press with glazed upper doors showing stacks of folded towels.', variants: LIN_V0, build: B(buildLinen, 'classic') },
      { id: 'linen-modern', name: 'Slab Tall Unit', style: 'Modern', theme: 'modern', material: 'Oak slab doors, black bar pulls', color: 'Natural oak', colorHex: '#b48a5a',
        description: 'A clean full-height oak cabinet with long bar pulls and adjustable shelves.', variants: LIN_V1, build: B(buildLinen, 'modern') },
      { id: 'linen-premium', name: 'Fluted Walnut Armoire', style: 'Luxury', theme: 'contemporary', material: 'Fluted walnut, brass, lit interior', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A fluted walnut armoire on a brass plinth with a softly lit interior.', variants: LIN_V2, build: B(buildLinen, 'premium') },
    ],
  },
};
