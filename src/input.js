// Touch + keyboard/mouse + gamepad. Mobile-first: floating left stick, right-side drag to look, big action buttons.
import { isTouch } from './util.js';

export function createInput() {
  const I = {
    touchMode: isTouch(), fire: false, boost: false, up: false, down: false, enabled: false,
    lx: 0, ly: 0, sx: 0, sy: 0, keys: {}, press: {}, stickId: null, lookId: null, pad: null, padPrev: {},
    consumeLook(dt = 0) {
      const k = I.keys; let x = I.lx + ((k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0)) * dt * 2.2, y = I.ly + ((k.ArrowDown ? 1 : 0) - (k.ArrowUp ? 1 : 0)) * dt * 1.6;
      if (I.pad) { const [rx, ry] = [dz(I.pad.axes[2]), dz(I.pad.axes[3])]; x += rx * dt * 2.6; y += ry * dt * 2; }
      I.lx = 0; I.ly = 0; return { x, y };
    },
    move() {
      if (I.stickId !== null) return { x: I.sx, y: I.sy };
      if (I.pad) { const x = dz(I.pad.axes[0]), y = -dz(I.pad.axes[1]); if (x || y) return { x, y }; }
      const k = I.keys; return { x: (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), y: (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0) };
    },
    takePress(n) { const v = I.press[n]; I.press[n] = false; return !!v; },
    reset() { I.fire = false; I.boost = false; I.up = false; I.down = false; I.stickId = null; I.lookId = null; I.sx = I.sy = 0; I.lx = I.ly = 0; I.keys = {}; I.press = {}; document.querySelectorAll('.tbtn.on').forEach((b) => b.classList.remove('on')); knobHide(); },
    requestLock() { if (I.touchMode) return; try { const c = document.getElementById('c'); if (!document.pointerLockElement && c.requestPointerLock) { const r = c.requestPointerLock(); r && r.catch && r.catch(() => {}); } } catch (_) { /* sandbox */ } },
    releaseLock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) { /* */ } },
    // gamepad polled once a frame
    poll() {
      const pads = navigator.getGamepads ? navigator.getGamepads() : []; I.pad = null;
      for (const p of pads) if (p && p.connected) { I.pad = p; break; }
      if (!I.pad || !I.enabled) return; const b = (i) => !!(I.pad.buttons[i] && I.pad.buttons[i].pressed), edge = (i, name) => { const v = b(i); if (v && !I.padPrev[i]) I.press[name] = true; I.padPrev[i] = v; };
      I.padFire = b(7) || b(5); I.padBoost = b(6) || b(4); I.up = b(0) || I.keys.Space; I.down = b(1) || I.keys.KeyC || I.keys.ControlLeft;
      edge(2, 'claw'); edge(3, 'special'); edge(9, 'pause');
      if (I.padFire || I.padBoost) I.touchMode = false;
    },
  };
  const dz = (v) => (Math.abs(v || 0) < 0.16 ? 0 : v);
  Object.defineProperty(I, 'fireHeld', { get: () => I.fire || I.padFire });
  const layer = document.getElementById('touchLayer'), base = document.getElementById('stickBase'), knob = document.getElementById('stickKnob');
  const R = 58; let ox = 0, oy = 0;
  function knobHide() { base.style.opacity = 0; knob.style.opacity = 0; }
  function setTouchMode(v) { if (I.touchMode !== v) { I.touchMode = v; document.body.classList.toggle('touch', v); } }
  document.body.classList.toggle('touch', I.touchMode);

  layer.addEventListener('pointerdown', (e) => {
    if (!I.enabled) return; if (e.pointerType === 'touch') setTouchMode(true); else return;
    e.preventDefault();
    const left = e.clientX < window.innerWidth * 0.45;
    if (left && I.stickId === null) {
      I.stickId = e.pointerId; ox = e.clientX; oy = e.clientY; I.sx = I.sy = 0;
      base.style.left = ox + 'px'; base.style.top = oy + 'px'; knob.style.left = ox + 'px'; knob.style.top = oy + 'px'; base.style.opacity = 1; knob.style.opacity = 1;
      layer.setPointerCapture(e.pointerId);
    } else if (!left && I.lookId === null) { I.lookId = e.pointerId; I.lastX = e.clientX; I.lastY = e.clientY; layer.setPointerCapture(e.pointerId); }
  });
  layer.addEventListener('pointermove', (e) => {
    if (e.pointerId === I.stickId) {
      let dx = e.clientX - ox, dy = e.clientY - oy; const l = Math.hypot(dx, dy);
      if (l > R) { dx *= R / l; dy *= R / l; ox += (e.clientX - ox - dx) * 0.5; oy += (e.clientY - oy - dy) * 0.5; } // the stick follows the thumb
      knob.style.left = ox + dx + 'px'; knob.style.top = oy + dy + 'px'; base.style.left = ox + 'px'; base.style.top = oy + 'px';
      let nx = dx / R, ny = -dy / R; const m = Math.hypot(nx, ny); if (m < 0.12) { nx = ny = 0; } else { const s = (m - 0.12) / 0.88; nx = nx / m * Math.min(1, s * 1.15); ny = ny / m * Math.min(1, s * 1.15); }
      I.sx = nx; I.sy = ny;
    } else if (e.pointerId === I.lookId) {
      I.lx += (e.clientX - I.lastX) * 0.0048; I.ly += (e.clientY - I.lastY) * 0.0048; I.lastX = e.clientX; I.lastY = e.clientY;
    }
  });
  const end = (e) => { if (e.pointerId === I.stickId) { I.stickId = null; I.sx = I.sy = 0; knobHide(); } if (e.pointerId === I.lookId) I.lookId = null; };
  layer.addEventListener('pointerup', end); layer.addEventListener('pointercancel', end);
  layer.addEventListener('contextmenu', (e) => e.preventDefault());

  function bindBtn(id, down, up) {
    const el = document.getElementById(id); if (!el) return;
    el.addEventListener('pointerdown', (e) => { if (!I.enabled) return; e.preventDefault(); e.stopPropagation(); setTouchMode(e.pointerType === 'touch' || I.touchMode); try { el.setPointerCapture(e.pointerId); } catch (_) { /* */ } el.classList.add('on'); down(); if (navigator.vibrate && e.pointerType === 'touch') try { navigator.vibrate(8); } catch (_) { /* */ } });
    const rel = () => { el.classList.remove('on'); up && up(); };
    el.addEventListener('pointerup', rel); el.addEventListener('pointercancel', rel); el.addEventListener('lostpointercapture', rel);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindBtn('bFire', () => { I.fire = true; }, () => { I.fire = false; });
  bindBtn('bBoost', () => { I.boost = true; }, () => { I.boost = false; });
  bindBtn('bClaw', () => { I.press.claw = true; });
  bindBtn('bRoar', () => { I.press.special = true; });
  bindBtn('bUp', () => { I.up = true; }, () => { I.up = false; });
  bindBtn('bDown', () => { I.down = true; }, () => { I.down = false; });

  window.addEventListener('keydown', (e) => {
    if (!I.enabled) return; I.keys[e.code] = true; setTouchMode(false);
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.code === 'Space') I.up = true; if (e.code === 'ControlLeft' || e.code === 'KeyC') I.down = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') I.boost = true;
    if (e.code === 'KeyF' || e.code === 'KeyR') I.press.claw = true; if (e.code === 'KeyQ' || e.code === 'KeyE') I.press.special = true;
    if (e.code === 'Escape' || e.code === 'KeyP') I.press.pause = true;
  });
  window.addEventListener('keyup', (e) => {
    I.keys[e.code] = false; if (e.code === 'Space') I.up = false; if (e.code === 'ControlLeft' || e.code === 'KeyC') I.down = false; if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') I.boost = false;
  });
  const canvas = document.getElementById('c');
  window.addEventListener('mousedown', (e) => {
    if (!I.enabled || (I.touchMode && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents)) return;
    if (e.target !== canvas && e.target !== layer) return;
    setTouchMode(false);
    if (e.button === 0) I.fire = true; if (e.button === 2) I.press.claw = true; if (e.button === 1) { I.press.special = true; e.preventDefault(); }
    if (e.button === 0) I.requestLock();
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) I.fire = false; });
  window.addEventListener('contextmenu', (e) => { if (I.enabled) e.preventDefault(); });
  window.addEventListener('mousemove', (e) => {
    if (!I.enabled || (I.touchMode && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents)) return;
    if (document.pointerLockElement || (e.buttons & 1) || (e.buttons & 2)) { I.lx += e.movementX * 0.0026; I.ly += e.movementY * 0.0026; }
  });
  window.addEventListener('blur', () => { I.fire = false; I.boost = false; I.up = false; I.down = false; I.keys = {}; });
  return I;
}
