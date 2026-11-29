// Renovation flow (UIPROG): open a slot -> camera glides to it -> highlight ->
// design panel with live 3D previews -> confirm -> dust / sparkle animation,
// old piece out, new piece in -> progress toast -> save. See docs/ARCHITECTURE.md §8.
import * as THREE from 'three';
import { createRenovationPanel } from '../ui/renovationPanel.js';
import { roomById } from '../world/zones.js';

const PICK_RANGE = 8; // metres from the player
const easeInBack = (t) => 2.7 * t * t * t - 1.7 * t * t;
const easeOutBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
function easeOutBounce(t) {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
}
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// ------------------------------------------------------------------ highlight
const RIM_VERT = /* glsl */`
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 p = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    n = mat3(instanceMatrix) * n;
  #endif
  vec4 mv = modelViewMatrix * p;
  vN = normalize(normalMatrix * n);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const RIM_FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uTime;
uniform float uStrength;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  float rim = pow(f, 2.4);
  float pulse = 0.62 + 0.38 * sin(uTime * 3.6);
  float a = (rim * 1.1 + 0.07) * pulse * uStrength;
  gl_FragColor = vec4(uColor * a, a);
}`;

function makeDotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function makeStarTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 14);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(255,255,255,0.9)';
  g.lineCap = 'round';
  for (const [w, l] of [[3, 30], [1.6, 20]]) {
    g.lineWidth = w;
    g.beginPath(); g.moveTo(32 - l, 32); g.lineTo(32 + l, 32); g.moveTo(32, 32 - l); g.lineTo(32, 32 + l); g.stroke();
    if (l === 30) { g.save(); g.translate(32, 32); g.rotate(Math.PI / 4); g.lineWidth = 1.2; g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.moveTo(0, -12); g.lineTo(0, 12); g.stroke(); g.restore(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createRenovation(ctx) {
  const { bus, state, scene } = ctx;
  const rimMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#ffd391') }, uTime: { value: 0 }, uStrength: { value: 0 } },
    vertexShader: RIM_VERT, fragmentShader: RIM_FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  let dotTex = null, starTex = null;
  let overlays = [];
  let hlTarget = 0;
  let time = 0;

  let panel = null;
  let current = null; // { slotId, focused }
  let busy = false;
  const anims = [];
  const bursts = [];
  let pendingRelease = 0;

  const sfx = (name, opts = {}) => {
    try {
      if (ctx.audio?.sfx) ctx.audio.sfx(name, opts);
      else bus.emit('sfx', { name, ...opts });
    } catch { /* audio not started */ }
  };
  const toast = (t) => (ctx.ui?.toast ? ctx.ui.toast(t) : bus.emit('toast', t));

  // ---------------------------------------------------------------- highlight
  function clearHighlight() {
    for (const o of overlays) o.parent?.remove(o);
    overlays = [];
    hlTarget = 0;
    rimMat.uniforms.uStrength.value = 0;
  }
  function highlight(object) {
    clearHighlight();
    if (!object) return;
    const meshes = [];
    object.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.normal && o.visible) meshes.push(o); });
    for (const m of meshes) {
      let ov;
      if (m.isInstancedMesh) {
        ov = new THREE.InstancedMesh(m.geometry, rimMat, m.count);
        ov.instanceMatrix = m.instanceMatrix;
      } else ov = new THREE.Mesh(m.geometry, rimMat);
      ov.frustumCulled = false;
      ov.renderOrder = 10;
      ov.raycast = () => {};
      ov.userData.keepGeometry = true;
      m.add(ov);
      overlays.push(ov);
    }
    hlTarget = 1;
  }

  // ---------------------------------------------------------------- particles
  function burst({ center, radius = 1, count = 70, color = '#cbbba0', additive = false, life = 1.7, speed = 1.6, size = 0.35, lift = 0.6, star = false }) {
    if (!dotTex) { dotTex = makeDotTexture(); starTex = makeStarTexture(); }
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      pos[i * 3] = center.x + Math.cos(a) * r * 0.6;
      pos[i * 3 + 1] = center.y + (Math.random() - 0.3) * radius * 0.6;
      pos[i * 3 + 2] = center.z + Math.sin(a) * r * 0.6;
      const s = speed * (0.4 + Math.random() * 0.8);
      vel[i * 3] = Math.cos(a) * s;
      vel[i * 3 + 1] = lift * (0.3 + Math.random()) * speed;
      vel[i * 3 + 2] = Math.sin(a) * s;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: star ? starTex : dotTex, color, size, sizeAttenuation: true, transparent: true, depthWrite: false,
      opacity: additive ? 1 : 0.8, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 11;
    pts.raycast = () => {};
    scene.add(pts);
    bursts.push({ pts, vel, t: 0, life, additive, base: mat.opacity, size, star });
  }

  function updateBursts(dt) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.t += dt;
      const k = b.t / b.life;
      if (k >= 1) {
        scene.remove(b.pts);
        b.pts.geometry.dispose();
        b.pts.material.dispose();
        bursts.splice(i, 1);
        continue;
      }
      const attr = b.pts.geometry.attributes.position;
      const p = attr.array, v = b.vel;
      const drag = Math.exp(-dt * (b.additive ? 2.2 : 2.8));
      for (let j = 0; j < p.length; j += 3) {
        v[j] *= drag; v[j + 2] *= drag;
        v[j + 1] = v[j + 1] * drag + (b.additive ? 0.15 : -0.25) * dt;
        p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      }
      attr.needsUpdate = true;
      const fade = b.additive ? Math.sin(Math.PI * Math.min(1, k * 1.15)) : Math.pow(1 - k, 1.4) * Math.min(1, k * 8);
      b.pts.material.opacity = b.base * fade;
      b.pts.material.size = b.star ? b.size * (0.75 + 0.35 * Math.sin(b.t * 18)) : b.size * (1 + k * 1.6);
    }
  }

  // ---------------------------------------------------------------- geometry helpers
  const _box = new THREE.Box3();
  function slotCentre(slot) {
    if (slot.kind === 'finish') {
      const r = roomById(slot.room);
      const lvlY = r ? (r.level ? 4 : 0) : 0;
      const yy = slot.category === 'floor' ? lvlY + 0.4 : slot.category === 'ceiling' ? lvlY + 2.6 : lvlY + 1.5;
      if (r) return { centre: new THREE.Vector3((r.x0 + r.x1) / 2, yy, (r.z0 + r.z1) / 2), size: Math.max(r.x1 - r.x0, r.z1 - r.z0) * 0.5 };
      return { centre: new THREE.Vector3(slot.x ?? 0, yy, slot.z ?? 0), size: 3 };
    }
    const b = ctx.furniture.bounds(slot.id, _box);
    if (!b) return { centre: new THREE.Vector3(slot.x ?? 0, (slot.y ?? 0) + 0.6, slot.z ?? 0), size: 1 };
    const c = b.getCenter(new THREE.Vector3());
    const s = b.getSize(new THREE.Vector3());
    return { centre: c, size: Math.max(s.x, s.y, s.z, 0.3), height: s.y };
  }

  function focusCamera(slot) {
    const rig = ctx.rig;
    if (!rig?.focusOn) return false;
    const { centre, size } = slotCentre(slot);
    const isFinish = slot.kind === 'finish';
    const distance = isFinish ? Math.min(5.5, Math.max(3, size * 0.7)) : Math.min(7, Math.max(2.2, size * 1.5 + 1.3));
    const opts = { distance, duration: 0.9 };
    if (!isFinish) opts.yaw = (slot.rot || 0) * Math.PI / 180;
    try { rig.focusOn(centre, opts); return true; } catch (err) { console.warn('[renovation] focusOn failed', err); return false; }
  }
  function releaseCamera() {
    try { ctx.rig?.release?.(); } catch { /* rig gone */ }
  }

  // ---------------------------------------------------------------- open / close
  function getPanel() {
    if (!panel) panel = createRenovationPanel(ctx, { onConfirm: confirm, onClose: closed });
    return panel;
  }

  function open(slotId) {
    if (busy) return false;
    const slot = ctx.furniture?.slot(slotId);
    if (!slot) return false;
    const cat = ctx.catalog?.[slot.category];
    if (!cat?.options?.length) { toast({ text: `${slot.label || 'This piece'} can't be renovated yet`, icon: 'info' }); return false; }
    if (!ctx.progress.canRenovate(slot)) {
      toast({ text: `${slot.label || 'This piece'} unlocks with stage ${slot.stage}: ${ctx.progress.stageName(slot.stage)}`, icon: 'lock' });
      sfx('click', { volume: 0.5 });
      return false;
    }
    if (current) { getPanel().hide(true); clearHighlight(); }
    const entry = ctx.furniture.get(slotId);
    const focused = focusCamera(slot);
    pendingRelease = 0;
    if (entry?.object) highlight(entry.object);
    current = { slotId, focused };
    sfx('uiOpen', { volume: 0.6 });
    getPanel().show(slot, cat, {
      optionIndex: state.progress.selections[slotId] ?? null,
      variant: state.progress.secondary[slotId] ?? null,
    });
    return true;
  }

  function closed() {
    // Panel was dismissed without renovating (Esc / close button).
    if (!current) return;
    if (current.focused) releaseCamera();
    current = null;
    clearHighlight();
  }

  function close() {
    if (panel?.isOpen()) panel.hide();
    else closed();
  }

  function confirm(index, variantId) {
    const id = current?.slotId;
    if (!id) return;
    const focused = current.focused;
    current = null; // panel closing must not release the camera now
    getPanel().hide(true);
    apply(id, index, variantId, { focused });
  }

  // ---------------------------------------------------------------- apply
  function apply(slotId, index, variantId, { focused = false } = {}) {
    if (busy) return false;
    const slot = ctx.furniture?.slot(slotId);
    const cat = slot && ctx.catalog?.[slot.category];
    const opt = cat?.options?.[index];
    if (!opt) return false;
    const P = state.progress;
    const prevIdx = P.selections[slotId];
    const prevOpt = prevIdx != null ? cat.options[prevIdx] : null;
    const prevVariant = P.secondary[slotId];
    if (prevIdx === index && (variantId ?? null) === (prevVariant ?? null)) {
      clearHighlight();
      if (focused) releaseCamera();
      return false;
    }
    P.selections[slotId] = index;
    if (variantId) P.secondary[slotId] = variantId; else delete P.secondary[slotId];
    P.stats.renovations = (P.stats.renovations || 0) + 1;
    ctx.requestSave();

    busy = true;
    ctx.input.pushModal();
    const { centre, size } = slotCentre(slot);
    clearHighlight();

    if (slot.kind === 'finish') {
      anims.push({ kind: 'finish', slot, opt, prevOpt, t: 0, centre, size, focused, step: 0 });
    } else {
      const { entry, old } = ctx.furniture.rebuild(slotId, { keepOld: true });
      const obj = entry?.object || null;
      const a = {
        kind: 'object', slot, opt, prevOpt, t: 0, centre, size, focused, step: 0,
        old, oldScale: old ? old.scale.clone() : null, oldY: old ? old.position.y : 0,
        obj, basePos: obj ? obj.position.clone() : null, baseScale: obj ? obj.scale.clone() : null,
        drop: Math.min(1.6, 0.6 + size * 0.35),
      };
      if (obj) obj.visible = false;
      anims.push(a);
    }
    sfx('hammer', { position: centre, volume: 0.9 });
    burst({ center: centre, radius: Math.max(0.6, size * 0.6), count: 90, speed: 1.3 + size * 0.3, size: 0.3 + size * 0.12 });
    return true;
  }

  function finish(a) {
    busy = false;
    ctx.input.popModal();
    const slot = a.slot;
    const roomP = ctx.progress.roomProgress(slot.room);
    try { ctx.house?.setRoomCondition?.(slot.room, roomP); } catch { /* optional */ }
    const before = ctx.progress.stage;
    bus.emit('slot:renovated', { slot, option: a.opt, prev: a.prevOpt });
    const name = ctx.progress.areaName(slot.room);
    toast({ text: `${name} ${Math.round(roomP * 100)}% restored`, icon: 'sparkle', ms: 3400, kind: 'progress', progress: roomP });
    ctx.saveNow();
    const unlocked = ctx.progress.stage > before;
    if (a.focused) pendingRelease = unlocked ? 0.15 : 0.7;
  }

  function updateAnim(a, dt) {
    a.t += dt;
    const t = a.t;
    if (a.kind === 'finish') {
      if (a.step === 0 && t > 0.3) { a.step = 1; sfx('saw', { position: a.centre, volume: 0.7 }); burst({ center: a.centre, radius: a.size * 0.8, count: 110, speed: 2.2, size: 0.55 }); }
      if (a.step === 1 && t > 0.6) { a.step = 2; ctx.furniture.rebuild(a.slot.id); }
      if (a.step === 2 && t > 0.95) { a.step = 3; sfx('sparkle', { position: a.centre }); burst({ center: a.centre, radius: a.size * 0.7, count: 70, color: '#ffe2a8', additive: true, star: true, speed: 0.9, size: 0.2, life: 1.6, lift: 0.4 }); }
      if (a.step === 3 && t > 1.35) { a.step = 4; sfx('success', { volume: 0.8 }); }
      return t > 1.9;
    }
    // old piece: shudders, sinks and shrinks away
    if (a.old) {
      const k = clamp01(t / 0.7);
      if (k >= 1) {
        ctx.furniture.disposeObject(a.old);
        a.old = null;
      } else {
        const e = easeInBack(k);
        const s = Math.max(0.001, 1 - e);
        a.old.scale.set(a.oldScale.x * s, a.oldScale.y * s, a.oldScale.z * s);
        a.old.position.y = a.oldY - e * 0.25 * a.size;
        a.old.rotation.z = Math.sin(t * 40) * 0.02 * (1 - k);
      }
    }
    if (a.step === 0 && t > 0.25) { a.step = 1; sfx('saw', { position: a.centre, volume: 0.7 }); }
    if (a.step === 1 && t > 0.55) { a.step = 2; sfx('drill', { position: a.centre, volume: 0.5 }); }
    // new piece: drops in with a bounce and an overshooting scale
    if (a.obj) {
      const u = clamp01((t - 0.7) / 0.85);
      if (t >= 0.7) {
        a.obj.visible = true;
        const s = 0.55 + 0.45 * easeOutBack(clamp01(u * 1.3));
        a.obj.scale.set(a.baseScale.x * s, a.baseScale.y * s, a.baseScale.z * s);
        a.obj.position.set(a.basePos.x, a.basePos.y + (1 - easeOutBounce(u)) * a.drop, a.basePos.z);
      }
      if (a.step === 2 && u > 0.37) {
        a.step = 3;
        sfx('dust', { position: a.centre, volume: 0.6 });
        const floor = a.centre.clone(); floor.y = (a.slot.y ?? 0) + 0.15;
        burst({ center: floor, radius: Math.max(0.5, a.size * 0.55), count: 50, speed: 1.6, size: 0.22, lift: 0.25, life: 1.2 });
      }
      if (u >= 1) { a.obj.position.copy(a.basePos); a.obj.scale.copy(a.baseScale); }
    } else if (a.step === 2) a.step = 3;
    if (a.step === 3 && t > 1.15) {
      a.step = 4;
      sfx('sparkle', { position: a.centre });
      burst({ center: a.centre, radius: Math.max(0.5, a.size * 0.55), count: 60, color: '#ffe2a8', additive: true, star: true, speed: 0.8, size: 0.16 + a.size * 0.04, life: 1.6, lift: 0.5 });
      if (a.obj) highlight(a.obj);
    }
    if (a.step === 4 && t > 1.55) { a.step = 5; sfx('success', { volume: 0.8 }); }
    if (a.step === 5 && t > 2.1) { clearHighlight(); return true; }
    return false;
  }

  // ---------------------------------------------------------------- picking
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pickAt(e) {
    if (e.locked) ndc.set(0, 0);
    else ndc.set((e.x / window.innerWidth) * 2 - 1, -(e.y / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, ctx.camera);
    const ppos = ctx.player?.position || ctx.camera.position;
    raycaster.far = ctx.camera.position.distanceTo(ppos) + PICK_RANGE + 1;
    raycaster.params.Points.threshold = 0.01;
    raycaster.params.Line.threshold = 0.01;
    const charObj = ctx.character?.object || null;
    const hits = raycaster.intersectObjects(scene.children, true);
    for (const h of hits) {
      const o = h.object;
      if (!o.isMesh) continue;
      let skip = false, slotId = null;
      for (let p = o; p; p = p.parent) {
        if (!p.visible || p === charObj) { skip = true; break; }
        if (!slotId && p.userData?.slotId) slotId = p.userData.slotId;
      }
      if (skip) continue;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && m.transparent && m.opacity < 0.5 && !slotId) continue; // see through glass
      if (!slotId) return null; // something solid is in the way
      const dx = h.point.x - ppos.x, dz = h.point.z - ppos.z, dy = h.point.y - ppos.y;
      if (Math.hypot(dx, dz) > PICK_RANGE || Math.abs(dy) > 4) return null;
      return slotId;
    }
    return null;
  }

  bus.on('input:click', (e) => {
    if (!ctx.input.active || e.button !== 0 || busy || current || ctx.player?.inVehicle) return;
    if (ctx.activities?.current) return;
    const id = pickAt(e);
    if (!id) return;
    const slot = ctx.furniture.slot(id);
    if (!slot) return;
    const damaged = state.progress.selections[id] == null;
    if (!ctx.progress.canRenovate(slot)) { if (e.locked || damaged) open(id); return; }
    if (damaged || e.locked) open(id);
  });
  bus.on('renovate:open', (p) => { if (p?.slotId) open(p.slotId); });
  bus.on('game:loaded', () => close());
  bus.on('game:reset', () => close());

  return {
    open,
    close,
    apply,
    get busy() { return busy; },
    get currentSlot() { return current?.slotId ?? null; },
    isOpen: () => !!panel?.isOpen(),
    highlight,
    clearHighlight,
    focus: focusCamera,
    burst,
    // Preview helpers (also used by the panel): theme recommendation & option lookup.
    recommended: (opt) => !!opt && !!state.progress.theme && opt.theme === state.progress.theme,
    optionsFor: (slotId) => ctx.catalog?.[ctx.furniture?.slot(slotId)?.category]?.options || [],
    update(dt) {
      time += dt;
      const u = rimMat.uniforms;
      u.uTime.value = time;
      u.uStrength.value += (hlTarget - u.uStrength.value) * Math.min(1, dt * 6);
      for (let i = anims.length - 1; i >= 0; i--) {
        const a = anims[i];
        let done = false;
        try { done = updateAnim(a, dt); } catch (err) { console.error('[renovation] animation failed', err); done = true; if (a.old) ctx.furniture.disposeObject(a.old); if (a.obj) { a.obj.visible = true; a.obj.position.copy(a.basePos); a.obj.scale.copy(a.baseScale); } }
        if (done) { anims.splice(i, 1); finish(a); }
      }
      if (pendingRelease > 0) {
        pendingRelease -= dt;
        if (pendingRelease <= 0) { pendingRelease = 0; if (!current) releaseCamera(); }
      }
      updateBursts(dt);
      panel?.update(dt);
    },
  };
}
