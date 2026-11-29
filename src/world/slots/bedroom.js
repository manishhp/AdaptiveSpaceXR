// FURN-C: Master Bedroom (x24..40 z12..24, stage 4). Bed against the north wall
// between the study and bathroom doors (x28.55..35.45), wardrobe on the west
// wall north of the double doors (x = 24, z19.1..20.9), dresser and dressing
// table on the east wall either side of its window (z16..20), a reading corner
// by the south-west glazing and a sofa with its back to the glass wall.
import { CEIL, EXT_T, INT_T } from '../zones.js';

const ZN = 12 + INT_T / 2;
const XW = 24 + INT_T / 2;
const XE = 40 - EXT_T / 2;
const ZS = 24 - EXT_T / 2;
const LAMP = [{ id: 'lampToggle', key: 'E', label: 'Toggle lamp' }];
const SIT = [{ id: 'sit', key: 'E', label: 'Sit' }];

export default [
  { id: 'bedroom.bed', room: 'bedroom', category: 'bed', label: 'King bed',
    x: 32, y: 0, z: ZN + 1.15, rot: 0, size: { w: 2.2, d: 2.3, h: 1.3 }, key: true,
    interact: [{ id: 'sleep', key: 'E', label: 'Sleep' }, { id: 'relax', key: 'F', label: 'Lie down', anchor: 'sleep', pose: 'sleep' }] },
  { id: 'bedroom.nightstandW', room: 'bedroom', category: 'nightstand', label: 'Nightstand (west)',
    x: 30.45, y: 0, z: ZN + 0.25, rot: 0, size: { w: 0.55, d: 0.45, h: 0.6 }, key: true },
  { id: 'bedroom.nightstandE', room: 'bedroom', category: 'nightstand', label: 'Nightstand (east)',
    x: 33.55, y: 0, z: ZN + 0.25, rot: 0, size: { w: 0.55, d: 0.45, h: 0.6 } },
  { id: 'bedroom.lampW', room: 'bedroom', category: 'tableLamp', label: 'Bedside lamp (west)',
    x: 30.45, y: 0.6, z: ZN + 0.25, rot: 0, size: { w: 0.32, d: 0.32, h: 0.55 }, interact: LAMP },
  { id: 'bedroom.lampE', room: 'bedroom', category: 'tableLamp', label: 'Bedside lamp (east)',
    x: 33.55, y: 0.6, z: ZN + 0.25, rot: 0, size: { w: 0.32, d: 0.32, h: 0.55 }, interact: LAMP },
  { id: 'bedroom.bedArt', room: 'bedroom', category: 'painting', label: 'Painting above the bed',
    x: 32, y: 1.6, z: ZN, rot: 0, size: { w: 1.6, h: 0.8 } },
  { id: 'bedroom.bench', room: 'bedroom', category: 'bench', label: 'Bed-end bench',
    x: 32, y: 0, z: ZN + 2.3 + 0.32, rot: 0, size: { w: 1.6, d: 0.45, h: 0.48 }, interact: SIT },
  { id: 'bedroom.rug', room: 'bedroom', category: 'rug', label: 'Bedroom rug',
    x: 32, y: 0, z: 14.3, rot: 0, size: { w: 3.6, d: 2.8 } },
  { id: 'bedroom.wardrobe', room: 'bedroom', category: 'wardrobe', label: 'Wardrobe',
    x: XW + 0.325, y: 0, z: 15.6, rot: 90, size: { w: 2.6, d: 0.65, h: 2.5 }, key: true,
    interact: [{ id: 'changeClothes', key: 'E', label: 'Change clothes' }] },
  { id: 'bedroom.dresser', room: 'bedroom', category: 'dresser', label: 'Chest of drawers',
    x: XE - 0.25, y: 0, z: 13.8, rot: -90, size: { w: 1.6, d: 0.5, h: 0.85 },
    interact: [{ id: 'openCabinet', key: 'E', label: 'Open drawers' }] },
  { id: 'bedroom.dresserArt', room: 'bedroom', category: 'painting', label: 'Painting above the dresser',
    x: XE, y: 1.3, z: 13.8, rot: -90, size: { w: 1.1, h: 0.8 } },
  { id: 'bedroom.dressingTable', room: 'bedroom', category: 'dressingTable', label: 'Dressing table',
    x: XE - 0.25, y: 0, z: 21.8, rot: -90, size: { w: 1.2, d: 0.5, h: 1.3 }, key: true,
    interact: [{ id: 'dressingTable', key: 'E', label: 'Dressing table' }, { id: 'mirror', key: 'F', label: 'Mirror' }] },
  { id: 'bedroom.sofa', room: 'bedroom', category: 'bedroomSofa', label: 'Bedroom sofa',
    x: 32, y: 0, z: ZS - 0.95, rot: 180, size: { w: 2.0, d: 0.85, h: 0.8 },
    interact: [...SIT, { id: 'watchView', key: 'F', label: 'Enjoy the view' }] },
  { id: 'bedroom.loungeChair', room: 'bedroom', category: 'loungeChair', label: 'Reading lounge chair',
    x: 25.5, y: 0, z: 22.4, rot: 135, size: { w: 0.85, d: 0.9, h: 1.0 },
    interact: [{ id: 'readBook', key: 'E', label: 'Read a book' }, { id: 'sit', key: 'F', label: 'Sit' }] },
  { id: 'bedroom.floorLamp', room: 'bedroom', category: 'floorLamp', label: 'Reading lamp',
    x: XW + 0.35, y: 0, z: 23.4, rot: 0, size: { w: 0.4, d: 0.4, h: 1.6 }, interact: LAMP },
  { id: 'bedroom.chandelier', room: 'bedroom', category: 'chandelier', label: 'Bedroom chandelier',
    x: 32, y: 0, z: 17, rot: 0, size: { w: 1.0, d: 1.0, h: 0.9 }, params: { ceilingY: CEIL[0] }, key: true,
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  { id: 'bedroom.curtainsW', room: 'bedroom', category: 'curtains', label: 'Curtains (west glazing)',
    x: 27.9, y: 0, z: ZS, rot: 180, size: { w: 1.4, h: 3.0 }, params: { top: 3.35 } },
  { id: 'bedroom.curtainsE', room: 'bedroom', category: 'curtains', label: 'Curtains (east glazing)',
    x: 36.1, y: 0, z: ZS, rot: 180, size: { w: 1.4, h: 3.0 }, params: { top: 3.35 } },
  { id: 'bedroom.plant', room: 'bedroom', category: 'largePlant', label: 'Bedroom plant',
    x: 39.3, y: 0, z: 23.3, rot: 0, size: { w: 0.6, d: 0.6, h: 1.8 } },
];
