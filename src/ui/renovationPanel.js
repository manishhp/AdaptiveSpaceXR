// Renovation design panel: three option cards with live 3D previews, variant
// chips, theme badge, confirm. Created lazily by src/systems/renovation.js.
import { h, esc, sfx } from './dom.js';
import { icon } from './icons.js';
import { createPreviewView, optionBuilder } from './previews.js';

const THEME_NAMES = { classic: 'Classic', modern: 'Modern', minimal: 'Minimal', warm: 'Warm', contemporary: 'Contemporary' };

export function createRenovationPanel(ctx, { onConfirm, onClose }) {
  const { state } = ctx;
  let open = false;
  let slot = null, cat = null, installed = null, installedVariant = null;
  let selected = null;
  const variantOf = new Map(); // option index -> variant id
  let views = [];
  let cardEls = [];

  const el = h('section', { class: 'panel reno-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'reno-title', tabindex: '-1' });
  el.innerHTML = `
    <header class="reno-head">
      <div class="reno-titles">
        <p class="eyebrow"><span class="reno-room"></span><span class="dot-sep"></span><span class="reno-stage"></span></p>
        <h2 id="reno-title" class="display reno-title"></h2>
        <p class="reno-sub"></p>
      </div>
      <div class="reno-head-actions">
        <span class="chip theme-chip"></span>
        <button type="button" class="icon-btn reno-close" aria-label="Close (Esc)">${icon('close')}</button>
      </div>
    </header>
    <div class="reno-cards" role="radiogroup" aria-label="Designs"></div>
    <footer class="reno-foot">
      <div class="reno-variants" aria-label="Finish options"></div>
      <div class="reno-foot-right">
        <span class="key-hint"><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> choose <kbd>Enter</kbd> renovate <kbd>Esc</kbd> close</span>
        <button type="button" class="btn primary reno-confirm">${icon('hammer')}<span>Renovate</span></button>
      </div>
    </footer>`;
  const $ = (s) => el.querySelector(s);
  const cardsEl = $('.reno-cards');
  const variantsEl = $('.reno-variants');
  const confirmBtn = $('.reno-confirm');
  $('.reno-close').addEventListener('click', () => hide());
  confirmBtn.addEventListener('click', () => confirm());
  (document.getElementById('panel-layer') || document.body).append(el);

  function rebuildPreview(i) {
    const opt = cat.options[i];
    views[i]?.set(optionBuilder(ctx, slot, opt, variantOf.get(i)));
    cardEls[i]?.classList.toggle('preview-error', !!views[i]?.error);
  }

  function renderCards() {
    for (const v of views) v.dispose();
    views = [];
    cardsEl.innerHTML = '';
    const theme = state.progress.theme;
    cardEls = cat.options.map((opt, i) => {
      const rec = theme && opt.theme === theme;
      const card = h('div', { class: 'reno-card', role: 'radio', tabindex: '0', 'aria-checked': 'false', 'data-i': i, style: `--d:${i * 70}ms` });
      card.innerHTML = `
        <div class="reno-preview">
          <canvas aria-label="3D preview of ${esc(opt.name)}"></canvas>
          <div class="preview-badges">
            ${rec ? `<span class="badge badge-theme">${icon('star')}Theme pick</span>` : ''}
            ${installed === i ? `<span class="badge badge-installed">${icon('check')}Installed</span>` : ''}
          </div>
          <span class="drag-hint">${icon('rotate')}Drag to rotate</span>
          <span class="preview-fallback">${icon('sparkle')}Preview unavailable</span>
        </div>
        <div class="reno-card-body">
          <div class="card-top"><span class="style-tag">${esc(opt.style || THEME_NAMES[opt.theme] || '')}</span><span class="card-num">0${i + 1}</span></div>
          <h3 class="display card-name">${esc(opt.name)}</h3>
          <p class="card-desc">${esc(opt.description || '')}</p>
          <dl class="specs">
            <div><dt>Colour</dt><dd><i class="swatch" style="--sw:${esc(opt.colorHex || '#888')}"></i>${esc(opt.color || '—')}</dd></div>
            <div><dt>Material</dt><dd>${esc(opt.material && typeof opt.material === 'string' ? opt.material : opt.materialLabel || '—')}</dd></div>
          </dl>
        </div>
        <span class="card-check" aria-hidden="true">${icon('check')}</span>`;
      card.addEventListener('click', () => select(i));
      card.addEventListener('keydown', (e) => {
        if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopPropagation(); if (e.code === 'Enter' && selected === i) confirm(); else select(i); }
      });
      cardsEl.append(card);
      const view = createPreviewView(ctx, card.querySelector('canvas'));
      views.push(view);
      return card;
    });
    cat.options.forEach((_, i) => rebuildPreview(i));
  }

  function renderVariants() {
    variantsEl.innerHTML = '';
    const opt = selected != null ? cat.options[selected] : null;
    const vs = opt?.variants || [];
    if (!vs.length) {
      variantsEl.innerHTML = opt ? `<span class="variants-label">${esc(opt.name)}</span><span class="muted">Single signature finish</span>` : '<span class="muted">Pick a design to see its finishes</span>';
      return;
    }
    variantsEl.append(h('span', { class: 'variants-label', text: 'Finish' }));
    const cur = variantOf.get(selected) ?? vs[0].id;
    for (const v of vs) {
      const chip = h('button', {
        type: 'button', class: `variant-chip${v.id === cur ? ' selected' : ''}`, 'aria-pressed': String(v.id === cur),
        onclick: () => {
          variantOf.set(selected, v.id);
          sfx(ctx, 'select', { volume: 0.5 });
          rebuildPreview(selected);
          renderVariants();
          updateConfirm();
        },
      });
      chip.innerHTML = `<i class="swatch" style="--sw:${esc(v.swatch || '#999')}"></i><span>${esc(v.name)}</span>`;
      variantsEl.append(chip);
    }
  }

  function updateConfirm() {
    const label = confirmBtn.querySelector('span');
    const def = cat.options[selected]?.variants?.[0]?.id ?? null;
    const sameVariant = (variantOf.get(selected) ?? def) === (installedVariant ?? def);
    if (selected == null) { confirmBtn.disabled = true; label.textContent = 'Choose a design'; return; }
    if (selected === installed && sameVariant) { confirmBtn.disabled = true; label.textContent = 'Installed'; return; }
    confirmBtn.disabled = false;
    label.textContent = installed == null ? 'Restore with this design' : 'Renovate';
  }

  function select(i) {
    if (!cat.options[i]) return;
    if (selected !== i) sfx(ctx, 'select', { volume: 0.6 });
    selected = i;
    cardEls.forEach((c, k) => { c.classList.toggle('selected', k === i); c.setAttribute('aria-checked', String(k === i)); });
    cardEls[i].focus({ preventScroll: true });
    cardEls[i].scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    renderVariants();
    updateConfirm();
  }

  function confirm() {
    if (selected == null || confirmBtn.disabled) return;
    const opt = cat.options[selected];
    const variant = variantOf.get(selected) ?? (opt.variants?.[0]?.id ?? null);
    sfx(ctx, 'click');
    onConfirm(selected, variant);
  }

  function onKey({ code, event }) {
    if (!open) return;
    const t = event?.target;
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Numpad1' || code === 'Numpad2' || code === 'Numpad3') select(Number(code.slice(-1)) - 1);
    else if (code === 'ArrowRight' || code === 'ArrowLeft') {
      const n = cat.options.length;
      select(((selected ?? (code === 'ArrowRight' ? -1 : 0)) + (code === 'ArrowRight' ? 1 : -1) + n) % n);
    } else if ((code === 'Enter' || code === 'NumpadEnter') && !(t instanceof HTMLButtonElement) && !t?.classList?.contains('reno-card')) confirm();
  }
  ctx.bus.on('input:key', onKey);

  function show(s, c, { optionIndex, variant }) {
    slot = s; cat = c; installed = optionIndex; installedVariant = variant;
    variantOf.clear();
    if (installed != null) variantOf.set(installed, variant ?? c.options[installed]?.variants?.[0]?.id ?? null);
    const area = ctx.progress.areaName(s.room);
    $('.reno-room').textContent = area;
    $('.reno-stage').textContent = `Stage ${s.stage ?? 1} · ${ctx.progress.stageName(s.stage ?? 1)}`;
    $('.reno-title').textContent = `Choose your ${(c.label || s.label || 'design').toLowerCase()}`;
    const curName = installed != null ? c.options[installed]?.name : null;
    $('.reno-sub').innerHTML = `${esc(s.label || c.label)} <span class="muted">— currently</span> ${curName ? esc(curName) : '<span class="damaged-tag">Damaged</span>'}`;
    const theme = state.progress.theme;
    const chip = $('.theme-chip');
    chip.innerHTML = theme ? `${icon('palette')}${THEME_NAMES[theme] || theme} theme` : `${icon('palette')}Set a theme in the house menu (Tab)`;
    selected = null;
    renderCards();
    const recIdx = theme ? c.options.findIndex((o) => o.theme === theme) : -1;
    if (installed != null) select(installed);
    else if (recIdx >= 0) select(recIdx);
    else { renderVariants(); updateConfirm(); }
    if (!open) {
      open = true;
      if (ctx.ui?.openPanel) ctx.ui.openPanel(el, { onClose: handleClosed, sound: false });
      else { el.classList.add('open'); ctx.input.pushModal(); }
    }
    requestAnimationFrame(() => (cardEls[selected ?? 0] || el).focus({ preventScroll: true }));
  }

  function handleClosed() {
    if (!open) return;
    open = false;
    for (const v of views) v.dispose();
    views = [];
    onClose();
  }

  function hide() {
    if (!open) return;
    if (ctx.ui?.closePanel) ctx.ui.closePanel(el);
    else { el.classList.remove('open'); ctx.input.popModal(); handleClosed(); }
  }
  if (!ctx.ui) ctx.bus.on('ui:escape', () => hide());

  return {
    el,
    show,
    hide,
    isOpen: () => open,
    update(dt) { if (open) for (const v of views) v.render(dt); },
  };
}
