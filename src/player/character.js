// Loads the Blender-made character (public/models/character.glb) and drives its
// Idle / Walk / Run clips from movement speed. If the file is missing or broken,
// a procedural stand-in with code-driven limbs is used so the app still runs.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const WALK_SPEED = 1.6;
export const RUN_SPEED = 4.0;
const WALK_STRIDE = 1.71; // metres travelled per full walk cycle (two steps)
const RUN_STRIDE = 2.67;

const smooth = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

class Gait {
  constructor() {
    this.phase = 0;
    this.onStep = null;
  }

  // Advances the shared gait phase from distance travelled; fires onStep at heel strikes.
  advance(dt, speed) {
    const u = smooth(WALK_SPEED, RUN_SPEED, speed);
    const stride = THREE.MathUtils.lerp(WALK_STRIDE, RUN_STRIDE, u);
    const prev = this.phase;
    this.phase = (this.phase + (dt * speed) / stride) % 1;
    if (speed > 0.25) {
      const wrapped = this.phase < prev;
      for (const strike of [0.25, 0.75]) {
        const crossed = wrapped ? strike > prev || strike <= this.phase : prev < strike && strike <= this.phase;
        if (crossed && this.onStep) this.onStep(speed);
      }
    }
    return u;
  }

  // Vertical head-bob (metres) for the first-person camera, synced to the steps.
  bob(speed) {
    return Math.cos(this.phase * Math.PI * 4) * 0.025 * Math.min(speed / WALK_SPEED, 1.4);
  }
}

class GltfCharacter extends Gait {
  constructor(gltf) {
    super();
    this.object = gltf.scene;
    this.object.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    this.mixer = new THREE.AnimationMixer(this.object);
    const clip = (n) => THREE.AnimationClip.findByName(gltf.animations, n);
    this.idle = this.mixer.clipAction(clip('Idle'));
    this.walk = this.mixer.clipAction(clip('Walk'));
    this.run = this.mixer.clipAction(clip('Run'));
    for (const a of [this.idle, this.walk, this.run]) a.play();
    this.walk.timeScale = 0;
    this.run.timeScale = 0;
    this.moveWeight = 0;
  }

  update(dt, speed) {
    const u = this.advance(dt, speed);
    // ease the idle->move blend so starts and stops are not abrupt
    const targetMove = smooth(0.05, 0.9, speed);
    this.moveWeight += (targetMove - this.moveWeight) * (1 - Math.exp(-dt * 10));
    const m = this.moveWeight;
    this.idle.setEffectiveWeight(1 - m);
    this.walk.setEffectiveWeight(m * (1 - u));
    this.run.setEffectiveWeight(m * u);
    this.walk.time = this.phase * this.walk.getClip().duration;
    this.run.time = this.phase * this.run.getClip().duration;
    this.mixer.update(dt);
  }
}

class FallbackCharacter extends Gait {
  constructor() {
    super();
    const g = new THREE.Group();
    const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
    const skin = mat(0xcc8f6b), shirt = mat(0x215c6b), pants = mat(0x1f2230);
    const part = (geo, m, parent, x, y, z) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    part(new THREE.CapsuleGeometry(0.17, 0.35, 4, 12), shirt, g, 0, 1.2, 0).scale.set(1, 1, 0.65);
    part(new THREE.SphereGeometry(0.12, 20, 14), skin, g, 0, 1.64, 0);
    const limb = (x, y, len, r, m) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      part(new THREE.CapsuleGeometry(r, len - 2 * r, 4, 10), m, pivot, 0, -len / 2, 0);
      g.add(pivot);
      return pivot;
    };
    this.legs = [limb(0.1, 0.92, 0.88, 0.07, pants), limb(-0.1, 0.92, 0.88, 0.07, pants)];
    this.arms = [limb(0.24, 1.42, 0.62, 0.05, shirt), limb(-0.24, 1.42, 0.62, 0.05, shirt)];
    this.object = g;
    this.t = 0;
  }

  update(dt, speed) {
    const u = this.advance(dt, speed);
    this.t += dt;
    const amp = speed > 0.05 ? THREE.MathUtils.lerp(0.45, 0.8, u) : 0;
    const s = Math.sin(this.phase * Math.PI * 2);
    this.legs[0].rotation.x = s * amp;
    this.legs[1].rotation.x = -s * amp;
    this.arms[0].rotation.x = -s * amp * 0.8;
    this.arms[1].rotation.x = s * amp * 0.8;
    this.object.children[0].position.y = 1.2 + Math.sin(this.t * 2) * 0.005;
  }
}

export async function loadCharacter(onProgress) {
  const url = `${import.meta.env.BASE_URL}models/character.glb`;
  try {
    const gltf = await new GLTFLoader().loadAsync(url, (e) => {
      if (e.total) onProgress?.(e.loaded / e.total);
    });
    if (!gltf.animations.length) throw new Error('character.glb has no animations');
    return { character: new GltfCharacter(gltf), fallback: false };
  } catch (err) {
    console.warn('[character] Using procedural fallback:', err.message || err);
    return { character: new FallbackCharacter(), fallback: true };
  }
}
