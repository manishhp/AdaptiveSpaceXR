// FURN-B: Master Bathroom (x32..40 z0..12, stage 5). Tub under the frosted
// north window (sill 1.5), shower in the north-west corner, vanity, mirror and
// WC on the west wall, linen cabinet and towel rail on the east wall. The door
// (z = 12, x35.45..36.55) keeps its 1.2 m clear zone.
import { CEIL, EXT_T, INT_T } from '../zones.js';

const ZN = 0 + EXT_T / 2;
const XW = 32 + INT_T / 2;
const XE = 40 - EXT_T / 2;

export default [
  { id: 'bath.bathtub', room: 'bath', category: 'bathtub', label: 'Bathtub',
    x: 36.2, y: 0, z: ZN + 0.42, rot: 0, size: { w: 1.8, d: 0.84, h: 0.6 }, key: true,
    interact: [{ id: 'bath', key: 'E', label: 'Take a bath' }] },
  { id: 'bath.shower', room: 'bath', category: 'shower', label: 'Shower',
    x: XW + 0.6, y: 0, z: ZN + 0.8, rot: 90, size: { w: 1.6, d: 1.2, h: 2.4 }, params: { wallL: false, wallR: true, ceilingY: CEIL[0] }, key: true,
    interact: [{ id: 'shower', key: 'E', label: 'Shower' }] },
  { id: 'bath.vanity', room: 'bath', category: 'vanity', label: 'Vanity',
    x: XW + 0.275, y: 0, z: 5.5, rot: 90, size: { w: 1.8, d: 0.55, h: 0.9 }, key: true,
    interact: [{ id: 'sink', key: 'E', label: 'Wash up' }, { id: 'mirror', key: 'F', label: 'Mirror' }] },
  { id: 'bath.mirror', room: 'bath', category: 'bathMirror', label: 'Vanity mirror',
    x: XW + 0.03, y: 0, z: 5.5, rot: 90, size: { w: 1.6, d: 0.06, h: 0.9 }, params: { bottom: 1.15 },
    interact: [{ id: 'mirror', key: 'E', label: 'Look in the mirror' }] },
  { id: 'bath.toilet', room: 'bath', category: 'toilet', label: 'WC',
    x: XW + 0.35, y: 0, z: 8.5, rot: 90, size: { w: 0.42, d: 0.7, h: 0.8 }, key: true },
  { id: 'bath.towelRail', room: 'bath', category: 'towelRail', label: 'Towel rail',
    x: XE - 0.06, y: 0, z: 9.6, rot: -90, size: { w: 0.6, d: 0.12, h: 1.2 } },
  { id: 'bath.linen', room: 'bath', category: 'linenCabinet', label: 'Linen cabinet',
    x: XE - 0.225, y: 0, z: 2.4, rot: -90, size: { w: 0.8, d: 0.45, h: 2.0 },
    interact: [{ id: 'openCabinet', key: 'E', label: 'Open cabinet' }] },
  { id: 'bath.ceilingLight', room: 'bath', category: 'ceilingLight', label: 'Bathroom light',
    x: 36, y: 0, z: 6, rot: 0, size: { w: 0.8, d: 0.8, h: 0.3 }, params: { ceilingY: CEIL[0] }, key: true,
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  { id: 'bath.sconceN', room: 'bath', category: 'wallSconce', label: 'Vanity sconce (north)',
    x: XW, y: 1.7, z: 4.4, rot: 90, size: { w: 0.25, d: 0.2, h: 0.4 }, interact: [{ id: 'lampToggle', key: 'E', label: 'Toggle sconce' }] },
  { id: 'bath.sconceS', room: 'bath', category: 'wallSconce', label: 'Vanity sconce (south)',
    x: XW, y: 1.7, z: 6.6, rot: 90, size: { w: 0.25, d: 0.2, h: 0.4 }, interact: [{ id: 'lampToggle', key: 'E', label: 'Toggle sconce' }] },
  { id: 'bath.rug', room: 'bath', category: 'rug', label: 'Bath mat',
    x: 35.6, y: 0, z: 6, rot: 0, size: { w: 1.8, d: 1.1 } },
  { id: 'bath.plant', room: 'bath', category: 'plant', label: 'Bathroom plant',
    x: 39.4, y: 0, z: 11.4, rot: 0, size: { w: 0.5, d: 0.5, h: 1.0 } },
];
