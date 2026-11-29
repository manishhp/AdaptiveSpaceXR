// SHELL catalog: room finishes (floor, wall, ceiling, windowFrame) and doors.
// Contract: docs/ARCHITECTURE.md §8.
//
// Finish categories (slots with kind: 'finish', no position):
//   OptionDef.material(ctx, roomId, variantId) -> THREE.Material (shared MAT
//   material, never mutate). The material adapts to the room's surface type
//   (zones.js `step`: stone | wood | tile | carpet | rubber; the balcony is an
//   outdoor deck), so e.g. "Classic" is herringbone parquet in the living hall
//   and polished marble in the foyer. CategoryDef.damagedMaterial(ctx, roomId)
//   is the worn material the house shows while the finish is not renovated
//   (house.setFinish(roomId, part, null)). OptionDef.materialLabel is the text
//   the renovation panel shows. windowFrame recolours the `frame:<room>`
//   bucket built by shell/walls.js.
//
// Door category (object slots placed by slots/shell.js at each door opening):
//   Group origin on the floor at the centre of the opening, in the middle of
//   the wall thickness; local X runs along the wall, the front (+Z) faces the
//   slot's room. slot.size = { w: opening width, d: wall thickness, h: opening
//   height }, slot.params = { opening, kind: 'door' | 'double' | 'slide', front }.
//   No footprint: SHELL owns the `door:<openingId>` collider group.
//   userData.parts.doors lists every moving part:
//     * hinged leaves: pivot Groups at the hinge edge with userData.axis = 'y'
//       and userData.openAngle (radians, swings towards local +Z);
//     * sliding panels: Groups with userData.axis = 'x' and userData.openOffset
//       (metres along local X).
//   parts.door is the first of them; userData.opening is the opening id.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAT, metreUV } from '../../render/matlib.js';
import { roomById } from '../zones.js';

const PI = Math.PI;
const DEG = PI / 180;

// ------------------------------------------------------------------ room surface type
function surface(roomId) {
  if (roomId === 'balcony') return 'deck';
  const r = roomById(roomId);
  return r?.step || 'wood';
}

// ------------------------------------------------------------------ finish option helper
function F(id, name, style, theme, materialLabel, color, colorHex, description, variants, fn) {
  return {
    id, name, style, theme, materialLabel, color, colorHex, description, variants,
    material: (ctx, roomId, variantId) => fn(roomId, variants.some((v) => v.id === variantId) ? variantId : variants[0].id),
  };
}

// Flat sample board for finish categories (damaged() must return a Group).
function sampleBoard(material) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(metreUV(new THREE.BoxGeometry(1.6, 1.6, 0.06)), material);
  m.position.y = 0.8;
  g.add(m);
  return g;
}

// ------------------------------------------------------------------ floor
const FLOOR_CLASSIC = {
  wood: { honey: () => MAT.woodFloor('oak', { pattern: 'herringbone' }), walnut: () => MAT.woodFloor('walnut', { pattern: 'herringbone' }), ivory: () => MAT.woodFloor('whiteOak', { pattern: 'herringbone' }) },
  stone: { honey: () => MAT.marble('travertine'), walnut: () => MAT.marble('emperador'), ivory: () => MAT.marble('calacatta') },
  tile: { honey: () => MAT.tile('terracotta'), walnut: () => MAT.marble('emperador'), ivory: () => MAT.marble('carrara') },
  carpet: { honey: () => MAT.carpet(0xb89a72), walnut: () => MAT.carpet(0x5a4032), ivory: () => MAT.carpet(0xe9e1d2) },
  rubber: { honey: () => MAT.woodFloor('oak', { pattern: 'planks' }), walnut: () => MAT.woodFloor('cherry', { pattern: 'planks' }), ivory: () => MAT.woodFloor('ash', { pattern: 'planks' }) },
  deck: { honey: () => MAT.wood('teak', { finish: 'matte' }), walnut: () => MAT.wood('walnut', { finish: 'matte' }), ivory: () => MAT.wood('ash', { finish: 'matte' }) },
};
const FLOOR_MODERN = {
  wood: { light: () => MAT.woodFloor('whiteOak'), grey: () => MAT.woodFloor('weathered'), dark: () => MAT.woodFloor('smokedOak') },
  stone: { light: () => MAT.tile('largeFormat'), grey: () => MAT.concrete(0xa9a59e), dark: () => MAT.stone('basalt') },
  tile: { light: () => MAT.tile('largeFormat'), grey: () => MAT.concrete(0xa9a59e), dark: () => MAT.stone('slate') },
  carpet: { light: () => MAT.carpet(0xcfccc6), grey: () => MAT.carpet(0x8d8a86), dark: () => MAT.carpet(0x3d3c3b) },
  rubber: { light: () => MAT.rubber(0x9a968f), grey: () => MAT.rubber(0x55575a), dark: () => MAT.rubber(0x1c1c1c) },
  deck: { light: () => MAT.stone('limestone'), grey: () => MAT.concrete(0xa9a59e), dark: () => MAT.stone('basalt') },
};
const FLOOR_PREMIUM = {
  wood: { noir: () => MAT.woodFloor('ebony', { pattern: 'chevron' }), gold: () => MAT.woodFloor('teak', { pattern: 'chevron' }), pearl: () => MAT.woodFloor('ash', { pattern: 'chevron' }) },
  stone: { noir: () => MAT.marble('nero'), gold: () => MAT.marble('onyx'), pearl: () => MAT.terrazzo(0xf1ece3) },
  tile: { noir: () => MAT.marble('nero'), gold: () => MAT.marble('onyx'), pearl: () => MAT.terrazzo(0xf1ece3) },
  carpet: { noir: () => MAT.carpet(0x2b2d3a), gold: () => MAT.carpet(0xb8935a), pearl: () => MAT.carpet(0xece6dc) },
  rubber: { noir: () => MAT.woodFloor('ebony', { pattern: 'chevron' }), gold: () => MAT.woodFloor('teak', { pattern: 'chevron' }), pearl: () => MAT.woodFloor('ash', { pattern: 'chevron' }) },
  deck: { noir: () => MAT.stone('slate'), gold: () => MAT.marble('travertine'), pearl: () => MAT.stone('limestone') },
};
const pick = (table) => (roomId, v) => {
  const t = table[surface(roomId)] || table.wood;
  return (t[v] || Object.values(t)[0])();
};

// ------------------------------------------------------------------ wall
const WALL_CLASSIC = { ivory: 0xece3d0, sage: 0xb7bfa6, duck: 0xb9cdca, claret: 0x7a3438 };
const WALL_MODERN = { white: 0xf1f0ec, greige: 0xc9c1b5, charcoal: 0x45464a };
const WALL_PREMIUM = { champagne: 0xe2d2b4, pearl: 0xeeeae4, graphite: 0x4b4b4f };
function wallClassic(roomId, v) {
  if (roomId === 'bath') return MAT.tile('subway');
  if (roomId === 'balcony') return MAT.stone('limestone');
  return MAT.plaster(WALL_CLASSIC[v]);
}
function wallModern(roomId, v) {
  if (roomId === 'bath') return MAT.tile('largeFormat');
  if (roomId === 'balcony') return MAT.concrete(v === 'charcoal' ? 0x5c5b59 : 0xb9b5ae);
  return MAT.paint(WALL_MODERN[v], { gloss: 0.06 });
}
function wallPremium(roomId, v) {
  if (roomId === 'bath') return MAT.marble(v === 'graphite' ? 'nero' : 'calacatta');
  if (roomId === 'balcony') return MAT.wood('teak', { finish: 'matte' });
  return MAT.venetian(WALL_PREMIUM[v]);
}

// ------------------------------------------------------------------ ceiling
const CEIL_CLASSIC = { white: 0xf4f1ea, cream: 0xebe0c8 };
const CEIL_MODERN = { white: 0xf6f6f3, grey: 0xb9b8b3, black: 0x232325 };
const CEIL_PREMIUM = { walnut: 'walnut', oak: 'oak', teak: 'teak' };

// ------------------------------------------------------------------ window frames
const FRAME_CLASSIC = { white: 0xf2eee6, green: 0x2f4a3c, black: 0x1f2022 };
const FRAME_MODERN = { black: 'blackSteel', aluminium: 'aluminium', gunmetal: 'gunmetal' };
const FRAME_PREMIUM = { bronze: 'bronze', champagne: 'brass', gold: 'gold' };

// ------------------------------------------------------------------ door geometry kit
function clean(g) {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  if (!out.attributes.normal) out.computeVertexNormals();
  metreUV(out);
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') out.deleteAttribute(k);
  out.clearGroups();
  return out;
}
class Kit {
  constructor() { this.map = new Map(); }
  add(mat, geo, x = 0, y = 0, z = 0) {
    geo.translate(x, y, z);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(clean(geo));
    return this;
  }
  box(mat, w, h, d, x, y, z) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z); }
  rbox(mat, w, h, d, x, y, z, r = 0.004) {
    const rr = Math.max(0.0004, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
    return this.add(mat, new RoundedBoxGeometry(w, h, d, 2, rr), x, y, z);
  }
  cyl(mat, r, h, x, y, z, seg = 16, axis = 'y') {
    const g = new THREE.CylinderGeometry(r, r, h, seg);
    if (axis === 'x') g.rotateZ(PI / 2);
    if (axis === 'z') g.rotateX(PI / 2);
    return this.add(mat, g, x, y, z);
  }
  // Bevelled rectangle (optionally with a rectangular hole) on a face; side +1 / -1.
  plaque(mat, w, h, depth, x, y, faceZ, side, { bevel = 0.004, hole = null } = {}) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.lineTo(-w / 2, -h / 2);
    if (hole) {
      const p = new THREE.Path();
      p.moveTo(-hole[0] / 2, -hole[1] / 2); p.lineTo(-hole[0] / 2, hole[1] / 2); p.lineTo(hole[0] / 2, hole[1] / 2); p.lineTo(hole[0] / 2, -hole[1] / 2); p.lineTo(-hole[0] / 2, -hole[1] / 2);
      s.holes.push(p);
    }
    const b = Math.min(bevel, depth * 0.45);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, depth - b * 2), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelSegments: 2 });
    g.translate(0, 0, b);
    if (side < 0) g.rotateY(PI);
    return this.add(mat, g, x, y, faceZ * side);
  }
  build() {
    const g = new THREE.Group();
    for (const [mat, list] of this.map) {
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      for (const l of list) if (l !== geo) l.dispose();
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }
}

// ------------------------------------------------------------------ door leaves
// Every leaf builder: (lw, lh, hx, opts) -> Group; the leaf is centred on x = 0,
// spans y 0..lh and z ±t/2; hx = x of the handle (free edge), hinges on -hx side.
const T = 0.05;

function hinges(kit, mat, x, lh) {
  for (const y of [0.25, lh / 2, lh - 0.25]) kit.cyl(mat, 0.009, 0.11, x, y, 0, 12);
}
function lever(kit, mat, hx, y, t, { plate = true } = {}) {
  const inward = -Math.sign(hx) || -1;
  for (const side of [1, -1]) {
    const z = side * (t / 2);
    if (plate) kit.rbox(mat, 0.05, 0.22, 0.008, hx, y - 0.04, z + side * 0.004, 0.003);
    kit.cyl(mat, 0.024, 0.016, hx, y, z + side * 0.012, 20, 'z');
    kit.cyl(mat, 0.009, 0.05, hx, y, z + side * 0.035, 12, 'z');
    kit.rbox(mat, 0.13, 0.018, 0.018, hx + inward * 0.06, y, z + side * 0.058, 0.008);
    if (plate) kit.cyl(mat, 0.007, 0.012, hx, y - 0.11, z + side * 0.009, 12, 'z'); // escutcheon
  }
}

function leafClassic(lw, lh, hx, { body, hw, damaged = false } = {}) {
  const kit = new Kit();
  kit.rbox(body, lw, lh, T, 0, lh / 2, 0, 0.005);
  const cols = lw > 0.72 ? 2 : 1;
  const stile = 0.12, mun = 0.1, bottom = 0.24, top = 0.13, rail = 0.11;
  const inner = lh - bottom - top - rail * 2;
  const rows = [inner * 0.42, inner * 0.18, inner * 0.4]; // bottom, middle, top
  const pw = (lw - stile * 2 - mun * (cols - 1)) / cols;
  let y = bottom;
  let n = 0;
  for (const ph of rows) {
    for (let c = 0; c < cols; c++) {
      const px = -lw / 2 + stile + pw / 2 + c * (pw + mun);
      for (const side of [1, -1]) {
        n++;
        if (damaged && n % 5 === 2) continue; // a lost moulding
        kit.plaque(body, pw - 0.05, ph - 0.05, 0.014, px, y + ph / 2, T / 2, side, { bevel: 0.009 });
        kit.plaque(body, pw + 0.02, ph + 0.02, 0.01, px, y + ph / 2, T / 2, side, { bevel: 0.004, hole: [pw - 0.012, ph - 0.012] });
      }
    }
    y += ph + rail;
  }
  hinges(kit, hw, -Math.sign(hx) * lw / 2, lh);
  lever(kit, hw, hx, 1.02, T);
  return kit.build();
}

function leafModern(lw, lh, hx, { body, inlay, hw } = {}) {
  const kit = new Kit();
  kit.rbox(body, lw, lh, T, 0, lh / 2, 0, 0.003);
  for (const f of [-0.3, 0, 0.3]) {
    for (const side of [1, -1]) kit.box(inlay, 0.008, lh - 0.3, 0.002, f * lw * (lw > 0.7 ? 1 : 0.8), lh / 2, side * (T / 2 + 0.001));
  }
  const ph = Math.min(1.4, lh * 0.5);
  for (const side of [1, -1]) {
    const z = side * (T / 2);
    kit.rbox(hw, 0.024, ph, 0.024, hx, 1.05, z + side * 0.055, 0.008);
    for (const dy of [-ph / 2 + 0.08, ph / 2 - 0.08]) kit.cyl(hw, 0.007, 0.045, hx, 1.05 + dy, z + side * 0.022, 12, 'z');
  }
  return kit.build();
}

function leafPremium(lw, lh, hx, { frame, glass, hw } = {}) {
  const kit = new Kit();
  const S = 0.075, D = T;
  kit.rbox(frame, S, lh, D, -lw / 2 + S / 2, lh / 2, 0, 0.004);
  kit.rbox(frame, S, lh, D, lw / 2 - S / 2, lh / 2, 0, 0.004);
  kit.rbox(frame, lw - S * 2, 0.16, D, 0, 0.08, 0, 0.004);
  kit.rbox(frame, lw - S * 2, S, D, 0, lh - S / 2, 0, 0.004);
  const midY = Math.min(1.0, lh * 0.36);
  kit.rbox(frame, lw - S * 2, 0.05, D, 0, midY, 0, 0.004);
  const gw = lw - S * 2 + 0.01;
  for (const [y0, y1] of [[0.16, midY - 0.025], [midY + 0.025, lh - S]]) {
    const gh = y1 - y0 + 0.01;
    kit.box(glass, gw, gh, 0.012, 0, (y0 + y1) / 2, 0);
    const n = Math.floor(gw / 0.02);
    for (let i = 0; i < n; i++) kit.cyl(glass, 0.0065, gh, -gw / 2 + 0.01 + i * (gw - 0.02) / Math.max(1, n - 1), (y0 + y1) / 2, 0.006, 8);
  }
  // fine bead around the glass on both faces
  for (const side of [1, -1]) {
    kit.plaque(frame, gw + 0.02, lh - S - 0.16 + 0.02, 0.008, 0, (0.16 + lh - S) / 2, D / 2, side, { bevel: 0.003, hole: [gw - 0.01, lh - S - 0.16 - 0.01] });
  }
  const ph = Math.min(1.6, lh * 0.6);
  for (const side of [1, -1]) {
    const z = side * (D / 2);
    kit.rbox(hw, 0.03, ph, 0.018, hx, 1.1, z + side * 0.06, 0.006);
    for (const dy of [-ph / 2 + 0.1, ph / 2 - 0.1]) kit.cyl(hw, 0.008, 0.05, hx, 1.1 + dy, z + side * 0.025, 12, 'z');
  }
  hinges(kit, frame, -Math.sign(hx) * lw / 2, lh);
  return kit.build();
}

// Grime decals on both faces of a damaged leaf (no shadows, slightly proud).
function grimeFaces(group, lw, lh, t) {
  const mat = MAT.grime();
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(metreUV(new THREE.PlaneGeometry(lw * 0.96, lh * 0.55)), mat);
    m.position.set(0, lh * 0.3, side * (t / 2 + 0.016));
    if (side < 0) m.rotation.y = PI;
    m.userData.noShadow = true;
    m.renderOrder = 3;
    group.add(m);
  }
}

// Hinged assembly: one or two leaves with pivots at the jambs.
function hingedDoor(slot, leafFn, opts = {}) {
  const { w = 1.1, h = 2.6 } = slot.size || {};
  const p = slot.params || {};
  const count = p.kind === 'double' ? 2 : 1;
  const gap = 0.006;
  const lw = count === 2 ? (w - gap * 3) / 2 : w - gap * 2;
  const lh = h - gap * 2;
  const group = new THREE.Group();
  const doors = [];
  for (let i = 0; i < count; i++) {
    const dir = i === 0 ? 1 : -1; // leaf extends from its hinge towards +X (dir 1) or -X
    const pivot = new THREE.Group();
    pivot.position.set(dir * (-w / 2 + gap), gap, 0);
    const hx = dir * (lw / 2 - 0.075);
    const leaf = leafFn(lw, lh, hx, opts);
    leaf.position.x = dir * lw / 2;
    if (opts.damaged) grimeFaces(leaf, lw, lh, T);
    pivot.add(leaf);
    pivot.userData.axis = 'y';
    pivot.userData.openAngle = -dir * 92 * DEG;
    group.add(pivot);
    doors.push(pivot);
  }
  // concealed threshold strip
  const kit = new Kit();
  kit.rbox(opts.sill || MAT.stone('limestone'), w, 0.012, (slot.size?.d ?? 0.16) + 0.02, 0, 0.006, 0, 0.003);
  group.add(kit.build());
  group.userData.parts = { door: doors[0], doors, leaves: doors.map((d) => d.children[0]) };
  group.userData.opening = p.opening;
  group.userData.doorKind = count === 2 ? 'double' : 'door';
  return group;
}

// ------------------------------------------------------------------ sliding glass doors
function slidePanel(pw, ph, style, { frame, glass, hw, bar }) {
  const kit = new Kit();
  const FW = style === 'classic' ? 0.09 : style === 'modern' ? 0.04 : 0.06;
  const D = style === 'modern' ? 0.05 : 0.06;
  const kick = style === 'classic' ? 0.22 : FW;
  kit.rbox(frame, FW, ph, D, -pw / 2 + FW / 2, ph / 2, 0, 0.004);
  kit.rbox(frame, FW, ph, D, pw / 2 - FW / 2, ph / 2, 0, 0.004);
  kit.rbox(frame, pw - FW * 2, kick, D, 0, kick / 2, 0, 0.004);
  kit.rbox(frame, pw - FW * 2, FW, D, 0, ph - FW / 2, 0, 0.004);
  const gw = pw - FW * 2 + 0.01, g0 = kick - 0.005, g1 = ph - FW + 0.005;
  kit.box(glass, gw, g1 - g0, 0.012, 0, (g0 + g1) / 2, 0);
  if (style === 'classic') {
    // glazing bars: 2 columns x 4 rows of lights
    const cols = 2, rows = 4;
    for (let c = 1; c < cols; c++) kit.rbox(bar, 0.032, g1 - g0, D * 0.7, -gw / 2 + (gw * c) / cols, (g0 + g1) / 2, 0, 0.004);
    for (let r = 1; r < rows; r++) kit.rbox(bar, gw, 0.032, D * 0.7, 0, g0 + ((g1 - g0) * r) / rows, 0, 0.004);
  } else if (style === 'premium') {
    kit.rbox(frame, gw, 0.045, D, 0, Math.min(0.95, ph * 0.35), 0, 0.004);
  }
  // pull on the meeting stile
  for (const side of [1, -1]) {
    if (style === 'classic') kit.rbox(hw, 0.03, 0.18, 0.02, pw / 2 - FW / 2, 1.05, side * (D / 2 + 0.012), 0.006);
    else kit.rbox(hw, 0.022, style === 'premium' ? 1.3 : 0.9, 0.02, pw / 2 - FW - 0.04, 1.1, side * (D / 2 + 0.03), 0.006);
  }
  return kit.build();
}

function slidingDoor(slot, style, mats, damaged = false) {
  const { w = 2, h = 3, d = 0.3 } = slot.size || {};
  const p = slot.params || {};
  const inset = 0.06, overlap = 0.06;
  const W = w - inset * 2;
  const n = w > 3.2 ? 4 : 2;
  const pw = W / n + overlap * (n - 1) / n;
  const ph = h - inset - 0.03;
  const group = new THREE.Group();
  const xs = [];
  for (let i = 0; i < n; i++) xs.push(-W / 2 + pw / 2 + (i * (W - pw)) / (n - 1));
  const moving = n === 2 ? { 1: xs[0] - xs[1] } : { 1: xs[0] - xs[1], 2: xs[3] - xs[2] };
  const doors = [];
  for (let i = 0; i < n; i++) {
    const panel = slidePanel(pw, ph, style, mats);
    const slides = moving[i] != null;
    const holder = new THREE.Group();
    holder.position.set(xs[i], 0.03, slides ? 0.035 : -0.035);
    if (i >= n / 2) panel.rotation.y = PI; // pulls on the meeting stiles, towards the centre
    holder.add(panel);
    if (damaged) {
      grimeFaces(panel, pw, ph * 0.9, 0.06);
      const tk = new Kit();
      const tape = MAT.paint(0xc9b98f, { gloss: 0.1 });
      for (const a of [0.6, -0.6]) tk.add(tape, new THREE.BoxGeometry(pw * 1.05, 0.05, 0.002).rotateZ(a), 0, 1.4, 0.034);
      holder.add(tk.build());
    }
    if (slides) {
      holder.userData.axis = 'x';
      holder.userData.openOffset = moving[i];
      doors.push(holder);
    }
    group.add(holder);
  }
  const kit = new Kit();
  kit.rbox(mats.frame, W + 0.04, 0.03, Math.min(d, 0.16), 0, 0.015, 0, 0.004); // bottom track
  kit.rbox(mats.frame, W + 0.04, 0.03, Math.min(d, 0.16), 0, h - inset - 0.015 + 0.03, 0, 0.004); // head track
  group.add(kit.build());
  group.userData.parts = { door: doors[0], doors };
  group.userData.opening = p.opening;
  group.userData.doorKind = 'slide';
  return group;
}

// ------------------------------------------------------------------ door options
const CLASSIC_BODY = {
  walnut: () => MAT.wood('walnut', { finish: 'satin' }),
  white: () => MAT.paint(0xf1ede4, { gloss: 0.6 }),
  green: () => MAT.paint(0x2f4a3c, { gloss: 0.6 }),
};
const MODERN_BODY = {
  whiteOak: () => MAT.wood('whiteOak', { finish: 'matte' }),
  smokedOak: () => MAT.wood('smokedOak', { finish: 'satin' }),
  black: () => MAT.paint(0x1e1f21, { gloss: 0.2 }),
};
const PREMIUM_METAL = { bronze: 'bronze', black: 'blackSteel', champagne: 'brass' };

const reeded = () => MAT.glass({ tint: 0xdfe6e2, frosted: true, opacity: 0.6 });
const clear = () => MAT.glass({ tint: 0xe8f2f6, opacity: 0.18 });

function buildClassicDoor(ctx, slot, v) {
  const body = (CLASSIC_BODY[v] || CLASSIC_BODY.walnut)();
  const hw = MAT.metal('brass');
  if (slot.params?.kind === 'slide') return slidingDoor(slot, 'classic', { frame: body, bar: body, glass: clear(), hw });
  return hingedDoor(slot, leafClassic, { body, hw, sill: MAT.marble('carrara') });
}
function buildModernDoor(ctx, slot, v) {
  const body = (MODERN_BODY[v] || MODERN_BODY.whiteOak)();
  const hw = MAT.metal(v === 'black' ? 'brushedSteel' : 'blackSteel');
  if (slot.params?.kind === 'slide') {
    const frame = MAT.metal(v === 'black' ? 'blackSteel' : v === 'smokedOak' ? 'gunmetal' : 'aluminium');
    return slidingDoor(slot, 'modern', { frame, bar: frame, glass: clear(), hw: MAT.metal('blackSteel') });
  }
  return hingedDoor(slot, leafModern, { body, inlay: MAT.metal(v === 'black' ? 'brass' : 'blackSteel'), hw, sill: MAT.stone('basalt') });
}
function buildPremiumDoor(ctx, slot, v) {
  const frame = MAT.metal(PREMIUM_METAL[v] || 'bronze');
  const hw = MAT.metal(v === 'champagne' ? 'gold' : 'brass');
  if (slot.params?.kind === 'slide') return slidingDoor(slot, 'premium', { frame, bar: frame, glass: clear(), hw });
  return hingedDoor(slot, leafPremium, { frame, glass: reeded(), hw, sill: MAT.marble('nero') });
}
function buildDamagedDoor(ctx, slot) {
  const body = MAT.dirty(MAT.paint(0xd9d1bf, { gloss: 0.3 }), 0.9);
  const hw = MAT.dirty(MAT.metal('brass'), 0.8);
  if (slot.params?.kind === 'slide') {
    return slidingDoor(slot, 'classic', { frame: body, bar: body, glass: MAT.dirty(MAT.glass({ tint: 0xb8b0a0, opacity: 0.55 }), 0.7), hw }, true);
  }
  return hingedDoor(slot, leafClassic, { body, hw, damaged: true, sill: MAT.dirty(MAT.stone('limestone'), 0.8) });
}

// ------------------------------------------------------------------ catalog
const CATALOG = {
  floor: {
    label: 'Floor',
    damagedMaterial: (ctx, roomId) => {
      const s = surface(roomId);
      const base = s === 'stone' ? MAT.stone('limestone') : s === 'tile' ? MAT.tile('hex') : s === 'carpet' ? MAT.carpet(0xa59a88)
        : s === 'rubber' ? MAT.concrete(0x9d988f) : s === 'deck' ? MAT.wood('weathered', { finish: 'matte' }) : MAT.woodFloor('oak');
      return MAT.dirty(base, 0.85);
    },
    damaged: (ctx, slot) => sampleBoard(MAT.dirty(MAT.woodFloor('oak'), 0.85)),
    options: [
      F('floor-classic', 'Heritage Parquet & Marble', 'Classic', 'classic',
        'Herringbone parquet; polished marble in halls and wet rooms; wool carpet in the bedroom', 'Honey oak', '#b48a5a',
        'Timeless herringbone oak, swapped for polished marble or deep wool where the room calls for it.',
        [{ id: 'honey', name: 'Honey', swatch: '#b48a5a' }, { id: 'walnut', name: 'Walnut', swatch: '#6b4a32' }, { id: 'ivory', name: 'Ivory', swatch: '#e6dcc8' }],
        pick(FLOOR_CLASSIC)),
      F('floor-modern', 'Wide Plank & Concrete', 'Modern', 'modern',
        'Wide matte planks; large-format porcelain or polished concrete in halls and wet rooms', 'Pale oak', '#d2bb97',
        'Calm, wide boards and seamless large-format stone for a clean modern base.',
        [{ id: 'light', name: 'Pale', swatch: '#d9d2c4' }, { id: 'grey', name: 'Stone grey', swatch: '#a9a59e' }, { id: 'dark', name: 'Smoked', swatch: '#4a4642' }],
        pick(FLOOR_MODERN)),
      F('floor-premium', 'Chevron & Book-Matched Stone', 'Luxury', 'contemporary',
        'Chevron parquet; book-matched Nero, onyx or terrazzo stone; silk-blend carpet', 'Noir', '#1f1d1d',
        'A statement floor: dramatic chevron timber or richly veined stone laid edge to edge.',
        [{ id: 'noir', name: 'Noir', swatch: '#1f1d1d' }, { id: 'gold', name: 'Gilded honey', swatch: '#c8a066' }, { id: 'pearl', name: 'Pearl', swatch: '#efe9de' }],
        pick(FLOOR_PREMIUM)),
    ],
  },

  wall: {
    label: 'Walls',
    damagedMaterial: (ctx, roomId) => (roomId === 'balcony' ? MAT.dirty(MAT.stone('sandstone'), 0.8) : MAT.dirty(MAT.plaster(0xd9d0bd), 0.85)),
    damaged: (ctx, slot) => sampleBoard(MAT.dirty(MAT.plaster(0xd9d0bd), 0.85)),
    options: [
      F('wall-classic', 'Lime Plaster', 'Classic', 'classic',
        'Hand-trowelled lime plaster; metro tiles in the bathroom', 'Ivory', '#ece3d0',
        'Soft chalky lime plaster in heritage colours, warm in every light.',
        [{ id: 'ivory', name: 'Ivory', swatch: '#ece3d0' }, { id: 'sage', name: 'Sage', swatch: '#b7bfa6' }, { id: 'duck', name: 'Duck egg', swatch: '#b9cdca' }, { id: 'claret', name: 'Claret', swatch: '#7a3438' }],
        wallClassic),
      F('wall-modern', 'Matte Mineral Paint', 'Modern', 'modern',
        'Flat mineral paint; large-format porcelain in the bathroom', 'Gallery white', '#f1f0ec',
        'Velvety flat paint for crisp gallery-like walls.',
        [{ id: 'white', name: 'Gallery white', swatch: '#f1f0ec' }, { id: 'greige', name: 'Greige', swatch: '#c9c1b5' }, { id: 'charcoal', name: 'Charcoal', swatch: '#45464a' }],
        wallModern),
      F('wall-premium', 'Polished Venetian Stucco', 'Luxury', 'contemporary',
        'Burnished Venetian marmorino; book-matched marble in the bathroom', 'Champagne', '#e2d2b4',
        'Layer upon layer of burnished stucco with a deep, marble-like lustre.',
        [{ id: 'champagne', name: 'Champagne', swatch: '#e2d2b4' }, { id: 'pearl', name: 'Pearl', swatch: '#eeeae4' }, { id: 'graphite', name: 'Graphite', swatch: '#4b4b4f' }],
        wallPremium),
    ],
  },

  ceiling: {
    label: 'Ceiling',
    damagedMaterial: () => MAT.dirty(MAT.plaster(0xe8e2d4), 0.75),
    damaged: (ctx, slot) => sampleBoard(MAT.dirty(MAT.plaster(0xe8e2d4), 0.75)),
    options: [
      F('ceiling-classic', 'Ornate Plaster Ceiling', 'Classic', 'classic',
        'Fine lime plaster, softly matte', 'Antique white', '#f4f1ea',
        'A soft, light-catching plaster ceiling that frames the crown mouldings.',
        [{ id: 'white', name: 'Antique white', swatch: '#f4f1ea' }, { id: 'cream', name: 'Cream', swatch: '#ebe0c8' }],
        (roomId, v) => MAT.plaster(CEIL_CLASSIC[v])),
      F('ceiling-modern', 'Seamless Flat Ceiling', 'Modern', 'modern',
        'Skimmed board, flat mineral paint', 'Bright white', '#f6f6f3',
        'A seamless flat plane, or a moody dark lid for intimate rooms.',
        [{ id: 'white', name: 'Bright white', swatch: '#f6f6f3' }, { id: 'grey', name: 'Warm grey', swatch: '#b9b8b3' }, { id: 'black', name: 'Ink', swatch: '#232325' }],
        (roomId, v) => MAT.paint(CEIL_MODERN[v], { gloss: 0.04 })),
      F('ceiling-premium', 'Timber-Lined Ceiling', 'Luxury', 'contemporary',
        'Oiled hardwood lining boards', 'Walnut', '#6b4a32',
        'Rich timber overhead for a warm, acoustic, yacht-like finish.',
        [{ id: 'walnut', name: 'Walnut', swatch: '#6b4a32' }, { id: 'oak', name: 'Oak', swatch: '#b48a5a' }, { id: 'teak', name: 'Teak', swatch: '#a06a3c' }],
        (roomId, v) => MAT.wood(CEIL_PREMIUM[v], { finish: 'satin' })),
    ],
  },

  windowFrame: {
    label: 'Window frames',
    damagedMaterial: () => MAT.dirty(MAT.paint(0xe8e2d4, { gloss: 0.3 }), 0.9),
    damaged: (ctx, slot) => sampleBoard(MAT.dirty(MAT.paint(0xe8e2d4, { gloss: 0.3 }), 0.9)),
    options: [
      F('frames-classic', 'Painted Timber Frames', 'Classic', 'classic',
        'Hardwood frames, satin enamel', 'Heritage white', '#f2eee6',
        'Traditional painted timber frames with a crisp satin enamel.',
        [{ id: 'white', name: 'Heritage white', swatch: '#f2eee6' }, { id: 'green', name: 'Estate green', swatch: '#2f4a3c' }, { id: 'black', name: 'Black', swatch: '#1f2022' }],
        (roomId, v) => MAT.paint(FRAME_CLASSIC[v], { gloss: 0.55 })),
      F('frames-modern', 'Slimline Steel Frames', 'Modern', 'modern',
        'Thermally broken powder-coated steel', 'Black steel', '#1d1e20',
        'Ultra-slim steel sightlines that let the views take over.',
        [{ id: 'black', name: 'Black steel', swatch: '#1d1e20' }, { id: 'aluminium', name: 'Satin aluminium', swatch: '#d6d8da' }, { id: 'gunmetal', name: 'Gunmetal', swatch: '#4a4d52' }],
        (roomId, v) => MAT.metal(FRAME_MODERN[v])),
      F('frames-premium', 'Bronze Frames', 'Luxury', 'contemporary',
        'Solid architectural bronze, hand-patinated', 'Bronze', '#9c6b3e',
        'Heavy architectural bronze frames that age to a rich patina.',
        [{ id: 'bronze', name: 'Bronze', swatch: '#9c6b3e' }, { id: 'champagne', name: 'Champagne', swatch: '#d2a85c' }, { id: 'gold', name: 'Gilded', swatch: '#e6c06a' }],
        (roomId, v) => MAT.metal(FRAME_PREMIUM[v])),
    ],
  },

  door: {
    label: 'Door',
    damaged: buildDamagedDoor,
    options: [
      {
        id: 'door-classic', name: 'Six-Panel Timber Door', style: 'Classic', theme: 'classic',
        material: 'Solid timber, raised & fielded panels, brass lever', materialLabel: 'Solid timber, raised & fielded panels, brass lever',
        color: 'Walnut', colorHex: '#6b4a32',
        description: 'A solid door with raised panels, bolection mouldings and polished brass ironmongery (glazing-barred French sliders on glass openings).',
        variants: [{ id: 'walnut', name: 'Walnut', swatch: '#6b4a32' }, { id: 'white', name: 'White lacquer', swatch: '#f1ede4' }, { id: 'green', name: 'Estate green', swatch: '#2f4a3c' }],
        build: buildClassicDoor,
      },
      {
        id: 'door-modern', name: 'Flush Inlay Door', style: 'Modern', theme: 'modern',
        material: 'Veneered flush slab, steel inlays, bar pull', materialLabel: 'Veneered flush slab, steel inlays, bar pull',
        color: 'White oak', colorHex: '#d2bb97',
        description: 'A full-height flush slab with fine steel inlay lines and a long bar pull (slim-frame sliders on glass openings).',
        variants: [{ id: 'whiteOak', name: 'White oak', swatch: '#d2bb97' }, { id: 'smokedOak', name: 'Smoked oak', swatch: '#5e4a3a' }, { id: 'black', name: 'Matt black', swatch: '#1e1f21' }],
        build: buildModernDoor,
      },
      {
        id: 'door-premium', name: 'Bronze & Reeded Glass Door', style: 'Luxury', theme: 'contemporary',
        material: 'Architectural bronze frame, reeded glass', materialLabel: 'Architectural bronze frame, reeded glass',
        color: 'Bronze', colorHex: '#9c6b3e',
        description: 'A slender metal-framed door glazed with fluted glass and a sculpted full-height pull (bronze-framed sliders on glass openings).',
        variants: [{ id: 'bronze', name: 'Bronze', swatch: '#9c6b3e' }, { id: 'black', name: 'Black steel', swatch: '#1d1e20' }, { id: 'champagne', name: 'Champagne', swatch: '#d2a85c' }],
        build: buildPremiumDoor,
      },
    ],
  },
};

export default CATALOG;

export const FINISH_PARTS = ['floor', 'wall', 'ceiling', 'windowFrame'];

// Convenience for the house: material for a finish part of a room.
// optionIndex null/undefined -> the damaged material.
export function finishMaterial(ctx, part, roomId, optionIndex, variantId) {
  const cat = FINISH_PARTS.includes(part) ? CATALOG[part] : null;
  if (!cat) return null;
  const opt = optionIndex != null ? cat.options[optionIndex] : null;
  return opt ? opt.material(ctx, roomId, variantId) : cat.damagedMaterial(ctx, roomId);
}
