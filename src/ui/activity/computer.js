// Simulated desktop OS: an interactive DOM overlay (Notes, Home Designer,
// Music, Photos, Weather & Time) plus drawScreen() which mirrors the current
// state onto the 3D monitor's CanvasTexture.
import { el, icon, button, createPanel, escapeHtml } from './base.js';
import { buildPlayerUI } from './player.js';
import { rooms, STAGES } from '../../world/zones.js';

const NOTES_KEY = 'adaptive-space-notes';
const APPS = [
  { id: 'notes', name: 'Notes', icon: 'notes', color: '#e8c36a' },
  { id: 'designer', name: 'Home Designer', icon: 'home', color: '#8fb3a6' },
  { id: 'music', name: 'Music', icon: 'music', color: '#e07a6a' },
  { id: 'photos', name: 'Photos', icon: 'image', color: '#7fa7d9' },
  { id: 'weather', name: 'Weather & Time', icon: 'sun', color: '#d6b27c' },
];
const WEATHER = [
  { id: 'sunny', label: 'Sunny', icon: 'sun' }, { id: 'cloudy', label: 'Cloudy', icon: 'cloud' }, { id: 'rain', label: 'Rain', icon: 'rain' },
  { id: 'heavyRain', label: 'Downpour', icon: 'rain' }, { id: 'fog', label: 'Fog', icon: 'fog' }, { id: 'storm', label: 'Storm', icon: 'storm' },
];

function loadNotes() {
  try { return localStorage.getItem(NOTES_KEY) ?? 'Renovation ideas\n\n- Brass pendants over the island\n- Herringbone oak in the study\n- Plant lavender by the pergola\n'; } catch { return ''; }
}
function saveNotes(t) { try { localStorage.setItem(NOTES_KEY, t); } catch { /* storage blocked */ } }

const fmtHour = (h) => { const hh = Math.floor(h) % 24; const mm = Math.floor((h - Math.floor(h)) * 60); return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };

export function openComputer(ctx, { photos, player, onType, onApp, onClose }) {
  const panel = createPanel({ title: 'Atelier OS', kicker: 'Computer', icon: 'monitor', position: 'full', cls: 'act-os', onClose });
  const st = { app: 'designer', notes: loadNotes(), typedAt: 0, photoSel: -1 };
  const body = panel.body;
  body.innerHTML = `<div class="act-os-wall"><div class="act-os-dock"></div><div class="act-os-win"><div class="act-os-bar"><span class="act-os-dots"><i></i><i></i><i></i></span><span class="act-os-wt"></span><span class="act-os-clock"></span></div><div class="act-os-content"></div></div></div>`;
  panel.footer.innerHTML = '<div class="act-keys"><span><kbd>Tab</kbd> switch app</span><span><kbd>Esc</kbd> shut down</span></div>';
  const dock = body.querySelector('.act-os-dock');
  const content = body.querySelector('.act-os-content');
  const wt = body.querySelector('.act-os-wt');
  for (const a of APPS) {
    const b = el('button', 'act-os-app', `<span style="background:${a.color}">${icon(a.icon, 22)}</span><em>${a.name}</em>`);
    b.type = 'button';
    b.addEventListener('click', () => open(a.id));
    dock.appendChild(b);
  }
  let playerUI = null;

  function open(id) {
    st.app = id;
    playerUI?.destroy(); playerUI = null;
    [...dock.children].forEach((b, i) => b.classList.toggle('on', APPS[i].id === id));
    const app = APPS.find((a) => a.id === id);
    wt.textContent = app.name;
    content.innerHTML = '';
    content.className = `act-os-content app-${id}`;
    ctx.audio?.sfx?.('mouseClick', { volume: 0.5 });
    RENDER[id]();
    onApp?.(id);
  }

  const RENDER = {
    notes() {
      const ta = el('textarea', 'act-notes');
      ta.value = st.notes;
      ta.spellcheck = false;
      ta.addEventListener('input', () => { st.notes = ta.value; st.typedAt = performance.now(); saveNotes(ta.value); onType?.(); });
      content.appendChild(ta);
      setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 60);
    },
    designer() {
      const pr = ctx.progress;
      const total = pr?.houseProgress ? pr.houseProgress() : 0;
      const stage = pr?.stage ?? ctx.state.progress.stage;
      const next = STAGES[stage + 1];
      const wrap = el('div', 'act-designer');
      wrap.innerHTML = `
        <div class="act-ring" style="--p:${Math.round(total * 100)}"><b>${Math.round(total * 100)}%</b><span>estate renovated</span></div>
        <div class="act-designer-side">
          <div class="act-kicker">Current stage</div><div class="act-display">${stage}. ${STAGES[stage]?.name || ''}</div>
          <div class="act-step-d">${next ? `Next unlock: <b>${next.name}</b> — renovate every key piece of this stage.` : 'Every area of the estate is unlocked.'}</div>
          <div class="act-step-d">${ctx.state.progress.stats?.renovations || 0} renovations · ${Object.values(ctx.state.progress.activities || {}).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0)} activities enjoyed</div>
        </div>
        <div class="act-rooms"></div>`;
      const list = wrap.querySelector('.act-rooms');
      for (const r of rooms) {
        const p = pr?.roomProgress ? pr.roomProgress(r.id) : 0;
        const locked = pr?.isUnlocked ? !pr.isUnlocked(r.id) : r.stage > stage;
        const row = el('div', `act-room ${locked ? 'locked' : ''}`, `<span class="act-room-n">${r.name}</span><span class="act-bar"><i style="width:${Math.round(p * 100)}%"></i></span><span class="act-room-p">${locked ? `Stage ${r.stage}` : `${Math.round(p * 100)}%`}</span>`);
        list.appendChild(row);
      }
      content.appendChild(wrap);
    },
    music() {
      playerUI = buildPlayerUI(player, { compact: true });
      content.appendChild(playerUI.root);
    },
    photos() {
      if (!photos.length) {
        content.appendChild(el('div', 'act-empty', `${icon('camera', 40)}<div class="act-display">No photos yet</div><div class="act-step-d">Press <kbd>P</kbd> anywhere for photo mode, then Space or click to capture.</div>`));
        return;
      }
      const grid = el('div', 'act-gallery');
      photos.forEach((p, i) => {
        const b = el('button', 'act-thumb');
        b.type = 'button';
        b.style.backgroundImage = `url(${p.dataURL})`;
        b.addEventListener('click', () => view(i));
        grid.appendChild(b);
      });
      content.appendChild(grid);
      function view(i) {
        st.photoSel = i;
        const v = el('div', 'act-photo-view');
        v.innerHTML = `<img alt="Photo ${i + 1}" src="${photos[i].dataURL}"><div class="act-row"></div>`;
        const row = v.querySelector('.act-row');
        const save = el('a', 'act-btn', `${icon('image', 18)}<span>Save image</span>`);
        save.href = photos[i].dataURL;
        save.download = `estate-photo-${i + 1}.jpg`;
        row.append(button('Back', { icon: 'left', onClick: () => { st.photoSel = -1; open('photos'); } }), save);
        content.innerHTML = '';
        content.appendChild(v);
      }
    },
    weather() {
      const env = ctx.env;
      const wrap = el('div', 'act-weather');
      const h = env?.hour ?? ctx.state.env.time ?? 12;
      wrap.innerHTML = `
        <div class="act-display act-big-time">${fmtHour(h)}</div><div class="act-step-d act-phase">${env?.phase || ''}</div>
        <label class="act-slider grow"><span>${icon('moon', 16)}</span><input type="range" min="0" max="23.75" step="0.25" value="${h}"><span>${icon('sun', 16)}</span></label>
        <div class="act-row act-presets"></div>
        <div class="act-section-title">Weather</div><div class="act-wx"></div>`;
      const range = wrap.querySelector('input');
      const time = wrap.querySelector('.act-big-time');
      range.addEventListener('input', () => { const v = +range.value; env?.setTime?.(v); time.textContent = fmtHour(v); });
      const pre = wrap.querySelector('.act-presets');
      for (const [label, hour, ic] of [['Sunrise', 6.5, 'sunset'], ['Morning', 9, 'sun'], ['Noon', 12.5, 'sun'], ['Sunset', 18.6, 'sunset'], ['Night', 22, 'moon']]) {
        pre.appendChild(button(label, { icon: ic, cls: 'act-chip', onClick: () => { env?.setTime?.(hour); range.value = hour; time.textContent = fmtHour(hour); } }));
      }
      const wx = wrap.querySelector('.act-wx');
      for (const w of WEATHER) {
        const b = button(w.label, { icon: w.icon, cls: `act-chip ${env?.weather === w.id ? 'on' : ''}`, onClick: () => { env?.setWeather?.(w.id); [...wx.children].forEach((c) => c.classList.toggle('on', c === b)); } });
        wx.appendChild(b);
      }
      if (!env?.setTime) wrap.appendChild(el('div', 'act-step-d', 'Environment controls are unavailable right now.'));
      content.appendChild(wrap);
    },
  };

  const offKey = ctx.bus.on('input:key', ({ code, event }) => {
    if (!panel.isOpen) return;
    if (code === 'Tab') {
      event?.preventDefault?.();
      const i = APPS.findIndex((a) => a.id === st.app);
      open(APPS[(i + 1) % APPS.length].id);
    }
  });
  const clock = body.querySelector('.act-os-clock');
  const iv = setInterval(() => { clock.textContent = fmtHour(ctx.env?.hour ?? 12); }, 1000);
  clock.textContent = fmtHour(ctx.env?.hour ?? 12);

  open('designer');
  panel.open();

  // ---------------------------------------------------------- 3D screen mirror
  function drawScreen(g, w, h, t) {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#24313a'); bg.addColorStop(1, '#3d3426');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // dock
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, w * 0.08, h);
    APPS.forEach((a, i) => {
      g.fillStyle = a.color;
      g.globalAlpha = a.id === st.app ? 1 : 0.55;
      g.beginPath(); g.roundRect(w * 0.016, h * 0.08 + i * h * 0.14, w * 0.048, w * 0.048, 8); g.fill();
    });
    g.globalAlpha = 1;
    // window
    const x0 = w * 0.11, y0 = h * 0.07, ww = w * 0.86, wh = h * 0.86;
    g.fillStyle = 'rgba(14,16,18,0.92)'; g.beginPath(); g.roundRect(x0, y0, ww, wh, 12); g.fill();
    g.fillStyle = '#e07a6a'; g.beginPath(); g.arc(x0 + 18, y0 + 16, 5, 0, 7); g.fill();
    g.fillStyle = '#d6b27c'; g.beginPath(); g.arc(x0 + 34, y0 + 16, 5, 0, 7); g.fill();
    g.fillStyle = '#8fb3a6'; g.beginPath(); g.arc(x0 + 50, y0 + 16, 5, 0, 7); g.fill();
    g.fillStyle = '#f3efe8'; g.font = '600 15px sans-serif';
    g.fillText(APPS.find((a) => a.id === st.app).name, x0 + 70, y0 + 21);
    const cx = x0 + 24, cy = y0 + 54;
    g.font = '14px sans-serif';
    if (st.app === 'notes') {
      const lines = st.notes.split('\n').slice(-16);
      g.fillStyle = '#f3efe8';
      lines.forEach((l, i) => g.fillText(l.slice(0, 70), cx, cy + i * 20));
      if (Math.floor(t * 2) % 2) { const last = lines[lines.length - 1] || ''; g.fillRect(cx + g.measureText(last.slice(0, 70)).width + 2, cy + (lines.length - 1) * 20 - 13, 2, 16); }
    } else if (st.app === 'designer') {
      const p = ctx.progress?.houseProgress?.() ?? 0;
      g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 12;
      g.beginPath(); g.arc(cx + 80, cy + 90, 60, 0, 7); g.stroke();
      g.strokeStyle = '#d6b27c'; g.beginPath(); g.arc(cx + 80, cy + 90, 60, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); g.stroke();
      g.fillStyle = '#f3efe8'; g.font = '600 26px Georgia, serif'; g.textAlign = 'center'; g.fillText(`${Math.round(p * 100)}%`, cx + 80, cy + 99); g.textAlign = 'left';
      g.font = '13px sans-serif';
      rooms.slice(0, 12).forEach((r, i) => {
        const rp = ctx.progress?.roomProgress?.(r.id) ?? 0;
        const y = cy + i * 22;
        g.fillStyle = '#a59f95'; g.fillText(r.name, cx + 190, y + 4);
        g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(cx + 360, y - 4, 200, 6);
        g.fillStyle = '#8fb3a6'; g.fillRect(cx + 360, y - 4, 200 * rp, 6);
      });
    } else if (st.app === 'music') {
      const tr = player.track;
      g.fillStyle = tr.color; g.beginPath(); g.roundRect(cx, cy, 150, 150, 14); g.fill();
      g.fillStyle = '#f3efe8'; g.font = '600 22px Georgia, serif'; g.fillText(tr.title, cx + 175, cy + 40);
      g.fillStyle = '#a59f95'; g.font = '15px sans-serif'; g.fillText(`${tr.artist} · ${player.playing ? 'Playing' : 'Paused'}`, cx + 175, cy + 66);
      for (let i = 0; i < 30; i++) { const v = player.playing ? 0.3 + 0.7 * Math.abs(Math.sin(t * 3 + i * 0.7)) : 0.05; g.fillStyle = tr.color; g.fillRect(cx + 175 + i * 12, cy + 150 - v * 60, 8, v * 60); }
    } else if (st.app === 'photos') {
      if (!photos.length) { g.fillStyle = '#a59f95'; g.fillText('No photos yet — press P for photo mode', cx, cy + 20); }
      photos.slice(0, 8).forEach((p, i) => {
        if (!p.img) { p.img = new Image(); p.img.src = p.dataURL; }
        if (p.img.complete) g.drawImage(p.img, cx + (i % 4) * 150, cy + Math.floor(i / 4) * 105, 140, 95);
      });
    } else if (st.app === 'weather') {
      g.fillStyle = '#f3efe8'; g.font = '600 64px Georgia, serif'; g.fillText(fmtHour(ctx.env?.hour ?? 12), cx, cy + 70);
      g.fillStyle = '#a59f95'; g.font = '18px sans-serif'; g.fillText(`${ctx.env?.phase || ''} · ${ctx.env?.weather || 'sunny'}`, cx, cy + 105);
    }
    g.fillStyle = '#f3efe8'; g.font = '13px sans-serif'; g.fillText(fmtHour(ctx.env?.hour ?? 12), w - 60, 20);
  }

  return {
    panel,
    get app() { return st.app; },
    get typing() { return performance.now() - st.typedAt < 900; },
    drawScreen,
    destroy() { offKey(); clearInterval(iv); playerUI?.destroy(); },
  };
}
export { escapeHtml };
