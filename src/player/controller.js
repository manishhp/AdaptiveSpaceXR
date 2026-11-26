// Third-person movement: camera-relative input, acceleration, turning, and
// circle-vs-box collision on the floor plane (walls, doors, furniture, fence).
import * as THREE from 'three';
import { WALK_SPEED, RUN_SPEED } from './character.js';

export const PLAYER_RADIUS = 0.27;

export function resolveCircle(p, r, boxes) {
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const b of boxes) {
      if (p.x + r <= b.x0 || p.x - r >= b.x1 || p.z + r <= b.z0 || p.z - r >= b.z1) continue;
      const cx = Math.min(Math.max(p.x, b.x0), b.x1);
      const cz = Math.min(Math.max(p.z, b.z0), b.z1);
      const dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        if (d < r) {
          p.x += (dx / d) * (r - d);
          p.z += (dz / d) * (r - d);
          moved = true;
        }
      } else {
        // centre is inside the box: leave by the shortest way out
        const out = [
          [b.x0 - r - p.x, 0], [b.x1 + r - p.x, 0], [0, b.z0 - r - p.z], [0, b.z1 + r - p.z],
        ].sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]))[0];
        p.x += out[0];
        p.z += out[1];
        moved = true;
      }
    }
    if (!moved) break;
  }
}

export class PlayerController {
  constructor(object, spawn) {
    this.object = object;
    this.position = new THREE.Vector3(spawn.x, 0, spawn.z);
    this.velocity = new THREE.Vector2();
    this.heading = Math.PI; // facing -Z (towards the house)
    this.speed = 0;
    this.object.position.copy(this.position);
    this.object.rotation.y = this.heading;
  }

  // faceView: in first person the body always faces where the camera looks.
  update(dt, input, cameraYaw, boxes, faceView = false) {
    // camera-relative directions on the floor plane
    const fx = -Math.sin(cameraYaw), fz = -Math.cos(cameraYaw);
    const rx = -fz, rz = fx;
    let mx = fx * input.forward + rx * input.right;
    let mz = fz * input.forward + rz * input.right;
    const len = Math.hypot(mx, mz);
    const target = len > 0 ? (input.run ? RUN_SPEED : WALK_SPEED) : 0;
    if (len > 0) { mx /= len; mz /= len; }

    const k = 1 - Math.exp(-dt * (len > 0 ? 9 : 12));
    this.velocity.x += (mx * target - this.velocity.x) * k;
    this.velocity.y += (mz * target - this.velocity.y) * k;

    const before = this.position.clone();
    // sub-step so fast movement can never tunnel through thin walls
    const steps = Math.max(1, Math.ceil((this.velocity.length() * dt) / 0.08));
    for (let i = 0; i < steps; i++) {
      this.position.x += (this.velocity.x * dt) / steps;
      this.position.z += (this.velocity.y * dt) / steps;
      resolveCircle(this.position, PLAYER_RADIUS, boxes);
    }
    const moved = Math.hypot(this.position.x - before.x, this.position.z - before.z);
    this.speed = dt > 0 ? moved / dt : 0;
    // keep velocity consistent with what collision allowed (slide along walls)
    if (dt > 0) {
      this.velocity.set((this.position.x - before.x) / dt, (this.position.z - before.z) / dt);
    }

    if (faceView) {
      this.heading = cameraYaw + Math.PI;
    } else if (len > 0) {
      const want = Math.atan2(mx, mz);
      let diff = want - this.heading;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.heading += diff * (1 - Math.exp(-dt * 12));
    }
    this.object.position.copy(this.position);
    this.object.rotation.y = this.heading;
  }

  get forward() {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
  }
}
