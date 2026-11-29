// Renovation progress & stage unlocking (UIPROG). See docs/ARCHITECTURE.md §8.
// ctx.progress: stage, isUnlocked(id), canRenovate(slot), roomProgress(room),
// houseProgress(), stageProgress(n). A stage n+1 unlocks when every `key` slot
// of stage n is renovated (a stage without key slots unlocks straight away).
import { rooms, outdoor, openings, STAGES, roomById } from '../world/zones.js';

const EXTRA_NAMES = { staircase: 'Grand Staircase' };
const LAST_STAGE = STAGES.length - 1;

export function createProgress(ctx, slots) {
  const { state, bus } = ctx;
  const P = () => state.progress;

  // ---------------------------------------------------------------- lookup tables
  const areaStage = new Map();
  for (let i = 1; i < STAGES.length; i++) for (const a of STAGES[i].areas) if (!areaStage.has(a)) areaStage.set(a, i);
  for (const r of rooms) if (!areaStage.has(r.id)) areaStage.set(r.id, r.stage);
  for (const k of ['frontyard', 'garden', 'parking', 'riverside']) if (!areaStage.has(k)) areaStage.set(k, outdoor[k].stage);
  areaStage.set('stairs', areaStage.get('staircase') ?? 7);
  const openingLock = new Map(openings.filter((o) => o.lock).map((o) => [o.id, o.lock]));

  const areaName = (id) => roomById(id)?.name ?? outdoor[id]?.name ?? EXTRA_NAMES[id] ?? id;
  const areas = [];
  for (let i = 1; i < STAGES.length; i++) {
    for (const a of STAGES[i].areas) {
      const r = roomById(a);
      areas.push({
        id: a, name: areaName(a), stage: i,
        level: r ? r.level : 0,
        kind: r ? (r.outdoor ? 'terrace' : 'room') : outdoor[a] ? 'zone' : 'feature',
        blurb: r?.blurb ?? '',
      });
    }
  }
  // Slots whose room is not part of any stage (shouldn't happen, but keep them visible).
  for (const s of slots) {
    if (!areas.some((a) => a.id === s.room)) {
      areas.push({ id: s.room, name: areaName(s.room), stage: s.stage ?? 1, level: (s.y ?? 0) > 3 ? 1 : 0, kind: 'room', blurb: '' });
    }
  }

  const byRoom = new Map();
  for (const s of slots) {
    if (!byRoom.has(s.room)) byRoom.set(s.room, []);
    byRoom.get(s.room).push(s);
  }

  const renovated = (s) => P().selections[s.id] != null;
  const keySlots = (n) => slots.filter((s) => (s.stage ?? 1) === n && s.key);
  const stageSlots = (n) => slots.filter((s) => (s.stage ?? 1) === n);

  function stageOf(id) {
    if (areaStage.has(id)) return areaStage.get(id);
    if (openingLock.has(id)) return openingLock.get(id);
    const slot = slots.find((s) => s.id === id);
    if (slot) return slot.stage ?? 1;
    return 1;
  }

  const frac = (list) => (list.length ? list.filter(renovated).length / list.length : 0);

  function stageComplete(n) {
    const keys = keySlots(n);
    return keys.every(renovated); // [] -> true: stages without key slots never block
  }

  // ---------------------------------------------------------------- unlocking
  function lockIdsOf(n) {
    const ids = [];
    for (const [id, lock] of openingLock) if (lock === n) ids.push(id);
    for (const a of STAGES[n]?.areas ?? []) ids.push(a);
    if (n === (areaStage.get('staircase') ?? 7)) ids.push('stairs');
    return ids;
  }

  function broadcastLocks() {
    const stage = P().stage;
    for (let n = 1; n <= LAST_STAGE; n++) for (const id of lockIdsOf(n)) bus.emit('lock:changed', { id, locked: n > stage });
  }

  function check({ silent = false } = {}) {
    if (!slots.length) return false;
    let changed = false;
    if (!(P().stage >= 1)) P().stage = 1;
    while (P().stage < LAST_STAGE && stageComplete(P().stage)) {
      P().stage++;
      changed = true;
      const n = P().stage;
      for (const id of lockIdsOf(n)) bus.emit('lock:changed', { id, locked: false });
      if (!silent) bus.emit('stage:unlocked', { stage: n });
    }
    if (changed) ctx.requestSave();
    return changed;
  }

  const api = {
    get stage() { return P().stage || 1; },
    lastStage: LAST_STAGE,
    areas,
    stages: STAGES,
    stageName: (n) => STAGES[n]?.name ?? `Stage ${n}`,
    areaName,
    stageOf,
    isUnlocked: (id) => stageOf(id) <= (P().stage || 1),
    canRenovate: (slot) => !!slot && (slot.stage ?? 1) <= (P().stage || 1),
    isRenovated: (slotOrId) => P().selections[typeof slotOrId === 'string' ? slotOrId : slotOrId?.id] != null,
    slotsIn: (roomId) => byRoom.get(roomId) || [],
    roomProgress: (roomId) => frac(byRoom.get(roomId) || []),
    roomCounts(roomId) {
      const list = byRoom.get(roomId) || [];
      return { done: list.filter(renovated).length, total: list.length };
    },
    houseProgress: () => frac(slots),
    counts: () => ({ done: slots.filter(renovated).length, total: slots.length }),
    keySlots,
    stageSlots,
    stageProgress(n) {
      const keys = keySlots(n);
      if (!keys.length) return n < (P().stage || 1) ? 1 : 0;
      return frac(keys);
    },
    // Key pieces still missing for the current stage (drives the HUD objective).
    remainingKeys: () => keySlots(P().stage || 1).filter((s) => !renovated(s)),
    check,
    broadcastLocks,
  };

  bus.on('slot:renovated', () => check());
  const resync = () => { broadcastLocks(); check({ silent: true }); };
  bus.on('game:loaded', resync);
  bus.on('game:reset', resync);
  check({ silent: true });

  return api;
}
