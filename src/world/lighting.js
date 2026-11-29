// Fixture registry + light pool (docs/ARCHITECTURE.md §11, ctx.lighting).
// Furniture / outdoor register fixtures; a fixed pool of real PointLights
// (10 on High + 2 shadow-casting, 6 on Low) is assigned to the most relevant
// fixtures near the camera every few frames, with cross-fades, so the shader
// light count never changes. Emissive materials always show fixture state.
// Rooms switch automatically at dusk (exterior fixtures at night only); manual
// toggles / scenes hold until the next dusk / dawn transition.
import * as THREE from 'three';
import { rooms, roomAt, levelAtY } from './zones.js';

const SCENES = {
  bright: { mul: 1.3, tint: new THREE.Color(1.0, 1.0, 1.02) },
  warm: { mul: 1.0, tint: new THREE.Color(1.0, 1.0, 1.0) },
  cinema: { mul: 0.22, tint: new THREE.Color(1.0, 0.82, 0.62) },
  night: { mul: 0.1, tint: new THREE.Color(1.0, 0.72, 0.45) },
  off: { mul: 0, tint: new THREE.Color(1, 1, 1) },
};
const OUTDOOR_IDS = new Set(['exterior', 'frontyard', 'garden', 'parking', 'riverside', 'outdoor']);
const DOUBLE = { x0: 16, x1: 24, z0: 5, z1: 24 }; // foyer + stair hall open to the first floor
const isExteriorRoom = (id) => OUTDOOR_IDS.has(id) || !!rooms.find((r) => r.id === id && r.outdoor) || (!rooms.find((r) => r.id === id) && id !== 'staircase');

export function installLighting(ctx) {
  const { scene, camera, bus } = ctx;
  const fixtures = new Set();
  const roomState = new Map(); // id -> { on, scene, auto }
  let autoInterior = false, autoExterior = false;

  const room = (id) => {
    if (!roomState.has(id)) roomState.set(id, { on: isExteriorRoom(id) ? autoExterior : autoInterior, scene: 'warm', auto: true, exterior: isExteriorRoom(id) });
    return roomState.get(id);
  };

  // ----------------------------------------------------------------- pool
  const group = new THREE.Group();
  group.name = 'light-pool';
  scene.add(group);
  let pool = [], shadowPool = [];
  function makeLight(shadow) {
    const l = new THREE.PointLight(0xffffff, 0, 10, 2);
    if (shadow) {
      l.castShadow = true;
      l.shadow.mapSize.set(512, 512);
      l.shadow.bias = -0.002;
      l.shadow.normalBias = 0.025;
      l.shadow.camera.near = 0.08;
      l.shadow.camera.far = 9;
      l.shadow.autoUpdate = false;
      l.shadow.needsUpdate = true;
    }
    group.add(l);
    return { light: l, fixture: null, fade: 0, shadow };
  }
  function buildPool(q) {
    for (const p of [...pool, ...shadowPool]) { group.remove(p.light); p.light.dispose(); }
    pool = []; shadowPool = [];
    const n = q === 'high' ? 10 : 6;
    for (let i = 0; i < n; i++) pool.push(makeLight(false));
    if (q === 'high') for (let i = 0; i < 2; i++) shadowPool.push(makeLight(true));
  }
  buildPool(ctx.quality || 'high');

  // ----------------------------------------------------------------- fixtures
  function addFixture(spec = {}) {
    const pos = spec.position?.isVector3 ? spec.position.clone() : new THREE.Vector3(spec.position?.x || 0, spec.position?.y || 0, spec.position?.z || 0);
    const r = roomAt(pos.x, pos.y, pos.z);
    const f = {
      room: spec.room || r?.id || 'exterior',
      position: pos,
      color: new THREE.Color(spec.color ?? 0xffe2b8),
      intensity: spec.intensity ?? 8,
      distance: spec.distance ?? 9,
      kind: spec.kind || 'point',
      level: levelAtY(pos.y),
      double: pos.x >= DOUBLE.x0 && pos.x <= DOUBLE.x1 && pos.z >= DOUBLE.z0 && pos.z <= DOUBLE.z1,
      on: true,
      lvl: -1, // current animated level 0..1 (-1 = snap on first update)
      mats: (spec.mats || []).filter(Boolean).map((m) => ({ mat: m, base: m.emissiveIntensity ?? 1, color: m.emissive?.clone() })),
      score: 0,
    };
    room(f.room);
    fixtures.add(f);
    const handle = {
      fixture: f,
      setOn(on) { f.on = !!on; return handle; },
      setColor(c) {
        f.color.set(c);
        for (const m of f.mats) m.mat.emissive?.set(c);
        return handle;
      },
      setIntensity(i) { f.intensity = i; return handle; },
      get on() { return f.on; },
      remove() {
        fixtures.delete(f);
        for (const p of [...pool, ...shadowPool]) if (p.fixture === f) { p.fixture = null; p.fade = 0; p.light.intensity = 0; }
      },
    };
    return handle;
  }

  const target = (f) => {
    if (!f.on) return 0;
    const r = room(f.room);
    return r.on ? SCENES[r.scene]?.mul ?? 1 : 0;
  };

  // ----------------------------------------------------------------- rooms
  function toggleRoom(id) {
    const r = room(id);
    r.auto = false;
    r.on = !r.on;
    if (r.on && r.scene === 'off') r.scene = 'warm';
    bus.emit('lights:room', { room: id, on: r.on, scene: r.scene });
    return r.on;
  }
  function setRoomScene(id, sceneName) {
    if (!SCENES[sceneName]) return;
    const r = room(id);
    r.auto = false;
    r.scene = sceneName === 'off' ? r.scene : sceneName;
    r.on = sceneName !== 'off';
    bus.emit('lights:room', { room: id, on: r.on, scene: sceneName });
  }
  function setAuto(interiorOn, exteriorOn) {
    if (interiorOn === autoInterior && exteriorOn === autoExterior) return;
    const changedI = interiorOn !== autoInterior, changedE = exteriorOn !== autoExterior;
    autoInterior = interiorOn; autoExterior = exteriorOn;
    for (const r of roomState.values()) {
      if (r.exterior ? changedE : changedI) { r.auto = true; r.on = r.exterior ? exteriorOn : interiorOn; }
    }
  }
  function resetRooms() {
    for (const r of roomState.values()) { r.auto = true; r.scene = 'warm'; r.on = r.exterior ? autoExterior : autoInterior; }
  }

  // ----------------------------------------------------------------- update
  const camPos = new THREE.Vector3();
  let assignT = 0, shadowT = 0, shadowFlip = 0;
  const ranked = [];
  const tmpColor = new THREE.Color();

  function score(f) {
    const lvl = f.lvl > 0 ? f.lvl : target(f);
    if (lvl <= 0 || f.intensity <= 0) return 0;
    const dx = f.position.x - camPos.x, dz = f.position.z - camPos.z;
    let dy = f.position.y - camPos.y;
    const camLevel = levelAtY(camPos.y);
    let s = f.intensity * lvl;
    if (f.level !== camLevel && !f.double) { s *= 0.08; dy *= 3; }
    const d2 = dx * dx + dz * dz + dy * dy;
    const reach = f.distance + 14;
    if (d2 > reach * reach) return 0;
    return s / (1 + d2 * 0.35);
  }

  function assign(list, n) {
    // desired = top-n fixtures; lights holding a non-desired fixture fade out,
    // free lights pick up desired fixtures that have no light yet
    const desired = ranked.slice(0, n);
    const held = new Set();
    for (const p of list) {
      if (p.fixture && desired.includes(p.fixture)) { p.leaving = false; held.add(p.fixture); }
      else if (p.fixture) p.leaving = true;
    }
    for (const f of desired) {
      if (held.has(f)) continue;
      const free = list.find((p) => !p.fixture);
      if (!free) break;
      free.fixture = f; free.leaving = false; free.fade = 0; held.add(f);
      if (free.shadow) free.light.shadow.needsUpdate = true;
    }
  }

  function update(dt) {
    camera.getWorldPosition(camPos);
    const k = 1 - Math.exp(-dt * 7);
    for (const f of fixtures) {
      const t = target(f);
      if (f.lvl < 0) f.lvl = t;
      else f.lvl += (t - f.lvl) * k;
      if (Math.abs(f.lvl - t) < 0.002) f.lvl = t;
      for (const m of f.mats) m.mat.emissiveIntensity = m.base * f.lvl;
    }

    assignT -= dt;
    if (assignT <= 0) {
      assignT = 0.15;
      ranked.length = 0;
      for (const f of fixtures) { f.score = score(f); if (f.score > 0.002) ranked.push(f); }
      ranked.sort((a, b) => b.score - a.score);
      // shadow lights take the 2 strongest within reach; the rest of the pool takes the next ones
      if (shadowPool.length) {
        const near = ranked.filter((f) => f.position.distanceToSquared(camPos) < 100);
        const saved = ranked.splice(0, ranked.length, ...near);
        assign(shadowPool, shadowPool.length);
        ranked.splice(0, ranked.length, ...saved.filter((f) => !shadowPool.some((p) => p.fixture === f && !p.leaving)));
      }
      assign(pool, pool.length);
    }

    for (const p of [...pool, ...shadowPool]) {
      const f = p.fixture;
      if (!f) { p.light.intensity = 0; continue; }
      p.fade = p.leaving ? Math.max(0, p.fade - dt * 4) : Math.min(1, p.fade + dt * 4);
      const r = room(f.room);
      tmpColor.copy(f.color).multiply(SCENES[r.scene]?.tint || SCENES.warm.tint);
      p.light.color.copy(tmpColor);
      p.light.position.copy(f.position);
      p.light.distance = f.distance;
      p.light.intensity = f.intensity * f.lvl * p.fade;
      if (p.leaving && p.fade <= 0) { p.fixture = null; p.light.intensity = 0; }
    }

    // cube shadows are expensive: refresh at ~8 Hz, alternating lights
    if (shadowPool.length) {
      shadowT -= dt;
      if (shadowT <= 0) {
        shadowT = 0.125;
        const p = shadowPool[shadowFlip++ % shadowPool.length];
        if (p.fixture) p.light.shadow.needsUpdate = true;
      }
    }
  }

  const api = {
    addFixture, toggleRoom, setRoomScene,
    isRoomOn: (id) => room(id).on,
    roomScene: (id) => (room(id).on ? room(id).scene : 'off'),
    setAuto, resetRooms, update,
    get fixtureCount() { return fixtures.size; },
    setQuality(q) {
      const held = [...pool, ...shadowPool].length;
      if ((q === 'high' ? 12 : 6) === held) return;
      buildPool(q);
      assignT = 0;
    },
    SCENES: Object.keys(SCENES),
  };
  return api;
}
