// Follow camera with two views that blend smoothly into each other:
//  - third person: over-the-shoulder orbit, wheel zoom, pulls in when walls,
//    ceilings or doors would block the view;
//  - first person: eye height with a light head-bob, wider look range.
import * as THREE from 'three';

const PIVOT_HEIGHT = 1.55;
const SHOULDER = 0.32;
const MIN_DIST = 0.6, MAX_DIST = 5.5;
const MIN_PITCH = -0.35, MAX_PITCH = 1.1;
const FP_PITCH = 1.3;
const EYE_HEIGHT = 1.62;

export class CameraRig {
  constructor(camera, occluders) {
    this.camera = camera;
    this.occluders = occluders;
    this.yaw = 0;
    this.pitch = 0.28;
    this.distance = 3.0; // desired (zoom)
    this.current = 3.0; // after collision, smoothed
    this.pivot = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.ray.near = 0;
    this.sensitivity = 1;
    this.firstPerson = false;
    this.blend = 0; // 0 = third person, 1 = first person
    this._v = new THREE.Vector3();
    this._dir = new THREE.Vector3();
  }

  look(dx, dy) {
    const s = 0.0025 * this.sensitivity;
    this.yaw -= dx * s;
    this.clampPitch(this.pitch + dy * s);
  }

  clampPitch(p) {
    this.pitch = this.firstPerson ? THREE.MathUtils.clamp(p, -FP_PITCH, FP_PITCH) : THREE.MathUtils.clamp(p, MIN_PITCH, MAX_PITCH);
  }

  setFirstPerson(on) {
    this.firstPerson = on;
    this.clampPitch(on ? this.pitch * 0.4 : Math.max(this.pitch, 0.2));
  }

  zoom(delta) {
    if (this.firstPerson) return;
    this.distance = THREE.MathUtils.clamp(this.distance * Math.exp(delta * 0.0012), MIN_DIST + 0.4, MAX_DIST);
  }

  snap(target) {
    this.pivot.set(target.x, target.y + PIVOT_HEIGHT, target.z);
    this.current = this.distance;
    this.blend = this.firstPerson ? 1 : 0;
    this.update(0, target);
  }

  // Distance along dir from origin before hitting an occluder (minus a margin).
  clearance(origin, dir, max) {
    this.ray.set(origin, dir);
    this.ray.far = max + 0.25;
    const hit = this.ray.intersectObjects(this.occluders, false)[0];
    return hit ? Math.max(0.05, hit.distance - 0.22) : max;
  }

  // Returns how far the camera is from the character's head; 0 in first person
  // (the caller hides the body when the camera is that close).
  update(dt, target, bob = 0) {
    const k = dt > 0 ? 1 - Math.exp(-dt * 14) : 1;
    const head = this._v.set(target.x, target.y + PIVOT_HEIGHT, target.z);
    this.pivot.lerp(head, k);

    // shoulder offset to the right of the view, shortened if a wall is right there
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const shoulder = this.clearance(this.pivot, right, SHOULDER);
    const origin = this.pivot.clone().addScaledVector(right, shoulder);

    const cp = Math.cos(this.pitch);
    const dir = this._dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).normalize();
    const free = this.clearance(origin, dir, this.distance);
    // pull in instantly when blocked, ease back out when clear
    if (free < this.current) this.current = free;
    else this.current += (free - this.current) * (dt > 0 ? 1 - Math.exp(-dt * 3) : 1);

    this.camera.position.copy(origin).addScaledVector(dir, this.current);
    this.blend += ((this.firstPerson ? 1 : 0) - this.blend) * k * 0.6;
    if (this.blend < 0.001) {
      this.camera.lookAt(origin);
      return this.current;
    }
    // first-person eye, a little ahead of the head centre so the face never clips
    const eye = new THREE.Vector3(target.x - Math.sin(this.yaw) * 0.12, target.y + EYE_HEIGHT + bob, target.z - Math.cos(this.yaw) * 0.12);
    const e = this.blend * this.blend * (3 - 2 * this.blend);
    this.camera.position.lerp(eye, e);
    const look = origin.lerp(eye.clone().sub(dir), e);
    this.camera.lookAt(look);
    return this.blend > 0.5 ? 0 : this.current;
  }
}
