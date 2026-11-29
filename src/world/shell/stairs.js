// Grand bifurcated (imperial) staircase per zones.STAIRS: a solid central
// flight with a curtail starter step up to the landing against the north
// feature wall, two side flights up to the gallery bridge, Calacatta treads
// with nosings on limestone bodies, frameless glass balustrades with a brass
// handrail, wall rails, step lights, the gallery balustrades, walking
// surfaces, colliders and the `stairs:lock` barrier (stanchions, velvet rope,
// dust sheet) shown until stage 7.
import * as THREE from 'three';
import { STAIRS, LEVEL_Y } from '../zones.js';
import { INT_T } from '../layout.js';
import { box, rbox, hplane, rod, tube, cyl, metreUV } from './geo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TT = 0.05; // tread slab thickness
const NOSE = 0.035;

// Solid stepped mass from a profile in (u, y), extruded `depth` along an axis.
function mass(profile, matrix, depth) {
  const s = new THREE.Shape(profile.map(([u, y]) => new THREE.Vector2(u, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
  g.applyMatrix4(matrix);
  return metreUV(g);
}
function stepProfile(n, g, h, yBase, toFloor) {
  const pts = [[0, toFloor ? 0 : yBase]];
  for (let i = 0; i < n; i++) {
    pts.push([i * g, yBase + (i + 1) * h - TT]);
    pts.push([(i + 1) * g, yBase + (i + 1) * h - TT]);
  }
  pts.push([n * g, 0]);
  return pts;
}
// Glass panel shaped as a parallelogram along a flight, in a vertical plane.
function slopedGlass(acc, key, toWorld, u0, u1, yb0, yb1, H, T = 0.017) {
  const s = new THREE.Shape([new THREE.Vector2(u0, yb0), new THREE.Vector2(u1, yb1), new THREE.Vector2(u1, yb1 + H), new THREE.Vector2(u0, yb0 + H)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false }).translate(0, 0, -T / 2);
  g.applyMatrix4(toWorld);
  acc.add(key, metreUV(g));
}

export function buildStairs(acc, ground) {
  const M = STAIRS.main, L = STAIRS.landing, W = STAIRS.west, E = STAIRS.east;
  const n = STAIRS.treads.main, ns = STAIRS.treads.side;
  const wallW = 16 + INT_T / 2, wallE = 24 - INT_T / 2, wallN = 5 + INT_T / 2;
  const colliders = [];

  // ---------------------------------------------------------------- central flight
  const gM = (M.zFrom - M.zTo) / n, hM = (M.y1 - M.y0) / n;
  // local x = u (towards north), y, local z = +x world
  const mMain = new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)).setPosition(M.x0, 0, M.zFrom);
  acc.add('stairBody', mass(stepProfile(n, gM, hM, 0, true), mMain, M.x1 - M.x0));
  for (let i = 0; i < n; i++) {
    const y = (i + 1) * hM;
    const zF = M.zFrom - i * gM, zB = M.zFrom - (i + 1) * gM;
    if (i > 0) acc.rbox('tread', M.x0 - 0.02, M.x1 + 0.02, y - TT, y, zB, zF + NOSE, 0.012);
    acc.add('grime:staircase', hplane(M.x0, M.x1, zB, zF, y + 0.003, true));
  }
  // curtail starter step (stadium shaped) in front of the flight
  {
    const s = new THREE.Shape();
    const x0 = M.x0 - 0.4, x1 = M.x1 + 0.4, z0 = M.zFrom - gM, z1 = M.zFrom + 0.28, r = (z1 - z0) / 2;
    s.moveTo(x0 + r, z0); s.lineTo(x1 - r, z0); s.absarc(x1 - r, z0 + r, r, -Math.PI / 2, Math.PI / 2, false);
    s.lineTo(x0 + r, z1); s.absarc(x0 + r, z0 + r, r, Math.PI / 2, Math.PI * 1.5, false);
    const g = new THREE.ExtrudeGeometry(s, { depth: hM, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 20 });
    g.rotateX(Math.PI / 2).translate(0, hM, 0);
    acc.add('tread', metreUV(g));
  }
  ground.addSurface({ kind: 'ramp', x0: M.x0, x1: M.x1, z0: M.zTo, z1: M.zFrom + 0.28, axis: 'z', from: M.zFrom + 0.28, to: M.zTo, y0: M.y0, y1: M.y1, id: 'stairs:main' });

  // ---------------------------------------------------------------- landing
  acc.add('stairBody', box(wallW, wallE, 0, L.y - TT, wallN, L.z1));
  acc.rbox('tread', wallW, wallE, L.y - TT, L.y, wallN, L.z1 + NOSE, 0.012);
  acc.add('grime:staircase', hplane(wallW, wallE, wallN, L.z1, L.y + 0.003, true));
  // inlaid brass lines & panelled front of the landing body
  for (const [a, b] of [[17.8, M.x0], [M.x1, 22.2]]) {
    acc.box('brass', a, b, L.y - TT - 0.02, L.y - TT - 0.008, L.z1, L.z1 + 0.006);
    acc.rbox('stairBody', a + 0.08, b - 0.08, 0.25, L.y - 0.35, L.z1, L.z1 + 0.02, 0.006);
  }
  ground.addSurface({ kind: 'rect', x0: L.x0, x1: L.x1, z0: L.z0, z1: L.z1, y: L.y, id: 'stairs:landing' });
  colliders.push({ x0: wallW, x1: wallE, z0: wallN, z1: L.z1, y0: 0, y1: L.y - 0.1 });

  // ---------------------------------------------------------------- side flights
  const gS = (W.zTo - W.zFrom) / ns, hS = (W.y1 - W.y0) / ns;
  for (const F of [W, E]) {
    const west = F === W;
    const outer = west ? wallW : wallE, inner = west ? F.x1 : F.x0;
    // local x = u (south), y, local z = towards the wall
    const basis = west ? new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)).setPosition(inner, 0, F.zFrom)
      : new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)).setPosition(inner, 0, F.zTo);
    const prof = stepProfile(ns, gS, hS, F.y0, true);
    // for the east flight the extrusion runs northwards: mirror the profile in u
    const p = west ? prof : prof.map(([u, y]) => [ns * gS - u, y]).reverse();
    acc.add('stairBody', mass(p, basis, Math.abs(inner - outer)));
    const x0 = Math.min(inner, outer), x1 = Math.max(inner, outer);
    for (let i = 0; i < ns; i++) {
      const y = F.y0 + (i + 1) * hS;
      const zF = F.zFrom + i * gS, zB = F.zFrom + (i + 1) * gS;
      acc.rbox('tread', x0, x1 + (west ? 0.02 : 0), y - TT, y, zF - NOSE, zB, 0.012);
      acc.add('grime:staircase', hplane(x0, x1, zF, zB, y + 0.003, true));
      // step light in the wall
      const wx = outer + (west ? 0.002 : -0.002);
      acc.box('stepLed', Math.min(wx, outer), Math.max(wx, outer) + 0.0, y + 0.18, y + 0.22, zF + 0.08, zF + 0.24);
    }
    ground.addSurface({ kind: 'ramp', x0: F.x0, x1: F.x1, z0: F.zFrom, z1: F.zTo, axis: 'z', from: F.zFrom, to: F.zTo, y0: F.y0, y1: F.y1, id: `stairs:${west ? 'west' : 'east'}` });
    // wall-mounted brass handrail on brackets
    const rx = outer + (west ? 0.075 : -0.075);
    const rail = [];
    for (let k = 0; k <= 8; k++) {
      const u = (k / 8) * ns * gS;
      rail.push(V(rx, F.y0 + hS + (u / gS) * hS + 0.88, F.zFrom + u));
    }
    acc.add('brass', tube(rail, 0.022, 12));
    for (const k of [1, 4, 7]) {
      const pnt = rail[k];
      acc.add('brass', rod(V(outer, pnt.y - 0.06, pnt.z), V(rx, pnt.y - 0.02, pnt.z), 0.008, 8));
      acc.rbox('brass', Math.min(outer, outer + (west ? 0.01 : -0.01)), Math.max(outer, outer + (west ? 0.01 : -0.01)), pnt.y - 0.1, pnt.y - 0.03, pnt.z - 0.035, pnt.z + 0.035, 0.003);
    }
    // inner glass balustrade following the pitch line
    const gx = inner + (west ? 0.03 : -0.03);
    const local = new THREE.Matrix4().makeBasis(V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)).setPosition(gx, 0, F.zFrom);
    const yb = (u) => F.y0 + hS + (u / gS) * hS;
    const P = 4;
    for (let k = 0; k < P; k++) {
      const u0 = (k / P) * ns * gS + 0.006, u1 = ((k + 1) / P) * ns * gS - 0.006;
      slopedGlass(acc, 'balGlass', local, u0, u1, yb(u0) - 0.16, yb(u1) - 0.16, 1.1);
    }
    acc.add('brass', tube([V(gx, F.y0 + 0.95, F.zFrom - 0.25), V(gx, yb(0) + 0.95, F.zFrom), V(gx, yb(ns * gS) + 0.95 - hS, F.zTo), V(gx, F.y1 + 0.95, F.zTo + 0.2)], 0.025, 12));
    acc.add('shoe', tube([V(gx, yb(0) - 0.2, F.zFrom), V(gx, yb(ns * gS) - 0.2, F.zTo)], 0.02, 6));
    colliders.push({ x0: Math.min(inner, inner + (west ? 0.12 : -0.12)), x1: Math.max(inner, inner + (west ? 0.12 : -0.12)), z0: F.zFrom, z1: F.zTo, y0: F.y0, y1: F.y1 + 1.2 });
    // blocked area under the flight and the slot beside the central flight
    colliders.push(west ? { x0: wallW, x1: M.x0, z0: F.zFrom, z1: F.zTo, y0: 0, y1: F.y0 - 0.1 } : { x0: M.x1, x1: wallE, z0: F.zFrom, z1: F.zTo, y0: 0, y1: F.y0 - 0.1 });
    const sx0 = west ? F.x1 : M.x1, sx1 = west ? M.x0 : F.x0;
    acc.rbox('tread', sx0 + 0.01, sx1 - 0.01, 0, 0.42, F.zTo - 0.4, F.zTo, 0.015);
    acc.box('brass', sx0 + 0.01, sx1 - 0.01, 0.42, 0.435, F.zTo - 0.4, F.zTo);
  }

  // ---------------------------------------------------------------- central flight balustrades
  for (const x of [M.x0 - 0.03, M.x1 + 0.03]) {
    const local = new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)).setPosition(x, 0, M.zFrom);
    const yb = (u) => hM + (u / gM) * hM;
    const len = n * gM;
    for (let k = 0; k < 4; k++) {
      const u0 = (k / 4) * len + 0.006, u1 = ((k + 1) / 4) * len - 0.006;
      slopedGlass(acc, 'balGlass', local, u0, u1, yb(u0) - 0.22, yb(u1) - 0.22, 1.12);
    }
    acc.add('brass', tube([V(x, 0.95, M.zFrom + 0.3), V(x, yb(0) + 0.9, M.zFrom), V(x, yb(len) + 0.9 - hM, M.zTo), V(x, M.y1 + 0.92, M.zTo - 0.15)], 0.026, 12));
    acc.add('shoe', tube([V(x, yb(0) - 0.26, M.zFrom), V(x, yb(len) - 0.26, M.zTo)], 0.02, 6));
    // newel: brass-capped marble post at the foot
    acc.rbox('tread', x - 0.07, x + 0.07, 0, 1.0, M.zFrom + 0.2, M.zFrom + 0.34, 0.02);
    acc.add('brass', new THREE.SphereGeometry(0.06, 20, 12).translate(x, 1.06, M.zFrom + 0.27));
    colliders.push({ x0: x - 0.06, x1: x + 0.06, z0: M.zTo, z1: M.zFrom + 0.35, y0: 0, y1: M.y1 + 1.2 });
  }

  // ---------------------------------------------------------------- landing edges & gallery
  const flatRail = (x0, x1, z, y, H = 1.05) => {
    const L2 = x1 - x0, k = Math.max(1, Math.round(L2 / 1.4));
    for (let i = 0; i < k; i++) acc.box('balGlass', x0 + (L2 * i) / k + 0.005, x0 + (L2 * (i + 1)) / k - 0.005, y + 0.06, y + H, z - 0.009, z + 0.009);
    acc.rbox('shoe', x0, x1, y, y + 0.09, z - 0.035, z + 0.035, 0.006);
    acc.add('brass', rod(V(x0, y + H + 0.03, z), V(x1, y + H + 0.03, z), 0.026, 12).rotateX(0));
    colliders.push({ x0, x1, z0: z - 0.07, z1: z + 0.07, y0: y, y1: y + H + 0.1 });
  };
  flatRail(W.x1, M.x0, L.z1 - 0.04, L.y);
  flatRail(M.x1, E.x0, L.z1 - 0.04, L.y);
  flatRail(W.x1, E.x0, 13.04, LEVEL_Y[1]);
  flatRail(wallW, wallE, 15.96, LEVEL_Y[1]);

  // ---------------------------------------------------------------- lock barrier
  const lock = new THREE.Group();
  lock.name = 'stairs-lock';
  const lacc = new (acc.constructor)();
  const zb = M.zFrom + 0.6;
  for (const x of [M.x0 - 0.25, (M.x0 + M.x1) / 2, M.x1 + 0.25]) {
    lacc.add('brass', cyl(x, 0, zb, 0.16, 0.18, 0.04, 28));
    lacc.add('brass', cyl(x, 0.04, zb, 0.025, 0.025, 0.92, 14));
    lacc.add('brass', new THREE.SphereGeometry(0.05, 18, 10).translate(x, 1.0, zb));
  }
  const swag = (xa, xb) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(V(xa + (xb - xa) * t, 0.92 - Math.sin(Math.PI * t) * 0.16, zb)); }
    lacc.add('velvet', tube(pts, 0.022, 10));
  };
  swag(M.x0 - 0.25, (M.x0 + M.x1) / 2);
  swag((M.x0 + M.x1) / 2, M.x1 + 0.25);
  // sign board on an easel
  lacc.rbox('signBoard', 22.15, 22.85, 0.75, 1.3, zb - 0.02, zb + 0.01, 0.008);
  lacc.add('brass', rod(V(22.2, 0, zb + 0.12), V(22.25, 1.25, zb), 0.01));
  lacc.add('brass', rod(V(22.8, 0, zb + 0.12), V(22.75, 1.25, zb), 0.01));
  lacc.add('brass', rod(V(22.5, 0, zb - 0.25), V(22.5, 1.2, zb - 0.01), 0.01));
  // dust sheet draped over the lower treads
  for (let i = 0; i < 5; i++) {
    const y = (i + 1) * hM + 0.004, zF = M.zFrom - i * gM, zB = M.zFrom - (i + 1) * gM;
    lacc.add('sheet', box(M.x0 - 0.04, M.x1 + 0.04, y, y + 0.006, zB, zF + NOSE + 0.01));
    lacc.add('sheet', box(M.x0 - 0.04, M.x1 + 0.04, y - hM, y, zF + NOSE + 0.004, zF + NOSE + 0.01));
  }
  const lockCollider = [{ x0: M.x0 - 0.45, x1: M.x1 + 0.45, z0: zb - 0.12, z1: zb + 0.12, y0: 0, y1: 2.2 }];

  return { colliders, lockAcc: lacc, lockGroup: lock, lockCollider };
}
