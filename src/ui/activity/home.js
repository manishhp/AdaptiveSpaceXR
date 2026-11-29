// Home life panels: book reader, sleep / wake-time chooser, study timer.
import { el, icon, button, fmtTime } from './base.js';

export const BOOKS = [
  {
    title: 'The House by the River', author: 'E. Marlow', color: '#5b3a2e',
    pages: [
      'The house had stood empty for eleven winters before anyone thought to open its shutters. Ivy had found the cornices, and swallows had found the eaves, and the river — patient as ever — had kept on running past the garden wall as if nothing at all had changed.',
      'It was the light that persuaded her. Even through the dust on the tall south windows, the late sun came in gold and generous, laying long rectangles across the boards of the great hall. She stood in one of them and felt, absurdly, that the house was glad of her.',
      'The first room she restored was the kitchen. Not because it was the most beautiful, but because a house without a working stove is only a museum, and she had not come here to keep a museum. She had come here to live.',
      'By midsummer the terrace doors opened again. In the evenings she carried her supper down to the water and watched the boats slide by, their lamps lit one by one, until the river was a ribbon of small stars.',
      'People asked her, later, how long it had taken. She never knew how to answer. A house is not finished the way a book is finished. It is finished the way a garden is — again and again, every spring.',
    ],
  },
  {
    title: 'Notes on Light', author: 'A. Veyra', color: '#2f4a5e',
    pages: [
      'Architecture begins with a question about light. Where does it enter, and what does it touch first? A staircase lit from above feels like an ascent; the same stair lit from below feels like a descent into a cellar.',
      'Warm light flatters skin and timber; cool light flatters stone and steel. The best rooms use both: a cool, even daylight from the north, and small pools of warm lamplight near the places where people sit.',
      'Never light a room evenly. Evenness is the language of offices and waiting rooms. Let there be corners that fall into soft shadow, so that the lit places feel like invitations.',
      'At dusk, turn the lamps on before the room is dark. The moment when inside and outside are equally bright is the most beautiful moment a window ever has.',
    ],
  },
  {
    title: 'A Gardener\'s Year', author: 'H. Lindqvist', color: '#3e5e3a',
    pages: [
      'January. The garden is asleep, but the gardener is not. Order seeds, sharpen the secateurs, and walk the beds in the frost to remember where the light falls longest.',
      'April. Everything happens at once. Sow the herbs by the kitchen door — basil, thyme, chives — so they can be picked in slippers.',
      'July. Water in the evening, deeply and slowly. A plant that is watered a little every day learns to keep its roots shallow; a plant watered well once in a while sends them down to find the cool.',
      'October. Plant bulbs for a spring you cannot yet imagine. There is no more hopeful act in the whole calendar.',
    ],
  },
];

export function buildReader(book, { onTurn, onClose }) {
  const wrap = el('div', 'act-book');
  let page = 0;
  wrap.innerHTML = `<div class="act-book-spread"><div class="act-page left"></div><div class="act-page right"></div></div><div class="act-row act-book-nav"></div>`;
  const L = wrap.querySelector('.left');
  const R = wrap.querySelector('.right');
  const nav = wrap.querySelector('.act-book-nav');
  const prev = button('', { icon: 'left', cls: 'act-icon-btn', title: 'Previous page (←)', onClick: () => turn(-1) });
  const info = el('span', 'act-book-info');
  const next = button('', { icon: 'right', cls: 'act-icon-btn', title: 'Next page (→)', onClick: () => turn(1) });
  nav.append(prev, info, next, button('Close book', { icon: 'book', onClick: () => onClose?.() }));
  const spreads = Math.ceil((book.pages.length + 1) / 2);
  function render(dir = 0) {
    const pages = [`<div class="act-book-title"><div class="act-kicker">${book.author}</div><div class="act-display">${book.title}</div><div class="act-orn">${icon('sparkle', 18)}</div></div>`, ...book.pages.map((p, i) => `<p>${p}</p><div class="act-folio">${i + 1}</div>`)];
    L.innerHTML = pages[page * 2] || '';
    R.innerHTML = pages[page * 2 + 1] || '<div class="act-book-end">— Fin —</div>';
    info.textContent = `${page + 1} / ${spreads}`;
    if (dir) { wrap.classList.remove('turn-l', 'turn-r'); void wrap.offsetWidth; wrap.classList.add(dir > 0 ? 'turn-r' : 'turn-l'); }
  }
  function turn(d) {
    const np = Math.max(0, Math.min(spreads - 1, page + d));
    if (np === page) return;
    page = np;
    render(d);
    onTurn?.(page, spreads);
  }
  render();
  return { root: wrap, turn, get page() { return page; }, get last() { return page === spreads - 1; } };
}

export function buildSleep({ onChoose }) {
  const wrap = el('div', 'act-cards act-sleep');
  const opts = [
    { id: 'morning', label: 'Wake in the morning', time: '07:00', hour: 7, ic: 'sunset' },
    { id: 'noon', label: 'Sleep until noon', time: '12:00', hour: 12, ic: 'sun' },
    { id: 'evening', label: 'Nap until evening', time: '18:30', hour: 18.5, ic: 'moon' },
  ];
  opts.forEach((o, i) => {
    const c = el('button', 'act-card', `<div class="act-card-ico">${icon(o.ic, 26)}</div><div class="act-card-t">${o.label}</div><div class="act-card-d act-display">${o.time}</div><kbd>${i + 1}</kbd>`);
    c.type = 'button';
    c.addEventListener('click', () => onChoose(o));
    wrap.appendChild(c);
  });
  return { root: wrap, options: opts };
}

export function buildStudy({ onStart, onPause, onReset }) {
  const wrap = el('div', 'act-study');
  wrap.innerHTML = `
    <div class="act-ring big" style="--p:0"><b class="act-study-t">25:00</b><span class="act-study-s">Ready to focus</span></div>
    <div class="act-row act-presets"></div>
    <div class="act-row act-study-ctl"></div>
    <div class="act-step-d">Sessions run in simulated time (1 s = 1 min) with focus music on the sound system.</div>`;
  const pre = wrap.querySelector('.act-presets');
  let minutes = 25;
  const presets = [15, 25, 50];
  presets.forEach((m) => {
    const b = button(`${m} min`, { cls: `act-chip ${m === 25 ? 'on' : ''}`, onClick: () => { minutes = m; [...pre.children].forEach((c) => c.classList.toggle('on', c === b)); set(0, m * 60, false); } });
    pre.appendChild(b);
  });
  const ctl = wrap.querySelector('.act-study-ctl');
  const go = button('Start focus', { icon: 'play', cls: 'act-primary', kbd: 'Space', onClick: () => onStart(minutes) });
  ctl.append(go, button('Pause', { icon: 'pause', onClick: () => onPause() }), button('Reset', { icon: 'stop', onClick: () => onReset() }));
  function set(frac, remaining, running, label) {
    wrap.querySelector('.act-ring').style.setProperty('--p', Math.round(frac * 100));
    wrap.querySelector('.act-study-t').textContent = fmtTime(remaining);
    wrap.querySelector('.act-study-s').textContent = label || (running ? 'Focusing…' : 'Ready to focus');
  }
  set(0, minutes * 60, false);
  return { root: wrap, set, get minutes() { return minutes; } };
}
