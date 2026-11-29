// Furniture manager (UIPROG). Builds every renovation slot from the catalog —
// the selected design, or the damaged version — places it, registers its
// collider and light fixtures, and drives idle animations. Also installs the
// renovation flow, progress and tasks. See docs/ARCHITECTURE.md §8.
import * as THREE from 'three';
import { catalog } from '../world/catalog/index.js';
import { slots, slotById } from '../world/slots/index.js';
import { createProgress } from './progress.js';
import { createTasks } from './tasks.js';
import { createRenovation } from './renovation.js';

const DEG = Math.PI / 180;
const SYNC_RADIUS = 40; // slots this close to the player are built during install
const FRAME_BUDGET_MS = 6; // deferred building per frame

export function installFurniture(ctx) {
  const { scene, state, bus, ground } = ctx;
  ctx.catalog = catalog;
  ctx.slots = slots;

  const root = new THREE.Group();
  root.name = 'furniture';
  scene.add(root);

  const entries = new Map(); // slotId -> entry
  const animated = new Set(); // entries with userData.animate
  const pending = new Set(); // slot ids not built yet
  let queue = []; // build order for pending
  const warned = new Set();
  let quality = ctx.quality || 'high';
  let time = 0;

  const byRoom = new Map();
  for (const s of slots) {
    if (!byRoom.has(s.room)) byRoom.set(s.room, []);
    byRoom.get(s.room).push(s);
  }

  const isFinish = (slot) => slot.kind === 'finish';
  const finishPart = (slot) => slot.part ?? slot.params?.part ?? slot.category;

  function warnOnce(key, ...msg) {
    if (warned.has(key)) return;
    warned.add(key);
    console.warn(...msg);
  }

  function resolve(slot) {
    const cat = catalog[slot.category];
    if (!cat) { warnOnce(`cat:${slot.category}`, `[furniture] catalog category "${slot.category}" missing — slots using it are skipped`); return null; }
    const sel = state.progress.selections[slot.id];
    const opt = sel != null ? cat.options?.[sel] : null;
    return { cat, opt: opt || null, idx: opt ? sel : null };
  }

  function disposeHolder(holder) {
    if (!holder) return;
    holder.parent?.remove(holder);
    holder.traverse((o) => { if (o.geometry && !o.userData.keepGeometry) o.geometry.dispose(); });
  }

  function removeFixtures(entry) {
    for (const h of entry.fixtures) { try { h?.remove?.(); } catch { /* light pool gone */ } }
    entry.fixtures.length = 0;
  }

  function applyShadows(entry) {
    if (!entry.object) return;
    const big = !!entry.object.userData.footprint;
    const cast = quality === 'high' || big;
    entry.object.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material?.transparent && o.material.opacity < 0.6) { o.castShadow = false; o.receiveShadow = false; return; }
      o.castShadow = o.userData.noShadow ? false : cast;
      o.receiveShadow = true;
    });
  }

  function setCollider(slot, object, holder) {
    const id = `slot:${slot.id}`;
    const fp = object?.userData?.footprint;
    if (!fp || !(fp[0] > 0) || !(fp[1] > 0)) { ground.removeGroup(id); return; }
    const a = holder.rotation.y;
    const c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const hw = (fp[0] * c + fp[1] * s) / 2;
    const hd = (fp[0] * s + fp[1] * c) / 2;
    const x = holder.position.x, z = holder.position.z, y = slot.y ?? 0;
    ground.setGroup(id, [{ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, y0: y, y1: y + (slot.size?.h ?? 1), id }]);
  }

  function addFixtures(entry) {
    const fx = entry.object?.userData?.fixtures;
    if (!Array.isArray(fx) || !ctx.lighting?.addFixture) return;
    for (const f of fx) {
      try {
        const local = f.position?.isVector3 ? f.position.clone() : new THREE.Vector3(f.position?.x || 0, f.position?.y || 0, f.position?.z || 0);
        const world = entry.object.localToWorld(local);
        const h = ctx.lighting.addFixture({
          room: entry.slot.room, position: world, color: f.color, intensity: f.intensity,
          distance: f.distance, mats: f.mats || [], kind: f.kind || 'point', slotId: entry.slot.id,
        });
        if (h) entry.fixtures.push(h);
      } catch (err) { warnOnce(`fx:${entry.slot.id}`, `[furniture] fixture of ${entry.slot.id} failed`, err); }
    }
  }

  // (Re)builds one slot. With keepOld the previous holder stays in the scene
  // (colliders/fixtures already detached) so the renovation can animate it out.
  function buildSlot(slot, { keepOld = false } = {}) {
    pending.delete(slot.id);
    const prev = entries.get(slot.id);
    let old = null;
    if (prev) {
      removeFixtures(prev);
      animated.delete(prev);
      if (keepOld) old = prev.holder; else disposeHolder(prev.holder);
      entries.delete(slot.id);
    }
    const r = resolve(slot);
    if (!r) { ground.removeGroup(`slot:${slot.id}`); return { entry: null, old }; }
    const variant = state.progress.secondary[slot.id];

    if (isFinish(slot)) {
      try { ctx.house?.setFinish?.(slot.room, finishPart(slot), r.idx, variant); } catch (err) { warnOnce(`finish:${slot.id}`, `[furniture] setFinish ${slot.id} failed`, err); }
      const entry = { slot, holder: null, object: null, optionIndex: r.idx, option: r.opt, damaged: r.idx == null, fixtures: [], finish: true };
      entries.set(slot.id, entry);
      bus.emit('slot:built', { slot, object: null, option: r.opt, damaged: entry.damaged });
      return { entry, old };
    }

    let object = null;
    try {
      if (r.opt) object = r.opt.build(ctx, slot, variant);
      else if (r.cat.damaged) object = r.cat.damaged(ctx, slot);
      else warnOnce(`dmg:${slot.category}`, `[furniture] category "${slot.category}" has no damaged() builder`);
    } catch (err) {
      warnOnce(`build:${slot.id}`, `[furniture] building ${slot.id} failed`, err);
    }
    if (!object) object = new THREE.Group();

    const holder = new THREE.Group();
    holder.name = `slot:${slot.id}`;
    holder.position.set(slot.x ?? 0, slot.y ?? 0, slot.z ?? 0);
    holder.rotation.y = (slot.rot || 0) * DEG;
    holder.userData.slotId = slot.id;
    holder.add(object);
    object.traverse((o) => { o.userData.slotId = slot.id; });
    root.add(holder);
    holder.updateMatrixWorld(true);

    const entry = {
      slot, holder, object, optionIndex: r.idx, option: r.opt, damaged: r.idx == null, fixtures: [],
      animate: typeof object.userData.animate === 'function' ? object.userData.animate : null,
    };
    entries.set(slot.id, entry);
    applyShadows(entry);
    setCollider(slot, object, holder);
    addFixtures(entry);
    if (entry.animate) animated.add(entry);
    bus.emit('slot:built', { slot, object, option: r.opt, damaged: entry.damaged });
    return { entry, old };
  }

  function playerXZ() {
    const p = ctx.player?.position;
    if (p) return [p.x, p.y ?? 0, p.z];
    const s = state.player || {};
    return [s.x ?? 20, s.y ?? 0, s.z ?? 62];
  }

  function scheduleAll() {
    const [px, py, pz] = playerXZ();
    const dist = (s) => (isFinish(s) ? 0 : Math.hypot((s.x ?? 0) - px, (s.z ?? 0) - pz) + Math.abs((s.y ?? 0) - py) * 3);
    queue = slots.slice().sort((a, b) => dist(a) - dist(b));
    pending.clear();
    for (const s of queue) pending.add(s.id);
    // Finishes and everything close to the player are built right away.
    for (const s of queue) if (dist(s) <= SYNC_RADIUS) buildSlot(s);
    queue = queue.filter((s) => pending.has(s.id));
  }

  function drain(budgetMs) {
    if (!queue.length) return;
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < budgetMs) {
      const s = queue.shift();
      if (pending.has(s.id)) buildSlot(s);
    }
    if (!queue.length) bus.emit('furniture:ready');
  }

  function syncConditions() {
    if (!ctx.house?.setRoomCondition || !ctx.progress) return;
    for (const a of ctx.progress.areas) {
      try { ctx.house.setRoomCondition(a.id, ctx.progress.roomProgress(a.id)); } catch { /* house ignores unknown areas */ }
    }
  }

  function rebuildAll() {
    for (const e of entries.values()) { removeFixtures(e); disposeHolder(e.holder); ground.removeGroup(`slot:${e.slot.id}`); }
    entries.clear();
    animated.clear();
    scheduleAll();
    syncConditions();
  }

  function ensure(id) {
    if (pending.has(id)) { const s = slotById.get(id); if (s) buildSlot(s); }
    return entries.get(id) || null;
  }

  const _box = new THREE.Box3();
  const furniture = {
    root,
    get(id) {
      const e = ensure(id);
      if (!e) return null;
      return { slot: e.slot, object: e.object, holder: e.holder, optionIndex: e.optionIndex, option: e.option, damaged: e.damaged, fixtures: e.fixtures, finish: !!e.finish };
    },
    slot: (id) => slotById.get(id) || null,
    rebuild(id, opts) {
      const s = slotById.get(id);
      if (!s) return { entry: null, old: null };
      return buildSlot(s, opts);
    },
    rebuildAll,
    disposeObject: disposeHolder,
    slotsInRoom: (room) => byRoom.get(room) || [],
    all: () => slots,
    pick(raycaster) {
      const hits = raycaster.intersectObject(root, true);
      for (const h of hits) {
        let o = h.object, vis = true;
        for (let p = o; p; p = p.parent) if (!p.visible) { vis = false; break; }
        if (vis && o.userData.slotId) return o.userData.slotId;
      }
      return null;
    },
    // World-space bounds of a built slot (for camera focus / effects).
    bounds(id, target = new THREE.Box3()) {
      const e = ensure(id);
      if (!e?.holder) return null;
      target.makeEmpty();
      e.holder.updateMatrixWorld(true);
      _box.setFromObject(e.holder, true);
      if (_box.isEmpty()) {
        const s = e.slot;
        _box.setFromCenterAndSize(new THREE.Vector3(s.x ?? 0, (s.y ?? 0) + 0.5, s.z ?? 0), new THREE.Vector3(s.size?.w ?? 1, s.size?.h ?? 1, s.size?.d ?? 1));
      }
      return target.copy(_box);
    },
    isBuilt: (id) => entries.has(id),
    get pendingCount() { return pending.size; },
    setQuality(q) {
      quality = q;
      for (const e of entries.values()) applyShadows(e);
    },
    syncConditions,
  };
  ctx.furniture = furniture;

  ctx.progress = createProgress(ctx, slots);
  ctx.tasks = createTasks(ctx, slots);
  ctx.renovation = createRenovation(ctx);

  scheduleAll();
  syncConditions();
  if (!slots.length) console.warn('[furniture] no renovation slots defined');

  bus.on('game:loaded', rebuildAll);
  bus.on('game:reset', rebuildAll);

  return {
    update(dt) {
      time += dt;
      drain(FRAME_BUDGET_MS);
      for (const e of animated) {
        if (!e.holder.visible) continue;
        try { e.animate(dt, time); } catch (err) { warnOnce(`anim:${e.slot.id}`, `[furniture] animate ${e.slot.id} failed`, err); animated.delete(e); }
      }
      ctx.renovation.update(dt);
      ctx.tasks.update(dt);
    },
  };
}
