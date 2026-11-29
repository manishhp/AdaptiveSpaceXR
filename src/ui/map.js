// Estate map (M): vector floor plans drawn on canvas — ground floor, first
// floor, estate grounds — locked areas hatched, live player marker, activity
// markers, fast travel to unlocked rooms you have already discovered.
import { rooms, outdoor, openings, STAIRS, HOUSE } from '../world/zones.js';
import { h, esc, pct } from './dom.js';
import { icon } from './icons.js';
import { areaPoint, teleport } from './travel.js';

const VIEWS = [
  { id: 'ground', label: 'Ground floor', icon: 'home', level: 0, bounds: { x0: -3, x1: 43, z0: -3, z1: 27 } },
  { id: 'first', label: 'First floor', icon: 'stairs', level: 1, bounds: { x0: -3, x1: 43, z0: -3, z1: 27 } },
  { id: 'estate', label: 'Estate grounds', icon: 'tree', level: null, bounds: { x0: -70, x1: 110, z0: -55, z1: 100 } },
];
const ZONES = ['frontyard', 'garden', 'parking', 'riverside'];
const C = {
  bg: '#101214', grid: 'rgba(255,255,255,0.03)', room: 'rgba(214,178,124,0.10)', roomHover: 'rgba(214,178,124,0.24)',
  roomLine: 'rgba(240,226,200,0.55)', locked: 'rgba(255,255,255,0.035)', hatch: 'rgba(255,255,255,0.09)',
  text: '#f3efe8', muted: '#a59f95', accent: '#d6b27c', water: '#1f3a48', water2: '#28505f', lawn: '#1c2a20', path: '#3a3631',
  player: '#f6e2b8', marker: '#8fb3a6',
};

export function createMap(ctx, ui) {
  const { state, bus } = ctx;
  let view = VIEWS[0];
  let hover = null;
  let hits = [];
  let scale = 1, ox = 0, oy = 0;
  let w = 0, hgt = 0, dpr = 1;
  const visited = () => (state.progress.visited ||= []);

  const markVisited = (id) => { if (id && !visited().includes(id)) { visited().push(id); ctx.requestSave(); } };
  bus.on('room:enter', (p) => markVisited(p?.room?.id || p?.zone?.id));
  bus.on('ui:area', (a) => markVisited(a?.id));

  const el = h('section', { class: 'panel map-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Estate map', tabindex: '-1' });
  el.innerHTML = `
    <header class="map-head">
      <div><p class="eyebrow">Estate map</p><h2 class="display">Riverside Manor</h2></div>
      <nav class="tabs" role="tablist">${VIEWS.map((v) => `<button type="button" class="tab" data-view="${v.id}">${icon(v.icon)}<span>${v.label}</span></button>`).join('')}</nav>
      <button type="button" class="icon-btn map-close" aria-label="Close (Esc)">${icon('close')}</button>
    </header>
    <div class="map-body">
      <canvas class="map-canvas" aria-label="Map"></canvas>
      <aside class="map-info">
        <div class="map-detail"><p class="muted">Hover a room for details. Click a discovered, unlocked room to travel there.</p></div>
        <ul class="map-legend">
          <li><i class="lg lg-open"></i>Unlocked</li><li><i class="lg lg-locked"></i>Locked</li>
          <li><i class="lg lg-you"></i>You</li><li><i class="lg lg-act"></i>Activity</li>
        </ul>
      </aside>
    </div>`;
  const canvas = el.querySelector('canvas');
  const g = canvas.getContext('2d');
  const detail = el.querySelector('.map-detail');
  el.querySelector('.map-close').onclick = () => ui.closePanel(el);
  el.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });

  function setView(id) {
    view = VIEWS.find((v) => v.id === id) || VIEWS[0];
    for (const b of el.querySelectorAll('.tab')) b.classList.toggle('active', b.dataset.view === view.id);
    hover = null;
    showDetail(null);
  }

  let hatch = null;
  function hatchPattern() {
    if (hatch) return hatch;
    const c = document.createElement('canvas');
    c.width = c.height = 10;
    const x = c.getContext('2d');
    x.strokeStyle = C.hatch;
    x.lineWidth = 1.4;
    x.beginPath(); x.moveTo(0, 10); x.lineTo(10, 0); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(8, 12); x.lineTo(12, 8); x.stroke();
    hatch = g.createPattern(c, 'repeat');
    return hatch;
  }

  function layout() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(10, r.width); hgt = Math.max(10, r.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hgt * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr); hatch = null; }
    const b = view.bounds;
    scale = Math.min(w / (b.x1 - b.x0), hgt / (b.z1 - b.z0)) * 0.94;
    ox = (w - (b.x1 - b.x0) * scale) / 2 - b.x0 * scale;
    oy = (hgt - (b.z1 - b.z0) * scale) / 2 - b.z0 * scale;
  }
  const X = (x) => ox + x * scale;
  const Y = (z) => oy + z * scale;

  function areaInfo(id) {
    const P = ctx.progress;
    return {
      unlocked: P ? P.isUnlocked(id) : true,
      progress: P ? P.roomProgress(id) : 0,
      name: P ? P.areaName(id) : id,
      stage: P ? P.stageOf(id) : 1,
      visited: visited().includes(id === 'staircase' ? 'stairhall' : id),
    };
  }

  function rectArea(id, x0, z0, x1, z1, label) {
    const info = areaInfo(id);
    const px = X(x0), py = Y(z0), pw = (x1 - x0) * scale, ph = (z1 - z0) * scale;
    g.fillStyle = info.unlocked ? (hover === id ? C.roomHover : C.room) : C.locked;
    g.fillRect(px, py, pw, ph);
    if (!info.unlocked) { g.fillStyle = hatchPattern(); g.fillRect(px, py, pw, ph); }
    g.strokeStyle = hover === id ? C.accent : C.roomLine;
    g.lineWidth = hover === id ? 2 : 1;
    g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    hits.push({ id, x0: px, y0: py, x1: px + pw, y1: py + ph, ...info });
    if (label !== false && pw > 40 && ph > 26) {
      g.textAlign = 'center';
      g.fillStyle = info.unlocked ? C.text : C.muted;
      const fs = Math.max(10, Math.min(15, pw / 9));
      g.font = `500 ${fs}px "Iowan Old Style", "Palatino Linotype", Georgia, serif`;
      g.fillText(label || info.name, px + pw / 2, py + ph / 2 - (ph > 44 ? 4 : -4));
      if (ph > 44) {
        g.font = `600 ${Math.max(9, fs - 4)}px "SF Pro Text", "Segoe UI", system-ui, sans-serif`;
        g.fillStyle = info.unlocked ? C.accent : C.muted;
        g.fillText(info.unlocked ? pct(info.progress) : `Stage ${info.stage}`, px + pw / 2, py + ph / 2 + 13);
      }
    }
  }

  function drawOpenings(level) {
    g.lineCap = 'round';
    for (const o of openings) {
      if ((o.y0 >= 3.8 ? 1 : 0) !== level) continue;
      if (level === 0 && o.y0 > 3) continue;
      const [axis, vs] = o.wall.split('=');
      const v = Number(vs);
      const a = o.at - o.w / 2, b = o.at + o.w / 2;
      const glass = o.kind === 'window' || o.kind === 'glasswall';
      g.strokeStyle = glass ? 'rgba(143,179,166,0.85)' : C.bg;
      g.lineWidth = glass ? 2.5 : 4;
      g.beginPath();
      if (axis === 'x') { g.moveTo(X(v), Y(a)); g.lineTo(X(v), Y(b)); } else { g.moveTo(X(a), Y(v)); g.lineTo(X(b), Y(v)); }
      g.stroke();
    }
  }

  function drawFloor(level) {
    // house outline
    g.fillStyle = 'rgba(255,255,255,0.02)';
    g.fillRect(X(HOUSE.x0), Y(HOUSE.z0), (HOUSE.x1 - HOUSE.x0) * scale, (HOUSE.z1 - HOUSE.z0) * scale);
    for (const r of rooms) if (r.level === level) rectArea(r.id, r.x0, r.z0, r.x1, r.z1);
    if (level === 1) {
      // open voids over the foyer & stair hall
      g.setLineDash([4, 4]);
      g.strokeStyle = 'rgba(255,255,255,0.18)';
      g.strokeRect(X(16), Y(16), 8 * scale, 8 * scale);
      g.strokeRect(X(16), Y(5), 8 * scale, 8 * scale);
      g.setLineDash([]);
      g.fillStyle = C.muted; g.textAlign = 'center';
      g.font = '600 10px "SF Pro Text", system-ui, sans-serif';
      g.fillText('OPEN TO BELOW', X(20), Y(20.4));
    } else {
      // staircase
      const s = STAIRS;
      g.strokeStyle = 'rgba(214,178,124,0.45)'; g.lineWidth = 1;
      for (const f of [s.main, s.west, s.east]) {
        const n = 10;
        for (let i = 0; i <= n; i++) { const z = f.zFrom + (f.zTo - f.zFrom) * (i / n); g.beginPath(); g.moveTo(X(f.x0), Y(z)); g.lineTo(X(f.x1), Y(z)); g.stroke(); }
      }
      rectArea('staircase', s.main.x0, s.main.zTo, s.main.x1, s.main.zFrom, false);
    }
    g.strokeStyle = 'rgba(240,226,200,0.8)'; g.lineWidth = 3;
    g.strokeRect(X(HOUSE.x0), Y(HOUSE.z0), (HOUSE.x1 - HOUSE.x0) * scale, (HOUSE.z1 - HOUSE.z0) * scale);
    drawOpenings(level);
  }

  function drawEstate() {
    const o = outdoor;
    for (const id of ZONES) { const z = o[id]; rectArea(id, z.x0, Math.max(z.z0, view.bounds.z0), z.x1, Math.min(z.z1, view.bounds.z1), false); }
    // river
    const r = o.river;
    const grd = g.createLinearGradient(0, Y(r.zCenter - r.halfWidth), 0, Y(r.zCenter + r.halfWidth));
    grd.addColorStop(0, C.water); grd.addColorStop(0.5, C.water2); grd.addColorStop(1, C.water);
    g.fillStyle = grd;
    g.fillRect(X(view.bounds.x0), Y(r.zCenter - r.halfWidth), (view.bounds.x1 - view.bounds.x0) * scale, r.halfWidth * 2 * scale);
    // dock
    g.fillStyle = '#6b5640';
    g.fillRect(X(o.dock.x0), Y(o.dock.z0), (o.dock.x1 - o.dock.x0) * scale, (o.dock.z1 - o.dock.z0) * scale);
    // driveway, turning circle, fountain, parking
    g.fillStyle = C.path;
    g.fillRect(X(o.driveway.x0), Y(o.driveway.z0), (o.driveway.x1 - o.driveway.x0) * scale, (o.driveway.z1 - o.driveway.z0) * scale);
    g.beginPath(); g.arc(X(o.turningCircle.x), Y(o.turningCircle.z), o.turningCircle.r * scale, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.water2;
    g.beginPath(); g.arc(X(o.fountain.x), Y(o.fountain.z), o.fountain.r * scale, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(58,54,49,0.85)';
    g.fillRect(X(o.parkingLot.x0), Y(o.parkingLot.z0), (o.parkingLot.x1 - o.parkingLot.x0) * scale, (o.parkingLot.z1 - o.parkingLot.z0) * scale);
    // house
    g.fillStyle = 'rgba(214,178,124,0.22)';
    g.fillRect(X(HOUSE.x0), Y(HOUSE.z0), (HOUSE.x1 - HOUSE.x0) * scale, (HOUSE.z1 - HOUSE.z0) * scale);
    g.strokeStyle = C.accent; g.lineWidth = 1.5;
    g.strokeRect(X(HOUSE.x0), Y(HOUSE.z0), (HOUSE.x1 - HOUSE.x0) * scale, (HOUSE.z1 - HOUSE.z0) * scale);
    hits.push({ id: 'house', x0: X(HOUSE.x0), y0: Y(HOUSE.z0), x1: X(HOUSE.x1), y1: Y(HOUSE.z1), unlocked: true, house: true, name: 'The Mansion' });
    // labels
    g.textAlign = 'center';
    g.font = '500 14px "Iowan Old Style", "Palatino Linotype", Georgia, serif';
    const label = (t, x, z, col = C.text) => { g.fillStyle = col; g.fillText(t, X(x), Y(z)); };
    label('The Mansion', 20, 12.6, C.text);
    for (const [id, x, z] of [['frontyard', 20, 70], ['garden', -35, 70], ['parking', 75, 62], ['riverside', 70, -14]]) {
      const info = areaInfo(id);
      label(info.name, x, z, info.unlocked ? C.text : C.muted);
      g.font = '600 10px "SF Pro Text", system-ui, sans-serif';
      label(info.unlocked ? pct(info.progress) : `Stage ${info.stage}`, x, z + 5.5, info.unlocked ? C.accent : C.muted);
      g.font = '500 14px "Iowan Old Style", "Palatino Linotype", Georgia, serif';
    }
    g.font = 'italic 12px "Iowan Old Style", Georgia, serif';
    label('River', -50, r.zCenter + 1, '#9ec3cf');
  }

  function drawMarkers() {
    const slots = ctx.slots || [];
    for (const s of slots) {
      if (!s.interact?.length || s.x == null) continue;
      const lvl = (s.y ?? 0) >= 3 ? 1 : 0;
      if (view.level != null && lvl !== view.level) continue;
      if (view.level == null && s.x >= HOUSE.x0 && s.x <= HOUSE.x1 && s.z >= HOUSE.z0 && s.z <= HOUSE.z1) continue;
      const active = state.progress.selections[s.id] != null || s.damagedInteract;
      if (!active) continue;
      const x = X(s.x), y = Y(s.z);
      g.fillStyle = C.marker;
      g.beginPath(); g.arc(x, y, 3.2, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(16,18,20,0.9)'; g.lineWidth = 1; g.stroke();
      hits.push({ id: `act:${s.id}`, marker: true, x0: x - 5, y0: y - 5, x1: x + 5, y1: y + 5, name: s.interact.map((a) => a.label).join(' · '), slot: s });
    }
  }

  function drawPlayer() {
    const p = ctx.player?.position || (ctx.state.player && { x: state.player.x, y: state.player.y, z: state.player.z });
    if (!p) return;
    const lvl = ctx.player?.level ?? (p.y > 3.4 ? 1 : 0);
    const inHouse = p.x >= HOUSE.x0 && p.x <= HOUSE.x1 && p.z >= HOUSE.z0 && p.z <= HOUSE.z1;
    if (view.level != null && (lvl !== view.level || !inHouse)) return;
    const x = X(p.x), y = Y(p.z);
    const hd = ctx.player?.heading ?? (state.player.yaw ?? 0) + Math.PI;
    const dx = Math.sin(hd), dz = Math.cos(hd);
    const t = performance.now() / 1000;
    g.fillStyle = `rgba(246,226,184,${0.18 + 0.1 * Math.sin(t * 3)})`;
    g.beginPath(); g.arc(x, y, 14 + 3 * Math.sin(t * 3), 0, Math.PI * 2); g.fill();
    g.save();
    g.translate(x, y);
    g.rotate(Math.atan2(dz, dx) + Math.PI / 2);
    g.fillStyle = C.player; g.strokeStyle = '#1a1611'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(0, 3.5); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  function draw() {
    layout();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);
    g.fillStyle = C.bg;
    g.fillRect(0, 0, w, hgt);
    g.strokeStyle = C.grid; g.lineWidth = 1;
    const step = view.level == null ? 10 : 2;
    for (let x = Math.ceil(view.bounds.x0 / step) * step; x <= view.bounds.x1; x += step) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), hgt); g.stroke(); }
    for (let z = Math.ceil(view.bounds.z0 / step) * step; z <= view.bounds.z1; z += step) { g.beginPath(); g.moveTo(0, Y(z)); g.lineTo(w, Y(z)); g.stroke(); }
    hits = [];
    if (view.level == null) drawEstate(); else drawFloor(view.level);
    drawMarkers();
    drawPlayer();
    // compass
    g.save(); g.translate(w - 28, 28);
    g.strokeStyle = C.muted; g.fillStyle = C.accent; g.lineWidth = 1;
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(0, -11); g.lineTo(4, 0); g.lineTo(-4, 0); g.closePath(); g.fill();
    g.fillStyle = C.text; g.font = '600 9px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('N', 0, -18);
    g.restore();
  }

  function hitAt(e) {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    for (let i = hits.length - 1; i >= 0; i--) { const t = hits[i]; if (x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1) return t; }
    return null;
  }

  function showDetail(t) {
    if (!t) { detail.innerHTML = '<p class="muted">Hover a room for details. Click a discovered, unlocked room to travel there.</p>'; return; }
    if (t.marker) { detail.innerHTML = `<p class="eyebrow">Activity</p><h3 class="display">${esc(t.slot.label || '')}</h3><p>${esc(t.name)}</p>`; return; }
    if (t.house) { detail.innerHTML = '<p class="eyebrow">Riverside Manor</p><h3 class="display">The Mansion</h3><p class="muted">Open the floor tabs to see each room.</p><button type="button" class="btn ghost small" data-goto="ground">View ground floor</button>'; return; }
    const blurb = rooms.find((r) => r.id === t.id)?.blurb || '';
    const travel = t.unlocked && t.visited;
    detail.innerHTML = `<p class="eyebrow">Stage ${t.stage} · ${t.unlocked ? 'Unlocked' : 'Locked'}</p><h3 class="display">${esc(t.name)}</h3>
      <p class="muted">${esc(blurb)}</p>
      ${t.unlocked ? `<div class="bar"><i style="width:${t.progress * 100}%"></i></div><p class="small-meta">${pct(t.progress)} restored</p>` : `<p class="locked-note">${icon('lock')}Unlocks at stage ${t.stage}</p>`}
      ${t.unlocked ? (travel ? `<button type="button" class="btn primary small" data-travel="${esc(t.id)}">${icon('pin')}<span>Travel here</span></button>` : '<p class="small-meta">Discover this area on foot to enable fast travel.</p>') : ''}`;
  }

  function travelTo(id) {
    const info = areaInfo(id);
    if (!info.unlocked) { ui.toast({ text: `${info.name} unlocks at stage ${info.stage}`, icon: 'lock' }); return; }
    if (!info.visited) { ui.toast({ text: `Discover ${info.name} on foot first`, icon: 'compass' }); return; }
    if (ctx.player?.inVehicle) { ui.toast({ text: 'Leave the vehicle to fast travel', icon: 'car' }); return; }
    ui.closePanel(el);
    teleport(ctx, areaPoint(ctx, id === 'staircase' ? 'stairhall' : id), () => ui.toast({ text: `Arrived at ${info.name}`, icon: 'pin' }));
  }

  canvas.addEventListener('pointermove', (e) => {
    const t = hitAt(e);
    const id = t?.id || null;
    canvas.style.cursor = t && !t.marker && t.unlocked && (t.visited || t.house) ? 'pointer' : 'default';
    if (id !== hover) { hover = id; showDetail(t); }
  });
  canvas.addEventListener('pointerleave', () => { hover = null; });
  canvas.addEventListener('click', (e) => {
    const t = hitAt(e);
    if (!t || t.marker) return;
    if (t.house) { setView('ground'); return; }
    travelTo(t.id);
  });
  detail.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.travel) travelTo(b.dataset.travel);
    if (b.dataset.goto) setView(b.dataset.goto);
  });

  let acc = 0;
  return {
    el,
    open() {
      const p = ctx.player?.position;
      const inHouse = p && p.x >= HOUSE.x0 && p.x <= HOUSE.x1 && p.z >= HOUSE.z0 && p.z <= HOUSE.z1;
      setView(!p || !inHouse ? 'estate' : (ctx.player.level ?? (p.y > 3.4 ? 1 : 0)) ? 'first' : 'ground');
      ui.openPanel(el);
      requestAnimationFrame(draw);
    },
    update(dt) {
      if (!ui.isOpen(el)) return;
      acc += dt;
      if (acc < 1 / 30) return;
      acc = 0;
      draw();
    },
  };
}
