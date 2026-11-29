// Cooking mini-game panel: recipe chooser + a step engine (pick ingredients,
// timing chops, heat control, stirring, pouring, adding, oven timers, serve).
// The 3D food is driven by hooks.effect(name, value) (see systems/activities/food.js).
import { el, icon, button, stars, createPanel } from './base.js';

const ITEM_LABEL = {
  tomato: 'Tomatoes', garlic: 'Garlic', basil: 'Basil', parmesan: 'Parmesan', pasta: 'Spaghetti', eggs: 'Eggs', bread: 'Bread',
  butter: 'Butter', milk: 'Milk', beans: 'Coffee beans', tea: 'Tea leaves', honey: 'Honey', lemon: 'Lemon', dough: 'Pizza dough',
  sauce: 'Passata', mozzarella: 'Mozzarella', mushroom: 'Mushrooms', lettuce: 'Lettuce', cheese: 'Cheddar', ham: 'Ham',
};
const ITEM_COLOR = {
  tomato: '#c8321e', garlic: '#efe6d6', basil: '#3f8a32', parmesan: '#f0d58a', pasta: '#f3e0a0', eggs: '#f2e4cc', bread: '#b57a3c',
  butter: '#f6e08a', milk: '#fafafa', beans: '#5a3a22', tea: '#285a4a', honey: '#d99a1e', lemon: '#f2d03b', dough: '#f1dfb8',
  sauce: '#b02a17', mozzarella: '#fbf8ef', mushroom: '#cdb89a', lettuce: '#7cbf4a', cheese: '#f2b630', ham: '#e39a94',
};
const chip = (id) => `<span class="act-ing" style="--c:${ITEM_COLOR[id] || '#ccc'}"></span>`;

export function itemLabel(id) { return ITEM_LABEL[id] || id; }

// recipes: { id: { name, desc, icon, time, steps: [...] } }
export function openCooking(ctx, { recipes, title = 'Kitchen', kicker, onChoose, hooks, onClose }) {
  const panel = createPanel({ title, kicker: kicker || 'Cooking', icon: 'chef', position: 'right', cls: 'act-cook', onClose });
  let keyHandler = null;
  let upHandler = null;
  let frame = null; // per-frame step updater
  const offKey = ctx.bus.on('input:key', (ev) => { if (panel.isOpen && keyHandler && !ev.repeat) keyHandler(ev.code); });
  const offUp = ctx.bus.on('input:keyup', (ev) => { if (panel.isOpen && upHandler) upHandler(ev.code); });

  function chooser() {
    panel.setTitle('What shall we make?', 'Recipes');
    panel.body.innerHTML = '';
    const grid = el('div', 'act-cards');
    Object.entries(recipes).forEach(([id, r], i) => {
      const done = ctx.state.progress.activities?.[`cook:${id}`] || 0;
      const c = el('button', 'act-card', `<div class="act-card-ico">${icon(r.icon || 'chef', 26)}</div><div class="act-card-t">${r.name}</div><div class="act-card-d">${r.desc}</div><div class="act-card-m"><span>${icon('timer', 14)} ${r.time}</span><span>${r.steps.length} steps</span>${done ? `<span>${icon('check', 14)} ${done}×</span>` : ''}</div><kbd>${i + 1}</kbd>`);
      c.type = 'button';
      c.addEventListener('click', () => start(id));
      grid.appendChild(c);
    });
    panel.body.appendChild(grid);
    panel.footer.innerHTML = '<div class="act-keys"><span><kbd>1</kbd>–<kbd>6</kbd> choose</span><span><kbd>Esc</kbd> leave the kitchen</span></div>';
    keyHandler = (code) => {
      const m = /^Digit(\d)$/.exec(code);
      const ids = Object.keys(recipes);
      if (m && ids[+m[1] - 1]) start(ids[+m[1] - 1]);
    };
    upHandler = null;
  }

  let recipe = null, rid = null, stepIndex = 0, quality = 3, penalties = 0;
  function start(id) {
    rid = id; recipe = recipes[id]; stepIndex = 0; penalties = 0;
    onChoose?.(id);
    runStep();
  }

  function penalise(amount, text) {
    penalties += amount;
    if (text) flashMsg(text, 'bad');
  }
  function flashMsg(text, kind = 'good') {
    const m = panel.body.querySelector('.act-msg');
    if (!m) return;
    m.textContent = text;
    m.className = `act-msg show ${kind}`;
    clearTimeout(m._t);
    m._t = setTimeout(() => { m.className = 'act-msg'; }, 1400);
  }

  function header(step) {
    const n = recipe.steps.length;
    panel.setTitle(recipe.name, `Step ${stepIndex + 1} of ${n}`);
    panel.body.innerHTML = `
      <div class="act-steps">${recipe.steps.map((s, i) => `<i class="${i < stepIndex ? 'done' : i === stepIndex ? 'on' : ''}"></i>`).join('')}</div>
      <div class="act-step-t">${icon(step.icon || 'chef', 20)}<span>${step.title}</span></div>
      <div class="act-step-d">${step.desc || ''}</div>
      <div class="act-stage"></div>
      <div class="act-msg"></div>`;
    return panel.body.querySelector('.act-stage');
  }

  function next() {
    hooks.onStepEnd?.(recipe.steps[stepIndex], rid);
    frame = null;
    stepIndex++;
    if (stepIndex >= recipe.steps.length) finish();
    else setTimeout(runStep, 380);
  }

  function runStep() {
    const step = recipe.steps[stepIndex];
    const stage = header(step);
    hooks.onStepStart?.(step, rid);
    keyHandler = null; upHandler = null; frame = null;
    const T = STEP[step.type];
    T(step, stage);
  }

  // ---------------------------------------------------------------- step types
  const STEP = {
    pick(step, stage) {
      const need = new Set(step.items);
      const got = new Set();
      const all = [...step.items, ...(step.extra || [])].sort((a, b) => (a < b ? -1 : 1));
      const grid = el('div', 'act-fridge');
      all.forEach((id, i) => {
        const b = el('button', 'act-item', `${chip(id)}<span>${itemLabel(id)}</span><kbd>${i + 1}</kbd>`);
        b.type = 'button';
        b.addEventListener('click', () => pick(id, b));
        grid.appendChild(b);
      });
      stage.appendChild(grid);
      const left = el('div', 'act-need');
      stage.appendChild(left);
      const upd = () => { left.innerHTML = `Still needed: ${[...need].filter((x) => !got.has(x)).map((x) => `${chip(x)} ${itemLabel(x)}`).join(' &nbsp; ') || '<b>everything is here</b>'}`; };
      upd();
      function pick(id, b) {
        if (got.has(id)) return;
        if (!need.has(id)) { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 450); flashMsg(`${itemLabel(id)} isn't in this recipe`, 'bad'); hooks.sfx('click'); return; }
        got.add(id);
        b.classList.add('picked');
        hooks.sfx('select');
        hooks.effect('pick', id);
        upd();
        if (got.size === need.size) { flashMsg('All ingredients gathered'); setTimeout(next, 500); }
      }
      keyHandler = (code) => {
        const m = /^Digit(\d)$/.exec(code);
        if (m && all[+m[1] - 1]) pick(all[+m[1] - 1], grid.children[+m[1] - 1]);
      };
    },

    timing(step, stage) {
      const presses = step.presses || 4;
      let hits = 0, pos = 0, dir = 1;
      const speed = step.speed || 1.15;
      const zone = [0.4, 0.6];
      stage.innerHTML = `<div class="act-timing"><div class="act-zone"></div><div class="act-marker"></div></div>
        <div class="act-count"><b>0</b> / ${presses}</div>`;
      const bar = stage.querySelector('.act-timing');
      const z = stage.querySelector('.act-zone');
      const mk = stage.querySelector('.act-marker');
      const cnt = stage.querySelector('.act-count b');
      const place = () => { z.style.left = `${zone[0] * 100}%`; z.style.width = `${(zone[1] - zone[0]) * 100}%`; };
      place();
      const btn = button(step.action || 'Chop', { icon: step.icon || 'knife', cls: 'act-primary act-wide', kbd: 'Space', onClick: () => press() });
      stage.appendChild(btn);
      function press() {
        const ok = pos >= zone[0] && pos <= zone[1];
        bar.classList.remove('hit', 'miss'); void bar.offsetWidth; bar.classList.add(ok ? 'hit' : 'miss');
        if (ok) {
          hits++;
          cnt.textContent = hits;
          hooks.sfx(step.sfx || 'chop');
          hooks.effect(step.effect, hits / presses);
          const c = 0.3 + Math.random() * 0.4;
          zone[0] = c - 0.1 + hits * 0.006; zone[1] = c + 0.1 - hits * 0.006;
          place();
          if (hits >= presses) { flashMsg(step.done || 'Nicely done'); setTimeout(next, 400); frame = null; }
        } else { penalise(0.25, 'Missed — wait for the gold zone'); hooks.sfx('click'); }
      }
      keyHandler = (code) => { if (code === 'Space' || code === 'Enter') press(); };
      frame = (dt) => {
        pos += dir * dt * speed;
        if (pos > 1) { pos = 1; dir = -1; } else if (pos < 0) { pos = 0; dir = 1; }
        mk.style.left = `${pos * 100}%`;
      };
    },

    heat(step, stage) {
      const [lo, hi] = step.band;
      let heat = 0, prog = 0, burnT = 0;
      stage.innerHTML = `
        <div class="act-heat"><div class="act-heat-band" style="left:${lo * 100}%;width:${(hi - lo) * 100}%"></div><input type="range" min="0" max="100" value="0"></div>
        <div class="act-heat-l"><span>${icon('flame', 14)} Off</span><span>Low</span><span>Medium</span><span>High</span></div>
        <div class="act-progress"><i></i></div>`;
      const range = stage.querySelector('input');
      const bar = stage.querySelector('.act-progress i');
      range.addEventListener('input', () => { heat = range.value / 100; });
      hooks.loop?.(step.loop, 0);
      keyHandler = (code) => {
        if (code === 'ArrowRight' || code === 'KeyD') range.value = Math.min(100, +range.value + 10);
        else if (code === 'ArrowLeft' || code === 'KeyA') range.value = Math.max(0, +range.value - 10);
        heat = range.value / 100;
      };
      frame = (dt) => {
        hooks.effect('heat', heat);
        hooks.loopVolume?.(heat);
        if (heat >= lo && heat <= hi) {
          prog = Math.min(1, prog + dt / step.duration);
          if (heat > 0.05) stage.classList.remove('too-hot', 'too-cold');
        } else if (heat > hi) {
          prog = Math.min(1, prog + dt / step.duration * 0.6);
          burnT += dt;
          stage.classList.add('too-hot');
          if (burnT > 1.2) { burnT = 0; penalise(0.35, 'Too hot — turn it down!'); }
        } else stage.classList.add('too-cold');
        hooks.effect(step.effect, prog);
        bar.style.width = `${prog * 100}%`;
        if (prog >= 1) { frame = null; hooks.effect('heat', 0); hooks.loopVolume?.(0); hooks.loop?.(null); flashMsg(step.done || 'Perfect'); setTimeout(next, 450); }
      };
    },

    hold(step, stage) {
      const [lo, hi] = step.band;
      let fill = 0, holding = false, released = false;
      stage.innerHTML = `<div class="act-fill"><div class="act-fill-band" style="bottom:${lo * 100}%;height:${(hi - lo) * 100}%"></div><i></i></div>`;
      const level = stage.querySelector('.act-fill i');
      const btn = button(step.action || 'Hold to pour', { icon: 'drop', cls: 'act-primary act-wide', kbd: 'Hold Space' });
      btn.addEventListener('pointerdown', () => {
        if (released) return;
        holding = true; hooks.sfx(step.sfx || 'pour');
        window.addEventListener('pointerup', () => { if (holding) release(); }, { once: true });
      });
      stage.appendChild(btn);
      function release() {
        if (released || fill < 0.02) { holding = false; return; }
        holding = false; released = true;
        if (fill >= lo && fill <= hi) flashMsg(step.done || 'Just right');
        else if (fill < lo) penalise(0.5, 'A little short');
        else penalise(0.6, 'Overfilled!');
        frame = null;
        setTimeout(next, 500);
      }
      keyHandler = (code) => { if (code === 'Space' && !holding && !released) { holding = true; hooks.sfx(step.sfx || 'pour'); } };
      upHandler = (code) => { if (code === 'Space' && holding) release(); };
      frame = (dt) => {
        if (holding) {
          fill = Math.min(1.08, fill + dt / (step.duration || 2.2));
          hooks.effect(step.effect, Math.min(1, fill));
          if (fill >= 1.08) release();
        }
        level.style.height = `${Math.min(1, fill) * 100}%`;
      };
    },

    stir(step, stage) {
      const need = step.count || 8;
      let n = 0, last = '';
      stage.innerHTML = `<div class="act-stir"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="38"/><circle class="act-stir-dot" cx="50" cy="12" r="7"/></svg></div><div class="act-count"><b>0</b> / ${need}</div>`;
      const dot = stage.querySelector('.act-stir-dot');
      const cnt = stage.querySelector('.act-count b');
      const stir = (side) => {
        if (side && side === last) return; // alternate ←/→ for a full stir
        last = side;
        n++;
        cnt.textContent = n;
        dot.setAttribute('transform', `rotate(${n * 45} 50 50)`);
        hooks.effect('stir', n / need);
        if (n % 2) hooks.sfx('boil', { volume: 0.3 });
        if (n >= need) { hooks.effect('stir', 1); flashMsg('Well stirred'); keyHandler = null; setTimeout(next, 400); }
      };
      stage.appendChild(button(step.action || 'Stir', { icon: 'spoon', cls: 'act-primary act-wide', kbd: '← →', onClick: () => stir(null) }));
      keyHandler = (code) => {
        if (code === 'ArrowLeft' || code === 'KeyA') stir('l');
        else if (code === 'ArrowRight' || code === 'KeyD') stir('r');
        else if (code === 'Space') stir(null);
      };
    },

    add(step, stage) {
      const ordered = !!step.ordered;
      const items = step.items;
      const done = new Set();
      const grid = el('div', 'act-fridge');
      items.forEach((id, i) => {
        const base = id.replace(/\d$/, '');
        const b = el('button', 'act-item', `${chip(base)}<span>${step.labels?.[id] || itemLabel(base)}</span><kbd>${i + 1}</kbd>`);
        b.type = 'button';
        b.addEventListener('click', () => add(id, b, i));
        grid.appendChild(b);
      });
      stage.appendChild(grid);
      if (ordered) stage.appendChild(el('div', 'act-need', 'Build it in order, from the bottom up'));
      function add(id, b, i) {
        if (done.has(id)) return;
        if (ordered && i !== done.size) { b.classList.add('shake'); setTimeout(() => b.classList.remove('shake'), 450); penalise(0.15, `Next: ${step.labels?.[items[done.size]] || itemLabel(items[done.size].replace(/\d$/, ''))}`); return; }
        done.add(id);
        b.classList.add('picked');
        hooks.sfx(step.sfx || 'select');
        hooks.effect(step.effect, step.valueIsCount ? done.size / items.length : id);
        if (done.size === items.length) { flashMsg(step.done || 'Looks delicious'); setTimeout(next, 500); }
      }
      keyHandler = (code) => { const m = /^Digit(\d)$/.exec(code); if (m && items[+m[1] - 1]) add(items[+m[1] - 1], grid.children[+m[1] - 1], +m[1] - 1); };
    },

    timer(step, stage) {
      const [lo, hi] = step.window;
      let t = 0, out = false, dinged = false;
      stage.innerHTML = `<div class="act-oven"><div class="act-oven-win" style="left:${lo * 100}%;width:${(hi - lo) * 100}%"></div><i></i></div>
        <div class="act-oven-l"><span>Raw</span><span>Golden</span><span>Burnt</span></div><div class="act-oven-clock"></div>`;
      const bar = stage.querySelector('.act-oven i');
      const clock = stage.querySelector('.act-oven-clock');
      hooks.loop?.(step.loop, 0.6);
      const take = () => {
        if (out) return;
        out = true; frame = null;
        hooks.loop?.(null);
        hooks.sfx(step.sfx || 'microwave');
        if (t < lo) penalise(t < lo * 0.6 ? 1.2 : 0.6, 'Slightly under-done');
        else if (t > hi) penalise(t > 0.97 ? 1.6 : 0.8, 'A bit overdone…');
        else flashMsg(step.done || 'Perfectly golden');
        setTimeout(next, 600);
      };
      stage.appendChild(button(step.action || 'Take out', { icon: 'timer', cls: 'act-primary act-wide', kbd: 'Space', onClick: take }));
      keyHandler = (code) => { if (code === 'Space' || code === 'Enter') take(); };
      frame = (dt) => {
        t = Math.min(1, t + dt / step.duration);
        bar.style.width = `${t * 100}%`;
        const sim = Math.round(t * (step.simMinutes || 12));
        clock.textContent = `${sim} min${t >= lo && t <= hi ? ' · ready!' : ''}`;
        stage.classList.toggle('ready', t >= lo && t <= hi);
        if (t >= lo && !dinged) { dinged = true; hooks.sfx('ding'); }
        hooks.effect(step.effect, t);
        if (t >= 1) take();
      };
    },

    serve(step, stage) {
      stage.innerHTML = `<div class="act-serve">${icon('plate', 60)}</div>`;
      const go = () => { keyHandler = null; hooks.effect('plate', 1); hooks.sfx('dishes'); next(); };
      stage.appendChild(button(step.action || 'Plate & serve', { icon: 'check', cls: 'act-primary act-wide', kbd: 'Space', onClick: go }));
      keyHandler = (code) => { if (code === 'Space' || code === 'Enter') go(); };
    },
  };

  function finish() {
    quality = Math.max(1, Math.min(3, Math.round(3 - penalties)));
    const res = hooks.onFinish?.(rid, quality) || {};
    panel.setTitle(recipe.name, 'Served');
    panel.body.innerHTML = `<div class="act-result">${stars(quality)}<div class="act-result-t">${['', 'Homely', 'Delicious', 'Restaurant quality'][quality]}</div><div class="act-step-d">${res.text || 'Served.'}</div></div>`;
    const row = el('div', 'act-row');
    row.append(
      button('Cook something else', { icon: 'chef', onClick: () => { hooks.onRestart?.(); chooser(); } }),
      button('Done', { icon: 'check', cls: 'act-primary', kbd: 'E', onClick: () => panel.close('done') }),
    );
    panel.body.appendChild(row);
    keyHandler = (code) => { if (code === 'KeyE' || code === 'Enter') panel.close('done'); };
  }

  chooser();
  panel.open();
  const api = {
    panel,
    chooser,
    update(dt) { frame?.(dt); },
    destroy() { offKey(); offUp(); },
  };
  return api;
}
