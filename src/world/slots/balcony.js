// FURN-C: Sky Balcony roof terrace (x24..40, z0..24, deck at y = 4.0).
// Entry by the sliding door on x = 24 at z = 14.5 (clear zone x24..25.4,
// z13..16 and a walking path eastwards). SHELL builds the glass balustrade on
// the perimeter, so everything keeps >= 0.4 m from x = 40, z = 0 and z = 24.
// Lounge faces south over the garden; dining and telescope face the river.
const Y = 4.0;
const SIT = [
  { id: 'relax', key: 'E', label: 'Sit and relax', anchor: 'seat', pose: 'sit' },
  { id: 'watchView', key: 'F', label: 'Watch the view', anchor: 'seat', pose: 'sit' },
];

export default [
  { id: 'balcony.sofa', room: 'balcony', category: 'outdoorSofa', label: 'Lounge sofa',
    x: 32, y: Y, z: 19.3, rot: 0, size: { w: 2.4, d: 0.95, h: 0.85 }, key: true, interact: SIT },
  { id: 'balcony.chairA', room: 'balcony', category: 'outdoorChair', label: 'Lounge chair (west)',
    x: 29.6, y: Y, z: 21.0, rot: 90, size: { w: 0.85, d: 0.85, h: 0.85 }, interact: SIT },
  { id: 'balcony.chairB', room: 'balcony', category: 'outdoorChair', label: 'Lounge chair (east)',
    x: 34.4, y: Y, z: 21.0, rot: -90, size: { w: 0.85, d: 0.85, h: 0.85 }, interact: SIT },
  { id: 'balcony.coffeeTable', room: 'balcony', category: 'outdoorCoffeeTable', label: 'Coffee table',
    x: 32, y: Y, z: 21.0, rot: 0, size: { w: 1.1, d: 0.65, h: 0.42 }, key: true,
    interact: [{ id: 'drinkCoffee', key: 'E', label: 'Have a coffee', pose: 'drink' }] },
  { id: 'balcony.daybed', room: 'balcony', category: 'daybed', label: 'Sun daybed',
    x: 37.8, y: Y, z: 20.5, rot: -90, size: { w: 2.0, d: 1.3, h: 2.3 }, key: true,
    interact: [
      { id: 'relax', key: 'E', label: 'Lie down and relax', anchor: 'sleep', pose: 'sleep' },
      { id: 'watchView', key: 'F', label: 'Watch the view', anchor: 'seat', pose: 'sit' },
    ] },
  { id: 'balcony.dining', room: 'balcony', category: 'outdoorDining', label: 'Al fresco dining set',
    x: 30, y: Y, z: 6.0, rot: 0, size: { w: 2.2, d: 2.2, h: 1.0 }, params: { seats: 4 }, key: true,
    interact: [{ id: 'eat', key: 'E', label: 'Dine al fresco', anchor: 'seat', pose: 'sit' }] },
  { id: 'balcony.telescope', room: 'balcony', category: 'telescope', label: 'Telescope',
    x: 36.5, y: Y, z: 1.7, rot: 180, size: { w: 0.8, d: 0.8, h: 1.6 }, key: true,
    interact: [{ id: 'watchView', key: 'E', label: 'Look through the telescope', anchor: 'use', pose: 'stand' }] },
  { id: 'balcony.planterA', room: 'balcony', category: 'planter', label: 'Planter by the door (north)',
    x: 24.8, y: Y, z: 11.8, rot: 0, size: { w: 0.6, d: 0.6, h: 1.1 } },
  { id: 'balcony.planterB', room: 'balcony', category: 'planter', label: 'Planter by the door (south)',
    x: 24.8, y: Y, z: 17.2, rot: 0, size: { w: 0.6, d: 0.6, h: 1.1 } },
  { id: 'balcony.lanternA', room: 'balcony', category: 'lantern', label: 'Lantern (west)',
    x: 30.2, y: Y, z: 19.0, rot: 0, size: { w: 0.36, d: 0.36, h: 0.9 },
    interact: [{ id: 'lights', key: 'E', label: 'Toggle lantern' }] },
  { id: 'balcony.lanternB', room: 'balcony', category: 'lantern', label: 'Lantern (east)',
    x: 34.0, y: Y, z: 19.0, rot: 0, size: { w: 0.36, d: 0.36, h: 0.9 },
    interact: [{ id: 'lights', key: 'E', label: 'Toggle lantern' }] },
];
