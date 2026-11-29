// Time & weather panel (T): time slider + presets, auto time & speed, weather.
import { h, fmtHour, phaseOf } from './dom.js';
import { icon, WEATHER_ICON } from './icons.js';

const WEATHERS = [['sunny', 'Clear'], ['cloudy', 'Cloudy'], ['rain', 'Rain'], ['heavyRain', 'Downpour'], ['fog', 'Fog'], ['storm', 'Storm']];
const PRESETS = [['Sunrise', 6.5, 'sunset'], ['Midday', 12.5, 'sun'], ['Golden hour', 18.3, 'sunset'], ['Night', 22.5, 'moon']];
const SPEEDS = [[0.5, '½×'], [1, '1×'], [4, '4×'], [12, '12×']];
const PHASE = { dawn: 'Dawn', morning: 'Morning', noon: 'Midday', afternoon: 'Afternoon', sunset: 'Sunset', evening: 'Evening', night: 'Night' };

export function createTimeWeather(ctx, ui) {
  const { state, bus } = ctx;
  const E = () => state.env;
  const hour = () => ctx.env?.hour ?? E().time ?? 12;
  const weather = () => ctx.env?.weather ?? E().weather ?? 'sunny';
  const auto = () => ctx.env?.autoTime ?? E().autoTime;
  const scaleOf = () => ctx.env?.timeScale ?? E().timeScale ?? 1;

  const el = h('section', { class: 'panel side-panel time-panel', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Time and weather', tabindex: '-1' });
  el.innerHTML = `
    <header class="side-head"><div><p class="eyebrow">Atmosphere</p><h2 class="display">Time & weather</h2></div>
      <button type="button" class="icon-btn tw-close" aria-label="Close (Esc)">${icon('close')}</button></header>
    <div class="tw-clock"><span class="tw-icon"></span><div><b class="tw-time display">--:--</b><span class="tw-phase"></span></div></div>
    <label class="field"><span class="field-label">Time of day</span>
      <input type="range" class="tw-slider" min="0" max="23.99" step="0.05" aria-label="Time of day"></label>
    <div class="tw-ticks"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
    <div class="chip-row tw-presets">${PRESETS.map(([n, hh, ic]) => `<button type="button" class="chip-btn" data-hour="${hh}">${icon(ic)}<span>${n}</span></button>`).join('')}</div>
    <div class="field-row"><span class="field-label">Time passes</span>
      <label class="switch"><input type="checkbox" class="tw-auto"><i></i><span>Auto</span></label></div>
    <div class="segmented tw-speed" role="radiogroup" aria-label="Time speed">${SPEEDS.map(([s, l]) => `<button type="button" data-speed="${s}">${l}</button>`).join('')}</div>
    <p class="small-meta">At 1× one hour passes every real minute.</p>
    <span class="field-label">Weather</span>
    <div class="weather-grid" role="radiogroup" aria-label="Weather">${WEATHERS.map(([k, l]) => `<button type="button" class="weather-btn" data-weather="${k}">${icon(WEATHER_ICON[k])}<span>${l}</span></button>`).join('')}</div>`;
  const $ = (s) => el.querySelector(s);
  const slider = $('.tw-slider');
  $('.tw-close').onclick = () => ui.closePanel(el);

  function setTime(hh) {
    if (ctx.env?.setTime) ctx.env.setTime(hh); else { E().time = hh; ctx.requestSave(); }
    refresh();
  }
  slider.addEventListener('input', () => setTime(Number(slider.value)));
  $('.tw-presets').addEventListener('click', (e) => { const b = e.target.closest('[data-hour]'); if (b) setTime(Number(b.dataset.hour)); });
  $('.tw-auto').addEventListener('change', (e) => {
    if (ctx.env?.setAutoTime) ctx.env.setAutoTime(e.target.checked); else { E().autoTime = e.target.checked; ctx.requestSave(); }
    refresh();
  });
  $('.tw-speed').addEventListener('click', (e) => {
    const b = e.target.closest('[data-speed]');
    if (!b) return;
    const s = Number(b.dataset.speed);
    if (ctx.env?.setTimeScale) ctx.env.setTimeScale(s); else { E().timeScale = s; ctx.requestSave(); }
    if (!auto()) { if (ctx.env?.setAutoTime) ctx.env.setAutoTime(true); else E().autoTime = true; }
    refresh();
  });
  $('.weather-grid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-weather]');
    if (!b) return;
    if (ctx.env?.setWeather) ctx.env.setWeather(b.dataset.weather); else { E().weather = b.dataset.weather; ctx.requestSave(); }
    refresh();
  });

  function refresh() {
    const hh = hour();
    const ph = ctx.env?.phase || phaseOf(hh);
    const wx = weather();
    $('.tw-time').textContent = fmtHour(hh);
    $('.tw-phase').textContent = PHASE[ph] || '';
    $('.tw-icon').innerHTML = icon(wx === 'sunny' ? (ph === 'night' || ph === 'evening' ? 'moon' : 'sun') : WEATHER_ICON[wx]);
    if (document.activeElement !== slider) slider.value = hh;
    el.style.setProperty('--sky', `${(hh / 24) * 100}%`);
    $('.tw-auto').checked = !!auto();
    for (const b of el.querySelectorAll('[data-speed]')) { const on = auto() && Number(b.dataset.speed) === scaleOf(); b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); }
    for (const b of el.querySelectorAll('[data-weather]')) { const on = b.dataset.weather === wx; b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on)); }
  }
  bus.on('env:weather', () => { if (ui.isOpen(el)) refresh(); });

  let acc = 0;
  return {
    el,
    open() { refresh(); ui.openPanel(el); requestAnimationFrame(() => slider.focus({ preventScroll: true })); },
    update(dt) { if (!ui.isOpen(el)) return; acc += dt; if (acc > 0.25) { acc = 0; refresh(); } },
  };
}
