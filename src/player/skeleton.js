// Rig math for the procedural animation system.
//
// Every pose is authored in *character space*: +X = the character's left, +Y up,
// +Z = the direction it faces, origin on the floor (or seat / bed surface, see
// poses.js). A pose stores, per bone, a rotation delta `q` expressed on the
// character axes relative to the parent's motion, plus an offset for the hips.
// Skeleton.apply() converts those deltas into each bone's own local frame, so
// the same pose code drives the Blender GLB rig and the procedural fallback rig
// whatever their bone axis conventions are.
//
// Angle conventions (degrees, Euler order YXZ, character axes):
//   X+  spine/head bend forward; legs and arms swing BACKWARD (forward = X-);
//       knee bend = shin X+; elbow bend = forearm X-.
//   Y+  turn to the character's left.
//   Z+  lean / roll to the character's right; raises the LEFT arm sideways
//       (use Z = side * angle with side = +1 for L, -1 for R).
import * as THREE from 'three';

export const BONE_NAMES = [
  'root', 'hips', 'spine', 'chest', 'neck', 'head',
  'upperarm_L', 'forearm_L', 'hand_L', 'fingers_L',
  'upperarm_R', 'forearm_R', 'hand_R', 'fingers_R',
  'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R',
];
export const PARENT = {
  hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  upperarm_L: 'chest', forearm_L: 'upperarm_L', hand_L: 'forearm_L', fingers_L: 'hand_L',
  upperarm_R: 'chest', forearm_R: 'upperarm_R', hand_R: 'forearm_R', fingers_R: 'hand_R',
  thigh_L: 'hips', shin_L: 'thigh_L', foot_L: 'shin_L',
  thigh_R: 'hips', shin_R: 'thigh_R', foot_R: 'shin_R',
};
export const BI = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));
export const NB = BONE_NAMES.length;
const CHILD = { upperarm: 'forearm', forearm: 'hand', hand: 'fingers', thigh: 'shin', shin: 'foot' };

const DEG = Math.PI / 180;
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m = new THREE.Matrix4();

export class Pose {
  constructor() {
    this.q = Array.from({ length: NB }, () => new THREE.Quaternion());
    this.off = new THREE.Vector3();
  }
  reset() {
    for (const q of this.q) q.identity();
    this.off.set(0, 0, 0);
    return this;
  }
  copy(p) {
    for (let i = 0; i < NB; i++) this.q[i].copy(p.q[i]);
    this.off.copy(p.off);
    return this;
  }
  // this = slerp(this, p, w)
  blend(p, w) {
    if (w <= 0) return this;
    if (w >= 1) return this.copy(p);
    for (let i = 0; i < NB; i++) this.q[i].slerp(p.q[i], w);
    this.off.lerp(p.off, w);
    return this;
  }
}

export class Skeleton {
  // root: the object whose space is "character space" (rest pose, identity
  // transform when constructed). bones: { name: Object3D }.
  constructor(root, bones) {
    this.root = root;
    this.bones = BONE_NAMES.map((n) => bones[n]);
    if (this.bones.some((b) => !b)) throw new Error('rig is missing bones: ' + BONE_NAMES.filter((n) => !bones[n]).join(', '));
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert();
    this.restPos = []; this.restW = []; this.restWi = []; this.restL = []; this.restLocalPos = [];
    this.restMat = [];
    this.parent = BONE_NAMES.map((n) => (PARENT[n] ? BI[PARENT[n]] : -1));
    const s = new THREE.Vector3();
    for (let i = 0; i < NB; i++) {
      const b = this.bones[i];
      const m = new THREE.Matrix4().multiplyMatrices(inv, b.matrixWorld);
      const p = new THREE.Vector3(); const q = new THREE.Quaternion();
      m.decompose(p, q, s);
      this.restMat.push(m);
      this.restPos.push(p);
      this.restW.push(q);
      this.restWi.push(q.clone().invert());
      this.restL.push(b.quaternion.clone());
      this.restLocalPos.push(b.position.clone());
    }
    // hips offset (character space) -> hips parent's local space
    const pm = this.restMat[BI.root].clone().invert();
    this.offMat = new THREE.Matrix3().setFromMatrix4(pm);

    // rest directions & lengths of the limb segments
    this.restDir = Array.from({ length: NB }, () => new THREE.Vector3(0, -1, 0));
    this.len = new Array(NB).fill(0.1);
    for (const side of ['L', 'R']) {
      for (const [a, c] of Object.entries(CHILD)) {
        const i = BI[`${a}_${side}`], j = BI[`${c}_${side}`];
        _v.subVectors(this.restPos[j], this.restPos[i]);
        this.len[i] = _v.length();
        this.restDir[i].copy(_v).normalize();
      }
      const f = BI[`fingers_${side}`];
      this.restDir[f].copy(this.restDir[BI[`hand_${side}`]]);
      this.len[f] = this.len[BI[`hand_${side}`]];
    }
    this.restDir[BI.spine].set(0, 1, 0);
    this.hipH = this.restPos[BI.hips].y;
    this.ankleH = this.restPos[BI.foot_L].y;
    this.legX = Math.abs(this.restPos[BI.thigh_L].x);
    this.shoulderX = Math.abs(this.restPos[BI.upperarm_L].x);
    this.armLen = this.len[BI.upperarm_L] + this.len[BI.forearm_L];
    this.legLen = this.len[BI.thigh_L] + this.len[BI.shin_L];
    this.height = this.restPos[BI.head].y + 0.22;
  }

  // Writes pose p into the bones.
  apply(p) {
    for (let i = 1; i < NB; i++) {
      // local = restL * restW^-1 * q * restW
      _q.copy(this.restWi[i]).multiply(p.q[i]).multiply(this.restW[i]);
      this.bones[i].quaternion.copy(this.restL[i]).multiply(_q);
    }
    const h = this.bones[BI.hips];
    h.position.copy(p.off).applyMatrix3(this.offMat).add(this.restLocalPos[BI.hips]);
  }

  // Object3D attached to a bone, placed at `charPoint` (rest, character space)
  // with axes aligned to character space in the rest pose.
  attach(boneName, charPoint) {
    const i = BI[boneName];
    const o = new THREE.Object3D();
    _m.makeTranslation(charPoint.x, charPoint.y, charPoint.z);
    const local = this.restMat[i].clone().invert().multiply(_m);
    local.decompose(o.position, o.quaternion, o.scale);
    this.bones[i].add(o);
    return o;
  }
}

// Builds poses: FK rotations on character axes plus two-bone IK for limbs.
export class PoseBuilder {
  constructor(sk) {
    this.sk = sk;
    this.p = null;
    this.A = Array.from({ length: NB }, () => new THREE.Quaternion());
    this.P = Array.from({ length: NB }, () => new THREE.Vector3());
    this._t = new THREE.Vector3();
    this._pole = new THREE.Vector3();
    this._el = new THREE.Vector3();
    this.tmp = new Pose();
  }
  begin(pose) {
    this.p = pose.reset();
    return this;
  }
  rot(name, x = 0, y = 0, z = 0) {
    this.p.q[BI[name]].setFromEuler(_e.set(x * DEG, y * DEG, z * DEG, 'YXZ'));
    return this;
  }
  // extra rotation applied on top of what the bone already has
  add(name, x = 0, y = 0, z = 0) {
    _q.setFromEuler(_e.set(x * DEG, y * DEG, z * DEG, 'YXZ'));
    this.p.q[BI[name]].premultiply(_q);
    return this;
  }
  off(x, y, z) {
    this.p.off.set(x, y, z);
    return this;
  }
  // forward kinematics of the current pose -> A (absolute deltas), P (positions)
  fk() {
    const { sk, A, P } = this;
    const q = this.p.q;
    A[0].copy(q[0]);
    P[0].copy(sk.restPos[0]);
    for (let i = 1; i < NB; i++) {
      const pi = sk.parent[i];
      A[i].multiplyQuaternions(A[pi], q[i]);
      P[i].subVectors(sk.restPos[i], sk.restPos[pi]).applyQuaternion(A[pi]).add(P[pi]);
      if (i === BI.hips) P[i].add(this.p.off);
    }
    return this;
  }
  joint(name, out = new THREE.Vector3()) {
    return out.copy(this.P[BI[name]]);
  }
  // point given in a bone's frame (character axes at rest, origin at the joint)
  pointOn(name, x, y, z, out = new THREE.Vector3()) {
    const i = BI[name];
    return out.set(x, y, z).applyQuaternion(this.A[i]).add(this.P[i]);
  }

  // Two-bone IK. side 'L'|'R', target in character space (wrist / ankle),
  // pole: direction the elbow / knee should point to.
  limbIK(upper, side, target, pole) {
    this.fk();
    const sk = this.sk;
    const iu = BI[`${upper}_${side}`];
    const il = iu + 1; // forearm/shin follows in BONE_NAMES order
    const l1 = sk.len[iu], l2 = sk.len[il];
    const a = this.P[iu];
    const d = this._t.subVectors(target, a);
    let dist = d.length();
    const reach = (l1 + l2) * 0.999;
    if (dist < 1e-4) { d.set(0, -1, 0); dist = 1e-4; }
    d.normalize();
    dist = Math.min(Math.max(dist, Math.abs(l1 - l2) + 0.02), reach);
    const cosA = THREE.MathUtils.clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1);
    const ang = Math.acos(cosA);
    const pp = this._pole.copy(pole).addScaledVector(d, -pole.dot(d));
    if (pp.lengthSq() < 1e-8) pp.set(0, 0, 1).addScaledVector(d, -d.z);
    pp.normalize();
    const el = this._el.copy(a).addScaledVector(d, Math.cos(ang) * l1).addScaledVector(pp, Math.sin(ang) * l1);
    const end = _v3.copy(a).addScaledVector(d, dist);
    // upper segment
    const ip = sk.parent[iu];
    _v.subVectors(el, a).normalize();
    const Au = _q2.setFromUnitVectors(sk.restDir[iu], _v);
    this.p.q[iu].copy(this.A[ip]).invert().multiply(Au);
    // lower segment
    _v2.subVectors(end, el).normalize();
    _q.setFromUnitVectors(sk.restDir[il], _v2);
    this.p.q[il].copy(Au).invert().multiply(_q);
    return this;
  }

  // Arm IK with hand orientation. opts: pron (deg, 90 = palm down when the
  // forearm points forward), flex (palm-ward wrist bend), dev (thumb-ward),
  // curl (finger curl).
  arm(side, target, pole, opts = {}) {
    this.limbIK('upperarm', side, target, pole);
    this.hand(side, opts);
    return this;
  }
  hand(side, { pron = 0, flex = 0, dev = 0, curl = 15 } = {}) {
    const s = side === 'L' ? 1 : -1;
    const h = this.p.q[BI[`hand_${side}`]];
    h.setFromEuler(_e.set(0, -s * pron * DEG, 0, 'YXZ'));
    _q.setFromEuler(_e.set(-dev * DEG, 0, -s * flex * DEG, 'YXZ'));
    h.multiply(_q);
    this.p.q[BI[`fingers_${side}`]].setFromEuler(_e.set(0, 0, -s * curl * DEG, 'YXZ'));
    return this;
  }
  // Leg IK; the foot is set to an absolute orientation (flat, toes slightly out,
  // `pitch` deg toes-down, `yaw` extra turn).
  leg(side, target, pole, pitch = 0, yaw = 0) {
    this.limbIK('thigh', side, target, pole);
    const s = side === 'L' ? 1 : -1;
    this.fk();
    const ishin = BI[`shin_${side}`];
    _q.setFromEuler(_e.set(pitch * DEG, (s * 6 + yaw) * DEG, 0, 'YXZ'));
    this.p.q[BI[`foot_${side}`]].copy(this.A[ishin]).invert().multiply(_q);
    return this;
  }
}

export const deg = DEG;
