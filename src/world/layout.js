// Single source of truth for the house. Geometry, colliders, the minimap and room
// labels are all generated from this data. Units are metres. +X is east, +Z is
// south (the street side), Y is up. The floor is at y = 0.

export const CEILING = 2.8;
export const EXT_T = 0.25; // exterior wall thickness
export const INT_T = 0.12; // interior wall thickness
export const DOOR_TOP = 2.1;

export const rooms = [
  { id: 'living', name: 'Living Room', x0: 0, x1: 7, z0: 6, z1: 12, floor: 'oak', wall: 0xeee6da, step: 'wood',
    blurb: 'South-facing lounge with a picture window' },
  { id: 'hall', name: 'Entrance Hall', x0: 7, x1: 10, z0: 3.5, z1: 12, floor: 'oak', wall: 0xc9d3c0, step: 'wood',
    blurb: 'Connects every room in the house' },
  { id: 'kitchen', name: 'Kitchen & Dining', x0: 10, x1: 16, z0: 5, z1: 12, floor: 'kitchenTile', wall: 0xf1eadb, step: 'tile',
    blurb: 'Open kitchen with island and six-seat table' },
  { id: 'bedroom', name: 'Bedroom', x0: 0, x1: 7, z0: 0, z1: 6, floor: 'carpet', wall: 0xb9c6d3, step: 'carpet',
    blurb: 'Double bedroom with wardrobe and reading chair' },
  { id: 'bath', name: 'Bathroom', x0: 7, x1: 10, z0: 0, z1: 3.5, floor: 'bathTile', wall: 'bathWall', step: 'tile',
    blurb: 'Bathtub, vanity and frosted high window' },
  { id: 'study', name: 'Study', x0: 10, x1: 16, z0: 0, z1: 5, floor: 'walnut', wall: 0xcfc9a8, step: 'wood',
    blurb: 'Home office with desk under the window' },
];

const win = (at, w, y0 = 0.9, y1 = 2.15) => ({ kind: 'window', at, w, y0, y1 });
const arch = (at, w, y1 = 2.35) => ({ kind: 'arch', at, w, y0: 0, y1 });
// hinge: which end of the opening carries the hinge ('start' = lower coordinate)
const door = (id, at, w, swing, hinge) => ({ kind: 'door', id, at, w, y0: 0, y1: DOOR_TOP, swing, hinge });

// Walls run along X (a.z === b.z) or along Z (a.x === b.x). Opening `at` is the
// centre position measured along that axis in world coordinates.
export const walls = [
  // exterior
  { a: [0, 0], b: [16, 0], t: EXT_T, ext: true, openings: [win(3.5, 2.2), win(8.5, 0.9, 1.55, 2.15), win(13.2, 2.4)] },
  { a: [0, 12], b: [16, 12], t: EXT_T, ext: true,
    openings: [win(3.5, 3.2, 0.45, 2.3), door('front', 8.5, 1.0, 'hall', 'start'), win(13.2, 2.2)] },
  { a: [0, 0], b: [0, 12], t: EXT_T, ext: true, openings: [win(3.0, 2.0), win(9.0, 2.0)] },
  { a: [16, 0], b: [16, 12], t: EXT_T, ext: true, openings: [win(2.5, 2.0), win(9.0, 2.0)] },
  // interior
  { a: [7, 0], b: [7, 12], t: INT_T, openings: [door('bedroom', 4.75, 0.9, 'bedroom', 'start'), arch(9.2, 2.4)] },
  { a: [10, 0], b: [10, 12], t: INT_T, openings: [door('study', 4.25, 0.9, 'study', 'end'), arch(8.5, 3.0)] },
  { a: [7, 3.5], b: [10, 3.5], t: INT_T, openings: [door('bath', 8.5, 0.8, 'bath', 'start')] },
  { a: [0, 6], b: [7, 6], t: INT_T, openings: [] },
  { a: [10, 5], b: [16, 5], t: INT_T, openings: [] },
];

// Furniture placements. rot is in degrees around Y; a model's "front" faces +Z.
export const furniture = [
  // Living room
  { type: 'rug', x: 3.5, z: 8.4, w: 3.2, d: 2.4, style: 'living' },
  { type: 'tvUnit', x: 3.5, z: 6.3, rot: 0 },
  { type: 'sofa', x: 3.5, z: 9.6, rot: 180, w: 2.3, color: 0x55707a },
  { type: 'coffeeTable', x: 3.5, z: 8.1 },
  { type: 'armchair', x: 1.0, z: 8.2, rot: 90, color: 0xb8874f },
  { type: 'sideTable', x: 5.15, z: 9.7 },
  { type: 'bookshelf', x: 6.1, z: 6.28, rot: 0, w: 1.3 },
  { type: 'floorLamp', x: 0.55, z: 11.35, light: 'living' },
  { type: 'plant', x: 6.4, z: 11.4, size: 1.2 },
  { type: 'plant', x: 0.5, z: 6.5, size: 0.9 },
  { type: 'curtains', x: 3.5, z: 11.86, w: 3.6, rot: 180, color: 0xd8cbb4 },
  { type: 'curtains', x: 0.14, z: 9.0, w: 2.3, rot: 90, color: 0xd8cbb4 },
  { type: 'art', x: 1.6, z: 6.07, y: 1.55, w: 0.9, h: 0.7, rot: 0, seed: 3 },
  { type: 'clock', x: 0.14, z: 7.1, y: 1.95, rot: 90 },

  // Entrance hall
  { type: 'rug', x: 8.5, z: 7.6, w: 1.1, d: 6.2, style: 'runner' },
  { type: 'doormat', x: 8.5, z: 11.55 },
  { type: 'consoleTable', x: 7.28, z: 11.1, rot: 90 },
  { type: 'art', x: 7.07, z: 11.1, y: 1.6, w: 0.7, h: 0.9, rot: 90, seed: 7 },
  { type: 'coatRack', x: 9.65, z: 11.55 },
  { type: 'bench', x: 9.72, z: 10.75, rot: -90 },
  { type: 'plant', x: 9.6, z: 6.35, size: 1.0 },
  { type: 'art', x: 9.93, z: 6.0, y: 1.6, w: 0.6, h: 0.8, rot: -90, seed: 11 },

  // Kitchen & dining
  { type: 'fridge', x: 10.5, z: 5.43, rot: 0 },
  { type: 'counterRun', x: 13.47, z: 5.37, w: 4.94, rot: 0, sinkAt: -1.1, stoveAt: 0.95 },
  { type: 'counterRun', x: 15.63, z: 6.35, w: 1.3, rot: -90 },
  { type: 'upperCabinets', x: 12.3, z: 5.24, w: 2.6 },
  { type: 'upperCabinets', x: 15.45, z: 5.24, w: 1.0 },
  { type: 'hood', x: 14.42, z: 5.3 },
  { type: 'island', x: 13.2, z: 7.6 },
  { type: 'stool', x: 12.5, z: 8.35 }, { type: 'stool', x: 13.2, z: 8.35 }, { type: 'stool', x: 13.9, z: 8.35 },
  { type: 'diningTable', x: 13.0, z: 10.4 },
  { type: 'chair', x: 12.45, z: 9.75, rot: 0 }, { type: 'chair', x: 13.55, z: 9.75, rot: 0 },
  { type: 'chair', x: 12.45, z: 11.05, rot: 180 }, { type: 'chair', x: 13.55, z: 11.05, rot: 180 },
  { type: 'chair', x: 11.8, z: 10.4, rot: 90 }, { type: 'chair', x: 14.2, z: 10.4, rot: -90 },
  { type: 'plant', x: 15.5, z: 11.5, size: 1.1 },
  { type: 'art', x: 10.07, z: 11.0, y: 1.55, w: 0.8, h: 0.6, rot: 90, seed: 19 },

  // Bedroom
  { type: 'rug', x: 3.5, z: 4.3, w: 2.8, d: 2.4, style: 'bedroom' },
  { type: 'bed', x: 3.5, z: 4.86, rot: 180 },
  { type: 'nightstand', x: 2.25, z: 5.62, rot: 180, light: 'bedroom' },
  { type: 'nightstand', x: 4.75, z: 5.62, rot: 180, light: 'bedroom' },
  { type: 'wardrobe', x: 6.63, z: 1.7, rot: -90 },
  { type: 'dresser', x: 5.7, z: 0.36, rot: 0 },
  { type: 'armchair', x: 0.85, z: 0.95, rot: 45, color: 0x9c6b5a },
  { type: 'plant', x: 0.45, z: 5.5, size: 0.9 },
  { type: 'art', x: 3.5, z: 5.93, y: 1.75, w: 1.2, h: 0.6, rot: 180, seed: 23 },
  { type: 'curtains', x: 3.5, z: 0.14, w: 2.6, rot: 0, color: 0x8496ad },

  // Bathroom
  { type: 'bathtub', x: 8.0, z: 0.52, rot: 0 },
  { type: 'toilet', x: 9.62, z: 1.7, rot: -90 },
  { type: 'vanity', x: 7.3, z: 2.2, rot: 90 },
  { type: 'mirror', x: 7.07, z: 2.2, y: 1.55, rot: 90 },
  { type: 'towelRail', x: 9.93, z: 2.75, rot: -90 },
  { type: 'bathMat', x: 8.3, z: 1.25 },

  // Study
  { type: 'rug', x: 13.3, z: 2.5, w: 2.6, d: 2.0, style: 'study' },
  { type: 'desk', x: 13.2, z: 0.48, rot: 0 },
  { type: 'officeChair', x: 13.2, z: 1.3, rot: 180 },
  { type: 'bookshelf', x: 10.28, z: 1.7, rot: 90, w: 1.6 },
  { type: 'armchair', x: 15.2, z: 4.15, rot: -135, color: 0x3d5a4a },
  { type: 'floorLamp', x: 15.6, z: 3.45, light: 'study' },
  { type: 'plant', x: 15.5, z: 0.5, size: 1.0 },
  { type: 'art', x: 13.0, z: 4.93, y: 1.6, w: 1.0, h: 0.7, rot: 180, seed: 31 },
];

// Ceiling fixtures (one or more per room). kind: 'pendant' | 'flush' | 'bar'
export const ceilingLights = [
  { room: 'living', x: 3.5, z: 8.6, kind: 'pendant', intensity: 9, shadow: true },
  { room: 'hall', x: 8.5, z: 10.2, kind: 'flush', intensity: 5 },
  { room: 'hall', x: 8.5, z: 5.6, kind: 'flush', intensity: 5 },
  { room: 'kitchen', x: 12.7, z: 7.6, kind: 'pendant', intensity: 5 },
  { room: 'kitchen', x: 13.7, z: 7.6, kind: 'pendant', intensity: 5 },
  { room: 'kitchen', x: 13.0, z: 10.4, kind: 'pendant', intensity: 8, shadow: true },
  { room: 'bedroom', x: 3.5, z: 3.0, kind: 'flush', intensity: 6 },
  { room: 'bath', x: 8.5, z: 1.8, kind: 'flush', intensity: 6 },
  { room: 'study', x: 13.0, z: 2.5, kind: 'flush', intensity: 6 },
];

// Outdoor area
export const garden = { x0: -6, x1: 22, z0: -5, z1: 23 };
export const porch = { x0: 7.2, x1: 9.8, z0: 12.12, z1: 13.7 };
export const path = { x0: 7.9, x1: 9.1, z0: 13.7, z1: 23 };
export const spawn = { x: 8.5, z: 19.5, yaw: 0 };

export function roomAt(x, z) {
  return rooms.find((r) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) || null;
}

export function isIndoors(x, z) {
  return x > 0 && x < 16 && z > 0 && z < 12;
}
