// Tiny synchronous event bus shared by every system. See docs/ARCHITECTURE.md
// ("Events") for the list of event names and payloads.
const handlers = new Map();

export const bus = {
  on(name, fn) {
    if (!handlers.has(name)) handlers.set(name, new Set());
    handlers.get(name).add(fn);
    return () => bus.off(name, fn);
  },
  once(name, fn) {
    const off = bus.on(name, (p) => { off(); fn(p); });
    return off;
  },
  off(name, fn) {
    handlers.get(name)?.delete(fn);
  },
  emit(name, payload) {
    const set = handlers.get(name);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[bus] handler for "${name}" failed`, err);
      }
    }
  },
};
