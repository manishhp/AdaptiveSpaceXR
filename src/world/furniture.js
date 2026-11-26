// Procedural furniture. Each builder returns a THREE.Group whose local "front"
// faces +Z and whose origin sits on the floor at the item's centre.
// group.userData.footprint = [width, depth] makes the item a collision obstacle.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { M, boxUV } from './materials.js';
import { rng, painting, clockFace, screenGlow } from './textures.js';

const box = (w, h, d) => boxUV(new THREE.BoxGeometry(w, h, d), w, h, d);
const rbox = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2));
const cyl = (rt, rb, h, seg = 20, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);

function add(parent, geo, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.rx || o.ry || o.rz) m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
  m.castShadow = o.cast !== false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function legs4(g, w, d, h, mat, r = 0.022, inset = 0.05) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(g, cyl(r, r * 0.8, h, 10), mat, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset));
  }
}

const darkWood = () => M.wood('walnut', 24, 28);
const lightWood = () => M.wood('oak', 34, 60);
const white = () => M.matte(0xf2f0eb, 0.5);

function lampLight(color = 0xffc98a, intensity = 2, distance = 5) {
  const l = new THREE.PointLight(color, intensity, distance, 2);
  l.castShadow = false;
  return l;
}

const B = {
  sofa({ w = 2.3, color = 0x55707a }) {
    const g = new THREE.Group();
    const f = M.fabric(color);
    add(g, rbox(w, 0.26, 0.92, 0.05), f, 0, 0.22, 0);
    const n = 3, cw = (w - 0.38) / n;
    for (let i = 0; i < n; i++) {
      const x = -((w - 0.38) / 2) + cw * (i + 0.5);
      add(g, rbox(cw - 0.02, 0.16, 0.66, 0.06), f, x, 0.42, 0.1);
      add(g, rbox(cw - 0.03, 0.46, 0.2, 0.08), f, x, 0.66, -0.3, { rx: -0.12 });
    }
    add(g, rbox(w - 0.1, 0.55, 0.16, 0.05), f, 0, 0.6, -0.39);
    for (const s of [-1, 1]) add(g, rbox(0.19, 0.6, 0.92, 0.07), f, s * (w / 2 - 0.095), 0.39, 0);
    add(g, rbox(0.42, 0.4, 0.12, 0.06), M.fabric(0xd9a441), -w / 2 + 0.45, 0.66, -0.15, { rx: -0.25, rz: 0.15 });
    add(g, rbox(0.42, 0.4, 0.12, 0.06), M.fabric(0xe8e0cf), w / 2 - 0.45, 0.66, -0.15, { rx: -0.25, rz: -0.12 });
    legs4(g, w, 0.9, 0.1, darkWood(), 0.025, 0.08);
    g.userData.footprint = [w, 0.95];
    return g;
  },

  armchair({ color = 0xb8874f }) {
    const g = new THREE.Group();
    const f = M.fabric(color);
    add(g, rbox(0.86, 0.24, 0.84, 0.05), f, 0, 0.24, 0);
    add(g, rbox(0.56, 0.15, 0.6, 0.06), f, 0, 0.43, 0.08);
    add(g, rbox(0.82, 0.55, 0.18, 0.07), f, 0, 0.66, -0.33, { rx: -0.1 });
    for (const s of [-1, 1]) add(g, rbox(0.15, 0.55, 0.84, 0.06), f, s * 0.355, 0.4, 0);
    legs4(g, 0.82, 0.8, 0.12, darkWood(), 0.022, 0.07);
    g.userData.footprint = [0.86, 0.86];
    return g;
  },

  coffeeTable() {
    const g = new THREE.Group();
    add(g, rbox(1.2, 0.05, 0.62, 0.015), darkWood(), 0, 0.42, 0);
    add(g, box(1.08, 0.025, 0.5), darkWood(), 0, 0.14, 0);
    legs4(g, 1.16, 0.58, 0.42, M.blackMetal(), 0.015, 0.04);
    const cols = [0x8b3a32, 0x2f4a57, 0xd9b77e];
    cols.forEach((c, i) => add(g, box(0.3 - i * 0.03, 0.035, 0.22 - i * 0.02), M.matte(c), -0.3, 0.465 + i * 0.035, 0.05, { ry: i * 0.2 }));
    add(g, new THREE.LatheGeometry([[0, 0], [0.06, 0], [0.08, 0.06], [0.04, 0.18], [0.05, 0.22]].map((p) => new THREE.Vector2(...p)), 20), M.gloss(0x2d6a6e), 0.3, 0.445, 0);
    add(g, new THREE.TorusGeometry(0.1, 0.02, 8, 24), M.matte(0xc9b79c), 0.05, 0.46, -0.1, { rx: Math.PI / 2 });
    g.userData.footprint = [1.2, 0.62];
    return g;
  },

  sideTable() {
    const g = new THREE.Group();
    add(g, cyl(0.25, 0.25, 0.03, 28), darkWood(), 0, 0.56, 0);
    add(g, cyl(0.03, 0.03, 0.55, 12), M.brass(), 0, 0.28, 0);
    add(g, cyl(0.18, 0.2, 0.02, 24), M.brass(), 0, 0.01, 0);
    add(g, cyl(0.05, 0.07, 0.22, 16), M.ceramic(), 0, 0.685, 0);
    add(g, cyl(0.1, 0.15, 0.16, 20, true), M.shade(), 0, 0.86, 0);
    g.userData.footprint = [0.5, 0.5];
    return g;
  },

  tvUnit() {
    const g = new THREE.Group();
    add(g, rbox(1.9, 0.46, 0.42, 0.015), lightWood(), 0, 0.31, 0);
    for (let i = 0; i < 3; i++) add(g, box(0.6, 0.38, 0.01), M.matte(0x30302e, 0.6), -0.62 + i * 0.62, 0.31, 0.212);
    legs4(g, 1.86, 0.38, 0.08, M.blackMetal(), 0.015, 0.06);
    add(g, box(1.46, 0.84, 0.035), M.matte(0x111111, 0.3), 0, 1.36, -0.08);
    const screen = new THREE.MeshStandardMaterial({ map: screenGlow(), emissive: 0xffffff, emissiveMap: screenGlow(), emissiveIntensity: 0.45, roughness: 0.15 });
    add(g, new THREE.PlaneGeometry(1.4, 0.78), screen, 0, 1.36, -0.061, { cast: false });
    add(g, box(0.9, 0.07, 0.09), M.matte(0x1a1a1a, 0.5), 0, 0.58, 0.05);
    add(g, box(0.06, 0.4, 0.06), M.matte(0x1a1a1a), 0, 0.9, -0.12);
    g.userData.footprint = [1.9, 0.45];
    return g;
  },

  bookshelf({ w = 1.3 }) {
    const g = new THREE.Group();
    const h = 1.95, d = 0.34, wood = lightWood();
    for (const s of [-1, 1]) add(g, box(0.03, h, d), wood, s * (w / 2 - 0.015), h / 2, 0);
    add(g, box(w, 0.012, d), M.matte(0xe9e4da), 0, h / 2, -d / 2 + 0.006, { rx: Math.PI / 2 });
    add(g, box(w - 0.04, 0.03, d), wood, 0, h - 0.015, 0);
    const shelfYs = [0.06, 0.45, 0.84, 1.23, 1.6];
    shelfYs.forEach((y) => add(g, box(w - 0.04, 0.025, d - 0.01), wood, 0, y, 0));
    const R = rng(Math.round(w * 100));
    const palette = [0x8b3a32, 0x2f4a57, 0xd9b77e, 0x4b6b3a, 0xe8e0cf, 0x6a4c7a, 0x2b2b2b, 0xc96f3b, 0x1f5f7a];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const books = new THREE.InstancedMesh(geo, M.matte(0xffffff, 0.75), 260);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
    let n = 0;
    shelfYs.forEach((y, si) => {
      let x = -w / 2 + 0.04;
      const end = w / 2 - 0.04;
      while (x < end - 0.05 && n < 260) {
        if (R() < 0.08) { x += 0.08 + R() * 0.12; continue; }
        const bw = 0.022 + R() * 0.03, bh = 0.2 + R() * 0.12, bd = 0.17 + R() * 0.08;
        if (x + bw > end) break;
        const lean = R() < 0.05 ? 0.25 : 0;
        q.setFromEuler(new THREE.Euler(0, 0, lean));
        m4.compose(new THREE.Vector3(x + bw / 2, y + 0.0125 + bh / 2, d / 2 - bd / 2 - 0.02), q, new THREE.Vector3(bw, Math.min(bh, si < 4 ? 0.36 : 0.32), bd));
        books.setMatrixAt(n, m4);
        books.setColorAt(n, c.setHex(palette[Math.floor(R() * palette.length)]).multiplyScalar(0.7 + R() * 0.4));
        n++;
        x += bw + 0.002;
      }
    });
    books.count = n;
    books.castShadow = true;
    books.receiveShadow = true;
    g.add(books);
    g.userData.footprint = [w, d + 0.02];
    return g;
  },

  floorLamp(spec, ctx) {
    const g = new THREE.Group();
    add(g, cyl(0.16, 0.17, 0.03, 24), M.blackMetal(), 0, 0.015, 0);
    add(g, cyl(0.014, 0.014, 1.45, 8), M.brass(), 0, 0.74, 0);
    const shade = M.shade();
    add(g, cyl(0.15, 0.22, 0.3, 28, true), shade, 0, 1.5, 0, { cast: false });
    const bulb = M.emissive(0xffe2b0, 4);
    add(g, new THREE.SphereGeometry(0.04, 12, 8), bulb, 0, 1.45, 0, { cast: false });
    const l = lampLight(0xffc98a, 2.5, 6);
    l.position.set(0, 1.45, 0);
    g.add(l);
    ctx.addRoomLight(spec.light, l, [shade, bulb]);
    g.userData.footprint = [0.34, 0.34];
    return g;
  },

  plant({ size = 1 }) {
    const g = new THREE.Group();
    const R = rng(Math.round(size * 1000));
    const pts = [[0, 0], [0.13, 0], [0.16, 0.05], [0.18, 0.32], [0.2, 0.34], [0.19, 0.36]].map(([x, y]) => new THREE.Vector2(x * size, y * size));
    add(g, new THREE.LatheGeometry(pts, 24), M.matte(0xb5653b, 0.85), 0, 0, 0);
    add(g, cyl(0.175 * size, 0.175 * size, 0.01, 20), M.matte(0x3b2a1e, 1), 0, 0.33 * size, 0);
    const leafGeo = new THREE.SphereGeometry(1, 10, 6);
    const leafMats = [M.leaf(0x3f7a3a), M.leaf(0x2f6a35), M.leaf(0x5b8c3e)];
    const count = 16;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + R();
      const tilt = 0.25 + R() * 0.7;
      const len = (0.35 + R() * 0.35) * size;
      const stem = new THREE.Group();
      stem.position.set(0, 0.34 * size, 0);
      stem.rotation.set(0, a, tilt, 'YXZ');
      g.add(stem);
      add(stem, leafGeo, leafMats[i % 3], 0, len * 0.6, 0, { cast: true }).scale.set(0.07 * size, len * 0.55, 0.018 * size);
    }
    g.userData.footprint = [0.42 * size, 0.42 * size];
    return g;
  },

  curtains({ w = 3, color = 0xd8cbb4 }) {
    const g = new THREE.Group();
    const f = M.fabric(color).clone();
    f.side = THREE.DoubleSide;
    const pw = Math.min(0.9, w * 0.26), h = 2.5;
    for (const s of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(pw, h, 28, 1);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, 0.035 * Math.sin((p.getX(i) / pw) * Math.PI * 9));
      geo.computeVertexNormals();
      add(g, geo, f, s * (w / 2 - pw / 2 + 0.1), h / 2 + 0.05, 0.12, { cast: false });
    }
    add(g, cyl(0.012, 0.012, w + 0.4, 8), M.blackMetal(), 0, h + 0.1, 0.12, { rz: Math.PI / 2, cast: false });
    return g;
  },

  art({ w = 0.8, h = 0.6, seed = 1, y = 1.5 }) {
    const g = new THREE.Group();
    add(g, box(w + 0.07, h + 0.07, 0.03), M.matte(0x1d1d1d, 0.4), 0, y, 0.015, { cast: false });
    add(g, box(w, h, 0.005), M.matte(0xf4f1ea), 0, y, 0.031, { cast: false });
    const mat = new THREE.MeshStandardMaterial({ map: painting(seed), roughness: 0.85 });
    add(g, new THREE.PlaneGeometry(w * 0.86, h * 0.86), mat, 0, y, 0.035, { cast: false });
    return g;
  },

  clock({ y = 1.9 }, ctx) {
    const g = new THREE.Group();
    add(g, cyl(0.19, 0.19, 0.045, 40), M.brass(), 0, y, 0.022, { rx: Math.PI / 2, cast: false });
    const face = new THREE.MeshStandardMaterial({ map: clockFace(), roughness: 0.5 });
    add(g, new THREE.CircleGeometry(0.17, 40), face, 0, y, 0.046, { cast: false });
    const hand = (len, wd) => {
      const pivot = new THREE.Group();
      pivot.position.set(0, y, 0.05);
      add(pivot, box(wd, len, 0.004), M.matte(0x111111), 0, len / 2 - 0.02, 0, { cast: false });
      g.add(pivot);
      return pivot;
    };
    const hr = hand(0.09, 0.012), mn = hand(0.14, 0.008), sc = hand(0.15, 0.003);
    ctx.onUpdate(() => {
      const d = new Date();
      const s = d.getSeconds() + d.getMilliseconds() / 1000;
      sc.rotation.z = -(Math.floor(s) / 60) * Math.PI * 2;
      mn.rotation.z = -((d.getMinutes() + s / 60) / 60) * Math.PI * 2;
      hr.rotation.z = -(((d.getHours() % 12) + d.getMinutes() / 60) / 12) * Math.PI * 2;
    });
    ctx.anchor('clock', g, new THREE.Vector3(0, y, 0.05));
    return g;
  },

  rug({ w, d, style }) {
    const g = new THREE.Group();
    add(g, new THREE.BoxGeometry(w, 0.012, d), M.rug(style), 0, 0.006, 0, { cast: false });
    return g;
  },

  doormat() {
    const g = new THREE.Group();
    add(g, box(0.9, 0.015, 0.55), M.matte(0x7a5c3a, 1), 0, 0.0075, 0, { cast: false });
    return g;
  },

  bathMat() {
    const g = new THREE.Group();
    add(g, rbox(0.8, 0.014, 0.5, 0.006), M.fabric(0xd6e4e4), 0, 0.007, 0, { cast: false });
    return g;
  },

  consoleTable() {
    const g = new THREE.Group();
    add(g, box(1.0, 0.035, 0.36), darkWood(), 0, 0.8, 0);
    add(g, box(0.92, 0.02, 0.3), darkWood(), 0, 0.2, 0);
    legs4(g, 0.98, 0.34, 0.8, M.blackMetal(), 0.012, 0.025);
    add(g, new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.16, 0.06], [0.17, 0.08]].map((p) => new THREE.Vector2(...p)), 24), M.ceramic(), -0.22, 0.818, 0);
    add(g, cyl(0.045, 0.06, 0.3, 16), M.gloss(0x8b3a32), 0.3, 0.97, 0);
    for (let i = 0; i < 5; i++) add(g, cyl(0.004, 0.004, 0.35, 4), M.leaf(0x4b6b3a), 0.3 + (i - 2) * 0.015, 1.2, 0, { rz: (i - 2) * 0.12 });
    g.userData.footprint = [1.0, 0.36];
    return g;
  },

  coatRack() {
    const g = new THREE.Group();
    add(g, cyl(0.2, 0.2, 0.025, 24), darkWood(), 0, 0.0125, 0);
    add(g, cyl(0.02, 0.025, 1.75, 10), darkWood(), 0, 0.88, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      add(g, cyl(0.01, 0.01, 0.16, 6), M.brass(), Math.cos(a) * 0.06, 1.68, Math.sin(a) * 0.06, { rz: Math.cos(a) * 0.9, rx: -Math.sin(a) * 0.9 });
    }
    add(g, new THREE.CapsuleGeometry(0.16, 0.6, 4, 12), M.fabric(0x6b4f3a), 0.12, 1.25, 0, { rz: 0.05 }).scale.set(1, 1, 0.5);
    add(g, new THREE.SphereGeometry(0.1, 16, 10), M.fabric(0x8b3a32), -0.1, 1.62, 0.03);
    g.userData.footprint = [0.45, 0.45];
    return g;
  },

  bench() {
    const g = new THREE.Group();
    add(g, box(1.0, 0.05, 0.38), lightWood(), 0, 0.45, 0);
    add(g, rbox(0.96, 0.06, 0.34, 0.03), M.fabric(0x8496ad), 0, 0.5, 0);
    for (const s of [-1, 1]) add(g, box(0.04, 0.43, 0.36), lightWood(), s * 0.46, 0.215, 0);
    add(g, box(0.92, 0.02, 0.34), lightWood(), 0, 0.12, 0);
    add(g, rbox(0.11, 0.09, 0.27, 0.03), M.matte(0x2b2b2b), -0.2, 0.175, 0.02);
    add(g, rbox(0.11, 0.09, 0.27, 0.03), M.matte(0x2b2b2b), -0.07, 0.175, 0.02);
    add(g, rbox(0.1, 0.1, 0.26, 0.04), M.matte(0xd8d2c4), 0.22, 0.18, 0.02);
    g.userData.footprint = [1.0, 0.4];
    return g;
  },

  fridge(spec, ctx) {
    const g = new THREE.Group();
    const steel = M.matte(0xbcc0c3, 0.35);
    steel.metalness = 0.6;
    add(g, rbox(0.8, 1.9, 0.7, 0.02), steel, 0, 0.95, 0);
    add(g, box(0.79, 0.006, 0.01), M.matte(0x333333), 0, 1.25, 0.351);
    add(g, box(0.02, 0.5, 0.03), M.metal(), 0.33, 1.55, 0.37);
    add(g, box(0.02, 0.5, 0.03), M.metal(), 0.33, 0.9, 0.37);
    ctx.anchor('fridge', g, new THREE.Vector3(0, 1.0, 0.3));
    g.userData.footprint = [0.8, 0.72];
    return g;
  },

  counterRun({ w, sinkAt = null, stoveAt = null }) {
    const g = new THREE.Group();
    const cab = M.matte(0x34505f, 0.55);
    add(g, box(w, 0.8, 0.58), cab, 0, 0.48, -0.02);
    add(g, box(w, 0.08, 0.52), M.matte(0x1d1d1d), 0, 0.04, -0.04);
    const doors = Math.max(1, Math.round(w / 0.6));
    const dw = w / doors;
    for (let i = 0; i < doors; i++) {
      const x = -w / 2 + dw * (i + 0.5);
      add(g, box(dw - 0.012, 0.74, 0.02), cab, x, 0.48, 0.27);
      add(g, box(dw - 0.15, 0.02, 0.022), M.matte(0x3d5d6d, 0.5), x, 0.78, 0.283);
      add(g, box(0.16, 0.012, 0.02), M.brass(), x, 0.8, 0.3);
    }
    add(g, box(w + 0.02, 0.04, 0.64), M.marble(), 0, 0.9, 0);
    // backsplash of subway tiles against the wall
    add(g, box(w, 0.55, 0.012), M.wall('bathWall'), 0, 1.2, -0.31, { cast: false });
    if (sinkAt !== null) {
      add(g, box(0.62, 0.012, 0.42), M.matte(0x9aa0a4, 0.2), sinkAt, 0.918, 0.02, { cast: false });
      add(g, box(0.56, 0.006, 0.36), M.matte(0x2a2d30, 0.2), sinkAt, 0.926, 0.02, { cast: false });
      add(g, cyl(0.015, 0.02, 0.3, 10), M.metal(), sinkAt, 1.07, -0.24);
      add(g, new THREE.TorusGeometry(0.1, 0.014, 8, 20, Math.PI), M.metal(), sinkAt, 1.22, -0.14, { ry: Math.PI / 2 });
    }
    if (stoveAt !== null) {
      add(g, box(0.62, 0.012, 0.52), M.matte(0x0b0b0b, 0.08), stoveAt, 0.926, 0.02, { cast: false });
      for (const [bx, bz] of [[-0.15, -0.12], [0.15, -0.12], [-0.15, 0.14], [0.15, 0.14]]) {
        add(g, new THREE.TorusGeometry(0.08, 0.004, 6, 24), M.matte(0x555555), stoveAt + bx, 0.934, 0.02 + bz, { rx: Math.PI / 2, cast: false });
      }
      add(g, box(0.6, 0.52, 0.02), M.matte(0x111111, 0.1), stoveAt, 0.5, 0.285);
      add(g, box(0.5, 0.015, 0.03), M.metal(), stoveAt, 0.8, 0.3);
      add(g, cyl(0.1, 0.12, 0.14, 20), M.metal(), stoveAt + 0.15, 1.0, 0.14);
    }
    g.userData.footprint = [w, 0.64];
    return g;
  },

  upperCabinets({ w }) {
    const g = new THREE.Group();
    const cab = M.matte(0xece8df, 0.5);
    add(g, box(w, 0.72, 0.34), cab, 0, 1.86, 0);
    const doors = Math.max(1, Math.round(w / 0.5)), dw = w / doors;
    for (let i = 0; i < doors; i++) {
      const x = -w / 2 + dw * (i + 0.5);
      add(g, box(dw - 0.012, 0.7, 0.02), cab, x, 1.86, 0.18);
      add(g, box(0.012, 0.12, 0.02), M.brass(), x + (i % 2 ? -1 : 1) * (dw / 2 - 0.05), 1.58, 0.2);
    }
    add(g, box(w - 0.06, 0.012, 0.03), M.emissive(0xfff1d6, 2.5), 0, 1.494, 0.1, { cast: false });
    return g;
  },

  hood() {
    const g = new THREE.Group();
    const steel = M.matte(0xbcc0c3, 0.3);
    steel.metalness = 0.7;
    add(g, box(0.9, 0.1, 0.5), steel, 0, 1.78, 0.05);
    add(g, new THREE.CylinderGeometry(0.2, 0.42, 0.25, 4, 1, false, Math.PI / 4), steel, 0, 1.95, 0.02, {}).scale.set(1, 1, 0.6);
    add(g, box(0.3, 0.75, 0.24), steel, 0, 2.45, -0.06);
    return g;
  },

  island() {
    const g = new THREE.Group();
    const cab = M.matte(0x34505f, 0.55);
    add(g, box(2.1, 0.86, 0.72), cab, 0, 0.45, -0.1);
    add(g, box(2.24, 0.04, 1.0), M.marble(), 0, 0.9, 0);
    for (let i = 0; i < 4; i++) add(g, box(0.5, 0.74, 0.02), cab, -0.79 + i * 0.527, 0.47, -0.465);
    add(g, new THREE.SphereGeometry(0.16, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.ceramic(), 0.4, 1.08, -0.05, { rx: Math.PI });
    const fruit = [0xd9472b, 0xf2b33d, 0x7cae3a, 0xd9472b, 0xf2b33d];
    fruit.forEach((c, i) => add(g, new THREE.SphereGeometry(0.045, 12, 8), M.matte(c, 0.45), 0.4 + Math.cos(i * 1.3) * 0.07, 0.99 + (i > 2 ? 0.05 : 0), -0.05 + Math.sin(i * 1.3) * 0.07));
    add(g, cyl(0.06, 0.06, 0.02, 20), lightWood(), -0.55, 0.93, -0.1);
    g.userData.footprint = [2.24, 1.0];
    return g;
  },

  stool() {
    const g = new THREE.Group();
    add(g, cyl(0.18, 0.17, 0.05, 24), lightWood(), 0, 0.68, 0);
    add(g, cyl(0.025, 0.025, 0.66, 10), M.blackMetal(), 0, 0.33, 0);
    add(g, cyl(0.17, 0.19, 0.02, 24), M.blackMetal(), 0, 0.01, 0);
    add(g, new THREE.TorusGeometry(0.13, 0.008, 6, 24), M.blackMetal(), 0, 0.28, 0, { rx: Math.PI / 2 });
    g.userData.footprint = [0.38, 0.38];
    return g;
  },

  diningTable() {
    const g = new THREE.Group();
    add(g, rbox(1.8, 0.045, 0.95, 0.01), lightWood(), 0, 0.745, 0);
    legs4(g, 1.7, 0.85, 0.725, lightWood(), 0.03, 0.06);
    add(g, box(0.36, 0.004, 0.95), M.fabric(0x5b7a6a), 0, 0.77, 0, { cast: false });
    for (const [x, z] of [[-0.55, -0.32], [0.55, -0.32], [-0.55, 0.32], [0.55, 0.32], [-0.83, 0], [0.83, 0]]) {
      add(g, cyl(0.12, 0.1, 0.015, 24), M.ceramic(), x * 0.95, 0.775, z, { cast: false });
    }
    add(g, cyl(0.06, 0.05, 0.22, 16), M.gloss(0xe8e0cf), 0, 0.88, 0);
    const R = rng(5);
    for (let i = 0; i < 7; i++) {
      add(g, cyl(0.003, 0.003, 0.25, 4), M.leaf(0x4b6b3a), (R() - 0.5) * 0.05, 1.08, (R() - 0.5) * 0.05, { rz: (R() - 0.5) * 0.5, rx: (R() - 0.5) * 0.5 });
      add(g, new THREE.SphereGeometry(0.03, 8, 6), M.matte([0xf2b33d, 0xe8e0cf, 0xc96f3b][i % 3], 0.6), (R() - 0.5) * 0.18, 1.18 + R() * 0.08, (R() - 0.5) * 0.18);
    }
    g.userData.footprint = [1.8, 0.95];
    return g;
  },

  chair() {
    const g = new THREE.Group();
    const wd = lightWood();
    add(g, rbox(0.45, 0.04, 0.44, 0.01), wd, 0, 0.46, 0);
    add(g, rbox(0.4, 0.03, 0.38, 0.015), M.fabric(0xcfc4b0), 0, 0.49, 0.01);
    for (const sx of [-1, 1]) {
      add(g, cyl(0.016, 0.014, 0.44, 8), wd, sx * 0.19, 0.22, 0.18);
      add(g, cyl(0.016, 0.014, 0.9, 8), wd, sx * 0.19, 0.45, -0.19);
    }
    for (let i = 0; i < 3; i++) add(g, box(0.38, 0.04, 0.02), wd, 0, 0.65 + i * 0.1, -0.19);
    g.userData.footprint = [0.46, 0.46];
    return g;
  },

  bed() {
    const g = new THREE.Group();
    const wd = darkWood();
    add(g, box(1.72, 0.26, 2.15), wd, 0, 0.24, 0);
    legs4(g, 1.7, 2.1, 0.12, wd, 0.03, 0.06);
    add(g, rbox(1.62, 0.22, 2.0, 0.05), M.fabric(0xf4f1ea), 0, 0.46, 0.04);
    add(g, rbox(1.68, 0.09, 1.5, 0.04), M.fabric(0x5d708a), 0, 0.58, 0.32);
    add(g, rbox(1.69, 0.1, 0.32, 0.04), M.fabric(0xe9e3d6), 0, 0.6, -0.36);
    add(g, rbox(1.7, 0.035, 0.5, 0.015), M.fabric(0xc9a46a), 0, 0.645, 0.78);
    for (const s of [-1, 1]) add(g, rbox(0.66, 0.16, 0.42, 0.07), M.fabric(0xf7f5f0), s * 0.38, 0.64, -0.72, { rx: -0.25 });
    add(g, rbox(1.8, 1.15, 0.09, 0.03), M.fabric(0x4a5468), 0, 0.68, -1.07);
    g.userData.footprint = [1.8, 2.15];
    return g;
  },

  nightstand(spec, ctx) {
    const g = new THREE.Group();
    const wd = darkWood();
    add(g, box(0.5, 0.5, 0.4), wd, 0, 0.3, 0);
    for (let i = 0; i < 2; i++) {
      add(g, box(0.46, 0.2, 0.012), wd, 0, 0.2 + i * 0.23, 0.205);
      add(g, cyl(0.01, 0.01, 0.12, 8), M.brass(), 0, 0.2 + i * 0.23, 0.22, { rz: Math.PI / 2 });
    }
    legs4(g, 0.46, 0.36, 0.05, wd, 0.015, 0.03);
    add(g, cyl(0.06, 0.08, 0.2, 18), M.gloss(0x2d6a6e), 0, 0.65, -0.05);
    const shade = M.shade();
    add(g, cyl(0.1, 0.14, 0.18, 24, true), shade, 0, 0.83, -0.05, { cast: false });
    const l = lampLight(0xffc98a, 0.8, 3.5);
    l.position.set(0, 0.85, -0.05);
    g.add(l);
    ctx.addRoomLight(spec.light, l, [shade]);
    add(g, box(0.15, 0.03, 0.2), M.matte(0x8b3a32), 0.12, 0.565, 0.08, { ry: 0.3 });
    g.userData.footprint = [0.5, 0.42];
    return g;
  },

  wardrobe() {
    const g = new THREE.Group();
    const body = M.matte(0xe6e0d4, 0.55);
    add(g, box(1.6, 2.1, 0.6), body, 0, 1.08, 0);
    for (const s of [-1, 1]) {
      add(g, box(0.79, 2.02, 0.02), body, s * 0.4, 1.08, 0.305);
      add(g, box(0.015, 0.4, 0.025), M.brass(), s * 0.04, 1.1, 0.33);
    }
    add(g, box(1.6, 0.06, 0.58), darkWood(), 0, 0.03, 0);
    add(g, rbox(0.4, 0.25, 0.3, 0.02), M.matte(0xc9a46a), -0.4, 2.26, 0);
    g.userData.footprint = [1.6, 0.62];
    return g;
  },

  dresser() {
    const g = new THREE.Group();
    const wd = lightWood();
    add(g, box(1.2, 0.72, 0.45), wd, 0, 0.44, 0);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
      add(g, box(0.58, 0.22, 0.012), wd, -0.3 + c * 0.6, 0.2 + r * 0.24, 0.228);
      add(g, cyl(0.012, 0.012, 0.02, 10), M.brass(), -0.3 + c * 0.6, 0.2 + r * 0.24, 0.24, { rx: Math.PI / 2 });
    }
    legs4(g, 1.16, 0.42, 0.08, M.blackMetal(), 0.012, 0.03);
    add(g, box(0.5, 0.7, 0.02), M.mirror(), 0.25, 1.15, -0.2, { rx: -0.08 });
    add(g, box(0.54, 0.74, 0.015), M.matte(0x1d1d1d), 0.25, 1.15, -0.212, { rx: -0.08 });
    add(g, cyl(0.04, 0.05, 0.12, 14), M.gloss(0xd9a441), -0.35, 0.86, 0);
    g.userData.footprint = [1.2, 0.46];
    return g;
  },

  bathtub() {
    const g = new THREE.Group();
    const c = M.ceramic();
    add(g, rbox(1.7, 0.56, 0.75, 0.05), c, 0, 0.28, 0);
    const water = new THREE.MeshStandardMaterial({ color: 0x9fd3dc, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 });
    add(g, rbox(1.5, 0.02, 0.56, 0.01), water, 0, 0.5, 0, { cast: false });
    add(g, cyl(0.02, 0.02, 0.2, 10), M.metal(), -0.7, 0.66, -0.3);
    add(g, new THREE.TorusGeometry(0.07, 0.015, 8, 16, Math.PI), M.metal(), -0.7, 0.76, -0.23, { ry: Math.PI / 2 });
    add(g, rbox(0.3, 0.12, 0.2, 0.05), M.fabric(0xf2e6d0), 0.55, 0.6, -0.2);
    g.userData.footprint = [1.7, 0.75];
    return g;
  },

  toilet() {
    const g = new THREE.Group();
    const c = M.ceramic();
    add(g, cyl(0.14, 0.12, 0.32, 20), c, 0, 0.16, 0.05).scale.set(1, 1, 1.3);
    add(g, cyl(0.19, 0.16, 0.08, 24), c, 0, 0.38, 0.08).scale.set(1, 1, 1.3);
    add(g, cyl(0.2, 0.2, 0.02, 24), M.matte(0xffffff, 0.3), 0, 0.43, 0.08).scale.set(1, 1, 1.3);
    add(g, rbox(0.4, 0.38, 0.17, 0.03), c, 0, 0.62, -0.23);
    add(g, box(0.06, 0.015, 0.02), M.metal(), 0.13, 0.82, -0.23);
    g.userData.footprint = [0.42, 0.68];
    return g;
  },

  vanity() {
    const g = new THREE.Group();
    const wd = lightWood();
    add(g, box(0.9, 0.62, 0.46), wd, 0, 0.47, 0);
    for (const s of [-1, 1]) add(g, box(0.43, 0.58, 0.012), wd, s * 0.225, 0.47, 0.235);
    add(g, box(0.94, 0.04, 0.5), M.ceramic(), 0, 0.8, 0);
    add(g, new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), c2(), 0, 0.96, 0.02, { rx: Math.PI }).scale.set(1, 0.55, 0.8);
    add(g, cyl(0.014, 0.018, 0.22, 10), M.metal(), 0, 0.93, -0.18);
    add(g, box(0.02, 0.02, 0.12), M.metal(), 0, 1.03, -0.13);
    add(g, cyl(0.03, 0.03, 0.1, 12), M.gloss(0x2d6a6e), 0.33, 0.87, -0.1);
    g.userData.footprint = [0.94, 0.5];
    return g;
  },

  mirror({ y = 1.55 }, ctx) {
    const g = new THREE.Group();
    add(g, rbox(0.72, 0.92, 0.03, 0.01), M.blackMetal(), 0, y, 0.015, { cast: false });
    add(g, box(0.66, 0.86, 0.01), M.mirror(), 0, y, 0.032, { cast: false });
    const bar = M.emissive(0xfff1d6, 2.5);
    add(g, box(0.5, 0.04, 0.05), bar, 0, y + 0.52, 0.04, { cast: false });
    ctx.addRoomLight('bath', null, [bar]);
    return g;
  },

  towelRail() {
    const g = new THREE.Group();
    for (const s of [-1, 1]) add(g, cyl(0.012, 0.012, 0.09, 8), M.metal(), s * 0.3, 1.2, 0.045, { rx: Math.PI / 2 });
    add(g, cyl(0.012, 0.012, 0.64, 8), M.metal(), 0, 1.2, 0.09, { rz: Math.PI / 2 });
    add(g, rbox(0.42, 0.62, 0.05, 0.02), M.fabric(0x6fa3a8), 0.05, 0.92, 0.09);
    return g;
  },

  desk() {
    const g = new THREE.Group();
    add(g, box(1.6, 0.04, 0.7), darkWood(), 0, 0.74, 0);
    for (const s of [-1, 1]) {
      add(g, box(0.04, 0.72, 0.04), M.blackMetal(), s * 0.76, 0.36, 0.3);
      add(g, box(0.04, 0.72, 0.04), M.blackMetal(), s * 0.76, 0.36, -0.3);
      add(g, box(0.04, 0.04, 0.64), M.blackMetal(), s * 0.76, 0.05, 0);
    }
    add(g, box(0.06, 0.25, 0.06), M.blackMetal(), 0, 0.88, -0.2);
    add(g, box(0.7, 0.42, 0.03), M.matte(0x111111, 0.3), 0, 1.15, -0.2);
    const screen = new THREE.MeshStandardMaterial({ map: screenGlow(), emissive: 0xffffff, emissiveMap: screenGlow(), emissiveIntensity: 0.7, roughness: 0.2 });
    add(g, new THREE.PlaneGeometry(0.66, 0.38), screen, 0, 1.15, -0.184, { cast: false });
    add(g, rbox(0.44, 0.02, 0.14, 0.005), M.matte(0x2a2a2a), 0, 0.77, 0.12);
    add(g, rbox(0.06, 0.02, 0.1, 0.01), M.matte(0x2a2a2a), 0.32, 0.77, 0.12);
    add(g, cyl(0.04, 0.035, 0.1, 16), M.gloss(0xc96f3b), -0.55, 0.81, 0.1);
    [0x2f4a57, 0x8b3a32, 0xd9b77e].forEach((c, i) => add(g, box(0.24, 0.04, 0.17), M.matte(c), 0.55, 0.78 + i * 0.04, -0.15, { ry: i * 0.15 }));
    add(g, cyl(0.07, 0.08, 0.02, 16), M.blackMetal(), -0.6, 0.77, -0.22);
    add(g, cyl(0.008, 0.008, 0.4, 6), M.blackMetal(), -0.6, 0.97, -0.22, { rz: 0.25 });
    add(g, cyl(0.04, 0.08, 0.1, 16, true), M.shade(0x333333), -0.55, 1.15, -0.2, { cast: false });
    g.userData.footprint = [1.6, 0.72];
    return g;
  },

  officeChair() {
    const g = new THREE.Group();
    const dark = M.matte(0x252525, 0.6);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(g, box(0.28, 0.03, 0.04), dark, Math.cos(a) * 0.14, 0.06, Math.sin(a) * 0.14, { ry: -a });
      add(g, new THREE.SphereGeometry(0.025, 8, 6), dark, Math.cos(a) * 0.27, 0.025, Math.sin(a) * 0.27);
    }
    add(g, cyl(0.025, 0.025, 0.36, 10), M.metal(), 0, 0.26, 0);
    add(g, rbox(0.5, 0.08, 0.48, 0.03), M.fabric(0x3a3a3a), 0, 0.48, 0);
    add(g, rbox(0.46, 0.55, 0.06, 0.04), M.fabric(0x3a3a3a), 0, 0.85, -0.23, { rx: -0.1 });
    add(g, box(0.04, 0.3, 0.04), dark, 0, 0.6, -0.24);
    g.userData.footprint = [0.6, 0.6];
    return g;
  },
};

function c2() {
  return M.matte(0xf0f4f4, 0.1);
}

export function buildFurniture(spec, ctx) {
  const fn = B[spec.type];
  if (!fn) {
    console.warn('Unknown furniture type', spec.type);
    return null;
  }
  const g = fn(spec, ctx);
  g.position.set(spec.x, 0, spec.z);
  g.rotation.y = THREE.MathUtils.degToRad(spec.rot || 0);
  g.name = spec.type;
  return g;
}

// Axis-aligned collision box for a placed item (conservative for odd angles).
export function footprintAABB(group, pad = 0) {
  const fp = group.userData.footprint;
  if (!fp) return null;
  const [w, d] = fp;
  const a = group.rotation.y;
  const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const hx = (w * c + d * s) / 2 + pad, hz = (w * s + d * c) / 2 + pad;
  return { x0: group.position.x - hx, x1: group.position.x + hx, z0: group.position.z - hz, z1: group.position.z + hz };
}
