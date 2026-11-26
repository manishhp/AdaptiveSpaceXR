// In-game overlay: current room label, interaction prompt, toasts and a minimap
// drawn from the same layout data as the 3D house.
import { rooms, walls, porch, path } from '../world/layout.js';

const FLOOR_NAMES = { oak: 'Oak floor', walnut: 'Walnut floor', carpet: 'Carpet', kitchenTile: 'Stone tile', bathTile: 'Ceramic tile' };
const FLOOR_COLORS = { oak: '#b98f5e', walnut: '#7a5537', carpet: '#9aa3ad', kitchenTile: '#c9c2b4', bathTile: '#a9c4c8' };

export class Hud {
  constructor() {
    this.root = document.getElementById('hud');
    this.roomName = document.getElementById('room-name');
    this.roomMeta = document.getElementById('room-meta');
    this.prompt = document.getElementById('prompt');
    this.toastEl = document.getElementById('toast');
    this.map = document.getElementById('minimap');
    this.g = this.map.getContext('2d');
    this.currentRoom = undefined;
    this.toastTimer = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = 232, cssH = 208;
    this.map.width = cssW * dpr;
    this.map.height = cssH * dpr;
    this.map.style.width = `${cssW}px`;
    this.map.style.height = `${cssH}px`;
    this.g.scale(dpr, dpr);
    // world window shown on the map
    this.view = { x0: -1, z0: -1, scale: 12.5, w: cssW, h: cssH };
  }

  show(v) { this.root.hidden = !v; }

  setRoom(room) {
    if (room === this.currentRoom) return;
    this.currentRoom = room;
    if (room) {
      const w = (room.x1 - room.x0).toFixed(1), d = (room.z1 - room.z0).toFixed(1);
      this.roomName.textContent = room.name;
      this.roomMeta.textContent = `${w} × ${d} m · ${FLOOR_NAMES[room.floor]} · ${room.blurb}`;
    } else {
      this.roomName.textContent = 'Garden';
      this.roomMeta.textContent = 'Follow the path to the front door';
    }
    const box = this.roomName.parentElement;
    box.classList.remove('pulse');
    void box.offsetWidth; // restart the CSS animation
    box.classList.add('pulse');
  }

  setPrompt(lines) {
    this.prompt.innerHTML = lines.map(([key, text]) => `<div><kbd>${key}</kbd>${text}</div>`).join('');
    this.prompt.hidden = lines.length === 0;
  }

  toast(text) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 1600);
  }

  drawMap(player, heading, cameraYaw, doors) {
    const g = this.g, v = this.view;
    const X = (x) => (x - v.x0) * v.scale;
    const Z = (z) => (z - v.z0) * v.scale;
    g.clearRect(0, 0, v.w, v.h);
    g.fillStyle = 'rgba(28,40,30,0.55)';
    g.fillRect(0, 0, v.w, v.h);
    // porch and path
    g.fillStyle = 'rgba(160,150,135,0.7)';
    g.fillRect(X(porch.x0), Z(porch.z0), (porch.x1 - porch.x0) * v.scale, (porch.z1 - porch.z0) * v.scale);
    g.fillRect(X(path.x0), Z(path.z0), (path.x1 - path.x0) * v.scale, (path.z1 - path.z0) * v.scale);
    // rooms
    for (const r of rooms) {
      g.fillStyle = FLOOR_COLORS[r.floor];
      g.globalAlpha = r === this.currentRoom ? 0.95 : 0.55;
      g.fillRect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * v.scale, (r.z1 - r.z0) * v.scale);
    }
    g.globalAlpha = 1;
    // walls with gaps for doors/arches; windows in light blue
    for (const w of walls) {
      const horiz = w.a[1] === w.b[1];
      const c = horiz ? w.a[1] : w.a[0];
      const s0 = horiz ? w.a[0] : w.a[1], s1 = horiz ? w.b[0] : w.b[1];
      const ops = [...w.openings].sort((a, b) => a.at - b.at);
      const seg = (a, b, style, width) => {
        g.strokeStyle = style;
        g.lineWidth = width;
        g.beginPath();
        if (horiz) { g.moveTo(X(a), Z(c)); g.lineTo(X(b), Z(c)); } else { g.moveTo(X(c), Z(a)); g.lineTo(X(c), Z(b)); }
        g.stroke();
      };
      let cur = s0;
      for (const o of ops) {
        const a = o.at - o.w / 2, b = o.at + o.w / 2;
        seg(cur, a, '#f3efe6', w.ext ? 3 : 2);
        if (o.kind === 'window') seg(a, b, '#8fd3ff', 2);
        cur = b;
      }
      seg(cur, s1, '#f3efe6', w.ext ? 3 : 2);
    }
    // doors: drawn as a short leaf line, swung when open
    for (const d of doors) {
      const p = d.pivot.position, a = d.pivot.rotation.y;
      const len = d.closedBox.x1 - d.closedBox.x0 > d.closedBox.z1 - d.closedBox.z0
        ? d.closedBox.x1 - d.closedBox.x0 : d.closedBox.z1 - d.closedBox.z0;
      g.strokeStyle = d.t > 0.5 ? '#ffd27a' : '#c58b4a';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(X(p.x), Z(p.z));
      g.lineTo(X(p.x + Math.cos(a) * len), Z(p.z - Math.sin(a) * len));
      g.stroke();
    }
    // labels
    g.font = '600 9px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillStyle = 'rgba(20,20,20,0.85)';
    for (const r of rooms) {
      const short = r.name.replace(' & Dining', '').replace('Entrance ', '');
      g.fillText(short, X((r.x0 + r.x1) / 2), Z((r.z0 + r.z1) / 2) + 3);
    }
    // player (clamped to the map edge when far outside)
    const px = Math.min(Math.max(X(player.x), 8), v.w - 8);
    const pz = Math.min(Math.max(Z(player.z), 8), v.h - 8);
    // view cone
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath();
    g.moveTo(px, pz);
    const fa = Math.atan2(-Math.sin(cameraYaw), -Math.cos(cameraYaw));
    for (const da of [-0.55, 0.55]) {
      g.lineTo(px + Math.sin(fa + da) * 34, pz + Math.cos(fa + da) * 34);
    }
    g.closePath();
    g.fill();
    g.save();
    g.translate(px, pz);
    g.rotate(-heading);
    g.fillStyle = '#ff6b4a';
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, 7); g.lineTo(5, -5); g.lineTo(0, -2); g.lineTo(-5, -5);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
}
