// Home gym catalog (FURN-D): treadmills, exercise bikes, weight bench & rack,
// dumbbell racks, yoga mats, mirror walls, hydration stations and locker
// storage. See docs/ARCHITECTURE.md §8. Builders return a Group with its origin
// on the floor at the item's centre, front facing +Z (wall items: origin at the
// wall surface, the object extends towards +Z). Uses the geometry toolkit
// exported by music.js.
//
// Animation / activity conventions used by the activity system (SYSTEMS):
//   treadmill     : anchors.use (stand on the belt, faces the console at +Z)
//                   parts.belt (InstancedMesh slats), parts.screen (emissive mesh)
//                   userData.setSpeed(metresPerSecond) scrolls the belt (0 stops)
//                   userData.setOn(bool) lights the console
//   exerciseBike  : anchors.seat (saddle top, pose 'cycle'); parts.crank /
//                   parts.flywheel (Groups spinning about local X), parts.screen
//                   userData.setCadence(radPerSecond) spins them (0 stops); setOn(bool)
//   weightBench   : anchors.use (bench top under the pelvis, pose 'bench', feet
//                   towards +Z); anchors.seat (sit on the bench end)
//                   parts.barbell (Group resting on the J-hooks; hide it while the
//                   character holds its own barbell prop)
//   dumbbellRack  : anchors.use (stand in front, facing the rack, pose 'lift')
//                   parts.pair (Group with the pair the character picks up)
//   yogaMat       : anchors.use (standing on the mat centre, facing +Z); parts.mat
//   gymMirror     : anchors.use (standing 1.3 m in front, facing the mirror;
//                   params.useX shifts it along the wall)
//   waterStation  : anchors.use (standing in front, facing it); parts.tap
//   gymStorage    : anchors.seat (locker bench), anchors.use (standing in front)
import * as THREE from 'three';
import { MAT, rand } from '../../render/matlib.js';
import { Kit, G, sub, extY, extX, extZ, smoothShape, rectShape, sz, finish, buttons } from './music.js';

const PI = Math.PI;
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const dirtOf = (damaged) => (damaged ? 0.72 : 0);
const dm = (mat, dirty) => (dirty ? MAT.dirty(mat, dirty) : mat);

// Emissive display mesh (its own material, so on/off can be animated).
function screenMesh(w, h, color, on = 0) {
  const mat = MAT.emissive(color, on);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.004), mat);
  mesh.receiveShadow = false;
  return mesh;
}

// ================================================================== treadmill
const TREAD = [
  { // 0 classic: club treadmill, graphite enamel, ash side caps, amber LED console
    frame: (v) => MAT.paint(v === 'ivory' ? 0xe9e3d6 : 0x2b2c2f, { gloss: 0.55 }),
    trim: () => MAT.wood('ash', { finish: 'satin' }), rail: () => MAT.metal('chrome'), led: 0xffa040,
  },
  { // 1 modern: smart folding treadmill with a big touchscreen
    frame: (v) => MAT.paint(v === 'black' ? 0x17181b : v === 'sage' ? 0x8e9a88 : 0xeeeeea, { gloss: 0.4 }),
    trim: () => MAT.metal('aluminium'), rail: () => MAT.metal('aluminium'), led: 0x8fd0ff,
  },
  { // 2 premium: curved self-powered slat treadmill, walnut skirts, black steel
    frame: () => MAT.metal('blackSteel'), trim: () => MAT.wood('walnut', { finish: 'satin' }), rail: () => MAT.metal('brass'), led: 0xffd6a3,
  },
];

function treadmill(slot, idx, variant, damaged) {
  const S = sz(slot, 0.95, 2.1, 1.5);
  const C = TREAD[idx];
  const g = new THREE.Group();
  const dirty = dirtOf(damaged);
  const K = new Kit(dirty);
  const frame = C.frame(variant), trim = C.trim(), rail = C.rail();
  const grip = MAT.rubber(0x232323);
  const W = Math.min(S.w, 0.95), L = Math.min(S.d, 2.1) - 0.04;
  const zF = L / 2, zB = -L / 2;
  const curved = idx === 2;
  const beltW = W - 0.26;
  const deckY = curved ? 0.2 : 0.2;
  const z0b = zB + (curved ? 0.12 : 0.1), z1b = zF - (curved ? 0.2 : 0.46);
  const Lb = z1b - z0b, zm = (z0b + z1b) / 2, half = Lb / 2;
  const rise = curved ? 0.15 : 0;
  const prof = (z) => deckY + rise * ((z - zm) / half) ** 2;
  const slope = (z) => (2 * rise * (z - zm)) / (half * half);
  const hx = beltW / 2 + 0.065;

  // feet
  for (const sx of [-1, 1]) for (const z of [zB + 0.08, zF - 0.12]) K.add(MAT.rubber(), G.cyl(0.03, 0.035, 0.03, 14), sx * (W / 2 - 0.06), 0.015, z);

  if (!curved) {
    // side decks with grip strips, rear end cap, motor hood
    const sideL = z1b - zB + 0.02, sideZ = (zB + z1b) / 2;
    for (const sx of [-1, 1]) {
      K.add(frame, G.box(0.13, 0.13, sideL, 0.025), sx * hx, deckY - 0.06, sideZ);
      K.add(grip, G.box(0.1, 0.006, sideL - 0.08), sx * hx, deckY + 0.008, sideZ);
      K.add(trim, G.box(0.02, 0.09, sideL - 0.05, 0.008), sx * (hx + 0.068), deckY - 0.06, sideZ);
    }
    K.add(frame, G.box(W - 0.02, 0.08, 0.07, 0.02), 0, 0.08, zB + 0.035);
    K.add(MAT.rubber(0x111111), G.box(beltW + 0.02, 0.1, Lb + 0.06, 0.02), 0, deckY - 0.05, zm);
    for (const z of [z0b, z1b]) K.add(MAT.metal('brushedSteel'), G.cyl(0.04, 0.04, beltW + 0.01, 20), 0, deckY - 0.042, z, 0, 0, PI / 2);
    const hoodH = idx === 0 ? 0.26 : 0.22;
    K.add(frame, G.box(W, hoodH, zF - z1b + 0.02, 0.07), 0, hoodH / 2 + 0.04, (zF + z1b) / 2);
    K.add(trim, G.box(W - 0.1, 0.012, 0.012), 0, hoodH + 0.035, z1b + 0.03);
    if (idx === 0) K.add(MAT.metal('chrome'), G.box(0.24, 0.035, 0.004, 0.006), 0, hoodH * 0.55, zF + 0.002);
  } else {
    // curved walnut skirts following the running surface
    for (const sx of [-1, 1]) {
      const pts = [];
      const n = 24;
      pts.push(new THREE.Vector2(zB + 0.02, 0.05));
      pts.push(new THREE.Vector2(zF - 0.02, 0.05));
      for (let i = 0; i <= n; i++) {
        const z = z1b + 0.12 - (i / n) * (Lb + 0.24);
        const zc = Math.min(z1b, Math.max(z0b, z));
        pts.push(new THREE.Vector2(z, prof(zc) + 0.07));
      }
      const shape = new THREE.Shape(pts);
      K.add(trim, extX(shape, sx * hx - 0.03, sx * hx + 0.03, 0.008, 24));
      K.add(frame, G.box(0.05, 0.05, L - 0.1, 0.012), sx * hx, 0.05, 0);
      K.add(MAT.metal('brass'), G.box(0.004, 0.02, L - 0.3), sx * (hx + 0.031), 0.12, 0);
    }
    for (const z of [z0b - 0.02, z1b + 0.02]) K.add(frame, G.cyl(0.07, 0.07, beltW + 0.02, 24), 0, prof(Math.min(z1b, Math.max(z0b, z))) - 0.075, z, 0, 0, PI / 2);
    // dark underlay under the slats
    const under = [];
    for (let i = 0; i <= 20; i++) { const z = z0b + (i / 20) * Lb; under.push(new THREE.Vector2(z, prof(z) - 0.012)); }
    for (let i = 20; i >= 0; i--) { const z = z0b + (i / 20) * Lb; under.push(new THREE.Vector2(z, prof(z) - 0.05)); }
    K.add(MAT.rubber(0x0c0c0c), extX(new THREE.Shape(under), -beltW / 2, beltW / 2, 0, 20));
    K.add(frame, G.box(beltW, 0.06, 0.2, 0.02), 0, 0.08, zm);
  }

  // belt slats / cleats (instanced, scrolled by animate)
  const N = curved ? 44 : 30;
  const pitch = Lb / N;
  const slatGeo = curved ? G.box(beltW, 0.022, pitch * 0.84, 0.006) : G.box(beltW - 0.004, 0.004, 0.014);
  const slatMat = dm(curved ? MAT.rubber(0x1b1b1b) : MAT.rubber(0x2e2e2e), dirty);
  const belt = new THREE.InstancedMesh(slatGeo, slatMat, N);
  belt.receiveShadow = true;
  belt.castShadow = false;
  let off = 0;
  const place = () => {
    for (let i = 0; i < N; i++) {
      const s = (((i - off) % N) + N) % N;
      const z = z0b + (s + 0.5) * pitch;
      _p.set(0, prof(z) + (curved ? -0.011 : 0.002), z);
      _q.setFromEuler(_e.set(-Math.atan(slope(z)), 0, 0));
      belt.setMatrixAt(i, _m4.compose(_p, _q, _s));
    }
    belt.instanceMatrix.needsUpdate = true;
  };
  place();
  g.add(belt);

  // uprights, handrails, console
  const conZ = zF - (curved ? 0.16 : 0.12), conY = Math.min(S.h - (idx === 1 ? 0.3 : 0.12), idx === 1 ? 1.2 : 1.3);
  for (const sx of [-1, 1]) {
    const bx = sx * (W / 2 - 0.05);
    if (idx === 1) K.add(frame, G.box(0.06, conY - 0.1, 0.09, 0.025), bx, (conY - 0.1) / 2 + 0.1, conZ - 0.04);
    else K.add(idx === 2 ? frame : rail, G.rod([bx, 0.12, zF - 0.32], [bx * 0.94, conY - 0.04, conZ], idx === 0 ? 0.03 : 0.028, 16));
    const hy = conY - 0.22;
    K.add(rail, G.bent([[bx * 0.95, conY - 0.06, conZ - 0.02], [bx, hy, conZ - 0.22], [bx, hy - 0.03, conZ - 0.62]], 0.017, 0.07));
    K.add(grip, G.cyl(0.022, 0.022, 0.26, 16), bx, hy - 0.015, conZ - 0.44, PI / 2 - 0.08);
  }
  const tilt = idx === 1 ? -0.3 : -0.48;
  const con = sub(dirty, (k, grp) => {
    if (idx === 0) {
      k.add(frame, G.box(W - 0.14, 0.09, 0.3, 0.035), 0, 0, 0);
      k.add(trim, G.box(W - 0.2, 0.012, 0.26, 0.004), 0, 0.048, 0);
      k.add(MAT.plastic(0x101010, { gloss: 0.6 }), G.box(0.36, 0.006, 0.12, 0.003), 0, 0.056, 0.02);
      for (let i = 0; i < 6; i++) k.add(MAT.plastic(0x3a3a3a, { gloss: 0.3 }), G.box(0.04, 0.008, 0.026, 0.004), -0.15 + i * 0.06, 0.056, -0.09);
    } else if (idx === 1) {
      k.add(frame, G.box(W - 0.1, 0.07, 0.24, 0.03), 0, 0, 0);
      k.add(MAT.plastic(0x0c0c0e, { gloss: 0.8 }), G.box(0.56, 0.34, 0.03, 0.012), 0, 0.12, 0.08, 0.32);
      k.add(trim, G.box(0.08, 0.16, 0.04, 0.01), 0, 0.06, 0.1);
    } else {
      k.add(frame, G.box(0.46, 0.06, 0.2, 0.025), 0, 0, 0);
      k.add(trim, G.box(0.42, 0.012, 0.16, 0.004), 0, 0.034, 0);
      k.add(rail, G.box(0.46, 0.008, 0.008), 0, 0.03, 0.1);
    }
  }, 0, conY, conZ);
  con.rotation.x = tilt;
  let screen = null;
  if (!damaged) {
    screen = idx === 1 ? screenMesh(0.52, 0.3, C.led, 0.15) : screenMesh(idx === 0 ? 0.34 : 0.22, 0.1, C.led, 0.25);
    if (idx === 1) { screen.position.set(0, 0.12 + Math.sin(0.32) * 0.017, 0.08 - Math.cos(0.32) * 0.017); screen.rotation.x = 0.32; } else { screen.position.set(0, idx === 0 ? 0.06 : 0.042, 0.02); screen.rotation.x = -PI / 2; }
    con.add(screen);
  }
  g.add(con);

  if (damaged) {
    K.add(MAT.grime(), G.box(beltW, 0.002, Lb * 0.8), 0, deckY + 0.008, zm);
    con.rotation.x = tilt + 0.5;
    con.position.y -= 0.12;
  }
  K.build(g);

  let speed = 0, on = false;
  return finish(g, {
    footprint: [W, L],
    anchors: { use: { x: 0, y: curved ? prof(zm) : deckY + 0.004, z: zm - 0.05, yaw: 0 } },
    parts: { belt, screen, console: con },
    setSpeed(v) { speed = damaged ? 0 : Math.max(0, v || 0); },
    setOn(v) { on = !!v && !damaged; if (screen) screen.material.emissiveIntensity = on ? 2.4 : 0.2; },
    animate(dt) {
      if (speed <= 0) return;
      off = (off + (dt * speed) / pitch) % N;
      place();
    },
  });
}

// ================================================================== exercise bike
// Rider geometry shared by every option (matches the 'cycle' pose): saddle top
// 0.95 m, crank centre 0.33 m high 0.2 m ahead of the saddle, bars ahead.
const ZS = -0.28, CR = { y: 0.33, z: -0.08 }, CRANK_R = 0.165;

function saddle(K, mat, y, z, wide = 1) {
  const s = smoothShape([[0.022, -0.15], [0.04, -0.05], [0.1 * wide, 0.05], [0.12 * wide, 0.1], [0, 0.125], [-0.12 * wide, 0.1], [-0.1 * wide, 0.05], [-0.04, -0.05], [-0.022, -0.15]], 64);
  K.add(mat, extY(s, y - 0.055, y, 0.018, 48), 0, 0, z);
}

function crankGroup(dirty, metal, ring) {
  return sub(dirty, (k) => {
    k.add(ring, G.cyl(0.11, 0.11, 0.008, 40), 0.075, 0, 0, 0, 0, PI / 2);
    k.add(metal, G.cyl(0.03, 0.03, 0.2, 16), 0, 0, 0, 0, 0, PI / 2);
    for (const s of [-1, 1]) {
      const x = s * 0.095;
      k.add(metal, G.box(0.016, CRANK_R + 0.03, 0.03, 0.008), x, (s * CRANK_R) / 2, 0);
      k.add(MAT.rubber(0x161616), G.box(0.1, 0.026, 0.07, 0.008), x + s * 0.06, s * CRANK_R, 0);
      k.add(metal, G.cyl(0.008, 0.008, 0.06, 10), x + s * 0.03, s * CRANK_R, 0, 0, 0, PI / 2);
    }
  }, 0, CR.y, CR.z);
}

function exerciseBike(slot, idx, variant, damaged) {
  const S = sz(slot, 0.65, 1.4, 1.45);
  const g = new THREE.Group();
  const dirty = dirtOf(damaged);
  const K = new Kit(dirty);
  const halfD = Math.min(S.d, 1.4) / 2 - 0.05;
  const zRear = -halfD + 0.1, zFront = halfD - 0.12;
  const sy = Math.min(0.95, S.h - 0.3);
  const head = [0, Math.min(1.0, S.h - 0.4), 0.2];
  const barY = Math.min(1.12, S.h - 0.28);
  let flyC = [0, 0.42, 0.42], flyR = 0.22;
  let flywheel, screen = null;
  if (idx === 0) { // heritage ergometer: cream enamel, chrome, spoked flywheel, brass gauge
    const enamel = MAT.paint(variant === 'green' ? 0x2f4a3a : variant === 'red' ? 0x7a1f1a : 0xe9e1cc, { gloss: 0.7 });
    const chrome = MAT.metal('chrome'), brass = MAT.metal('brass'), leather = MAT.leather(0x5a3320);
    for (const z of [zRear, zFront]) {
      K.add(enamel, G.box(S.w - 0.04, 0.05, 0.07, 0.02), 0, 0.035, z);
      for (const sx of [-1, 1]) K.add(MAT.rubber(), G.cyl(0.03, 0.03, 0.02, 12), sx * (S.w / 2 - 0.06), 0.01, z);
    }
    K.add(enamel, G.rod([0, 0.06, zRear], [0, CR.y, CR.z], 0.03, 16));
    K.add(enamel, G.rod([0, CR.y, CR.z], head, 0.03, 16));
    for (const sx of [-1, 1]) K.add(enamel, G.rod([sx * 0.06, 0.06, zFront], [sx * 0.02, head[1], head[2]], 0.02, 14));
    K.add(enamel, G.rod([0, CR.y, CR.z], [0, sy - 0.12, ZS + 0.04], 0.032, 16));
    K.add(chrome, G.rod([0, sy - 0.14, ZS + 0.035], [0, sy - 0.05, ZS], 0.016, 12));
    K.add(chrome, G.cyl(0.045, 0.045, 0.02, 20), 0, sy - 0.12, ZS + 0.04);
    saddle(K, leather, sy, ZS, 1.1);
    for (const sx of [-1, 1]) K.add(chrome, G.tube([[sx * 0.05, sy - 0.06, ZS - 0.08], [sx * 0.07, sy - 0.11, ZS - 0.1], [sx * 0.05, sy - 0.14, ZS - 0.06]], 0.006, 16, 6));
    // swept-back roadster bars with leather grips
    K.add(chrome, G.rod(head, [0, barY - 0.02, head[2] + 0.06], 0.018, 12));
    K.add(chrome, G.bent([[-0.27, barY + 0.02, head[2] - 0.1], [-0.22, barY, head[2] + 0.04], [0, barY - 0.01, head[2] + 0.07], [0.22, barY, head[2] + 0.04], [0.27, barY + 0.02, head[2] - 0.1]], 0.013, 0.07));
    for (const sx of [-1, 1]) K.add(leather, G.cyl(0.02, 0.02, 0.11, 14), sx * 0.265, barY + 0.015, head[2] - 0.07, PI / 2 - 0.15);
    // brass speed gauge facing the rider
    K.add(brass, G.cyl(0.07, 0.07, 0.03, 32), 0, barY + 0.06, head[2] - 0.02, -PI / 2 + 0.5);
    K.add(MAT.porcelain(0xf6f2e6), G.cyl(0.06, 0.06, 0.004, 32), 0, barY + 0.06 + Math.sin(0.5) * 0.016, head[2] - 0.02 - Math.cos(0.5) * 0.016, -PI / 2 + 0.5);
    // chain guard
    const cg = rectShape(0.16, Math.hypot(flyC[2] - CR.z, flyC[1] - CR.y) + 0.12, 0.07);
    const guard = extZ(cg, -0.003, 0.003, 0);
    guard.rotateY(PI / 2);
    guard.rotateX(Math.atan2(flyC[2] - CR.z, flyC[1] - CR.y));
    K.add(enamel, guard, 0.084, (CR.y + flyC[1]) / 2, (CR.z + flyC[2]) / 2);
    flywheel = sub(dirty, (k) => {
      k.add(chrome, G.tor(flyR, 0.018, 10, 56), 0, 0, 0, 0, PI / 2, 0);
      k.add(enamel, G.cyl(0.04, 0.04, 0.07, 20), 0, 0, 0, 0, 0, PI / 2);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * PI * 2;
        k.add(chrome, G.rod([(i % 2 ? 0.02 : -0.02), 0, 0], [0, Math.sin(a) * flyR, Math.cos(a) * flyR], 0.0025, 6));
      }
    }, ...flyC);
  } else if (idx === 1) { // studio spin bike: black steel, red accents, solid flywheel
    const steel = MAT.paint(0x17181b, { gloss: 0.5 });
    const accent = MAT.paint(variant === 'blue' ? 0x2a6f9a : variant === 'lime' ? 0x9cc23a : 0xc8312a, { gloss: 0.6 });
    const alu = MAT.metal('aluminium'), chrome = MAT.metal('chrome');
    flyC = [0, 0.38, 0.36]; flyR = 0.24;
    for (const z of [zRear, zFront]) {
      K.add(steel, G.box(S.w - 0.02, 0.06, 0.08, 0.025), 0, 0.04, z);
      for (const sx of [-1, 1]) K.add(MAT.rubber(), G.box(0.08, 0.02, 0.09, 0.01), sx * (S.w / 2 - 0.06), 0.01, z);
    }
    K.add(steel, G.box(0.08, 0.08, zFront - zRear, 0.02), 0, 0.1, (zFront + zRear) / 2);
    K.add(steel, G.rod([0, 0.12, zRear + 0.12], [0, sy - 0.16, ZS + 0.05], 0.045, 4));
    K.add(steel, G.rod([0, 0.12, zFront - 0.25], head, 0.045, 4));
    K.add(accent, G.box(0.095, 0.015, 0.3), 0, 0.142, (zFront + zRear) / 2 + 0.1);
    K.add(alu, G.box(0.05, 0.16, 0.05, 0.01), 0, sy - 0.1, ZS + 0.02);
    K.add(alu, G.box(0.04, 0.03, 0.16, 0.008), 0, sy - 0.035, ZS);
    saddle(K, MAT.leather(0x141414), sy, ZS, 0.85);
    K.add(alu, G.box(0.05, barY - head[1] + 0.02, 0.05, 0.01), 0, (barY + head[1]) / 2, head[2] + 0.04);
    K.add(chrome, G.bent([[-0.2, barY, head[2] - 0.02], [-0.2, barY, head[2] + 0.2], [-0.08, barY + 0.04, head[2] + 0.28], [0.08, barY + 0.04, head[2] + 0.28], [0.2, barY, head[2] + 0.2], [0.2, barY, head[2] - 0.02]], 0.014, 0.06));
    K.add(MAT.rubber(0x202020), G.bent([[-0.2, barY, head[2] - 0.02], [-0.2, barY, head[2] + 0.18]], 0.018, 0.02));
    K.add(MAT.rubber(0x202020), G.bent([[0.2, barY, head[2] - 0.02], [0.2, barY, head[2] + 0.18]], 0.018, 0.02));
    K.add(steel, G.box(0.14, 0.09, 0.03, 0.01), 0, barY + 0.08, head[2] + 0.06, 0.5);
    // flywheel cover on the non-drive side
    K.add(accent, G.cyl(flyR + 0.02, flyR + 0.02, 0.012, 48), -0.055, flyC[1], flyC[2], 0, 0, PI / 2);
    K.add(MAT.paint(0xc8312a, { gloss: 0.8 }), G.cyl(0.012, 0.012, 0.04, 12), 0, head[1] - 0.05, head[2] + 0.02, -0.6);
    flywheel = sub(dirty, (k) => {
      k.add(chrome, G.cyl(flyR, flyR, 0.09, 56), 0, 0, 0, 0, 0, PI / 2);
      k.add(steel, G.cyl(flyR * 0.6, flyR * 0.6, 0.095, 40), 0, 0, 0, 0, 0, PI / 2);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; k.add(chrome, G.cyl(0.012, 0.012, 0.1, 10), 0, Math.sin(a) * flyR * 0.4, Math.cos(a) * flyR * 0.4, 0, 0, PI / 2); }
    }, ...flyC);
    if (!damaged) { screen = screenMesh(0.11, 0.06, 0xff5a3a, 0.2); screen.position.set(0, barY + 0.08 + Math.sin(0.5) * 0.017, head[2] + 0.06 - Math.cos(0.5) * 0.017); screen.rotation.x = 0.5; g.add(screen); }
  } else { // connected carbon bike: sculpted white swoop frame, shrouded flywheel, swivel screen
    const shell = MAT.paint(variant === 'black' ? 0x16171a : 0xf1efea, { gloss: 0.85 });
    const carbon = MAT.paint(0x1c1c1e, { gloss: 0.9 }), alu = MAT.metal('aluminium');
    const accent = variant === 'black' ? MAT.metal('gold') : MAT.metal('brushedSteel');
    flyC = [0, 0.4, 0.38]; flyR = 0.25;
    K.add(carbon, G.box(S.w - 0.04, 0.05, 0.11, 0.025), 0, 0.03, zRear);
    K.add(carbon, G.box(S.w - 0.04, 0.05, 0.11, 0.025), 0, 0.03, zFront);
    K.add(shell, G.bent([[0, 0.07, zRear], [0, 0.14, zRear + 0.12], [0, CR.y, CR.z - 0.04], [0, sy - 0.2, ZS + 0.06]], 0.05, 0.12, 18));
    K.add(shell, G.bent([[0, 0.07, zFront], [0, 0.18, zFront - 0.06], [0, 0.4, CR.z + 0.18], [0, 0.75, head[2] - 0.02], [0, head[1], head[2]]], 0.048, 0.14, 18));
    K.add(shell, G.rod([0, CR.y, CR.z], [0, 0.4, CR.z + 0.18], 0.05, 18));
    K.add(alu, G.cyl(0.022, 0.022, 0.2, 14), 0, sy - 0.12, ZS + 0.02, 0.25);
    saddle(K, MAT.leather(variant === 'black' ? 0x8a4a22 : 0x1b1b1b), sy, ZS, 0.9);
    // shroud over the flywheel
    K.add(shell, G.lathe([[0, -0.07], [flyR * 0.6, -0.06], [flyR + 0.03, -0.03], [flyR + 0.045, 0], [flyR + 0.03, 0.03], [flyR * 0.6, 0.06], [0, 0.07]], 56), 0, flyC[1], flyC[2], 0, 0, PI / 2);
    for (const sx of [-1, 1]) K.add(accent, G.tor(flyR * 0.62, 0.006, 8, 48), sx * 0.064, flyC[1], flyC[2], 0, PI / 2, 0);
    // stem, bars and the swivel screen
    K.add(alu, G.rod(head, [0, barY, head[2] + 0.05], 0.022, 14));
    K.add(carbon, G.bent([[-0.22, barY + 0.04, head[2] + 0.12], [-0.2, barY, head[2] + 0.02], [0.2, barY, head[2] + 0.02], [0.22, barY + 0.04, head[2] + 0.12]], 0.015, 0.06));
    K.add(alu, G.rod([0, barY, head[2] + 0.06], [0, Math.min(S.h - 0.22, barY + 0.2), head[2] + 0.12], 0.016, 12));
    const sY = Math.min(S.h - 0.2, barY + 0.2);
    K.add(carbon, G.box(0.56, 0.34, 0.025, 0.012), 0, sY, head[2] + 0.12, 0.18);
    if (!damaged) { screen = screenMesh(0.53, 0.31, 0x9fc6ff, 0.25); screen.position.set(0, sY + Math.sin(0.18) * 0.0145, head[2] + 0.12 - Math.cos(0.18) * 0.0145); screen.rotation.x = 0.18; g.add(screen); }
    // visible spinning hubs either side of the shroud
    flywheel = sub(dirty, (k) => {
      for (const sx of [-1, 1]) {
        k.add(MAT.metal('gunmetal'), G.cyl(0.12, 0.12, 0.006, 40), sx * 0.073, 0, 0, 0, 0, PI / 2);
        for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; k.add(accent, G.box(0.006, 0.018, 0.1), sx * 0.077, Math.sin(a) * 0.06, Math.cos(a) * 0.06, a, 0, 0); }
      }
    }, ...flyC);
  }
  const crank = crankGroup(dirty, MAT.metal(idx === 1 ? 'aluminium' : 'chrome'), idx === 2 ? MAT.metal('gunmetal') : MAT.metal('brushedSteel'));
  g.add(crank, flywheel);
  if (damaged) {
    K.add(MAT.grime(), G.box(0.22, 0.002, 0.26), 0, sy + 0.002, ZS);
    crank.rotation.x = 0.9;
  }
  K.build(g);
  if (damaged) g.rotation.z = 0.04;
  let cad = 0, on = false;
  return finish(g, {
    footprint: [Math.min(S.w, 0.65), Math.min(S.d, 1.4) - 0.04],
    anchors: { seat: { x: 0, y: sy, z: ZS, yaw: 0 } },
    parts: { crank, flywheel, screen },
    setCadence(v) { cad = damaged ? 0 : Math.max(0, v || 0); },
    setOn(v) { on = !!v && !damaged; if (screen) screen.material.emissiveIntensity = on ? 2.2 : 0.2; },
    animate(dt) {
      if (cad <= 0) return;
      crank.rotation.x -= cad * dt;
      flywheel.rotation.x -= cad * dt * 3.2;
    },
  });
}

// ================================================================== weight bench + rack
function barbell(dirty, style, BL) {
  return sub(dirty, (k) => {
    const chrome = MAT.metal('chrome'), steel = MAT.metal('brushedSteel');
    k.add(steel, G.cyl(0.014, 0.014, BL - 0.6, 16), 0, 0, 0, 0, 0, PI / 2);
    for (const s of [-1, 1]) {
      k.add(chrome, G.cyl(0.026, 0.026, 0.36, 20), s * (BL / 2 - 0.18), 0, 0, 0, 0, PI / 2);
      k.add(chrome, G.cyl(0.036, 0.036, 0.03, 24), s * (BL / 2 - 0.37), 0, 0, 0, 0, PI / 2);
      if (style === 0) { // cast-iron plates with raised rims
        const iron = MAT.paint(0x1d1d1f, { gloss: 0.25 });
        k.add(iron, G.cyl(0.225, 0.225, 0.035, 48), s * (BL / 2 - 0.33), 0, 0, 0, 0, PI / 2);
        k.add(iron, G.tor(0.21, 0.012, 8, 48), s * (BL / 2 - 0.33 + 0.018 * s), 0, 0, 0, PI / 2, 0);
        k.add(iron, G.cyl(0.16, 0.16, 0.03, 40), s * (BL / 2 - 0.295), 0, 0, 0, 0, PI / 2);
      } else if (style === 1) { // colour bumper plates
        k.add(MAT.rubber(0x1f3f8a), G.cyl(0.225, 0.225, 0.055, 48), s * (BL / 2 - 0.325), 0, 0, 0, 0, PI / 2);
        k.add(MAT.rubber(0xc8a42a), G.cyl(0.225, 0.225, 0.04, 48), s * (BL / 2 - 0.278), 0, 0, 0, 0, PI / 2);
        k.add(steel, G.cyl(0.05, 0.05, 0.1, 24), s * (BL / 2 - 0.3), 0, 0, 0, 0, PI / 2);
      } else { // polished steel plates with brass faces
        k.add(MAT.metal('gunmetal'), G.cyl(0.225, 0.225, 0.04, 56), s * (BL / 2 - 0.33), 0, 0, 0, 0, PI / 2);
        k.add(MAT.metal('brass'), G.tor(0.2, 0.008, 8, 56), s * (BL / 2 - 0.33 + 0.021 * s), 0, 0, 0, PI / 2, 0);
        k.add(MAT.metal('gunmetal'), G.cyl(0.17, 0.17, 0.03, 48), s * (BL / 2 - 0.295), 0, 0, 0, 0, PI / 2);
        k.add(MAT.metal('brass'), G.cyl(0.04, 0.04, 0.032, 24), s * (BL / 2 - 0.295), 0, 0, 0, 0, PI / 2);
      }
    }
  });
}

function weightBench(slot, idx, variant, damaged) {
  const S = sz(slot, 1.9, 2.1, 1.6);
  const g = new THREE.Group();
  const dirty = dirtOf(damaged);
  const K = new Kit(dirty);
  const padTop = 0.45;
  const halfD = Math.min(S.d, 2.1) / 2;
  const pz0 = -0.74, pz1 = Math.min(0.56, halfD - 0.25);
  const upX = 0.5, upZ = -0.4;
  const hookY = Math.min(1.08, S.h - 0.35), barZ = upZ + 0.12;
  const BL = Math.min(S.w, 1.9) - 0.04;
  const steel = idx === 2 ? MAT.wood('walnut', { finish: 'satin' }) : MAT.paint(idx === 1 ? 0x18191c : 0x232427, { gloss: 0.45 });
  const metal = idx === 2 ? MAT.metal('brass') : idx === 1 ? MAT.metal('blackSteel') : MAT.metal('chrome');
  const pad = idx === 0 ? MAT.leather(variant === 'black' ? 0x161412 : variant === 'cognac' ? 0x8a4a22 : 0x5a1d16)
    : idx === 1 ? MAT.leather(variant === 'grey' ? 0x4a4d52 : variant === 'red' ? 0x7a1f1a : 0x151515)
      : MAT.leather(variant === 'tan' ? 0xb48a5a : variant === 'olive' ? 0x5d6044 : 0xe9e1cf);
  // bench frame: spine, feet, posts
  K.add(steel, G.box(0.08, 0.07, pz1 - pz0 - 0.1, 0.015), 0, 0.33, (pz0 + pz1) / 2);
  for (const [z, w] of [[pz1 - 0.12, 0.5], [pz0 + 0.12, 0.44]]) {
    K.add(steel, G.box(w, 0.06, 0.08, 0.02), 0, 0.03, z);
    K.add(steel, G.box(0.07, 0.3, 0.07, 0.015), 0, 0.18, z);
    for (const sx of [-1, 1]) K.add(MAT.rubber(), G.box(0.07, 0.02, 0.09, 0.008), sx * (w / 2 - 0.04), 0.008, z);
  }
  // pad(s)
  const padH = 0.075;
  if (idx === 1) { // adjustable: seat + backrest with ladder
    K.add(pad, G.box(0.3, padH, pz1 - 0.12, 0.03), 0, padTop - padH / 2, (pz1 + 0.12) / 2);
    K.add(pad, G.box(0.3, padH, 0.12 - pz0 - 0.03, 0.03), 0, padTop - padH / 2, (pz0 + 0.09) / 2);
    K.add(steel, G.box(0.26, 0.02, pz1 - pz0 - 0.1), 0, padTop - padH - 0.01, (pz0 + pz1) / 2);
    for (let i = 0; i < 5; i++) K.add(metal, G.cyl(0.008, 0.008, 0.1, 8), 0, 0.37, pz0 + 0.25 + i * 0.07, 0, 0, PI / 2);
    K.add(MAT.paint(0xc8312a, { gloss: 0.6 }), G.cyl(0.02, 0.02, 0.03, 14), 0.06, 0.3, pz1 - 0.3, 0, 0, PI / 2);
  } else {
    K.add(pad, G.box(0.3, padH, pz1 - pz0, 0.032), 0, padTop - padH / 2, (pz0 + pz1) / 2);
    K.add(steel, G.box(0.27, 0.02, pz1 - pz0 - 0.06), 0, padTop - padH - 0.01, (pz0 + pz1) / 2);
    if (idx === 0) buttons(K, MAT.leather(0x2a120e), 3, 9, 0.2, pz1 - pz0 - 0.16, 0, padTop + 0.002, (pz0 + pz1) / 2, 'y', 0.008);
    else { // contrast piping around the pad
      for (const sx of [-1, 1]) K.add(MAT.leather(0x6b4a32), G.cyl(0.005, 0.005, pz1 - pz0 - 0.05, 8), sx * 0.148, padTop - 0.006, (pz0 + pz1) / 2, PI / 2);
    }
  }
  // squat stand uprights with J-hooks
  const postH = Math.min(S.h - 0.02, 1.45);
  for (const sx of [-1, 1]) {
    const x = sx * upX;
    K.add(steel, G.box(0.065, postH, 0.065, idx === 2 ? 0.012 : 0.006), x, postH / 2, upZ);
    K.add(steel, G.box(0.09, 0.05, 0.62, 0.012), x, 0.025, upZ);
    K.add(MAT.rubber(), G.box(0.09, 0.012, 0.08, 0.004), x, 0.006, upZ - 0.27);
    K.add(MAT.rubber(), G.box(0.09, 0.012, 0.08, 0.004), x, 0.006, upZ + 0.27);
    K.add(steel, G.rod([x, 0.05, upZ - 0.22], [x, 0.4, upZ - 0.02], 0.016, 10));
    K.add(metal, G.box(0.06, 0.04, 0.16, 0.01), x, hookY - 0.04, upZ + 0.09);
    K.add(metal, G.box(0.06, 0.07, 0.02, 0.006), x, hookY - 0.01, barZ + 0.05);
    if (idx === 1) for (let i = 0; i < 12; i++) K.add(MAT.metal('aluminium'), G.cyl(0.008, 0.008, 0.002, 10), x, 0.45 + i * 0.075, upZ + 0.0335, PI / 2);
    if (idx === 2) K.add(metal, G.cyl(0.04, 0.04, 0.012, 20), x, postH + 0.006, upZ);
    // plate storage horn
    if (idx !== 0) K.add(metal, G.cyl(0.025, 0.025, 0.22, 16), x, 0.3, upZ - 0.12, PI / 2);
  }
  if (idx === 0) K.add(steel, G.box(upX * 2, 0.05, 0.05, 0.01), 0, 0.4, upZ - 0.27);
  if (idx !== 0) { // stored plate on each horn
    for (const sx of [-1, 1]) K.add(idx === 1 ? MAT.rubber(0x2f7a3a) : MAT.metal('gunmetal'), G.cyl(0.17, 0.17, 0.04, 40), sx * upX, 0.3, upZ - 0.2, PI / 2);
  }
  const bar = barbell(dirty, idx, BL);
  bar.position.set(0, hookY, barZ);
  if (damaged) {
    bar.position.set(0.05, 0.225, pz1 + 0.3);
    bar.rotation.y = 0.12;
    K.add(MAT.grime(), G.box(0.28, 0.002, 0.8), 0, padTop + 0.003, -0.1);
    K.add(MAT.fabric(0xd8cdb4, { weave: 'cotton' }), G.box(0.05, 0.004, 0.18), 0.04, padTop + 0.004, 0.2, 0, 0.6, 0);
  }
  g.add(bar);
  K.build(g);
  return finish(g, {
    footprint: [Math.min(S.w, 1.9) - 0.1, Math.min(S.d, 2.1) - 0.1],
    anchors: {
      use: { x: 0, y: padTop, z: 0.24, yaw: 0 },
      seat: { x: 0, y: padTop, z: pz1 - 0.15, yaw: PI / 2 },
    },
    parts: { barbell: bar },
  });
}

// ================================================================== dumbbell rack
function dumbbell(K, style, r, x, y, z, mats) {
  const hl = 0.05 + r * 0.45, hand = 0.13;
  const zc = hand / 2 + hl / 2;
  if (style === 0) { // chrome round
    for (const s of [-1, 1]) {
      K.add(mats.head, G.lathe([[0, -hl / 2], [r * 0.85, -hl / 2], [r, -hl / 2 + 0.008], [r, hl / 2 - 0.008], [r * 0.85, hl / 2], [0, hl / 2]], 28), x, y, z + s * zc, PI / 2);
      K.add(mats.head, G.cyl(r * 0.45, r * 0.45, 0.01, 18), x, y, z + s * (hand / 2 + 0.005), PI / 2);
    }
    K.add(mats.handle, G.cyl(0.015, 0.015, hand, 14), x, y, z, PI / 2);
  } else if (style === 1) { // rubber hex
    for (const s of [-1, 1]) {
      K.add(mats.head, G.cyl(r, r, hl, 6), x, y, z + s * zc, PI / 2, 0, PI / 6);
      K.add(mats.handle, G.cyl(r * 0.5, r * 0.5, hl + 0.004, 18), x, y, z + s * zc, PI / 2);
    }
    K.add(mats.handle, G.cyl(0.016, 0.016, hand, 14), x, y, z, PI / 2);
  } else { // gunmetal cylinders with brass rings, leather grip
    for (const s of [-1, 1]) {
      K.add(mats.head, G.cyl(r, r, hl, 32), x, y, z + s * zc, PI / 2);
      K.add(mats.ring, G.tor(r * 0.98, 0.004, 6, 32), x, y, z + s * (zc - hl / 2 + 0.006));
      K.add(mats.ring, G.tor(r * 0.98, 0.004, 6, 32), x, y, z + s * (zc + hl / 2 - 0.006));
    }
    K.add(mats.grip, G.cyl(0.017, 0.017, hand, 14), x, y, z, PI / 2);
  }
  return 2 * hl + hand;
}

function dumbbellRack(slot, idx, variant, damaged) {
  const S = sz(slot, 2.0, 0.75, 0.95);
  const g = new THREE.Group();
  const dirty = dirtOf(damaged);
  const K = new Kit(dirty);
  const W = Math.min(S.w, 2.0), D = Math.min(S.d, 0.75), H = Math.min(S.h, 0.95);
  const R = rand(51 + idx);
  const frame = idx === 2 ? MAT.wood('walnut', { finish: 'satin' }) : idx === 1 ? MAT.paint(variant === 'white' ? 0xeeeeea : 0x18191c, { gloss: 0.45 }) : MAT.metal('chrome');
  const tray = idx === 2 ? MAT.wood('walnut', { finish: 'satin' }) : idx === 1 ? MAT.rubber(0x202020) : MAT.paint(0x1d1e20, { gloss: 0.3 });
  const mats = idx === 0 ? { head: MAT.metal('chrome'), handle: MAT.metal('brushedSteel') }
    : idx === 1 ? { head: MAT.rubber(0x1a1a1a), handle: MAT.metal('chrome') }
      : { head: MAT.metal('gunmetal'), ring: MAT.metal('brass'), grip: MAT.leather(variant === 'black' ? 0x161412 : 0x8a4a22) };
  const tiers = [{ y: H * 0.36, z: D * 0.12 }, { y: H * 0.78, z: -D * 0.16 }];
  const td = D * 0.5;
  // end frames
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.04);
    if (idx === 0) {
      K.add(frame, G.bent([[x, 0.02, D / 2 - 0.04], [x, tiers[0].y, tiers[0].z + td / 2], [x, tiers[1].y + 0.02, tiers[1].z], [x, 0.02, -D / 2 + 0.04]], 0.022, 0.06));
      K.add(MAT.rubber(), G.cyl(0.03, 0.03, 0.02, 12), x, 0.01, D / 2 - 0.04);
      K.add(MAT.rubber(), G.cyl(0.03, 0.03, 0.02, 12), x, 0.01, -D / 2 + 0.04);
    } else if (idx === 1) {
      K.add(frame, G.box(0.06, 0.06, D - 0.04, 0.012), x, 0.03, 0);
      K.add(frame, G.rod([x, 0.06, D / 2 - 0.12], [x, tiers[0].y, tiers[0].z + td * 0.3], 0.03, 4));
      K.add(frame, G.rod([x, 0.06, -D / 2 + 0.08], [x, tiers[1].y, tiers[1].z - td * 0.3], 0.03, 4));
    } else {
      const pts = [[D / 2 - 0.02, 0], [D / 2 - 0.04, tiers[0].y], [tiers[1].z + td / 2, tiers[1].y + 0.04], [-D / 2 + 0.04, tiers[1].y + 0.04], [-D / 2 + 0.02, 0]];
      const sh = new THREE.Shape(pts.map(([zz, yy]) => new THREE.Vector2(zz, yy)));
      sh.holes.push(new THREE.Path([[D / 2 - 0.14, 0.08], [D / 2 - 0.15, tiers[0].y - 0.08], [-D / 2 + 0.12, tiers[1].y - 0.1], [-D / 2 + 0.12, 0.08]].map(([zz, yy]) => new THREE.Vector2(zz, yy))));
      K.add(frame, extX(sh, x - 0.025, x + 0.025, 0.006, 12));
    }
  }
  for (const t of tiers) {
    K.add(tray, G.box(W - 0.06, 0.03, td, 0.008), 0, t.y - 0.015, t.z);
    K.add(idx === 2 ? MAT.metal('brass') : frame, G.box(W - 0.06, 0.04, 0.012, 0.004), 0, t.y + 0.01, t.z + td / 2 - 0.006);
    if (idx === 2) K.add(MAT.metal('brass'), G.rod([-W / 2 + 0.06, t.y - 0.05, t.z], [W / 2 - 0.06, t.y - 0.05, t.z], 0.01, 10));
  }
  // dumbbells: pairs of increasing size, lower tier front, upper tier back
  let pair = null;
  const pairIdx = 2;
  for (let ti = 0; ti < 2; ti++) {
    const t = tiers[ti];
    let x = -W / 2 + 0.1, k = ti * 4, n = 0;
    for (;;) {
      const r = (ti === 0 ? 0.075 : 0.05) + k * 0.006;
      const pw = 4 * r + 0.035;
      if (x + pw > W / 2 - 0.09) break;
      const isPair = !damaged && ti === 0 && n === pairIdx;
      const KK = isPair ? new Kit(dirty) : K;
      const pc = x + pw / 2;
      for (const s of [-1, 1]) {
        let yy = t.y + r, zz = t.z;
        if (damaged && R() < 0.3) { yy = r; zz = D / 2 - 0.22; } // dropped under the lower tray
        dumbbell(KK, idx, r, (isPair ? 0 : pc) + s * (r + 0.0075), yy, zz, mats);
      }
      if (isPair) {
        pair = new THREE.Group();
        KK.build(pair);
        pair.position.x = pc;
        g.add(pair);
      }
      x += pw + 0.02;
      k++; n++;
    }
  }
  if (!pair) pair = new THREE.Group();
  if (idx === 2) K.add(MAT.metal('brass'), G.box(0.12, 0.03, 0.004, 0.004), 0, tiers[0].y - 0.06, D / 2 - 0.0);
  if (damaged) K.add(MAT.grime(), G.box(W - 0.1, 0.002, td), 0, tiers[1].y + 0.001, tiers[1].z);
  K.build(g);
  return finish(g, {
    footprint: [W, D],
    anchors: { use: { x: 0, y: 0, z: D / 2 + 0.72, yaw: PI } },
    parts: { pair },
  });
}

// ================================================================== yoga mat
function yogaMat(slot, idx, variant, damaged) {
  const S = sz(slot, 1.2, 2.0, 0.4);
  const g = new THREE.Group();
  const dirty = dirtOf(damaged);
  const K = new Kit(dirty);
  const R = rand(61 + idx);
  const mw = 0.62, ml = Math.min(S.d - 0.1, 1.85);
  const mx = -Math.max(0, S.w - mw - 0.08) / 2;
  const px0 = mx + mw / 2 + 0.06, px1 = S.w / 2 - 0.03; // accessory strip
  const pxc = (px0 + px1) / 2, pw = Math.max(0.1, px1 - px0);
  const matMat = idx === 0 ? MAT.fabric(variant === 'indigo' ? 0x2c3a66 : variant === 'sage' ? 0x7f8f77 : 0x8a3e22, { weave: 'cotton' })
    : idx === 1 ? MAT.rubber(variant === 'teal' ? 0x2f6f6a : variant === 'lilac' ? 0x8c7aa6 : 0x3b4450)
      : MAT.leather(variant === 'stone' ? 0xb9b2a5 : variant === 'charcoal' ? 0x3a3836 : 0xc7a27a);
  const flatL = damaged ? ml * 0.62 : ml;
  const matMesh = sub(dirty, (k) => {
    const t = idx === 1 ? 0.006 : 0.008;
    k.add(matMat, G.box(mw, t, flatL, 0.002), 0, t / 2, damaged ? -ml / 2 + flatL / 2 : 0);
    if (idx === 0) { // woven stripes and fringe
      const stripe = MAT.fabric(0xe9e1cc, { weave: 'cotton' });
      for (const z of [-ml / 2 + 0.12, -ml / 2 + 0.16, ml / 2 - 0.12, ml / 2 - 0.16]) if (!damaged || z < 0) k.add(stripe, G.box(mw - 0.02, 0.0015, 0.018), 0, t + 0.0005, z);
      for (let i = 0; i < 14; i++) k.add(stripe, G.box(0.006, 0.002, 0.05), -mw / 2 + 0.03 + i * ((mw - 0.06) / 13), 0.002, -ml / 2 - 0.022);
    } else if (idx === 1) { // alignment lines
      const line = MAT.rubber(0xd9d6cf);
      k.add(line, G.box(0.004, 0.0012, flatL - 0.1), 0, t + 0.0005, damaged ? -ml / 2 + flatL / 2 : 0);
      if (!damaged) for (const z of [-ml / 4, ml / 4]) k.add(line, G.box(mw - 0.1, 0.0012, 0.004), 0, t + 0.0005, z);
    } else { // stitched leather border
      const st = MAT.leather(0x6b4a32);
      for (const sx of [-1, 1]) k.add(st, G.box(0.003, 0.0015, flatL - 0.04), sx * (mw / 2 - 0.02), t + 0.0005, damaged ? -ml / 2 + flatL / 2 : 0);
    }
    if (damaged) k.add(matMat, G.cyl(0.06, 0.06, mw, 24), 0, 0.06, -ml / 2 + flatL + 0.05, 0, 0, PI / 2);
  }, mx, 0, 0);
  g.add(matMesh);
  // accessories along the side strip
  if (idx === 0) { // meditation zafu, wooden blocks, folded blanket
    const zafu = MAT.fabric(variant === 'indigo' ? 0x8a3e22 : 0x2c3a66, { weave: 'cotton' });
    const zr = Math.min(0.17, pw / 2);
    K.add(zafu, G.lathe([[0, 0], [zr * 0.92, 0.005], [zr, 0.05], [zr * 0.9, 0.12], [0, 0.13]], 36), pxc, 0, -ml / 2 + 0.25);
    K.add(MAT.fabric(0xe9e1cc, { weave: 'cotton' }), G.tor(zr * 0.97, 0.006, 6, 36), pxc, 0.06, -ml / 2 + 0.25, PI / 2);
    for (let i = 0; i < 2; i++) K.add(MAT.wood('teak', { finish: 'matte' }), G.box(Math.min(0.23, pw), 0.075, 0.14, 0.012), pxc, 0.0375 + i * 0.075, ml / 2 - 0.25, 0, i * 0.2, 0);
    K.add(MAT.fabric(0xc9b79a, { weave: 'wool' }), G.box(Math.min(0.32, pw), 0.06, 0.42, 0.025), pxc, 0.03, 0.05);
  } else if (idx === 1) { // foam blocks, strap, foam roller, kettlebell
    const foam = MAT.plastic(variant === 'teal' ? 0xa9c9c4 : 0xcfcbd8, { gloss: 0 });
    K.add(foam, G.box(Math.min(0.23, pw), 0.08, 0.15, 0.015), pxc, 0.04, ml / 2 - 0.22);
    K.add(foam, G.box(Math.min(0.23, pw), 0.08, 0.15, 0.015), pxc, 0.04, ml / 2 - 0.4);
    K.add(MAT.rubber(0x2a2a2a), G.cyl(0.075, 0.075, Math.min(0.45, S.d * 0.25), 28), pxc, 0.075, -0.15, PI / 2);
    K.add(MAT.fabric(0x2c3a66, { weave: 'cotton' }), G.tor(0.07, 0.008, 6, 28), pxc, 0.008, -ml / 2 + 0.2, PI / 2);
    const kb = MAT.paint(0x1d1e20, { gloss: 0.3 });
    K.add(kb, G.sph(0.09, 24, 16), pxc, 0.09, 0.32);
    K.add(kb, G.tor(0.055, 0.014, 10, 24, PI * 1.2), pxc, 0.17, 0.32, 0, 0, -0.1 * PI);
  } else { // bolster, brass singing bowl on a walnut tray, cork blocks
    const bol = MAT.fabric(variant === 'charcoal' ? 0xc9b79a : 0x4a4744, { weave: 'linen' });
    const bl = Math.min(0.6, ml * 0.35);
    K.add(bol, G.cyl(0.1, 0.1, bl, 32), pxc, 0.1, -ml / 2 + 0.4, PI / 2);
    for (const s of [-1, 1]) K.add(MAT.leather(0x6b4a32), G.cyl(0.03, 0.03, 0.01, 16), pxc, 0.1, -ml / 2 + 0.4 + s * (bl / 2 + 0.004), PI / 2);
    K.add(MAT.wood('walnut', { finish: 'satin' }), G.box(Math.min(0.3, pw), 0.025, 0.3, 0.01), pxc, 0.0125, ml / 2 - 0.3);
    const bowl = MAT.metal('brass');
    K.add(bowl, G.lathe([[0.04, 0], [0.085, 0.012], [0.1, 0.05], [0.098, 0.055], [0.085, 0.017], [0.04, 0.006]], 40), pxc, 0.025, ml / 2 - 0.3);
    K.add(MAT.wood('walnut', { finish: 'satin' }), G.rod([pxc + 0.08, 0.035, ml / 2 - 0.18], [pxc - 0.06, 0.03, ml / 2 - 0.2], 0.008, 10));
    K.add(MAT.fabric(0xb88a5a, { weave: 'boucle' }), G.box(Math.min(0.23, pw), 0.08, 0.15, 0.015), pxc, 0.04, 0.1);
  }
  if (damaged) {
    K.add(MAT.grime(), G.box(mw, 0.002, flatL * 0.9), mx, 0.011, -ml / 2 + flatL / 2);
    for (let i = 0; i < 5; i++) K.add(MAT.paint(0x6b5d4a, { gloss: 0 }), G.box(0.03 + R() * 0.05, 0.003, 0.02 + R() * 0.04), mx + (R() - 0.5) * mw, 0.012, -ml / 2 + R() * flatL, 0, R() * 3, 0);
  }
  K.build(g);
  return finish(g, {
    anchors: { use: { x: mx, y: idx === 1 ? 0.006 : 0.008, z: 0, yaw: 0 } },
    parts: { mat: matMesh },
  });
}

// ================================================================== mirror wall
function archShape(w, h, r = 0) {
  const s = new THREE.Shape();
  const ar = w / 2;
  s.moveTo(-w / 2, r);
  s.lineTo(-w / 2, h - ar);
  s.absarc(0, h - ar, ar, PI, 0, true);
  s.lineTo(w / 2, r);
  s.lineTo(-w / 2, r);
  return s;
}

function gymMirror(slot, idx, variant, damaged) {
  const S = sz(slot, 4.8, 0.3, 2.6);
  const g = new THREE.Group();
  const dirty = dirtOf(damaged);
  const K = new Kit(dirty);
  const W = S.w, H = Math.min(S.h, 2.8);
  const R = rand(71 + idx);
  const y0 = 0.12;
  const glass = damaged ? MAT.dirty(MAT.metal('chrome'), 0.78) : MAT.metal('chrome');
  const n = idx === 1 ? 1 : Math.max(2, Math.round(W / 1.25));
  const gap = idx === 1 ? 0 : 0.08;
  const pw = (W - gap * (n - 1)) / n;
  if (idx === 0) { // gilt-moulded panels with an oak ballet barre
    const gold = MAT.metal(variant === 'silver' ? 'chrome' : 'gold');
    const fw = 0.06;
    for (let i = 0; i < n; i++) {
      const cx = -W / 2 + pw / 2 + i * (pw + gap);
      if (damaged && i === 1) { // cracked: missing glass, backing board visible
        K.add(MAT.wood('weathered', { finish: 'matte' }), G.box(pw - fw * 2, H - y0 - fw * 2, 0.01), cx, y0 + H / 2 - y0 / 2, 0.012);
      } else K.add(glass, G.box(pw - fw * 2 + 0.01, H - y0 - fw * 2 + 0.01, 0.008), cx, y0 + (H - y0) / 2, 0.014);
      K.add(gold, G.box(pw, fw, 0.045, 0.012), cx, y0 + fw / 2, 0.022);
      K.add(gold, G.box(pw, fw, 0.045, 0.012), cx, H - fw / 2, 0.022);
      K.add(gold, G.box(fw, H - y0, 0.045, 0.012), cx - pw / 2 + fw / 2, y0 + (H - y0) / 2, 0.022);
      K.add(gold, G.box(fw, H - y0, 0.045, 0.012), cx + pw / 2 - fw / 2, y0 + (H - y0) / 2, 0.022);
      K.add(gold, G.box(pw - fw * 2, 0.012, 0.012, 0.004), cx, H - fw - 0.01, 0.042);
    }
    // ballet barre on brass brackets
    const by = 1.0, bz = Math.min(S.d - 0.04, 0.24);
    K.add(MAT.wood('oak', { finish: 'satin' }), G.cyl(0.022, 0.022, W - 0.3, 24), 0, by, bz, 0, 0, damaged ? PI / 2 + 0.03 : PI / 2);
    const nb = Math.max(2, Math.round(W / 1.5));
    for (let i = 0; i < nb; i++) {
      const x = -W / 2 + 0.3 + i * ((W - 0.6) / (nb - 1));
      K.add(MAT.metal('brass'), G.bent([[x, by - 0.05, 0.03], [x, by - 0.05, bz - 0.03], [x, by - 0.02, bz]], 0.009, 0.03));
      K.add(MAT.metal('brass'), G.cyl(0.03, 0.03, 0.012, 20), x, by - 0.05, 0.03, PI / 2);
    }
  } else if (idx === 1) { // frameless mirror wall, black steel trim, LED cove
    const trim = MAT.metal(variant === 'brushed' ? 'brushedSteel' : 'blackSteel');
    K.add(glass, G.box(W - 0.04, H - y0 - 0.06, 0.008), 0, y0 + (H - y0 - 0.06) / 2, 0.01);
    K.add(trim, G.box(W, 0.03, 0.04, 0.004), 0, y0, 0.02);
    K.add(trim, G.box(W, 0.06, 0.08, 0.006), 0, H - 0.03, 0.04);
    for (const sx of [-1, 1]) K.add(trim, G.box(0.02, H - y0, 0.03, 0.004), sx * (W / 2 - 0.01), y0 + (H - y0) / 2, 0.015);
    for (let i = 1; i < 4; i++) K.add(trim, G.box(0.004, H - y0 - 0.1, 0.004), -W / 2 + (i * W) / 4, y0 + (H - y0) / 2, 0.016);
    if (!damaged) K.add(MAT.emissive(0xfff1d6, 1.2), G.box(W - 0.06, 0.008, 0.01), 0, H - 0.062, 0.07);
    if (damaged) for (let i = 0; i < 6; i++) K.add(MAT.grime(), G.box(0.3 + R() * 0.5, 0.2 + R() * 0.6, 0.002), (R() - 0.5) * (W - 0.8), y0 + 0.3 + R() * (H - 1), 0.016);
  } else { // arched mirrors in slim bronze frames with a walnut ledge and halo light
    const bronze = MAT.metal(variant === 'gold' ? 'gold' : 'bronze');
    const aw = pw - 0.04, ah = H - y0;
    const halo = damaged ? null : MAT.emissive(0xffd6a3, 0.9);
    for (let i = 0; i < n; i++) {
      const cx = -W / 2 + pw / 2 + i * (pw + gap);
      const outer = archShape(aw + 0.08, ah + 0.06);
      const inner = archShape(aw - 0.06, ah - 0.03, 0.03);
      const frameShape = archShape(aw, ah);
      frameShape.holes.push(new THREE.Path(inner.getPoints(48).reverse()));
      K.add(bronze, extZ(frameShape, 0.01, 0.04, 0.004, 48), cx, y0, 0);
      if (!(damaged && i === n - 1)) K.add(glass, extZ(new THREE.Shape(inner.getPoints(48)), 0.012, 0.02, 0, 48), cx, y0, 0);
      if (halo) K.add(halo, extZ(new THREE.Shape(outer.getPoints(48)), 0.0, 0.006, 0, 48), cx, y0 - 0.03, 0);
    }
    const ly = 0.9, lz = Math.min(S.d - 0.04, 0.2);
    K.add(MAT.wood('walnut', { finish: 'satin' }), G.box(W - 0.2, 0.035, lz, 0.01), 0, ly, lz / 2 + 0.01);
    K.add(MAT.metal('brass'), G.box(W - 0.2, 0.006, 0.006), 0, ly - 0.012, lz + 0.012);
    // towels and a carafe on the ledge
    if (!damaged) {
      K.add(MAT.fabric(0xe9e3d6, { weave: 'cotton' }), G.cyl(0.05, 0.05, 0.3, 20), -W / 2 + 0.5, ly + 0.068, lz / 2, 0, 0, PI / 2);
      K.add(MAT.fabric(0xe9e3d6, { weave: 'cotton' }), G.cyl(0.05, 0.05, 0.3, 20), -W / 2 + 0.5, ly + 0.15, lz / 2, 0, 0, PI / 2);
      K.add(MAT.glass({ tint: 0xeaf4f6, opacity: 0.35 }), G.lathe([[0, 0], [0.045, 0], [0.05, 0.12], [0.02, 0.2], [0.022, 0.24], [0, 0.24]], 28), W / 2 - 0.5, ly + 0.018, lz / 2);
    }
  }
  if (damaged) K.add(MAT.grime(), G.box(W, 0.002, 0.1), 0, 0.002, 0.08);
  K.build(g);
  const ux = slot?.params?.useX ?? 0;
  return finish(g, { anchors: { use: { x: ux, y: 0, z: 1.3, yaw: PI } } });
}

// ================================================================== hydration station
function waterStation(slot, idx, variant, damaged) {
  const S = sz(slot, 0.5, 0.5, 1.3);
  const g = new THREE.Group();
  const dirty = dirtOf(damaged);
  const K = new Kit(dirty);
  const W = Math.min(S.w, 0.5), D = Math.min(S.d, 0.5), H = Math.min(S.h, 1.3);
  const chrome = MAT.metal('chrome');
  const water = MAT.glass({ tint: 0x9ccfe0, opacity: 0.45 });
  let tap;
  if (idx === 0) { // glass dispenser on a walnut stand with tumblers
    const wood = MAT.wood(variant === 'oak' ? 'oak' : 'walnut', { finish: 'satin' });
    const ty = 0.86;
    K.add(wood, G.box(W, 0.035, D, 0.01), 0, ty - 0.0175, 0);
    K.add(wood, G.box(W - 0.06, 0.025, D - 0.06, 0.008), 0, 0.18, 0);
    for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) K.add(wood, G.lathe([[0, 0], [0.022, 0], [0.016, 0.1], [0.024, 0.2], [0.018, ty - 0.12], [0.026, ty - 0.06], [0.024, ty - 0.035], [0, ty - 0.035]], 18), sx * (W / 2 - 0.04), 0, sz2 * (D / 2 - 0.04));
    K.add(wood, G.box(0.22, 0.08, 0.22, 0.01), 0, ty + 0.04, -0.05);
    const jarY = ty + 0.08;
    K.add(MAT.glass({ tint: 0xeaf4f6, opacity: 0.25 }), G.lathe([[0, 0], [0.1, 0], [0.11, 0.02], [0.11, 0.26], [0.09, 0.3], [0.09, 0.32], [0, 0.32]], 40), 0, jarY, -0.05);
    K.add(water, G.cyl(0.103, 0.103, 0.22, 36), 0, jarY + 0.125, -0.05);
    K.add(wood, G.cyl(0.095, 0.095, 0.03, 32), 0, jarY + 0.335, -0.05);
    for (let i = 0; i < 4; i++) K.add(MAT.plastic(i % 2 ? 0xd9e36a : 0x8fbf6a, { gloss: 0.4 }), G.cyl(0.03, 0.03, 0.004, 16), (i - 1.5) * 0.04, jarY + 0.1 + i * 0.04, -0.05 + (i % 2 ? 0.04 : -0.03), 0.4 * i, 0, 1.2);
    tap = sub(dirty, (k) => {
      k.add(MAT.metal('brass'), G.cyl(0.012, 0.012, 0.06, 14), 0, 0, 0.03, PI / 2);
      k.add(MAT.metal('brass'), G.cyl(0.008, 0.008, 0.035, 12), 0, -0.02, 0.055);
      k.add(MAT.metal('brass'), G.box(0.012, 0.035, 0.012, 0.004), 0, 0.025, 0.04);
    }, 0, jarY + 0.04, 0.055);
    for (let i = 0; i < 3; i++) K.add(MAT.glass({ tint: 0xf2f6f6, opacity: 0.3 }), G.lathe([[0, 0], [0.03, 0], [0.034, 0.09], [0.031, 0.09], [0.027, 0.004], [0, 0.004]], 20), -0.16 + i * 0.07, ty, 0.16);
  } else if (idx === 1) { // bottled water cooler
    const body = MAT.paint(variant === 'black' ? 0x18191c : variant === 'steel' ? 0xc8c9cb : 0xeeeeea, { gloss: 0.5 });
    const bh = Math.min(0.98, H - 0.34);
    K.add(body, G.box(0.32, bh, 0.32, 0.03), 0, bh / 2, 0);
    K.add(MAT.plastic(0x222222, { gloss: 0.4 }), G.box(0.24, 0.24, 0.03, 0.02), 0, bh - 0.32, 0.15);
    K.add(MAT.plastic(0x444444, { gloss: 0.2 }), G.box(0.2, 0.02, 0.1, 0.006), 0, bh - 0.43, 0.16);
    K.add(body, G.box(0.3, 0.05, 0.3, 0.02), 0, bh + 0.02, 0);
    K.add(MAT.glass({ tint: 0x6fa7d8, opacity: 0.5 }), G.lathe([[0, 0], [0.035, 0], [0.04, 0.07], [0.13, 0.1], [0.135, 0.15], [0.135, 0.28], [0.13, 0.32], [0, 0.34]], 40), 0, bh + 0.045, 0);
    if (!damaged) K.add(water, G.lathe([[0, 0], [0.128, 0], [0.128, 0.2], [0, 0.2]], 32), 0, bh + 0.12, 0);
    tap = sub(dirty, (k) => {
      k.add(MAT.plastic(0x2a6fd8, { gloss: 0.6 }), G.box(0.035, 0.04, 0.04, 0.008), -0.05, 0, 0);
      k.add(MAT.plastic(0xc8312a, { gloss: 0.6 }), G.box(0.035, 0.04, 0.04, 0.008), 0.05, 0, 0);
    }, 0, bh - 0.24, 0.175);
    K.add(MAT.glass({ tint: 0xf4f6f8, opacity: 0.5 }), G.cyl(0.04, 0.04, 0.26, 20), 0.2, bh - 0.25, 0.02);
  } else { // brushed steel hydration tower with a lit niche
    const steel = MAT.metal(variant === 'black' ? 'blackSteel' : variant === 'brass' ? 'brass' : 'brushedSteel');
    const th = Math.min(1.25, H);
    K.add(steel, G.box(0.34, 0.5, 0.32, 0.04), 0, 0.25, 0);
    K.add(steel, G.box(0.34, th - 0.92, 0.32, 0.04), 0, 0.92 + (th - 0.92) / 2, 0);
    for (const sx of [-1, 1]) K.add(steel, G.box(0.04, 0.42, 0.32, 0.012), sx * 0.15, 0.71, 0);
    K.add(steel, G.box(0.34, 0.03, 0.32, 0.01), 0, 0.715, -0.01);
    K.add(MAT.paint(0x111214, { gloss: 0.6 }), G.box(0.26, 0.42, 0.01), 0, 0.71, -0.15);
    if (!damaged) K.add(MAT.emissive(0xbfe3ff, 1.4), G.box(0.24, 0.008, 0.02), 0, 0.915, 0.03);
    K.add(MAT.glass({ tint: 0xf4f6f8, opacity: 0.3 }), G.box(0.26, 0.008, 0.2, 0.003), 0, 0.53, 0.02);
    K.add(MAT.glass({ tint: 0xf2f6f6, opacity: 0.3 }), G.lathe([[0, 0], [0.032, 0], [0.036, 0.11], [0.033, 0.11], [0.029, 0.004], [0, 0.004]], 20), 0.07, 0.534, 0.04);
    K.add(MAT.plastic(0x0c0c0e, { gloss: 0.9 }), G.box(0.16, 0.08, 0.008, 0.01), 0, 1.04, 0.162);
    if (!damaged) K.add(MAT.emissive(0x8fd0ff, 1.2), G.box(0.12, 0.05, 0.003), 0, 1.04, 0.167);
    tap = sub(dirty, (k) => {
      k.add(MAT.metal('chrome'), G.bent([[0, 0.06, -0.08], [0, 0.06, 0.0], [0, 0.03, 0.04]], 0.011, 0.03));
    }, 0, 0.82, 0.0);
    for (let i = 0; i < 2; i++) K.add(MAT.glass({ tint: 0x9ccfe0, opacity: 0.5 }), G.lathe([[0, 0], [0.032, 0], [0.032, 0.16], [0.012, 0.2], [0.012, 0.22], [0, 0.22]], 20), -0.08 + i * 0.065, 0.534, -0.07);
  }
  if (tap) g.add(tap);
  if (damaged) K.add(MAT.grime(), G.box(W * 0.8, 0.002, D * 0.8), 0, 0.002, D / 2 + 0.1);
  K.build(g);
  if (damaged) g.rotation.z = 0.02;
  return finish(g, {
    footprint: [W, D],
    anchors: { use: { x: 0, y: 0, z: D / 2 + 0.42, yaw: PI } },
    parts: { tap },
  });
}

// ================================================================== locker storage + bench
function gymStorage(slot, idx, variant, damaged) {
  const S = sz(slot, 2.6, 0.75, 2.1);
  const g = new THREE.Group();
  const dirty = dirtOf(damaged);
  const K = new Kit(dirty);
  const R = rand(81 + idx);
  const W = S.w, D = Math.min(S.d, 0.75), H = Math.min(S.h, 2.1);
  const cd = 0.4, cz = -D / 2 + cd / 2; // cabinet depth / centre
  const bz0 = -D / 2 + cd + 0.03, bz1 = D / 2, bzc = (bz0 + bz1) / 2, bd = bz1 - bz0;
  const seatY = 0.46;
  const towel = MAT.fabric(0xe9e3d6, { weave: 'cotton' });
  if (idx === 0) { // oak lockers with louvred doors and brass plates
    const oak = MAT.wood('oak', { finish: 'satin' }), brass = MAT.metal('brass');
    const n = Math.max(2, Math.round(W / 0.6));
    const lw = W / n;
    K.add(oak, G.box(W, 0.1, cd - 0.02, 0.005), 0, 0.05, cz);
    K.add(oak, G.box(W + 0.04, 0.05, cd + 0.03, 0.01), 0, H - 0.025, cz + 0.01);
    K.add(oak, G.box(W, H - 0.15, 0.02), 0, (H - 0.05) / 2 + 0.05, -D / 2 + 0.01);
    for (let i = 0; i <= n; i++) K.add(oak, G.box(0.025, H - 0.15, cd - 0.02), -W / 2 + i * lw + (i === 0 ? 0.0125 : i === n ? -0.0125 : 0), 0.1 + (H - 0.15) / 2, cz);
    for (let i = 0; i < n; i++) {
      const cx = -W / 2 + lw / 2 + i * lw;
      const open = damaged && i === 1;
      const door = sub(dirty, (k) => {
        k.add(oak, G.box(lw - 0.03, H - 0.17, 0.022, 0.006), (lw - 0.03) / 2, 0, 0);
        for (let j = 0; j < 6; j++) k.add(oak, G.box(lw - 0.12, 0.012, 0.03, 0.003), (lw - 0.03) / 2, H / 2 - 0.3 - j * 0.035, 0.012, -0.5);
        for (let j = 0; j < 6; j++) k.add(oak, G.box(lw - 0.12, 0.012, 0.03, 0.003), (lw - 0.03) / 2, -H / 2 + 0.35 + j * 0.035, 0.012, -0.5);
        k.add(brass, G.box(0.07, 0.04, 0.004, 0.004), (lw - 0.03) / 2, 0.12, 0.013);
        k.add(brass, G.sph(0.016, 14, 10), lw - 0.09, 0, 0.02);
      }, cx - (lw - 0.03) / 2, 0.1 + (H - 0.15) / 2, cz + cd / 2 - 0.011);
      if (open) door.rotation.y = -1.1;
      g.add(door);
    }
    // bench: oak slats on cast-iron legs, leather cushion
    const iron = MAT.paint(0x1d1e20, { gloss: 0.25 });
    for (const sx of [-1, 1]) K.add(iron, G.bent([[sx * (W / 2 - 0.15), 0.0, bz0 + 0.04], [sx * (W / 2 - 0.15), seatY - 0.08, bzc], [sx * (W / 2 - 0.15), 0.0, bz1 - 0.04]], 0.018, 0.1));
    for (let i = 0; i < 3; i++) K.add(oak, G.box(W - 0.2, 0.03, bd / 3 - 0.012, 0.006), 0, seatY - 0.065, bz0 + (i + 0.5) * (bd / 3));
    K.add(MAT.leather(variant === 'green' ? 0x2f4a3a : 0x5a1d16), G.box(W - 0.3, 0.05, bd - 0.03, 0.02), 0, seatY - 0.025, bzc);
  } else if (idx === 1) { // open cubby wall in lacquer with rolled towels
    const lac = MAT.paint(variant === 'white' ? 0xeeeeea : variant === 'sage' ? 0x9aa592 : 0x4a4d52, { gloss: 0.35 });
    const cols = Math.max(2, Math.round(W / 0.55)), rows = 4;
    const cw = W / cols, rh = (H - 0.1) / rows;
    K.add(lac, G.box(W, H - 0.1, 0.02), 0, (H - 0.1) / 2 + 0.1, -D / 2 + 0.01);
    for (let i = 0; i <= cols; i++) K.add(lac, G.box(0.022, H - 0.1, cd), -W / 2 + Math.min(W - 0.011, Math.max(0.011, i * cw)), (H - 0.1) / 2 + 0.1, cz);
    for (let j = 0; j <= rows; j++) K.add(lac, G.box(W, 0.022, cd), 0, 0.1 + j * rh - (j === rows ? 0.011 : 0), cz);
    K.add(MAT.metal('blackSteel'), G.box(W - 0.04, 0.1, 0.02), 0, 0.05, cz + cd / 2 - 0.03);
    const R2 = rand(7);
    for (let i = 0; i < cols; i++) for (let j = 1; j < rows; j++) {
      const cx = -W / 2 + cw / 2 + i * cw, y = 0.1 + j * rh + 0.011;
      if (damaged && R2() < 0.6) continue;
      const kind = (i + j) % 3;
      if (kind === 0) for (let t = 0; t < 3; t++) K.add(t === 1 ? MAT.fabric(0x3b4450, { weave: 'cotton' }) : towel, G.cyl(0.05, 0.05, cd - 0.08, 20), cx - 0.11 + t * 0.11, y + 0.05, cz, PI / 2);
      else if (kind === 1) { K.add(MAT.paint(0x1d1e20, { gloss: 0.3 }), G.sph(0.08, 20, 14), cx - 0.08, y + 0.08, cz); K.add(MAT.paint(0x1d1e20, { gloss: 0.3 }), G.tor(0.05, 0.013, 8, 20, PI * 1.2), cx - 0.08, y + 0.15, cz, 0, 0, -0.1 * PI); K.add(MAT.paint(0xc8312a, { gloss: 0.3 }), G.sph(0.06, 18, 12), cx + 0.1, y + 0.06, cz); }
      else { K.add(MAT.plastic(0x2a6f9a, { gloss: 0.5 }), G.cyl(0.035, 0.035, 0.22, 18), cx - 0.06, y + 0.11, cz + 0.05); K.add(MAT.fabric(0x2f2f2f, { weave: 'cotton' }), G.box(0.18, 0.12, cd - 0.12, 0.03), cx + 0.08, y + 0.06, cz); }
    }
    // slatted bench on black steel
    const steel = MAT.metal('blackSteel'), slat = MAT.wood('ash', { finish: 'satin' });
    for (const sx of [-1, 1]) {
      K.add(steel, G.box(0.03, seatY - 0.05, 0.03), sx * (W / 2 - 0.2), (seatY - 0.05) / 2, bz0 + 0.06);
      K.add(steel, G.box(0.03, seatY - 0.05, 0.03), sx * (W / 2 - 0.2), (seatY - 0.05) / 2, bz1 - 0.06);
      K.add(steel, G.box(0.03, 0.03, bd - 0.06), sx * (W / 2 - 0.2), seatY - 0.065, bzc);
    }
    for (let i = 0; i < 5; i++) K.add(slat, G.box(W - 0.3, 0.03, bd / 5 - 0.01, 0.006), 0, seatY - 0.015, bz0 + (i + 0.5) * (bd / 5));
  } else { // fluted walnut cabinets, lit towel niche, boucle bench on a brass plinth
    const wal = MAT.wood('walnut', { finish: 'satin' }), brass = MAT.metal('brass');
    const nw = Math.min(0.7, W * 0.3);
    const side = (W - nw) / 2;
    K.add(wal, G.box(W, 0.08, cd - 0.02), 0, 0.04, cz);
    K.add(wal, G.box(W, H - 0.08, 0.02), 0, (H - 0.08) / 2 + 0.08, -D / 2 + 0.01);
    K.add(wal, G.box(W, 0.04, cd), 0, H - 0.02, cz);
    for (const sx of [-1, 1]) {
      const cx = sx * (nw / 2 + side / 2);
      K.add(wal, G.box(side, H - 0.12, cd - 0.03), cx, (H - 0.12) / 2 + 0.08, cz - 0.015);
      const nf = Math.floor((side - 0.04) / 0.035);
      for (let i = 0; i < nf; i++) K.add(wal, G.cyl(0.016, 0.016, H - 0.2, 10, false), cx - side / 2 + 0.035 + i * 0.035, (H - 0.2) / 2 + 0.12, cz + cd / 2 - 0.035);
      K.add(wal, G.box(0.006, H - 0.2, 0.03), cx, (H - 0.2) / 2 + 0.12, cz + cd / 2 - 0.02);
      for (const hx of [-1, 1]) K.add(brass, G.box(0.016, 0.3, 0.02, 0.006), cx + hx * 0.03, 1.1, cz + cd / 2 + 0.005);
    }
    // niche with towels and backlight
    K.add(wal, G.box(nw, 0.025, cd - 0.03), 0, 0.9, cz - 0.015);
    K.add(wal, G.box(nw, 0.025, cd - 0.03), 0, 1.45, cz - 0.015);
    if (!damaged) {
      K.add(MAT.emissive(0xffd6a3, 1.1), G.box(nw - 0.04, 0.008, 0.02), 0, H - 0.08, cz + 0.04);
      for (let t = 0; t < 3; t++) for (let r = 0; r < 2; r++) K.add(towel, G.cyl(0.045, 0.045, cd - 0.08, 20), -nw / 2 + 0.12 + t * ((nw - 0.24) / 2), 0.9 + 0.0125 + 0.045 + r * 0.088, cz - 0.015, PI / 2);
      K.add(MAT.glass({ tint: 0xeaf4f6, opacity: 0.35 }), G.lathe([[0, 0], [0.04, 0], [0.045, 0.16], [0.02, 0.22], [0, 0.22]], 24), 0, 1.4625, cz);
    }
    // bench
    K.add(brass, G.box(W - 0.4, 0.06, bd - 0.1, 0.01), 0, 0.03, bzc);
    K.add(wal, G.box(W - 0.3, seatY - 0.16, bd - 0.04, 0.02), 0, 0.06 + (seatY - 0.16) / 2, bzc);
    K.add(MAT.fabric(variant === 'charcoal' ? 0x4a4744 : variant === 'sage' ? 0x8e9a88 : 0xe9e3d6, { weave: 'boucle' }), G.box(W - 0.3, 0.1, bd - 0.02, 0.04), 0, seatY - 0.05, bzc);
  }
  if (damaged) {
    K.add(MAT.grime(), G.box(W - 0.3, 0.002, bd - 0.05), 0, seatY + 0.002, bzc);
    for (let i = 0; i < 3; i++) K.add(towel, G.box(0.3, 0.02, 0.2, 0.01), (R() - 0.5) * W, 0.01, bz1 + 0.15 + R() * 0.15, 0, R() * 3, 0);
  }
  K.build(g);
  return finish(g, {
    footprint: [W, D],
    anchors: {
      seat: { x: 0, y: seatY, z: bzc, yaw: 0 },
      use: { x: 0, y: 0, z: D / 2 + 0.45, yaw: PI },
    },
  });
}

// ------------------------------------------------------------------ catalog
const opt = (o, build) => ({ ...o, build });

export default {
  treadmill: {
    label: 'Treadmill',
    damaged: (ctx, slot) => treadmill(slot, 1, 'white', true),
    options: [
      opt({ id: 'tread-classic', name: 'Club Treadmill', style: 'Classic', theme: 'classic', material: 'Enamelled steel, ash side caps, chrome rails', color: 'Graphite', colorHex: '#2b2c2f',
        description: 'A sturdy club treadmill with a long cushioned deck, chrome handrails and an amber LED console.',
        variants: [{ id: 'graphite', name: 'Graphite', swatch: '#2b2c2f' }, { id: 'ivory', name: 'Ivory', swatch: '#e9e3d6' }] },
      (ctx, slot, v) => treadmill(slot, 0, v, false)),
      opt({ id: 'tread-modern', name: 'Smart Treadmill', style: 'Modern', theme: 'modern', material: 'Lacquered frame, aluminium, 22-inch touchscreen', color: 'White', colorHex: '#eeeeea',
        description: 'A slim connected treadmill with a tall touchscreen for streamed classes and scenic runs.',
        variants: [{ id: 'white', name: 'White', swatch: '#eeeeea' }, { id: 'black', name: 'Black', swatch: '#17181b' }, { id: 'sage', name: 'Sage', swatch: '#8e9a88' }] },
      (ctx, slot, v) => treadmill(slot, 1, v, false)),
      opt({ id: 'tread-premium', name: 'Curved Slat Runner', style: 'Luxury', theme: 'contemporary', material: 'Self-powered slat belt, walnut skirts, brass', color: 'Walnut & Black', colorHex: '#6b4a32',
        description: 'A motorless curved treadmill whose slatted belt is driven by your stride, wrapped in walnut.' },
      (ctx, slot) => treadmill(slot, 2, null, false)),
    ],
  },
  exerciseBike: {
    label: 'Exercise bike',
    damaged: (ctx, slot) => exerciseBike(slot, 1, 'red', true),
    options: [
      opt({ id: 'bike-classic', name: 'Heritage Ergometer', style: 'Classic', theme: 'classic', material: 'Enamelled steel, chrome spokes, leather saddle', color: 'Cream', colorHex: '#e9e1cc',
        description: 'A vintage-style ergometer with a spoked chrome flywheel, roadster bars and a brass speed dial.',
        variants: [{ id: 'cream', name: 'Cream', swatch: '#e9e1cc' }, { id: 'green', name: 'Racing Green', swatch: '#2f4a3a' }, { id: 'red', name: 'Oxblood', swatch: '#7a1f1a' }] },
      (ctx, slot, v) => exerciseBike(slot, 0, v, false)),
      opt({ id: 'bike-modern', name: 'Studio Spin Bike', style: 'Modern', theme: 'modern', material: 'Powder-coated steel, chrome flywheel', color: 'Black / Red', colorHex: '#17181b',
        description: 'A heavy-flywheel spin bike with multi-grip bars and a compact performance display.',
        variants: [{ id: 'red', name: 'Black / Red', swatch: '#c8312a' }, { id: 'blue', name: 'Black / Blue', swatch: '#2a6f9a' }, { id: 'lime', name: 'Black / Lime', swatch: '#9cc23a' }] },
      (ctx, slot, v) => exerciseBike(slot, 1, v, false)),
      opt({ id: 'bike-premium', name: 'Connected Carbon Bike', style: 'Contemporary', theme: 'contemporary', material: 'Sculpted lacquer frame, carbon, swivel HD screen', color: 'Gloss White', colorHex: '#f1efea',
        description: 'A sculpted smart bike with a shrouded flywheel and a large swivelling screen for live rides.',
        variants: [{ id: 'white', name: 'Gloss White', swatch: '#f1efea' }, { id: 'black', name: 'Black & Gold', swatch: '#16171a' }] },
      (ctx, slot, v) => exerciseBike(slot, 2, v, false)),
    ],
  },
  weightBench: {
    label: 'Weight bench',
    damaged: (ctx, slot) => weightBench(slot, 0, 'oxblood', true),
    options: [
      opt({ id: 'wbench-classic', name: 'Olympic Flat Bench', style: 'Classic', theme: 'classic', material: 'Tufted leather, chrome hooks, cast-iron plates', color: 'Oxblood', colorHex: '#5a1d16',
        description: 'A flat press bench with a button-tufted leather pad, squat stands and an iron-plated Olympic bar.',
        variants: [{ id: 'oxblood', name: 'Oxblood', swatch: '#5a1d16' }, { id: 'cognac', name: 'Cognac', swatch: '#8a4a22' }, { id: 'black', name: 'Black', swatch: '#161412' }] },
      (ctx, slot, v) => weightBench(slot, 0, v, false)),
      opt({ id: 'wbench-modern', name: 'Adjustable Press Station', style: 'Modern', theme: 'modern', material: 'Matte steel, vinyl pads, colour bumper plates', color: 'Matte Black', colorHex: '#18191c',
        description: 'An adjustable incline bench between numbered uprights with plate storage horns and bumper plates.',
        variants: [{ id: 'black', name: 'Black', swatch: '#151515' }, { id: 'grey', name: 'Slate', swatch: '#4a4d52' }, { id: 'red', name: 'Red', swatch: '#7a1f1a' }] },
      (ctx, slot, v) => weightBench(slot, 1, v, false)),
      opt({ id: 'wbench-premium', name: 'Atelier Walnut Bench', style: 'Luxury', theme: 'contemporary', material: 'Solid walnut, brass, piped leather', color: 'Ivory & Walnut', colorHex: '#e9e1cf',
        description: 'A furniture-grade press bench in solid walnut and brass with a piped ivory leather pad.',
        variants: [{ id: 'ivory', name: 'Ivory', swatch: '#e9e1cf' }, { id: 'tan', name: 'Tan', swatch: '#b48a5a' }, { id: 'olive', name: 'Olive', swatch: '#5d6044' }] },
      (ctx, slot, v) => weightBench(slot, 2, v, false)),
    ],
  },
  dumbbellRack: {
    label: 'Dumbbell rack',
    damaged: (ctx, slot) => dumbbellRack(slot, 1, 'black', true),
    options: [
      opt({ id: 'dumb-classic', name: 'Chrome Saddle Rack', style: 'Classic', theme: 'classic', material: 'Bent chrome tube, polished chrome dumbbells', color: 'Chrome', colorHex: '#e6e6e6',
        description: 'A two-tier chrome tubular rack carrying a graduated set of polished round dumbbells.' },
      (ctx, slot) => dumbbellRack(slot, 0, null, false)),
      opt({ id: 'dumb-modern', name: 'Hex Dumbbell Rack', style: 'Modern', theme: 'modern', material: 'Powder-coated steel, rubber hex dumbbells', color: 'Black', colorHex: '#18191c',
        description: 'A heavy two-tier steel rack with rubber trays and a full set of rubber hex dumbbells.',
        variants: [{ id: 'black', name: 'Black', swatch: '#18191c' }, { id: 'white', name: 'White', swatch: '#eeeeea' }] },
      (ctx, slot, v) => dumbbellRack(slot, 1, v, false)),
      opt({ id: 'dumb-premium', name: 'Walnut & Brass Set', style: 'Luxury', theme: 'contemporary', material: 'Walnut stand, gunmetal weights, brass rings, leather grips', color: 'Walnut', colorHex: '#6b4a32',
        description: 'Sculpted walnut stands with brass rails holding gunmetal dumbbells with leather-wrapped grips.',
        variants: [{ id: 'cognac', name: 'Cognac Grips', swatch: '#8a4a22' }, { id: 'black', name: 'Black Grips', swatch: '#161412' }] },
      (ctx, slot, v) => dumbbellRack(slot, 2, v, false)),
    ],
  },
  yogaMat: {
    label: 'Yoga corner',
    damaged: (ctx, slot) => yogaMat(slot, 1, 'slate', true),
    options: [
      opt({ id: 'yoga-classic', name: 'Woven Mysore Mat', style: 'Classic', theme: 'warm', material: 'Hand-woven cotton, teak blocks, wool blanket', color: 'Terracotta', colorHex: '#8a3e22',
        description: 'A hand-woven cotton practice rug with a meditation zafu, teak blocks and a folded wool blanket.',
        variants: [{ id: 'terracotta', name: 'Terracotta', swatch: '#8a3e22' }, { id: 'indigo', name: 'Indigo', swatch: '#2c3a66' }, { id: 'sage', name: 'Sage', swatch: '#7f8f77' }] },
      (ctx, slot, v) => yogaMat(slot, 0, v, false)),
      opt({ id: 'yoga-modern', name: 'Pro Studio Mat', style: 'Modern', theme: 'modern', material: 'Natural rubber, foam blocks, roller, kettlebell', color: 'Slate', colorHex: '#3b4450',
        description: 'A grippy natural-rubber mat with alignment lines, foam blocks, a strap, a roller and a kettlebell.',
        variants: [{ id: 'slate', name: 'Slate', swatch: '#3b4450' }, { id: 'teal', name: 'Teal', swatch: '#2f6f6a' }, { id: 'lilac', name: 'Lilac', swatch: '#8c7aa6' }] },
      (ctx, slot, v) => yogaMat(slot, 1, v, false)),
      opt({ id: 'yoga-premium', name: 'Suede Meditation Set', style: 'Luxury', theme: 'contemporary', material: 'Suede mat, linen bolster, brass singing bowl', color: 'Camel', colorHex: '#c7a27a',
        description: 'A stitched suede mat with a linen bolster, cork block and a brass singing bowl on a walnut tray.',
        variants: [{ id: 'camel', name: 'Camel', swatch: '#c7a27a' }, { id: 'stone', name: 'Stone', swatch: '#b9b2a5' }, { id: 'charcoal', name: 'Charcoal', swatch: '#3a3836' }] },
      (ctx, slot, v) => yogaMat(slot, 2, v, false)),
    ],
  },
  gymMirror: {
    label: 'Mirror wall',
    damaged: (ctx, slot) => gymMirror(slot, 0, 'gold', true),
    options: [
      opt({ id: 'gmirror-classic', name: 'Gilt Studio Mirrors', style: 'Classic', theme: 'classic', material: 'Gilt mouldings, bevelled glass, oak barre', color: 'Gold', colorHex: '#e6c06a',
        description: 'Tall mirror panels in gilt mouldings with an oak ballet barre on brass brackets.',
        variants: [{ id: 'gold', name: 'Gilt', swatch: '#e6c06a' }, { id: 'silver', name: 'Silver Leaf', swatch: '#e6e6e6' }] },
      (ctx, slot, v) => gymMirror(slot, 0, v, false)),
      opt({ id: 'gmirror-modern', name: 'Frameless Mirror Wall', style: 'Modern', theme: 'minimal', material: 'Safety-backed glass, steel trim, LED cove', color: 'Black Trim', colorHex: '#1d1e20',
        description: 'A full-width frameless mirror wall with slim steel trims and a warm LED cove above.',
        variants: [{ id: 'black', name: 'Black Steel', swatch: '#1d1e20' }, { id: 'brushed', name: 'Brushed Steel', swatch: '#c8c9cb' }] },
      (ctx, slot, v) => gymMirror(slot, 1, v, false)),
      opt({ id: 'gmirror-premium', name: 'Arched Halo Mirrors', style: 'Luxury', theme: 'contemporary', material: 'Bronze frames, halo backlight, walnut ledge', color: 'Bronze', colorHex: '#9c6b3e',
        description: 'Arched mirrors in slender bronze frames with a glowing halo and a walnut towel ledge.',
        variants: [{ id: 'bronze', name: 'Bronze', swatch: '#9c6b3e' }, { id: 'gold', name: 'Gold', swatch: '#e6c06a' }] },
      (ctx, slot, v) => gymMirror(slot, 2, v, false)),
    ],
  },
  waterStation: {
    label: 'Hydration station',
    damaged: (ctx, slot) => waterStation(slot, 1, 'white', true),
    options: [
      opt({ id: 'water-classic', name: 'Infused Water Stand', style: 'Classic', theme: 'warm', material: 'Turned walnut stand, glass dispenser, brass tap', color: 'Walnut', colorHex: '#6b4a32',
        description: 'A glass dispenser of citrus-infused water with a brass tap and tumblers on a turned walnut stand.',
        variants: [{ id: 'walnut', name: 'Walnut', swatch: '#6b4a32' }, { id: 'oak', name: 'Oak', swatch: '#b48a5a' }] },
      (ctx, slot, v) => waterStation(slot, 0, v, false)),
      opt({ id: 'water-modern', name: 'Water Cooler', style: 'Modern', theme: 'modern', material: 'Lacquered steel, hot & cold taps, cup tube', color: 'White', colorHex: '#eeeeea',
        description: 'A bottle-top water cooler with hot and cold taps, a drip tray and a cup dispenser.',
        variants: [{ id: 'white', name: 'White', swatch: '#eeeeea' }, { id: 'black', name: 'Black', swatch: '#18191c' }, { id: 'steel', name: 'Steel', swatch: '#c8c9cb' }] },
      (ctx, slot, v) => waterStation(slot, 1, v, false)),
      opt({ id: 'water-premium', name: 'Chilled Hydration Tower', style: 'Contemporary', theme: 'contemporary', material: 'Brushed steel, lit niche, touch panel', color: 'Brushed Steel', colorHex: '#c8c9cb',
        description: 'A sparkling and still water tower with a lit dispensing niche, touch panel and bottle shelf.',
        variants: [{ id: 'steel', name: 'Brushed Steel', swatch: '#c8c9cb' }, { id: 'black', name: 'Black Steel', swatch: '#1d1e20' }, { id: 'brass', name: 'Brass', swatch: '#d2a85c' }] },
      (ctx, slot, v) => waterStation(slot, 2, v, false)),
    ],
  },
  gymStorage: {
    label: 'Lockers & bench',
    damaged: (ctx, slot) => gymStorage(slot, 0, 'oxblood', true),
    options: [
      opt({ id: 'gstore-classic', name: 'Oak Club Lockers', style: 'Classic', theme: 'classic', material: 'Louvred oak, brass plates, leather bench', color: 'Oak', colorHex: '#b48a5a',
        description: 'Louvred oak club lockers with brass number plates over a slatted bench with a leather cushion.',
        variants: [{ id: 'oxblood', name: 'Oxblood Cushion', swatch: '#5a1d16' }, { id: 'green', name: 'Green Cushion', swatch: '#2f4a3a' }] },
      (ctx, slot, v) => gymStorage(slot, 0, v, false)),
      opt({ id: 'gstore-modern', name: 'Cubby Wall', style: 'Modern', theme: 'modern', material: 'Lacquered cubbies, ash slatted bench, steel', color: 'Graphite', colorHex: '#4a4d52',
        description: 'An open cubby wall stocked with towels, kettlebells and bottles above a slatted ash bench.',
        variants: [{ id: 'graphite', name: 'Graphite', swatch: '#4a4d52' }, { id: 'white', name: 'White', swatch: '#eeeeea' }, { id: 'sage', name: 'Sage', swatch: '#9aa592' }] },
      (ctx, slot, v) => gymStorage(slot, 1, v, false)),
      opt({ id: 'gstore-premium', name: 'Fluted Walnut Lockers', style: 'Luxury', theme: 'contemporary', material: 'Fluted walnut, brass pulls, boucle bench', color: 'Walnut', colorHex: '#6b4a32',
        description: 'Fluted walnut cabinets with brass pulls flank a lit towel niche above a boucle bench on a brass plinth.',
        variants: [{ id: 'ivory', name: 'Ivory Boucle', swatch: '#e9e3d6' }, { id: 'charcoal', name: 'Charcoal Boucle', swatch: '#4a4744' }, { id: 'sage', name: 'Sage Boucle', swatch: '#8e9a88' }] },
      (ctx, slot, v) => gymStorage(slot, 2, v, false)),
    ],
  },
};
