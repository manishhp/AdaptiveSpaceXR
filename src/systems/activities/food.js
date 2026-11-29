// Procedural 3D food & cookware that visibly changes while cooking. A FoodScene
// is a Group placed on a worktop (local +Z faces the cook, x is lateral) and
// reacts to effect(name, value) calls from the cooking mini-game.
import * as THREE from 'three';
import { ownMat, clamp } from './helpers.js';

const M = (color, o = {}) => ownMat(new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...o }));
const mesh = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; return m; };
const lathe = (pts, seg = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

let steamTex = null;
function steamTexture() {
  if (steamTex) return steamTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  steamTex = new THREE.CanvasTexture(c);
  return steamTex;
}

// Rising, fading steam puffs. Returns { group, update(dt), set(strength) }
export function steam(count = 8, spread = 0.05) {
  const group = new THREE.Group();
  const mat = ownMat(new THREE.SpriteMaterial({ map: steamTexture(), transparent: true, depthWrite: false, opacity: 0.5 }));
  const puffs = [];
  for (let i = 0; i < count; i++) {
    const s = new THREE.Sprite(mat.clone());
    s.material.userData.own = true;
    s.userData.t = Math.random();
    group.add(s);
    puffs.push(s);
  }
  let strength = 1;
  return {
    group,
    set(v) { strength = v; },
    update(dt) {
      for (const s of puffs) {
        s.userData.t += dt * 0.45;
        if (s.userData.t > 1) { s.userData.t = 0; s.userData.x = (Math.random() - 0.5) * spread; s.userData.z = (Math.random() - 0.5) * spread; }
        const t = s.userData.t;
        s.position.set((s.userData.x || 0) + Math.sin(t * 6 + s.id) * 0.01, t * 0.28, s.userData.z || 0);
        const sc = 0.04 + t * 0.12;
        s.scale.set(sc, sc, sc);
        s.material.opacity = Math.sin(t * Math.PI) * 0.35 * strength;
      }
    },
  };
}

// ------------------------------------------------------------------ ingredients
const ING = {
  tomato: () => { const g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(0.035, 16, 12), M(0xc8321e, { roughness: 0.35 })); b.scale.y = 0.85; b.position.y = 0.03; g.add(b); const s = mesh(new THREE.ConeGeometry(0.012, 0.01, 5), M(0x3d6b28)); s.position.y = 0.062; g.add(s); return g; },
  garlic: () => { const g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(0.025, 12, 10), M(0xefe6d6, { roughness: 0.8 })); b.position.y = 0.022; g.add(b); const t = mesh(new THREE.ConeGeometry(0.008, 0.02, 6), M(0xe3d7c0)); t.position.y = 0.05; g.add(t); return g; },
  basil: () => { const g = new THREE.Group(); const m = M(0x3f8a32, { roughness: 0.6, side: THREE.DoubleSide }); for (let i = 0; i < 5; i++) { const l = mesh(new THREE.SphereGeometry(0.018, 8, 6), m); l.scale.set(1, 0.25, 0.6); l.position.set(Math.cos(i * 1.3) * 0.015, 0.008 + i * 0.002, Math.sin(i * 1.3) * 0.015); l.rotation.y = i * 1.3; g.add(l); } return g; },
  parmesan: () => { const g = new THREE.Group(); const w = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 3, 1, false, 0, Math.PI / 3), M(0xf0d58a, { roughness: 0.8 })); w.position.y = 0.018; g.add(w); return g; },
  pasta: () => { const g = new THREE.Group(); const b = mesh(new THREE.BoxGeometry(0.07, 0.11, 0.03), M(0x2c4f8a)); b.position.y = 0.055; g.add(b); const w = mesh(new THREE.PlaneGeometry(0.05, 0.05), M(0xf3e0a0)); w.position.set(0, 0.06, 0.0151); g.add(w); return g; },
  eggs: () => { const g = new THREE.Group(); const m = M(0xf2e4cc, { roughness: 0.5 }); for (let i = 0; i < 3; i++) { const e = mesh(new THREE.SphereGeometry(0.02, 12, 10), m); e.scale.y = 1.3; e.position.set((i - 1) * 0.043, 0.026, 0); g.add(e); } return g; },
  bread: () => { const g = new THREE.Group(); const b = mesh(new THREE.CapsuleGeometry(0.04, 0.1, 6, 12), M(0xb57a3c, { roughness: 0.85 })); b.rotation.z = Math.PI / 2; b.scale.set(1, 1, 0.8); b.position.y = 0.035; g.add(b); return g; },
  butter: () => { const g = new THREE.Group(); const b = mesh(new THREE.BoxGeometry(0.06, 0.025, 0.035), M(0xf6e08a, { roughness: 0.4 })); b.position.y = 0.0125; g.add(b); return g; },
  milk: () => { const g = new THREE.Group(); const b = mesh(lathe([[0, 0], [0.028, 0], [0.03, 0.1], [0.018, 0.13], [0.012, 0.15], [0, 0.15]], 20), M(0xfafafa, { roughness: 0.25 })); g.add(b); const c = mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.012, 12), M(0x2c6fd1)); c.position.y = 0.155; g.add(c); return g; },
  beans: () => { const g = new THREE.Group(); const b = mesh(new THREE.BoxGeometry(0.07, 0.1, 0.04), M(0x3b2a20, { roughness: 0.7 })); b.position.y = 0.05; g.add(b); const l = mesh(new THREE.PlaneGeometry(0.045, 0.03), M(0xd6b27c)); l.position.set(0, 0.06, 0.0201); g.add(l); return g; },
  tea: () => { const g = new THREE.Group(); const b = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.08, 20), M(0x285a4a, { metalness: 0.6, roughness: 0.3 })); b.position.y = 0.04; g.add(b); return g; },
  honey: () => { const g = new THREE.Group(); const b = mesh(lathe([[0, 0], [0.03, 0], [0.032, 0.05], [0.022, 0.07], [0, 0.07]], 20), M(0xd99a1e, { roughness: 0.15, transparent: true, opacity: 0.9 })); g.add(b); const l = mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.015, 16), M(0x6b4a2a)); l.position.y = 0.075; g.add(l); return g; },
  lemon: () => { const g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(0.028, 14, 10), M(0xf2d03b, { roughness: 0.5 })); b.scale.x = 1.3; b.position.y = 0.026; g.add(b); return g; },
  dough: () => { const g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(0.05, 18, 12), M(0xf1dfb8, { roughness: 0.9 })); b.scale.y = 0.6; b.position.y = 0.03; g.add(b); return g; },
  sauce: () => { const g = new THREE.Group(); const b = mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.06, 18), M(0xb02a17, { roughness: 0.3 })); b.position.y = 0.03; g.add(b); return g; },
  mozzarella: () => { const g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(0.035, 14, 10), M(0xfbf8ef, { roughness: 0.4 })); b.position.y = 0.032; g.add(b); return g; },
  mushroom: () => { const g = new THREE.Group(); const m = M(0xcdb89a, { roughness: 0.8 }); for (let i = 0; i < 2; i++) { const c = mesh(new THREE.SphereGeometry(0.02, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m); c.position.set(i * 0.04 - 0.02, 0.02, 0); g.add(c); const s = mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.02, 8), M(0xe8dcc8)); s.position.set(i * 0.04 - 0.02, 0.01, 0); g.add(s); } return g; },
  lettuce: () => { const g = new THREE.Group(); const m = M(0x7cbf4a, { roughness: 0.6, side: THREE.DoubleSide }); for (let i = 0; i < 6; i++) { const l = mesh(new THREE.SphereGeometry(0.035, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), m); l.position.y = 0.01 + i * 0.006; l.rotation.set(0.3 * Math.sin(i), i, 0.3 * Math.cos(i)); l.scale.setScalar(1 - i * 0.08); g.add(l); } return g; },
  cheese: () => { const g = new THREE.Group(); const b = mesh(new THREE.BoxGeometry(0.07, 0.015, 0.07), M(0xf2b630, { roughness: 0.5 })); b.position.y = 0.008; g.add(b); return g; },
  ham: () => { const g = new THREE.Group(); const b = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 20), M(0xe39a94, { roughness: 0.5 })); b.position.y = 0.006; g.add(b); return g; },
};
export const INGREDIENTS = Object.keys(ING);

// ------------------------------------------------------------------ cookware
function board() {
  const g = mesh(new THREE.BoxGeometry(0.42, 0.022, 0.28), M(0xa7784a, { roughness: 0.7 }));
  g.position.y = 0.011;
  const knife = new THREE.Group();
  const blade = mesh(new THREE.BoxGeometry(0.16, 0.002, 0.03), M(0xdfe3e6, { metalness: 0.9, roughness: 0.2 }));
  const handle = mesh(new THREE.BoxGeometry(0.09, 0.016, 0.02), M(0x1d1a18));
  handle.position.x = -0.125;
  knife.add(blade, handle);
  knife.position.set(0.05, 0.03, 0.1);
  const grp = new THREE.Group();
  grp.add(g, knife);
  grp.userData.knife = knife;
  return grp;
}
function pot() {
  const g = new THREE.Group();
  const steel = M(0xc9ccd0, { metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide });
  g.add(mesh(lathe([[0, 0.002], [0.11, 0.002], [0.115, 0.01], [0.115, 0.13], [0.12, 0.135], [0.11, 0.135], [0.108, 0.012], [0, 0.012]], 40), steel));
  for (const s of [-1, 1]) { const h = mesh(new THREE.TorusGeometry(0.02, 0.005, 6, 12, Math.PI), steel); h.position.set(s * 0.125, 0.11, 0); h.rotation.set(0, s > 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI / 2); g.add(h); }
  const water = mesh(new THREE.CircleGeometry(0.107, 32), M(0x8fb5c2, { roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.85 }), false);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.09;
  g.add(water);
  const bub = new THREE.InstancedMesh(new THREE.SphereGeometry(0.008, 6, 4), M(0xffffff, { transparent: true, opacity: 0.7, roughness: 0.1 }), 26);
  bub.count = 0;
  g.add(bub);
  const strands = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.16, 5), M(0xf0d27a, { roughness: 0.5 }), 60);
  strands.count = 0;
  g.add(strands);
  const spoon = new THREE.Group();
  const sh = mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.28, 6), M(0x8a6340));
  sh.position.y = 0.14;
  spoon.add(sh);
  spoon.position.set(0.04, 0.06, 0);
  spoon.rotation.z = 0.35;
  spoon.visible = false;
  g.add(spoon);
  g.userData = { water, bub, strands, spoon };
  return g;
}
function pan() {
  const g = new THREE.Group();
  const black = M(0x26272a, { metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide });
  g.add(mesh(lathe([[0, 0.003], [0.12, 0.003], [0.135, 0.04], [0.13, 0.042], [0.115, 0.012], [0, 0.012]], 40), black));
  const h = mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.2, 8), M(0x1a1410));
  h.rotation.z = Math.PI / 2; h.position.set(0.23, 0.035, 0);
  g.add(h);
  return g;
}
function cup(color = 0xf4f1ea) {
  const g = new THREE.Group();
  const cer = M(color, { roughness: 0.25, side: THREE.DoubleSide });
  g.add(mesh(lathe([[0, 0.003], [0.035, 0.003], [0.04, 0.02], [0.045, 0.085], [0.042, 0.087], [0.038, 0.012], [0, 0.012]], 28), cer));
  const handle = mesh(new THREE.TorusGeometry(0.018, 0.005, 8, 14, Math.PI * 1.3), cer);
  handle.position.set(0.046, 0.05, 0); handle.rotation.z = -Math.PI * 0.65;
  g.add(handle);
  const sau = mesh(lathe([[0, 0], [0.07, 0], [0.075, 0.008], [0.07, 0.009], [0, 0.004]], 28), cer);
  sau.position.y = -0.003;
  g.add(sau);
  const liquid = mesh(new THREE.CircleGeometry(0.039, 24), M(0x3b2012, { roughness: 0.1 }), false);
  liquid.rotation.x = -Math.PI / 2;
  liquid.position.y = 0.015;
  liquid.visible = false;
  g.add(liquid);
  g.userData = { liquid };
  return g;
}
export function plate() {
  return mesh(lathe([[0, 0.002], [0.09, 0.002], [0.13, 0.016], [0.135, 0.02], [0.125, 0.02], [0.085, 0.009], [0, 0.009]], 40), M(0xfbfaf6, { roughness: 0.2 }));
}
function burner() {
  const r = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.11, 32), ownMat(new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })));
  r.rotation.x = -Math.PI / 2;
  r.position.y = 0.002;
  return r;
}
function friedEgg() {
  const g = new THREE.Group();
  const white = mesh(new THREE.CircleGeometry(0.05, 20), M(0xf3efe6, { roughness: 0.3, transparent: true, opacity: 0.45 }), false);
  white.rotation.x = -Math.PI / 2;
  white.scale.set(1, 0.85, 1);
  const yolk = mesh(new THREE.SphereGeometry(0.018, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0xf2a516, { roughness: 0.2 }), false);
  yolk.position.y = 0.002;
  g.add(white, yolk);
  g.userData = { white, yolk };
  return g;
}
function toastSlice() {
  const s = mesh(new RoundedSlice(), M(0xf0dcb0, { roughness: 0.9 }));
  return s;
}
class RoundedSlice extends THREE.ExtrudeGeometry {
  constructor() {
    const sh = new THREE.Shape();
    sh.moveTo(-0.045, 0); sh.lineTo(0.045, 0); sh.lineTo(0.045, 0.07);
    sh.bezierCurveTo(0.05, 0.1, -0.05, 0.1, -0.045, 0.07); sh.lineTo(-0.045, 0);
    super(sh, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1 });
    this.rotateX(-Math.PI / 2);
    this.translate(0, 0, 0.04);
  }
}

// ------------------------------------------------------------------ the scene
export class FoodScene {
  constructor(recipe) {
    this.recipe = recipe;
    this.group = new THREE.Group();
    this.items = {};
    this.time = 0;
    this.heat = 0;
    this.steam = null;
    this.vessel = null;
    this.burner = null;
    this.parts = {};
    const g = this.group;
    const r = recipe;
    if (['pasta', 'breakfast', 'pizza', 'sandwich'].includes(r)) { this.board = board(); this.board.position.set(-0.2, 0, 0.03); g.add(this.board); }
    if (r === 'pasta') { this.vessel = pot(); }
    if (r === 'breakfast') { this.vessel = pan(); }
    if (r === 'tea') { this.vessel = pot(); this.vessel.scale.setScalar(0.7); }
    if (this.vessel) {
      this.vessel.position.set(0.24, 0, 0);
      this.burner = burner();
      this.burner.position.copy(this.vessel.position);
      g.add(this.burner, this.vessel);
    }
    if (r === 'coffee' || r === 'tea') {
      this.cup = cup(r === 'tea' ? 0xe9eef2 : 0xf4f1ea);
      this.cup.position.set(r === 'tea' ? -0.08 : 0.05, 0, 0.04);
      g.add(this.cup);
      this.steam = steam(7, 0.04);
      this.steam.group.position.copy(this.cup.position).setY(0.09);
      this.steam.set(0);
      g.add(this.steam.group);
    } else if (this.vessel) {
      this.steam = steam(9, 0.12);
      this.steam.group.position.copy(this.vessel.position).setY(0.13);
      this.steam.set(0);
      g.add(this.steam.group);
    }
    if (r === 'pizza') {
      const tray = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.008, 40), M(0x9da2a7, { metalness: 0.8, roughness: 0.35 }));
      tray.position.set(0.2, 0.004, 0);
      g.add(tray);
      this.pizza = new THREE.Group();
      this.pizza.position.set(0.2, 0.008, 0);
      const base = mesh(new THREE.CylinderGeometry(0.15, 0.155, 0.014, 40), M(0xf1dfb8, { roughness: 0.9 }));
      base.position.y = 0.007;
      const sauce = mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.003, 40), M(0xb3301c, { roughness: 0.4 }), false);
      sauce.position.y = 0.0155; sauce.visible = false;
      const cheese = new THREE.Group(); cheese.visible = false;
      const cm = M(0xfbf6e6, { roughness: 0.45 });
      for (let i = 0; i < 14; i++) { const a = i * 2.4, d = Math.sqrt((i + 0.5) / 14) * 0.11; const b = mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.006, 12), cm, false); b.position.set(Math.cos(a) * d, 0.019, Math.sin(a) * d); cheese.add(b); }
      const basil = new THREE.Group(); basil.visible = false;
      const bm = M(0x2f7a28, { roughness: 0.6 });
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, d = 0.07 + (i % 2) * 0.03; const l = mesh(new THREE.SphereGeometry(0.016, 8, 6), bm, false); l.scale.set(1, 0.2, 0.6); l.position.set(Math.cos(a) * d, 0.024, Math.sin(a) * d); l.rotation.y = a; basil.add(l); }
      const mush = new THREE.Group(); mush.visible = false;
      const mm = M(0xb9a07c, { roughness: 0.8 });
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.8, d = 0.04 + (i % 3) * 0.03; const s = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.004, 10, 1, false, 0, Math.PI), mm, false); s.position.set(Math.cos(a) * d, 0.022, Math.sin(a) * d); s.rotation.y = a; mush.add(s); }
      this.pizza.add(base, sauce, cheese, basil, mush);
      this.pizza.scale.set(0.35, 1, 0.35);
      this.parts = { base, sauce, cheese, basil, mush, cm };
      g.add(this.pizza);
    }
    if (r === 'sandwich') {
      this.stack = new THREE.Group();
      this.stack.position.set(0.18, 0, 0);
      g.add(this.stack);
      this.stackY = 0;
    }
    if (r === 'breakfast') {
      this.eggs = [friedEgg(), friedEgg()];
      this.eggs.forEach((e, i) => { e.position.set(0.24 + (i ? 0.045 : -0.045), 0.014, (i ? 0.02 : -0.02)); e.visible = false; g.add(e); });
      this.toasts = [toastSlice(), toastSlice()];
      this.toasts.forEach((t, i) => { t.position.set(-0.25 + i * 0.1, 0.024, -0.02); t.visible = false; g.add(t); });
    }
    this.pieces = [];
  }

  // Picked ingredients line up at the back of the worktop.
  pick(id) {
    if (this.items[id] || !ING[id]) return;
    const m = ING[id]();
    const n = Object.keys(this.items).length;
    m.position.set(-0.36 + n * 0.1, 0, -0.17);
    m.scale.setScalar(0.001);
    this.group.add(m);
    this.items[id] = m;
    this.pop(m, 1);
  }
  pop(obj, to) {
    obj.userData.pop = { t: 0, to };
  }
  removeItem(id) {
    const m = this.items[id];
    if (m) { this.pop(m, 0); }
  }

  chop(id, frac, color) {
    // move item onto the board the first time, shrink it, scatter pieces
    const it = this.items[id];
    if (it && !it.userData.onBoard) { it.userData.onBoard = true; it.position.set(-0.3, 0.022, 0.03); }
    if (it) it.scale.setScalar(Math.max(0.15, 1 - frac));
    const want = Math.round(frac * 10);
    while (this.pieces.filter((p) => p.userData.id === id).length < want) {
      const p = mesh(new THREE.BoxGeometry(0.014, 0.01, 0.014), M(color, { roughness: 0.4 }), false);
      p.userData.id = id;
      p.position.set(-0.22 + (Math.random() - 0.5) * 0.12, 0.027, 0.03 + (Math.random() - 0.5) * 0.12);
      p.rotation.y = Math.random() * 3;
      this.group.add(p);
      this.pieces.push(p);
    }
    if (this.board) { const k = this.board.userData.knife; k.position.y = 0.03 + 0.03 * Math.abs(Math.sin(frac * 20)); }
  }

  movePiecesTo(target, ids) {
    for (const p of this.pieces) {
      if (ids && !ids.includes(p.userData.id)) continue;
      p.userData.move = { from: p.position.clone(), to: target.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.12, 0, (Math.random() - 0.5) * 0.12)), t: 0 };
    }
  }

  effect(name, v) {
    const r = this.recipe;
    const pot = this.vessel?.userData;
    switch (name) {
      case 'heat':
        this.heat = v;
        if (this.burner) this.burner.material.opacity = v * 0.85;
        break;
      case 'chopTomato': this.chop('tomato', v, 0xd23c22); break;
      case 'chopGarlic': this.chop('garlic', v, 0xf3ecdc); break;
      case 'knead':
        if (this.items.dough) this.removeItem('dough');
        this.pizza.scale.set(0.35 + 0.65 * v, 1, 0.35 + 0.65 * v);
        break;
      case 'boil':
      case 'kettle':
        this.boil = v;
        this.steam?.set(v);
        break;
      case 'pasta':
        if (pot) { pot.strands.count = Math.round(60 * v); this.layoutStrands(); }
        this.removeItem('pasta');
        break;
      case 'stir':
        if (pot) { pot.spoon.visible = v < 1; pot.spoon.rotation.y = v * Math.PI * 16; }
        break;
      case 'sauce':
        if (pot) {
          this.movePiecesTo(this.vessel.position.clone().setY(0.1));
          const c = new THREE.Color(0x8fb5c2).lerp(new THREE.Color(0xb23a1c), Math.min(1, v * 1.4));
          pot.water.material.color.copy(c); pot.water.material.opacity = 0.85 + v * 0.15;
          pot.strands.material.color.set(0xf0d27a).lerp(new THREE.Color(0xd8642a), v * 0.6);
        }
        this.steam?.set(0.5 + v * 0.5);
        break;
      case 'crack': {
        const n = Math.round(v * 2);
        this.eggs?.forEach((e, i) => { if (i < n && !e.visible) { e.visible = true; e.scale.setScalar(0.3); this.pop(e, 1); } });
        if (v >= 1) this.removeItem('eggs');
        break;
      }
      case 'fry':
        this.eggs?.forEach((e) => {
          const w = e.userData.white.material;
          w.opacity = 0.45 + v * 0.55;
          w.color.set(0xf3efe6).lerp(new THREE.Color(0xffffff), v);
          e.userData.white.scale.set(1 + v * 0.1, 0.85 + v * 0.1, 1);
          e.userData.yolk.material.color.set(0xf2a516).lerp(new THREE.Color(0xf5b733), v * 0.5);
          if (v > 0.9) w.color.lerp(new THREE.Color(0xe3c79a), (v - 0.9) * 3); // crispy edges
        });
        this.steam?.set(this.heat * 0.6);
        break;
      case 'toast':
        this.toasts?.forEach((t) => {
          if (!t.visible) { t.visible = true; this.removeItem('bread'); }
          const c = new THREE.Color(0xf0dcb0).lerp(new THREE.Color(0xc58a3e), Math.min(1, v * 1.3));
          if (v > 0.8) c.lerp(new THREE.Color(0x3a2414), (v - 0.8) * 4);
          t.material.color.copy(c);
        });
        break;
      case 'top': // v = topping id
        if (v === 'sauce') { this.parts.sauce.visible = true; this.removeItem('sauce'); }
        if (v === 'mozzarella') { this.parts.cheese.visible = true; this.removeItem('mozzarella'); }
        if (v === 'basil') { this.parts.basil.visible = true; this.removeItem('basil'); }
        if (v === 'mushroom') { this.parts.mush.visible = true; this.removeItem('mushroom'); }
        break;
      case 'bake': {
        const b = this.parts.base.material.color.set(0xf1dfb8).lerp(new THREE.Color(0xd59a4e), Math.min(1, v * 1.25));
        if (v > 0.85) b.lerp(new THREE.Color(0x3b2414), (v - 0.85) * 5);
        this.parts.cm.color.set(0xfbf6e6).lerp(new THREE.Color(0xf0c46a), Math.max(0, v - 0.35));
        this.parts.cheese.children.forEach((c, i) => { c.scale.set(1 + v * 0.6, 1, 1 + v * 0.6); c.position.y = 0.019 + Math.sin(i) * 0.001; });
        break;
      }
      case 'layer': { // v = layer id
        const id = v === 'bread2' ? 'bread' : v;
        if (this.items[id] && v !== 'bread') this.removeItem(id);
        const L = { bread: [0xe8c48a, 0.016, 0.1], bread2: [0xe8c48a, 0.016, 0.1], lettuce: [0x7cbf4a, 0.008, 0.106], tomato: [0xd23c22, 0.008, 0.08], cheese: [0xf2b630, 0.005, 0.1], ham: [0xe39a94, 0.006, 0.098] }[v];
        if (!L) break;
        const s = mesh(new THREE.BoxGeometry(L[2], L[1], L[2]), M(L[0], { roughness: 0.6 }));
        s.position.y = this.stackY + L[1] / 2 + 0.05;
        s.userData.drop = { y: this.stackY + L[1] / 2, t: 0 };
        this.stackY += L[1];
        s.rotation.y = (Math.random() - 0.5) * 0.2;
        this.stack.add(s);
        if (v === 'tomato') this.pieces.forEach((p) => { p.removeFromParent(); }), (this.pieces = []);
        if (v === 'bread2') this.removeItem('bread');
        break;
      }
      case 'cut':
        if (this.stack) this.stack.children.forEach((c) => { c.scale.x = 1 - 0.04 * v; });
        break;
      case 'grind':
        if (this.items.beans) this.items.beans.scale.y = 1 - v * 0.5;
        break;
      case 'espresso':
      case 'pour':
      case 'pourWater': {
        const L = this.cup.userData.liquid;
        L.visible = v > 0.01;
        const base = name === 'espresso' ? v * 0.45 : name === 'pourWater' ? v : 0.45 + v * 0.55;
        const fill = clamp(base, 0, 1);
        L.position.y = 0.015 + fill * 0.065;
        L.scale.setScalar(0.85 + fill * 0.15);
        if (name === 'pour') L.material.color.set(0x3b2012).lerp(new THREE.Color(0xd9b48a), v * 0.8);
        if (name === 'pourWater') L.material.color.set(0xb38a4a).lerp(new THREE.Color(0x9a4f1c), 0.2);
        this.steam?.set(Math.min(1, fill + 0.2));
        if (name === 'milk') this.removeItem('milk');
        break;
      }
      case 'milk':
        if (v > 0.2) this.removeItem('milk');
        this.steam?.set(Math.max(0.3, v));
        break;
      case 'steep':
        if (this.cup) this.cup.userData.liquid.material.color.set(0xd9b067).lerp(new THREE.Color(0x7a3510), Math.min(1, v * 1.2));
        this.removeItem('tea');
        break;
      case 'add':
        if (v === 'honey') { this.removeItem('honey'); }
        if (v === 'lemon') {
          this.removeItem('lemon');
          const s = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.004, 16), M(0xf6dc4a, { roughness: 0.3 }), false);
          s.position.copy(this.cup.position).setY(0.083); s.rotation.z = 0.15;
          this.group.add(s);
        }
        break;
      default: break;
    }
  }

  layoutStrands() {
    const s = this.vessel.userData.strands;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < s.count; i++) {
      const a = i * 2.39996, d = Math.sqrt(i / 60) * 0.085;
      q.setFromEuler(new THREE.Euler(Math.PI / 2 + Math.sin(i) * 0.4, a, Math.cos(i * 1.7) * 0.5));
      m.compose(new THREE.Vector3(Math.cos(a) * d, 0.07 + (i % 5) * 0.004, Math.sin(a) * d), q, new THREE.Vector3(1, 1, 1));
      s.setMatrixAt(i, m);
    }
    s.instanceMatrix.needsUpdate = true;
  }

  update(dt) {
    this.time += dt;
    const t = this.time;
    this.group.traverse((o) => {
      const p = o.userData.pop;
      if (p) {
        p.t = Math.min(1, p.t + dt * 4);
        const k = p.to ? 1 - Math.pow(1 - p.t, 3) * Math.cos(p.t * 6) : 1 - p.t;
        o.scale.setScalar(Math.max(0.001, k));
        if (p.t >= 1) { delete o.userData.pop; if (!p.to) o.visible = false; }
      }
      const mv = o.userData.move;
      if (mv) {
        mv.t = Math.min(1, mv.t + dt * 2);
        o.position.lerpVectors(mv.from, mv.to, mv.t);
        o.position.y += Math.sin(mv.t * Math.PI) * 0.08;
        if (mv.t >= 1) { delete o.userData.move; o.visible = false; }
      }
      const dr = o.userData.drop;
      if (dr) {
        dr.t = Math.min(1, dr.t + dt * 4);
        o.position.y = dr.y + (1 - dr.t * dr.t) * 0.05;
        if (dr.t >= 1) delete o.userData.drop;
      }
    });
    const pot = this.vessel?.userData;
    if (pot?.bub) {
      const b = this.boil ?? (this.heat > 0.3 ? this.heat : 0);
      const n = Math.round(clamp((b - 0.35) * 1.6, 0, 1) * 26);
      pot.bub.count = n;
      const m = new THREE.Matrix4();
      for (let i = 0; i < n; i++) {
        const ph = (t * (1.5 + (i % 4) * 0.4) + i * 0.37) % 1;
        const a = i * 2.4, d = ((i * 37) % 100) / 100 * 0.09;
        const s = 0.5 + ph;
        m.makeScale(s, s * 0.6, s);
        m.setPosition(Math.cos(a) * d, pot.water.position.y + ph * 0.006, Math.sin(a) * d);
        pot.bub.setMatrixAt(i, m);
      }
      pot.bub.instanceMatrix.needsUpdate = true;
      pot.water.position.y = 0.09 + Math.sin(t * 20) * 0.0015 * b;
    }
    if (this.burner) this.burner.material.opacity = this.heat * (0.75 + 0.1 * Math.sin(t * 13));
    this.steam?.update(dt);
  }

  // Builds the finished dish (new group) for serving.
  plated(quality = 3) {
    const r = this.recipe;
    const g = new THREE.Group();
    if (r === 'coffee' || r === 'tea') {
      const c = this.cup;
      c.position.set(0, 0, 0);
      g.add(c);
      if (this.steam) { this.steam.group.position.set(0, 0.09, 0); this.steam.set(0.8); g.add(this.steam.group); }
      return g;
    }
    const pl = plate();
    g.add(pl);
    if (r === 'pasta') {
      const pile = new THREE.Group();
      const sm = M(0xd8823e, { roughness: 0.45 });
      for (let i = 0; i < 34; i++) {
        const tor = mesh(new THREE.TorusGeometry(0.03 + (i % 5) * 0.006, 0.0028, 4, 18, Math.PI * 1.4), sm, false);
        tor.position.set(Math.cos(i) * 0.02, 0.018 + (i % 6) * 0.005, Math.sin(i * 1.3) * 0.02);
        tor.rotation.set(Math.PI / 2 + Math.sin(i) * 0.5, i, Math.cos(i) * 0.4);
        pile.add(tor);
      }
      const sauce = mesh(new THREE.SphereGeometry(0.035, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0xb02a17, { roughness: 0.3 }), false);
      sauce.scale.y = 0.4; sauce.position.y = 0.045;
      pile.add(sauce);
      const basil = ING.basil(); basil.position.set(0.01, 0.055, 0.01); basil.scale.setScalar(0.8);
      const parm = ING.parmesan(); parm.scale.setScalar(0.4); parm.position.set(0.07, 0.01, 0.05);
      g.add(pile, basil, parm);
    } else if (r === 'breakfast') {
      this.eggs.forEach((e, i) => { e.position.set(i ? 0.035 : -0.035, 0.012, i ? 0.02 : -0.025); g.add(e); });
      this.toasts.forEach((t, i) => { t.position.set(-0.05 + i * 0.04, 0.015 + i * 0.012, 0.05); t.rotation.y = 0.4; g.add(t); });
    } else if (r === 'pizza') {
      g.remove(pl);
      const bd = mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.018, 40), M(0xa7784a, { roughness: 0.7 }));
      bd.position.y = 0.009;
      g.add(bd);
      this.pizza.position.set(0, 0.018, 0);
      g.add(this.pizza);
      const lm = M(0x8a5a2a);
      for (let i = 0; i < 4; i++) { const c = mesh(new THREE.BoxGeometry(0.3, 0.004, 0.003), lm, false); c.position.y = 0.035; c.rotation.y = (i * Math.PI) / 4; g.add(c); }
    } else if (r === 'sandwich') {
      const st = this.stack;
      const half = (s) => { const h = st.clone(); h.position.set(s * 0.04, 0.01, 0); h.rotation.set(0, s * 0.3, s * 0.08); h.scale.set(0.55, 1, 1); return h; };
      g.add(half(-1), half(1));
      const pick = mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.12, 4), M(0xd9c7a0), false);
      pick.position.set(0.04, 0.07, 0);
      g.add(pick);
    }
    g.userData.quality = quality;
    return g;
  }
}
