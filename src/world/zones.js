// AUTHORITATIVE map of the property: rooms, levels, stages, openings and
// outdoor zones. Every system imports coordinates from here. Units are metres,
// +X east, +Z south (street / front of the house), +Y up. Ground floor y = 0.
// See docs/ARCHITECTURE.md for the drawings and the rules around this data.

export const LEVEL_Y = [0, 4.0]; // floor height of level 0 and level 1
export const CEIL = [3.6, 7.4]; // ceiling height (absolute y) of level 0 and level 1
export const DOUBLE_CEIL = 7.4; // double-height spaces (foyer, stair hall)
export const ROOF_TOP = 7.8;
export const EXT_T = 0.3; // exterior wall thickness
export const INT_T = 0.16; // interior wall thickness
export const HOUSE = { x0: 0, x1: 40, z0: 0, z1: 24 };

// stage: progression stage that unlocks the area (see STAGES).
export const rooms = [
  // ---------------- ground floor (level 0)
  { id: 'foyer', name: 'Grand Entrance', level: 0, x0: 16, x1: 24, z0: 16, z1: 24, ceil: DOUBLE_CEIL, stage: 1, step: 'stone',
    blurb: 'Double-height marble entrance with a view of the staircase' },
  { id: 'stairhall', name: 'Stair Hall', level: 0, x0: 16, x1: 24, z0: 5, z1: 16, ceil: DOUBLE_CEIL, stage: 1, step: 'stone',
    blurb: 'Bifurcated grand staircase under the chandelier' },
  { id: 'living', name: 'Grand Living Hall', level: 0, x0: 0, x1: 16, z0: 12, z1: 24, ceil: 3.6, stage: 2, step: 'wood',
    blurb: 'Home theatre lounge with full-height garden glazing' },
  { id: 'kitchen', name: 'Kitchen & Dining', level: 0, x0: 0, x1: 16, z0: 0, z1: 12, ceil: 3.6, stage: 3, step: 'tile',
    blurb: 'Chef\'s kitchen with island, breakfast bar and river-view dining' },
  { id: 'backlobby', name: 'Rear Lobby', level: 0, x0: 16, x1: 24, z0: 0, z1: 5, ceil: 3.6, stage: 3, step: 'stone',
    blurb: 'Garden-side entrance towards the river terrace' },
  { id: 'bedroom', name: 'Master Bedroom', level: 0, x0: 24, x1: 40, z0: 12, z1: 24, ceil: 3.6, stage: 4, step: 'carpet',
    blurb: 'King suite with dressing area and lounge corner' },
  { id: 'bath', name: 'Master Bathroom', level: 0, x0: 32, x1: 40, z0: 0, z1: 12, ceil: 3.6, stage: 5, step: 'tile',
    blurb: 'Stone spa bathroom with walk-in shower and soaking tub' },
  { id: 'study', name: 'Study', level: 0, x0: 24, x1: 32, z0: 0, z1: 12, ceil: 3.6, stage: 6, step: 'wood',
    blurb: 'Quiet library office facing the river' },

  // ---------------- first floor (level 1, floor at y = 4.0)
  { id: 'gallery', name: 'First-Floor Gallery', level: 1, x0: 16, x1: 24, z0: 13, z1: 16, ceil: DOUBLE_CEIL, stage: 8, step: 'stone',
    blurb: 'Bridge overlooking the entrance and the staircase' },
  { id: 'music', name: 'Music Room', level: 1, x0: 0, x1: 16, z0: 12, z1: 24, ceil: 7.4, stage: 9, step: 'wood',
    blurb: 'Acoustic studio with piano, guitars and drums' },
  { id: 'gym', name: 'Home Gym', level: 1, x0: 0, x1: 16, z0: 0, z1: 12, ceil: 7.4, stage: 10, step: 'rubber',
    blurb: 'Training studio with river views' },
  { id: 'balcony', name: 'Sky Balcony', level: 1, x0: 24, x1: 40, z0: 0, z1: 24, ceil: null, stage: 11, step: 'wood', outdoor: true,
    blurb: 'Roof terrace with views over the garden and the river' },
];

// Stair geometry (ramps for walking, steps are visual). Rises 0 -> 2.0 on the
// central flight (northwards), landing at 2.0, then two side flights 2.0 -> 4.0
// (southwards) arriving on the gallery.
export const STAIRS = {
  main: { x0: 18.5, x1: 21.5, zFrom: 13.0, zTo: 9.0, y0: 0, y1: 2.0 },
  landing: { x0: 16.0, x1: 24.0, z0: 5.0, z1: 9.0, y: 2.0 },
  west: { x0: 16.2, x1: 17.8, zFrom: 9.0, zTo: 13.0, y0: 2.0, y1: 4.0 },
  east: { x0: 22.2, x1: 23.8, zFrom: 9.0, zTo: 13.0, y0: 2.0, y1: 4.0 },
  treads: { main: 12, side: 12 },
};

// Openings. wall: 'x=16' means the wall on the plane x = 16; `at` is the centre
// along the wall, `w` width, y0/y1 absolute heights. kind: door | double | slide | arch | window | glasswall.
// lock: stage needed before the opening can be used (doors stay shut, arches
// get a construction barrier). Window/glasswall entries are visual only.
export const openings = [
  // ---- ground floor, exterior
  { id: 'front', kind: 'double', wall: 'z=24', at: 20, w: 2.4, y0: 0, y1: 3.2, lock: 1, label: 'front door' },
  { id: 'foyer-side-w', kind: 'window', wall: 'z=24', at: 17.6, w: 1.4, y0: 0.0, y1: 3.2 },
  { id: 'foyer-side-e', kind: 'window', wall: 'z=24', at: 22.4, w: 1.4, y0: 0.0, y1: 3.2 },
  { id: 'living-glass', kind: 'glasswall', wall: 'z=24', at: 9.0, w: 13.0, y0: 0.05, y1: 3.35 },
  { id: 'living-terrace', kind: 'slide', wall: 'z=24', at: 1.6, w: 2.0, y0: 0, y1: 3.0, lock: 12, label: 'garden terrace door' },
  { id: 'living-w1', kind: 'window', wall: 'x=0', at: 15.5, w: 3.0, y0: 0.5, y1: 3.2 },
  { id: 'living-w2', kind: 'window', wall: 'x=0', at: 20.5, w: 3.0, y0: 0.5, y1: 3.2 },
  { id: 'kitchen-w', kind: 'window', wall: 'z=0', at: 4.5, w: 5.0, y0: 1.1, y1: 3.2 },
  { id: 'kitchen-terrace', kind: 'slide', wall: 'z=0', at: 12.0, w: 4.0, y0: 0, y1: 3.0, lock: 14, label: 'river terrace doors' },
  { id: 'kitchen-wwin', kind: 'window', wall: 'x=0', at: 6.0, w: 3.0, y0: 1.0, y1: 3.2 },
  { id: 'rear', kind: 'door', wall: 'z=0', at: 20.0, w: 1.6, y0: 0, y1: 2.8, lock: 14, label: 'rear door' },
  { id: 'study-w', kind: 'window', wall: 'z=0', at: 28.0, w: 5.0, y0: 0.7, y1: 3.2 },
  { id: 'bath-w', kind: 'window', wall: 'z=0', at: 36.0, w: 4.0, y0: 1.5, y1: 3.2, frosted: true },
  { id: 'bedroom-s', kind: 'glasswall', wall: 'z=24', at: 32.0, w: 10.0, y0: 0.3, y1: 3.3 },
  { id: 'bedroom-e', kind: 'window', wall: 'x=40', at: 18.0, w: 4.0, y0: 0.5, y1: 3.2 },
  { id: 'bath-e', kind: 'window', wall: 'x=40', at: 6.0, w: 3.0, y0: 1.5, y1: 3.2, frosted: true },
  // ---- ground floor, interior
  { id: 'living-arch', kind: 'arch', wall: 'x=16', at: 20.0, w: 4.0, y0: 0, y1: 3.1, lock: 2, label: 'living hall' },
  { id: 'kitchen-arch', kind: 'arch', wall: 'z=12', at: 8.0, w: 8.0, y0: 0, y1: 3.1, lock: 3, label: 'kitchen' },
  { id: 'pantry', kind: 'door', wall: 'x=16', at: 2.5, w: 1.1, y0: 0, y1: 2.6, lock: 3, label: 'rear lobby door' },
  { id: 'bedroom', kind: 'double', wall: 'x=24', at: 20.0, w: 1.8, y0: 0, y1: 2.8, lock: 4, label: 'master bedroom' },
  { id: 'bath', kind: 'door', wall: 'z=12', at: 36.0, w: 1.1, y0: 0, y1: 2.6, lock: 5, label: 'bathroom door' },
  { id: 'study', kind: 'door', wall: 'x=24', at: 2.5, w: 1.1, y0: 0, y1: 2.6, lock: 6, label: 'study door' },
  { id: 'study2', kind: 'door', wall: 'z=12', at: 28.0, w: 1.1, y0: 0, y1: 2.6, lock: 6, label: 'study door' },
  // ---- first floor
  { id: 'music', kind: 'double', wall: 'x=16', at: 14.5, w: 1.8, y0: 4.0, y1: 6.7, lock: 9, label: 'music room' },
  { id: 'gym', kind: 'door', wall: 'z=12', at: 13.0, w: 1.2, y0: 4.0, y1: 6.6, lock: 10, label: 'gym door' },
  { id: 'balcony', kind: 'slide', wall: 'x=24', at: 14.5, w: 1.8, y0: 4.0, y1: 6.8, lock: 11, label: 'balcony doors' },
  { id: 'music-s', kind: 'glasswall', wall: 'z=24', at: 8.0, w: 12.0, y0: 4.3, y1: 7.1 },
  { id: 'music-w', kind: 'window', wall: 'x=0', at: 18.0, w: 4.0, y0: 4.6, y1: 7.0 },
  { id: 'gym-n', kind: 'glasswall', wall: 'z=0', at: 8.0, w: 12.0, y0: 4.3, y1: 7.1 },
  { id: 'gym-w', kind: 'window', wall: 'x=0', at: 6.0, w: 4.0, y0: 4.6, y1: 7.0 },
  { id: 'foyer-high', kind: 'window', wall: 'z=24', at: 20.0, w: 6.0, y0: 3.9, y1: 7.0 },
  { id: 'stair-high', kind: 'window', wall: 'z=5', at: 20.0, w: 4.0, y0: 3.4, y1: 7.0 },
];

// Outdoor zones (level 0 ground). Locked zones are fenced off until their stage.
// The river runs west-east behind the house (north, negative z).
export const outdoor = {
  bounds: { x0: -70, x1: 110, z0: -62, z1: 100 }, // walkable property
  frontyard: { id: 'frontyard', name: 'Front Court', x0: 8, x1: 32, z0: 24, z1: 100, stage: 1 },
  garden: { id: 'garden', name: 'Garden', x0: -70, x1: 8, z0: 0, z1: 100, stage: 12 }, // west + south-west
  parking: { id: 'parking', name: 'Car Court', x0: 32, x1: 110, z0: 0, z1: 100, stage: 13 }, // east + south-east
  riverside: { id: 'riverside', name: 'River & Boat Dock', x0: -70, x1: 110, z0: -62, z1: 0, stage: 14 },
  river: { zCenter: -40, halfWidth: 9, waterY: -1.0, bankTop: -24 }, // water from z -49 to -31
  dock: { x0: 14, x1: 18, z0: -34.5, z1: -24, y: -0.15 }, // pier deck; boat moors east of its end
  boatMooring: { x: 21.5, z: -34.5, yaw: Math.PI / 2 },
  fountain: { x: 20, z: 42, r: 3.2 },
  turningCircle: { x: 20, z: 42, r: 10 },
  driveway: { x0: 17, x1: 23, z0: 52, z1: 100 }, // straight approach from the road
  parkingLot: { x0: 44, x1: 70, z0: 30, z1: 50 }, // carport row along z = 30..36
  road: { z0: 100, z1: 108 }, // public road beyond the gate (visual)
  spawn: { x: 20, y: 0, z: 62, yaw: 0 }, // on the driveway, looking at the house (yaw 0 = camera looks towards -z)
};

export const STAGES = [
  null,
  { id: 1, name: 'Grand Entrance', areas: ['foyer', 'stairhall', 'frontyard'] },
  { id: 2, name: 'Grand Living Hall', areas: ['living'] },
  { id: 3, name: 'Kitchen & Dining', areas: ['kitchen', 'backlobby'] },
  { id: 4, name: 'Master Bedroom', areas: ['bedroom'] },
  { id: 5, name: 'Master Bathroom', areas: ['bath'] },
  { id: 6, name: 'Study', areas: ['study'] },
  { id: 7, name: 'Grand Staircase', areas: ['staircase'] }, // slots with room 'staircase' (inside stairhall)
  { id: 8, name: 'First Floor', areas: ['gallery'] },
  { id: 9, name: 'Music Room', areas: ['music'] },
  { id: 10, name: 'Home Gym', areas: ['gym'] },
  { id: 11, name: 'Sky Balcony', areas: ['balcony'] },
  { id: 12, name: 'Garden', areas: ['garden'] },
  { id: 13, name: 'Car Court', areas: ['parking'] },
  { id: 14, name: 'River & Boat Dock', areas: ['riverside'] },
];

export function levelAtY(y) {
  return y >= LEVEL_Y[1] - 0.6 ? 1 : 0;
}

// Room containing (x, y, z). On the stairs (between levels) returns the stair hall.
export function roomAt(x, y, z) {
  const lvl = levelAtY(y);
  for (const r of rooms) {
    if (r.level === lvl && x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) return r;
  }
  if (x >= 16 && x < 24 && z >= 5 && z < 16) return rooms.find((r) => r.id === 'stairhall');
  return null;
}

export function zoneAt(x, z) {
  if (x >= HOUSE.x0 && x <= HOUSE.x1 && z >= HOUSE.z0 && z <= HOUSE.z1) return null;
  const inR = (r) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1;
  for (const k of ['riverside', 'frontyard', 'garden', 'parking']) if (inR(outdoor[k])) return outdoor[k];
  return null;
}

export function isIndoors(x, y, z) {
  const r = roomAt(x, y, z);
  return !!r && !r.outdoor;
}

export const roomById = (id) => rooms.find((r) => r.id === id) || null;
