// Procedural locomotion and activity poses (see skeleton.js for the axis and
// sign conventions). Everything is a pure function of time and a few inputs so
// poses can be blended freely and re-targeted to any seat height.
//
// Pose placement ("origin" = where the character object is put by lockTo):
//   stand : origin on the floor where the feet are.
//   seat  : origin ON THE SEAT SURFACE under the pelvis; feet reach down to the
//           floor (c.seatRel = floor height - seat height, negative).
//   lie   : origin on the lying surface (mattress, bench top, tub floor) under
//           the pelvis; feet point towards the facing direction, head away.
import * as THREE from 'three';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (p) => ((p % 1) + 1.5) % 1 - 0.5; // -0.5..0.5
const SIDES = [['L', 1], ['R', -1]];

// reusable vectors for targets (no per-frame allocation)
const T = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
const POLE = { armOut: [V(1, -0.4, -0.8), V(-1, -0.4, -0.8)], armDown: [V(0.6, -1, -0.3), V(-0.6, -1, -0.3)],
  armBack: [V(0.3, -0.5, -1), V(-0.3, -0.5, -1)], knee: [V(0.12, 0.2, 1), V(-0.12, 0.2, 1)],
  kneeUp: [V(0.15, 1, 0.2), V(-0.15, 1, 0.2)], armWide: [V(1, -0.2, -0.3), V(-1, -0.2, -0.3)] };
const pole = (k, s) => POLE[k][s > 0 ? 0 : 1];

// ------------------------------------------------------------------ helpers
function plantFeet(b, c, spread = 0, yawOut = 0) {
  const sk = b.sk;
  for (const [side, s] of SIDES) {
    const t = T[2].set(s * (sk.legX + spread), sk.ankleH + c.floorRel, 0);
    b.leg(side, t, pole('knee', s), 0, s * yawOut);
  }
}

function breathe(b, c, amt = 1) {
  const br = Math.sin(c.t * 1.8);
  b.add('chest', -1.2 * br * amt, 0, 0);
  b.add('neck', 0.8 * br * amt, 0, 0);
  return br;
}

// Arms hanging relaxed (FK)
function relaxedArms(b, c, swing = 0) {
  for (const [side, s] of SIDES) {
    b.rot(`upperarm_${side}`, 3 + Math.sin(c.t * 0.7 + s) * 1.5 * swing, 0, s * 5);
    b.rot(`forearm_${side}`, -12, 0, 0);
    b.hand(side, { flex: 6, curl: 22 });
  }
}

// Seated base: pelvis on the seat, feet on the floor (or dangling).
function seatBase(b, c, { lean = 4, back = 0, footZ = 0.44, spread = 0.03, sink = 0.105 } = {}) {
  const sk = b.sk;
  b.off(0, sink - sk.hipH, -0.03);
  b.rot('hips', -6 - back, 0, 0);
  b.rot('spine', lean * 0.5 + back * 0.4, 0, 0);
  b.rot('chest', lean * 0.5 + back * 0.3, 0, 0);
  b.rot('neck', -lean * 0.3, 0, 0);
  b.fk();
  for (const [side, s] of SIDES) {
    const hip = b.joint(`thigh_${side}`, T[3]);
    const t = T[2].set(s * (sk.legX + spread), c.floorRel + sk.ankleH, footZ);
    const d = t.distanceTo(hip);
    const reach = sk.legLen * 0.96;
    if (d > reach) t.sub(hip).multiplyScalar(reach / d).add(hip); // dangle
    b.leg(side, t, pole('knee', s), 0, 0);
  }
}

// Lying base: rotate the whole body back by `recline` degrees (90 = flat).
function lieBase(b, c, recline = 90, lift = 0.11) {
  const sk = b.sk;
  b.off(0, lift - sk.hipH, 0);
  b.rot('hips', -recline, 0, 0);
}

// Hands resting on the thighs (seated)
function handsOnLap(b, c) {
  b.fk();
  for (const [side, s] of SIDES) {
    const knee = b.joint(`shin_${side}`, T[3]);
    const hip = b.joint(`thigh_${side}`, T[1]);
    T[0].lerpVectors(hip, knee, 0.62);
    T[0].y += 0.07;
    T[0].x += s * 0.03;
    b.arm(side, T[0], pole('armOut', s), { pron: 80, flex: -5, curl: 25 });
  }
}

// ------------------------------------------------------------------ locomotion
// L: { t, phase, u (walk->run), m (moving weight), lean, bank, air, vy, land,
//      turnW, turnPhase, lookYaw, lookPitch, floorRel }
export function locomotion(b, L, scratch) {
  const sk = b.sk;
  const { t, m, u } = L;
  const c = { t, floorRel: 0 };
  const shift = Math.sin(t * 0.42) * 0.65 + Math.sin(t * 0.17 + 1) * 0.35;

  // ---------------- legs: gait (FK) mixed with planted idle (IK)
  const ph = L.phase;
  const thA = lerp(24, 38, u);
  b.rot('hips', lerp(2, 7, u) * m + L.lean * 0.3, -lerp(5, 8, u) * Math.cos(TAU * ph) * m, 3 * Math.sin(TAU * ph) * m - shift * 2.5 * (1 - m) + L.bank * 0.4);
  for (const [side, s] of SIDES) {
    const p = (ph + (s > 0 ? 0 : 0.5)) % 1;
    const thigh = thA * Math.cos(TAU * p);
    const knee = lerp(6, 16, u) + lerp(54, 98, u) * Math.pow(Math.max(0, Math.sin(TAU * (p - 0.5))), 1.4)
      + lerp(10, 20, u) * Math.exp(-((wrap(p - 0.07) / 0.08) ** 2));
    const footAbs = lerp(22, 36, u) * Math.pow(Math.max(0, Math.sin(TAU * (p - 0.32))), 2) - 12 * Math.exp(-((wrap(p) / 0.07) ** 2));
    const hx = lerp(2, 7, u) + L.lean * 0.3;
    b.rot(`thigh_${side}`, -thigh, 0, -s * 2);
    b.rot(`shin_${side}`, knee, 0, 0);
    b.rot(`foot_${side}`, footAbs - (-thigh + knee) - hx, 0, 0);
  }
  // landing / crouch on top of the gait
  if (L.land > 0.001) {
    for (const [side] of SIDES) {
      b.add(`thigh_${side}`, -28 * L.land, 0, 0);
      b.add(`shin_${side}`, 50 * L.land, 0, 0);
      b.add(`foot_${side}`, -22 * L.land, 0, 0);
    }
  }
  let idleX = 0, idleY = 0;
  if (m < 0.999) {
    // idle legs with planted feet: IK, blended under the gait
    const gait = scratch.copy(b.p);
    idleX = 0.02 * shift;
    idleY = -0.006 - 0.005 * Math.abs(shift) - 0.13 * L.land;
    b.off(idleX, idleY, 0);
    b.rot('hips', L.lean * 0.3 + 8 * L.land, 0, -shift * 2.5 + L.bank * 0.4);
    for (const [side, s] of SIDES) {
      // turn-in-place: small alternating steps
      const tp = (L.turnPhase + (s > 0 ? 0 : 0.5)) % 1;
      const lift = Math.max(0, Math.sin(TAU * tp)) * L.turnW;
      const tgt = T[2].set(s * (sk.legX + 0.015), sk.ankleH + lift * 0.07, lift * 0.03);
      b.leg(side, tgt, pole('knee', s), 0, 0);
    }
    const idle = b.tmp.copy(b.p);
    b.p.copy(gait).blend(idle, 1 - m);
  }
  const bobW = lerp(0.02, 0.045, u);
  const gaitOff = -bobW * Math.cos(TAU * 2 * (ph - u * 0.1)) - bobW * 0.4 - 0.035 * u - 0.09 * L.land;
  b.p.off.set(idleX * (1 - m), lerp(idleY, gaitOff, m), 0);

  // ---------------- torso
  const br = Math.sin(t * 1.8);
  b.rot('spine', lerp(1, 3, m) + L.lean * 0.4 + 6 * u * m, lerp(6, 10, u) * Math.cos(TAU * ph) * m, shift * 1.5 * (1 - m) - L.bank * 0.3);
  b.rot('chest', lerp(1, 4, u) * m - 1.2 * br + 10 * L.land, lerp(4, 7, u) * Math.cos(TAU * ph) * m, 0);
  const lookYaw = clamp(L.lookYaw, -55, 55) * (1 - 0.6 * m);
  const lookPitch = clamp(L.lookPitch, -30, 30) * (1 - 0.5 * m);
  b.rot('neck', -lerp(1, 4, m) * 0.5 + lookPitch * 0.4 + 0.6 * br, lookYaw * 0.4 + Math.sin(t * 0.23) * 3 * (1 - m), 0);
  b.rot('head', -(lerp(2, 7, u) * m + 6 * u * m) * 0.6 + lookPitch * 0.6, lookYaw * 0.6 - lerp(4, 6, u) * Math.cos(TAU * ph) * m, Math.sin(t * 0.31) * 1.5 * (1 - m));

  // ---------------- arms
  const aA = lerp(16, 40, u);
  for (const [side, s] of SIDES) {
    const p = (ph + (s > 0 ? 0 : 0.5)) % 1;
    const fwd = -aA * Math.cos(TAU * p) * m;
    const idleSwing = Math.sin(t * 0.7 + s) * 1.5;
    b.rot(`upperarm_${side}`, -fwd + 3 * (1 - m) + idleSwing * (1 - m) - 10 * L.land, s * 4 * u * m - s * 6 * L.land, s * lerp(5, 9 * u + 5, m) + s * 0.8 * br);
    b.rot(`forearm_${side}`, -(lerp(12, lerp(15, 80, u), m) + lerp(10, 25, u) * Math.max(0, fwd) / aA), 0, 0);
    b.hand(side, { flex: lerp(6, 4, m), curl: lerp(22, lerp(18, 50, u), m) });
  }

  // ---------------- airborne
  if (L.air > 0.001) {
    const air = scratch.copy(b.p);
    const k = ss(2, -3, L.vy); // 0 rising .. 1 falling
    b.p.off.set(0, -0.02, 0);
    b.rot('hips', 4, 0, 0);
    b.rot('spine', lerp(6, 2, k), 0, 0);
    b.rot('chest', lerp(4, 0, k), 0, 0);
    for (const [side, s] of SIDES) {
      const lead = s > 0;
      b.rot(`thigh_${side}`, -(lead ? lerp(38, 22, k) : lerp(16, 8, k)), 0, -s * 3);
      b.rot(`shin_${side}`, lead ? lerp(60, 28, k) : lerp(32, 18, k), 0, 0);
      b.rot(`foot_${side}`, lerp(12, -8, k), 0, 0);
      b.rot(`upperarm_${side}`, -lerp(22, 10, k), 0, s * lerp(22, 48, k));
      b.rot(`forearm_${side}`, -lerp(40, 22, k), 0, 0);
      b.hand(side, { flex: 0, curl: 10 });
    }
    const airPose = b.tmp.copy(b.p);
    b.p.copy(air).blend(airPose, L.air);
  }
  return b.p;
}

// ------------------------------------------------------------------ activities
// Each pose: { kind: 'stand'|'seat'|'lie'|'auto', seat?: default surface height
// (metres above the floor) used when the anchor is given at floor level,
// props?: [...prop names], eval(b, c) }
// c: { t, floorRel, seated, steer, sk }
export const POSES = {
  stand: {
    kind: 'stand',
    eval(b, c) {
      plantFeet(b, c, 0.01);
      b.rot('hips', 1, 0, Math.sin(c.t * 0.4) * 1.2);
      b.rot('spine', 1, 0, 0);
      for (const [side, s] of SIDES) {
        b.rot(`upperarm_${side}`, 8, 0, s * 4);
        b.rot(`forearm_${side}`, -18, s * 10, 0);
        b.hand(side, { flex: 5, curl: 25 });
      }
      breathe(b, c);
    },
  },

  sit: {
    kind: 'seat', seat: 0.46,
    eval(b, c) {
      seatBase(b, c, { lean: 3 });
      const br = breathe(b, c);
      b.add('head', 2 + br, Math.sin(c.t * 0.21) * 6, 0);
      handsOnLap(b, c);
    },
  },

  sitLow: {
    kind: 'seat', seat: 0.42,
    eval(b, c) {
      seatBase(b, c, { lean: -14, back: 6, footZ: 0.62, sink: 0.09 });
      b.add('neck', 6, 0, 0);
      b.add('head', 4, Math.sin(c.t * 0.18) * 8, 0);
      breathe(b, c, 1.2);
      b.fk();
      // one arm along the sofa back, the other relaxed on the lap
      const ch = b.joint('chest', T[1]);
      b.arm('R', T[0].set(ch.x - 0.42, ch.y + 0.05, ch.z - 0.12), pole('armDown', -1), { pron: 90, curl: 20 });
      const knee = b.joint('shin_L', T[3]);
      b.arm('L', T[0].set(knee.x - 0.05, knee.y + 0.12, knee.z - 0.12), pole('armOut', 1), { pron: 70, curl: 25 });
    },
  },

  sleep: {
    kind: 'lie', seat: 0.55,
    eval(b, c) {
      lieBase(b, c, 90, 0.12);
      const br = Math.sin(c.t * 1.1);
      b.rot('spine', -2, 0, 0);
      b.rot('chest', -1.5 * br, 0, 0);
      b.rot('neck', 14, 0, 0);
      b.rot('head', 6, 18, 0);
      b.rot('thigh_L', -18, 0, -3);
      b.rot('shin_L', 30, 0, 0);
      b.rot('foot_L', 20, 0, 0);
      b.rot('thigh_R', -4, 0, 2);
      b.rot('shin_R', 8, 0, 0);
      b.rot('foot_R', 25, 0, 0);
      b.rot('upperarm_L', -24, 0, 12);
      b.rot('forearm_L', -78, 0, 0);
      b.hand('L', { pron: 80, curl: 30 });
      b.rot('upperarm_R', -6, 0, -14 - br);
      b.rot('forearm_R', -10, 0, 0);
      b.hand('R', { pron: 60, curl: 30 });
    },
  },

  lieBath: {
    kind: 'lie', seat: 0.12,
    eval(b, c) {
      lieBase(b, c, 58, 0.1);
      b.rot('spine', -4, 0, 0);
      b.rot('neck', 16, 0, 0);
      b.rot('head', 8, Math.sin(c.t * 0.2) * 10, 0);
      for (const [side, s] of SIDES) {
        b.rot(`thigh_${side}`, -48, 0, -s * 6);
        b.rot(`shin_${side}`, 70 + Math.sin(c.t * 0.3 + s) * 4, 0, 0);
        b.rot(`foot_${side}`, 8, 0, 0);
        // arms resting on the tub rim
        b.rot(`upperarm_${side}`, 8, 0, s * 48);
        b.rot(`forearm_${side}`, -40, 0, 0);
        b.hand(side, { pron: 70, curl: 25 });
      }
      breathe(b, c, 1.3);
    },
  },

  cook: {
    kind: 'stand', props: ['spatula'],
    eval(b, c) {
      plantFeet(b, c, 0.04);
      b.rot('hips', 3, 0, 0);
      b.rot('spine', 7, 0, 0);
      b.rot('chest', 6, 0, 0);
      b.rot('neck', 8, 0, 0);
      b.rot('head', 16 + Math.sin(c.t * 0.5) * 3, Math.sin(c.t * 0.27) * 10, 0);
      breathe(b, c);
      const st = c.t * 2.6;
      const cy = c.floorRel + 0.97 * c.sk.height / 1.78;
      b.arm('R', T[0].set(-0.12 + Math.cos(st) * 0.07, cy + Math.sin(st * 2) * 0.012, 0.42 + Math.sin(st) * 0.05), pole('armOut', -1), { pron: 20, flex: 10, curl: 70 });
      b.arm('L', T[0].set(0.2 + Math.sin(c.t * 0.9) * 0.02, cy - 0.01, 0.38), pole('armOut', 1), { pron: 10, curl: 70 });
    },
  },

  type: {
    kind: 'seat', seat: 0.47,
    eval(b, c) {
      seatBase(b, c, { lean: 9 });
      b.add('head', 12, Math.sin(c.t * 0.3) * 4, 0);
      breathe(b, c);
      for (const [side, s] of SIDES) {
        const tap = Math.max(0, Math.sin(c.t * (s > 0 ? 17 : 15.3) + s)) * 0.012 + Math.max(0, Math.sin(c.t * 7.1 + s * 2)) * 0.006;
        const drift = Math.sin(c.t * 0.8 + s) * 0.025;
        b.arm(side, T[0].set(s * 0.14 + drift, 0.31 + tap, 0.43), pole('armDown', s), { pron: 88, flex: -12, curl: 22 + 25 * tap / 0.018 });
      }
    },
  },

  read: {
    kind: 'auto', seat: 0.46, props: ['book'],
    eval(b, c) {
      if (c.seated) seatBase(b, c, { lean: -6, back: 4 });
      else plantFeet(b, c, 0.02);
      b.add('neck', 12, 0, 0);
      b.add('head', 14, Math.sin(c.t * 0.9) * 4, 0);
      breathe(b, c);
      b.fk();
      // book is attached to the chest; hands hold its lower corners
      const turn = Math.max(0, Math.sin((c.t % 7) / 7 * Math.PI * 2 - 1.2)) ** 6;
      b.arm('L', b.pointOn('chest', 0.11, -0.12, 0.3, T[0]), pole('armDown', 1), { pron: -30, flex: 5, curl: 35 });
      b.arm('R', b.pointOn('chest', -0.11 + turn * 0.12, -0.12 + turn * 0.08, 0.3, T[0]), pole('armDown', -1), { pron: -30, flex: 5, curl: 35 });
    },
  },

  drink: {
    kind: 'auto', seat: 0.46, props: ['cup'],
    eval(b, c) {
      if (c.seated) seatBase(b, c, { lean: 2 });
      else plantFeet(b, c, 0.02);
      const cyc = (c.t % 6) / 6;
      const sip = ss(0.15, 0.35, cyc) * (1 - ss(0.6, 0.8, cyc));
      b.add('head', -14 * sip, 0, 0);
      breathe(b, c);
      b.fk();
      const ch = b.joint('chest', T[1]);
      T[0].set(ch.x - lerp(0.16, 0.03, sip), ch.y + lerp(-0.16, 0.25, sip), ch.z + lerp(0.26, 0.14, sip));
      b.arm('R', T[0], pole('armDown', -1), { pron: 0, flex: lerp(0, -25, sip), dev: lerp(0, 25, sip), curl: 60 });
      if (c.seated) {
        b.fk();
        const knee = b.joint('shin_L', T[3]);
        b.arm('L', T[0].set(knee.x - 0.04, knee.y + 0.1, knee.z - 0.12), pole('armOut', 1), { pron: 80, curl: 25 });
      } else {
        b.rot('upperarm_L', 4, 0, 5);
        b.rot('forearm_L', -14, 0, 0);
        b.hand('L', { flex: 5, curl: 25 });
      }
    },
  },

  run: {
    kind: 'stand',
    eval(b, c) {
      locomotion(b, { t: c.t, phase: (c.t * 1.45) % 1, u: 0.85, m: 1, lean: 2, bank: 0, air: 0, vy: 0, land: 0, turnW: 0, turnPhase: 0, lookYaw: 0, lookPitch: 0 }, c.scratch);
    },
  },

  cycle: {
    kind: 'seat', seat: 0.95,
    eval(b, c) {
      const sk = b.sk;
      b.off(0, 0.1 - sk.hipH, -0.02);
      b.rot('hips', 12, 0, 0);
      b.rot('spine', 12, 0, Math.sin(c.t * 5.2) * 1.5);
      b.rot('chest', 8, 0, 0);
      b.rot('neck', -14, 0, 0);
      b.rot('head', -6, 0, 0);
      const a = c.t * 5.2; // ~50 rpm
      for (const [side, s] of SIDES) {
        const ang = a + (s > 0 ? 0 : Math.PI);
        const t = T[2].set(s * (sk.legX + 0.02), -0.62 * sk.height / 1.78 + Math.sin(ang) * 0.16, 0.2 + Math.cos(ang) * 0.16);
        b.leg(side, t, pole('knee', s), 10 + Math.sin(ang) * 15, 0);
      }
      b.fk();
      const ch = b.joint('chest', T[1]);
      for (const [side, s] of SIDES) {
        b.arm(side, T[0].set(s * 0.22, ch.y - 0.12, ch.z + 0.42), pole('armOut', s), { pron: 80, curl: 70 });
      }
      breathe(b, c, 1.6);
    },
  },

  lift: {
    kind: 'stand', props: ['dumbbellL', 'dumbbellR'],
    eval(b, c) {
      plantFeet(b, c, 0.06);
      b.rot('spine', 2, 0, 0);
      b.rot('head', -2, 0, 0);
      for (const [side, s] of SIDES) {
        const rep = 0.5 - 0.5 * Math.cos(TAU * ((c.t / 2.4) + (s > 0 ? 0 : 0.5)));
        b.rot(`upperarm_${side}`, -4 - rep * 8, 0, s * 6);
        b.rot(`forearm_${side}`, -(18 + rep * 115), 0, 0);
        b.hand(side, { pron: -lerp(10, 80, rep), flex: rep * 15, curl: 80 });
      }
      breathe(b, c, 1.5);
    },
  },

  bench: {
    kind: 'lie', seat: 0.45, props: ['barbell'],
    eval(b, c) {
      lieBase(b, c, 90, 0.1);
      b.rot('neck', 6, 0, 0);
      b.fk();
      for (const [side, s] of SIDES) {
        const hip = b.joint(`thigh_${side}`, T[3]);
        const t = T[2].set(s * (b.sk.legX + 0.16), c.floorRel + b.sk.ankleH, hip.z + 0.42);
        b.leg(side, t, pole('kneeUp', s), 0, 0);
      }
      const rep = 0.5 - 0.5 * Math.cos(TAU * c.t / 2.8);
      b.fk();
      const ch = b.joint('chest', T[1]);
      for (const [side, s] of SIDES) {
        b.arm(side, T[0].set(s * 0.3, ch.y + 0.12 + rep * 0.34, ch.z + 0.04), pole('armWide', s), { pron: 90, flex: -15, curl: 80 });
      }
    },
  },

  yoga: {
    kind: 'stand',
    eval(b, c) {
      // tree pose with arms overhead, gentle balance sway
      const sk = b.sk;
      const sw = Math.sin(c.t * 0.9) * 0.012;
      b.off(0.03 + sw, -0.01, 0);
      b.rot('hips', 0, 0, -2);
      b.rot('spine', 0, 0, 1 + sw * 40);
      b.leg('L', T[2].set(sk.legX - 0.01, sk.ankleH + c.floorRel, 0), pole('knee', 1), 0, 0);
      b.fk();
      const knee = b.joint('shin_L', T[3]);
      b.leg('R', T[2].set(knee.x - 0.02, knee.y + 0.05, knee.z + 0.04), V(-1, 0.1, 0.25), 45, -40);
      b.fk();
      const hd = b.joint('head', T[1]);
      const inhale = 0.5 + 0.5 * Math.sin(c.t * 0.8);
      for (const [side, s] of SIDES) {
        b.arm(side, T[0].set(s * 0.03, hd.y + 0.28 + inhale * 0.04, hd.z + 0.02), pole('armWide', s), { pron: 0, flex: -10, curl: 0 });
      }
      breathe(b, c, 1.5);
    },
  },

  stretch: {
    kind: 'stand',
    eval(b, c) {
      plantFeet(b, c, 0.1);
      const side = Math.sin(c.t * TAU / 6);
      b.rot('spine', 0, 0, side * 12);
      b.rot('chest', 0, 0, side * 10);
      b.rot('head', 0, 0, side * 6);
      b.fk();
      const hd = b.joint('head', T[1]);
      // the arm on the outside of the bend reaches over the head
      for (const [sd, s] of SIDES) {
        const up = ss(0, 0.8, side * -s);
        if (up > 0.01) {
          b.arm(sd, T[0].set(hd.x - s * 0.25 * up, hd.y + 0.35, hd.z), pole('armWide', s), { pron: 60, curl: 10 });
        } else {
          b.rot(`upperarm_${sd}`, 0, 0, s * 8);
          b.rot(`forearm_${sd}`, -15, 0, 0);
          b.hand(sd, { curl: 10 });
        }
      }
      breathe(b, c, 1.6);
    },
  },

  piano: {
    kind: 'seat', seat: 0.5,
    eval(b, c) {
      seatBase(b, c, { lean: 8, footZ: 0.48 });
      b.add('spine', 0, 0, Math.sin(c.t * 0.9) * 2.5);
      b.add('head', 10 + Math.sin(c.t * 2.2) * 2, Math.sin(c.t * 0.6) * 6, 0);
      breathe(b, c);
      for (const [side, s] of SIDES) {
        const along = Math.sin(c.t * 0.55 + s * 1.3) * 0.1;
        const press = Math.max(0, Math.sin(c.t * (s > 0 ? 9 : 11) + s)) * 0.018;
        b.arm(side, T[0].set(s * 0.19 + along, 0.25 - press, 0.42), pole('armOut', s), { pron: 85, flex: -10, curl: 30 + press * 1500 });
      }
    },
  },

  guitar: {
    kind: 'auto', seat: 0.48, props: ['guitar'],
    eval(b, c) {
      if (c.seated) seatBase(b, c, { lean: 6 });
      else plantFeet(b, c, 0.06);
      b.add('head', 14 + Math.sin(c.t * 3.6) * 3, 12, 0);
      breathe(b, c);
      b.fk();
      const slide = Math.sin(c.t * 0.7) * 0.03;
      b.arm('L', b.pointOn('chest', 0.42 + slide, -0.02, 0.2, T[0]), pole('armDown', 1), { pron: -40, flex: 25, curl: 60 + Math.sin(c.t * 4) * 15 });
      const strum = Math.sin(c.t * 7.2) * 0.06;
      b.arm('R', b.pointOn('chest', -0.02, -0.24 + strum, 0.2, T[0]), pole('armOut', -1), { pron: 70, flex: 10 - strum * 120, curl: 50 });
    },
  },

  drums: {
    kind: 'seat', seat: 0.55, props: ['stickL', 'stickR'],
    eval(b, c) {
      seatBase(b, c, { lean: 8, footZ: 0.5, spread: 0.12 });
      const beat = c.t * 4.4;
      b.add('head', 8 + Math.max(0, Math.sin(beat * Math.PI)) * 6, 0, 0);
      b.add('spine', 0, Math.sin(beat * Math.PI * 0.25) * 6, 0);
      breathe(b, c);
      b.fk();
      const ch = b.joint('chest', T[1]);
      // right: hi-hat eighths, left: snare backbeat
      const hr = Math.pow(Math.abs(Math.sin(beat * Math.PI)), 3);
      const hl = Math.pow(Math.max(0, Math.sin(beat * Math.PI * 0.5 - 1)), 4);
      b.arm('R', T[0].set(ch.x + 0.06, ch.y - 0.28 + 0.1 * (1 - hr), ch.z + 0.36), pole('armOut', -1), { pron: 70, flex: -20 + 30 * hr, curl: 75 });
      b.arm('L', T[0].set(ch.x + 0.2, ch.y - 0.33 + 0.12 * (1 - hl), ch.z + 0.32), pole('armOut', 1), { pron: 70, flex: -20 + 30 * hl, curl: 75 });
      // kick drum
      const kick = Math.pow(Math.max(0, Math.sin(beat * Math.PI * 0.5)), 6);
      const sk = b.sk;
      b.leg('R', T[2].set(-(sk.legX + 0.12), c.floorRel + sk.ankleH + 0.05 * (1 - kick), 0.52), pole('knee', -1), 20 * kick - 10, 0);
    },
  },

  mic: {
    kind: 'stand', props: ['mic'],
    eval(b, c) {
      const beat = c.t * 2.1;
      b.off(Math.sin(beat * Math.PI * 0.5) * 0.02, -0.015 - Math.abs(Math.sin(beat * Math.PI)) * 0.012, 0);
      plantFeet(b, c, 0.08);
      b.rot('hips', 0, Math.sin(beat * Math.PI * 0.5) * 6, 0);
      b.rot('spine', 2, 0, 0);
      b.rot('head', -6 + Math.sin(beat * Math.PI) * 3, Math.sin(c.t * 0.5) * 10, 0);
      b.fk();
      b.arm('R', b.pointOn('head', -0.03, -0.11, 0.13, T[0]), pole('armDown', -1), { pron: 0, flex: -10, curl: 70 });
      const g = Math.sin(c.t * 1.3);
      b.arm('L', b.pointOn('chest', 0.32 + g * 0.05, 0.02 + Math.max(0, g) * 0.15, 0.25, T[0]), pole('armDown', 1), { pron: -50, flex: -20, curl: 10 });
    },
  },

  drive: {
    kind: 'seat', seat: 0.45,
    eval(b, c) {
      const sk = b.sk;
      seatBase(b, c, { lean: -12, back: 4, footZ: 0.75 });
      for (const [side, s] of SIDES) {
        b.leg(side, T[2].set(s * (sk.legX + 0.02), -0.28, 0.78), pole('knee', s), 25, 0);
      }
      b.add('neck', 10, 0, 0);
      b.add('head', 0, -c.steer * 8, 0);
      b.fk();
      const ch = b.joint('chest', T[1]);
      const wheel = T[3].set(ch.x, ch.y - 0.14, ch.z + 0.44);
      const ang = -c.steer * 0.9;
      for (const [side, s] of SIDES) {
        const a = (s > 0 ? Math.PI * 0.08 : Math.PI * 0.92) + ang;
        b.arm(side, T[0].set(wheel.x + Math.cos(a) * 0.19, wheel.y + Math.sin(a) * 0.19, wheel.z), pole('armDown', s), { pron: 30, curl: 75 });
      }
      breathe(b, c);
    },
  },

  fish: {
    kind: 'auto', seat: 0.45, props: ['rod'],
    eval(b, c) {
      if (c.seated) seatBase(b, c, { lean: 4 });
      else plantFeet(b, c, 0.08);
      b.add('head', 6, Math.sin(c.t * 0.25) * 8, 0);
      breathe(b, c);
      const twitch = Math.pow(Math.max(0, Math.sin(c.t * 0.9)), 30);
      b.fk();
      const ch = b.joint('chest', T[1]);
      b.arm('R', T[0].set(ch.x - 0.06, ch.y - 0.3 + twitch * 0.06, ch.z + 0.32), pole('armDown', -1), { pron: 0, flex: -twitch * 10, curl: 75 });
      const reel = c.t * 3;
      b.arm('L', T[0].set(ch.x + 0.1 + Math.cos(reel) * 0.035, ch.y - 0.34 + Math.sin(reel) * 0.035, ch.z + 0.24), pole('armDown', 1), { pron: 40, curl: 70 });
    },
  },

  swing: {
    kind: 'seat', seat: 0.5,
    eval(b, c) {
      const sk = b.sk;
      const ph = Math.sin(c.t * TAU / 3.2); // matches a ~3.2 s swing period
      b.off(0, 0.1 - sk.hipH, -0.03);
      b.rot('hips', -6 - ph * 10, 0, 0);
      b.rot('spine', ph * 6, 0, 0);
      b.rot('chest', 2, 0, 0);
      b.rot('head', -ph * 6, 0, 0);
      for (const [side, s] of SIDES) {
        b.leg(side, T[2].set(s * (sk.legX + 0.02), -0.34 + ph * 0.18, 0.32 + ph * 0.22), pole('knee', s), 15 + ph * 15, 0);
      }
      b.fk();
      for (const [side, s] of SIDES) {
        b.arm(side, b.pointOn('hips', s * 0.24, 0.55, -0.02, T[0]), pole('armOut', s), { pron: 0, curl: 80 });
      }
    },
  },

  water: {
    kind: 'stand', props: ['can'],
    eval(b, c) {
      plantFeet(b, c, 0.05);
      const sweep = Math.sin(c.t * 0.7);
      b.rot('spine', 8, sweep * 10, 0);
      b.rot('head', 18, sweep * 8, 0);
      b.fk();
      const ch = b.joint('chest', T[1]);
      b.arm('R', T[0].set(ch.x - 0.18 + sweep * 0.15, ch.y - 0.34, ch.z + 0.42), pole('armDown', -1), { pron: 0, flex: 0, dev: -35, curl: 75 });
      b.rot('upperarm_L', 3, 0, 6);
      b.rot('forearm_L', -16, 0, 0);
      b.hand('L', { flex: 5, curl: 25 });
      breathe(b, c);
    },
  },

  shower: {
    kind: 'stand',
    eval(b, c) {
      plantFeet(b, c, 0.04);
      const phase = (c.t % 10) / 10;
      const hair = 1 - ss(0.45, 0.55, phase) + ss(0.92, 1, phase);
      b.rot('spine', -2 * hair, Math.sin(c.t * 0.4) * 10, 0);
      b.rot('head', -18 * hair + 12 * (1 - hair), 0, 0);
      breathe(b, c);
      b.fk();
      const hd = b.joint('head', T[1]);
      const ch = b.joint('chest', T[3]);
      for (const [side, s] of SIDES) {
        const rub = c.t * 6 + s;
        const top = T[0].set(hd.x + s * 0.08 + Math.cos(rub) * 0.025, hd.y + 0.16 + Math.sin(rub) * 0.02, hd.z - 0.02);
        const arms = T[2].set(ch.x - s * 0.12 + Math.cos(rub) * 0.05, ch.y - 0.05 + Math.sin(rub * 0.5) * 0.08, ch.z + 0.17);
        top.lerp(arms, 1 - hair);
        b.arm(side, top, pole(hair > 0.5 ? 'armWide' : 'armDown', s), { pron: 60, curl: 20 });
      }
    },
  },

  photo: {
    kind: 'stand', props: ['camera'],
    eval(b, c) {
      plantFeet(b, c, 0.07);
      b.rot('spine', 3, Math.sin(c.t * 0.3) * 8, 0);
      b.rot('head', 6, 0, 0);
      b.fk();
      for (const [side, s] of SIDES) {
        b.arm(side, b.pointOn('head', s * 0.075, -0.02, 0.17, T[0]), pole('armDown', s), { pron: 70, flex: -5, curl: 40 });
      }
      breathe(b, c, 0.6);
    },
  },

  wave: {
    kind: 'stand',
    eval(b, c) {
      plantFeet(b, c, 0.03);
      b.rot('hips', 0, 0, 2);
      b.rot('spine', 0, 0, 3);
      b.rot('head', -3, 0, 4);
      b.fk();
      const sh = b.joint('upperarm_R', T[1]);
      const w = Math.sin(c.t * 9);
      b.arm('R', T[0].set(sh.x - 0.2 + w * 0.05, sh.y + 0.36, sh.z + 0.12), pole('armDown', -1), { pron: -90, flex: w * 22, curl: 0 });
      b.rot('upperarm_L', 3, 0, 5);
      b.rot('forearm_L', -14, 0, 0);
      b.hand('L', { flex: 5, curl: 25 });
      breathe(b, c);
    },
  },

  dance: {
    kind: 'stand',
    eval(b, c) {
      const sk = b.sk;
      const beat = c.t * 2.05; // ~123 bpm
      const bp = beat * Math.PI;
      const sway = Math.sin(bp * 0.5);
      const bounce = Math.abs(Math.sin(bp));
      b.off(sway * 0.06, -0.05 - bounce * 0.05, 0);
      b.rot('hips', 4, sway * 12, -sway * 6);
      b.rot('spine', 2, -sway * 8, sway * 5);
      b.rot('chest', 2 + bounce * 3, -sway * 6, 0);
      b.rot('head', 4 - bounce * 6, sway * 10, sway * 6);
      for (const [side, s] of SIDES) {
        const tap = Math.max(0, Math.sin(bp * 0.5 + (s > 0 ? 0 : Math.PI))) * 0.06;
        b.leg(side, T[2].set(s * (sk.legX + 0.07), sk.ankleH + c.floorRel + tap, tap * 0.8), pole('knee', s), -tap * 200, s * 8);
      }
      b.fk();
      const ch = b.joint('chest', T[1]);
      for (const [side, s] of SIDES) {
        const ph = bp * 0.5 + (s > 0 ? 0 : Math.PI);
        b.arm(side, T[0].set(ch.x + s * (0.24 + Math.cos(ph) * 0.06), ch.y - 0.18 + Math.max(0, Math.sin(ph)) * 0.22, ch.z + 0.26 + Math.sin(ph) * 0.06), pole('armDown', s), { pron: 30, flex: -10, curl: 55 });
      }
    },
  },
};

export const POSE_NAMES = ['idle', ...Object.keys(POSES)];
