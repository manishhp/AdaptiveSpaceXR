// Shared helpers for the outdoor world (OUTDOOR module): mesh/merge helpers,
// procedural canvas textures for foliage / lawn / gravel / asphalt, shared
// animated uniforms (time, wind, wetness, rain, zone lushness) and shader
// patches (wind sway, zone lushness) applied through onBeforeCompile.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rand } from '../../render/matlib.js';

export { rand };

// ------------------------------------------------------------------ shared uniforms
// Updated by installOutdoor().update. Builders (catalog/landscape, vehicles)
// may reference them; they keep working (static) if the outdoor module is absent.
export const U = {
  time: { value: 0 },
  wind: { value: 1 },
  wet: { value: 0 },
  rain: { value: 0 },
  lushGarden: { value: 0 },
  lushParking: { value: 0 },
  lushRiver: { value: 0 },
  lushFront: { value: 0.75 },
};

// ------------------------------------------------------------------ GLSL snippets
export const GLSL_NOISE = /* glsl */ `
float o_hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float o_noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(o_hash(i), o_hash(i + vec2(1.0, 0.0)), u.x), mix(o_hash(i + vec2(0.0, 1.0)), o_hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float o_fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * o_noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
`;

// Lushness of the outdoor zone containing world xz (see zones.js outdoor).
export const GLSL_LUSH = /* glsl */ `
uniform float uLushGarden; uniform float uLushParking; uniform float uLushRiver; uniform float uLushFront;
float o_zoneLush(vec2 p) {
  if (p.x < -70.0 || p.x > 110.0 || p.y > 100.0 || p.y < -31.0) return 1.0;
  if (p.y < 0.0) return uLushRiver;
  if (p.x < 0.0 || (p.y >= 24.0 && p.x < 8.0) || (p.y >= 24.0 && p.y < 31.0 && p.x < 14.0)) return uLushGarden;
  if (p.x > 40.0 || (p.y >= 24.0 && p.x > 32.0)) return uLushParking;
  return uLushFront;
}
`;

export function lushUniforms(target) {
  target.uLushGarden = U.lushGarden;
  target.uLushParking = U.lushParking;
  target.uLushRiver = U.lushRiver;
  target.uLushFront = U.lushFront;
  return target;
}

// JS twin of o_zoneLush, returns the zone id used by the outdoor module.
export function zoneKeyAt(x, z) {
  if (x < -70 || x > 110 || z > 100 || z < -31) return 'wild';
  if (z < 0) return 'riverside';
  if (x < 0 || (z >= 24 && x < 8) || (z >= 24 && z < 31 && x < 14)) return 'garden';
  if (x > 40 || (z >= 24 && x > 32)) return 'parking';
  return 'frontyard';
}

// ------------------------------------------------------------------ JS noise
export function hash2(x, y) {
  let h = Math.imul((x | 0) ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul((y | 0) ^ 0x5bd1e995, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  return ((h >>> 0) % 100000) / 100000;
}
export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
export function fbm2(x, y, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 5.3; a *= 0.5; }
  return s / n;
}
export const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ mesh helpers
export function mesh(geo, mat, { cast = true, receive = true, name } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast;
  m.receiveShadow = receive;
  if (name) m.name = name;
  return m;
}

// Normalises geometries (non-indexed, position/normal/uv[/color]) and merges them.
export function merge(geos, { color = false } = {}) {
  const list = [];
  for (let g of geos) {
    if (!g) continue;
    if (g.index) g = g.toNonIndexed();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'uv' && !(color && k === 'color')) g.deleteAttribute(k);
    }
    if (color && !g.attributes.color) {
      const c = new Float32Array(g.attributes.position.count * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    }
    g.morphAttributes = {};
    list.push(g);
  }
  if (!list.length) return new THREE.BufferGeometry();
  const out = mergeGeometries(list, false);
  for (const g of list) g.dispose();
  return out;
}

// Paints a constant vertex colour on a geometry (for merged vertex-coloured meshes).
export function tint(geo, color) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

// Planar metre UVs for horizontal geometry (x, z) -> (u, v).
export function topUV(geo, scale = 1) {
  const p = geo.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * scale; uv[i * 2 + 1] = -p.getZ(i) * scale; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// Box geometry between two points on the ground (a wall / kerb / rail segment).
export function segmentBox(x0, z0, x1, z1, width, y0, y1) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const g = new THREE.BoxGeometry(len, y1 - y0, width);
  boxMetreUV(g, len, y1 - y0, width);
  g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

// Metre-scaled UVs for a BoxGeometry of size w x h x d (before transforms).
export function boxMetreUV(g, w, h, d) {
  const uv = g.attributes.uv;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z, 4 verts each.
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]);
    }
  }
  uv.needsUpdate = true;
  return g;
}

// ------------------------------------------------------------------ shader patches
// Wind sway for foliage. `height` = local height where the bend reaches `amount`
// metres, `base` = local y below which nothing moves. Works with InstancedMesh.
export function applyWind(mat, { amount = 0.15, height = 1, base = 0, speed = 1, lush = false, dryColor = 0xb59a5a, extra = null, key = '' } = {}) {
  const dry = new THREE.Color(dryColor);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time;
    sh.uniforms.uWind = U.wind;
    sh.uniforms.uDry = { value: dry };
    if (lush) lushUniforms(sh.uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime; uniform float uWind; varying float vLushW;
${lush ? GLSL_LUSH : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  float hh = max(0.0, transformed.y - ${base.toFixed(3)}) / ${height.toFixed(3)};
  float bend = hh * hh * ${amount.toFixed(3)} * uWind;
  float ph = dot(wp.xz, vec2(0.21, 0.17));
  float t = uTime * ${speed.toFixed(3)};
  vec2 sway = vec2(sin(t * 1.7 + ph) + 0.45 * sin(t * 3.7 + ph * 2.3), 0.6 * cos(t * 1.3 + ph * 1.7) + 0.3 * sin(t * 4.1 + ph));
  transformed.xz += sway * bend;
  transformed.y -= dot(sway, sway) * bend * 0.12;
  ${lush ? 'vLushW = o_zoneLush(wp.xz);' : 'vLushW = 1.0;'}
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uDry; varying float vLushW;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.92, 0.8, 0.6) + uDry * 0.25, diffuseColor.rgb, vLushW);`);
    if (extra) extra(sh);
  };
  mat.customProgramCacheKey = () => `wind-${amount}-${height}-${base}-${speed}-${lush}-${key}`;
  return mat;
}

// Depth material for alpha-tested swaying foliage so shadows match the leaves.
export function windDepth(map, opts) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
  const o = { ...opts, lush: false };
  d.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time;
    sh.uniforms.uWind = U.wind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  float hh = max(0.0, transformed.y - ${(o.base || 0).toFixed(3)}) / ${(o.height || 1).toFixed(3)};
  float bend = hh * hh * ${(o.amount ?? 0.15).toFixed(3)} * uWind;
  float ph = dot(wp.xz, vec2(0.21, 0.17));
  float t = uTime * ${(o.speed || 1).toFixed(3)};
  vec2 sway = vec2(sin(t * 1.7 + ph) + 0.45 * sin(t * 3.7 + ph * 2.3), 0.6 * cos(t * 1.3 + ph * 1.7) + 0.3 * sin(t * 4.1 + ph));
  transformed.xz += sway * bend;
}`);
  };
  d.customProgramCacheKey = () => `winddepth-${JSON.stringify(o)}`;
  return d;
}

// ------------------------------------------------------------------ canvas textures
const texCache = new Map();
function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
function tex(c, { color = true, repeat = 0 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.repeat.set(1 / repeat, 1 / repeat);
  return t;
}
function heightToNormal(hc, strength = 2) {
  const n = hc.width;
  const src = hc.getContext('2d').getImageData(0, 0, n, n).data;
  const [c, g] = canvas(n);
  const out = g.createImageData(n, n);
  const H = (x, y) => src[(((y + n) % n) * n + ((x + n) % n)) * 4] / 255;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength;
    const dy = (H(x, y - 1) - H(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    out.data[i] = ((dx / l) * 0.5 + 0.5) * 255;
    out.data[i + 1] = ((-dy / l) * 0.5 + 0.5) * 255;
    out.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
    out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0);
  return c;
}
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

// Lawn albedo + normal (tiles every `metres`).
export function grassTextures() {
  if (texCache.has('grass')) return texCache.get('grass');
  const n = 512, R = rand(77);
  const [ac, a] = canvas(n), [hc, h] = canvas(n);
  a.fillStyle = hsl(96, 38, 30); a.fillRect(0, 0, n, n);
  h.fillStyle = '#404040'; h.fillRect(0, 0, n, n);
  for (let i = 0; i < 260; i++) {
    a.fillStyle = hsl(80 + R() * 30, 30 + R() * 20, 24 + R() * 14, 0.25);
    a.beginPath(); a.arc(R() * n, R() * n, 8 + R() * 40, 0, 7); a.fill();
  }
  for (let i = 0; i < 16000; i++) {
    const x = R() * n, y = R() * n, len = 5 + R() * 12, ang = -Math.PI / 2 + (R() - 0.5) * 1.1;
    const l = 26 + R() * 34;
    a.strokeStyle = hsl(78 + R() * 34, 35 + R() * 25, l, 0.85);
    a.lineWidth = 0.8 + R() * 1.2;
    const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
    for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) {
      a.beginPath(); a.moveTo(x + ox, y + oy); a.lineTo(ex + ox, ey + oy); a.stroke();
    }
    h.strokeStyle = `rgba(255,255,255,${0.2 + R() * 0.4})`; h.lineWidth = 1;
    h.beginPath(); h.moveTo(x, y); h.lineTo(ex, ey); h.stroke();
  }
  const out = { map: tex(ac), normalMap: tex(heightToNormal(hc, 3), { color: false }) };
  texCache.set('grass', out);
  return out;
}

// Loose gravel (albedo, normal, roughness).
export function gravelTextures(base = [38, 12, 66]) {
  const key = `gravel-${base}`;
  if (texCache.has(key)) return texCache.get(key);
  const n = 512, R = rand(31);
  const [ac, a] = canvas(n), [hc, h] = canvas(n), [rc, r] = canvas(n);
  a.fillStyle = hsl(base[0], base[1], base[2] - 18); a.fillRect(0, 0, n, n);
  h.fillStyle = '#000'; h.fillRect(0, 0, n, n);
  r.fillStyle = '#e0e0e0'; r.fillRect(0, 0, n, n);
  for (let i = 0; i < 5200; i++) {
    const x = R() * n, y = R() * n, s = 2 + R() * 6, rot = R() * 3;
    const l = base[2] - 14 + R() * 28;
    for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) {
      a.save(); a.translate(x + ox, y + oy); a.rotate(rot);
      a.fillStyle = hsl(base[0] + (R() - 0.5) * 16, base[1] + R() * 8, l);
      a.beginPath(); a.ellipse(0, 0, s, s * (0.6 + R() * 0.4), 0, 0, 7); a.fill();
      a.restore();
      const g = h.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
      g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      h.fillStyle = g; h.beginPath(); h.arc(x + ox, y + oy, s, 0, 7); h.fill();
    }
    r.fillStyle = `rgba(${150 + R() * 80 | 0},${150 + R() * 80 | 0},${150 + R() * 80 | 0},0.6)`;
    r.beginPath(); r.arc(x, y, s * 0.6, 0, 7); r.fill();
  }
  const out = { map: tex(ac), normalMap: tex(heightToNormal(hc, 4), { color: false }), roughnessMap: tex(rc, { color: false }) };
  texCache.set(key, out);
  return out;
}

// Asphalt (albedo + normal + roughness).
export function asphaltTextures() {
  if (texCache.has('asphalt')) return texCache.get('asphalt');
  const n = 512, R = rand(5);
  const [ac, a] = canvas(n), [hc, h] = canvas(n), [rc, r] = canvas(n);
  a.fillStyle = '#34363a'; a.fillRect(0, 0, n, n);
  h.fillStyle = '#808080'; h.fillRect(0, 0, n, n);
  r.fillStyle = '#d8d8d8'; r.fillRect(0, 0, n, n);
  for (let i = 0; i < 300; i++) {
    a.fillStyle = `rgba(${R() > 0.5 ? 70 : 30},${R() > 0.5 ? 70 : 30},${R() > 0.5 ? 74 : 34},0.08)`;
    a.beginPath(); a.arc(R() * n, R() * n, 10 + R() * 60, 0, 7); a.fill();
  }
  for (let i = 0; i < 40000; i++) {
    const v = R() * 120 | 0, x = R() * n, y = R() * n;
    a.fillStyle = `rgba(${40 + v},${40 + v},${42 + v},${R() * 0.6})`; a.fillRect(x, y, 1.4, 1.4);
    h.fillStyle = `rgba(255,255,255,${R() * 0.5})`; h.fillRect(x, y, 1.5, 1.5);
  }
  for (let i = 0; i < 6; i++) { // tar seams
    r.strokeStyle = 'rgba(120,120,120,0.8)'; a.strokeStyle = 'rgba(20,20,22,0.5)'; a.lineWidth = r.lineWidth = 3;
    let x = R() * n, y = 0;
    a.beginPath(); a.moveTo(x, y);
    while (y < n) { x += (R() - 0.5) * 30; y += 20; a.lineTo(x, y); }
    a.stroke();
  }
  const out = { map: tex(ac), normalMap: tex(heightToNormal(hc, 1.5), { color: false }), roughnessMap: tex(rc, { color: false }) };
  texCache.set('asphalt', out);
  return out;
}

// Dense clipped hedge (albedo + normal), tile 1 m.
export function hedgeTextures() {
  if (texCache.has('hedge')) return texCache.get('hedge');
  const n = 512, R = rand(12);
  const [ac, a] = canvas(n), [hc, h] = canvas(n);
  a.fillStyle = hsl(104, 40, 12); a.fillRect(0, 0, n, n);
  h.fillStyle = '#000'; h.fillRect(0, 0, n, n);
  for (let i = 0; i < 4200; i++) {
    const x = R() * n, y = R() * n, s = 4 + R() * 7, rot = R() * 7, depth = R();
    for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) {
      a.save(); a.translate(x + ox, y + oy); a.rotate(rot);
      a.fillStyle = hsl(92 + R() * 24, 38 + R() * 22, 14 + depth * 26);
      a.beginPath(); a.ellipse(0, 0, s, s * 0.55, 0, 0, 7); a.fill();
      a.strokeStyle = hsl(90, 30, 10 + depth * 30, 0.5); a.lineWidth = 0.6;
      a.beginPath(); a.moveTo(-s, 0); a.lineTo(s, 0); a.stroke();
      a.restore();
      h.fillStyle = `rgba(255,255,255,${0.15 + depth * 0.6})`;
      h.beginPath(); h.ellipse(x + ox, y + oy, s, s * 0.55, rot, 0, 7); h.fill();
    }
  }
  const out = { map: tex(ac), normalMap: tex(heightToNormal(hc, 3), { color: false }) };
  texCache.set('hedge', out);
  return out;
}

// Foliage card textures with alpha: broad | needle | blossom | maple | reed | weed | ivy
export function leafTexture(kind = 'broad') {
  const key = `leaf-${kind}`;
  if (texCache.has(key)) return texCache.get(key);
  const n = 512, R = rand(kind.length * 131 + 7);
  const [c, g] = canvas(n);
  g.clearRect(0, 0, n, n);
  const leaf = (x, y, len, wid, ang, fill, rib = true) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = fill;
    g.beginPath(); g.moveTo(0, 0);
    g.quadraticCurveTo(wid, len * 0.4, 0, len);
    g.quadraticCurveTo(-wid, len * 0.4, 0, 0);
    g.fill();
    if (rib) { g.strokeStyle = 'rgba(30,50,20,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, len * 0.95); g.stroke(); }
    g.restore();
  };
  const twig = (x0, y0, x1, y1, w) => {
    g.strokeStyle = '#4a3a2a'; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (R() - 0.5) * 40, (y0 + y1) / 2, x1, y1); g.stroke();
  };
  if (kind === 'broad' || kind === 'blossom' || kind === 'ivy') {
    for (let b = 0; b < 7; b++) {
      const ang = -Math.PI / 2 + (b / 6 - 0.5) * 2.4;
      const x1 = n / 2 + Math.cos(ang) * n * 0.42, y1 = n * 0.95 + Math.sin(ang) * n * 0.75;
      twig(n / 2, n * 0.98, x1, y1, 3);
      const cnt = kind === 'blossom' ? 10 : 18;
      for (let i = 0; i < cnt; i++) {
        const t = 0.25 + R() * 0.8;
        const px = n / 2 + (x1 - n / 2) * t + (R() - 0.5) * 50, py = n * 0.98 + (y1 - n * 0.98) * t + (R() - 0.5) * 50;
        const l = 22 + R() * 30;
        leaf(px, py, kind === 'ivy' ? l * 0.8 : l * 1.15, l * (kind === 'ivy' ? 0.7 : 0.45), R() * 7, hsl(85 + R() * 30, 35 + R() * 25, 30 + R() * 34));
      }
      if (kind === 'blossom') {
        for (let i = 0; i < 26; i++) {
          const t = 0.2 + R() * 0.85;
          const px = n / 2 + (x1 - n / 2) * t + (R() - 0.5) * 60, py = n * 0.98 + (y1 - n * 0.98) * t + (R() - 0.5) * 60;
          const r0 = 7 + R() * 6;
          for (let k = 0; k < 5; k++) {
            const a0 = (k / 5) * Math.PI * 2 + R();
            g.fillStyle = hsl(335 + R() * 20, 55 + R() * 25, 78 + R() * 14);
            g.beginPath(); g.ellipse(px + Math.cos(a0) * r0 * 0.6, py + Math.sin(a0) * r0 * 0.6, r0 * 0.6, r0 * 0.4, a0, 0, 7); g.fill();
          }
          g.fillStyle = hsl(45, 80, 60); g.beginPath(); g.arc(px, py, 2, 0, 7); g.fill();
        }
      }
    }
  } else if (kind === 'maple') {
    for (let b = 0; b < 6; b++) {
      const ang = -Math.PI / 2 + (b / 5 - 0.5) * 2.2;
      const x1 = n / 2 + Math.cos(ang) * n * 0.42, y1 = n * 0.95 + Math.sin(ang) * n * 0.75;
      twig(n / 2, n * 0.98, x1, y1, 2.5);
      for (let i = 0; i < 16; i++) {
        const t = 0.25 + R() * 0.8;
        const px = n / 2 + (x1 - n / 2) * t + (R() - 0.5) * 50, py = n * 0.98 + (y1 - n * 0.98) * t + (R() - 0.5) * 50;
        const s = 16 + R() * 14, rot = R() * 7;
        g.save(); g.translate(px, py); g.rotate(rot);
        g.fillStyle = hsl(R() * 18, 55 + R() * 30, 30 + R() * 25);
        g.beginPath();
        for (let k = 0; k <= 14; k++) {
          const a0 = (k / 14) * Math.PI * 2, rr = s * (k % 2 ? 0.45 : 1);
          if (k) g.lineTo(Math.cos(a0) * rr, Math.sin(a0) * rr); else g.moveTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
        }
        g.fill(); g.restore();
      }
    }
  } else if (kind === 'needle') {
    for (let b = 0; b < 9; b++) {
      const y = n * (0.1 + b * 0.1), x0 = n / 2, x1 = n / 2 + (b % 2 ? 1 : -1) * n * (0.25 + R() * 0.2);
      twig(x0, y, x1, y + 30, 2.5);
      for (let i = 0; i < 70; i++) {
        const t = R(), px = x0 + (x1 - x0) * t, py = y + 30 * t;
        const a0 = R() * 7, l = 10 + R() * 14;
        g.strokeStyle = hsl(110 + R() * 30, 30 + R() * 20, 18 + R() * 22); g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a0) * l, py + Math.sin(a0) * l); g.stroke();
      }
    }
  } else if (kind === 'reed' || kind === 'weed') {
    for (let i = 0; i < (kind === 'reed' ? 40 : 60); i++) {
      const x = n * 0.1 + R() * n * 0.8, bend = (R() - 0.5) * 120, top = n * (0.02 + R() * 0.3);
      g.strokeStyle = kind === 'reed' ? hsl(70 + R() * 30, 30 + R() * 20, 30 + R() * 25) : hsl(45 + R() * 40, 25 + R() * 30, 30 + R() * 30);
      g.lineWidth = kind === 'reed' ? 3 + R() * 3 : 1.5 + R() * 2;
      g.beginPath(); g.moveTo(x, n); g.quadraticCurveTo(x, (n + top) / 2, x + bend, top); g.stroke();
      if (kind === 'reed' && R() < 0.35) { // cattail head
        g.fillStyle = hsl(25, 45, 22); g.beginPath(); g.ellipse(x + bend * 0.92, top + 30, 5, 22, 0, 0, 7); g.fill();
      }
      if (kind === 'weed' && R() < 0.5) {
        g.fillStyle = hsl(40 + R() * 20, 40, 60); g.beginPath(); g.ellipse(x + bend, top, 4, 14, 0, 0, 7); g.fill();
      }
    }
  }
  const t = tex(c);
  texCache.set(key, t);
  return t;
}

// Alpha-tested, double sided foliage material with wind + shadow-matched depth.
const leafMats = new Map();
export function foliageMaterial(kind, color, wind = {}, { lush = true, emissive = 0x000000 } = {}) {
  const key = `${kind}-${new THREE.Color(color).getHexString()}-${JSON.stringify(wind)}-${lush}`;
  if (leafMats.has(key)) return leafMats.get(key);
  const map = leafTexture(kind);
  const m = new THREE.MeshStandardMaterial({
    color, map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.78, metalness: 0, emissive,
  });
  applyWind(m, { ...wind, lush });
  m.userData.depth = windDepth(map, wind);
  leafMats.set(key, m);
  return m;
}

// Canopy of crossed leaf cards distributed inside one or more ellipsoids.
// Normals point away from the cluster centres (soft volumetric shading).
export function cardCanopy(R, clusters, { cards = 60, size = [1.2, 1.8], normalBlend = 0.8 } = {}) {
  const geos = [];
  for (const cl of clusters) {
    const count = Math.round(cards * (cl.weight ?? 1));
    for (let i = 0; i < count; i++) {
      let px, py, pz;
      do { px = R() * 2 - 1; py = R() * 2 - 1; pz = R() * 2 - 1; } while (px * px + py * py + pz * pz > 1);
      const s = size[0] + R() * (size[1] - size[0]);
      const q = new THREE.PlaneGeometry(s, s);
      q.rotateX((R() - 0.5) * 1.6); q.rotateY(R() * Math.PI * 2); q.rotateZ((R() - 0.5) * 1.2);
      q.translate(cl.x + px * cl.rx, cl.y + py * cl.ry, cl.z + pz * cl.rz);
      const p = q.attributes.position, nn = q.attributes.normal;
      for (let k = 0; k < p.count; k++) {
        const dx = (p.getX(k) - cl.x) / cl.rx, dy = (p.getY(k) - cl.y) / cl.ry + 0.3, dz = (p.getZ(k) - cl.z) / cl.rz;
        const l = Math.hypot(dx, dy, dz) || 1;
        const bx = THREE.MathUtils.lerp(nn.getX(k), dx / l, normalBlend);
        const by = THREE.MathUtils.lerp(nn.getY(k), dy / l, normalBlend);
        const bz = THREE.MathUtils.lerp(nn.getZ(k), dz / l, normalBlend);
        const bl = Math.hypot(bx, by, bz) || 1;
        nn.setXYZ(k, bx / bl, by / bl, bz / bl);
      }
      geos.push(q);
    }
  }
  return merge(geos);
}

// Fills an InstancedMesh from an array of {x, y, z, s, ry, sy?, color?}.
export function fillInstances(im, items, colorFn) {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  items.forEach((it, i) => {
    q.setFromAxisAngle(up, it.ry || 0);
    if (it.tilt) q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(it.tilt[0], 0, it.tilt[1])));
    p.set(it.x, it.y, it.z);
    s.set(it.s * (it.sx || 1), it.s * (it.sy || 1), it.s * (it.sx || 1));
    m4.compose(p, q, s);
    im.setMatrixAt(i, m4);
    if (colorFn) im.setColorAt(i, c.set(colorFn(it, i)));
  });
  im.count = items.length;
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  im.computeBoundingBox?.();
  return im;
}
