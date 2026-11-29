// SHELL renovation slots: room finishes and doors. Contract: docs/ARCHITECTURE.md §8.
//
// * Finish slots (kind: 'finish', no position): floor, wall and ceiling for every
//   room (the open-air balcony has no ceiling), plus windowFrame for every room
//   that has window / glass-wall / slider frames (the `frame:<room>` buckets of
//   shell/walls.js, detected the same way walls.js does). The furniture manager
//   applies them with house.setFinish(room, part, optionIndex | null, variantId),
//   part = slot.part = category.
// * Door slots (category 'door'): one per hinged door, double door and glass
//   slider in zones.openings. Origin on the floor at the centre of the opening in
//   the middle of the wall; rot makes the front (+Z) face the slot's room.
//   size = { w: opening width, d: wall thickness, h: opening height }.
//   SHELL keeps the `door:<openingId>` colliders and door interactables.
import { rooms, openings } from '../zones.js';
import { wallRuns, openingsOnRun, spaceAt, isInterior } from '../layout.js';

// Door opening -> slot room and name.
const DOORS = {
  front: { room: 'foyer', name: 'frontDoor', label: 'Front door' },
  pantry: { room: 'backlobby', name: 'kitchenDoor', label: 'Kitchen door' },
  rear: { room: 'backlobby', name: 'rearDoor', label: 'Rear garden door' },
  bedroom: { room: 'bedroom', name: 'door', label: 'Bedroom double doors' },
  bath: { room: 'bath', name: 'door', label: 'Bathroom door' },
  study: { room: 'study', name: 'hallDoor', label: 'Study door (hall)' },
  study2: { room: 'study', name: 'bedroomDoor', label: 'Study door (bedroom)' },
  music: { room: 'music', name: 'door', label: 'Music room double doors' },
  gym: { room: 'gym', name: 'door', label: 'Gym door' },
  balcony: { room: 'balcony', name: 'door', label: 'Balcony sliding doors' },
  'living-terrace': { room: 'living', name: 'terraceDoor', label: 'Garden terrace slider' },
  'kitchen-terrace': { room: 'kitchen', name: 'terraceDoors', label: 'River terrace sliders' },
};

const point = (run, n, s, y, d) => {
  const c = run.c + n * (run.t / 2 + d);
  return run.plane === 'z' ? [s, y, c] : [c, y, s];
};

// Wall run + hole of an opening (first run that carries it, as walls.js builds it).
function locate(op) {
  for (const run of wallRuns) {
    const h = openingsOnRun(run).find((o) => o.op.id === op.id);
    if (h) return { run, h };
  }
  return null;
}

// Rooms whose interior side holds a window / glass wall / slider frame.
function framedRooms() {
  const out = new Set();
  for (const run of wallRuns) {
    for (const h of openingsOnRun(run)) {
      if (!['window', 'glasswall', 'slide'].includes(h.op.kind)) continue;
      const mid = (h.s0 + h.s1) / 2;
      const ns = [1, -1];
      const ext = ns.find((n) => !isInterior(spaceAt(...point(run, n, mid, (h.y0 + h.y1) / 2, 0.06))));
      const int = ns.find((n) => n !== ext) ?? 1;
      const room = spaceAt(...point(run, int, mid, Math.min(h.y1 - 0.2, h.y0 + 1.2), 0.06));
      if (room) out.add(room);
    }
  }
  return out;
}

const finishSlots = [];
const framed = framedRooms();
for (const r of rooms) {
  const parts = [
    ['floor', 'floor', 'Floor', true],
    ['wall', 'walls', 'Walls', false],
  ];
  if (r.ceil != null) parts.push(['ceiling', 'ceiling', 'Ceiling', false]);
  if (framed.has(r.id)) parts.push(['windowFrame', 'windowFrames', 'Window frames', false]);
  for (const [category, name, label, key] of parts) {
    finishSlots.push({
      id: `${r.id}.${name}`, room: r.id, kind: 'finish', category, part: category,
      label: `${r.name} — ${label.toLowerCase()}`, ...(key ? { key: true } : {}),
    });
  }
}

const doorSlots = [];
for (const op of openings) {
  const d = DOORS[op.id];
  if (!d || !['door', 'double', 'slide'].includes(op.kind)) continue;
  const loc = locate(op);
  const room = rooms.find((r) => r.id === d.room);
  if (!loc || !room) continue;
  const { run } = loc;
  let x, z, rot;
  if (run.plane === 'z') {
    x = op.at; z = run.c;
    rot = (room.z0 + room.z1) / 2 > run.c ? 0 : 180;
  } else {
    x = run.c; z = op.at;
    rot = (room.x0 + room.x1) / 2 > run.c ? 90 : -90;
  }
  doorSlots.push({
    id: `${d.room}.${d.name}`, room: d.room, category: 'door', label: d.label,
    x, y: op.y0, z, rot,
    size: { w: op.w, d: run.t, h: +(op.y1 - op.y0).toFixed(3) },
    params: { opening: op.id, kind: op.kind, front: op.id === 'front', ext: !!run.ext },
  });
}

export default [...finishSlots, ...doorSlots];
