// FURN-C: Study / library (x24..32 z0..12, stage 6). Desk facing the river
// window (z = 0, x25.5..30.5), bookcases on the side walls, a reading corner in
// the south-west and a credenza on the south wall. Doors: hall (x = 24,
// z1.95..3.05) and bedroom (z = 12, x27.45..28.55) keep their clear zones.
import { CEIL, INT_T } from '../zones.js';

const XW = 24 + INT_T / 2;
const XE = 32 - INT_T / 2;
const ZS = 12 - INT_T / 2;
const BOOKS = [{ id: 'organizeBooks', key: 'E', label: 'Organise books' }, { id: 'readBook', key: 'F', label: 'Read a book' }];

export default [
  { id: 'study.desk', room: 'study', category: 'desk', label: 'Desk',
    x: 28, y: 0, z: 1.45, rot: 0, size: { w: 1.8, d: 0.85, h: 1.3 }, key: true,
    interact: [{ id: 'useComputer', key: 'E', label: 'Use the computer' }, { id: 'study', key: 'F', label: 'Study' },
      { id: 'lampToggle', key: 'G', label: 'Desk lamp' }] },
  { id: 'study.chair', room: 'study', category: 'deskChair', label: 'Desk chair',
    x: 28, y: 0, z: 2.4, rot: 180, size: { w: 0.66, d: 0.66, h: 1.15 }, key: true,
    interact: [{ id: 'sit', key: 'E', label: 'Sit' }] },
  { id: 'study.bookcaseE', room: 'study', category: 'bookcase', label: 'Bookcase (east)',
    x: XE - 0.21, y: 0, z: 4.6, rot: -90, size: { w: 2.2, d: 0.42, h: 2.7 }, key: true, interact: BOOKS },
  { id: 'study.bookcaseE2', room: 'study', category: 'bookcase', label: 'Bookcase (east, south)',
    x: XE - 0.21, y: 0, z: 7.0, rot: -90, size: { w: 2.2, d: 0.42, h: 2.7 }, interact: BOOKS },
  { id: 'study.bookcaseW', room: 'study', category: 'bookcase', label: 'Bookcase (west)',
    x: XW + 0.21, y: 0, z: 6.4, rot: 90, size: { w: 2.2, d: 0.42, h: 2.7 }, interact: BOOKS },
  { id: 'study.readingChair', room: 'study', category: 'readingChair', label: 'Reading chair',
    x: 25.6, y: 0, z: 9.9, rot: 45, size: { w: 0.9, d: 0.9, h: 1.0 }, key: true,
    interact: [{ id: 'readBook', key: 'E', label: 'Read a book' }, { id: 'sit', key: 'F', label: 'Sit' }] },
  { id: 'study.readingTable', room: 'study', category: 'readingTable', label: 'Reading side table',
    x: 24.6, y: 0, z: 11.2, rot: 0, size: { w: 0.5, d: 0.5, h: 0.58 } },
  { id: 'study.floorLamp', room: 'study', category: 'floorLamp', label: 'Reading lamp',
    x: XW + 0.3, y: 0, z: 8.7, rot: 90, size: { w: 0.4, d: 0.4, h: 1.6 }, interact: [{ id: 'lampToggle', key: 'E', label: 'Toggle lamp' }] },
  { id: 'study.globe', room: 'study', category: 'libraryGlobe', label: 'Library globe',
    x: 31.1, y: 0, z: 10.9, rot: -45, size: { w: 0.66, d: 0.66, h: 1.1 } },
  { id: 'study.credenza', room: 'study', category: 'studyCredenza', label: 'Credenza',
    x: 30.0, y: 0, z: ZS - 0.25, rot: 180, size: { w: 1.6, d: 0.5, h: 0.9 } },
  { id: 'study.painting', room: 'study', category: 'painting', label: 'Study painting',
    x: 30.0, y: 1.4, z: ZS, rot: 180, size: { w: 1.2, h: 0.9 } },
  { id: 'study.rug', room: 'study', category: 'rug', label: 'Study rug',
    x: 28, y: 0, z: 6.2, rot: 0, size: { w: 3.0, d: 2.4 } },
  { id: 'study.ceilingLight', room: 'study', category: 'chandelier', label: 'Study chandelier',
    x: 28, y: 0, z: 6.2, rot: 0, size: { w: 0.9, d: 0.9, h: 0.8 }, params: { ceilingY: CEIL[0] }, key: true,
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  { id: 'study.plant', room: 'study', category: 'largePlant', label: 'Study plant',
    x: 31.3, y: 0, z: 0.75, rot: 0, size: { w: 0.6, d: 0.6, h: 1.8 } },
];
