// Panel stack (modal handling + Esc), confirm dialog, toasts, screen fade and
// the stage-unlock celebration.
import { h, esc, sfx } from './dom.js';
import { icon } from './icons.js';

export function createPanels(ctx) {
  const { bus, input } = ctx;
  const layer = document.getElementById('panel-layer');
  const stack = [];

  function openPanel(el, opts = {}) {
    if (stack.some((s) => s.el === el)) return;
    if (!el.isConnected) layer.append(el);
    el.hidden = false;
    void el.offsetWidth; // let the enter transition run
    el.classList.add('open');
    stack.push({ el, opts });
    input.pushModal();
    if (opts.sound !== false) sfx(ctx, 'uiOpen', { volume: 0.5 });
    bus.emit('ui:panel', { open: true, el });
  }

  function closePanel(el) {
    const i = stack.findIndex((s) => s.el === el);
    if (i < 0) return;
    const [{ opts }] = stack.splice(i, 1);
    el.classList.remove('open');
    input.popModal();
    sfx(ctx, 'uiClose', { volume: 0.45 });
    try { opts.onClose?.(); } catch (err) { console.error('[ui] onClose failed', err); }
    bus.emit('ui:panel', { open: false, el });
  }

  const top = () => stack[stack.length - 1]?.el || null;
  bus.on('ui:escape', () => { const t = top(); if (t) closePanel(t); });

  // ------------------------------------------------------------ confirm
  function confirm(text, { title = 'Are you sure?', ok = 'Confirm', cancel = 'Cancel', danger = false } = {}) {
    return new Promise((resolve) => {
      let done = false;
      const el = h('div', { class: 'panel dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' });
      el.innerHTML = `<div class="dialog-icon ${danger ? 'danger' : ''}">${icon(danger ? 'reset' : 'info')}</div>
        <h2 class="display" id="dlg-t">${esc(title)}</h2><p>${esc(text)}</p>
        <div class="dialog-actions"><button type="button" class="btn ghost d-cancel">${esc(cancel)}</button>
        <button type="button" class="btn ${danger ? 'danger' : 'primary'} d-ok">${esc(ok)}</button></div>`;
      const finish = (v) => {
        if (done) return;
        done = true;
        closePanel(el);
        setTimeout(() => el.remove(), 400);
        resolve(v);
      };
      el.querySelector('.d-cancel').onclick = () => finish(false);
      el.querySelector('.d-ok').onclick = () => finish(true);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) finish(true); });
      openPanel(el, { onClose: () => { if (!done) { done = true; setTimeout(() => el.remove(), 400); resolve(false); } } });
      requestAnimationFrame(() => el.querySelector(danger ? '.d-cancel' : '.d-ok').focus());
    });
  }

  // ------------------------------------------------------------ toasts
  const toasts = document.getElementById('toasts');
  function toast(t) {
    const o = typeof t === 'string' ? { text: t } : (t || {});
    if (!o.text) return;
    while (toasts.children.length >= 4) toasts.firstElementChild.remove();
    const el = h('div', { class: `toast ${o.kind ? `toast-${o.kind}` : ''}`, role: 'status' });
    el.innerHTML = `<span class="toast-icon">${icon(o.icon || 'info')}</span><span class="toast-text">${esc(o.text)}</span>`
      + (typeof o.progress === 'number' ? `<span class="toast-bar"><i style="width:${Math.round(o.progress * 100)}%"></i></span>` : '');
    toasts.append(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => { el.classList.remove('show'); el.classList.add('hide'); setTimeout(() => el.remove(), 380); }, o.ms || 2600);
  }
  bus.on('toast', toast);

  // ------------------------------------------------------------ fade
  const fadeEl = document.getElementById('fade');
  function fade(fn) {
    return new Promise((resolve) => {
      fadeEl.classList.add('on');
      setTimeout(() => {
        try { fn?.(); } catch (err) { console.error('[ui] fade action failed', err); }
        setTimeout(() => { fadeEl.classList.remove('on'); resolve(); }, 180);
      }, 300);
    });
  }

  // ------------------------------------------------------------ celebration
  const cel = document.getElementById('celebrate');
  let celTimer = 0;
  function celebrate({ eyebrow, title, text, ms = 4200 }) {
    cel.innerHTML = `<div class="cel-inner">
      <div class="cel-ornament">${icon('sparkle')}</div>
      <p class="eyebrow">${esc(eyebrow)}</p>
      <h2 class="display">${esc(title)}</h2>
      <p class="cel-text">${esc(text)}</p>
      <div class="cel-rule"></div></div>
      ${Array.from({ length: 18 }, (_, i) => `<i class="cel-spark" style="--x:${(Math.random() * 100).toFixed(1)}%;--y:${(Math.random() * 100).toFixed(1)}%;--t:${(i * 0.09).toFixed(2)}s"></i>`).join('')}`;
    cel.classList.remove('show');
    void cel.offsetWidth;
    cel.classList.add('show');
    clearTimeout(celTimer);
    celTimer = setTimeout(() => cel.classList.remove('show'), ms);
  }

  return { openPanel, closePanel, confirm, toast, fade, celebrate, top, stack, isOpen: (el) => stack.some((s) => s.el === el) };
}
