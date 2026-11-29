// Day / night cycle: sun and moon positions on a realistic arc and the colour /
// intensity keyframes of sky, sun and fill light by solar elevation.
// World axes: +X east, +Z south, +Y up (see docs/ARCHITECTURE.md §1).
import * as THREE from 'three';

const DEG = Math.PI / 180;
const LAT = 41 * DEG; // a temperate latitude: long golden evenings
const SUN_DECL = 16 * DEG; // late-spring declination: sunrise ~5:10, sunset ~18:50
const MOON_DECL = -8 * DEG;

// Unit vector towards a body with declination `decl` at hour angle `H` (rad).
function bodyDir(H, decl, out) {
  const east = -Math.cos(decl) * Math.sin(H);
  const north = Math.cos(LAT) * Math.sin(decl) - Math.sin(LAT) * Math.cos(decl) * Math.cos(H);
  const up = Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(H);
  return out.set(east, up, -north).normalize();
}

export function sunDirection(hour, out = new THREE.Vector3()) {
  return bodyDir(((hour - 12.5) / 24) * Math.PI * 2, SUN_DECL, out);
}

// A waxing gibbous moon: about 10 h behind the sun so it is up through the night.
export function moonDirection(hour, out = new THREE.Vector3()) {
  return bodyDir(((hour - 12.5 - 10.5) / 24) * Math.PI * 2, MOON_DECL, out);
}

// Rotation of the celestial sphere (stars) for the hour: about the polar axis.
const POLE = new THREE.Vector3(0, Math.sin(LAT), -Math.cos(LAT));
const _q = new THREE.Quaternion();
const _m4 = new THREE.Matrix4();
export function starRotation(hour, out = new THREE.Matrix3()) {
  _q.setFromAxisAngle(POLE, (hour / 24) * Math.PI * 2);
  _m4.makeRotationFromQuaternion(_q);
  return out.setFromMatrix4(_m4);
}

export function phaseOf(hour) {
  if (hour < 5) return 'night';
  if (hour < 7) return 'dawn';
  if (hour < 11) return 'morning';
  if (hour < 14) return 'noon';
  if (hour < 17.5) return 'afternoon';
  if (hour < 19.5) return 'sunset';
  if (hour < 21.5) return 'evening';
  return 'night';
}

// Keyframes by solar elevation (degrees). Sky radiance is linear HDR, tuned so
// a sunlit white wall sits near 1.0 before exposure.
const c = (r, g, b) => new THREE.Color(r, g, b);
const KEYS = [
  { el: -90, zen: c(0.0030, 0.0045, 0.011), hor: c(0.0075, 0.010, 0.019), sun: c(1, 0.4, 0.2), sunI: 0, hemiSky: c(0.20, 0.28, 0.55), hemiI: 0.07, glow: 0 },
  { el: -14, zen: c(0.0040, 0.0060, 0.015), hor: c(0.012, 0.014, 0.026), sun: c(1, 0.4, 0.2), sunI: 0, hemiSky: c(0.22, 0.30, 0.58), hemiI: 0.08, glow: 0 },
  { el: -6, zen: c(0.018, 0.028, 0.070), hor: c(0.10, 0.070, 0.085), sun: c(1, 0.35, 0.18), sunI: 0, hemiSky: c(0.35, 0.36, 0.60), hemiI: 0.13, glow: 0.15 },
  { el: -2.5, zen: c(0.045, 0.065, 0.15), hor: c(0.34, 0.19, 0.15), sun: c(1, 0.36, 0.14), sunI: 0, hemiSky: c(0.55, 0.45, 0.55), hemiI: 0.2, glow: 0.45 },
  { el: 1, zen: c(0.075, 0.11, 0.24), hor: c(0.70, 0.38, 0.22), sun: c(1, 0.42, 0.15), sunI: 0.7, hemiSky: c(0.70, 0.55, 0.55), hemiI: 0.28, glow: 1.0 },
  { el: 6, zen: c(0.10, 0.17, 0.36), hor: c(0.86, 0.58, 0.38), sun: c(1, 0.62, 0.34), sunI: 1.9, hemiSky: c(0.70, 0.66, 0.72), hemiI: 0.33, glow: 0.85 },
  { el: 15, zen: c(0.11, 0.23, 0.52), hor: c(0.66, 0.66, 0.70), sun: c(1, 0.83, 0.64), sunI: 2.9, hemiSky: c(0.66, 0.74, 0.92), hemiI: 0.34, glow: 0.6 },
  { el: 35, zen: c(0.095, 0.25, 0.60), hor: c(0.56, 0.67, 0.84), sun: c(1, 0.95, 0.88), sunI: 3.5, hemiSky: c(0.62, 0.74, 0.98), hemiI: 0.34, glow: 0.45 },
  { el: 90, zen: c(0.08, 0.23, 0.58), hor: c(0.50, 0.62, 0.80), sun: c(1, 0.97, 0.94), sunI: 3.8, hemiSky: c(0.62, 0.74, 1.0), hemiI: 0.34, glow: 0.4 },
];

// Fills `out` with { zenith, horizon, sunColor, sunI, hemiSky, hemiI, glow } for elevation (deg).
export function skyKeys(elDeg, out) {
  let i = 0;
  while (i < KEYS.length - 2 && elDeg > KEYS[i + 1].el) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  let t = (elDeg - a.el) / (b.el - a.el);
  t = Math.min(1, Math.max(0, t));
  t = t * t * (3 - 2 * t);
  out.zenith.copy(a.zen).lerp(b.zen, t);
  out.horizon.copy(a.hor).lerp(b.hor, t);
  out.sunColor.copy(a.sun).lerp(b.sun, t);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  out.sunI = a.sunI + (b.sunI - a.sunI) * t;
  out.hemiI = a.hemiI + (b.hemiI - a.hemiI) * t;
  out.glow = a.glow + (b.glow - a.glow) * t;
  return out;
}

export const MOON_COLOR = new THREE.Color(0.58, 0.68, 1.0);
export { DEG };
