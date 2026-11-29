// Procedural sky dome: analytic day gradient with Mie sun glow, sun disc with
// limb darkening, moon, rotating star field and Milky Way at night, animated
// fbm cloud layer lit from the sun (cover / darkness driven by the weather),
// lightning flash and horizon haze that meets scene.fog seamlessly.
// The same material renders the visible dome and the PMREM environment.
import * as THREE from 'three';

const vertexShader = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */`
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunColor;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
uniform vec3 uFogColor;
uniform float uSunDisc;
uniform float uSunGlow;
uniform float uTime;
uniform float uCover;
uniform float uCloudDark;
uniform float uStars;
uniform float uMoon;
uniform float uHaze;
uniform float uFlash;
uniform mat3 uStarRot;
uniform vec2 uWind;
varying vec3 vDir;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < CLOUD_OCTAVES; i++) { s += a * vnoise(p); p = m * p; a *= 0.5; }
  return s;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float hp = max(h, 0.0);

  // ---- base gradient (a little brighter and paler towards the horizon)
  vec3 sky = mix(uHorizon, uZenith, pow(hp, 0.42));
  if (h < 0.0) sky = mix(uHorizon, uGround, clamp(-h * 5.0, 0.0, 1.0));

  float sd = dot(d, uSunDir);
  float sdp = max(sd, 0.0);
  // Mie forward scattering around the sun, wider when the sun is low
  float low = 1.0 - clamp(uSunDir.y * 3.0, 0.0, 1.0);
  vec3 glow = uSunColor * (pow(sdp, 5.0) * (0.12 + 0.35 * low) + pow(sdp, 40.0) * 0.55 + pow(sdp, 600.0) * 2.5);
  // horizon band warmed on the sun side at golden hour
  glow += uSunColor * low * pow(1.0 - hp, 6.0) * (0.25 + 0.75 * pow(sdp * 0.5 + 0.5, 3.0)) * 0.35;
  sky += glow * uSunGlow;

  // ---- night sky
  float night = uStars * smoothstep(-0.02, 0.12, h);
  if (night > 0.001) {
    vec3 sdir = uStarRot * d;
    vec3 p = sdir * 170.0;
    vec3 cell = floor(p);
    float r = hash13(cell);
    if (r > 0.982) {
      vec3 off = vec3(hash13(cell + 1.3), hash13(cell + 2.7), hash13(cell + 5.1)) - 0.5;
      float dist = length(fract(p) - 0.5 - off * 0.5);
      float mag = (r - 0.982) / 0.018;
      float tw = 0.75 + 0.25 * sin(uTime * (2.0 + r * 5.0) + r * 91.0);
      vec3 tint = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.86, 0.7), hash13(cell + 9.1));
      sky += tint * (1.0 - smoothstep(0.0, 0.26, dist)) * mag * mag * tw * 0.9 * night;
    }
    float band = dot(sdir, normalize(vec3(0.32, 0.55, 0.77)));
    float mw = exp(-band * band * 26.0) * (0.35 + 0.65 * fbm(sdir.xy * 7.0 + sdir.z * 4.0));
    sky += vec3(0.010, 0.011, 0.016) * mw * night * 1.6;
  }

  // ---- moon
  float md = dot(d, uMoonDir);
  if (uMoon > 0.001 && md > 0.995) {
    float disc = smoothstep(0.99986, 0.99990, md);
    vec3 tang = normalize(cross(uMoonDir, vec3(0.0, 1.0, 0.0)));
    vec3 bit = cross(tang, uMoonDir);
    vec2 mp = vec2(dot(d, tang), dot(d, bit)) * 500.0;
    float maria = 0.72 + 0.28 * vnoise(mp * 1.7 + 3.0) * vnoise(mp * 0.9 - 1.0);
    sky += vec3(0.95, 0.96, 1.0) * disc * maria * 1.6 * uMoon;
    sky += vec3(0.5, 0.58, 0.8) * pow(max(md, 0.0), 2200.0) * 0.08 * uMoon;
  }

  // ---- clouds
  float sunVis = 1.0;
  if (h > -0.02) {
    float hh = max(h, 0.0);
    vec2 cuv = d.xz / (hh + 0.075) * 0.42 + uWind; // uWind: CPU-integrated drift offset
    float n = fbm(cuv);
    float thr = 0.64 - uCover * 0.52;
    float dens = smoothstep(thr, thr + 0.24, n);
    dens = max(dens, smoothstep(0.78, 1.0, uCover) * (0.82 + 0.18 * n));
    vec2 toSun = normalize(uSunDir.xz + vec2(1e-4)) * 0.16;
    float n2 = fbm(cuv + toSun);
    float lit = clamp(0.72 - (n2 - n) * 3.2, 0.0, 1.0) * (1.0 - dens * 0.4);
    vec3 cloud = mix(uCloudShade, uCloudLit, lit);
    cloud += uSunColor * pow(sdp, 9.0) * (1.0 - dens) * 0.9 * uSunGlow;
    cloud *= 1.0 - uCloudDark * 0.55 * dens;
    cloud += vec3(0.78, 0.82, 1.0) * uFlash * (0.6 + 1.4 * dens);
    float fade = smoothstep(-0.02, 0.16, h);
    float a = dens * fade;
    sky = mix(sky, cloud, a);
    sunVis = 1.0 - clamp(a * 1.15, 0.0, 1.0);
  }
  sky += vec3(0.6, 0.65, 0.85) * uFlash * 0.25;

  // ---- sun disc with limb darkening
  float disc = smoothstep(0.99990, 0.99994, sd);
  if (disc > 0.0) {
    float mu = clamp((sd - 0.99990) / 0.0001, 0.0, 1.0);
    sky += uSunColor * disc * (0.55 + 0.45 * sqrt(mu)) * uSunDisc * sunVis * smoothstep(-0.015, 0.01, h);
  }

  // ---- horizon haze into the fog colour
  float haze = uHaze * (1.0 - smoothstep(-0.02, 0.3, h));
  if (h < 0.0) haze = max(haze, (1.0 - smoothstep(-0.08, 0.0, h)));
  sky = mix(sky, uFogColor, clamp(haze, 0.0, 1.0));

  gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
}`;

export function createSky(quality) {
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uGround: { value: new THREE.Color(0.06, 0.06, 0.055) },
    uSunColor: { value: new THREE.Color() },
    uCloudLit: { value: new THREE.Color() },
    uCloudShade: { value: new THREE.Color() },
    uFogColor: { value: new THREE.Color() },
    uSunDisc: { value: 40 },
    uSunGlow: { value: 1 },
    uTime: { value: 0 },
    uCover: { value: 0.3 },
    uCloudDark: { value: 0 },
    uStars: { value: 0 },
    uMoon: { value: 0 },
    uHaze: { value: 0.3 },
    uFlash: { value: 0 },
    uStarRot: { value: new THREE.Matrix3() },
    uWind: { value: new THREE.Vector2() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    defines: { CLOUD_OCTAVES: quality === 'high' ? 5 : 3 },
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const geo = new THREE.SphereGeometry(1, 48, 24);
  const mesh = new THREE.Mesh(geo, material);
  mesh.scale.setScalar(1400);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000; // after opaque geometry -> early-z rejects most sky pixels
  mesh.userData.noAO = true;
  mesh.name = 'sky';

  // Separate small dome for PMREM capture (cube camera at the origin).
  const envScene = new THREE.Scene();
  const envMesh = new THREE.Mesh(geo, material);
  envMesh.scale.setScalar(50);
  envScene.add(envMesh);

  return {
    mesh, envScene, uniforms, material,
    setQuality(q) {
      const oct = q === 'high' ? 5 : 3;
      if (material.defines.CLOUD_OCTAVES !== oct) {
        material.defines.CLOUD_OCTAVES = oct;
        material.needsUpdate = true;
      }
    },
  };
}
