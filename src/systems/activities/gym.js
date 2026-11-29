// Home-gym activities: treadmill, bike, dumbbells, benchPress, yoga, stretch.
// Cardio runs in accelerated simulated time with a live workout HUD; strength
// sets count reps on Space; yoga / stretch are guided timers.
// Builder hooks (catalog/gym.js): treadmill userData.setSpeed / setOn, bike
// userData.setCadence / setOn, bench parts.barbell, dumbbell rack parts.pair.
// Older builders without hooks fall back to spinning / scrolling parts.
import * as THREE from 'three';
import { el, icon, overlay, fmtTime } from '../../ui/activity/base.js';
import { handFollower, musicPlayer, partsList, ownMat, clamp } from './helpers.js';

const KCAL_PER_KM = 62;
const SIM = 10; // cardio simulated-time factor

function fitness(ctx) {
  const acts = (ctx.state.progress.activities ||= {});
  return acts;
}

// Compact HUD chip (top centre) with labelled stats.
function statsHud(fields) {
  const ov = overlay('act-workout');
  ov.root.style.cssText = 'position:fixed;top:18px;left:50%;transform:translateX(-50%);display:flex;gap:18px;padding:12px 20px;border-radius:var(--ui-radius,18px);background:var(--ui-bg,rgba(14,16,18,.72));backdrop-filter:blur(var(--ui-blur,18px));border:1px solid var(--ui-border,rgba(255,255,255,.09));color:var(--ui-text,#f3efe8);font:500 13px var(--font-ui,system-ui);pointer-events:none;z-index:30';
  const cells = {};
  for (const f of fields) {
    const c = el('div', 'act-stat', `<div style="display:flex;gap:6px;align-items:center;color:var(--ui-muted,#a59f95);font-size:11px;letter-spacing:.06em;text-transform:uppercase">${f.icon ? icon(f.icon, 14) : ''}${f.label}</div><div class="v" style="font:600 22px var(--font-display,Georgia,serif);margin-top:2px">–</div>`);
    ov.root.appendChild(c);
    cells[f.id] = c.querySelector('.v');
  }
  ov.show();
  return { set(id, v) { if (cells[id]) cells[id].textContent = v; }, hide() { ov.hide(); } };
}

// Spins any of the named parts about their local X.
function spinner(object, names) {
  const list = partsList(object, ...names);
  const base = list.map((p) => p.rotation.x);
  return {
    spin(rad) { for (const p of list) p.rotation.x += rad; },
    restore() { list.forEach((p, i) => { p.rotation.x = base[i]; }); },
  };
}

// Belt texture scroll on a cloned material (never mutate shared MAT materials).
function beltScroller(object) {
  const belt = object?.userData?.parts?.belt;
  if (!belt?.isMesh || !belt.material?.map) return { scroll() {}, restore() {} };
  const orig = belt.material;
  const mat = ownMat(orig.clone());
  mat.map = orig.map.clone();
  mat.map.needsUpdate = true;
  belt.material = mat;
  return {
    scroll(d) { mat.map.offset.y = (mat.map.offset.y + d) % 1; },
    restore() { belt.material = orig; mat.map.dispose(); mat.dispose(); },
  };
}

// ------------------------------------------------------------------ cardio
function cardio(A, kind) {
  const { ctx, object } = A;
  const bike = kind === 'bike';
  A.lock(A.spec.anchor || (bike ? 'seat' : 'use'), bike ? 'cycle' : 'stand');
  A.focusChar({ view: 'side', distance: 3.0, height: 1.2, pitch: -0.12, yawOffset: 0.4 });
  const hud = statsHud([
    { id: 'speed', label: bike ? 'Level' : 'Speed', icon: bike ? 'bike' : 'run' },
    { id: 'time', label: 'Time', icon: 'timer' },
    { id: 'dist', label: 'Distance', icon: 'leaf' },
    { id: 'kcal', label: 'Calories', icon: 'flame' },
    { id: 'hr', label: 'Heart', icon: 'heart' },
  ]);
  const goal = bike ? 1.2 : 0.4; // km
  const st = { speed: 0, target: bike ? 3 : 8, dist: 0, time: 0, hr: 72, sprint: false };
  const loop = A.loop(bike ? 'bike' : 'treadmill', { position: A.anchorPos, volume: 0.45, rate: 0.6 });
  const ud = object?.userData || {};
  const native = bike ? typeof ud.setCadence === 'function' : typeof ud.setSpeed === 'function';
  const spin = native ? { spin() {}, restore() {} } : spinner(object, bike ? ['pedals', 'crank', 'flywheel'] : ['rollers', 'roller']);
  const belt = bike || native ? { scroll() {}, restore() {} } : beltScroller(object);
  ud.setOn?.(true);
  let posed = '';
  A.hint(bike ? '↑ ↓ resistance · hold Space — sprint · E — stop' : '↑ ↓ speed · E — stop');
  A.onKey((code, ev) => {
    if (code === 'ArrowUp' || code === 'KeyW') { st.target = clamp(st.target + 1, bike ? 1 : 0, bike ? 8 : 16); return true; }
    if (code === 'ArrowDown' || code === 'KeyS') { st.target = clamp(st.target - 1, bike ? 1 : 0, bike ? 8 : 16); return true; }
    if (bike && code === 'Space') { if (!ev.repeat) st.sprint = true; return true; }
    return false;
  });
  A.onKeyUp((code) => { if (code === 'Space') st.sprint = false; });
  A.onUpdate((dt) => {
    st.time += dt;
    if (bike) {
      const cadence = st.sprint ? 110 : 78; // rpm
      const kmh = (cadence / 60) * 2.1 * 3.6 * (0.7 + st.target * 0.06);
      st.speed += (kmh - st.speed) * Math.min(1, dt * 2);
      spin.spin((cadence / 60) * Math.PI * 2 * dt);
      if (native) ud.setCadence((cadence / 60) * Math.PI * 2);
      loop.setRate(0.5 + cadence / 120);
      st.hr += ((90 + st.target * 9 + (st.sprint ? 25 : 0)) - st.hr) * dt * 0.3;
      if (posed !== 'cycle') { posed = 'cycle'; A.pose('cycle'); }
    } else {
      st.speed += (st.target - st.speed) * Math.min(1, dt * 1.5);
      const mps = st.speed / 3.6;
      spin.spin((mps / 0.05) * dt);
      belt.scroll(mps * dt * 0.4);
      if (native) ud.setSpeed(mps);
      loop.setRate(0.3 + st.speed / 10);
      loop.setVolume(st.speed > 0.3 ? 0.45 : 0.08);
      st.hr += ((72 + st.speed * 8) - st.hr) * dt * 0.3;
      const want = st.speed > 0.5 ? 'run' : 'stand';
      if (posed !== want) { posed = want; A.pose(want); }
    }
    st.dist += (st.speed * dt * SIM) / 3600;
    hud.set('speed', bike ? `${Math.round(st.target)}` : `${st.speed.toFixed(1)} km/h`);
    hud.set('time', fmtTime(st.time * SIM));
    hud.set('dist', `${st.dist.toFixed(2)} km`);
    hud.set('kcal', `${Math.round(st.dist * KCAL_PER_KM * (bike ? 0.5 + st.target * 0.08 : 1))}`);
    hud.set('hr', `${Math.round(st.hr)}`);
    if (!A.completed && st.dist >= goal) {
      A.complete();
      A.sfx('success');
      A.toast(`${goal} km done — keep going or press E to finish`, bike ? 'bike' : 'run');
    }
  });
  A.onStop(() => {
    hud.hide();
    spin.restore();
    belt.restore();
    if (native && bike) ud.setCadence(0);
    else if (native) ud.setSpeed(0);
    ud.setOn?.(false);
    const f = fitness(ctx);
    f['fitness:metres'] = (f['fitness:metres'] || 0) + Math.round(st.dist * 1000);
    ctx.requestSave?.();
    if (st.dist > 0.05) A.toast(`Workout: ${st.dist.toFixed(2)} km in ${fmtTime(st.time * SIM)}`, 'heart');
  });
}

// ------------------------------------------------------------------ strength
function dumbbellMesh() {
  const g = new THREE.Group();
  const iron = ownMat(new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.5, metalness: 0.6 }));
  const chrome = ownMat(new THREE.MeshStandardMaterial({ color: 0xd8dade, roughness: 0.15, metalness: 1 }));
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.3, 12), chrome);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 6), iron);
    w.rotation.z = Math.PI / 2;
    w.position.x = s * 0.12;
    w.castShadow = true;
    g.add(w);
  }
  return g;
}

function strength(A, kind) {
  const { ctx, object } = A;
  const bench = kind === 'bench';
  const reps = bench ? 8 : 10;
  A.lock(A.spec.anchor || 'use', bench ? 'bench' : 'lift');
  A.focusChar({ view: 'side', distance: bench ? 2.8 : 2.6, height: bench ? 0.8 : 1.2, pitch: bench ? -0.35 : -0.1, yawOffset: 0.3 });
  const hud = statsHud([
    { id: 'reps', label: 'Reps', icon: 'dumbbell' },
    { id: 'set', label: 'Set', icon: 'star' },
    { id: 'tempo', label: 'Tempo', icon: 'timer' },
  ]);
  // props: hide the racked weight, hold our own
  const racked = partsList(object, ...(bench ? ['barbell', 'bar'] : ['pair', 'dumbbell', 'dumbbells']));
  const barStart = racked.map((p) => p.position.y);
  let follow = null;
  if (!bench) {
    for (const p of racked.slice(0, 1)) p.visible = false;
    const m = dumbbellMesh();
    m.rotation.y = Math.PI / 2;
    A._objs.push(m);
    follow = handFollower(ctx, m, { offset: new THREE.Vector3(0.25, 1.0, 0.15) });
  }
  const st = { reps: 0, set: 1, last: -9, phase: 0 };
  const tempo = bench ? 1.3 : 1.0;
  A.hint(`Space — ${bench ? 'press' : 'lift'} (steady tempo) · E — stop`);
  hud.set('reps', `0 / ${reps}`); hud.set('set', '1'); hud.set('tempo', 'Ready');
  function rep() {
    const dtRep = A.time - st.last;
    if (dtRep < tempo * 0.6) { hud.set('tempo', 'Too fast'); return; }
    st.last = A.time;
    st.reps++;
    st.phase = 1;
    A.sfx('weights', { volume: 0.4 });
    hud.set('tempo', dtRep < tempo * 2.5 ? 'Perfect' : 'Good');
    hud.set('reps', `${st.reps} / ${reps}`);
    if (bench) racked.forEach((p, i) => { A.tween(tempo * 0.45, (k) => { p.position.y = barStart[i] + Math.sin(k * Math.PI) * 0.32; }); });
    if (st.reps >= reps) {
      if (!A.completed) { A.complete(); A.sfx('success'); }
      A.toast(`Set ${st.set} complete — great form`, 'dumbbell');
      st.set++;
      st.reps = 0;
      hud.set('set', `${st.set}`);
      hud.set('reps', `0 / ${reps}`);
      hud.set('tempo', 'Rest');
      st.last = A.time + 2; // short rest
    }
  }
  A.onKey((code, ev) => {
    if (code !== 'Space') return false;
    if (!ev.repeat) rep();
    return true;
  });
  A.onUpdate((dt) => {
    follow?.update();
    if (st.phase > 0) st.phase = Math.max(0, st.phase - dt / tempo);
  });
  A.onStop(() => {
    hud.hide();
    racked.forEach((p, i) => { p.visible = true; p.position.y = barStart[i]; });
  });
}

// ------------------------------------------------------------------ yoga / stretch
const YOGA = ['Mountain pose', 'Warrior II', 'Tree pose', 'Downward dog', 'Child\'s pose', 'Seated twist'];
const STRETCHES = ['Hamstring reach', 'Quad stretch', 'Shoulder opener', 'Side bend', 'Hip flexor lunge'];

function guided(A, kind) {
  const { ctx } = A;
  const yoga = kind === 'yoga';
  A.lock(A.spec.anchor || 'use', yoga ? 'yoga' : 'stretch');
  A.focusChar({ view: 'face', distance: 3.2, height: 1.0, pitch: -0.18, yawOffset: 0.6 });
  const list = yoga ? YOGA : STRETCHES;
  const per = yoga ? 8 : 6;
  const player = musicPlayer(ctx);
  let startedMusic = false;
  if (yoga && !player.playing) { player.playTrack('ambient'); startedMusic = true; }
  A.sfx('yogaBell', { volume: 0.5 });
  const ov = overlay('act-breath');
  ov.root.style.cssText = 'position:fixed;bottom:110px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:10px;color:var(--ui-text,#f3efe8);pointer-events:none;z-index:30;text-align:center';
  ov.root.innerHTML = `<div class="ring" style="width:84px;height:84px;border-radius:50%;border:2px solid var(--ui-accent,#d6b27c);background:radial-gradient(circle,rgba(214,178,124,.25),rgba(214,178,124,0) 70%);transition:transform 4s ease-in-out"></div>
    <div class="t" style="font:500 22px var(--font-display,Georgia,serif)"></div><div class="s" style="font:500 12px var(--font-ui,system-ui);color:var(--ui-muted,#a59f95);letter-spacing:.08em;text-transform:uppercase"></div>`;
  ov.show();
  const ring = ov.root.querySelector('.ring');
  const title = ov.root.querySelector('.t');
  const sub = ov.root.querySelector('.s');
  let idx = -1, inhale = null;
  A.hint('Follow the breath · E — finish');
  A.onUpdate((dt, t) => {
    const i = Math.floor(t / per);
    if (i !== idx) {
      idx = i;
      if (idx >= list.length) {
        A.complete();
        A.sfx('yogaBell', { volume: 0.5 });
        A.toast(yoga ? 'Namaste — mind and body in balance' : 'Loose and limber', 'yoga');
        A.end();
        return;
      }
      title.textContent = list[idx];
      A.pose(idx % 2 ? 'stretch' : yoga ? 'yoga' : 'stretch');
      if (idx) A.sfx('yogaBell', { volume: 0.18 });
    }
    const ph = (t % 8) < 4;
    if (ph !== inhale) { inhale = ph; ring.style.transform = `scale(${ph ? 1.35 : 0.85})`; }
    sub.textContent = `${ph ? 'Breathe in' : 'Breathe out'} · ${idx + 1} / ${list.length} · ${Math.ceil(per - (t % per))}s`;
  });
  A.onStop(() => { ov.hide(); if (startedMusic) player.pause(); });
}

export default {
  defs: {
    treadmill: { start: (A) => cardio(A, 'treadmill') },
    bike: { start: (A) => cardio(A, 'bike') },
    dumbbells: { start: (A) => strength(A, 'dumbbells') },
    benchPress: { start: (A) => strength(A, 'bench') },
    yoga: { start: (A) => guided(A, 'yoga') },
    stretch: { start: (A) => guided(A, 'stretch') },
  },
};
