// FURN-D: Home gym (level 1, y = 4, x0..16 z0..12, stage 10). Cardio row facing
// the north glass wall (river view), free weights on the east wall, mirror wall
// and yoga space on the south wall. Clear zone: the door from the music room
// (z = 12, x12.4..13.6) and 0.5 m in front of the glazing (z = 0, x2..14).
import { LEVEL_Y, CEIL, EXT_T, INT_T } from '../zones.js';

const Y = LEVEL_Y[1];
const XW = 0 + EXT_T / 2;
const XE = 16 - INT_T / 2;
const ZS = 12 - INT_T / 2;

export default [
  { id: 'gym.treadmill', room: 'gym', category: 'treadmill', label: 'Treadmill',
    x: 3.4, y: Y, z: 1.8, rot: 180, size: { w: 0.95, d: 2.1, h: 1.5 }, key: true,
    interact: [{ id: 'treadmill', key: 'E', label: 'Run' }] },
  { id: 'gym.bike', room: 'gym', category: 'exerciseBike', label: 'Exercise bike',
    x: 5.6, y: Y, z: 1.5, rot: 180, size: { w: 0.65, d: 1.4, h: 1.45 }, key: true,
    interact: [{ id: 'bike', key: 'E', label: 'Ride' }] },
  { id: 'gym.bench', room: 'gym', category: 'weightBench', label: 'Weight bench & rack',
    x: 10.6, y: Y, z: 5.6, rot: 90, size: { w: 1.9, d: 2.1, h: 1.6 }, key: true,
    interact: [{ id: 'benchPress', key: 'E', label: 'Bench press' }, { id: 'sit', key: 'F', label: 'Sit', anchor: 'seat' }] },
  { id: 'gym.dumbbells', room: 'gym', category: 'dumbbellRack', label: 'Dumbbell rack',
    x: XE - 0.38, y: Y, z: 5.4, rot: -90, size: { w: 2.0, d: 0.75, h: 0.95 }, key: true,
    interact: [{ id: 'dumbbells', key: 'E', label: 'Lift weights' }] },
  { id: 'gym.mirror', room: 'gym', category: 'gymMirror', label: 'Mirror wall',
    x: 5.0, y: Y, z: ZS, rot: 180, size: { w: 4.8, d: 0.3, h: 2.6 },
    interact: [{ id: 'mirror', key: 'E', label: 'Check form' }] },
  { id: 'gym.yogaMat', room: 'gym', category: 'yogaMat', label: 'Yoga mat',
    x: 4.0, y: Y, z: 9.2, rot: 180, size: { w: 1.2, d: 2.0, h: 0.4 }, key: true,
    interact: [{ id: 'yoga', key: 'E', label: 'Yoga' }, { id: 'stretch', key: 'F', label: 'Stretch' }] },
  { id: 'gym.yogaMat2', room: 'gym', category: 'yogaMat', label: 'Stretching mat',
    x: 6.4, y: Y, z: 9.2, rot: 180, size: { w: 1.2, d: 2.0, h: 0.4 },
    interact: [{ id: 'stretch', key: 'E', label: 'Stretch' }] },
  { id: 'gym.water', room: 'gym', category: 'waterStation', label: 'Water station',
    x: XE - 0.3, y: Y, z: 9.4, rot: -90, size: { w: 0.5, d: 0.5, h: 1.3 },
    interact: [{ id: 'drinkWater', key: 'E', label: 'Drink water' }] },
  { id: 'gym.storage', room: 'gym', category: 'gymStorage', label: 'Lockers',
    x: XE - 0.38, y: Y, z: 2.2, rot: -90, size: { w: 2.6, d: 0.75, h: 2.1 },
    interact: [{ id: 'changeClothes', key: 'E', label: 'Change into gym kit' }, { id: 'sit', key: 'F', label: 'Sit', anchor: 'seat' }] },
  { id: 'gym.ceilingLight', room: 'gym', category: 'ceilingLight', label: 'Gym light',
    x: 8, y: Y, z: 6, rot: 0, size: { w: 1.0, d: 1.0, h: 0.4 }, params: { ceilingY: CEIL[1] },
    interact: [{ id: 'lights', key: 'E', label: 'Lighting scene' }] },
  { id: 'gym.plant', room: 'gym', category: 'largePlant', label: 'Gym plant',
    x: XW + 0.45, y: Y, z: 11.3, rot: 0, size: { w: 0.6, d: 0.6, h: 1.8 } },
  { id: 'gym.speaker', room: 'gym', category: 'speakers', label: 'Gym speakers',
    x: 1.2, y: Y, z: 2.6, rot: 90, size: { w: 1.6, d: 0.4, h: 1.2 },
    interact: [{ id: 'playMusic', key: 'E', label: 'Workout playlist' }] },
];
