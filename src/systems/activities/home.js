// Home-life activities: sit, relax, sleep, changeClothes, dressingTable,
// readBook, study, useComputer, organizeBooks, shower, bath, sink, mirror,
// drinkWater, photo (global photo mode, P).
import * as THREE from 'three';
import { BOOKS, buildReader, buildSleep, buildStudy } from '../../ui/activity/home.js';
import { openComputer } from '../../ui/activity/computer.js';
import { el, icon, fade, flash, overlay } from '../../ui/activity/base.js';
import { steam } from './food.js';
import {
  findBuilt, nearest, animateOpen, handFollower, musicPlayer, store, ownMat, partsList, bboxOf, clamp,
} from './helpers.js';

const LIE_RE = /sleep|lie|bath/i;

// Shows / hides named parts (water streams, steam...) and returns a restore fn.
function showParts(object, names, on = true) {
  const list = partsList(object, ...names);
  const prev = list.map((p) => p.visible);
  for (const p of list) p.visible = on;
  return { list, restore() { list.forEach((p, i) => { p.visible = prev[i]; }); } };
}

function waitForWardrobe(A) {
  const { ctx } = A;
  let seen = false;
  let t0 = 0;
  A.after(0.7, () => {
    if (ctx.ui?.openWardrobe) ctx.ui.openWardrobe();
    else ctx.bus.emit('ui:wardrobe');
    t0 = A.time;
  });
  A.onUpdate(() => {
    if (!t0) return;
    if (ctx.input.modal > 0) seen = true;
    else if (seen || A.time - t0 > 2.5) { A.complete(); A.end(); }
  });
}

// ------------------------------------------------------------------ sit / relax
function sit(A) {
  const pose = A.spec.pose || 'sit';
  A.lock(A.spec.anchor || 'seat', pose);
  A.focusChar({ view: 'face', distance: 2.7, height: 1.0, pitch: -0.12 });
  A.after(4, () => A.complete());
}

function relax(A) {
  const { ctx } = A;
  const lie = LIE_RE.test(A.spec.pose || '') || LIE_RE.test(A.spec.anchor || '');
  const pose = A.spec.pose || (lie ? 'sleep' : 'sit');
  A.lock(A.spec.anchor || (lie ? 'sleep' : 'seat'), pose);
  const outdoorish = !ctx.player?.room || /garden|riverside|balcony|frontyard|parking/.test(A.room || '');
  A.focusChar({ view: 'face', distance: lie ? 3.2 : 3.0, height: lie ? 0.8 : 1.0, pitch: lie ? -0.45 : -0.15, duration: 1.6 });
  A.hint('Relaxing… · E — get up');
  let loop = null;
  if (outdoorish && !ctx.env?.isNight) loop = A.loop('birds', { position: A.anchorPos, volume: 0.25 });
  // a slow, gentle camera drift around the character
  let yawOff = 0;
  A.onUpdate((dt, t) => {
    if (t > 3 && t % 9 < dt) {
      yawOff = (yawOff + 0.5) % 1.6;
      A.focusChar({ view: 'face', distance: lie ? 3.4 : 3.1, height: lie ? 0.9 : 1.05, pitch: lie ? -0.4 : -0.14, duration: 8, yawOffset: yawOff - 0.8 });
    }
  });
  A.after(12, () => { A.complete(); A.toast('Feeling relaxed', 'heart'); });
  void loop;
}

// ------------------------------------------------------------------ sleep
function sleep(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'sleep', 'sleep');
  A.focusChar({ view: 'face', distance: 3.0, height: 1.2, pitch: -0.5, duration: 1.4 });
  let busy = false;
  const p = A.panel({ title: 'Time to rest', kicker: A.slot?.label || 'Bed', icon: 'bed', position: 'bottom', cls: 'act-w-md', endOnClose: true });
  const ui = buildSleep({ onChoose: (o) => go(o) });
  p.body.appendChild(ui.root);
  p.footer.innerHTML = '<div class="act-keys"><span><kbd>1</kbd>–<kbd>3</kbd> choose</span><span><kbd>Esc</kbd> stay awake</span></div>';
  p.open();
  A.hint(null);
  const off = ctx.bus.on('input:key', ({ code }) => {
    if (!p.isOpen || busy) return;
    const m = /^Digit([1-3])$/.exec(code);
    if (m) go(ui.options[+m[1] - 1]);
  });
  async function go(o) {
    if (busy) return;
    busy = true;
    p.root.style.opacity = '0';
    ctx.lighting?.setRoomScene?.(A.room, 'off');
    await fade(true, 1400);
    if (A.ending) { fade(false, 600); return; }
    A.sfx('yogaBell', { volume: 0.25 });
    ctx.env?.setTime?.(o.hour);
    if (ctx.state.env) ctx.state.env.time = o.hour;
    ctx.requestSave?.();
    await new Promise((r) => setTimeout(r, 1200));
    ctx.lighting?.setRoomScene?.(A.room, o.hour >= 18 || o.hour < 6 ? 'warm' : 'bright');
    fade(false, 1600);
    A.complete();
    A.toast(o.hour < 12 ? 'Good morning — you feel well rested' : o.hour < 17 ? 'A long, lazy lie-in' : 'Refreshed after a nap', o.ic);
    A.after(1.2, () => A.end());
  }
  A.onStop(() => { off(); if (busy) fade(false, 500); });
}

// ------------------------------------------------------------------ wardrobe
function changeClothes(A) {
  const { object } = A;
  A.lock(A.spec.anchor || 'use', A.spec.pose || 'stand');
  A.focusChar({ view: 'face', distance: 2.4, height: 1.1, pitch: -0.05 });
  const n = animateOpen((d, fn, done, delay) => A.globalTween(d, fn, done, delay), object, true);
  if (n) A.sfx('drawer');
  A.hint(null);
  waitForWardrobe(A);
  A.onStop(() => {
    if (n) { animateOpen((d, fn, done, delay) => A.globalTween(d, fn, done, delay), object, false); A.sfx('doorClose', { volume: 0.6 }); }
    A.toast('New look saved', 'sparkle');
  });
}

function dressingTable(A) {
  A.lock(A.spec.anchor || 'seat', A.spec.pose || 'sit');
  A.focusChar({ view: 'face', distance: 1.3, height: 1.15, pitch: -0.02, duration: 1.3 });
  A.hint(null);
  waitForWardrobe(A);
}

function mirror(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'use', A.spec.pose || 'stand');
  A.focusChar({ view: 'face', distance: 1.25, height: 1.45, pitch: -0.02, duration: 1.2 });
  A.hint('F — open the wardrobe · E — done');
  A.after(1.8, () => { A.pose('wave'); A.toast('Looking sharp', 'sparkle'); A.complete(); });
  A.after(3.4, () => A.pose(A.spec.pose || 'stand'));
  A.onKey((code) => {
    if (code !== 'KeyF') return false;
    A.end();
    setTimeout(() => (ctx.ui?.openWardrobe ? ctx.ui.openWardrobe() : ctx.bus.emit('ui:wardrobe')), 50);
    return true;
  });
}

// ------------------------------------------------------------------ books
function bookMesh(color) {
  const g = new THREE.Group();
  const cover = ownMat(new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.7 }));
  const paper = ownMat(new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.9 }));
  for (const s of [-1, 1]) {
    const half = new THREE.Group();
    half.rotation.z = s * 0.22;
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.006, 0.22), cover);
    c.position.x = s * 0.075;
    const pg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.014, 0.21), paper);
    pg.position.set(s * 0.072, 0.01, 0);
    half.add(c, pg);
    g.add(half);
  }
  g.rotation.x = -0.9;
  return g;
}

function readBook(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'seat', 'read');
  A.focusChar({ view: 'side', distance: 2.0, height: 1.0, pitch: -0.2 });
  const p = A.panel({ title: 'Library', kicker: A.slot?.label || 'Reading', icon: 'book', position: 'center', cls: 'act-w-lg' });
  let follow = null;
  let reader = null;
  function pick() {
    p.setTitle('Choose a book', 'Library');
    p.body.innerHTML = '';
    const cards = el('div', 'act-cards');
    BOOKS.forEach((b, i) => {
      const c = el('button', 'act-card', `<div class="act-card-ico" style="color:${b.color}">${icon('book', 26)}</div><div class="act-card-t">${b.title}</div><div class="act-card-d">${b.author}</div><kbd>${i + 1}</kbd>`);
      c.type = 'button';
      c.addEventListener('click', () => open(i));
      cards.appendChild(c);
    });
    p.body.appendChild(cards);
    p.footer.innerHTML = '<div class="act-keys"><span><kbd>1</kbd>–<kbd>3</kbd> pick</span><span><kbd>Esc</kbd> close</span></div>';
  }
  function open(i) {
    const b = BOOKS[i];
    A.sfx('bookThump', { volume: 0.6 });
    follow?.remove(); follow = null;
    const m = bookMesh(b.color);
    A._objs.push(m);
    follow = handFollower(ctx, m, { offset: new THREE.Vector3(0, 1.05, 0.35) });
    p.setTitle(b.title, b.author);
    p.body.innerHTML = '';
    reader = buildReader(b, {
      onTurn: () => { A.sfx('pageTurn', { volume: 0.7 }); if (reader?.last) { A.complete(); } },
      onClose: () => { reader = null; follow?.remove(); follow = null; pick(); },
    });
    p.body.appendChild(reader.root);
    p.footer.innerHTML = '<div class="act-keys"><span><kbd>←</kbd><kbd>→</kbd> turn page</span><span><kbd>Esc</kbd> close</span></div>';
  }
  pick();
  p.open();
  A.hint(null);
  const off = ctx.bus.on('input:key', ({ code }) => {
    if (!p.isOpen) return;
    if (reader) {
      if (code === 'ArrowRight' || code === 'KeyD') reader.turn(1);
      else if (code === 'ArrowLeft' || code === 'KeyA') reader.turn(-1);
    } else {
      const m = /^Digit([1-3])$/.exec(code);
      if (m) open(+m[1] - 1);
    }
  });
  A.onUpdate(() => follow?.update());
  A.onStop(() => { off(); follow?.remove(); });
}

function organizeBooks(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'use', A.spec.pose || 'stand');
  A.focusChar({ view: 'over', distance: 2.2, height: 1.4, pitch: -0.1 });
  const COLORS = ['#7b3b3b', '#a0522d', '#c9a26a', '#5b7a4a', '#2f4a6b', '#4a3a6e'];
  const books = COLORS.map((c, i) => ({ c, h: 70 + i * 9, id: i }));
  for (let i = books.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [books[i], books[j]] = [books[j], books[i]]; }
  if (books.every((b, i) => b.id === i)) [books[0], books[1]] = [books[1], books[0]];
  let sel = -1, cursor = 0, moves = 0;
  const p = A.panel({ title: 'Tidy the shelf', kicker: A.slot?.label || 'Bookshelf', icon: 'book', position: 'bottom', cls: 'act-w-md' });
  const shelf = el('div', 'act-shelf');
  shelf.style.cssText = 'display:flex;align-items:flex-end;justify-content:center;gap:8px;height:130px;padding:10px 0;border-bottom:3px solid var(--ui-accent,#d6b27c)';
  const info = el('div', 'act-step-d', 'Sort the books from shortest to tallest. Pick a book, then the spot to swap it with.');
  p.body.append(info, shelf);
  p.footer.innerHTML = '<div class="act-keys"><span><kbd>←</kbd><kbd>→</kbd> move</span><span><kbd>Space</kbd> pick / swap</span><span><kbd>Esc</kbd> stop</span></div>';
  function render() {
    shelf.innerHTML = '';
    books.forEach((b, i) => {
      const d = el('button', 'act-book-spine');
      d.type = 'button';
      d.style.cssText = `width:34px;height:${b.h}px;border-radius:4px 4px 2px 2px;background:${b.c};border:2px solid ${i === sel ? '#f3efe8' : i === cursor ? 'rgba(214,178,124,.9)' : 'transparent'};transform:translateY(${i === sel ? -10 : 0}px);transition:transform .2s,border-color .2s;cursor:pointer`;
      d.addEventListener('click', () => { cursor = i; choose(); });
      shelf.appendChild(d);
    });
  }
  function choose() {
    if (sel < 0) { sel = cursor; A.sfx('click', { volume: 0.5 }); }
    else {
      if (sel !== cursor) { [books[sel], books[cursor]] = [books[cursor], books[sel]]; moves++; A.sfx('bookThump', { volume: 0.5 }); }
      sel = -1;
      if (books.every((b, i) => b.id === i)) {
        render();
        info.textContent = `Perfectly organised in ${moves} move${moves === 1 ? '' : 's'}.`;
        A.complete();
        A.sfx('success');
        A.toast('The shelf looks immaculate', 'book');
        A.after(1.4, () => A.end());
        return;
      }
    }
    render();
  }
  render();
  p.open();
  A.hint(null);
  const off = ctx.bus.on('input:key', ({ code }) => {
    if (!p.isOpen || A.completed) return;
    if (code === 'ArrowLeft' || code === 'KeyA') { cursor = (cursor + books.length - 1) % books.length; render(); }
    else if (code === 'ArrowRight' || code === 'KeyD') { cursor = (cursor + 1) % books.length; render(); }
    else if (code === 'Space' || code === 'Enter') choose();
  });
  A.onStop(off);
}

// ------------------------------------------------------------------ study
function study(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'seat', A.spec.pose || 'read');
  A.focusChar({ view: 'side', distance: 2.2, height: 1.1, pitch: -0.2 });
  const player = musicPlayer(ctx);
  const st = { running: false, total: 25 * 60, left: 25 * 60, startedMusic: false };
  const p = A.panel({ title: 'Focus session', kicker: A.slot?.label || 'Study', icon: 'timer', position: 'right', cls: 'act-w-sm' });
  const ui = buildStudy({
    onStart(min) {
      if (!st.running && st.left === st.total) { st.total = st.left = min * 60; }
      st.running = true;
      A.pose('read');
      if (!player.playing) { player.playTrack('focus'); st.startedMusic = true; }
      A.sfx('click');
    },
    onPause() { st.running = false; ui.set(1 - st.left / st.total, st.left, false, 'Paused'); },
    onReset() { st.running = false; st.total = st.left = ui.minutes * 60; ui.set(0, st.left, false); },
  });
  p.body.appendChild(ui.root);
  p.footer.innerHTML = '<div class="act-keys"><span><kbd>Space</kbd> start / pause</span><span><kbd>Esc</kbd> stop</span></div>';
  p.open();
  A.hint(null);
  const off = ctx.bus.on('input:key', ({ code }) => {
    if (!p.isOpen || code !== 'Space') return;
    if (st.running) { st.running = false; ui.set(1 - st.left / st.total, st.left, false, 'Paused'); } else ui.root.querySelector('.act-primary')?.click();
  });
  let page = 0;
  A.onUpdate((dt) => {
    if (!st.running) return;
    st.left = Math.max(0, st.left - dt * 60); // 1 s = 1 simulated minute
    ui.set(1 - st.left / st.total, st.left, true);
    page += dt;
    if (page > 6) { page = 0; A.sfx('pageTurn', { volume: 0.4 }); }
    if (st.left <= 0) {
      st.running = false;
      ui.set(1, 0, false, 'Session complete');
      const h = ctx.env?.hour;
      if (h != null && ctx.env?.setTime) ctx.env.setTime((h + st.total / 3600) % 24);
      A.complete();
      A.sfx('success');
      A.toast(`${Math.round(st.total / 60)} minutes of deep focus — well done`, 'star');
    }
  });
  A.onStop(() => { off(); if (st.startedMusic) player.pause(); });
}

// ------------------------------------------------------------------ computer
const SCREEN_RE = /desk|computer|monitor|workstation|study/i;
function useComputer(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'seat', A.spec.pose || 'type');
  let screen = A.object?.userData?.parts?.screen || null;
  if (!screen) {
    const pos = A.object ? A.object.getWorldPosition(new THREE.Vector3()) : ctx.player.position;
    const near = nearest(findBuilt(ctx, (s, e) => s.room === A.room && SCREEN_RE.test(`${s.category} ${s.id}`) && !!e.object.userData?.parts?.screen), pos);
    screen = near?.object.userData.parts.screen || null;
  }
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 640;
  const g = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = ownMat(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  const oldMat = screen?.material;
  if (screen) screen.material = mat;
  A.sfx('mouseClick');
  if (screen) {
    const sp = screen.getWorldPosition(new THREE.Vector3());
    const d = new THREE.Vector3().subVectors(sp, A.anchorPos);
    A.focus(sp, { distance: Math.hypot(d.x, d.z) + 1.0, yaw: Math.atan2(-d.x, -d.z), pitch: -0.15, duration: 1.2 });
  } else A.focusChar({ view: 'over', distance: 1.8, height: 1.3, pitch: -0.2 });
  let lastType = 0;
  const os = openComputer(ctx, {
    photos: store.photos,
    player: musicPlayer(ctx),
    onType: () => { const now = performance.now(); if (now - lastType > 260) { lastType = now; A.sfx('type', { volume: 0.35 }); } },
    onApp: () => A.sfx('mouseClick', { volume: 0.5 }),
    onClose: () => { if (!A.ending) A.end(); },
  });
  A._panels.push(os.panel);
  A.hint(null);
  let acc = 0;
  A.onUpdate((dt, t) => {
    acc += dt;
    if (acc < 0.1) return;
    acc = 0;
    if (screen) { os.drawScreen(g, cv.width, cv.height, t); tex.needsUpdate = true; }
    A.pose(os.typing ? 'type' : 'sit');
    if (t > 10) A.complete();
  });
  A.onStop(() => {
    os.destroy();
    if (screen) screen.material = oldMat;
    tex.dispose();
    A.sfx('tvOff', { volume: 0.4 });
  });
}

// ------------------------------------------------------------------ bathroom
function shower(A) {
  const { object } = A;
  A.lock(A.spec.anchor || 'use', 'shower');
  A.focusChar({ view: 'face', distance: 2.8, height: 1.3, pitch: -0.1 });
  const door = animateOpen((d, fn, done, delay) => A.globalTween(d, fn, done, delay), object, true, { duration: 0.5 });
  if (door) A.after(1.0, () => animateOpen((d, fn, done, delay) => A.globalTween(d, fn, done, delay), object, false, { duration: 0.5 }));
  const water = showParts(object, ['water', 'stream', 'spray']);
  const loop = A.loop('shower', { position: A.anchorPos, volume: 0.55 });
  const box = bboxOf(object);
  const st = steam(14, 0.6);
  st.group.scale.setScalar(5);
  st.group.position.set(A.anchorPos.x, Math.min(box.max.y, A.anchorPos.y + 1.6), A.anchorPos.z);
  A.add(st.group);
  let warm = 0;
  A.hint('Showering… · E — finish');
  A.onUpdate((dt, t) => {
    warm = Math.min(1, warm + dt * 0.25);
    st.set(warm);
    st.update(dt);
    if (t > 10 && !A.completed) { A.complete(); A.toast('Fresh and invigorated', 'drop'); }
  });
  A.onStop(() => { water.restore(); A.stopLoop(loop); A.sfx('toilet', { volume: 0.15 }); });
}

function bath(A) {
  const { object } = A;
  A.lock(A.spec.anchor || 'bath', A.spec.pose || 'lieBath');
  A.focusChar({ view: 'side', distance: 2.6, height: 0.9, pitch: -0.45 });
  const water = partsList(object, 'water');
  const fills = water.map((w) => ({ w, vis: w.visible, sy: w.scale.y, y: w.position.y }));
  for (const f of fills) { f.w.visible = true; f.w.scale.y = 0.05; }
  const tap = showParts(object, ['stream', 'tapWater']);
  let loop = A.loop('bath', { position: A.anchorPos, volume: 0.5 });
  A.hint('Running a hot bath… · E — get out');
  A.tween(5, (k) => { for (const f of fills) f.w.scale.y = f.sy * Math.max(0.05, k); });
  const st = steam(10, 0.8);
  st.group.scale.setScalar(4);
  st.group.position.copy(A.anchorPos).add(new THREE.Vector3(0, 0.45, 0));
  A.add(st.group);
  A.after(5, () => {
    tap.restore();
    A.stopLoop(loop);
    loop = null;
    A.sfx('splash', { volume: 0.5 });
    A.hint('Soaking in the bath · E — get out');
    if (!musicPlayer(A.ctx).playing) musicPlayer(A.ctx).playTrack('ambient');
  });
  A.onUpdate((dt, t) => {
    st.set(clamp(t / 6, 0, 1));
    st.update(dt);
    if (t > 16 && !A.completed) { A.complete(); A.toast('Utterly relaxed', 'heart'); }
  });
  A.onStop(() => {
    tap.restore();
    for (const f of fills) { f.w.visible = f.vis; f.w.scale.y = f.sy; }
    A.sfx('toilet', { volume: 0.25 });
  });
}

function sink(A) {
  const { object } = A;
  A.lock(A.spec.anchor || 'use', A.spec.pose || 'stand');
  A.focusChar({ view: 'side', distance: 1.9, height: 1.25, pitch: -0.3 });
  const water = showParts(object, ['water', 'stream', 'tap']);
  const loop = A.loop('water', { position: A.anchorPos, volume: 0.45 });
  A.pose('cook');
  A.hint('Washing up · E — stop');
  A.after(5, () => {
    water.restore();
    A.stopLoop(loop);
    A.complete();
    A.toast('Squeaky clean', 'drop');
    A.after(0.6, () => A.end());
  });
  A.onStop(() => water.restore());
}

function drinkWater(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'use', A.spec.pose || 'stand');
  A.focusChar({ view: 'face', distance: 2.2, height: 1.3, pitch: -0.05 });
  const glassMat = ownMat(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.9, transparent: true, opacity: 0.45, thickness: 0.01 }));
  const waterMat = ownMat(new THREE.MeshStandardMaterial({ color: 0xbfe3f2, roughness: 0.05, transparent: true, opacity: 0.6 }));
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.12, 20, 1, true), glassMat);
  glass.position.y = 0.06;
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.09, 20), waterMat);
  water.position.y = 0.047;
  g.add(glass, water);
  A._objs.push(g);
  const follow = handFollower(ctx, g, {});
  A.sfx('pour', { volume: 0.4 });
  let sips = 0, last = 0;
  A.hint('Staying hydrated · E — done');
  A.onUpdate((dt, t) => {
    follow.update();
    if (t - last > 2.2) {
      last = t;
      A.pose('drink');
      A.sfx('gulp', { volume: 0.6 });
      sips++;
      water.scale.y = Math.max(0.05, 1 - sips * 0.3);
      A.after(1.1, () => A.pose(A.spec.pose || 'stand'));
      if (sips >= 3) { A.complete(); A.toast('Refreshing glass of water', 'drop'); A.after(1.2, () => A.end()); }
    }
  });
}

// ------------------------------------------------------------------ photo mode
function photo(A) {
  const { ctx } = A;
  const ov = overlay('act-photo');
  ov.root.style.cssText = 'position:fixed;inset:0;pointer-events:none;';
  ov.root.innerHTML = `
    <div style="position:absolute;inset:6vh 6vw;border:1px solid rgba(255,255,255,.35);border-radius:6px"></div>
    <div style="position:absolute;left:33.3%;top:6vh;bottom:6vh;border-left:1px solid rgba(255,255,255,.12)"></div>
    <div style="position:absolute;left:66.6%;top:6vh;bottom:6vh;border-left:1px solid rgba(255,255,255,.12)"></div>
    <div style="position:absolute;top:33.3%;left:6vw;right:6vw;border-top:1px solid rgba(255,255,255,.12)"></div>
    <div style="position:absolute;top:66.6%;left:6vw;right:6vw;border-top:1px solid rgba(255,255,255,.12)"></div>
    <div class="act-photo-count" style="position:absolute;top:calc(6vh + 12px);right:calc(6vw + 14px);display:flex;gap:6px;align-items:center;color:var(--ui-text,#f3efe8);font:500 13px var(--font-ui,system-ui)">${icon('camera', 18)}<span></span></div>`;
  const count = ov.root.querySelector('.act-photo-count span');
  const upd = () => { count.textContent = `${store.photos.length} / 12`; };
  upd();
  ov.show();
  if (!ctx.player?.inVehicle && !ctx.player?.frozen) A.pose('photo');
  A.hint('Space / click — capture · V — camera view · P / Esc — exit');
  function capture() {
    try {
      if (ctx.env?.render) ctx.env.render(0); else ctx.renderer.render(ctx.scene, ctx.camera);
      const src = ctx.renderer.domElement;
      const w = Math.min(1280, src.width);
      const h = Math.round((src.height / src.width) * w);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(src, 0, 0, w, h);
      const dataURL = c.toDataURL('image/jpeg', 0.88);
      store.photos.unshift({ dataURL, time: Date.now() });
      if (store.photos.length > 12) store.photos.length = 12;
      ctx.bus.emit('photo:taken', { dataURL });
      flash();
      A.sfx('camera');
      upd();
      if (!A.completed) A.complete();
      A.toast('Photo saved to the gallery (computer → Photos)', 'camera');
    } catch (err) {
      console.warn('[photo] capture failed', err);
    }
  }
  A.onKey((code) => {
    if (code === 'Space') { capture(); return true; }
    return false;
  });
  const offClick = ctx.bus.on('input:click', ({ button: b, locked, modal }) => { if (b === 0 && locked && !modal) capture(); });
  A.onStop(() => { offClick(); ov.hide(); if (!ctx.player?.inVehicle) A.pose(null); });
}

export default {
  defs: {
    sit: { start: sit },
    relax: { start: relax },
    sleep: { start: sleep },
    changeClothes: { start: changeClothes },
    dressingTable: { start: dressingTable },
    mirror: { start: mirror },
    readBook: { start: readBook },
    organizeBooks: { start: organizeBooks },
    study: { start: study },
    useComputer: { start: useComputer },
    shower: { start: shower },
    bath: { start: bath },
    sink: { start: sink },
    drinkWater: { start: drinkWater },
    photo: { start: photo },
  },
};
