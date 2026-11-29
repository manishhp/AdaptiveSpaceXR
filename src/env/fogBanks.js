// Low fog banks drifting over the river: a few stacked horizontal layers with
// animated fbm density, lit by the sky. Dense at dawn and in fog weather.
import * as THREE from 'three';
import { outdoor as OUT } from '../world/zones.js';

const vert = /* glsl */`
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const frag = /* glsl */`
uniform float uTime;
uniform float uDensity;
uniform float uLayer;
uniform vec3 uColor;
uniform vec3 uCam;
uniform vec2 uRiver; // zCenter, half width of the fog band
varying vec3 vWorld;
float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), u.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), u.x), u.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
void main() {
  vec2 p = vWorld.xz * 0.045 + vec2(uTime * 0.012, uTime * 0.004) + uLayer * 3.7;
  float n = fbm(p + fbm(p * 1.7 - uTime * 0.01) * 0.8);
  float band = 1.0 - smoothstep(uRiver.y * 0.55, uRiver.y, abs(vWorld.z - uRiver.x));
  float d = smoothstep(0.35, 0.85, n) * band * uDensity;
  // fade when the camera is right at the layer (hides the plane edge)
  float dy = abs(uCam.y - vWorld.y);
  d *= smoothstep(0.2, 2.5, dy + length(uCam.xz - vWorld.xz) * 0.05);
  d *= 1.0 - smoothstep(250.0, 420.0, length(uCam.xz - vWorld.xz));
  if (d < 0.004) discard;
  gl_FragColor = vec4(uColor, d * 0.55);
}`;

export function createFogBanks(ctx) {
  const group = new THREE.Group();
  group.name = 'river-fog';
  const mats = [];
  const LAYERS = [-0.55, 0.15, 0.9, 1.7];
  const r = OUT.river;
  LAYERS.forEach((y, i) => {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uDensity: { value: 0 }, uLayer: { value: i },
        uColor: { value: new THREE.Color(0.7, 0.72, 0.75) }, uCam: { value: new THREE.Vector3() },
        uRiver: { value: new THREE.Vector2(r.zCenter, r.halfWidth + 9) },
      },
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, fog: true,
      side: THREE.DoubleSide,
    });
    m.fog = false;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(900, (r.halfWidth + 9) * 2).rotateX(-Math.PI / 2), m);
    plane.position.set(20, r.waterY + 0.4 + y, r.zCenter);
    plane.renderOrder = 3;
    plane.frustumCulled = false;
    plane.userData.noAO = true;
    plane.raycast = () => {};
    group.add(plane);
    mats.push(m);
  });
  ctx.scene.add(group);
  let t = 0;
  return {
    update(dt, density, color, cam) {
      t += dt;
      group.visible = density > 0.01;
      if (!group.visible) return;
      group.position.x = Math.round(cam.x / 50) * 50; // follow along the endless river
      mats.forEach((m, i) => {
        m.uniforms.uTime.value = t;
        m.uniforms.uDensity.value = density * (1 - i * 0.17);
        m.uniforms.uColor.value.copy(color);
        m.uniforms.uCam.value.copy(cam);
      });
    },
  };
}
