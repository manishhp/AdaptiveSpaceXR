// Sun, sky fill and the per-room interior lights (with switchable fixtures).
import * as THREE from 'three';
import { ceilingLights, CEILING } from './layout.js';
import { M } from './materials.js';

// Late-afternoon sun from the south-west so beams fall through the front windows.
export const SUN_DIR = new THREE.Vector3(-0.62, 0.52, 0.58).normalize();

export class Lighting {
  constructor(scene) {
    this.scene = scene;
    this.rooms = new Map(); // roomId -> { on, items: [{ light, base, mats: [{ mat, base }] }] }

    this.hemi = new THREE.HemisphereLight(0xcfe0ff, 0x8a7457, 0.75);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffe0b5, 3.4);
    this.sun.target.position.set(8, 0, 8);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, 40);
    this.sun.castShadow = true;
    const cam = this.sun.shadow.camera;
    cam.left = -20; cam.right = 20; cam.top = 20; cam.bottom = -20; cam.near = 5; cam.far = 90;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);

    this.fixtureGroup = new THREE.Group();
    scene.add(this.fixtureGroup);
    this.shadowLights = [];
    for (const spec of ceilingLights) this.addCeilingLight(spec);
  }

  addCeilingLight(spec) {
    const g = new THREE.Group();
    g.position.set(spec.x, 0, spec.z);
    const bulb = M.emissive(0xfff0d8, 5);
    let lightY;
    if (spec.kind === 'pendant') {
      lightY = 2.05;
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, CEILING - 2.2, 6), M.blackMetal());
      cord.position.y = (CEILING + 2.2) / 2;
      const shade = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.matte(0x2d3b36, 0.5));
      shade.material = shade.material.clone();
      shade.material.side = THREE.DoubleSide;
      shade.position.y = 2.1;
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 10), bulb);
      b.position.y = 2.06;
      const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16), M.blackMetal());
      canopy.position.y = CEILING - 0.015;
      g.add(cord, shade, b, canopy);
      shade.castShadow = true;
    } else {
      lightY = CEILING - 0.25;
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.07, 32), bulb);
      disc.position.y = CEILING - 0.035;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.012, 8, 32), M.brass());
      rim.rotation.x = Math.PI / 2;
      rim.position.y = CEILING - 0.05;
      g.add(disc, rim);
    }
    const light = new THREE.PointLight(0xffd6a8, spec.intensity, 10, 2);
    light.position.y = lightY;
    if (spec.shadow) {
      light.shadow.mapSize.set(512, 512);
      light.shadow.bias = -0.002;
      light.shadow.normalBias = 0.02;
      light.shadow.camera.near = 0.1;
      light.shadow.camera.far = 10;
      // Cube shadows re-render the scene six times, so refresh them a few times a
      // second instead of every frame (the room is mostly static).
      light.shadow.autoUpdate = false;
      light.shadow.needsUpdate = true;
      this.shadowLights.push(light);
    }
    g.add(light);
    this.fixtureGroup.add(g);
    this.addRoomLight(spec.room, light, [bulb]);
  }

  // Lamps built with furniture register here too so the room switch controls them.
  addRoomLight(roomId, light, mats = []) {
    if (!this.rooms.has(roomId)) this.rooms.set(roomId, { on: true, items: [] });
    this.rooms.get(roomId).items.push({
      light, base: light ? light.intensity : 0,
      mats: mats.map((mat) => ({ mat, base: mat.emissiveIntensity })),
    });
  }

  toggleRoom(roomId) {
    const r = this.rooms.get(roomId);
    if (!r) return null;
    r.on = !r.on;
    for (const it of r.items) {
      if (it.light) it.light.intensity = r.on ? it.base : 0;
      for (const m of it.mats) m.mat.emissiveIntensity = r.on ? m.base : 0;
    }
    return r.on;
  }

  update(dt) {
    this._shadowTimer = (this._shadowTimer || 0) + dt;
    if (this._shadowTimer < 0.25) return;
    this._shadowTimer = 0;
    for (const l of this.shadowLights) l.shadow.needsUpdate = true;
  }

  setQuality(high) {
    this.sun.shadow.mapSize.setScalar(high ? 4096 : 1536);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    for (const l of this.shadowLights) l.castShadow = high;
  }
}
