// Builds the house shell from layout.js: floors, ceilings, walls with door/window
// openings, trims, windows, hinged doors and the roof. Also emits the 2D collision
// boxes and the list of meshes the camera must not pass through.
import * as THREE from 'three';
import { rooms, walls, CEILING, EXT_T, roomAt } from './layout.js';
import { M, worldUV, boxUV } from './materials.js';

export const WALL_TOP_EXT = 2.95;
const ROOF_PITCH = THREE.MathUtils.degToRad(24);
const OVERHANG = 0.55;

function mesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

export function buildHouse() {
  const group = new THREE.Group();
  group.name = 'house';
  const colliders = [];
  const occluders = [];
  const doors = [];

  // ---------------------------------------------------------------- floors & ceilings
  for (const r of rooms) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0;
    const fg = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, 0.001, (r.z0 + r.z1) / 2);
    worldUV(fg);
    const floor = mesh(fg, M.floor(r.floor), { cast: false });
    floor.name = `floor-${r.id}`;
    group.add(floor);

    const cg = new THREE.PlaneGeometry(w, d).rotateX(Math.PI / 2).translate((r.x0 + r.x1) / 2, CEILING, (r.z0 + r.z1) / 2);
    worldUV(cg);
    const ceil = mesh(cg, M.ceiling(), { cast: false });
    group.add(ceil);
    occluders.push(ceil);

    // crown moulding around the room perimeter
    const crown = M.trim();
    const inset = (v, outer) => (v === outer ? EXT_T / 2 : 0.06) + 0.02;
    for (const [x, z, len, alongX] of [
      [(r.x0 + r.x1) / 2, r.z0 + inset(r.z0, 0), w, true], [(r.x0 + r.x1) / 2, r.z1 - inset(r.z1, 12), w, true],
      [r.x0 + inset(r.x0, 0), (r.z0 + r.z1) / 2, d, false], [r.x1 - inset(r.x1, 16), (r.z0 + r.z1) / 2, d, false],
    ]) {
      const g = alongX ? new THREE.BoxGeometry(len, 0.06, 0.04) : new THREE.BoxGeometry(0.04, 0.06, len);
      const m = mesh(g, crown, { cast: false });
      m.position.set(x, CEILING - 0.03, z);
      group.add(m);
    }
  }

  // ---------------------------------------------------------------- walls
  const roomEdgesX = [...new Set(rooms.flatMap((r) => [r.x0, r.x1]))];
  const roomEdgesZ = [...new Set(rooms.flatMap((r) => [r.z0, r.z1]))];

  for (const w of walls) {
    const horiz = w.a[1] === w.b[1];
    const c = horiz ? w.a[1] : w.a[0];
    let s0 = horiz ? w.a[0] : w.a[1];
    let s1 = horiz ? w.b[0] : w.b[1];
    if (w.ext && horiz) { s0 -= w.t / 2; s1 += w.t / 2; }
    const H = w.ext ? WALL_TOP_EXT : CEILING;
    const t = w.t;
    const ops = [...w.openings].sort((a, b) => a.at - b.at).map((o) => ({ ...o, s0: o.at - o.w / 2, s1: o.at + o.w / 2 }));

    const point = (s, off) => (horiz ? [s, c + off] : [c + off, s]);
    const sideMat = (s, sign) => {
      const [px, pz] = point(s, sign * (t / 2 + 0.1));
      const r = roomAt(px, pz);
      if (r) return M.wall(r.wall);
      return w.ext ? M.exterior() : M.trim();
    };
    const sideRoom = (s, sign) => roomAt(...point(s, sign * (t / 2 + 0.1)));

    const piece = (a, b, y0, y1) => {
      const L = b - a, h = y1 - y0, mid = (a + b) / 2;
      const geo = horiz ? new THREE.BoxGeometry(L, h, t) : new THREE.BoxGeometry(t, h, L);
      const [cx, cz] = point(mid, 0);
      geo.translate(cx, y0 + h / 2, cz);
      worldUV(geo);
      const end = M.trim();
      const pos = sideMat(mid, 1), neg = sideMat(mid, -1);
      const mats = horiz ? [end, end, end, end, pos, neg] : [pos, neg, end, end, end, end];
      const m = mesh(geo, mats);
      group.add(m);
      occluders.push(m);
      if (y0 === 0) {
        const [x0, z0] = point(a, -t / 2), [x1, z1] = point(b, t / 2);
        colliders.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) });
        // skirting boards on room-facing sides
        for (const sign of [1, -1]) {
          if (!sideRoom(mid, sign)) continue;
          const bg = horiz ? new THREE.BoxGeometry(L, 0.1, 0.016) : new THREE.BoxGeometry(0.016, 0.1, L);
          const sk = mesh(bg, M.trim(), { cast: false });
          const [bx, bz] = point(mid, sign * (t / 2 + 0.008));
          sk.position.set(bx, 0.05, bz);
          group.add(sk);
        }
      }
    };

    // Solid full-height spans, split where rooms change so each side gets the right finish
    const edges = horiz ? roomEdgesX : roomEdgesZ;
    const solid = (a, b) => {
      const cuts = [a, ...edges.filter((e) => e > a + 0.01 && e < b - 0.01).sort((x, y) => x - y), b];
      for (let i = 0; i < cuts.length - 1; i++) piece(cuts[i], cuts[i + 1], 0, H);
    };

    let cur = s0;
    for (const o of ops) {
      if (o.s0 > cur) solid(cur, o.s0);
      if (o.y0 > 0) piece(o.s0, o.s1, 0, o.y0);
      if (o.y1 < H) piece(o.s0, o.s1, o.y1, H);
      cur = o.s1;
      if (o.kind === 'window') buildWindow(o);
      else buildCasing(o);
      if (o.kind === 'door') buildDoor(o);
    }
    if (cur < s1) solid(cur, s1);

    function buildCasing(o) {
      for (const sign of [1, -1]) {
        if (!sideRoom(o.at, sign)) continue;
        const off = sign * (t / 2 + 0.008);
        const parts = [
          [o.s0 - 0.035, 0.07, o.y1 + 0.07, (o.y1 + 0.07) / 2],
          [o.s1 + 0.035, 0.07, o.y1 + 0.07, (o.y1 + 0.07) / 2],
          [o.at, o.w + 0.14, 0.07, o.y1 + 0.035],
        ];
        for (const [s, len, h, y] of parts) {
          const g = horiz ? new THREE.BoxGeometry(len, h, 0.016) : new THREE.BoxGeometry(0.016, h, len);
          const m = mesh(g, M.trim(), { cast: false });
          const [x, z] = point(s, off);
          m.position.set(x, y, z);
          group.add(m);
        }
      }
    }

    function buildWindow(o) {
      const h = o.y1 - o.y0, fw = 0.05, depth = 0.08;
      const frameMat = M.trim();
      const bars = [
        [o.at, o.w, fw, o.y0 + fw / 2], [o.at, o.w, fw, o.y1 - fw / 2],
        [o.s0 + fw / 2, fw, h, o.y0 + h / 2], [o.s1 - fw / 2, fw, h, o.y0 + h / 2],
      ];
      if (o.w > 1.3) bars.push([o.at, 0.045, h, o.y0 + h / 2]);
      if (h > 1.2) bars.push([o.at, o.w, 0.04, o.y0 + h * 0.68]);
      for (const [s, len, hh, y] of bars) {
        const g = horiz ? new THREE.BoxGeometry(len, hh, depth) : new THREE.BoxGeometry(depth, hh, len);
        const m = mesh(g, frameMat);
        const [x, z] = point(s, 0);
        m.position.set(x, y, z);
        group.add(m);
      }
      const gg = horiz ? new THREE.PlaneGeometry(o.w - 0.06, h - 0.06) : new THREE.PlaneGeometry(o.w - 0.06, h - 0.06).rotateY(Math.PI / 2);
      const glass = mesh(gg, o.y0 > 1.4 ? M.frostedGlass() : M.glass(), { cast: false, receive: false });
      const [gx, gz] = point(o.at, 0);
      glass.position.set(gx, o.y0 + h / 2, gz);
      glass.renderOrder = 2;
      group.add(glass);
      occluders.push(glass);
      // sills: inside (white, deeper) and outside (stone)
      for (const sign of [1, -1]) {
        const inside = !!sideRoom(o.at, sign);
        const dd = inside ? 0.12 : 0.1;
        const g = horiz ? new THREE.BoxGeometry(o.w + 0.12, 0.035, dd) : new THREE.BoxGeometry(dd, 0.035, o.w + 0.12);
        const m = mesh(g, inside ? M.trim() : M.matte(0x9b958a, 0.8));
        const [x, z] = point(o.at, sign * (t / 2 + dd / 2 - 0.04));
        m.position.set(x, o.y0 - 0.017, z);
        group.add(m);
      }
    }

    function buildDoor(o) {
      const hingeS = o.hinge === 'start' ? o.s0 : o.s1;
      const dirSign = o.hinge === 'start' ? 1 : -1;
      const [hx, hz] = point(hingeS, 0);
      const pivot = new THREE.Group();
      pivot.position.set(hx, 0, hz);
      const dx = horiz ? dirSign : 0, dz = horiz ? 0 : dirSign;
      const baseRot = Math.atan2(-dz, dx);
      pivot.rotation.y = baseRot;

      const leafW = o.w - 0.02;
      const front = o.id === 'front';
      const mat = front ? M.frontDoor() : M.doorWood();
      const leaf = mesh(boxUV(new THREE.BoxGeometry(leafW, 2.06, 0.045), leafW, 2.06, 0.045), mat);
      leaf.position.set(0.01 + leafW / 2, 1.035, 0);
      pivot.add(leaf);
      // raised panels on both faces
      for (const side of [1, -1]) {
        for (const [py, ph] of [[1.5, 0.75], [0.55, 0.8]]) {
          const p = mesh(new THREE.BoxGeometry(leafW - 0.22, ph, 0.012), mat);
          p.position.set(0.01 + leafW / 2, py, side * 0.026);
          pivot.add(p);
        }
        const lever = mesh(new THREE.BoxGeometry(0.13, 0.02, 0.02), front ? M.brass() : M.metal());
        lever.position.set(leafW - 0.12, 1.0, side * 0.06);
        pivot.add(lever);
        const rose = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.015, 16).rotateX(Math.PI / 2), front ? M.brass() : M.metal());
        rose.position.set(leafW - 0.07, 1.0, side * 0.03);
        pivot.add(rose);
      }
      group.add(pivot);
      occluders.push(leaf);

      const swingRoom = rooms.find((r) => r.id === o.swing);
      const rc = horiz ? (swingRoom.z0 + swingRoom.z1) / 2 : (swingRoom.x0 + swingRoom.x1) / 2;
      const nSign = Math.sign(rc - c);
      const swingN = horiz ? [0, nSign] : [nSign, 0];
      const test = (s) => {
        const a = baseRot + s * Math.PI / 2;
        return Math.cos(a) * swingN[0] + -Math.sin(a) * swingN[1];
      };
      const openSign = test(1) > 0 ? 1 : -1;

      const [ox0, oz0] = point(o.s0, -t / 2), [ox1, oz1] = point(o.s1, t / 2);
      const closedBox = { x0: Math.min(ox0, ox1), x1: Math.max(ox0, ox1), z0: Math.min(oz0, oz1), z1: Math.max(oz0, oz1) };
      const ex = hx + swingN[0] * o.w, ez = hz + swingN[1] * o.w;
      const lt = 0.03;
      const openBox = horiz
        ? { x0: hx - lt, x1: hx + lt, z0: Math.min(hz, ez), z1: Math.max(hz, ez) }
        : { x0: Math.min(hx, ex), x1: Math.max(hx, ex), z0: hz - lt, z1: hz + lt };
      const [cx, cz] = point(o.at, 0);
      doors.push({
        id: o.id,
        label: o.id === 'front' ? 'front door' : `${swingRoom.name.toLowerCase()} door`,
        pivot, leaf, baseRot, openRot: baseRot + openSign * THREE.MathUtils.degToRad(92),
        t: 0, target: 0, center: new THREE.Vector3(cx, 1, cz), closedBox, openBox,
      });
    }
  }

  // ---------------------------------------------------------------- roof & gables
  const half = 6 + EXT_T / 2; // ridge to outer wall face
  const rise = half * Math.tan(ROOF_PITCH);
  const ridgeY = WALL_TOP_EXT + rise;
  const slopeLen = (half + OVERHANG) / Math.cos(ROOF_PITCH);
  const roofLen = 16 + EXT_T + OVERHANG * 2;
  const thick = 0.16;
  for (const side of [1, -1]) {
    const geo = boxUV(new THREE.BoxGeometry(roofLen, thick, slopeLen), roofLen, thick, slopeLen);
    const m = mesh(geo, [M.trim(), M.trim(), M.roof(), M.trim(), M.trim(), M.trim()]);
    const hd = (half + OVERHANG) / 2;
    m.position.set(8, ridgeY - hd * Math.tan(ROOF_PITCH) + (thick / 2) / Math.cos(ROOF_PITCH), 6 + side * hd);
    m.rotation.x = side * ROOF_PITCH;
    group.add(m);
    occluders.push(m);
  }
  const ridge = mesh(new THREE.BoxGeometry(roofLen, 0.12, 0.22), M.matte(0x3a2a26, 0.8));
  ridge.position.set(8, ridgeY + thick / Math.cos(ROOF_PITCH) + 0.02, 6);
  group.add(ridge);

  const shape = new THREE.Shape([
    new THREE.Vector2(-EXT_T / 2, 0), new THREE.Vector2(12 + EXT_T / 2, 0), new THREE.Vector2(6, rise),
  ]);
  for (const gx of [EXT_T / 2, 16 + EXT_T / 2]) {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: EXT_T, bevelEnabled: false });
    const m = mesh(geo, M.exterior());
    m.rotation.y = -Math.PI / 2;
    m.position.set(gx, WALL_TOP_EXT, 0);
    group.add(m);
    occluders.push(m);
  }

  // brick plinth around the base of the outside walls (gap at the front door)
  const plinth = M.foundation();
  // Stands 3 cm proud of the outer face; its inner edge stays buried inside the wall.
  const out = EXT_T / 2 + 0.03, inn = EXT_T / 2 - 0.03, pH = 0.22;
  for (const [x0, x1, z0, z1] of [
    [-out, 16 + out, -out, inn],
    [-out, 7.95, 12 - inn, 12 + out], [9.05, 16 + out, 12 - inn, 12 + out],
    [-out, inn, 0, 12], [16 - inn, 16 + out, 0, 12],
  ]) {
    const g = boxUV(new THREE.BoxGeometry(x1 - x0, pH, z1 - z0), x1 - x0, pH, z1 - z0);
    const m = mesh(g, plinth);
    m.position.set((x0 + x1) / 2, pH / 2 - 0.02, (z0 + z1) / 2);
    group.add(m);
  }

  return { group, colliders, occluders, doors };
}

// Smoothly animates doors and returns the collision boxes they currently occupy.
export function updateDoors(doors, dt) {
  const boxes = [];
  for (const d of doors) {
    const k = 1 - Math.exp(-dt * 5);
    d.t += (d.target - d.t) * k;
    if (Math.abs(d.target - d.t) < 0.001) d.t = d.target;
    const e = d.t * d.t * (3 - 2 * d.t);
    d.pivot.rotation.y = d.baseRot + (d.openRot - d.baseRot) * e;
    boxes.push(d.t < 0.45 ? d.closedBox : d.openBox);
  }
  return boxes;
}
