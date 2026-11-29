// Outdoor renovation slots (OUTDOOR module). Positions come from
// docs/ARCHITECTURE.md §14 and src/world/zones.js. Builders live in
// src/world/catalog/landscape.js; every object is built around its slot origin
// (ground level, front facing +Z) and placed here by the furniture manager.
import { outdoor } from '../zones.js';

const F = outdoor.fountain;
const D = outdoor.dock;

export default [
  // ---------------- front court (stage 1)
  {
    id: 'frontyard.fountain', room: 'frontyard', stage: 1, category: 'fountain', label: 'Front fountain',
    x: F.x, y: 0, z: F.z, rot: 0, size: { w: F.r * 2, d: F.r * 2, h: 4.2 }, key: true,
    interact: [{ id: 'fountain', key: 'E', label: 'Turn fountain on/off', repeatable: true, cancelable: false }],
  },

  // ---------------- garden (stage 12)
  {
    id: 'garden.pond', room: 'garden', stage: 12, category: 'pond', label: 'Koi pond',
    x: -32, y: 0, z: 30, rot: 0, size: { w: 12, d: 12, h: 1.2 }, key: true,
  },
  {
    id: 'garden.bedA', room: 'garden', stage: 12, category: 'flowerBed', label: 'Parterre — north bed',
    x: -12, y: 0, z: 46.5, rot: 0, size: { w: 14, d: 7, h: 1.0 }, params: { shape: 'long' }, key: true,
  },
  {
    id: 'garden.bedB', room: 'garden', stage: 12, category: 'flowerBed', label: 'Parterre — round bed',
    x: -16.5, y: 0, z: 56.5, rot: 0, size: { w: 6, d: 6, h: 1.0 }, params: { shape: 'round' },
  },
  {
    id: 'garden.bedC', room: 'garden', stage: 12, category: 'flowerBed', label: 'Parterre — south bed',
    x: -12, y: 0, z: 65.5, rot: 180, size: { w: 14, d: 7, h: 1.0 }, params: { shape: 'long' },
  },
  {
    id: 'garden.herbs', room: 'garden', stage: 12, category: 'herbGarden', label: 'Herb & vegetable garden',
    x: -44, y: 0, z: 42, rot: 0, size: { w: 8, d: 6, h: 1.2 }, key: true,
    interact: [{ id: 'garden', key: 'E', label: 'Tend the garden', anchor: 'use', pose: 'water', repeatable: true, cancelable: true }],
  },

  // ---------------- car court (stage 13)
  {
    id: 'parking.carport', room: 'parking', stage: 13, category: 'carport', label: 'Carport',
    x: 57, y: 0, z: 33.5, rot: 0, size: { w: 26, d: 7, h: 3.4 }, key: true,
  },

  // ---------------- riverside (stage 14)
  {
    id: 'riverside.dock', room: 'riverside', stage: 14, category: 'dock', label: 'Boat dock',
    x: (D.x0 + D.x1) / 2, y: D.y, z: (D.z0 + D.z1) / 2, rot: 180,
    size: { w: D.x1 - D.x0, d: D.z1 - D.z0, h: 1.2 }, params: { pileDepth: 3.2 }, key: true,
    interact: [{ id: 'fish', key: 'F', label: 'Fish from the dock end', anchor: 'fish', pose: 'fish', repeatable: true, cancelable: true }],
  },
];
