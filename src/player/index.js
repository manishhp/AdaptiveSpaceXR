// PLAYER module (docs/ARCHITECTURE.md §10): the procedurally animated character,
// the walking controller (ground surfaces, colliders, jump, levels, rooms) and
// the camera rig (first / third / free, focus, cinematic shots, vehicle follow).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Skeleton, PoseBuilder, Pose } from './skeleton.js';
import { POSES, locomotion } from './poses.js';
import { resolveCircle, PLAYER_RADIUS } from './controller.js';
import { HOUSE, outdoor, levelAtY, roomAt, zoneAt } from '../world/zones.js';
import { SKIN, HAIR_COLORS, OUTFIT_COLORS } from '../ui/wardrobe.js';

const WALK = 1.6, RUN = 4.2, GRAVITY = 18, JUMP_V = 5.2;
const TAU = Math.PI * 2;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

// ====================================================================== CHARACTER
const SHIRT = ['Chest', 'Belly', 'Shoulder'];
const OUTFIT_REGIONS = {
  casual: { top: [...SHIRT, 'UpperArm'], bottom: ['Pelvis', 'ThighTop', 'ThighLow', 'Shin', 'Ankle'], bottomColor: 0x2b3442 },
  formal: { top: [...SHIRT, 'UpperArm', 'Forearm'], bottom: ['Pelvis', 'ThighTop', 'ThighLow', 'Shin', 'Ankle'], bottomColor: null },
  gym: { top: ['Chest', 'Belly'], bottom: ['Pelvis', 'ThighTop'], bottomColor: 0x1d1f22 },
  sleep: { top: [...SHIRT, 'UpperArm', 'Forearm'], bottom: ['Pelvis', 'ThighTop', 'ThighLow', 'Shin'], bottomColor: null },
};
const ALL_CLOTH = ['Chest', 'Belly', 'Shoulder', 'UpperArm', 'Forearm', 'Pelvis', 'ThighTop', 'ThighLow', 'Shin', 'Ankle'];
const SHOE_COLORS = [0x4a2e1f, 0xeeeeea, 0x2a1d16, 0x8a7f74];

class Body {
  constructor(prefix, rigNode, mesh) {
    this.group = new THREE.Group();
    this.group.add(rigNode);
    rigNode.position.set(0, 0, 0);
    this.rig = rigNode;
    this.mesh = mesh;
    let params = {};
    try { params = JSON.parse(rigNode.userData?.params || '{}'); } catch { /* defaults */ }
    this.params = params;
    const bones = {};
    rigNode.traverse((o) => { if (o.name?.startsWith(prefix + '_')) bones[o.name.slice(prefix.length + 1)] = o; });
    this.sk = new Skeleton(this.group, bones);
    this.mats = new Map();
    this.group.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      const cloned = list.map((m) => { const c = m.clone(); this.mats.set(m.name, c); return c; });
      o.material = Array.isArray(o.material) ? cloned : cloned[0];
    });
    this.orig = new Map([...this.mats].map(([k, m]) => [k, m.color.clone()]));
    this.extras = new THREE.Group();
    this.headAnchor = this.sk.attach('head', new THREE.Vector3(...(params.headCentre || [0, this.sk.height - 0.14, 0.01])));
    this.headAnchor.add(this.extras);
    this.wristAnchor = this.sk.attach('hand_L', this.sk.restPos[7].clone());
    this.neckAnchor = this.sk.attach('chest', new THREE.Vector3(0, (params.neck?.[1] ?? 1.46) - 0.02, 0.02));
    this.handR = this.sk.attach('hand_R', this.sk.restPos[12].clone());
    this.handL = this.sk.attach('hand_L', this.sk.restPos[8].clone());
  }
}

function fallbackBody() {
  // Minimal stand-in (no rig) if the GLB cannot be loaded.
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x3b4a5a, roughness: 0.7 });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.9, 6, 14), m);
  torso.position.y = 1.0; torso.castShadow = true; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), new THREE.MeshStandardMaterial({ color: 0xcc8f6b }));
  head.position.y = 1.68; head.castShadow = true; g.add(head);
  return g;
}

function hairMesh(style, color, P) {
  const r = P.headRadii || [0.085, 0.115, 0.1];
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.05 });
  const cap = (thick, down = 0.42) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18, 0, TAU, 0, Math.PI * down), mat);
    m.scale.set(r[0] + thick, r[1] * 0.82 + thick, r[2] + thick);
    m.position.set(0, r[1] * 0.12, -0.008);
    m.rotation.x = -0.18;
    m.castShadow = true;
    g.add(m);
    return m;
  };
  if (style === 4) cap(0.004, 0.4);
  else if (style === 0) cap(0.014, 0.44);
  else if (style === 1) { cap(0.018, 0.46); const s = cap(0.02, 0.2); s.rotation.z = 0.35; s.position.x = 0.02; }
  else if (style === 2) {
    cap(0.02, 0.52);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(r[0] * 0.95, r[0] * 1.2, 0.3, 24, 1, true, Math.PI * 0.6, Math.PI * 1.8), mat);
    back.position.set(0, -0.12, -0.02); back.castShadow = true; g.add(back);
  } else if (style === 3) {
    cap(0.012, 0.46);
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.055, 18, 14), mat);
    bun.position.set(0, r[1] * 0.85, -r[2] * 0.6); bun.castShadow = true; g.add(bun);
  } else {
    cap(0.02, 0.5);
    const bob = new THREE.Mesh(new THREE.CylinderGeometry(r[0] + 0.022, r[0] + 0.03, 0.12, 24, 1, true, Math.PI * 0.75, Math.PI * 1.5), mat);
    bob.position.set(0, -0.04, -0.01); g.add(bob);
  }
  return g;
}

function accessoryMesh(kind, B) {
  const P = B.params, r = P.headRadii || [0.085, 0.115, 0.1];
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9a45a, metalness: 1, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.3, metalness: 0.4 });
  const g = new THREE.Group();
  if (kind === 'sunglasses') {
    const lens = new THREE.MeshStandardMaterial({ color: 0x101418, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.85 });
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.024, 20), lens);
      l.position.set(s * 0.032, 0.012, r[2] + 0.012); g.add(l);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.0025, 6, 24), dark);
      rim.position.copy(l.position); g.add(rim);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.004, r[2] + 0.01), dark);
      arm.position.set(s * (r[0] + 0.004), 0.014, r[2] * 0.45); g.add(arm);
    }
    B.headAnchor.add(g);
  } else if (kind === 'hat') {
    const felt = new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 0.9 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(r[0] + 0.07, r[0] + 0.07, 0.008, 32), felt);
    brim.position.y = r[1] * 0.5; g.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(r[0] * 0.85, r[0] + 0.01, 0.1, 32), felt);
    crown.position.y = r[1] * 0.5 + 0.05; g.add(crown);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r[0] + 0.012, r[0] + 0.012, 0.018, 32, 1, true), dark);
    band.position.y = r[1] * 0.5 + 0.015; g.add(band);
    g.rotation.x = -0.12;
    g.traverse((o) => { o.castShadow = !!o.isMesh; });
    B.headAnchor.add(g);
  } else if (kind === 'watch') {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 8, 24), dark);
    w.rotation.x = Math.PI / 2; g.add(w);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.006, 20), metal);
    face.position.set(0, 0.0, 0.035); face.rotation.x = Math.PI / 2; g.add(face);
    B.wristAnchor.add(g);
  } else if (kind === 'necklace') {
    const n = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.003, 6, 40), metal);
    n.rotation.x = Math.PI / 2 - 0.35; n.scale.set(1, 0.85, 1); g.add(n);
    B.neckAnchor.add(g);
  }
  return g;
}

async function createCharacter(ctx) {
  const root = new THREE.Group();
  root.name = 'character';
  const bodies = {};
  try {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/character.glb`);
    for (const [prefix, key] of [['M', 'male'], ['F', 'female']]) {
      const rig = gltf.scene.getObjectByName(`Rig_${prefix}`);
      const mesh = gltf.scene.getObjectByName(`Body_${prefix}`);
      if (rig) bodies[key] = new Body(prefix, rig, mesh);
    }
  } catch (e) {
    console.warn('[player] character.glb failed, using a stand-in', e);
  }
  const fallback = !bodies.male && !bodies.female ? fallbackBody() : null;
  if (fallback) root.add(fallback);
  for (const b of Object.values(bodies)) { b.group.visible = false; root.add(b.group); }

  let B = null, builder = null;
  const poseA = new Pose(), poseB = new Pose(), snap = new Pose(), out = new Pose(), scratch = new Pose();
  let poseName = null, blendT = 1, t = 0;
  const L = { t: 0, phase: 0, u: 0, m: 0, lean: 0, bank: 0, air: 0, vy: 0, land: 0, turnW: 0, turnPhase: 0, lookYaw: 0, lookPitch: 0, floorRel: 0 };
  let hair = null, acc = null, stepCb = null, lastPhase = 0;
  const ctxPose = { t: 0, floorRel: 0, seated: false, steer: 0, sk: null, seatRel: 0, scratch };

  function use(bodyKey) {
    const nb = bodies[bodyKey] || bodies.male || bodies.female;
    if (!nb || nb === B) return;
    if (B) B.group.visible = false;
    B = nb;
    B.group.visible = true;
    builder = new PoseBuilder(B.sk);
    ctxPose.sk = B.sk;
  }

  const api = {
    object: root,
    pose: null,
    get height() { return B?.sk.height ?? 1.75; },
    set onStep(fn) { stepCb = fn; },
    seatInfo: { floorRel: 0, seated: false },
    setPose(name) {
      const n = name && name !== 'idle' && POSES[name] ? name : null;
      if (n === poseName) return;
      snap.copy(out);
      blendT = 0;
      poseName = n;
      api.pose = n;
    },
    poseKind(name) { return POSES[name]?.kind || 'stand'; },
    poseSeat(name) { return POSES[name]?.seat ?? 0; },
    setSteer(s) { ctxPose.steer = s; },
    setLocomotion(o) { Object.assign(L, o); },
    applyAppearance(c = ctx.state.character) {
      use(c.body === 'female' ? 'female' : 'male');
      if (!B) return;
      for (const [k, m] of B.mats) m.color.copy(B.orig.get(k));
      const skin = new THREE.Color(SKIN[c.skin] || SKIN[0]);
      const set = (names, col) => { for (const n of names) B.mats.get(n)?.color.set(col); };
      set(['Skin', ...ALL_CLOTH], skin);
      const reg = OUTFIT_REGIONS[c.outfit] || OUTFIT_REGIONS.casual;
      const oc = new THREE.Color(OUTFIT_COLORS[c.outfitColor]?.hex || '#34373b');
      set(reg.top, oc);
      set(reg.bottom, reg.bottomColor != null ? new THREE.Color(reg.bottomColor) : oc.clone().multiplyScalar(c.outfit === 'formal' ? 0.55 : 0.9));
      if (c.outfit === 'formal') set(['Chest'], new THREE.Color(0xf1eee8));
      const shoe = c.outfit === 'sleep' ? 0x8a7f74 : SHOE_COLORS[c.shoes] ?? SHOE_COLORS[0];
      set(['Shoe'], new THREE.Color(shoe));
      set(['Sole'], new THREE.Color(c.shoes === 1 ? 0xffffff : 0x1a1512));
      const hc = new THREE.Color(HAIR_COLORS[c.hairColor] || HAIR_COLORS[0]);
      set(['Brow'], hc.clone().multiplyScalar(0.8));
      if (hair) { hair.removeFromParent(); hair.traverse((o) => o.geometry?.dispose()); }
      hair = hairMesh(c.hair | 0, hc, B.params);
      B.extras.add(hair);
      if (acc) { acc.removeFromParent(); acc.traverse((o) => o.geometry?.dispose()); acc = null; }
      if (c.accessory && c.accessory !== 'none') acc = accessoryMesh(c.accessory, B);
      ctx.bus.emit('character:changed', c);
    },
    setHeadVisible(v) { if (hair) hair.visible = v; if (acc && acc.parent === B?.headAnchor) acc.visible = v; },
    headWorld(out3) {
      if (B) return B.headAnchor.getWorldPosition(out3);
      return out3.copy(root.position).add(new THREE.Vector3(0, 1.62, 0));
    },
    attachProp(obj, hand = 'R') { (hand === 'R' ? B?.handR : B?.handL)?.add(obj); return obj; },
    update(dt, speed = 0, { floorRel = 0, seated = false } = {}) {
      t += dt;
      if (!B || !builder) return;
      const u = THREE.MathUtils.smoothstep(speed, WALK, RUN);
      L.m = damp(L.m, THREE.MathUtils.smoothstep(speed, 0.05, 0.9), 10, dt);
      L.u = u;
      const stride = THREE.MathUtils.lerp(1.6, 2.6, u);
      lastPhase = L.phase;
      L.phase = (L.phase + (dt * speed) / stride) % 1;
      if (speed > 0.3 && stepCb) {
        const wrapped = L.phase < lastPhase;
        for (const s of [0.25, 0.75]) if (wrapped ? s > lastPhase || s <= L.phase : lastPhase < s && s <= L.phase) stepCb(speed);
      }
      L.t = t;
      L.land = Math.max(0, L.land - dt * 3);
      blendT = Math.min(1, blendT + dt / 0.42);
      const w = ease(blendT);
      let cur;
      if (poseName) {
        ctxPose.t = t; ctxPose.floorRel = floorRel; ctxPose.seatRel = floorRel; ctxPose.seated = seated;
        builder.begin(poseB);
        POSES[poseName].eval(builder, ctxPose);
        cur = poseB;
      } else {
        builder.begin(poseA);
        locomotion(builder, L, scratch);
        cur = poseA;
      }
      if (w < 1) out.copy(snap).blend(cur, w); else out.copy(cur);
      B.sk.apply(out);
    },
  };
  api.applyAppearance(ctx.state.character);
  return api;
}

// ====================================================================== CAMERA RIG
const SHOTS = {
  exterior: (t) => { const a = t * 0.08; return { pos: [20 + Math.sin(a) * 52, 16, 12 + Math.cos(a) * 52], look: [20, 3, 12] }; },
  top: () => ({ pos: [20, 70, 12.01], look: [20, 0, 12] }),
  overview: () => ({ pos: [62, 26, 58], look: [20, 2, 12] }),
  river: (t) => ({ pos: [20 + Math.sin(t * 0.05) * 30, 6, -60], look: [20, 1, -20] }),
  garden: () => ({ pos: [-46, 12, 78], look: [-20, 0, 45] }),
};

function createRig(ctx, character, player) {
  const { camera, bus, input, state, settings } = ctx;
  const ray = new THREE.Raycaster();
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), look = new THREE.Vector3(), dir = new THREE.Vector3();
  const free = { pos: new THREE.Vector3(), speed: 8 };
  const focus = { active: false, target: new THREE.Vector3(), distance: 3, yaw: 0, pitch: 0, t: 1, dur: 1, fromPos: new THREE.Vector3(), fromLook: new THREE.Vector3() };
  let followObj = null; const followOff = new THREE.Vector3();
  let shotName = null, shotT = 0, shakeAmt = 0, dist = 3.6, smoothedDist = 3.6;
  const curLook = new THREE.Vector3(20, 2, 20);

  const rig = {
    mode: ['first', 'third', 'free'].includes(state.player?.cam) ? state.player.cam : settings.view === 'first' ? 'first' : 'third',
    yaw: state.player?.yaw ?? 0,
    pitch: -0.12,
    setMode(m) {
      if (!['first', 'third', 'free'].includes(m) || m === rig.mode) return;
      if (m === 'free') { free.pos.copy(camera.position); }
      rig.mode = m;
      shotName = null;
      player.frozen = m === 'free';
      character.setHeadVisible(m !== 'first');
      if (state.player) { state.player.cam = m; ctx.requestSave?.(); }
      bus.emit('camera:mode', m);
    },
    cycleMode() { rig.setMode({ first: 'third', third: 'free', free: 'first' }[rig.mode]); },
    focusOn(target, { distance = 3, yaw = rig.yaw, pitch = -0.15, duration = 1 } = {}) {
      focus.fromPos.copy(camera.position);
      focus.fromLook.copy(curLook);
      focus.target.copy(target);
      Object.assign(focus, { active: true, distance, yaw, pitch, t: 0, dur: Math.max(0.01, duration) });
      character.setHeadVisible(true);
    },
    release() {
      if (focus.active) { rig.yaw = focus.yaw; rig.pitch = THREE.MathUtils.clamp(focus.pitch, -1.2, 0.6); }
      focus.active = false; shotName = null;
      character.setHeadVisible(rig.mode !== 'first');
    },
    shot(name) {
      if (name === 'room') {
        const r = player.room;
        const c = r ? new THREE.Vector3((r.x0 + r.x1) / 2, (r.level ? 4 : 0) + 1, (r.z0 + r.z1) / 2) : player.position.clone();
        rig.focusOn(c, { distance: r ? Math.max(r.x1 - r.x0, r.z1 - r.z0) * 0.7 : 8, yaw: rig.yaw + 0.6, pitch: -0.55, duration: 1.6 });
        return;
      }
      if (!SHOTS[name]) return;
      shotName = name; shotT = 0; focus.active = false;
      character.setHeadVisible(true);
    },
    follow(obj, off) { followObj = obj || null; if (off) followOff.set(off.x || 0, off.y || 0, off.z || 0); },
    shake(a) { shakeAmt = Math.min(1, shakeAmt + (a || 0.3)); },
    get lookYaw() { return rig.yaw; },
    update(dt) {
      const ar = input.axis();
      if (input.active && !focus.active && !followObj && rig.mode !== 'free' && ar.turn) rig.yaw += ar.turn * dt * 2.2;
      shakeAmt = Math.max(0, shakeAmt - dt * 1.8);
      let pos = tmp, tgt = look;
      if (shotName) {
        shotT += dt;
        const s = SHOTS[shotName](shotT);
        pos.set(...s.pos); tgt.set(...s.look);
        camera.position.lerp(pos, 1 - Math.exp(-dt * 2.5));
        curLook.lerp(tgt, 1 - Math.exp(-dt * 3));
        camera.lookAt(curLook);
        return;
      }
      if (focus.active) {
        focus.t = Math.min(1, focus.t + dt / focus.dur);
        const k = ease(focus.t), cp = Math.cos(focus.pitch);
        pos.set(Math.sin(focus.yaw) * cp, -Math.sin(focus.pitch), Math.cos(focus.yaw) * cp).multiplyScalar(focus.distance).add(focus.target);
        camera.position.lerpVectors(focus.fromPos, pos, k);
        curLook.lerpVectors(focus.fromLook, focus.target, k);
        camera.lookAt(curLook);
        return;
      }
      if (followObj) {
        followObj.updateMatrixWorld();
        pos.copy(followOff).applyMatrix4(followObj.matrixWorld);
        if (rig.mode === 'first') {
          camera.position.copy(pos);
          tgt.set(followOff.x, followOff.y - 0.15, followOff.z + 10).applyMatrix4(followObj.matrixWorld);
          curLook.copy(tgt);
        } else {
          camera.position.lerp(pos, 1 - Math.exp(-dt * 5));
          tgt.set(0, 1, 2).applyMatrix4(followObj.matrixWorld);
          curLook.lerp(tgt, 1 - Math.exp(-dt * 8));
        }
        camera.lookAt(curLook);
        applyShake();
        return;
      }
      dir.set(-Math.sin(rig.yaw) * Math.cos(rig.pitch), Math.sin(rig.pitch), -Math.cos(rig.yaw) * Math.cos(rig.pitch));
      if (rig.mode === 'free') {
        if (input.active) {
          const sp = free.speed * (ar.run ? 3 : 1);
          const right = tmp2.set(Math.cos(rig.yaw), 0, -Math.sin(rig.yaw));
          free.pos.addScaledVector(dir, ar.forward * sp * dt).addScaledVector(right, ar.right * sp * dt);
          free.pos.y += ar.up * sp * dt;
          free.pos.y = Math.max(free.pos.y, ctx.ground.terrainAt(free.pos.x, free.pos.z) + 0.3);
        }
        camera.position.copy(free.pos);
        curLook.copy(free.pos).add(dir);
        camera.lookAt(curLook);
        return;
      }
      if (rig.mode === 'first') {
        character.headWorld(pos);
        pos.addScaledVector(tmp2.set(Math.sin(player.heading), 0, Math.cos(player.heading)), 0.1);
        pos.y += 0.04;
        camera.position.copy(pos);
        curLook.copy(pos).add(dir);
        camera.lookAt(curLook);
        applyShake();
        return;
      }
      // third person, orbit behind the shoulder with occlusion
      tgt.copy(player.position); tgt.y += character.height * 0.88;
      const back = tmp2.copy(dir).negate();
      let want = dist;
      const occ = ctx.house?.occluders;
      if (occ?.length) {
        ray.set(tgt, back); ray.far = dist + 0.3; ray.near = 0;
        const hit = ray.intersectObjects(occ, false)[0];
        if (hit) want = Math.max(0.6, hit.distance - 0.25);
      }
      smoothedDist = want < smoothedDist ? want : damp(smoothedDist, want, 4, dt);
      pos.copy(tgt).addScaledVector(back, smoothedDist);
      const gy = ctx.ground.heightAt(pos.x, pos.z, pos.y);
      if (Number.isFinite(gy)) pos.y = Math.max(pos.y, gy + 0.25);
      camera.position.copy(pos);
      curLook.copy(tgt);
      camera.lookAt(curLook);
      applyShake();
    },
  };
  function applyShake() {
    if (shakeAmt <= 0) return;
    const s = shakeAmt * shakeAmt * 0.08;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
  }

  bus.on('input:look', ({ dx, dy }) => {
    if (focus.active || shotName) return;
    const s = 0.0022 * (settings.sensitivity || 1);
    rig.yaw -= dx * s;
    rig.pitch = THREE.MathUtils.clamp(rig.pitch - dy * s, rig.mode === 'third' ? -1.15 : -1.45, rig.mode === 'third' ? 0.6 : 1.45);
  });
  bus.on('input:wheel', ({ dy }) => {
    if (!input.active) return;
    if (rig.mode === 'free') free.speed = THREE.MathUtils.clamp(free.speed * (dy > 0 ? 0.85 : 1.18), 1, 80);
    else if (rig.mode === 'third') dist = THREE.MathUtils.clamp(dist + dy * 0.003, 1.4, 8);
  });
  bus.on('input:key', ({ code, repeat }) => {
    if (!input.active || repeat) return;
    if (code === 'KeyV' && !ctx.activities?.current) rig.cycleMode();
    if (rig.mode === 'free' && /^Digit[1-6]$/.test(code)) {
      const n = ['exterior', 'top', 'overview', 'room', 'river', 'garden'][+code.slice(5) - 1];
      if (shotName === n) rig.release(); else rig.shot(n);
    }
  });
  bus.on('game:start', () => { if (shotName) rig.release(); });
  if (rig.mode === 'free') { player.frozen = true; }
  character.setHeadVisible(rig.mode !== 'first');
  return rig;
}

// ====================================================================== PLAYER
export async function installPlayer(ctx) {
  const { scene, bus, input, ground, state } = ctx;
  const character = await createCharacter(ctx);
  scene.add(character.object);
  ctx.character = character;

  const sp = state.player || outdoor.spawn;
  const B = outdoor.bounds;
  const boxes = [];
  const lockPos = new THREE.Vector3();
  let lock = null, vy = 0, grounded = true, saveT = 0, lastRoom, lastZone;
  const vel = new THREE.Vector2();

  const player = {
    position: new THREE.Vector3(sp.x ?? outdoor.spawn.x, sp.y ?? 0, sp.z ?? outdoor.spawn.z),
    heading: (sp.yaw ?? 0) + Math.PI,
    speed: 0,
    level: 0,
    room: null,
    zone: null,
    frozen: false,
    inVehicle: null,
    get locked() { return !!lock; },
    teleport(x, y, z, yaw) {
      lock = null; character.setPose(null);
      player.position.set(x, Number.isFinite(y) ? y : 0, z);
      const gy = ground.heightAt(x, z, player.position.y + 0.3);
      if (Number.isFinite(gy)) player.position.y = gy;
      if (Number.isFinite(yaw)) { player.heading = yaw; if (ctx.rig) ctx.rig.yaw = yaw + Math.PI; }
      vel.set(0, 0); vy = 0;
      track(true);
    },
    lockTo({ position, yaw = player.heading, pose = 'stand' }) {
      lock = { yaw, pose };
      lockPos.copy(position);
      vel.set(0, 0); vy = 0;
      character.setPose(pose);
      const kind = character.poseKind(pose);
      const floor = ground.heightAt(position.x, position.z, position.y + 0.05);
      const fl = Number.isFinite(floor) ? floor : position.y;
      let y = position.y;
      if ((kind === 'seat' || kind === 'lie') && y - fl < 0.15) y = fl + character.poseSeat(pose);
      lock.seated = kind === 'seat' || kind === 'lie' || (kind === 'auto' && y - fl > 0.2);
      lock.y = y; lock.floorRel = Math.min(0, fl - y);
      lock.restore = player.position.clone();
    },
    moveLock({ position, yaw }) {
      if (!lock) return;
      lockPos.copy(position);
      if (Number.isFinite(yaw)) lock.yaw = yaw;
      lock.y = position.y;
    },
    release() {
      if (!lock) return;
      const back = lock.restore;
      lock = null;
      character.setPose(null);
      if (!player.inVehicle && back) {
        // step back to where the activity started if the anchor is inside furniture
        const gy = ground.heightAt(back.x, back.z, back.y + 0.3);
        player.position.set(back.x, Number.isFinite(gy) ? gy : back.y, back.z);
      }
    },
    jump() {
      if (!grounded || lock || player.frozen) return;
      vy = JUMP_V; grounded = false;
      ctx.audio?.sfx?.('whoosh', { volume: 0.15 });
    },
  };
  ctx.player = player;

  character.onStep = (speed) => {
    const surf = player.room?.step || (player.zone?.id === 'frontyard' ? 'stone' : 'grass');
    ctx.audio?.footstep?.(surf, speed);
  };

  function track(force = false) {
    const p = player.position;
    player.level = levelAtY(p.y);
    const r = roomAt(p.x, p.y, p.z);
    const insideHouse = p.x > HOUSE.x0 && p.x < HOUSE.x1 && p.z > HOUSE.z0 && p.z < HOUSE.z1;
    const z = insideHouse ? null : zoneAt(p.x, p.z);
    player.room = r; player.zone = z;
    if (force || r !== lastRoom || z !== lastZone) {
      lastRoom = r; lastZone = z;
      bus.emit('room:enter', { room: r, zone: z });
    }
  }

  function walk(dt) {
    const rig = ctx.rig;
    const a = input.active && !player.frozen ? input.axis() : { forward: 0, right: 0, run: false };
    const yaw = rig?.yaw ?? 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let mx = fx * a.forward + -fz * a.right, mz = fz * a.forward + fx * a.right;
    const len = Math.hypot(mx, mz);
    if (len > 0) { mx /= len; mz /= len; }
    const target = len > 0 ? (a.run ? RUN : WALK) : 0;
    const k = 1 - Math.exp(-dt * (grounded ? (len > 0 ? 9 : 12) : 1.5));
    vel.x += (mx * target - vel.x) * k;
    vel.y += (mz * target - vel.y) * k;

    const p = player.position;
    const bx = p.x, bz = p.z;
    ground.collidersFor(p.y + 0.4, p.y + 1.75, boxes);
    const steps = Math.max(1, Math.ceil((Math.hypot(vel.x, vel.y) * dt) / 0.08));
    for (let i = 0; i < steps; i++) {
      p.x += (vel.x * dt) / steps;
      p.z += (vel.y * dt) / steps;
      resolveCircle(p, PLAYER_RADIUS, boxes);
    }
    p.x = THREE.MathUtils.clamp(p.x, B.x0, B.x1);
    p.z = THREE.MathUtils.clamp(p.z, B.z0, B.z1);
    let floor = ground.heightAt(p.x, p.z, p.y);
    if (!Number.isFinite(floor)) { p.x = bx; p.z = bz; floor = ground.heightAt(p.x, p.z, p.y); if (!Number.isFinite(floor)) floor = p.y; }

    // vertical: gravity, jumps, stepping up and down
    if (!grounded || vy > 0 || floor < p.y - 0.06) {
      vy -= GRAVITY * dt;
      p.y += vy * dt;
      if (p.y <= floor) {
        if (!grounded && vy < -4) character.setLocomotion({ land: 1 });
        p.y = floor; vy = 0; grounded = true;
      } else grounded = false;
    } else {
      p.y = damp(p.y, floor, 25, dt);
      if (Math.abs(p.y - floor) < 0.002) p.y = floor;
      grounded = true;
    }
    const moved = Math.hypot(p.x - bx, p.z - bz);
    player.speed = dt > 0 ? moved / dt : 0;
    if (dt > 0) vel.set((p.x - bx) / dt, (p.z - bz) / dt);

    const first = rig?.mode === 'first';
    if (first) player.heading = yaw + Math.PI;
    else if (len > 0) player.heading += angDiff(player.heading, Math.atan2(mx, mz)) * (1 - Math.exp(-dt * 12));
    character.setLocomotion({ air: grounded ? 0 : Math.min(1, Math.abs(p.y - floor) * 3 + 0.4), vy, lean: THREE.MathUtils.clamp(player.speed * 1.2, 0, 6) });
  }

  bus.on('input:key', ({ code, repeat }) => {
    if (!input.active || repeat) return;
    if (code === 'Space' && ctx.rig?.mode !== 'free' && !lock && !player.inVehicle) player.jump();
  });

  const reapply = () => {
    const s = state.player || outdoor.spawn;
    player.teleport(s.x ?? outdoor.spawn.x, s.y ?? 0, s.z ?? outdoor.spawn.z, Number.isFinite(s.yaw) ? s.yaw + Math.PI : Math.PI);
    character.applyAppearance(state.character);
  };
  bus.on('game:loaded', reapply);
  bus.on('game:reset', reapply);

  // make sure the start position stands on something
  {
    const gy = ground.heightAt(player.position.x, player.position.z, player.position.y + 0.3);
    if (Number.isFinite(gy)) player.position.y = gy;
  }

  ctx.rig = createRig(ctx, character, player);
  if (Number.isFinite(sp.yaw)) ctx.rig.yaw = sp.yaw;
  track(true);

  player.setQuality = () => {};
  return {
    update(dt) {
      const o = character.object;
      if (player.inVehicle?.object) {
        player.position.copy(player.inVehicle.object.position);
        if (lock) { o.position.copy(lockPos); o.rotation.y = lock.yaw; }
        character.update(dt, 0, { floorRel: lock?.floorRel ?? -0.45, seated: true });
      } else if (lock) {
        o.position.set(lockPos.x, lock.y, lockPos.z);
        o.rotation.y = lock.yaw;
        player.speed = 0;
        character.update(dt, 0, { floorRel: lock.floorRel, seated: lock.seated });
      } else {
        walk(dt);
        o.position.copy(player.position);
        o.rotation.y = player.heading;
        character.update(dt, player.speed);
      }
      ctx.rig.update(dt);
      track();
      saveT += dt;
      if (saveT > 3 && state.player && !lock && !player.inVehicle) {
        saveT = 0;
        const p = player.position, s = state.player;
        if (Math.abs(s.x - p.x) + Math.abs(s.z - p.z) + Math.abs(s.y - p.y) > 0.2) {
          Object.assign(s, { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), yaw: +ctx.rig.yaw.toFixed(3) });
          ctx.requestSave?.();
        }
      }
    },
  };
}
