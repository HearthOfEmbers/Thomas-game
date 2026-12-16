// Touch + keyboard/mouse input. Mobile-first: floating left stick, right-side look drag, action buttons.
import { isTouch, clamp } from './util.js';

export function createInput() {
  const I = {
    touchMode: isTouch(), fire: false, boost: false, up: false, down: false, enabled: false,
    lx: 0, ly: 0, sx: 0, sy: 0, keys: {}, press: {}, stickId: null, lookId: null, sens: 1,
    consumeLook(dt = 0) {
      const k = I.keys, r = { x: I.lx + ((k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0)) * dt * 2.2, y: I.ly + ((k.ArrowDown ? 1 : 0) - (k.ArrowUp ? 1 : 0)) * dt * 1.6 }; I.lx = 0; I.ly = 0; return r;
    },
    move() {
      if (I.stickId !== null) return { x: I.sx, y: I.sy };
      const k = I.keys; return { x: (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0), y: (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0) };
    },
    takePress(n) { const v = I.press[n]; I.press[n] = false; return !!v; },
    reset() { I.fire = false; I.boost = false; I.stickId = null; I.lookId = null; I.sx = I.sy = 0; I.lx = I.ly = 0; I.keys = {}; I.press = {}; I.btn = {}; document.querySelectorAll('.tbtn.on').forEach((b) => b.classList.remove('on')); knobHide(); },
    btn: {},
    requestLock() { if (I.touchMode) return; try { const c = document.getElementById('c'); if (!document.pointerLockElement && c.requestPointerLock) { const r = c.requestPointerLock(); r && r.catch && r.catch(() => {}); } } catch (_) {} },
    releaseLock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (_) {} },
  };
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
      if (l > R) { dx *= R / l; dy *= R / l; ox += (e.clientX - ox - dx) * 0.5; oy += (e.clientY - oy - dy) * 0.5; } // stick follows the thumb
      knob.style.left = ox + dx + 'px'; knob.style.top = oy + dy + 'px'; base.style.left = ox + 'px'; base.style.top = oy + 'px';
      let nx = dx / R, ny = -dy / R; const m = Math.hypot(nx, ny); if (m < 0.12) { nx = ny = 0; } else { const s = (m - 0.12) / 0.88; nx = nx / m * Math.min(1, s * 1.15); ny = ny / m * Math.min(1, s * 1.15); }
      I.sx = nx; I.sy = ny;
    } else if (e.pointerId === I.lookId) {
      I.lx += (e.clientX - I.lastX) * 0.0046 * I.sens; I.ly += (e.clientY - I.lastY) * 0.0046 * I.sens; I.lastX = e.clientX; I.lastY = e.clientY;
    }
  });
  const end = (e) => { if (e.pointerId === I.stickId) { I.stickId = null; I.sx = I.sy = 0; knobHide(); } if (e.pointerId === I.lookId) I.lookId = null; };
  layer.addEventListener('pointerup', end); layer.addEventListener('pointercancel', end);
  layer.addEventListener('contextmenu', (e) => e.preventDefault());

  // buttons
  function bindBtn(id, down, up) {
    const el = document.getElementById(id);
    el.addEventListener('pointerdown', (e) => { if (!I.enabled) return; e.preventDefault(); e.stopPropagation(); setTouchMode(e.pointerType === 'touch' || I.touchMode); el.setPointerCapture(e.pointerId); el.classList.add('on'); down(); if (navigator.vibrate && e.pointerType === 'touch') try { navigator.vibrate(8); } catch (_) {} });
    const rel = (e) => { el.classList.remove('on'); up && up(); };
    el.addEventListener('pointerup', rel); el.addEventListener('pointercancel', rel); el.addEventListener('lostpointercapture', rel);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  bindBtn('bFire', () => { I.fire = true; }, () => { I.fire = false; });
  bindBtn('bBoost', () => { I.boost = true; }, () => { I.boost = false; });
  bindBtn('bClaw', () => { I.press.claw = true; });
  bindBtn('bSpec', () => { I.press.special = true; });

  // desktop
  window.addEventListener('keydown', (e) => {
    if (!I.enabled) return; I.keys[e.code] = true; setTouchMode(false);
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); if (e.code === 'Space') I.up = true; if (e.code === 'ControlLeft' || e.code === 'KeyC') I.down = true;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') I.boost = true;
    if (e.code === 'KeyF') I.press.claw = true; if (e.code === 'KeyQ' || e.code === 'KeyE') I.press.special = true;
    if (e.code === 'Escape' || e.code === 'KeyP') I.press.pause = true;
  });
  window.addEventListener('keyup', (e) => {
    I.keys[e.code] = false; if (e.code === 'Space') I.up = false; if (e.code === 'ControlLeft' || e.code === 'KeyC') I.down = false; if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') I.boost = false;
  });
  const canvas = document.getElementById('c');
  window.addEventListener('mousedown', (e) => {
    if (!I.enabled || e.pointerType === 'touch' || I.touchMode && e.sourceCapabilities?.firesTouchEvents) return;
    if (e.target !== canvas && e.target !== layer) return;
    if (e.button === 0) I.fire = true; if (e.button === 2) I.press.claw = true;
    if (!document.pointerLockElement && canvas.requestPointerLock && e.button === 0) { try { const p = canvas.requestPointerLock(); p && p.catch && p.catch(() => {}); } catch (_) {} }
  });
  window.addEventListener('mouseup', (e) => { if (e.button === 0) I.fire = false; });
  window.addEventListener('contextmenu', (e) => { if (I.enabled) e.preventDefault(); });
  window.addEventListener('mousemove', (e) => {
    if (!I.enabled || I.touchMode && e.sourceCapabilities?.firesTouchEvents) return;
    if (document.pointerLockElement || (e.buttons & 1) || (e.buttons & 2)) { I.lx += e.movementX * 0.0026 * I.sens; I.ly += e.movementY * 0.0026 * I.sens; }
  });
  window.addEventListener('blur', () => { I.fire = false; I.boost = false; I.keys = {}; });
  return I;
}
