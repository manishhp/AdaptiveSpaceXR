// GPU rain: instanced velocity-aligned streaks in a world-anchored box that
// wraps around the camera (drops do not swim when you move), masked out inside
// the house volume so it never rains indoors but is visible through windows.
// Plus ripple splashes on the ground / river / balcony deck near the camera.
import * as THREE from 'three';
import { HOUSE, LEVEL_Y, ROOF_TOP, outdoor as OUT } from '../world/zones.js';

const streakVert = /* glsl */`
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;
uniform float uFall;
uniform float uFallOff; // CPU-integrated fall distance
uniform vec2 uDrift;    // CPU-integrated wind drift
uniform vec2 uWind;
uniform float uLen;
uniform float uWidth;
uniform vec4 uHouse;   // x0, x1, z0, z1
uniform vec3 uRoof;    // main roof y, low roof y (x >= 24 or rear lobby), split x
varying float vAlpha;
varying vec2 vQuad;

void main() {
  float speed = uFall * (0.8 + 0.4 * aSeed.w);
  vec3 vel = vec3(uWind.x, -speed, uWind.y);
  vec3 lo = uCam - uBox * 0.5;
  vec3 p;
  p.y = lo.y + mod(aSeed.y * uBox.y - uFallOff * (0.8 + 0.4 * aSeed.w) - lo.y, uBox.y);
  vec2 drift = uDrift;
  p.xz = lo.xz + mod(aSeed.xz * uBox.xz + drift - lo.xz, uBox.xz);

  // house mask: no rain under the roof / balcony deck
  float roofY = (p.x >= uRoof.z || (p.z < 5.0 && p.x > 16.0)) ? uRoof.y : uRoof.x;
  bool inside = p.x > uHouse.x && p.x < uHouse.y && p.z > uHouse.z && p.z < uHouse.w && p.y < roofY;

  vec3 axis = normalize(vel);
  vec3 toCam = uCam - p;
  float dist = length(toCam);
  vec3 side = normalize(cross(axis, toCam / max(dist, 1e-3)));
  float w = uWidth * (1.0 + dist * 0.045);
  vec3 wp = p + side * position.x * w - axis * position.y * uLen * (0.7 + 0.6 * aSeed.w);
  vQuad = position.xy;
  float edge = min(min(p.x - lo.x, lo.x + uBox.x - p.x), min(p.z - lo.z, lo.z + uBox.z - p.z));
  vAlpha = smoothstep(0.4, 1.4, dist) * (1.0 - smoothstep(uBox.x * 0.32, uBox.x * 0.5, dist)) * smoothstep(0.0, 2.0, edge) * (0.55 + 0.45 * aSeed.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  if (inside) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const streakFrag = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity;
varying float vAlpha;
varying vec2 vQuad;
void main() {
  float across = 1.0 - abs(vQuad.x) * 2.0;
  float along = 1.0 - vQuad.y;
  float a = across * across * (0.25 + 0.75 * along) * vAlpha * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`;

const splashVert = /* glsl */`
attribute vec4 aSplash; // x, y, z, start time
uniform float uTime;
uniform float uLife;
varying vec2 vUv;
varying float vT;
void main() {
  float t = clamp((uTime - aSplash.w) / uLife, 0.0, 1.0);
  vT = t;
  vUv = position.xz;
  float size = 0.06 + t * 0.22;
  vec3 wp = aSplash.xyz + vec3(position.x * size, 0.012, position.z * size);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  if (t >= 1.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const splashFrag = /* glsl */`
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying float vT;
void main() {
  float r = length(vUv) * 2.0;
  float ring = (1.0 - smoothstep(0.0, 0.12, abs(r - 0.82))) ;
  float core = (1.0 - smoothstep(0.0, 0.35, r)) * (1.0 - smoothstep(0.0, 0.25, vT));
  float a = (ring * (1.0 - vT) + core) * uOpacity;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`;

export function createRain(ctx) {
  const MAX = 14000;
  const box = new THREE.Vector3(34, 20, 34);

  const quad = new THREE.InstancedBufferGeometry();
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(MAX * 4);
  for (let i = 0; i < MAX * 4; i++) seeds[i] = Math.random();
  quad.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  quad.instanceCount = 0;

  const streakU = {
    uTime: { value: 0 },
    uCam: { value: new THREE.Vector3() },
    uBox: { value: box },
    uFall: { value: 9.5 },
    uFallOff: { value: 0 },
    uDrift: { value: new THREE.Vector2() },
    uWind: { value: new THREE.Vector2(0.8, 0.3) },
    uLen: { value: 0.55 },
    uWidth: { value: 0.0065 },
    uHouse: { value: new THREE.Vector4(HOUSE.x0 - 0.35, HOUSE.x1 + 0.35, HOUSE.z0 - 0.35, HOUSE.z1 + 0.35) },
    uRoof: { value: new THREE.Vector3(ROOF_TOP + 0.4, LEVEL_Y[1] + 0.05, 24) },
    uColor: { value: new THREE.Color(0.6, 0.65, 0.72) },
    uOpacity: { value: 0.32 },
  };
  const streaks = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    uniforms: streakU, vertexShader: streakVert, fragmentShader: streakFrag,
    transparent: true, depthWrite: false, fog: false,
  }));
  streaks.frustumCulled = false;
  streaks.renderOrder = 5;
  streaks.userData.noAO = true;
  streaks.name = 'rain';

  // ------------------------------------------------------------- splashes
  const NS = 260;
  const sgeo = new THREE.InstancedBufferGeometry();
  sgeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
  sgeo.setIndex([0, 2, 1, 0, 3, 2]);
  const sdata = new Float32Array(NS * 4);
  for (let i = 0; i < NS; i++) sdata[i * 4 + 3] = -100;
  const sattr = new THREE.InstancedBufferAttribute(sdata, 4);
  sattr.setUsage(THREE.DynamicDrawUsage);
  sgeo.setAttribute('aSplash', sattr);
  sgeo.instanceCount = NS;
  const LIFE = 0.42;
  const splashU = {
    uTime: { value: 0 }, uLife: { value: LIFE },
    uColor: { value: new THREE.Color(0.75, 0.8, 0.86) }, uOpacity: { value: 0 },
  };
  const splashes = new THREE.Mesh(sgeo, new THREE.ShaderMaterial({
    uniforms: splashU, vertexShader: splashVert, fragmentShader: splashFrag,
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
  }));
  splashes.frustumCulled = false;
  splashes.renderOrder = 4;
  splashes.userData.noAO = true;
  splashes.visible = false;

  const group = new THREE.Group();
  group.name = 'rain-fx';
  group.add(streaks, splashes);
  ctx.scene.add(group);

  let time = 0;
  let maxCount = 12000;
  let splashAcc = 0;
  let next = 0;
  const river = OUT.river;

  function groundY(x, z, camY) {
    const inHouse = x > HOUSE.x0 - 0.2 && x < HOUSE.x1 + 0.2 && z > HOUSE.z0 - 0.2 && z < HOUSE.z1 + 0.2;
    if (inHouse) {
      // only the open balcony deck gets splashes, and only when you are up there
      if (x >= 24.2 && camY > LEVEL_Y[1] - 0.5) return LEVEL_Y[1];
      return null;
    }
    let y = ctx.ground?.heightAt ? ctx.ground.heightAt(x, z, camY + 1.5) : 0;
    if (z < river.zCenter + river.halfWidth && z > river.zCenter - river.halfWidth) y = Math.max(y, river.waterY);
    if (!Number.isFinite(y) || Math.abs(y - camY) > 12) return null;
    return y;
  }

  return {
    group,
    setQuality(q) { maxCount = q === 'high' ? 12000 : 4500; },
    update(dt, camPos, rain, wind, color) {
      time += dt;
      streakU.uTime.value = time;
      streakU.uCam.value.copy(camPos);
      const n = Math.round(maxCount * Math.min(1, rain * 1.05));
      quad.instanceCount = n;
      streaks.visible = n > 20;
      streakU.uWind.value.set(0.4 + wind * 3.2, 0.15 + wind * 1.2);
      streakU.uFall.value = 8.5 + rain * 3;
      streakU.uFallOff.value = (streakU.uFallOff.value + streakU.uFall.value * dt);
      streakU.uDrift.value.addScaledVector(streakU.uWind.value, dt);
      streakU.uLen.value = 0.38 + rain * 0.35;
      streakU.uOpacity.value = 0.18 + rain * 0.22;
      streakU.uColor.value.copy(color);
      splashU.uColor.value.copy(color).multiplyScalar(1.15);

      splashU.uTime.value = time;
      splashes.visible = rain > 0.03;
      splashU.uOpacity.value = Math.min(0.55, rain * 0.9);
      if (!splashes.visible) return;
      splashAcc += dt * rain * 700;
      let spawned = 0;
      while (splashAcc >= 1 && spawned < 40) {
        splashAcc -= 1;
        spawned++;
        const a = Math.random() * Math.PI * 2, r = 0.8 + Math.sqrt(Math.random()) * 11;
        const x = camPos.x + Math.cos(a) * r, z = camPos.z + Math.sin(a) * r;
        const y = groundY(x, z, camPos.y - 1.6);
        if (y === null) continue;
        const i = next++ % NS;
        sdata[i * 4] = x; sdata[i * 4 + 1] = y; sdata[i * 4 + 2] = z; sdata[i * 4 + 3] = time - Math.random() * 0.05;
      }
      if (splashAcc > 40) splashAcc = 0;
      if (spawned) sattr.needsUpdate = true;
    },
  };
}
