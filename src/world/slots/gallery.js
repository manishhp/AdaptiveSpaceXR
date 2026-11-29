// FURN-A: First-floor gallery bridge (level 1, y = 4, x16..24 z13..16, stage 8).
// The walkway between the music-room doors (x = 16) and the balcony sliders
// (x = 24), both at z13.6..15.4, stays clear; items hug the balustrades.
import { DOUBLE_CEIL, LEVEL_Y } from '../zones.js';

const Y = LEVEL_Y[1];
const SIT = [{ id: 'sit', key: 'E', label: 'Sit' }, { id: 'watchView', key: 'F', label: 'Enjoy the view' }];
const LAMP = [{ id: 'lampToggle', key: 'E', label: 'Toggle lamp' }];

export default [
  { id: 'gallery.pendant', room: 'gallery', category: 'pendant', label: 'Gallery pendants',
    x: 20, y: Y, z: 14.5, rot: 0, size: { w: 2.4, d: 0.5, h: 1.2 }, params: { ceilingY: DOUBLE_CEIL }, key: true,
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  { id: 'gallery.bench', room: 'gallery', category: 'hallBench', label: 'Gallery bench',
    x: 20, y: Y, z: 15.62, rot: 180, size: { w: 1.4, d: 0.45, h: 0.5 }, key: true, interact: SIT },
  { id: 'gallery.rug', room: 'gallery', category: 'rug', label: 'Gallery runner',
    x: 20, y: Y, z: 14.5, rot: 0, size: { w: 5.0, d: 1.4 }, key: true },
  { id: 'gallery.sculpture', room: 'gallery', category: 'sculpture', label: 'Gallery sculpture',
    x: 20, y: Y, z: 13.4, rot: 180, size: { w: 0.5, d: 0.5, h: 1.2 }, key: true },
  { id: 'gallery.plantW', room: 'gallery', category: 'plant', label: 'Gallery plant (west)',
    x: 18.2, y: Y, z: 15.62, rot: 0, size: { w: 0.5, d: 0.5, h: 1.0 } },
  { id: 'gallery.plantE', room: 'gallery', category: 'plant', label: 'Gallery plant (east)',
    x: 21.8, y: Y, z: 15.62, rot: 0, size: { w: 0.5, d: 0.5, h: 1.0 } },
  { id: 'gallery.lampW', room: 'gallery', category: 'floorLamp', label: 'Gallery lamp (west)',
    x: 16.5, y: Y, z: 15.65, rot: 0, size: { w: 0.4, d: 0.4, h: 1.6 }, interact: LAMP },
  { id: 'gallery.lampE', room: 'gallery', category: 'floorLamp', label: 'Gallery lamp (east)',
    x: 23.5, y: Y, z: 15.65, rot: 0, size: { w: 0.4, d: 0.4, h: 1.6 }, interact: LAMP },
];
