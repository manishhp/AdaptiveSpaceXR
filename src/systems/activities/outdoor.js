// Outdoor activities: garden (watering / weeding / harvest), swing, fountain
// (toggle), fish (cast / bite / reel mini-game), watchView (scenic view and
// telescope), enterCar / enterBoat (hand over to ctx.vehicles).
import * as THREE from 'three';
import { overlay } from '../../ui/activity/base.js';
import { outdoor as ZONES_OUTDOOR } from '../../world/zones.js';
import { handFollower, partsList, forwardOf, ownMat, clamp, store } from './helpers.js';

const waterY = (ctx) => ctx.outdoor?.water?.y ?? ZONES_OUTDOOR.river.waterY;

function barHud(title) {
  const ov = overlay('act-meter');
  ov.root.style.cssText = 'position:fixed;bottom:110px;left:50%;transform:translateX(-50%);width:min(420px,80vw);padding:12px 16px;border-radius:var(--ui-radius,18px);background:var(--ui-bg,rgba(14,16,18,.72));backdrop-filter:blur(var(--ui-blur,18px));border:1px solid var(--ui-border,rgba(255,255,255,.09));color:var(--ui-text,#f3efe8);font:500 13px var(--font-ui,system-ui);pointer-events:none;z-index:30';
  ov.root.innerHTML = `<div class="t" style="display:flex;justify-content:space-between;margin-bottom:8px"><span class="a">${title}</span><span class="b" style="color:var(--ui-muted,#a59f95)"></span></div>
    <div style="position:relative;height:10px;border-radius:6px;background:rgba(255,255,255,.1);overflow:hidden"><div class="zone" style="position:absolute;top:0;bottom:0;background:rgba(143,179,166,.35)"></div><div class="fill" style="position:absolute;left:0;top:0;bottom:0;width:0;border-radius:6px;background:var(--ui-accent,#d6b27c)"></div></div>
    <div class="row2" style="position:relative;height:6px;margin-top:6px;border-radius:4px;background:rgba(255,255,255,.08);overflow:hidden;display:none"><div class="fill2" style="position:absolute;left:0;top:0;bottom:0;width:0;background:var(--ui-accent-2,#8fb3a6)"></div></div>`;
  ov.show();
  const q = (s) => ov.root.querySelector(s);
  return {
    title(t) { q('.a').textContent = t; },
    note(t) { q('.b').textContent = t; },
    set(v, color) { const f = q('.fill'); f.style.width = `${clamp(v, 0, 1) * 100}%`; if (color) f.style.background = color; },
    zone(a, b) { const z = q('.zone'); if (a == null) { z.style.display = 'none'; return; } z.style.display = ''; z.style.left = `${a * 100}%`; z.style.width = `${(b - a) * 100}%`; },
    set2(v) { q('.row2').style.display = v == null ? 'none' : ''; if (v != null) q('.fill2').style.width = `${clamp(v, 0, 1) * 100}%`; },
    hide() { ov.hide(); },
  };
}

// Simple pooled droplet stream (no per-frame allocation).
function dropletStream(count = 60) {
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const life = new Float32Array(count);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = ownMat(new THREE.PointsMaterial({ color: 0xcfe8f5, size: 0.025, transparent: true, opacity: 0.75, depthWrite: false }));
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  let on = false, k = 0;
  return {
    object: pts,
    set(v) { on = v; },
    update(dt, origin, dir) {
      for (let i = 0; i < count; i++) {
        life[i] -= dt;
        if (life[i] <= 0) {
          if (!on) { pos[i * 3 + 1] = -999; continue; }
          life[i] = 0.5 + Math.random() * 0.3;
          k = i * 3;
          pos[k] = origin.x; pos[k + 1] = origin.y; pos[k + 2] = origin.z;
          vel[k] = dir.x * 1.6 + (Math.random() - 0.5) * 0.35;
          vel[k + 1] = 0.2 + Math.random() * 0.3;
          vel[k + 2] = dir.z * 1.6 + (Math.random() - 0.5) * 0.35;
        }
        k = i * 3;
        vel[k + 1] -= 9.8 * dt;
        pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
    },
  };
}

// ------------------------------------------------------------------ garden
function wateringCan() {
  const g = new THREE.Group();
  const m = ownMat(new THREE.MeshStandardMaterial({ color: 0x55706a, roughness: 0.45, metalness: 0.6 }));
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.2, 20), m);
  body.position.y = -0.12;
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.32, 10), m);
  spout.position.set(0, -0.06, 0.18);
  spout.rotation.x = 1.0;
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.015, 0.03, 12), m);
  rose.position.set(0, 0.06, 0.31);
  rose.rotation.x = 1.0;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.012, 8, 20, Math.PI), m);
  handle.position.y = -0.02;
  handle.rotation.y = Math.PI / 2;
  g.add(body, spout, rose, handle);
  g.userData.rose = rose;
  return g;
}

const HARVEST = ['basil', 'thyme', 'rosemary', 'cherry tomatoes', 'courgettes', 'mint', 'strawberries', 'lettuce'];

function garden(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'use', 'water');
  A.focusChar({ view: 'side', distance: 3.2, height: 1.1, pitch: -0.35, yawOffset: 0.4 });
  const can = wateringCan();
  A._objs.push(can);
  const follow = handFollower(ctx, can, { offset: new THREE.Vector3(0.28, 0.95, 0.3) });
  const drops = dropletStream(70);
  A.add(drops.object);
  const hud = barHud('Water the beds');
  const st = { step: 0, prog: 0, weeds: 0 };
  let loop = A.loop('water', { position: A.anchorPos, volume: 0.35 });
  drops.set(true);
  const roseW = new THREE.Vector3();
  const dir = new THREE.Vector3();
  A.hint('Watering… · E — stop');
  hud.note('Hold steady');
  A.onKey((code, ev) => {
    if (code !== 'Space') return false;
    if (st.step === 1 && !ev.repeat) {
      st.weeds++;
      A.sfx('chop', { volume: 0.35 });
      A.pose(st.weeds % 2 ? 'cook' : 'stand');
      hud.set(st.weeds / 6);
      hud.note(`${st.weeds} / 6 weeds`);
      if (st.weeds >= 6) next();
    }
    return true;
  });
  function next() {
    st.step++;
    if (st.step === 1) {
      drops.set(false);
      A.stopLoop(loop); loop = null;
      can.visible = false;
      A.pose('stand');
      hud.title('Pull the weeds');
      hud.set(0);
      hud.note('Press Space');
      A.hint('Space — pull a weed · E — stop');
    } else if (st.step === 2) {
      hud.title('Harvest');
      hud.set(0);
      hud.note('Picking…');
      A.pose('cook');
      A.hint('Harvesting… · E — stop');
    } else {
      const picks = [...HARVEST].sort(() => Math.random() - 0.5).slice(0, 3);
      store.harvest = picks;
      A.complete();
      A.sfx('sparkle');
      A.toast(`Harvested fresh ${picks[0]}, ${picks[1]} and ${picks[2]}`, 'leaf');
      A.after(1.2, () => A.end());
    }
  }
  A.onUpdate((dt) => {
    follow.update();
    if (can.visible) {
      can.userData.rose.getWorldPosition(roseW);
      forwardOf(ctx.player?.heading ?? A.anchorYaw ?? 0, dir);
    }
    drops.update(dt, roseW, dir);
    if (st.step === 0) {
      st.prog += dt / 5;
      hud.set(st.prog);
      if (st.prog >= 1) next();
    } else if (st.step === 2) {
      st.prog += dt / 3;
      hud.set(st.prog - 1);
      if (st.prog >= 2) { st.prog = 99; next(); }
    }
  });
  A.onStop(() => { hud.hide(); });
}

// ------------------------------------------------------------------ swing
function swing(A) {
  const { ctx, object } = A;
  A.lock(A.spec.anchor || 'seat', A.spec.pose || 'swing');
  A.focusChar({ view: 'side', distance: 4.2, height: 1.2, pitch: -0.1, duration: 1.4 });
  const pivot = object?.userData?.parts?.seat || null;
  const base = pivot ? pivot.rotation.x : 0;
  const local = object?.userData?.anchors?.seat;
  const carry = typeof ctx.player?.moveLock === 'function'; // optional: re-target the lock each frame
  const maxAmp = carry ? 0.5 : 0.16;
  const st = { amp: 0.06, t: 0, lastSign: 0 };
  const omega = 2.3;
  const wp = new THREE.Vector3();
  const pw = new THREE.Vector3();
  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();
  A.hint('Space — pump higher · E — stop');
  A.onKey((code, ev) => {
    if (code !== 'Space') return false;
    if (!ev.repeat) { st.amp = Math.min(maxAmp, st.amp + 0.05); }
    return true;
  });
  A.onUpdate((dt) => {
    st.t += dt;
    st.amp = Math.max(0.02, st.amp - dt * 0.012);
    const a = st.amp * Math.sin(st.t * omega);
    if (pivot) pivot.rotation.x = base + a;
    const v = Math.cos(st.t * omega);
    const sgn = Math.sign(v);
    if (sgn !== st.lastSign) { st.lastSign = sgn; if (st.amp > 0.08) A.sfx('swing', { volume: clamp(st.amp * 1.4, 0.15, 0.6) }); }
    if (carry && pivot && local) {
      wp.set(local.x || 0, local.y || 0, local.z || 0);
      object.localToWorld(wp);
      // rotate the anchor about the pivot in world space by the swing angle
      pivot.updateWorldMatrix(true, false);
      pivot.getWorldPosition(pw);
      axis.set(1, 0, 0).applyQuaternion(object.getWorldQuaternion(q));
      wp.sub(pw).applyAxisAngle(axis, a).add(pw);
      ctx.player.moveLock({ position: wp, yaw: A.anchorYaw });
    }
    if (st.t > 10 && !A.completed) A.complete();
  });
  A.onStop(() => {
    if (!pivot) return;
    const from = pivot.rotation.x;
    A.globalTween(1.2, (k) => { pivot.rotation.x = from + (base - from) * k; });
  });
}

// ------------------------------------------------------------------ fountain
const fountainOn = new WeakMap();
function fountain(A) {
  const { object } = A;
  if (!object) return false;
  const on = !(fountainOn.get(object) ?? true);
  fountainOn.set(object, on);
  if (typeof object.userData?.setOn === 'function') object.userData.setOn(on);
  else for (const p of partsList(object, 'water', 'jets', 'jet', 'spray')) p.visible = on;
  A.sfx(on ? 'splash' : 'click', { volume: 0.6 });
  A.toast(`Fountain ${on ? 'on' : 'off'}`, 'water');
  return false;
}

// ------------------------------------------------------------------ fishing
const FISH = [
  { name: 'Brown trout', min: 0.4, max: 2.2, color: 0x8a6a3a, night: false },
  { name: 'Perch', min: 0.2, max: 1.1, color: 0x7d8a3c, night: false },
  { name: 'Common carp', min: 1.5, max: 7.5, color: 0xa88a4a, night: false },
  { name: 'Rainbow trout', min: 0.5, max: 3.0, color: 0x9aa4a8, night: false },
  { name: 'Pike', min: 1.8, max: 9.0, color: 0x5a6a3a, night: false },
  { name: 'Catfish', min: 2.0, max: 12.0, color: 0x4a4038, night: true },
  { name: 'Eel', min: 0.3, max: 1.6, color: 0x3a3424, night: true },
];

function rodMesh() {
  const g = new THREE.Group();
  const cork = ownMat(new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 0.9 }));
  const blank = ownMat(new THREE.MeshStandardMaterial({ color: 0x1f2a30, roughness: 0.35, metalness: 0.3 }));
  const reelM = ownMat(new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.25, metalness: 0.9 }));
  const L = 2.3, tilt = 0.75;
  const pivot = new THREE.Group();
  pivot.rotation.x = -tilt; // tip up and forward (+z)
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.35, 10), cork);
  grip.rotation.x = Math.PI / 2; grip.position.z = 0.05;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.012, L, 8), blank);
  rod.rotation.x = Math.PI / 2; rod.position.z = 0.2 + L / 2;
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 16), reelM);
  reel.rotation.z = Math.PI / 2; reel.position.set(0, -0.045, 0.12);
  const tip = new THREE.Object3D(); tip.position.z = 0.2 + L;
  pivot.add(grip, rod, reel, tip);
  g.add(pivot);
  g.userData.tip = tip;
  g.userData.reel = reel;
  return g;
}

function fishMesh(color, size) {
  const g = new THREE.Group();
  const m = ownMat(new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.35 }));
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 12), m);
  body.scale.set(0.45, 0.7, 2.0);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 4), m);
  tail.rotation.x = -Math.PI / 2; tail.position.z = -0.24; tail.scale.x = 0.25;
  g.add(body, tail);
  g.scale.setScalar(clamp(0.6 + size * 0.12, 0.6, 2.2));
  return g;
}

function fish(A) {
  const { ctx } = A;
  A.lock(A.spec.anchor || 'fish', 'fish');
  A.focusChar({ view: 'over', distance: 3.4, height: 1.6, pitch: -0.18, duration: 1.4 });
  const rod = rodMesh();
  A._objs.push(rod);
  const follow = handFollower(ctx, rod, { offset: new THREE.Vector3(0.22, 1.05, 0.3) });
  const bobMat = ownMat(new THREE.MeshStandardMaterial({ color: 0xe0442e, roughness: 0.4 }));
  const bobber = A.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), bobMat));
  bobber.visible = false;
  const lineGeo = new THREE.BufferGeometry();
  const lp = new Float32Array(6);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  const line = A.add(new THREE.Line(lineGeo, ownMat(new THREE.LineBasicMaterial({ color: 0xe8e8e8, transparent: true, opacity: 0.6 }))));
  line.frustumCulled = false;
  const ripple = A.add(new THREE.Mesh(new THREE.RingGeometry(0.06, 0.08, 24), ownMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }))));
  ripple.rotation.x = -Math.PI / 2;
  const hud = barHud('Hold Space to cast');
  const wy = waterY(ctx);
  const tipW = new THREE.Vector3();
  const st = { mode: 'ready', power: 0, t: 0, wait: 0, tension: 0, prog: 0, pull: 0, caught: 0, fish: null, from: new THREE.Vector3(), to: new THREE.Vector3() };
  let reelLoop = null;
  let shown = null;
  hud.zone(null);
  hud.note('');
  A.hint('Space — cast / strike / reel · E — stop');

  function setMode(m) {
    st.mode = m; st.t = 0;
    if (m === 'ready') { hud.title('Hold Space to cast'); hud.set(0); hud.set2(null); hud.zone(null); hud.note(st.caught ? `${st.caught} caught` : ''); bobber.visible = false; A.pose('fish'); }
    if (m === 'waiting') { hud.title('Waiting for a bite…'); hud.set(0); hud.note('Patience'); st.wait = 2.5 + Math.random() * 5; }
    if (m === 'bite') { hud.title('Bite! Press Space'); hud.note(''); A.sfx('fishBite', { volume: 0.8 }); ctx.rig?.shake?.(0.15); }
    if (m === 'reel') {
      const night = ctx.env?.isNight;
      const pool = FISH.filter((f) => !f.night || night);
      const f = pool[Math.floor(Math.random() * pool.length)];
      st.fish = { ...f, kg: Math.round((f.min + Math.random() ** 2 * (f.max - f.min)) * 100) / 100 };
      st.tension = 0.3; st.prog = 0; st.pull = 0;
      hud.title('Reel it in — keep the tension in the green');
      hud.zone(0.25, 0.75);
      hud.set2(0);
      reelLoop = A.loop('reel', { position: A.anchorPos, volume: 0 });
    }
  }
  function endReel() { if (reelLoop) { A.stopLoop(reelLoop); reelLoop = null; } }
  setMode('ready');

  A.onKey((code, ev) => {
    if (code !== 'Space') return false;
    if (ev.repeat) return true;
    if (st.mode === 'bite') { setMode('reel'); A.sfx('reel', { volume: 0.5 }); }
    else if (st.mode === 'waiting') { hud.note('Too early — the fish swam off'); setMode('ready'); }
    st.hold = true;
    return true;
  });
  A.onKeyUp((code) => {
    if (code !== 'Space') return;
    st.hold = false;
    if (st.mode === 'ready' && st.power > 0.05) {
      // cast
      rod.userData.tip.getWorldPosition(tipW);
      const fwd = forwardOf(A.anchorYaw ?? ctx.player?.heading ?? 0);
      const dist = 4 + st.power * 12;
      st.from.copy(tipW);
      st.to.copy(A.anchorPos).addScaledVector(fwd, dist);
      st.to.y = wy;
      bobber.visible = true;
      A.sfx('whoosh', { volume: 0.5 });
      A.pose('fish');
      st.power = 0;
      setMode('flying');
    }
  });

  A.onUpdate((dt, time) => {
    follow.update();
    st.t += dt;
    rod.userData.tip.getWorldPosition(tipW);
    if (st.mode === 'ready') {
      if (st.hold) { st.power = Math.min(1, st.power + dt * 0.8); hud.set(st.power); hud.note(`${Math.round(st.power * 100)}%`); }
    } else if (st.mode === 'flying') {
      const k = Math.min(1, st.t / 0.9);
      bobber.position.lerpVectors(st.from, st.to, k);
      bobber.position.y += Math.sin(k * Math.PI) * 2.5;
      if (k >= 1) {
        A.sfx('splash', { volume: 0.4, position: st.to });
        ripple.position.set(st.to.x, wy + 0.01, st.to.z);
        ripple.material.opacity = 0.7; ripple.scale.setScalar(1);
        setMode('waiting');
      }
    } else if (st.mode === 'waiting') {
      bobber.position.set(st.to.x, wy + Math.sin(time * 2.2) * 0.012, st.to.z);
      if (Math.random() < dt * 0.6) bobber.position.y -= 0.02; // nibbles
      if (st.t > st.wait) setMode('bite');
    } else if (st.mode === 'bite') {
      bobber.position.set(st.to.x, wy - 0.05 - Math.abs(Math.sin(time * 18)) * 0.04, st.to.z);
      hud.set(1 - st.t / 1.4, '#e07a6a');
      if (st.t > 1.4) { hud.note('It got away'); A.toast('The fish got away — cast again', 'fish'); setMode('ready'); }
    } else if (st.mode === 'reel') {
      const f = st.fish;
      st.pull += (Math.sin(time * 1.7) * 0.5 + Math.sin(time * 4.3 + 1) * 0.3 + (Math.random() - 0.5) * 0.6) * dt * (0.6 + f.kg * 0.05);
      st.pull = clamp(st.pull, -0.4, 0.6);
      st.tension += ((st.hold ? 0.55 : -0.45) + st.pull) * dt;
      st.tension = clamp(st.tension, 0, 1.05);
      const good = st.tension > 0.25 && st.tension < 0.75;
      if (st.hold) st.prog += dt * (good ? 0.16 : 0.05) / (0.6 + f.kg * 0.05);
      else st.prog = Math.max(0, st.prog - dt * 0.03);
      hud.set(st.tension, good ? '#8fb3a6' : st.tension > 0.75 ? '#e07a6a' : '#d6b27c');
      hud.set2(st.prog);
      hud.note(`${Math.round(st.prog * 100)}%`);
      reelLoop?.setVolume(st.hold ? 0.45 : 0);
      rod.userData.reel.rotation.x += st.hold ? dt * 20 : 0;
      // bobber drawn towards the angler
      const toward = 1 - st.prog;
      bobber.position.set(
        A.anchorPos.x + (st.to.x - A.anchorPos.x) * (0.15 + 0.85 * toward) + Math.sin(time * 3) * 0.3 * toward,
        wy + Math.sin(time * 9) * 0.02,
        A.anchorPos.z + (st.to.z - A.anchorPos.z) * (0.15 + 0.85 * toward));
      if (st.tension >= 1.0) {
        endReel();
        A.sfx('click');
        A.toast(`Snap! The line broke — that ${f.name.toLowerCase()} was strong`, 'fish');
        setMode('ready');
      } else if (st.prog >= 1) {
        endReel();
        st.caught++;
        const list = (store.catches ||= []);
        list.unshift({ name: f.name, kg: f.kg, time: Date.now() });
        if (list.length > 20) list.length = 20;
        if (!A.completed) A.complete();
        else { const acts = ctx.state.progress.activities; acts.fish = (acts.fish || 0) + 1; ctx.requestSave?.(); }
        A.sfx('success');
        A.sfx('splash', { volume: 0.5, position: bobber.position });
        A.toast(`You caught a ${f.name} — ${f.kg} kg!`, 'fish');
        if (shown) { shown.removeFromParent(); }
        shown = A.add(fishMesh(f.color, f.kg));
        shown.position.copy(tipW).add(new THREE.Vector3(0, -0.6, 0));
        A.pose('wave');
        const keepShown = shown;
        A.after(2.5, () => { if (shown === keepShown) { shown.visible = false; } A.pose('fish'); });
        setMode('ready');
      }
    }
    if (ripple.material.opacity > 0) {
      ripple.material.opacity = Math.max(0, ripple.material.opacity - dt * 0.5);
      ripple.scale.multiplyScalar(1 + dt * 2.5);
    }
    if (shown?.visible) shown.rotation.z = Math.sin(time * 14) * 0.4;
    // fishing line from tip to bobber (or dangling)
    lp[0] = tipW.x; lp[1] = tipW.y; lp[2] = tipW.z;
    if (bobber.visible) { lp[3] = bobber.position.x; lp[4] = bobber.position.y; lp[5] = bobber.position.z; }
    else { lp[3] = tipW.x; lp[4] = tipW.y - 0.6; lp[5] = tipW.z; }
    lineGeo.attributes.position.needsUpdate = true;
  });
  A.onStop(() => { hud.hide(); endReel(); if (st.caught) A.toast(`Fishing trip: ${st.caught} catch${st.caught === 1 ? '' : 'es'}`, 'fish'); });
}

// ------------------------------------------------------------------ views
function watchView(A) {
  const { ctx } = A;
  const scope = /telescope/i.test(`${A.slot?.category || ''} ${A.slot?.id || ''}`);
  A.lock(A.spec.anchor || (scope ? 'use' : 'seat'), A.spec.pose || (scope ? 'stand' : 'sit'));
  const cam = ctx.camera;
  const fov0 = cam.fov;
  const base = A.anchorYaw ?? 0;
  const st = { yaw: 0, pitch: scope ? 0.06 : -0.04, dirty: true, cool: 0 };
  const eye = A.anchorPos.clone().add(new THREE.Vector3(0, scope ? 1.55 : 1.15, 0));
  function aim(duration) {
    const yaw = base + st.yaw;
    const f = forwardOf(yaw);
    const D = 40;
    const target = eye.clone().addScaledVector(f, D);
    target.y += Math.tan(st.pitch) * D;
    // camera sits just behind the eye, looking out the same way (yaw + PI convention)
    A.focus(target, { distance: D + (scope ? 0.2 : 1.6), yaw: yaw + Math.PI, pitch: -st.pitch - (scope ? 0 : 0.05), duration });
  }
  aim(1.6);
  if (scope) {
    A.tween(1.2, (k) => { cam.fov = fov0 + (16 - fov0) * k; cam.updateProjectionMatrix(); });
    const vig = overlay('act-scope');
    vig.root.style.cssText = 'position:fixed;inset:0;pointer-events:none;background:radial-gradient(circle at 50% 50%,rgba(0,0,0,0) 32%,rgba(0,0,0,.92) 40%);z-index:20';
    vig.show();
    A.onStop(() => vig.hide());
  }
  const phase = ctx.env?.phase || '';
  const line = phase === 'sunset' ? 'The sun is setting over the river' : phase === 'night' ? 'The stars are out over the estate' : phase === 'dawn' ? 'Dawn mist drifts over the water' : 'What a view';
  A.after(2.2, () => A.toast(line, scope ? 'sparkle' : 'sun'));
  A.after(6, () => A.complete());
  A.hint(`← → ↑ ↓ look around · E — ${scope ? 'step back' : 'get up'}`);
  const held = new Set();
  A.onKey((code) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS'].includes(code)) { held.add(code); return true; }
    return false;
  });
  A.onKeyUp((code) => held.delete(code));
  A.onUpdate((dt) => {
    const sp = scope ? 0.35 : 0.8;
    const lim = scope ? 1.2 : 1.0;
    if (held.has('ArrowLeft') || held.has('KeyA')) { st.yaw = clamp(st.yaw + sp * dt, -lim, lim); st.dirty = true; }
    if (held.has('ArrowRight') || held.has('KeyD')) { st.yaw = clamp(st.yaw - sp * dt, -lim, lim); st.dirty = true; }
    if (held.has('ArrowUp') || held.has('KeyW')) { st.pitch = clamp(st.pitch + sp * 0.6 * dt, -0.35, 0.5); st.dirty = true; }
    if (held.has('ArrowDown') || held.has('KeyS')) { st.pitch = clamp(st.pitch - sp * 0.6 * dt, -0.35, 0.5); st.dirty = true; }
    st.cool -= dt;
    if (st.dirty && st.cool <= 0 && A.time > 1.6) { st.dirty = false; st.cool = 0.08; aim(0.2); }
  });
  A.onStop(() => {
    if (!scope) return;
    const from = cam.fov;
    A.globalTween(0.6, (k) => { cam.fov = from + (fov0 - from) * k; cam.updateProjectionMatrix(); });
  });
}

// ------------------------------------------------------------------ vehicles
function enterVehicle(A, kind) {
  const { ctx } = A;
  const v = ctx.vehicles;
  if (!v?.enter) { A.toast(kind === 'boat' ? 'The boat isn\'t ready yet' : 'No car available yet', kind === 'boat' ? 'water' : 'steer'); return false; }
  const id = A.spec.vehicle || A.slot?.params?.vehicle || kind;
  v.enter(id);
  return false;
}

export default {
  defs: {
    garden: { start: garden },
    swing: { start: swing },
    fountain: { start: fountain },
    fish: { start: fish },
    watchView: { start: watchView },
    enterCar: { start: (A) => enterVehicle(A, 'car') },
    enterBoat: { start: (A) => enterVehicle(A, 'boat') },
  },
};
