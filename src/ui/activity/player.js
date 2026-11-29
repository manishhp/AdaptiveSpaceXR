// Music player panel (speakers / playMusic / computer Music app) with track
// list, transport, volume, room lighting scenes and a live spectrum.
import { el, icon, button } from './base.js';

export function buildPlayerUI(player, { scenes, onScene, compact = false } = {}) {
  const wrap = el('div', `act-player ${compact ? 'compact' : ''}`);
  wrap.innerHTML = `
    <div class="act-np">
      <canvas class="act-spectrum" width="360" height="90"></canvas>
      <div class="act-np-meta"><div class="act-kicker">Now playing</div><div class="act-np-title"></div><div class="act-np-artist"></div></div>
    </div>
    <div class="act-transport"></div>
    <label class="act-slider"><span>${icon('volDown', 16)}</span><input type="range" min="0" max="100" step="1"><span>${icon('volUp', 16)}</span></label>
    <div class="act-tracks"></div>
    ${scenes ? '<div class="act-section-title">Room ambience</div><div class="act-scenes"></div>' : ''}`;
  const tr = wrap.querySelector('.act-transport');
  const prev = button('', { icon: 'prev', cls: 'act-icon-btn', title: 'Previous', onClick: () => player.prev() });
  const play = button('', { icon: 'play', cls: 'act-icon-btn act-primary act-big', title: 'Play / pause (Space)', onClick: () => player.toggle() });
  const next = button('', { icon: 'next', cls: 'act-icon-btn', title: 'Next', onClick: () => player.next() });
  tr.append(prev, play, next);
  const vol = wrap.querySelector('input[type=range]');
  vol.value = Math.round(player.volume * 100);
  vol.addEventListener('input', () => player.setVolume(vol.value / 100));
  const list = wrap.querySelector('.act-tracks');
  player.tracks.forEach((t, i) => {
    const b = el('button', 'act-track', `<span class="act-dot" style="background:${t.color}"></span><span class="act-track-t">${t.title}</span><span class="act-track-a">${t.artist} · ${t.bpm} bpm</span>`);
    b.type = 'button';
    b.addEventListener('click', () => player.select(i));
    list.appendChild(b);
  });
  if (scenes) {
    const sc = wrap.querySelector('.act-scenes');
    for (const s of scenes) {
      const b = button(s.label, { icon: s.icon, cls: 'act-chip', onClick: () => { onScene(s.id); [...sc.children].forEach((c) => c.classList.toggle('on', c === b)); } });
      sc.appendChild(b);
    }
  }
  const cv = wrap.querySelector('canvas');
  const g = cv.getContext('2d');
  const data = new Uint8Array(64);
  let raf = 0;
  function render() {
    raf = requestAnimationFrame(render);
    if (!wrap.isConnected) return;
    const w = cv.width, h = cv.height;
    g.clearRect(0, 0, w, h);
    const an = player.analyser;
    if (an) an.getByteFrequencyData(data); else data.fill(0);
    const n = 40;
    const bw = w / n;
    const col = player.track.color;
    for (let i = 0; i < n; i++) {
      const v = player.playing ? data[Math.min(data.length - 1, Math.floor(i * 1.3))] / 255 : 0.04;
      const bh = Math.max(2, v * h * 0.95);
      g.fillStyle = col;
      g.globalAlpha = 0.35 + v * 0.65;
      g.fillRect(i * bw + 1, h - bh, bw - 3, bh);
    }
    g.globalAlpha = 1;
  }
  render();
  function sync() {
    const t = player.track;
    wrap.querySelector('.act-np-title').textContent = t.title;
    wrap.querySelector('.act-np-artist').textContent = `${t.artist}${player.available ? '' : ' · audio unavailable'}`;
    play.innerHTML = icon(player.playing ? 'pause' : 'play', 22);
    [...list.children].forEach((c, i) => c.classList.toggle('on', i === player.index));
    vol.value = Math.round(player.volume * 100);
  }
  const off = player.onChange(sync);
  sync();
  return { root: wrap, sync, destroy() { off(); cancelAnimationFrame(raf); } };
}
