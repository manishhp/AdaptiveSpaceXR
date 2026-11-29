// Activities manager (docs/ARCHITECTURE.md §9). ctx.activities.start(id, { slot,
// object, spec, interactable }) runs one activity "session" at a time: the
// character is locked to the slot anchor, the camera is framed, a hint line is
// shown, sounds / tweens / props are tracked and torn down on stop().
// Exit: E again (when no panel owns the keyboard) or Esc (main calls stop()).
import * as THREE from 'three';
import { initPanels, createPanel } from '../../ui/activity/base.js';
import { anchorWorld, forwardOf, disposeTree, store } from './helpers.js';
import media from './media.js';
import kitchen from './kitchen.js';
import home from './home.js';
import instruments from './instruments.js';
import gym from './gym.js';
import outdoor from './outdoor.js';

const MODULES = [media, kitchen, home, instruments, gym, outdoor];
const DEFS = Object.assign({}, ...MODULES.map((m) => m.defs));

export const ACTIVITY_IDS = Object.keys(DEFS);

export function installActivities(ctx) {
  initPanels(ctx);
  const { bus } = ctx;
  const globalTweens = [];
  const ambient = new Set(); // fn(dt, time) running regardless of the session
  let time = 0;
  let current = null;

  function tweenInto(list, dur, fn, done, delay = 0) {
    const t = { dur: Math.max(0.001, dur), fn, done, t: -delay };
    list.push(t);
    return t;
  }
  function runTweens(list, dt) {
    for (let i = list.length - 1; i >= 0; i--) {
      const tw = list[i];
      tw.t += dt;
      if (tw.t < 0) continue;
      const k = Math.min(1, tw.t / tw.dur);
      tw.fn(k);
      if (k >= 1) { list.splice(i, 1); tw.done?.(); }
    }
  }

  function makeSession(id, def, opts) {
    const { slot = null, object = null, spec = {}, interactable = null } = opts || {};
    const A = {
      id, def, ctx, THREE, slot, object, spec, interactable,
      room: slot?.room || ctx.player?.room?.id || null,
      data: {},
      time: 0,
      ending: false,
      allowE: true,
      completed: false,
      _tweens: [], _timers: [], _loops: [], _objs: [], _updates: [], _keys: [], _keyups: [], _stops: [], _panels: [],

      anchor(name = spec.anchor) {
        if (!object) {
          const p = ctx.player?.position?.clone?.() || new THREE.Vector3();
          return { position: p, yaw: ctx.player?.heading || 0, found: false };
        }
        return anchorWorld(object, name);
      },
      lock(name = spec.anchor, pose = spec.pose) {
        const a = A.anchor(name);
        A.anchorPos = a.position;
        A.anchorYaw = a.yaw;
        ctx.player?.lockTo?.({ position: a.position.clone(), yaw: a.yaw, pose: pose || 'idle' });
        A.locked = true;
        return a;
      },
      pose(name) { ctx.character?.setPose?.(name); },
      // Camera framing around the character. view: 'face' looks at the character,
      // 'over' looks past the shoulder in the facing direction, 'side' from the right.
      focusChar({ view = 'face', distance = 2.6, height = 1.2, pitch = -0.12, duration = 1.1, ahead = 0, yawOffset = 0 } = {}) {
        if (!ctx.rig?.focusOn) return;
        const base = A.anchorPos || ctx.player?.position || new THREE.Vector3();
        const yaw = A.anchorYaw ?? ctx.player?.heading ?? 0;
        const target = new THREE.Vector3(base.x, base.y + height, base.z).addScaledVector(forwardOf(yaw), ahead);
        let camYaw = yaw; // camera yaw: 0 looks towards -z; equal to character yaw → looks at its face
        if (view === 'over') camYaw = yaw + Math.PI;
        else if (view === 'side') camYaw = yaw - Math.PI / 2;
        ctx.rig.focusOn(target, { distance, yaw: camYaw + yawOffset, pitch, duration });
        A.focused = true;
      },
      focus(target, opts) { if (ctx.rig?.focusOn) { ctx.rig.focusOn(target, opts); A.focused = true; } },
      hint(text) { bus.emit('hud:hint', text); A._hint = text; },
      toast(text, ic) { bus.emit('toast', ic ? { text, icon: ic } : text); },
      sfx(name, o) { ctx.audio?.sfx?.(name, o); },
      loop(name, o) {
        const l = ctx.audio?.loop?.(name, o) || null;
        if (l) A._loops.push(l);
        return l || { stop() {}, setVolume() {}, setRate() {}, setPosition() {} };
      },
      stopLoop(l) { if (!l) return; l.stop?.(); const i = A._loops.indexOf(l); if (i >= 0) A._loops.splice(i, 1); },
      tween(dur, fn, done, delay) { return tweenInto(A._tweens, dur, fn, done, delay); },
      // survives stop(): use for closing doors / fading props after the session
      globalTween(dur, fn, done, delay) { return tweenInto(globalTweens, dur, fn, done, delay); },
      after(sec, fn) { const t = { at: A.time + sec, fn }; A._timers.push(t); return t; },
      cancel(t) { const i = A._timers.indexOf(t); if (i >= 0) A._timers.splice(i, 1); },
      add(obj, parent = ctx.scene) { parent.add(obj); A._objs.push(obj); return obj; },
      keep(obj) { const i = A._objs.indexOf(obj); if (i >= 0) A._objs.splice(i, 1); return obj; },
      onUpdate(fn) { A._updates.push(fn); },
      onKey(fn) { A._keys.push(fn); },
      onKeyUp(fn) { A._keyups.push(fn); },
      onStop(fn) { A._stops.push(fn); },
      panel(opts) {
        const p = createPanel({ ...opts, onClose: (reason) => { opts?.onClose?.(reason); if (!A.ending && opts?.endOnClose !== false) api.stop(); } });
        A._panels.push(p);
        return p;
      },
      complete(times = 1) {
        if (A.completed) return;
        A.completed = true;
        const acts = (ctx.state.progress.activities ||= {});
        acts[id] = (acts[id] || 0) + times;
        ctx.requestSave?.();
        bus.emit('activity:complete', { id, count: acts[id] });
      },
      end() { if (current === A) api.stop(); },
    };
    return A;
  }

  function teardown(A) {
    A.ending = true;
    for (let i = A._stops.length - 1; i >= 0; i--) {
      try { A._stops[i](); } catch (err) { console.error(`[activities] ${A.id} stop`, err); }
    }
    for (const p of A._panels) if (p.isOpen) p.close('stop');
    for (const l of A._loops) { try { l.stop?.(); } catch { /* ignore */ } }
    for (const o of A._objs) { o.removeFromParent(); disposeTree(o); }
    A._loops.length = 0; A._objs.length = 0; A._tweens.length = 0; A._timers.length = 0;
    if (A.locked) ctx.player?.release?.();
    if (A.focused) ctx.rig?.release?.();
    if (A.locked) ctx.character?.setPose?.(null);
    bus.emit('hud:hint', null);
  }

  const api = {
    defs: DEFS,
    ids: ACTIVITY_IDS,
    store,
    get current() { return current; },
    has(id) { return !!DEFS[id]; },

    start(id, opts = {}) {
      const def = DEFS[id];
      if (!def) { console.warn(`[activities] unknown activity "${id}"`); bus.emit('toast', 'That isn\'t available yet'); return false; }
      if (current) api.stop();
      const A = makeSession(id, def, opts);
      let keep;
      try {
        keep = def.start(A);
      } catch (err) {
        console.error(`[activities] ${id} failed to start`, err);
        teardown(A);
        return false;
      }
      bus.emit('activity:start', { id, interactable: opts.interactable || null, slot: opts.slot || null });
      if (keep === false) {
        // instant activity: everything already happened
        if (!A.completed) A.complete();
        A.ending = true;
        bus.emit('activity:end', { id, interactable: opts.interactable || null, slot: opts.slot || null });
        return true;
      }
      current = A;
      if (A._hint === undefined) {
        const verb = A.locked ? (/sit|sleep|lie|bath|seat/i.test(opts.spec?.pose || '') ? 'stand up' : 'stop') : 'stop';
        A.hint(`E / Esc — ${verb}`);
      }
      return true;
    },

    stop() {
      const A = current;
      if (!A) return;
      current = null;
      try { A.def.stop?.(A); } catch (err) { console.error(`[activities] ${A.id} stop`, err); }
      teardown(A);
      bus.emit('activity:end', { id: A.id, interactable: A.interactable, slot: A.slot });
    },

    // Ambient updaters that outlive sessions (guests, served dish, tap water...).
    addAmbient(fn) { ambient.add(fn); return () => ambient.delete(fn); },
    globalTween(dur, fn, done, delay) { return tweenInto(globalTweens, dur, fn, done, delay); },

    update(dt) {
      if (!ctx.input.playing) return;
      time += dt;
      runTweens(globalTweens, dt);
      for (const fn of ambient) {
        try { fn(dt, time); } catch (err) { console.error('[activities] ambient', err); ambient.delete(fn); }
      }
      const A = current;
      if (!A) return;
      A.time += dt;
      runTweens(A._tweens, dt);
      for (let i = A._timers.length - 1; i >= 0; i--) {
        const t = A._timers[i];
        if (A.time >= t.at) { A._timers.splice(i, 1); t.fn(); if (current !== A) return; }
      }
      for (const fn of A._updates) { fn(dt, A.time); if (current !== A) return; }
    },
  };

  bus.on('input:key', (ev) => {
    const { code, repeat, event } = ev;
    const A = current;
    if (A && ctx.input.playing) {
      for (const fn of A._keys) if (fn(code, ev) === true) { if (event) event.__consumed = true; return; }
      if (code === 'KeyE' && !repeat && ctx.input.active && A.allowE && !event?.__consumed) {
        if (event) event.__consumed = true;
        api.stop();
        return;
      }
    }
    // Global photo mode toggle.
    if (code === 'KeyP' && !repeat && ctx.input.active && !ctx.player?.inVehicle && !event?.__consumed) {
      if (current?.id === 'photo') api.stop();
      else api.start('photo', {});
      if (event) event.__consumed = true;
    }
  });
  bus.on('input:keyup', (ev) => {
    const A = current;
    if (!A) return;
    for (const fn of A._keyups) fn(ev.code, ev);
  });
  const reset = () => {
    api.stop();
    for (const fn of [...resetHooks]) fn();
  };
  const resetHooks = new Set();
  api.onReset = (fn) => resetHooks.add(fn);
  bus.on('game:reset', reset);
  bus.on('game:loaded', reset);
  bus.on('vehicle:enter', () => api.stop());

  ctx.activities = api;
  for (const m of MODULES) m.install?.(ctx, api);
  return api;
}
