// FURN-A: Grand Living Hall (x0..16 z12..24, stage 2). Home-theatre layout: the
// media wall on the east wall (x = 16, z12.8..17.4, north of the foyer arch),
// sofa facing it, armchairs either side of the coffee table. Kept clear: the
// foyer arch (x14.8..16, z18..22), the kitchen arch (x4..12, z12..13.2), the
// terrace slider (x0.6..2.6 at z = 24) and 0.5 m in front of the glazing.
import { CEIL, INT_T, EXT_T } from '../zones.js';

const WE = 16 - INT_T / 2; // east wall face
const WN = 12 + INT_T / 2; // north wall face (kitchen side)
const WW = 0 + EXT_T / 2; // west wall face
const WS = 24 - EXT_T / 2; // south glazing face
const SIT = [{ id: 'sit', key: 'E', label: 'Sit' }, { id: 'relax', key: 'F', label: 'Relax', pose: 'sitLow' }];
const LAMP = [{ id: 'lampToggle', key: 'E', label: 'Toggle lamp' }];

export default [
  { id: 'living.mediaWall', room: 'living', category: 'mediaWall', label: 'Media wall & TV',
    x: WE - 0.225, y: 0, z: 15.1, rot: -90, size: { w: 4.6, d: 0.45, h: 2.6 }, key: true,
    interact: [{ id: 'watchTv', key: 'E', label: 'Watch TV' }, { id: 'playMusic', key: 'F', label: 'Play music' }] },
  { id: 'living.sofa', room: 'living', category: 'sofa', label: 'Main sofa',
    x: 10.5, y: 0, z: 15.1, rot: 90, size: { w: 3.2, d: 1.0, h: 0.9 }, params: { seats: 3 }, key: true,
    interact: [...SIT, { id: 'inviteGuests', key: 'G', label: 'Invite guests' }] },
  { id: 'living.coffeeTable', room: 'living', category: 'coffeeTable', label: 'Coffee table',
    x: 12.6, y: 0, z: 15.1, rot: 90, size: { w: 1.4, d: 0.8, h: 0.42 }, key: true },
  { id: 'living.armchairN', room: 'living', category: 'armchair', label: 'Armchair (north)',
    x: 12.6, y: 0, z: 13.0, rot: 0, size: { w: 0.9, d: 0.9, h: 0.9 }, key: true, interact: SIT },
  { id: 'living.armchairS', room: 'living', category: 'armchair', label: 'Armchair (south)',
    x: 12.6, y: 0, z: 17.2, rot: 180, size: { w: 0.9, d: 0.9, h: 0.9 }, interact: SIT },
  { id: 'living.sideTableN', room: 'living', category: 'sideTable', label: 'Side table (north)',
    x: 10.5, y: 0, z: 13.15, rot: 90, size: { w: 0.55, d: 0.55, h: 0.55 } },
  { id: 'living.sideTableS', room: 'living', category: 'sideTable', label: 'Side table (south)',
    x: 10.5, y: 0, z: 17.05, rot: 90, size: { w: 0.55, d: 0.55, h: 0.55 } },
  { id: 'living.lampN', room: 'living', category: 'tableLamp', label: 'Table lamp (north)',
    x: 10.5, y: 0.55, z: 13.15, rot: 90, size: { w: 0.35, d: 0.35, h: 0.6 }, interact: LAMP },
  { id: 'living.lampS', room: 'living', category: 'tableLamp', label: 'Table lamp (south)',
    x: 10.5, y: 0.55, z: 17.05, rot: 90, size: { w: 0.35, d: 0.35, h: 0.6 }, interact: LAMP },
  { id: 'living.rug', room: 'living', category: 'rug', label: 'Lounge rug',
    x: 11.8, y: 0, z: 15.1, rot: 90, size: { w: 5.0, d: 4.0 } },
  { id: 'living.chandelier', room: 'living', category: 'chandelier', label: 'Living chandelier',
    x: 9, y: 0, z: 18, rot: 0, size: { w: 1.4, d: 1.4, h: 1.0 }, params: { ceilingY: CEIL[0] }, key: true,
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  { id: 'living.sideboard', room: 'living', category: 'sideboard', label: 'Sideboard',
    x: 1.9, y: 0, z: WN + 0.225, rot: 0, size: { w: 2.6, d: 0.45, h: 0.8 } },
  { id: 'living.paintingN', room: 'living', category: 'painting', label: 'Sideboard painting',
    x: 1.9, y: 1.35, z: WN, rot: 0, size: { w: 1.6, h: 1.0 } },
  { id: 'living.paintingNE', room: 'living', category: 'painting', label: 'Lounge painting',
    x: 14.0, y: 1.4, z: WN, rot: 0, size: { w: 1.3, h: 0.9 } },
  { id: 'living.readingChair', room: 'living', category: 'armchair', label: 'Window reading chair',
    x: WW + 0.6, y: 0, z: 18.0, rot: 90, size: { w: 0.9, d: 0.9, h: 0.9 },
    interact: [{ id: 'readBook', key: 'E', label: 'Read a book' }, { id: 'sit', key: 'F', label: 'Sit' }] },
  { id: 'living.floorLamp', room: 'living', category: 'floorLamp', label: 'Reading lamp',
    x: WW + 0.35, y: 0, z: 17.15, rot: 90, size: { w: 0.4, d: 0.4, h: 1.6 }, interact: LAMP },
  { id: 'living.plantSE', room: 'living', category: 'largePlant', label: 'Corner plant',
    x: 15.3, y: 0, z: 23.1, rot: 0, size: { w: 0.7, d: 0.7, h: 2.0 } },
  { id: 'living.plantNW', room: 'living', category: 'largePlant', label: 'Plant by the sideboard',
    x: 3.6, y: 0, z: 12.6, rot: 0, size: { w: 0.6, d: 0.6, h: 1.8 } },
  { id: 'living.curtainsW', room: 'living', category: 'curtains', label: 'Curtains (west glazing)',
    x: 3.4, y: 0, z: WS, rot: 180, size: { w: 1.4, h: 3.3 }, params: { top: 3.4 } },
  { id: 'living.curtainsE', room: 'living', category: 'curtains', label: 'Curtains (east glazing)',
    x: 14.6, y: 0, z: WS, rot: 180, size: { w: 1.4, h: 3.3 }, params: { top: 3.4 } },
];
