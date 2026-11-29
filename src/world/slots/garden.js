// FURN-C: garden (stage 12) and riverside (stage 14) furniture slots, at the
// spots reserved in docs/ARCHITECTURE.md §14. Ground items sit at y = 0
// (stone terraces); the dock chair sits on the pier deck (outdoor.dock.y).
import { outdoor } from '../zones.js';

const SIT = [
  { id: 'sit', key: 'E', label: 'Sit', anchor: 'seat', pose: 'sit' },
  { id: 'relax', key: 'F', label: 'Relax', anchor: 'seat', pose: 'sit' },
];
const LOUNGE = [
  { id: 'relax', key: 'E', label: 'Sit and relax', anchor: 'seat', pose: 'sit' },
  { id: 'watchView', key: 'F', label: 'Watch the view', anchor: 'seat', pose: 'sit' },
];
const LANTERN = [{ id: 'lights', key: 'E', label: 'Toggle lantern' }];

export default [
  // ------------------------------------------------ garden: pergola & dining (centre -12, 31)
  { id: 'garden.pergola', room: 'garden', category: 'pergola', label: 'Garden pergola',
    x: -12, y: 0, z: 31, rot: 0, size: { w: 6.6, d: 4.7, h: 2.8 }, key: true,
    interact: [{ id: 'relax', key: 'E', label: 'Relax in the shade', pose: 'stand' }] },
  { id: 'garden.dining', room: 'garden', category: 'outdoorDining', label: 'Pergola dining set',
    x: -12, y: 0, z: 31, rot: 0, size: { w: 3.2, d: 2.2, h: 1.0 }, params: { seats: 6 }, key: true,
    interact: [{ id: 'eat', key: 'E', label: 'Dine al fresco', anchor: 'seat', pose: 'sit' }] },
  // ------------------------------------------------ swing under the big tree (tree at -24, 50)
  { id: 'garden.swing', room: 'garden', category: 'swing', label: 'Garden swing',
    x: -22, y: 0, z: 47.5, rot: 120, size: { w: 2.2, d: 1.6, h: 2.3 }, key: true,
    interact: [{ id: 'swing', key: 'E', label: 'Swing', anchor: 'seat', pose: 'swing' }] },
  // ------------------------------------------------ benches
  { id: 'garden.benchA', room: 'garden', category: 'gardenBench', label: 'Parterre bench',
    x: -10, y: 0, z: 58, rot: 90, size: { w: 1.6, d: 0.65, h: 0.9 }, key: true, interact: SIT },
  { id: 'garden.benchB', room: 'garden', category: 'gardenBench', label: 'Herb garden bench',
    x: -36, y: 0, z: 64, rot: 135, size: { w: 1.6, d: 0.65, h: 0.9 }, interact: SIT },
  // ------------------------------------------------ living terrace lounge (x0..14, z24..30)
  // Keeps the living-terrace slide door (x0.6..2.6 at z = 24) and the walk along the glass clear.
  { id: 'garden.terraceSofa', room: 'garden', category: 'outdoorSofa', label: 'Terrace sofa',
    x: 8, y: 0, z: 26.6, rot: 0, size: { w: 2.4, d: 0.95, h: 0.85 }, key: true, interact: LOUNGE },
  { id: 'garden.terraceChairA', room: 'garden', category: 'outdoorChair', label: 'Terrace chair (west)',
    x: 5.6, y: 0, z: 28.3, rot: 90, size: { w: 0.85, d: 0.85, h: 0.85 }, interact: LOUNGE },
  { id: 'garden.terraceChairB', room: 'garden', category: 'outdoorChair', label: 'Terrace chair (east)',
    x: 10.4, y: 0, z: 28.3, rot: -90, size: { w: 0.85, d: 0.85, h: 0.85 }, interact: LOUNGE },
  { id: 'garden.terraceTable', room: 'garden', category: 'outdoorCoffeeTable', label: 'Terrace coffee table',
    x: 8, y: 0, z: 28.3, rot: 0, size: { w: 1.1, d: 0.65, h: 0.42 },
    interact: [{ id: 'drinkCoffee', key: 'E', label: 'Have a coffee', pose: 'drink' }] },
  { id: 'garden.lanternA', room: 'garden', category: 'lantern', label: 'Terrace lantern (west)',
    x: 6.3, y: 0, z: 26.6, rot: 0, size: { w: 0.36, d: 0.36, h: 0.9 }, interact: LANTERN },
  { id: 'garden.lanternB', room: 'garden', category: 'lantern', label: 'Terrace lantern (east)',
    x: 9.7, y: 0, z: 26.6, rot: 0, size: { w: 0.36, d: 0.36, h: 0.9 }, interact: LANTERN },
  { id: 'garden.planterA', room: 'garden', category: 'planter', label: 'Terrace planter (west)',
    x: 3.6, y: 0, z: 25.0, rot: 0, size: { w: 0.6, d: 0.6, h: 1.1 } },
  { id: 'garden.planterB', room: 'garden', category: 'planter', label: 'Terrace planter (east)',
    x: 13.2, y: 0, z: 25.0, rot: 0, size: { w: 0.6, d: 0.6, h: 1.1 } },

  // ------------------------------------------------ riverside (stage 14)
  // Rear terrace x4..36 z-8..0: lounge east of the rear door (x19.2..20.8) and
  // the kitchen slide doors (x10..14), facing north to the river.
  { id: 'riverside.lounge', room: 'riverside', category: 'outdoorSofa', label: 'River terrace sofa',
    x: 28, y: 0, z: -3.2, rot: 180, size: { w: 2.6, d: 0.95, h: 0.85 }, key: true, interact: LOUNGE },
  { id: 'riverside.loungeTable', room: 'riverside', category: 'outdoorCoffeeTable', label: 'River terrace coffee table',
    x: 28, y: 0, z: -5.0, rot: 0, size: { w: 1.1, d: 0.65, h: 0.42 },
    interact: [{ id: 'drinkCoffee', key: 'E', label: 'Have a coffee', pose: 'drink' }] },
  { id: 'riverside.chairA', room: 'riverside', category: 'outdoorChair', label: 'River terrace chair (west)',
    x: 25.6, y: 0, z: -5.0, rot: 90, size: { w: 0.85, d: 0.85, h: 0.85 }, interact: LOUNGE },
  { id: 'riverside.chairB', room: 'riverside', category: 'outdoorChair', label: 'River terrace chair (east)',
    x: 30.4, y: 0, z: -5.0, rot: -90, size: { w: 0.85, d: 0.85, h: 0.85 }, interact: LOUNGE },
  { id: 'riverside.daybed', room: 'riverside', category: 'daybed', label: 'River terrace daybed',
    x: 34.5, y: 0, z: -4.2, rot: 180, size: { w: 2.0, d: 1.3, h: 2.3 },
    interact: [
      { id: 'relax', key: 'E', label: 'Lie down and relax', anchor: 'sleep', pose: 'sleep' },
      { id: 'watchView', key: 'F', label: 'Watch the river', anchor: 'seat', pose: 'sit' },
    ] },
  { id: 'riverside.lanternA', room: 'riverside', category: 'lantern', label: 'River terrace lantern',
    x: 24.4, y: 0, z: -2.6, rot: 0, size: { w: 0.36, d: 0.36, h: 0.9 }, interact: LANTERN },
  { id: 'riverside.firepit', room: 'riverside', category: 'firepit', label: 'Fire pit lounge',
    x: 32, y: 0, z: -15, rot: 0, size: { w: 3.6, d: 3.6, h: 0.9 }, key: true,
    interact: [{ id: 'relax', key: 'E', label: 'Relax by the fire', anchor: 'seat', pose: 'sit' }] },
  { id: 'riverside.dockSeat', room: 'riverside', category: 'dockSeat', label: 'Dock fishing chair',
    x: 16, y: outdoor.dock.y, z: -32.5, rot: 180, size: { w: 0.8, d: 0.95, h: 1.0 }, key: true,
    interact: [
      { id: 'fish', key: 'E', label: 'Fish', anchor: 'seat', pose: 'fish' },
      { id: 'relax', key: 'F', label: 'Relax by the river', anchor: 'seat', pose: 'sit' },
    ] },
];
