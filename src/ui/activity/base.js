// Shared DOM helpers for SYSTEMS activity panels (cooking, computer, music,
// workout, TV remote, fishing, photo mode...). Panels follow the design tokens
// of docs/ARCHITECTURE.md §12 and own their modal state: a modal panel calls
// input.pushModal() on open / popModal() on close and closes on bus 'ui:escape'.
import './activity.css';

let installed = false;
let CTX = null;
const stack = []; // open modal panels, top last

export function initPanels(ctx) {
  CTX = ctx;
  if (installed) return;
  installed = true;
  ctx.bus.on('ui:escape', () => {
    const top = stack[stack.length - 1];
    if (top) top.close('escape');
  });
}

export function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

export function root() {
  let r = document.getElementById('act-root');
  if (!r) {
    r = el('div');
    r.id = 'act-root';
    document.body.appendChild(r);
  }
  return r;
}

const P = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5h3v14H8zM13.5 5h3v14h-3z" fill="currentColor" stroke="none"/>',
  next: '<path d="M6 5.5v13l9-6.5zM17 5v14"/>',
  prev: '<path d="M18 5.5v13l-9-6.5zM7 5v14"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none"/>',
  volUp: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"/>',
  volDown: '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9.5a3.5 3.5 0 010 5"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 20h8M12 17v3"/>',
  music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  chef: '<path d="M7 14.5V19h10v-4.5"/><path d="M7 14.5a4 4 0 01-.5-7.9A5 5 0 0117.5 6.6a4 4 0 01-.5 7.9z"/><path d="M7 16.5h10"/>',
  timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13V9M10 3h4M12 3v2.5"/>',
  flame: '<path d="M12 21c4 0 6.5-2.6 6.5-6.2 0-3.5-2.6-5.6-3.6-8.8-1.6 1.6-2.2 3.2-2.1 4.7C11.4 9 10 7 10.3 3.5 7.2 6 5.5 10 5.5 14.8 5.5 18.4 8 21 12 21z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9-4.3-4.1 5.9-.8z"/>',
  leaf: '<path d="M5 19c0-8 5.5-13.5 14-14-.3 8.7-5.8 14-14 14z"/><path d="M5 19l7-7"/>',
  camera: '<path d="M4 8.5h3.2L9 6h6l1.8 2.5H20v10H4z"/><circle cx="12" cy="13" r="3.4"/>',
  moon: '<path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  sunset: '<path d="M3 18h18M6 14.5a6 6 0 0112 0"/><path d="M12 3.5v4M4.6 8.1l1.9 1.9M19.4 8.1l-1.9 1.9M8.5 21h7"/>',
  cloud: '<path d="M7 18.5h10a4 4 0 00.6-8 5.5 5.5 0 00-10.5-1.3A4.6 4.6 0 007 18.5z"/>',
  rain: '<path d="M7 15h10a4 4 0 00.6-8 5.5 5.5 0 00-10.5-1.3A4.6 4.6 0 007 15z"/><path d="M8 18l-1 2.5M12 18l-1 2.5M16 18l-1 2.5"/>',
  storm: '<path d="M7 14h10a4 4 0 00.6-8 5.5 5.5 0 00-10.5-1.3A4.6 4.6 0 007 14z"/><path d="M12.5 14.5l-2 3.5h3l-2 3.5"/>',
  fog: '<path d="M4 9h16M6 13h12M4 17h16"/>',
  note: '<path d="M9 17V5l9-1.5V15"/><circle cx="6.8" cy="17" r="2.2"/><circle cx="15.8" cy="15" r="2.2"/>',
  piano: '<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M8 5v14M13 5v14M18 5v14"/><path d="M6.5 5v8h3V5M11.5 5v8h3V5M16.5 5v8h3V5" fill="currentColor"/>',
  guitar: '<path d="M14 10l6-6M18 3l3 3"/><path d="M13.5 10.5a3.5 3.5 0 00-5 .2c-.9 1-.6 2.4-2 3-2.4 1-3 3.5-1.3 5.2 1.7 1.7 4.2 1.1 5.2-1.3.6-1.4 2-1.1 3-2a3.5 3.5 0 00.1-5.1z"/><circle cx="10" cy="14" r="1.2"/>',
  drum: '<ellipse cx="12" cy="8" rx="8" ry="3"/><path d="M4 8v8c0 1.7 3.6 3 8 3s8-1.3 8-3V8"/><path d="M8 3l3 5M16 3l-3 5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M8.5 21h7"/>',
  dumbbell: '<path d="M6 8v8M3.5 10v4M18 8v8M20.5 10v4M6 12h12"/>',
  run: '<circle cx="14" cy="4.5" r="1.8"/><path d="M8 21l3.2-5.5L14 17v4M6 12l3-3.5 4 .8 2.5 3.5 3 1M11.2 15.5L13 9.3"/>',
  bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l3 7M9 6h3"/>',
  yoga: '<circle cx="12" cy="4.5" r="1.8"/><path d="M12 7v6M5 10l7 1 7-1M8 20l4-7 4 7"/>',
  drop: '<path d="M12 3.5c3.5 4.4 6 7.6 6 10.7a6 6 0 01-12 0c0-3.1 2.5-6.3 6-10.7z"/>',
  fish: '<path d="M3 12c2.5-3.5 6-5 9.5-5 3 0 5.5 1.8 7.5 5-2 3.2-4.5 5-7.5 5-3.5 0-7-1.5-9.5-5z"/><path d="M3 12l-1.5-3M3 12l-1.5 3"/><circle cx="16" cy="11" r="1"/>',
  book: '<path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/><path d="M12 6v13.5"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M9 20h6M12 16v4"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-8.5 8"/>',
  home: '<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  power: '<path d="M12 3.5v8M7 6.5a7 7 0 1010 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  left: '<path d="M14.5 6l-6 6 6 6"/>',
  right: '<path d="M9.5 6l6 6-6 6"/>',
  lamp: '<path d="M8 3h8l3 8H5z"/><path d="M12 11v8M8 21h8"/>',
  bed: '<path d="M3 18V7M3 13h18v5M21 13a3 3 0 00-3-3h-7v3"/><circle cx="7" cy="10.5" r="1.6"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0112 7.3 4.3 4.3 0 0119.5 10c0 5.4-7.5 10-7.5 10z"/>',
  sparkle: '<path d="M12 3l2 6.5L20.5 12 14 14l-2 7-2-7-6.5-2L10 9.5z"/>',
  fridge: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M6 10h12M9 6v2M9 13v3"/>',
  knife: '<path d="M4 20L16.5 7.5c1.5-1.5 3.8-1.5 3.5.5-.3 1.8-1.6 3.5-3.5 5L9 19.5z"/><path d="M4 20l3-3"/>',
  spoon: '<ellipse cx="15.5" cy="7.5" rx="3.2" ry="4.2" transform="rotate(45 15.5 7.5)"/><path d="M13 10.5L4 19.5"/>',
  plate: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/>',
  cup: '<path d="M5 8h11v6a5 5 0 01-5 5h-1a5 5 0 01-5-5z"/><path d="M16 9.5h1.5a2.5 2.5 0 010 5H16M8 3.5c0 1.2 1 1.2 1 2.5M12 3.5c0 1.2 1 1.2 1 2.5"/>',
  notes: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  wind: '<path d="M3 9h11a3 3 0 10-3-3M3 15h15a3 3 0 11-3 3M3 12h7"/>',
  steer: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M3.8 10.5L9.8 12M20.2 10.5L14.2 12M12 14.2V20.5"/>',
  water: '<path d="M4 14c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5M4 18c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5"/><path d="M12 3.5c2 2.6 3.3 4.3 3.3 6a3.3 3.3 0 01-6.6 0c0-1.7 1.3-3.4 3.3-6z"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19.5a5.5 5.5 0 0111 0"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14a4.5 4.5 0 015.5 4.4"/>',
};

export function icon(name, size = 20) {
  return `<svg class="act-ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.sparkle}</svg>`;
}

export function button(label, { icon: ic, cls = '', title, onClick, kbd } = {}) {
  const b = el('button', `act-btn ${cls}`);
  b.type = 'button';
  b.innerHTML = `${ic ? icon(ic, 18) : ''}${label ? `<span>${label}</span>` : ''}${kbd ? `<kbd>${kbd}</kbd>` : ''}`;
  if (title) b.title = title;
  if (onClick) b.addEventListener('click', (e) => { e.preventDefault(); CTX?.audio?.sfx?.('click', { volume: 0.5 }); onClick(e); });
  return b;
}

// Panel: { root, body, footer, open(), close(reason), isOpen, setTitle }.
// position: 'center' | 'right' | 'left' | 'bottom' | 'top' | 'full'
export function createPanel({ title = '', kicker = '', icon: ic, cls = '', position = 'center', modal = true, onClose, closeButton = true } = {}) {
  const wrap = el('div', `act-panel act-pos-${position} ${cls}`);
  wrap.setAttribute('role', 'dialog');
  wrap.tabIndex = -1;
  const head = el('div', 'act-head');
  const titleBox = el('div', 'act-titles');
  titleBox.innerHTML = `${kicker ? `<div class="act-kicker">${kicker}</div>` : ''}<h2 class="act-title">${title}</h2>`;
  if (ic) head.appendChild(el('div', 'act-head-ico', icon(ic, 22)));
  head.appendChild(titleBox);
  const body = el('div', 'act-body');
  const footer = el('div', 'act-footer');
  wrap.append(head, body, footer);
  const api = {
    root: wrap, body, footer, head, isOpen: false, modal,
    setTitle(t, k) {
      titleBox.querySelector('.act-title').textContent = t;
      const kk = titleBox.querySelector('.act-kicker');
      if (kk && k != null) kk.textContent = k;
    },
    open() {
      if (api.isOpen) return api;
      api.isOpen = true;
      root().appendChild(wrap);
      requestAnimationFrame(() => wrap.classList.add('act-show'));
      if (modal) { CTX?.input?.pushModal?.(); stack.push(api); }
      CTX?.audio?.sfx?.('uiOpen', { volume: 0.5 });
      if (modal) setTimeout(() => { if (api.isOpen && !wrap.contains(document.activeElement)) wrap.focus({ preventScroll: true }); }, 40);
      return api;
    },
    close(reason = 'close') {
      if (!api.isOpen) return;
      api.isOpen = false;
      wrap.classList.remove('act-show');
      if (modal) {
        const i = stack.indexOf(api);
        if (i >= 0) stack.splice(i, 1);
        if (wrap.contains(document.activeElement)) document.activeElement.blur();
        CTX?.input?.popModal?.();
      }
      CTX?.audio?.sfx?.('uiClose', { volume: 0.4 });
      setTimeout(() => { if (!api.isOpen) wrap.remove(); }, 320);
      onClose?.(reason);
    },
  };
  if (closeButton) {
    const x = el('button', 'act-x', icon('close', 18));
    x.type = 'button';
    x.title = 'Close (Esc)';
    x.addEventListener('click', () => api.close('button'));
    head.appendChild(x);
  }
  return api;
}

// Small persistent overlay chips (non-modal), e.g. the TV remote or speedometer.
export function overlay(cls = '') {
  const o = el('div', `act-overlay ${cls}`);
  return {
    root: o,
    show() { root().appendChild(o); requestAnimationFrame(() => o.classList.add('act-show')); return this; },
    hide() { o.classList.remove('act-show'); setTimeout(() => { if (!o.classList.contains('act-show')) o.remove(); }, 320); },
  };
}

// Full-screen fade to black (sleep) and white flash (camera).
export function fade(to, ms = 900, color = '#050607') {
  let f = document.getElementById('act-fade');
  if (!f) {
    f = el('div');
    f.id = 'act-fade';
    root().appendChild(f);
  }
  f.style.background = color;
  f.style.transitionDuration = `${ms}ms`;
  // force style flush so the transition runs
  void f.offsetWidth;
  f.style.opacity = to ? '1' : '0';
  f.style.pointerEvents = to ? 'auto' : 'none';
  return new Promise((r) => setTimeout(r, ms));
}

export function flash() {
  const f = el('div', 'act-flash');
  root().appendChild(f);
  requestAnimationFrame(() => f.classList.add('go'));
  setTimeout(() => f.remove(), 700);
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function stars(n, max = 3) {
  let s = '';
  for (let i = 0; i < max; i++) s += `<span class="act-star ${i < n ? 'on' : ''}">${icon('star', 22)}</span>`;
  return `<div class="act-stars">${s}</div>`;
}

export const escapeHtml = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
