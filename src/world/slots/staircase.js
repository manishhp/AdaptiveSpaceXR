// FURN-A: Grand Staircase (stage 7). Slots sit on the half landing (y = 2.0,
// x16..24, z5..9) against the stair-hall north wall (z = 5, high window from
// y 3.4) plus the stair chandelier. Side flights start at z = 9, so the landing
// strip z5..8.6 stays clear for walking between them.
import { DOUBLE_CEIL, STAIRS, INT_T } from '../zones.js';

const L = STAIRS.landing;
const WN = L.z0 + INT_T / 2; // north wall face (z = 5.08)
const LIGHTS = [{ id: 'lights', key: 'E', label: 'Lighting scene' }];
const LAMP = [{ id: 'lampToggle', key: 'E', label: 'Toggle sconce' }];

export default [
  { id: 'staircase.chandelier', room: 'staircase', category: 'chandelier', label: 'Stair chandelier',
    x: 20, y: L.y, z: 9.5, rot: 0, size: { w: 1.6, d: 1.6, h: 2.2 }, params: { ceilingY: DOUBLE_CEIL }, key: true, interact: LIGHTS },
  { id: 'staircase.landingRug', room: 'staircase', category: 'rug', label: 'Landing runner',
    x: 20, y: L.y, z: 7.0, rot: 0, size: { w: 3.4, d: 2.4 }, key: true },
  { id: 'staircase.landingArt', room: 'staircase', category: 'painting', label: 'Landing artwork',
    x: 20, y: L.y + 0.3, z: WN, rot: 0, size: { w: 1.7, h: 1.0 }, key: true },
  { id: 'staircase.consoleW', room: 'staircase', category: 'consoleTable', label: 'Landing console (west)',
    x: 17.1, y: L.y, z: WN + 0.21, rot: 0, size: { w: 1.2, d: 0.42, h: 0.82 }, key: true },
  { id: 'staircase.consoleE', room: 'staircase', category: 'consoleTable', label: 'Landing console (east)',
    x: 22.9, y: L.y, z: WN + 0.21, rot: 0, size: { w: 1.2, d: 0.42, h: 0.82 } },
  { id: 'staircase.vaseW', room: 'staircase', category: 'vase', label: 'Landing vase (west)',
    x: 17.1, y: L.y + 0.82, z: WN + 0.21, rot: 0, size: { w: 0.4, d: 0.4, h: 0.7 } },
  { id: 'staircase.vaseE', room: 'staircase', category: 'vase', label: 'Landing vase (east)',
    x: 22.9, y: L.y + 0.82, z: WN + 0.21, rot: 0, size: { w: 0.4, d: 0.4, h: 0.7 } },
  { id: 'staircase.sconceW', room: 'staircase', category: 'wallSconce', label: 'Landing sconce (west)',
    x: L.x0 + INT_T / 2, y: L.y + 1.7, z: 7.0, rot: 90, size: { w: 0.3, d: 0.25, h: 0.5 }, interact: LAMP },
  { id: 'staircase.sconceE', room: 'staircase', category: 'wallSconce', label: 'Landing sconce (east)',
    x: L.x1 - INT_T / 2, y: L.y + 1.7, z: 7.0, rot: -90, size: { w: 0.3, d: 0.25, h: 0.5 }, interact: LAMP },
  { id: 'staircase.sculpture', room: 'staircase', category: 'sculpture', label: 'Landing sculpture',
    x: 20, y: L.y, z: WN + 0.4, rot: 0, size: { w: 0.5, d: 0.5, h: 1.0 } },
];
