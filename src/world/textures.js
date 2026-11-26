// Procedural canvas textures. Everything is drawn at runtime so the app has no
// image files to download or lose. Textures are mapped in metres (see uv.js), so
// `metres` says how much world space one tile of the texture covers.
import * as THREE from 'three';

let maxAniso = 8;
export function setMaxAnisotropy(v) { maxAniso = v; }

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cache = new Map();

function make(key, size, metres, draw, { color = true, w = size, h = size } = {}) {
  if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  if (metres) tex.repeat.set(1 / metres, 1 / metres);
  cache.set(key, tex);
  return tex;
}

const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

function speckle(g, w, h, n, r, alphaMax, light, seed) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${R() * alphaMax})`;
    g.fillRect(R() * w, R() * h, r * (0.5 + R()), r * (0.5 + R()));
  }
}

// Wooden floor planks running along U. hue/light pick oak vs walnut.
export function woodPlanks(name, { hue = 32, sat = 45, light = 52, metres = 2.4, plankPx = 85, seed = 4 } = {}) {
  return make(`wood-${name}`, 1024, metres, (g, w, h) => {
    const R = rng(seed);
    for (let y = 0; y < h; y += plankPx) {
      let x = -R() * 400;
      while (x < w) {
        const len = 300 + R() * 420;
        const l = light + (R() - 0.5) * 12;
        g.fillStyle = hsl(hue + (R() - 0.5) * 6, sat, l);
        g.fillRect(x, y, len, plankPx);
        // grain
        for (let k = 0; k < 26; k++) {
          const gy = y + R() * plankPx;
          g.strokeStyle = hsl(hue, sat, l - 8 - R() * 10, 0.18 + R() * 0.25);
          g.lineWidth = 0.6 + R() * 1.6;
          g.beginPath();
          g.moveTo(x, gy);
          const amp = R() * 4, freq = 0.004 + R() * 0.01;
          for (let px = 0; px <= len; px += 16) g.lineTo(x + px, gy + Math.sin(px * freq + k) * amp);
          g.stroke();
        }
        if (R() < 0.35) { // knot
          g.fillStyle = hsl(hue, sat, l - 20, 0.45);
          g.beginPath();
          g.ellipse(x + R() * len, y + plankPx / 2, 6 + R() * 8, 3 + R() * 3, 0, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = 'rgba(30,18,8,0.55)';
        g.fillRect(x, y, 2, plankPx); // end joint
        x += len;
      }
      g.fillStyle = 'rgba(30,18,8,0.6)';
      g.fillRect(0, y, w, 2); // plank seam
    }
  });
}

export function tiles(name, { px = 1024, count = 4, metres = 2.4, base = [210, 8, 86], vary = 4, grout = '#9a958c', groutPx = 6, seed = 9, marble = false } = {}) {
  return make(`tile-${name}`, px, metres, (g, w) => {
    const R = rng(seed);
    const s = w / count;
    g.fillStyle = grout;
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) {
      const [hh, ss, ll] = base;
      g.fillStyle = hsl(hh, ss, ll + (R() - 0.5) * vary);
      g.fillRect(i * s + groutPx / 2, j * s + groutPx / 2, s - groutPx, s - groutPx);
      if (marble) {
        g.save();
        g.beginPath();
        g.rect(i * s + groutPx / 2, j * s + groutPx / 2, s - groutPx, s - groutPx);
        g.clip();
        veins(g, i * s, j * s, s, R, 3);
        g.restore();
      }
    }
    speckle(g, w, w, 3000, 2, 0.05, false, seed + 1);
  });
}

export function tileBump(name, { px = 512, count = 4, metres = 2.4, groutPx = 3 } = {}) {
  return make(`tilebump-${name}`, px, metres, (g, w) => {
    const s = w / count;
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, w);
    g.fillStyle = '#fff';
    for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) {
      g.fillRect(i * s + groutPx / 2, j * s + groutPx / 2, s - groutPx, s - groutPx);
    }
  }, { color: false });
}

function veins(g, x0, y0, size, R, n) {
  for (let v = 0; v < n; v++) {
    let x = x0 + R() * size, y = y0;
    g.strokeStyle = `rgba(120,120,130,${0.15 + R() * 0.25})`;
    g.lineWidth = 0.6 + R() * 1.8;
    g.beginPath();
    g.moveTo(x, y);
    while (y < y0 + size) {
      x += (R() - 0.5) * 30;
      y += 8 + R() * 18;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}

export function marble(name = 'marble', metres = 1.5) {
  return make(`marble-${name}`, 1024, metres, (g, w) => {
    const R = rng(77);
    g.fillStyle = '#f1efea';
    g.fillRect(0, 0, w, w);
    veins(g, 0, 0, w, R, 14);
    speckle(g, w, w, 4000, 2, 0.04, false, 3);
  });
}

// Neutral paint / plaster: near-white with gentle mottling, tinted by material colour
export function plaster(name = 'plaster', metres = 2) {
  return make(`plaster-${name}`, 512, metres, (g, w) => {
    g.fillStyle = '#f4f4f4';
    g.fillRect(0, 0, w, w);
    const R = rng(12);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(${R() < 0.5 ? 255 : 200},${R() < 0.5 ? 255 : 200},${R() < 0.5 ? 255 : 200},0.05)`;
      g.beginPath();
      g.arc(R() * w, R() * w, 10 + R() * 60, 0, Math.PI * 2);
      g.fill();
    }
    speckle(g, w, w, 5000, 1.5, 0.06, false, 5);
  });
}

export function fabric(name = 'fabric', metres = 0.25) {
  return make(`fabric-${name}`, 256, metres, (g, w) => {
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, 0, w, w);
    for (let i = 0; i < w; i += 3) {
      g.fillStyle = 'rgba(0,0,0,0.06)';
      g.fillRect(i, 0, 1, w);
      g.fillRect(0, i, w, 1);
    }
    speckle(g, w, w, 2500, 1.5, 0.12, false, 8);
    speckle(g, w, w, 1500, 1.5, 0.12, true, 9);
  });
}

export function carpet(name = 'carpet', metres = 0.6) {
  return make(`carpet-${name}`, 512, metres, (g, w) => {
    g.fillStyle = '#d9d4cb';
    g.fillRect(0, 0, w, w);
    speckle(g, w, w, 30000, 2, 0.14, false, 21);
    speckle(g, w, w, 20000, 2, 0.12, true, 22);
  });
}

export function rugPattern(style) {
  const palettes = {
    living: ['#7d3b2e', '#d9b77e', '#2f4a57', '#efe4cc'],
    runner: ['#3e4f63', '#c5a46d', '#8b3a32', '#e9dfc8'],
    bedroom: ['#d6d0c4', '#9fa8b5', '#6e7d91', '#f2efe8'],
    study: ['#4b3a2a', '#a7824e', '#2e4637', '#e2d6bd'],
  };
  const [a, b, c, d] = palettes[style] || palettes.living;
  return make(`rug-${style}`, 512, 0, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h);
    g.fillStyle = d; g.fillRect(24, 24, w - 48, h - 48);
    g.fillStyle = b; g.fillRect(40, 40, w - 80, h - 80);
    g.fillStyle = a; g.fillRect(56, 56, w - 112, h - 112);
    g.save();
    g.translate(w / 2, h / 2);
    for (let r = 0; r < 6; r++) {
      g.rotate(Math.PI / 3);
      g.fillStyle = r % 2 ? c : b;
      g.beginPath();
      g.moveTo(0, 0); g.lineTo(60, 120); g.lineTo(0, 170); g.lineTo(-60, 120);
      g.closePath(); g.fill();
    }
    g.fillStyle = d;
    g.beginPath(); g.arc(0, 0, 34, 0, Math.PI * 2); g.fill();
    g.restore();
    for (let i = 70; i < w - 70; i += 28) {
      g.fillStyle = c;
      g.beginPath(); g.arc(i, 70, 6, 0, 7); g.arc(i, h - 70, 6, 0, 7); g.fill();
    }
    speckle(g, w, h, 12000, 1.5, 0.12, false, 31);
    speckle(g, w, h, 6000, 1.5, 0.1, true, 32);
  });
}

export function grass() {
  return make('grass', 1024, 4, (g, w) => {
    g.fillStyle = '#4f7a35';
    g.fillRect(0, 0, w, w);
    const R = rng(41);
    for (let i = 0; i < 400; i++) {
      g.fillStyle = hsl(90 + R() * 20, 35 + R() * 15, 22 + R() * 14, 0.12);
      g.beginPath(); g.arc(R() * w, R() * w, 20 + R() * 90, 0, 7); g.fill();
    }
    for (let i = 0; i < 26000; i++) {
      const x = R() * w, y = R() * w;
      g.strokeStyle = hsl(80 + R() * 35, 35 + R() * 25, 22 + R() * 28, 0.7);
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 4, y - 3 - R() * 6); g.stroke();
    }
  });
}

export function pavers(name = 'pavers', metres = 1.2) {
  return make(`pavers-${name}`, 512, metres, (g, w) => {
    const R = rng(55);
    g.fillStyle = '#6e675c';
    g.fillRect(0, 0, w, w);
    const rows = 4, rh = w / rows;
    for (let r = 0; r < rows; r++) {
      let x = r % 2 ? -rh * 0.5 : 0;
      while (x < w) {
        const len = rh * (1 + R() * 0.8);
        g.fillStyle = hsl(35, 8 + R() * 6, 58 + R() * 12);
        g.fillRect(x + 3, r * rh + 3, len - 6, rh - 6);
        x += len;
      }
    }
    speckle(g, w, w, 9000, 2, 0.12, false, 56);
  });
}

export function siding() {
  return make('siding', 512, 1.6, (g, w) => {
    const R = rng(61);
    const n = 10, bh = w / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = hsl(40, 18, 86 + (R() - 0.5) * 3);
      g.fillRect(0, i * bh, w, bh);
      g.fillStyle = 'rgba(60,50,40,0.28)';
      g.fillRect(0, i * bh + bh - 4, w, 4);
      g.fillStyle = 'rgba(255,255,255,0.3)';
      g.fillRect(0, i * bh, w, 2);
    }
    speckle(g, w, w, 4000, 1.5, 0.05, false, 62);
  });
}

export function roofTiles() {
  return make('roof', 512, 2, (g, w) => {
    const R = rng(71);
    const rows = 12, rh = w / rows, cols = 10, cw = w / cols;
    g.fillStyle = '#2c2a2a';
    g.fillRect(0, 0, w, w);
    for (let r = 0; r < rows; r++) for (let c = -1; c < cols + 1; c++) {
      const x = c * cw + (r % 2 ? cw / 2 : 0);
      g.fillStyle = hsl(12 + R() * 8, 30 + R() * 10, 30 + R() * 10);
      g.fillRect(x + 1, r * rh + 1, cw - 2, rh - 3);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x + 1, r * rh + rh - 6, cw - 2, 4);
    }
  });
}

export function brick() {
  return make('brick', 512, 1.2, (g, w) => {
    const R = rng(81);
    g.fillStyle = '#a49c90';
    g.fillRect(0, 0, w, w);
    const rows = 16, rh = w / rows, bw = w / 4;
    for (let r = 0; r < rows; r++) for (let c = -1; c < 5; c++) {
      const x = c * bw + (r % 2 ? bw / 2 : 0);
      g.fillStyle = hsl(10 + R() * 10, 35 + R() * 15, 34 + R() * 10);
      g.fillRect(x + 3, r * rh + 3, bw - 6, rh - 6);
    }
  });
}

// Abstract painting for wall art, seeded so each frame differs
export function painting(seed) {
  return make(`art-${seed}`, 512, 0, (g, w, h) => {
    const R = rng(seed * 97 + 5);
    const baseHue = R() * 360;
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, hsl(baseHue, 40, 80));
    grd.addColorStop(1, hsl(baseHue + 40, 45, 60));
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = hsl(baseHue + R() * 160 - 80, 45 + R() * 30, 30 + R() * 45, 0.75);
      const t = R();
      g.beginPath();
      if (t < 0.4) g.arc(R() * w, R() * h, 30 + R() * 120, 0, Math.PI * 2);
      else if (t < 0.75) g.rect(R() * w, R() * h, 60 + R() * 200, 30 + R() * 160);
      else { g.moveTo(R() * w, R() * h); g.lineTo(R() * w, R() * h); g.lineTo(R() * w, R() * h); }
      g.fill();
    }
    g.strokeStyle = 'rgba(20,20,20,0.7)';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(R() * w, 0);
    g.bezierCurveTo(R() * w, R() * h, R() * w, R() * h, R() * w, h);
    g.stroke();
    speckle(g, w, h, 6000, 1.5, 0.07, false, seed);
  });
}

export function clockFace() {
  return make('clock', 256, 0, (g, w) => {
    g.fillStyle = '#f6f1e6';
    g.fillRect(0, 0, w, w);
    g.translate(w / 2, w / 2);
    g.fillStyle = '#222';
    for (let i = 0; i < 12; i++) {
      g.save();
      g.rotate((i / 12) * Math.PI * 2);
      g.fillRect(-3, -w * 0.45, 6, i % 3 ? 14 : 26);
      g.restore();
    }
  });
}

export function screenGlow() {
  return make('screen', 256, 0, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, '#1d3557');
    grd.addColorStop(0.5, '#457b9d');
    grd.addColorStop(1, '#e9c46a');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(20, 30, 120, 10);
    g.fillRect(20, 50, 80, 6);
    for (let i = 0; i < 6; i++) g.fillRect(20, 90 + i * 22, 200 - i * 20, 8);
  });
}
