// Vehicles (docs/ARCHITECTURE.md §3, §14): drives the cars and the boat that
// OUTDOOR builds (ctx.outdoor.vehicles). Each vehicle gets an interactable
// ("Drive" / "Horn"); entering locks the player into the seat, hands the camera
// to rig.follow(), and runs simple arcade physics:
//   cars: bicycle model on the front court, driveway, connector and car court
//         (+ garden lawns once the garden is unlocked), colliding with every
//         ground collider (walls, fences of locked zones, furniture, other cars).
//   boat: throttle / rudder on the river (|x| <= 400), avoiding the dock, with
//         bow lift, roll, propeller spin and a pooled foam wake.
// ctx.vehicles = { list, current, enter(idOrKind), exit(force), isUnlocked(id), update, setQuality }
import * as THREE from 'three';
import { outdoor as OUT, STAGES } from '../world/zones.js';
import { overlay, fade } from '../ui/activity/base.js';

const TC = OUT.turningCircle, FOUNT = OUT.fountain, DRIVE = OUT.driveway, LOT = OUT.parkingLot;
const CONNECTOR = { x0: 26, x1: LOT.x0, z0: 37.5, z1: 44 };
const FRONT = { x0: 8.5, x1: 31.5, z0: 31, z1: 99 };
const GARDEN = { x0: -66, x1: 8.6, z0: 25, z1: 96 };
const GARDEN_NO = [
  { c: [-32, 30], r: 7.2 }, // koi pond
];
const GARDEN_NO_RECT = [
  [-21.8, -2.2, 40.2, 71.8], // parterre beds
  [-48.5, -39.5, 38.5, 45.5], // herb garden
  [-16.5, -7.5, 27.5, 34.5], // pergola
];
const DOCK = OUT.dock;

const CAR = {
  'car-gt': { max: 46, accel: 8.5, wheelbase: 2.75, wheelR: 0.35 },
  'car-suv': { max: 38, accel: 7.0, wheelbase: 2.95, wheelR: 0.38 },
  'car-roadster': { max: 40, accel: 7.5, wheelbase: 2.5, wheelR: 0.33 },
};
const DEFAULT_CAR = { max: 38, accel: 7, wheelbase: 2.8, wheelR: 0.35 };

const inRect = (x, z, r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
const inArr = (x, z, a) => x >= a[0] && x <= a[1] && z >= a[2] && z <= a[3];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const approach = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

export function installVehicles(ctx) {
  const { bus, input, ground } = ctx;
  const entries = new Map();
  let ready = false;
  let current = null;
  let busy = false; // entering / exiting animation
  const tweens = [];
  const held = new Set();
  let colliders = [];
  let time = 0;

  // ---------------------------------------------------------------- helpers
  function rawList() {
    const o = ctx.outdoor?.vehicles;
    return Array.isArray(o) ? o : (Array.isArray(o?.list) ? o.list : []);
  }
  function tween(dur, fn, done) { tweens.push({ t: 0, dur, fn, done }); }
  function stageNow() { return ctx.progress?.stage ?? ctx.state.progress.stage ?? 1; }
  function isUnlockedEntry(e) {
    const u = e.v.unlock || {};
    if (u.stage != null && stageNow() < u.stage) return false;
    if (u.reward) {
      const rw = ctx.state.progress.rewards || [];
      if (!(Array.isArray(rw) ? rw.includes(u.reward) : rw[u.reward]) && !ctx.tasks?.hasReward?.(u.reward)) return false;
    }
    return true;
  }
  function lockHint(e) {
    const u = e.v.unlock || {};
    if (u.stage != null && stageNow() < u.stage) return `Unlocks with stage ${u.stage} · ${STAGES[u.stage]?.name || ''}`;
    if (u.reward) return 'Reward — complete tasks in the house menu (Tab) to earn it';
    return '';
  }
  function footprintBox(e) {
    const o = e.v.object;
    const [w, d] = e.v.footprint || (e.kind === 'boat' ? [2.4, 7] : [2, 4.8]);
    const c = Math.abs(Math.cos(o.rotation.y)), s = Math.abs(Math.sin(o.rotation.y));
    const hx = (w * c + d * s) / 2, hz = (w * s + d * c) / 2;
    return { x0: o.position.x - hx, x1: o.position.x + hx, z0: o.position.z - hz, z1: o.position.z + hz, y0: o.position.y, y1: o.position.y + 1.6 };
  }
  function setParkedCollider(e) {
    if (e.kind !== 'car') return;
    ground.setGroup?.(`vehicle:${e.id}`, [footprintBox(e)], true);
  }

  function setup() {
    if (ready) return;
    const list = rawList();
    if (!list.length || !ctx.interaction?.register) return;
    ready = true;
    for (const v of list) {
      const o = v.object;
      const e = {
        id: v.id, kind: v.kind, v,
        home: { x: o.position.x, y: o.position.y, z: o.position.z, yaw: o.rotation.y },
        spec: v.kind === 'car' ? (CAR[v.id] || DEFAULT_CAR) : null,
        speed: 0, steer: 0, rudder: 0, yaw: o.rotation.y, lightsOn: false, hornT: 0,
        doors: (v.parts?.doors || []).map((p) => ({ p, closed: p.rotation.y, open: p.rotation.y + (p.userData.openAngle ?? 1.0) })),
        lightBase: null,
      };
      const lm = v.parts?.lights || {};
      e.lightBase = { head: lm.head?.emissiveIntensity, tail: lm.tail?.emissiveIntensity };
      const pos = new THREE.Vector3();
      e.handle = ctx.interaction.register({
        id: `vehicle:${v.id}`,
        label: v.name || (v.kind === 'boat' ? 'Boat' : 'Car'),
        object: o,
        dynamic: true,
        lookHeight: 0.8,
        position: () => o.getWorldPosition(pos),
        radius: v.kind === 'boat' ? 5.2 : 3.3,
        priority: 2,
        enabled: true,
        actions: () => (current ? [] : [
          { key: 'E', label: v.kind === 'boat' ? `Take ${v.name || 'the boat'} out` : `Drive the ${v.name || 'car'}`, enabled: () => isUnlockedEntry(e), hint: lockHint(e), run: () => api.enter(v.id) },
          { key: 'F', label: v.kind === 'boat' ? 'Sound the horn' : 'Honk', run: () => ctx.audio?.sfx?.('horn', { position: o.position, volume: 0.7 }) },
        ]),
      });
      entries.set(v.id, e);
    }
    const vid = ctx.state.player?.vehicle;
    if (vid) { ctx.state.player.vehicle = null; ctx.requestSave?.(); }
  }

  // ---------------------------------------------------------------- HUD
  let hud = null;
  function showHud(e) {
    hud = overlay('act-vehicle-hud');
    hud.root.style.cssText = 'position:fixed;right:20px;bottom:84px;min-width:150px;padding:14px 18px;border-radius:var(--ui-radius,18px);background:var(--ui-bg,rgba(14,16,18,.72));backdrop-filter:blur(var(--ui-blur,18px));border:1px solid var(--ui-border,rgba(255,255,255,.09));color:var(--ui-text,#f3efe8);font:500 12px var(--font-ui,system-ui);text-align:right;pointer-events:none;z-index:30';
    hud.root.innerHTML = `<div style="color:var(--ui-muted,#a59f95);letter-spacing:.08em;text-transform:uppercase;font-size:11px">${e.v.name || ''}</div>
      <div style="display:flex;align-items:baseline;justify-content:flex-end;gap:6px"><span class="spd" style="font:600 44px var(--font-display,Georgia,serif);line-height:1.1">0</span><span>${e.kind === 'boat' ? 'kn' : 'km/h'}</span></div>
      <div class="gear" style="color:var(--ui-accent,#d6b27c);font-weight:600;letter-spacing:.1em">P</div>`;
    hud.show();
    hud.spd = hud.root.querySelector('.spd');
    hud.gear = hud.root.querySelector('.gear');
    hud.last = '';
  }
  function updateHud(e, throttle) {
    if (!hud) return;
    const v = e.kind === 'boat' ? Math.abs(e.speed) * 1.944 : Math.abs(e.speed) * 3.6;
    const txt = `${Math.round(v)}`;
    const gear = e.speed < -0.3 ? 'R' : Math.abs(e.speed) < 0.3 && !throttle ? 'N' : e.kind === 'boat' ? 'AHEAD' : 'D';
    const sig = txt + gear + (e.lightsOn ? 'L' : '');
    if (sig === hud.last) return;
    hud.last = sig;
    hud.spd.textContent = txt;
    hud.gear.textContent = `${gear}${e.lightsOn ? ' · LIGHTS' : ''}`;
  }

  // ---------------------------------------------------------------- doors / lights
  function doors(e, open, delay = 0) {
    if (!e.doors.length) return;
    tween(delay + 0.55, (k) => {
      const t = clamp((k * (delay + 0.55) - delay) / 0.55, 0, 1);
      const s = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      for (const d of e.doors) {
        const from = open ? d.closed : d.open, to = open ? d.open : d.closed;
        d.p.rotation.y = from + (to - from) * s;
      }
    });
  }
  function setLights(e, on, braking = false) {
    const lm = e.v.parts?.lights || {};
    if (lm.head && e.lightBase.head != null) lm.head.emissiveIntensity = on ? 3.2 : e.lightBase.head;
    if (lm.tail && e.lightBase.tail != null && lm.tail !== lm.head) lm.tail.emissiveIntensity = braking ? 3.0 : on ? 1.4 : e.lightBase.tail;
  }

  // ---------------------------------------------------------------- camera
  function follow(e) {
    const rig = ctx.rig;
    if (!rig?.follow) return;
    const seat = e.v.seat || { x: 0, y: 1.1, z: 0 };
    const first = rig.mode === 'first';
    const off = first ? { x: seat.x, y: seat.y + 0.12, z: seat.z } : e.kind === 'boat' ? { x: 0, y: 3.4, z: -10 } : { x: 0, y: 2.1, z: -6.6 };
    rig.follow(e.v.object, off);
  }

  // ---------------------------------------------------------------- enter / exit
  function findEntry(idOrKind) {
    if (entries.has(idOrKind)) return entries.get(idOrKind);
    const pp = ctx.player?.position;
    let best = null, bd = Infinity;
    for (const e of entries.values()) {
      if (idOrKind && e.kind !== idOrKind) continue;
      if (!isUnlockedEntry(e)) continue;
      const d = pp ? e.v.object.position.distanceToSquared(pp) : 0;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function enter(idOrKind) {
    setup();
    if (current || busy) return false;
    const e = findEntry(idOrKind);
    if (!e) { bus.emit('toast', { text: idOrKind === 'boat' ? 'No boat available yet' : 'No vehicle available yet', icon: 'steer' }); return false; }
    if (!isUnlockedEntry(e)) { bus.emit('toast', { text: lockHint(e) || 'Locked', icon: 'lock' }); return false; }
    if (ctx.activities?.current) ctx.activities.stop();
    const o = e.v.object;
    o.rotation.order = 'YXZ';
    e.yaw = o.rotation.y;
    e.speed = 0; e.steer = 0; e.rudder = 0;
    current = e;
    busy = true;
    o.userData.driven = true;
    ground.enableGroup?.(`vehicle:${e.id}`, false);
    const sfx = ctx.audio?.sfx;
    if (e.kind === 'car') { doors(e, true); sfx?.('carDoor', { position: o.position }); doors(e, false, 0.9); setTimeout(() => sfx?.('carDoor', { position: o.position, volume: 0.6 }), 1300); }
    const seat = e.v.seat || { x: 0, y: 1, z: 0 };
    const seatW = o.localToWorld(new THREE.Vector3(seat.x, Math.max(0, seat.y - 0.6), seat.z));
    ctx.player?.lockTo?.({ position: seatW, yaw: e.yaw, pose: 'drive' });
    if (ctx.player) ctx.player.inVehicle = e.v;
    const ch = ctx.character?.object;
    if (ch) { e.charVisible = ch.visible; ch.visible = false; }
    follow(e);
    if (ctx.state.player) { ctx.state.player.vehicle = e.id; ctx.requestSave?.(); }
    showHud(e);
    held.clear();
    setTimeout(() => {
      if (current !== e) return;
      sfx?.('engineStart', { position: o.position, volume: 0.8 });
      e.loop = ctx.audio?.loop?.(e.kind === 'boat' ? 'boatEngine' : 'engine', { position: o.position, volume: 0.55 }) || null;
      busy = false;
    }, e.kind === 'car' ? 900 : 300);
    e.lightsOn = !!ctx.env?.isNight;
    setLights(e, e.lightsOn);
    bus.emit('hud:hint', e.kind === 'boat'
      ? 'W/S throttle · A/D steer · F horn · L lights · E — disembark (returns to the dock)'
      : 'W/S drive · A/D steer · Space handbrake · F horn · L lights · E — get out');
    bus.emit('vehicle:enter', { id: e.id, kind: e.kind });
    bus.emit('toast', { text: e.kind === 'boat' ? `Aboard ${e.v.name || 'the boat'} — explore the river` : `${e.v.name || 'Car'} — enjoy the drive`, icon: e.kind === 'boat' ? 'water' : 'steer' });
    return true;
  }

  function carExitSpot(e) {
    const o = e.v.object;
    const off = e.v.exitOffset || { x: 1.6, z: 0 };
    const y = o.position.y;
    colliders = ground.collidersFor(y + 0.4, y + 1.75, colliders);
    for (const sx of [1, -1]) {
      const p = o.localToWorld(new THREE.Vector3(off.x * sx, 0, off.z));
      if (!colliders.some((b) => p.x > b.x0 - 0.3 && p.x < b.x1 + 0.3 && p.z > b.z0 - 0.3 && p.z < b.z1 + 0.3)) return p;
    }
    return o.localToWorld(new THREE.Vector3(0, 0, -(e.v.footprint?.[1] || 4.8) / 2 - 1.2));
  }

  function finishExit(e, spot, yaw) {
    const o = e.v.object;
    e.loop?.stop?.(); e.loop = null;
    o.userData.driven = false;
    e.speed = 0;
    setLights(e, false);
    if (e.kind === 'car') setParkedCollider(e);
    try { ctx.rig?.follow?.(null); } catch { /* rig may not accept null */ }
    ctx.rig?.release?.();
    ctx.player?.release?.();
    if (ctx.player) ctx.player.inVehicle = null;
    const ch = ctx.character?.object;
    if (ch) ch.visible = e.charVisible ?? true;
    if (spot) {
      const gy = ground.heightAt ? ground.heightAt(spot.x, spot.z, spot.y + 0.5) : spot.y;
      ctx.player?.teleport?.(spot.x, Number.isFinite(gy) ? gy : spot.y, spot.z, yaw);
    }
    hud?.hide(); hud = null;
    if (ctx.state.player) { ctx.state.player.vehicle = null; ctx.requestSave?.(); }
    current = null;
    busy = false;
    held.clear();
    bus.emit('hud:hint', null);
    bus.emit('vehicle:exit', { id: e.id, kind: e.kind });
  }

  function placeHome(e) {
    const o = e.v.object;
    o.position.set(e.home.x, e.home.y, e.home.z);
    o.rotation.set(0, e.home.yaw, 0);
    e.yaw = e.home.yaw;
  }

  async function exit(force = false) {
    const e = current;
    if (!e || (busy && !force)) return false;
    if (!force && Math.abs(e.speed) > 1.5) { bus.emit('toast', { text: 'Slow down to get out', icon: 'steer' }); return false; }
    const o = e.v.object;
    const sfx = ctx.audio?.sfx;
    if (e.kind === 'car') {
      busy = true;
      if (!force) { doors(e, true); sfx?.('carDoor', { position: o.position }); doors(e, false, 0.8); }
      const spot = carExitSpot(e);
      const yaw = e.yaw;
      if (force) finishExit(e, spot, yaw);
      else setTimeout(() => { if (current === e) finishExit(e, spot, yaw); }, 500);
      return true;
    }
    // boat: always disembark onto the dock end
    busy = true;
    const dockSpot = new THREE.Vector3((DOCK.x0 + DOCK.x1) / 2 + 0.6, DOCK.y, DOCK.z0 + 1.2);
    const near = Math.hypot(o.position.x - e.home.x, o.position.z - e.home.z) < 10;
    if (force) { placeHome(e); finishExit(e, dockSpot, 0); return true; }
    if (near) {
      const from = { x: o.position.x, z: o.position.z, yaw: e.yaw };
      let dy = e.home.yaw - from.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      e.speed = 0;
      tween(1.4, (k) => {
        const s = k * k * (3 - 2 * k);
        o.position.x = from.x + (e.home.x - from.x) * s;
        o.position.z = from.z + (e.home.z - from.z) * s;
        e.yaw = from.yaw + dy * s;
        o.rotation.y = e.yaw;
      }, () => { if (current === e) { sfx?.('splash', { position: o.position, volume: 0.4 }); finishExit(e, dockSpot, 0); } });
    } else {
      await fade(true, 700);
      placeHome(e);
      if (current === e) finishExit(e, dockSpot, 0);
      bus.emit('toast', { text: `${e.v.name || 'The boat'} is moored back at the dock`, icon: 'water' });
      fade(false, 900);
    }
    return true;
  }

  // ---------------------------------------------------------------- drivable areas
  function carAreaOk(x, z) {
    if (!(x > OUT.bounds.x0 + 1 && x < OUT.bounds.x1 - 1 && z > OUT.bounds.z0 && z < OUT.bounds.z1 - 0.5)) return false;
    if (Math.hypot(x - FOUNT.x, z - FOUNT.z) < FOUNT.r + 0.5) return false;
    if (Math.hypot(x - TC.x, z - TC.z) < TC.r + 1.5) return true;
    if (x >= DRIVE.x0 - 1 && x <= DRIVE.x1 + 1 && z >= DRIVE.z0 - 4 && z <= DRIVE.z1 - 0.5) return true;
    if (inRect(x, z, CONNECTOR) || inRect(x, z, LOT) || inRect(x, z, FRONT)) return true;
    const gardenOpen = ctx.progress?.isUnlocked ? ctx.progress.isUnlocked('garden') : stageNow() >= (OUT.garden.stage || 12);
    if (gardenOpen && inRect(x, z, GARDEN)) {
      for (const n of GARDEN_NO) if (Math.hypot(x - n.c[0], z - n.c[1]) < n.r) return false;
      for (const r of GARDEN_NO_RECT) if (inArr(x, z, r)) return false;
      return true;
    }
    return false;
  }
  function boatAreaOk(x, z) {
    const w = ctx.outdoor?.water || {};
    const zc = w.zCenter ?? OUT.river.zCenter, hw = w.halfWidth ?? OUT.river.halfWidth;
    const x0 = w.x0 ?? -400, x1 = w.x1 ?? 400;
    if (x < Math.max(-400, x0 + 2) || x > Math.min(400, x1 - 2)) return false;
    if (z < zc - hw + 0.8 || z > zc + hw - 0.8) return false;
    if (x > DOCK.x0 - 0.6 && x < DOCK.x1 + 0.6 && z > DOCK.z0 - 0.8 && z < DOCK.z1) return false;
    return true;
  }
  function hitsCollider(x, z) {
    for (const b of colliders) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
    return false;
  }
  // Probe points around the hull / body at (x, z, yaw).
  const PROBE = [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5], [0, 0.5], [0, -0.5], [0.5, 0], [-0.5, 0]];
  function poseOk(e, x, z, yaw) {
    const [w, d] = e.v.footprint || (e.kind === 'boat' ? [2.4, 7] : [2, 4.8]);
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const [px, pz] of PROBE) {
      const lx = px * w * 0.92, lz = pz * d * 0.95;
      const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
      if (e.kind === 'boat') { if (!boatAreaOk(wx, wz)) return false; }
      else if (!carAreaOk(wx, wz) || hitsCollider(wx, wz)) return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- wake (boat)
  const WAKE_N = 28;
  const wake = [];
  let wakeT = 0, wakeI = 0;
  const wakeGeo = new THREE.PlaneGeometry(1, 1);
  wakeGeo.rotateX(-Math.PI / 2);
  function ensureWake() {
    if (wake.length) return;
    for (let i = 0; i < WAKE_N; i++) {
      const m = new THREE.Mesh(wakeGeo, new THREE.MeshBasicMaterial({ color: 0xf4f8fa, transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.renderOrder = 2;
      m.frustumCulled = false;
      ctx.scene.add(m);
      wake.push({ m, life: 0 });
    }
  }
  function updateWake(dt, e) {
    if (!wake.length) return;
    if (e && Math.abs(e.speed) > 1.5) {
      wakeT -= dt;
      if (wakeT <= 0) {
        wakeT = 0.09;
        const w = wake[wakeI++ % WAKE_N];
        const o = e.v.object;
        const back = -(e.v.footprint?.[1] || 7) / 2;
        w.m.position.set(o.position.x + Math.sin(e.yaw) * back, (ctx.outdoor?.water?.y ?? OUT.river.waterY) + 0.03, o.position.z + Math.cos(e.yaw) * back);
        w.m.rotation.y = e.yaw;
        w.life = 1;
        w.m.visible = true;
        w.m.scale.set(1.2, 1, 1.6);
      }
    }
    for (const w of wake) {
      if (w.life <= 0) continue;
      w.life -= dt / 2.6;
      if (w.life <= 0) { w.m.visible = false; continue; }
      w.m.material.opacity = w.life * 0.45;
      const s = 1.2 + (1 - w.life) * 4.5;
      w.m.scale.set(s, 1, 1.6 + (1 - w.life) * 2);
    }
  }

  // ---------------------------------------------------------------- physics
  const key = (...c) => (c.some((k) => input.keys.has(k) || held.has(k)) ? 1 : 0);

  function driveCar(e, dt) {
    const o = e.v.object;
    const S = e.spec;
    const throttle = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown');
    const steerIn = key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight');
    const hand = key('Space');
    const boost = key('ShiftLeft', 'ShiftRight') ? 1.35 : 1;
    let braking = false;
    if (throttle > 0) {
      if (e.speed < -0.3) { e.speed = approach(e.speed, 0, 16 * dt); braking = true; }
      else e.speed = Math.min(S.max * (boost > 1 ? 1 : 0.8), e.speed + S.accel * boost * (1 - e.speed / (S.max * 1.05)) * dt);
    } else if (throttle < 0) {
      if (e.speed > 0.3) { e.speed = approach(e.speed, 0, 16 * dt); braking = true; }
      else e.speed = Math.max(-8, e.speed - 4 * dt);
    } else {
      e.speed = approach(e.speed, 0, (1.2 + 0.012 * e.speed * e.speed) * dt);
    }
    if (hand) { e.speed = approach(e.speed, 0, 20 * dt); braking = true; }
    const maxSteer = 0.55 / (1 + Math.abs(e.speed) * 0.05);
    e.steer = approach(e.steer, steerIn * maxSteer, 2.4 * dt);
    const yawRate = (e.speed * Math.tan(e.steer)) / S.wheelbase * (hand ? 1.4 : 1);
    const ny = e.yaw + yawRate * dt;
    const nx = o.position.x + Math.sin(ny) * e.speed * dt;
    const nz = o.position.z + Math.cos(ny) * e.speed * dt;
    colliders = ground.collidersFor(o.position.y + 0.3, o.position.y + 1.4, colliders);
    const stuck = !poseOk(e, o.position.x, o.position.z, e.yaw); // e.g. parked under the carport roof line
    if (stuck || poseOk(e, nx, nz, ny)) {
      o.position.x = nx; o.position.z = nz; e.yaw = ny;
    } else if (poseOk(e, nx, o.position.z, e.yaw)) {
      o.position.x = nx; e.speed *= 0.9;
    } else if (poseOk(e, o.position.x, nz, e.yaw)) {
      o.position.z = nz; e.speed *= 0.9;
    } else {
      if (Math.abs(e.speed) > 5) { ctx.audio?.sfx?.('doorClose', { position: o.position, volume: clamp(Math.abs(e.speed) / 20, 0.3, 1) }); ctx.rig?.shake?.(clamp(Math.abs(e.speed) / 25, 0.1, 0.6)); }
      e.speed *= -0.2;
    }
    o.rotation.y = e.yaw;
    const gy = ground.heightAt ? ground.heightAt(o.position.x, o.position.z, o.position.y + 0.5) : 0;
    if (Number.isFinite(gy)) o.position.y += (gy - o.position.y) * Math.min(1, dt * 10);
    // body: slight pitch under accel / brake and roll in corners
    o.rotation.x = clamp(-(braking ? -0.02 : throttle * 0.012), -0.03, 0.03);
    o.rotation.z = clamp(-yawRate * e.speed * 0.0025, -0.04, 0.04);
    const P = e.v.parts || {};
    const spin = (e.speed * dt) / S.wheelR;
    for (const w of P.wheels || []) w.rotation.x += spin;
    for (const s of P.steerPivots || []) s.rotation.y = e.steer;
    if (P.steering) P.steering.rotation.z = -e.steer * 4;
    e.loop?.setRate?.(0.7 + Math.abs(e.speed) / S.max * 1.5);
    e.loop?.setPosition?.(o.position);
    setLights(e, e.lightsOn, braking);
    updateHud(e, throttle);
  }

  function driveBoat(e, dt) {
    const o = e.v.object;
    const throttle = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown');
    const rud = key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight');
    const boost = key('ShiftLeft', 'ShiftRight') ? 1.3 : 1;
    const max = 15 * boost;
    if (throttle > 0) e.speed = Math.min(max, e.speed + 3.6 * boost * dt);
    else if (throttle < 0) e.speed = Math.max(-4, e.speed - (e.speed > 0 ? 6 : 2.2) * dt);
    e.speed -= e.speed * 0.22 * dt; // water drag
    e.rudder = approach(e.rudder, rud, 2 * dt);
    const steerK = clamp(Math.abs(e.speed) / 4, 0.18, 1) * (e.speed < -0.2 ? -1 : 1);
    const ny = e.yaw + e.rudder * 0.55 * steerK * dt;
    const nx = o.position.x + Math.sin(ny) * e.speed * dt;
    const nz = o.position.z + Math.cos(ny) * e.speed * dt;
    const stuck = !poseOk(e, o.position.x, o.position.z, e.yaw); // the mooring touches the dock margin
    if (stuck || poseOk(e, nx, nz, ny)) { o.position.x = nx; o.position.z = nz; e.yaw = ny; }
    else if (poseOk(e, o.position.x, o.position.z, ny)) { e.yaw = ny; e.speed *= 0.5; }
    else {
      if (Math.abs(e.speed) > 3) { ctx.audio?.sfx?.('splash', { position: o.position, volume: 0.6 }); ctx.rig?.shake?.(0.25); }
      e.speed *= -0.25;
    }
    const wy = ctx.outdoor?.water?.y ?? OUT.river.waterY;
    const plane = clamp(e.speed / 15, 0, 1);
    o.position.y = wy + 0.04 * Math.sin(time * 1.3) + 0.015 * Math.sin(time * 2.7) + plane * 0.08;
    o.rotation.y = e.yaw;
    o.rotation.x = -plane * 0.075 + 0.01 * Math.sin(time * 1.1);
    o.rotation.z = -e.rudder * plane * 0.09 + 0.01 * Math.sin(time * 0.83);
    const prop = e.v.parts?.propeller;
    if (prop) prop.rotation.z += (1.5 + Math.abs(e.speed) * 2.2) * dt * 6 * (e.speed < 0 ? -1 : 1);
    if (e.v.parts?.steering) e.v.parts.steering.rotation.z = -e.rudder * 1.2;
    e.loop?.setRate?.(0.6 + Math.abs(e.speed) / 15 * 1.3);
    e.loop?.setPosition?.(o.position);
    setLights(e, e.lightsOn);
    ensureWake();
    updateHud(e, throttle);
  }

  // ---------------------------------------------------------------- input
  bus.on('input:key', ({ code, repeat, event }) => {
    if (!current || !input.playing) return;
    if (event?.__consumed) return;
    held.add(code);
    if (repeat || !input.active) return;
    if (code === 'KeyE') { if (event) event.__consumed = true; exit(); }
    else if (code === 'KeyF' || code === 'KeyH') {
      if (event) event.__consumed = true;
      if (time - current.hornT > 0.6) { current.hornT = time; ctx.audio?.sfx?.('horn', { position: current.v.object.position, volume: 0.8 }); }
    } else if (code === 'KeyL') {
      if (event) event.__consumed = true;
      current.lightsOn = !current.lightsOn;
      ctx.audio?.sfx?.(current.lightsOn ? 'lightOn' : 'lightOff', { volume: 0.5 });
    }
  });
  bus.on('input:keyup', ({ code }) => held.delete(code));
  bus.on('camera:mode', () => { if (current) follow(current); });
  bus.on('game:pause', () => held.clear());
  const resetAll = () => {
    if (current) exit(true);
    for (const e of entries.values()) { placeHome(e); e.speed = 0; setParkedCollider(e); }
    for (const w of wake) { w.life = 0; w.m.visible = false; }
  };
  bus.on('game:reset', resetAll);
  bus.on('game:loaded', resetAll);

  // ---------------------------------------------------------------- api
  const api = {
    get list() { setup(); return [...entries.values()].map((e) => e.v); },
    get current() { return current ? { id: current.id, kind: current.kind, name: current.v.name, speed: current.speed, object: current.v.object } : null; },
    enter,
    exit,
    isUnlocked(id) { setup(); const e = entries.get(id); return e ? isUnlockedEntry(e) : false; },
    update(dt) {
      if (!ready) setup();
      for (let i = tweens.length - 1; i >= 0; i--) {
        const t = tweens[i];
        t.t += dt;
        const k = Math.min(1, t.t / t.dur);
        t.fn(k);
        if (k >= 1) { tweens.splice(i, 1); t.done?.(); }
      }
      if (!input.playing) return;
      time += dt;
      const e = current;
      if (e && !busy) {
        if (e.kind === 'boat') driveBoat(e, dt);
        else driveCar(e, dt);
      } else if (e && e.kind === 'boat' && busy) {
        // keep bobbing while mooring
        const o = e.v.object;
        o.position.y = (ctx.outdoor?.water?.y ?? OUT.river.waterY) + 0.04 * Math.sin(time * 1.3);
      }
      updateWake(dt, e && e.kind === 'boat' ? e : null);
    },
    setQuality(q) {
      for (const w of wake) w.m.material.opacity = q === 'low' ? 0 : w.m.material.opacity;
    },
  };
  ctx.vehicles = api;
  setup();
  return api;
}
