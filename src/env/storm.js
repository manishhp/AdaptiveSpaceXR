// Storm lightning: random strikes with a multi-pulse flash envelope, a
// jagged, branching HDR bolt ribbon in the distance (bloom makes it glow), and
// thunder scheduled with the speed-of-sound delay for the strike distance.
import * as THREE from 'three';

const SEGMENTS = 22;
const BRANCHES = 3;
const BRANCH_SEG = 7;
const MAX_QUADS = SEGMENTS + BRANCHES * BRANCH_SEG;

export function createStorm(ctx) {
  const pos = new Float32Array(MAX_QUADS * 4 * 3);
  const idx = [];
  for (let q = 0; q < MAX_QUADS; q++) {
    const b = q * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(9, 9.5, 12), transparent: true, opacity: 1, fog: false,
    depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const bolt = new THREE.Mesh(geo, mat);
  bolt.frustumCulled = false;
  bolt.visible = false;
  bolt.userData.noAO = true;
  ctx.scene.add(bolt);

  const view = new THREE.Vector3();
  const side = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  let quads = 0;

  function addSeg(p0, p1, w) {
    if (quads >= MAX_QUADS) return;
    side.subVectors(p1, p0).cross(view).normalize().multiplyScalar(w);
    const o = quads * 12;
    pos[o] = p0.x - side.x; pos[o + 1] = p0.y - side.y; pos[o + 2] = p0.z - side.z;
    pos[o + 3] = p0.x + side.x; pos[o + 4] = p0.y + side.y; pos[o + 5] = p0.z + side.z;
    pos[o + 6] = p1.x + side.x; pos[o + 7] = p1.y + side.y; pos[o + 8] = p1.z + side.z;
    pos[o + 9] = p1.x - side.x; pos[o + 10] = p1.y - side.y; pos[o + 11] = p1.z - side.z;
    quads++;
  }

  function buildBolt(origin, dist) {
    quads = 0;
    view.subVectors(ctx.camera.position, origin).normalize();
    const top = 220 + Math.random() * 120;
    const pts = [];
    const p = new THREE.Vector3(origin.x, top, origin.z);
    for (let i = 0; i <= SEGMENTS; i++) {
      pts.push(p.clone());
      p.y -= top / SEGMENTS;
      p.x += (Math.random() - 0.5) * top * 0.09;
      p.z += (Math.random() - 0.5) * top * 0.09;
    }
    const w = 0.9 + dist * 0.0022;
    for (let i = 0; i < SEGMENTS; i++) addSeg(pts[i], pts[i + 1], w * (1.2 - (i / SEGMENTS) * 0.5));
    for (let k = 0; k < BRANCHES; k++) {
      const from = 2 + Math.floor(Math.random() * (SEGMENTS * 0.6));
      a.copy(pts[from]);
      const dir = new THREE.Vector3((Math.random() - 0.5) * 2, -1, (Math.random() - 0.5) * 2).normalize();
      for (let j = 0; j < BRANCH_SEG; j++) {
        b.copy(a).addScaledVector(dir, top * 0.045).add(new THREE.Vector3((Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 8));
        addSeg(a, b, w * 0.45 * (1 - j / BRANCH_SEG));
        a.copy(b);
      }
    }
    // collapse unused quads
    for (let i = quads * 12; i < pos.length; i++) pos[i] = 0;
    geo.attributes.position.needsUpdate = true;
    geo.computeBoundingSphere();
  }

  let nextStrike = 6 + Math.random() * 6;
  let t = 10; // time since last strike
  let pulses = [];
  const thunderQueue = [];
  const origin = new THREE.Vector3();

  return {
    flash: 0,
    strike(intensity = 1) {
      const cam = ctx.camera.position;
      const ang = Math.random() * Math.PI * 2;
      const dist = 180 + Math.random() * 700;
      origin.set(cam.x + Math.cos(ang) * dist, 0, cam.z + Math.sin(ang) * dist);
      buildBolt(origin, dist);
      t = 0;
      pulses = [[0, 1], [0.09 + Math.random() * 0.05, 0.55 + Math.random() * 0.4]];
      if (Math.random() < 0.6) pulses.push([0.25 + Math.random() * 0.15, 0.4 + Math.random() * 0.4]);
      this.strength = intensity * (dist < 400 ? 1 : 0.6);
      thunderQueue.push({ at: dist / 343, volume: Math.min(1, 260 / dist) * intensity, dist });
    },
    // returns current flash intensity (0..~1.5)
    update(dt, level) {
      t += dt;
      if (level > 0.05) {
        nextStrike -= dt * level;
        if (nextStrike <= 0) {
          nextStrike = 5 + Math.random() * 12;
          this.strike(level);
        }
      }
      let f = 0;
      for (const [s, amp] of pulses) {
        const dtp = t - s;
        if (dtp >= 0) f = Math.max(f, amp * Math.exp(-dtp * 16));
      }
      this.flash = f * (this.strength || 1);
      bolt.visible = t < 0.34 && f > 0.05;
      mat.opacity = Math.min(1, f * 1.4);
      for (let i = thunderQueue.length - 1; i >= 0; i--) {
        const q = thunderQueue[i];
        q.at -= dt;
        if (q.at <= 0) {
          thunderQueue.splice(i, 1);
          ctx.audio?.sfx?.('thunder', { volume: q.volume, rate: q.dist > 500 ? 0.85 : 1 });
        }
      }
      return this.flash;
    },
  };
}
