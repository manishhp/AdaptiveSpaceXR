// Exterior lighting furniture: classic lantern lamp posts (driveway, turning
// circle, garden walks, riverside), low path bollards and the entrance
// planters with clipped topiary. Posts are merged into one mesh per material;
// all lanterns share one emissive material driven by the time of day. A
// limited set of lamps (≤ 12) is registered as real light fixtures.
import * as THREE from 'three';
import { MAT, metreUV } from '../../render/matlib.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { terrainHeight } from './terrain.js';
import { merge, mesh, hedgeTextures, boxMetreUV } from './util.js';

// [x, z, fixture?]
export const LAMPS = [
  // driveway pairs
  [16.2, 58, 1], [23.8, 58, 1], [16.2, 70, 0], [23.8, 70, 0], [16.2, 82, 1], [23.8, 82, 0], [16.2, 94, 0], [23.8, 94, 1],
  // turning circle
  [10.6, 36.5, 1], [29.4, 36.5, 1], [10.6, 48.5, 0], [29.4, 48.5, 0],
  // garden walks
  [-1.4, 39.6, 0], [-22.6, 39.6, 1], [-22.6, 72.4, 0], [-1.4, 72.4, 0], [-20, 29.4, 0], [-4, 29.4, 0],
  // car court
  [43.4, 51.4, 0], [71.4, 51.4, 1],
  // riverside
  [14.4, -10, 1], [17.6, -18, 0], [4.4, -9, 0], [35.6, -9, 1],
];

// [x, z] low bollards along paths
const BOLLARDS = [];
for (let z = 1.5; z < 27; z += 4) BOLLARDS.push([-7.6, z]);
for (let x = 1; x < 13; x += 3) BOLLARDS.push([x, 30.9]);
for (let z = -22; z < -9; z += 3.2) BOLLARDS.push([14.4, z], [17.6, z]);

function lampPost() {
  const metal = [], glass = [];
  metal.push(new THREE.CylinderGeometry(0.22, 0.28, 0.4, 8).translate(0, 0.2, 0));
  metal.push(new THREE.CylinderGeometry(0.16, 0.2, 0.25, 8).translate(0, 0.52, 0));
  metal.push(new THREE.CylinderGeometry(0.055, 0.075, 2.7, 10).translate(0, 2.0, 0));
  for (let i = 0; i < 4; i++) metal.push(new THREE.TorusGeometry(0.075, 0.012, 6, 16).rotateX(Math.PI / 2).translate(0, 0.9 + i * 0.7, 0));
  metal.push(new THREE.CylinderGeometry(0.11, 0.06, 0.18, 8).translate(0, 3.42, 0));
  // lantern cage: base plate, 4 corner posts, roof, finial
  metal.push(new THREE.CylinderGeometry(0.2, 0.15, 0.06, 8).translate(0, 3.53, 0));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    metal.push(new THREE.BoxGeometry(0.025, 0.56, 0.025).translate(Math.cos(a) * 0.17, 3.84, Math.sin(a) * 0.17));
  }
  metal.push(new THREE.ConeGeometry(0.29, 0.26, 4, 1).rotateY(Math.PI / 4).translate(0, 4.25, 0));
  metal.push(new THREE.SphereGeometry(0.045, 10, 8).translate(0, 4.42, 0));
  glass.push(new THREE.CylinderGeometry(0.16, 0.13, 0.52, 4, 1).rotateY(Math.PI / 4).translate(0, 3.84, 0));
  return { metal, glass };
}

function bollard() {
  return {
    metal: [new THREE.CylinderGeometry(0.09, 0.1, 0.62, 12).translate(0, 0.31, 0), new THREE.CylinderGeometry(0.11, 0.11, 0.05, 12).translate(0, 0.66, 0)],
    glass: [new THREE.CylinderGeometry(0.085, 0.085, 0.1, 12).translate(0, 0.58, 0)],
  };
}

export function buildLamps() {
  const group = new THREE.Group();
  group.name = 'lamps';
  const metal = [], glass = [], colliders = [], fixtures = [];
  const place = (geos, x, z, out) => {
    const y = terrainHeight(x, z);
    for (const g of geos) out.push(g.clone().translate(x, y, z));
    return y;
  };
  const post = lampPost(), boll = bollard();
  for (const [x, z, fx] of LAMPS) {
    const y = place(post.metal, x, z, metal);
    place(post.glass, x, z, glass);
    colliders.push({ x0: x - 0.2, x1: x + 0.2, z0: z - 0.2, z1: z + 0.2, y0: y - 0.5, y1: y + 3 });
    if (fx) fixtures.push(new THREE.Vector3(x, y + 3.8, z));
  }
  for (const [x, z] of BOLLARDS) { place(boll.metal, x, z, metal); place(boll.glass, x, z, glass); }
  const lantern = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffc98a, emissiveIntensity: 0.0, roughness: 0.2, transparent: true, opacity: 0.92 });
  group.add(mesh(merge(metal), MAT.metal('blackSteel')), mesh(merge(glass), lantern, { cast: false }));
  return { group, colliders, fixtures, lantern };
}

// Entrance planters: limestone troughs with clipped topiary balls / spirals.
export function buildPlanters(points) {
  const group = new THREE.Group();
  group.name = 'planters';
  const stone = [], soil = [], topi = [], colliders = [];
  for (const [x, z, kind] of points) {
    const y = terrainHeight(x, z);
    const s = kind === 'big' ? 1.4 : 1.0;
    const body = new RoundedBoxGeometry(s, 0.85, s, 3, 0.05);
    boxMetreUV(body, s, 0.85, s);
    stone.push(body.translate(x, y + 0.425, z));
    const lip = new RoundedBoxGeometry(s + 0.12, 0.1, s + 0.12, 2, 0.03);
    stone.push(lip.translate(x, y + 0.86, z));
    soil.push(new THREE.BoxGeometry(s - 0.1, 0.02, s - 0.1).translate(x, y + 0.84, z));
    // topiary: ball on stem, or stacked spiral balls on the big planters
    if (kind === 'big') {
      for (let i = 0; i < 4; i++) topi.push(new THREE.SphereGeometry(0.55 - i * 0.11, 24, 16).translate(x, y + 1.3 + i * 0.62, z));
    } else {
      topi.push(new THREE.SphereGeometry(0.48, 24, 16).translate(x, y + 1.5, z));
      topi.push(new THREE.CylinderGeometry(0.03, 0.04, 0.6, 6).translate(x, y + 1.0, z));
    }
    colliders.push({ x0: x - s / 2, x1: x + s / 2, z0: z - s / 2, z1: z + s / 2, y0: y, y1: y + 1.2 });
  }
  const ht = hedgeTextures();
  const topMat = new THREE.MeshStandardMaterial({ map: ht.map, normalMap: ht.normalMap, roughness: 0.9, color: 0xc9dcb8 });
  const tg = merge(topi);
  metreUV(tg);
  group.add(
    mesh(merge(stone), MAT.stone('limestone')),
    mesh(merge(soil), MAT.concrete(0x3a2c20), { cast: false }),
    mesh(tg, topMat),
  );
  return { group, colliders };
}
