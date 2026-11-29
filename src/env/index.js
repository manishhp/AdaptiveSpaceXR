// ATMOS environment (docs/ARCHITECTURE.md §11): day/night cycle, sky, sun &
// moon light with a camera-following stabilised shadow, weather (clouds, fog,
// rain, storm lightning, wetness, river fog banks, rain on windows), PMREM sky
// reflections, eye adaptation, dust in sunbeams, the light pool (ctx.lighting)
// and post-processing (ctx.env.render).
import * as THREE from 'three';
import { isIndoors, outdoor as OUT } from '../world/zones.js';
import { installLighting } from '../world/lighting.js';
import { createDust } from '../world/dust.js';
import { PostFX } from '../render/postfx.js';
import { sunDirection, moonDirection, starRotation, phaseOf, skyKeys, MOON_COLOR, DEG } from './daycycle.js';
import { createSky } from './sky.js';
import { Weather, PRESETS } from './weather.js';
import { createRain } from './rain.js';
import { createStorm } from './storm.js';
import { createWindowRain } from './windowRain.js';
import { createFogBanks } from './fogBanks.js';

const GRAY = new THREE.Color();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function installEnvironment(ctx) {
  const { scene, camera, renderer, state, bus } = ctx;
  let quality = ctx.quality || 'high';
  if (!state.env) state.env = { time: 16.5, autoTime: true, timeScale: 1, weather: 'sunny' };
  const E = state.env;

  // ------------------------------------------------------------------ lights
  const sun = new THREE.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  const sc = sun.shadow.camera;
  sc.near = 1; sc.far = 300;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.035;
  sun.shadow.mapSize.setScalar(quality === 'high' ? 4096 : 2048);
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x5a4a3a, 0.3);
  const ambient = new THREE.AmbientLight(0xffe8d0, 0.02);
  scene.add(hemi, ambient);

  const sky = createSky(quality);
  scene.add(sky.mesh);
  scene.fog = new THREE.FogExp2(0xb0c0d0, 0.0012);

  const weather = new Weather(E.weather);
  const rain = createRain(ctx);
  rain.setQuality(quality);
  const storm = createStorm(ctx);
  const windowRain = createWindowRain(ctx);
  const fogBanks = createFogBanks(ctx);
  const dust = createDust(ctx);

  const lighting = installLighting(ctx);
  ctx.lighting = lighting;
  const post = new PostFX(renderer, scene, camera, quality);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  let envRT = null;

  // ------------------------------------------------------------------ derived state
  const K = { zenith: new THREE.Color(), horizon: new THREE.Color(), sunColor: new THREE.Color(), hemiSky: new THREE.Color(), sunI: 0, hemiI: 0, glow: 0 };
  const sunDir = new THREE.Vector3(0, 1, 0);
  const moonDir = new THREE.Vector3();
  const lightDir = new THREE.Vector3();
  const fogColor = new THREE.Color();
  const rainColor = new THREE.Color();
  const tmp = new THREE.Color();
  const camPos = new THREE.Vector3();
  const camFwd = new THREE.Vector3();
  let exposure = 1, envScale = 1, indoorF = 0;
  let lastEnv = { hour: -99, cover: -1, dark: -1, t: 0 };
  let timeEmit = 0, lastPhase = null;
  let windOff = 0;

  const env = {
    hour: E.time, phase: phaseOf(E.time), isNight: false, weather: weather.kind,
    rain: 0, wetness: weather.wetness, sunDir, moonDir, sunAltitude: 0, daylight: 1,
    indoors: false, wind: weather.cur.wind, cloudCover: weather.cur.cover, fogDensity: 0.001, flash: 0,
    get autoTime() { return E.autoTime; },
    get timeScale() { return E.timeScale; },
    setTime(h) {
      E.time = ((Number(h) % 24) + 24) % 24;
      lastEnv.hour = -99; // force reflections refresh
      ctx.requestSave?.();
      computeSky(0);
      emitTime(true);
    },
    setWeather(kind, immediate = false) {
      if (!weather.set(kind, immediate)) return;
      E.weather = kind;
      env.weather = kind;
      ctx.requestSave?.();
      bus.emit('env:weather', { kind });
    },
    setAutoTime(b) { E.autoTime = !!b; ctx.requestSave?.(); },
    setTimeScale(s) { E.timeScale = Math.max(0, Number(s) || 0); ctx.requestSave?.(); },
    strike() { storm.strike(1); },
    render(dt) {
      const r = ctx.rig;
      const shot = r && r.mode === 'free' && (r.shotActive || r.currentShot || r.activeShot || r.shotName);
      let focus = 20;
      if (shot) {
        const tgt = r.focusTarget || r.target || r.lookTarget;
        focus = tgt?.isVector3 ? camera.position.distanceTo(tgt) : camera.position.distanceTo(tmpV.set(20, 3, 12));
      }
      post.setDOF(!!shot, focus);
      post.render(dt);
    },
    resize() { post.resize(); },
    setQuality(q) {
      quality = q;
      sun.shadow.mapSize.setScalar(q === 'high' ? 4096 : 2048);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      sky.setQuality(q);
      rain.setQuality(q);
      dust.setQuality(q);
      post.setQuality(q);
    },
  };
  const tmpV = new THREE.Vector3();
  ctx.env = env;

  function emitTime(force) {
    const phase = phaseOf(E.time);
    if (force || phase !== lastPhase || timeEmit <= 0) {
      timeEmit = 1;
      lastPhase = phase;
      bus.emit('env:time', { hour: E.time, phase });
    }
  }

  // Everything that depends on time + weather (cheap; every frame).
  function computeSky(dt) {
    const w = weather.cur;
    sunDirection(E.time, sunDir);
    moonDirection(E.time, moonDir);
    const el = Math.asin(sunDir.y) / DEG;
    skyKeys(el, K);
    const dayF = smooth(-8, 8, el);
    // overcast: desaturate towards grey of equal luminance and darken
    const over = smooth(0.5, 1.0, w.cover);
    const darken = 1 - w.dark * 0.62;
    for (const col of [K.zenith, K.horizon]) {
      const l = col.r * 0.2126 + col.g * 0.7152 + col.b * 0.0722;
      GRAY.setRGB(l, l * 1.01, l * 1.04);
      col.lerp(GRAY, over * 0.85).multiplyScalar(1 - over * (1 - darken));
    }
    fogColor.copy(K.horizon).lerp(K.zenith, 0.12);

    const u = sky.uniforms;
    u.uSunDir.value.copy(sunDir);
    u.uMoonDir.value.copy(moonDir);
    u.uZenith.value.copy(K.zenith);
    u.uHorizon.value.copy(K.horizon);
    u.uSunColor.value.copy(K.sunColor);
    u.uSunGlow.value = K.glow * (1 - over * 0.85);
    u.uSunDisc.value = 45;
    u.uCover.value = w.cover;
    u.uCloudDark.value = w.dark;
    const night = 1 - smooth(-14, -3, el);
    u.uStars.value = night * (1 - over);
    u.uMoon.value = smooth(-0.05, 0.05, moonDir.y) * (0.35 + 0.65 * night);
    windOff = (windOff + dt * (0.002 + w.wind * 0.012)) % 400;
    u.uWind.value.set(windOff, windOff * 0.37);
    starRotation(E.time, u.uStarRot.value);
    // clouds lit by the sun by day, by the moon at night
    const sunLight = K.sunI / 3.6;
    u.uCloudLit.value.copy(K.sunColor).multiplyScalar(0.25 + sunLight * 0.85).add(tmp.copy(K.zenith).multiplyScalar(0.8)).multiplyScalar(darken);
    u.uCloudLit.value.lerp(tmp.setRGB(0.03, 0.035, 0.05), night * 0.85);
    u.uCloudShade.value.copy(K.horizon).multiplyScalar(0.55).add(tmp.copy(K.zenith).multiplyScalar(0.35)).multiplyScalar(darken);
    u.uFogColor.value.copy(fogColor);
    u.uHaze.value = Math.min(1, 0.22 + w.fog * 45);

    env.sunAltitude = el * DEG;
    env.daylight = dayF * (1 - over * 0.55);
    env.isNight = el < -4;
    env.cloudCover = w.cover;
    return { el, dayF, over, night };
  }

  function refreshEnvironment(force) {
    const w = weather.cur;
    const now = performance.now();
    const dh = Math.abs(E.time - lastEnv.hour);
    const changed = Math.min(dh, 24 - dh) > 1 / 6 || Math.abs(w.cover - lastEnv.cover) > 0.06 || Math.abs(w.dark - lastEnv.dark) > 0.06;
    if (!force && (!changed || now - lastEnv.t < 2000)) return;
    lastEnv = { hour: E.time, cover: w.cover, dark: w.dark, t: now };
    const u = sky.uniforms;
    const disc = u.uSunDisc.value, flash = u.uFlash.value;
    u.uSunDisc.value = 0; // the sun light already provides the highlight
    u.uFlash.value = 0;
    const rt = pmrem.fromScene(sky.envScene, 0, 0.1, 200);
    u.uSunDisc.value = disc; u.uFlash.value = flash;
    if (envRT) envRT.dispose();
    envRT = rt;
    scene.environment = rt.texture;
  }

  // Shadow camera follows the camera (biased forward) with texel snapping.
  const lightMat = new THREE.Matrix4();
  const lightInv = new THREE.Matrix4();
  const center = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const ZUP = new THREE.Vector3(0, 0, 1);
  const ORIGIN = new THREE.Vector3();
  function placeSun(dir) {
    const half = quality === 'high' ? 34 : 28;
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
    camera.getWorldDirection(camFwd);
    camFwd.y = 0;
    if (camFwd.lengthSq() > 1e-6) camFwd.normalize();
    center.copy(camPos).addScaledVector(camFwd, half * 0.45);
    center.y = Math.max(0, Math.min(camPos.y, 6));
    lightMat.lookAt(ORIGIN, tmpV.copy(dir).negate(), Math.abs(dir.y) > 0.99 ? ZUP : UP);
    lightInv.copy(lightMat).invert();
    center.applyMatrix4(lightInv);
    const texel = (half * 2) / sun.shadow.mapSize.x;
    center.x = Math.round(center.x / texel) * texel;
    center.y = Math.round(center.y / texel) * texel;
    center.applyMatrix4(lightMat);
    sun.target.position.copy(center);
    sun.position.copy(center).addScaledVector(dir, 150);
    sc.updateProjectionMatrix();
  }

  function reread(immediate = true) {
    weather.set(E.weather || 'sunny', immediate);
    env.weather = weather.kind;
    lighting.resetRooms();
    lastEnv.hour = -99;
    computeSky(0);
    refreshEnvironment(true);
    emitTime(true);
    bus.emit('env:weather', { kind: weather.kind });
  }
  bus.on('game:loaded', () => reread());
  bus.on('game:reset', () => reread());

  computeSky(0);
  refreshEnvironment(true);
  emitTime(true);

  // ------------------------------------------------------------------ frame update
  let lastWet = -1, lastRain = -1;
  function update(dt) {
    if (E.autoTime && E.timeScale > 0) E.time = (E.time + (dt * E.timeScale) / 60) % 24;
    env.hour = E.time;
    env.phase = phaseOf(E.time);
    timeEmit -= dt;
    emitTime(false);

    weather.update(dt);
    const w = weather.cur;
    const { el, dayF, over, night } = computeSky(dt);
    camera.getWorldPosition(camPos);
    const indoor = isIndoors(camPos.x, camPos.y, camPos.z);
    env.indoors = indoor;
    indoorF += ((indoor ? 1 : 0) - indoorF) * (1 - Math.exp(-dt / 0.9));

    // flash from lightning
    const flash = storm.update(dt, w.lightning * smooth(0.3, 0.8, w.rain));
    env.flash = flash;
    sky.uniforms.uFlash.value = flash;
    sky.uniforms.uTime.value += dt;

    // sun or moon drives the directional light
    let li, lc;
    if (el > -3) {
      lightDir.copy(sunDir);
      li = K.sunI * w.sun;
      lc = K.sunColor;
    } else {
      lightDir.copy(moonDir);
      const mUp = smooth(0.0, 0.15, moonDir.y);
      li = 0.3 * mUp * smooth(-4, -10, el) * (0.25 + 0.75 * w.sun);
      lc = MOON_COLOR;
    }
    if (lightDir.y < 0.04) lightDir.y = 0.04; // keep shadows sane at the horizon
    lightDir.normalize();
    sun.color.copy(lc);
    sun.intensity = li;
    placeSun(lightDir);

    hemi.color.copy(K.hemiSky).lerp(tmp.setRGB(0.75, 0.78, 0.82), over * 0.6);
    hemi.groundColor.setRGB(0.36, 0.31, 0.25).multiplyScalar(0.3 + 0.7 * dayF);
    const hemiBase = K.hemiI * (1 + w.cover * 0.35) * (1 - w.dark * 0.35);
    hemi.intensity = hemiBase * (1 - indoorF * 0.45) + flash * 2.2;
    ambient.intensity = 0.015 + night * 0.02;

    // fog: weather + dawn mist, thinner indoors
    const dawn = smooth(4.3, 5.8, E.time) * (1 - smooth(7.2, 9.0, E.time));
    const fogD = (w.fog + dawn * 0.0035 * (1 - w.rain)) * (1 - indoorF * 0.5);
    scene.fog.density = fogD;
    scene.fog.color.copy(fogColor);
    env.fogDensity = fogD;

    // reflections follow the sky
    refreshEnvironment(false);
    envScale += ((1 - indoorF * 0.55) - envScale) * Math.min(1, dt * 2);
    scene.environmentIntensity = envScale;

    // eye adaptation
    const outdoorExp = (1.0 + (1 - dayF) * 0.95) * (1 + w.dark * 0.28);
    const indoorExp = 1 + dayF * 0.42 * (1 + w.dark * 0.3);
    const targetExp = outdoorExp * (1 + (indoorExp - 1) * indoorF);
    const tau = targetExp > exposure ? 1.6 : 0.9;
    exposure += (targetExp - exposure) * (1 - Math.exp(-dt / tau));
    renderer.toneMappingExposure = exposure;

    // rain, wetness, splashes, windows
    env.rain = w.rain;
    env.wind = w.wind;
    env.wetness = weather.wetness;
    rainColor.copy(K.horizon).multiplyScalar(1.3).addScalar(0.02 + flash * 0.6);
    rain.update(dt, camPos, w.rain, w.wind, rainColor);
    windowRain.update(dt, weather.wetness, w.rain, rainColor);
    if (Math.abs(weather.wetness - lastWet) > 0.01) { lastWet = weather.wetness; ctx.outdoor?.setWetness?.(lastWet); ctx.house?.setWetness?.(lastWet); }
    if (Math.abs(w.rain - lastRain) > 0.01) { lastRain = w.rain; ctx.outdoor?.setRain?.(lastRain); }

    // fog banks over the river at dawn and in fog weather
    const bank = Math.max(w.riverFog, dawn * 0.7 * (1 - w.rain)) * (0.4 + 0.6 * (1 - smooth(12, 40, Math.abs(camPos.z - OUT.river.zCenter)) * 0.3));
    fogBanks.update(dt, bank, tmp.copy(fogColor).multiplyScalar(1.05), camPos);

    // interior lights at dusk / overcast gloom, exterior lights at night
    lighting.setAuto(el < 7 || env.daylight < 0.25, el < -1.5);
    lighting.update(dt);

    dust.update(dt, sunDir, K.sunI / 3.6 * w.sun * (1 - over * 0.7));

    // colour grade by time of day and weather
    const golden = smooth(-3, 3, el) * (1 - smooth(8, 20, el));
    post.setGrade({
      contrast: 0.16 + golden * 0.06 - w.dark * 0.05,
      saturation: w.sat * (1 + golden * 0.05) * (1 - night * 0.15),
      tint: tmp.setRGB(1 + golden * 0.035 - night * 0.04, 1 + golden * 0.005 - night * 0.015, 1 - golden * 0.05 + night * 0.05),
      vignette: 0.24 + night * 0.08 + w.dark * 0.06,
      flash,
    });
    post.setBloom(0.2 + night * 0.12);
  }

  env.setQuality(quality);
  return { update };
}

export { PRESETS as WEATHER_PRESETS };
