// Shared physically based material library for the whole project. Every
// prominent surface (wood, marble, stone, fabric, leather, metal, glass...)
// comes from here so the house reads as one coherent premium style.
//
// Textures are generated on canvases at load time (no image downloads):
// an albedo map, a height map converted to a tangent-space normal map, and a
// roughness map. Everything is cached, so asking twice returns the same
// material. Textures are mapped in metres: use worldUV()/boxUV() from
// ../world/materials.js, or set geometry UVs in metres.
//
// API (see docs/ARCHITECTURE.md "Material library"):
//   MAT.wood(species, { finish })      species: oak|walnut|ebony|teak|ash|whiteOak|cherry|smokedOak|weathered
//   MAT.woodFloor(species, { pattern }) pattern: planks|herringbone|chevron
//   MAT.marble(kind)                   carrara|calacatta|nero|verde|travertine|emperador|onyx
//   MAT.stone(kind)                    limestone|slate|granite|sandstone|basalt|cobble|flagstone|riverRock
//   MAT.tile(kind)                     subway|hex|terracotta|zellige|largeFormat|mosaic
//   MAT.fabric(color, { weave })       linen|boucle|velvet|wool|cotton
//   MAT.leather(color)
//   MAT.metal(kind)                    chrome|brushedSteel|brass|gold|bronze|blackSteel|copper|aluminium|gunmetal
//   MAT.glass({ tint, frosted, opacity })
//   MAT.paint(color, { gloss })        gloss 0..1 (matte wall paint .. lacquer)
//   MAT.plaster(color)  MAT.venetian(color)  MAT.concrete(color)  MAT.terrazzo(base)
//   MAT.ceramic(color)  MAT.porcelain(color)  MAT.carpet(color)  MAT.rubber(color)
//   MAT.plastic(color, { gloss })  MAT.emissive(color, intensity)  MAT.screen()
//   MAT.leaf(color)  MAT.bark()  MAT.water()
//   MAT.dirty(material, amount)        a grimy / dusty copy for damaged states
//   MAT.grime()                        transparent decal material (stains, dust)
import * as THREE from 'three';

let anisotropy = 8;
export function setMatlibAnisotropy(a) { anisotropy = a; }

const texCache = new Map();
const matCache = new Map();
const cached = (key, build) => {
  if (!matCache.has(key)) matCache.set(key, build());
  return matCache.get(key);
};

// ------------------------------------------------------------------ helpers
export function rand(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const col = (c) => new THREE.Color(c);
const css = (c, a = 1) => {
  const k = col(c);
  return `rgba(${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)},${a})`;
};
const shade = (c, f) => {
  const k = col(c);
  const hsl = {};
  k.getHSL(hsl);
  return new THREE.Color().setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l * f)));
};

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

function toTexture(c, metres, color) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (metres) t.repeat.set(1 / metres, 1 / metres);
  return t;
}

// Height canvas (grey) -> tangent-space normal map canvas.
function heightToNormal(hc, strength = 2) {
  const n = hc.width;
  const src = hc.getContext('2d').getImageData(0, 0, n, n).data;
  const [c, g] = canvas(n);
  const out = g.createImageData(n, n);
  const H = (x, y) => src[(((y + n) % n) * n + ((x + n) % n)) * 4] / 255;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (H(x - 1, y) - H(x + 1, y)) * strength;
      const dy = (H(x, y - 1) - H(x, y + 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * n + x) * 4;
      out.data[i] = ((dx / l) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((-dy / l) * 0.5 + 0.5) * 255; // OpenGL convention (+Y up)
      out.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return c;
}

// Builds { map, normalMap, roughnessMap } from a painter that draws into an
// albedo context, a height context and a roughness context at once.
function texSet(key, size, metres, paint, { normal = 2, rough = true } = {}) {
  if (texCache.has(key)) return texCache.get(key);
  const [ac, a] = canvas(size);
  const [hc, h] = canvas(size);
  const [rc, r] = canvas(size);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, size, size);
  r.fillStyle = '#808080';
  r.fillRect(0, 0, size, size);
  paint(a, h, r, size, rand(hashStr(key)));
  const set = {
    map: toTexture(ac, metres, true),
    normalMap: normal ? toTexture(heightToNormal(hc, normal), metres, false) : null,
    roughnessMap: rough ? toTexture(rc, metres, false) : null,
  };
  texCache.set(key, set);
  return set;
}

function noise(g, size, R, n, rMin, rMax, colorFn) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colorFn(R());
    const rr = rMin + R() * (rMax - rMin);
    g.beginPath();
    g.arc(R() * size, R() * size, rr, 0, Math.PI * 2);
    g.fill();
  }
}

function grain(g, size, R, n, alpha, light = false) {
  const v = light ? 255 : 0;
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${v},${v},${v},${R() * alpha})`;
    g.fillRect(R() * size, R() * size, 1 + R() * 1.5, 1 + R() * 1.5);
  }
}

// ------------------------------------------------------------------ wood
const WOOD = {
  oak: { base: 0xb48a5a, dark: 0x7c5a35, rough: 0.55 },
  whiteOak: { base: 0xd2bb97, dark: 0xa58a63, rough: 0.6 },
  walnut: { base: 0x6b4a32, dark: 0x3e2a1c, rough: 0.5 },
  ebony: { base: 0x2b211c, dark: 0x140e0b, rough: 0.4 },
  teak: { base: 0xa06a3c, dark: 0x6b4223, rough: 0.55 },
  ash: { base: 0xd9c7a8, dark: 0xb19c7b, rough: 0.6 },
  cherry: { base: 0x8f4a2c, dark: 0x5c2c18, rough: 0.45 },
  smokedOak: { base: 0x5e4a3a, dark: 0x382a20, rough: 0.55 },
  weathered: { base: 0x8f8a80, dark: 0x5f5a52, rough: 0.9 },
};

function paintGrain(a, h, r, x, y, w, len, spec, R, vertical = false) {
  // base board
  const tone = R() * 0.18 + 0.91;
  a.fillStyle = css(shade(spec.base, tone));
  a.fillRect(x, y, vertical ? w : len, vertical ? len : w);
  // grain lines
  const lines = Math.max(6, Math.round(w / 2.2));
  for (let k = 0; k < lines; k++) {
    const off = R() * w;
    const amp = 1 + R() * 4, freq = 0.004 + R() * 0.012, ph = R() * 10;
    a.strokeStyle = css(spec.dark, 0.08 + R() * 0.22);
    a.lineWidth = 0.5 + R() * 1.6;
    h.strokeStyle = `rgba(0,0,0,${0.05 + R() * 0.08})`;
    h.lineWidth = a.lineWidth;
    for (const g of [a, h]) {
      g.beginPath();
      for (let p = 0; p <= len; p += 12) {
        const q = off + Math.sin(p * freq + ph) * amp;
        const px = vertical ? x + q : x + p, py = vertical ? y + p : y + q;
        if (p === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
    }
  }
  if (R() < 0.3) {
    const kx = vertical ? x + w / 2 : x + R() * len, ky = vertical ? y + R() * len : y + w / 2;
    a.fillStyle = css(spec.dark, 0.5);
    a.beginPath();
    a.ellipse(kx, ky, vertical ? 3 + R() * 4 : 6 + R() * 8, vertical ? 6 + R() * 8 : 3 + R() * 4, 0, 0, Math.PI * 2);
    a.fill();
  }
  r.fillStyle = `rgba(255,255,255,${R() * 0.12})`;
  r.fillRect(x, y, vertical ? w : len, vertical ? len : w);
}

function woodTex(species) {
  const spec = WOOD[species] || WOOD.oak;
  return texSet(`wood-${species}`, 1024, 1.2, (a, h, r, n, R) => {
    const board = n / 4;
    for (let i = 0; i < 4; i++) paintGrain(a, h, r, 0, i * board, board, n, spec, R);
    grain(a, n, R, 6000, 0.05);
  }, { normal: 1.5 });
}

function floorTex(species, pattern) {
  const spec = WOOD[species] || WOOD.oak;
  return texSet(`floor-${species}-${pattern}`, 1024, pattern === 'planks' ? 2.4 : 1.6, (a, h, r, n, R) => {
    if (pattern === 'planks') {
      const pw = n / 12;
      for (let row = 0; row < 12; row++) {
        let x = -R() * 300;
        while (x < n) {
          const len = 280 + R() * 420;
          paintGrain(a, h, r, x, row * pw, pw, len, spec, R);
          h.fillStyle = '#000';
          h.fillRect(x, row * pw, 2, pw);
          a.fillStyle = css(spec.dark, 0.6);
          a.fillRect(x, row * pw, 1.5, pw);
          x += len;
        }
        h.fillStyle = '#000';
        h.fillRect(0, row * pw, n, 2);
        a.fillStyle = css(spec.dark, 0.55);
        a.fillRect(0, row * pw, n, 1.5);
      }
    } else {
      // herringbone / chevron: 45deg blocks
      const bw = n / 16, bl = bw * 5;
      for (let col = -2; col < 18; col++) {
        for (let row = -6; row < 24; row++) {
          const ox = col * bw * 2, oy = row * bw * 2 + (col % 2) * bw;
          for (const dir of [0, 1]) {
            a.save(); h.save(); r.save();
            for (const g of [a, h, r]) {
              g.translate(ox + dir * bw, oy);
              g.rotate(dir ? -Math.PI / 4 : Math.PI / 4);
            }
            paintGrain(a, h, r, 0, 0, bw, bl, spec, R);
            h.strokeStyle = '#000';
            h.lineWidth = 2;
            h.strokeRect(0, 0, bl, bw);
            a.strokeStyle = css(spec.dark, 0.5);
            a.lineWidth = 1.2;
            a.strokeRect(0, 0, bl, bw);
            a.restore(); h.restore(); r.restore();
          }
        }
      }
    }
    grain(a, n, R, 5000, 0.05);
  }, { normal: 2.5 });
}

// ------------------------------------------------------------------ stone & marble
const MARBLE = {
  carrara: { base: 0xeeedea, vein: 0x8d929a, n: 18, rough: 0.12 },
  calacatta: { base: 0xf6f3ec, vein: 0xb08d5a, n: 9, rough: 0.1, bold: true },
  nero: { base: 0x1b1b1d, vein: 0xe9e6df, n: 10, rough: 0.12, bold: true },
  verde: { base: 0x1f3d33, vein: 0xd2dccf, n: 14, rough: 0.14 },
  travertine: { base: 0xd9c7a6, vein: 0xb39a74, n: 30, rough: 0.5, bands: true },
  emperador: { base: 0x5a3f2d, vein: 0xd8c2a0, n: 22, rough: 0.15 },
  onyx: { base: 0xe8d9b0, vein: 0xb9853f, n: 26, rough: 0.08, bands: true },
};

function marbleTex(kind) {
  const s = MARBLE[kind] || MARBLE.carrara;
  return texSet(`marble-${kind}`, 1024, 1.6, (a, h, r, n, R) => {
    a.fillStyle = css(s.base);
    a.fillRect(0, 0, n, n);
    noise(a, n, R, 220, 20, 120, (v) => css(shade(s.base, 0.94 + v * 0.1), 0.18));
    if (s.bands) {
      for (let y = 0; y < n; y += 3 + R() * 9) {
        a.fillStyle = css(shade(s.vein, 0.8 + R() * 0.4), 0.06 + R() * 0.1);
        a.fillRect(0, y, n, 1 + R() * 3);
      }
    }
    for (let v = 0; v < s.n; v++) {
      let x = R() * n, y = -20;
      const drift = (R() - 0.5) * 2;
      a.strokeStyle = css(s.vein, (s.bold ? 0.35 : 0.18) + R() * 0.35);
      a.lineWidth = (s.bold ? 1.5 : 0.6) + R() * (s.bold ? 4 : 1.8);
      a.beginPath();
      a.moveTo(x, y);
      while (y < n + 20) {
        x += (R() - 0.5) * 26 + drift * 6;
        y += 6 + R() * 16;
        a.lineTo(x, y);
      }
      a.stroke();
      a.lineWidth *= 0.35;
      a.stroke();
    }
    grain(a, n, R, 4000, 0.05);
    r.fillStyle = `rgb(${Math.round(s.rough * 255)},${Math.round(s.rough * 255)},${Math.round(s.rough * 255)})`;
    r.fillRect(0, 0, n, n);
    noise(r, n, R, 120, 10, 60, () => 'rgba(255,255,255,0.04)');
  }, { normal: 0.6 });
}

const STONE = {
  limestone: { base: 0xd8cfbd, rough: 0.8, joints: 'ashlar' },
  sandstone: { base: 0xc8a27a, rough: 0.85, joints: 'ashlar' },
  slate: { base: 0x4a4f55, rough: 0.6, joints: 'tile' },
  granite: { base: 0x77736e, rough: 0.35, joints: 'none', speck: true },
  basalt: { base: 0x34363a, rough: 0.7, joints: 'tile' },
  cobble: { base: 0x8a8378, rough: 0.9, joints: 'cobble' },
  flagstone: { base: 0x9b927f, rough: 0.85, joints: 'flag' },
  riverRock: { base: 0x7d786d, rough: 0.7, joints: 'none', speck: true },
};

function stoneTex(kind) {
  const s = STONE[kind] || STONE.limestone;
  return texSet(`stone-${kind}`, 1024, kind === 'cobble' ? 1.2 : 2.4, (a, h, r, n, R) => {
    a.fillStyle = css(s.base);
    a.fillRect(0, 0, n, n);
    noise(a, n, R, 900, 3, 30, (v) => css(shade(s.base, 0.85 + v * 0.3), 0.12));
    noise(h, n, R, 900, 3, 30, (v) => `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},0.05)`);
    if (s.speck) {
      grain(a, n, R, 30000, 0.35);
      grain(a, n, R, 15000, 0.3, true);
    } else grain(a, n, R, 12000, 0.08);
    const joint = (x, y, w, hh) => {
      h.strokeStyle = '#000'; h.lineWidth = 5; h.strokeRect(x, y, w, hh);
      a.strokeStyle = css(shade(s.base, 0.55), 0.85); a.lineWidth = 3; a.strokeRect(x, y, w, hh);
      r.strokeStyle = '#fff'; r.lineWidth = 5; r.strokeRect(x, y, w, hh);
    };
    if (s.joints === 'ashlar') {
      const rows = 6, rh = n / rows;
      for (let i = 0; i < rows; i++) {
        let x = i % 2 ? -rh : 0;
        while (x < n) { const w = rh * (1.6 + R() * 1.4); joint(x, i * rh, w, rh); x += w; }
      }
    } else if (s.joints === 'tile') {
      const k = 4, t = n / k;
      for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
        a.fillStyle = css(shade(s.base, 0.9 + R() * 0.2), 0.5);
        a.fillRect(i * t, j * t, t, t);
        joint(i * t, j * t, t, t);
      }
    } else if (s.joints === 'cobble' || s.joints === 'flag') {
      const cnt = s.joints === 'cobble' ? 110 : 26;
      for (let i = 0; i < cnt; i++) {
        const cx = R() * n, cy = R() * n, rr = (s.joints === 'cobble' ? 40 : 110) * (0.7 + R() * 0.6);
        a.fillStyle = css(shade(s.base, 0.8 + R() * 0.4), 0.9);
        h.fillStyle = `rgba(255,255,255,0.5)`;
        for (const g of [a, h]) {
          g.beginPath();
          for (let k = 0; k < 9; k++) {
            const ang = (k / 9) * Math.PI * 2, rad = rr * (0.75 + R() * 0.3);
            const px = cx + Math.cos(ang) * rad, py = cy + Math.sin(ang) * rad;
            if (k) g.lineTo(px, py); else g.moveTo(px, py);
          }
          g.closePath();
          g.fill();
        }
      }
    }
    r.globalCompositeOperation = 'source-over';
  }, { normal: 3 });
}

const TILE = {
  subway: { base: 0xf3f1ec, grout: 0xc9c5bd, w: 4, h: 8, rough: 0.12 },
  hex: { base: 0xe9e6e0, grout: 0x9b968e, w: 10, h: 10, rough: 0.2, hex: true },
  terracotta: { base: 0xb8643f, grout: 0xcab9a0, w: 6, h: 6, rough: 0.7 },
  zellige: { base: 0x2f6f6a, grout: 0xd8d2c4, w: 8, h: 8, rough: 0.08, glaze: true },
  largeFormat: { base: 0xd9d5cd, grout: 0xbab5ab, w: 2, h: 2, rough: 0.25 },
  mosaic: { base: 0xdfe8ea, grout: 0xf3f3f0, w: 20, h: 20, rough: 0.1, glaze: true },
};

function tileTex(kind) {
  const s = TILE[kind] || TILE.subway;
  return texSet(`tile-${kind}`, 1024, kind === 'largeFormat' ? 2.4 : 1.2, (a, h, r, n, R) => {
    a.fillStyle = css(s.grout);
    a.fillRect(0, 0, n, n);
    h.fillStyle = '#000';
    h.fillRect(0, 0, n, n);
    r.fillStyle = '#e0e0e0';
    r.fillRect(0, 0, n, n);
    const cw = n / s.w, chh = n / s.h, gap = Math.max(3, n / 260);
    for (let j = 0; j < s.h; j++) {
      for (let i = -1; i <= s.w; i++) {
        const x = i * cw + (kind === 'subway' && j % 2 ? cw / 2 : 0) + (s.hex && j % 2 ? cw / 2 : 0), y = j * chh;
        const tone = s.glaze ? 0.8 + R() * 0.4 : 0.95 + R() * 0.1;
        a.fillStyle = css(shade(s.base, tone));
        a.fillRect(x + gap, y + gap, cw - 2 * gap, chh - 2 * gap);
        h.fillStyle = '#d0d0d0';
        h.fillRect(x + gap, y + gap, cw - 2 * gap, chh - 2 * gap);
        const rv = Math.round(s.rough * 255);
        r.fillStyle = `rgb(${rv},${rv},${rv})`;
        r.fillRect(x + gap, y + gap, cw - 2 * gap, chh - 2 * gap);
        if (kind === 'largeFormat') {
          a.save();
          a.beginPath(); a.rect(x, y, cw, chh); a.clip();
          for (let v = 0; v < 5; v++) {
            a.strokeStyle = css(0x9a978f, 0.1 + R() * 0.15);
            a.lineWidth = 1 + R() * 2;
            a.beginPath();
            let px = x + R() * cw, py = y;
            a.moveTo(px, py);
            while (py < y + chh) { px += (R() - 0.5) * 30; py += 10 + R() * 20; a.lineTo(px, py); }
            a.stroke();
          }
          a.restore();
        }
      }
    }
    grain(a, n, R, 3000, 0.04);
  }, { normal: 2 });
}

// ------------------------------------------------------------------ soft goods
function fabricTex(weave) {
  return texSet(`fabric-${weave}`, 512, weave === 'boucle' ? 0.18 : 0.25, (a, h, r, n, R) => {
    a.fillStyle = '#ffffff';
    a.fillRect(0, 0, n, n);
    if (weave === 'boucle') {
      noise(a, n, R, 9000, 1.5, 4, (v) => `rgba(0,0,0,${0.03 + v * 0.08})`);
      noise(h, n, R, 9000, 1.5, 4, (v) => `rgba(255,255,255,${0.2 + v * 0.4})`);
    } else if (weave === 'velvet') {
      noise(a, n, R, 400, 10, 60, (v) => `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},0.04)`);
      grain(a, n, R, 6000, 0.05);
    } else {
      const step = weave === 'wool' ? 4 : weave === 'cotton' ? 2 : 3;
      for (let i = 0; i < n; i += step) {
        a.fillStyle = `rgba(0,0,0,${0.04 + R() * 0.05})`;
        a.fillRect(i, 0, 1, n);
        a.fillRect(0, i, n, 1);
        h.fillStyle = 'rgba(0,0,0,0.25)';
        h.fillRect(i, 0, 1, n);
        h.fillRect(0, i + 1, n, 1);
      }
      grain(a, n, R, 3000, 0.1);
      grain(a, n, R, 2000, 0.1, true);
      if (weave === 'linen') {
        for (let i = 0; i < 160; i++) {
          a.fillStyle = `rgba(0,0,0,${R() * 0.06})`;
          a.fillRect(R() * n, 0, 1 + R() * 2, n);
        }
      }
    }
    r.fillStyle = '#f0f0f0';
    r.fillRect(0, 0, n, n);
  }, { normal: weave === 'velvet' ? 0.3 : 1.2 });
}

function leatherTex() {
  return texSet('leather', 512, 0.35, (a, h, r, n, R) => {
    a.fillStyle = '#ffffff';
    a.fillRect(0, 0, n, n);
    for (let i = 0; i < 2600; i++) {
      const x = R() * n, y = R() * n, s = 3 + R() * 7;
      h.strokeStyle = 'rgba(0,0,0,0.35)';
      h.lineWidth = 1;
      h.beginPath();
      h.moveTo(x, y);
      h.lineTo(x + (R() - 0.5) * s, y + (R() - 0.5) * s);
      h.lineTo(x + (R() - 0.5) * s, y + (R() - 0.5) * s);
      h.stroke();
    }
    noise(a, n, R, 300, 10, 50, (v) => `rgba(0,0,0,${v * 0.04})`);
    r.fillStyle = '#909090';
    r.fillRect(0, 0, n, n);
    noise(r, n, R, 200, 10, 40, () => 'rgba(255,255,255,0.06)');
  }, { normal: 1.6 });
}

function plasterTex(kind) {
  return texSet(`plaster-${kind}`, 512, kind === 'venetian' ? 1.5 : 2, (a, h, r, n, R) => {
    a.fillStyle = '#ffffff';
    a.fillRect(0, 0, n, n);
    const strokes = kind === 'venetian' ? 500 : 220;
    for (let i = 0; i < strokes; i++) {
      const v = R() < 0.5 ? 255 : 210;
      a.fillStyle = `rgba(${v},${v},${v},${kind === 'venetian' ? 0.08 : 0.05})`;
      a.beginPath();
      a.ellipse(R() * n, R() * n, 10 + R() * 70, 5 + R() * 25, R() * Math.PI, 0, Math.PI * 2);
      a.fill();
      h.fillStyle = `rgba(${v},${v},${v},0.08)`;
      h.beginPath();
      h.ellipse(R() * n, R() * n, 10 + R() * 50, 5 + R() * 20, R() * Math.PI, 0, Math.PI * 2);
      h.fill();
    }
    grain(a, n, R, 4000, 0.05);
    r.fillStyle = kind === 'venetian' ? '#5a5a5a' : '#ebebeb';
    r.fillRect(0, 0, n, n);
    if (kind === 'venetian') noise(r, n, R, 300, 10, 50, () => 'rgba(255,255,255,0.08)');
  }, { normal: kind === 'concrete' ? 1.2 : 0.5 });
}

function concreteTex() {
  return texSet('concrete', 1024, 2.4, (a, h, r, n, R) => {
    a.fillStyle = '#ffffff';
    a.fillRect(0, 0, n, n);
    noise(a, n, R, 1500, 5, 50, (v) => `rgba(0,0,0,${v * 0.05})`);
    grain(a, n, R, 40000, 0.12);
    for (let i = 0; i < 200; i++) {
      a.fillStyle = 'rgba(0,0,0,0.25)';
      const x = R() * n, y = R() * n, s = 1 + R() * 2.5;
      a.beginPath(); a.arc(x, y, s, 0, Math.PI * 2); a.fill();
      h.fillStyle = '#000';
      h.beginPath(); h.arc(x, y, s, 0, Math.PI * 2); h.fill();
    }
    r.fillStyle = '#d0d0d0';
    r.fillRect(0, 0, n, n);
  }, { normal: 1.5 });
}

function terrazzoTex(base) {
  return texSet(`terrazzo-${base}`, 1024, 1.2, (a, h, r, n, R) => {
    a.fillStyle = css(base);
    a.fillRect(0, 0, n, n);
    const chips = [0x9c8f7d, 0x3f3b36, 0xd8cfc0, 0xb46e4a, 0x6f7f78, 0xffffff];
    for (let i = 0; i < 2600; i++) {
      a.fillStyle = css(chips[Math.floor(R() * chips.length)], 0.85);
      const x = R() * n, y = R() * n, s = 2 + R() * 9;
      a.beginPath();
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2 + R();
        const px = x + Math.cos(ang) * s * (0.6 + R() * 0.5), py = y + Math.sin(ang) * s * (0.6 + R() * 0.5);
        if (k) a.lineTo(px, py); else a.moveTo(px, py);
      }
      a.fill();
    }
    r.fillStyle = '#3a3a3a';
    r.fillRect(0, 0, n, n);
  }, { normal: 0.3 });
}

function carpetTex() {
  return texSet('carpet', 512, 0.5, (a, h, r, n, R) => {
    a.fillStyle = '#ffffff';
    a.fillRect(0, 0, n, n);
    grain(a, n, R, 50000, 0.16);
    grain(a, n, R, 30000, 0.14, true);
    grain(h, n, R, 50000, 0.4, true);
    r.fillStyle = '#ffffff';
    r.fillRect(0, 0, n, n);
  }, { normal: 1.8 });
}

function brushedTex() {
  return texSet('brushed', 512, 0.5, (a, h, r, n, R) => {
    a.fillStyle = '#ffffff';
    a.fillRect(0, 0, n, n);
    for (let y = 0; y < n; y++) {
      const v = 220 + R() * 35;
      a.fillStyle = `rgba(${v},${v},${v},0.5)`;
      a.fillRect(0, y, n, 1);
      const rv = 90 + R() * 50;
      r.fillStyle = `rgb(${rv},${rv},${rv})`;
      r.fillRect(0, y, n, 1);
    }
  }, { normal: 0.4 });
}

function barkTex() {
  return texSet('bark', 512, 1, (a, h, r, n, R) => {
    a.fillStyle = '#5a4a3c';
    a.fillRect(0, 0, n, n);
    for (let i = 0; i < 220; i++) {
      const x = R() * n, w = 2 + R() * 7;
      a.fillStyle = `rgba(20,14,10,${0.3 + R() * 0.4})`;
      a.fillRect(x, 0, w, n);
      h.fillStyle = '#000';
      h.fillRect(x, 0, w, n);
    }
    grain(a, n, R, 8000, 0.2, true);
    r.fillStyle = '#f0f0f0';
    r.fillRect(0, 0, n, n);
  }, { normal: 4 });
}

function grimeTex() {
  const key = 'grime';
  if (texCache.has(key)) return texCache.get(key).map;
  const [c, g] = canvas(1024);
  const R = rand(99);
  g.clearRect(0, 0, 1024, 1024);
  noise(g, 1024, R, 260, 20, 160, (v) => `rgba(60,48,34,${0.03 + v * 0.08})`);
  for (let i = 0; i < 60; i++) { // drips & streaks
    const x = R() * 1024, len = 80 + R() * 400;
    const grd = g.createLinearGradient(x, 0, x, len);
    grd.addColorStop(0, 'rgba(50,40,28,0.25)');
    grd.addColorStop(1, 'rgba(50,40,28,0)');
    g.fillStyle = grd;
    g.fillRect(x, R() * 600, 2 + R() * 8, len);
  }
  grain(g, 1024, R, 20000, 0.25);
  const t = toTexture(c, 2.5, true);
  texCache.set(key, { map: t });
  return t;
}

// ------------------------------------------------------------------ materials
const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);

export const MAT = {
  wood(species = 'oak', { finish = 'satin' } = {}) {
    return cached(`wood-${species}-${finish}`, () => {
      const t = woodTex(species);
      const spec = WOOD[species] || WOOD.oak;
      const gloss = finish === 'gloss';
      return phys({
        map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap,
        roughness: finish === 'matte' ? 0.75 : gloss ? 0.25 : spec.rough,
        clearcoat: gloss ? 0.8 : finish === 'satin' ? 0.15 : 0, clearcoatRoughness: gloss ? 0.08 : 0.4,
        normalScale: new THREE.Vector2(0.6, 0.6),
      });
    });
  },
  woodFloor(species = 'oak', { pattern = 'planks' } = {}) {
    return cached(`woodFloor-${species}-${pattern}`, () => {
      const t = floorTex(species, pattern);
      return phys({
        map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.48,
        clearcoat: 0.25, clearcoatRoughness: 0.35, normalScale: new THREE.Vector2(0.8, 0.8),
      });
    });
  },
  marble(kind = 'carrara') {
    return cached(`marble-${kind}`, () => {
      const t = marbleTex(kind);
      const s = MARBLE[kind] || MARBLE.carrara;
      return phys({
        map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1,
        clearcoat: s.rough < 0.2 ? 0.6 : 0, clearcoatRoughness: 0.08, normalScale: new THREE.Vector2(0.3, 0.3),
      });
    });
  },
  stone(kind = 'limestone') {
    return cached(`stone-${kind}`, () => {
      const t = stoneTex(kind);
      const s = STONE[kind] || STONE.limestone;
      return std({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: s.rough, normalScale: new THREE.Vector2(1, 1) });
    });
  },
  tile(kind = 'subway') {
    return cached(`tile-${kind}`, () => {
      const t = tileTex(kind);
      return phys({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, clearcoat: 0.3, clearcoatRoughness: 0.1 });
    });
  },
  fabric(color = 0xcccccc, { weave = 'linen' } = {}) {
    return cached(`fabric-${weave}-${col(color).getHexString()}`, () => {
      const t = fabricTex(weave);
      const o = { color, map: t.map, normalMap: t.normalMap, roughness: weave === 'velvet' ? 0.75 : 0.95 };
      if (weave === 'velvet') return phys({ ...o, sheen: 1, sheenRoughness: 0.35, sheenColor: shade(color, 1.6) });
      return phys({ ...o, sheen: 0.4, sheenRoughness: 0.8, sheenColor: shade(color, 1.3) });
    });
  },
  leather(color = 0x5a3a28) {
    return cached(`leather-${col(color).getHexString()}`, () => {
      const t = leatherTex();
      return phys({ color, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.5 });
    });
  },
  metal(kind = 'brushedSteel') {
    return cached(`metal-${kind}`, () => {
      const K = {
        chrome: [0xf2f2f2, 0.05], brushedSteel: [0xc8c9cb, 0.32, true], brass: [0xd2a85c, 0.28, true],
        gold: [0xe6c06a, 0.18], bronze: [0x9c6b3e, 0.38, true], blackSteel: [0x1d1e20, 0.42],
        copper: [0xc77b52, 0.3, true], aluminium: [0xd6d8da, 0.4, true], gunmetal: [0x4a4d52, 0.3, true],
      }[kind] || [0xcccccc, 0.3];
      const o = { color: K[0], metalness: 1, roughness: K[1], envMapIntensity: 1.2 };
      if (K[2]) { const t = brushedTex(); o.map = t.map; o.roughnessMap = t.roughnessMap; o.normalMap = t.normalMap; }
      return std(o);
    });
  },
  glass({ tint = 0xe8f2f6, frosted = false, opacity = 0.2 } = {}) {
    return cached(`glass-${col(tint).getHexString()}-${frosted}-${opacity}`, () => phys({
      color: tint, metalness: 0, roughness: frosted ? 0.55 : 0.03, transmission: 0, transparent: true,
      opacity: frosted ? Math.max(opacity, 0.7) : opacity, envMapIntensity: 1.5, depthWrite: false,
      side: THREE.DoubleSide, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.5,
    }));
  },
  paint(color = 0xf2efe9, { gloss = 0.1 } = {}) {
    return cached(`paint-${col(color).getHexString()}-${gloss}`, () => phys({
      color, roughness: 0.9 - gloss * 0.8, clearcoat: gloss > 0.5 ? gloss : 0, clearcoatRoughness: 0.1,
    }));
  },
  plaster(color = 0xf2efe9) {
    return cached(`plaster-${col(color).getHexString()}`, () => {
      const t = plasterTex('plain');
      return std({ color, map: t.map, normalMap: t.normalMap, roughness: 0.92 });
    });
  },
  venetian(color = 0xe8e0d2) {
    return cached(`venetian-${col(color).getHexString()}`, () => {
      const t = plasterTex('venetian');
      return phys({ color, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.6, clearcoat: 0.35, clearcoatRoughness: 0.25 });
    });
  },
  concrete(color = 0xb9b5ae) {
    return cached(`concrete-${col(color).getHexString()}`, () => {
      const t = concreteTex();
      return std({ color, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 0.85 });
    });
  },
  terrazzo(base = 0xece6dc) {
    return cached(`terrazzo-${col(base).getHexString()}`, () => {
      const t = terrazzoTex(base);
      return phys({ map: t.map, normalMap: t.normalMap, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.1 });
    });
  },
  ceramic(color = 0xf7f7f5) {
    return cached(`ceramic-${col(color).getHexString()}`, () => phys({ color, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 }));
  },
  porcelain(color = 0xfbfbf9) {
    return cached(`porcelain-${col(color).getHexString()}`, () => phys({ color, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02, sheen: 0.2 }));
  },
  carpet(color = 0xc8c0b4) {
    return cached(`carpet-${col(color).getHexString()}`, () => {
      const t = carpetTex();
      return std({ color, map: t.map, normalMap: t.normalMap, roughness: 1 });
    });
  },
  rubber(color = 0x1c1c1c) {
    return cached(`rubber-${col(color).getHexString()}`, () => std({ color, roughness: 0.85 }));
  },
  plastic(color = 0xeeeeee, { gloss = 0.5 } = {}) {
    return cached(`plastic-${col(color).getHexString()}-${gloss}`, () => phys({ color, roughness: 0.6 - gloss * 0.5, clearcoat: gloss * 0.5 }));
  },
  emissive(color = 0xfff1d6, intensity = 3) {
    // Not cached: lights mutate emissiveIntensity per fixture.
    return std({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
  },
  screen() {
    return std({ color: 0x050607, emissive: 0x000000, emissiveIntensity: 1, roughness: 0.15, metalness: 0.2 });
  },
  leaf(color = 0x3f7a3a) {
    return cached(`leaf-${col(color).getHexString()}`, () => phys({
      color, roughness: 0.6, side: THREE.DoubleSide, sheen: 0.3, sheenColor: shade(color, 1.5),
    }));
  },
  bark() {
    return cached('bark', () => {
      const t = barkTex();
      return std({ map: t.map, normalMap: t.normalMap, roughness: 0.95 });
    });
  },
  water() {
    return cached('water-simple', () => phys({
      color: 0x2a5560, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.85, clearcoat: 1, envMapIntensity: 1.4,
    }));
  },
  grime() {
    return cached('grime', () => std({
      map: grimeTex(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2,
    }));
  },
  // A dirty, dull, discoloured copy of a material for damaged / old states.
  dirty(material, amount = 0.6) {
    const key = `dirty-${material.uuid}-${amount}`;
    return cached(key, () => {
      const m = material.clone();
      m.color = (m.color || new THREE.Color(1, 1, 1)).clone().lerp(new THREE.Color(0x6b5d4a), amount * 0.55);
      m.roughness = Math.min(1, (m.roughness ?? 0.5) + amount * 0.5);
      if ('clearcoat' in m) m.clearcoat = 0;
      if ('sheen' in m) m.sheen = 0;
      m.metalness = (m.metalness ?? 0) * (1 - amount * 0.6);
      return m;
    });
  },
};

// Sets UVs of any geometry in metres (box projection by normal). Use for
// non-box geometry so matlib textures keep their real-world scale.
export function metreUV(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  if (!nor) geo.computeVertexNormals();
  const n = geo.attributes.normal;
  const uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (ny > 0.5) uv.setXY(i, x, -z);
    else if (nx > 0.5) uv.setXY(i, z, y);
    else uv.setXY(i, x, y);
  }
  geo.setAttribute('uv', uv);
  return geo;
}
