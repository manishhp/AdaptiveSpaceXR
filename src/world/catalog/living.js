// FURN-A living hall & entrance furniture: sofas, armchairs, coffee / side
// tables, the media wall (TV), hall consoles, the round foyer table, hall
// benches and sideboards (docs/ARCHITECTURE.md §8).
//
// Built with the batching toolkit from decor.js (one merged mesh per material).
// Conventions: origin on the floor at the item centre, front facing +Z, fitted
// to slot.size (never exceeding it by more than ~3%). Option index 0 = classic,
// 1 = modern, 2 = premium / contemporary. Damaged versions are aged, dusty,
// torn or tilted copies of the classic design.
import {
  THREE, MAT, PI, TAU, V3, clamp, lerp, rand, kit, rbox, box, cyl, sph, tor, lathe, tube,
  plate, slab, ovalSlab, softBox, piping, turnedLeg, taperLeg, splayLeg,
  buttonsXY, buttonsXZ, stitches, cachedMat, age, sheetMat, drape, stain, tear, cobweb, debris, tilt, bouquet, sz, prm,
} from './decor.js';

const HP = PI / 2;

// ------------------------------------------------------------------ materials
const velvet = (c) => MAT.fabric(c, { weave: 'velvet' });
const linen = (c) => MAT.fabric(c, { weave: 'linen' });
const boucle = (c) => MAT.fabric(c, { weave: 'boucle' });
const wool = (c) => MAT.fabric(c, { weave: 'wool' });
const pickV = (list, id) => list.find((v) => v.id === id) || list[0];
const colOf = (list, id) => parseInt(pickV(list, id).swatch.slice(1), 16);
const pageMat = () => MAT.paint(0xf1ebdd, { gloss: 0.05 });
const ledMat = () => {
  const m = MAT.emissive(0xffd9a8, 2.2);
  m.userData.noShadow = true;
  return m;
};
const fixture = (x, y, z, mats, intensity = 1.2, distance = 3.5, color = 0xffd9a8) =>
  ({ position: new THREE.Vector3(x, y, z), color, intensity, distance, mats, kind: 'point' });

// ------------------------------------------------------------------ helpers
const _box = new THREE.Box3();
// Finalise a built group: shrink (never grow) so it stays inside the slot size,
// then attach userData (footprint defaults to the slot footprint).
function done(g, dims, ud = {}) {
  g.updateMatrixWorld(true);
  _box.setFromObject(g);
  if (!_box.isEmpty()) {
    const f = (half, lo, hi) => (half ? Math.min(1, (half * 1.03) / Math.max(1e-3, Math.abs(lo), Math.abs(hi))) : 1);
    const fx = f(dims.w / 2, _box.min.x, _box.max.x);
    const fz = f(dims.d / 2, _box.min.z, _box.max.z);
    const fy = dims.h ? Math.min(1, (dims.h * 1.03) / Math.max(1e-3, _box.max.y)) : 1;
    if (fx < 0.985 || fz < 0.985 || fy < 0.985) g.scale.set(fx, fy, fz);
  }
  if (ud.footprint !== null) g.userData.footprint = ud.footprint || [dims.w, dims.d];
  for (const k of ['anchors', 'fixtures', 'parts', 'animate']) if (ud[k]) g.userData[k] = ud[k];
  return g;
}
const BOOK_COLS = [0x2b3a4a, 0x7a2e2a, 0xd9cdb4, 0x1f1f22, 0x4f5f4a, 0xb08a5a, 0x8c6d4f];
// stack of coffee-table books lying flat, bottom at y
function books(k, x, y, z, n = 3, seed = 1, ry = 0, s = 1) {
  const R = rand(seed);
  let yy = y;
  for (let i = 0; i < n; i++) {
    const bw = (0.26 + R() * 0.08) * s, bd = (0.19 + R() * 0.05) * s, bh = 0.022 + R() * 0.018;
    const c = BOOK_COLS[Math.floor(R() * BOOK_COLS.length)];
    const a = ry + (R() - 0.5) * 0.25;
    k.add(rbox(bw, bh, bd, 0.003, 1), MAT.paint(c, { gloss: 0.25 }), x, yy + bh / 2, z, 0, a);
    k.add(box(bw - 0.014, bh * 0.78, bd - 0.006), pageMat(), x + Math.cos(a) * 0.005, yy + bh / 2, z - Math.sin(a) * 0.005, 0, a);
    yy += bh;
  }
  return yy;
}
function bowl(k, x, y, z, r, mat) {
  k.add(lathe([[0, 0], [r * 0.45, 0], [r * 0.5, 0.008], [r * 0.85, r * 0.25], [r, r * 0.5], [r * 0.96, r * 0.5], [r * 0.8, r * 0.27], [r * 0.4, 0.014], [0, 0.014]], 40), mat, x, y, z);
}
function candle(k, x, y, z, h = 0.14, r = 0.035) {
  k.add(cyl(r * 1.25, r * 1.25, 0.012, 24), MAT.metal('brass'), x, y + 0.006, z);
  k.add(cyl(r, r, h, 24), MAT.paint(0xf3eee2, { gloss: 0.15 }), x, y + 0.012 + h / 2, z);
}
// raised & fielded door panel on a vertical face (front at z)
function raisedPanel(k, mat, w, h, x, y, z, edge = 0.05) {
  k.add(rbox(w, h, 0.022, 0.004), mat, x, y, z + 0.011);
  k.add(rbox(w - edge * 2, h - edge * 2, 0.014, 0.006), mat, x, y, z + 0.026);
  k.add(rbox(w - edge * 2 - 0.05, h - edge * 2 - 0.05, 0.01, 0.01), mat, x, y, z + 0.034);
}
function brassKnob(k, x, y, z, r = 0.014) {
  k.add(cyl(r * 0.6, r * 0.8, 0.02, 14), MAT.metal('brass'), x, y, z + 0.01, HP);
  k.add(sph(r, 14, 10), MAT.metal('brass'), x, y, z + 0.026);
}
// half-round bail pull (classic)
function bail(k, x, y, z, len = 0.09) {
  const m = MAT.metal('brass');
  for (const s of [-1, 1]) k.add(rbox(0.018, 0.026, 0.008, 0.003), m, x + s * len / 2, y + 0.01, z + 0.004);
  const pts = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * PI; pts.push(V3(x - Math.cos(a) * len / 2, y - Math.sin(a) * 0.022, z + 0.016)); }
  k.add(tube(pts, 0.0045, { rs: 6 }), m);
}
// cabriole leg along a curve (top at y = h), knee bulging out towards (ox, oz)
function cabriole(k, mat, x, z, h, ox, oz, r = 0.026, footMat = mat) {
  const pts = [[x, h, z], [x + ox * 0.045, h * 0.72, z + oz * 0.045], [x - ox * 0.01, h * 0.35, z - oz * 0.01], [x + ox * 0.03, 0.04, z + oz * 0.03]];
  k.add(tube(pts, r, { rs: 10 }), mat);
  const f = sph(r * 1.5, 14, 10); f.scale(1, 0.6, 1);
  k.add(f, footMat, x + ox * 0.035, r * 0.8, z + oz * 0.035);
}
const legCorners = (w, d, inset) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz2]) => [sx, sz2, sx * (w / 2 - inset), sz2 * (d / 2 - inset)]);
function seatAnchors(n, inner, y, z) {
  const a = {};
  const mid = Math.floor((n - 1) / 2);
  let k2 = 1;
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? 0 : -inner / 2 + (inner * (i + 0.5)) / n;
    a[i === mid ? 'seat' : `seat${k2++}`] = { x, y, z, yaw: 0 };
  }
  return a;
}
// Generic damage pass: age the materials, add dust sheet / tears / debris.
function ruin(g, extra) {
  age(g, 0.6);
  const k = kit();
  extra(k);
  g.add(k.build());
  return g;
}

// ================================================================== SOFA
const CH_V = [{ id: 'emerald', name: 'Emerald velvet', swatch: '#2f5d4f' }, { id: 'oxblood', name: 'Oxblood velvet', swatch: '#5e2126' }, { id: 'navy', name: 'Midnight velvet', swatch: '#1f2c45' }];
const MOD_V = [{ id: 'stone', name: 'Stone linen', swatch: '#c4baa9' }, { id: 'graphite', name: 'Graphite', swatch: '#4a4b4e' }, { id: 'sage', name: 'Sage', swatch: '#8a957c' }];
const CRV_V = [{ id: 'ivory', name: 'Ivory boucle', swatch: '#ece6da' }, { id: 'sand', name: 'Sand boucle', swatch: '#cdbb9d' }, { id: 'blush', name: 'Blush boucle', swatch: '#d8b8aa' }];
const seatsFor = (slot, w) => clamp(prm(slot).seats ?? Math.round(w / 0.95), 1, 4);

function sofaChesterfield(slot, v, dmg = false) {
  const { w, d, h } = sz(slot, 3.0, 1.0, 0.82);
  const n = seatsFor(slot, w);
  const fab = velvet(colOf(CH_V, v));
  const wood = MAT.wood('walnut', { finish: 'gloss' });
  const k = kit();
  const legH = 0.1, baseH = 0.22, H = Math.min(h, 0.8) - 0.02;
  const armW = Math.min(0.24, w * 0.09), backD = 0.24;
  const iw = w - armW * 2;
  for (const [, , x, z] of legCorners(w, d, 0.1)) k.add(turnedLeg(legH, 0.032, 'bun'), wood, x, 0, z);
  if (w > 2.2) for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) k.add(turnedLeg(legH, 0.03, 'bun'), wood, 0, 0, z);
  const y0 = legH + baseH;
  k.add(softBox(w - 0.02, baseH, d - 0.02, 0.05, { bulge: 0.008, seed: 1 }), fab, 0, legH + baseH / 2, 0);
  const backH = H - y0;
  k.add(softBox(iw + 0.04, backH, backD, 0.06, { bulge: 0.012, seed: 2 }), fab, 0, y0 + backH / 2, -d / 2 + backD / 2);
  for (const s of [-1, 1]) {
    k.add(softBox(armW, backH - 0.06, d - 0.02, 0.05, { bulge: 0.012, seed: 3 + s }), fab, s * (w / 2 - armW / 2), y0 + (backH - 0.06) / 2, 0);
    const roll = cyl(armW * 0.55, armW * 0.55, d - 0.03, 32);
    k.add(roll, fab, s * (w / 2 - armW * 0.45), H - armW * 0.55, 0, HP);
    k.add(cyl(armW * 0.42, armW * 0.42, 0.012, 32), wood, s * (w / 2 - armW * 0.45), H - armW * 0.55, d / 2 - 0.01, HP);
    buttonsXY(k, fab, s * (w / 2 - armW * 0.45) - 0.03, s * (w / 2 - armW * 0.45) + 0.03, y0 + 0.08, H - armW * 0.75, d / 2 - 0.004, 2, 3, 0.009);
  }
  // back roll along the top
  const broll = cyl(0.085, 0.085, iw + 0.04, 32);
  k.add(broll, fab, 0, H - 0.085, -d / 2 + backD / 2 + 0.01, 0, 0, HP);
  // deep buttoning on the back face
  const bz = -d / 2 + backD + 0.004;
  buttonsXY(k, fab, -iw / 2 + 0.08, iw / 2 - 0.08, y0 + 0.2, H - 0.12, bz, Math.max(5, Math.round(iw / 0.15)), 3, 0.011);
  // seat cushions with piping
  const cd = d - backD - 0.03, cw = iw / n - 0.012, ch = 0.15;
  for (let i = 0; i < n; i++) {
    const x = -iw / 2 + (iw * (i + 0.5)) / n;
    k.add(softBox(cw, ch, cd, 0.045, { sag: 0.012, bulge: 0.008, seed: 10 + i }), fab, x, y0 + ch / 2, -d / 2 + backD + cd / 2);
    k.add(piping(cw - 0.02, cd - 0.02, 0.04, 0, 0.006), fab, x, y0 + ch - 0.014, -d / 2 + backD + cd / 2);
  }
  // nailhead trim along the base
  const nail = sph(0.0075, 8, 6);
  for (let x = -w / 2 + 0.05; x <= w / 2 - 0.05; x += 0.035) k.add(nail, MAT.metal('brass'), x, legH + 0.035, d / 2 - 0.006);
  const g = k.build();
  return done(g, { w, d, h }, { anchors: seatAnchors(n, iw, y0 + ch - 0.02, -d / 2 + backD + cd * 0.45) });
}

function sofaModern(slot, v) {
  const { w, d, h } = sz(slot, 3.0, 1.0, 0.78);
  const n = seatsFor(slot, w);
  const col = colOf(MOD_V, v);
  const fab = linen(col), seam = linen(new THREE.Color(col).multiplyScalar(0.72).getHex());
  const k = kit();
  const plH = 0.07, baseH = 0.22, armW = 0.16;
  const iw = w - armW * 2;
  k.add(rbox(w - 0.18, plH, d - 0.18, 0.008), MAT.wood('smokedOak', { finish: 'matte' }), 0, plH / 2, 0);
  k.add(softBox(w, baseH, d, 0.03, { seed: 21 }), fab, 0, plH + baseH / 2, 0);
  const armH = Math.min(0.62, h - 0.1) - plH;
  for (const s of [-1, 1]) {
    k.add(softBox(armW, armH, d, 0.04, { bulge: 0.004, seed: 22 + s }), fab, s * (w / 2 - armW / 2), plH + armH / 2, 0);
    stitches(k, seam, [s * (w / 2 - armW / 2), plH + armH - 0.004, -d / 2 + 0.05], [s * (w / 2 - armW / 2), plH + armH - 0.004, d / 2 - 0.05]);
  }
  const y0 = plH + baseH;
  k.add(softBox(iw, 0.16, 0.16, 0.03, { seed: 24 }), fab, 0, y0 + 0.08, -d / 2 + 0.08);
  const cw = iw / n - 0.01, cd = d - 0.2, ch = 0.16;
  const bh = Math.max(0.3, h - y0 - ch + 0.02);
  for (let i = 0; i < n; i++) {
    const x = -iw / 2 + (iw * (i + 0.5)) / n;
    k.add(softBox(cw, ch, cd, 0.05, { sag: 0.02, bulge: 0.01, seed: 30 + i }), fab, x, y0 + ch / 2, -d / 2 + 0.17 + cd / 2 - 0.02);
    stitches(k, seam, [x - cw / 2 + 0.04, y0 + ch * 0.55, d / 2 - 0.035], [x + cw / 2 - 0.04, y0 + ch * 0.55, d / 2 - 0.035]);
    k.add(softBox(cw - 0.02, bh, 0.2, 0.07, { bulge: 0.025, seed: 40 + i }), fab, x, y0 + ch + bh / 2 - 0.03, -d / 2 + 0.14, -0.14);
  }
  // throw pillows & a folded wool throw
  const pill = wool(0xb0613c);
  for (const s of [-1, 1]) k.add(softBox(0.46, 0.44, 0.13, 0.06, { bulge: 0.03, seed: 50 + s }), s > 0 ? pill : wool(0xe4dccd), s * (iw / 2 - 0.3), y0 + ch + 0.2, -d / 2 + 0.3, -0.28, s * -0.12, s * 0.08);
  k.add(softBox(0.42, 0.035, d * 0.75, 0.015, { seed: 55 }), wool(0x5c5a52), w / 2 - armW / 2, plH + armH + 0.012, 0.02);
  const g = k.build();
  return done(g, { w, d, h }, { anchors: seatAnchors(n, iw, y0 + ch - 0.02, -d / 2 + 0.17 + cd * 0.45) });
}

function sofaCurved(slot, v) {
  const { w, d, h } = sz(slot, 3.0, 1.0, 0.8);
  const fab = boucle(colOf(CRV_V, v));
  const k = kit();
  const backT = 0.26, seatD = Math.min(0.62, d * 0.6);
  const s = clamp(d - backT - seatD * 0.96 - 0.03, 0.06, 0.4); // sagitta of the arc
  const half = w / 2 - 0.12;
  const R = (half * half + s * s) / (2 * s);
  const A = Math.asin(half / R);
  const zc = -d / 2 + R; // circle centre lies in front of the sofa
  const P = (r, a) => [r * Math.sin(a), zc - r * Math.cos(a)];
  // annular sector shape in plate space (x, -z); arc angle a maps to polar HP - a
  const sector = (ri, ro, a0, a1) => {
    const sh = new THREE.Shape();
    const p0 = P(ro, a0);
    sh.moveTo(p0[0], -p0[1]);
    sh.absarc(0, -zc, ro, HP - a0, HP - a1, true);
    const p1 = P(ri, a1);
    sh.lineTo(p1[0], -p1[1]);
    sh.absarc(0, -zc, ri, HP - a1, HP - a0, false);
    sh.closePath();
    return sh;
  };
  const Ro = R, Ri = R - backT - seatD;
  // walnut plinth with bronze shadow line, upholstered base, seat cushion
  k.add(plate(sector(Ri + 0.08, Ro - 0.08, -A + 0.02, A - 0.02), 0.07, 0.004), MAT.wood('walnut', { finish: 'satin' }), 0, 0.035, 0);
  k.add(plate(sector(Ri + 0.07, Ro - 0.07, -A + 0.01, A - 0.01), 0.008, 0.002), MAT.metal('bronze'), 0, 0.074, 0);
  k.add(plate(sector(Ri, Ro, -A, A), 0.2, 0.035), fab, 0, 0.078 + 0.1, 0);
  const sy = 0.278;
  k.add(plate(sector(Ri + 0.01, Ro - backT + 0.04, -A + 0.04, A - 0.04), 0.17, 0.06), fab, 0, sy + 0.085, 0);
  // channel-tufted back: vertical channels following the arc
  const N = Math.max(9, Math.round((2 * A * R) / 0.26));
  const bh = Math.max(0.35, h - sy - 0.02), rb = R - backT / 2;
  for (let i = 0; i < N; i++) {
    const a = -A + ((i + 0.5) * 2 * A) / N;
    const L = 2 * rb * Math.sin(A / N) + 0.025;
    const [x, z] = P(rb, a);
    k.add(softBox(L, bh, backT, 0.06, { bulge: 0.012, seed: 60 + i }), fab, x, sy + bh / 2, z, 0, -a);
  }
  // rounded arm ends
  for (const sgn of [-1, 1]) {
    const a = sgn * (A - 0.02);
    const [x, z] = P(R - (backT + seatD) / 2, a);
    k.add(softBox(0.24, 0.42, backT + seatD - 0.02, 0.11, { bulge: 0.02, seed: 70 + sgn }), fab, x, 0.078 + 0.21 + 0.1, z, 0, -a);
  }
  // lumbar cushions in camel velvet
  for (const a of [-0.45 * A, 0, 0.45 * A]) {
    const [x, z] = P(rb - backT / 2 - 0.08, a);
    k.add(softBox(0.55, 0.3, 0.14, 0.07, { bulge: 0.03, seed: 80 + a }), velvet(0xa8794e), x, sy + 0.17 + 0.16, z, -0.2, -a);
  }
  const seatR = R - backT - seatD * 0.45;
  const anchors = { seat: { x: 0, y: sy + 0.15, z: zc - seatR, yaw: 0 } };
  [-0.6, 0.6].forEach((f, i) => { const a = f * A; const [x, z] = P(seatR, a); anchors[`seat${i + 1}`] = { x, y: sy + 0.15, z, yaw: -a }; });
  const g = k.build();
  return done(g, { w, d, h }, { anchors });
}

function sofaDamaged(ctx, slot) {
  const { w, d } = sz(slot, 3.0, 1.0, 0.82);
  const g = sofaChesterfield(slot, 'oxblood', true);
  return ruin(g, (k) => {
    tear(k, -w * 0.22, 0.47, 0.08, 0.26, 0.11, 7);
    stain(k, -w * 0.05, 0.475, 0.12, 0.4, 9);
    const sw = w * 0.56;
    const top = (x, z) => (z < -d / 2 + 0.26 || x > sw / 2 - 0.24 ? 0.8 : 0.47);
    k.add(drape(sw, d, top, { seed: 4 }), sheetMat(), w / 2 - sw / 2 + 0.01, 0, 0);
    debris(k, MAT.wood('walnut'), -w * 0.3, d / 2 + 0.15, 0.6, 7, 3);
  });
}

// ================================================================== ARMCHAIR
const WING_V = [{ id: 'sage', name: 'Sage velvet', swatch: '#7d8b72' }, { id: 'claret', name: 'Claret velvet', swatch: '#6a2430' }, { id: 'tobacco', name: 'Tobacco velvet', swatch: '#7a5636' }];
const SLING_V = [{ id: 'cognac', name: 'Cognac leather', swatch: '#8a5232' }, { id: 'black', name: 'Black leather', swatch: '#1e1c1b' }];
const SHELL_V = [{ id: 'rust', name: 'Rust velvet', swatch: '#a4532f' }, { id: 'teal', name: 'Teal velvet', swatch: '#245457' }, { id: 'cream', name: 'Cream velvet', swatch: '#e6dcc8' }];

function armWingback(slot, v) {
  const { w, d, h } = sz(slot, 0.85, 0.9, 1.1);
  const fab = velvet(colOf(WING_V, v));
  const wood = MAT.wood('walnut', { finish: 'gloss' });
  const k = kit();
  const legH = 0.17, H = Math.min(h, 1.12) - 0.02, baseH = 0.17;
  for (const [sx, sz2, x, z] of legCorners(w, d, 0.07)) {
    if (sz2 > 0) cabriole(k, wood, x, z, legH + 0.02, sx, 1, 0.022);
    else k.add(splayLeg(legH + 0.02, 0.022, 0.014, -sx * 0.08, 0.12), wood, x, legH + 0.02, z);
  }
  k.add(softBox(w - 0.04, baseH, d - 0.06, 0.04, { bulge: 0.01, seed: 1 }), fab, 0, legH + baseH / 2, 0);
  k.add(rbox(w - 0.06, 0.03, 0.02, 0.008), wood, 0, legH + 0.015, d / 2 - 0.035);
  const y0 = legH + baseH;
  // seat cushion
  k.add(softBox(w - 0.26, 0.13, d - 0.28, 0.04, { sag: 0.012, seed: 2 }), fab, 0, y0 + 0.065, 0.06);
  k.add(piping(w - 0.28, d - 0.3, 0.04, 0, 0.006), fab, 0, y0 + 0.118, 0.06);
  // back (slightly reclined) + crest
  const bh = H - y0;
  k.add(softBox(w - 0.2, bh, 0.18, 0.06, { bulge: 0.015, seed: 3 }), fab, 0, y0 + bh / 2, -d / 2 + 0.11, -0.08);
  buttonsXY(k, fab, -w / 2 + 0.2, w / 2 - 0.2, y0 + 0.2, H - 0.12, -d / 2 + 0.215, 4, 3, 0.01);
  for (const s of [-1, 1]) {
    // wings
    k.add(softBox(0.1, bh * 0.62, 0.36, 0.045, { bulge: 0.012, seed: 4 + s }), fab, s * (w / 2 - 0.07), H - bh * 0.31, -d / 2 + 0.24, 0, s * -0.22);
    // rolled arms
    const ay = y0 + 0.21;
    k.add(softBox(0.12, 0.22, d - 0.24, 0.04, { seed: 6 + s }), fab, s * (w / 2 - 0.07), ay - 0.11, 0.05);
    k.add(cyl(0.07, 0.07, d - 0.26, 28), fab, s * (w / 2 - 0.06), ay - 0.01, 0.06, HP);
    k.add(cyl(0.055, 0.055, 0.012, 28), wood, s * (w / 2 - 0.06), ay - 0.01, d / 2 - 0.06, HP);
    // brass nailheads down the arm front and round the scroll
    const nail = sph(0.0065, 8, 6);
    for (let y = y0 + 0.02; y < ay - 0.08; y += 0.03) k.add(nail, MAT.metal('brass'), s * (w / 2 - 0.07), y, d / 2 - 0.068);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.add(nail, MAT.metal('brass'), s * (w / 2 - 0.06) + Math.cos(a) * 0.062, ay - 0.01 + Math.sin(a) * 0.062, d / 2 - 0.055); }
  }
  const g = k.build();
  return done(g, { w, d, h }, { anchors: { seat: { x: 0, y: y0 + 0.11, z: 0.1, yaw: 0 } } });
}

function armSling(slot, v) {
  const { w, d, h } = sz(slot, 0.85, 0.9, 0.85);
  const lea = MAT.leather(colOf(SLING_V, v));
  const chrome = MAT.metal('chrome');
  const k = kit();
  const H = Math.min(h, 0.86);
  // two side frames: one continuous bent chrome tube each
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.03);
    const pts = [
      [x, 0.02, d / 2 - 0.06], [x, 0.02, -d / 2 + 0.08], [x, 0.06, -d / 2 + 0.03], [x, H - 0.08, -d / 2 + 0.06],
      [x, H - 0.02, -d / 2 + 0.12], [x, 0.58, -d / 2 + 0.2], [x, 0.58, d / 2 - 0.08], [x, 0.54, d / 2 - 0.03], [x, 0.08, d / 2 - 0.03],
    ];
    k.add(tube(pts, 0.014, { closed: true, rs: 12, seg: 140 }), chrome);
    k.add(rbox(0.07, 0.03, d - 0.3, 0.012), lea, x, 0.6, 0.03); // leather arm pad
  }
  for (const z of [d / 2 - 0.08, -d / 2 + 0.1]) k.add(cyl(0.012, 0.012, w - 0.06, 14), chrome, 0, 0.3, z, 0, 0, HP);
  // leather sling + loose cushions
  k.add(softBox(w - 0.1, 0.03, d - 0.3, 0.01, { sag: 0.02, seed: 90 }), lea, 0, 0.32, 0.03, 0.06);
  k.add(softBox(w - 0.12, 0.12, d - 0.34, 0.04, { sag: 0.015, bulge: 0.01, seed: 91 }), lea, 0, 0.4, 0.05, 0.06);
  k.add(softBox(w - 0.12, 0.5, 0.13, 0.05, { bulge: 0.02, seed: 92 }), lea, 0, H - 0.29, -d / 2 + 0.17, -0.3);
  const st = MAT.leather(0x2a1c14);
  stitches(k, st, [-(w - 0.2) / 2, 0.463, d / 2 - 0.15], [(w - 0.2) / 2, 0.463, d / 2 - 0.15]);
  for (let i = -1; i <= 1; i++) stitches(k, st, [i * 0.18, 0.465, -0.15], [i * 0.18, 0.465, d / 2 - 0.2]);
  const g = k.build();
  return done(g, { w, d, h }, { anchors: { seat: { x: 0, y: 0.44, z: 0.06, yaw: 0 } } });
}

function armShell(slot, v) {
  const { w, d, h } = sz(slot, 0.85, 0.9, 0.82);
  const fab = velvet(colOf(SHELL_V, v));
  const bronze = MAT.metal('bronze');
  const k = kit();
  const r = Math.min(w, d) / 2 - 0.02;
  // swivel base
  k.add(cyl(0.26, 0.28, 0.025, 48), bronze, 0, 0.0125, 0);
  k.add(lathe([[0, 0], [0.05, 0], [0.04, 0.06], [0.045, 0.12], [0, 0.12]], 32), bronze, 0, 0.025, 0);
  k.add(cyl(r - 0.02, r - 0.04, 0.12, 48), fab, 0, 0.205, 0);
  // seat cushion
  k.add(lathe([[0, 0], [r - 0.08, 0], [r - 0.06, 0.03], [r - 0.055, 0.09], [r - 0.08, 0.13], [0, 0.14]], 48), fab, 0, 0.265, 0.02);
  // shell of vertical channels wrapping round the back (higher at the back)
  const N = 13, amax = 2.05, Hb = Math.min(h, 0.84);
  for (let i = 0; i < N; i++) {
    const a = -amax + ((i + 0.5) * 2 * amax) / N; // 0 = back (-z)
    const t = Math.abs(a) / amax;
    const ch = lerp(Hb - 0.27, 0.32, Math.pow(t, 1.6));
    const x = Math.sin(a) * (r - 0.06), z = -Math.cos(a) * (r - 0.06);
    k.add(softBox(((2 * amax) / N) * r + 0.02, ch, 0.13, 0.055, { bulge: 0.012, seed: 100 + i }), fab, x, 0.27 + ch / 2, z, 0, -a);
  }
  k.add(tor(r - 0.02, 0.006, 8, 64), bronze, 0, 0.148, 0, HP);
  const g = k.build();
  return done(g, { w, d, h }, { anchors: { seat: { x: 0, y: 0.4, z: 0.06, yaw: 0 } } });
}

function armDamaged(ctx, slot) {
  const { d } = sz(slot, 0.85, 0.9, 1.1);
  const g = ruin(armWingback(slot, 'claret'), (k) => {
    tear(k, 0.05, 0.47, 0.1, 0.2, 0.09, 13);
    cobweb(k, -0.3, 0.95, -d / 2 + 0.2, 0.3, 0, 0.5, 0);
    debris(k, MAT.wood('walnut'), 0.25, d / 2 + 0.1, 0.4, 5, 11);
  });
  return tilt(g, -0.05, 0.06, 0.3, 0.3);
}

// ================================================================== COFFEE TABLE
function coffeeClassic(slot) {
  const { w, d, h } = sz(slot, 1.3, 0.7, 0.44);
  const wood = MAT.wood('walnut', { finish: 'gloss' });
  const k = kit();
  const top = Math.min(h, 0.46);
  for (const [, , x, z] of legCorners(w, d, 0.06)) k.add(turnedLeg(top - 0.08, 0.03, 'taper'), wood, x, 0, z);
  k.add(rbox(w, 0.035, d, 0.012), wood, 0, top - 0.0175, 0);
  k.add(slab(w - 0.12, d - 0.12, 0.012, 0.01), MAT.marble('calacatta'), 0, top + 0.004, 0);
  k.add(piping(w - 0.004, d - 0.004, 0.015, top - 0.006, 0.009), wood);
  // carved apron with a scalloped centre
  for (const s of [-1, 1]) {
    k.add(rbox(w - 0.14, 0.07, 0.02, 0.006), wood, 0, top - 0.07, s * (d / 2 - 0.04));
    k.add(tube([[-0.12, top - 0.1, s * (d / 2 - 0.03)], [0, top - 0.135, s * (d / 2 - 0.025)], [0.12, top - 0.1, s * (d / 2 - 0.03)]], 0.012, { rs: 8 }), wood);
    k.add(rbox(0.02, 0.07, d - 0.14, 0.006), wood, s * (w / 2 - 0.04), top - 0.07, 0);
  }
  // lower shelf with books & a brass tray
  k.add(rbox(w - 0.1, 0.022, d - 0.1, 0.006), wood, 0, 0.1, 0);
  books(k, -w * 0.22, 0.111, 0, 3, 5);
  k.add(rbox(0.36, 0.012, 0.22, 0.01), MAT.metal('brass'), w * 0.2, top + 0.016, 0.02);
  candle(k, w * 0.15, top + 0.022, 0.02, 0.12);
  candle(k, w * 0.25, top + 0.022, 0.03, 0.08);
  books(k, -w * 0.22, top + 0.01, -0.04, 2, 8, 0.3);
  return done(k.build(), { w, d, h });
}
function coffeeModern(slot) {
  const { w, d, h } = sz(slot, 1.3, 0.7, 0.4);
  const nero = MAT.marble('nero');
  const k = kit();
  const top = Math.min(h, 0.4), t = 0.05;
  k.add(rbox(w, t, d, 0.006), nero, 0, top - t / 2, 0);
  for (const s of [-1, 1]) k.add(rbox(t, top - t + 0.001, d, 0.006), nero, s * (w / 2 - t / 2), (top - t) / 2, 0);
  // recessed brass shelf
  k.add(rbox(w - 2 * t - 0.01, 0.012, d - 0.12, 0.004), MAT.metal('brass'), 0, 0.12, 0);
  books(k, w * 0.12, 0.126, 0, 2, 12);
  books(k, -w * 0.2, top, 0.05, 2, 14, 0.1);
  bowl(k, w * 0.2, top, -0.04, 0.13, MAT.ceramic(0xe9e3d8));
  for (let i = 0; i < 3; i++) k.add(sph(0.035, 16, 12), MAT.marble('travertine'), w * 0.2 + (i - 1) * 0.04, top + 0.06, -0.04 + (i % 2) * 0.03);
  return done(k.build(), { w, d, h });
}
function coffeeOval(slot) {
  const { w, d, h } = sz(slot, 1.3, 0.7, 0.42);
  const brass = MAT.metal('brass');
  const k = kit();
  const top = Math.min(h, 0.42);
  k.add(ovalSlab(w - 0.02, d - 0.02, 0.018, 0.003), MAT.glass({ tint: 0x4a4038, opacity: 0.55 }), 0, top - 0.009, 0);
  const ring = (rw, rd, y) => {
    const pts = [];
    for (let i = 0; i < 64; i++) { const a = (i / 64) * TAU; pts.push(V3(Math.cos(a) * rw / 2, y, Math.sin(a) * rd / 2)); }
    return tube(pts, 0.011, { closed: true, rs: 8, seg: 128 });
  };
  k.add(ring(w - 0.01, d - 0.01, top - 0.02), brass);
  k.add(ovalSlab(w - 0.16, d - 0.12, 0.035, 0.006), MAT.marble('emperador'), 0, 0.12, 0);
  k.add(ring(w - 0.15, d - 0.11, 0.12), brass);
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2;
    const cx = Math.cos(a) * (w / 2 - 0.12), cz = Math.sin(a) * (d / 2 - 0.08);
    const ox = Math.cos(a) * 0.05, oz = Math.sin(a) * 0.03;
    k.add(tube([[cx - ox, 0.0, cz - oz], [cx - ox * 0.2, 0.12, cz - oz * 0.2], [cx + ox * 0.6, top - 0.03, cz + oz * 0.6]], 0.012, { rs: 10 }), brass);
  }
  bowl(k, -w * 0.15, top, 0, 0.16, MAT.metal('bronze'));
  candle(k, w * 0.2, top, -0.05, 0.16, 0.04);
  candle(k, w * 0.27, top, 0.06, 0.1, 0.03);
  return done(k.build(), { w, d, h });
}
function coffeeDamaged(ctx, slot) {
  const { w, d } = sz(slot, 1.3, 0.7, 0.44);
  return ruin(coffeeClassic(slot), (k) => {
    stain(k, 0.1, 0.46, 0.02, 0.5, 21);
    cobweb(k, -w / 2 + 0.06, 0.4, d / 2 - 0.06, 0.25, 0, 0, 0);
    debris(k, MAT.marble('calacatta'), w * 0.3, d / 2 + 0.2, 0.5, 9, 22, 0.04);
  });
}

// ================================================================== SIDE TABLE
function sideTripod(slot) {
  const { w, d, h } = sz(slot, 0.5, 0.5, 0.56);
  const wood = MAT.wood('walnut', { finish: 'gloss' });
  const k = kit();
  const r = Math.min(w, d) / 2 - 0.01, top = Math.min(h, 0.6);
  k.add(cyl(r, r, 0.022, 48), wood, 0, top - 0.011, 0);
  k.add(tor(r, 0.01, 8, 64), wood, 0, top - 0.012, 0, HP);
  k.add(cyl(r - 0.05, r - 0.05, 0.004, 48), MAT.leather(0x3a2a20), 0, top + 0.001, 0);
  k.add(lathe([[0, 0], [0.04, 0], [0.045, 0.03], [0.03, 0.07], [0.04, 0.16], [0.022, 0.28], [0.03, 0.34], [0.022, 0.38], [0, 0.38]], 24), wood, 0, top - 0.4, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + HP;
    const c = Math.cos(a), s = Math.sin(a), L = r - 0.02;
    k.add(tube([[c * 0.03, top - 0.36, s * 0.03], [c * L * 0.45, top - 0.43, s * L * 0.45], [c * L * 0.9, 0.08, s * L * 0.9], [c * L, 0.015, s * L]], 0.016, { rs: 8 }), wood);
    k.add(sph(0.018, 12, 8), MAT.metal('brass'), c * L, 0.016, s * L);
  }
  books(k, 0.02, top + 0.005, 0.04, 1, 31, 0.6, 0.8);
  return done(k.build(), { w, d, h }, { footprint: [w * 0.8, d * 0.8] });
}
function sideDrum(slot) {
  const { w, d, h } = sz(slot, 0.5, 0.5, 0.52);
  const trav = MAT.marble('travertine');
  const k = kit();
  const r = Math.min(w, d) / 2, top = Math.min(h, 0.55);
  k.add(cyl(r * 0.88, r * 0.9, top - 0.06, 48), trav, 0, (top - 0.06) / 2, 0);
  k.add(cyl(r * 0.84, r * 0.84, 0.02, 48), MAT.metal('blackSteel'), 0, top - 0.06, 0);
  k.add(cyl(r - 0.005, r - 0.005, 0.045, 48), trav, 0, top - 0.0225, 0);
  for (let i = 0; i < 3; i++) k.add(tor(r * 0.9, 0.003, 6, 64), MAT.dirty(trav, 0.15), 0, 0.12 + i * 0.1, 0, HP);
  bowl(k, 0, top, 0, 0.1, MAT.ceramic(0x2f3a38));
  return done(k.build(), { w, d, h }, { footprint: [w * 0.85, d * 0.85] });
}
function sideHourglass(slot) {
  const { w, d, h } = sz(slot, 0.5, 0.5, 0.55);
  const k = kit();
  const r = Math.min(w, d) / 2 - 0.01, top = Math.min(h, 0.57);
  const H = top - 0.03;
  const P = [];
  for (let i = 0; i <= 20; i++) { const t = i / 20; P.push([0.06 + 0.13 * Math.pow(Math.abs(t - 0.5) * 2, 1.6), t * H]); }
  P.unshift([0, 0]); P.push([0, H]);
  k.add(lathe(P, 48), MAT.metal('bronze'));
  k.add(cyl(r, r, 0.03, 56), MAT.marble('onyx'), 0, top - 0.015, 0);
  k.add(tor(r, 0.006, 8, 64), MAT.metal('bronze'), 0, top - 0.015, 0, HP);
  k.add(lathe([[0, 0], [0.05, 0], [0.055, 0.06], [0.03, 0.14], [0.012, 0.17], [0.02, 0.19], [0, 0.19]], 32), MAT.glass({ tint: 0x9db5a8, opacity: 0.5 }), 0.08, top, -0.05);
  return done(k.build(), { w, d, h }, { footprint: [w * 0.8, d * 0.8] });
}
function sideDamaged(ctx, slot) {
  const g = ruin(sideTripod(slot), (k) => { stain(k, 0, 0.58, 0, 0.3, 41); debris(k, MAT.wood('walnut'), 0.2, 0.2, 0.3, 5, 42); });
  return tilt(g, 0.07, -0.05, 0.15, 0.1);
}

// ================================================================== MEDIA WALL (TV)
// parts.screen: the TV screen mesh (watchTv draws on it). Front +Z, back to the wall.
function screenMesh(k, sw, sh, x, y, z) {
  return k.mesh(new THREE.PlaneGeometry(sw, sh), MAT.screen(), x, y, z);
}
function tvSize(w) { const sw = clamp(w * 0.5, 1.1, 1.9); return [sw, (sw * 9) / 16]; }

function mediaClassic(slot) {
  const { w, d, h } = sz(slot, 3.6, 0.5, 2.6);
  const wood = MAT.wood('walnut', { finish: 'gloss' });
  const gold = MAT.metal('gold');
  const k = kit();
  const cw = Math.min(w - 0.1, 2.6), cd = Math.min(d, 0.5), ch = 0.74;
  const zb = -d / 2;
  // bun feet, plinth, carcass, crown
  for (const [, , x, z] of legCorners(cw, cd, 0.08)) k.add(turnedLeg(0.08, 0.03, 'bun'), wood, x, 0, zb + cd / 2 + z);
  k.add(rbox(cw, 0.06, cd, 0.008), wood, 0, 0.11, zb + cd / 2);
  k.add(rbox(cw - 0.04, ch - 0.18, cd - 0.03, 0.006), wood, 0, 0.14 + (ch - 0.18) / 2, zb + cd / 2 - 0.01);
  k.add(rbox(cw + 0.04, 0.035, cd + 0.03, 0.01), wood, 0, ch - 0.02, zb + cd / 2);
  k.add(slab(cw - 0.02, cd - 0.02, 0.02, 0.01), MAT.marble('emperador'), 0, ch + 0.008, zb + cd / 2);
  // four panelled doors with knobs and a carved centre medallion
  const zf = zb + cd - 0.025, dh = ch - 0.24, dw = (cw - 0.1) / 4;
  for (let i = 0; i < 4; i++) {
    const x = -cw / 2 + 0.05 + dw * (i + 0.5);
    raisedPanel(k, wood, dw - 0.012, dh, x, 0.15 + dh / 2, zf);
    brassKnob(k, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), 0.15 + dh / 2, zf + 0.022);
  }
  k.add(tor(0.06, 0.012, 8, 32), gold, 0, ch - 0.08, zf + 0.012);
  k.add(tube([[-0.3, ch - 0.07, zf + 0.012], [-0.12, ch - 0.11, zf + 0.016], [0.12, ch - 0.11, zf + 0.016], [0.3, ch - 0.07, zf + 0.012]], 0.008, { rs: 6 }), gold);
  // framed TV on the wall above, like a gilded painting
  const [sw, sh] = tvSize(w);
  const ty = Math.min(h - sh / 2 - 0.2, ch + 0.32 + sh / 2);
  k.add(rbox(sw + 0.02, sh + 0.02, 0.035, 0.004), MAT.plastic(0x0d0d0f, { gloss: 0.6 }), 0, ty, zb + 0.02);
  const fw = 0.07;
  for (const s of [-1, 1]) {
    k.add(rbox(sw + fw * 2, fw, 0.05, 0.01), gold, 0, ty + s * (sh / 2 + fw / 2), zb + 0.03);
    k.add(rbox(fw, sh + fw * 2, 0.05, 0.01), gold, s * (sw / 2 + fw / 2), ty, zb + 0.03);
  }
  const bead = piping(sw + fw * 1.2, sh + fw * 1.2, 0.01, 0, 0.007); bead.rotateX(HP);
  k.add(bead, gold, 0, ty, zb + 0.058);
  const screen = screenMesh(k, sw, sh, 0, ty, zb + 0.039);
  // ginger jars on the cabinet
  for (const s of [-1, 1]) {
    k.add(lathe([[0, 0], [0.07, 0], [0.11, 0.08], [0.115, 0.15], [0.08, 0.24], [0.05, 0.26], [0, 0.26]], 36), MAT.porcelain(0xeef1f5), s * (cw / 2 - 0.3), ch + 0.018, zb + cd / 2);
    k.add(lathe([[0, 0], [0.055, 0], [0.05, 0.03], [0.02, 0.06], [0, 0.07]], 24), MAT.ceramic(0x1f3f7a), s * (cw / 2 - 0.3), ch + 0.278, zb + cd / 2);
  }
  books(k, cw / 2 - 0.65, ch + 0.018, zb + cd / 2, 3, 61);
  return done(k.build(), { w, d, h }, { footprint: [cw, cd], parts: { screen } });
}

function mediaModern(slot) {
  const { w, d, h } = sz(slot, 3.6, 0.5, 2.6);
  const oak = MAT.wood('oak', { finish: 'matte' });
  const walnut = MAT.wood('walnut', { finish: 'satin' });
  const k = kit();
  const zb = -d / 2;
  const H = Math.min(h, 2.7);
  // fluted oak slat wall on a black backer
  k.add(box(w, H, 0.012), MAT.paint(0x18181a, { gloss: 0.1 }), 0, H / 2, zb + 0.006);
  const n = Math.floor(w / 0.055);
  const slat = rbox(0.036, H - 0.02, 0.026, 0.008, 2);
  for (let i = 0; i < n; i++) k.add(slat, oak, -w / 2 + 0.0275 + i * (w / n), H / 2, zb + 0.025);
  // floating walnut console with handle-less drawers
  const cw = Math.min(w * 0.82, 3.0), cd = Math.min(d - 0.04, 0.42), cy = 0.28, ch = 0.34;
  const zc = zb + 0.04 + cd / 2;
  k.add(rbox(cw, ch, cd, 0.01), walnut, 0, cy + ch / 2, zc);
  for (let i = 1; i < 3; i++) k.add(box(0.006, ch - 0.04, 0.004), MAT.paint(0x1a1410), -cw / 2 + (cw * i) / 3, cy + ch / 2, zc + cd / 2 + 0.001);
  k.add(box(cw - 0.04, 0.005, 0.004), MAT.paint(0x1a1410), 0, cy + ch - 0.06, zc + cd / 2 + 0.001);
  const led = ledMat();
  k.add(box(cw - 0.1, 0.008, 0.012), led, 0, cy - 0.006, zc + cd / 2 - 0.05);
  // wall-mounted TV + soundbar
  const [sw, sh] = tvSize(w);
  const ty = cy + ch + 0.42 + sh / 2;
  k.add(rbox(sw + 0.012, sh + 0.012, 0.028, 0.003), MAT.metal('gunmetal'), 0, ty, zb + 0.06);
  const screen = screenMesh(k, sw, sh, 0, ty, zb + 0.0745);
  k.add(rbox(Math.min(1.1, sw * 0.65), 0.07, 0.1, 0.03), MAT.fabric(0x26262a, { weave: 'wool' }), 0, cy + ch + 0.035, zc - 0.05);
  // decor
  bowl(k, cw / 2 - 0.35, cy + ch, zc, 0.12, MAT.ceramic(0xe8e1d4));
  books(k, -cw / 2 + 0.4, cy + ch, zc, 2, 63);
  k.add(lathe([[0, 0], [0.06, 0], [0.08, 0.1], [0.05, 0.26], [0.035, 0.3], [0, 0.3]], 32), MAT.ceramic(0x2d2a27), -cw / 2 + 0.75, cy + ch, zc - 0.04);
  return done(k.build(), { w, d, h }, {
    footprint: [w, d], parts: { screen },
    fixtures: [fixture(0, cy - 0.06, zc + cd / 2, [led], 0.8, 2.5)],
  });
}

function mediaPremium(slot) {
  const { w, d, h } = sz(slot, 3.6, 0.5, 2.6);
  const bronze = MAT.metal('bronze');
  const k = kit();
  const zb = -d / 2, H = Math.min(h, 2.8);
  // book-matched Calacatta wall with a bronze-lined TV recess
  const pw = w - 0.5;
  k.add(rbox(pw, H, 0.05, 0.004), MAT.marble('calacatta'), 0, H / 2, zb + 0.025);
  k.add(box(0.004, H - 0.01, 0.052), MAT.dirty(MAT.marble('calacatta'), 0.1), 0, H / 2, zb + 0.025);
  const [sw, sh] = tvSize(w);
  const ty = 0.62 + 0.38 + sh / 2;
  const rw = sw + 0.16, rh = sh + 0.16;
  k.add(box(rw, rh, 0.012), MAT.paint(0x101012, { gloss: 0.2 }), 0, ty, zb + 0.056);
  for (const s of [-1, 1]) {
    k.add(box(rw + 0.03, 0.015, 0.03), bronze, 0, ty + s * (rh / 2 + 0.0075), zb + 0.065);
    k.add(box(0.015, rh + 0.045, 0.03), bronze, s * (rw / 2 + 0.0075), ty, zb + 0.065);
  }
  k.add(rbox(sw + 0.01, sh + 0.01, 0.025, 0.003), MAT.metal('gunmetal'), 0, ty, zb + 0.075);
  const screen = screenMesh(k, sw, sh, 0, ty, zb + 0.0885);
  // LED cove washing the marble from the top
  const cove = ledMat();
  k.add(box(pw - 0.1, 0.02, 0.012), cove, 0, H - 0.03, zb + 0.065);
  k.add(rbox(pw + 0.04, 0.05, 0.12, 0.004), bronze, 0, H - 0.01, zb + 0.07);
  // floating fluted credenza in smoked oak
  const cw = Math.min(pw - 0.1, 3.0), cd = Math.min(d - 0.06, 0.44), cy = 0.18, ch = 0.44;
  const zc = zb + 0.05 + cd / 2;
  const so = MAT.wood('smokedOak', { finish: 'satin' });
  k.add(rbox(cw, ch, cd, 0.01), so, 0, cy + ch / 2, zc);
  const flute = cyl(0.012, 0.012, ch - 0.06, 10, true);
  for (let x = -cw / 2 + 0.03; x < cw / 2 - 0.02; x += 0.028) k.add(flute, so, x, cy + ch / 2, zc + cd / 2 - 0.004);
  k.add(rbox(cw + 0.01, 0.022, cd + 0.01, 0.004), MAT.marble('nero'), 0, cy + ch + 0.011, zc);
  const under = ledMat();
  k.add(box(cw - 0.12, 0.008, 0.012), under, 0, cy - 0.005, zc + cd / 2 - 0.06);
  // slim column speakers flanking the wall
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.12);
    k.add(rbox(0.18, 0.05, 0.22, 0.01), bronze, x, 0.025, zb + 0.16);
    k.add(rbox(0.16, 1.25, 0.2, 0.03), MAT.wood('smokedOak'), x, 0.05 + 0.625, zb + 0.16);
    k.add(rbox(0.13, 1.18, 0.01, 0.02), MAT.fabric(0x1c1c1e, { weave: 'wool' }), x, 0.05 + 0.625, zb + 0.262);
  }
  k.add(lathe([[0, 0], [0.09, 0], [0.12, 0.06], [0.1, 0.12], [0, 0.12]], 40), bronze, cw / 2 - 0.4, cy + ch + 0.022, zc);
  k.add(cyl(0.05, 0.06, 0.32, 32), MAT.marble('onyx'), -cw / 2 + 0.4, cy + ch + 0.022 + 0.16, zc);
  return done(k.build(), { w, d, h }, {
    footprint: [w, d], parts: { screen },
    fixtures: [fixture(0, H - 0.2, zb + 0.3, [cove], 1.4, 4), fixture(0, cy - 0.05, zc + cd / 2, [under], 0.6, 2.2)],
  });
}

function mediaDamaged(ctx, slot) {
  const { w, d } = sz(slot, 3.6, 0.5, 2.6);
  const wood = MAT.wood('walnut');
  const k = kit();
  const cw = Math.min(w - 0.1, 2.2), cd = Math.min(d, 0.5), ch = 0.66, zb = -d / 2, zc = zb + cd / 2;
  for (const [, , x, z] of legCorners(cw, cd, 0.06)) k.add(taperLeg(0.14, 0.025, 0.018), wood, x, 0, zc + z);
  k.add(rbox(cw, ch - 0.14, cd, 0.01), wood, 0, 0.14 + (ch - 0.14) / 2, zc);
  for (let i = 0; i < 2; i++) raisedPanel(k, wood, cw / 2 - 0.06, ch - 0.26, (i - 0.5) * (cw / 2), 0.14 + (ch - 0.14) / 2, zc + cd / 2 - 0.022);
  // boxy old CRT television with rabbit-ear antenna
  const tw = 0.78, th = 0.62, td = 0.52, ty = ch + th / 2;
  k.add(rbox(tw, th, td, 0.04), MAT.plastic(0x5a524a, { gloss: 0.2 }), -0.15, ty, zc - 0.02);
  k.add(rbox(tw * 0.62, th * 0.66, td * 0.5, 0.06), MAT.plastic(0x4a443e), -0.15, ty, zc - td / 2 - 0.05);
  k.add(box(tw * 0.68, th * 0.7, 0.01), MAT.dirty(MAT.glass({ tint: 0x56605c, opacity: 0.9 }), 0.8), -0.2, ty + 0.02, zc + td / 2 - 0.01);
  for (let i = 0; i < 3; i++) k.add(cyl(0.016, 0.016, 0.02, 14), MAT.plastic(0x2a2622), tw / 2 - 0.23, ty + 0.12 - i * 0.08, zc + td / 2 - 0.02, HP);
  for (const s of [-1, 1]) k.add(tube([[-0.15, ch + th, zc - 0.05], [-0.15 + s * 0.22, ch + th + 0.45, zc - 0.12]], 0.004, { rs: 5 }), MAT.metal('chrome'));
  k.add(sph(0.03, 12, 8), MAT.metal('chrome'), -0.15, ch + th + 0.01, zc - 0.05);
  stain(k, 0.4, ch + 0.003, zc, 0.4, 71);
  cobweb(k, -0.15 - tw / 2, ch + th, zc + td / 2, 0.35, 0, 0, 0);
  cobweb(k, cw / 2, ch, zc + cd / 2, 0.3, 0, -HP, 0);
  debris(k, wood, 0.3, zc + cd / 2 + 0.25, 0.6, 6, 72);
  const g = k.build();
  age(g, 0.55);
  return done(g, { w, d }, { footprint: [cw, cd] });
}

// ================================================================== CONSOLE TABLE
function consoleClassic(slot) {
  const { w, d, h } = sz(slot, 1.4, 0.42, 0.82);
  const gold = MAT.metal('gold');
  const k = kit();
  const top = Math.min(h, 0.84);
  for (const [sx, sz2, x, z] of legCorners(w, d, 0.07)) cabriole(k, gold, x, z, top - 0.1, sx, sz2, 0.024);
  // carved apron with garland
  k.add(rbox(w - 0.08, 0.1, d - 0.08, 0.008), gold, 0, top - 0.1, 0);
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push(V3(-w / 2 + 0.1 + t * (w - 0.2), top - 0.15 - Math.abs(Math.sin(t * PI * 3)) * 0.035, d / 2 - 0.035)); }
  k.add(tube(pts, 0.009, { rs: 6 }), gold);
  for (const t of [0, 1 / 3, 2 / 3, 1]) k.add(sph(0.018, 12, 8), gold, -w / 2 + 0.1 + t * (w - 0.2), top - 0.15, d / 2 - 0.033);
  // X stretcher with urn finial
  const sy = 0.16;
  k.add(tube([[-w / 2 + 0.09, sy, -d / 2 + 0.09], [0, sy + 0.03, 0], [w / 2 - 0.09, sy, d / 2 - 0.09]], 0.012, { rs: 8 }), gold);
  k.add(tube([[-w / 2 + 0.09, sy, d / 2 - 0.09], [0, sy + 0.03, 0], [w / 2 - 0.09, sy, -d / 2 + 0.09]], 0.012, { rs: 8 }), gold);
  k.add(lathe([[0, 0], [0.04, 0], [0.05, 0.05], [0.03, 0.09], [0.04, 0.1], [0.01, 0.13], [0, 0.14]], 24), gold, 0, sy + 0.03, 0);
  // ogee-edged marble top
  const marble = MAT.marble('emperador');
  k.add(rbox(w, 0.03, d, 0.012), marble, 0, top - 0.035, 0);
  k.add(rbox(w - 0.03, 0.02, d - 0.03, 0.009), marble, 0, top - 0.01, 0);
  books(k, -w * 0.3, top, 0, 3, 81);
  bowl(k, w * 0.28, top, 0, 0.11, MAT.porcelain(0xeef1f5));
  return done(k.build(), { w, d, h });
}
function consoleWaterfall(slot) {
  const { w, d, h } = sz(slot, 1.4, 0.42, 0.8);
  const wal = MAT.wood('walnut', { finish: 'satin' });
  const k = kit();
  const top = Math.min(h, 0.82), t = 0.045;
  k.add(rbox(w, t, d, 0.006), wal, 0, top - t / 2, 0);
  for (const s of [-1, 1]) k.add(rbox(t, top - t + 0.002, d, 0.006), wal, s * (w / 2 - t / 2), (top - t) / 2, 0);
  k.add(rbox(w - 2 * t, 0.028, d - 0.06, 0.004), wal, 0, 0.2, -0.01);
  k.add(box(w - 0.12, 0.002, 0.012), MAT.metal('brass'), 0, top + 0.0005, 0);
  for (const s of [-1, 1]) k.add(box(0.012, 0.002, d - 0.08), MAT.metal('brass'), s * (w / 2 - 0.06), top + 0.0005, 0);
  books(k, 0.1, 0.214, 0, 3, 82, 0.05);
  k.add(lathe([[0, 0], [0.05, 0], [0.09, 0.12], [0.07, 0.28], [0.03, 0.36], [0.035, 0.4], [0, 0.4]], 36), MAT.ceramic(0x2f2b28), -w * 0.3, top, 0);
  bowl(k, w * 0.25, top, 0, 0.12, MAT.metal('brass'));
  return done(k.build(), { w, d, h });
}
function flutedColumn(r, h, flutes = 16, seg = 64) {
  const g = new THREE.CylinderGeometry(r, r, h, seg, 1, false);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), rr = Math.hypot(x, z);
    if (rr < r * 0.5) continue;
    const a = Math.atan2(z, x);
    const f = 1 - 0.08 * Math.pow(Math.abs(Math.cos((a * flutes) / 2)), 0.6);
    p.setX(i, x * f); p.setZ(i, z * f);
  }
  g.computeVertexNormals();
  return g;
}
function consoleFluted(slot) {
  const { w, d, h } = sz(slot, 1.4, 0.42, 0.8);
  const trav = MAT.marble('travertine');
  const k = kit();
  const top = Math.min(h, 0.82), t = 0.05;
  const r = Math.min(d / 2 - 0.04, 0.15);
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - r - 0.08);
    k.add(flutedColumn(r, top - t - 0.03, 18), trav, x, 0.015 + (top - t - 0.03) / 2, 0);
    k.add(cyl(r + 0.02, r + 0.02, 0.015, 48), MAT.metal('bronze'), x, 0.0075, 0);
    k.add(cyl(r + 0.01, r + 0.01, 0.015, 48), MAT.metal('bronze'), x, top - t - 0.0075, 0);
  }
  k.add(rbox(w, t, d, 0.01), trav, 0, top - t / 2, 0);
  k.add(rbox(w - 4 * r - 0.2, 0.012, d - 0.1, 0.004), MAT.metal('bronze'), 0, 0.25, 0);
  k.add(lathe([[0, 0], [0.07, 0], [0.1, 0.05], [0.09, 0.12], [0.05, 0.2], [0.05, 0.22], [0, 0.22]], 40), MAT.glass({ tint: 0x6b5b4a, opacity: 0.6 }), w * 0.25, top, 0);
  bouquet(k, w * 0.25, top + 0.2, 0, 0.45, 'branch', 83);
  books(k, -w * 0.25, top, 0, 2, 84, -0.1);
  return done(k.build(), { w, d, h });
}
function consoleDamaged(ctx, slot) {
  const { w, d } = sz(slot, 1.4, 0.42, 0.82);
  const g = ruin(consoleClassic(slot), (k) => {
    stain(k, 0, 0.845, 0, 0.45, 91);
    cobweb(k, -w / 2 + 0.04, 0.72, d / 2 - 0.04, 0.3, 0, 0, 0);
    debris(k, MAT.metal('gold'), w * 0.2, d / 2 + 0.15, 0.4, 6, 92, 0.03);
  });
  return tilt(g, 0, 0.035, w / 2 - 0.1, 0);
}

// ================================================================== CENTRE (FOYER) TABLE
function centerClassic(slot) {
  const { w, d, h } = sz(slot, 1.4, 1.4, 0.78);
  const wal = MAT.wood('walnut', { finish: 'gloss' });
  const k = kit();
  const r = Math.min(w, d) / 2 - 0.01, top = Math.min(h, 0.8);
  k.add(cyl(r, r, 0.035, 72), wal, 0, top - 0.0175, 0);
  k.add(tor(r, 0.014, 10, 96), wal, 0, top - 0.02, 0, HP);
  // marquetry: ash ring, brass stringing and a sunburst centre
  k.add(cyl(r * 0.82, r * 0.82, 0.002, 72), MAT.wood('ash', { finish: 'gloss' }), 0, top + 0.001, 0);
  k.add(cyl(r * 0.74, r * 0.74, 0.003, 72), wal, 0, top + 0.0015, 0);
  k.add(tor(r * 0.78, 0.003, 4, 96), MAT.metal('brass'), 0, top + 0.002, 0, HP);
  for (let i = 0; i < 16; i++) k.add(box(0.012, 0.004, r * 0.6), i % 2 ? MAT.wood('ash') : MAT.wood('cherry'), 0, top + 0.002, 0, 0, (i / 16) * PI);
  // apron + turned pedestal + scroll feet with brass castors
  k.add(cyl(r * 0.85, r * 0.85, 0.08, 64, true), wal, 0, top - 0.075, 0);
  k.add(lathe([[0, 0], [0.14, 0], [0.15, 0.05], [0.1, 0.1], [0.09, 0.2], [0.12, 0.3], [0.08, 0.42], [0.07, 0.55], [0.1, 0.6], [0.12, top - 0.1], [0, top - 0.1]], 40), wal, 0, 0.0, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + PI / 4, c = Math.cos(a), s = Math.sin(a), L = Math.min(r * 0.8, 0.5);
    k.add(tube([[c * 0.1, 0.16, s * 0.1], [c * L * 0.5, 0.1, s * L * 0.5], [c * L * 0.92, 0.07, s * L * 0.92], [c * L, 0.05, s * L], [c * L * 0.96, 0.08, s * L * 0.96]], 0.028, { rs: 10 }), wal);
    k.add(sph(0.025, 12, 8), MAT.metal('brass'), c * L, 0.025, s * L);
  }
  return done(k.build(), { w, d, h }, { footprint: [r * 1.4, r * 1.4] });
}
function centerCone(slot) {
  const { w, d, h } = sz(slot, 1.4, 1.4, 0.76);
  const k = kit();
  const r = Math.min(w, d) / 2 - 0.01, top = Math.min(h, 0.78);
  k.add(cyl(r, r, 0.04, 80), MAT.marble('nero'), 0, top - 0.02, 0);
  k.add(lathe([[0, 0], [r * 0.55, 0], [r * 0.55, 0.02], [r * 0.18, top - 0.05], [0, top - 0.05]], 64), MAT.wood('smokedOak', { finish: 'satin' }));
  k.add(tor(r * 0.555, 0.01, 8, 80), MAT.metal('bronze'), 0, 0.01, 0, HP);
  return done(k.build(), { w, d, h }, { footprint: [r * 1.3, r * 1.3] });
}
function centerArcs(slot) {
  const { w, d, h } = sz(slot, 1.4, 1.4, 0.78);
  const bronze = MAT.metal('bronze');
  const k = kit();
  const r = Math.min(w, d) / 2 - 0.01, top = Math.min(h, 0.8);
  k.add(cyl(r, r, 0.045, 80), MAT.marble('onyx'), 0, top - 0.0225, 0);
  k.add(cyl(r + 0.008, r + 0.008, 0.02, 80, true), bronze, 0, top - 0.035, 0);
  k.add(tor(r * 0.25, 0.02, 10, 48), bronze, 0, top * 0.45, 0, HP);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU, c = Math.cos(a), s = Math.sin(a), L = r * 0.72;
    k.add(tube([[c * r * 0.35, top - 0.05, s * r * 0.35], [c * r * 0.2, top * 0.45, s * r * 0.2], [c * L * 0.8, 0.12, s * L * 0.8], [c * L, 0.01, s * L]], 0.028, { rs: 12 }), bronze);
    k.add(cyl(0.04, 0.045, 0.012, 24), bronze, c * L, 0.006, s * L);
  }
  return done(k.build(), { w, d, h }, { footprint: [r * 1.4, r * 1.4] });
}
function centerDamaged(ctx, slot) {
  const { w, d, h } = sz(slot, 1.4, 1.4, 0.78);
  const r = Math.min(w, d) / 2 - 0.01, top = Math.min(h, 0.8);
  return ruin(centerClassic(slot), (k) => {
    const s = r * 2;
    k.add(drape(s * 0.92, s * 0.92, (x, z) => (Math.hypot(x, z) < r ? top : top - (Math.hypot(x, z) - r) * 1.5), { seed: 6, amp: 0.05 }), sheetMat());
    debris(k, MAT.wood('walnut'), r * 0.8, r * 0.6, 0.6, 7, 101);
  });
}

// ================================================================== HALL BENCH
const BENCH_V = [{ id: 'gold', name: 'Old gold velvet', swatch: '#b08b3e' }, { id: 'forest', name: 'Forest velvet', swatch: '#2f4a3a' }, { id: 'dove', name: 'Dove grey velvet', swatch: '#9a9793' }];
function benchClassic(slot, v) {
  const { w, d, h } = sz(slot, 1.3, 0.45, 0.5);
  const fab = velvet(colOf(BENCH_V, v));
  const wal = MAT.wood('walnut', { finish: 'gloss' });
  const k = kit();
  const seatY = Math.min(h, 0.5) - 0.08;
  const n = w > 1.1 ? 3 : 2;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) k.add(turnedLeg(seatY - 0.06, 0.026, 'taper'), wal, -w / 2 + 0.12 + ((w - 0.24) * i) / (n - 1), 0, s * (d / 2 - 0.06));
  k.add(rbox(w - 0.12, 0.07, d - 0.04, 0.01), wal, 0, seatY - 0.035, 0);
  k.add(softBox(w - 0.16, 0.1, d - 0.06, 0.035, { bulge: 0.01, seed: 111 }), fab, 0, seatY + 0.05, 0);
  buttonsXZ(k, fab, -w / 2 + 0.18, w / 2 - 0.18, -d / 2 + 0.1, d / 2 - 0.1, seatY + 0.1, Math.max(4, Math.round(w / 0.15)), 3, 0.009);
  // scrolled ends
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.05);
    const pts = [];
    for (let i = 0; i <= 18; i++) { const t = i / 18, a = t * PI * 1.6; pts.push(V3(x + s * (0.04 - Math.cos(a) * 0.04 * (1 - t * 0.5)), seatY + 0.02 + t * 0.16 + Math.sin(a) * 0.03, 0)); }
    for (const z of [-d / 2 + 0.03, d / 2 - 0.03]) k.add(tube(pts.map((p) => V3(p.x, p.y, z)), 0.018, { rs: 8 }), wal);
    k.add(softBox(0.1, 0.16, d - 0.08, 0.04, { seed: 112 + s }), fab, x - s * 0.01, seatY + 0.13, 0, 0, 0, s * -0.25);
  }
  return done(k.build(), { w, d, h }, { anchors: seatAnchors(2, w * 0.55, seatY + 0.09, 0.02) });
}
function benchSlab(slot) {
  const { w, d, h } = sz(slot, 1.3, 0.45, 0.46);
  const oak = MAT.wood('whiteOak', { finish: 'matte' });
  const k = kit();
  const top = Math.min(h, 0.46) - 0.06, t = 0.06;
  k.add(rbox(w, t, d, 0.012), oak, 0, top - t / 2, 0);
  for (const s of [-1, 1]) {
    k.add(rbox(0.06, top - t, d - 0.06, 0.01), oak, s * (w / 2 - 0.14), (top - t) / 2, 0);
    k.add(rbox(0.06, 0.04, d - 0.1, 0.008), MAT.metal('blackSteel'), s * (w / 2 - 0.14), 0.02, 0);
  }
  k.add(rbox(w - 0.3, 0.03, 0.05, 0.008), oak, 0, 0.12, 0);
  const lea = MAT.leather(0x8a5232);
  k.add(softBox(w * 0.62, 0.055, d - 0.06, 0.02, { sag: 0.005, seed: 120 }), lea, -w * 0.12, top + 0.0275, 0);
  for (const x of [-w * 0.32, w * 0.08]) k.add(box(0.04, 0.004, d + 0.004), MAT.leather(0x3a2416), x, top + 0.056, 0);
  stitches(k, MAT.leather(0x2a1c14), [-w * 0.43 + 0.02, top + 0.056, d / 2 - 0.05], [w * 0.19 - 0.02, top + 0.056, d / 2 - 0.05]);
  books(k, w * 0.35, top, 0, 2, 121, 0.2, 0.85);
  return done(k.build(), { w, d, h }, { anchors: seatAnchors(2, w * 0.55, top + 0.04, 0.02) });
}
function benchBoucle(slot) {
  const { w, d, h } = sz(slot, 1.3, 0.45, 0.5);
  const fab = boucle(0xe9e2d4);
  const bronze = MAT.metal('bronze');
  const k = kit();
  const seatY = Math.min(h, 0.48) - 0.12;
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.16);
    const pts = [[x, 0.0, -d / 2 + 0.05], [x, seatY - 0.06, -d / 2 + 0.07], [x, seatY - 0.02, 0], [x, seatY - 0.06, d / 2 - 0.07], [x, 0.0, d / 2 - 0.05]];
    k.add(tube(pts, 0.016, { rs: 10 }), bronze);
  }
  k.add(rbox(w - 0.08, 0.03, d - 0.08, 0.01), bronze, 0, seatY - 0.0, 0);
  k.add(softBox(w, 0.13, d, 0.06, { bulge: 0.015, sag: 0.008, seed: 130 }), fab, 0, seatY + 0.08, 0);
  const bol = cyl(0.09, 0.09, d - 0.04, 32);
  k.add(bol, velvet(0x8f6a45), w / 2 - 0.12, seatY + 0.22, 0, HP);
  for (const z of [-1, 1]) k.add(cyl(0.05, 0.05, 0.01, 24), MAT.metal('bronze'), w / 2 - 0.12, seatY + 0.22, z * (d / 2 - 0.02), HP);
  return done(k.build(), { w, d, h }, { anchors: seatAnchors(2, w * 0.5, seatY + 0.14, 0.02) });
}
function benchDamaged(ctx, slot) {
  const { w, d } = sz(slot, 1.3, 0.45, 0.5);
  const g = ruin(benchClassic(slot, 'gold'), (k) => {
    tear(k, w * 0.1, 0.52, 0, 0.2, 0.08, 141);
    cobweb(k, -w / 2, 0.45, d / 2, 0.28, 0, 0, 0);
  });
  return tilt(g, 0, 0.04, w / 2 - 0.1, 0);
}

// ================================================================== SIDEBOARD
function doorPivot(g, k, x, y, z, w2, hinge) {
  // hinge 'L' = door extends towards +x from the pivot, opens with negative rotation
  const pv = new THREE.Group();
  pv.position.set(x, y, z);
  pv.userData.openAngle = hinge === 'L' ? -1.6 : 1.6;
  g.add(pv);
  const dg = k.build();
  dg.position.x = hinge === 'L' ? w2 / 2 : -w2 / 2;
  pv.add(dg);
  return pv;
}
function sideboardClassic(slot, dmg = false) {
  const { w, d, h } = sz(slot, 1.8, 0.48, 0.86);
  const mah = MAT.wood('cherry', { finish: 'gloss' }), band = MAT.wood('ash', { finish: 'gloss' });
  const k = kit();
  const top = Math.min(h, 0.88), legH = 0.16;
  for (const [, , x, z] of legCorners(w, d, 0.04)) {
    k.add(taperLeg(legH, 0.028, 0.018, 4), mah, x, 0.03, z, 0, PI / 4);
    k.add(rbox(0.05, 0.035, 0.05, 0.004), mah, x, 0.0175, z); // spade foot
  }
  const zc = 0, bh = top - legH - 0.03;
  k.add(rbox(w - 0.02, bh, d - 0.03, 0.006), mah, 0, legH + bh / 2, zc - 0.01);
  k.add(rbox(w + 0.03, 0.035, d + 0.02, 0.012), mah, 0, top - 0.0175, 0);
  k.add(box(w - 0.06, 0.006, 0.004), band, 0, top - 0.018, d / 2 + 0.008);
  k.add(rbox(w - 0.03, 0.02, 0.02, 0.006), mah, 0, legH + 0.01, d / 2 - 0.02);
  // drawer row + three doors
  const zf = d / 2 - 0.035, dw = (w - 0.08) / 3, drH = 0.14, dy = top - 0.05 - drH / 2;
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + 0.04 + dw * (i + 0.5);
    k.add(rbox(dw - 0.012, drH, 0.02, 0.004), mah, x, dy, zf + 0.01);
    k.add(box(dw - 0.06, 0.004, 0.003), band, x, dy - drH / 2 + 0.02, zf + 0.021);
    bail(k, x, dy, zf + 0.02);
  }
  const doorH = dy - drH / 2 - 0.02 - (legH + 0.03);
  const doorY = legH + 0.03 + doorH / 2;
  const g = new THREE.Group();
  const doors = [];
  for (let i = 0; i < 3; i++) {
    const hinge = i === 2 ? 'R' : 'L';
    const x0 = -w / 2 + 0.04 + dw * i;
    const dk = kit();
    raisedPanel(dk, mah, dw - 0.012, doorH, 0, 0, 0);
    dk.add(box(dw - 0.1, 0.004, 0.003), band, 0, doorH / 2 - 0.035, 0.037);
    brassKnob(dk, (hinge === 'L' ? 1 : -1) * (dw / 2 - 0.05), 0, 0.022);
    const pv = doorPivot(g, dk, hinge === 'L' ? x0 + 0.006 : x0 + dw - 0.006, doorY, zf, dw - 0.012, hinge);
    if (dmg && i === 0) pv.rotation.set(0.05, -0.55, 0.06); else doors.push(pv);
  }
  candle(k, -w * 0.35, top, -0.05, 0.22, 0.03);
  candle(k, -w * 0.3, top, -0.08, 0.18, 0.03);
  k.add(lathe([[0, 0], [0.08, 0], [0.12, 0.05], [0.14, 0.09], [0.15, 0.1], [0, 0.1]], 48), MAT.metal('brass'), w * 0.25, top, 0);
  const body = k.build();
  g.add(body);
  return done(g, { w, d, h }, { parts: doors.length ? { door: doors[0], doors } : null });
}
function sideboardCane(slot) {
  const { w, d, h } = sz(slot, 1.8, 0.48, 0.8);
  const wal = MAT.wood('walnut', { finish: 'satin' });
  const cane = cachedMat('living-cane', () => {
    const m = MAT.fabric(0xc9a771, { weave: 'linen' }).clone();
    m.roughness = 0.7;
    return m;
  });
  const k = kit();
  const top = Math.min(h, 0.8), legH = 0.2;
  for (const [sx, sz2, x, z] of legCorners(w, d, 0.07)) k.add(splayLeg(legH, 0.018, 0.01, -sx * 0.06, -sz2 * 0.06), MAT.metal('blackSteel'), x, legH, z);
  const bh = top - legH;
  k.add(rbox(w, 0.03, d, 0.008), wal, 0, top - 0.015, 0);
  k.add(rbox(w, 0.03, d, 0.008), wal, 0, legH + 0.015, 0);
  for (const s of [-1, 1]) k.add(rbox(0.03, bh, d, 0.006), wal, s * (w / 2 - 0.015), legH + bh / 2, 0);
  k.add(box(w - 0.06, bh - 0.06, 0.01), wal, 0, legH + bh / 2, -d / 2 + 0.01);
  const g = new THREE.Group();
  const doors = [];
  const n = 4, dw = (w - 0.06) / n, doorH = bh - 0.065, zf = d / 2 - 0.012;
  for (let i = 0; i < n; i++) {
    const hinge = i < n / 2 ? 'L' : 'R';
    const dk = kit();
    for (const s of [-1, 1]) {
      dk.add(box(dw - 0.006, 0.03, 0.02), wal, 0, s * (doorH / 2 - 0.015), 0);
      dk.add(box(0.03, doorH, 0.02), wal, s * (dw / 2 - 0.018), 0, 0);
    }
    dk.add(box(dw - 0.06, doorH - 0.06, 0.006), cane, 0, 0, -0.002);
    dk.add(rbox(0.012, 0.12, 0.018, 0.005), MAT.metal('brass'), (hinge === 'L' ? 1 : -1) * (dw / 2 - 0.035), 0, 0.016);
    const x0 = -w / 2 + 0.03 + dw * i;
    doors.push(doorPivot(g, dk, hinge === 'L' ? x0 + 0.003 : x0 + dw - 0.003, legH + 0.03 + doorH / 2 + 0.002, zf, dw - 0.006, hinge));
  }
  k.add(lathe([[0, 0], [0.06, 0], [0.1, 0.15], [0.06, 0.34], [0.04, 0.38], [0, 0.38]], 36), MAT.ceramic(0xd7cfc0), -w * 0.3, top, 0);
  books(k, w * 0.25, top, 0, 3, 151);
  g.add(k.build());
  return done(g, { w, d, h }, { parts: { door: doors[0], doors } });
}
function sideboardBar(slot) {
  const { w, d, h } = sz(slot, 1.8, 0.48, 0.86);
  const lac = MAT.paint(0x17302c, { gloss: 1 });
  const brass = MAT.metal('brass');
  const k = kit();
  const top = Math.min(h, 0.9), plH = 0.08;
  k.add(rbox(w - 0.1, plH, d - 0.08, 0.006), brass, 0, plH / 2, 0);
  const bh = top - plH - 0.03;
  k.add(rbox(w, bh, d - 0.02, 0.012), lac, 0, plH + bh / 2, -0.01);
  k.add(rbox(w + 0.02, 0.03, d, 0.008), MAT.marble('verde'), 0, top - 0.015, 0);
  // interior: mirrored back, glass shelf, bottles & glasses behind the glass doors
  const iw = w - 0.08, zi = -d / 2 + 0.06;
  k.add(box(iw, bh - 0.06, 0.006), MAT.metal('chrome'), 0, plH + bh / 2, zi);
  k.add(box(iw, 0.01, d - 0.12), MAT.glass({ tint: 0xdfe8e4, opacity: 0.3 }), 0, plH + bh * 0.52, 0);
  const R = rand(161);
  for (let i = 0; i < 7; i++) {
    const x = -iw / 2 + 0.12 + i * ((iw - 0.24) / 6);
    const bhh = 0.22 + R() * 0.08, c = [0x5a2e14, 0x2f4a2a, 0xc9a35a, 0x6b1f1f, 0xdcdcd6][Math.floor(R() * 5)];
    k.add(lathe([[0, 0], [0.035, 0], [0.037, bhh * 0.65], [0.014, bhh * 0.8], [0.011, bhh], [0, bhh]], 20), MAT.glass({ tint: c, opacity: 0.8 }), x, plH + 0.03, 0.0);
    k.add(cyl(0.012, 0.012, 0.02, 12), brass, x, plH + 0.03 + bhh + 0.01, 0.0);
    k.add(lathe([[0, 0], [0.03, 0], [0.032, 0.09], [0.029, 0.09], [0.026, 0.006], [0, 0.006]], 20), MAT.glass({ opacity: 0.25 }), x + 0.05, plH + bh * 0.52 + 0.005, 0.02);
  }
  const led = ledMat();
  k.add(box(iw - 0.04, 0.008, 0.012), led, 0, top - 0.05, d / 2 - 0.1);
  // brass inlay lines on the lacquer
  for (const y of [plH + 0.03, top - 0.035]) k.add(box(w - 0.02, 0.006, 0.004), brass, 0, y, d / 2 - 0.018);
  const g = new THREE.Group();
  const doors = [];
  const n = 2, dw = (w - 0.04) / n, doorH = bh - 0.07, zf = d / 2 - 0.016;
  for (let i = 0; i < n; i++) {
    const hinge = i === 0 ? 'L' : 'R';
    const dk = kit();
    for (const s of [-1, 1]) {
      dk.add(box(dw - 0.006, 0.05, 0.022), lac, 0, s * (doorH / 2 - 0.025), 0);
      dk.add(box(0.05, doorH, 0.022), lac, s * (dw / 2 - 0.028), 0, 0);
    }
    dk.add(box(dw - 0.1, doorH - 0.1, 0.006), MAT.glass({ tint: 0xc9d6cf, opacity: 0.28 }), 0, 0, 0);
    for (let j = 0; j < 4; j++) dk.add(box(0.005, doorH - 0.1, 0.008), brass, -dw / 2 + 0.05 + (j + 1) * ((dw - 0.1) / 5), 0, 0.004);
    dk.add(cyl(0.008, 0.008, 0.3, 14), brass, (hinge === 'L' ? 1 : -1) * (dw / 2 - 0.05), 0, 0.03);
    const x0 = -w / 2 + 0.02 + dw * i;
    doors.push(doorPivot(g, dk, hinge === 'L' ? x0 + 0.003 : x0 + dw - 0.003, plH + 0.035 + doorH / 2 + 0.002, zf, dw - 0.006, hinge));
  }
  k.add(rbox(0.4, 0.012, 0.25, 0.01), brass, w * 0.22, top, 0);
  k.add(lathe([[0, 0], [0.06, 0], [0.075, 0.12], [0.03, 0.2], [0.02, 0.26], [0, 0.26]], 32), MAT.glass({ tint: 0xc98a3a, opacity: 0.6 }), w * 0.18, top + 0.012, 0);
  for (const dx of [0.07, 0.13]) k.add(lathe([[0, 0], [0.035, 0], [0.04, 0.09], [0.037, 0.09], [0.032, 0.006], [0, 0.006]], 24), MAT.glass({ opacity: 0.25 }), w * 0.22 + dx, top + 0.012, 0.05);
  g.add(k.build());
  return done(g, { w, d, h }, {
    parts: { door: doors[0], doors },
    fixtures: [fixture(0, top - 0.12, 0, [led], 0.6, 2)],
  });
}
function sideboardDamaged(ctx, slot) {
  const { w, d, h } = sz(slot, 1.8, 0.48, 0.86);
  const g = sideboardClassic(slot, true);
  g.userData.parts = undefined;
  return ruin(g, (k) => {
    stain(k, w * 0.1, Math.min(h, 0.88) + 0.003, 0, 0.5, 171);
    cobweb(k, w / 2, 0.4, d / 2, 0.3, 0, -HP, 0);
    debris(k, MAT.wood('cherry'), -w * 0.3, d / 2 + 0.2, 0.5, 7, 172);
  });
}

// ================================================================== catalog
const O = (id, name, style, theme, material, color, colorHex, description, build, variants) =>
  ({ id, name, style, theme, material, color, colorHex, description, build, ...(variants ? { variants } : {}) });

export default {
  sofa: {
    label: 'Sofa',
    damaged: sofaDamaged,
    options: [
      O('sofa-classic', 'Classic Chesterfield', 'Classic', 'classic', 'Tufted velvet, walnut bun feet', 'Emerald', '#2f5d4f',
        'A deep-buttoned Chesterfield with rolled arms, nailhead trim and turned walnut feet.', (ctx, slot, v) => sofaChesterfield(slot, v), CH_V),
      O('sofa-modern', 'Low Modular Sofa', 'Modern', 'modern', 'Belgian linen, smoked oak plinth', 'Stone', '#c4baa9',
        'A low, deep track-arm sofa with loose back cushions floating on a recessed oak plinth.', (ctx, slot, v) => sofaModern(slot, v), MOD_V),
      O('sofa-premium', 'Curved Channel Sofa', 'Luxury', 'contemporary', 'Boucle, walnut, bronze', 'Ivory', '#ece6da',
        'A sweeping crescent sofa in channel-tufted boucle on a walnut and bronze plinth.', (ctx, slot, v) => sofaCurved(slot, v), CRV_V),
    ],
  },
  armchair: {
    label: 'Armchair',
    damaged: armDamaged,
    options: [
      O('armchair-classic', 'Queen Anne Wingback', 'Classic', 'classic', 'Velvet, walnut cabriole legs', 'Sage', '#7d8b72',
        'A buttoned wingback with rolled arms, brass nailheads and carved cabriole legs.', (ctx, slot, v) => armWingback(slot, v), WING_V),
      O('armchair-modern', 'Chrome Sling Lounger', 'Modern', 'modern', 'Saddle leather, bent chrome tube', 'Cognac', '#8a5232',
        'Plump stitched leather cushions on a single continuous bent-chrome frame.', (ctx, slot, v) => armSling(slot, v), SLING_V),
      O('armchair-premium', 'Channel Shell Swivel', 'Luxury', 'contemporary', 'Velvet, bronze swivel base', 'Rust', '#a4532f',
        'A wraparound channel-tufted velvet shell turning on a sculpted bronze base.', (ctx, slot, v) => armShell(slot, v), SHELL_V),
    ],
  },
  coffeeTable: {
    label: 'Coffee table',
    damaged: coffeeDamaged,
    options: [
      O('coffee-classic', 'Walnut & Marble Coffee Table', 'Classic', 'classic', 'Carved walnut, Calacatta inset', 'Walnut', '#6b4a32',
        'A carved walnut table with a Calacatta marble inset and a lower book shelf.', (ctx, slot) => coffeeClassic(slot)),
      O('coffee-modern', 'Nero Waterfall Table', 'Modern', 'modern', 'Nero Marquina marble, brass shelf', 'Black marble', '#1b1b1d',
        'A monolithic black marble waterfall slab with a floating brass shelf.', (ctx, slot) => coffeeModern(slot)),
      O('coffee-premium', 'Oval Bronze Two-Tier', 'Luxury', 'contemporary', 'Smoked glass, brass, Emperador marble', 'Smoke & brass', '#6b5a4a',
        'Two oval tiers of smoked glass and Emperador marble on sculpted brass legs.', (ctx, slot) => coffeeOval(slot)),
    ],
  },
  sideTable: {
    label: 'Side table',
    damaged: sideDamaged,
    options: [
      O('side-classic', 'Georgian Tripod Table', 'Classic', 'classic', 'Turned walnut, leather top', 'Walnut', '#6b4a32',
        'A turned walnut wine table on three splayed legs with brass feet.', (ctx, slot) => sideTripod(slot)),
      O('side-modern', 'Travertine Drum', 'Modern', 'modern', 'Honed travertine, black reveal', 'Travertine', '#d8c9ad',
        'A solid travertine drum with a shadow reveal under the top.', (ctx, slot) => sideDrum(slot)),
      O('side-premium', 'Hourglass Bronze Table', 'Luxury', 'contemporary', 'Cast bronze, honey onyx', 'Bronze & onyx', '#9c6b3e',
        'A cast bronze hourglass pedestal crowned with a honey onyx disc.', (ctx, slot) => sideHourglass(slot)),
    ],
  },
  mediaWall: {
    label: 'TV & media wall',
    damaged: mediaDamaged,
    options: [
      O('media-classic', 'Gilt-Framed TV Cabinet', 'Classic', 'classic', 'Walnut cabinet, gilded frame, Emperador top', 'Walnut & gold', '#6b4a32',
        'A panelled walnut cabinet under a television framed like a gilded painting.', (ctx, slot) => mediaClassic(slot)),
      O('media-modern', 'Fluted Oak Media Wall', 'Modern', 'modern', 'Oak slats, walnut console, LED', 'Natural oak', '#b48a5a',
        'A fluted oak slat wall with a floating walnut console, soundbar and hidden LED glow.', (ctx, slot) => mediaModern(slot)),
      O('media-premium', 'Book-Matched Marble Cinema Wall', 'Luxury', 'contemporary', 'Calacatta marble, bronze, smoked oak', 'Calacatta', '#eeedea',
        'Book-matched Calacatta with a bronze-lined screen recess, LED cove and column speakers.', (ctx, slot) => mediaPremium(slot)),
    ],
  },
  consoleTable: {
    label: 'Console table',
    damaged: consoleDamaged,
    options: [
      O('console-classic', 'Gilded Louis Console', 'Classic', 'classic', 'Gilded wood, Emperador marble', 'Gold', '#e6c06a',
        'A gilded console with cabriole legs, a garland apron and an ogee marble top.', (ctx, slot) => consoleClassic(slot)),
      O('console-modern', 'Walnut Waterfall Console', 'Modern', 'modern', 'Solid walnut, brass inlay', 'Walnut', '#6b4a32',
        'A waterfall-edge walnut console with a lower shelf and fine brass inlay.', (ctx, slot) => consoleWaterfall(slot)),
      O('console-premium', 'Fluted Travertine Console', 'Luxury', 'contemporary', 'Travertine, bronze', 'Travertine', '#d8c9ad',
        'A travertine slab on two fluted columns with bronze collars and a floating shelf.', (ctx, slot) => consoleFluted(slot)),
    ],
  },
  centerTable: {
    label: 'Centre table',
    damaged: centerDamaged,
    options: [
      O('center-classic', 'Marquetry Pedestal Table', 'Classic', 'classic', 'Walnut, ash & cherry marquetry, brass', 'Walnut', '#6b4a32',
        'A round walnut pedestal table with a sunburst marquetry top and scrolled feet.', (ctx, slot) => centerClassic(slot)),
      O('center-modern', 'Nero Cone Table', 'Modern', 'modern', 'Nero marble, smoked oak', 'Black & smoke', '#1b1b1d',
        'A black marble disc on a sculpted smoked-oak cone with a bronze ring.', (ctx, slot) => centerCone(slot)),
      O('center-premium', 'Onyx Arc Table', 'Luxury', 'contemporary', 'Honey onyx, cast bronze', 'Onyx & bronze', '#e8d9b0',
        'A honey onyx top floating on three arcing cast-bronze legs.', (ctx, slot) => centerArcs(slot)),
    ],
  },
  hallBench: {
    label: 'Hall bench',
    damaged: benchDamaged,
    options: [
      O('hallbench-classic', 'Scroll-End Window Seat', 'Classic', 'classic', 'Buttoned velvet, turned walnut', 'Old gold', '#b08b3e',
        'A buttoned velvet window seat with carved scroll ends on turned legs.', (ctx, slot, v) => benchClassic(slot, v), BENCH_V),
      O('hallbench-modern', 'Oak Slab Bench', 'Modern', 'modern', 'White oak, saddle leather, steel', 'White oak', '#d2bb97',
        'A thick white-oak slab bench with a strapped saddle-leather pad.', (ctx, slot) => benchSlab(slot)),
      O('hallbench-premium', 'Boucle Bench & Bolster', 'Luxury', 'contemporary', 'Boucle, velvet, bronze', 'Ivory', '#e9e2d4',
        'A plump boucle bench with a velvet bolster on arched bronze legs.', (ctx, slot) => benchBoucle(slot)),
    ],
  },
  sideboard: {
    label: 'Sideboard',
    damaged: sideboardDamaged,
    options: [
      O('sideboard-classic', 'Regency Sideboard', 'Classic', 'classic', 'Mahogany, satinwood banding, brass', 'Mahogany', '#7a3b2a',
        'A Regency sideboard with crossbanded drawers, panelled doors and brass bail pulls.', (ctx, slot) => sideboardClassic(slot)),
      O('sideboard-modern', 'Cane-Front Credenza', 'Modern', 'modern', 'Walnut, woven cane, black steel', 'Walnut & cane', '#c9a771',
        'A walnut credenza with woven cane doors on slim splayed steel legs.', (ctx, slot) => sideboardCane(slot)),
      O('sideboard-premium', 'Lacquered Bar Cabinet', 'Luxury', 'contemporary', 'Green lacquer, Verde marble, brass', 'Racing green', '#17302c',
        'A high-gloss lacquer bar with mirrored interior, glass doors and a Verde marble top.', (ctx, slot) => sideboardBar(slot)),
    ],
  },
};
