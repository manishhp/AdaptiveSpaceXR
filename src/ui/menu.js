// Title screen & pause menu (index.html #title): Continue / New game / Save /
// Load, settings and controls guide. The live 3D scene renders behind it.
import { hasSave, loadGame, resetGame } from '../core/state.js';
import { icon } from './icons.js';
import { sfx, pct } from './dom.js';

const CONTROLS = [
  [['W', 'A', 'S', 'D'], 'Move (arrows: walk & turn)'], [['Mouse'], 'Look (click to capture)'], [['Shift'], 'Run / fast fly'],
  [['Space'], 'Jump (free cam: up), C: down'], [['E'], 'Interact (F G Q X when shown)'], [['R', 'Click'], 'Renovate what you look at'],
  [['Tab'], 'House menu: progress, rooms, tasks, themes'], [['M'], 'Estate map & fast travel'], [['V'], 'Camera: first, third, free'],
  [['1', '6'], 'Cinematic shots (free camera)'], [['L'], 'Room lights (Shift+L scenes)'], [['T'], 'Time & weather'],
  [['P'], 'Photo mode'], [['K'], 'Wardrobe & character'], [['N'], 'Mute / unmute'], [['Esc'], 'Close panel, exit activity, pause'],
];

export function createMenu(ctx, ui) {
  const { bus, settings, state } = ctx;
  const title = document.getElementById('title');
  const startBtn = document.getElementById('start-btn');
  const note = document.getElementById('load-note');
  const side = document.getElementById('title-side');
  const stats = document.getElementById('title-stats');
  const heading = document.getElementById('title-heading');
  const lede = document.getElementById('title-lede');
  let loaded = false;
  let visible = true;

  // ------------------------------------------------------------ side panel
  const ctrlList = document.getElementById('controls-list');
  ctrlList.innerHTML = CONTROLS.map(([keys, d]) => `<div><dt>${keys.map((k) => `<kbd>${k}</kbd>`).join(keys[0] === '1' ? '–' : '')}</dt><dd>${d}</dd></div>`).join('');

  function showSide(tab) {
    if (!tab) { side.hidden = true; title.classList.remove('side-open'); return; }
    side.hidden = false;
    title.classList.add('side-open');
    for (const t of side.querySelectorAll('[data-tab]')) t.classList.toggle('active', t.dataset.tab === tab);
    for (const p of side.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== tab;
    sfx(ctx, 'click', { volume: 0.4 });
  }
  side.querySelector('.side-close').addEventListener('click', () => showSide(null));
  for (const t of side.querySelectorAll('[data-tab]')) t.addEventListener('click', () => showSide(t.dataset.tab));
  document.getElementById('btn-settings').addEventListener('click', () => showSide(side.hidden || !side.querySelector('[data-tab=settings].active') ? 'settings' : null));
  document.getElementById('btn-controls').addEventListener('click', () => showSide(side.hidden || !side.querySelector('[data-tab=controls].active') ? 'controls' : null));

  // ------------------------------------------------------------ settings
  const $ = (id) => document.getElementById(id);
  const vols = ['master', 'ambience', 'effects', 'music'];
  function syncSettings() {
    for (const k of vols) { $(`set-${k}`).value = settings[k]; $(`set-${k}-v`).textContent = pct(settings[k]); }
    $('set-muted').checked = !!settings.muted;
    $('set-sensitivity').value = settings.sensitivity;
    $('set-sensitivity-v').textContent = `${Number(settings.sensitivity).toFixed(1)}×`;
    $('set-quality').value = settings.quality;
    $('set-view').value = settings.view === 'first' ? 'first' : 'third';
    $('set-guide').checked = !!settings.showGuide;
  }
  const changed = () => { ctx.saveSettings?.(); bus.emit('settings:changed', settings); };
  for (const k of vols) {
    $(`set-${k}`).addEventListener('input', (e) => {
      settings[k] = Number(e.target.value);
      $(`set-${k}-v`).textContent = pct(settings[k]);
      ctx.audio?.setVolumes?.(settings);
      changed();
    });
  }
  $('set-muted').addEventListener('change', (e) => { settings.muted = e.target.checked; ctx.audio?.setMuted?.(settings.muted); changed(); });
  $('set-sensitivity').addEventListener('input', (e) => { settings.sensitivity = Number(e.target.value); $('set-sensitivity-v').textContent = `${settings.sensitivity.toFixed(1)}×`; changed(); });
  $('set-quality').addEventListener('change', (e) => { ctx.setQuality(e.target.value); changed(); });
  $('set-view').addEventListener('change', (e) => {
    settings.view = e.target.value;
    if (ctx.started) ctx.rig?.setMode?.(settings.view);
    changed();
  });
  $('set-guide').addEventListener('change', (e) => { settings.showGuide = e.target.checked; changed(); });
  bus.on('settings:changed', syncSettings);
  bus.on('quality', syncSettings);
  syncSettings();

  // ------------------------------------------------------------ main buttons
  const anyProgress = () => hasSave() && (Object.keys(state.progress.selections).length > 0 || (state.progress.stats.playSeconds || 0) > 20);

  function refresh() {
    const started = ctx.started;
    title.classList.toggle('paused', started);
    heading.innerHTML = started ? 'Paused' : 'The Dream <em>House</em>';
    lede.textContent = started
      ? 'Take a breath. Your restoration is saved automatically.'
      : 'A forgotten riverside mansion waits behind its gates. Restore it piece by piece, choose every design, and make it your home.';
    if (loaded) {
      startBtn.disabled = false;
      startBtn.innerHTML = `${icon('play')}<span>${started ? 'Resume' : anyProgress() ? 'Continue restoration' : 'Begin restoration'}</span>`;
    }
    $('btn-save').disabled = !started;
    $('btn-load').disabled = !hasSave();
    const prog = ctx.progress;
    if (prog && (started || anyProgress())) {
      const c = prog.counts();
      stats.innerHTML = `<div><b>${pct(prog.houseProgress())}</b><span>restored</span></div><div><b>${prog.stage}<small>/14</small></b><span>${prog.stageName(prog.stage)}</span></div><div><b>${c.done}<small>/${c.total}</small></b><span>pieces</span></div>`;
      stats.hidden = false;
    } else stats.hidden = true;
  }

  startBtn.addEventListener('click', () => {
    if (!loaded) return;
    sfx(ctx, 'click');
    ctx.startGame();
  });
  $('btn-new').addEventListener('click', async () => {
    if (!loaded) return;
    if (hasSave() || ctx.started) {
      const ok = await ui.confirm('All renovation progress, tasks and rewards will be erased. Settings are kept.', { title: 'Start a new game?', ok: 'Start over', danger: true });
      if (!ok) return;
    }
    resetGame();
    ctx.rig?.release?.();
    ui.toast({ text: 'A fresh start — the mansion awaits', icon: 'home' });
    ctx.startGame();
  });
  $('btn-save').addEventListener('click', () => { ctx.saveNow(); ui.toast({ text: 'Progress saved', icon: 'save' }); refresh(); });
  $('btn-load').addEventListener('click', async () => {
    if (!hasSave()) return;
    if (ctx.started) {
      const ok = await ui.confirm('Reload the last saved game? Changes since the last save are lost.', { title: 'Load saved game?', ok: 'Load' });
      if (!ok) return;
    }
    loadGame();
    ui.toast({ text: 'Saved game loaded', icon: 'folder' });
    refresh();
  });

  // ------------------------------------------------------------ flow
  function setVisible(v) {
    visible = v;
    title.classList.toggle('hidden', !v);
    title.setAttribute('aria-hidden', String(!v));
    if (v) { refresh(); requestAnimationFrame(() => startBtn.focus({ preventScroll: true })); } else showSide(null);
    ui.hud?.show(!v && ctx.started);
  }

  bus.on('loading', (text) => {
    if (loaded) return;
    note.textContent = text;
    startBtn.innerHTML = `<span class="spinner"></span><span>${text}</span>`;
  });
  function onLoaded({ failures } = {}) {
    loaded = true;
    note.textContent = failures?.length ? `Some features could not load (${failures.length}). The estate is still explorable.` : 'Headphones recommended.';
    refresh();
    title.classList.add('ready');
    if (!ctx.started) { try { ctx.rig?.shot?.('exterior'); } catch { /* optional */ } }
  }
  bus.on('loaded', onLoaded);
  bus.on('game:start', () => { try { ctx.rig?.release?.(); } catch { /* optional */ } });
  bus.on('game:pause', () => setVisible(true));
  bus.on('game:resume', () => setVisible(false));
  bus.on('game:saved', () => { if (visible) refresh(); });
  bus.on('game:loaded', () => { if (visible) refresh(); });

  // Esc on the title before the game starts closes the side panel.
  bus.on('input:key', ({ code }) => { if (code === 'Escape' && visible && !side.hidden && ctx.input.modal === 0) showSide(null); });

  refresh();

  return {
    isOpen: () => visible,
    markLoaded: onLoaded,
    get loaded() { return loaded; },
    refresh,
  };
}
