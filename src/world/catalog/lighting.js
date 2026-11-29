// FURN-A shared lighting fixtures: chandelier, ceilingLight, pendant, floorLamp,
// tableLamp, wallSconce (docs/ARCHITECTURE.md §8 "Shared categories").
//
// No THREE lights are created here: every lit option declares
// group.userData.fixtures = [{ position (local), color, intensity, distance,
// mats: [fresh emissive materials], kind: 'point' }] and the lighting pool
// assigns real lights. Damaged versions have dead bulbs and no fixtures.
//
// Placement conventions
//  * chandelier / ceilingLight / pendant: origin on the floor (slot.y = floor),
//    hangs from params.ceilingY (absolute; default floor + 3.6). chandelier:
//    size.h = total drop from the ceiling, size.w = diameter. pendant: size.w =
//    run length, size.h = drop (default 0.9), params.count = number of shades.
//  * floorLamp / tableLamp: origin on the floor / table top at the base centre.
//  * wallSconce: origin at the wall surface, slot.y = mounting height (centre of
//    the backplate); the fixture projects towards +Z.
import {
  THREE, MAT, PI, TAU, V3, kit, xf, rbox, cyl, sph, tor, lathe, tube, rand, sz, prm, ceilingAbove,
  age, cobweb, debris, stain, cachedMat, clamp,
} from './decor.js';

// thin shell from a profile listed bottom -> top: [outer (normals out), inner (normals in)]
function shell(prof, t = 0.004, seg = 56) {
  return [lathe(prof, seg), lathe(prof.map(([r, y]) => [Math.max(0, r - t), y]).reverse(), seg)];
}

const WARM = 0xffd6a3;
const fixture = (x, y, z, mats, intensity = 3, distance = 6, color = WARM) =>
  ({ position: new THREE.Vector3(x, y, z), color, intensity, distance, mats, kind: 'point' });

const crystalMat = () => cachedMat('crystal', () => {
  const m = MAT.glass({ tint: 0xffffff, opacity: 0.55 }).clone();
  m.roughness = 0; m.envMapIntensity = 3.2; m.iridescence = 0.5; m.iridescenceIOR = 1.7; m.clearcoat = 1;
  m.userData.noShadow = true;
  return m;
});
const finishMat = (v) => (v === 'nickel' ? MAT.metal('chrome') : v === 'bronze' ? MAT.metal('bronze') : v === 'black' ? MAT.metal('blackSteel') : MAT.metal('gold'));
const flameGeo = (s = 1) => lathe([[0, 0], [0.011 * s, 0.008 * s], [0.016 * s, 0.028 * s], [0.009 * s, 0.05 * s], [0, 0.068 * s]], 14);
const bulbGeo = (r = 0.03) => lathe([[0, 0], [r * 0.35, 0], [r * 0.4, r * 0.5], [r, r * 1.5], [r * 0.95, r * 2.2], [r * 0.5, r * 2.75], [0, r * 2.9]], 18);
const canopy = (k, mat, r, y) => k.add(lathe([[0, 0], [r, 0], [r, 0.012], [r * 0.8, 0.045], [r * 0.25, 0.06], [0, 0.06]], 40), mat, 0, y, 0, PI);
function chain(k, mat, x, y0, y1, link = 0.042) {
  const n = Math.max(1, Math.floor((y0 - y1) / link));
  const g = tor(link * 0.42, 0.0045, 5, 12);
  g.scale(0.7, 1, 1);
  for (let i = 0; i < n; i++) k.add(g, mat, x, y0 - link * (i + 0.5), 0, 0, i % 2 ? PI / 2 : 0, 0);
}
// lampshade shell (frustum), optional pleats; open top & bottom
function shadeGeo(rb, rt, h, { pleats = 0, seg = 72, t = 0.003 } = {}) {
  const g = lathe([[rb, 0], [rt, h], [rt - t, h], [rb - t, 0], [rb, 0]], pleats ? Math.max(seg, pleats * 4) : seg);
  if (pleats) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x);
      const f = 1 + 0.035 * Math.abs(Math.sin(a * pleats / 2));
      p.setX(i, x * f); p.setZ(i, z * f);
    }
    g.computeVertexNormals();
  }
  return g;
}
// glowing fabric (shade): textured fabric that also emits, new material per fixture
function glowFabric(color, weave = 'linen', intensity = 0.45) {
  const m = MAT.fabric(color, { weave }).clone();
  m.emissive = new THREE.Color(0xffc98a);
  m.emissiveMap = m.map;
  m.emissiveIntensity = intensity;
  m.side = THREE.DoubleSide;
  return m;
}
function glowStone(kind = 'onyx', intensity = 0.6) {
  const m = MAT.marble(kind).clone();
  m.emissive = new THREE.Color(0xffb46a);
  m.emissiveMap = m.map;
  m.emissiveIntensity = intensity;
  return m;
}
function glowGlass(intensity = 1.2, color = 0xfff0dc) {
  const m = MAT.emissive(color, intensity);
  m.roughness = 0.35;
  m.transparent = true;
  m.opacity = 0.92;
  m.side = THREE.DoubleSide;
  return m;
}
function finalize(k, fixtures, footprint) {
  const g = k.build();
  if (fixtures && fixtures.length) g.userData.fixtures = fixtures;
  if (footprint) g.userData.footprint = footprint;
  return g;
}

// ------------------------------------------------------------------ chandelier
function chandelierClassic(slot, variant, damaged = false) {
  const { w, h } = sz(slot, 1.2, 1.2, 1.4);
  const top = ceilingAbove(slot);
  const metal = finishMat(variant);
  const cr = crystalMat();
  const R = rand(damaged ? 77 : 7);
  const k = kit();
  const bodyH = Math.min(h * 0.8, w * 1.25);
  const bodyTop = top - (h - bodyH), bottom = top - h;
  canopy(k, metal, Math.min(0.2, w * 0.15), top);
  chain(k, metal, 0, top - 0.06, bodyTop + 0.02);
  const body = kit();
  const tiers = bodyH > 1.3 ? 3 : 2;
  // central column
  const cy0 = bottom + bodyH * 0.06, cy1 = bodyTop;
  const L = cy1 - cy0;
  body.add(lathe([[0, 0], [0.03, 0.02], [0.06, L * 0.08], [0.035, L * 0.16], [0.05, L * 0.3], [0.03, L * 0.42], [0.07, L * 0.55], [0.03, L * 0.66], [0.045, L * 0.8], [0.025, L * 0.92], [0.04, L * 0.97], [0.02, L], [0, L]], 28), metal, 0, cy0, 0);
  body.add(sph(Math.min(0.09, w * 0.07), 24, 16), cr, 0, cy0 - 0.06, 0); // crystal ball finial
  const bulb = damaged ? null : MAT.emissive(0xffe2b8, 2.6);
  const ends = [];
  for (let t = 0; t < tiers; t++) {
    const fr = tiers === 3 ? [0.18, 0.5, 0.8][t] : [0.24, 0.66][t];
    const y = cy0 + L * fr;
    const r = (w / 2) * (tiers === 3 ? [0.92, 0.7, 0.42][t] : [0.92, 0.6][t]) - 0.05;
    const n = tiers === 3 ? [10, 8, 6][t] : [8, 6][t];
    // ring that collects the arms + bead garland
    body.add(tor(r * 0.25, 0.012, 8, 40), metal, 0, y, 0, PI / 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + t * 0.3;
      const c = Math.cos(a), s = Math.sin(a);
      const pts = [[c * r * 0.25, y, s * r * 0.25], [c * r * 0.5, y - 0.09, s * r * 0.5], [c * r * 0.85, y - 0.05, s * r * 0.85], [c * r, y + 0.06, s * r]];
      if (damaged && t === 0 && i === 2) { pts[2][1] -= 0.12; pts[3][1] -= 0.25; } // bent arm
      body.add(tube(pts, 0.009, { rs: 6 }), metal);
      const ex = c * r, ey = pts[3][1], ez = s * r;
      body.add(lathe([[0, 0], [0.05, 0.005], [0.055, 0.015], [0.02, 0.02], [0, 0.02]], 20), metal, ex, ey, ez); // bobeche
      body.add(cyl(0.013, 0.013, 0.1, 12), MAT.porcelain(0xf6f1e8), ex, ey + 0.07, ez); // candle sleeve
      if (bulb) body.add(flameGeo(1.1), bulb, ex, ey + 0.12, ez);
      else if (R() < 0.6) body.add(flameGeo(1.1), MAT.dirty(MAT.glass({ tint: 0xd8d0bd, frosted: true, opacity: 0.85 }), 0.7), ex, ey + 0.12, ez);
      ends.push([ex, ey, ez]);
      // pendalogue under each bobeche
      if (!damaged || R() < 0.45) {
        const drop = new THREE.OctahedronGeometry(0.022, 0); drop.scale(0.8, 2.2, 0.35);
        body.add(drop, cr, ex, ey - 0.06, ez, 0, a, 0);
      }
    }
    // swag garlands between neighbouring arm ends
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU + t * 0.3, a1 = ((i + 1) / n) * TAU + t * 0.3;
      const p0 = V3(Math.cos(a0) * r * 0.97, y - 0.005, Math.sin(a0) * r * 0.97), p1 = V3(Math.cos(a1) * r * 0.97, y - 0.005, Math.sin(a1) * r * 0.97);
      const beads = 9;
      const bead = new THREE.OctahedronGeometry(0.0085, 0);
      for (let b = 1; b < beads; b++) {
        if (damaged && R() < 0.5) continue;
        const f = b / beads, p = p0.clone().lerp(p1, f);
        p.y -= Math.sin(f * PI) * (0.08 + r * 0.05);
        body.add(bead, cr, p.x, p.y, p.z, 0, f * 3, 0);
      }
    }
  }
  // crystal curtain around the lower ring
  const rr = (w / 2) * 0.34, nd = 20;
  body.add(tor(rr, 0.008, 6, 48), metal, 0, cy0 + L * 0.05, 0, PI / 2);
  for (let i = 0; i < nd; i++) {
    if (damaged && R() < 0.55) continue;
    const a = (i / nd) * TAU, len = 0.14 + (i % 2) * 0.08;
    for (let b = 0; b < 3; b++) {
      const g = new THREE.OctahedronGeometry(0.013, 0); g.scale(0.7, 1.6, 0.4);
      body.add(g, cr, Math.cos(a) * rr, cy0 + L * 0.05 - 0.03 - b * len / 3, Math.sin(a) * rr, 0, a, 0);
    }
  }
  const bg = body.build();
  if (damaged) {
    // hangs askew, dusty, cobwebs between the arms, broken crystals on the floor
    const piv = new THREE.Group();
    piv.position.y = bodyTop;
    bg.position.y = -bodyTop;
    piv.rotation.set(0.07, 0, -0.09);
    piv.add(bg);
    k.group.add(piv);
    for (let i = 0; i < 7; i++) {
      const e = ends[Math.floor(R() * ends.length)];
      cobweb(k, e[0] * 0.6, e[1] + 0.25, e[2] * 0.6, 0.3 + R() * 0.25, R(), R() * TAU, R());
    }
    debris(k, cr, 0, 0, w * 0.8, 16, 9, 0.025);
    stain(k, 0, 0.002, 0, Math.max(0.6, w * 0.6), 9);
    return age(k.build(), 0.6);
  }
  k.group.add(bg);
  const fy = cy0 + L * 0.45;
  return finalize(k, [fixture(0, fy, 0, [bulb], 6 + w * 6, 6 + w * 6)]);
}

function chandelierHalo(slot, variant) {
  const { w, h } = sz(slot, 1.2, 1.2, 1.4);
  const top = ceilingAbove(slot);
  const metal = variant === 'black' ? MAT.metal('blackSteel') : variant === 'nickel' ? MAT.metal('brushedSteel') : MAT.metal('brass');
  const k = kit();
  canopy(k, metal, Math.min(0.25, w * 0.14), top);
  const led = MAT.emissive(0xffe6c4, 2.2);
  const rings = w > 1.4 ? 4 : 3;
  const cable = MAT.metal('brushedSteel');
  for (let i = 0; i < rings; i++) {
    const R = (w / 2) * (0.98 - i * (0.6 / rings)) - 0.03;
    const y = top - h + 0.06 + (i / Math.max(1, rings - 1)) * Math.min(h * 0.45, 0.9);
    const tx = [0.1, -0.14, 0.06, -0.08][i], tz = [-0.06, 0.08, 0.13, -0.05][i];
    k.push(xf(0, y, 0, tx, i * 0.7, tz));
    k.add(tor(R, 0.024, 12, 120), metal, 0, 0, 0, PI / 2);
    k.add(tor(R - 0.018, 0.008, 8, 120), led, 0, -0.012, 0, PI / 2);
    const anchors = [0, 1, 2].map((c) => { const a = (c / 3) * TAU + i; return V3(Math.cos(a) * R, 0.02, Math.sin(a) * R).applyMatrix4(k.top); });
    k.pop();
    for (const wp of anchors) k.add(tube([[wp.x * 0.15, top - 0.05, wp.z * 0.15], [wp.x, wp.y, wp.z]], 0.0012, { rs: 4, seg: 2 }), cable);
  }
  return finalize(k, [fixture(0, top - h + 0.4, 0, [led], 5 + w * 6, 6 + w * 6)]);
}

function chandelierOrbs(slot, variant) {
  const { w, h } = sz(slot, 1.2, 1.2, 1.4);
  const top = ceilingAbove(slot);
  const metal = MAT.metal(variant === 'nickel' ? 'chrome' : 'brass');
  const glass = variant === 'clear' ? MAT.glass({ tint: 0xeef4f6, opacity: 0.22 }) : MAT.glass({ tint: 0xc9a77a, opacity: 0.32 });
  const k = kit();
  const cr = Math.min(w * 0.42, 0.9);
  // layered canopy disc
  k.add(cyl(cr, cr, 0.04, 64), MAT.paint(0x1d1d1f, { gloss: 0.6 }), 0, top - 0.02, 0);
  k.add(cyl(cr * 0.97, cr * 0.97, 0.012, 64), metal, 0, top - 0.046, 0);
  const core = MAT.emissive(0xffd9a8, 4.5);
  const R = rand(41);
  const n = Math.round(clamp(w * 14, 12, 36));
  const cable = MAT.metal('blackSteel');
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const a = f * TAU * 2.6 + R() * 0.3;
    const rad = (w / 2 - 0.12) * Math.sqrt(0.15 + 0.85 * ((i * 0.618) % 1));
    const r = 0.06 + R() * 0.07;
    const y = top - 0.25 - (h - 0.25 - r) * (0.15 + 0.85 * (1 - rad / (w / 2))) * (0.55 + R() * 0.45);
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const yy = Math.max(top - h + r, y);
    k.add(cyl(0.0012, 0.0012, top - 0.05 - (yy + r), 4), cable, x, (top - 0.05 + yy + r) / 2, z);
    k.add(cyl(0.012, 0.016, 0.03, 12), metal, x, yy + r + 0.005, z);
    k.add(sph(r, 28, 18), glass, x, yy, z);
    k.add(sph(0.016, 10, 8), core, x, yy, z);
  }
  const fx = [fixture(0, top - h * 0.45, 0, [core], 4 + w * 5, 6 + w * 6)];
  if (w > 1.2) fx.push(fixture(0, top - h * 0.85, 0, [core], 2 + w * 3, 5 + w * 4));
  return finalize(k, fx);
}

// ------------------------------------------------------------------ ceiling light
function ceilingClassic(slot, damaged = false) {
  const { w } = sz(slot, 0.7, 0.7, 0.4);
  const top = ceilingAbove(slot);
  const k = kit();
  const brass = MAT.metal('brass');
  const r = Math.min(w / 2, 0.38);
  canopy(k, brass, 0.08, top);
  k.add(cyl(0.008, 0.008, 0.18, 8), brass, 0, top - 0.15, 0);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.add(tube([[0, top - 0.22, 0], [Math.cos(a) * r * 0.5, top - 0.2, Math.sin(a) * r * 0.5], [Math.cos(a) * r * 0.92, top - 0.25, Math.sin(a) * r * 0.92]], 0.006, { rs: 5 }), brass); }
  k.add(tor(r * 0.93, 0.01, 8, 60), brass, 0, top - 0.25, 0, PI / 2);
  const glow = damaged ? null : glowGlass(1.1);
  const bowl = lathe([[0, 0], [r * 0.55, 0.01], [r * 0.85, 0.06], [r * 0.93, 0.12], [r * 0.9, 0.125], [r * 0.8, 0.07], [r * 0.5, 0.02], [0, 0.015]], 48);
  if (damaged) {
    k.add(lathe([[0, 0], [r * 0.55, 0.01], [r * 0.85, 0.06], [r * 0.93, 0.12], [r * 0.9, 0.125], [r * 0.8, 0.07], [r * 0.5, 0.02], [0, 0.015]], 24, 0, PI * 1.1), MAT.glass({ tint: 0xf0ece3, frosted: true, opacity: 0.8 }), 0, top - 0.37, 0);
    k.add(bulbGeo(0.03), MAT.glass({ tint: 0xf2efe6, opacity: 0.5 }), 0, top - 0.33, 0, PI);
    cobweb(k, 0, top - 0.06, 0, 0.35, 0.3, 0.5, 0);
    debris(k, MAT.glass({ tint: 0xf0ece3, frosted: true, opacity: 0.8 }), 0.1, 0.05, 0.6, 9, 3, 0.05);
    return age(k.build(), 0.6);
  }
  k.add(bowl, glow, 0, top - 0.37, 0);
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; const d = new THREE.OctahedronGeometry(0.011, 0); d.scale(0.7, 1.8, 0.4); k.add(d, crystalMat(), Math.cos(a) * r * 0.93, top - 0.28, Math.sin(a) * r * 0.93, 0, a, 0); }
  return finalize(k, [fixture(0, top - 0.42, 0, [glow], 5, 7)]);
}
function ceilingDisc(slot) {
  const { w } = sz(slot, 0.7, 0.7, 0.2);
  const top = ceilingAbove(slot);
  const r = Math.min(w / 2, 0.45);
  const k = kit();
  k.add(lathe([[0, 0], [r, 0], [r, 0.07], [r * 0.98, 0.075], [0, 0.075]], 72), MAT.metal('aluminium'), 0, top - 0.075, 0);
  const glow = glowGlass(1.6, 0xfff6ea);
  k.add(cyl(r * 0.94, r * 0.94, 0.006, 72), glow, 0, top - 0.078, 0);
  k.add(tor(r * 0.97, 0.004, 6, 80), MAT.metal('chrome'), 0, top - 0.076, 0, PI / 2);
  return finalize(k, [fixture(0, top - 0.25, 0, [glow], 5, 7, 0xfff1de)]);
}
function ceilingTiered(slot) {
  const { w } = sz(slot, 0.8, 0.8, 0.3);
  const top = ceilingAbove(slot);
  const r = Math.min(w / 2, 0.5);
  const k = kit();
  const bronze = MAT.metal('bronze');
  const glow = MAT.emissive(0xffe3c0, 2.2);
  k.add(cyl(0.02, 0.02, 0.1, 10), bronze, 0, top - 0.05, 0);
  for (let i = 0; i < 3; i++) {
    const rr = r * (1 - i * 0.26), y = top - 0.1 - (2 - i) * 0.055;
    k.add(cyl(rr, rr, 0.018, 72), bronze, 0, y, 0);
    k.add(tor(rr - 0.008, 0.006, 6, 90), glow, 0, y - 0.012, 0, PI / 2);
    k.add(cyl(rr - 0.012, rr - 0.012, 0.004, 72), MAT.marble('onyx'), 0, y - 0.011, 0);
  }
  return finalize(k, [fixture(0, top - 0.4, 0, [glow], 5, 7)]);
}

// ------------------------------------------------------------------ pendant
function pendantRun(slot, variant, kind, damaged = false) {
  const { w, h } = sz(slot, 1.6, 0.4, 0.9);
  const P = prm(slot);
  const top = ceilingAbove(slot);
  const n = P.count ?? (w > 1.3 ? 3 : w > 0.7 ? 2 : 1);
  const k = kit();
  const fx = [];
  const xs = Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -w / 2 + 0.2 + (i / (n - 1)) * (w - 0.4)));
  if (kind === 'linear') { // brass bar with smoked globes
    const metal = MAT.metal(variant === 'nickel' ? 'chrome' : 'brass');
    const by = top - h + 0.32;
    const bar = cyl(0.014, 0.014, w, 16); bar.rotateZ(PI / 2);
    k.add(bar, metal, 0, by, 0);
    for (const s of [-1, 1]) {
      k.add(cyl(0.001, 0.001, top - by, 4), MAT.metal('blackSteel'), s * w * 0.42, (top + by) / 2, 0);
      k.add(cyl(0.03, 0.03, 0.02, 20), metal, s * w * 0.42, top - 0.01, 0);
    }
    const glass = MAT.glass({ tint: 0x6b5a4a, opacity: 0.38 });
    const core = MAT.emissive(0xffd9a8, 4);
    const m = Math.max(3, Math.round(w / 0.32));
    for (let i = 0; i < m; i++) {
      const x = -w / 2 + 0.12 + (i / (m - 1)) * (w - 0.24);
      const r = 0.075 + (i % 2) * 0.025, drop = 0.1 + (i % 3) * 0.06;
      k.add(cyl(0.0015, 0.0015, drop, 4), metal, x, by - drop / 2, 0);
      k.add(cyl(0.016, 0.02, 0.03, 12), metal, x, by - drop, 0);
      k.add(sph(r, 28, 18), glass, x, by - drop - r, 0);
      k.add(sph(0.014, 10, 8), core, x, by - drop - r, 0);
    }
    fx.push(fixture(-w * 0.25, by - 0.2, 0, [core], 3, 5), fixture(w * 0.25, by - 0.2, 0, [core], 3, 5));
    return finalize(k, fx);
  }
  for (const [i, x] of xs.entries()) {
    const sy = top - h; // shade bottom
    const broken = damaged && i === n - 1;
    if (kind === 'bell') {
      const brass = MAT.metal('brass');
      const glow = damaged ? null : glowGlass(1.0, 0xfff2e2);
      k.add(cyl(0.05, 0.05, 0.02, 20), brass, x, top - 0.01, 0);
      chain(k, brass, x, top - 0.02, sy + 0.3, 0.036);
      k.add(lathe([[0.02, 0], [0.07, 0.01], [0.08, 0.05], [0.05, 0.08], [0.03, 0.1]], 24), brass, x, sy + 0.2, 0);
      const shade = lathe([[0.2, 0], [0.19, 0.02], [0.16, 0.1], [0.12, 0.2], [0.08, 0.25], [0, 0.26]], 40);
      if (broken) {
        k.add(lathe([[0.2, 0], [0.19, 0.02], [0.16, 0.1], [0.12, 0.2]], 20, 0, PI * 0.8), MAT.glass({ tint: 0xf3efe6, frosted: true, opacity: 0.8 }), x + 0.2, 0.05, 0.1, 1.4, 0, 0.3);
        k.add(bulbGeo(0.028), MAT.glass({ tint: 0xf2efe6, opacity: 0.5 }), x, sy + 0.17, 0, PI);
      } else k.add(shade, glow || MAT.glass({ tint: 0xf3efe6, frosted: true, opacity: 0.85 }), x, sy - 0.06, 0);
      if (glow) fx.push(fixture(x, sy + 0.05, 0, [glow], 2.5, 5));
    } else { // dome
      const outer = MAT.metal(variant === 'white' ? 'aluminium' : 'blackSteel');
      const inner = variant === 'white' ? MAT.paint(0xf4f1ea, { gloss: 0.4 }) : MAT.metal('brass');
      k.add(cyl(0.045, 0.045, 0.025, 20), outer, x, top - 0.0125, 0);
      k.add(cyl(0.0025, 0.0025, h - 0.28, 6), MAT.rubber(0x111111), x, top - (h - 0.28) / 2, 0);
      const [so, si] = shell([[0.245, 0], [0.24, 0.01], [0.2, 0.09], [0.12, 0.2], [0.05, 0.27], [0.02, 0.28]]);
      if (!broken) { k.add(so, outer, x, sy, 0); k.add(si, inner, x, sy, 0); }
      else { k.add(so, outer, x + 0.25, 0.25, 0.05, PI * 0.55, 0, 0.2); k.add(si, inner, x + 0.25, 0.25, 0.05, PI * 0.55, 0, 0.2); }
      const glow = damaged ? null : MAT.emissive(0xffe0b5, 3.2);
      if (glow) { k.add(bulbGeo(0.03), glow, x, sy + 0.24, 0, PI); fx.push(fixture(x, sy + 0.05, 0, [glow], 2.5, 5)); }
      else k.add(bulbGeo(0.03), MAT.glass({ tint: 0xf2efe6, opacity: 0.5 }), x, sy + (broken ? 0.3 : 0.24), 0, PI);
    }
  }
  if (damaged) {
    cobweb(k, xs[0], top - 0.03, 0, 0.4, 0.4, 0.3, 0);
    debris(k, MAT.glass({ tint: 0xf3efe6, frosted: true, opacity: 0.8 }), xs[n - 1], 0, 0.6, 10, 8, 0.04);
    return age(k.build(), 0.65);
  }
  return finalize(k, fx);
}

// ------------------------------------------------------------------ floor lamp
function floorClassic(slot, variant, damaged = false) {
  const { h } = sz(slot, 0.55, 0.55, 1.65);
  const H = Math.min(h, 1.7);
  const k = kit();
  const brass = damaged ? MAT.metal('bronze') : MAT.metal(variant === 'nickel' ? 'chrome' : 'brass');
  k.add(lathe([[0, 0], [0.17, 0], [0.175, 0.012], [0.16, 0.03], [0.1, 0.05], [0.05, 0.075], [0.03, 0.1], [0, 0.1]], 48), brass);
  const col = H - 0.5;
  k.add(lathe([[0.016, 0], [0.016, col * 0.6], [0.028, col * 0.62], [0.03, col * 0.66], [0.016, col * 0.68], [0.014, col], [0, col]], 20), brass, 0, 0.1, 0);
  k.add(lathe([[0, 0], [0.03, 0], [0.045, 0.03], [0.02, 0.07], [0.018, 0.1], [0, 0.1]], 20), brass, 0, 0.1 + col, 0); // socket cup
  const sh = 0.36, sy = H - sh;
  const shade = damaged ? MAT.dirty(MAT.fabric(0xe9dcc4, { weave: 'linen' }), 0.7) : glowFabric(variant === 'black' ? 0x26262a : 0xeadfca, 'linen', variant === 'black' ? 0.05 : 0.45);
  const bulb = damaged ? null : MAT.emissive(0xffe2b8, 3);
  if (damaged) {
    k.add(shadeGeo(0.24, 0.16, sh, { pleats: 36 }), shade, 0.05, sy - 0.06, 0, 0.35, 0, 0.3); // knocked askew
    stain(k, 0, sy + 0.1, 0.22, 0.2, 5, true);
    cobweb(k, 0, sy + 0.25, 0, 0.3, 0, 0.4, 0);
    const g = age(k.build(), 0.6);
    g.userData.footprint = [0.36, 0.36];
    return g;
  }
  k.add(shadeGeo(0.24, 0.16, sh, { pleats: 36 }), shade, 0, sy, 0);
  k.add(tor(0.24, 0.004, 6, 60), brass, 0, sy, 0, PI / 2);
  k.add(tor(0.16, 0.004, 6, 50), brass, 0, sy + sh, 0, PI / 2);
  k.add(bulbGeo(0.03), bulb, 0, sy + 0.05, 0);
  k.add(lathe([[0, 0], [0.012, 0.01], [0.012, 0.035], [0, 0.04]], 12), brass, 0, sy + sh + 0.02, 0); // finial
  return finalize(k, [fixture(0, sy + 0.15, 0, [bulb, shade], 2.6, 5)], [0.36, 0.36]);
}
function floorArc(slot) {
  const { h } = sz(slot, 0.55, 0.55, 2.0);
  const reach = clamp(prm(slot).reach ?? 1.1, 0.5, 1.8);
  const H = Math.min(h, 2.1);
  const k = kit();
  k.add(rbox(0.36, 0.26, 0.3, 0.02), MAT.marble('carrara'), 0, 0.13, -0.02);
  const steel = MAT.metal('brushedSteel');
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, a = t * PI * 0.62;
    pts.push(V3(0, 0.26 + Math.sin(a) * (H - 0.5) + t * 0.12, -0.02 + (1 - Math.cos(a)) / (1 - Math.cos(PI * 0.62)) * reach));
  }
  k.add(tube(pts, 0.012, { rs: 10, seg: 60 }), steel);
  const end = pts[pts.length - 1];
  const sy = end.y - 0.24;
  k.add(cyl(0.008, 0.008, 0.08, 8), steel, 0, end.y - 0.04, end.z);
  const [so, si] = shell([[0.21, 0], [0.2, 0.04], [0.15, 0.12], [0.07, 0.19], [0.02, 0.2]], 0.003);
  k.add(so, MAT.metal('aluminium'), 0, sy, end.z);
  k.add(si, MAT.paint(0xf6f3ec, { gloss: 0.3 }), 0, sy, end.z);
  const glow = glowGlass(2.0, 0xfff3e2);
  k.add(cyl(0.18, 0.18, 0.004, 48), glow, 0, sy + 0.04, end.z);
  return finalize(k, [fixture(0, sy - 0.1, end.z, [glow], 3, 5.5, 0xfff0db)], [0.38, 0.34]);
}
function floorAlabaster(slot) {
  const { h } = sz(slot, 0.5, 0.5, 1.6);
  const H = Math.min(h, 1.65);
  const k = kit();
  const bronze = MAT.metal('bronze');
  k.add(cyl(0.16, 0.17, 0.04, 48), bronze, 0, 0.02, 0);
  const glow = glowStone('onyx', 0.75);
  const n = 3, seg = (H - 0.08) / n;
  for (let i = 0; i < n; i++) {
    k.add(cyl(0.1, 0.1, seg - 0.02, 48), glow, 0, 0.04 + seg * i + seg / 2, 0);
    k.add(cyl(0.104, 0.104, 0.02, 48), bronze, 0, 0.04 + seg * (i + 1) - 0.01, 0);
  }
  k.add(cyl(0.104, 0.11, 0.02, 48), bronze, 0, H - 0.01, 0);
  return finalize(k, [fixture(0, H * 0.6, 0, [glow], 2.2, 5)], [0.34, 0.34]);
}

// ------------------------------------------------------------------ table lamp
function tableClassic(slot, variant, damaged = false) {
  const { h } = sz(slot, 0.4, 0.4, 0.68);
  const H = Math.min(h, 0.75), s = H / 0.68;
  const k = kit();
  const base = damaged ? MAT.ceramic(0x8a8f86) : MAT.ceramic(variant === 'white' ? 0xf1eee6 : variant === 'green' ? 0x3e5e4f : 0x23383a);
  const brass = MAT.metal('brass');
  k.add(cyl(0.085 * s, 0.09 * s, 0.025 * s, 32), MAT.wood('walnut', { finish: 'gloss' }), 0, 0.0125 * s, 0);
  k.add(lathe([[0, 0], [0.06, 0], [0.1, 0.07], [0.115, 0.15], [0.1, 0.23], [0.05, 0.29], [0.035, 0.31], [0, 0.31]].map(([r, y]) => [r * s, y * s]), 40), base, 0, 0.025 * s, 0);
  k.add(cyl(0.008 * s, 0.008 * s, 0.12 * s, 10), brass, 0, 0.395 * s, 0);
  const sh = 0.24 * s, sy = H - sh;
  const bulb = damaged ? null : MAT.emissive(0xffe2b8, 2.6);
  const shade = damaged ? MAT.dirty(MAT.fabric(0xeadfca, { weave: 'linen' }), 0.7) : glowFabric(0xeee5d4, 'linen', 0.5);
  if (damaged) { // shade toppled onto the table, broken base chip
    k.add(shadeGeo(0.19 * s, 0.11 * s, sh), shade, 0.12, 0.12 * s, 0.05, 0.2, 0, PI / 2 - 0.25);
    k.add(bulbGeo(0.025), MAT.glass({ tint: 0xf2efe6, opacity: 0.5 }), 0, 0.455 * s, 0);
    cobweb(k, 0, 0.5 * s, 0, 0.22, 0, 0.5, 0);
    return age(k.build(), 0.6);
  }
  k.add(shadeGeo(0.19 * s, 0.11 * s, sh), shade, 0, sy, 0);
  k.add(bulbGeo(0.025), bulb, 0, sy + 0.01, 0);
  return finalize(k, [fixture(0, sy + 0.08, 0, [bulb, shade], 1.6, 4)], [0.38, 0.38]);
}
function tableMushroom(slot, variant) {
  const { h } = sz(slot, 0.4, 0.4, 0.55);
  const H = Math.min(h, 0.6);
  const k = kit();
  const metal = MAT.metal(variant === 'nickel' ? 'chrome' : 'brass');
  k.add(lathe([[0, 0], [0.11, 0], [0.115, 0.01], [0.1, 0.025], [0.03, 0.04], [0, 0.04]], 48), MAT.marble('travertine'));
  k.add(cyl(0.012, 0.016, H - 0.17, 16), metal, 0, 0.04 + (H - 0.17) / 2, 0);
  const [so, si] = shell([[0.182, 0], [0.18, 0.02], [0.15, 0.08], [0.08, 0.13], [0, 0.14]], 0.003, 64);
  k.add(so, metal, 0, H - 0.14, 0);
  k.add(si, MAT.paint(0xf4f0e8), 0, H - 0.14, 0);
  const glow = glowGlass(2.2, 0xfff1dc);
  k.add(sph(0.05, 18, 10), glow, 0, H - 0.1, 0);
  return finalize(k, [fixture(0, H - 0.18, 0, [glow], 1.6, 4)], [0.36, 0.36]);
}
function tableAlabaster(slot) {
  const { h } = sz(slot, 0.4, 0.4, 0.6);
  const H = Math.min(h, 0.65);
  const k = kit();
  const bronze = MAT.metal('bronze');
  k.add(rbox(0.2, 0.03, 0.2, 0.006), bronze, 0, 0.015, 0);
  const glow = glowStone('onyx', 0.8);
  // ribbed tapering alabaster column
  const P = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; P.push([0.07 + 0.025 * Math.sin(t * PI) + (i % 2 ? 0.006 : 0), t * (H - 0.08)]); }
  P.unshift([0, 0]); P.push([0, H - 0.08]);
  k.add(lathe(P, 48), glow, 0, 0.03, 0);
  k.add(cyl(0.06, 0.075, 0.05, 32), bronze, 0, H - 0.025, 0);
  return finalize(k, [fixture(0, H * 0.55, 0, [glow], 1.4, 4)], [0.24, 0.24]);
}

// ------------------------------------------------------------------ wall sconce
function sconceClassic(slot, variant, damaged = false) {
  const k = kit();
  const metal = finishMat(variant || 'gold');
  k.add(lathe([[0, 0], [0.06, 0], [0.065, 0.01], [0.04, 0.02], [0, 0.022]], 32), metal, 0, 0, 0, PI / 2); // backplate
  k.add(rbox(0.05, 0.22, 0.02, 0.01), metal, 0, -0.02, 0.012);
  const bulb = damaged ? null : MAT.emissive(0xffe2b8, 2.6);
  const shade = damaged ? MAT.dirty(MAT.fabric(0xeadfca, { weave: 'linen' }), 0.7) : glowFabric(0xf0e6d2, 'linen', 0.5);
  for (const s of [-1, 1]) {
    k.add(tube([[0, -0.05, 0.02], [s * 0.06, -0.08, 0.1], [s * 0.15, -0.02, 0.15], [s * 0.16, 0.04, 0.15]], 0.007, { rs: 6 }), metal);
    k.add(lathe([[0, 0], [0.035, 0.005], [0.038, 0.012], [0, 0.014]], 18), metal, s * 0.16, 0.04, 0.15);
    k.add(cyl(0.012, 0.012, 0.06, 10), MAT.porcelain(0xf6f1e8), s * 0.16, 0.07, 0.15);
    if (damaged && s > 0) { k.add(shadeGeo(0.07, 0.045, 0.1, { pleats: 18 }), shade, s * 0.18, -0.12, 0.2, 1.2, 0, 0.6); continue; }
    if (bulb) k.add(flameGeo(0.9), bulb, s * 0.16, 0.1, 0.15);
    k.add(shadeGeo(0.07, 0.045, 0.1, { pleats: 18 }), shade, s * 0.16, 0.08, 0.15);
  }
  if (damaged) { cobweb(k, -0.05, 0.12, 0.02, 0.3); return age(k.build(), 0.65); }
  return finalize(k, [fixture(0, 0.12, 0.22, [bulb, shade], 1.3, 4)]);
}
function sconceCylinder(slot, variant) {
  const k = kit();
  const metal = variant === 'brass' ? MAT.metal('brass') : MAT.metal('blackSteel');
  k.add(rbox(0.08, 0.16, 0.012, 0.004), metal, 0, 0, 0.006);
  k.add(cyl(0.008, 0.008, 0.08, 10), metal, 0, 0, 0.05, PI / 2);
  k.add(cyl(0.045, 0.045, 0.24, 40, true), metal, 0, 0, 0.11);
  k.add(cyl(0.042, 0.042, 0.24, 40, true), MAT.paint(0xf1ede5), 0, 0, 0.11);
  const glow = MAT.emissive(0xffe2b8, 3.2);
  k.add(cyl(0.04, 0.04, 0.004, 32), glow, 0, 0.08, 0.11);
  k.add(cyl(0.04, 0.04, 0.004, 32), glow, 0, -0.08, 0.11);
  return finalize(k, [fixture(0, 0, 0.2, [glow], 1.2, 4)]);
}
function sconceShield(slot) {
  const k = kit();
  const bronze = MAT.metal('bronze');
  const glow = glowStone('onyx', 0.85);
  const s = new THREE.Shape();
  s.moveTo(-0.12, -0.2); s.lineTo(0.12, -0.2); s.lineTo(0.12, 0.08); s.absarc(0, 0.08, 0.12, 0, PI, false); s.lineTo(-0.12, -0.2);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 24 });
  k.add(g, glow, 0, 0, 0.05);
  const fr = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false, curveSegments: 24 });
  fr.scale(1.08, 1.06, 1);
  k.add(fr, bronze, 0, 0, 0.035);
  k.add(cyl(0.01, 0.01, 0.035, 10), bronze, 0, 0, 0.0175, PI / 2);
  return finalize(k, [fixture(0, 0, 0.2, [glow], 1.2, 4)]);
}

// ------------------------------------------------------------------ catalog
const O = (id, name, style, theme, material, color, colorHex, description, build, variants) =>
  ({ id, name, style, theme, material, color, colorHex, description, build, ...(variants ? { variants } : {}) });
const finishes = [{ id: 'gold', name: 'Gilded gold', swatch: '#e6c06a' }, { id: 'nickel', name: 'Polished nickel', swatch: '#d9dadc' }];

export default {
  chandelier: {
    label: 'Chandelier',
    damaged: (ctx, slot) => chandelierClassic(slot, 'gold', true),
    options: [
      O('chandelier-classic', 'Tiered Crystal Chandelier', 'Classic', 'classic', 'Gilded brass, cut crystal', 'Gold & crystal', '#e6c06a',
        'A grand tiered chandelier dripping with cut-crystal garlands.', (ctx, slot, v) => chandelierClassic(slot, v || 'gold'), finishes),
      O('chandelier-modern', 'Halo Ring Chandelier', 'Modern', 'modern', 'Brushed brass rings, LED', 'Brass', '#d2a85c',
        'Floating concentric halo rings with soft integrated LED light.', (ctx, slot, v) => chandelierHalo(slot, v || 'brass'),
        [{ id: 'brass', name: 'Brushed brass', swatch: '#d2a85c' }, { id: 'black', name: 'Matte black', swatch: '#1d1e20' }, { id: 'nickel', name: 'Satin nickel', swatch: '#c8c9cb' }]),
      O('chandelier-premium', 'Cascading Orb Cluster', 'Luxury', 'contemporary', 'Hand-blown glass orbs, brass', 'Amber glass', '#c9a77a',
        'A cascade of hand-blown glass orbs, each with a glowing filament.', (ctx, slot, v) => chandelierOrbs(slot, v || 'amber'),
        [{ id: 'amber', name: 'Amber glass', swatch: '#c9a77a' }, { id: 'clear', name: 'Clear glass', swatch: '#eef4f6' }, { id: 'nickel', name: 'Nickel fittings', swatch: '#d9dadc' }]),
    ],
  },
  ceilingLight: {
    label: 'Ceiling light',
    damaged: (ctx, slot) => ceilingClassic(slot, true),
    options: [
      O('ceiling-classic', 'Alabaster Bowl Semi-Flush', 'Classic', 'classic', 'Frosted glass, brass, crystal', 'Brass & opal', '#d2a85c', 'A frosted bowl on brass arms trimmed with crystal drops.', (ctx, slot) => ceilingClassic(slot)),
      O('ceiling-modern', 'Slim LED Disc', 'Modern', 'modern', 'Aluminium, opal diffuser', 'Satin aluminium', '#d6d8da', 'A slim aluminium drum with an even opal glow.', (ctx, slot) => ceilingDisc(slot)),
      O('ceiling-premium', 'Tiered Halo Flush Mount', 'Contemporary', 'contemporary', 'Bronze, onyx, LED edges', 'Bronze', '#9c6b3e', 'Three stacked bronze discs with glowing onyx and LED edges.', (ctx, slot) => ceilingTiered(slot)),
    ],
  },
  pendant: {
    label: 'Pendant lights',
    damaged: (ctx, slot) => pendantRun(slot, null, 'bell', true),
    options: [
      O('pendant-classic', 'Brass Bell Pendants', 'Classic', 'classic', 'Opal glass, brass chain', 'Brass', '#d2a85c', 'Opal glass bells hung on fine brass chains.', (ctx, slot) => pendantRun(slot, null, 'bell')),
      O('pendant-modern', 'Dome Pendants', 'Modern', 'modern', 'Spun metal, brass interior', 'Matte black', '#1d1e20', 'Spun-metal domes with a warm brass interior.', (ctx, slot, v) => pendantRun(slot, v, 'dome'),
        [{ id: 'black', name: 'Black & brass', swatch: '#1d1e20' }, { id: 'white', name: 'Satin white', swatch: '#f4f1ea' }]),
      O('pendant-premium', 'Linear Globe Cascade', 'Luxury', 'contemporary', 'Smoked glass globes, brass bar', 'Smoke & brass', '#6b5a4a', 'A linear brass bar with smoked-glass globes at staggered drops.', (ctx, slot, v) => pendantRun(slot, v, 'linear'),
        [{ id: 'brass', name: 'Brass', swatch: '#d2a85c' }, { id: 'nickel', name: 'Nickel', swatch: '#d9dadc' }]),
    ],
  },
  floorLamp: {
    label: 'Floor lamp',
    damaged: (ctx, slot) => floorClassic(slot, null, true),
    options: [
      O('floorlamp-classic', 'Brass Column Lamp', 'Classic', 'classic', 'Turned brass, pleated linen', 'Brass & ivory', '#d2a85c', 'A turned brass column under a pleated linen drum.', (ctx, slot, v) => floorClassic(slot, v),
        [{ id: 'ivory', name: 'Ivory shade', swatch: '#eadfca' }, { id: 'black', name: 'Black shade', swatch: '#26262a' }, { id: 'nickel', name: 'Nickel stem', swatch: '#d9dadc' }]),
      O('floorlamp-modern', 'Marble Arc Lamp', 'Modern', 'modern', 'Carrara marble, brushed steel', 'Steel & white', '#c8c9cb', 'A sweeping steel arc anchored by a Carrara marble block.', (ctx, slot) => floorArc(slot)),
      O('floorlamp-premium', 'Alabaster Column', 'Luxury', 'contemporary', 'Onyx alabaster, bronze', 'Honey onyx', '#e8d9b0', 'A glowing column of honey onyx banded in bronze.', (ctx, slot) => floorAlabaster(slot)),
    ],
  },
  tableLamp: {
    label: 'Table lamp',
    damaged: (ctx, slot) => tableClassic(slot, null, true),
    options: [
      O('tablelamp-classic', 'Ginger Jar Lamp', 'Classic', 'classic', 'Glazed ceramic, linen shade', 'Teal glaze', '#23383a', 'A glazed ginger-jar lamp with a tapered linen shade.', (ctx, slot, v) => tableClassic(slot, v),
        [{ id: 'teal', name: 'Teal', swatch: '#23383a' }, { id: 'green', name: 'Celadon', swatch: '#3e5e4f' }, { id: 'white', name: 'White', swatch: '#f1eee6' }]),
      O('tablelamp-modern', 'Mushroom Lamp', 'Modern', 'modern', 'Brass, travertine base', 'Brass', '#d2a85c', 'A brass mushroom dome on a slender stem and travertine base.', (ctx, slot, v) => tableMushroom(slot, v),
        [{ id: 'brass', name: 'Brass', swatch: '#d2a85c' }, { id: 'nickel', name: 'Nickel', swatch: '#d9dadc' }]),
      O('tablelamp-premium', 'Ribbed Alabaster Lamp', 'Luxury', 'contemporary', 'Carved onyx, bronze', 'Honey onyx', '#e8d9b0', 'A ribbed alabaster column that glows from within.', (ctx, slot) => tableAlabaster(slot)),
    ],
  },
  wallSconce: {
    label: 'Wall sconce',
    damaged: (ctx, slot) => sconceClassic(slot, 'gold', true),
    options: [
      O('sconce-classic', 'Twin-Arm Candle Sconce', 'Classic', 'classic', 'Gilded brass, pleated shades', 'Gold', '#e6c06a', 'Twin candle arms with pleated silk mini-shades.', (ctx, slot, v) => sconceClassic(slot, v || 'gold'), finishes),
      O('sconce-modern', 'Up-Down Cylinder', 'Modern', 'modern', 'Powder-coated steel', 'Matte black', '#1d1e20', 'A crisp cylinder washing light up and down the wall.', (ctx, slot, v) => sconceCylinder(slot, v),
        [{ id: 'black', name: 'Matte black', swatch: '#1d1e20' }, { id: 'brass', name: 'Brass', swatch: '#d2a85c' }]),
      O('sconce-premium', 'Alabaster Shield', 'Luxury', 'contemporary', 'Onyx, bronze', 'Honey onyx', '#e8d9b0', 'An arched onyx shield glowing in a bronze frame.', (ctx, slot) => sconceShield(slot)),
    ],
  },
};
