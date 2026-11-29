// Terrain: the analytic height function (shared with ctx.ground) and one big
// warped-grid mesh (dense around the estate, sparse towards the 1.5 km horizon)
// with a lawn shader: anti-tiled grass texture, colour variation and patches,
// mown stripes in the front court, dead lawn in locked zones, mud / sand / silt
// along the river, rocky meadow on the hills and wetness from rain.
import * as THREE from 'three';
import { HOUSE } from '../zones.js';
import { FLAT, RIVER } from './plan.js';
import { U, GLSL_NOISE, GLSL_LUSH, lushUniforms, fbm2, noise2, smooth, grassTextures } from './util.js';

const ZC = RIVER.zCenter;

function flatDistance(x, z) {
  let best = Infinity;
  for (const r of FLAT) {
    const dx = Math.max(r[0] - x, 0, x - r[1]);
    const dz = Math.max(r[2] - z, 0, z - r[3]);
    const d = Math.hypot(dx, dz);
    if (d < best) { best = d; if (d === 0) return 0; }
  }
  return best;
}

// Bank wobble along the river, kept straight around the dock.
function wobble(x) {
  const near = smooth(6, 16, Math.abs(x - 16));
  return (noise2(x * 0.045, 3.7) - 0.5) * 1.4 * near;
}

// Profile across the river by distance from its centre line (y = 0 beyond 16 m).
function riverProfile(d) {
  if (d >= 16) return 0;
  if (d >= 7) return -1.25 * (1 - smooth(7, 16, d));
  return -1.25 - 1.8 * (1 - smooth(0, 7, d));
}

function land(x, z) {
  // inside / around the property: gentle lawn undulation away from flat areas
  const fd = flatDistance(x, z);
  let y = 0;
  if (fd > 0) {
    const m = smooth(0, 9, fd);
    y = ((fbm2(x * 0.022, z * 0.022, 3) - 0.5) * 1.8 + (noise2(x * 0.09, z * 0.09) - 0.5) * 0.25) * m;
  }
  // beyond the property: rolling countryside growing with distance
  const ox = Math.max(-70 - x, 0, x - 110), oz = Math.max(z - 96, 0);
  const out = Math.hypot(ox, oz);
  if (out > 0) {
    const a = smooth(0, 160, out) * (2.5 + 26 * smooth(140, 800, out));
    y += (fbm2(x * 0.004 + 11, z * 0.004 - 7, 4) - 0.35) * a;
  }
  // public road band stays flat
  if (z > 96) y *= smooth(113, 136, z);
  return y;
}

function hills(x, z) {
  const n = -ZC - RIVER.halfWidth - 7 - z; // metres north of the far bank top (>0)
  let y = n * 0.035 + smooth(0, 70, n) * (1.5 + 9 * fbm2(x * 0.008, z * 0.008, 3));
  y += smooth(30, 450, n) * 70 * fbm2(x * 0.0032 + 3.1, z * 0.0032 - 1.7, 4);
  return y;
}

export function terrainHeight(x, z) {
  if (x > HOUSE.x0 && x < HOUSE.x1 && z > HOUSE.z0 && z < HOUSE.z1) return 0;
  const d = Math.abs(z - ZC) + wobble(x);
  if (d >= 16) return z < ZC ? hills(x, z) : land(x, z);
  const edge = smooth(12.5, 16, d);
  const outside = z < ZC ? hills(x, z) : land(x, z);
  return riverProfile(d) + outside * edge;
}

// ------------------------------------------------------------------ mesh
export function buildTerrain({ segments = 360 } = {}) {
  const N = segments, CX = 20, CZ = 12, A = 115, X = 1500;
  const warp = (u) => Math.sign(u) * (Math.abs(u) * A + Math.pow(Math.abs(u), 4) * (X - A));
  const pos = new Float32Array((N + 1) * (N + 1) * 3);
  const uv = new Float32Array((N + 1) * (N + 1) * 2);
  let k = 0, t = 0;
  for (let j = 0; j <= N; j++) {
    const z = CZ + warp((j / N) * 2 - 1);
    for (let i = 0; i <= N; i++) {
      const x = CX + warp((i / N) * 2 - 1);
      let y = terrainHeight(x, z);
      if (x > HOUSE.x0 + 0.4 && x < HOUSE.x1 - 0.4 && z > HOUSE.z0 + 0.4 && z < HOUSE.z1 - 0.4) y = -0.06;
      pos[k++] = x; pos[k++] = y; pos[k++] = z;
      uv[t++] = x; uv[t++] = -z;
    }
  }
  const idx = new Uint32Array(N * N * 6);
  let q = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();

  const mat = terrainMaterial();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.name = 'terrain';
  return m;
}

export function terrainMaterial() {
  const gt = grassTextures();
  gt.map.repeat.set(1 / 2.6, 1 / 2.6);
  gt.normalMap.repeat.set(1 / 2.6, 1 / 2.6);
  const mat = new THREE.MeshStandardMaterial({
    map: gt.map, normalMap: gt.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.94, metalness: 0,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = U.wet;
    lushUniforms(sh.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTW; varying vec3 vTN;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vTW; varying vec3 vTN; uniform float uWet;
${GLSL_NOISE}
${GLSL_LUSH}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
vec2 tp = vTW.xz;
float tdist = length(tp - vec2(20.0, 12.0));
vec3 g2 = texture2D(map, vMapUv * 0.27 + vec2(0.37, 0.11)).rgb;
vec3 g3 = texture2D(map, vMapUv * 0.061 + vec2(0.71, 0.29)).rgb;
vec3 grass = mix(diffuseColor.rgb, g2, 0.4);
grass = mix(grass, g3, smoothstep(40.0, 260.0, tdist) * 0.6);
float n1 = o_fbm(tp * 0.03), n2 = o_noise(tp * 0.17), n3 = o_noise(tp * 1.3);
grass *= mix(vec3(0.84, 1.02, 0.78), vec3(1.14, 1.06, 0.74), smoothstep(0.35, 0.75, n1));
grass *= 0.86 + 0.26 * n2;
grass = mix(grass, grass * vec3(0.72, 0.86, 0.62), smoothstep(0.62, 0.82, n3) * 0.35); // clover
float L = o_zoneLush(tp);
// mown stripes in the front court and lawns once lush
float stripe = step(0.5, fract(tp.x / 2.6));
float inFront = step(8.0, tp.x) * step(tp.x, 32.0) * step(24.0, tp.y) * step(tp.y, 100.0);
grass *= 1.0 + (stripe - 0.5) * 0.09 * smoothstep(0.6, 1.0, L) * (0.35 + 0.65 * inFront) * step(tdist, 160.0);
// dead / neglected lawn in locked zones
float lum = dot(grass, vec3(0.3, 0.59, 0.11));
vec3 dead = vec3(0.62, 0.52, 0.32) * lum * 2.3;
float soil = smoothstep(0.55, 0.75, o_fbm(tp * 0.11 + 4.0));
dead = mix(dead, vec3(0.30, 0.23, 0.16) * (0.8 + 0.4 * n3), soil * 0.7);
vec3 tc = mix(dead, grass, L);
// river banks: wet mud, sand and silt
float y = vTW.y;
vec3 mud = vec3(0.27, 0.22, 0.16) * (0.8 + 0.35 * n3);
vec3 sand = vec3(0.55, 0.49, 0.38) * (0.85 + 0.25 * n3);
vec3 silt = vec3(0.22, 0.21, 0.16);
if (tp.y < -20.0) {
  tc = mix(tc, mix(mud, sand, smoothstep(0.4, 0.7, n2)), smoothstep(-0.25, -0.75, y));
  tc = mix(tc, silt, smoothstep(-1.05, -1.6, y));
}
// hills: rocky meadow, darker woodland floor far away
float slope = 1.0 - clamp(vTN.y, 0.0, 1.0);
vec3 rock = vec3(0.46, 0.44, 0.40) * (0.75 + 0.4 * n2);
tc = mix(tc, rock, smoothstep(0.28, 0.5, slope) * smoothstep(2.0, 8.0, y));
tc = mix(tc, tc * vec3(0.74, 0.84, 0.7), smoothstep(250.0, 700.0, tdist));
tc *= mix(1.0, 0.62, uWet);
diffuseColor.rgb = tc;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.42, uWet * 0.8);
if (vTW.z < -20.0) roughnessFactor = mix(roughnessFactor, 0.35, smoothstep(-0.6, -1.0, vTW.y));`);
  };
  mat.customProgramCacheKey = () => 'oterrain';
  return mat;
}
