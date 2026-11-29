// In-game HUD: room card with completion, house ring + stage, objective,
// interaction prompt key-caps, hint line, crosshair, quick buttons, time &
// weather indicator, control guide.
import { roomAt, zoneAt } from '../world/zones.js';
import { esc, pct, fmtHour, phaseOf, setRing, ring } from './dom.js';
import { icon, WEATHER_ICON } from './icons.js';

const PHASE_LABEL = { dawn: 'Dawn', morning: 'Morning', noon: 'Midday', afternoon: 'Afternoon', sunset: 'Sunset', evening: 'Evening', night: 'Night' };
const WEATHER_LABEL = { sunny: 'Clear', cloudy: 'Cloudy', rain: 'Rain', heavyRain: 'Downpour', fog: 'Fog', storm: 'Storm' };

export function createHud(ctx, ui) {
  const { bus, state, settings } = ctx;
  const root = document.getElementById('hud');
  root.innerHTML = `
    <div class="hud-room glass" aria-live="polite">
      <p class="eyebrow hud-room-eyebrow"></p>
      <h2 class="display hud-room-name">The Estate</h2>
      <div class="hud-room-bar"><i></i></div>
      <p class="hud-room-meta"></p>
    </div>
    <div class="hud-objective glass"><span class="obj-icon">${icon('flag')}</span><div><p class="eyebrow">Objective</p><p class="obj-text"></p></div></div>
    <div class="hud-top-right">
      <div class="hud-env glass" title="Time & weather (T)"><span class="env-icon"></span><span class="env-time">--:--</span><span class="env-label"></span></div>
      <button type="button" class="hud-house glass" title="House menu (Tab)" aria-label="House renovation progress">
        ${ring(0, 'hud-ring')}<span class="hud-house-pct">0%</span>
        <span class="hud-house-text"><span class="eyebrow">Stage <b class="hud-stage">1</b> / 14</span><span class="hud-stage-name"></span></span>
      </button>
    </div>
    <nav class="hud-buttons glass" aria-label="Quick actions">
      <button type="button" data-act="menu" title="House menu (Tab)">${icon('grid')}</button>
      <button type="button" data-act="map" title="Map (M)">${icon('map')}</button>
      <button type="button" data-act="time" title="Time & weather (T)">${icon('clock')}</button>
      <button type="button" data-act="wardrobe" title="Wardrobe (K)">${icon('hanger')}</button>
      <button type="button" data-act="view" title="Camera view (V)" class="view-btn">${icon('view')}<span class="view-label">3rd</span></button>
      <button type="button" data-act="mute" title="Mute (N)" class="mute-btn"></button>
      <button type="button" data-act="pause" title="Pause menu (Esc)">${icon('pause')}</button>
    </nav>
    <div class="hud-guide glass">
      <button type="button" class="guide-close" aria-label="Hide control guide">${icon('close')}</button>
      <dl>
        <div><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></dt><dd>Move</dd></div>
        <div><dt><kbd>E</kbd></dt><dd>Interact</dd></div>
        <div><dt><kbd>R</kbd> / click</dt><dd>Renovate</dd></div>
        <div><dt><kbd>Tab</kbd></dt><dd>House menu</dd></div>
        <div><dt><kbd>M</kbd></dt><dd>Map</dd></div>
        <div><dt><kbd>V</kbd></dt><dd>Camera</dd></div>
        <div><dt><kbd>T</kbd> <kbd>K</kbd></dt><dd>Time · Wardrobe</dd></div>
      </dl>
    </div>
    <div class="crosshair" aria-hidden="true"></div>
    <div class="hud-bottom">
      <p class="hud-hint" hidden></p>
      <div class="hud-prompt" hidden></div>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const roomName = $('.hud-room-name'), roomEyebrow = $('.hud-room-eyebrow'), roomBar = $('.hud-room-bar i'), roomMeta = $('.hud-room-meta');
  const promptEl = $('.hud-prompt'), hintEl = $('.hud-hint'), objText = $('.obj-text');
  const cross = $('.crosshair'), guide = $('.hud-guide');

  let area = null; // { id, name, stage }
  function setArea(room, zone) {
    const r = room || zone || null;
    const id = r?.id || null;
    if (area?.id === id && area) return refreshArea();
    area = r ? { id, name: r.name, stage: ctx.progress?.stageOf(id) ?? r.stage ?? 1, blurb: r.blurb || '' } : null;
    const box = $('.hud-room');
    box.classList.remove('pulse');
    void box.offsetWidth;
    box.classList.add('pulse');
    refreshArea();
    bus.emit('ui:area', area);
  }
  function refreshArea() {
    if (!area) {
      roomName.textContent = 'The Estate';
      roomEyebrow.textContent = 'Luxury Dream House';
      roomBar.style.width = `${(ctx.progress?.houseProgress() || 0) * 100}%`;
      roomMeta.textContent = 'Explore the grounds';
      return;
    }
    const prog = ctx.progress;
    const unlocked = prog ? prog.isUnlocked(area.id) : true;
    const c = prog?.roomCounts(area.id) || { done: 0, total: 0 };
    const p = c.total ? c.done / c.total : 0;
    roomName.textContent = area.name;
    roomEyebrow.innerHTML = unlocked ? `Stage ${area.stage}` : `${icon('lock', 'ico-inline')}Locked · stage ${area.stage}`;
    roomBar.style.width = `${p * 100}%`;
    roomMeta.textContent = c.total ? `${pct(p)} restored · ${c.done}/${c.total} pieces` : (area.blurb || '');
  }

  function refreshHouse() {
    const prog = ctx.progress;
    if (!prog) return;
    const hp = prog.houseProgress();
    setRing($('.hud-ring'), hp);
    $('.hud-house-pct').textContent = pct(hp);
    $('.hud-stage').textContent = prog.stage;
    $('.hud-stage-name').textContent = prog.stageName(prog.stage);
    const rem = prog.remainingKeys();
    const keys = prog.keySlots(prog.stage);
    if (prog.stage >= prog.lastStage && !rem.length) objText.textContent = prog.houseProgress() >= 1 ? 'The dream house is complete. Enjoy your estate.' : 'Every area is open — finish restoring the estate.';
    else if (rem.length) {
      const next = rem[0];
      objText.innerHTML = `Restore the ${esc(ctx.progress.stageName(prog.stage))}: <b>${esc(next.label || next.category)}</b> <span class="muted">(${keys.length - rem.length}/${keys.length})</span>`;
    } else objText.textContent = `Explore the ${prog.stageName(prog.stage)}`;
    refreshArea();
  }

  // ---------------------------------------------------------- prompt / hint
  let prompt = null;
  function renderPrompt(p) {
    prompt = p;
    if (!p || !p.actions?.length || ctx.input.modal > 0) { promptEl.classList.remove('show'); promptEl.hidden = !p; if (!p) promptEl.innerHTML = ''; return; }
    promptEl.hidden = false;
    promptEl.innerHTML = (p.title ? `<span class="prompt-title">${esc(p.title)}</span>` : '')
      + p.actions.map((a) => `<span class="prompt-action ${a.disabled ? 'disabled' : ''}"><kbd>${esc(a.key)}</kbd><span>${esc(a.label)}</span>${a.hint ? `<em>${esc(a.hint)}</em>` : ''}</span>`).join('');
    requestAnimationFrame(() => promptEl.classList.add('show'));
  }
  bus.on('prompt', renderPrompt);
  bus.on('input:modal', () => renderPrompt(prompt));
  bus.on('hud:hint', (t) => {
    if (t) { hintEl.textContent = t; hintEl.hidden = false; requestAnimationFrame(() => hintEl.classList.add('show')); } else { hintEl.classList.remove('show'); hintEl.hidden = true; }
  });

  // ---------------------------------------------------------- buttons
  function refreshButtons() {
    $('.mute-btn').innerHTML = icon(settings.muted ? 'mute' : 'sound');
    const mode = ctx.rig?.mode || settings.view || 'third';
    $('.view-label').textContent = mode === 'first' ? '1st' : mode === 'free' ? 'Free' : '3rd';
    cross.classList.toggle('show', mode === 'first');
    guide.hidden = !settings.showGuide;
  }
  root.querySelector('.hud-buttons').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'menu') ui.openHouseMenu();
    else if (act === 'map') ui.openMap();
    else if (act === 'time') ui.openTime();
    else if (act === 'wardrobe') ui.openWardrobe();
    else if (act === 'view') { ctx.rig?.cycleMode?.(); refreshButtons(); }
    else if (act === 'mute') {
      settings.muted = !settings.muted;
      ctx.audio?.setMuted?.(settings.muted);
      ctx.saveSettings?.();
      bus.emit('settings:changed', settings);
    } else if (act === 'pause') ctx.pauseGame();
  });
  $('.hud-house').addEventListener('click', () => ui.openHouseMenu());
  $('.hud-env').addEventListener('click', () => ui.openTime());
  $('.guide-close').addEventListener('click', () => { settings.showGuide = false; ctx.saveSettings?.(); bus.emit('settings:changed', settings); });

  bus.on('camera:mode', (m) => { if (m) settings.view = m === 'free' ? settings.view : m; refreshButtons(); });
  bus.on('settings:changed', refreshButtons);

  // ---------------------------------------------------------- env indicator
  let envT = 0;
  function refreshEnv() {
    const env = ctx.env;
    const hour = env?.hour ?? state.env.time ?? 12;
    const phase = env?.phase || phaseOf(hour);
    const weather = env?.weather || state.env.weather || 'sunny';
    const night = env?.isNight ?? (phase === 'night' || phase === 'evening');
    $('.env-icon').innerHTML = icon(weather === 'sunny' ? (night ? 'moon' : 'sun') : WEATHER_ICON[weather] || 'sun');
    $('.env-time').textContent = fmtHour(hour);
    $('.env-label').textContent = `${PHASE_LABEL[phase] || ''} · ${WEATHER_LABEL[weather] || weather}`;
  }
  bus.on('env:time', refreshEnv);
  bus.on('env:weather', refreshEnv);

  // ---------------------------------------------------------- events
  bus.on('room:enter', (p) => setArea(p?.room || null, p?.zone || null));
  for (const ev of ['slot:renovated', 'stage:unlocked', 'game:loaded', 'game:reset']) bus.on(ev, refreshHouse);

  let pollT = 0;
  function update(dt) {
    pollT += dt;
    envT += dt;
    if (envT > 1) { envT = 0; refreshEnv(); }
    if (pollT > 0.4) {
      pollT = 0;
      // Fallback when room:enter is not emitted: derive from the player position.
      const p = ctx.player?.position;
      if (p) {
        let room = ctx.player.room ?? roomAt(p.x, p.y, p.z);
        let zone = ctx.player.zone ?? (room ? null : zoneAt(p.x, p.z));
        if (typeof room === 'string') room = { id: room, name: ctx.progress?.areaName(room) };
        if (typeof zone === 'string') zone = { id: zone, name: ctx.progress?.areaName(zone) };
        const id = room?.id || zone?.id || null;
        if (id !== (area?.id || null)) setArea(room, zone);
      }
      const mode = ctx.rig?.mode;
      if (mode) cross.classList.toggle('show', mode === 'first');
    }
  }

  refreshButtons();
  refreshHouse();
  refreshEnv();
  setArea(null, null);

  return {
    show(v) { root.hidden = !v; root.classList.toggle('visible', v); },
    refresh() { refreshHouse(); refreshButtons(); refreshEnv(); },
    update,
  };
}
