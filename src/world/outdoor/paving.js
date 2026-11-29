// Hard landscaping: granite-sett driveway + turning circle + car-court
// connector (one polygon), granite kerbs, basalt car court with painted bays,
// limestone terraces, flagstone garden paths, gravel walks and the public road.
// Everything is merged per material (~9 draw calls). Materials are clones of
// the shared MAT ones so rain wetness can darken / gloss them.
import * as THREE from 'three';
import { MAT } from '../../render/matlib.js';
import { TC, DRIVE, LOT, CONNECTOR } from './plan.js';
import { merge, mesh, topUV, segmentBox, boxMetreUV, gravelTextures, asphaltTextures } from './util.js';

const wetMats = [];
function wettable(m) {
  m.userData.base = { color: m.color.clone(), roughness: m.roughness };
  wetMats.push(m);
  return m;
}
export function setPavingWetness(w) {
  for (const m of wetMats) {
    m.color.copy(m.userData.base.color).multiplyScalar(1 - w * 0.38);
    m.roughness = THREE.MathUtils.lerp(m.userData.base.roughness, 0.18, w);
  }
}

// Horizontal slab from a rect, top at `top`.
function slab([x0, x1, z0, z1], top = 0.035, th = 0.1) {
  const w = x1 - x0, d = z1 - z0;
  const g = boxMetreUV(new THREE.BoxGeometry(w, th, d), w, th, d);
  g.translate((x0 + x1) / 2, top - th / 2, (z0 + z1) / 2);
  return g;
}

function flatShape(points, y) {
  const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(s, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return topUV(g);
}

function arcPts(cx, cz, r, a0, a1, step = 0.04) {
  const out = [];
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step));
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return out;
}

export function buildPaving() {
  const group = new THREE.Group();
  group.name = 'paving';
  const sett = wettable(MAT.stone('cobble').clone());
  const granite = wettable(MAT.stone('granite').clone());
  const basalt = wettable(MAT.stone('basalt').clone());
  const lime = wettable(MAT.stone('limestone').clone());
  const flag = wettable(MAT.stone('flagstone').clone());
  const gt = gravelTextures();
  const gravel = wettable(new THREE.MeshStandardMaterial({ map: gt.map, normalMap: gt.normalMap, roughnessMap: gt.roughnessMap, roughness: 1 }));
  gt.map.repeat.set(1 / 1.4, 1 / 1.4); gt.normalMap.repeat.set(1 / 1.4, 1 / 1.4); gt.roughnessMap.repeat.set(1 / 1.4, 1 / 1.4);
  const at = asphaltTextures();
  for (const t of [at.map, at.normalMap, at.roughnessMap]) t.repeat.set(1 / 3, 1 / 3);
  const asphalt = wettable(new THREE.MeshStandardMaterial({ map: at.map, normalMap: at.normalMap, roughnessMap: at.roughnessMap, roughness: 0.95 }));
  const paint = wettable(new THREE.MeshStandardMaterial({ color: 0xeeeae0, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));

  // ---- vehicle paving: turning circle + driveway + connector, one polygon
  const R = TC.r, cx = TC.x, cz = TC.z;
  const ang = (x, z) => Math.atan2(z - cz, x - cx);
  const dEx = DRIVE.x1, dWx = DRIVE.x0;
  const zAt = (x) => cz + Math.sqrt(R * R - (x - cx) ** 2);
  const cTop = CONNECTOR.z1, cBot = CONNECTOR.z0;
  const xAt = (z) => cx + Math.sqrt(R * R - (z - cz) ** 2);
  const aConnTop = ang(xAt(cTop), cTop), aDrE = ang(dEx, zAt(dEx)), aDrW = ang(dWx, zAt(dWx));
  const aConnBot = ang(xAt(cBot), cBot) + Math.PI * 2;
  const poly = [
    ...arcPts(cx, cz, R, aConnTop, aDrE),
    [dEx, DRIVE.z1], [dWx, DRIVE.z1],
    ...arcPts(cx, cz, R, aDrW, aConnBot),
    [CONNECTOR.x1, cBot], [CONNECTOR.x1, cTop],
  ];
  group.add(mesh(flatShape(poly, 0.025), sett, { cast: false }));

  // granite kerbs along the polygon edge (except the joins to the car court)
  const kerbs = [];
  const kerbLine = (pts) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
      kerbs.push(segmentBox(x0, z0, x1, z1, 0.2, -0.05, 0.11));
    }
  };
  kerbLine(arcPts(cx, cz, R + 0.1, aConnTop, aDrE, 0.08));
  kerbLine(arcPts(cx, cz, R + 0.1, aDrW, aConnBot, 0.08));
  kerbLine([[dEx + 0.1, zAt(dEx)], [dEx + 0.1, DRIVE.z1 - 0.3]]);
  kerbLine([[dWx - 0.1, zAt(dWx)], [dWx - 0.1, DRIVE.z1 - 0.3]]);
  kerbLine([[xAt(cTop), cTop + 0.1], [CONNECTOR.x1, cTop + 0.1]]);
  kerbLine([[xAt(cBot), cBot - 0.1], [CONNECTOR.x1, cBot - 0.1]]);
  // inner kerb ring around the fountain island
  kerbLine(arcPts(cx, cz, 3.45, 0, Math.PI * 2, 0.1));
  // car court edge (with the connector opening on the west side)
  kerbLine([[LOT.x0 - 0.1, cBot], [LOT.x0 - 0.1, LOT.z0 - 0.1], [LOT.x1 + 0.1, LOT.z0 - 0.1], [LOT.x1 + 0.1, LOT.z1 + 0.1], [LOT.x0 - 0.1, LOT.z1 + 0.1], [LOT.x0 - 0.1, cTop]]);
  // terrace edge steps (granite coping)
  for (const r of [[0, 14, 30.3, 30.5], [3.8, 36.2, -8.3, -8.1]]) kerbs.push(slab(r, 0.06, 0.12));
  group.add(mesh(merge(kerbs), granite));

  // ---- car court: basalt with painted bays
  group.add(mesh(slab([LOT.x0, LOT.x1, LOT.z0, LOT.z1], 0.03, 0.08), basalt, { cast: false }));
  const lines = [];
  const line = (x0, z0, x1, z1, w = 0.12) => {
    const g = new THREE.PlaneGeometry(Math.hypot(x1 - x0, z1 - z0), w);
    g.rotateX(-Math.PI / 2);
    g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
    g.translate((x0 + x1) / 2, 0.034, (z0 + z1) / 2);
    lines.push(g);
  };
  for (const x of [44.8, 52.67, 61.33, 69.2]) line(x, 30.6, x, 36.6);
  line(44.8, 36.6, 69.2, 36.6);
  for (let x = 46; x <= 70; x += 4) line(x, 45.2, x, 49.6);
  line(46, 45.2, 70, 45.2);
  // EV symbol-ish chevrons in the aisle
  for (let x = 48; x < 68; x += 6) { line(x, 41, x + 0.8, 40.2, 0.1); line(x, 39.4, x + 0.8, 40.2, 0.1); }

  // ---- limestone terraces
  const limeGeos = [
    slab([0, 14, 24, 30.3]), // living terrace
    slab([14, 26, 24, 32]), // porch apron
    slab([4, 36, -8.1, 0]), // rear river terrace
    slab([-16, -8, 28, 34]), // pergola + outdoor dining
  ];
  group.add(mesh(merge(limeGeos), lime, { cast: false }));

  // ---- flagstone garden paths (stepping slabs with lawn joints)
  const flags = [];
  const stepPath = (x0, z0, x1, z1, width, pitch = 0.9) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(len / pitch);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      const g = boxMetreUV(new THREE.BoxGeometry(width, 0.08, pitch * 0.86), width, 0.08, pitch * 0.86);
      g.rotateY(-Math.atan2(z1 - z0, x1 - x0) + Math.PI / 2 + (Math.sin(i * 7.3) * 0.04));
      g.translate(x, 0.0, z);
      flags.push(g);
    }
  };
  stepPath(0, 31, -8, 31, 2.2); // terrace -> pergola
  stepPath(-16, 31, -26, 31, 2.0); // pergola -> pond
  stepPath(-6, 28, -6, 0.3, 2.0); // spine -> riverside gate
  stepPath(16, -8.1, 16, -24.1, 2.2); // terrace -> dock
  stepPath(-6, -4, 3.8, -4, 1.8); // gate -> rear terrace
  stepPath(10.4, 42, 7.6, 42, 2.2, 0.7); // turning circle -> garden gate
  stepPath(7.6, 42, -2.2, 42, 2.2); // gate -> parterre
  group.add(mesh(merge(flags), flag, { cast: false }));

  // ---- gravel walks
  const grav = [
    slab([-21.8, -2.2, 40.2, 41.8], 0.02, 0.06), slab([-21.8, -2.2, 70.2, 71.8], 0.02, 0.06),
    slab([-21.8, -20.2, 41.8, 70.2], 0.02, 0.06), slab([-3.8, -2.2, 41.8, 70.2], 0.02, 0.06),
    slab([-20.2, -3.8, 51.8, 53.2], 0.02, 0.06), slab([-20.2, -3.8, 59.6, 61.0], 0.02, 0.06), // cross walks
    slab([-40, -21.8, 41, 43], 0.02, 0.06), // to the herbs
    slab([-48.5, -39.5, 38.5, 45.5], 0.015, 0.06), // herb garden ground
  ];
  const fire = new THREE.CircleGeometry(3.4, 48);
  fire.rotateX(-Math.PI / 2); fire.translate(32, 0.02, -15); topUV(fire);
  grav.push(fire);
  group.add(mesh(merge(grav), gravel, { cast: false }));

  // ---- public road with markings and a cobbled mouth at the gate
  const road = new THREE.PlaneGeometry(3000, 8, 60, 1);
  road.rotateX(-Math.PI / 2); road.translate(20, 0.03, 104.4); topUV(road);
  group.add(mesh(road, asphalt, { cast: false }));
  for (let x = -1480; x < 1500; x += 9) line(x, 104.4, x + 4.5, 104.4, 0.15);
  line(-1500, 100.9, 1500, 100.9, 0.12); line(-1500, 107.9, 1500, 107.9, 0.12);
  group.add(mesh(merge(lines), paint, { cast: false }));
  group.add(mesh(slab([DRIVE.x0, DRIVE.x1, DRIVE.z1 - 0.3, 100.4], 0.03, 0.08), sett, { cast: false }));

  return { group, materials: { sett, granite, basalt, lime, flag, gravel, asphalt } };
}
