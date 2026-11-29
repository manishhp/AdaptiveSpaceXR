// FURN-A: Grand Entrance (foyer x16..24 z16..24, double height) and the
// ground-floor stair hall strip under the gallery (z13..16), stage 1.
// Clear zones kept: front door (x18.8..21.2, z22.8..24), living arch
// (x16..17.2, z18..22), bedroom doors (x22.8..24, z19.1..20.9), the central
// walk from the front door to the stair foot, and the stairs:lock barrier at
// z13.6. Below the side flights (z < 13) the stair body is solid.
import { DOUBLE_CEIL, CEIL, INT_T } from '../zones.js';

const WW = 16 + INT_T / 2; // west wall face (x = 16)
const WE = 24 - INT_T / 2; // east wall face (x = 24)
const LIGHTS = [{ id: 'lights', key: 'E', label: 'Lighting scene' }];
const SIT = [{ id: 'sit', key: 'E', label: 'Sit', anchor: 'seat', pose: 'sit' }];

export default [
  // ------------------------------------------------------------ foyer centre
  { id: 'foyer.chandelier', room: 'foyer', category: 'chandelier', label: 'Grand chandelier',
    x: 20, y: 0, z: 20, rot: 0, size: { w: 1.8, d: 1.8, h: 2.4 }, params: { ceilingY: DOUBLE_CEIL }, key: true, interact: LIGHTS },
  { id: 'foyer.centerTable', room: 'foyer', category: 'centerTable', label: 'Round entrance table',
    x: 20, y: 0, z: 19.8, rot: 0, size: { w: 1.4, d: 1.4, h: 0.78 }, key: true },
  { id: 'foyer.centerVase', room: 'foyer', category: 'vase', label: 'Floral centrepiece',
    x: 20, y: 0.78, z: 19.8, rot: 0, size: { w: 0.6, d: 0.6, h: 0.95 } },
  { id: 'foyer.rug', room: 'foyer', category: 'rug', label: 'Entrance rug',
    x: 20, y: 0, z: 19.8, rot: 0, size: { w: 3.6, d: 3.6 }, params: { round: true } },
  { id: 'foyer.highArt', room: 'foyer', category: 'painting', label: 'Double-height artwork',
    x: WW, y: 4.7, z: 20, rot: 90, size: { w: 3.0, h: 2.0 } },

  // ------------------------------------------------------------ west wall (by the front windows)
  { id: 'foyer.consoleW', room: 'foyer', category: 'consoleTable', label: 'Entrance console',
    x: WW + 0.21, y: 0, z: 22.95, rot: 90, size: { w: 1.4, d: 0.42, h: 0.82 }, key: true },
  { id: 'foyer.mirrorW', room: 'foyer', category: 'hallMirror', label: 'Entrance mirror',
    x: WW, y: 1.0, z: 22.95, rot: 90, size: { w: 0.9, h: 1.4 } },
  { id: 'foyer.sculpture', room: 'foyer', category: 'sculpture', label: 'Entrance sculpture',
    x: 16.75, y: 0, z: 16.75, rot: 90, size: { w: 0.6, d: 0.6, h: 1.6 } },

  // ------------------------------------------------------------ east wall
  { id: 'foyer.consoleE', room: 'foyer', category: 'consoleTable', label: 'Hall console',
    x: WE - 0.21, y: 0, z: 17.6, rot: -90, size: { w: 1.4, d: 0.42, h: 0.82 } },
  { id: 'foyer.paintingE', room: 'foyer', category: 'painting', label: 'Hall painting',
    x: WE, y: 1.25, z: 17.6, rot: -90, size: { w: 1.2, h: 0.9 } },
  { id: 'foyer.sconceE1', room: 'foyer', category: 'wallSconce', label: 'Hall sconce (north)',
    x: WE, y: 1.7, z: 16.65, rot: -90, size: { w: 0.3, d: 0.25, h: 0.5 }, interact: [{ id: 'lampToggle', key: 'E', label: 'Toggle sconce' }] },
  { id: 'foyer.sconceE2', room: 'foyer', category: 'wallSconce', label: 'Hall sconce (south)',
    x: WE, y: 1.7, z: 18.55, rot: -90, size: { w: 0.3, d: 0.25, h: 0.5 }, interact: [{ id: 'lampToggle', key: 'E', label: 'Toggle sconce' }] },
  { id: 'foyer.bench', room: 'foyer', category: 'hallBench', label: 'Entrance bench',
    x: WE - 0.24, y: 0, z: 22.45, rot: -90, size: { w: 1.3, d: 0.45, h: 0.5 }, interact: SIT },

  // ------------------------------------------------------------ flanking the front door
  { id: 'foyer.plantL', room: 'foyer', category: 'largePlant', label: 'Door plant (west)',
    x: 18.3, y: 0, z: 23.0, rot: 0, size: { w: 0.6, d: 0.6, h: 2.0 } },
  { id: 'foyer.plantR', room: 'foyer', category: 'largePlant', label: 'Door plant (east)',
    x: 21.7, y: 0, z: 23.0, rot: 0, size: { w: 0.6, d: 0.6, h: 2.0 } },

  // ------------------------------------------------------------ stair hall (under the gallery)
  { id: 'stairhall.ceilingLight', room: 'stairhall', category: 'ceilingLight', label: 'Stair hall ceiling light',
    x: 20, y: 0, z: 14.6, rot: 0, size: { w: 0.8, d: 0.8, h: 0.4 }, params: { ceilingY: CEIL[0] }, key: true, interact: LIGHTS },
  { id: 'stairhall.rug', room: 'stairhall', category: 'rug', label: 'Stair foot rug',
    x: 20, y: 0, z: 14.75, rot: 0, size: { w: 2.6, d: 1.5 } },
  { id: 'stairhall.consoleW', room: 'stairhall', category: 'consoleTable', label: 'Stair hall console (west)',
    x: WW + 0.21, y: 0, z: 14.6, rot: 90, size: { w: 1.4, d: 0.42, h: 0.82 } },
  { id: 'stairhall.paintingW', room: 'stairhall', category: 'painting', label: 'Stair hall painting (west)',
    x: WW, y: 1.3, z: 14.6, rot: 90, size: { w: 1.1, h: 0.9 } },
  { id: 'stairhall.consoleE', room: 'stairhall', category: 'consoleTable', label: 'Stair hall console (east)',
    x: WE - 0.21, y: 0, z: 14.6, rot: -90, size: { w: 1.4, d: 0.42, h: 0.82 } },
  { id: 'stairhall.paintingE', room: 'stairhall', category: 'painting', label: 'Stair hall painting (east)',
    x: WE, y: 1.3, z: 14.6, rot: -90, size: { w: 1.1, h: 0.9 } },
  { id: 'stairhall.plantW', room: 'stairhall', category: 'plant', label: 'Stair foot plant (west)',
    x: 17.1, y: 0, z: 13.4, rot: 0, size: { w: 0.55, d: 0.55, h: 1.0 } },
  { id: 'stairhall.plantE', room: 'stairhall', category: 'plant', label: 'Stair foot plant (east)',
    x: 22.9, y: 0, z: 13.4, rot: 0, size: { w: 0.55, d: 0.55, h: 1.0 } },
];
