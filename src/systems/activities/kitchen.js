// Kitchen activities: cook (recipe mini-game with live 3D food), makeCoffee,
// makeTea, openFridge, openCabinet, washDishes, eat, drinkCoffee.
import * as THREE from 'three';
import { openCooking } from '../../ui/activity/cooking.js';
import { FoodScene, plate, steam } from './food.js';
import {
  workSpot, objectYaw, findBuilt, nearest, anchorWorld, animateOpen, bboxOf, surfaceY, handFollower, store, disposeTree, ownMat, forwardOf,
} from './helpers.js';

// ------------------------------------------------------------------ recipes
export const RECIPES = {
  coffee: {
    name: 'Flat White', icon: 'cup', time: '4 min', desc: 'Freshly ground espresso with silky steamed milk.',
    steps: [
      { type: 'pick', title: 'Gather from the fridge & pantry', icon: 'fridge', items: ['beans', 'milk'], extra: ['tea', 'honey', 'eggs', 'lemon'] },
      { type: 'timing', title: 'Grind the beans', desc: 'Press when the marker crosses the gold zone.', action: 'Grind', icon: 'sparkle', presses: 4, effect: 'grind', sfx: 'coffee' },
      { type: 'hold', title: 'Pull the espresso shot', desc: 'Hold to extract, release in the band.', action: 'Hold to extract', band: [0.6, 0.85], duration: 2.4, effect: 'espresso', sfx: 'coffee' },
      { type: 'heat', title: 'Steam the milk', desc: 'Keep the steam wand in the band until it is silky.', icon: 'flame', band: [0.5, 0.78], duration: 3.5, effect: 'milk', loop: 'boil' },
      { type: 'hold', title: 'Pour the latte art', action: 'Hold to pour', band: [0.82, 0.97], duration: 2.2, effect: 'pour' },
      { type: 'serve', title: 'Serve', action: 'Serve the coffee' },
    ],
  },
  tea: {
    name: 'Breakfast Tea', icon: 'cup', time: '5 min', desc: 'Loose-leaf black tea, honey and a slice of lemon.',
    steps: [
      { type: 'pick', title: 'Gather the ingredients', icon: 'fridge', items: ['tea', 'honey', 'lemon'], extra: ['beans', 'milk', 'garlic', 'butter'] },
      { type: 'heat', title: 'Boil the kettle', desc: 'Turn the heat up until the water is rolling.', icon: 'flame', band: [0.7, 1.0], duration: 3.5, effect: 'kettle', loop: 'boil' },
      { type: 'hold', title: 'Pour the water', band: [0.8, 0.96], duration: 2.0, effect: 'pourWater' },
      { type: 'timer', title: 'Let it steep', desc: 'Take the leaves out when the colour is rich amber.', action: 'Remove the leaves', window: [0.45, 0.75], duration: 7, simMinutes: 6, effect: 'steep', sfx: 'click' },
      { type: 'add', title: 'Honey & lemon', items: ['honey', 'lemon'], effect: 'add' },
      { type: 'serve', title: 'Serve', action: 'Serve the tea' },
    ],
  },
  pasta: {
    name: 'Spaghetti al Pomodoro', icon: 'chef', time: '20 min', desc: 'Fresh tomato, garlic and basil with parmesan.',
    steps: [
      { type: 'pick', title: 'Open the fridge & pick ingredients', icon: 'fridge', items: ['pasta', 'tomato', 'garlic', 'basil', 'parmesan'], extra: ['eggs', 'milk', 'ham', 'lemon'] },
      { type: 'timing', title: 'Chop the tomatoes', desc: 'Time each cut with the gold zone.', presses: 5, effect: 'chopTomato' },
      { type: 'timing', title: 'Slice the garlic', presses: 3, speed: 1.5, effect: 'chopGarlic' },
      { type: 'heat', title: 'Bring the water to the boil', icon: 'flame', band: [0.72, 1.0], duration: 4, effect: 'boil', loop: 'boil' },
      { type: 'add', title: 'Add the spaghetti', items: ['pasta'], effect: 'pasta', valueIsCount: true, sfx: 'splash' },
      { type: 'stir', title: 'Stir so it doesn\'t stick', desc: 'Alternate ← and → (or click) to stir.', count: 8 },
      { type: 'heat', title: 'Toss with the sauce', desc: 'Medium heat — don\'t let the garlic burn.', icon: 'flame', band: [0.35, 0.62], duration: 4, effect: 'sauce', loop: 'sizzle' },
      { type: 'serve', title: 'Plate & serve', action: 'Plate & serve' },
    ],
  },
  breakfast: {
    name: 'Eggs & Toast', icon: 'sun', time: '10 min', desc: 'Two sunny-side-up eggs with buttered toast.',
    steps: [
      { type: 'pick', title: 'Pick from the fridge', icon: 'fridge', items: ['eggs', 'bread', 'butter'], extra: ['pasta', 'tomato', 'honey', 'ham'] },
      { type: 'add', title: 'Crack the eggs into the pan', items: ['egg1', 'egg2'], labels: { egg1: 'First egg', egg2: 'Second egg' }, effect: 'crack', valueIsCount: true, sfx: 'sizzle' },
      { type: 'heat', title: 'Fry gently', desc: 'Medium heat until the whites set.', icon: 'flame', band: [0.38, 0.65], duration: 5, effect: 'fry', loop: 'sizzle' },
      { type: 'timer', title: 'Toast the bread', desc: 'Pop it when it is golden brown.', action: 'Pop the toast', window: [0.5, 0.8], duration: 6, simMinutes: 3, effect: 'toast', sfx: 'ding' },
      { type: 'serve', title: 'Plate & serve' },
    ],
  },
  pizza: {
    name: 'Pizza Margherita', icon: 'flame', time: '35 min', desc: 'Hand-stretched dough, passata, mozzarella, basil.',
    steps: [
      { type: 'pick', title: 'Gather the toppings', icon: 'fridge', items: ['dough', 'sauce', 'mozzarella', 'basil', 'mushroom'], extra: ['eggs', 'bread', 'honey', 'beans'] },
      { type: 'timing', title: 'Stretch the dough', desc: 'Each good press stretches the base wider.', action: 'Stretch', icon: 'sparkle', presses: 5, effect: 'knead', sfx: 'bookThump' },
      { type: 'add', title: 'Add the toppings', items: ['sauce', 'mozzarella', 'mushroom', 'basil'], labels: { sauce: 'Spread passata', mozzarella: 'Mozzarella', mushroom: 'Mushrooms', basil: 'Basil' }, effect: 'top', ordered: true },
      { type: 'timer', title: 'Bake in the oven', desc: 'Take it out when the crust is golden.', action: 'Take it out', window: [0.55, 0.82], duration: 8, simMinutes: 12, effect: 'bake', loop: 'microwave', sfx: 'doorClose' },
      { type: 'serve', title: 'Slice & serve', action: 'Slice & serve' },
    ],
  },
  sandwich: {
    name: 'Club Sandwich', icon: 'chef', time: '8 min', desc: 'Toasted bread, crisp lettuce, tomato, cheddar and ham.',
    steps: [
      { type: 'pick', title: 'Pick the fillings', icon: 'fridge', items: ['bread', 'lettuce', 'tomato', 'cheese', 'ham'], extra: ['pasta', 'tea', 'dough', 'milk'] },
      { type: 'timing', title: 'Slice the tomato', presses: 4, effect: 'chopTomato' },
      { type: 'add', title: 'Build the layers', items: ['bread', 'lettuce', 'tomato', 'cheese', 'ham', 'bread2'], labels: { bread: 'Bread', bread2: 'Top slice' }, effect: 'layer', ordered: true, sfx: 'click' },
      { type: 'timing', title: 'Cut corner to corner', action: 'Cut', presses: 1, speed: 1.8, effect: 'cut' },
      { type: 'serve', title: 'Serve' },
    ],
  },
};

const FRIDGE_RE = /fridge|refrigerator/i;
const TABLE_RE = /dining|table|island|bar/i;
const CHAIR_RE = /chair|stool|bench|banquette|seat/i;

function findFridge(ctx, room, near) {
  return nearest(findBuilt(ctx, (s) => s.room === room && FRIDGE_RE.test(`${s.category} ${s.id}`)), near);
}

function fridgeLight(ctx, obj, room) {
  const b = bboxOf(obj);
  const c = b.getCenter(new THREE.Vector3());
  const f = forwardOf(objectYaw(obj));
  c.addScaledVector(f, 0.15);
  return ctx.lighting?.addFixture?.({ room, position: c, color: 0xe8f2ff, intensity: 1.6, distance: 3, mats: [], kind: 'point' }) || null;
}

function openFridgeObj(A, obj, open) {
  const n = animateOpen((d, fn, done, delay) => A.globalTween(d, fn, done, delay), obj, open, { duration: 0.7 });
  A.sfx(open ? 'fridgeOpen' : 'fridgeClose');
  return n;
}

// Serving surface: dining table (or island) in the room, in front of a chair.
function servingSpot(ctx, room, fallback) {
  const tables = findBuilt(ctx, (s) => s.room === room && TABLE_RE.test(s.category) && !CHAIR_RE.test(s.category));
  tables.sort((a, b) => (/dining/i.test(b.slot.category) ? 1 : 0) - (/dining/i.test(a.slot.category) ? 1 : 0));
  const t = tables[0];
  if (!t) return fallback;
  const b = bboxOf(t.object);
  const c = b.getCenter(new THREE.Vector3());
  const half = Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
  const chairs = findBuilt(ctx, (s, e) => s.room === room && CHAIR_RE.test(s.category) && !!e.object.userData?.anchors?.seat);
  const ch = nearest(chairs, c);
  if (ch) {
    const sp = anchorWorld(ch.object, 'seat').position;
    const d = new THREE.Vector3(sp.x - c.x, 0, sp.z - c.z);
    if (d.length() < 2.5) c.addScaledVector(d.normalize(), Math.max(0, half - 0.25));
  }
  c.y = surfaceY(t.object, c.x, c.z, b.min.y + 1.3, b.max.y);
  return { position: c, yaw: 0, table: t };
}

function placeServed(ctx, dish, spot, info) {
  if (store.served) { store.served.group.removeFromParent(); disposeTree(store.served.group); store.served.off?.(); }
  dish.position.copy(spot.position);
  dish.rotation.y = spot.yaw || 0;
  ctx.scene.add(dish);
  store.served = { group: dish, ...info, off: null };
  // gentle steam on the served dish
  const s = steam(6, 0.06);
  s.group.position.y = 0.1;
  s.set(0.6);
  dish.add(s.group);
  store.served.off = ctx.activities.addAmbient((dt) => s.update(dt));
}

// ------------------------------------------------------------------ cook
function cookFocus(A, spot) {
  const from = A.anchorPos;
  const d = new THREE.Vector3().subVectors(spot, from);
  A.focus(spot.clone().add(new THREE.Vector3(0, 0.05, 0)), { distance: 1.45, yaw: Math.atan2(-d.x, -d.z), pitch: -0.75, duration: 1.2 });
}

function cook(A, only) {
  const { ctx, object } = A;
  const anchor = A.lock(A.spec.anchor || 'use', 'cook');
  const spot = workSpot(object, anchor);
  const root = A.add(new THREE.Group());
  root.position.copy(spot.position);
  root.rotation.y = spot.yaw;
  cookFocus(A, spot.position);
  let scene = null;
  let loop = null, loopName = null;
  let fridge = null, fridgeFx = null;
  const room = A.room;
  const recipes = only ? { [only]: RECIPES[only] } : RECIPES;
  const hooks = {
    effect(name, v) {
      if (!scene) return;
      if (name === 'pick') scene.pick(v);
      else if (name !== 'plate') scene.effect(name, v);
    },
    sfx: (n, o) => A.sfx(n, o),
    loop(name, vol = 0.5) {
      if (name === loopName) return;
      if (loop) { A.stopLoop(loop); loop = null; loopName = null; }
      if (name) { loop = A.loop(name, { position: spot.position, volume: vol }); loopName = name; }
    },
    loopVolume(v) { loop?.setVolume?.(0.15 + v * 0.7); },
    onStepStart(step) {
      if (step.type === 'pick') {
        fridge = findFridge(ctx, room, spot.position);
        if (fridge) { openFridgeObj(A, fridge.object, true); fridgeFx = fridgeLight(ctx, fridge.object, room); }
      }
      if (step.effect === 'stir' || step.type === 'stir') A.pose('cook');
    },
    onStepEnd(step) {
      if (step.type === 'pick' && fridge) { openFridgeObj(A, fridge.object, false); fridgeFx?.remove?.(); fridgeFx = null; fridge = null; }
      hooks.loop(null);
    },
    onFinish(rid, quality) {
      const r = RECIPES[rid];
      const dish = scene.plated(quality);
      const tgt = servingSpot(ctx, room, null) || { position: spot.position.clone(), yaw: spot.yaw };
      const onTable = !!tgt.table;
      placeServed(ctx, dish, tgt, { recipe: rid, name: r.name, quality });
      scene.group.removeFromParent();
      disposeTree(scene.group);
      scene = null;
      const acts = (ctx.state.progress.activities ||= {});
      acts[`cook:${rid}`] = (acts[`cook:${rid}`] || 0) + 1;
      A.completed = false;
      A.complete();
      A.sfx('success');
      if (onTable) {
        const d = new THREE.Vector3().subVectors(tgt.position, A.anchorPos);
        A.focus(tgt.position.clone(), { distance: 1.6, yaw: Math.atan2(-d.x, -d.z), pitch: -0.55, duration: 1.4 });
      }
      return { text: onTable ? `${r.name} is waiting on the ${/island/i.test(tgt.table.slot.category) ? 'island' : 'dining table'} — sit down and press E to eat.` : `${r.name} is ready on the counter.` };
    },
    onRestart() {
      if (scene) { scene.group.removeFromParent(); disposeTree(scene.group); scene = null; }
      cookFocus(A, spot.position);
    },
  };
  const ui = openCooking(ctx, {
    recipes,
    title: 'Kitchen',
    kicker: A.slot?.label || 'Cooking',
    hooks,
    onChoose(id) {
      if (scene) { scene.group.removeFromParent(); disposeTree(scene.group); }
      scene = new FoodScene(id);
      root.add(scene.group);
    },
    onClose: () => { if (!A.ending) A.end(); },
  });
  A._panels.push(ui.panel);
  A.hint(null);
  A.onUpdate((dt) => { ui.update(dt); scene?.update(dt); });
  A.onStop(() => {
    ui.destroy();
    if (fridge) { openFridgeObj(A, fridge.object, false); fridgeFx?.remove?.(); }
  });
  if (only) setTimeout(() => ui.panel.body.querySelector('.act-card')?.click(), 50);
}

// ------------------------------------------------------------------ quick drinks
function quickDrink(A, kind) {
  const { ctx, object } = A;
  const anchor = A.lock(A.spec.anchor || 'use', 'cook');
  const spot = workSpot(object, anchor);
  const scene = new FoodScene(kind);
  const root = A.add(new THREE.Group());
  root.position.copy(spot.position);
  root.rotation.y = spot.yaw;
  root.add(scene.group);
  A.focusChar({ view: 'side', distance: 2.2, height: 1.15, pitch: -0.2 });
  const name = kind === 'coffee' ? 'Espresso' : 'Tea';
  A.hint(`Brewing ${name.toLowerCase()}… · E — stop`);
  A.sfx(kind === 'coffee' ? 'coffee' : 'boil');
  let phase = 0, follow = null, sip = 0;
  A.onUpdate((dt, t) => {
    scene.update(dt);
    follow?.update();
    if (phase === 0) {
      const f = Math.min(1, t / 4);
      scene.effect(kind === 'coffee' ? 'espresso' : 'pourWater', kind === 'coffee' ? Math.min(1, f * 1.4) : f);
      if (kind === 'tea') scene.effect('steep', f * 0.6);
      if (f >= 1) {
        phase = 1;
        A.sfx('ding', { volume: 0.5 });
        const cupG = scene.plated();
        cupG.scale.setScalar(0.9);
        root.remove(scene.group);
        follow = handFollower(ctx, cupG, {});
        A._objs.push(cupG);
        scene.steam?.set(0.7);
        A.pose('drink');
        A.hint(`Enjoying your ${name.toLowerCase()} · E — stop`);
        sip = t;
      }
    } else if (t - sip > 2.4) {
      sip = t;
      A.sfx('gulp', { volume: 0.6 });
      if (++phase > 4) { A.complete(); A.toast(`${name} — just what you needed`, 'cup'); A.end(); }
    }
  });
}

// ------------------------------------------------------------------ fridge / cabinets
function openFridge(A) {
  const { ctx, object } = A;
  A.lock(A.spec.anchor || 'use', A.spec.pose || 'idle');
  const n = openFridgeObj(A, object, true);
  const fx = fridgeLight(ctx, object, A.room);
  A.focusChar({ view: 'over', distance: 1.9, height: 1.3, pitch: -0.15 });
  if (!n) A.toast('The fridge is humming nicely', 'fridge');
  A.hint('Browsing the fridge · E — close');
  // pick a snack after a moment
  A.after(3, () => A.toast('Plenty of fresh ingredients — try cooking at the stove', 'chef'));
  A.onStop(() => { openFridgeObj(A, object, false); fx?.remove?.(); A.complete(); });
}

const cabinetOpen = new WeakMap();
function openCabinet(A) {
  const { object } = A;
  const open = !cabinetOpen.get(object);
  cabinetOpen.set(object, open);
  const n = animateOpen((d, fn, done, delay) => A.globalTween(d, fn, done, delay), object, open);
  A.sfx(n ? (open ? 'drawer' : 'doorClose') : 'click');
  if (!n) A.toast('Neatly organised inside', 'home');
  return false;
}

// ------------------------------------------------------------------ dishes
function washDishes(A) {
  const { ctx, object } = A;
  const anchor = A.lock(A.spec.anchor || 'use', 'cook');
  const spot = workSpot(object, anchor, { reach: 0.4 });
  const root = A.add(new THREE.Group());
  root.position.copy(spot.position);
  root.rotation.y = spot.yaw;
  A.focusChar({ view: 'side', distance: 2.0, height: 1.2, pitch: -0.3 });
  // water stream from the tap
  const tap = object.userData?.parts?.water || object.userData?.parts?.tap;
  const streamMat = ownMat(new THREE.MeshStandardMaterial({ color: 0xbfe3f2, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.1 }));
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.01, 0.3, 8, 1, true), streamMat);
  stream.position.set(0, 0.15, -0.08);
  root.add(stream);
  if (tap) tap.visible = true;
  const loop = A.loop('water', { position: spot.position, volume: 0.5 });
  const grime = ownMat(new THREE.MeshStandardMaterial({ color: 0x6b4a2a, transparent: true, opacity: 0.75, roughness: 0.9 }));
  const plates = [];
  for (let i = 0; i < 5; i++) {
    const p = plate();
    p.material = p.material.clone(); p.material.userData.own = true;
    const g = new THREE.Mesh(new THREE.CircleGeometry(0.06, 14), grime.clone());
    g.material.userData.own = true;
    g.rotation.x = -Math.PI / 2; g.position.y = 0.011;
    p.add(g);
    p.userData.grime = g;
    p.position.set(-0.32, 0.005 + i * 0.022, 0.02);
    p.scale.setScalar(0.85);
    root.add(p);
    plates.push(p);
  }
  let idx = 0, t0 = 0, cleanY = 0;
  A.hint('Washing up… 0 / 5 · E — stop');
  A.onUpdate((dt, t) => {
    stream.scale.x = 1 + Math.sin(t * 30) * 0.08;
    if (idx >= plates.length) return;
    const p = plates[plates.length - 1 - idx];
    const k = (t - t0) / 2.4;
    if (k < 0.2) p.position.lerp(new THREE.Vector3(0, 0.03, -0.02), 0.2);
    else if (k < 0.8) {
      p.rotation.z = Math.sin(t * 9) * 0.25;
      p.position.y = 0.03 + Math.abs(Math.sin(t * 9)) * 0.02;
      p.userData.grime.material.opacity = Math.max(0, 0.75 * (1 - (k - 0.2) / 0.6));
    } else if (k < 1) {
      p.rotation.z = 0;
      p.position.lerp(new THREE.Vector3(0.32, 0.005 + cleanY, 0.02), 0.25);
    } else {
      p.position.set(0.32, 0.005 + cleanY, 0.02);
      cleanY += 0.022;
      idx++;
      t0 = t;
      A.sfx('dishes', { volume: 0.7 });
      A.hint(`Washing up… ${idx} / 5 · E — stop`);
      if (idx >= plates.length) {
        A.stopLoop(loop);
        stream.visible = false;
        A.complete();
        A.toast('Dishes sparkling clean', 'sparkle');
        A.sfx('sparkle');
        A.after(1.2, () => A.end());
      }
    }
  });
  A.onStop(() => { if (tap) tap.visible = false; });
}

// ------------------------------------------------------------------ eat / drink
function seatFor(A) {
  const { ctx, object } = A;
  if (object?.userData?.anchors?.[A.spec.anchor || 'seat']) return { object, name: A.spec.anchor || 'seat' };
  const pos = object ? object.getWorldPosition(new THREE.Vector3()) : ctx.player.position;
  const c = nearest(findBuilt(ctx, (s, e) => s.room === A.room && CHAIR_RE.test(s.category) && !!e.object.userData?.anchors?.seat), pos);
  return c ? { object: c.object, name: 'seat' } : null;
}

function fruitPlatter() {
  const g = new THREE.Group();
  g.add(plate());
  const cols = [0xc8321e, 0xf2d03b, 0x7cbf4a, 0xe07a2a, 0x7a2a5a];
  for (let i = 0; i < 7; i++) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.025 + (i % 3) * 0.004, 12, 10), ownMat(new THREE.MeshStandardMaterial({ color: cols[i % cols.length], roughness: 0.4 })));
    const a = i * 0.9;
    f.position.set(Math.cos(a) * 0.05 * (i ? 1 : 0), 0.035 + (i ? 0 : 0.02), Math.sin(a) * 0.05 * (i ? 1 : 0));
    f.castShadow = true;
    g.add(f);
  }
  return g;
}

function eat(A) {
  const { ctx } = A;
  const seat = seatFor(A);
  let a;
  if (seat) {
    a = anchorWorld(seat.object, seat.name);
    A.anchorPos = a.position; A.anchorYaw = a.yaw;
    ctx.player?.lockTo?.({ position: a.position.clone(), yaw: a.yaw, pose: 'sit' });
    A.locked = true;
  } else a = A.lock(A.spec.anchor || 'use', 'idle');
  let dish = store.served?.group;
  let name = store.served?.name;
  const fwd = forwardOf(a.yaw);
  const want = a.position.clone().addScaledVector(fwd, 0.45);
  const tables = findBuilt(ctx, (s) => s.room === A.room && TABLE_RE.test(s.category) && !CHAIR_RE.test(s.category));
  const table = nearest(tables, want);
  const topY = table ? surfaceY(table.object, want.x, want.z, a.position.y + 1.2, a.position.y + 0.3) : a.position.y + 0.3;
  if (!dish || dish.position.distanceTo(want) > 2.2) {
    if (!dish) { dish = fruitPlatter(); name = 'Fruit platter'; ctx.scene.add(dish); store.served = { group: dish, name, recipe: 'fruit' }; }
  }
  dish.position.set(want.x, topY, want.z);
  A.focusChar({ view: 'side', distance: 1.9, height: 1.0, pitch: -0.3 });
  A.hint(`Enjoying ${name.toLowerCase()} · E — stand up`);
  const food = dish.children.filter((c, i) => i > 0 && !c.isSprite && !(c.children?.[0]?.isSprite));
  const start = food.map((f) => f.scale.clone());
  let bite = 0;
  A.onUpdate((dt, t) => {
    const k = Math.min(1, t / 12);
    food.forEach((f, i) => f.scale.copy(start[i]).multiplyScalar(Math.max(0.05, 1 - k * 1.1 + (i % 3) * 0.05)));
    if (t - bite > 2.2) { bite = t; A.sfx(Math.random() < 0.5 ? 'dishes' : 'gulp', { volume: 0.35 }); A.pose(Math.random() < 0.3 ? 'drink' : 'sit'); }
    if (k >= 1) {
      A.complete();
      A.toast(`That was delicious — ${name}`, 'heart');
      const s = store.served;
      if (s?.group === dish) { s.off?.(); store.served = null; }
      dish.removeFromParent();
      disposeTree(dish);
      A.end();
    }
  });
}

function drinkCoffee(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'seat', A.spec.pose || 'sit');
  const scene = new FoodScene('coffee');
  scene.effect('espresso', 1);
  scene.effect('pour', 1);
  const cupG = scene.plated();
  cupG.scale.setScalar(0.9);
  A._objs.push(cupG);
  const follow = handFollower(ctx, cupG, {});
  scene.steam?.set(0.6);
  A.focusChar({ view: 'face', distance: 2.2, height: 1.1, pitch: -0.1 });
  A.hint('Sipping coffee · E — finish');
  let last = 0, sips = 0;
  const base = A.spec.pose || 'sit';
  A.onUpdate((dt, t) => {
    follow.update();
    scene.steam?.update(dt);
    if (t - last > 5) { last = t; A.pose('drink'); A.sfx('gulp', { volume: 0.5 }); sips++; A.after(1.6, () => A.pose(base)); if (sips === 3) A.complete(); }
  });
}

export default {
  defs: {
    cook: { start: (A) => cook(A) },
    makeCoffee: { start: (A) => quickDrink(A, 'coffee') },
    makeTea: { start: (A) => quickDrink(A, 'tea') },
    openFridge: { start: openFridge },
    openCabinet: { start: openCabinet },
    washDishes: { start: washDishes },
    eat: { start: eat },
    drinkCoffee: { start: drinkCoffee },
  },
  install(ctx, api) {
    api.onReset(() => {
      if (store.served) { store.served.off?.(); store.served.group.removeFromParent(); disposeTree(store.served.group); store.served = null; }
    });
  },
};
