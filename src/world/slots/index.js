// Aggregates every slot file in this folder into one list. See docs/ARCHITECTURE.md §8.
import { rooms, STAGES } from '../zones.js';

const modules = import.meta.glob(['./*.js', '!./index.js'], { eager: true, import: 'default' });

function stageOf(area) {
  for (let i = 1; i < STAGES.length; i++) if (STAGES[i].areas.includes(area)) return i;
  return rooms.find((r) => r.id === area)?.stage ?? 1;
}

export const slots = [];
const seen = new Set();
for (const [file, list] of Object.entries(modules)) {
  for (const s of list || []) {
    if (seen.has(s.id)) { console.warn(`[slots] duplicate slot id "${s.id}" (${file})`); continue; }
    seen.add(s.id);
    slots.push({ rot: 0, y: 0, stage: stageOf(s.room), interact: [], ...s });
  }
}
export const slotById = new Map(slots.map((s) => [s.id, s]));
