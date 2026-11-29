// Distant scenery: three layered mountain rings with atmospheric perspective
// (own haze colour, snow on the far range), and two villages (across the river
// on the hillside and beyond the public road) with a church, merged into a
// handful of draw calls; their windows glow at night.
import * as THREE from 'three';
import { terrainHeight } from './terrain.js';
import { rand, merge, tint, fbm2, GLSL_NOISE } from './util.js';

const HAZE = { value: new THREE.Color(0xb9cbd8) };
const SUN = { value: new THREE.Vector3(-0.5, 0.6, 0.6).normalize() };
const SUNCOL = { value: new THREE.Color(1, 0.95, 0.85) };
export const SCENERY_UNIFORMS = { haze: HAZE, sun: SUN, sunColor: SUNCOL };

function ridge(a, seed, amp, base) {
  const x = Math.cos(a) * 3, z = Math.sin(a) * 3;
  const n = fbm2(x + seed, z - seed, 5);
  const r = 1 - Math.abs(fbm2(x * 2.2 + seed * 2, z * 2.2, 3) * 2 - 1); // ridged detail
  return base + amp * (Math.pow(n, 1.6) * 1.8 + r * 0.25);
}

function mountainRing(radius, amp, base, seed, layer) {
  const S = 360, ROWS = 6;
  const pos = [], hgt = [], idx = [];
  for (let i = 0; i <= S; i++) {
    const a = (i / S) * Math.PI * 2;
    // lower ranges to the south (behind the road) so the north reads as the main massif
    const southK = 0.55 + 0.45 * Math.max(0, -Math.sin(a)) ** 0.6;
    const top = ridge(a, seed, amp * southK, base);
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS;
      const y = -30 + (top + 30) * Math.pow(t, 0.8);
      const rr = radius + (1 - t) * radius * 0.08 + (fbm2(a * 9 + seed, t * 3, 2) - 0.5) * radius * 0.03;
      pos.push(20 + Math.cos(a) * rr, y, 12 + Math.sin(a) * rr);
      hgt.push(t);
    }
  }
  for (let i = 0; i < S; i++) for (let r = 0; r < ROWS; r++) {
    const a = i * (ROWS + 1) + r, b = a + 1, c = a + ROWS + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(hgt, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    uniforms: { uHaze: HAZE, uSun: SUN, uSunCol: SUNCOL, uLayer: { value: layer }, uSnow: { value: layer > 0.7 ? 1 : layer > 0.4 ? 0.4 : 0 } },
    vertexShader: /* glsl */ `
      attribute float aT; varying float vT; varying vec3 vN; varying vec3 vW;
      void main() {
        vT = aT; vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHaze; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uLayer; uniform float uSnow;
      varying float vT; varying vec3 vN; varying vec3 vW;
      ${GLSL_NOISE}
      void main() {
        float n = o_fbm(vW.xz * 0.004 + vW.y * 0.01);
        vec3 forest = vec3(0.16, 0.22, 0.15);
        vec3 rock = vec3(0.42, 0.42, 0.44) * (0.8 + 0.4 * n);
        vec3 c = mix(forest, rock, smoothstep(0.35, 0.75, vT + (n - 0.5) * 0.3));
        float snow = uSnow * smoothstep(0.78, 0.9, vT + (n - 0.5) * 0.25) * smoothstep(0.2, 0.6, abs(vN.y));
        c = mix(c, vec3(0.93, 0.95, 0.98), snow);
        vec3 nn = normalize(gl_FrontFacing ? vN : -vN);
        float diff = clamp(dot(nn, normalize(uSun)), 0.0, 1.0);
        c *= 0.45 + 0.75 * diff * uSunCol;
        float haze = clamp(0.32 + uLayer * 0.5 + (1.0 - vT) * 0.22, 0.0, 0.95);
        gl_FragColor = vec4(mix(c, uHaze, haze), 1.0);
        #include <colorspace_fragment>
      }`,
    fog: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(g, mat);
  m.name = `mountains-${layer}`;
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}

// ------------------------------------------------------------------ villages
const WALLS = [0xece4d4, 0xe4d2b4, 0xd9c3a0, 0xf2eee6, 0xc99a78, 0xdcd8cc];
const ROOFS = [0x8a4a32, 0x6b3a2a, 0x4a4e56, 0x9a5a3a, 0x3c3f44];

function house(R, w, d, h, wall, roof) {
  const geos = [];
  geos.push(tint(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), wall));
  const rh = Math.min(w, d) * 0.42;
  const shape = new THREE.Shape([new THREE.Vector2(-w / 2 - 0.3, 0), new THREE.Vector2(w / 2 + 0.3, 0), new THREE.Vector2(0, rh)]);
  const roofG = new THREE.ExtrudeGeometry(shape, { depth: d + 0.6, bevelEnabled: false });
  roofG.translate(0, h, -d / 2 - 0.3);
  geos.push(tint(roofG, roof));
  if (R() < 0.7) geos.push(tint(new THREE.BoxGeometry(0.6, 1.6, 0.6).translate(w * 0.25, h + rh * 0.6, d * 0.1), 0x7a6a5a));
  return geos;
}

function windows(w, d, h, floors) {
  const out = [];
  for (let f = 0; f < floors; f++) {
    const y = 1.4 + f * 2.8;
    if (y > h - 0.6) break;
    for (let x = -w / 2 + 1.2; x < w / 2 - 0.8; x += 2.2) {
      out.push(new THREE.PlaneGeometry(0.9, 1.2).translate(x, y, d / 2 + 0.02));
      out.push(new THREE.PlaneGeometry(0.9, 1.2).rotateY(Math.PI).translate(x, y, -d / 2 - 0.02));
    }
  }
  return out;
}

function placeGeos(geos, x, y, z, ry) {
  for (const g of geos) { g.rotateY(ry); g.translate(x, y, z); }
  return geos;
}

function village(R, cx, cz, count, spread, out, faceAngle) {
  for (let i = 0; i < count; i++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * spread;
    const x = cx + Math.cos(a) * r * 1.4, z = cz + Math.sin(a) * r;
    const w = 6 + R() * 5, d = 6 + R() * 3, h = 3.5 + R() * 3.5;
    let y = Infinity;
    for (const [ox, oz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) y = Math.min(y, terrainHeight(x + ox, z + oz));
    if (y < -0.4) continue;
    const ry = faceAngle + (R() - 0.5) * 0.6;
    out.walls.push(...placeGeos(house(R, w, d, h, WALLS[(R() * WALLS.length) | 0], ROOFS[(R() * ROOFS.length) | 0]), x, y - 0.3, z, ry));
    out.windows.push(...placeGeos(windows(w, d, h, h > 5.5 ? 2 : 1), x, y - 0.3, z, ry));
  }
  // church: nave + tower + spire
  const y = terrainHeight(cx, cz) - 0.3;
  const church = [
    tint(new THREE.BoxGeometry(9, 8, 20).translate(0, 4, 0), 0xe6dfd0),
    tint(new THREE.CylinderGeometry(0.1, 6.6, 5, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 2.2).translate(0, 10.4, 0), 0x50545c),
    tint(new THREE.BoxGeometry(5, 18, 5).translate(0, 9, 12), 0xe9e2d4),
    tint(new THREE.ConeGeometry(3.6, 12, 4).rotateY(Math.PI / 4).translate(0, 24, 12), 0x4d6a64),
  ];
  out.walls.push(...placeGeos(church, cx, y, cz, faceAngle));
}

export function buildScenery(quality = 'high') {
  const group = new THREE.Group();
  group.name = 'scenery';
  group.add(
    mountainRing(1450, 330, 120, 3.1, 0.85),
    mountainRing(1150, 200, 60, 7.7, 0.55),
    mountainRing(900, 110, 25, 1.3, 0.3),
  );
  const R = rand(808);
  const out = { walls: [], windows: [] };
  village(R, 170, -150, quality === 'low' ? 18 : 34, 55, out, Math.PI * 0.05);
  village(R, -150, 190, quality === 'low' ? 14 : 26, 50, out, Math.PI);
  village(R, -320, -230, quality === 'low' ? 8 : 16, 40, out, 0.3);
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const walls = new THREE.Mesh(merge(out.walls, { color: true }), wallMat);
  walls.name = 'village';
  walls.receiveShadow = false;
  const winMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, emissive: 0xffc27a, emissiveIntensity: 0, roughness: 0.3 });
  const wins = new THREE.Mesh(merge(out.windows), winMat);
  wins.name = 'village-windows';
  group.add(walls, wins);
  return {
    group,
    setNight(k) { winMat.emissiveIntensity = k * 1.6; winMat.color.setRGB(0.16 + 0.3 * k, 0.18 + 0.22 * k, 0.21 + 0.1 * k); },
  };
}
