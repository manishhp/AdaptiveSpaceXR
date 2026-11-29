// Geometry / scene helpers shared by every activity: anchors in world space,
// object bounds, surface heights, hand following, animated doors & drawers,
// slot look-ups. Everything is defensive: furniture builders may omit parts.
import * as THREE from 'three';
import { createMusicPlayer } from './synth.js';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _box = new THREE.Box3();
const _ray = new THREE.Raycaster();
const DOWN = new THREE.Vector3(0, -1, 0);

// ------------------------------------------------------------------ shared store
export const store = {
  photos: [], // { dataURL, time } newest first, max 12
  served: null, // { group, recipe, name, quality }
  music: null,
  guests: null,
};

export function musicPlayer(ctx) {
  if (!store.music) store.music = createMusicPlayer(ctx);
  return store.music;
}

// ------------------------------------------------------------------ transforms
export function objectYaw(object) {
  object.updateWorldMatrix(true, false);
  object.getWorldQuaternion(_q);
  _v.set(0, 0, 1).applyQuaternion(_q);
  return Math.atan2(_v.x, _v.z);
}

export function forwardOf(yaw, out = new THREE.Vector3()) {
  return out.set(Math.sin(yaw), 0, Math.cos(yaw));
}

export function bboxOf(object, out = new THREE.Box3()) {
  object.updateWorldMatrix(true, true);
  return out.setFromObject(object);
}

// World anchor {position, yaw, found}. Missing anchors fall back to a spot in
// front of the object facing it (stand) or on it (seat / sleep).
export function anchorWorld(object, name) {
  const yaw0 = objectYaw(object);
  const anchors = object.userData?.anchors || {};
  const a = (name && anchors[name]) || null;
  if (a) {
    const p = object.localToWorld(new THREE.Vector3(a.x || 0, a.y || 0, a.z || 0));
    return { position: p, yaw: yaw0 + (a.yaw || 0), found: true };
  }
  bboxOf(object, _box);
  const size = _box.getSize(new THREE.Vector3());
  const c = _box.getCenter(new THREE.Vector3());
  const floorY = _box.min.y;
  const seatLike = /seat|sleep|bed|bath|sofa|lie|bench/i.test(name || '');
  if (seatLike) {
    return { position: new THREE.Vector3(c.x, floorY + Math.min(0.45, size.y * 0.5), c.z), yaw: yaw0, found: false };
  }
  // stand in front (+Z of the object) facing it
  const d = Math.max(size.x, size.z) * 0.5;
  const f = forwardOf(yaw0);
  const local = object.worldToLocal(c.clone());
  const depth = Math.abs(local.z) + 0.5;
  const p = c.clone().addScaledVector(f, Math.min(d, depth) * 0.6 + 0.55);
  p.y = floorY;
  return { position: p, yaw: yaw0 + Math.PI, found: false };
}

// Height of the highest object surface under (x, z), searched from `fromY` downwards.
export function surfaceY(object, x, z, fromY, fallback) {
  _ray.set(new THREE.Vector3(x, fromY, z), DOWN);
  _ray.far = 3;
  const hits = _ray.intersectObject(object, true);
  for (const h of hits) {
    if (h.object.visible === false) continue;
    if (h.face && h.face.normal) {
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (n.y < 0.6) continue;
    }
    return h.point.y;
  }
  return fallback;
}

// A worktop spot on `object` between its centre and the character anchor.
// Returns { position, yaw } where yaw makes local +Z face the character.
export function workSpot(object, anchor, { reach = 0.45, maxHeight = 1.25 } = {}) {
  bboxOf(object, _box);
  const c = _box.getCenter(new THREE.Vector3());
  const size = _box.getSize(new THREE.Vector3());
  const a = anchor?.position || c;
  const dir = new THREE.Vector3(a.x - c.x, 0, a.z - c.z);
  const len = dir.length();
  if (len < 1e-3) dir.set(0, 0, 1); else dir.divideScalar(len);
  const half = Math.min(size.x, size.z) * 0.5;
  const p = c.clone().addScaledVector(dir, Math.max(0, Math.min(len - reach, half - 0.22)));
  const floorY = _box.min.y;
  const top = surfaceY(object, p.x, p.z, floorY + maxHeight, floorY + Math.min(0.92, size.y));
  p.y = top;
  return { position: p, yaw: Math.atan2(dir.x, dir.z) };
}

// ------------------------------------------------------------------ hands
export function findHand(character) {
  const obj = character?.object;
  if (!obj) return null;
  if (obj.userData?.hand) return obj.userData.hand;
  let best = null;
  obj.traverse((o) => {
    if (best) return;
    const n = (o.name || '').toLowerCase();
    if (/(right.?hand|hand.?r\b|hand_r|r_hand|handr|mixamorigrighthand|wrist.?r|hand\.r)/.test(n)) best = o;
  });
  return best;
}

// Keeps `mesh` (added to the scene) at the character's right hand every frame.
export function handFollower(ctx, mesh, { offset = new THREE.Vector3(0.22, 1.05, 0.32), handOffset = new THREE.Vector3(0, 0, 0) } = {}) {
  ctx.scene.add(mesh);
  const hand = findHand(ctx.character);
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  return {
    mesh,
    update() {
      const ch = ctx.character?.object;
      const yaw = ctx.player?.heading ?? (ch ? objectYaw(ch) : 0);
      if (hand) {
        hand.getWorldPosition(mesh.position);
        mesh.position.add(_v.copy(handOffset).applyAxisAngle(up, yaw));
      } else {
        const base = ch ? ch.getWorldPosition(_v) : (ctx.player?.position || _v.set(0, 0, 0));
        mesh.position.copy(offset).applyAxisAngle(up, yaw).add(base);
      }
      q.setFromAxisAngle(up, yaw);
      mesh.quaternion.copy(q);
    },
    remove() { mesh.removeFromParent(); },
  };
}

// ------------------------------------------------------------------ parts
export function partsList(object, ...names) {
  const parts = object?.userData?.parts || {};
  const out = [];
  for (const n of names) {
    const p = parts[n];
    if (!p) continue;
    if (Array.isArray(p)) out.push(...p.filter(Boolean)); else out.push(p);
  }
  return out;
}

// Animates door pivots (rotation.y) and drawers (position.z) open or closed.
// Builders may give part.userData.openAngle / openSlide to override defaults.
export function animateOpen(tweenFn, object, open, { doors = ['door', 'doors', 'lid'], drawers = ['drawer', 'drawers'], duration = 0.6 } = {}) {
  const ds = partsList(object, ...doors);
  const dr = partsList(object, ...drawers);
  ds.forEach((p, i) => {
    if (p.userData.__closedRot == null) p.userData.__closedRot = p.rotation.y;
    const angle = p.userData.openAngle ?? object.userData.openAngle ?? ((i % 2 ? -1 : 1) * 1.65);
    const from = p.rotation.y;
    const to = p.userData.__closedRot + (open ? angle : 0);
    tweenFn(duration + i * 0.05, (t) => { p.rotation.y = from + (to - from) * ease(t); });
  });
  dr.forEach((p, i) => {
    if (p.userData.__closedZ == null) p.userData.__closedZ = p.position.z;
    const slide = p.userData.openSlide ?? 0.32;
    const from = p.position.z;
    const to = p.userData.__closedZ + (open ? slide : 0);
    tweenFn(duration, (t) => { p.position.z = from + (to - from) * ease(t); }, null, i * 0.08);
  });
  return ds.length + dr.length;
}

export const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

// ------------------------------------------------------------------ slots
export function slotList(ctx) {
  const s = ctx.slots;
  if (Array.isArray(s)) return s;
  if (s?.list) return s.list;
  if (s?.all) return typeof s.all === 'function' ? s.all() : s.all;
  if (s instanceof Map) return [...s.values()];
  return [];
}

// Built slot entries ({ slot, object, damaged }) matching pred(slot, entry).
export function findBuilt(ctx, pred) {
  const out = [];
  for (const slot of slotList(ctx)) {
    const e = ctx.furniture?.get?.(slot.id);
    if (!e?.object) continue;
    if (pred(slot, e)) out.push({ ...e, slot });
  }
  return out;
}

export function nearest(list, pos) {
  let best = null, bd = Infinity;
  for (const e of list) {
    const p = e.object.getWorldPosition(_v);
    const d = (p.x - pos.x) ** 2 + (p.z - pos.z) ** 2;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

export function roomOfSlot(slot) {
  return slot?.room || null;
}

export function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
    const m = o.material;
    if (m && !m.userData?.shared) (Array.isArray(m) ? m : [m]).forEach((x) => { if (x.userData?.own) { x.map?.dispose?.(); x.dispose(); } });
  });
}

// Owned material helper (disposed with the tree).
export function ownMat(mat) {
  mat.userData.own = true;
  return mat;
}
