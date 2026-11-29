// Renovation & lifestyle tasks with rewards (UIPROG). See docs/ARCHITECTURE.md §8.
// Renovation tasks are derived from slots/stages and re-checked after every
// renovation; lifestyle tasks complete from activity / vehicle / photo events.
// Rewards are ids pushed into state.progress.rewards: 'outfit:*' (wardrobe
// colours), 'car-*' (vehicles unlock: { reward }), 'decor:*' (collectibles).

export const REWARDS = {
  'outfit:casual-coral': { kind: 'outfit', label: 'Coral casual set', desc: 'A sunny coral colour for casual outfits' },
  'outfit:formal-gold': { kind: 'outfit', label: 'Champagne gold formal', desc: 'A gold-thread suit colour for formal wear' },
  'outfit:sleep-silk': { kind: 'outfit', label: 'Midnight silk sleepwear', desc: 'Deep blue silk for sleepwear' },
  'outfit:gym-neon': { kind: 'outfit', label: 'Neon training kit', desc: 'A lime performance colour for gym wear' },
  'car-roadster': { kind: 'car', label: 'Vintage roadster', desc: 'A two-seat convertible appears in the car court' },
  'car-suv': { kind: 'car', label: 'Estate SUV', desc: 'A luxury SUV joins the collection' },
  'decor:estate-crest': { kind: 'decor', label: 'Estate crest', desc: 'The restored family crest of the mansion' },
  'decor:film-reel': { kind: 'decor', label: 'Premiere film reel', desc: 'A collectible for the home theatre' },
  'decor:copper-pans': { kind: 'decor', label: 'Copper cookware', desc: 'A chef-grade copper set' },
  'decor:antique-globe': { kind: 'decor', label: 'Antique globe', desc: 'A hand-painted 19th century globe' },
  'decor:brass-runner': { kind: 'decor', label: 'Brass stair rods', desc: 'Polished rods for the grand staircase' },
  'decor:gold-record': { kind: 'decor', label: 'Gold record', desc: 'Framed gold record for the music room' },
  'decor:rose-arbour': { kind: 'decor', label: 'Rose arbour', desc: 'Heritage roses for the garden' },
  'decor:captains-bell': { kind: 'decor', label: "Captain's bell", desc: 'A polished bell for the boat dock' },
  'decor:golden-key': { kind: 'decor', label: 'Golden key', desc: 'The key to your finished dream house' },
  'decor:chef-hat': { kind: 'decor', label: "Chef's toque", desc: 'For your first home-cooked meal' },
  'decor:sunset-print': { kind: 'decor', label: 'Sunset print', desc: 'A photograph of your first balcony sunset' },
  'decor:trophy-fish': { kind: 'decor', label: 'Trophy fish', desc: 'Your first catch, mounted' },
};

const WORKOUT = ['treadmill', 'bike', 'dumbbells', 'benchPress', 'yoga', 'stretch'];
const SUNSET_HOURS = [17.2, 20.6];

export function createTasks(ctx, slots) {
  const { state, bus } = ctx;
  const P = () => state.progress;
  const renovated = (s) => P().selections[s.id] != null;

  const inRoom = (room) => slots.filter((s) => s.room === room);
  function roomDone(room) {
    const list = inRoom(room);
    const keys = list.filter((s) => s.key);
    const need = keys.length ? keys : list;
    return need.length > 0 && need.every(renovated);
  }
  const matching = (re, room) => slots.filter((s) => (!room || s.room === room) && re.test(`${s.category} ${s.id}`));
  const anyDone = (re, room) => matching(re, room).some(renovated);
  const has = (re, room) => matching(re, room).length > 0;

  // kind 'reno': check() polled after renovations. kind 'life': on(event, payload) -> bool.
  const defs = [
    { id: 'restore-entrance', kind: 'reno', title: 'Restore the grand entrance', desc: 'Renovate the key pieces of the foyer', check: () => roomDone('foyer'), avail: () => inRoom('foyer').length, reward: 'decor:estate-crest' },
    { id: 'restore-living', kind: 'reno', title: 'Restore the living hall', desc: 'Bring the Grand Living Hall back to life', check: () => roomDone('living'), avail: () => inRoom('living').length, reward: 'outfit:casual-coral' },
    { id: 'replace-tv', kind: 'reno', title: 'Replace the old TV', desc: 'Install a new media wall in the living hall', check: () => anyDone(/tv|television|media/i, 'living') || anyDone(/tv|television|media/i), avail: () => has(/tv|television|media/i), reward: 'decor:film-reel' },
    { id: 'install-sofa', kind: 'reno', title: 'Install a new sofa', desc: 'Choose a sofa for the living hall', check: () => anyDone(/sofa/i, 'living') || anyDone(/sofa/i), avail: () => has(/sofa/i) },
    { id: 'repair-kitchen', kind: 'reno', title: 'Repair the kitchen', desc: 'Restore the kitchen & dining key pieces', check: () => roomDone('kitchen'), avail: () => inRoom('kitchen').length, reward: 'decor:copper-pans' },
    { id: 'restore-bedroom', kind: 'reno', title: 'Restore the master bedroom', desc: 'Renovate the king suite', check: () => roomDone('bedroom'), avail: () => inRoom('bedroom').length, reward: 'outfit:formal-gold' },
    { id: 'restore-bath', kind: 'reno', title: 'Refresh the master bathroom', desc: 'Restore the stone spa bathroom', check: () => roomDone('bath'), avail: () => inRoom('bath').length, reward: 'outfit:sleep-silk' },
    { id: 'restore-study', kind: 'reno', title: 'Restore the study', desc: 'Rebuild the library office', check: () => roomDone('study'), avail: () => inRoom('study').length, reward: 'decor:antique-globe' },
    { id: 'fix-staircase', kind: 'reno', title: 'Fix the staircase', desc: 'Repair the grand bifurcated staircase', check: () => roomDone('staircase'), avail: () => inRoom('staircase').length, reward: 'decor:brass-runner' },
    { id: 'unlock-music', kind: 'reno', title: 'Unlock the music room', desc: 'Restore the first-floor gallery', check: () => (P().stage || 1) >= 9 },
    { id: 'install-piano', kind: 'reno', title: 'Install a piano', desc: 'Choose a piano for the music room', check: () => anyDone(/piano/i), avail: () => has(/piano/i), reward: 'decor:gold-record' },
    { id: 'restore-gym', kind: 'reno', title: 'Restore the gym', desc: 'Equip the training studio', check: () => roomDone('gym'), avail: () => inRoom('gym').length, reward: 'outfit:gym-neon' },
    { id: 'complete-balcony', kind: 'reno', title: 'Complete the balcony', desc: 'Furnish the sky balcony', check: () => roomDone('balcony'), avail: () => inRoom('balcony').length, reward: 'car-roadster' },
    { id: 'build-garden', kind: 'reno', title: 'Build the garden', desc: 'Restore the garden furniture and beds', check: () => roomDone('garden'), avail: () => inRoom('garden').length, reward: 'decor:rose-arbour' },
    { id: 'restore-carcourt', kind: 'reno', title: 'Open the car court', desc: 'Restore the carport and parking', check: () => roomDone('parking') || (P().stage || 1) >= 14, reward: 'car-suv' },
    { id: 'restore-dock', kind: 'reno', title: 'Restore the boat dock', desc: 'Rebuild the riverside and the dock', check: () => roomDone('riverside'), avail: () => inRoom('riverside').length, reward: 'decor:captains-bell' },
    { id: 'dream-house', kind: 'reno', title: 'Complete the dream house', desc: 'Renovate every piece of the estate', check: () => slots.length > 0 && slots.every(renovated), avail: () => slots.length, reward: 'decor:golden-key' },

    { id: 'cook-meal', kind: 'life', title: 'Cook your first meal', desc: 'Use the stove in the kitchen', icon: 'utensils', on: (e, p) => e === 'activity' && p.id === 'cook', reward: 'decor:chef-hat' },
    { id: 'morning-coffee', kind: 'life', title: 'Brew a morning coffee', desc: 'Use the coffee machine', icon: 'utensils', on: (e, p) => e === 'activity' && (p.id === 'makeCoffee' || p.id === 'drinkCoffee') },
    { id: 'movie-night', kind: 'life', title: 'Host a movie night', desc: 'Watch TV in the living hall', icon: 'tv', on: (e, p) => e === 'activity' && p.id === 'watchTv' },
    { id: 'sunset', kind: 'life', title: 'Watch a sunset from the balcony', desc: 'Be on the sky balcony at sunset', icon: 'sunset', on: (e) => e === 'sunset', reward: 'decor:sunset-print' },
    { id: 'catch-fish', kind: 'life', title: 'Catch a fish', desc: 'Fish from the dock', icon: 'fish', on: (e, p) => e === 'activity' && p.id === 'fish', reward: 'decor:trophy-fish' },
    { id: 'play-piano', kind: 'life', title: 'Play the piano', desc: 'Sit at the piano in the music room', icon: 'music', on: (e, p) => e === 'activity' && p.id === 'piano' },
    { id: 'workout', kind: 'life', title: 'Finish a workout', desc: 'Train in the home gym', icon: 'dumbbell', on: (e, p) => e === 'activity' && WORKOUT.includes(p.id) },
    { id: 'good-night', kind: 'life', title: 'Sleep in the master bed', desc: 'Rest until morning', icon: 'bed', on: (e, p) => e === 'activity' && p.id === 'sleep' },
    { id: 'take-drive', kind: 'life', title: 'Take a drive', desc: 'Get behind the wheel of a car', icon: 'car', on: (e, p) => e === 'vehicle' && p.kind === 'car' },
    { id: 'take-boat', kind: 'life', title: 'Take the boat out', desc: 'Cruise the river', icon: 'boat', on: (e, p) => e === 'vehicle' && p.kind === 'boat' },
    { id: 'photo', kind: 'life', title: 'Take a photo', desc: 'Capture the estate in photo mode', icon: 'camera', on: (e) => e === 'photo' },
  ];

  const isDone = (id) => P().tasksDone.includes(id);

  function grant(rewardId, silent) {
    if (!rewardId || P().rewards.includes(rewardId)) return;
    P().rewards.push(rewardId);
    const r = REWARDS[rewardId];
    bus.emit('reward:granted', { id: rewardId, reward: r });
    if (!silent && r) {
      setTimeout(() => bus.emit('toast', { text: `Reward unlocked: ${r.label}`, icon: r.kind === 'car' ? 'car' : r.kind === 'outfit' ? 'shirt' : 'trophy', ms: 4200, kind: 'reward' }), 900);
    }
  }

  function complete(def, silent = false) {
    if (isDone(def.id)) return;
    P().tasksDone.push(def.id);
    grant(def.reward, silent);
    bus.emit('task:done', { id: def.id, task: def });
    if (!silent) {
      bus.emit('toast', { text: `Task complete: ${def.title}`, icon: 'check', ms: 3600, kind: 'task' });
      bus.emit('sfx', { name: 'success', volume: 0.6 });
    }
    ctx.requestSave();
  }

  function check(silent = false) {
    for (const d of defs) {
      if (d.kind !== 'reno' || isDone(d.id)) continue;
      if (d.avail && !d.avail()) continue;
      try { if (d.check()) complete(d, silent); } catch (err) { console.warn('[tasks]', d.id, err); }
    }
  }

  function fire(kind, payload = {}) {
    for (const d of defs) if (d.kind === 'life' && !isDone(d.id) && d.on(kind, payload)) complete(d);
  }

  function checkActivityCounts() {
    const counts = P().activities || {};
    for (const d of defs) {
      if (d.kind !== 'life' || isDone(d.id)) continue;
      for (const [id, n] of Object.entries(counts)) if (n > 0 && d.on('activity', { id })) { complete(d, true); break; }
    }
  }

  bus.on('slot:renovated', () => check());
  bus.on('stage:unlocked', () => check());
  bus.on('activity:end', (p) => fire('activity', { id: p?.id ?? p?.activity?.id, ...p }));
  bus.on('vehicle:enter', (p) => fire('vehicle', p || {}));
  bus.on('photo:taken', () => fire('photo'));
  bus.on('game:loaded', () => { check(true); checkActivityCounts(); });

  // Sunset on the balcony: stand on it for a few seconds around sunset.
  let sunsetT = 0, poll = 0;
  function update(dt) {
    poll += dt;
    if (poll < 0.5) return;
    const step = poll;
    poll = 0;
    if (isDone('sunset')) return;
    const room = ctx.player?.room;
    const roomId = typeof room === 'string' ? room : room?.id;
    const hour = ctx.env?.hour;
    const phase = ctx.env?.phase;
    const sunsetNow = phase === 'sunset' || (typeof hour === 'number' && hour >= SUNSET_HOURS[0] && hour <= SUNSET_HOURS[1]);
    if (roomId === 'balcony' && sunsetNow && ctx.input.playing) {
      sunsetT += step;
      if (sunsetT > 6) fire('sunset');
    } else sunsetT = 0;
  }

  check(true);
  checkActivityCounts();

  return {
    list() {
      return defs
        .filter((d) => !d.avail || d.avail() || isDone(d.id))
        .map((d) => ({ id: d.id, kind: d.kind, title: d.title, desc: d.desc, icon: d.icon, reward: d.reward, rewardInfo: REWARDS[d.reward] || null, done: isDone(d.id) }));
    },
    isDone,
    rewards: () => [...P().rewards],
    hasReward: (id) => P().rewards.includes(id),
    rewardInfo: (id) => REWARDS[id] || null,
    allRewards: REWARDS,
    taskForReward: (id) => defs.find((d) => d.reward === id) || null,
    check,
    update,
  };
}
