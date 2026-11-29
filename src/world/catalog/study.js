// FURN-C: study / library catalog (desk with computer, desk chair, bookcase,
// reading chair, reading side table, library globe, study credenza).
// Every builder returns a THREE.Group, origin on the floor at the item centre,
// front facing +Z, fitted to slot.size (docs/ARCHITECTURE.md §8). Geometry
// helpers come from the shared kit in ./bedroom.js.
//
// Desk convention: +Z is the user's side. anchors.seat is where the character
// sits (on the desk chair slot placed in front), yaw PI = facing the desk.
// parts.screen is the monitor / laptop display Mesh (PlaneGeometry with 0..1
// UVs) that the computer activity can re-skin with its CanvasTexture; the desk
// lamp is a light fixture (lampToggle on a "desk" slot shows a dimmer).
import {
  Kit, soft, drape, rbox, box, cyl, sphere, torus, lathe, tube, extrude, roundRect,
  dims, finish, pickVariant, hex, dustTop, dustFront, debris, panelDoor, barPull, knob,
  bookRows, paperMat, taperTube, pillow, bookStack, drawer,
  PI, TAU, THREE, MAT, rand,
} from './bedroom.js';
import { metreUV } from '../../render/matlib.js';

// ------------------------------------------------------------------ materials & small helpers
const WOOD = (sp, f = 'satin') => MAT.wood(sp, { finish: f });
const leather = (c) => MAT.leather(c);
const boucle = (c) => MAT.fabric(c, { weave: 'boucle' });
const wool = (c) => MAT.fabric(c, { weave: 'wool' });
const velvet = (c) => MAT.fabric(c, { weave: 'velvet' });
const glow = (c = 0xffd6a3, i = 2.2) => MAT.emissive(c, i);
const crystal = () => MAT.glass({ tint: 0xeee8dc, opacity: 0.35 });
const whisky = () => MAT.glass({ tint: 0xb06a22, opacity: 0.75 });
const fixture = (x, y, z, mats, intensity = 2.2, distance = 4, color = 0xffd6a3) =>
  ({ position: new THREE.Vector3(x, y, z), color, intensity, distance, mats, kind: 'point' });
const TOP = 0.76; // writing height of every desk

// Bends a geometry around the Y axis (concave towards +Z) with radius R.
function bend(g, R) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + (p.getX(i) ** 2) / (2 * R));
  g.computeVertexNormals();
  return g;
}
// Display surface: plane facing +Z with 0..1 UVs (for canvas screens).
function screenMesh(k, w, h, x, y, z, parent, bendR = 0) {
  const g = new THREE.PlaneGeometry(w, h, bendR ? 32 : 1, 1);
  if (bendR) bend(g, bendR);
  const mat = MAT.screen();
  mat.emissive.set(0x10202e);
  mat.emissiveIntensity = 0.4; // standby glow
  const m = k.mesh(g, mat, x, y, z, 0, 0, 0, parent);
  m.castShadow = false;
  m.name = 'screen';
  return m;
}
// Rounded-rectangle loop in the XY plane (for tube frames).
function loopXY(w, h, r, n = 5) {
  const pts = [];
  const cs = [[w / 2 - r, h / 2 - r, 0], [-(w / 2 - r), h / 2 - r, PI / 2], [-(w / 2 - r), -(h / 2 - r), PI], [w / 2 - r, -(h / 2 - r), PI * 1.5]];
  for (const [cx, cy, a0] of cs) for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * (PI / 2);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0]);
  }
  return pts;
}
// Brass bail pull (backplate + swing handle), front facing +Z.
function bail(k, mat, x, y, z) {
  k.add(rbox(0.1, 0.032, 0.005, 0.002), mat, x, y + 0.008, z + 0.0025);
  k.add(tube([[-0.04, 0.01, 0.005], [-0.034, -0.014, 0.016], [0.034, -0.014, 0.016], [0.04, 0.01, 0.005]], 0.0035, 24, 6), mat, x, y, z);
}
// Crystal decanter with whisky + tumbler (on a surface at y).
function decanter(k, x, y, z, s = 1) {
  k.add(lathe([[0, 0], [0.05 * s, 0], [0.055 * s, 0.01 * s], [0.055 * s, 0.11 * s], [0.03 * s, 0.14 * s], [0.016 * s, 0.15 * s], [0.016 * s, 0.17 * s], [0.02 * s, 0.175 * s], [0, 0.175 * s]], 28), crystal(), x, y, z);
  k.add(lathe([[0, 0], [0.048 * s, 0], [0.051 * s, 0.006 * s], [0.051 * s, 0.07 * s], [0, 0.07 * s]], 24), whisky(), x, y + 0.004, z);
  k.add(sphere(0.022 * s, 14, 10), crystal(), x, y + 0.19 * s, z);
}
function tumbler(k, x, y, z, s = 1, full = true) {
  k.add(lathe([[0, 0], [0.034 * s, 0], [0.036 * s, 0.085 * s], [0.032 * s, 0.085 * s], [0.03 * s, 0.012 * s], [0, 0.012 * s]], 24), crystal(), x, y, z);
  if (full) k.add(cyl(0.029 * s, 0.029 * s, 0.03 * s, 20), whisky(), x, y + 0.028 * s, z);
}
function cupSaucer(k, x, y, z) {
  const por = MAT.porcelain(0xf6f3ee);
  k.add(lathe([[0, 0], [0.07, 0], [0.075, 0.008], [0.06, 0.01], [0, 0.01]], 28), por, x, y, z);
  k.add(lathe([[0, 0], [0.026, 0], [0.04, 0.02], [0.045, 0.06], [0.042, 0.062], [0.038, 0.022], [0, 0.016]], 28), por, x, y + 0.01, z);
  k.add(cyl(0.038, 0.038, 0.004, 20), MAT.paint(0x3a2216, { gloss: 0.6 }), x, y + 0.058, z);
  k.add(torus(0.016, 0.004, 6, 16), por, x + 0.05, y + 0.045, z, 0, 0, 0);
}
function smallVase(k, mat, x, y, z, s = 1) {
  k.add(lathe([[0, 0], [0.04 * s, 0], [0.065 * s, 0.05 * s], [0.06 * s, 0.11 * s], [0.03 * s, 0.16 * s], [0.035 * s, 0.18 * s], [0, 0.18 * s]], 28), mat, x, y, z);
}
// Five-star swivel base with casters and gas lift; returns nothing.
function starBase(k, mat, r, caster, lift, liftTop) {
  k.add(cyl(0.04, 0.045, 0.07, 20), mat, 0, 0.115, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + PI / 2;
    const cx = Math.cos(a), cz = Math.sin(a);
    k.add(rbox(r, 0.034, 0.05, 0.012), mat, cx * r / 2, 0.095, cz * r / 2, 0, -a, -0.06);
    k.add(cyl(0.01, 0.01, 0.03, 8), mat, cx * (r - 0.015), 0.065, cz * (r - 0.015));
    k.add(cyl(0.027, 0.027, 0.022, 16), caster, cx * (r - 0.03), 0.027, cz * (r - 0.03), 0, -a, PI / 2);
  }
  k.add(cyl(0.022, 0.022, liftTop - 0.15, 16), lift, 0, 0.15 + (liftTop - 0.15) / 2, 0);
}

// =====================================================================
// DESK
// =====================================================================
const DESK_CLASSIC_V = [
  { id: 'green', name: 'Library green leather', swatch: '#2f4a3a' },
  { id: 'oxblood', name: 'Oxblood leather', swatch: '#5a2420' },
  { id: 'navy', name: 'Navy leather', swatch: '#25314a' },
];
const DESK_MODERN_V = [
  { id: 'walnut', name: 'Walnut', swatch: '#6b4a32' },
  { id: 'oak', name: 'Natural oak', swatch: '#c49b68' },
  { id: 'smokedOak', name: 'Smoked oak', swatch: '#5e4a3a' },
];
const DESK_PREMIUM_V = [
  { id: 'calacatta', name: 'Calacatta gold', swatch: '#f3efe6' },
  { id: 'nero', name: 'Nero Marquina', swatch: '#1d1d1f' },
  { id: 'verde', name: 'Verde Alpi', swatch: '#2f4a3c' },
];
const deskAnchors = (d) => ({
  seat: { x: 0, y: 0.48, z: d / 2 + 0.45, yaw: PI },
  use: { x: 0, y: 0, z: d / 2 + 0.6, yaw: PI },
});

// Partners desk: walnut pedestals, tooled leather top, banker's lamp, laptop.
function deskClassic(ctx, slot, vid) {
  const { w, d } = dims(slot, 2.0, 0.9, 1.3);
  const v = pickVariant(DESK_CLASSIC_V, vid);
  const k = new Kit();
  const wood = WOOD('walnut', 'gloss'), inner = WOOD('walnut', 'matte'), brass = MAT.metal('brass'), gold = MAT.metal('gold');
  const lea = leather(hex(v.swatch));
  const T = TOP;
  // top + tooled leather writing surface with gilt border
  k.add(rbox(w, 0.045, d, 0.012), wood, 0, T - 0.0225, 0);
  k.add(box(w - 0.18, 0.004, d - 0.18), lea, 0, T + 0.001, 0);
  for (const s of [-1, 1]) {
    k.add(box(w - 0.21, 0.0015, 0.004), gold, 0, T + 0.0035, s * (d / 2 - 0.105));
    k.add(box(0.004, 0.0015, d - 0.21), gold, s * (w / 2 - 0.105), T + 0.0035, 0);
  }
  k.add(rbox(w - 0.03, 0.04, d - 0.03, 0.008), wood, 0, T - 0.065, 0); // frieze under the top
  // pedestals with panelled sides on plinths
  const pw = 0.52, py0 = 0.1, ph = T - 0.085 - py0, pd = d - 0.06;
  const fz = pd / 2;
  const drawers = [];
  for (const s of [-1, 1]) {
    const px = s * (w / 2 - pw / 2 - 0.02);
    k.add(rbox(pw, ph, pd, 0.008), inner, px, py0 + ph / 2, 0);
    k.add(rbox(pw + 0.03, 0.08, pd + 0.03, 0.01), wood, px, 0.04, 0);
    k.add(rbox(pw + 0.04, 0.022, pd + 0.04, 0.006), wood, px, 0.09, 0);
    panelDoor(k, pd - 0.08, ph - 0.08, 0.012, wood, px + s * (pw / 2 + 0.004), py0 + ph / 2, 0, s * PI / 2, 0.05);
    // three drawers: the top one slides (parts), the others are fixed fronts
    const avail = ph - 0.04;
    const hs = [avail * 0.27, avail * 0.33, avail * 0.4];
    let y = py0 + ph - 0.015;
    hs.forEach((dh, i) => {
      const cy = y - dh / 2;
      if (i === 0) {
        drawers.push(drawer(k, pw - 0.05, dh - 0.012, pd - 0.06, wood, WOOD('oak'), px, cy, fz + 0.02, (dk) => {
          panelDoor(dk, pw - 0.09, dh - 0.05, 0.004, wood, 0, 0, 0.002, 0, 0.025);
          bail(dk, brass, 0, 0, 0.006);
        }));
      } else {
        panelDoor(k, pw - 0.05, dh - 0.012, 0.02, wood, px, cy, fz + 0.01, 0, 0.035);
        bail(k, brass, px, cy, fz + 0.022);
      }
      y -= dh + 0.006;
    });
  }
  // kneehole: centre drawer front and recessed modesty panel
  const kw = w - 2 * pw - 0.12;
  panelDoor(k, kw, 0.08, 0.02, wood, 0, T - 0.12, d / 2 - 0.04, 0, 0.02);
  bail(k, brass, 0, T - 0.12, d / 2 - 0.028);
  k.add(box(kw + 0.06, ph * 0.72, 0.02), inner, 0, py0 + ph * 0.62, -pd / 2 + 0.03);
  // banker's lamp: brass base, green glass half-cylinder shade
  const lx = -w / 2 + 0.32, lz = -d / 2 + 0.22;
  k.add(lathe([[0, 0], [0.08, 0], [0.08, 0.012], [0.064, 0.022], [0.02, 0.032], [0, 0.032]], 32), brass, lx, T, lz);
  k.add(cyl(0.008, 0.008, 0.3, 12), brass, lx, T + 0.17, lz);
  k.add(tube([[-0.1, 0.0, 0], [-0.1, 0.03, 0], [0, 0.045, 0], [0.1, 0.03, 0], [0.1, 0.0, 0]], 0.005, 24, 6), brass, lx, T + 0.31, lz);
  const shadeG = new THREE.CylinderGeometry(0.068, 0.068, 0.36, 28, 1, false, 0, PI);
  shadeG.rotateZ(PI / 2);
  k.add(shadeG, MAT.glass({ tint: 0x1f7a4a, opacity: 0.88 }), lx, T + 0.33, lz);
  k.add(cyl(0.005, 0.005, 0.37, 8), brass, lx, T + 0.4, lz, 0, 0, PI / 2);
  const bulb = glow(0xffd39a, 2.4);
  k.add(cyl(0.014, 0.014, 0.24, 12), bulb, lx, T + 0.325, lz, 0, 0, PI / 2);
  k.add(cyl(0.003, 0.003, 0.08, 6), brass, lx + 0.06, T + 0.27, lz + 0.03); // pull chain
  k.add(sphere(0.007, 8, 6), brass, lx + 0.06, T + 0.23, lz + 0.03);
  // laptop with an open lid (screen = parts.screen)
  const al = MAT.metal('aluminium'), keysM = MAT.plastic(0x1b1c1e, { gloss: 0.2 });
  const tx = 0.08, tz = 0.06;
  k.add(rbox(0.32, 0.014, 0.22, 0.004), al, tx, T + 0.009, tz);
  k.add(box(0.28, 0.001, 0.1), keysM, tx, T + 0.0165, tz - 0.035);
  k.add(box(0.1, 0.001, 0.065), MAT.plastic(0xb9bcc0, { gloss: 0.6 }), tx, T + 0.0165, tz + 0.06);
  const lid = k.pivot(tx, T + 0.016, tz - 0.108);
  lid.rotation.x = -0.28;
  k.mesh(rbox(0.32, 0.21, 0.007, 0.003), al, 0, 0.105, -0.0035, 0, 0, 0, lid);
  const screen = screenMesh(k, 0.29, 0.18, 0, 0.108, 0.0006, lid);
  // writing set: inkwell, pen, notebook, books
  k.add(lathe([[0, 0], [0.035, 0], [0.035, 0.04], [0.015, 0.05], [0.015, 0.06], [0, 0.06]], 20), crystal(), -0.28, T, -d / 2 + 0.17);
  k.add(cyl(0.005, 0.004, 0.15, 10), MAT.paint(0x111111, { gloss: 0.8 }), -0.2, T + 0.006, 0.1, PI / 2, 0.5, 0);
  k.add(rbox(0.21, 0.012, 0.15, 0.003), leather(0x4a2a1c), -0.35, T + 0.006, 0.12, 0, 0.15, 0);
  bookStack(k, w / 2 - 0.32, T, -d / 2 + 0.22, 3, 17, 0.2);
  const g = k.build();
  return finish(g, slot, { w: 2.0, d: 0.9, h: 1.3 }, {
    footprint: [w, d], anchors: deskAnchors(d),
    parts: { screen, lid, drawer: drawers[1], drawers },
    fixtures: [fixture(lx, T + 0.3, lz + 0.05, [bulb], 2.0, 4)],
  });
}

// Cantilever slab desk: waterfall leg, steel sled, floating drawer, 27" display.
function deskModern(ctx, slot, vid) {
  const { w, d } = dims(slot, 2.0, 0.9, 1.3);
  const v = pickVariant(DESK_MODERN_V, vid);
  const k = new Kit();
  const wood = WOOD(v.id, 'satin'), steel = MAT.metal('blackSteel'), al = MAT.metal('aluminium');
  const T = TOP;
  k.add(rbox(w, 0.04, d, 0.008), wood, 0, T - 0.02, 0);
  k.add(rbox(0.045, T - 0.04, d, 0.008), wood, -w / 2 + 0.0225, (T - 0.04) / 2, 0); // waterfall leg
  // steel sled leg (right)
  const sx = w / 2 - 0.07;
  for (const z of [-d / 2 + 0.06, d / 2 - 0.06]) k.add(rbox(0.035, T - 0.06, 0.035, 0.006), steel, sx, (T - 0.06) / 2 + 0.02, z);
  k.add(rbox(0.035, 0.02, d - 0.08, 0.006), steel, sx, 0.01, 0);
  k.add(rbox(0.035, 0.025, d - 0.08, 0.006), steel, sx, T - 0.055, 0);
  // floating drawer pod under the top (right)
  const dw = 0.62, dx = w / 2 - 0.5;
  k.add(rbox(dw, 0.1, d - 0.12, 0.008), wood, dx, T - 0.09, -0.02);
  const dr = drawer(k, dw - 0.03, 0.08, d - 0.2, wood, WOOD('oak'), dx, T - 0.09, d / 2 - 0.08 + 0.001, (dk) => {
    dk.add(box(dw * 0.5, 0.012, 0.01), MAT.paint(0x111111, { gloss: 0.3 }), 0, -0.036, 0.004);
  });
  // cable tray / modesty panel
  k.add(box(w - 0.3, 0.22, 0.012), steel, -0.05, T - 0.2, -d / 2 + 0.08);
  // display on a stand
  const mz = -d / 2 + 0.24;
  k.add(rbox(0.24, 0.012, 0.19, 0.005), al, 0, T + 0.006, mz + 0.02);
  k.add(rbox(0.06, 0.32, 0.02, 0.006), al, 0, T + 0.16, mz - 0.04, -0.06);
  k.add(rbox(0.63, 0.37, 0.026, 0.01), al, 0, T + 0.37, mz - 0.025);
  k.add(box(0.61, 0.35, 0.002), MAT.plastic(0x0c0c0d, { gloss: 0.8 }), 0, T + 0.37, mz - 0.011);
  const screen = screenMesh(k, 0.59, 0.33, 0, T + 0.372, mz - 0.0095);
  // keyboard, mouse, leather desk pad
  k.add(rbox(0.8, 0.004, 0.38, 0.01), leather(0x2a2522), 0, T + 0.002, 0.12);
  k.add(rbox(0.42, 0.012, 0.13, 0.004), al, -0.05, T + 0.01, 0.1);
  k.add(box(0.4, 0.002, 0.11), MAT.plastic(0xe9e9ea, { gloss: 0.3 }), -0.05, T + 0.017, 0.1);
  k.add(sphere(0.03, 14, 10), MAT.plastic(0xf2f2f2, { gloss: 0.7 }), 0.27, T + 0.006, 0.12, 0, 0, 0, [0.95, 0.45, 1.5]);
  // architect task lamp (left), black steel with a bronze head
  const lx = -w / 2 + 0.25, lz = -d / 2 + 0.16;
  k.add(cyl(0.07, 0.075, 0.022, 28), steel, lx, T + 0.011, lz);
  const e1 = [lx + 0.06, T + 0.33, lz + 0.05], hd = [lx + 0.3, T + 0.42, lz + 0.14];
  k.add(tube([[lx, T + 0.02, lz], e1], 0.007, 8, 6), steel);
  k.add(tube([[lx + 0.012, T + 0.02, lz], [e1[0] + 0.012, e1[1], e1[2]]], 0.003, 8, 5), steel); // spring rod
  k.add(sphere(0.016, 10, 8), steel, ...e1);
  k.add(tube([e1, hd], 0.007, 8, 6), steel);
  k.add(cyl(0.028, 0.07, 0.12, 24, true), MAT.metal('bronze'), hd[0], hd[1] - 0.05, hd[2], 0, 0, -0.35);
  const led = glow(0xfff1dc, 2.6);
  k.add(cyl(0.062, 0.062, 0.004, 24), led, hd[0] + 0.035, hd[1] - 0.107, hd[2], 0, 0, -0.35);
  // decor: notebook, ceramic cup of pens
  k.add(rbox(0.2, 0.012, 0.27, 0.003), MAT.paint(0xd9cbb2, { gloss: 0.1 }), 0.62, T + 0.006, 0.08, 0, -0.12, 0);
  k.add(cyl(0.035, 0.032, 0.1, 20), MAT.ceramic(0x2d2f31), 0.75, T + 0.05, -d / 2 + 0.2);
  for (let i = 0; i < 4; i++) k.add(cyl(0.004, 0.004, 0.14, 6), MAT.paint([0x111111, 0xb08a4a, 0x2a4a6a, 0x111111][i]), 0.75 + Math.cos(i * 1.7) * 0.012, T + 0.11, -d / 2 + 0.2 + Math.sin(i * 1.7) * 0.012, (i - 1.5) * 0.08, 0, (i - 1.5) * 0.06);
  const g = k.build();
  return finish(g, slot, { w: 2.0, d: 0.9, h: 1.3 }, {
    footprint: [w, d], anchors: deskAnchors(d), parts: { screen, drawer: dr },
    fixtures: [fixture(hd[0] + 0.03, hd[1] - 0.16, hd[2], [led], 2.2, 3.5, 0xfff1dc)],
  });
}

// Executive desk: marble slab on bronze columns, leather pod, curved ultrawide.
function deskPremium(ctx, slot, vid) {
  const { w, d } = dims(slot, 2.0, 0.9, 1.3);
  const v = pickVariant(DESK_PREMIUM_V, vid);
  const k = new Kit();
  const marble = MAT.marble(v.id), bronze = MAT.metal('bronze'), lea = leather(0x5a3a26), black = MAT.metal('gunmetal');
  const T = TOP;
  k.add(extrude(roundRect(w, d, 0.14), 0.05, 0.01), marble, 0, T - 0.025, 0, -PI / 2);
  k.add(extrude(roundRect(w - 0.06, d - 0.06, 0.12), 0.012, 0.003), bronze, 0, T - 0.056, 0, -PI / 2); // bronze shadow plate
  // two tapered elliptical bronze columns on plinth discs
  for (const s of [-1, 1]) {
    const cx = s * (w / 2 - 0.3);
    const col = lathe([[0, 0], [0.16, 0], [0.16, 0.02], [0.11, 0.04], [0.085, 0.3], [0.095, T - 0.12], [0.13, T - 0.07], [0, T - 0.07]], 40);
    col.scale(1, 1, 1.9);
    k.add(col, bronze, cx, 0, 0);
    for (let i = 0; i < 18; i++) { // fluting
      const a = (i / 18) * TAU;
      k.add(cyl(0.006, 0.006, T - 0.26, 6), bronze, cx + Math.cos(a) * 0.09, 0.04 + (T - 0.26) / 2 + 0.04, Math.sin(a) * 0.09 * 1.9);
    }
  }
  // stitched leather drawer pod hanging under the slab
  k.add(soft(0.9, 0.1, d - 0.2, { r: 0.03 }), lea, 0, T - 0.12, -0.04);
  for (const s of [-1, 1]) k.add(box(0.86, 0.003, 0.003), MAT.metal('brass'), 0, T - 0.12 + s * 0.035, d / 2 - 0.137);
  const dr = drawer(k, 0.5, 0.07, d - 0.3, lea, WOOD('walnut'), 0, T - 0.12, d / 2 - 0.135, (dk) => {
    dk.add(rbox(0.16, 0.012, 0.016, 0.005), bronze, 0, -0.022, 0.012);
  });
  // curved ultrawide on a bronze foot
  const mz = -d / 2 + 0.25, R = 1.4;
  k.add(extrude(roundRect(0.3, 0.2, 0.08), 0.012, 0.003), bronze, 0, T + 0.006, mz + 0.03, -PI / 2);
  k.add(rbox(0.07, 0.3, 0.025, 0.008), bronze, 0, T + 0.16, mz - 0.03, -0.05);
  const bodyG = bend(new THREE.BoxGeometry(0.88, 0.32, 0.03, 32, 1, 1), R);
  metreUV(bodyG);
  k.add(bodyG, black, 0, T + 0.36, mz - 0.02);
  const bez = bend(new THREE.PlaneGeometry(0.87, 0.31, 32, 1), R);
  metreUV(bez);
  k.add(bez, MAT.plastic(0x08080a, { gloss: 0.9 }), 0, T + 0.36, mz - 0.0045);
  const screen = screenMesh(k, 0.85, 0.29, 0, T + 0.362, mz - 0.003, undefined, R);
  // keyboard, mouse, leather blotter
  k.add(rbox(0.9, 0.005, 0.42, 0.02), lea, 0, T + 0.0025, 0.13);
  k.add(rbox(0.42, 0.012, 0.13, 0.004), black, -0.06, T + 0.011, 0.11);
  k.add(box(0.4, 0.002, 0.11), MAT.plastic(0x1a1a1c, { gloss: 0.3 }), -0.06, T + 0.018, 0.11);
  k.add(sphere(0.03, 14, 10), MAT.plastic(0x1a1a1c, { gloss: 0.7 }), 0.27, T + 0.008, 0.12, 0, 0, 0, [0.95, 0.45, 1.5]);
  // fluted glass table lamp with a linen shade (right)
  const lx = w / 2 - 0.3, lz = -d / 2 + 0.2;
  k.add(lathe([[0, 0], [0.07, 0], [0.075, 0.03], [0.06, 0.2], [0.03, 0.26], [0.012, 0.28], [0, 0.28]], 36), MAT.glass({ tint: 0xd9c9a6, opacity: 0.6 }), lx, T, lz);
  k.add(cyl(0.012, 0.012, 0.08, 10), MAT.metal('brass'), lx, T + 0.31, lz);
  k.add(cyl(0.11, 0.15, 0.18, 36, true), MAT.fabric(0xece4d4, { weave: 'linen' }), lx, T + 0.42, lz);
  const bulb = glow(0xffdcaa, 2.2);
  k.add(sphere(0.03, 14, 10), bulb, lx, T + 0.38, lz);
  // decor: bronze sphere sculpture, cigar box, books
  k.add(rbox(0.09, 0.09, 0.09, 0.01), MAT.marble('nero'), -w / 2 + 0.3, T + 0.045, -d / 2 + 0.2);
  k.add(sphere(0.06, 24, 16), bronze, -w / 2 + 0.3, T + 0.15, -d / 2 + 0.2);
  k.add(rbox(0.24, 0.06, 0.16, 0.006), WOOD('ebony', 'gloss'), -w / 2 + 0.36, T + 0.03, 0.1, 0, 0.2, 0);
  bookStack(k, w / 2 - 0.35, T, 0.12, 2, 23, -0.2);
  const g = k.build();
  return finish(g, slot, { w: 2.0, d: 0.9, h: 1.3 }, {
    footprint: [w, d], anchors: deskAnchors(d), parts: { screen, drawer: dr },
    fixtures: [fixture(lx, T + 0.4, lz + 0.05, [bulb], 2.0, 4)],
  });
}

// Damaged: warped old desk, missing drawer, propped leg, dusty CRT monitor.
function deskDamaged(ctx, slot) {
  const { w, d } = dims(slot, 2.0, 0.9, 1.3);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('oak'), 0.85), crt = MAT.dirty(MAT.plastic(0xd8cfb8, { gloss: 0.2 }), 0.7);
  const T = TOP - 0.02;
  k.add(rbox(w - 0.04, 0.04, d - 0.04, 0.006), wood, 0, T - 0.02, 0, 0.0, 0, -0.018);
  for (const s of [-1, 1]) {
    const px = s * (w / 2 - 0.3);
    if (s < 0) {
      k.add(rbox(0.5, T - 0.08, d - 0.1, 0.006), wood, px, (T - 0.08) / 2, 0);
      k.add(box(0.44, 0.16, 0.02), MAT.dirty(MAT.paint(0x1a1612), 0.5), px, T - 0.18, d / 2 - 0.04); // empty drawer hole
      k.add(rbox(0.44, 0.14, 0.02, 0.004), wood, px + 0.05, 0.08, d / 2 + 0.25, -PI / 2 + 0.1, 0.4, 0); // fallen drawer front
    } else {
      // broken leg propped on books
      k.add(box(0.05, T - 0.2, 0.05), wood, px + 0.2, (T - 0.2) / 2 + 0.17, d / 2 - 0.08);
      k.add(box(0.05, T - 0.06, 0.05), wood, px + 0.2, (T - 0.06) / 2, -d / 2 + 0.08);
      bookStack(k, px + 0.2, 0, d / 2 - 0.1, 4, 61, 0.3);
    }
  }
  // CRT monitor with a cracked screen
  k.add(rbox(0.42, 0.36, 0.4, 0.03), crt, 0, T + 0.2, -0.1);
  k.add(box(0.34, 0.27, 0.01), MAT.dirty(MAT.plastic(0x1b2224, { gloss: 0.8 }), 0.4), 0, T + 0.21, 0.105);
  k.add(tube([[-0.12, 0.08, 0], [-0.02, 0.0, 0], [0.05, 0.05, 0], [0.13, -0.09, 0]], 0.002, 20, 4), MAT.dirty(MAT.paint(0xcfcfcf), 0.3), 0, T + 0.21, 0.112);
  k.add(rbox(0.38, 0.03, 0.14, 0.006), crt, 0.05, T + 0.015, 0.25, 0, 0.3, 0);
  dustTop(k, w - 0.04, d - 0.04, T);
  dustFront(k, w - 0.1, 0.5, 0, 0.4, d / 2 - 0.04);
  debris(k, w, d + 0.6, 8, 71);
  const g = k.build();
  return finish(g, slot, { w: 2.0, d: 0.9, h: 1.3 }, { footprint: [w, d] });
}

// =====================================================================
// DESK CHAIR
// =====================================================================
const CHAIR_CLASSIC_V = [
  { id: 'oxblood', name: 'Oxblood leather', swatch: '#5a1f1c' },
  { id: 'cognac', name: 'Cognac leather', swatch: '#8a4f2a' },
  { id: 'green', name: 'Bottle green leather', swatch: '#23392d' },
];
const CHAIR_MODERN_V = [
  { id: 'graphite', name: 'Graphite mesh', swatch: '#2b2d30' },
  { id: 'stone', name: 'Stone mesh', swatch: '#a8a49b' },
  { id: 'navy', name: 'Navy mesh', swatch: '#26324a' },
];
const CHAIR_PREMIUM_V = [
  { id: 'ivory', name: 'Ivory nappa', swatch: '#e9e1d2' },
  { id: 'cognac', name: 'Cognac nappa', swatch: '#8a4f2a' },
  { id: 'black', name: 'Black nappa', swatch: '#1d1b1a' },
];
const SY = 0.48; // seat height
const chairUD = (w, d) => ({ footprint: [w * 0.9, d * 0.9], anchors: { seat: { x: 0, y: SY + 0.02, z: 0.04, yaw: 0 } } });

// Tufted captain's swivel chair: barrel back, rolled arms, walnut star base.
function chairClassic(ctx, slot, vid) {
  const { w, d } = dims(slot, 0.72, 0.72, 1.2);
  const v = pickVariant(CHAIR_CLASSIC_V, vid);
  const lea = leather(hex(v.swatch)), wood = WOOD('walnut', 'gloss'), brass = MAT.metal('brass');
  const k = new Kit();
  starBase(k, wood, 0.33, brass, brass, SY - 0.1);
  k.add(rbox(0.28, 0.05, 0.28, 0.01), MAT.metal('blackSteel'), 0, SY - 0.1, 0);
  k.add(soft(0.6, 0.16, 0.56, { r: 0.05 }), lea, 0, SY - 0.06, 0.02);
  k.add(soft(0.5, 0.1, 0.46, { r: 0.045, puff: 0.14 }), lea, 0, SY + 0.04, 0.05);
  // curved, button-tufted barrel back
  const bh = 0.5, pts = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5 - (r % 2); c++) pts.push([-0.24 + (c + (r % 2) * 0.5) * 0.12, -bh / 2 + 0.12 + r * 0.13]);
  const warp = (p, q) => { p.z += q.x * q.x * 0.14; };
  k.add(soft(0.66, bh, 0.1, { r: 0.04, nx: 34, ny: 26, tufts: { pts, r: 0.035, depth: 0.018 }, warp }), lea, 0, SY + 0.32, -0.25, -0.08);
  for (const [x, y] of pts) k.add(sphere(0.009, 8, 6), lea, x, SY + 0.32 + y, -0.25 + 0.035 + (x / 0.33) ** 2 * 0.14 - y * 0.08);
  k.add(tube(Array.from({ length: 13 }, (_, i) => { const x = -0.33 + (i / 12) * 0.66; return [x, SY + 0.58, -0.25 + (x / 0.33) ** 2 * 0.14 - 0.02]; }), 0.03, 48, 10), lea);
  // rolled arms on walnut spindles, brass nailheads along the seat front
  for (const s of [-1, 1]) {
    k.add(soft(0.09, 0.08, 0.4, { r: 0.036 }), lea, s * 0.3, SY + 0.2, 0.02);
    k.add(turnedLegLite(0.2), wood, s * 0.3, SY + 0.0, 0.16);
  }
  for (let i = 0; i < 15; i++) k.add(sphere(0.007, 8, 6), brass, -0.28 + i * 0.04, SY - 0.1, 0.302);
  const g = k.build();
  return finish(g, slot, { w: 0.72, d: 0.72, h: 1.2 }, chairUD(w, d));
}
function turnedLegLite(h) {
  return lathe([[0, 0], [0.018, 0], [0.024, h * 0.1], [0.014, h * 0.3], [0.022, h * 0.55], [0.014, h * 0.8], [0.02, h * 0.95], [0, h]], 16);
}

// Ergonomic mesh task chair.
function chairModern(ctx, slot, vid) {
  const { w, d } = dims(slot, 0.72, 0.72, 1.2);
  const v = pickVariant(CHAIR_MODERN_V, vid);
  const mesh = MAT.fabric(hex(v.swatch), { weave: 'cotton' }), frame = MAT.plastic(0x18191b, { gloss: 0.35 }), al = MAT.metal('aluminium');
  const k = new Kit();
  starBase(k, al, 0.34, MAT.plastic(0x111111, { gloss: 0.5 }), MAT.metal('chrome'), SY - 0.1);
  k.add(rbox(0.26, 0.06, 0.3, 0.012), frame, 0, SY - 0.1, -0.02);
  k.add(rbox(0.5, 0.03, 0.46, 0.012), frame, 0, SY - 0.055, 0.02);
  k.add(soft(0.5, 0.07, 0.47, { r: 0.03, puff: 0.08, warp: (p, q) => { p.y += q.z > 0.6 ? -(q.z - 0.6) * 0.06 : 0; } }), mesh, 0, SY - 0.01, 0.03);
  // spine + framed mesh back + lumbar + headrest
  k.add(rbox(0.07, 0.34, 0.035, 0.01), frame, 0, SY + 0.07, -0.26, 0.22);
  const by = SY + 0.36, bz = -0.27, tilt = -0.12;
  k.add(tube(loopXY(0.46, 0.52, 0.1), 0.014, 96, 8, true), frame, 0, by, bz, tilt);
  k.add(rbox(0.44, 0.5, 0.006, 0.08), mesh, 0, by, bz, tilt);
  k.add(rbox(0.36, 0.06, 0.03, 0.012), frame, 0, by - 0.13, bz + 0.03, tilt);
  k.add(rbox(0.05, 0.12, 0.025, 0.008), frame, 0, by + 0.3, bz - 0.03, tilt);
  k.add(soft(0.3, 0.1, 0.05, { r: 0.02 }), mesh, 0, by + 0.37, bz - 0.04, tilt);
  // adjustable T-arms
  for (const s of [-1, 1]) {
    k.add(rbox(0.04, 0.22, 0.06, 0.01), frame, s * 0.27, SY + 0.05, -0.04);
    k.add(rbox(0.07, 0.025, 0.05, 0.01), frame, s * 0.24, SY - 0.06, -0.04);
    k.add(soft(0.08, 0.03, 0.25, { r: 0.012 }), MAT.rubber(0x202022), s * 0.27, SY + 0.17, -0.01);
  }
  const g = k.build();
  return finish(g, slot, { w: 0.72, d: 0.72, h: 1.2 }, chairUD(w, d));
}

// Channel-quilted high-back executive chair on a polished base.
function chairPremium(ctx, slot, vid) {
  const { w, d } = dims(slot, 0.72, 0.72, 1.2);
  const v = pickVariant(CHAIR_PREMIUM_V, vid);
  const lea = leather(hex(v.swatch)), chrome = MAT.metal('chrome');
  const k = new Kit();
  starBase(k, chrome, 0.35, MAT.plastic(0x111111, { gloss: 0.5 }), chrome, SY - 0.12);
  k.add(rbox(0.3, 0.05, 0.3, 0.01), MAT.metal('gunmetal'), 0, SY - 0.12, 0);
  k.add(rbox(0.56, 0.05, 0.52, 0.015), MAT.metal('gunmetal'), 0, SY - 0.085, 0.02);
  // channel seat
  const n = 5, cw = 0.52 / n;
  for (let i = 0; i < n; i++) k.add(soft(cw + 0.004, 0.11, 0.52, { r: 0.04, puff: 0.12 }), lea, -0.26 + cw / 2 + i * cw, SY - 0.02, 0.03);
  // channel back (horizontal rolls) with a pillow headrest, slightly reclined
  const rows = 6, rh = 0.105, tilt = -0.14;
  const back = new THREE.Vector3(0, SY + 0.06, -0.26);
  for (let i = 0; i < rows; i++) {
    const y = back.y + rh / 2 + i * rh;
    const z = back.z - Math.sin(-tilt) * (i * rh);
    const wr = 0.52 - Math.max(0, i - 3) * 0.035;
    k.add(soft(wr, rh + 0.006, 0.11, { r: 0.045, puff: 0.15, warp: (p, q) => { p.z += q.x * q.x * 0.05; } }), lea, 0, y, z, tilt);
  }
  pillow(k, lea, 0.36, 0.14, 0.11, 0, SY + 0.71, -0.36, 1.35);
  k.add(rbox(0.5, 0.6, 0.04, 0.02), MAT.metal('gunmetal'), 0, SY + 0.37, -0.33, tilt);
  // polished arm loops with leather pads
  for (const s of [-1, 1]) {
    k.add(tube([[s * 0.29, SY - 0.08, -0.2], [s * 0.3, SY + 0.12, -0.14], [s * 0.3, SY + 0.2, 0.0], [s * 0.3, SY + 0.17, 0.16], [s * 0.28, SY - 0.07, 0.17]], 0.013, 40, 10), chrome);
    k.add(soft(0.07, 0.03, 0.26, { r: 0.012 }), lea, s * 0.3, SY + 0.215, 0.0);
  }
  const g = k.build();
  return finish(g, slot, { w: 0.72, d: 0.72, h: 1.2 }, chairUD(w, d));
}

function chairDamaged(ctx, slot) {
  const { w, d } = dims(slot, 0.72, 0.72, 1.2);
  const k = new Kit();
  const rust = MAT.dirty(MAT.metal('blackSteel'), 0.9), torn = MAT.dirty(leather(0x5a3a28), 0.85);
  const foam = MAT.dirty(MAT.plastic(0xd9c98a, { gloss: 0 }), 0.5);
  starBase(k, rust, 0.32, rust, rust, SY - 0.12);
  k.add(soft(0.52, 0.1, 0.48, { r: 0.04 }), torn, 0.02, SY - 0.05, 0.02, 0.08, 0.1, 0.06);
  k.add(soft(0.18, 0.05, 0.14, { r: 0.02 }), foam, 0.08, SY + 0.005, 0.05, 0.08, 0.3, 0.06); // exposed foam
  k.add(soft(0.5, 0.5, 0.09, { r: 0.04 }), torn, -0.05, SY + 0.28, -0.26, -0.35, 0.15, 0.22); // sagging back
  k.add(box(0.04, 0.3, 0.02), rust, -0.02, SY + 0.05, -0.24, 0.3, 0, 0.2);
  dustTop(k, 0.45, 0.4, SY + 0.0, 0.02, 0.04);
  debris(k, w, d, 3, 77);
  const g = k.build();
  return finish(g, slot, { w: 0.72, d: 0.72, h: 1.2 }, { footprint: [w * 0.9, d * 0.9] });
}

// =====================================================================
// BOOKCASE
// =====================================================================
const bookUD = (w, d, extra = {}) => ({ footprint: [w, d], anchors: { use: { x: 0, y: 0, z: d / 2 + 0.6, yaw: PI } }, ...extra });

// Georgian library bookcase: fluted pilasters, cornice, panelled cupboards.
function bookcaseClassic(ctx, slot) {
  const { w, d, h } = dims(slot, 2.2, 0.42, 2.7);
  const k = new Kit();
  const wood = WOOD('walnut', 'satin'), inner = WOOD('walnut', 'matte'), brass = MAT.metal('brass');
  const baseH = 0.1, cabH = 0.82, cabTop = baseH + cabH, ledgeT = 0.035;
  const du = d - 0.1, upZ = -0.05;
  const corH = 0.2, upY0 = cabTop + ledgeT, upY1 = h - corH, upH = upY1 - upY0, upC = (upY0 + upY1) / 2;
  // plinth + lower cabinet + ledge
  k.add(rbox(w, baseH, d, 0.008), wood, 0, baseH / 2, 0);
  k.add(rbox(w + 0.02, 0.025, d + 0.01, 0.006), wood, 0, baseH - 0.012, 0.005);
  k.add(rbox(w - 0.02, cabH, d - 0.04, 0.006), inner, 0, baseH + cabH / 2, -0.02);
  k.add(rbox(w + 0.03, ledgeT, d + 0.015, 0.008), wood, 0, cabTop + ledgeT / 2, 0.0);
  // upper carcass: back, sides, centre divider
  k.add(box(w - 0.06, upH, 0.02), inner, 0, upC, upZ - du / 2 + 0.01);
  for (const s of [-1, 1]) k.add(rbox(0.05, upH, du, 0.006), wood, s * (w / 2 - 0.035), upC, upZ);
  k.add(rbox(0.04, upH, du - 0.02, 0.006), wood, 0, upC, upZ);
  // fluted pilasters with capitals
  const pz = upZ + du / 2 + 0.01;
  for (const x of [-(w / 2 - 0.035), 0, w / 2 - 0.035]) {
    k.add(rbox(0.07, upH, 0.02, 0.005), wood, x, upC, pz);
    for (const fx of [-0.02, 0, 0.02]) k.add(cyl(0.006, 0.006, upH - 0.14, 8), wood, x + fx, upC, pz + 0.01);
    k.add(rbox(0.085, 0.05, 0.03, 0.006), wood, x, upY1 - 0.025, pz + 0.005);
    k.add(rbox(0.085, 0.05, 0.03, 0.006), wood, x, upY0 + 0.025, pz + 0.005);
  }
  // shelves (4 rows per bay)
  const rows = 4, rowH = upH / rows;
  const bays = [[-(w / 2 - 0.07), -0.035], [0.035, w / 2 - 0.07]];
  const shelves = [];
  for (const [x0, x1] of bays) {
    for (let r = 0; r < rows; r++) {
      const y = upY0 + r * rowH;
      if (r > 0) k.add(rbox(x1 - x0 + 0.01, 0.025, du - 0.02, 0.004), wood, (x0 + x1) / 2, y, upZ);
      shelves.push({ x0, x1, y: y + (r > 0 ? 0.0125 : 0), z: upZ - 0.005, depth: du - 0.1, maxH: rowH - 0.06 });
    }
  }
  // cornice: frieze + stepped crown moulding
  k.add(rbox(w - 0.01, 0.09, du + 0.02, 0.006), wood, 0, upY1 + 0.045, upZ);
  k.add(rbox(w + 0.03, 0.05, du + 0.05, 0.01), wood, 0, upY1 + 0.115, upZ + 0.015);
  k.add(cyl(0.02, 0.02, w + 0.04, 16), wood, 0, upY1 + 0.15, upZ + 0.015 + (du + 0.05) / 2 - 0.01, 0, 0, PI / 2);
  k.add(rbox(w + 0.06, 0.045, d - 0.02, 0.01), wood, 0, h - 0.0225, upZ + 0.04);
  // four panelled cupboard doors (parts.doors), hinged outward in pairs
  const doors = [];
  const span = w - 0.06, dw = span / 4 - 0.006, dh = cabH - 0.07;
  const dz = -0.02 + (d - 0.04) / 2 + 0.011, dy = baseH + cabH / 2;
  for (let i = 0; i < 4; i++) {
    const xl = -span / 2 + i * (dw + 0.006) + 0.003;
    const left = i % 2 === 0;
    const p = k.pivot(left ? xl : xl + dw, dy, dz);
    p.userData.openAngle = left ? -1.6 : 1.6;
    const dk = new Kit();
    const cx = left ? dw / 2 : -dw / 2;
    panelDoor(dk, dw, dh, 0.022, wood, cx, 0, 0, 0, 0.05);
    knob(dk, brass, left ? dw - 0.04 : -dw + 0.04, 0.06, 0.012);
    p.add(dk.build());
    doors.push(p);
  }
  const books = bookRows(shelves, 31);
  k.group.add(books);
  const g = k.build();
  return finish(g, slot, { w: 2.2, d: 0.42, h: 2.7 }, bookUD(w, d, { parts: { doors, door: doors[0], books } }));
}

// Black steel grid shelving with oak shelves, drawers and curated objects.
function bookcaseModern(ctx, slot) {
  const { w, d, h } = dims(slot, 2.2, 0.42, 2.7);
  const k = new Kit();
  const steel = MAT.metal('blackSteel'), oak = WOOD('oak', 'satin'), backM = WOOD('smokedOak', 'matte');
  const post = 0.03, bays = 3;
  const xs = Array.from({ length: bays + 1 }, (_, i) => -w / 2 + post / 2 + i * (w - post) / bays);
  for (const x of xs) {
    for (const z of [-d / 2 + post / 2, d / 2 - post / 2]) k.add(rbox(post, h, post, 0.004), steel, x, h / 2, z);
    for (const y of [0.03, h - 0.04]) k.add(box(0.02, 0.02, d - post * 2), steel, x, y, 0);
  }
  k.add(box(w - 0.04, h - 0.1, 0.012), backM, 0, h / 2, -d / 2 + 0.012);
  const L = [0.08, 0.6, 1.1, 1.6, 2.1].map((y) => y * h / 2.7);
  L.push(h - 0.03);
  for (const y of L) {
    k.add(rbox(w - 0.01, 0.03, d - 0.012, 0.004), oak, 0, y, 0);
    k.add(box(w - 0.01, 0.01, 0.008), steel, 0, y - 0.02, d / 2 - 0.006);
  }
  const bayW = (w - post) / bays - post;
  const bayX = (b) => (xs[b] + xs[b + 1]) / 2;
  // bottom row: oak drawers with leather tabs
  const drawers = [];
  for (let b = 0; b < bays; b++) {
    const dh = L[1] - L[0] - 0.05;
    drawers.push(drawer(k, bayW - 0.02, dh, d - 0.1, oak, oak, bayX(b), (L[0] + L[1]) / 2, d / 2 - 0.01, (dk) => {
      dk.add(rbox(0.12, 0.03, 0.006, 0.003), leather(0x6e4b33), 0, dh / 2 - 0.05, 0.003);
    }));
  }
  // rows 1..4: books with curated objects in some compartments
  const shelves = [];
  const cer = MAT.ceramic(0xe9e4da), cer2 = MAT.ceramic(0x2d2f31), bronze = MAT.metal('bronze');
  for (let r = 1; r < L.length - 1; r++) {
    for (let b = 0; b < bays; b++) {
      const y0 = L[r] + 0.015, x0 = bayX(b) - bayW / 2 + 0.01, x1 = bayX(b) + bayW / 2 - 0.01;
      if ((r + b) % 3 === 0) {
        const cx = bayX(b);
        if (b === 0) { smallVase(k, cer, cx - 0.12, y0, 0, 1.4); k.add(sphere(0.07, 24, 16), bronze, cx + 0.14, y0 + 0.07, 0.02); }
        else if (b === 1) { bookStack(k, cx - 0.1, y0, 0, 4, 40 + r); k.add(sphere(0.05, 20, 14), cer2, cx - 0.1, y0 + 0.2, 0); smallVase(k, cer2, cx + 0.16, y0, -0.02, 1.1); }
        else { k.add(torus(0.09, 0.018, 10, 40), bronze, cx, y0 + 0.11, -0.02); k.add(rbox(0.08, 0.02, 0.08, 0.004), MAT.marble('nero'), cx, y0 + 0.01, -0.02); }
      } else {
        shelves.push({ x0, x1: b === 2 && r === 2 ? x0 + bayW * 0.55 : x1, y: y0, z: -0.02, depth: d - 0.12, maxH: L[r + 1] - L[r] - 0.08 });
      }
    }
  }
  const books = bookRows(shelves, 47);
  k.group.add(books);
  const g = k.build();
  return finish(g, slot, { w: 2.2, d: 0.42, h: 2.7 }, bookUD(w, d, { parts: { drawers, drawer: drawers[1], books } }));
}

// Backlit fluted walnut library wall with bronze nosings and LED shelves.
function bookcasePremium(ctx, slot) {
  const { w, d, h } = dims(slot, 2.2, 0.42, 2.7);
  const k = new Kit();
  const wal = WOOD('walnut', 'satin'), bronze = MAT.metal('bronze'), backM = leather(0x3a2a20);
  const led = glow(0xffd9a8, 1.8);
  // fluted side panels, top, recessed bronze plinth
  for (const s of [-1, 1]) {
    k.add(rbox(0.06, h - 0.08, d, 0.006), wal, s * (w / 2 - 0.03), 0.08 + (h - 0.08) / 2, 0);
    for (const fx of [-0.015, 0.015]) k.add(cyl(0.011, 0.011, h - 0.14, 10), wal, s * (w / 2 - 0.03) + fx, 0.08 + (h - 0.08) / 2, d / 2);
  }
  k.add(rbox(w, 0.06, d, 0.006), wal, 0, h - 0.03, 0);
  k.add(rbox(w - 0.08, 0.08, d - 0.06, 0.006), bronze, 0, 0.04, -0.02);
  // lower fluted cabinet + walnut counter
  const cabY0 = 0.08, cabY1 = 0.86;
  k.add(rbox(w - 0.12, cabY1 - cabY0, d - 0.04, 0.006), wal, 0, (cabY0 + cabY1) / 2, -0.02);
  k.add(rbox(w - 0.1, 0.04, d, 0.006), wal, 0, cabY1 + 0.02, 0);
  k.add(box(w - 0.12, 0.008, 0.006), bronze, 0, cabY1 + 0.02, d / 2 + 0.002);
  const doors = [];
  const span = w - 0.14, dw = span / 4 - 0.006, dh = cabY1 - cabY0 - 0.04, dy = (cabY0 + cabY1) / 2, dz = -0.02 + (d - 0.04) / 2 + 0.01;
  for (let i = 0; i < 4; i++) {
    const xl = -span / 2 + i * (dw + 0.006) + 0.003;
    const left = i % 2 === 0;
    const p = k.pivot(left ? xl : xl + dw, dy, dz);
    p.userData.openAngle = left ? -1.6 : 1.6;
    const dk = new Kit();
    const cx = left ? dw / 2 : -dw / 2;
    dk.add(rbox(dw, dh, 0.02, 0.004), wal, cx, 0, 0);
    const n = Math.floor(dw / 0.03);
    const fl = cyl(0.011, 0.011, dh - 0.02, 8);
    for (let j = 0; j < n; j++) dk.add(fl, wal, cx - dw / 2 + 0.015 + j * (dw - 0.03) / Math.max(1, n - 1), 0, 0.008);
    barPull(dk, 0.22, bronze, left ? dw - 0.035 : -dw + 0.035, 0.05, 0.02, true);
    p.add(dk.build());
    doors.push(p);
  }
  // upper library: leather back, centre column, walnut shelves with bronze
  // nosing and a warm LED strip under each shelf
  const upY0 = cabY1 + 0.04, upY1 = h - 0.06, rows = 4, rowH = (upY1 - upY0) / rows;
  k.add(box(w - 0.12, upY1 - upY0, 0.015), backM, 0, (upY0 + upY1) / 2, -d / 2 + 0.02);
  k.add(rbox(0.08, upY1 - upY0, d - 0.02, 0.006), wal, 0, (upY0 + upY1) / 2, 0);
  const bays = [[-(w / 2 - 0.06), -0.04], [0.04, w / 2 - 0.06]];
  const shelves = [];
  for (const [x0, x1] of bays) {
    const cx = (x0 + x1) / 2, bw = x1 - x0;
    for (let r = 0; r < rows; r++) {
      const y = upY0 + r * rowH;
      if (r > 0) {
        k.add(rbox(bw, 0.04, d - 0.04, 0.004), wal, cx, y, -0.01);
        k.add(box(bw, 0.04, 0.006), bronze, cx, y, d / 2 - 0.027);
      }
      k.add(box(bw - 0.04, 0.006, 0.014), led, cx, y + rowH - (r === rows - 1 ? 0.0 : 0.024), d / 2 - 0.07);
      const decor = (r === 1 && x0 < 0) || (r === 2 && x0 > 0);
      const sy = y + (r > 0 ? 0.02 : 0);
      if (decor) {
        k.add(sphere(0.08, 28, 18), bronze, cx - bw * 0.22, sy + 0.08, -0.02);
        smallVase(k, MAT.ceramic(0xe8e2d6), cx + bw * 0.18, sy, -0.02, 1.3);
      } else {
        shelves.push({ x0: x0 + 0.01, x1: x1 - 0.01, y: sy, z: -0.03, depth: d - 0.14, maxH: rowH - 0.09 });
      }
    }
  }
  const books = bookRows(shelves, 53);
  k.group.add(books);
  const g = k.build();
  const fy = upY0 + (upY1 - upY0) * 0.55;
  return finish(g, slot, { w: 2.2, d: 0.42, h: 2.7 }, bookUD(w, d, {
    parts: { doors, door: doors[0], books },
    fixtures: [fixture(-w / 4, fy, d / 2 + 0.15, [led], 1.2, 3.2, 0xffd9a8), fixture(w / 4, fy, d / 2 + 0.15, [led], 1.2, 3.2, 0xffd9a8)],
  }));
}

// Damaged: broken shelf, sparse dusty books, cobwebby carcass.
function bookcaseDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 2.2, 0.42, 2.7);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('cherry'), 0.85);
  for (const s of [-1, 1]) k.add(rbox(0.05, h - 0.05, d, 0.004), wood, s * (w / 2 - 0.025), (h - 0.05) / 2, 0, 0, 0, s * 0.006);
  k.add(box(w - 0.1, h - 0.1, 0.015), MAT.dirty(WOOD('oak', 'matte'), 0.9), 0, h / 2, -d / 2 + 0.01);
  k.add(rbox(w, 0.04, d, 0.004), wood, 0, h - 0.07, 0, 0, 0, 0.012);
  k.add(rbox(w - 0.1, 0.1, d - 0.02, 0.004), wood, 0, 0.05, 0);
  const ys = [0.75, 1.3, 1.85];
  const shelves = [];
  ys.forEach((y, i) => {
    if (i === 1) { k.add(rbox(w / 2, 0.025, d - 0.04, 0.003), wood, -w / 4 + 0.05, y - 0.2, 0, 0, 0, -0.38); return; }
    k.add(rbox(w - 0.1, 0.025, d - 0.04, 0.003), wood, 0, y, 0);
    shelves.push({ x0: -w / 2 + 0.1, x1: -w / 2 + 0.1 + (w - 0.2) * 0.45, y: y + 0.0125, z: -0.02, depth: d - 0.1, maxH: 0.26 });
  });
  shelves.push({ x0: 0.2, x1: w / 2 - 0.1, y: 0.1, z: -0.02, depth: d - 0.1, maxH: 0.26 });
  const books = bookRows(shelves, 59, { mat: MAT.dirty(MAT.fabric(0xffffff, { weave: 'cotton' }), 0.7) });
  k.group.add(books);
  bookStack(k, -0.1, 0.1, 0.02, 3, 66, 0.6);
  for (const y of [0.75, 1.85]) dustTop(k, w - 0.12, d - 0.06, y + 0.0125);
  dustFront(k, w - 0.1, h - 0.2, 0, h / 2, -d / 2 + 0.02);
  debris(k, w, d + 0.4, 6, 83);
  const g = k.build();
  return finish(g, slot, { w: 2.2, d: 0.42, h: 2.7 }, { footprint: [w, d] });
}

// =====================================================================
// READING CHAIR
// =====================================================================
const CLUB_V = [
  { id: 'oxblood', name: 'Oxblood', swatch: '#5a1f1c' },
  { id: 'chestnut', name: 'Chestnut', swatch: '#7a4a2a' },
  { id: 'green', name: 'Racing green', swatch: '#24392c' },
];
const DANISH_V = [
  { id: 'mustard', name: 'Mustard wool', swatch: '#c2913c' },
  { id: 'slate', name: 'Slate wool', swatch: '#5d6670' },
  { id: 'oat', name: 'Oatmeal wool', swatch: '#cdbfa8' },
];
const COCOON_V = [
  { id: 'ivory', name: 'Ivory boucle', swatch: '#efe9dd' },
  { id: 'sand', name: 'Sand boucle', swatch: '#cdbb9c' },
  { id: 'sage', name: 'Sage boucle', swatch: '#8f9a84' },
];
const readUD = (W, D, sy = 0.47, sz = 0.06) => ({ footprint: [W, D], anchors: { seat: { x: 0, y: sy, z: sz, yaw: 0 } } });

// Chesterfield club chair: deep-buttoned back and rolled arms, nailheads.
function rcClub(ctx, slot, vid) {
  const { w, d } = dims(slot, 0.95, 0.95, 1.0);
  const v = pickVariant(CLUB_V, vid);
  const lea = leather(hex(v.swatch)), wood = WOOD('walnut', 'gloss'), brass = MAT.metal('brass');
  const k = new Kit();
  const W = Math.min(w, 0.95), D = Math.min(d, 0.92);
  k.add(soft(W - 0.04, 0.3, D - 0.04, { r: 0.05 }), lea, 0, 0.27, 0);
  k.add(soft(W - 0.34, 0.13, D - 0.28, { r: 0.05, puff: 0.12 }), lea, 0, 0.475, 0.07);
  // buttoned back
  const bh = 0.36, pts = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6 - (r % 2); c++) pts.push([-(W - 0.2) / 2 + 0.05 + (c + (r % 2) * 0.5) * ((W - 0.3) / 5), -bh / 2 + 0.08 + r * 0.1]);
  k.add(soft(W - 0.04, bh, 0.17, { r: 0.05, nx: 36, ny: 18, tufts: { pts, r: 0.035, depth: 0.02 } }), lea, 0, 0.42 + bh / 2, -D / 2 + 0.105);
  for (const [x, y] of pts) k.add(sphere(0.009, 8, 6), lea, x, 0.42 + bh / 2 + y, -D / 2 + 0.105 + 0.085 - 0.02);
  k.add(cyl(0.085, 0.085, W - 0.04, 28), lea, 0, 0.78, -D / 2 + 0.11, 0, 0, PI / 2);
  // arms: panels + rolled tops + scrolled fronts
  for (const s of [-1, 1]) {
    const ax = s * (W / 2 - 0.085);
    k.add(soft(0.15, 0.32, D - 0.12, { r: 0.04 }), lea, ax, 0.58, 0.03);
    k.add(cyl(0.085, 0.085, D - 0.1, 28), lea, ax + s * 0.01, 0.745, 0.03, PI / 2);
    k.add(cyl(0.087, 0.087, 0.02, 28), lea, ax + s * 0.01, 0.745, D / 2 - 0.02, PI / 2);
    for (let i = 0; i < 12; i++) { // nailheads around the scroll
      const a = (i / 12) * TAU;
      k.add(sphere(0.006, 6, 5), brass, ax + s * 0.01 + Math.cos(a) * 0.075, 0.745 + Math.sin(a) * 0.075, D / 2 - 0.008);
    }
  }
  for (let i = 0; i < 22; i++) k.add(sphere(0.006, 6, 5), brass, -(W - 0.08) / 2 + i * (W - 0.08) / 21, 0.14, D / 2 - 0.018);
  // bun feet
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(sphere(0.05, 16, 12), wood, sx * (W / 2 - 0.1), 0.06, sz * (D / 2 - 0.1), 0, 0, 0, [1, 0.9, 1]);
  const g = k.build();
  return finish(g, slot, { w: 0.95, d: 0.95, h: 1.0 }, readUD(W, D, 0.5, 0.08));
}

// Danish teak lounge chair: open arms, angled back, loose wool cushions.
function rcDanish(ctx, slot, vid) {
  const { w, d } = dims(slot, 0.95, 0.95, 1.0);
  const v = pickVariant(DANISH_V, vid);
  const fab = wool(hex(v.swatch)), teak = WOOD('teak', 'satin');
  const k = new Kit();
  const W = Math.min(w, 0.82), D = Math.min(d, 0.9);
  for (const s of [-1, 1]) {
    const x = s * (W / 2 - 0.03);
    k.add(taperTube([[x, 0, D / 2 - 0.1], [x, 0.3, D / 2 - 0.09], [x, 0.56, D / 2 - 0.08]], 0.024, 0.018, 12, 10), teak);
    k.add(taperTube([[x, 0, -D / 2 + 0.08], [x, 0.3, -D / 2 + 0.16], [x, 0.58, -D / 2 + 0.22]], 0.024, 0.018, 12, 10), teak);
    // sculpted armrest, wider at the front
    k.add(soft(0.07, 0.03, D - 0.1, { r: 0.012, warp: (p, q) => { p.x *= 0.75 + 0.25 * (q.z + 1) / 2; p.y += q.z * 0.008; } }), teak, x, 0.59, -0.01);
    k.add(rbox(0.03, 0.04, D - 0.18, 0.008), teak, x, 0.28, 0.0); // seat side rail
  }
  for (const z of [D / 2 - 0.1, -D / 2 + 0.17]) k.add(rbox(W - 0.07, 0.05, 0.03, 0.008), teak, 0, 0.29, z);
  // webbing, seat cushion, angled back frame + cushion
  for (let i = 0; i < 4; i++) k.add(box(W - 0.1, 0.004, 0.05), MAT.rubber(0x26211c), 0, 0.31, -D / 2 + 0.25 + i * 0.13);
  k.add(soft(W - 0.12, 0.12, D - 0.3, { r: 0.04, puff: 0.09 }), fab, 0, 0.38, 0.05);
  const bt = -0.33;
  for (const s of [-1, 1]) k.add(rbox(0.03, 0.6, 0.03, 0.008), teak, s * (W / 2 - 0.09), 0.64, -D / 2 + 0.18, bt);
  k.add(rbox(W - 0.18, 0.04, 0.025, 0.008), teak, 0, 0.9, -D / 2 + 0.09, bt);
  k.add(soft(W - 0.2, 0.52, 0.12, { r: 0.045, puff: 0.06 }), fab, 0, 0.66, -D / 2 + 0.24, bt);
  pillow(k, MAT.fabric(0xe8dfcf, { weave: 'linen' }), 0.36, 0.26, 0.1, 0.08, 0.56, -D / 2 + 0.33, 1.2, 0, 0.08);
  const g = k.build();
  return finish(g, slot, { w: 0.95, d: 0.95, h: 1.0 }, readUD(W, D, 0.46, 0.05));
}

// Cocoon swivel chair: wraparound boucle shell on a bronze swivel base.
const _capMats = new Map();
function capMat(c) {
  if (!_capMats.has(c)) { const m = boucle(c).clone(); m.side = THREE.DoubleSide; _capMats.set(c, m); }
  return _capMats.get(c);
}
const COCOON_PROF = [[0.33, 0.36], [0.4, 0.43], [0.44, 0.6], [0.45, 0.78], [0.42, 0.92], [0.37, 0.97], [0.33, 0.94],
  [0.37, 0.8], [0.37, 0.62], [0.34, 0.48], [0.29, 0.41], [0.33, 0.36]];
const cocoonY = (y, t) => (y > 0.45 ? 0.45 + (y - 0.45) * (1 - 0.48 * t * t) : y);
function rcCocoon(ctx, slot, vid) {
  const { w, d } = dims(slot, 0.95, 0.95, 1.0);
  const v = pickVariant(COCOON_V, vid);
  const c = hex(v.swatch), fab = boucle(c), bronze = MAT.metal('bronze');
  const k = new Kit();
  const L = PI * 1.3;
  const shell = new THREE.LatheGeometry(COCOON_PROF.map(([r, y]) => new THREE.Vector2(r, y)), 56, PI - L / 2, L);
  const p = shell.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), -p.getZ(i));
    p.setY(i, cocoonY(p.getY(i), Math.min(1, Math.abs(a) / (L / 2))));
  }
  shell.computeVertexNormals();
  metreUV(shell);
  k.add(shell, fab, 0, 0, 0);
  // end caps of the shell
  const shape = new THREE.Shape(COCOON_PROF.map(([r, y]) => new THREE.Vector2(r, cocoonY(y, 1))));
  for (const phi of [PI - L / 2, PI + L / 2]) {
    const cap = metreUV(new THREE.ShapeGeometry(shape, 8));
    k.add(cap, capMat(c), 0, 0, 0, 0, PI / 2 - phi, 0);
  }
  // round seat cushion + plump top cushion + lumbar pillow
  k.add(lathe([[0, 0], [0.36, 0], [0.38, 0.03], [0.38, 0.11], [0.36, 0.14], [0, 0.14]], 48), fab, 0, 0.26, 0.02);
  k.add(soft(0.62, 0.1, 0.56, { r: 0.045, puff: 0.12, warp: (q) => { const r = Math.hypot(q.x / 0.31, q.z / 0.28); if (r > 0.92) { q.x *= 0.92 / r; q.z *= 0.92 / r; } } }), fab, 0, 0.43, 0.04);
  pillow(k, velvet(0x8a6a4a), 0.4, 0.26, 0.12, 0, 0.62, -0.22, 1.3);
  // bronze swivel: disc base + column
  k.add(lathe([[0, 0], [0.3, 0], [0.31, 0.012], [0.29, 0.028], [0, 0.03]], 48), bronze, 0, 0, 0);
  k.add(cyl(0.05, 0.065, 0.24, 24), bronze, 0, 0.15, 0);
  const g = k.build();
  return finish(g, slot, { w: 0.95, d: 0.95, h: 1.0 }, readUD(0.9, 0.85, 0.48, 0.05));
}

// Damaged: chair under a dusty dust sheet.
function rcDamaged(ctx, slot) {
  const { w, d } = dims(slot, 0.95, 0.95, 1.0);
  const k = new Kit();
  const W = Math.min(w, 0.9), D = Math.min(d, 0.88);
  const sheet = MAT.dirty(MAT.fabric(0xd9d2c3, { weave: 'linen' }), 0.7);
  k.add(soft(W - 0.1, 0.4, D - 0.1, { r: 0.08 }), sheet, 0, 0.22, 0.02);
  k.add(soft(W - 0.06, 0.45, 0.2, { r: 0.08 }), sheet, 0, 0.6, -D / 2 + 0.14, -0.1);
  k.add(drape(W - 0.12, D - 0.16, 0.45, { thick: 0.015, folds: 0.03, seed: 19, sides: { l: true, r: true, f: true, b: true } }), sheet, 0, 0.84, -0.02, -0.05);
  k.add(drape(W - 0.1, D - 0.2, 0.42, { thick: 0.015, folds: 0.025, seed: 23, sides: { l: true, r: true, f: true, b: false } }), sheet, 0, 0.44, 0.08);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(sphere(0.045, 12, 8), MAT.dirty(WOOD('walnut'), 0.8), sx * (W / 2 - 0.1), 0.04, sz * (D / 2 - 0.1));
  debris(k, w, d, 3, 91);
  const g = k.build();
  return finish(g, slot, { w: 0.95, d: 0.95, h: 1.0 }, { footprint: [W, D] });
}

// =====================================================================
// READING SIDE TABLE
// =====================================================================
function stTripod(ctx, slot) {
  const { w, d, h } = dims(slot, 0.55, 0.55, 0.6);
  const k = new Kit();
  const wood = WOOD('walnut', 'gloss');
  const r = Math.min(w, d) / 2 - 0.01;
  k.add(cyl(r, r, 0.028, 56), wood, 0, h - 0.014, 0);
  k.add(torus(r - 0.004, 0.012, 8, 64), wood, 0, h - 0.024, 0, PI / 2);
  k.add(cyl(r - 0.045, r - 0.045, 0.003, 56), leather(0x2f4a3a), 0, h + 0.0015, 0);
  k.add(torus(r - 0.05, 0.0018, 4, 64), MAT.metal('gold'), 0, h + 0.003, 0, PI / 2);
  // turned column and three cabriole-style legs
  k.add(lathe([[0, 0.14], [0.05, 0.14], [0.055, 0.17], [0.035, 0.22], [0.045, 0.3], [0.028, 0.4], [0.03, h * 0.82], [0.045, h * 0.88], [0.04, h - 0.03], [0, h - 0.03]], 24), wood, 0, 0, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    k.add(taperTube([[0.03, 0.22, 0], [0.09, 0.16, 0], [0.16, 0.07, 0], [0.22, 0.012, 0], [0.24, 0, 0]], 0.026, 0.012, 24, 10), wood, 0, 0, 0, 0, a, 0);
  }
  // whisky decanter, tumbler, book
  decanter(k, -0.09, h + 0.003, -0.06, 0.9);
  tumbler(k, 0.11, h + 0.003, -0.04);
  bookStack(k, 0.04, h + 0.003, 0.11, 1, 13, 0.4);
  const g = k.build();
  return finish(g, slot, { w: 0.55, d: 0.55, h: 0.6 }, { footprint: [r * 2, r * 2] });
}
function stCTable(ctx, slot) {
  const { w, d, h } = dims(slot, 0.55, 0.55, 0.6);
  const k = new Kit();
  const steel = MAT.metal('blackSteel'), oak = WOOD('oak', 'satin');
  const r = Math.min(w, d) / 2 - 0.02;
  // C-frame: base plate, upright, top arm, round oak top
  k.add(extrude(roundRect(w * 0.82, d * 0.6, 0.06), 0.014, 0.003), steel, 0, 0.007, 0, -PI / 2);
  k.add(rbox(0.035, h - 0.05, d * 0.5, 0.008), steel, -w / 2 + 0.07, (h - 0.05) / 2 + 0.01, 0);
  k.add(rbox(w * 0.45, 0.02, d * 0.5, 0.006), steel, -w / 2 + 0.07 + w * 0.22, h - 0.04, 0);
  k.add(cyl(r, r, 0.026, 56), oak, 0.02, h - 0.013, 0);
  k.add(cyl(r - 0.004, r - 0.004, 0.006, 56), MAT.metal('brass'), 0.02, h - 0.029, 0);
  cupSaucer(k, 0.06, h, 0.06);
  k.add(rbox(0.21, 0.008, 0.28, 0.002), MAT.paint(0xd8d2c4, { gloss: 0.3 }), -0.04, h + 0.004, -0.06, 0, 0.35, 0);
  k.add(box(0.2, 0.002, 0.27), paperMat(), -0.04, h + 0.0092, -0.06, 0, 0.35, 0);
  const g = k.build();
  return finish(g, slot, { w: 0.55, d: 0.55, h: 0.6 }, { footprint: [w * 0.82, d * 0.6] });
}
function stOnyx(ctx, slot) {
  const { w, d, h } = dims(slot, 0.55, 0.55, 0.6);
  const k = new Kit();
  const onyx = MAT.marble('onyx'), bronze = MAT.metal('bronze');
  const r = Math.min(w, d) / 2 - 0.02;
  k.add(lathe([[0, 0], [r * 0.82, 0], [r * 0.84, 0.02], [r * 0.7, h * 0.45], [r * 0.84, h - 0.04], [r * 0.82, h - 0.03], [0, h - 0.03]], 48), onyx, 0, 0, 0);
  k.add(cyl(r * 0.86, r * 0.88, 0.02, 48), bronze, 0, 0.01, 0);
  k.add(cyl(r, r, 0.03, 56), bronze, 0, h - 0.015, 0);
  k.add(cyl(r - 0.02, r - 0.02, 0.004, 56), MAT.glass({ tint: 0x6e5a48, opacity: 0.6 }), 0, h + 0.002, 0);
  // decor: bronze candle hurricane, small vessel, book
  k.add(lathe([[0, 0], [0.05, 0], [0.055, 0.012], [0.05, 0.02], [0, 0.02]], 28), bronze, -0.08, h, -0.06);
  k.add(cyl(0.035, 0.035, 0.09, 24), MAT.paint(0xf3eee4, { gloss: 0.2 }), -0.08, h + 0.065, -0.06);
  k.add(cyl(0.055, 0.055, 0.16, 32, true), MAT.glass({ tint: 0xf0ece3, opacity: 0.25 }), -0.08, h + 0.1, -0.06);
  smallVase(k, MAT.ceramic(0x2d2f31), 0.11, h, -0.03, 0.8);
  bookStack(k, 0.03, h, 0.11, 2, 27, -0.3);
  const g = k.build();
  return finish(g, slot, { w: 0.55, d: 0.55, h: 0.6 }, { footprint: [r * 2, r * 2] });
}
function stDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 0.55, 0.55, 0.6);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('walnut'), 0.85);
  const r = Math.min(w, d) / 2 - 0.02;
  k.add(cyl(0.03, 0.035, h - 0.1, 12), wood, 0.02, (h - 0.1) / 2 + 0.04, 0, 0, 0, 0.07);
  k.add(cyl(r, r, 0.025, 40), wood, 0.05, h - 0.06, 0, 0.12, 0, 0.08);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU;
    if (i === 2) { k.add(box(0.2, 0.025, 0.03), wood, 0.12, 0.012, 0.16, 0, 0.8, 0); continue; }
    k.add(taperTube([[0.03, 0.16, 0], [0.12, 0.06, 0], [0.2, 0, 0]], 0.022, 0.012, 16, 8), wood, 0, 0, 0, 0, a, 0);
  }
  tumbler(k, -0.12, 0, 0.14, 1, false);
  dustTop(k, r * 1.6, r * 1.6, h - 0.045, 0.05);
  debris(k, w, d, 2, 97);
  const g = k.build();
  return finish(g, slot, { w: 0.55, d: 0.55, h: 0.6 }, { footprint: [w * 0.8, d * 0.8] });
}

// =====================================================================
// LIBRARY GLOBE (canvas map texture, cached; slow idle spin)
// =====================================================================
const CONTINENTS = [
  [-100, 47, 26, 16, 40], [-105, 25, 10, 8, 10], [-62, -15, 13, 20, 34], [15, 50, 14, 8, 18], [20, 5, 17, 22, 40],
  [45, 24, 8, 7, 8], [90, 48, 38, 14, 50], [105, 20, 12, 10, 14], [135, -25, 13, 8, 16], [-42, 72, 12, 7, 10],
  [140, 37, 3, 6, 4], [-2, 54, 2, 4, 3], [47, -19, 3, 6, 3], [0, -80, 180, 5, 40],
];
const _globe = new Map();
function globeMaterial(kind) {
  if (_globe.has(kind)) return _globe.get(kind);
  const pal = kind === 'modern'
    ? { sea: '#1c3a57', sea2: '#2a5578', land: '#e4d6b2', edge: '#b9a47a', line: 'rgba(255,255,255,0.18)' }
    : { sea: '#cdb98d', sea2: '#d8c7a0', land: '#9a7a4a', edge: '#6e5432', line: 'rgba(80,55,30,0.35)' };
  let tex = null;
  if (typeof document !== 'undefined') {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const g = cv.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, pal.sea2); grd.addColorStop(0.5, pal.sea); grd.addColorStop(1, pal.sea2);
    g.fillStyle = grd; g.fillRect(0, 0, 1024, 512);
    const X = (lon) => ((lon + 180) / 360) * 1024, Y = (lat) => ((90 - lat) / 180) * 512;
    for (const pass of [0, 1]) {
      g.fillStyle = pass ? pal.land : pal.edge;
      for (const [lon, lat, sl, sa, n] of CONTINENTS) {
        const Rc = rand(Math.round(lon * 7 + lat * 13 + 999));
        for (let i = 0; i < n; i++) {
          const x = X(lon + (Rc() - 0.5) * 2 * sl), y = Y(lat + (Rc() - 0.5) * 2 * sa);
          const rr = (6 + Rc() * 16) * (pass ? 1 : 1.18);
          g.beginPath(); g.ellipse(x, y, rr * 1.2, rr, Rc() * PI, 0, TAU); g.fill();
        }
      }
    }
    g.strokeStyle = pal.line; g.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += 30) { g.beginPath(); g.moveTo(X(lon), 0); g.lineTo(X(lon), 512); g.stroke(); }
    for (let lat = -60; lat <= 60; lat += 30) { g.beginPath(); g.moveTo(0, Y(lat)); g.lineTo(1024, Y(lat)); g.stroke(); }
    g.lineWidth = 2; g.beginPath(); g.moveTo(0, Y(0)); g.lineTo(1024, Y(0)); g.stroke();
    if (kind !== 'modern') { // aged vignette
      g.fillStyle = 'rgba(90,60,30,0.08)';
      const Rn = rand(7);
      for (let i = 0; i < 260; i++) { g.beginPath(); g.arc(Rn() * 1024, Rn() * 512, 2 + Rn() * 10, 0, TAU); g.fill(); }
    }
    tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
  }
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: kind === 'modern' ? 0.2 : 0.5, metalness: 0 });
  m.userData.globeTex = tex;
  _globe.set(kind, m);
  return m;
}
const globeGeo = (r) => new THREE.SphereGeometry(r, 48, 32); // keep equirect UVs
const TILT = 0.41; // 23.4 degrees
function spinner(obj, speed) { return (dt) => { obj.rotation.y += dt * speed; }; }

function globeAntique(ctx, slot) {
  const { w, d, h } = dims(slot, 0.7, 0.7, 1.1);
  const k = new Kit();
  const wood = WOOD('walnut', 'gloss'), brass = MAT.metal('brass');
  const R = 0.24, cy = Math.min(h - R - 0.04, 0.8);
  // horizon ring (flat walnut annulus with a paper calendar band)
  k.add(lathe([[R + 0.025, 0], [R + 0.075, 0], [R + 0.075, 0.025], [R + 0.025, 0.025], [R + 0.025, 0]], 64), wood, 0, cy - 0.0125, 0);
  k.add(lathe([[R + 0.03, 0], [R + 0.07, 0], [R + 0.07, 0.002], [R + 0.03, 0.002], [R + 0.03, 0]], 64), paperMat(), 0, cy + 0.0125, 0);
  // three cabriole legs, stretchers and a compass rose
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + PI / 2;
    k.add(taperTube([[R + 0.05, cy - 0.01, 0], [R + 0.035, cy - 0.2, 0], [R + 0.08, cy - 0.45, 0], [R + 0.13, 0.1, 0], [R + 0.12, 0, 0]], 0.03, 0.018, 32, 10), wood, 0, 0, 0, 0, a, 0);
    k.add(rbox(R + 0.11, 0.025, 0.03, 0.006), wood, Math.cos(-a) * (R + 0.11) / 2, 0.2, Math.sin(-a) * (R + 0.11) / 2, 0, a, 0);
  }
  k.add(cyl(0.07, 0.07, 0.02, 32), wood, 0, 0.2, 0);
  k.add(cyl(0.05, 0.05, 0.004, 32), brass, 0, 0.212, 0);
  // tilted brass meridian with the spinning globe
  const piv = k.pivot(0, cy, 0);
  piv.rotation.z = TILT;
  k.mesh(torus(R + 0.014, 0.007, 8, 72), brass, 0, 0, 0, 0, 0, 0, piv);
  k.mesh(cyl(0.004, 0.004, 2 * R + 0.05, 8), brass, 0, 0, 0, 0, 0, 0, piv);
  const globe = k.mesh(globeGeo(R), globeMaterial('antique'), 0, 0, 0, 0, 0, 0, piv);
  k.add(lathe([[0, 0], [0.03, 0], [0.04, 0.03], [0.02, 0.06], [0, 0.065]], 16), brass, 0, cy - R - 0.11, 0);
  const g = k.build();
  return finish(g, slot, { w: 0.7, d: 0.7, h: 1.1 }, { footprint: [Math.min(w, 0.7) * 0.8, Math.min(d, 0.7) * 0.8], parts: { globe }, animate: spinner(globe, 0.12) });
}
function globeIlluminated(ctx, slot) {
  const { h } = dims(slot, 0.7, 0.7, 1.1);
  const k = new Kit();
  const steel = MAT.metal('blackSteel'), brass = MAT.metal('brass');
  const R = 0.21, cy = Math.min(h - R - 0.05, 0.84);
  k.add(lathe([[0, 0], [0.17, 0], [0.175, 0.012], [0.16, 0.03], [0, 0.032]], 48), steel, 0, 0, 0);
  k.add(cyl(0.014, 0.018, cy - R - 0.06, 16), steel, 0, 0.03 + (cy - R - 0.06) / 2, 0);
  k.add(sphere(0.02, 12, 10), brass, 0, cy - R - 0.035, 0);
  // half meridian arc on the west side holding the poles
  k.add(torus(R + 0.03, 0.007, 8, 48, PI), brass, 0, cy, 0, 0, 0, PI / 2);
  for (const s of [-1, 1]) k.add(cyl(0.005, 0.005, 0.04, 8), brass, 0, cy + s * (R + 0.015), 0);
  // glowing globe (emissive map, registered as a fixture)
  const base = globeMaterial('modern');
  const mat = new THREE.MeshStandardMaterial({ map: base.map, emissiveMap: base.map, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.25 });
  const globe = k.mesh(globeGeo(R), mat, 0, cy, 0);
  globe.castShadow = false;
  const g = k.build();
  return finish(g, slot, { w: 0.7, d: 0.7, h: 1.1 }, {
    footprint: [0.36, 0.36], parts: { globe }, animate: spinner(globe, 0.18),
    fixtures: [fixture(0, cy, 0.05, [mat], 1.0, 3, 0xfff0d8)],
  });
}
function globeArmillary(ctx, slot) {
  const { h } = dims(slot, 0.7, 0.7, 1.1);
  const k = new Kit();
  const brass = MAT.metal('brass'), gold = MAT.metal('gold'), bronze = MAT.metal('bronze');
  const R = 0.19, cy = Math.min(h - R - 0.04, 0.87);
  // Nero marble plinth with a bronze cap and turned brass stem
  const ph = cy - R - 0.16;
  k.add(rbox(0.3, ph, 0.3, 0.01), MAT.marble('nero'), 0, ph / 2, 0);
  k.add(rbox(0.34, 0.025, 0.34, 0.006), bronze, 0, ph + 0.0125, 0);
  k.add(rbox(0.34, 0.025, 0.34, 0.006), bronze, 0, 0.0125, 0);
  k.add(lathe([[0, 0], [0.06, 0], [0.06, 0.02], [0.025, 0.05], [0.018, 0.1], [0.03, 0.12], [0.012, 0.135], [0, 0.135]], 28), brass, 0, ph + 0.025, 0);
  // horizon ring fixed on two struts; the armillary cage spins inside it
  k.add(torus(R + 0.03, 0.008, 8, 72), gold, 0, cy, 0, PI / 2);
  for (const s of [-1, 1]) k.add(tube([[s * 0.02, ph + 0.15, 0], [s * (R * 0.7), cy - R * 0.6, 0], [s * (R + 0.03), cy, 0]], 0.006, 16, 6), brass);
  const piv = k.pivot(0, cy, 0);
  const cage = new THREE.Group();
  cage.rotation.z = TILT;
  piv.add(cage);
  const rk = new Kit();
  rk.add(torus(R, 0.006, 8, 72), brass, 0, 0, 0);                  // meridian
  rk.add(torus(R, 0.006, 8, 72), brass, 0, 0, 0, 0, PI / 2, 0);    // colure
  rk.add(torus(R, 0.006, 8, 72), brass, 0, 0, 0, PI / 2);          // equator
  rk.add(torus(R * 0.92, 0.004, 6, 64), brass, 0, R * 0.4, 0, PI / 2); // tropics
  rk.add(torus(R * 0.92, 0.004, 6, 64), brass, 0, -R * 0.4, 0, PI / 2);
  rk.add(torus(R * 0.98, 0.012, 6, 72), gold, 0, 0, 0, PI / 2 - TILT);  // ecliptic band
  rk.add(cyl(0.004, 0.004, 2 * R + 0.08, 8), brass, 0, 0, 0);
  for (const s of [-1, 1]) rk.add(sphere(0.012, 10, 8), gold, 0, s * (R + 0.04), 0);
  cage.add(rk.build());
  const core = new THREE.Mesh(globeGeo(0.05), globeMaterial('antique'));
  core.castShadow = true;
  cage.add(core);
  const g = k.build();
  return finish(g, slot, { w: 0.7, d: 0.7, h: 1.1 }, { footprint: [0.36, 0.36], parts: { globe: piv }, animate: spinner(piv, 0.08) });
}
function globeDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 0.7, 0.7, 1.1);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('walnut'), 0.85), brass = MAT.dirty(MAT.metal('brass'), 0.9);
  const R = 0.24, cy = Math.min(h - R - 0.04, 0.8) - 0.05;
  k.add(lathe([[R + 0.025, 0], [R + 0.075, 0], [R + 0.075, 0.025], [R + 0.025, 0.025], [R + 0.025, 0]], 48), wood, 0.02, cy, 0, 0.1, 0, 0.12);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + PI / 2;
    if (i === 1) { k.add(box(0.04, 0.4, 0.04), wood, 0.2, 0.03, 0.2, 0, 0.6, PI / 2 - 0.1); continue; }
    k.add(taperTube([[R + 0.05, cy, 0], [R + 0.04, cy - 0.3, 0], [R + 0.12, 0, 0]], 0.028, 0.018, 20, 8), wood, 0, 0, 0, 0, a, 0);
  }
  // the globe has dropped out of a broken meridian onto the floor
  k.add(torus(R + 0.014, 0.007, 8, 48, PI * 1.2), brass, 0, cy + 0.02, 0, 0.3, 0, TILT);
  const gm = k.mesh(globeGeo(R * 0.92), MAT.dirty(globeMaterial('antique'), 0.75), -0.12, R * 0.9, 0.08, 0.5, 0.3, 0.9);
  gm.scale.set(1, 0.93, 1);
  debris(k, w, d, 4, 101);
  const g = k.build();
  return finish(g, slot, { w: 0.7, d: 0.7, h: 1.1 }, { footprint: [Math.min(w, 0.7) * 0.8, Math.min(d, 0.7) * 0.8] });
}

// =====================================================================
// STUDY CREDENZA
// =====================================================================
const credUD = (w, d, parts) => ({ footprint: [w, d], parts, anchors: { use: { x: 0, y: 0, z: d / 2 + 0.6, yaw: PI } } });
// n doors across the front, pairs hinged outward. build(dk, cx, dw, dh, left)
function doorRow(k, n, span, dh, y, z, build) {
  const doors = [];
  const dw = span / n - 0.006;
  for (let i = 0; i < n; i++) {
    const xl = -span / 2 + i * (dw + 0.006) + 0.003;
    const left = i % 2 === 0;
    const p = k.pivot(left ? xl : xl + dw, y, z);
    p.userData.openAngle = left ? -1.6 : 1.6;
    const dk = new Kit();
    build(dk, left ? dw / 2 : -dw / 2, dw, dh, left);
    p.add(dk.build());
    doors.push(p);
  }
  return doors;
}

function credClassic(ctx, slot) {
  const { w, d } = dims(slot, 1.8, 0.5, 0.95);
  const k = new Kit();
  const wood = WOOD('walnut', 'satin'), brass = MAT.metal('brass');
  const bt = 0.77, foot = 0.1;
  // bracket feet, plinth moulding, carcass, top with tooled leather
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(extrude([[0, 0], [0.12, 0], [0.12, 0.02], [0.05, 0.03], [0.02, 0.1], [0, 0.1]], 0.05, 0.004), wood, sx * (w / 2 - 0.02), 0, sz * (d / 2 - 0.04), 0, sx > 0 ? PI : 0, 0);
  k.add(rbox(w, 0.05, d, 0.008), wood, 0, foot + 0.025, 0);
  k.add(rbox(w - 0.03, bt - foot - 0.08, d - 0.04, 0.006), WOOD('walnut', 'matte'), 0, foot + 0.05 + (bt - foot - 0.08) / 2, -0.01);
  k.add(rbox(w + 0.02, 0.035, d + 0.02, 0.008), wood, 0, bt - 0.0175, 0);
  k.add(box(w - 0.14, 0.003, d - 0.12), leather(0x2f4a3a), 0, bt + 0.0015, 0);
  k.add(rbox(w, 0.03, d - 0.02, 0.006), wood, 0, bt - 0.05, 0);
  const span = w - 0.08, dh = bt - foot - 0.15;
  const doors = doorRow(k, 4, span, dh, foot + 0.05 + 0.035 + dh / 2, d / 2 - 0.03 + 0.011, (dk, cx, dw, h2, left) => {
    panelDoor(dk, dw, h2, 0.022, wood, cx, 0, 0, 0, 0.05);
    knob(dk, brass, left ? dw - 0.035 : -dw + 0.035, 0, 0.012);
  });
  // decor: silver tray with decanter and tumblers, books between brass bookends
  k.add(rbox(0.42, 0.012, 0.28, 0.004), MAT.metal('chrome'), -w / 2 + 0.36, bt + 0.006, -0.03);
  decanter(k, -w / 2 + 0.28, bt + 0.012, -0.05, 0.95);
  tumbler(k, -w / 2 + 0.43, bt + 0.012, 0.03, 1, false);
  tumbler(k, -w / 2 + 0.47, bt + 0.012, -0.07, 1, false);
  const shelves = [{ x0: 0.15, x1: 0.6, y: bt + 0.003, z: -0.04, depth: 0.2, maxH: 0.2 }];
  for (const x of [0.13, 0.62]) k.add(rbox(0.02, 0.15, 0.12, 0.003), brass, x, bt + 0.078, -0.04);
  k.group.add(bookRows(shelves, 71, { gaps: false }));
  const g = k.build();
  return finish(g, slot, { w: 1.8, d: 0.5, h: 0.95 }, credUD(w, d, { doors, door: doors[0] }));
}
function credModern(ctx, slot) {
  const { w, d } = dims(slot, 1.8, 0.5, 0.95);
  const k = new Kit();
  const wal = WOOD('walnut', 'satin'), steel = MAT.metal('blackSteel');
  const bt = 0.76, legH = 0.2;
  // steel frame base
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.025, legH, 0.025, 0.004), steel, sx * (w / 2 - 0.05), legH / 2, sz * (d / 2 - 0.05));
  for (const sz of [-1, 1]) k.add(rbox(w - 0.08, 0.025, 0.025, 0.004), steel, 0, legH - 0.0125, sz * (d / 2 - 0.05));
  for (const sx of [-1, 1]) k.add(rbox(0.025, 0.025, d - 0.1, 0.004), steel, sx * (w / 2 - 0.05), legH - 0.0125, 0);
  // walnut box with vertical slatted doors
  k.add(rbox(w, bt - legH, d, 0.01), wal, 0, legH + (bt - legH) / 2, 0);
  const span = w - 0.04, dh = bt - legH - 0.05;
  const doors = doorRow(k, 4, span, dh, legH + (bt - legH) / 2, d / 2 + 0.008, (dk, cx, dw, h2) => {
    dk.add(box(dw, h2, 0.01), MAT.paint(0x1a1512, { gloss: 0.2 }), cx, 0, -0.004);
    const n = Math.floor(dw / 0.034);
    const slat = rbox(0.024, h2, 0.016, 0.004);
    for (let j = 0; j < n; j++) dk.add(slat, wal, cx - dw / 2 + 0.017 + j * (dw - 0.034) / Math.max(1, n - 1), 0, 0.004);
  });
  // decor: tall vase, sphere, books
  smallVase(k, MAT.ceramic(0xe9e4da), -w / 2 + 0.25, bt, -0.04, 1.0);
  k.add(sphere(0.06, 24, 16), MAT.ceramic(0x2d2f31), -w / 2 + 0.42, bt + 0.06, 0.0);
  bookStack(k, w / 2 - 0.35, bt, -0.02, 3, 33, 0.15);
  k.add(rbox(0.09, 0.09, 0.09, 0.01), MAT.marble('travertine'), w / 2 - 0.35, bt + 0.17, -0.02);
  const g = k.build();
  return finish(g, slot, { w: 1.8, d: 0.5, h: 0.95 }, credUD(w, d, { doors, door: doors[0] }));
}
function credPremium(ctx, slot) {
  const { w, d } = dims(slot, 1.8, 0.5, 0.95);
  const k = new Kit();
  const trav = MAT.marble('travertine'), bronze = MAT.metal('bronze');
  const bt = 0.775, plinth = 0.1;
  k.add(rbox(w - 0.1, plinth, d - 0.1, 0.006), bronze, 0, plinth / 2, -0.01);
  k.add(rbox(w - 0.04, bt - plinth - 0.035, d - 0.04, 0.006), trav, 0, plinth + (bt - plinth - 0.035) / 2, -0.01);
  k.add(extrude(roundRect(w, d, 0.03), 0.035, 0.008), MAT.marble('calacatta'), 0, bt - 0.0175, 0, -PI / 2);
  const span = w - 0.06, dh = bt - plinth - 0.06;
  const fl = cyl(0.012, 0.012, dh - 0.03, 10);
  const doors = doorRow(k, 4, span, dh, plinth + (bt - plinth - 0.035) / 2, d / 2 - 0.03 + 0.012, (dk, cx, dw, h2, left) => {
    dk.add(rbox(dw, h2, 0.02, 0.004), trav, cx, 0, 0);
    const n = Math.floor(dw / 0.032);
    for (let j = 0; j < n; j++) dk.add(fl, trav, cx - dw / 2 + 0.016 + j * (dw - 0.032) / Math.max(1, n - 1), 0, 0.008);
    dk.add(torus(0.025, 0.004, 8, 32), bronze, left ? dw - 0.05 : -dw + 0.05, 0.02, 0.026);
  });
  // decor: bronze ring sculpture on a block, small vessel, book stack
  k.add(rbox(0.1, 0.04, 0.1, 0.006), MAT.marble('nero'), -w / 2 + 0.3, bt + 0.02, -0.04);
  k.add(torus(0.075, 0.016, 12, 48), bronze, -w / 2 + 0.3, bt + 0.13, -0.04);
  smallVase(k, MAT.ceramic(0x2d2f31), -w / 2 + 0.5, bt, 0.0, 0.85);
  bookStack(k, w / 2 - 0.3, bt, -0.02, 2, 37, -0.1);
  const g = k.build();
  return finish(g, slot, { w: 1.8, d: 0.5, h: 0.95 }, credUD(w, d, { doors, door: doors[0] }));
}
function credDamaged(ctx, slot) {
  const { w, d } = dims(slot, 1.8, 0.5, 0.95);
  const k = new Kit();
  const wood = MAT.dirty(WOOD('oak'), 0.85), sheet = MAT.dirty(MAT.fabric(0xd9d2c3, { weave: 'linen' }), 0.75);
  const bt = 0.74;
  k.add(rbox(w - 0.04, bt - 0.1, d - 0.04, 0.006), wood, 0, 0.1 + (bt - 0.1) / 2, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(box(0.05, 0.1, 0.05), wood, sx * (w / 2 - 0.06), 0.05, sz * (d / 2 - 0.06));
  // dust sheet over most of it, one corner exposed
  k.add(drape(w * 0.75, d - 0.02, 0.55, { thick: 0.012, folds: 0.03, seed: 29, sides: { l: true, r: false, f: true, b: true } }), sheet, -w * 0.125 + 0.0, bt + 0.006, 0);
  k.add(rbox(0.3, 0.012, 0.2, 0.003), MAT.dirty(paperMat(), 0.5), w / 2 - 0.25, bt + 0.006, 0.02, 0, 0.3, 0);
  dustTop(k, w * 0.25, d - 0.06, bt, w / 2 - w * 0.125);
  debris(k, w, d + 0.4, 5, 107);
  const g = k.build();
  return finish(g, slot, { w: 1.8, d: 0.5, h: 0.95 }, { footprint: [w, d] });
}

// =====================================================================
export default {
  desk: {
    label: 'Desk',
    damaged: deskDamaged,
    options: [
      { id: 'desk-partners', name: 'Library Partners Desk', style: 'Classic', theme: 'classic', material: 'Walnut, tooled leather, brass', color: 'Walnut & green', colorHex: '#2f4a3a',
        description: 'A twin-pedestal walnut partners desk with a gilt-tooled leather top and a green-glass banker\'s lamp.', variants: DESK_CLASSIC_V, build: deskClassic },
      { id: 'desk-cantilever', name: 'Cantilever Slab Desk', style: 'Modern', theme: 'modern', material: 'Solid walnut, black steel, aluminium', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A solid slab on a waterfall leg and steel sled with a floating drawer and a 27-inch display.', variants: DESK_MODERN_V, build: deskModern },
      { id: 'desk-executive', name: 'Marble Executive Desk', style: 'Luxury', theme: 'contemporary', material: 'Marble, fluted bronze, nappa leather', color: 'Calacatta', colorHex: '#f3efe6',
        description: 'A marble slab on fluted bronze columns with a stitched leather drawer pod and a curved ultrawide screen.', variants: DESK_PREMIUM_V, build: deskPremium },
    ],
  },
  deskChair: {
    label: 'Desk chair',
    damaged: chairDamaged,
    options: [
      { id: 'dchair-captain', name: 'Tufted Captain\'s Chair', style: 'Classic', theme: 'classic', material: 'Buttoned leather, walnut, brass', color: 'Oxblood', colorHex: '#5a1f1c',
        description: 'A swivelling barrel-back captain\'s chair in buttoned leather with brass nailheads.', variants: CHAIR_CLASSIC_V, build: chairClassic },
      { id: 'dchair-mesh', name: 'Ergonomic Mesh Chair', style: 'Modern', theme: 'modern', material: 'Woven mesh, aluminium', color: 'Graphite', colorHex: '#2b2d30',
        description: 'A breathable framed-mesh task chair with lumbar support, headrest and adjustable arms.', variants: CHAIR_MODERN_V, build: chairModern },
      { id: 'dchair-executive', name: 'Channel High-Back', style: 'Luxury', theme: 'contemporary', material: 'Nappa leather, polished chrome', color: 'Ivory', colorHex: '#e9e1d2',
        description: 'Channel-quilted nappa on a polished base with chrome loop arms and a pillow headrest.', variants: CHAIR_PREMIUM_V, build: chairPremium },
    ],
  },
  bookcase: {
    label: 'Bookcase',
    damaged: bookcaseDamaged,
    options: [
      { id: 'bookcase-georgian', name: 'Georgian Library Bookcase', style: 'Classic', theme: 'classic', material: 'Walnut, brass', color: 'Walnut', colorHex: '#6b4a32',
        description: 'Fluted pilasters and a stepped cornice over panelled cupboards and four rows of leather-bound books.', build: bookcaseClassic },
      { id: 'bookcase-grid', name: 'Steel Grid Shelving', style: 'Modern', theme: 'modern', material: 'Black steel, oak, leather', color: 'Black & oak', colorHex: '#2a2a2c',
        description: 'A slender black steel grid with oak shelves, deep drawers and curated objects among the books.', build: bookcaseModern },
      { id: 'bookcase-backlit', name: 'Backlit Fluted Library', style: 'Luxury', theme: 'contemporary', material: 'Fluted walnut, bronze, leather', color: 'Walnut & bronze', colorHex: '#5b4030',
        description: 'Warm LED-lit shelves with bronze nosings against a leather back over fluted walnut cupboards.', build: bookcasePremium },
    ],
  },
  readingChair: {
    label: 'Reading chair',
    damaged: rcDamaged,
    options: [
      { id: 'reading-club', name: 'Chesterfield Club Chair', style: 'Classic', theme: 'classic', material: 'Buttoned leather, walnut', color: 'Oxblood', colorHex: '#5a1f1c',
        description: 'A deep-buttoned leather club chair with rolled arms, nailhead scrolls and bun feet.', variants: CLUB_V, build: rcClub },
      { id: 'reading-danish', name: 'Danish Teak Lounger', style: 'Modern', theme: 'warm', material: 'Solid teak, wool', color: 'Mustard', colorHex: '#c2913c',
        description: 'An open-armed teak lounge chair with sculpted arms and loose wool cushions.', variants: DANISH_V, build: rcDanish },
      { id: 'reading-cocoon', name: 'Cocoon Swivel Chair', style: 'Contemporary', theme: 'contemporary', material: 'Boucle, bronze', color: 'Ivory', colorHex: '#efe9dd',
        description: 'A wraparound boucle cocoon that swivels on a bronze disc base.', variants: COCOON_V, build: rcCocoon },
    ],
  },
  readingTable: {
    label: 'Side table',
    damaged: stDamaged,
    options: [
      { id: 'rtable-tripod', name: 'Tripod Wine Table', style: 'Classic', theme: 'classic', material: 'Turned walnut, tooled leather', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A turned walnut tripod table with a leather inset, set with a crystal decanter.', build: stTripod },
      { id: 'rtable-c', name: 'Steel C-Table', style: 'Modern', theme: 'modern', material: 'Black steel, oak, brass', color: 'Black & oak', colorHex: '#2a2a2c',
        description: 'A cantilevered C-frame table that slides over the chair arm, oak top with a brass edge.', build: stCTable },
      { id: 'rtable-onyx', name: 'Honey Onyx Pedestal', style: 'Luxury', theme: 'contemporary', material: 'Honey onyx, bronze, glass', color: 'Honey', colorHex: '#d9a95a',
        description: 'A waisted honey-onyx pedestal capped in bronze with a smoked glass top.', build: stOnyx },
    ],
  },
  libraryGlobe: {
    label: 'Library globe',
    damaged: globeDamaged,
    options: [
      { id: 'globe-antique', name: 'Antique Floor Globe', style: 'Classic', theme: 'classic', material: 'Walnut tripod, brass meridian', color: 'Parchment', colorHex: '#cdb98d',
        description: 'A parchment globe in a brass meridian on a carved walnut tripod stand.', build: globeAntique },
      { id: 'globe-illuminated', name: 'Illuminated Glass Globe', style: 'Modern', theme: 'modern', material: 'Glass, black steel, brass', color: 'Deep blue', colorHex: '#1c3a57',
        description: 'A softly glowing glass globe on a slender steel stem with a brass half meridian.', build: globeIlluminated },
      { id: 'globe-armillary', name: 'Brass Armillary Sphere', style: 'Luxury', theme: 'contemporary', material: 'Brass, gold, Nero marble', color: 'Brass', colorHex: '#c9a45a',
        description: 'A slowly turning brass armillary sphere on a Nero Marquina plinth.', build: globeArmillary },
    ],
  },
  studyCredenza: {
    label: 'Credenza',
    damaged: credDamaged,
    options: [
      { id: 'credenza-library', name: 'Library Cabinet', style: 'Classic', theme: 'classic', material: 'Walnut, leather, brass', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A walnut cabinet on bracket feet with four panelled doors and a leather top for the decanter tray.', build: credClassic },
      { id: 'credenza-slatted', name: 'Slatted Walnut Credenza', style: 'Modern', theme: 'modern', material: 'Walnut, black steel', color: 'Walnut', colorHex: '#6b4a32',
        description: 'Vertical walnut slat doors on a slim black steel frame.', build: credModern },
      { id: 'credenza-travertine', name: 'Fluted Travertine Console', style: 'Luxury', theme: 'contemporary', material: 'Travertine, Calacatta, bronze', color: 'Travertine', colorHex: '#d9c7a6',
        description: 'Fluted travertine doors under a Calacatta top on a recessed bronze plinth.', build: credPremium },
    ],
  },
};

