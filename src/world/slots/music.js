// FURN-D: Music room (level 1, y = 4, x0..16 z12..24, stage 9). Grand piano in
// the middle facing the south glass wall, drum riser in the south-east, guitar
// corner by the east wall, keyboard on the west wall, listening sofa on the
// north wall. Clear zones: double doors (x = 16, z13.6..15.4), gym door
// (z = 12, x12.4..13.6) and 0.5 m in front of the glazing (z = 24, x2..14).
import { LEVEL_Y, CEIL, EXT_T, INT_T } from '../zones.js';

const Y = LEVEL_Y[1];
const XW = 0 + EXT_T / 2;
const XE = 16 - INT_T / 2;
const ZN = 12 + INT_T / 2;
const ZS = 24 - EXT_T / 2;
const SIT = [{ id: 'sit', key: 'E', label: 'Sit' }, { id: 'relax', key: 'F', label: 'Relax', pose: 'sitLow' }];

export default [
  { id: 'music.piano', room: 'music', category: 'piano', label: 'Piano',
    x: 6.5, y: Y, z: 18.2, rot: 180, size: { w: 1.6, d: 2.4, h: 1.05 }, key: true,
    interact: [{ id: 'piano', key: 'E', label: 'Play piano' }] },
  { id: 'music.drums', room: 'music', category: 'drumKit', label: 'Drum kit',
    x: 12.4, y: Y, z: 21.4, rot: 200, size: { w: 2.2, d: 1.9, h: 1.5 }, key: true,
    interact: [{ id: 'drums', key: 'E', label: 'Play drums' }] },
  { id: 'music.electricGuitar', room: 'music', category: 'electricGuitar', label: 'Electric guitar',
    x: XE - 0.35, y: Y, z: 19.4, rot: -90, size: { w: 0.5, d: 0.5, h: 1.1 }, key: true,
    interact: [{ id: 'guitar', key: 'E', label: 'Play guitar' }] },
  { id: 'music.acousticGuitar', room: 'music', category: 'acousticGuitar', label: 'Acoustic guitar',
    x: XE - 0.35, y: Y, z: 18.5, rot: -90, size: { w: 0.5, d: 0.5, h: 1.1 },
    interact: [{ id: 'guitar', key: 'E', label: 'Play guitar' }] },
  { id: 'music.amp', room: 'music', category: 'ampStack', label: 'Amplifier',
    x: XE - 0.22, y: Y, z: 20.5, rot: -90, size: { w: 0.8, d: 0.42, h: 1.1 },
    interact: [{ id: 'speakers', key: 'E', label: 'Amp on / off' }] },
  { id: 'music.keyboard', room: 'music', category: 'keyboard', label: 'Keyboard',
    x: XW + 0.3, y: Y, z: 14.0, rot: 90, size: { w: 1.3, d: 0.6, h: 1.15 }, key: true,
    interact: [{ id: 'keyboard', key: 'E', label: 'Play keyboard' }] },
  { id: 'music.mic', room: 'music', category: 'microphone', label: 'Microphone',
    x: 9.6, y: Y, z: 21.2, rot: 180, size: { w: 0.5, d: 0.5, h: 1.7 },
    interact: [{ id: 'microphone', key: 'E', label: 'Sing' }] },
  { id: 'music.speakerW', room: 'music', category: 'speakers', label: 'Studio monitors (west)',
    x: 2.4, y: Y, z: ZS - 0.65, rot: 180, size: { w: 3.4, d: 0.5, h: 1.3 },
    interact: [{ id: 'speakers', key: 'E', label: 'Speakers' }, { id: 'playMusic', key: 'F', label: 'Play music' }] },
  { id: 'music.panels', room: 'music', category: 'acousticPanels', label: 'Acoustic panels',
    x: 7.4, y: Y + 0.9, z: ZN, rot: 0, size: { w: 4.4, d: 0.12, h: 1.8 } },
  { id: 'music.sofa', room: 'music', category: 'musicSofa', label: 'Listening sofa',
    x: 7.4, y: Y, z: ZN + 0.5, rot: 0, size: { w: 2.4, d: 0.95, h: 0.85 }, interact: SIT },
  { id: 'music.chair', room: 'music', category: 'musicChair', label: 'Lounge chair',
    x: 3.4, y: Y, z: 15.6, rot: 120, size: { w: 0.85, d: 0.85, h: 1.05 }, interact: SIT },
  { id: 'music.storage', room: 'music', category: 'musicStorage', label: 'Record storage',
    x: XW + 0.23, y: Y, z: 21.2, rot: 90, size: { w: 2.6, d: 0.45, h: 1.9 },
    interact: [{ id: 'playMusic', key: 'E', label: 'Put on a record' }] },
  { id: 'music.rug', room: 'music', category: 'rug', label: 'Music room rug',
    x: 7.4, y: Y, z: 17.8, rot: 0, size: { w: 5.0, d: 3.6 } },
  { id: 'music.chandelier', room: 'music', category: 'chandelier', label: 'Music room chandelier',
    x: 7.4, y: Y, z: 18, rot: 0, size: { w: 1.6, d: 1.6, h: 1.8 }, params: { ceilingY: CEIL[1] }, key: true,
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  { id: 'music.plant', room: 'music', category: 'largePlant', label: 'Music room plant',
    x: 15.3, y: Y, z: 23.3, rot: 0, size: { w: 0.6, d: 0.6, h: 1.8 } },
];
