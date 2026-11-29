// Fast travel helpers: safe arrival points for rooms / zones / slots and a
// fading teleport.
import { rooms, outdoor, LEVEL_Y, roomById } from '../world/zones.js';

const ZONE_POINTS = {
  frontyard: { x: 20, z: 56 },
  garden: { x: -12, z: 40 },
  parking: { x: 57, z: 43 },
  riverside: { x: 20, z: -5 },
  staircase: { x: 20, z: 14.6 },
};

// yaw convention: yaw 0 looks towards -z.
const yawTowards = (dx, dz) => Math.atan2(-dx, -dz);

function blocked(ctx, x, z, y) {
  const boxes = ctx.ground?.collidersFor?.(y + 0.4, y + 1.75) || [];
  const r = 0.45;
  for (const b of boxes) if (x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return true;
  return false;
}

function groundY(ctx, x, z, y) {
  const g = ctx.ground?.heightAt?.(x, z, y + 0.2);
  return Number.isFinite(g) ? g : y;
}

export function areaPoint(ctx, id) {
  const r = roomById(id);
  if (r) {
    const y = LEVEL_Y[r.level] ?? 0;
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    let best = null, bestD = Infinity;
    for (let ix = 0; ix <= 8; ix++) {
      for (let iz = 0; iz <= 8; iz++) {
        const x = r.x0 + 0.9 + (ix / 8) * (r.x1 - r.x0 - 1.8);
        const z = r.z0 + 0.9 + (iz / 8) * (r.z1 - r.z0 - 1.8);
        if (blocked(ctx, x, z, y)) continue;
        const d = Math.hypot(x - cx, z - cz);
        if (d < bestD) { bestD = d; best = { x, z }; }
      }
    }
    best ||= { x: cx, z: cz };
    return { x: best.x, y: groundY(ctx, best.x, best.z, y), z: best.z, yaw: yawTowards(cx - best.x, cz - best.z + 0.001) };
  }
  const p = ZONE_POINTS[id] || (outdoor[id] ? { x: (outdoor[id].x0 + outdoor[id].x1) / 2, z: (outdoor[id].z0 + outdoor[id].z1) / 2 } : { x: 20, z: 56 });
  return { x: p.x, y: groundY(ctx, p.x, p.z, 0), z: p.z, yaw: id === 'riverside' ? Math.PI : 0 };
}

// A standing point in front of a slot, facing it.
export function slotPoint(ctx, slot) {
  const y0 = slot.y ?? 0;
  const room = roomById(slot.room);
  if (slot.kind === 'finish' || slot.x == null) return areaPoint(ctx, slot.room);
  const a = ((slot.rot || 0) * Math.PI) / 180;
  const fx = Math.sin(a), fz = Math.cos(a);
  const reach = (slot.size?.d ?? 1) / 2 + 1.5;
  const tries = [reach, reach + 0.8, reach + 1.6, reach - 0.5];
  for (const d of tries) {
    for (const side of [0, 0.8, -0.8]) {
      let x = slot.x + fx * d + fz * side, z = slot.z + fz * d - fx * side;
      if (room) { x = Math.min(room.x1 - 0.5, Math.max(room.x0 + 0.5, x)); z = Math.min(room.z1 - 0.5, Math.max(room.z0 + 0.5, z)); }
      const level = room ? LEVEL_Y[room.level] : y0;
      if (blocked(ctx, x, z, level)) continue;
      return { x, y: groundY(ctx, x, z, level), z, yaw: yawTowards(slot.x - x, slot.z - z) };
    }
  }
  return areaPoint(ctx, slot.room);
}

export function teleport(ctx, p, then) {
  const go = () => {
    try {
      if (ctx.player?.teleport) ctx.player.teleport(p.x, p.y, p.z, p.yaw);
      else Object.assign(ctx.state.player, { x: p.x, y: p.y, z: p.z, yaw: p.yaw });
    } catch (err) { console.error('[ui] teleport failed', err); }
  };
  if (ctx.ui?.fade) return ctx.ui.fade(go).then(() => then?.());
  go();
  then?.();
  return Promise.resolve();
}

export const allRooms = rooms;
