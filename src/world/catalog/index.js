// Aggregates every catalog file in this folder: { [category]: CategoryDef }.
// See docs/ARCHITECTURE.md §8. Files are picked up automatically.
const modules = import.meta.glob(['./*.js', '!./index.js'], { eager: true, import: 'default' });

export const catalog = {};
for (const [file, defs] of Object.entries(modules)) {
  for (const [key, def] of Object.entries(defs || {})) {
    if (catalog[key]) console.warn(`[catalog] category "${key}" defined twice (${file})`);
    catalog[key] = def;
  }
}
