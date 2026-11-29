// House menu (Tab): Progress, Rooms (slot list -> fly there & renovate),
// Tasks & rewards, Themes, Save / Load / Reset.
import { h, esc, pct, ring } from './dom.js';
import { icon } from './icons.js';
import { slotPoint, teleport } from './travel.js';
import { hasSave, loadGame, resetGame } from '../core/state.js';

export const THEMES = [
  { id: 'classic', name: 'Classic Heritage', text: 'Carved walnut, tufted velvet, marble and brass — timeless country-house grandeur.', palette: ['#5b3a29', '#c9a46a', '#efe6d6', '#2f4a3a'] },
  { id: 'modern', name: 'Modern Urban', text: 'Clean lines, matte black steel, smoked glass and bold accents.', palette: ['#1d1f22', '#8a8f96', '#e8e6e1', '#c45a3b'] },
  { id: 'minimal', name: 'Quiet Minimal', text: 'Pale oak, linen and plaster. Calm, airy, nothing superfluous.', palette: ['#f2efe9', '#d9d3c7', '#a8a295', '#3c3a36'] },
  { id: 'warm', name: 'Warm Retreat', text: 'Terracotta, teak, bouclé and soft lamplight for cosy evenings.', palette: ['#8a4b2d', '#d79b63', '#f1dcc0', '#6b7a4f'] },
  { id: 'contemporary', name: 'Contemporary Luxe', text: 'Sculptural forms, onyx, champagne metal and gallery lighting.', palette: ['#14161a', '#d6b27c', '#6f7f86', '#ece7df'] },
];

const TABS = [
  ['progress', 'Progress', 'layers'], ['rooms', 'Rooms', 'home'], ['tasks', 'Tasks & rewards', 'list'],
  ['themes', 'Themes', 'palette'], ['save', 'Save', 'save'],
];

const fmtTime = (s) => { const m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

export function createHouseMenu(ctx, ui) {
  const { state, bus } = ctx;
  let tab = 'progress';
  let roomSel = null;
  let lastSaved = null;
  bus.on('game:saved', () => { lastSaved = new Date(); if (ui.isOpen(el)) render(); });

  const el = h('section', { class: 'panel house-menu', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'House menu', tabindex: '-1' });
  el.innerHTML = `
    <header class="hm-head">
      <div><p class="eyebrow">Luxury Dream House</p><h2 class="display">Restoration</h2></div>
      <nav class="tabs" role="tablist">${TABS.map(([id, label, ic]) => `<button type="button" role="tab" class="tab" data-tab="${id}">${icon(ic)}<span>${label}</span></button>`).join('')}</nav>
      <button type="button" class="icon-btn hm-close" aria-label="Close (Esc)">${icon('close')}</button>
    </header>
    <div class="hm-body"></div>`;
  const body = el.querySelector('.hm-body');
  el.querySelector('.hm-close').onclick = () => ui.closePanel(el);
  el.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if (!e.target.closest?.('.tabs')) return;
    const i = TABS.findIndex((t) => t[0] === tab);
    setTab(TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0]);
    el.querySelector(`.tab[data-tab=${tab}]`).focus();
  });

  function setTab(t) {
    tab = t;
    for (const b of el.querySelectorAll('.tab')) { b.classList.toggle('active', b.dataset.tab === t); b.setAttribute('aria-selected', String(b.dataset.tab === t)); }
    render();
  }

  // ------------------------------------------------------------ progress
  function renderProgress() {
    const P = ctx.progress;
    const c = P.counts();
    const hp = P.houseProgress();
    const tasks = ctx.tasks.list();
    const open = tasks.filter((t) => !t.done);
    const unlockedAreas = P.areas.filter((a) => P.isUnlocked(a.id));
    body.innerHTML = `
      <div class="prog-grid">
        <div class="prog-hero card">
          <div class="big-ring">${ring(hp)}<div><b>${pct(hp)}</b><span>restored</span></div></div>
          <div class="hero-stats">
            <div><b>${c.done}<small>/${c.total}</small></b><span>pieces renovated</span></div>
            <div><b>${P.stage}<small>/14</small></b><span>stage · ${esc(P.stageName(P.stage))}</span></div>
            <div><b>${unlockedAreas.length}<small>/${P.areas.length}</small></b><span>areas open</span></div>
            <div><b>${tasks.length - open.length}<small>/${tasks.length}</small></b><span>tasks done</span></div>
            <div><b>${fmtTime(state.progress.stats.playSeconds || 0)}</b><span>time at the estate</span></div>
          </div>
        </div>
        <div class="card">
          <h3 class="card-title">${icon('home')}Rooms & areas</h3>
          <ul class="bars">${P.areas.map((a) => {
            const un = P.isUnlocked(a.id); const p = P.roomProgress(a.id); const n = P.roomCounts(a.id);
            return `<li class="${un ? '' : 'locked'}"><span class="bar-label">${un ? '' : icon('lock', 'ico-inline')}${esc(a.name)}</span><span class="bar"><i style="width:${p * 100}%"></i></span><span class="bar-val">${n.total ? pct(p) : '—'}</span></li>`;
          }).join('')}</ul>
        </div>
        <div class="card">
          <h3 class="card-title">${icon('flag')}Stages</h3>
          <ol class="stages">${P.stages.slice(1).map((s) => {
            const st = s.id < P.stage ? 'done' : s.id === P.stage ? 'current' : 'locked';
            const sp = P.stageProgress(s.id);
            return `<li class="stage ${st}"><span class="stage-num">${st === 'done' ? icon('check') : st === 'locked' ? icon('lock') : s.id}</span><span class="stage-name">${esc(s.name)}</span>${st === 'current' ? `<span class="bar small"><i style="width:${sp * 100}%"></i></span>` : `<span class="stage-state">${st === 'done' ? 'Unlocked' : 'Locked'}</span>`}</li>`;
          }).join('')}</ol>
        </div>
        <div class="card">
          <h3 class="card-title">${icon('list')}Next up</h3>
          <ul class="mini-tasks">${P.remainingKeys().slice(0, 4).map((s) => `<li><button type="button" class="link-btn" data-slot="${esc(s.id)}">${icon('hammer')}<span>${esc(s.label || s.category)}</span><em>${esc(P.areaName(s.room))}</em></button></li>`).join('')}
          ${open.slice(0, 5).map((t) => `<li class="muted-row">${icon(t.kind === 'life' ? (t.icon || 'star') : 'flag')}<span>${esc(t.title)}</span></li>`).join('')}</ul>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------ rooms
  function renderRooms() {
    const P = ctx.progress;
    const areas = P.areas.filter((a) => P.slotsIn(a.id).length);
    if (!roomSel || !areas.some((a) => a.id === roomSel)) {
      const here = ctx.player?.room?.id || ctx.player?.zone?.id;
      roomSel = areas.find((a) => a.id === here)?.id || areas.find((a) => P.isUnlocked(a.id))?.id || areas[0]?.id || null;
    }
    const area = areas.find((a) => a.id === roomSel);
    const list = area ? P.slotsIn(area.id) : [];
    const unlocked = area && P.isUnlocked(area.id);
    body.innerHTML = `
      <div class="rooms-layout">
        <ul class="room-list" role="listbox" aria-label="Areas">${areas.map((a) => {
          const un = P.isUnlocked(a.id); const p = P.roomProgress(a.id);
          return `<li><button type="button" class="room-item ${a.id === roomSel ? 'active' : ''} ${un ? '' : 'locked'}" data-room="${esc(a.id)}"><span class="ri-name">${un ? '' : icon('lock', 'ico-inline')}${esc(a.name)}</span><span class="ri-meta">Stage ${a.stage} · ${pct(p)}</span><span class="bar small"><i style="width:${p * 100}%"></i></span></button></li>`;
        }).join('')}</ul>
        <div class="slot-pane">
          ${area ? `<div class="slot-pane-head"><div><p class="eyebrow">Stage ${area.stage} · ${esc(P.stageName(area.stage))}</p><h3 class="display">${esc(area.name)}</h3><p class="muted">${esc(area.blurb || '')}</p></div><div class="slot-pane-pct">${ring(P.roomProgress(area.id))}<b>${pct(P.roomProgress(area.id))}</b></div></div>` : '<p class="muted">No renovation pieces yet.</p>'}
          ${area && !unlocked ? `<p class="locked-note">${icon('lock')}Complete stage ${area.stage - 1} (${esc(P.stageName(area.stage - 1))}) to unlock this area.</p>` : ''}
          <ul class="slot-list">${list.map((s) => {
            const cat = ctx.catalog[s.category];
            const sel = state.progress.selections[s.id];
            const opt = sel != null ? cat?.options?.[sel] : null;
            const can = P.canRenovate(s) && !!cat;
            return `<li><button type="button" class="slot-item ${opt ? 'done' : 'damaged'}" data-slot="${esc(s.id)}" ${can ? '' : 'disabled'}>
              <span class="si-status">${opt ? icon('check') : can ? icon('hammer') : icon('lock')}</span>
              <span class="si-text"><b>${esc(s.label || cat?.label || s.category)}${s.key ? '<i class="key-badge" title="Key piece for the next stage">Key</i>' : ''}</b><em>${opt ? esc(opt.name) : cat ? 'Damaged — needs restoring' : 'Coming soon'}</em></span>
              ${opt?.colorHex ? `<i class="swatch" style="--sw:${esc(opt.colorHex)}"></i>` : ''}
              <span class="si-go">${can ? `${opt ? 'Redesign' : 'Restore'}${icon('arrowRight')}` : ''}</span></button></li>`;
          }).join('')}</ul>
        </div>
      </div>`;
  }

  // ------------------------------------------------------------ tasks
  function renderTasks() {
    const tasks = ctx.tasks.list();
    const reno = tasks.filter((t) => t.kind === 'reno');
    const life = tasks.filter((t) => t.kind === 'life');
    const rewards = Object.entries(ctx.tasks.allRewards);
    const row = (t) => `<li class="task ${t.done ? 'done' : ''}"><span class="task-check">${t.done ? icon('check') : icon(t.kind === 'life' ? (t.icon || 'star') : 'flag')}</span><span class="task-text"><b>${esc(t.title)}</b><em>${esc(t.desc)}</em></span>${t.rewardInfo ? `<span class="task-reward" title="Reward: ${esc(t.rewardInfo.label)}">${icon(t.rewardInfo.kind === 'car' ? 'car' : t.rewardInfo.kind === 'outfit' ? 'shirt' : 'trophy')}</span>` : ''}</li>`;
    body.innerHTML = `
      <div class="tasks-layout">
        <div class="card"><h3 class="card-title">${icon('hammer')}Renovation <small>${reno.filter((t) => t.done).length}/${reno.length}</small></h3><ul class="task-list">${reno.map(row).join('')}</ul></div>
        <div class="card"><h3 class="card-title">${icon('sparkle')}Lifestyle <small>${life.filter((t) => t.done).length}/${life.length}</small></h3><ul class="task-list">${life.map(row).join('')}</ul></div>
        <div class="card rewards-card"><h3 class="card-title">${icon('trophy')}Rewards <small>${ctx.tasks.rewards().length}/${rewards.length}</small></h3>
          <ul class="reward-grid">${rewards.map(([id, r]) => {
            const got = ctx.tasks.hasReward(id); const t = ctx.tasks.taskForReward(id);
            return `<li class="reward ${got ? 'got' : ''}" title="${esc(got ? r.desc : `Complete: ${t?.title || 'a task'}`)}"><span class="reward-ico">${got ? icon(r.kind === 'car' ? 'car' : r.kind === 'outfit' ? 'shirt' : 'trophy') : icon('lock')}</span><b>${esc(got ? r.label : r.kind === 'car' ? 'Locked car' : r.kind === 'outfit' ? 'Locked outfit' : 'Locked keepsake')}</b><em>${esc(got ? r.desc : t?.title || '')}</em></li>`;
          }).join('')}</ul></div>
      </div>`;
  }

  // ------------------------------------------------------------ themes
  function renderThemes() {
    const cur = state.progress.theme;
    body.innerHTML = `
      <p class="lead-text">Choose a house theme. Designs that match it get a <span class="badge badge-theme inline">${icon('star')}Theme pick</span> badge in the renovation panel — you can still pick anything you like.</p>
      <div class="theme-grid" role="radiogroup">${THEMES.map((t) => `
        <button type="button" role="radio" aria-checked="${t.id === cur}" class="theme-card ${t.id === cur ? 'selected' : ''}" data-theme="${t.id}">
          <span class="theme-swatches">${t.palette.map((c) => `<i style="background:${c}"></i>`).join('')}</span>
          <b class="display">${esc(t.name)}</b><em>${esc(t.text)}</em>
          <span class="card-check">${icon('check')}</span></button>`).join('')}</div>
      ${cur ? '<button type="button" class="btn ghost theme-clear">Clear theme</button>' : ''}`;
  }

  // ------------------------------------------------------------ save
  function renderSave() {
    body.innerHTML = `
      <div class="save-grid">
        <div class="card save-card"><span class="save-ico">${icon('save')}</span><h3 class="display">Save progress</h3><p class="muted">The estate saves automatically after every renovation.${lastSaved ? ` Last saved ${lastSaved.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` : ''}</p><button type="button" class="btn primary act-save">${icon('save')}<span>Save now</span></button></div>
        <div class="card save-card"><span class="save-ico">${icon('folder')}</span><h3 class="display">Load last save</h3><p class="muted">Return to the most recently saved state of the house.</p><button type="button" class="btn ghost act-load" ${hasSave() ? '' : 'disabled'}>${icon('folder')}<span>Load</span></button></div>
        <div class="card save-card danger"><span class="save-ico">${icon('reset')}</span><h3 class="display">Reset the estate</h3><p class="muted">Erase renovation progress, tasks and rewards and start again.</p><button type="button" class="btn danger act-reset">${icon('reset')}<span>Reset</span></button></div>
      </div>`;
  }

  function render() {
    if (!ctx.progress) { body.innerHTML = '<p class="muted">Renovation data is unavailable.</p>'; return; }
    ({ progress: renderProgress, rooms: renderRooms, tasks: renderTasks, themes: renderThemes, save: renderSave })[tab]();
  }

  function flyTo(slotId) {
    const slot = ctx.furniture?.slot(slotId);
    if (!slot) return;
    if (!ctx.progress.canRenovate(slot)) { ui.toast({ text: `Unlocks with stage ${slot.stage}`, icon: 'lock' }); return; }
    ui.closePanel(el);
    if (ctx.player?.inVehicle) { ctx.renovation.open(slotId); return; }
    const p = slotPoint(ctx, slot);
    teleport(ctx, p, () => setTimeout(() => ctx.renovation.open(slotId), 60));
  }

  body.addEventListener('click', async (e) => {
    const t = e.target.closest('button');
    if (!t || t.disabled) return;
    if (t.dataset.room) { roomSel = t.dataset.room; renderRooms(); return; }
    if (t.dataset.slot) { flyTo(t.dataset.slot); return; }
    if (t.dataset.theme) {
      state.progress.theme = t.dataset.theme;
      ctx.requestSave();
      bus.emit('theme:changed', state.progress.theme);
      ui.toast({ text: `${THEMES.find((x) => x.id === t.dataset.theme).name} theme selected`, icon: 'palette' });
      renderThemes();
      return;
    }
    if (t.classList.contains('theme-clear')) { state.progress.theme = null; ctx.requestSave(); bus.emit('theme:changed', null); renderThemes(); return; }
    if (t.classList.contains('act-save')) { ctx.saveNow(); ui.toast({ text: 'Progress saved', icon: 'save' }); renderSave(); return; }
    if (t.classList.contains('act-load')) {
      if (await ui.confirm('Reload the last save? Changes since then are lost.', { title: 'Load saved game?', ok: 'Load' })) { loadGame(); ui.toast({ text: 'Saved game loaded', icon: 'folder' }); render(); }
      return;
    }
    if (t.classList.contains('act-reset')) {
      if (await ui.confirm('All renovation progress, tasks and rewards will be erased. Settings are kept.', { title: 'Reset the estate?', ok: 'Reset everything', danger: true })) {
        resetGame();
        ui.toast({ text: 'The estate has been reset', icon: 'reset' });
        render();
      }
    }
  });

  return {
    el,
    open(t) {
      if (t) tab = t;
      setTab(tab);
      ui.openPanel(el);
      requestAnimationFrame(() => el.querySelector('.tab.active')?.focus({ preventScroll: true }));
    },
    close: () => ui.closePanel(el),
  };
}
