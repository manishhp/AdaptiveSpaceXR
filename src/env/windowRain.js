// Rain on the window glass: an overlay pass on every glazed opening with
// procedural static beads (two scales) and drops running down with trails.
// Uses world-space coordinates so it needs no UVs. Targets the meshes in
// ctx.house.windows when SHELL provides them (array of Mesh / { mesh }),
// otherwise builds thin overlay planes from zones.js openings.
import * as THREE from 'three';
import { openings } from '../world/zones.js';

const vert = /* glsl */`
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const frag = /* glsl */`
uniform float uTime;
uniform float uWet;
uniform float uRain;
uniform vec3 uSky;
varying vec3 vWorld;
varying vec3 vNormalW;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n)); }

// static beads: returns (mask, rim)
vec2 beads(vec2 uv, float density) {
  vec2 id = floor(uv), f = fract(uv) - 0.5;
  vec2 r = h22(id);
  if (r.x > density) return vec2(0.0);
  vec2 c = (r - 0.5) * 0.6;
  float rad = 0.12 + 0.2 * h21(id + 7.0);
  float d = length((f - c) * vec2(1.0, 0.85)) / rad;
  float m = (1.0 - smoothstep(0.75, 1.0, d));
  return vec2(m, m * smoothstep(0.35, 1.0, d));
}

// running drops in columns with a bead trail
vec2 runners(vec2 uv, float t, float amount) {
  vec2 col = vec2(uv.x * 2.2, uv.y * 0.45);
  float id = floor(col.x);
  float r = h21(vec2(id, 3.1));
  if (r > amount) return vec2(0.0);
  float fx = fract(col.x) - 0.5;
  float speed = 0.18 + r * 0.35;
  float y = fract(col.y + t * speed + r * 13.0);
  float wob = sin(col.y * 9.0 + r * 6.0) * 0.08;
  float dx = (fx - wob) * 2.6;
  float head = length(vec2(dx, (y - 0.12) * 2.4));
  float m = (1.0 - smoothstep(0.2, 0.34, head));
  float trail = (1.0 - smoothstep(0.0, 0.12, abs(dx))) * smoothstep(0.12, 1.0, y) * (1.0 - smoothstep(0.6, 1.0, y)) * 0.45;
  float tb = fract(col.y * 9.0);
  trail *= (1.0 - smoothstep(0.1, 0.5, abs(tb - 0.5)));
  return vec2(max(m, trail), m * smoothstep(0.12, 0.34, head));
}

void main() {
  if (uWet < 0.005) discard;
  vec3 n = abs(vNormalW);
  vec2 uv = (n.x > n.z) ? vec2(vWorld.z, vWorld.y) : vec2(vWorld.x, vWorld.y);
  vec2 b1 = beads(uv * 14.0, uWet * 0.75);
  vec2 b2 = beads(uv * 31.0 + 17.0, uWet * 0.85);
  vec2 run = runners(uv * vec2(6.0, 4.0), uTime, uRain * 0.7);
  float mask = max(max(b1.x, b2.x * 0.8), run.x);
  float rim = max(max(b1.y, b2.y), run.y);
  float a = mask * 0.42 + rim * 0.38 + uWet * 0.035;
  vec3 col = uSky * (0.55 + rim * 1.4) + vec3(0.04);
  gl_FragColor = vec4(col, clamp(a * uWet, 0.0, 0.85));
}`;

export function createWindowRain(ctx) {
  const uniforms = {
    uTime: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 },
    uSky: { value: new THREE.Color(0.6, 0.65, 0.7) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const fallback = new THREE.Group();
  fallback.name = 'window-rain';
  let overlays = [];
  let source = null; // the ctx.house.windows array we attached to
  let built = false;

  function clear() {
    for (const o of overlays) o.parent?.remove(o);
    overlays = [];
    fallback.parent?.remove(fallback);
    fallback.clear();
  }

  function meshesOf(list) {
    const out = [];
    for (const it of list) {
      const obj = it?.isObject3D ? it : it?.mesh;
      if (!obj) continue;
      obj.traverse?.((m) => { if (m.isMesh && m.geometry) out.push(m); });
    }
    return out;
  }

  function build() {
    clear();
    built = true;
    const list = ctx.house?.windows;
    if (Array.isArray(list) && list.length) {
      source = list;
      source._len = list.length;
      for (const m of meshesOf(list)) {
        const o = new THREE.Mesh(m.geometry, material);
        o.renderOrder = 6;
        o.userData.noAO = true;
        o.raycast = () => {};
        m.add(o);
        overlays.push(o);
      }
      if (overlays.length) return;
    }
    source = null;
    // Fallback: overlay planes just outside the exterior glazing.
    const OUTWARD = { 'z=24': [0, 1], 'z=0': [0, -1], 'x=0': [-1, 0], 'x=40': [1, 0], 'z=5': [0, -1] };
    for (const op of openings) {
      if (!['window', 'glasswall', 'slide'].includes(op.kind)) continue;
      const side = OUTWARD[op.wall];
      if (!side) continue;
      const [axis, val] = op.wall.split('=');
      const v = Number(val);
      const h = op.y1 - op.y0;
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(op.w, h), material);
      const off = op.wall === 'z=5' ? 0.1 : 0.17;
      if (axis === 'z') {
        plane.position.set(op.at, (op.y0 + op.y1) / 2, v + side[1] * off);
      } else {
        plane.position.set(v + side[0] * off, (op.y0 + op.y1) / 2, op.at);
        plane.rotation.y = Math.PI / 2;
      }
      plane.renderOrder = 6;
      plane.userData.noAO = true;
      plane.raycast = () => {};
      fallback.add(plane);
    }
    ctx.scene.add(fallback);
  }

  let checkT = 0;
  return {
    update(dt, wet, rain, skyColor) {
      uniforms.uTime.value += dt;
      uniforms.uWet.value = wet;
      uniforms.uRain.value = rain;
      uniforms.uSky.value.copy(skyColor);
      const visible = wet > 0.005;
      fallback.visible = visible;
      for (const o of overlays) o.visible = visible;
      if (!visible) return;
      checkT -= dt;
      if (!built) { build(); checkT = 2; return; }
      if (checkT <= 0) {
        checkT = 2;
        const list = ctx.house?.windows;
        const changed = Array.isArray(list) && list.length && (list !== source || list.length !== source._len);
        const detached = overlays.some((o) => !o.parent || !isInScene(o));
        if (changed || detached) build();
      }
    },
  };

  function isInScene(o) {
    let p = o;
    while (p.parent) p = p.parent;
    return p === ctx.scene;
  }
}
