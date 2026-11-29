// Dust motes drifting in the sunbeams of the indoor rooms. Fully GPU-animated.
// Each mote is linked to one of its room's exterior windows; the vertex shader
// casts a ray towards the sun and lights the mote only where that ray leaves
// through the window, so motes glow inside real sunbeams. Motes fade as the
// room is renovated (ctx.progress.roomProgress).
import * as THREE from 'three';
import { rooms, openings, LEVEL_Y } from './zones.js';
import { rand } from '../render/matlib.js';

const vert = /* glsl */`
attribute vec4 aSeed;
attribute vec4 aWin;   // axis (0: x-plane, 1: z-plane), plane value, outward sign, unused
attribute vec4 aRect;  // a0, a1 along the wall, y0, y1
uniform float uTime;
uniform vec3 uSunDir;
uniform float uSun;
uniform float uScale;
uniform float uSize;
varying float vBright;
void main() {
  vec3 p = position;
  float s = aSeed.x * 100.0;
  p.x += sin(uTime * 0.13 + s) * 0.22 + sin(uTime * 0.31 + s * 2.1) * 0.05;
  p.y += sin(uTime * 0.09 + s * 1.7) * 0.16;
  p.z += cos(uTime * 0.11 + s * 0.6) * 0.22;
  float beam = 0.0;
  bool zAxis = aWin.x > 0.5;
  float sd = zAxis ? uSunDir.z : uSunDir.x;
  float pv = zAxis ? p.z : p.x;
  if (uSunDir.y > 0.02 && sd * aWin.z > 0.02) {
    float t = (aWin.y - pv) / sd;
    if (t > 0.0) {
      vec3 hit = p + uSunDir * t;
      float along = zAxis ? hit.x : hit.z;
      float inA = smoothstep(aRect.x, aRect.x + 0.12, along) * (1.0 - smoothstep(aRect.y - 0.12, aRect.y, along));
      float inY = smoothstep(aRect.z, aRect.z + 0.12, hit.y) * (1.0 - smoothstep(aRect.w - 0.12, aRect.w, hit.y));
      beam = inA * inY;
    }
  }
  vBright = (0.05 + beam * 1.4) * uSun * (0.5 + 0.5 * aSeed.z) * (0.75 + 0.25 * sin(uTime * 0.7 + s));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * (0.6 + aSeed.w * 0.8) * uScale / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}`;

const frag = /* glsl */`
uniform vec3 uColor;
uniform float uFade;
varying float vBright;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.0, 1.0, r)) * vBright * uFade;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor * a, a);
}`;

const OUTWARD = { 'z=24': 1, 'z=0': -1, 'x=0': -1, 'x=40': 1, 'z=5': -1 };

function windowsOf(r) {
  const top = r.ceil ?? (LEVEL_Y[r.level] + 3.6);
  const bottom = LEVEL_Y[r.level];
  const out = [];
  for (const op of openings) {
    if (!['window', 'glasswall', 'slide', 'double'].includes(op.kind) || !(op.wall in OUTWARD)) continue;
    if (op.y0 < bottom - 0.1 || op.y0 >= top) continue;
    const [axis, v] = op.wall.split('=');
    const val = Number(v);
    const onWall = axis === 'z' ? (val === r.z0 || val === r.z1) : (val === r.x0 || val === r.x1);
    if (!onWall) continue;
    const lo = axis === 'z' ? r.x0 : r.z0, hi = axis === 'z' ? r.x1 : r.z1;
    if (op.at < lo || op.at > hi) continue;
    out.push({ zAxis: axis === 'z', val, sign: OUTWARD[op.wall], a0: op.at - op.w / 2, a1: op.at + op.w / 2, y0: op.y0, y1: op.y1, area: op.w * (op.y1 - op.y0) });
  }
  return out;
}

export function createDust(ctx) {
  const R = rand(7);
  const group = new THREE.Group();
  group.name = 'dust';
  const items = [];
  const shared = {
    uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSun: { value: 0 },
    uScale: { value: 800 }, uSize: { value: 0.011 }, uColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
  };
  let perRoom = ctx.quality === 'low' ? 200 : 520;

  function build() {
    for (const it of items) { group.remove(it.points); it.points.geometry.dispose(); it.points.material.dispose(); }
    items.length = 0;
    for (const r of rooms) {
      if (r.outdoor) continue;
      const wins = windowsOf(r);
      if (!wins.length) continue;
      const total = wins.reduce((s, w) => s + w.area, 0);
      const y0 = LEVEL_Y[r.level] + 0.25, y1 = Math.min((r.ceil ?? LEVEL_Y[r.level] + 3.6) - 0.3, LEVEL_Y[r.level] + 4.5);
      const pos = new Float32Array(perRoom * 3), seed = new Float32Array(perRoom * 4);
      const win = new Float32Array(perRoom * 4), rect = new Float32Array(perRoom * 4);
      for (let i = 0; i < perRoom; i++) {
        pos[i * 3] = r.x0 + 0.3 + R() * (r.x1 - r.x0 - 0.6);
        pos[i * 3 + 1] = y0 + R() * (y1 - y0);
        pos[i * 3 + 2] = r.z0 + 0.3 + R() * (r.z1 - r.z0 - 0.6);
        for (let k = 0; k < 4; k++) seed[i * 4 + k] = R();
        let pick = R() * total, w = wins[0];
        for (const c of wins) { pick -= c.area; if (pick <= 0) { w = c; break; } }
        win.set([w.zAxis ? 1 : 0, w.val, w.sign, 0], i * 4);
        rect.set([w.a0, w.a1, w.y0, w.y1], i * 4);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
      geo.setAttribute('aWin', new THREE.BufferAttribute(win, 4));
      geo.setAttribute('aRect', new THREE.BufferAttribute(rect, 4));
      const mat = new THREE.ShaderMaterial({
        uniforms: { ...shared, uFade: { value: 1 } }, vertexShader: vert, fragmentShader: frag,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      points.userData.noAO = true;
      group.add(points);
      items.push({ room: r, points, mat, fade: 1 });
    }
  }
  build();
  ctx.scene.add(group);

  let fadeT = 0;
  const cam = new THREE.Vector3();
  return {
    group,
    setQuality(q) {
      const n = q === 'low' ? 200 : 520;
      if (n !== perRoom) { perRoom = n; build(); }
    },
    // sun: 0..1 strength of direct sunlight (daylight x weather)
    update(dt, sunDir, sun) {
      shared.uTime.value += dt;
      shared.uSunDir.value.copy(sunDir);
      shared.uSun.value = sun;
      const r = ctx.renderer;
      shared.uScale.value = (r.domElement.height) / (2 * Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov) / 2));
      ctx.camera.getWorldPosition(cam);
      fadeT -= dt;
      const refresh = fadeT <= 0;
      if (refresh) fadeT = 1;
      for (const it of items) {
        const rm = it.room;
        const dx = Math.max(rm.x0 - cam.x, 0, cam.x - rm.x1), dz = Math.max(rm.z0 - cam.z, 0, cam.z - rm.z1);
        const dy = Math.abs(cam.y - (LEVEL_Y[rm.level] + 1.5));
        it.points.visible = sun > 0.01 && dx + dz < 8 && dy < 5;
        if (refresh) {
          const p = ctx.progress?.roomProgress?.(rm.id);
          it.fade = 1 - 0.85 * (Number.isFinite(p) ? Math.min(1, Math.max(0, p)) : 0);
        }
        it.mat.uniforms.uFade.value += (it.fade - it.mat.uniforms.uFade.value) * Math.min(1, dt * 2);
      }
    },
  };
}
