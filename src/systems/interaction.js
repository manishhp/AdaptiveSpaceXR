// Interaction manager (docs/ARCHITECTURE.md §9). Keeps a list of interactables,
// picks the one the player is next to and looking at, emits 'prompt' when the
// choice (or its actions) change, runs actions on keypress, and outlines the
// target with soft champagne corner brackets. Every furniture slot gets an
// interactable automatically from 'slot:built' (activities + Renovate).
import * as THREE from 'three';
import { STAGES, levelAtY } from '../world/zones.js';

const KEYS = ['E', 'F', 'G', 'Q', 'X'];
const _cf = new THREE.Vector3();
const _cp = new THREE.Vector3();
const _tp = new THREE.Vector3();
const _box = new THREE.Box3();

export function installInteraction(ctx) {
  const { bus, input, camera } = ctx;
  const items = new Set();
  const slotHandles = new Map();
  let current = null;
  let lastSig = '';
  let scanT = 0;
  let pulse = 0;

  // ------------------------------------------------------------ highlight
  const hlGeo = new THREE.BufferGeometry();
  hlGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 3), 3));
  const hlMat = new THREE.LineBasicMaterial({ color: 0xe8c995, transparent: true, opacity: 0.0, depthWrite: false, toneMapped: false });
  const hl = new THREE.LineSegments(hlGeo, hlMat);
  hl.frustumCulled = false;
  hl.renderOrder = 5;
  hl.visible = false;
  ctx.scene.add(hl);

  function frameBox(box) {
    const a = hlGeo.attributes.position.array;
    const { min, max } = box;
    const pad = 0.04;
    const x0 = min.x - pad, x1 = max.x + pad, y0 = min.y + 0.01, y1 = max.y + pad, z0 = min.z - pad, z1 = max.z + pad;
    const arm = Math.min(0.28, 0.3 * Math.min(x1 - x0, y1 - y0, z1 - z0) + 0.04);
    let i = 0;
    const seg = (ax, ay, az, bx, by, bz) => { a[i++] = ax; a[i++] = ay; a[i++] = az; a[i++] = bx; a[i++] = by; a[i++] = bz; };
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
      const sx = x === x0 ? 1 : -1, sy = y === y0 ? 1 : -1, sz = z === z0 ? 1 : -1;
      seg(x, y, z, x + sx * arm, y, z);
      seg(x, y, z, x, y + sy * arm, z);
      seg(x, y, z, x, y, z + sz * arm);
    }
    hlGeo.attributes.position.needsUpdate = true;
    hlGeo.computeBoundingSphere();
  }

  // ------------------------------------------------------------ registry
  function posOf(it, out) {
    const p = typeof it.position === 'function' ? it.position() : it.position;
    if (p) out.copy(p); else if (it.object) it.object.getWorldPosition(out); else out.set(0, -999, 0);
    return out;
  }
  function lookPoint(it, out) {
    if (it._center && !it.dynamic) return out.copy(it._center);
    posOf(it, out);
    out.y += it.lookHeight ?? 0.9;
    return out;
  }
  function actionsOf(it) {
    const a = typeof it.actions === 'function' ? it.actions() : it.actions;
    return Array.isArray(a) ? a : [];
  }

  function register(it) {
    if (it.object && !it.dynamic) {
      it.object.updateWorldMatrix(true, true);
      _box.setFromObject(it.object);
      if (!_box.isEmpty()) {
        it._box = _box.clone();
        it._center = _box.getCenter(new THREE.Vector3());
      }
    }
    items.add(it);
    const handle = {
      interactable: it,
      remove() {
        items.delete(it);
        if (current === it) setCurrent(null);
      },
      update(patch) { Object.assign(it, patch); lastSig = ''; },
    };
    it._handle = handle;
    return handle;
  }

  // ------------------------------------------------------------ selection
  function blocked() {
    return !ctx.player || ctx.rig?.mode === 'free' || !!ctx.activities?.current || !!ctx.player?.inVehicle || ctx.player?.frozen === true;
  }

  function scan() {
    const pp = ctx.player.position;
    if (!pp) return null;
    const plevel = ctx.player.level ?? levelAtY(pp.y);
    camera.getWorldPosition(_cp);
    camera.getWorldDirection(_cf);
    let best = null, bestScore = Infinity;
    for (const it of items) {
      if (it.enabled === false) continue;
      posOf(it, _tp);
      if (it.level != null && it.level !== plevel) continue;
      if (Math.abs(_tp.y - pp.y) > (it.dy ?? 1.5) && !(it.level != null)) {
        // object origins sit on their floor; allow wall items above head
        if (_tp.y < pp.y - 1.5 || _tp.y > pp.y + 2.6) continue;
      }
      // horizontal distance to the closest point of the box (or the position)
      let d;
      if (it._box) {
        const b = it._box;
        const dx = Math.max(b.min.x - pp.x, 0, pp.x - b.max.x);
        const dz = Math.max(b.min.z - pp.z, 0, pp.z - b.max.z);
        d = Math.hypot(dx, dz) + 0.35;
      } else d = Math.hypot(_tp.x - pp.x, _tp.z - pp.z);
      const radius = it.radius ?? 1.6;
      if (d > radius) continue;
      if (!actionsOf(it).length) continue;
      lookPoint(it, _tp);
      const v = _tp.sub(_cp);
      const len = v.length() || 1;
      const dot = v.dot(_cf) / len;
      if (dot < 0.25 && d > 0.9) continue; // behind / far off to the side
      let score = (d / radius) * 0.55 + (1 - dot) * 2.6 - (it.priority || 0) * 0.08;
      if (dot > 0.985) score -= 0.4; // looking right at it
      if (score < bestScore) { bestScore = score; best = it; }
    }
    return best;
  }

  function setCurrent(it) {
    if (current === it) return;
    current = it;
    lastSig = '';
    if (it?._box) { frameBox(it._box); hl.visible = true; pulse = 0; }
    else if (it?.object) {
      _box.setFromObject(it.object);
      if (!_box.isEmpty()) { frameBox(_box); hl.visible = true; pulse = 0; } else hl.visible = false;
    } else hl.visible = false;
    if (!it) emitPrompt(null);
  }

  function emitPrompt(it) {
    if (!it) {
      if (lastSig !== 'null') { lastSig = 'null'; bus.emit('prompt', null); }
      return;
    }
    const acts = actionsOf(it).map((a) => {
      const enabled = a.enabled ? !!a.enabled() : !a.disabled;
      return { key: a.key || 'E', label: a.label, disabled: !enabled, hint: !enabled ? (a.hint || '') : (a.hint && a.showHint ? a.hint : undefined) };
    });
    const sig = (it.label || '') + '|' + acts.map((a) => `${a.key}:${a.label}:${a.disabled ? 0 : 1}:${a.hint || ''}`).join(',');
    if (sig === lastSig) return;
    lastSig = sig;
    bus.emit('prompt', { title: it.label, actions: acts });
  }

  // ------------------------------------------------------------ keys
  bus.on('input:key', (ev) => {
    const { code, repeat, event } = ev;
    if (repeat || !input.active || event?.__consumed) return;
    if (!current || blocked()) return;
    if (!code.startsWith('Key')) return;
    const k = code.slice(3);
    const action = actionsOf(current).find((a) => (a.key || 'E') === k);
    if (!action) return;
    if (event) event.__consumed = true;
    const enabled = action.enabled ? !!action.enabled() : !action.disabled;
    if (!enabled) {
      ctx.audio?.sfx?.('click', { volume: 0.4 });
      bus.emit('toast', { text: action.hint || `${action.label} is not available yet`, icon: 'lock' });
      return;
    }
    try {
      action.run?.();
    } catch (err) {
      console.error('[interaction] action failed', err);
    }
    lastSig = '';
  });

  // ------------------------------------------------------------ slots
  function stageName(n) { return STAGES[n]?.name || `stage ${n}`; }

  function slotActions(slot, object, damaged) {
    return () => {
      const out = [];
      const used = new Set(['R']);
      const usable = !damaged || slot.damagedInteract;
      for (const spec of slot.interact || []) {
        if (!spec || !spec.id) continue;
        let key = (spec.key || 'E').toUpperCase();
        if (used.has(key) || !KEYS.includes(key)) key = KEYS.find((k) => !used.has(k));
        if (!key) break;
        used.add(key);
        const known = ctx.activities?.has ? ctx.activities.has(spec.id) : true;
        out.push({
          key,
          label: spec.label || spec.id,
          enabled: () => usable && known,
          hint: !usable ? 'Renovate to use' : (!known ? 'Coming soon' : undefined),
          run: () => ctx.activities?.start?.(spec.id, { slot, object, spec, interactable: slotHandles.get(slot.id)?.interactable }),
        });
      }
      const prog = ctx.progress;
      const stage = slot.stage ?? 1;
      const unlocked = prog?.isUnlocked ? (prog.isUnlocked(slot.room) || (prog.stage ?? ctx.state.progress.stage) >= stage) : (ctx.state.progress.stage >= stage);
      const can = prog?.canRenovate ? prog.canRenovate(slot) : unlocked;
      const verb = damaged ? 'Renovate' : 'Restyle';
      if (can) {
        out.push({ key: 'R', label: `${verb} ${(slot.label || 'item').toLowerCase()}`, run: () => bus.emit('renovate:open', { slotId: slot.id }) });
      } else if (!unlocked) {
        out.push({ key: 'R', label: 'Renovate (locked)', enabled: () => false, hint: `Unlocks with stage ${stage} · ${stageName(stage)}` });
      }
      return out;
    };
  }

  bus.on('slot:built', ({ slot, object, damaged }) => {
    if (!slot) return;
    slotHandles.get(slot.id)?.remove();
    slotHandles.delete(slot.id);
    if (!object || slot.kind === 'finish') return;
    object.updateWorldMatrix(true, true);
    _box.setFromObject(object);
    const size = _box.isEmpty() ? new THREE.Vector3(1, 1, 1) : _box.getSize(new THREE.Vector3());
    const hasActs = (slot.interact || []).length > 0;
    const h = register({
      id: `slot:${slot.id}`,
      label: slot.label || slot.category,
      object,
      position: object.getWorldPosition(new THREE.Vector3()),
      radius: hasActs ? 1.5 : 1.25,
      level: slot.y != null ? levelAtY(slot.y) : undefined,
      priority: hasActs ? 1 : 0,
      size,
      slot,
      damaged,
      actions: slotActions(slot, object, damaged),
    });
    slotHandles.set(slot.id, h);
  });

  // Doors etc. may unlock: refresh the prompt.
  for (const ev of ['stage:unlocked', 'lock:changed', 'slot:renovated']) bus.on(ev, () => { lastSig = ''; });
  bus.on('game:pause', () => emitPrompt(null));

  // ------------------------------------------------------------ api
  const api = {
    register,
    remove(handle) { handle?.remove?.(); },
    get current() { return current; },
    get items() { return items; },
    slotHandle: (slotId) => slotHandles.get(slotId) || null,
    refresh() { lastSig = ''; },
    update(dt) {
      if (!input.playing) { if (current) setCurrent(null); return; }
      if (blocked()) {
        if (current) setCurrent(null);
        hl.visible = false;
        return;
      }
      scanT -= dt;
      if (scanT <= 0) {
        scanT = 1 / 12;
        setCurrent(scan());
      }
      if (current) {
        emitPrompt(current);
        pulse += dt;
        hlMat.opacity = Math.min(1, pulse * 4) * (0.45 + 0.3 * Math.sin(pulse * 3.2));
      }
    },
  };
  ctx.interaction = api;
  return api;
}
