// UI root (UIPROG): installs panels, HUD, title/pause menu, house menu, map,
// time & weather and wardrobe, routes UI hotkeys and stage celebrations.
// ctx.ui = { toast, openPanel, closePanel, confirm, openWardrobe, menuOpen(), update(dt), ... }
import { createPanels } from './panels.js';
import { createHud } from './hud.js';
import { createMenu } from './menu.js';
import { createHouseMenu } from './houseMenu.js';
import { createMap } from './map.js';
import { createTimeWeather } from './timeWeather.js';
import { createWardrobe } from './wardrobe.js';
import { sfx } from './dom.js';

export function installUI(ctx) {
  const { bus, input } = ctx;
  const panels = createPanels(ctx);
  const ui = {
    toast: panels.toast,
    openPanel: panels.openPanel,
    closePanel: panels.closePanel,
    confirm: panels.confirm,
    fade: panels.fade,
    celebrate: panels.celebrate,
    isOpen: panels.isOpen,
    topPanel: panels.top,
  };
  ctx.ui = ui;

  const house = createHouseMenu(ctx, ui);
  const map = createMap(ctx, ui);
  const time = createTimeWeather(ctx, ui);
  const wardrobe = createWardrobe(ctx, ui);
  ui.openHouseMenu = (tab) => { if (input.playing) house.open(tab); };
  ui.openMap = () => { if (input.playing) map.open(); };
  ui.openTime = () => { if (input.playing) time.open(); };
  ui.openWardrobe = () => { if (input.playing) wardrobe.open(); };

  ui.hud = createHud(ctx, ui);
  const menu = createMenu(ctx, ui);
  ui.menuOpen = () => menu.isOpen() && panels.stack.length === 0;
  ui.hud.show(false);

  // ------------------------------------------------------------ hotkeys
  const HOTKEYS = { Tab: house, KeyM: map, KeyT: time, KeyK: wardrobe };
  bus.on('input:key', ({ code, repeat, event }) => {
    const target = HOTKEYS[code];
    if (!target || repeat || !input.playing) return;
    if (code === 'Tab') event?.preventDefault?.();
    if (panels.top() === target.el) { panels.closePanel(target.el); return; }
    if (!input.active) return;
    if (ctx.activities?.current && target !== wardrobe) return;
    target.open();
  });
  bus.on('ui:wardrobe', () => wardrobe.open());

  // ------------------------------------------------------------ celebrations
  let celTimer = 0, shotTimer = 0;
  bus.on('stage:unlocked', ({ stage }) => {
    clearTimeout(celTimer);
    celTimer = setTimeout(() => {
      const P = ctx.progress;
      const name = P?.stageName(stage) || `Stage ${stage}`;
      const areas = (P?.stages[stage]?.areas || []).map((a) => P.areaName(a)).join(' · ');
      panels.celebrate({ eyebrow: `Stage ${stage} of ${P?.lastStage ?? 14} unlocked`, title: name, text: areas ? `Now open: ${areas}` : 'A new part of the estate awaits' });
      sfx(ctx, 'unlock', { volume: 0.9 });
      if (ctx.rig?.shot && !input.modal && !ctx.player?.inVehicle) {
        try {
          ctx.rig.shot('room');
          clearTimeout(shotTimer);
          shotTimer = setTimeout(() => { try { ctx.rig.release?.(); } catch { /* rig gone */ } }, 3400);
        } catch { /* optional */ }
      }
    }, 450);
  });
  bus.on('slot:renovated', ({ slot }) => {
    const P = ctx.progress;
    if (!P) return;
    if (P.roomProgress(slot.room) >= 1) {
      setTimeout(() => panels.celebrate({ eyebrow: 'Fully restored', title: P.areaName(slot.room), text: 'Every piece in this area has been renovated', ms: 3200 }), 600);
    }
  });

  ui.update = (dt) => {
    ui.hud.update(dt);
    map.update(dt);
    time.update(dt);
  };
  return { update: ui.update };
}
