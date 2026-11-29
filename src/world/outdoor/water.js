// Water: a physically lit (MeshStandardMaterial) water surface whose normals,
// colour, foam and opacity are generated in the shader: multi-octave flowing
// ripples, rain rings, depth tint (shallow -> deep), shore foam and flow streaks,
// Fresnel sky reflection (scene.environment, or a sky-colour fallback) and sun
// glints from the regular lighting. Used for the river and (via
// makeWaterMaterial) for the pond / fountain basins of the landscape catalog.
import * as THREE from 'three';
import { U, GLSL_NOISE } from './util.js';

const SKY = { value: new THREE.Color(0x9fc4e0) };
const SKY_MIX = { value: 1 };
export const WATER_SKY = { color: SKY, mix: SKY_MIX };

// flow: [x, z] metres/second of the surface pattern; depth: constant depth (m)
// unless depthAttr (geometry attribute `aDepth`, metres below the surface).
export function makeWaterMaterial({
  deep = 0x0c3238, shallow = 0x3f7f74, flow = [0.55, 0.0], scale = 1, foam = 1, opacity = 0.93,
  depth = 1.5, depthAttr = false, chop = 1, rain = true, murk = 0,
} = {}) {
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.035, metalness: 0, transparent: true, opacity, envMapIntensity: 1.15,
  });
  const uni = {
    uTime: U.time, uRain: rain ? U.rain : { value: 0 }, uFlow: { value: new THREE.Vector2(flow[0], flow[1]) },
    uScale: { value: scale }, uFoam: { value: foam }, uDeep: { value: new THREE.Color(deep) },
    uShallow: { value: new THREE.Color(shallow) }, uChop: { value: chop }, uDepthC: { value: depth },
    uSky: SKY, uSkyMix: SKY_MIX, uMurk: { value: murk }, uOpacity: { value: opacity },
  };
  m.userData.uniforms = uni;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos; varying float vDepth;
${depthAttr ? 'attribute float aDepth;' : 'uniform float uDepthC;'}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vDepth = ${depthAttr ? 'aDepth' : 'uDepthC'};`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos; varying float vDepth;
uniform float uTime; uniform float uRain; uniform vec2 uFlow; uniform float uScale; uniform float uFoam;
uniform vec3 uDeep; uniform vec3 uShallow; uniform float uChop; uniform vec3 uSky; uniform float uSkyMix;
uniform float uMurk; uniform float uOpacity;
${GLSL_NOISE}
float wH(vec2 p) {
  vec2 f = uFlow * uTime;
  float h = o_noise(p * 0.32 * uScale - f * 0.32) * 0.55;
  h += o_noise(p * vec2(0.8, 1.4) * uScale - f * 0.8 + 3.1) * 0.28;
  h += o_noise(p * 2.1 * uScale - f * 1.5 + vec2(uTime * 0.07, 7.7)) * 0.13;
  h += o_noise(p * vec2(5.3, 4.1) * uScale - f * 2.3 + vec2(uTime * 0.21, -uTime * 0.17)) * 0.06;
  h += o_noise(p * 11.0 * uScale - f * 3.0 + vec2(-uTime * 0.3, uTime * 0.25)) * 0.025;
  return h;
}
vec2 rainRipple(vec2 p) {
  vec2 g = vec2(0.0);
  for (int k = 0; k < 3; k++) {
    vec2 q = p * 1.7 + float(k) * 0.37;
    vec2 i = floor(q); vec2 f = fract(q) - 0.5;
    float ph = o_hash(i + float(k) * 7.0);
    float t = fract(uTime * (0.8 + ph * 0.4) + ph);
    vec2 c = (vec2(o_hash(i + 3.1), o_hash(i + 5.7)) - 0.5) * 0.5;
    vec2 d = f - c; float r = length(d) + 1e-4; float ring = t * 0.42;
    float w = exp(-pow((r - ring) * 26.0, 2.0)) * (1.0 - t);
    g += (d / r) * w * sin((r - ring) * 70.0);
  }
  return g;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec2 wp = vWPos.xz;
float dep = max(vDepth, 0.0);
float shallowK = exp(-dep * 0.85);
vec3 wcol = mix(uDeep, uShallow, shallowK);
wcol = mix(wcol, vec3(0.23, 0.25, 0.14), uMurk);
float streak = smoothstep(0.62, 0.9, o_noise(wp * vec2(0.45, 2.6) - uFlow * uTime * vec2(0.9, 2.0)));
float shore = smoothstep(0.45, 0.0, dep) * (0.55 + 0.45 * o_noise(wp * 3.0 - uFlow * uTime * 1.8));
float oFoam = clamp(uFoam * (shore + streak * 0.18 * smoothstep(1.5, 4.0, dep)), 0.0, 1.0);
diffuseColor.rgb = mix(wcol, vec3(0.9, 0.93, 0.92), oFoam * 0.85);
diffuseColor.a = clamp(mix(uOpacity * 0.5, uOpacity, 1.0 - shallowK) + oFoam * 0.4 + uMurk * 0.3, 0.0, 1.0);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor + uRain * 0.04, 0.55, oFoam);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  float e = 0.05;
  float hx = wH(wp + vec2(e, 0.0)) - wH(wp - vec2(e, 0.0));
  float hz = wH(wp + vec2(0.0, e)) - wH(wp - vec2(0.0, e));
  float k = 0.55 * uChop / (2.0 * e) * 0.12;
  vec2 rr = uRain > 0.01 ? rainRipple(wp) * uRain * 0.9 : vec2(0.0);
  vec3 nW = normalize(vec3(-hx * k + rr.x, 1.0, -hz * k + rr.y));
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float fres = 0.02 + 0.98 * pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
  totalEmissiveRadiance += uSky * fres * uSkyMix * (1.0 - oFoam) * 0.85;
}`);
  };
  m.customProgramCacheKey = () => `owater-${depthAttr}`;
  return m;
}

// River: one long strip (|x| up to 1500 so it reaches the horizon) with a
// per-vertex depth attribute sampled from the terrain function.
export function buildRiver(river, terrainAt) {
  const z0 = river.zCenter - river.halfWidth - 4, z1 = river.zCenter + river.halfWidth + 4;
  const nx = 320, nz = 44, X = 1500;
  const pos = [], dep = [], idx = [];
  for (let j = 0; j <= nz; j++) {
    const z = z0 + ((z1 - z0) * j) / nz;
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1;
      const x = 20 + Math.sign(u) * (Math.abs(u) * 140 + Math.pow(Math.abs(u), 4) * (X - 140));
      pos.push(x, river.waterY, z);
      dep.push(river.waterY - terrainAt(x, z));
    }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
  const n = new Float32Array(pos.length);
  for (let i = 0; i < n.length; i += 3) n[i + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setIndex(idx);
  const mat = makeWaterMaterial({ depthAttr: true, flow: [0.6, 0.02], deep: 0x0a2c33, shallow: 0x4a8676, foam: 1, opacity: 0.94 });
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.name = 'river';
  m.renderOrder = 1;
  return m;
}
