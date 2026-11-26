// Slowly drifting dust motes in the sunlit rooms: a cheap atmospheric touch.
import * as THREE from 'three';
import { rooms } from './layout.js';
import { rng } from './textures.js';

export function createDust(roomIds = ['living', 'hall', 'kitchen', 'bedroom']) {
  const R = rng(3);
  const areas = rooms.filter((r) => roomIds.includes(r.id));
  const perRoom = 160;
  const n = areas.length * perRoom;
  const base = new Float32Array(n * 3);
  const seeds = new Float32Array(n);
  areas.forEach((r, ri) => {
    for (let i = 0; i < perRoom; i++) {
      const k = ri * perRoom + i;
      base[k * 3] = r.x0 + 0.3 + R() * (r.x1 - r.x0 - 0.6);
      base[k * 3 + 1] = 0.3 + R() * 2.3;
      base[k * 3 + 2] = r.z0 + 0.3 + R() * (r.z1 - r.z0 - 0.6);
      seeds[k] = R() * 100;
    }
  });
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(base);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 32;
  const g = sprite.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 32, 32);

  const mat = new THREE.PointsMaterial({
    size: 0.011, map: new THREE.CanvasTexture(sprite), color: 0xffe6c0, transparent: true,
    opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let t = 0;
  return {
    points,
    update(dt) {
      t += dt;
      for (let i = 0; i < n; i++) {
        const s = seeds[i];
        pos[i * 3] = base[i * 3] + Math.sin(t * 0.13 + s) * 0.25;
        pos[i * 3 + 1] = base[i * 3 + 1] + Math.sin(t * 0.09 + s * 1.7) * 0.18;
        pos[i * 3 + 2] = base[i * 3 + 2] + Math.cos(t * 0.11 + s * 0.6) * 0.25;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}
