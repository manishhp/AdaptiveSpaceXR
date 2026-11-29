// FURN-B: Kitchen & Dining (x0..16 z0..12, stage 3) and the Rear Lobby
// (x16..24 z0..5, stage 3). The main run lines the north wall from the west
// wall to just short of the river-terrace sliders (x10..14): sink under the
// window (x2..7), dishwasher beside it, range + hood at the east end. Fridge
// and larder on the west wall south of its window, island in the middle with
// stools on its south side, dining table towards the terrace. Clear zones:
// sliders (z0..1.2, x10..14), dining arch (z10.8..12, x4..12), pantry door
// (x14.8..16, z1.95..3.05); rear lobby: rear door (z0..1.2, x19.2..20.8) and
// the pantry / study doors on its side walls.
import { CEIL, EXT_T, INT_T } from '../zones.js';

const ZN = 0 + EXT_T / 2; // north wall face
const XW = 0 + EXT_T / 2; // west wall face
const XE = 16 - INT_T / 2; // east wall face
const RUN = { x0: XW, x1: 9.55 };
const RW = RUN.x1 - RUN.x0, RX = (RUN.x0 + RUN.x1) / 2, D = 0.65, RZ = ZN + D / 2;
const local = (x) => +(x - RX).toFixed(3);
const SINK_X = 4.5, DISH_X = 5.25, STOVE_X = 8.3, COFFEE_X = 7.4, MICRO_X = 1.0;
const RUN_PARAMS = {
  sink: { x: local(SINK_X), w: 0.9 }, range: { x: local(STOVE_X), w: 0.9 }, dish: { x: local(DISH_X), w: 0.6 },
  window: { x0: local(2.0), x1: local(7.0), y0: 1.1 }, hood: { x: local(STOVE_X), w: 0.9, bottom: 1.6 },
  upperBottom: 1.45, ceilingY: CEIL[0], openZone: { x0: local(0.2), x1: local(2.0) },
};
const SIT = [{ id: 'sit', key: 'E', label: 'Sit' }, { id: 'eat', key: 'F', label: 'Eat' }];

export default [
  // ---------------------------------------------------------------- main run
  { id: 'kitchen.run', room: 'kitchen', category: 'kitchenRun', label: 'Kitchen cabinets',
    x: RX, y: 0, z: RZ, rot: 0, size: { w: RW, d: D, h: 2.4 }, params: RUN_PARAMS, key: true,
    interact: [{ id: 'openCabinet', key: 'E', label: 'Open cabinets' }] },
  { id: 'kitchen.countertop', room: 'kitchen', category: 'countertop', label: 'Worktop',
    x: RX, y: 0, z: RZ, rot: 0, size: { w: RW, d: D, h: 0.05 }, params: RUN_PARAMS, key: true },
  { id: 'kitchen.backsplash', room: 'kitchen', category: 'backsplash', label: 'Backsplash',
    x: RX, y: 0, z: ZN + 0.01, rot: 0, size: { w: RW, d: 0.02, h: 0.7 }, params: RUN_PARAMS },
  { id: 'kitchen.sink', room: 'kitchen', category: 'sink', label: 'Sink & tap',
    x: SINK_X, y: 0, z: RZ, rot: 0, size: { w: 0.9, d: D, h: 0.55 }, params: { baseY: 0.9 },
    interact: [{ id: 'washDishes', key: 'E', label: 'Wash dishes' }, { id: 'drinkWater', key: 'F', label: 'Glass of water' }] },
  { id: 'kitchen.dishwasher', room: 'kitchen', category: 'dishwasher', label: 'Dishwasher',
    x: DISH_X, y: 0, z: RZ, rot: 0, size: { w: 0.6, d: D, h: 0.86 },
    interact: [{ id: 'washDishes', key: 'E', label: 'Load the dishwasher' }] },
  { id: 'kitchen.stove', room: 'kitchen', category: 'stove', label: 'Range cooker',
    x: STOVE_X, y: 0, z: RZ, rot: 0, size: { w: 0.9, d: D, h: 0.95 }, key: true,
    interact: [{ id: 'cook', key: 'E', label: 'Cook' }] },
  { id: 'kitchen.hood', room: 'kitchen', category: 'hood', label: 'Range hood',
    x: STOVE_X, y: 0, z: ZN + 0.25, rot: 0, size: { w: 0.9, d: 0.5, h: 2.0 }, params: { bottom: 1.6, ceilingY: CEIL[0] } },
  { id: 'kitchen.coffee', room: 'kitchen', category: 'coffeeMachine', label: 'Coffee machine',
    x: COFFEE_X, y: 0, z: ZN + 0.25, rot: 0, size: { w: 0.45, d: 0.42, h: 0.45 }, params: { baseY: 0.9 },
    interact: [{ id: 'makeCoffee', key: 'E', label: 'Make coffee' }, { id: 'makeTea', key: 'F', label: 'Make tea' }] },
  { id: 'kitchen.microwave', room: 'kitchen', category: 'microwave', label: 'Microwave',
    x: MICRO_X, y: 0, z: ZN + 0.25, rot: 0, size: { w: 0.56, d: 0.42, h: 0.34 }, params: { baseY: 0.9 },
    interact: [{ id: 'cook', key: 'E', label: 'Heat something up' }] },

  // ---------------------------------------------------------------- west wall
  { id: 'kitchen.fridge', room: 'kitchen', category: 'fridge', label: 'Refrigerator',
    x: XW + 0.35, y: 0, z: 9.0, rot: 90, size: { w: 1.0, d: 0.7, h: 2.4 }, params: { ceilingY: CEIL[0] }, key: true,
    interact: [{ id: 'openFridge', key: 'E', label: 'Open fridge' }] },
  { id: 'kitchen.pantry', room: 'kitchen', category: 'pantry', label: 'Larder cupboard',
    x: XW + 0.325, y: 0, z: 10.7, rot: 90, size: { w: 1.2, d: D, h: 2.4 }, params: { ceilingY: CEIL[0] },
    interact: [{ id: 'openCabinet', key: 'E', label: 'Open larder' }] },

  // ---------------------------------------------------------------- island
  { id: 'kitchen.island', room: 'kitchen', category: 'island', label: 'Kitchen island',
    x: 5.5, y: 0, z: 4.6, rot: 180, size: { w: 3.2, d: 1.1, h: 0.9 }, key: true,
    interact: [{ id: 'cook', key: 'E', label: 'Prep food' }] },
  { id: 'kitchen.pendant', room: 'kitchen', category: 'pendant', label: 'Island pendants',
    x: 5.5, y: 0, z: 4.6, rot: 0, size: { w: 2.4, d: 0.5, h: 1.0 }, params: { ceilingY: CEIL[0] },
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  ...[4.6, 5.5, 6.4].map((x, i) => ({
    id: `kitchen.stool${i + 1}`, room: 'kitchen', category: 'barStool', label: `Bar stool ${i + 1}`,
    x, y: 0, z: 5.5, rot: 180, size: { w: 0.45, d: 0.45, h: 0.95 }, interact: SIT,
  })),

  // ---------------------------------------------------------------- dining
  { id: 'kitchen.diningTable', room: 'kitchen', category: 'diningTable', label: 'Dining table',
    x: 11, y: 0, z: 6.5, rot: 90, size: { w: 2.6, d: 1.1, h: 0.76 }, key: true,
    interact: [{ id: 'eat', key: 'E', label: 'Eat' }] },
  { id: 'kitchen.chandelier', room: 'kitchen', category: 'chandelier', label: 'Dining chandelier',
    x: 11, y: 0, z: 6.5, rot: 0, size: { w: 1.2, d: 1.2, h: 1.0 }, params: { ceilingY: CEIL[0] }, key: true,
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  ...[
    [9.75, 5.85, 90], [9.75, 7.15, 90], [12.25, 5.85, -90], [12.25, 7.15, -90], [11, 4.6, 0], [11, 8.4, 180],
  ].map(([x, z, rot], i) => ({
    id: `kitchen.chair${i + 1}`, room: 'kitchen', category: 'diningChair', label: `Dining chair ${i + 1}`,
    x, y: 0, z, rot, size: { w: 0.5, d: 0.55, h: 0.95 }, interact: SIT,
  })),

  // ---------------------------------------------------------------- east wall & decor
  { id: 'kitchen.sideboard', room: 'kitchen', category: 'sideboard', label: 'Dining sideboard',
    x: XE - 0.225, y: 0, z: 8.0, rot: -90, size: { w: 2.0, d: 0.45, h: 0.85 } },
  { id: 'kitchen.painting', room: 'kitchen', category: 'painting', label: 'Dining painting',
    x: XE, y: 1.4, z: 8.0, rot: -90, size: { w: 1.4, h: 1.0 } },
  { id: 'kitchen.plant', room: 'kitchen', category: 'largePlant', label: 'Dining plant',
    x: 15.3, y: 0, z: 11.3, rot: 0, size: { w: 0.6, d: 0.6, h: 1.8 } },
  { id: 'kitchen.rug', room: 'kitchen', category: 'rug', label: 'Dining rug',
    x: 11, y: 0, z: 6.5, rot: 90, size: { w: 4.0, d: 3.0 } },

  // ---------------------------------------------------------------- rear lobby
  { id: 'backlobby.ceilingLight', room: 'backlobby', category: 'ceilingLight', label: 'Rear lobby light',
    x: 20, y: 0, z: 2.5, rot: 0, size: { w: 0.8, d: 0.8, h: 0.4 }, params: { ceilingY: CEIL[0] }, key: true,
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  { id: 'backlobby.coats', room: 'backlobby', category: 'coatCabinet', label: 'Coat cupboard',
    x: 17.4, y: 0, z: 5 - INT_T / 2 - 0.325, rot: 180, size: { w: 1.2, d: D, h: 2.4 }, params: { ceilingY: CEIL[0] },
    interact: [{ id: 'openCabinet', key: 'E', label: 'Open cupboard' }] },
  { id: 'backlobby.bench', room: 'backlobby', category: 'hallBench', label: 'Boot bench',
    x: 22.4, y: 0, z: 5 - INT_T / 2 - 0.225, rot: 180, size: { w: 1.3, d: 0.45, h: 0.5 },
    interact: [{ id: 'sit', key: 'E', label: 'Sit' }] },
  { id: 'backlobby.painting', room: 'backlobby', category: 'painting', label: 'Rear lobby painting',
    x: 22.4, y: 1.2, z: 5 - INT_T / 2, rot: 180, size: { w: 1.1, h: 0.8 } },
  { id: 'backlobby.rug', room: 'backlobby', category: 'rug', label: 'Rear lobby rug',
    x: 20, y: 0, z: 2.5, rot: 0, size: { w: 2.4, d: 1.6 } },
  { id: 'backlobby.plant', room: 'backlobby', category: 'largePlant', label: 'Rear lobby plant',
    x: 23.4, y: 0, z: 0.65, rot: 0, size: { w: 0.6, d: 0.6, h: 1.8 } },
];
