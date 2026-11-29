// Wardrobe / character customisation (K, or bus 'ui:wardrobe'). Writes
// state.character, applies it live via ctx.character.applyAppearance and frames
// the character with the camera while open.
import * as THREE from 'three';
import { h, esc, sfx } from './dom.js';
import { icon } from './icons.js';

// Index conventions shared with the character module (state.character.*).
export const SKIN = ['#f3d5c0', '#e6b897', '#cc8f6b', '#a8704c', '#7d4f33', '#563624'];
export const HAIR_STYLES = ['Short crop', 'Side part', 'Long waves', 'Top bun', 'Buzz cut', 'Bob'];
export const HAIR_COLORS = ['#1c1714', '#4a3022', '#7b5434', '#b88a55', '#d9c3a0', '#8c8c8c'];
export const OUTFITS = [['casual', 'Casual', 'shirt'], ['formal', 'Formal', 'crown'], ['gym', 'Gym', 'dumbbell'], ['sleep', 'Sleepwear', 'moon']];
export const OUTFIT_COLORS = [
  { name: 'Charcoal', hex: '#34373b' }, { name: 'Navy', hex: '#24324f' }, { name: 'Ivory', hex: '#e9e2d3' }, { name: 'Olive', hex: '#5c6440' },
  { name: 'Coral', hex: '#e07a5f', reward: 'outfit:casual-coral' },
  { name: 'Champagne gold', hex: '#cfae6e', reward: 'outfit:formal-gold' },
  { name: 'Midnight silk', hex: '#1f2b5c', reward: 'outfit:sleep-silk' },
  { name: 'Neon lime', hex: '#b7e04a', reward: 'outfit:gym-neon' },
];
export const SHOES = ['Loafers', 'Sneakers', 'Chelsea boots', 'Slippers'];
export const ACCESSORIES = [['none', 'None', 'none'], ['watch', 'Watch', 'watch'], ['sunglasses', 'Sunglasses', 'glasses'], ['hat', 'Hat', 'hat'], ['necklace', 'Necklace', 'necklace']];

export function createWardrobe(ctx, ui) {
  const { state, bus } = ctx;
  const C = () => state.character;
  let focused = false;

  const el = h('section', { class: 'panel side-panel left wardrobe-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Wardrobe', tabindex: '-1' });
  el.innerHTML = `
    <header class="side-head"><div><p class="eyebrow">Dressing room</p><h2 class="display">Wardrobe</h2></div>
      <button type="button" class="icon-btn wd-close" aria-label="Close (Esc)">${icon('close')}</button></header>
    <div class="wd-body"></div>
    <footer class="wd-foot"><button type="button" class="btn ghost wd-random">${icon('sparkle')}<span>Surprise me</span></button><button type="button" class="btn primary wd-done">${icon('check')}<span>Done</span></button></footer>`;
  const body = el.querySelector('.wd-body');
  el.querySelector('.wd-close').onclick = () => ui.closePanel(el);
  el.querySelector('.wd-done').onclick = () => ui.closePanel(el);
  el.querySelector('.wd-random').onclick = () => {
    const r = (n) => Math.floor(Math.random() * n);
    const colors = OUTFIT_COLORS.map((c, i) => [c, i]).filter(([c]) => !c.reward || ctx.tasks?.hasReward(c.reward));
    set({ hair: r(HAIR_STYLES.length), hairColor: r(HAIR_COLORS.length), outfitColor: colors[r(colors.length)][1], shoes: r(SHOES.length), accessory: ACCESSORIES[r(ACCESSORIES.length)][0] });
  };

  const swatches = (key, list, locked = () => false) => list.map((c, i) => {
    const hex = typeof c === 'string' ? c : c.hex;
    const lock = locked(c);
    const label = typeof c === 'string' ? `Colour ${i + 1}` : c.name;
    return `<button type="button" class="swatch-btn ${C()[key] === i ? 'selected' : ''} ${lock ? 'locked' : ''}" data-key="${key}" data-val="${i}" style="--sw:${hex}" title="${esc(lock ? `${label} — reward: ${ctx.tasks?.rewardInfo(c.reward)?.label || 'locked'}` : label)}" aria-label="${esc(label)}" aria-pressed="${C()[key] === i}" ${lock ? 'aria-disabled="true"' : ''}>${lock ? icon('lock') : ''}</button>`;
  }).join('');
  const options = (key, list, numeric = true) => list.map((o, i) => {
    const [val, label, ic] = Array.isArray(o) ? o : [i, o, null];
    const v = numeric && !Array.isArray(o) ? i : val;
    const on = C()[key] === v;
    return `<button type="button" class="opt-btn ${on ? 'selected' : ''}" data-key="${key}" data-val="${esc(v)}" data-num="${typeof v === 'number'}" aria-pressed="${on}">${ic ? icon(ic) : ''}<span>${esc(label)}</span></button>`;
  }).join('');

  function render() {
    const c = C();
    body.innerHTML = `
      <div class="wd-group"><span class="field-label">Body</span><div class="segmented">
        <button type="button" class="${c.body === 'male' ? 'active' : ''}" data-key="body" data-val="male">${icon('male')}<span>Male</span></button>
        <button type="button" class="${c.body === 'female' ? 'active' : ''}" data-key="body" data-val="female">${icon('female')}<span>Female</span></button></div></div>
      <div class="wd-group"><span class="field-label">Skin tone</span><div class="swatch-row">${swatches('skin', SKIN)}</div></div>
      <div class="wd-group"><span class="field-label">Hair style</span><div class="opt-grid">${options('hair', HAIR_STYLES)}</div></div>
      <div class="wd-group"><span class="field-label">Hair colour</span><div class="swatch-row">${swatches('hairColor', HAIR_COLORS)}</div></div>
      <div class="wd-group"><span class="field-label">Outfit</span><div class="opt-grid four">${options('outfit', OUTFITS, false)}</div></div>
      <div class="wd-group"><span class="field-label">Outfit colour <small>${OUTFIT_COLORS[c.outfitColor]?.name || ''}</small></span><div class="swatch-row">${swatches('outfitColor', OUTFIT_COLORS, (x) => x.reward && !ctx.tasks?.hasReward(x.reward))}</div>
        <p class="small-meta">${icon('trophy', 'ico-inline')}Complete tasks to unlock reward colours.</p></div>
      <div class="wd-group"><span class="field-label">Shoes</span><div class="opt-grid">${options('shoes', SHOES)}</div></div>
      <div class="wd-group"><span class="field-label">Accessory</span><div class="opt-grid">${options('accessory', ACCESSORIES, false)}</div></div>`;
  }

  function set(patch) {
    Object.assign(C(), patch);
    try { ctx.character?.applyAppearance?.(C()); } catch (err) { console.warn('[wardrobe] applyAppearance failed', err); }
    bus.emit('ui:appearance', C());
    ctx.requestSave();
    render();
  }

  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-key]');
    if (!b) return;
    if (b.getAttribute('aria-disabled') === 'true') { ui.toast({ text: b.title, icon: 'lock' }); return; }
    const key = b.dataset.key;
    let val = b.dataset.val;
    if (['skin', 'hair', 'hairColor', 'outfitColor', 'shoes'].includes(key)) val = Number(val);
    sfx(ctx, 'select', { volume: 0.5 });
    set({ [key]: val });
  });

  function frame() {
    const p = ctx.player?.position;
    if (!p || !ctx.rig?.focusOn) return;
    const hd = ctx.player.heading ?? 0;
    try {
      // camera in front of the character, looking back at it, character on the right of the panel
      ctx.rig.focusOn(new THREE.Vector3(p.x, p.y + 1.05, p.z), { distance: 2.7, yaw: hd + 0.35, duration: 0.8 });
      focused = true;
    } catch { focused = false; }
  }

  return {
    el,
    open() {
      if (ui.isOpen(el)) return;
      render();
      ui.openPanel(el, { onClose: () => { if (focused) { ctx.rig?.release?.(); focused = false; } } });
      frame();
      requestAnimationFrame(() => body.querySelector('button')?.focus({ preventScroll: true }));
    },
  };
}
