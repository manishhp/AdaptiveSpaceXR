// OUTDOOR module entry: builds the estate grounds (terrain, river, paving,
// fences and gates, lamps, vegetation, distant scenery, vehicles), registers
// the terrain / dock deck with ctx.ground, the static colliders and the
// `zone:<zoneId>` gate groups of locked zones, and keeps the shared outdoor
// uniforms (time, wind, wetness, rain, zone lushness) and night lighting in sync.
// See docs/ARCHITECTURE.md §3, §6 and §14. Exposes ctx.outdoor.
import * as THREE from 'three';
import { outdoor as OUT } from '../zones.js';
import { U, zoneKeyAt, smooth } from './util.js';
import { DOCK, RIVER, isPaved } from './plan.js';
import { terrainHeight, buildTerrain } from './terrain.js';
import { buildRiver, WATER_SKY } from './water.js';
import { buildPaving, setPavingWetness } from './paving.js';
import { buildFences, ZONE_HEDGES } from './fences.js';
import { buildLamps, buildPlanters } from './lamps.js';
import { buildScenery, SCENERY_UNIFORMS } from './scenery.js';
import { buildVegetation, buildHedgeRuns } from './vegetation.js';
import { buildVehicles } from './vehicles.js';

const ZONES = ['frontyard', 'garden', 'parking', 'riverside'];
const LUSH_KEY = { frontyard: 'lushFront', garden: 'lushGarden', parking: 'lushParking', riverside: 'lushRiver' };
const DOCK_SURFACE = { kind: 'rect', x0: DOCK.x0, x1: DOCK.x1, z0: DOCK.z0, z1: DOCK.z1, y: DOCK.y, id: 'dock' };

// Planters at the head of the driveway (the porch planters belong to SHELL).
const PLANTERS = [[15.4, 53.2, 'small'], [24.6, 53.2, 'small']];

// Small glass lanterns on top of the big gate piers (emissive only, no light).
function pierLanterns(points, mat) {
  const geos = [];
  for (const p of points) {
    geos.push(new THREE.CylinderGeometry(0.13, 0.11, 0.34, 6).translate(p.x, p.y + 0.32, p.z));
  }
  if (!geos.length) return null;
  const g = new THREE.Group();
  g.name = 'pier-lanterns';
  for (const geo of geos) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false;
    g.add(m);
  }
  return g;
}

export function installOutdoor(ctx) {
  const { scene, ground, bus, state } = ctx;
  const quality = ctx.quality || 'high';
  const root = new THREE.Group();
  root.name = 'outdoor';
  scene.add(root);

  // ---------------------------------------------------------------- ground
  ground.setTerrain(terrainHeight);
  ground.addSurface(DOCK_SURFACE);

  const terrain = buildTerrain({ segments: quality === 'low' ? 240 : 360 });
  terrain.castShadow = false;
  root.add(terrain);
  const river = buildRiver(RIVER, terrainHeight);
  root.add(river);

  // ---------------------------------------------------------------- hard landscaping
  const paving = buildPaving();
  root.add(paving.group);

  const fences = buildFences();
  root.add(fences.group);
  const zoneHedges = buildHedgeRuns(ZONE_HEDGES);
  zoneHedges.mesh.name = 'zone-hedges';
  root.add(zoneHedges.mesh);

  const lamps = buildLamps();
  root.add(lamps.group);
  const planters = buildPlanters(PLANTERS);
  root.add(planters.group);
  const pierLights = pierLanterns(fences.lanterns, lamps.lantern);
  if (pierLights) root.add(pierLights);

  // ---------------------------------------------------------------- soft landscaping & far scenery
  const veg = buildVegetation(quality);
  root.add(veg.group);
  const scenery = buildScenery(quality);
  root.add(scenery.group);

  // ---------------------------------------------------------------- vehicles (models only)
  const vehicles = buildVehicles(ctx);
  root.add(vehicles.group);

  // ---------------------------------------------------------------- colliders
  ground.addStatic(...fences.colliders, ...lamps.colliders, ...planters.colliders, ...veg.colliders, ...zoneHedges.colliders);

  // Gates: zone gates are closed (collider group `zone:<id>`) while the zone is
  // locked; the main gate on the public road stays shut.
  const gatesByZone = new Map();
  for (const g of fences.gates) {
    if (!g.spec.zone) { ground.addStatic(g.box); g.snap(false); continue; }
    if (!gatesByZone.has(g.spec.zone)) gatesByZone.set(g.spec.zone, []);
    gatesByZone.get(g.spec.zone).push(g);
  }

  // ---------------------------------------------------------------- exterior light fixtures
  const lanternBase = 2.4;
  lamps.lantern.emissiveIntensity = lanternBase;
  const fixtures = [];
  if (ctx.lighting?.addFixture) {
    for (const p of lamps.fixtures) {
      const z = zoneKeyAt(p.x, p.z);
      try {
        const h = ctx.lighting.addFixture({
          room: z === 'wild' ? 'exterior' : z, position: p, color: 0xffd2a0, intensity: 7, distance: 13,
          mats: [lamps.lantern], kind: 'point',
        });
        if (h) fixtures.push(h);
      } catch (err) { console.warn('[outdoor] lamp fixture failed', err); }
    }
  }
  const lightingDrivesLanterns = fixtures.length > 0;

  // ---------------------------------------------------------------- zone state
  const zoneState = Object.fromEntries(ZONES.map((z) => [z, { locked: null, lush: U[LUSH_KEY[z]].value, target: 0 }]));

  function isLocked(zone) {
    if (ctx.progress?.isUnlocked) return !ctx.progress.isUnlocked(zone);
    return (state.progress?.stage || 1) < (OUT[zone]?.stage ?? 1);
  }
  function zoneProgress(zone) {
    try { return ctx.progress?.roomProgress?.(zone) ?? 0; } catch { return 0; }
  }

  function applyZone(zone, instant) {
    const s = zoneState[zone];
    const locked = isLocked(zone);
    const changed = s.locked !== locked;
    s.locked = locked;
    const p = zoneProgress(zone);
    s.target = zone === 'frontyard' ? 0.6 + 0.4 * p : locked ? 0 : 0.35 + 0.65 * p;
    if (instant) { s.lush = s.target; U[LUSH_KEY[zone]].value = s.lush; }
    veg.setWeeds(zone, locked || p < 0.25, instant);
    const gates = gatesByZone.get(zone);
    if (gates && changed) {
      ground.setGroup(`zone:${zone}`, gates.map((g) => g.box), locked);
      for (const g of gates) {
        if (instant) g.snap(!locked);
        else {
          g.setOpen(!locked);
          bus.emit('sfx', { name: locked ? 'doorClose' : 'door', position: g.centre, volume: 0.8 });
        }
      }
    }
  }
  function syncZones(instant = false) {
    for (const z of ZONES) applyZone(z, instant);
  }
  syncZones(true);

  let progressDirty = false;
  bus.on('lock:changed', ({ id } = {}) => { if (zoneState[id]) applyZone(id, false); });
  bus.on('stage:unlocked', () => syncZones(false));
  bus.on('slot:renovated', () => { progressDirty = true; });
  bus.on('furniture:ready', () => { progressDirty = true; });
  for (const ev of ['game:loaded', 'game:reset']) bus.on(ev, () => { for (const z of ZONES) zoneState[z].locked = null; syncZones(true); });

  // ---------------------------------------------------------------- weather hooks (called by env)
  function setWetness(w) {
    U.wet.value = THREE.MathUtils.clamp(w, 0, 1);
    setPavingWetness(U.wet.value);
  }
  function setRain(r) {
    U.rain.value = THREE.MathUtils.clamp(r, 0, 1);
  }

  // Footstep surface outdoors (indoor rooms use zones.js `step`).
  function surfaceAt(x, z) {
    if (x >= DOCK.x0 && x <= DOCK.x1 && z >= DOCK.z0 && z <= DOCK.z1) return 'wood';
    if (z < RIVER.bankTop - 4 && terrainHeight(x, z) < RIVER.waterY + 0.02) return 'water';
    if ((x > -48.5 && x < -39.5 && z > 38.5 && z < 45.5) || Math.hypot(x - 32, z + 15) < 3.4) return 'gravel';
    if (x > -21.8 && x < -2.2 && z > 40.2 && z < 71.8) return 'gravel';
    return isPaved(x, z) ? 'stone' : 'grass';
  }

  // ---------------------------------------------------------------- per-frame
  const sunCol = new THREE.Color();
  let time = 0, slowT = 0;
  function update(dt) {
    time += dt;
    U.time.value = time;
    const env = ctx.env;
    const windTarget = 0.45 + 1.6 * (env?.wind ?? 0.3);
    U.wind.value += (windTarget - U.wind.value) * Math.min(1, dt * 0.5);

    for (const z of ZONES) {
      const s = zoneState[z];
      if (s.lush !== s.target) {
        const step = dt * 0.25;
        s.lush = s.target > s.lush ? Math.min(s.target, s.lush + step) : Math.max(s.target, s.lush - step);
        U[LUSH_KEY[z]].value = s.lush;
      }
    }
    veg.update(dt);
    for (const g of fences.gates) g.update(dt);
    vehicles.update(dt, time);

    slowT -= dt;
    if (slowT > 0) return;
    slowT = 0.25;
    if (progressDirty) { progressDirty = false; syncZones(false); }
    // night glow, haze and sky tint for the far scenery and the water
    const day = env ? THREE.MathUtils.clamp(env.daylight ?? (env.isNight ? 0 : 1), 0, 1) : 1;
    const night = 1 - smooth(0.05, 0.45, day);
    scenery.setNight(night);
    if (!lightingDrivesLanterns) lamps.lantern.emissiveIntensity = lanternBase * night;
    if (scene.fog?.color) {
      SCENERY_UNIFORMS.haze.value.copy(scene.fog.color);
      WATER_SKY.color.value.copy(scene.fog.color);
    }
    WATER_SKY.mix.value = scene.environment ? 0.35 : 1;
    if (env?.sunDir) SCENERY_UNIFORMS.sun.value.copy(env.sunDir.y > -0.05 ? env.sunDir : env.moonDir || env.sunDir);
    sunCol.setRGB(1, 0.95, 0.85).multiplyScalar(0.2 + 0.8 * day);
    SCENERY_UNIFORMS.sunColor.value.copy(sunCol);
  }

  function setQuality(q) {
    veg.setQuality(q);
    vehicles.setQuality(q);
  }

  const api = {
    group: root,
    terrain,
    heightAt: terrainHeight,
    surfaceAt,
    vehicles: vehicles.list,
    water: { zCenter: RIVER.zCenter, halfWidth: RIVER.halfWidth, y: RIVER.waterY, x0: -400, x1: 400 },
    anchors: {
      fountain: { x: OUT.fountain.x, y: 0.9, z: OUT.fountain.z },
      birds: veg.birds,
      dock: { x: (DOCK.x0 + DOCK.x1) / 2, y: DOCK.y, z: DOCK.z0 + 0.6 },
    },
    gates: fences.gates,
    uniforms: U,
    isZoneLocked: (zone) => !!zoneState[zone]?.locked,
    setWetness, setRain, setQuality,
    update,
  };
  ctx.outdoor = api;
  return api;
}
