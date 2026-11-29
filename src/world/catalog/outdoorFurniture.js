// FURN-C: outdoor furniture for the sky balcony, garden terraces and the river
// (lounge sets, dining, daybed, lanterns, planters, pergola, swing, benches,
// fire pit, dock fishing chair, telescope). Builders follow docs/ARCHITECTURE.md
// §8: origin on the ground at the item centre, front facing +Z, sized to
// slot.size. Geometry helpers come from the shared kit in ./bedroom.js.
import {
  Kit, soft, rbox, box, cyl, sphere, torus, lathe, extrude, roundRect,
  dims, finish, pickVariant, hex, dustTop, debris, foliage, flowers,
  PI, TAU, THREE, MAT, rand,
} from './bedroom.js';
import { metreUV } from '../../render/matlib.js';

// ------------------------------------------------------------------ materials
const teak = () => MAT.wood('teak');
const oldWood = () => MAT.wood('weathered', { finish: 'matte' });
const rotWood = () => MAT.dirty(MAT.wood('weathered', { finish: 'matte' }), 0.8);
const powder = (c = 0x2a2b2d) => MAT.paint(c, { gloss: 0.35 });
const rust = (k = 'blackSteel') => MAT.dirty(MAT.metal(k), 0.9);
const rope = (c = 0xcbbd9e) => MAT.fabric(c, { weave: 'wool' });
const cushionMat = (c) => MAT.fabric(c, { weave: 'linen' });
const torn = (c = 0x9a9384) => MAT.dirty(MAT.fabric(c, { weave: 'linen' }), 0.85);
const foam = () => MAT.dirty(MAT.plastic(0xd9c98a, { gloss: 0 }), 0.5);
const glow = (c = 0xffb35c, i = 2.4) => MAT.emissive(c, i);

const CUSHION_VARIANTS = [
  { id: 'sand', name: 'Sand linen', swatch: '#d8ccb4' },
  { id: 'white', name: 'Ivory', swatch: '#efebe2' },
  { id: 'slate', name: 'Slate grey', swatch: '#6d7276' },
  { id: 'terracotta', name: 'Terracotta', swatch: '#b8673f' },
];
const cushColor = (variants, id, def) => hex(pickVariant(variants, id)?.swatch || def);

// ------------------------------------------------------------------ small helpers
// Tube along points using a centripetal Catmull-Rom (no overshoot at tight
// corners next to long straight runs, e.g. piping loops).
function tube(pts, r, segs = 0, rs = 8, closed = false) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'centripetal');
  return metreUV(new THREE.TubeGeometry(curve, segs || Math.max(8, pts.length * 10), r, rs, closed));
}
// Rounded-rectangle loop points (xz plane at y = 0).
function rrPts(w, d, r, n = 4) {
  const pts = [];
  const cs = [[w / 2 - r, d / 2 - r, 0], [-(w / 2 - r), d / 2 - r, PI / 2], [-(w / 2 - r), -(d / 2 - r), PI], [w / 2 - r, -(d / 2 - r), PI * 1.5]];
  for (const [cx, cz, a0] of cs) for (let i = 0; i <= n; i++) {
    const a = a0 + (i / n) * (PI / 2);
    pts.push([cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r]);
  }
  return pts;
}

// Upholstered cushion with piping. Lying: w x h(thick) x d. upright: w x h(tall) x d(thick).
function cushion(k, w, h, d, mat, x, y, z, o = {}) {
  const thick = o.upright ? d : h;
  const r = Math.min(0.05, thick * 0.42);
  const g = soft(w, h, d, { r, puff: o.puff ?? 0.09, warp: o.warp });
  const rx = o.rx || 0, ry = o.ry || 0, rz = o.rz || 0;
  k.add(g, mat, x, y, z, rx, ry, rz);
  if (o.pipe === false) return;
  const pm = o.pipeMat || mat;
  for (const s of [-1, 1]) {
    let loop;
    if (o.upright) {
      loop = tube(rrPts(w - r * 0.35, h - r * 0.35, r * 0.75), 0.0055, 64, 5, true);
      loop.rotateX(PI / 2);
      loop.translate(0, 0, s * (d / 2 - r * 0.32));
    } else {
      loop = tube(rrPts(w - r * 0.35, d - r * 0.35, r * 0.75), 0.0055, 64, 5, true);
      loop.translate(0, s * (h / 2 - r * 0.32), 0);
    }
    k.add(loop, pm, x, y, z, rx, ry, rz);
  }
}

// Throw pillow standing upright, leaning back by `lean`.
function pillow(k, s, mat, x, y, z, lean = 0.3, ry = 0, rz = 0) {
  k.add(soft(s, 0.13, s, { r: 0.05, pinch: 0.32, puff: 0.28 }), mat, x, y, z, PI / 2 - lean, ry, rz);
}

// Position along a backrest tilted back by angle a from a hinge (y0, zb).
const onBack = (y0, zb, a, t, off = 0) => [y0 + t * Math.cos(a) + off * Math.sin(a), zb - t * Math.sin(a) + off * Math.cos(a)];

// Chain of alternating links from p0 to p1 (arrays [x,y,z]).
function chain(k, p0, p1, mat, pitch = 0.034) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1);
  const dir = b.clone().sub(a);
  const len = dir.length();
  dir.normalize();
  const n = Math.max(2, Math.floor(len / pitch));
  const link = torus(0.016, 0.0035, 6, 12);
  link.scale(1, 1.6, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const e = new THREE.Euler();
  for (let i = 0; i < n; i++) {
    const p = a.clone().addScaledVector(dir, (i + 0.5) * (len / n));
    const qi = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i % 2 ? PI / 2 : 0));
    e.setFromQuaternion(qi);
    k.add(link, mat, p.x, p.y, p.z, e.x, e.y, e.z);
  }
}

// A straight stick/rod between two points.
function rod(k, p0, p1, r, mat, seg = 10) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1);
  const dir = b.clone().sub(a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const m = a.add(b).multiplyScalar(0.5);
  k.add(cyl(r, r, len, seg), mat, m.x, m.y, m.z, e.x, e.y, e.z);
}
// Square beam between two points (for frames).
function beam(k, p0, p1, w, h, mat) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1);
  const dir = b.clone().sub(a);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  const e = new THREE.Euler().setFromQuaternion(q);
  const m = a.add(b).multiplyScalar(0.5);
  k.add(rbox(w, len, h, Math.min(w, h) * 0.18), mat, m.x, m.y, m.z, e.x, e.y, e.z);
}

// Rope-wrapped block: a soft core with horizontal rope coils every `pitch`.
function ropeBlock(k, w, h, d, mat, x, y, z, pitch = 0.03) {
  const r = Math.min(0.05, w * 0.4, d * 0.4);
  k.add(soft(w, h, d, { r }), mat, x, y, z);
  const loop = tube(rrPts(w + 0.012, d + 0.012, r + 0.006, 3), 0.0085, 48, 5, true);
  for (let yy = -h / 2 + pitch / 2; yy < h / 2 - 0.005; yy += pitch) k.add(loop, mat, x, y + yy, z);
}

// Woven cord panel in the xy plane (facing +z), w x h, centred at (x, y, z).
function weavePanel(k, w, h, mat, x, y, z, ry = 0, pitch = 0.045) {
  const g = [];
  const nV = Math.max(2, Math.round(w / pitch)), nH = Math.max(2, Math.round(h / pitch));
  for (let i = 0; i <= nV; i++) {
    const xx = -w / 2 + (i / nV) * w, pts = [];
    for (let j = 0; j <= nH; j++) pts.push([xx, -h / 2 + (j / nH) * h, ((i + j) % 2 ? 1 : -1) * 0.006]);
    g.push(tube(pts, 0.005, nH * 3, 5));
  }
  for (let j = 0; j <= nH; j++) {
    const yy = -h / 2 + (j / nH) * h, pts = [];
    for (let i = 0; i <= nV; i++) pts.push([-w / 2 + (i / nV) * w, yy, ((i + j) % 2 ? -1 : 1) * 0.006]);
    g.push(tube(pts, 0.005, nV * 3, 5));
  }
  for (const t of g) k.add(t, mat, x, y, z, 0, ry, 0);
}

// Build a sub-assembly in its own kit and return a positioned group.
function sub(fn, x = 0, y = 0, z = 0, ry = 0) {
  const k = new Kit();
  fn(k);
  const g = k.build();
  g.position.set(x, y, z);
  g.rotation.y = ry;
  return g;
}

// ================================================================== lounge seating
// style: 'classic' (teak slatted), 'modern' (powder-coated aluminium + straps),
// 'rope' (teak plinth + rope-wrapped arms/back), 'damaged' (broken classic).
function loungeSeat(k, style, w, d, h, seats, cm, o = {}) {
  const R = rand(o.seed ?? 11);
  const broken = style === 'damaged';
  const wood = broken ? rotWood() : teak();
  const accent = o.accent ? cushionMat(o.accent) : cm;
  let seatTop = 0.42;
  if (style === 'classic' || broken) {
    const armW = 0.1, armY = 0.6, iw = w - armW * 2;
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - armW / 2);
      for (const zz of [d / 2 - 0.04, -d / 2 + 0.06]) k.add(rbox(0.055, armY, 0.055, 0.008), wood, x, armY / 2, zz);
      if (broken && s > 0) k.add(rbox(armW + 0.02, 0.03, d * 0.7, 0.008), wood, x + 0.05, 0.03, d * 0.2, 0, 0.4, PI / 2.2);
      else k.add(rbox(armW + 0.03, 0.03, d + 0.02, 0.008), wood, x, armY + 0.015, 0.005);
      for (let i = 0; i < 3; i++) if (!broken || R() > 0.35) k.add(rbox(0.024, 0.06, d - 0.1, 0.006), wood, x, 0.14 + i * 0.14, 0);
    }
    k.add(rbox(iw, 0.07, 0.035, 0.008), wood, 0, 0.24, d / 2 - 0.04);
    k.add(rbox(iw, 0.07, 0.035, 0.008), wood, 0, 0.24, -d / 2 + 0.08);
    const n = Math.floor((d - 0.16) / 0.07);
    for (let i = 0; i < n; i++) {
      if (broken && R() < 0.3) continue;
      k.add(rbox(iw, 0.022, 0.052, 0.006), wood, 0, 0.285, -d / 2 + 0.11 + i * 0.07, broken ? (R() - 0.5) * 0.08 : 0);
    }
    // slatted back tilted 0.2 rad
    const a = 0.2, y0 = 0.29, zb = -d / 2 + 0.08, bh = h - y0;
    const backPiece = (geo, x, t) => { const [yy, zz] = onBack(y0, zb, a, t); k.add(geo, wood, x, yy, zz, -a); };
    for (const s of [-1, 1]) backPiece(rbox(0.05, bh, 0.04, 0.008), s * (iw / 2 - 0.025), bh / 2);
    backPiece(rbox(iw, 0.085, 0.035, 0.01), 0, bh - 0.05);
    backPiece(rbox(iw, 0.06, 0.03, 0.008), 0, 0.12);
    const nb = Math.floor((iw - 0.1) / 0.085);
    for (let i = 0; i <= nb; i++) {
      if (broken && R() < 0.35) continue;
      backPiece(rbox(0.045, bh - 0.22, 0.02, 0.006), -iw / 2 + 0.07 + i * ((iw - 0.14) / Math.max(1, nb)), (bh - 0.22) / 2 + 0.15);
    }
    // cushions
    const cw = iw / seats, sd = d - 0.16, zc = 0.04;
    for (let i = 0; i < seats; i++) {
      const x = -iw / 2 + cw * (i + 0.5);
      if (broken) {
        if (i === 0) {
          cushion(k, cw - 0.03, 0.12, sd, cm, x, 0.36, zc, { rz: 0.1, warp: (v) => { if (v.y > 0) v.y -= 0.05 * Math.exp(-((v.x - 0.1) ** 2 + v.z ** 2) / 0.03); } });
          k.add(soft(0.18, 0.06, 0.12, { r: 0.03, puff: 0.3 }), foam(), x + 0.1, 0.4, zc + 0.02);
        } else if (i === seats - 1) cushion(k, cw - 0.03, 0.12, sd, cm, x + 0.15, 0.07, d / 2 + 0.2, { rz: 0.05, ry: 0.5, pipe: false });
        continue;
      }
      cushion(k, cw - 0.012, 0.13, sd, cm, x, 0.295 + 0.065, zc);
      const [by, bz] = onBack(y0, zb, a, 0.3, 0.1);
      cushion(k, cw - 0.02, 0.44, 0.13, cm, x, by + 0.04, bz, { upright: true, rx: -a });
    }
    seatTop = 0.425;
  } else if (style === 'modern') {
    const fm = o.frame || powder(0x2b2c2e);
    const strap = MAT.fabric(0x4a4a48, { weave: 'cotton' });
    const fy = 0.22, t = 0.04, armY = 0.56;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(t, armY, t, 0.006), fm, sx * (w / 2 - t / 2), armY / 2, sz * (d / 2 - t / 2));
    for (const sz of [-1, 1]) k.add(rbox(w, t, t, 0.006), fm, 0, fy, sz * (d / 2 - t / 2));
    for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - t / 2);
      k.add(rbox(t, t, d, 0.006), fm, x, fy, 0);
      k.add(rbox(0.08, 0.025, d, 0.008), fm, x - sx * 0.02, armY + 0.012, 0);
      for (let yy = fy + 0.06; yy < armY - 0.02; yy += 0.055) k.add(rbox(0.012, 0.035, d - 0.08, 0.005), strap, x, yy, 0);
    }
    k.add(rbox(w, t, t, 0.006), fm, 0, h - t / 2, -d / 2 + t / 2);
    for (const sx of [-1, 1]) k.add(rbox(t, h - armY, t, 0.006), fm, sx * (w / 2 - t / 2), (h + armY) / 2, -d / 2 + t / 2);
    for (let yy = fy + 0.06; yy < h - 0.05; yy += 0.055) k.add(rbox(w - 0.08, 0.035, 0.012, 0.005), strap, 0, yy, -d / 2 + t / 2);
    for (let zz = -d / 2 + 0.1; zz < d / 2 - 0.05; zz += 0.08) k.add(rbox(w - 0.08, 0.008, 0.04, 0.003), strap, 0, fy + 0.02, zz);
    const iw = w - 0.1, cw = iw / seats;
    for (let i = 0; i < seats; i++) {
      const x = -iw / 2 + cw * (i + 0.5);
      cushion(k, cw - 0.01, 0.17, d - 0.1, cm, x, fy + 0.03 + 0.085, 0.02, { puff: 0.06 });
      cushion(k, cw - 0.03, 0.42, 0.18, cm, x, fy + 0.2 + 0.21, -d / 2 + 0.14, { upright: true, rx: -0.12 });
    }
    seatTop = fy + 0.2;
  } else {
    // rope + teak plinth
    const rm = o.rope || rope();
    k.add(rbox(w - 0.08, 0.05, d - 0.08, 0.01), powder(0x222222), 0, 0.025, 0);
    k.add(rbox(w, 0.1, d, 0.02), teak(), 0, 0.1, 0);
    const armW = 0.16, iw = w - armW * 2;
    for (const s of [-1, 1]) ropeBlock(k, armW, 0.46, d, rm, s * (w / 2 - armW / 2), 0.15 + 0.23, 0);
    ropeBlock(k, iw, 0.56, 0.15, rm, 0, 0.15 + 0.28, -d / 2 + 0.075);
    const cw = iw / seats;
    for (let i = 0; i < seats; i++) {
      const x = -iw / 2 + cw * (i + 0.5);
      cushion(k, cw - 0.01, 0.2, d - 0.16, cm, x, 0.15 + 0.1, 0.07, { puff: 0.12 });
      cushion(k, cw - 0.03, 0.46, 0.2, cm, x, 0.35 + 0.24, -d / 2 + 0.25, { upright: true, rx: -0.14 });
    }
    seatTop = 0.45;
  }
  // throw pillows
  if (!broken && seats >= 2) {
    const pz = style === 'classic' ? -d / 2 + 0.3 : -d / 2 + 0.34;
    pillow(k, 0.45, accent, -w / 2 + 0.42, seatTop + 0.2, pz, 0.32, 0.25, 0.08);
    pillow(k, 0.45, accent, w / 2 - 0.42, seatTop + 0.2, pz, 0.32, -0.25, -0.08);
    if (style === 'rope') k.add(soft(0.55, 0.12, 0.3, { r: 0.05, pinch: 0.35, puff: 0.3 }), cm, 0.05, seatTop + 0.14, pz + 0.05, PI / 2 - 0.3);
  } else if (!broken && style === 'rope') pillow(k, 0.4, accent, 0, seatTop + 0.18, -d / 2 + 0.36, 0.3);
  return seatTop;
}

function loungeOptions(kind) {
  const one = kind === 'chair';
  const make = (style, name, def) => (ctx, slot, vid) => {
    const { w, d, h } = dims(slot, one ? 0.85 : 2.2, 0.9, 0.82);
    const k = new Kit();
    const cm = cushionMat(cushColor(CUSHION_VARIANTS, vid, def));
    const accent = style === 'classic' ? 0x2f4f63 : style === 'modern' ? 0xd8b56a : 0x8c6a4a;
    const seatTop = loungeSeat(k, style, w, d, Math.min(h, 0.85), one ? 1 : Math.max(2, Math.round(w / 0.75)), cm, { accent, seed: name.length });
    if (one && style === 'modern') pillow(k, 0.4, cushionMat(accent), 0, seatTop + 0.17, -d / 2 + 0.33, 0.3);
    return finish(k.build(), slot, { w, d, h }, {
      footprint: [w, d], anchors: { seat: { x: 0, y: seatTop, z: 0.12, yaw: 0 } },
    });
  };
  return [
    { id: `${kind}-teak`, name: one ? 'Teak Club Chair' : 'Teak Garden Sofa', style: 'Classic', theme: 'classic',
      material: 'Grade-A teak, Sunbrella linen cushions', color: 'Sand', colorHex: '#d8ccb4',
      description: 'Slatted teak frame with broad arms and deep piped cushions.', variants: CUSHION_VARIANTS, build: make('classic', 'teak', 0xd8ccb4) },
    { id: `${kind}-alu`, name: one ? 'Aluminium Lounge Chair' : 'Aluminium Low Lounge', style: 'Modern', theme: 'modern',
      material: 'Powder-coated aluminium, woven straps', color: 'Slate', colorHex: '#6d7276',
      description: 'Slim graphite frame with strap-woven sides and thick weatherproof cushions.', variants: CUSHION_VARIANTS, build: make('modern', 'alu', 0x6d7276) },
    { id: `${kind}-rope`, name: one ? 'Rope-Wrapped Lounge Chair' : 'Rope & Teak Lounge Sofa', style: 'Contemporary', theme: 'contemporary',
      material: 'Hand-wrapped rope, teak plinth', color: 'Ivory', colorHex: '#efebe2',
      description: 'Resort-style sofa with rope-wrapped arms on a floating teak plinth.', variants: CUSHION_VARIANTS, build: make('rope', 'rope', 0xefebe2) },
  ];
}

function loungeDamaged(kind) {
  return (ctx, slot) => {
    const one = kind === 'chair';
    const { w, d, h } = dims(slot, one ? 0.85 : 2.2, 0.9, 0.82);
    const k = new Kit();
    loungeSeat(k, 'damaged', w, d, Math.min(h, 0.85), one ? 1 : 3, torn(), { seed: one ? 5 : 9 });
    dustTop(k, w * 0.8, d * 0.6, 0.297, 0, 0.04);
    debris(k, w, d + 0.4, 10, one ? 3 : 4, rotWood());
    return finish(k.build(), slot, { w, d, h }, { footprint: [w, d] });
  };
}

// ================================================================== coffee table
function coffeeTable(style, ctx, slot) {
  const { w, d, h } = dims(slot, 1.1, 0.65, 0.4);
  const k = new Kit();
  const hh = Math.min(h, 0.42);
  if (style === 0) {
    const t = teak();
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.05, hh - 0.03, 0.05, 0.008), t, sx * (w / 2 - 0.05), (hh - 0.03) / 2, sz * (d / 2 - 0.05));
    for (const sz of [-1, 1]) k.add(rbox(w - 0.04, 0.05, 0.025, 0.006), t, 0, hh - 0.055, sz * (d / 2 - 0.035));
    const n = Math.floor((w - 0.02) / 0.075);
    for (let i = 0; i < n; i++) k.add(rbox(0.065, 0.022, d, 0.006), t, -w / 2 + 0.045 + i * ((w - 0.09) / (n - 1)), hh - 0.011, 0);
    for (let i = 0; i < n - 2; i++) k.add(rbox(0.06, 0.018, d - 0.12, 0.005), t, -w / 2 + 0.12 + i * ((w - 0.24) / (n - 3)), 0.1, 0);
    for (const sx of [-1, 1]) k.add(rbox(0.025, 0.04, d - 0.1, 0.005), t, sx * (w / 2 - 0.05), 0.08, 0);
  } else if (style === 1) {
    const fm = powder(0x2b2c2e);
    k.add(extrude(roundRect(w, d, 0.06), 0.03, 0.006), MAT.concrete(0xc9c4ba), 0, hh - 0.015, 0, PI / 2);
    for (const sx of [-1, 1]) {
      beam(k, [sx * (w / 2 - 0.09), 0, -d / 2 + 0.08], [sx * (w / 2 - 0.09), hh - 0.03, -d / 2 + 0.08], 0.035, 0.035, fm);
      beam(k, [sx * (w / 2 - 0.09), 0, d / 2 - 0.08], [sx * (w / 2 - 0.09), hh - 0.03, d / 2 - 0.08], 0.035, 0.035, fm);
      k.add(rbox(0.035, 0.035, d - 0.16, 0.006), fm, sx * (w / 2 - 0.09), 0.0175, 0);
    }
    k.add(rbox(w - 0.18, 0.035, 0.035, 0.006), fm, 0, hh - 0.05, 0);
  } else {
    const r = Math.min(w, d) / 2;
    const sx = w / (2 * r), sz = d / (2 * r);
    const prof = [[0, 0], [r * 0.82, 0], [r * 0.86, 0.02], [r * 0.7, hh * 0.45], [r * 0.72, hh - 0.06], [r * 0.98, hh - 0.05], [r, hh - 0.02], [r * 0.98, hh], [0, hh]];
    k.add(lathe(prof, 48), MAT.marble('travertine'), 0, 0, 0, 0, 0, 0, [sx, 1, sz]);
    k.add(torus(r * 0.78, 0.012, 8, 48), teak(), 0, hh * 0.45, 0, PI / 2, 0, 0, [sx * 0.92, sz * 0.92, 1]);
  }
  // styling props
  const top = style === 2 ? hh : hh;
  const tray = style === 0 ? teak() : MAT.metal('brass');
  k.add(extrude(roundRect(0.38, 0.26, 0.03), 0.015, 0.004), tray, -w * 0.18, top + 0.0075, 0.02, PI / 2);
  for (const [cx, cz] of [[-0.08, 0.03], [0.04, -0.03]]) {
    k.add(lathe([[0, 0], [0.03, 0], [0.04, 0.07], [0.038, 0.072], [0, 0.072]], 20), MAT.ceramic(0xf4f1ea), -w * 0.18 + cx, top + 0.015, 0.02 + cz);
    k.add(cyl(0.034, 0.034, 0.004, 16), MAT.paint(0x3b2416, { gloss: 0.6 }), -w * 0.18 + cx, top + 0.075, 0.02 + cz);
  }
  k.add(lathe([[0, 0], [0.05, 0], [0.07, 0.08], [0.04, 0.18], [0.03, 0.22], [0.035, 0.23], [0, 0.23]], 24), MAT.ceramic(0x2e4a45), w * 0.22, top, -0.04);
  foliage(k, w * 0.22, top + 0.2, -0.04, 0.08, 0.12, 14, 41, MAT.leaf(0x58784a), { leafL: 0.09, leafW: 0.03 });
  return finish(k.build(), slot, { w, d, h: hh + 0.25 }, { footprint: [w, d], anchors: { use: { x: 0, y: 0, z: d / 2 + 0.45, yaw: PI } } });
}

function coffeeDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 1.1, 0.65, 0.4);
  const k = new Kit();
  const t = rotWood();
  const hh = Math.min(h, 0.42);
  const leg = rbox(0.05, hh - 0.03, 0.05, 0.008);
  k.add(leg, t, -w / 2 + 0.05, (hh - 0.03) / 2, -d / 2 + 0.05);
  k.add(leg, t, -w / 2 + 0.05, (hh - 0.03) / 2, d / 2 - 0.05);
  k.add(leg, t, w / 2 - 0.05, (hh - 0.03) / 2, -d / 2 + 0.05);
  k.add(leg, t, w / 2 - 0.2, 0.03, d / 2 + 0.05, 0, 0.5, PI / 2);
  // top split in two, one half collapsed onto the floor
  const R = rand(4);
  for (let i = 0; i < 7; i++) k.add(rbox(0.065, 0.022, d, 0.006), t, -w / 2 + 0.045 + i * 0.075, hh - 0.011, 0, 0, 0, (R() - 0.5) * 0.05);
  for (let i = 0; i < 6; i++) k.add(rbox(0.065, 0.022, d * (0.6 + R() * 0.4), 0.006), t, 0.1 + i * 0.075, 0.13 - i * 0.02, 0.02, 0, (R() - 0.5) * 0.2, 0.3);
  dustTop(k, w * 0.5, d, hh, -w * 0.2, 0);
  debris(k, w + 0.3, d + 0.4, 9, 12, t);
  return finish(k.build(), slot, { w, d, h: hh }, { footprint: [w, d] });
}

// ================================================================== dining set
function diningChair(style, cm) {
  return sub((k) => {
    if (style === 0) { // teak slat-back side chair with seat cushion
      const t = teak();
      for (const sx of [-1, 1]) {
        k.add(rbox(0.04, 0.44, 0.04, 0.006), t, sx * 0.21, 0.22, 0.2);
        beam(k, [sx * 0.21, 0, -0.2], [sx * 0.21, 0.92, -0.26], 0.04, 0.045, t);
        k.add(rbox(0.025, 0.05, 0.4, 0.005), t, sx * 0.21, 0.15, 0);
      }
      k.add(rbox(0.44, 0.05, 0.025, 0.005), t, 0, 0.39, 0.2);
      for (let i = 0; i < 6; i++) k.add(rbox(0.42, 0.02, 0.055, 0.005), t, 0, 0.43, -0.17 + i * 0.07);
      for (let i = 0; i < 3; i++) k.add(rbox(0.4, 0.06, 0.018, 0.006), t, 0, 0.6 + i * 0.12, -0.225 - i * 0.008, -0.07);
      cushion(k, 0.42, 0.045, 0.42, cm, 0, 0.465, 0.01, { puff: 0.15 });
    } else if (style === 1) { // aluminium sling chair
      const fm = powder(0xe9e7e1);
      const sling = MAT.fabric(0x5d6266, { weave: 'cotton' });
      for (const sx of [-1, 1]) {
        k.add(tube([[sx * 0.23, 0, 0.24], [sx * 0.23, 0.42, 0.22], [sx * 0.23, 0.44, -0.18], [sx * 0.23, 0.86, -0.27]], 0.013, 40, 8, false), fm);
        k.add(tube([[sx * 0.23, 0, -0.24], [sx * 0.23, 0.42, -0.2]], 0.013, 8, 8), fm);
        k.add(rbox(0.05, 0.02, 0.34, 0.008), fm, sx * 0.23, 0.66, 0.0);
      }
      k.add(soft(0.44, 0.02, 0.42, { r: 0.008, warp: (v) => { v.y -= 0.025 * (1 - v.x * v.x * 25); } }), sling, 0, 0.43, 0.02);
      k.add(soft(0.44, 0.4, 0.02, { r: 0.008, warp: (v) => { v.z -= 0.02 * (1 - v.x * v.x * 25); } }), sling, 0, 0.66, -0.225, -0.2);
      cushion(k, 0.4, 0.05, 0.38, cm, 0, 0.465, 0.03, { puff: 0.15, pipe: false });
    } else { // rope-woven armchair on teak legs
      const t = teak(), rm = rope(0x9a8d78);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) beam(k, [sx * 0.22, 0, sz * 0.22], [sx * 0.24, 0.4, sz * 0.24], 0.04, 0.04, t);
      k.add(rbox(0.54, 0.04, 0.54, 0.01), t, 0, 0.4, 0);
      k.add(tube([[-0.27, 0.42, 0.18], [-0.27, 0.66, 0.1], [-0.25, 0.78, -0.22], [0, 0.8, -0.28], [0.25, 0.78, -0.22], [0.27, 0.66, 0.1], [0.27, 0.42, 0.18]], 0.02, 80, 10, false), t);
      for (let i = 0; i < 9; i++) {
        const f = i / 8;
        k.add(tube([[-0.26, 0.44 + f * 0.3, 0.14 - f * 0.05], [-0.24, 0.47 + f * 0.31, -0.2], [0, 0.48 + f * 0.31, -0.26], [0.24, 0.47 + f * 0.31, -0.2], [0.26, 0.44 + f * 0.3, 0.14 - f * 0.05]], 0.008, 40, 5), rm);
      }
      cushion(k, 0.48, 0.08, 0.46, cm, 0, 0.46, 0.02, { puff: 0.12 });
    }
  });
}

function diningBuild(style, def) {
  return (ctx, slot, vid) => {
    const { w, d, h } = dims(slot, 3.0, 2.2, 0.95);
    const seats = slot?.params?.seats ?? 6;
    const per = Math.max(1, Math.ceil(seats / 2));
    const tw = Math.min(w - 0.1, Math.max(1.1, per * 0.62 + 0.25));
    const td = Math.min(1.0, d - 1.1);
    const k = new Kit();
    const th = 0.75;
    if (style === 0) {
      const t = teak();
      const n = Math.floor(tw / 0.09);
      for (let i = 0; i < n; i++) k.add(rbox((tw - 0.02) / n - 0.008, 0.03, td, 0.006), t, -tw / 2 + (i + 0.5) * (tw / n), th - 0.015, 0);
      for (const sz of [-1, 1]) k.add(rbox(tw, 0.07, 0.03, 0.006), t, 0, th - 0.065, sz * (td / 2 - 0.04));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.07, th - 0.03, 0.07, 0.01), t, sx * (tw / 2 - 0.08), (th - 0.03) / 2, sz * (td / 2 - 0.08));
      k.add(rbox(tw - 0.2, 0.04, 0.04, 0.006), t, 0, 0.12, 0);
      for (const sx of [-1, 1]) k.add(rbox(0.04, 0.04, td - 0.16, 0.006), t, sx * (tw / 2 - 0.08), 0.12, 0);
    } else if (style === 1) {
      const fm = powder(0xe9e7e1);
      k.add(extrude(roundRect(tw, td, 0.03), 0.02, 0.004), MAT.ceramic(0xd9d4cb), 0, th - 0.01, 0, PI / 2);
      k.add(rbox(tw - 0.1, 0.05, td - 0.1, 0.008), fm, 0, th - 0.045, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.05, th - 0.07, 0.05, 0.008), fm, sx * (tw / 2 - 0.08), (th - 0.07) / 2, sz * (td / 2 - 0.08));
    } else {
      k.add(extrude(roundRect(tw, td, td * 0.45), 0.045, 0.008, 32), MAT.marble('travertine'), 0, th - 0.0225, 0, PI / 2);
      for (const sx of [-1, 1]) {
        const x = sx * (tw / 2 - Math.min(0.45, tw * 0.22));
        k.add(extrude([[-0.28, 0], [0.28, 0], [0.12, th - 0.045], [-0.12, th - 0.045]], 0.12, 0.01), teak(), x, 0, 0);
      }
      k.add(rbox(tw * 0.5, 0.06, 0.08, 0.01), teak(), 0, 0.2, 0);
    }
    // place settings
    const plate = MAT.porcelain(0xf6f4ef);
    const cm = cushionMat(cushColor(CUSHION_VARIANTS, vid, def));
    const chair = diningChair(style, cm);
    const anchors = {};
    let ci = 0;
    for (const sz of [-1, 1]) {
      const n = sz > 0 ? per : seats - per;
      for (let i = 0; i < n; i++) {
        const x = -tw / 2 + (tw / n) * (i + 0.5);
        const cz = sz * (td / 2 + 0.2);
        const c = chair.clone();
        c.position.set(x, 0, cz);
        c.rotation.y = sz > 0 ? PI : 0;
        k.group.add(c);
        k.add(cyl(0.135, 0.12, 0.012, 32), plate, x, th + 0.006, sz * (td / 2 - 0.2));
        k.add(lathe([[0, 0], [0.032, 0], [0.034, 0.004], [0.006, 0.01], [0.005, 0.1], [0.04, 0.13], [0.045, 0.2], [0.04, 0.2], [0.035, 0.14], [0, 0.125]], 18), MAT.glass({ opacity: 0.3 }), x + 0.15, th, sz * (td / 2 - 0.3));
        anchors[`seat${ci}`] = { x, y: 0.46, z: sz * (td / 2 + 0.25), yaw: sz > 0 ? PI : 0 };
        ci++;
      }
    }
    // centrepiece
    k.add(lathe([[0, 0], [0.09, 0], [0.11, 0.05], [0.1, 0.1], [0, 0.1]], 28), MAT.ceramic(0xe8e3d8), 0, th, 0);
    foliage(k, 0, th + 0.08, 0, 0.12, 0.08, 20, 77, MAT.leaf(0x557548), { leafL: 0.08, leafW: 0.03 });
    flowers(k, 0, th + 0.13, 0, 0.1, 7, 78, MAT.fabric(0xf2eee6, { weave: 'cotton' }), MAT.paint(0xd8b56a));
    anchors.seat = anchors.seat0;
    return finish(k.build(), slot, { w: tw, d: td + 1.1, h }, { footprint: [tw, td + 0.5], anchors });
  };
}

function diningDamaged(ctx, slot) {
  const { w, d } = dims(slot, 3.0, 2.2, 0.95);
  const tw = Math.min(w - 0.1, 2.0), td = Math.min(1.0, d - 1.1);
  const k = new Kit();
  const t = rotWood();
  const R = rand(21);
  const top = new Kit();
  for (let i = 0; i < 18; i++) if (R() > 0.15) top.add(rbox(tw / 18 - 0.01, 0.03, td, 0.006), t, -tw / 2 + (i + 0.5) * (tw / 18), 0, 0, 0, 0, (R() - 0.5) * 0.06);
  top.add(rbox(tw, 0.07, 0.03, 0.006), t, 0, -0.05, td / 2 - 0.04);
  for (const sx of [-1, 1]) top.add(rbox(0.07, 0.72, 0.07, 0.01), t, sx * (tw / 2 - 0.08), -0.38, -td / 2 + 0.08);
  top.add(rbox(0.07, 0.72, 0.07, 0.01), t, -(tw / 2 - 0.08), -0.38, td / 2 - 0.08);
  const tg = top.build();
  tg.position.set(0, 0.74, 0);
  tg.rotation.z = 0.06; // sags where the leg snapped
  tg.rotation.x = 0.03;
  k.group.add(tg);
  k.add(rbox(0.07, 0.4, 0.07, 0.01), t, tw / 2 - 0.1, 0.2, td / 2 - 0.08, 0.1, 0, 0.08);
  k.add(rbox(0.07, 0.32, 0.07, 0.01), t, tw / 2 + 0.2, 0.035, td / 2 + 0.1, 0, 0.6, PI / 2);
  const ch = diningChair(0, torn());
  ch.traverse((m) => { if (m.isMesh) m.material = MAT.dirty(MAT.wood('weathered'), 0.7); });
  const c1 = ch.clone(); c1.position.set(-0.5, 0, td / 2 + 0.25); c1.rotation.y = PI + 0.3; k.group.add(c1);
  const c2 = ch.clone(); c2.position.set(0.5, 0.2, -td / 2 - 0.55); c2.rotation.set(-PI / 2 + 0.1, 0.5, 0); k.group.add(c2);
  dustTop(k, tw * 0.8, td * 0.8, 0.77, 0, 0);
  debris(k, tw + 0.5, d, 14, 22, t);
  return finish(k.build(), slot, { w: tw + 0.4, d, h: 0.95 }, { footprint: [tw, td + 0.5] });
}

// ================================================================== daybed
function daybedBuild(style, def) {
  return (ctx, slot, vid) => {
    const { w, d, h } = dims(slot, 2.0, 1.3, style === 2 ? 2.3 : 0.85);
    const k = new Kit();
    const cm = cushionMat(cushColor(CUSHION_VARIANTS, vid, def));
    const accent = cushionMat(style === 1 ? 0x2f4f63 : 0xb8673f);
    let top;
    if (style === 0) {
      const t = teak();
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.07, sz < 0 ? 0.8 : 0.55, 0.07, 0.01), t, sx * (w / 2 - 0.035), (sz < 0 ? 0.8 : 0.55) / 2, sz * (d / 2 - 0.035));
      for (const sz of [-1, 1]) k.add(rbox(w, 0.1, 0.035, 0.008), t, 0, 0.22, sz * (d / 2 - 0.035));
      for (const sx of [-1, 1]) {
        k.add(rbox(0.035, 0.1, d, 0.008), t, sx * (w / 2 - 0.035), 0.22, 0);
        k.add(rbox(0.09, 0.03, d - 0.1, 0.008), t, sx * (w / 2 - 0.04), 0.56, 0.02);
        for (let i = 0; i < 4; i++) k.add(rbox(0.025, 0.25, 0.05, 0.006), t, sx * (w / 2 - 0.035), 0.42, -d / 2 + 0.2 + i * ((d - 0.4) / 3));
      }
      k.add(rbox(w - 0.1, 0.06, 0.04, 0.008), t, 0, 0.78, -d / 2 + 0.035);
      for (let i = 0; i < 14; i++) k.add(rbox(0.05, 0.48, 0.02, 0.005), t, -w / 2 + 0.15 + i * ((w - 0.3) / 13), 0.52, -d / 2 + 0.035);
      for (let i = 0; i < 12; i++) k.add(rbox(w - 0.1, 0.02, 0.05, 0.005), t, 0, 0.27, -d / 2 + 0.1 + i * ((d - 0.2) / 11));
      cushion(k, w - 0.16, 0.14, d - 0.1, cm, 0, 0.35, 0.02);
      top = 0.42;
    } else if (style === 1) {
      const fm = powder(0x2b2c2e);
      k.add(rbox(w, 0.06, d, 0.01), fm, 0, 0.2, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.05, 0.17, 0.05, 0.008), fm, sx * (w / 2 - 0.1), 0.085, sz * (d / 2 - 0.1));
      cushion(k, w - 0.04, 0.16, d - 0.04, cm, 0, 0.31, 0, { puff: 0.05 });
      // adjustable back rest frame at the head (-x end)
      const back = sub((b) => {
        b.add(rbox(0.04, 0.04, d - 0.1, 0.006), fm, 0, 0, 0);
        b.add(rbox(0.04, 0.04, d - 0.1, 0.006), fm, 0, 0.6, 0);
        for (const sz of [-1, 1]) b.add(rbox(0.04, 0.62, 0.04, 0.006), fm, 0, 0.3, sz * (d / 2 - 0.07));
        cushion(b, 0.12, 0.58, d - 0.2, cm, 0.06, 0.32, 0, { puff: 0.05 });
      }, -w / 2 + 0.28, 0.42, 0);
      back.rotation.z = 0.35;
      k.group.add(back);
      top = 0.39;
    } else {
      // canopy daybed: four posts, roof frame, drapes, deep mattress
      const t = teak();
      const H = Math.min(h, 2.3);
      k.add(rbox(w, 0.28, d, 0.03), MAT.paint(0xefeae0, { gloss: 0.2 }), 0, 0.14, 0);
      k.add(rbox(w + 0.04, 0.04, d + 0.04, 0.012), t, 0, 0.3, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.08, H, 0.08, 0.012), t, sx * (w / 2 - 0.04), H / 2, sz * (d / 2 - 0.04));
      for (const sz of [-1, 1]) k.add(rbox(w, 0.1, 0.08, 0.012), t, 0, H - 0.05, sz * (d / 2 - 0.04));
      for (const sx of [-1, 1]) k.add(rbox(0.08, 0.1, d, 0.012), t, sx * (w / 2 - 0.04), H - 0.05, 0);
      // fabric roof with a soft sag
      k.add(soft(w - 0.1, 0.02, d - 0.1, { r: 0.008, warp: (v, n) => { v.y -= 0.06 * (1 - n.x * n.x) * (1 - n.z * n.z); } }), MAT.fabric(0xf3efe6, { weave: 'linen' }), 0, H - 0.04, 0);
      // drapes tied to the posts
      const drapeM = MAT.fabric(0xf3efe6, { weave: 'linen' });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const g = soft(0.32, H - 0.15, 0.03, { r: 0.012, warp: (v, n) => {
          const tie = Math.exp(-((n.y + 0.15) ** 2) / 0.02);
          v.x *= 1 - tie * 0.6;
          v.z += Math.sin(n.x * PI * 3) * 0.02 * (1 - tie);
        } });
        k.add(g, drapeM, sx * (w / 2 - 0.2), (H - 0.15) / 2 + 0.05, sz * (d / 2 + 0.03));
        k.add(torus(0.05, 0.008, 6, 18), rope(), sx * (w / 2 - 0.2), H * 0.42, sz * (d / 2 + 0.03), PI / 2);
      }
      cushion(k, w - 0.08, 0.16, d - 0.08, cm, 0, 0.4, 0);
      top = 0.48;
    }
    // pillows along the back
    pillow(k, 0.5, cm, -w / 2 + 0.4, top + 0.2, -d / 2 + 0.25, 0.4, 0.1, 0.05);
    pillow(k, 0.5, cm, w / 2 - 0.4, top + 0.2, -d / 2 + 0.25, 0.4, -0.1, -0.05);
    pillow(k, 0.42, accent, -0.1, top + 0.17, -d / 2 + 0.32, 0.35, 0.05, 0.02);
    // folded throw at the foot
    k.add(soft(0.6, 0.05, d * 0.6, { r: 0.02, puff: 0.1 }), MAT.fabric(0x8c6a4a, { weave: 'wool' }), w / 2 - 0.4, top + 0.03, 0.05);
    return finish(k.build(), slot, { w, d, h: style === 2 ? Math.min(h, 2.3) : 0.85 }, {
      footprint: [w, d],
      anchors: { sleep: { x: 0, y: top, z: 0, yaw: -PI / 2 }, seat: { x: 0, y: top, z: d / 2 - 0.3, yaw: 0 } },
    });
  };
}

function daybedDamaged(ctx, slot) {
  const { w, d } = dims(slot, 2.0, 1.3, 0.85);
  const k = new Kit();
  const t = rotWood();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.07, sz < 0 ? 0.8 : 0.55, 0.07, 0.01), t, sx * (w / 2 - 0.035), (sz < 0 ? 0.8 : 0.55) / 2, sz * (d / 2 - 0.035));
  k.add(rbox(w, 0.1, 0.035, 0.008), t, 0, 0.22, d / 2 - 0.035);
  k.add(rbox(w, 0.1, 0.035, 0.008), t, 0.2, 0.06, -d / 2 + 0.1, 0, 0.1, 0.18);
  const R = rand(31);
  for (let i = 0; i < 12; i++) if (R() > 0.35) k.add(rbox(w - 0.1, 0.02, 0.05, 0.005), t, 0, 0.27 - (i < 5 ? 0.12 : 0), -d / 2 + 0.1 + i * ((d - 0.2) / 11), 0, 0, (R() - 0.5) * 0.1);
  cushion(k, w - 0.3, 0.12, d - 0.2, torn(0x8d8576), 0.1, 0.32, 0.05, { rz: 0.04, pipe: false, warp: (v) => { if (v.y > 0) v.y -= 0.06 * Math.exp(-((v.x + 0.3) ** 2 + v.z ** 2) / 0.06); } });
  k.add(soft(0.22, 0.08, 0.15, { r: 0.03, puff: 0.3 }), foam(), -0.25, 0.4, 0.05);
  dustTop(k, w * 0.7, d * 0.6, 0.39, 0, 0);
  debris(k, w + 0.4, d + 0.4, 12, 33, t);
  return finish(k.build(), slot, { w, d, h: 0.85 }, { footprint: [w, d] });
}

// ================================================================== lantern
function lanternBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 0.36, 0.36, 0.9);
    const k = new Kit();
    const s = Math.min(w, d);
    const H = Math.min(h, 1.0);
    const gm = glow(0xffb35c, 2.4);
    let lightY;
    if (style === 0) { // black steel lantern with glass panes, candle inside
      const fm = MAT.metal('blackSteel');
      const bw = s * 0.85, bh = H * 0.62;
      k.add(rbox(bw + 0.04, 0.04, bw + 0.04, 0.008), fm, 0, 0.02, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.018, bh, 0.018, 0.004), fm, sx * bw / 2, 0.04 + bh / 2, sz * bw / 2);
      for (const sx of [-1, 1]) { k.add(box(0.004, bh - 0.02, bw - 0.02), MAT.glass({ tint: 0xf2e6cc, opacity: 0.18 }), sx * bw / 2, 0.04 + bh / 2, 0); k.add(box(bw - 0.02, bh - 0.02, 0.004), MAT.glass({ tint: 0xf2e6cc, opacity: 0.18 }), 0, 0.04 + bh / 2, sx * bw / 2); }
      for (const yy of [0.04 + bh * 0.33, 0.04 + bh * 0.66]) for (const sx of [-1, 1]) { k.add(box(0.008, 0.008, bw), fm, sx * bw / 2, yy, 0); k.add(box(bw, 0.008, 0.008), fm, 0, yy, sx * bw / 2); }
      k.add(lathe([[bw * 0.72, 0], [bw * 0.66, 0.02], [bw * 0.3, H * 0.18], [0.025, H * 0.24], [0, H * 0.25]], 4), fm, 0, 0.04 + bh, 0, 0, PI / 4);
      k.add(torus(0.05, 0.007, 8, 24), fm, 0, 0.04 + bh + H * 0.25 + 0.04, 0);
      k.add(cyl(0.04, 0.04, 0.14, 24), MAT.paint(0xf4efe2, { gloss: 0.1 }), 0, 0.11, 0);
      k.mesh(lathe([[0, 0], [0.012, 0.01], [0.009, 0.035], [0, 0.05]], 12), gm, 0, 0.18, 0);
      lightY = 0.2;
    } else if (style === 1) { // frosted cylinder on an aluminium base
      const am = MAT.metal('aluminium');
      const r = s * 0.42;
      k.add(lathe([[0, 0], [r * 1.05, 0], [r * 1.05, 0.06], [r * 0.95, 0.07], [0, 0.07]], 40), am, 0, 0, 0);
      k.add(cyl(r, r, H - 0.12, 40, true), MAT.glass({ frosted: true, opacity: 0.75, tint: 0xfaf4e8 }), 0, 0.07 + (H - 0.12) / 2, 0);
      k.add(lathe([[r * 1.02, 0], [r * 1.02, 0.04], [0, 0.05]], 40), am, 0, H - 0.05, 0);
      k.add(tube([[-r * 0.7, H, 0], [-r * 0.5, H + 0.12, 0], [r * 0.5, H + 0.12, 0], [r * 0.7, H, 0]], 0.008, 30, 8), MAT.leather(0x3b2a20));
      k.mesh(cyl(r * 0.55, r * 0.55, H * 0.55, 24), gm, 0, 0.07 + H * 0.35, 0);
      lightY = H * 0.45;
    } else { // tall teak frame lantern with rope handle and warm ribbed glass
      const t = teak();
      const bw = s * 0.85, bh = H * 0.78;
      k.add(rbox(bw + 0.05, 0.05, bw + 0.05, 0.012), t, 0, 0.025, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.035, bh, 0.035, 0.006), t, sx * bw / 2, 0.05 + bh / 2, sz * bw / 2);
      k.add(rbox(bw + 0.05, 0.05, bw + 0.05, 0.012), t, 0, 0.05 + bh + 0.025, 0);
      const ribbed = MAT.glass({ tint: 0xf6dcb0, frosted: true, opacity: 0.55 });
      k.add(cyl(bw * 0.38, bw * 0.38, bh - 0.04, 32, true), ribbed, 0, 0.05 + bh / 2, 0);
      k.add(tube([[-bw / 2 + 0.02, 0.1 + bh, 0], [-bw * 0.3, 0.1 + bh + 0.18, 0], [bw * 0.3, 0.1 + bh + 0.18, 0], [bw / 2 - 0.02, 0.1 + bh, 0]], 0.012, 40, 8), rope());
      for (const sx of [-1, 1]) k.add(torus(0.02, 0.01, 6, 14), rope(), sx * (bw / 2 - 0.02), 0.1 + bh, 0);
      k.mesh(cyl(0.035, 0.035, 0.18, 20), gm, 0, 0.15, 0);
      lightY = 0.3;
    }
    return finish(k.build(), slot, { w: s, d: s, h: H }, {
      footprint: [s, s],
      fixtures: [{ position: new THREE.Vector3(0, lightY, 0), color: 0xffb867, intensity: 1.4, distance: 4.5, mats: [gm], kind: 'point' }],
    });
  };
}
function lanternDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 0.36, 0.36, 0.9);
  const k = new Kit();
  const s = Math.min(w, d), bw = s * 0.85, bh = h * 0.6;
  const fm = rust('blackSteel');
  // toppled on its side
  const g = sub((b) => {
    b.add(rbox(bw + 0.04, 0.04, bw + 0.04, 0.008), fm, 0, 0.02, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(0.018, bh, 0.018, 0.004), fm, sx * bw / 2, 0.04 + bh / 2, sz * bw / 2);
    b.add(lathe([[bw * 0.72, 0], [bw * 0.3, bh * 0.25], [0, bh * 0.35]], 4), fm, 0, 0.04 + bh, 0, 0, PI / 4);
    b.add(box(bw - 0.02, bh * 0.5, 0.004), MAT.dirty(MAT.glass({ opacity: 0.4 }), 0.8), 0, 0.04 + bh * 0.3, bw / 2);
  }, 0, bw / 2 + 0.02, 0);
  g.rotation.z = PI / 2;
  g.position.x = -0.05;
  k.group.add(g);
  const R = rand(51);
  for (let i = 0; i < 8; i++) k.add(box(0.03 + R() * 0.05, 0.003, 0.02 + R() * 0.04), MAT.glass({ opacity: 0.35 }), (R() - 0.5) * 0.6, 0.002, (R() - 0.5) * 0.5, 0, R() * TAU, 0);
  return finish(k.build(), slot, { w: s * 2, d: s * 2, h: 0.5 }, { footprint: [s, s] });
}

// ================================================================== planter
function planterBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 0.6, 0.6, 1.1);
    const k = new Kit();
    const s = Math.min(w, d);
    const r = s / 2;
    const soil = MAT.dirty(MAT.concrete(0x4a3a2c), 0.6);
    if (style === 0) { // terracotta urn with boxwood topiary ball
      const pot = MAT.concrete(0xb8673f);
      const ph = Math.min(0.55, h * 0.45);
      k.add(lathe([[0, 0], [r * 0.5, 0], [r * 0.55, 0.04], [r * 0.48, 0.08], [r * 0.62, ph * 0.3], [r * 0.9, ph * 0.75], [r * 0.95, ph * 0.86], [r, ph * 0.9], [r, ph], [r * 0.9, ph], [r * 0.86, ph * 0.92], [0, ph * 0.9]], 40), pot);
      k.add(torus(r * 0.95, 0.012, 8, 40), pot, 0, ph * 0.84, 0, PI / 2);
      k.add(cyl(r * 0.86, r * 0.86, 0.01, 32), soil, 0, ph * 0.9, 0);
      k.add(cyl(0.025, 0.03, h * 0.35, 10), MAT.bark(), 0, ph + h * 0.1, 0);
      const br = Math.min(r * 0.9, (h - ph) * 0.42);
      const by = h - br - 0.02;
      k.add(sphere(br * 0.82, 24, 16), MAT.leaf(0x2f5a2c), 0, by, 0);
      const R = rand(61);
      const lg = sphere(0.022, 6, 4);
      for (let i = 0; i < 260; i++) {
        const u = R() * 2 - 1, a = R() * TAU, q = Math.sqrt(1 - u * u);
        k.add(lg, MAT.leaf(R() > 0.5 ? 0x3a6b33 : 0x2c5428), Math.cos(a) * q * br * 0.92, by + u * br * 0.92, Math.sin(a) * q * br * 0.92, 0, 0, 0, [1.3, 0.5, 0.9]);
      }
    } else if (style === 1) { // tall square fibre-cement planter with ornamental grass
      const ph = Math.min(0.75, h * 0.6);
      const pm = MAT.concrete(0x6f6c68);
      k.add(rbox(s, ph, s, 0.02), pm, 0, ph / 2, 0);
      k.add(box(s - 0.06, 0.01, s - 0.06), soil, 0, ph - 0.03, 0);
      const R = rand(62);
      const blade = new THREE.PlaneGeometry(0.012, 1, 1, 6);
      const bp = blade.attributes.position;
      for (let i = 0; i < bp.count; i++) { const y = bp.getY(i) + 0.5; bp.setXYZ(i, bp.getX(i) * (1 - y * 0.9), y, -y * y * 0.35); }
      blade.computeVertexNormals();
      metreUV(blade);
      const gh = h - ph;
      for (let i = 0; i < 140; i++) {
        const a = R() * TAU, rr = R() * s * 0.32;
        const sc = gh * (0.6 + R() * 0.45);
        k.add(blade, MAT.leaf(R() > 0.3 ? 0x7d8f4e : 0xb8a970), Math.cos(a) * rr, ph - 0.03, Math.sin(a) * rr, (R() - 0.5) * 0.3, a, 0, [1, sc, sc]);
      }
    } else { // bronze low bowl with flowering lavender & white blooms
      const ph = Math.min(0.45, h * 0.4);
      const bm = MAT.metal('bronze');
      k.add(lathe([[0, 0], [r * 0.35, 0], [r * 0.35, 0.06], [r * 0.4, 0.08], [r * 0.85, ph * 0.55], [r, ph * 0.95], [r, ph], [r * 0.95, ph], [0, ph * 0.9]], 48), bm);
      k.add(cyl(r * 0.92, r * 0.92, 0.01, 40), soil, 0, ph * 0.92, 0);
      foliage(k, 0, ph * 0.9, 0, r * 0.85, (h - ph) * 0.45, 120, 63, MAT.leaf(0x52703f), { leafL: 0.1, leafW: 0.035, bend: 0.2 });
      flowers(k, 0, ph + (h - ph) * 0.35, 0, r * 0.75, 22, 64, MAT.fabric(0xf4f0e8, { weave: 'cotton' }), MAT.paint(0xe1b64d));
      const R = rand(65);
      for (let i = 0; i < 24; i++) { // lavender spikes
        const a = R() * TAU, rr = R() * r * 0.7, x = Math.cos(a) * rr, z = Math.sin(a) * rr, top = ph + (h - ph) * (0.55 + R() * 0.4);
        k.add(cyl(0.003, 0.003, top - ph, 4), MAT.leaf(0x6a7d55), x, (top + ph) / 2, z);
        k.add(sphere(0.012, 6, 6), MAT.fabric(0x8e7ab8, { weave: 'velvet' }), x, top, z, 0, 0, 0, [1, 3.2, 1]);
      }
    }
    return finish(k.build(), slot, { w: s, d: s, h }, { footprint: [s * 0.9, s * 0.9] });
  };
}
function planterDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 0.6, 0.6, 1.1);
  const k = new Kit();
  const r = Math.min(w, d) / 2;
  const pot = MAT.dirty(MAT.concrete(0xb8673f), 0.7);
  const ph = Math.min(0.5, h * 0.45);
  // cracked pot tipped over, soil spilled, dead stalks
  const prof = [[0, 0], [r * 0.5, 0], [r * 0.62, ph * 0.3], [r * 0.9, ph * 0.75], [r, ph], [r * 0.9, ph], [0, ph * 0.9]].map(([a, b]) => new THREE.Vector2(a, b));
  const g = metreUV(new THREE.LatheGeometry(prof, 36, 0, TAU * 0.78));
  k.add(g, pot, 0.05, r * 0.85, 0, 0, 0.4, PI / 2 - 0.15);
  k.add(metreUV(new THREE.LatheGeometry(prof.slice(0, 5), 10, 0, TAU * 0.18)), pot, -0.35, 0.05, 0.2, 0.4, 1, 1.3);
  k.add(soft(0.5, 0.06, 0.35, { r: 0.025, puff: 0.4 }), MAT.dirty(MAT.concrete(0x4a3a2c), 0.8), -ph * 0.55, 0.02, 0.05);
  const dead = MAT.leaf(0x7a6a45);
  const R = rand(66);
  for (let i = 0; i < 7; i++) rod(k, [-ph * 0.6, 0.05, 0.05], [-ph * 0.6 - 0.2 - R() * 0.3, 0.05 + R() * 0.25, (R() - 0.5) * 0.4], 0.004, MAT.bark(), 5);
  foliage(k, -ph - 0.1, 0.04, 0.05, 0.2, 0.15, 25, 67, dead, { leafL: 0.08, leafW: 0.03 });
  return finish(k.build(), slot, { w: r * 3, d: r * 2, h: 0.6 }, { footprint: [r * 2, r * 2] });
}

// ================================================================== pergola
function pergolaBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 6.0, 4.2, 2.8);
    const k = new Kit();
    const H = h;
    const postsX = w > 4.5 ? [-w / 2 + 0.1, 0, w / 2 - 0.1] : [-w / 2 + 0.1, w / 2 - 0.1];
    const fixtures = [];
    const vine = MAT.leaf(0x3f6a35), vineAlt = MAT.leaf(0x557d3f);
    if (style === 0) { // classic timber with wisteria
      const t = MAT.wood('oak', { finish: 'matte' });
      for (const x of postsX) for (const sz of [-1, 1]) {
        k.add(rbox(0.15, H - 0.2, 0.15, 0.015), t, x, (H - 0.2) / 2, sz * (d / 2 - 0.1));
        k.add(rbox(0.22, 0.12, 0.22, 0.02), MAT.stone('limestone'), x, 0.06, sz * (d / 2 - 0.1));
        for (const s of [-1, 1]) beam(k, [x, H - 0.55, sz * (d / 2 - 0.1)], [x + s * 0.4, H - 0.22, sz * (d / 2 - 0.1)], 0.08, 0.08, t);
      }
      for (const sz of [-1, 1]) k.add(rbox(w + 0.4, 0.22, 0.09, 0.012), t, 0, H - 0.11 - 0.1, sz * (d / 2 - 0.1));
      const n = Math.round(w / 0.45);
      for (let i = 0; i <= n; i++) k.add(rbox(0.07, 0.18, d + 0.5, 0.01), t, -w / 2 - 0.05 + i * ((w + 0.1) / n), H - 0.09, 0);
      // wisteria: vines up two posts, foliage along the beams, hanging blossoms
      const R = rand(71);
      for (const [px, pz] of [[postsX[0], d / 2 - 0.1], [postsX[postsX.length - 1], -(d / 2 - 0.1)]]) {
        const pts = [];
        for (let i = 0; i <= 16; i++) { const a = i * 0.9; pts.push([px + Math.cos(a) * 0.1, (i / 16) * (H - 0.1), pz + Math.sin(a) * 0.1]); }
        k.add(tube(pts, 0.018, 120, 6), MAT.bark());
        foliage(k, px, 0.4, pz, 0.25, H - 0.6, 90, 72 + px, vine, { leafL: 0.12, leafW: 0.05 });
      }
      for (let i = 0; i < 26; i++) {
        const x = (R() - 0.5) * w, z = (R() - 0.5) * d;
        foliage(k, x, H - 0.05, z, 0.45, 0.15, 22, 80 + i, R() > 0.5 ? vine : vineAlt, { leafL: 0.12, leafW: 0.05 });
        if (R() > 0.35) k.add(lathe([[0, 0], [0.04, 0.05], [0.05, 0.15], [0.03, 0.28], [0, 0.32]], 8), MAT.fabric(R() > 0.5 ? 0xa48ac9 : 0xbba6da, { weave: 'boucle' }), x, H - 0.4, z, PI);
      }
      const gm = glow(0xffc27a, 2);
      k.add(tube([[0, H - 0.2, 0], [0, H - 0.6, 0]], 0.004, 4, 4), MAT.metal('blackSteel'));
      k.add(lathe([[0.0, 0], [0.12, 0.02], [0.15, 0.12], [0.1, 0.2], [0.02, 0.24]], 6), MAT.metal('blackSteel'), 0, H - 0.85, 0);
      k.mesh(sphere(0.06, 14, 10), gm, 0, H - 0.75, 0);
      fixtures.push({ position: new THREE.Vector3(0, H - 0.8, 0), color: 0xffc27a, intensity: 1.6, distance: 7, mats: [gm], kind: 'point' });
    } else if (style === 1) { // aluminium louvred pergola with LED cove
      const fm = powder(0x2b2c2e);
      for (const x of [-w / 2 + 0.07, w / 2 - 0.07]) for (const sz of [-1, 1]) k.add(rbox(0.14, H, 0.14, 0.01), fm, x, H / 2, sz * (d / 2 - 0.07));
      for (const sz of [-1, 1]) k.add(rbox(w, 0.26, 0.14, 0.01), fm, 0, H - 0.13, sz * (d / 2 - 0.07));
      for (const sx of [-1, 1]) k.add(rbox(0.14, 0.26, d, 0.01), fm, sx * (w / 2 - 0.07), H - 0.13, 0);
      const n = Math.round((w - 0.3) / 0.2);
      for (let i = 0; i < n; i++) k.add(extrude([[-0.09, -0.008], [0.09, -0.008], [0.08, 0.008], [-0.08, 0.008]], d - 0.28, 0.002), MAT.paint(0xe9e7e1, { gloss: 0.4 }), -w / 2 + 0.15 + (i + 0.5) * ((w - 0.3) / n), H - 0.1, 0, 0, 0, 0.6);
      const led = glow(0xfff0d8, 2.2);
      for (const sz of [-1, 1]) k.mesh(box(w - 0.3, 0.012, 0.03), led, 0, H - 0.265, sz * (d / 2 - 0.16));
      for (const sx of [-1, 1]) k.mesh(box(0.03, 0.012, d - 0.3), led, sx * (w / 2 - 0.16), H - 0.265, 0);
      for (const x of [-w / 4, w / 4]) fixtures.push({ position: new THREE.Vector3(x, H - 0.4, 0), color: 0xfff0d8, intensity: 1.4, distance: 7, mats: [led], kind: 'point' });
      // side privacy screen with climbing jasmine
      for (let i = 0; i < 10; i++) k.add(rbox(0.04, H - 0.4, 0.02, 0.004), MAT.wood('teak'), w / 2 - 0.07 - 0.002, (H - 0.4) / 2 + 0.05, -d / 2 + 0.3 + i * ((d - 0.6) / 9), 0, PI / 2);
      for (let i = 0; i < 5; i++) {
        const z = -d / 2 + 0.5 + i * ((d - 1.0) / 4);
        foliage(k, w / 2 - 0.12, 0.2, z, 0.12, H - 0.7, 40, 91 + i, vine, { leafL: 0.07, leafW: 0.03 });
        flowers(k, w / 2 - 0.12, H * 0.35 + i * 0.12, z, 0.1, 6, 92 + i, MAT.fabric(0xfaf7f0, { weave: 'cotton' }), MAT.paint(0xf0e3a0));
      }
    } else { // teak on stone plinths, shade sails, string lights, climbing roses
      const t = teak();
      for (const x of postsX) for (const sz of [-1, 1]) {
        k.add(rbox(0.36, 0.5, 0.36, 0.02), MAT.stone('sandstone'), x, 0.25, sz * (d / 2 - 0.18));
        k.add(rbox(0.16, H - 0.5, 0.16, 0.02), t, x, 0.5 + (H - 0.5) / 2, sz * (d / 2 - 0.18));
      }
      for (const sz of [-1, 1]) k.add(rbox(w + 0.3, 0.2, 0.12, 0.015), t, 0, H - 0.1, sz * (d / 2 - 0.18));
      const n = Math.round(w / 0.6);
      for (let i = 0; i <= n; i++) k.add(rbox(0.08, 0.14, d + 0.2, 0.012), t, -w / 2 + i * (w / n), H + 0.07, 0);
      const sail = MAT.fabric(0xf1ece2, { weave: 'linen' });
      for (let i = 0; i < n; i += 2) {
        const x = -w / 2 + (i + 0.5) * (w / n);
        k.add(soft(w / n - 0.1, 0.015, d - 0.5, { r: 0.006, warp: (v, nn) => { v.y -= 0.12 * (1 - nn.z * nn.z); } }), sail, x, H + 0.15, 0);
      }
      // string lights: catenaries across, bulbs share one emissive material
      const bulbM = glow(0xffcf8a, 2.6);
      const cable = MAT.metal('blackSteel');
      const bulb = sphere(0.025, 10, 8);
      const bulbs = new Kit();
      for (let i = 0; i < 4; i++) {
        const z = -d / 2 + 0.4 + i * ((d - 0.8) / 3);
        const pts = [];
        for (let j = 0; j <= 12; j++) { const f = j / 12; pts.push([-w / 2 + 0.1 + f * (w - 0.2), H - 0.22 - Math.sin(f * PI) * 0.35, z]); }
        k.add(tube(pts, 0.003, 60, 4), cable);
        for (let j = 1; j < 12; j++) { const p = pts[j]; bulbs.add(bulb, bulbM, p[0], p[1] - 0.05, p[2], 0, 0, 0, [1, 1.25, 1]); }
      }
      k.group.add(bulbs.build());
      fixtures.push({ position: new THREE.Vector3(-w / 4, H - 0.5, 0), color: 0xffcf8a, intensity: 1.3, distance: 7, mats: [bulbM], kind: 'point' });
      fixtures.push({ position: new THREE.Vector3(w / 4, H - 0.5, 0), color: 0xffcf8a, intensity: 1.3, distance: 7, mats: [bulbM], kind: 'point' });
      for (const [px, pz] of [[postsX[0], d / 2 - 0.18], [postsX[postsX.length - 1], d / 2 - 0.18], [postsX[0], -(d / 2 - 0.18)]]) {
        foliage(k, px, 0.5, pz, 0.3, H - 0.4, 110, 101 + pz + px, vine, { leafL: 0.08, leafW: 0.04 });
        flowers(k, px, 1.2, pz, 0.28, 14, 102 + px, MAT.fabric(0xd9667a, { weave: 'velvet' }), MAT.paint(0xe7c86a));
      }
      foliage(k, 0, H + 0.12, d / 2 - 0.18, w * 0.4, 0.12, 120, 103, vine, { leafL: 0.08, leafW: 0.04 });
    }
    return finish(k.build(), slot, { w, d, h: H }, {
      fixtures, anchors: { use: { x: 0, y: 0, z: 0, yaw: 0 } },
    });
  };
}
function pergolaDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 6.0, 4.2, 2.8);
  const k = new Kit();
  const t = rotWood();
  const R = rand(111);
  const xs = [-w / 2 + 0.1, w / 2 - 0.1];
  k.add(rbox(0.15, h - 0.2, 0.15, 0.015), t, xs[0], (h - 0.2) / 2, -(d / 2 - 0.1), 0, 0, 0.04);
  k.add(rbox(0.15, h - 0.2, 0.15, 0.015), t, xs[1], (h - 0.2) / 2, -(d / 2 - 0.1), 0, 0, -0.03);
  k.add(rbox(0.15, h - 0.2, 0.15, 0.015), t, xs[0] + 0.1, (h - 0.2) / 2 - 0.05, d / 2 - 0.1, 0.12, 0, 0.1);
  k.add(rbox(0.15, h * 0.4, 0.15, 0.015), t, xs[1], h * 0.2, d / 2 - 0.1); // snapped post
  k.add(rbox(0.15, h * 0.5, 0.15, 0.015), t, xs[1] - 0.6, 0.08, d / 2 + 0.3, PI / 2, 0.7, 0);
  k.add(rbox(w + 0.4, 0.22, 0.09, 0.012), t, 0, h - 0.31, -(d / 2 - 0.1));
  // fallen front beam leaning to the ground
  beam(k, [xs[0] + 0.1, h - 0.3, d / 2 - 0.1], [xs[1] + 0.2, 0.1, d / 2 + 0.1], 0.09, 0.22, t);
  for (let i = 0; i < 9; i++) {
    if (R() < 0.4) { k.add(rbox(0.07, 0.18, d * 0.6, 0.01), t, (R() - 0.5) * w, 0.05, (R() - 0.5) * d, 0, R() * PI, PI / 2); continue; }
    k.add(rbox(0.07, 0.18, d + 0.5, 0.01), t, -w / 2 + i * (w / 8), h - 0.2 - R() * 0.4, -0.2, 0.25 + R() * 0.15, 0, (R() - 0.5) * 0.2);
  }
  const dead = MAT.leaf(0x6f6142);
  for (let i = 0; i < 6; i++) foliage(k, (R() - 0.5) * w, R() * 0.4, (R() - 0.5) * d, 0.5, 0.4, 25, 120 + i, dead, { leafL: 0.1, leafW: 0.04 });
  debris(k, w, d, 20, 121, t);
  return finish(k.build(), slot, { w, d, h }, {});
}

// ================================================================== swing
function swingBuild(style, def) {
  return (ctx, slot, vid) => {
    const { w, d, h } = dims(slot, 2.2, 1.6, 2.2);
    const k = new Kit();
    const cm = cushionMat(cushColor(CUSHION_VARIANTS, vid, def));
    const H = Math.min(h, 2.3);
    let pivotY, seatY;
    const seat = new Kit();
    if (style === 0) { // classic A-frame with slatted bench on chains
      const t = teak();
      const ang = Math.atan2(d / 2 - 0.1, H);
      const L = Math.hypot(H, d / 2 - 0.1);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.09, L, 0.09, 0.012), t, sx * (w / 2 - 0.1), H / 2, sz * (d / 4 - 0.05), -sz * ang);
      for (const sx of [-1, 1]) k.add(rbox(0.06, 0.06, d * 0.55, 0.01), t, sx * (w / 2 - 0.1), 0.7, 0);
      k.add(rbox(w, 0.14, 0.1, 0.015), t, 0, H - 0.05, 0);
      pivotY = H - 0.12;
      const bw = Math.min(1.5, w - 0.5), sy = -(pivotY - 0.46);
      for (let i = 0; i < 6; i++) seat.add(rbox(bw, 0.025, 0.055, 0.006), t, 0, sy, -0.2 + i * 0.07);
      for (const sx of [-1, 1]) {
        seat.add(rbox(0.05, 0.5, 0.05, 0.008), t, sx * bw / 2, sy + 0.2, -0.26, -0.15);
        seat.add(rbox(0.06, 0.04, 0.5, 0.008), t, sx * bw / 2, sy + 0.24, 0);
        seat.add(rbox(0.04, 0.24, 0.04, 0.006), t, sx * bw / 2, sy + 0.12, 0.22);
      }
      for (let i = 0; i < 4; i++) seat.add(rbox(bw, 0.07, 0.02, 0.006), t, 0, sy + 0.15 + i * 0.11, -0.25 - i * 0.017, -0.15);
      cushion(seat, bw - 0.08, 0.06, 0.42, cm, 0, sy + 0.045, 0.0, { puff: 0.15 });
      pillow(seat, 0.4, cushionMat(0x2f4f63), -bw / 2 + 0.3, sy + 0.25, -0.17, 0.35);
      const cm2 = MAT.metal('chrome');
      for (const sx of [-1, 1]) {
        chain(seat, [sx * (bw / 2 + 0.02), 0, 0], [sx * (bw / 2), sy + 0.27, 0.24], cm2);
        chain(seat, [sx * (bw / 2 + 0.02), 0, 0], [sx * (bw / 2), sy + 0.27, -0.22], cm2);
        k.add(torus(0.03, 0.007, 8, 16), cm2, sx * (bw / 2 + 0.02), pivotY + 0.02, 0);
      }
      seatY = 0.46;
    } else if (style === 1) { // modern hanging egg chair on a curved stand
      const fm = powder(0x2b2c2e);
      k.add(lathe([[0, 0], [0.42, 0], [0.44, 0.02], [0.4, 0.05], [0, 0.06]], 48), fm, 0, 0, -0.15);
      k.add(tube([[0, 0.05, -0.35], [0, 0.6, -0.55], [0, 1.4, -0.55], [0, 1.95, -0.3], [0, 2.02, 0.0], [0, 1.95, 0.12]], 0.035, 80, 12), fm);
      pivotY = Math.min(H, 2.0) - 0.08;
      k.add(torus(0.04, 0.01, 8, 18), MAT.metal('chrome'), 0, pivotY + 0.02, 0.1, 0, PI / 2);
      const top = -0.5;
      chain(seat, [0, 0, 0.1], [0, top, 0.1], MAT.metal('chrome'));
      const eh = 1.2, er = 0.5;
      const prof = [];
      for (let i = 0; i <= 24; i++) { const f = i / 24; const a = f * PI; prof.push([Math.max(0.02, Math.sin(a) * er * (f < 0.55 ? 1 : 0.85 + 0.15 * Math.cos((f - 0.55) * 3))), -Math.cos(a) * eh / 2]); }
      const outer = metreUV(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 48, 0.95, TAU - 1.9));
      const inner = metreUV(new THREE.LatheGeometry(prof.slice().reverse().map(([a, b]) => new THREE.Vector2(a * 0.95, b * 0.97)), 48, 0.95, TAU - 1.9));
      const wicker = MAT.fabric(0x3a3633, { weave: 'wool' });
      const ec = top - eh / 2 - 0.02;
      seat.add(outer, wicker, 0, ec, 0.1);
      seat.add(inner, wicker, 0, ec, 0.1);
      // wicker ribs
      for (let i = 0; i < 18; i++) {
        const phi = 0.95 + (i / 17) * (TAU - 1.9);
        const pts = prof.filter((_, j) => j % 2 === 0).map(([r, y]) => [Math.sin(phi) * r * 1.005, ec + y, 0.1 + Math.cos(phi) * r * 1.005]);
        seat.add(tube(pts, 0.006, 40, 5), MAT.fabric(0x2a2725, { weave: 'wool' }));
      }
      // opening rim
      const rim = [];
      for (let i = 0; i <= 24; i++) { const [r, y] = prof[i]; rim.push([Math.sin(0.95) * r, ec + y, 0.1 + Math.cos(0.95) * r]); }
      for (let i = 23; i >= 0; i--) { const [r, y] = prof[i]; rim.push([-Math.sin(0.95) * r, ec + y, 0.1 + Math.cos(0.95) * r]); }
      seat.add(tube(rim, 0.014, 160, 8, true), MAT.fabric(0x2a2725, { weave: 'wool' }));
      const sy = ec - eh * 0.18;
      seat.add(soft(0.7, 0.13, 0.62, { r: 0.06, puff: 0.15, warp: (v, n) => { const s = 1 - 0.25 * n.z * n.z; v.x *= s; } }), cm, 0, sy, 0.12);
      seat.add(soft(0.62, 0.55, 0.14, { r: 0.06, puff: 0.1, warp: (v, n) => { v.z += 0.08 * n.x * n.x; } }), cm, 0, sy + 0.3, -0.2, -0.15);
      pillow(seat, 0.34, cushionMat(0xd8b56a), 0.05, sy + 0.24, -0.06, 0.35);
      seatY = pivotY + sy + 0.06;
    } else { // premium canopy swing: steel frame, fabric roof, 3-seat cushioned bench
      const fm = powder(0x30302e);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) beam(k, [sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.1)], [sx * (w / 2 - 0.08), H - 0.15, sz * 0.12], 0.06, 0.06, fm);
        k.add(rbox(0.06, 0.06, d - 0.2, 0.01), fm, sx * (w / 2 - 0.08), 0.03, 0);
        k.add(rbox(0.06, 0.05, d * 0.5, 0.01), fm, sx * (w / 2 - 0.08), 0.9, 0);
      }
      k.add(rbox(w, 0.08, 0.08, 0.012), fm, 0, H - 0.15, 0);
      const can = MAT.fabric(cushColor(CUSHION_VARIANTS, vid, def), { weave: 'cotton' });
      for (const sz of [-1, 1]) k.add(soft(w + 0.1, 0.02, d * 0.42, { r: 0.008, warp: (v, n) => { v.y += (1 - (n.z * sz + 1) / 2) * 0.22; v.y -= Math.sin((n.x + 1) * PI * 4) * 0.004; } }), can, 0, H - 0.06, sz * d * 0.21, sz * 0.32);
      for (const sz of [-1, 1]) {
        const v = new Kit();
        for (let i = 0; i < 16; i++) v.add(soft(w / 16 + 0.002, 0.1, 0.008, { r: 0.003, warp: (vv, nn) => { if (nn.y < 0) vv.y += (nn.x * nn.x) * 0.03; } }), can, -w / 2 + (i + 0.5) * (w / 16), 0, 0);
        const vg = v.build();
        vg.position.set(0, H - 0.2 - 0.05, sz * (d * 0.42 + 0.02));
        k.group.add(vg);
      }
      pivotY = H - 0.2;
      const bw = Math.min(1.7, w - 0.4), sy = -(pivotY - 0.46);
      seat.add(rbox(bw, 0.05, 0.6, 0.01), fm, 0, sy - 0.03, 0);
      seat.add(rbox(bw, 0.5, 0.04, 0.01), fm, 0, sy + 0.25, -0.3, -0.12);
      for (const sx of [-1, 1]) seat.add(rbox(0.04, 0.04, 0.6, 0.008), fm, sx * bw / 2, sy + 0.22, 0);
      const n = 3, cw = bw / n;
      for (let i = 0; i < n; i++) {
        const x = -bw / 2 + cw * (i + 0.5);
        cushion(seat, cw - 0.01, 0.1, 0.56, cm, x, sy + 0.05, 0.01, { puff: 0.1 });
        cushion(seat, cw - 0.02, 0.42, 0.12, cm, x, sy + 0.3, -0.22, { upright: true, rx: -0.12 });
      }
      pillow(seat, 0.4, cushionMat(0xb8673f), bw / 2 - 0.3, sy + 0.28, -0.12, 0.3);
      for (const sx of [-1, 1]) {
        rod(seat, [sx * (bw / 2), 0, 0], [sx * (bw / 2), sy + 0.22, 0.25], 0.008, MAT.metal('chrome'));
        rod(seat, [sx * (bw / 2), 0, 0], [sx * (bw / 2), sy + 0.22, -0.25], 0.008, MAT.metal('chrome'));
        k.add(torus(0.03, 0.007, 8, 16), MAT.metal('chrome'), sx * (bw / 2), pivotY + 0.02, 0);
      }
      seatY = 0.46;
    }
    const pivot = k.pivot(0, pivotY, 0);
    pivot.add(seat.build());
    const fw = style === 1 ? 1.0 : w, fd = style === 1 ? 1.0 : d;
    return finish(k.build(), slot, { w, d, h: H }, {
      footprint: [fw, fd],
      parts: { seat: pivot },
      anchors: { seat: { x: 0, y: seatY, z: style === 1 ? 0.12 : 0.05, yaw: 0 } },
    });
  };
}
function swingDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 2.2, 1.6, 2.2);
  const k = new Kit();
  const t = rotWood();
  const H = Math.min(h, 2.3);
  const ang = Math.atan2(d / 2 - 0.1, H), L = Math.hypot(H, d / 2 - 0.1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(rbox(0.09, L, 0.09, 0.012), t, sx * (w / 2 - 0.1), H / 2, sz * (d / 4 - 0.05), -sz * ang);
  k.add(rbox(w, 0.14, 0.1, 0.015), t, 0, H - 0.05, 0, 0, 0, 0.02);
  const bw = Math.min(1.5, w - 0.5);
  const cm = rust('blackSteel');
  // one chain snapped: the bench hangs from the left and rests on the ground on the right
  const bench = sub((b) => {
    const R = rand(131);
    for (let i = 0; i < 6; i++) if (R() > 0.25) b.add(rbox(bw, 0.025, 0.055, 0.006), t, 0, 0, -0.2 + i * 0.07, 0, 0, (R() - 0.5) * 0.05);
    for (const sx of [-1, 1]) b.add(rbox(0.05, 0.5, 0.05, 0.008), t, sx * bw / 2, 0.2, -0.26, -0.15);
    for (let i = 0; i < 2; i++) b.add(rbox(bw, 0.07, 0.02, 0.006), t, 0, 0.2 + i * 0.15, -0.27, -0.15);
    b.add(soft(bw * 0.6, 0.05, 0.4, { r: 0.02, puff: 0.1 }), torn(), -0.2, 0.04, 0, 0, 0.1, 0);
  }, -0.05, 0.36, 0);
  bench.rotation.z = -0.32;
  k.group.add(bench);
  const lx = -bw / 2, ly = 0.36 + Math.sin(0.32) * bw / 2 + 0.1;
  chain(k, [lx, H - 0.12, 0], [lx + 0.02, ly, 0.22], cm);
  chain(k, [lx, H - 0.12, 0], [lx + 0.02, ly, -0.22], cm);
  chain(k, [bw / 2, H - 0.12, 0], [bw / 2 + 0.02, H - 0.9, 0.02], cm); // broken stub
  chain(k, [bw / 2 + 0.3, 0.02, 0.4], [bw / 2 + 0.9, 0.02, 0.1], cm); // fallen piece
  debris(k, w, d, 10, 132, t);
  return finish(k.build(), slot, { w, d, h: H }, { footprint: [w, d] });
}

// ================================================================== garden bench
function benchBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 1.6, 0.65, 0.9);
    const k = new Kit();
    let seatY = 0.45;
    if (style === 0) { // Lutyens-style teak bench with curved top rail and scroll arms
      const t = teak();
      const iw = w - 0.14;
      for (const sx of [-1, 1]) {
        const x = sx * (w / 2 - 0.035);
        k.add(rbox(0.06, 0.62, 0.06, 0.01), t, x, 0.31, d / 2 - 0.06);
        k.add(rbox(0.06, h, 0.06, 0.01), t, x, h / 2, -d / 2 + 0.06);
        k.add(tube([[x, 0.62, d / 2 - 0.02], [x, 0.66, d / 2 - 0.12], [x, 0.66, -d / 2 + 0.15], [x, 0.7, -d / 2 + 0.06]], 0.03, 40, 10), t);
        k.add(rbox(0.04, 0.08, d - 0.1, 0.008), t, x, 0.12, 0);
        k.add(rbox(0.04, 0.08, d - 0.1, 0.008), t, x, 0.4, 0);
      }
      for (const sz of [-1, 1]) k.add(rbox(iw, 0.07, 0.04, 0.008), t, 0, 0.4, sz * (d / 2 - 0.06));
      for (let i = 0; i < 5; i++) k.add(rbox(iw, 0.025, 0.07, 0.006), t, 0, 0.445, -d / 2 + 0.12 + i * ((d - 0.2) / 4));
      const arch = []; // curved top rail (Lutyens camel-back)
      for (let i = 0; i <= 10; i++) { const f = i / 10; arch.push([-iw / 2 + f * iw, h - 0.08 + Math.pow(Math.sin(f * PI), 2) * 0.07, -d / 2 + 0.06]); }
      k.add(tube(arch, 0.035, 60, 10), t);
      k.add(rbox(iw, 0.05, 0.035, 0.008), t, 0, 0.55, -d / 2 + 0.06);
      const n = Math.floor(iw / 0.1);
      for (let i = 0; i < n; i++) {
        const x = -iw / 2 + 0.06 + i * ((iw - 0.12) / (n - 1));
        const f = (x + iw / 2) / iw;
        const top = h - 0.1 + Math.pow(Math.sin(f * PI), 2) * 0.07;
        k.add(rbox(0.035, top - 0.57, 0.02, 0.005), t, x, (top + 0.57) / 2, -d / 2 + 0.06);
      }
    } else if (style === 1) { // modern: concrete end slabs with a teak slat seat and floating back
      const cm = MAT.concrete(0xb9b5ae);
      for (const sx of [-1, 1]) k.add(rbox(0.1, 0.42, d, 0.012), cm, sx * (w / 2 - 0.05), 0.21, 0);
      const n = 7;
      for (let i = 0; i < n; i++) k.add(rbox(w - 0.02, 0.04, (d - 0.04) / n - 0.012, 0.008), teak(), 0, 0.44, -d / 2 + 0.02 + (i + 0.5) * ((d - 0.04) / n));
      const fm = powder(0x2b2c2e);
      for (const sx of [-1, 1]) k.add(rbox(0.03, 0.42, 0.03, 0.005), fm, sx * (w / 2 - 0.2), 0.67, -d / 2 + 0.04, -0.12);
      for (let i = 0; i < 3; i++) k.add(rbox(w - 0.3, 0.07, 0.025, 0.008), teak(), 0, 0.62 + i * 0.1, -d / 2 + 0.06 - i * 0.012, -0.12);
      seatY = 0.46;
    } else { // contemporary sculptural travertine plinth with cushioned teak seat and bolsters
      k.add(rbox(w * 0.86, 0.36, d * 0.7, 0.03), MAT.marble('travertine'), 0, 0.18, 0.02);
      k.add(rbox(w, 0.05, d, 0.015), teak(), 0, 0.385, 0);
      cushion(k, w - 0.06, 0.07, d - 0.06, cushionMat(0xd8ccb4), 0, 0.445, 0, { puff: 0.1 });
      for (const sx of [-1, 1]) {
        const b = lathe([[0, -0.3], [0.1, -0.3], [0.11, -0.29], [0.11, 0.29], [0.1, 0.3], [0, 0.3]], 24);
        k.add(b, cushionMat(0x8c6a4a), sx * (w / 2 - 0.14), 0.58, -0.02, PI / 2);
      }
      k.add(rbox(w * 0.7, 0.4, 0.08, 0.03), MAT.marble('travertine'), 0, 0.6, -d / 2 + 0.04);
      seatY = 0.48;
    }
    return finish(k.build(), slot, { w, d, h }, { footprint: [w, d], anchors: { seat: { x: 0, y: seatY, z: 0.08, yaw: 0 } } });
  };
}
function benchDamaged(ctx, slot) {
  const { w, d, h } = dims(slot, 1.6, 0.65, 0.9);
  const k = new Kit();
  const t = rotWood();
  const iron = rust('blackSteel');
  const R = rand(141);
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 0.04);
    k.add(tube([[x, 0, d / 2 - 0.05], [x, 0.42, d / 2 - 0.1], [x, 0.62, d / 2 - 0.05], [x, 0.66, 0], [x, 0.62, -d / 2 + 0.1], [x, h, -d / 2 + 0.05]], 0.02, 60, 8), iron);
    k.add(tube([[x, 0, -d / 2 + 0.05], [x, 0.42, -d / 2 + 0.1]], 0.02, 10, 8), iron);
  }
  for (let i = 0; i < 6; i++) {
    if (R() < 0.3) { k.add(rbox(w * 0.6, 0.025, 0.06, 0.006), t, (R() - 0.5) * 0.6, 0.015, d / 2 + 0.2 + R() * 0.2, 0, (R() - 0.5) * 0.6, 0); continue; }
    k.add(rbox(w - 0.04, 0.025, 0.06, 0.006), t, 0, 0.43 - (i === 2 ? 0.05 : 0), -d / 2 + 0.1 + i * 0.09, 0, 0, i === 2 ? 0.08 : (R() - 0.5) * 0.03);
  }
  for (let i = 0; i < 3; i++) if (R() > 0.3) k.add(rbox(w - 0.04, 0.07, 0.022, 0.006), t, 0, 0.6 + i * 0.1, -d / 2 + 0.07 - i * 0.01, -0.1);
  foliage(k, -w / 2 + 0.1, 0, 0.1, 0.25, 0.3, 30, 142, MAT.leaf(0x55703a), { leafL: 0.09, leafW: 0.03 });
  debris(k, w, d + 0.3, 8, 143, t);
  return finish(k.build(), slot, { w, d, h }, { footprint: [w, d] });
}

// ================================================================== fire pit
function flameSet(k, y, r, mat) {
  const flames = [];
  const R = rand(151);
  const cone = lathe([[0, 0], [0.05, 0.02], [0.06, 0.1], [0.03, 0.25], [0, 0.34]], 12);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + R(), rr = i === 0 ? 0 : r * (0.3 + R() * 0.4);
    const m = k.mesh(cone, mat, Math.cos(a) * rr, y, Math.sin(a) * rr);
    const s = i === 0 ? 1.3 : 0.6 + R() * 0.5;
    m.scale.set(s, s, s);
    m.castShadow = false;
    m.userData.base = s;
    m.userData.ph = R() * 10;
    flames.push(m);
  }
  return (dt, time) => {
    for (const f of flames) {
      const b = f.userData.base, p = f.userData.ph;
      const n = Math.sin(time * 9 + p) * 0.12 + Math.sin(time * 15.7 + p * 2) * 0.08;
      f.scale.set(b * (1 - n * 0.4), b * (1 + n), b * (1 - n * 0.4));
      f.rotation.y = time * 0.6 + p;
    }
  };
}

function firepitBuild(style, def) {
  return (ctx, slot, vid) => {
    const { w, d } = dims(slot, 3.6, 3.6, 0.9);
    const k = new Kit();
    const R0 = Math.min(w, d) / 2;
    const fm = MAT.emissive(0xff8a2a, 3.2);
    const cm = cushionMat(cushColor(CUSHION_VARIANTS, vid, def));
    let flameY, animate;
    const anchors = {};
    const seatR = R0 - 0.45;
    if (style === 0) { // fieldstone pit + three curved teak benches
      const pr = 0.55;
      const st = MAT.stone('riverRock');
      const R = rand(152);
      for (let row = 0; row < 3; row++) for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + row * 0.22;
        k.add(soft(0.24 + R() * 0.06, 0.13, 0.2, { r: 0.05, puff: 0.1 }), st, Math.cos(a) * pr, 0.065 + row * 0.12, Math.sin(a) * pr, 0, -a + PI / 2, (R() - 0.5) * 0.1);
      }
      k.add(cyl(pr - 0.1, pr - 0.1, 0.05, 32), MAT.dirty(MAT.concrete(0x3a3532), 0.6), 0, 0.2, 0);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; rod(k, [Math.cos(a) * 0.25, 0.25, Math.sin(a) * 0.25], [Math.cos(a + 2.5) * 0.2, 0.32, Math.sin(a + 2.5) * 0.2], 0.04, MAT.bark()); }
      flameY = 0.26;
      const t = teak();
      for (let b = 0; b < 3; b++) {
        const a0 = (b / 3) * TAU + PI / 2 - 0.6, a1 = a0 + 1.2;
        const segs = 9;
        for (let i = 0; i < segs; i++) {
          const a = a0 + ((i + 0.5) / segs) * (a1 - a0);
          for (let j = 0; j < 4; j++) {
            const rr = seatR - 0.18 + j * 0.12;
            k.add(rbox(rr * (a1 - a0) / segs + 0.01, 0.035, 0.1, 0.008), t, Math.cos(a) * rr, 0.43, Math.sin(a) * rr, 0, -a + PI / 2, 0);
          }
        }
        for (const a of [a0 + 0.12, a1 - 0.12]) for (const rr of [seatR - 0.18, seatR + 0.18]) k.add(rbox(0.06, 0.41, 0.06, 0.01), t, Math.cos(a) * rr, 0.205, Math.sin(a) * rr, 0, -a);
        if (b === 0) anchors.seat = { x: Math.cos(a0 + 0.6) * seatR, y: 0.45, z: Math.sin(a0 + 0.6) * seatR, yaw: Math.atan2(-Math.cos(a0 + 0.6), -Math.sin(a0 + 0.6)) };
      }
    } else if (style === 1) { // square concrete gas fire table + four aluminium lounge chairs
      const s = 1.0;
      k.add(rbox(s, 0.38, s, 0.02), MAT.concrete(0x9d9993), 0, 0.19, 0);
      k.add(box(s - 0.36, 0.01, s - 0.36), MAT.metal('blackSteel'), 0, 0.385, 0);
      const R = rand(153);
      for (let i = 0; i < 120; i++) k.add(sphere(0.012, 6, 4), MAT.glass({ tint: 0x7fa6b8, opacity: 0.8 }), (R() - 0.5) * (s - 0.4), 0.39, (R() - 0.5) * (s - 0.4));
      flameY = 0.39;
      const chair = new Kit();
      const seatTop = loungeSeat(chair, 'modern', 0.82, 0.82, 0.78, 1, cm);
      const cg = chair.build();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + PI / 2;
        const c = cg.clone();
        c.position.set(Math.cos(a) * seatR, 0, Math.sin(a) * seatR);
        c.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
        k.group.add(c);
      }
      anchors.seat = { x: 0, y: seatTop, z: seatR - 0.12, yaw: PI };
    } else { // corten bowl + curved upholstered bench ring
      k.add(lathe([[0, 0], [0.25, 0], [0.28, 0.05], [0.25, 0.1], [0.32, 0.12], [0.6, 0.34], [0.62, 0.36], [0.6, 0.37], [0.3, 0.2], [0, 0.18]], 48), MAT.metal('copper'), 0, 0, 0);
      k.add(cyl(0.5, 0.42, 0.02, 32), MAT.dirty(MAT.concrete(0x2b2724), 0.6), 0, 0.27, 0);
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; rod(k, [Math.cos(a) * 0.22, 0.3, Math.sin(a) * 0.22], [Math.cos(a + 2.6) * 0.2, 0.36, Math.sin(a + 2.6) * 0.2], 0.04, MAT.bark()); }
      flameY = 0.3;
      const arc = PI * 1.35, a0 = PI / 2 - arc / 2 + PI; // open towards +z
      const segs = 7;
      for (let i = 0; i < segs; i++) {
        const a = a0 + ((i + 0.5) / segs) * arc;
        const sw = seatR * (arc / segs) + 0.02;
        k.add(rbox(sw, 0.3, 0.6, 0.03), MAT.stone('limestone'), Math.cos(a) * seatR, 0.15, Math.sin(a) * seatR, 0, -a + PI / 2);
        cushion(k, sw - 0.03, 0.1, 0.56, cm, Math.cos(a) * seatR, 0.35, Math.sin(a) * seatR, { ry: -a + PI / 2, puff: 0.08 });
        const br = seatR + 0.27;
        cushion(k, sw * (br / seatR) - 0.04, 0.38, 0.14, cm, Math.cos(a) * br, 0.6, Math.sin(a) * br, { upright: true, ry: -a - PI / 2, rx: 0.12 });
      }
      for (const f of [0.15, 0.85]) { const a = a0 + f * arc; pillow(k, 0.42, cushionMat(0xb8673f), Math.cos(a) * (seatR + 0.1), 0.6, Math.sin(a) * (seatR + 0.1), 0.3, -a - PI / 2); }
      const am = a0 + arc / 2;
      anchors.seat = { x: Math.cos(am) * seatR, y: 0.4, z: Math.sin(am) * seatR, yaw: Math.atan2(-Math.cos(am), -Math.sin(am)) };
    }
    animate = flameSet(k, flameY, 0.25, fm);
    return finish(k.build(), slot, { w: R0 * 2, d: R0 * 2, h: 0.9 }, {
      footprint: [style === 1 ? 1.0 : 1.2, style === 1 ? 1.0 : 1.2],
      anchors,
      animate,
      fixtures: [{ position: new THREE.Vector3(0, flameY + 0.35, 0), color: 0xff9a40, intensity: 2.2, distance: 8, mats: [fm], kind: 'point' }],
    });
  };
}
function firepitDamaged(ctx, slot) {
  const { w, d } = dims(slot, 3.6, 3.6, 0.9);
  const k = new Kit();
  const R0 = Math.min(w, d) / 2;
  const st = MAT.dirty(MAT.stone('riverRock'), 0.6);
  const R = rand(161);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TAU, fallen = R() < 0.35;
    const rr = fallen ? 0.7 + R() * 0.4 : 0.55;
    k.add(soft(0.26, 0.13, 0.2, { r: 0.05 }), st, Math.cos(a) * rr, 0.065 + (fallen ? 0 : (i % 2) * 0.12), Math.sin(a) * rr, R() * 0.5, -a + PI / 2, R() * 0.4);
  }
  k.add(cyl(0.45, 0.5, 0.04, 28), MAT.concrete(0x4d4a47), 0, 0.02, 0);
  for (let i = 0; i < 6; i++) rod(k, [(R() - 0.5) * 0.6, 0.05, (R() - 0.5) * 0.6], [(R() - 0.5) * 0.6, 0.06, (R() - 0.5) * 0.6], 0.03, MAT.dirty(MAT.bark(), 0.9));
  const t = rotWood();
  for (let b = 0; b < 2; b++) {
    const a = b * 2.6 + 0.5, rr = R0 - 0.45;
    k.add(rbox(1.0, 0.035, 0.4, 0.008), t, Math.cos(a) * rr, 0.15, Math.sin(a) * rr, 0.3, -a + PI / 2, 0.2);
    k.add(rbox(0.06, 0.41, 0.06, 0.01), t, Math.cos(a) * rr + 0.3, 0.205, Math.sin(a) * rr);
  }
  debris(k, R0 * 1.6, R0 * 1.6, 16, 162, t);
  return finish(k.build(), slot, { w: R0 * 2, d: R0 * 2, h: 0.9 }, { footprint: [1.2, 1.2] });
}

// ================================================================== dock fishing chair
function rodAndHolder(k, x, y, z) {
  const hm = MAT.metal('brushedSteel');
  k.add(cyl(0.022, 0.018, 0.22, 16, true), hm, x, y, z, -0.6);
  k.add(rbox(0.06, 0.04, 0.06, 0.008), hm, x, y - 0.1, z + 0.06);
  const dir = new THREE.Vector3(0, Math.cos(0.6), Math.sin(0.6));
  const base = new THREE.Vector3(x, y - 0.12, z - 0.07);
  const tip = base.clone().addScaledVector(dir, 2.1);
  const butt = base.clone().addScaledVector(dir, 0.05);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const e = new THREE.Euler().setFromQuaternion(q);
  const m = butt.clone().lerp(tip, 0.5);
  k.add(cyl(0.004, 0.012, 2.05, 8), MAT.plastic(0x1d2a3a, { gloss: 0.8 }), m.x, m.y, m.z, e.x, e.y, e.z);
  const g = base.clone().addScaledVector(dir, 0.35);
  k.add(cyl(0.016, 0.016, 0.25, 12), MAT.leather(0x2a1e16), g.x, g.y, g.z, e.x, e.y, e.z);
  const rl = base.clone().addScaledVector(dir, 0.5);
  k.add(cyl(0.04, 0.04, 0.05, 20), MAT.metal('gunmetal'), rl.x + 0.03, rl.y, rl.z + 0.03, 0, 0, PI / 2);
  for (let i = 1; i <= 4; i++) { const p = base.clone().addScaledVector(dir, 0.6 + i * 0.35); k.add(torus(0.008, 0.0015, 4, 10), MAT.metal('chrome'), p.x, p.y + 0.01, p.z + 0.01, 0.6); }
  k.add(tube([[tip.x, tip.y, tip.z], [tip.x, tip.y - 0.4, tip.z + 0.25], [tip.x, 0.1, tip.z + 0.4]], 0.0008, 20, 3), MAT.plastic(0xeeeeee));
}

function dockSeatBuild(style) {
  return (ctx, slot, vid) => {
    const { w, d, h } = dims(slot, 0.8, 0.95, 1.0);
    const k = new Kit();
    let seatY = 0.36;
    if (style === 0) { // teak Adirondack
      const t = teak();
      for (const sx of [-1, 1]) {
        k.add(extrude([[-d / 2 + 0.05, 0.36], [d / 2 - 0.02, 0.4], [d / 2 - 0.02, 0.32], [-d / 2 + 0.2, 0.0], [-d / 2 + 0.08, 0.0]], 0.035, 0.005), t, sx * (w / 2 - 0.1), 0, 0, 0, -PI / 2);
        k.add(rbox(0.05, 0.56, 0.05, 0.008), t, sx * (w / 2 - 0.08), 0.28, d / 2 - 0.12);
        k.add(rbox(0.15, 0.025, d * 0.75, 0.008), t, sx * (w / 2 - 0.07), 0.57, 0.02);
      }
      for (let i = 0; i < 6; i++) k.add(rbox(w - 0.22, 0.022, 0.06, 0.006), t, 0, 0.4 - i * 0.012, d / 2 - 0.08 - i * 0.075, 0.12);
      const n = 7, a = 0.55;
      for (let i = 0; i < n; i++) {
        const x = -0.24 + i * (0.48 / (n - 1));
        const bh = 0.72 + Math.cos((i / (n - 1) - 0.5) * PI) * 0.12;
        const [yy, zz] = onBack(0.3, -d / 2 + 0.18, a, bh / 2);
        k.add(rbox(0.065, bh, 0.02, 0.008), t, x, yy, zz, -a, 0, -x * 0.25);
      }
      for (const tt of [0.18, 0.52]) { const [yy, zz] = onBack(0.3, -d / 2 + 0.18, a, tt, -0.025); k.add(rbox(0.5, 0.05, 0.025, 0.006), t, 0, yy, zz, -a); }
      rodAndHolder(k, w / 2 - 0.05, 0.62, -0.1);
      seatY = 0.38;
    } else if (style === 1) { // aluminium director-style deck chair with canvas
      const fm = MAT.metal('aluminium');
      const canvas = MAT.fabric(0x2f4f63, { weave: 'cotton' });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) k.add(cyl(0.014, 0.014, 0.66, 12), fm, sx * (w / 2 - 0.06), 0.33, sz * (d / 2 - 0.2));
        k.add(rbox(0.05, 0.03, d - 0.3, 0.01), MAT.wood('teak'), sx * (w / 2 - 0.06), 0.67, 0);
        k.add(cyl(0.014, 0.014, 0.5, 12), fm, sx * (w / 2 - 0.06), 0.9, -d / 2 + 0.2);
        rod(k, [sx * (w / 2 - 0.06), 0.05, d / 2 - 0.2], [sx * (w / 2 - 0.06), 0.4, -d / 2 + 0.2], 0.01, fm);
      }
      k.add(soft(w - 0.12, 0.02, d - 0.42, { r: 0.008, warp: (v, n) => { v.y -= 0.02 * (1 - n.x * n.x); } }), canvas, 0, 0.44, 0);
      k.add(soft(w - 0.12, 0.26, 0.02, { r: 0.008, warp: (v, n) => { v.z -= 0.02 * (1 - n.x * n.x); } }), canvas, 0, 0.98, -d / 2 + 0.2);
      k.add(rbox(0.36, 0.2, 0.22, 0.02), MAT.plastic(0x3c5a48, { gloss: 0.4 }), -w / 2 + 0.2, 0.1, d / 2 - 0.08);
      rodAndHolder(k, w / 2 - 0.06, 0.72, -0.05);
      seatY = 0.45;
    } else { // swivel captain's chair on a pedestal with tackle drawer
      const t = teak();
      k.add(lathe([[0, 0], [0.3, 0], [0.3, 0.03], [0.08, 0.06], [0.06, 0.3], [0.1, 0.34], [0, 0.34]], 40), MAT.metal('brushedSteel'), 0, 0, 0);
      k.add(rbox(w - 0.08, 0.05, d - 0.3, 0.015), t, 0, 0.36, 0);
      cushion(k, w - 0.14, 0.09, d - 0.36, MAT.leather(0xe9e3d6), 0, 0.43, 0, { pipeMat: MAT.leather(0x2f4f63) });
      k.add(rbox(w - 0.1, 0.5, 0.05, 0.02), t, 0, 0.68, -d / 2 + 0.17, -0.1);
      cushion(k, w - 0.18, 0.42, 0.08, MAT.leather(0xe9e3d6), 0, 0.7, -d / 2 + 0.23, { upright: true, rx: -0.1, pipeMat: MAT.leather(0x2f4f63) });
      for (const sx of [-1, 1]) {
        k.add(rbox(0.08, 0.035, d - 0.36, 0.012), t, sx * (w / 2 - 0.04), 0.66, 0);
        k.add(rbox(0.035, 0.26, 0.035, 0.008), MAT.metal('brushedSteel'), sx * (w / 2 - 0.04), 0.53, d / 2 - 0.25);
      }
      k.add(rbox(0.4, 0.22, 0.26, 0.015), t, -w / 2 + 0.2, 0.11, d / 2 - 0.13);
      k.add(rbox(0.34, 0.06, 0.005, 0.004), MAT.metal('brass'), -w / 2 + 0.2, 0.14, d / 2 - 0.0 + 0.001);
      rodAndHolder(k, w / 2 - 0.04, 0.75, -0.1);
      rodAndHolder(k, -w / 2 + 0.04, 0.75, -0.18);
      seatY = 0.48;
    }
    return finish(k.build(), slot, { w, d, h }, {
      footprint: [w, d],
      anchors: { seat: { x: 0, y: seatY, z: 0.05, yaw: 0 } },
    });
  };
}
function dockSeatDamaged(ctx, slot) {
  const { w, d } = dims(slot, 0.8, 0.95, 1.0);
  const k = new Kit();
  const t = rotWood();
  const R = rand(171);
  k.add(extrude([[-d / 2 + 0.05, 0.36], [d / 2 - 0.02, 0.4], [d / 2 - 0.02, 0.32], [-d / 2 + 0.2, 0.0], [-d / 2 + 0.08, 0.0]], 0.035, 0.005), t, -(w / 2 - 0.1), 0, 0, 0, -PI / 2);
  k.add(extrude([[-d / 2 + 0.05, 0.36], [d / 2 - 0.02, 0.4], [d / 2 - 0.02, 0.32], [-d / 2 + 0.2, 0.0], [-d / 2 + 0.08, 0.0]], 0.035, 0.005), t, w / 2 - 0.05, 0.02, 0.05, 0, -PI / 2, PI / 2.1);
  for (let i = 0; i < 6; i++) if (R() > 0.35) k.add(rbox(w - 0.22, 0.022, 0.06, 0.006), t, -0.05, 0.38 - i * 0.03 - R() * 0.05, d / 2 - 0.08 - i * 0.075, 0.12, 0, -0.15);
  for (let i = 0; i < 4; i++) k.add(rbox(0.065, 0.6 + R() * 0.2, 0.02, 0.008), t, (R() - 0.5) * 0.6, 0.012, -d / 2 - 0.2 + i * 0.1, PI / 2, R() * 0.6, 0);
  // snapped rod
  k.add(cyl(0.006, 0.012, 0.9, 8), MAT.dirty(MAT.plastic(0x1d2a3a), 0.6), 0.25, 0.02, 0.1, 0, 0.4, PI / 2);
  k.add(cyl(0.004, 0.006, 0.7, 8), MAT.dirty(MAT.plastic(0x1d2a3a), 0.6), -0.3, 0.012, 0.35, 0, -0.9, PI / 2);
  debris(k, w, d, 8, 172, t);
  return finish(k.build(), slot, { w, d, h: 0.6 }, { footprint: [w, d] });
}

// ================================================================== telescope
function telescopeBuild(style) {
  return (ctx, slot) => {
    const { w, d, h } = dims(slot, 0.8, 0.8, 1.6);
    const k = new Kit();
    const elev = 0.55;
    const head = new THREE.Vector3(0, Math.min(h, 1.6) * 0.72, 0);
    const legM = style === 0 ? MAT.wood('walnut', { finish: 'gloss' }) : style === 1 ? MAT.metal('aluminium') : MAT.metal('blackSteel');
    const tubeM = style === 0 ? MAT.metal('brass') : style === 1 ? MAT.paint(0xf2f1ee, { gloss: 0.7 }) : MAT.paint(0x1a1b1d, { gloss: 0.8 });
    const trim = style === 1 ? MAT.metal('blackSteel') : MAT.metal(style === 0 ? 'brass' : 'gold');
    const spread = Math.min(w, d) / 2 - 0.05;
    if (style === 2) { // observatory pedestal
      k.add(lathe([[0, 0], [spread, 0], [spread, 0.04], [0.08, 0.1], [0.06, head.y - 0.08], [0.09, head.y - 0.04], [0, head.y]], 48), legM, 0, 0, 0);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.add(rbox(0.05, 0.25, 0.25, 0.01), legM, Math.cos(a) * 0.12, 0.15, Math.sin(a) * 0.12, 0, -a); }
      k.add(torus(0.07, 0.008, 8, 24), trim, 0, head.y - 0.2, 0, PI / 2);
    } else {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + PI / 2;
        const foot = [Math.cos(a) * spread, 0, Math.sin(a) * spread];
        if (style === 0) beam(k, [head.x, head.y - 0.04, head.z], foot, 0.035, 0.022, legM);
        else rod(k, [head.x, head.y - 0.04, head.z], foot, 0.014, legM, 12);
        k.add(sphere(0.02, 10, 8), MAT.rubber(0x222222), foot[0], 0.015, foot[2]);
        rod(k, [Math.cos(a) * spread * 0.45, head.y * 0.45, Math.sin(a) * spread * 0.45], [0, head.y * 0.4, 0], 0.006, MAT.metal('brushedSteel'), 6);
      }
      k.add(cyl(0.11, 0.11, 0.02, 3), legM, 0, head.y * 0.4, 0);
    }
    k.add(cyl(0.05, 0.05, 0.08, 20), MAT.metal('gunmetal'), head.x, head.y + 0.04, head.z);
    // optical tube pointing towards +z and up
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const len = style === 1 ? 0.8 : 1.0;
    const r = style === 1 ? 0.085 : 0.05;
    const c = head.clone().add(new THREE.Vector3(0, 0.14, 0)).addScaledVector(dir, 0.1);
    const rx = PI / 2 - elev;
    k.add(cyl(r, r * (style === 0 ? 0.8 : 1), len, 32), tubeM, c.x, c.y, c.z, rx);
    const front = c.clone().addScaledVector(dir, len / 2);
    k.add(cyl(r * 1.25, r * 1.1, 0.12, 32, true), trim, front.x, front.y, front.z, rx);
    k.add(cyl(r * 1.12, r * 1.12, 0.004, 32), MAT.glass({ tint: 0x9fb8c8, opacity: 0.6 }), front.x - 0.0, front.y - 0.0, front.z, rx);
    for (const f of [-0.25, 0.15]) { const p = c.clone().addScaledVector(dir, f * len); k.add(torus(r * 1.08, 0.01, 8, 32), trim, p.x, p.y, p.z, rx + PI / 2); }
    const back = c.clone().addScaledVector(dir, -len / 2);
    k.add(cyl(r * 0.6, r * 0.8, 0.08, 20), MAT.metal('gunmetal'), back.x, back.y, back.z, rx);
    const ep = back.clone().addScaledVector(dir, -0.08);
    k.add(cyl(0.018, 0.018, 0.1, 14), MAT.metal('blackSteel'), ep.x, ep.y + 0.04, ep.z, 0);
    k.add(cyl(0.022, 0.018, 0.03, 14), MAT.rubber(0x161616), ep.x, ep.y + 0.1, ep.z);
    // finder scope
    const fp = c.clone().addScaledVector(dir, -0.1).add(new THREE.Vector3(0.06, r + 0.04, 0));
    k.add(cyl(0.014, 0.014, 0.25, 14), trim, fp.x, fp.y, fp.z, rx);
    return finish(k.build(), slot, { w, d, h: Math.max(h, 1.3) }, {
      footprint: [Math.min(w, 0.6), Math.min(d, 0.6)],
      anchors: { use: { x: 0, y: 0, z: -0.55, yaw: 0 } },
    });
  };
}
function telescopeDamaged(ctx, slot) {
  const { w, d } = dims(slot, 0.8, 0.8, 1.6);
  const k = new Kit();
  const legM = MAT.dirty(MAT.wood('walnut'), 0.8);
  const R = rand(181);
  for (let i = 0; i < 3; i++) k.add(rbox(0.035, 1.1, 0.022, 0.006), legM, (R() - 0.5) * 0.4, 0.02, (R() - 0.5) * 0.4, PI / 2, R() * PI, 0);
  const tm = MAT.dirty(MAT.metal('brass'), 0.9);
  k.add(cyl(0.05, 0.04, 1.0, 24), tm, 0.05, 0.05, 0.05, 0, 0.6, PI / 2);
  k.add(cyl(0.062, 0.055, 0.12, 24, true), tm, 0.45, 0.06, -0.25, 0, 0.6, PI / 2);
  dustTop(k, 0.5, 0.2, 0.1, 0.05, 0.05);
  return finish(k.build(), slot, { w, d, h: 0.3 }, { footprint: [Math.min(w, 0.6), Math.min(d, 0.6)] });
}

// ================================================================== exports
export default {
  outdoorSofa: { label: 'Outdoor Sofa', damaged: loungeDamaged('sofa'), options: loungeOptions('sofa') },
  outdoorChair: { label: 'Outdoor Lounge Chair', damaged: loungeDamaged('chair'), options: loungeOptions('chair') },
  outdoorCoffeeTable: {
    label: 'Outdoor Coffee Table',
    damaged: coffeeDamaged,
    options: [
      { id: 'otable-teak', name: 'Slatted Teak Table', style: 'Classic', theme: 'classic', material: 'Solid teak', color: 'Honey teak', colorHex: '#a06a3c',
        description: 'Slatted teak coffee table with a lower magazine shelf.', build: (c, s) => coffeeTable(0, c, s) },
      { id: 'otable-concrete', name: 'Concrete & Aluminium Table', style: 'Modern', theme: 'modern', material: 'Fibre-concrete top, graphite aluminium', color: 'Grey', colorHex: '#c9c4ba',
        description: 'Slim concrete top on a powder-coated sled frame.', build: (c, s) => coffeeTable(1, c, s) },
      { id: 'otable-travertine', name: 'Travertine Drum Table', style: 'Contemporary', theme: 'contemporary', material: 'Honed travertine, teak inlay', color: 'Travertine', colorHex: '#d9c7a6',
        description: 'Sculpted travertine drum with a teak ring inlay.', build: (c, s) => coffeeTable(2, c, s) },
    ],
  },
  outdoorDining: {
    label: 'Outdoor Dining Set',
    damaged: diningDamaged,
    options: [
      { id: 'odining-teak', name: 'Teak Harvest Dining Set', style: 'Classic', theme: 'classic', material: 'Teak, linen seat pads', color: 'Sand', colorHex: '#d8ccb4',
        description: 'Slatted teak table with slat-back chairs and seat pads.', variants: CUSHION_VARIANTS, build: diningBuild(0, 0xd8ccb4) },
      { id: 'odining-alu', name: 'Aluminium Sling Dining Set', style: 'Modern', theme: 'modern', material: 'White aluminium, ceramic top, sling fabric', color: 'White', colorHex: '#e9e7e1',
        description: 'Ceramic-topped table with curved sling chairs.', variants: CUSHION_VARIANTS, build: diningBuild(1, 0xefebe2) },
      { id: 'odining-travertine', name: 'Travertine & Rope Dining Set', style: 'Contemporary', theme: 'contemporary', material: 'Travertine top, teak trestles, rope chairs', color: 'Travertine', colorHex: '#d9c7a6',
        description: 'Rounded travertine table on teak trestles with rope-woven armchairs.', variants: CUSHION_VARIANTS, build: diningBuild(2, 0xd8ccb4) },
    ],
  },
  daybed: {
    label: 'Daybed',
    damaged: daybedDamaged,
    options: [
      { id: 'daybed-teak', name: 'Teak Gallery Daybed', style: 'Classic', theme: 'classic', material: 'Teak, linen mattress', color: 'Sand', colorHex: '#d8ccb4',
        description: 'Gallery-backed teak daybed with a deep piped mattress.', variants: CUSHION_VARIANTS, build: daybedBuild(0, 0xd8ccb4) },
      { id: 'daybed-alu', name: 'Reclining Sun Daybed', style: 'Modern', theme: 'modern', material: 'Graphite aluminium, quick-dry foam', color: 'Ivory', colorHex: '#efebe2',
        description: 'Low aluminium platform with an adjustable backrest.', variants: CUSHION_VARIANTS, build: daybedBuild(1, 0xefebe2) },
      { id: 'daybed-canopy', name: 'Canopy Pavilion Daybed', style: 'Luxury', theme: 'contemporary', material: 'Teak posts, linen canopy & drapes', color: 'Ivory', colorHex: '#f3efe6',
        description: 'Four-post pavilion daybed with a linen canopy and tied drapes.', variants: CUSHION_VARIANTS, build: daybedBuild(2, 0xd8ccb4) },
    ],
  },
  lantern: {
    label: 'Floor Lantern',
    damaged: lanternDamaged,
    options: [
      { id: 'lantern-steel', name: 'Black Steel Candle Lantern', style: 'Classic', theme: 'classic', material: 'Blackened steel, clear glass', color: 'Black', colorHex: '#1d1e20',
        description: 'Paned steel lantern with a pillar candle and ring handle.', build: lanternBuild(0) },
      { id: 'lantern-frosted', name: 'Frosted Glass Lantern', style: 'Modern', theme: 'modern', material: 'Frosted glass, aluminium, leather strap', color: 'Frost', colorHex: '#faf4e8',
        description: 'Glowing frosted cylinder with a leather carry strap.', build: lanternBuild(1) },
      { id: 'lantern-teak', name: 'Teak & Rope Lantern', style: 'Contemporary', theme: 'warm', material: 'Teak frame, ribbed glass, rope', color: 'Teak', colorHex: '#a06a3c',
        description: 'Tall teak lantern with warm ribbed glass and a rope handle.', build: lanternBuild(2) },
    ],
  },
  planter: {
    label: 'Planter',
    damaged: planterDamaged,
    options: [
      { id: 'planter-urn', name: 'Terracotta Urn Topiary', style: 'Classic', theme: 'classic', material: 'Terracotta, boxwood', color: 'Terracotta', colorHex: '#b8673f',
        description: 'Classic urn with a clipped boxwood ball.', build: planterBuild(0) },
      { id: 'planter-grass', name: 'Fibre-Cement Grass Planter', style: 'Modern', theme: 'modern', material: 'Fibre cement, ornamental grass', color: 'Charcoal', colorHex: '#6f6c68',
        description: 'Tall square planter with feathery ornamental grass.', build: planterBuild(1) },
      { id: 'planter-bronze', name: 'Bronze Bowl with Blooms', style: 'Contemporary', theme: 'contemporary', material: 'Bronze, lavender & white blooms', color: 'Bronze', colorHex: '#9c6b3e',
        description: 'Low bronze bowl overflowing with lavender and white flowers.', build: planterBuild(2) },
    ],
  },
  pergola: {
    label: 'Garden Pergola',
    damaged: pergolaDamaged,
    options: [
      { id: 'pergola-timber', name: 'Wisteria Timber Pergola', style: 'Classic', theme: 'classic', material: 'Oak beams, limestone footings, wisteria', color: 'Oak', colorHex: '#b48a5a',
        description: 'Timber pergola draped in wisteria with a hanging lantern.', build: pergolaBuild(0) },
      { id: 'pergola-louvre', name: 'Louvred Aluminium Pergola', style: 'Modern', theme: 'modern', material: 'Graphite aluminium, white louvres, LED cove', color: 'Graphite', colorHex: '#2b2c2e',
        description: 'Crisp louvred roof with integrated LED cove lighting and a jasmine screen.', build: pergolaBuild(1) },
      { id: 'pergola-sail', name: 'Teak Pavilion with String Lights', style: 'Luxury', theme: 'contemporary', material: 'Teak on sandstone plinths, linen sails', color: 'Teak', colorHex: '#a06a3c',
        description: 'Teak pavilion with shade sails, festoon lights and climbing roses.', build: pergolaBuild(2) },
    ],
  },
  swing: {
    label: 'Garden Swing',
    damaged: swingDamaged,
    options: [
      { id: 'swing-bench', name: 'Teak A-Frame Bench Swing', style: 'Classic', theme: 'classic', material: 'Teak, chrome chains, linen pad', color: 'Sand', colorHex: '#d8ccb4',
        description: 'Traditional slatted bench swing hung from a teak A-frame.', variants: CUSHION_VARIANTS, build: swingBuild(0, 0xd8ccb4) },
      { id: 'swing-egg', name: 'Hanging Egg Chair', style: 'Modern', theme: 'modern', material: 'Woven resin wicker, steel stand', color: 'Graphite', colorHex: '#3a3633',
        description: 'Cocooning wicker egg chair on a sweeping steel stand.', variants: CUSHION_VARIANTS, build: swingBuild(1, 0xefebe2) },
      { id: 'swing-canopy', name: 'Canopy Lounge Swing', style: 'Luxury', theme: 'contemporary', material: 'Steel frame, cotton canopy, deep cushions', color: 'Ivory', colorHex: '#efebe2',
        description: 'Three-seat cushioned swing under a scalloped canopy.', variants: CUSHION_VARIANTS, build: swingBuild(2, 0xd8ccb4) },
    ],
  },
  gardenBench: {
    label: 'Garden Bench',
    damaged: benchDamaged,
    options: [
      { id: 'bench-lutyens', name: 'Lutyens Teak Bench', style: 'Classic', theme: 'classic', material: 'Solid teak', color: 'Teak', colorHex: '#a06a3c',
        description: 'Camel-back Lutyens bench with scrolled arms.', build: benchBuild(0) },
      { id: 'bench-concrete', name: 'Concrete & Teak Bench', style: 'Modern', theme: 'modern', material: 'Cast concrete, teak slats', color: 'Concrete', colorHex: '#b9b5ae',
        description: 'Cast concrete ends with a slatted teak seat and floating back.', build: benchBuild(1) },
      { id: 'bench-travertine', name: 'Travertine Plinth Bench', style: 'Contemporary', theme: 'contemporary', material: 'Travertine, teak, linen bolsters', color: 'Travertine', colorHex: '#d9c7a6',
        description: 'Sculptural travertine plinth with a cushioned teak seat and bolsters.', build: benchBuild(2) },
    ],
  },
  firepit: {
    label: 'Fire Pit Lounge',
    damaged: firepitDamaged,
    options: [
      { id: 'firepit-stone', name: 'Fieldstone Fire Pit', style: 'Classic', theme: 'classic', material: 'River stone, teak benches', color: 'Stone', colorHex: '#7d786d',
        description: 'Stacked fieldstone pit ringed by curved teak benches.', variants: CUSHION_VARIANTS, build: firepitBuild(0, 0xd8ccb4) },
      { id: 'firepit-gas', name: 'Concrete Gas Fire Table', style: 'Modern', theme: 'modern', material: 'Concrete, fire glass, aluminium lounge chairs', color: 'Concrete', colorHex: '#9d9993',
        description: 'Square fire table with blue fire glass and four lounge chairs.', variants: CUSHION_VARIANTS, build: firepitBuild(1, 0x6d7276) },
      { id: 'firepit-corten', name: 'Copper Bowl & Sunken Ring', style: 'Luxury', theme: 'contemporary', material: 'Copper bowl, limestone, upholstered ring', color: 'Copper', colorHex: '#c77b52',
        description: 'Sculpted copper fire bowl inside a curved upholstered seating ring.', variants: CUSHION_VARIANTS, build: firepitBuild(2, 0xefebe2) },
    ],
  },
  dockSeat: {
    label: 'Dock Fishing Chair',
    damaged: dockSeatDamaged,
    options: [
      { id: 'dock-adirondack', name: 'Teak Adirondack Chair', style: 'Classic', theme: 'classic', material: 'Teak, steel rod holder', color: 'Teak', colorHex: '#a06a3c',
        description: 'Fan-back Adirondack chair with a clamp-on rod holder.', build: dockSeatBuild(0) },
      { id: 'dock-director', name: 'Aluminium Deck Chair', style: 'Modern', theme: 'modern', material: 'Aluminium, canvas, cool box', color: 'Navy', colorHex: '#2f4f63',
        description: 'Light canvas deck chair with a rod holder and cool box.', build: dockSeatBuild(1) },
      { id: 'dock-captain', name: 'Swivel Captain\'s Chair', style: 'Luxury', theme: 'contemporary', material: 'Marine leather, teak, steel pedestal', color: 'Ivory', colorHex: '#e9e3d6',
        description: 'Swivelling captain\'s chair with twin rod holders and tackle drawer.', build: dockSeatBuild(2) },
    ],
  },
  telescope: {
    label: 'Telescope',
    damaged: telescopeDamaged,
    options: [
      { id: 'telescope-brass', name: 'Brass Refractor', style: 'Classic', theme: 'classic', material: 'Brass, walnut tripod', color: 'Brass', colorHex: '#d2a85c',
        description: 'Polished brass refractor on a walnut field tripod.', build: telescopeBuild(0) },
      { id: 'telescope-white', name: 'White Reflector', style: 'Modern', theme: 'modern', material: 'White enamel, aluminium tripod', color: 'White', colorHex: '#f2f1ee',
        description: 'Wide-aperture reflector on a slim aluminium tripod.', build: telescopeBuild(1) },
      { id: 'telescope-pedestal', name: 'Observatory Pedestal Scope', style: 'Luxury', theme: 'contemporary', material: 'Gloss black, gold trim, steel pedestal', color: 'Black', colorHex: '#1a1b1d',
        description: 'Gloss-black refractor with gold trim on a weighted pedestal.', build: telescopeBuild(2) },
    ],
  },
};
