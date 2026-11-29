// Outdoor site plan: every paved / reserved footprint of the estate in one
// place (derived from zones.js and ARCHITECTURE §14) so terrain flattening,
// paving and vegetation scatter all agree. Rects are [x0, x1, z0, z1].
import { HOUSE, outdoor } from '../zones.js';

export const O = outdoor;
export const RIVER = outdoor.river;
export const TC = outdoor.turningCircle;
export const DRIVE = outdoor.driveway;
export const LOT = outdoor.parkingLot;
export const DOCK = outdoor.dock;

// Vehicle paving connector from the turning circle to the car court.
export const CONNECTOR = { x0: 26, x1: LOT.x0, z0: 37.5, z1: 44 };

// Areas where the terrain must be exactly flat (y = 0).
export const FLAT = [
  [HOUSE.x0 - 8, HOUSE.x1 + 8, -10, HOUSE.z1 + 10], // house, terraces, forecourt
  [6, 34, 26, 104], // front court + driveway
  [24, LOT.x1 + 6, 26, LOT.z1 + 6], // connector + car court
  [-24, 2, 22, 75], // pergola, parterre, paths
  [-41, -21, 19, 41], // koi pond
  [-52, -35, 34, 50], // herb garden
  [-31, -16, 42, 56], // swing tree
  [-41, -31, 59, 69], // bench B
  [8, 40, -24, -6], // rear lawn to dock + fire pit
  [-9, 6, -8, 2], // west riverside gate path
];

// Paved / built footprints: vegetation never spawns here (rects, with margin).
export const PAVED = [
  [HOUSE.x0 - 0.5, HOUSE.x1 + 0.5, HOUSE.z0 - 0.5, HOUSE.z1 + 0.5],
  [0, 14, 24, 30.5], // living terrace
  [14, 26, 24, 32.5], // porch apron
  [DRIVE.x0 - 1.2, DRIVE.x1 + 1.2, DRIVE.z0 - 4, 101], // driveway + verges/lamps
  [CONNECTOR.x0, CONNECTOR.x1, CONNECTOR.z0 - 0.6, CONNECTOR.z1 + 0.6],
  [LOT.x0 - 0.6, LOT.x1 + 0.6, LOT.z0 - 0.6, LOT.z1 + 0.6],
  [-16, -8, 28, 34], // pergola paving
  [-8, 0, 29.6, 32.4], // terrace -> pergola path
  [-26, -16, 29.6, 32.4], // pergola -> pond path
  [-7.2, -4.8, 0, 28.5], // garden spine to riverside gate
  [-21.8, -2.2, 40.2, 71.8], // parterre (beds + gravel ring)
  [-40, -21.6, 40.6, 43.4], // path to herbs
  [-48.5, -39.5, 38.5, 45.5], // herb garden
  [-38.5, -25.5, 23.5, 36.5], // koi pond
  [3.6, 36.4, -8.4, 0], // rear river terrace
  [14.6, 17.4, -24.2, -8], // path to the dock
  [DOCK.x0 - 0.3, DOCK.x1 + 0.3, DOCK.z0 - 1, DOCK.z1 + 0.2],
  [28.6, 35.4, -18.4, -11.6], // fire pit gravel circle
  [-7, 4, -5.4, -2.6], // gate path -> terrace
  [8, 10.6, 40.6, 43.4], // garden gate path
  [-26, -20, 45, 51], // swing (FURN-C) + big tree trunk
  [-12, -8, 56.5, 59.5], // bench A
  [-38, -34, 62.5, 65.5], // bench B
  [-72, 112, 99, 112], // boundary wall + road
];

export const CIRCLES = [
  [TC.x, TC.z, TC.r + 0.8], // turning circle + kerb
  [-32, 30, 6.6], // pond
];

export function isPaved(x, z, margin = 0) {
  for (const r of PAVED) if (x > r[0] - margin && x < r[1] + margin && z > r[2] - margin && z < r[3] + margin) return true;
  for (const c of CIRCLES) if (Math.hypot(x - c[0], z - c[1]) < c[2] + margin) return true;
  return false;
}

// Keeps the main views of the facade open (spawn (20, 62) and the driveway).
export function inFacadeView(x, z) {
  if (z <= 24 || z > 105 || x < -4 || x > 44) return false;
  // sight lines from the spawn (20, 62) to the facade corners (0..40, 24), plus margin
  const half = z < 62 ? (20 * (62 - z)) / 38 + 3 : 4.5;
  return Math.abs(x - 20) < half;
}

export const insideProperty = (x, z) => x > O.bounds.x0 && x < O.bounds.x1 && z > RIVER.bankTop && z < O.bounds.z1;
