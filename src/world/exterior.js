// Garden around the house: lawn, path, porch, fence, trees, hedges and the sky.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { garden, porch, path } from './layout.js';
import { M, worldUV, boxUV } from './materials.js';
import { rng } from './textures.js';

function mesh(geo, mat, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

export function buildExterior(sunDir) {
  const group = new THREE.Group();
  group.name = 'exterior';
  const colliders = [];
  const R = rng(99);

  // Lawn (large so the horizon reads as open land)
  const lawn = new THREE.PlaneGeometry(240, 240).rotateX(-Math.PI / 2).translate(8, -0.02, 9);
  worldUV(lawn);
  group.add(mesh(lawn, M.grass(), false));

  // Porch slab and garden path
  const pw = porch.x1 - porch.x0, pd = porch.z1 - porch.z0;
  const slab = mesh(boxUV(new THREE.BoxGeometry(pw, 0.06, pd), pw, 0.06, pd), M.pavers());
  slab.position.set((porch.x0 + porch.x1) / 2, -0.02, (porch.z0 + porch.z1) / 2);
  group.add(slab);
  const pg = new THREE.PlaneGeometry(path.x1 - path.x0, path.z1 - path.z0).rotateX(-Math.PI / 2)
    .translate((path.x0 + path.x1) / 2, 0.004, (path.z0 + path.z1) / 2);
  worldUV(pg);
  group.add(mesh(pg, M.pavers(), false));

  // Porch canopy on two posts
  const canopy = mesh(new THREE.BoxGeometry(pw + 0.3, 0.1, pd + 0.1), M.trim());
  canopy.position.set((porch.x0 + porch.x1) / 2, 2.6, (porch.z0 + porch.z1) / 2 + 0.05);
  group.add(canopy);
  for (const x of [porch.x0 + 0.1, porch.x1 - 0.1]) {
    const post = mesh(new THREE.BoxGeometry(0.12, 2.6, 0.12), M.trim());
    post.position.set(x, 1.3, porch.z1 - 0.1);
    group.add(post);
    colliders.push({ x0: x - 0.1, x1: x + 0.1, z0: porch.z1 - 0.2, z1: porch.z1 });
  }

  // Fence around the garden with a gate at the path
  const fenceMat = M.matte(0xf1ede4, 0.6);
  const fenceH = 1.05;
  const runs = [
    [garden.x0, garden.z0, garden.x1, garden.z0], [garden.x0, garden.z0, garden.x0, garden.z1],
    [garden.x1, garden.z0, garden.x1, garden.z1], [garden.x0, garden.z1, path.x0 - 0.1, garden.z1],
    [path.x1 + 0.1, garden.z1, garden.x1, garden.z1],
  ];
  const picket = new THREE.BoxGeometry(0.08, fenceH, 0.03);
  for (const [x0, z0, x1, z1] of runs) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.floor(len / 0.16);
    const pickets = new THREE.InstancedMesh(picket, fenceMat, n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-(z1 - z0), x1 - x0));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      m4.compose(new THREE.Vector3(x0 + (x1 - x0) * t, fenceH / 2, z0 + (z1 - z0) * t), q, new THREE.Vector3(1, 1, 1));
      pickets.setMatrixAt(i, m4);
    }
    pickets.castShadow = true;
    pickets.receiveShadow = true;
    group.add(pickets);
    for (const y of [0.3, 0.8]) {
      const rail = mesh(new THREE.BoxGeometry(len, 0.07, 0.03), fenceMat);
      rail.position.set((x0 + x1) / 2, y, (z0 + z1) / 2 - 0.03 * Math.cos(Math.atan2(z1 - z0, x1 - x0)));
      rail.rotation.y = Math.atan2(-(z1 - z0), x1 - x0);
      group.add(rail);
    }
    colliders.push({ x0: Math.min(x0, x1) - 0.1, x1: Math.max(x0, x1) + 0.1, z0: Math.min(z0, z1) - 0.1, z1: Math.max(z0, z1) + 0.1 });
  }
  // closed gate in the opening
  const gate = mesh(new THREE.BoxGeometry(path.x1 - path.x0 + 0.2, 0.95, 0.05), M.matte(0x3d5a4a, 0.6));
  gate.position.set((path.x0 + path.x1) / 2, 0.55, garden.z1);
  group.add(gate);
  colliders.push({ x0: path.x0 - 0.1, x1: path.x1 + 0.1, z0: garden.z1 - 0.1, z1: garden.z1 + 0.1 });

  // Trees
  const trunkMat = M.matte(0x5a4030, 0.9);
  const leafMats = [M.matte(0x3f6f35, 0.85), M.matte(0x4d7d3b, 0.85), M.matte(0x356030, 0.85)];
  const trees = [[-3, 2], [-3.5, 10], [19.5, 1], [19, 14], [2, 19.5], [15, 20], [-3.5, 19], [11, -3], [4, -3]];
  for (const [x, z] of trees) {
    const s = 0.8 + R() * 0.5;
    const trunk = mesh(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 2.4 * s, 10), trunkMat);
    trunk.position.set(x, 1.2 * s, z);
    group.add(trunk);
    for (let i = 0; i < 4; i++) {
      const blob = mesh(new THREE.IcosahedronGeometry((0.9 + R() * 0.6) * s, 1), leafMats[i % 3]);
      blob.position.set(x + (R() - 0.5) * 1.2 * s, (2.6 + R() * 1.4) * s, z + (R() - 0.5) * 1.2 * s);
      blob.rotation.set(R() * 3, R() * 3, R() * 3);
      group.add(blob);
    }
    colliders.push({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 });
  }

  // Hedges along the front with flowers
  const hedgeMat = M.matte(0x3a6a34, 0.95);
  const flowerCols = [0xe85d75, 0xf2c14e, 0xffffff, 0x9b6bd1];
  for (const [x0, x1] of [[0.5, 6.8], [10.2, 15.5]]) {
    const len = x1 - x0;
    const h = mesh(new RoundedBoxGeometry(len, 0.75, 0.7, 3, 0.2), hedgeMat);
    h.position.set((x0 + x1) / 2, 0.37, 13.0);
    group.add(h);
    colliders.push({ x0, x1, z0: 12.65, z1: 13.35 });
    for (let i = 0; i < len * 6; i++) {
      const f = mesh(new THREE.SphereGeometry(0.04, 6, 4), M.matte(flowerCols[i % 4], 0.6), false);
      f.position.set(x0 + R() * len, 0.75 + R() * 0.03, 12.7 + R() * 0.6);
      group.add(f);
    }
  }

  // Garden bench and mailbox
  const bench = new THREE.Group();
  const benchWood = M.wood('bench', 28, 45);
  for (let i = 0; i < 4; i++) {
    const s = mesh(new THREE.BoxGeometry(1.5, 0.03, 0.09), benchWood);
    s.position.set(0, 0.45, -0.18 + i * 0.12);
    bench.add(s);
  }
  for (let i = 0; i < 2; i++) {
    const s = mesh(new THREE.BoxGeometry(1.5, 0.09, 0.03), benchWood);
    s.position.set(0, 0.62 + i * 0.13, -0.25);
    s.rotation.x = -0.1;
    bench.add(s);
  }
  for (const sx of [-0.65, 0.65]) {
    const leg = mesh(new THREE.BoxGeometry(0.05, 0.45, 0.5), M.blackMetal());
    leg.position.set(sx, 0.225, -0.03);
    bench.add(leg);
  }
  bench.position.set(13, 0, 18);
  bench.rotation.y = -0.4;
  group.add(bench);
  colliders.push({ x0: 12.1, x1: 13.9, z0: 17.5, z1: 18.5 });

  const mailbox = new THREE.Group();
  const post = mesh(new THREE.BoxGeometry(0.08, 1.1, 0.08), benchWood);
  post.position.y = 0.55;
  mailbox.add(post);
  const boxm = mesh(new RoundedBoxGeometry(0.25, 0.25, 0.45, 3, 0.08), M.matte(0x2f4f5f, 0.4));
  boxm.position.y = 1.2;
  mailbox.add(boxm);
  mailbox.position.set(10.0, 0, 22.3);
  group.add(mailbox);
  colliders.push({ x0: 9.85, x1: 10.15, z0: 22.1, z1: 22.5 });

  // Sky dome
  const sky = new Sky();
  sky.scale.setScalar(1000);
  const u = sky.material.uniforms;
  u.turbidity.value = 3.5;
  u.rayleigh.value = 1.2;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.85;
  u.sunPosition.value.copy(sunDir);
  group.add(sky);

  return { group, colliders };
}
