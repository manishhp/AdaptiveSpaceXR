// SHELL install: assembles the mansion from src/world/shell/* (walls, structure,
// stairs), merges it into one mesh per material bucket, registers walking
// surfaces and colliders, the door:/lock:/stairs:lock collider groups, door
// interactables and the exterior light fixtures. Doors themselves are renovation
// slots (catalog/finishes.js `door`): their objects arrive via `slot:built` and
// are animated here through userData.parts.doors. See docs/ARCHITECTURE.md.
//
// ctx.house = {
//   group, meshes (Map bucket -> Mesh), occluders (Mesh[]), windows (glass Mesh[]),
//   setFinish(roomId, part, optionIndex | null, variantId),   // part: floor|wall|ceiling|windowFrame
//   setRoomCondition(roomId, 0..1),
//   doors (Map openingId -> door state), openDoor(id, open?) -> bool, isLocked(id),
// }
import * as THREE from 'three';
import { openings, levelAtY } from './zones.js';
import { MAT } from '../render/matlib.js';
import { Acc } from './shell/geo.js';
import { buildWalls } from './shell/walls.js';
import { buildStructure } from './shell/structure.js';
import { buildStairs } from './shell/stairs.js';
import { finishMaterial } from './catalog/finishes.js';

const PART_KEY = { floor: 'floor', wall: 'wall', ceiling: 'ceil', windowFrame: 'frame' };
const NO_SHADOW = /^(glass|frost|skyGlass|balGlass|grime|soffitLed|terraceLed|canopyLed|stepLed|floor:|hedge)/;

function baseMaterial(key) {
  const [kind, id] = key.split(':');
  switch (kind) {
    case 'floor': return finishMaterial(null, 'floor', id, null);
    case 'wall': return finishMaterial(null, 'wall', id, null);
    case 'ceil': return finishMaterial(null, 'ceiling', id, null);
    case 'frame': return id === 'exterior' ? MAT.metal('blackSteel') : finishMaterial(null, 'windowFrame', id, null);
    case 'skirt': return MAT.paint(0xf2eee6, { gloss: 0.4 });
    case 'glass': return MAT.glass({ opacity: 0.18 });
    case 'frost': return MAT.glass({ frosted: true, opacity: 0.75 });
    case 'grime': return MAT.grime();
    case 'ext': return {
      base: () => MAT.stone('basalt'), render: () => MAT.plaster(0xe9e4da), teak: () => MAT.paint(0x1e1c1a),
      limestone: () => MAT.stone('limestone'), sandstone: () => MAT.stone('sandstone'),
    }[id]?.() || MAT.plaster(0xe9e4da);
    default: break;
  }
  const M = {
    band: () => MAT.plaster(0xece6da), reveal: () => MAT.plaster(0xeae5dc), casing: () => MAT.paint(0xf2eee6, { gloss: 0.45 }),
    metal: () => MAT.metal('gunmetal'), sill: () => MAT.stone('limestone'), slat: () => MAT.wood('teak', { finish: 'matte' }),
    brass: () => MAT.metal('brass'), bronze: () => MAT.metal('bronze'), steel: () => MAT.metal('blackSteel'),
    fascia: () => MAT.paint(0xe6e2da, { gloss: 0.15 }), roof: () => MAT.concrete(0x8a877f), coping: () => MAT.metal('gunmetal'),
    skyGlass: () => MAT.glass({ opacity: 0.25 }), planter: () => MAT.metal('bronze'), hedge: () => MAT.leaf(0x3f6a35),
    balGlass: () => MAT.glass({ opacity: 0.12 }), shoe: () => MAT.metal('brushedSteel'), capRail: () => MAT.metal('brass'),
    base: () => MAT.stone('basalt'), porch: () => MAT.stone('limestone'), trim: () => MAT.metal('brushedSteel'),
    stairBody: () => MAT.stone('limestone'), tread: () => MAT.marble('calacatta'),
    velvet: () => MAT.fabric(0x6b1f2a, { weave: 'velvet' }), signBoard: () => MAT.paint(0x1f2a24, { gloss: 0.3 }),
    sheet: () => MAT.fabric(0xe6e0d2), hazard: () => MAT.paint(0xd9a520, { gloss: 0.3 }),
  };
  return (M[key] || (() => MAT.plaster(0xeee9e0)))();
}

export function installHouse(ctx) {
  const { scene, ground, bus, state } = ctx;
  const group = new THREE.Group();
  group.name = 'house';
  scene.add(group);

  // ---------------------------------------------------------------- geometry
  const acc = new Acc();
  const walls = buildWalls(acc);
  const structure = buildStructure(acc, ground);
  const stairs = buildStairs(acc, ground);

  const leds = new Map(); // emissive LED buckets get their own (non-cached) materials
  const matFor = (key) => {
    if (/Led$/.test(key)) { const m = MAT.emissive(0xffe2b8, 2.2); leds.set(key, m); return m; }
    return baseMaterial(key);
  };
  const meshes = acc.build(group, matFor, { castFor: (k) => !NO_SHADOW.test(k) });
  for (const [k, m] of meshes) if (/^(glass|frost|skyGlass|balGlass)/.test(k)) m.renderOrder = 2;
  const grime = meshes.get('grime:staircase');
  if (grime) grime.renderOrder = 3;

  const occluders = [...meshes.entries()].filter(([k]) => !/^(floor:|grime|hedge|.*Led$)/.test(k)).map(([, m]) => m);
  const windows = [...meshes.entries()].filter(([k]) => /^(glass|frost):/.test(k)).map(([, m]) => m);

  // ---------------------------------------------------------------- static colliders
  ground.addStatic(...walls.colliders, ...stairs.colliders, ...structure.balCols);

  // ---------------------------------------------------------------- locks
  const stage = () => state.progress?.stage || 1;
  const lockOf = new Map(openings.map((o) => [o.id, o.lock || 0]));
  const locked = new Map(); // id -> bool (opening ids + 'stairs')
  for (const [id, l] of lockOf) locked.set(id, l > stage());
  locked.set('stairs', 7 > stage());

  // stairs barrier
  stairs.lockAcc.build(stairs.lockGroup, baseMaterial);
  group.add(stairs.lockGroup);
  ground.setGroup('stairs:lock', stairs.lockCollider, locked.get('stairs'));
  stairs.lockGroup.visible = locked.get('stairs');

  // ---------------------------------------------------------------- passages (doors, arches)
  const doors = new Map();
  const barriers = new Map();
  for (const p of walls.passages) {
    const { op, run } = p;
    const a = run.c - run.t / 2, b = run.c + run.t / 2;
    const box = run.plane === 'z'
      ? { x0: p.s0, x1: p.s1, z0: a, z1: b, y0: p.y0, y1: p.y1 }
      : { x0: a, x1: b, z0: p.s0, z1: p.s1, y0: p.y0, y1: p.y1 };
    const s = (p.s0 + p.s1) / 2;
    const center = run.plane === 'z' ? new THREE.Vector3(s, p.y0 + 1.1, run.c) : new THREE.Vector3(run.c, p.y0 + 1.1, s);
    if (op.kind === 'arch') {
      if (!op.lock) continue;
      // construction barrier: two trestles and a hazard rail across the arch
      const bacc = new Acc();
      const bar = (s0, s1, y0, y1, d) => (run.plane === 'z' ? bacc.box('hazard', s0, s1, y0, y1, run.c - d, run.c + d) : bacc.box('hazard', run.c - d, run.c + d, y0, y1, s0, s1));
      bar(p.s0 + 0.05, p.s1 - 0.05, p.y0 + 0.95, p.y0 + 1.1, 0.03);
      bar(p.s0 + 0.05, p.s1 - 0.05, p.y0 + 0.45, p.y0 + 0.58, 0.03);
      for (const e of [p.s0 + 0.1, p.s1 - 0.16]) bar(e, e + 0.06, p.y0, p.y0 + 1.15, 0.12);
      const g = new THREE.Group();
      g.name = `lock:${op.id}`;
      bacc.build(g, baseMaterial);
      group.add(g);
      barriers.set(op.id, g);
      ground.setGroup(`lock:${op.id}`, [box], locked.get(op.id));
      g.visible = locked.get(op.id);
      continue;
    }
    const d = { id: op.id, op, center, box, t: 0, target: 0, parts: [], handle: null };
    doors.set(op.id, d);
    ground.setGroup(`door:${op.id}`, [box], true);
  }

  function setDoorParts(d) {
    const e = d.t * d.t * (3 - 2 * d.t);
    for (const p of d.parts) {
      const u = p.userData;
      if (u.axis === 'x') {
        if (u._baseX == null) u._baseX = p.position.x;
        p.position.x = u._baseX + (u.openOffset || 0) * e;
      } else p.rotation.y = (u.openAngle || 0) * e;
    }
  }

  function openDoor(id, open) {
    const d = doors.get(id);
    if (!d) return false;
    const want = open ?? d.target === 0;
    if (want && locked.get(id)) return false;
    if ((d.target === 1) === want) return true;
    d.target = want ? 1 : 0;
    const name = d.op.kind === 'slide' ? 'slide' : want ? 'door' : 'doorClose';
    bus.emit('sfx', { name, position: d.center });
    if (!want) ground.enableGroup(`door:${id}`, true);
    return true;
  }

  bus.on('slot:built', ({ slot, object }) => {
    if (slot?.category !== 'door') return;
    const d = doors.get(slot.params?.opening);
    if (!d) return;
    d.parts = object?.userData?.parts?.doors || [];
    setDoorParts(d);
  });

  function setLock(id, isLocked) {
    if (!locked.has(id)) return;
    locked.set(id, isLocked);
    if (id === 'stairs') { ground.enableGroup('stairs:lock', isLocked); stairs.lockGroup.visible = isLocked; return; }
    const b = barriers.get(id);
    if (b) { b.visible = isLocked; ground.enableGroup(`lock:${id}`, isLocked); }
    if (isLocked && doors.has(id)) openDoor(id, false);
  }
  bus.on('lock:changed', ({ id, locked: l }) => setLock(id, !!l));
  const relock = () => {
    for (const [id, l] of lockOf) setLock(id, l > stage());
    setLock('stairs', 7 > stage());
  };
  bus.on('game:loaded', relock);
  bus.on('game:reset', relock);

  // ---------------------------------------------------------------- exterior fixtures
  if (ctx.lighting?.addFixture) {
    const add = (pos, key, o = {}) => ctx.lighting.addFixture({ room: 'exterior', position: pos, mats: [leds.get(key)], color: 0xffd9a8, intensity: 4, distance: 6, ...o });
    for (const p of structure.lights.canopy) add(p, 'canopyLed');
    for (const p of structure.lights.terrace) add(p, 'terraceLed', { distance: 8 });
    structure.lights.soffit.forEach((p, i) => { if (i % 3 === 0) add(p, 'soffitLed', { intensity: 3 }); });
  }

  // ---------------------------------------------------------------- finishes & condition
  function setFinish(roomId, part, optionIndex, variantId) {
    const prefix = PART_KEY[part];
    const mesh = prefix && meshes.get(`${prefix}:${roomId}`);
    if (!mesh) return false;
    const m = finishMaterial(ctx, part, roomId, optionIndex, variantId);
    if (m) mesh.material = m;
    return !!m;
  }
  const condition = new Map();
  function setRoomCondition(roomId, p) {
    condition.set(roomId, p);
    if (roomId === 'staircase' && grime) grime.visible = p < 0.999;
  }

  // ---------------------------------------------------------------- update
  let registered = false;
  function registerDoors() {
    registered = true;
    for (const d of doors.values()) {
      const label = d.op.label ? d.op.label.charAt(0).toUpperCase() + d.op.label.slice(1) : 'Door';
      ctx.interaction.register({
        id: `door:${d.id}`, label, position: d.center, radius: 1.8, level: levelAtY(d.op.y0),
        actions: () => [{
          key: 'E', label: d.target ? 'Close' : 'Open', run: () => openDoor(d.id),
          enabled: () => !locked.get(d.id), hint: 'Locked — finish the earlier renovations first',
        }],
      });
    }
  }

  function update(dt) {
    if (!registered && ctx.interaction?.register) registerDoors();
    const k = 1 - Math.exp(-dt * 5);
    for (const d of doors.values()) {
      if (d.t === d.target) continue;
      d.t += (d.target - d.t) * k;
      if (Math.abs(d.target - d.t) < 0.002) d.t = d.target;
      setDoorParts(d);
      if (d.target === 1 && d.t > 0.45) ground.enableGroup(`door:${d.id}`, false);
    }
  }

  ctx.house = {
    group, meshes, occluders, windows, doors,
    setFinish, setRoomCondition, openDoor,
    isLocked: (id) => !!locked.get(id),
    update,
  };
  return ctx.house;
}
