// Procedural TV channels drawn on a canvas (used as the 3D screen texture) and
// the small remote-control overlay shown while watching.
import { el, icon, overlay } from './base.js';

export const CHANNELS = [
  { id: 'nature', name: 'Wild Planet', show: 'Rivers of the North' },
  { id: 'news', name: 'Estate News 24', show: 'Evening Bulletin' },
  { id: 'sports', name: 'Sport One', show: 'Premier Football — Live' },
  { id: 'music', name: 'Lounge FM Visual', show: 'Golden Hour Mix' },
];

const HEADLINES = [
  'Restoration of historic riverside mansion nears completion',
  'Mild weather expected along the valley this weekend',
  'Local garden show opens with record entries',
  'Architects praise return of craftsmanship in home design',
  'River regatta returns after ten years',
  'Markets steady as design sector reports strong quarter',
];

function hash(n) { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); }

function drawNature(g, t, w, h) {
  const sky = g.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, '#f4b36c'); sky.addColorStop(0.55, '#f7d9a8'); sky.addColorStop(1, '#bcd3d6');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  // sun
  g.fillStyle = 'rgba(255,244,214,0.95)';
  g.beginPath(); g.arc(w * 0.72, h * 0.3, h * 0.08, 0, Math.PI * 2); g.fill();
  // mountain layers with parallax
  const layers = [['#8a8fa6', 0.42, 0.05, 0.6], ['#5f6f7f', 0.52, 0.12, 0.9], ['#3a5348', 0.62, 0.25, 1.4]];
  for (const [c, base, amp, sp] of layers) {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) {
      const u = (x + t * 12 * sp) / w;
      const y = h * base - h * amp * (0.5 + 0.5 * Math.sin(u * 6.1) * Math.cos(u * 2.3 + 1.2));
      g.lineTo(x, y);
    }
    g.lineTo(w, h); g.fill();
  }
  // river
  const rv = g.createLinearGradient(0, h * 0.74, 0, h);
  rv.addColorStop(0, '#9fc2c6'); rv.addColorStop(1, '#2f5963');
  g.fillStyle = rv; g.fillRect(0, h * 0.74, w, h * 0.26);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5;
  for (let i = 0; i < 14; i++) {
    const y = h * 0.77 + hash(i) * h * 0.2;
    const x = ((hash(i + 9) * w + t * 30 * (1 + hash(i + 3))) % (w + 80)) - 40;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 30 + hash(i) * 30, y); g.stroke();
  }
  // birds
  g.strokeStyle = '#2a2a2a'; g.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const x = ((t * 40 + i * 70) % (w + 100)) - 50;
    const y = h * 0.22 + Math.sin(t + i) * 12 + i * 9;
    const f = Math.sin(t * 8 + i) * 6;
    g.beginPath(); g.moveTo(x - 9, y - f); g.quadraticCurveTo(x - 4, y - 3, x, y); g.quadraticCurveTo(x + 4, y - 3, x + 9, y - f); g.stroke();
  }
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(w * 0.06, h * 0.84, w * 0.5, h * 0.09);
  g.fillStyle = '#fff'; g.font = `600 ${Math.round(h * 0.04)}px Georgia, serif`;
  g.fillText('Rivers of the North — Episode 3', w * 0.08, h * 0.9);
}

function drawNews(g, t, w, h) {
  const bg = g.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#0d2340'); bg.addColorStop(1, '#173a63');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  // studio skyline
  g.fillStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 18; i++) { const bw = w / 18; const bh = h * (0.2 + hash(i) * 0.35); g.fillRect(i * bw, h * 0.62 - bh, bw - 4, bh); }
  // anchor
  const cx = w * 0.32, cy = h * 0.62;
  g.fillStyle = '#1d1d24'; g.beginPath(); g.ellipse(cx, cy + h * 0.02, w * 0.09, h * 0.16, 0, Math.PI, 0); g.fill();
  g.fillStyle = '#c99b7a'; g.beginPath(); g.arc(cx, cy - h * 0.2, h * 0.075, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2b1d16'; g.beginPath(); g.arc(cx, cy - h * 0.23, h * 0.075, Math.PI, 0); g.fill();
  const talk = Math.abs(Math.sin(t * 9)) * h * 0.012;
  g.fillStyle = '#6d3b33'; g.fillRect(cx - h * 0.02, cy - h * 0.17, h * 0.04, h * 0.006 + talk);
  // desk
  g.fillStyle = '#dfe6ef'; g.fillRect(w * 0.12, h * 0.6, w * 0.42, h * 0.06);
  // picture-in-picture
  g.fillStyle = '#0a1626'; g.fillRect(w * 0.58, h * 0.14, w * 0.36, h * 0.38);
  const pg = g.createLinearGradient(0, h * 0.14, 0, h * 0.52);
  pg.addColorStop(0, '#d9c6a4'); pg.addColorStop(1, '#7d8f7a');
  g.fillStyle = pg; g.fillRect(w * 0.59, h * 0.15, w * 0.34, h * 0.36);
  g.fillStyle = '#efe7da'; g.fillRect(w * 0.66, h * 0.3, w * 0.2, h * 0.18);
  g.fillStyle = '#7a5b45'; g.beginPath(); g.moveTo(w * 0.64, h * 0.31); g.lineTo(w * 0.76, h * 0.22); g.lineTo(w * 0.88, h * 0.31); g.fill();
  // lower third + ticker
  const idx = Math.floor(t / 7) % HEADLINES.length;
  g.fillStyle = '#b8212f'; g.fillRect(0, h * 0.72, w * 0.16, h * 0.1);
  g.fillStyle = '#fff'; g.font = `700 ${Math.round(h * 0.045)}px sans-serif`; g.fillText('LIVE', w * 0.035, h * 0.79);
  g.fillStyle = 'rgba(255,255,255,0.94)'; g.fillRect(w * 0.16, h * 0.72, w * 0.84, h * 0.1);
  g.fillStyle = '#0d2340'; g.font = `600 ${Math.round(h * 0.04)}px sans-serif`; g.fillText(HEADLINES[idx], w * 0.18, h * 0.785);
  g.fillStyle = '#0a1626'; g.fillRect(0, h * 0.86, w, h * 0.08);
  g.fillStyle = '#d6b27c'; g.font = `500 ${Math.round(h * 0.034)}px sans-serif`;
  const tick = HEADLINES.join('   •   ');
  const tw = g.measureText(tick).width + 60;
  const off = (t * 70) % tw;
  g.fillText(tick, w - off, h * 0.915); g.fillText(tick, w - off + tw, h * 0.915);
  const d = new Date();
  g.fillStyle = '#fff'; g.fillText(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, w * 0.9, h * 0.08);
}

function drawSports(g, t, w, h) {
  g.fillStyle = '#2f7a3a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#2f7a3a' : '#348440'; g.fillRect(i * w / 10, 0, w / 10, h); }
  g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2;
  g.strokeRect(w * 0.04, h * 0.08, w * 0.92, h * 0.84);
  g.beginPath(); g.moveTo(w / 2, h * 0.08); g.lineTo(w / 2, h * 0.92); g.stroke();
  g.beginPath(); g.arc(w / 2, h / 2, h * 0.14, 0, Math.PI * 2); g.stroke();
  g.strokeRect(w * 0.04, h * 0.3, w * 0.1, h * 0.4); g.strokeRect(w * 0.86, h * 0.3, w * 0.1, h * 0.4);
  const bx = w / 2 + Math.sin(t * 0.7) * w * 0.32 + Math.sin(t * 1.9) * w * 0.05;
  const by = h / 2 + Math.cos(t * 0.9) * h * 0.25;
  for (let i = 0; i < 20; i++) {
    const home = i < 10;
    const px = w * (home ? 0.15 + hash(i) * 0.5 : 0.35 + hash(i) * 0.5) + (bx - w / 2) * 0.4 * hash(i + 5) + Math.sin(t * 1.3 + i) * 10;
    const py = h * (0.15 + hash(i + 20) * 0.7) + (by - h / 2) * 0.3 + Math.cos(t * 1.1 + i) * 8;
    g.fillStyle = home ? '#e9e4da' : '#1f3c8a';
    g.beginPath(); g.arc(px, py, 6, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#fff'; g.beginPath(); g.arc(bx, by, 4, 0, Math.PI * 2); g.fill();
  // scoreboard
  const mins = Math.floor((t * 3) % 90) + 1;
  g.fillStyle = 'rgba(8,10,14,0.85)'; g.fillRect(w * 0.04, h * 0.02, w * 0.36, h * 0.09);
  g.fillStyle = '#fff'; g.font = `700 ${Math.round(h * 0.045)}px sans-serif`;
  g.fillText(`RIV  ${1 + Math.floor(t / 40) % 3}  -  1  MAN`, w * 0.06, h * 0.085);
  g.fillStyle = '#d6b27c'; g.fillText(`${mins}'`, w * 0.33, h * 0.085);
}

function drawMusic(g, t, w, h, spectrum) {
  const bg = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * 0.7);
  bg.addColorStop(0, '#2a1838'); bg.addColorStop(1, '#07060c');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const n = 48;
  for (let i = 0; i < n; i++) {
    const v = spectrum ? spectrum[i % spectrum.length] / 255 : (0.5 + 0.5 * Math.sin(t * 3 + i * 0.5)) * (0.4 + 0.6 * Math.abs(Math.sin(t * 1.7 + i * 0.13)));
    const a = (i / n) * Math.PI * 2 + t * 0.2;
    const r0 = h * 0.18, r1 = r0 + h * 0.25 * (0.15 + v);
    g.strokeStyle = `hsl(${(30 + i * 6 + t * 20) % 360}, 70%, ${55 + v * 20}%)`;
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * r0, h / 2 + Math.sin(a) * r0); g.lineTo(w / 2 + Math.cos(a) * r1, h / 2 + Math.sin(a) * r1); g.stroke();
  }
  g.fillStyle = 'rgba(214,178,124,0.9)'; g.beginPath(); g.arc(w / 2, h / 2, h * 0.15 * (1 + 0.04 * Math.sin(t * 4)), 0, Math.PI * 2); g.fill();
  g.fillStyle = '#120c18'; g.font = `italic 600 ${Math.round(h * 0.05)}px Georgia, serif`; g.textAlign = 'center';
  g.fillText('Lounge FM', w / 2, h / 2 + h * 0.015); g.textAlign = 'left';
}

export function drawChannel(g, ch, t, w, h, { spectrum, volume, banner } = {}) {
  const id = CHANNELS[ch].id;
  if (id === 'nature') drawNature(g, t, w, h);
  else if (id === 'news') drawNews(g, t, w, h);
  else if (id === 'sports') drawSports(g, t, w, h);
  else drawMusic(g, t, w, h, spectrum);
  if (banner > 0) {
    g.globalAlpha = Math.min(1, banner);
    g.fillStyle = 'rgba(10,10,12,0.75)'; g.fillRect(w * 0.62, h * 0.05, w * 0.34, h * 0.13);
    g.fillStyle = '#d6b27c'; g.font = `700 ${Math.round(h * 0.06)}px sans-serif`; g.fillText(String(ch + 1).padStart(2, '0'), w * 0.64, h * 0.14);
    g.fillStyle = '#fff'; g.font = `500 ${Math.round(h * 0.036)}px sans-serif`; g.fillText(CHANNELS[ch].name, w * 0.72, h * 0.13);
    if (volume != null) {
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(w * 0.64, h * 0.155, w * 0.3, h * 0.012);
      g.fillStyle = '#d6b27c'; g.fillRect(w * 0.64, h * 0.155, w * 0.3 * volume, h * 0.012);
    }
    g.globalAlpha = 1;
  }
  // subtle scanline vignette
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.65);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = v; g.fillRect(0, 0, w, h);
}

// Remote overlay: channel list, volume, buttons. Callbacks: onChannel(i), onVolume(d), onPower().
export function createRemote({ onChannel, onVolume, onPower }) {
  const o = overlay('act-remote');
  const r = o.root;
  r.innerHTML = `
    <div class="act-remote-head">${icon('tv', 18)}<div><div class="act-kicker">Now watching</div><div class="act-remote-ch"></div></div></div>
    <div class="act-remote-list"></div>
    <div class="act-remote-row">
      <button class="act-btn act-icon-btn" data-a="prev" title="Previous channel (← / Q)">${icon('left', 18)}</button>
      <button class="act-btn act-icon-btn" data-a="vdown" title="Volume down (-)">${icon('volDown', 18)}</button>
      <div class="act-meter"><i></i></div>
      <button class="act-btn act-icon-btn" data-a="vup" title="Volume up (+)">${icon('volUp', 18)}</button>
      <button class="act-btn act-icon-btn" data-a="next" title="Next channel (→ / F)">${icon('right', 18)}</button>
    </div>
    <div class="act-keys"><span><kbd>←</kbd><kbd>→</kbd> channel</span><span><kbd>−</kbd><kbd>+</kbd> volume</span><span><kbd>E</kbd> turn off</span></div>`;
  const list = r.querySelector('.act-remote-list');
  CHANNELS.forEach((c, i) => {
    const b = el('button', 'act-chip', `<b>${String(i + 1).padStart(2, '0')}</b> ${c.name}`);
    b.type = 'button';
    b.addEventListener('click', () => onChannel(i));
    list.appendChild(b);
  });
  r.querySelector('[data-a=prev]').onclick = () => onChannel('prev');
  r.querySelector('[data-a=next]').onclick = () => onChannel('next');
  r.querySelector('[data-a=vup]').onclick = () => onVolume(0.1);
  r.querySelector('[data-a=vdown]').onclick = () => onVolume(-0.1);
  void onPower;
  return {
    ...o,
    set(ch, vol) {
      r.querySelector('.act-remote-ch').textContent = `${CHANNELS[ch].name} · ${CHANNELS[ch].show}`;
      [...list.children].forEach((b, i) => b.classList.toggle('on', i === ch));
      r.querySelector('.act-meter i').style.width = `${Math.round(vol * 100)}%`;
    },
  };
}
