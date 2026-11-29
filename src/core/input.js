// Keyboard / mouse front end. Tracks held keys for movement, manages pointer
// lock, and forwards everything else as bus events so systems never attach
// their own window listeners for gameplay keys. See docs/ARCHITECTURE.md ("Input").
import { bus } from './events.js';

export const input = {
  keys: new Set(), // currently held KeyboardEvent.code values (only while playing)
  playing: false, // false while the pause menu is up
  modal: 0, // >0 while a UI panel owns the mouse (renovation, cooking, map...)
  locked: false, // pointer lock active
  canvas: null,
  rawMouse: true,

  get active() {
    return this.playing && this.modal === 0;
  },

  // Panels call pushModal() when they open and popModal() when they close.
  pushModal() {
    this.modal++;
    this.keys.clear();
    if (document.pointerLockElement) document.exitPointerLock();
    bus.emit('input:modal', this.modal);
  },
  popModal() {
    this.modal = Math.max(0, this.modal - 1);
    bus.emit('input:modal', this.modal);
    if (this.modal === 0 && this.playing) this.requestLock();
  },

  axis() {
    const k = (...c) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    return {
      forward: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'),
      right: k('KeyD') - k('KeyA'),
      turn: k('ArrowLeft') - k('ArrowRight'),
      up: k('Space') - k('KeyC', 'ControlLeft'),
      run: k('ShiftLeft', 'ShiftRight') === 1,
    };
  },

  requestLock() {
    const c = this.canvas;
    if (!c || this.modal > 0) return;
    const plain = () => {
      try {
        const r = c.requestPointerLock();
        if (r && r.catch) r.catch(() => {});
      } catch { /* drag-to-look still works */ }
    };
    if (!this.rawMouse) return plain();
    try {
      const r = c.requestPointerLock({ unadjustedMovement: true });
      if (r && r.catch) r.catch(() => { this.rawMouse = false; plain(); });
      else this.rawMouse = false;
    } catch {
      this.rawMouse = false;
      plain();
    }
  },

  attach(canvas) {
    this.canvas = canvas;
    const MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'ShiftLeft', 'ShiftRight', 'Space', 'KeyC', 'ControlLeft']);

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      bus.emit('input:lock', this.locked);
    });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.playing) return;
      bus.emit('input:click', { x: e.clientX, y: e.clientY, button: e.button, locked: this.locked, modal: this.modal > 0 });
      if (this.active && !this.locked && e.button === 0) this.requestLock();
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.active) return;
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      if (this.locked || (e.buttons & 1)) bus.emit('input:look', { dx: e.movementX, dy: e.movementY });
    });

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.active) bus.emit('input:wheel', { dy: e.deltaY });
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      const t = e.target;
      const typing = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t?.isContentEditable;
      if (typing && e.code !== 'Escape') return;
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (this.active && MOVE.has(e.code)) {
        e.preventDefault();
        this.keys.add(e.code);
      }
      // Every key is forwarded; listeners check input.active / their own mode.
      bus.emit('input:key', { code: e.code, repeat: e.repeat, event: e });
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      bus.emit('input:keyup', { code: e.code, event: e });
    });
    window.addEventListener('blur', () => this.keys.clear());
  },
};
