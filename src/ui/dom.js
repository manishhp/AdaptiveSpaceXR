// Small DOM helpers shared by the UI modules.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const pct = (v) => `${Math.round((v || 0) * 100)}%`;

export function sfx(ctx, name, opts = {}) {
  try {
    if (ctx.audio?.sfx) ctx.audio.sfx(name, opts);
    else ctx.bus.emit('sfx', { name, ...opts });
  } catch { /* audio not ready */ }
}

export function fmtHour(hour) {
  const h = ((hour % 24) + 24) % 24;
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function phaseOf(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5) return 'night';
  if (h < 7) return 'dawn';
  if (h < 11) return 'morning';
  if (h < 14) return 'noon';
  if (h < 17.5) return 'afternoon';
  if (h < 19.5) return 'sunset';
  if (h < 21.5) return 'evening';
  return 'night';
}

export const KEY_LABEL = (code) => {
  if (!code) return '';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return { Escape: 'Esc', Space: 'Space', Enter: 'Enter', Tab: 'Tab', ShiftLeft: 'Shift' }[code] || code;
};

// Ring progress SVG (r=radius in viewBox units of 44).
export function ring(value, cls = '') {
  const c = 2 * Math.PI * 18;
  return `<svg class="ring ${cls}" viewBox="0 0 44 44" aria-hidden="true"><circle class="ring-track" cx="22" cy="22" r="18"/><circle class="ring-fill" cx="22" cy="22" r="18" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.max(0, Math.min(1, value || 0)))}"/></svg>`;
}
export function setRing(svg, value) {
  const f = svg?.querySelector('.ring-fill');
  if (!f) return;
  const c = 2 * Math.PI * 18;
  f.setAttribute('stroke-dashoffset', String(c * (1 - Math.max(0, Math.min(1, value || 0)))));
}
