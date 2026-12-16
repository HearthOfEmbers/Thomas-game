import { createGfx, QORDER } from './gfx.js';
import { createInput } from './input.js';
import { Lab } from './lab.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { Sound } from './audio.js';
import { loadSave, writeSave, wipeSave } from './save.js';
import { isTouch, clamp } from './util.js';

const canvas = document.getElementById('c');
const gfx = createGfx(canvas);
const save = loadSave();
const input = createInput();
const app = { gfx, input, save, mode: 'title', paused: false };
window.__app = app;
app.persist = () => writeSave(save);
app.ui = new UI(app);
app.lab = new Lab(gfx);
app.game = new Game(app);
Sound.setMuted(!!save.muted);

// ---- quality ----
const weak = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3;
app.autoLevel = isTouch() ? (weak ? 'low' : 'med') : 'high';
app.applyQuality = () => {
  const q = save.quality === 'auto' ? app.autoLevel : save.quality;
  gfx.setQuality(q); app.lab.resize(); app.game.resize && app.game.scene && app.game.resize();
  if (app.game.fx) { app.game.fx.density = { low: 0.5, med: 0.8, high: 1 }[q]; }
};
app.applyQuality();

// ---- lab ----
app.rebuildLab = () => { app.lab.rebuild(save); };
let rebuildTimer = 0;
app.rebuildLabSoon = () => { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(app.rebuildLab, 90); };
app.labDragBind = (el) => {
  let id = null, lx = 0;
  el.onpointerdown = (e) => { id = e.pointerId; lx = e.clientX; app.lab.drag = true; el.setPointerCapture(id); };
  el.onpointermove = (e) => { if (e.pointerId !== id) return; const d = e.clientX - lx; lx = e.clientX; app.lab.yaw += d * 0.008; app.lab.vyaw = d * 0.008 * 60; };
  el.onpointerup = el.onpointercancel = () => { id = null; app.lab.drag = false; };
};

app.toLab = () => {
  if (app.game.scene) app.game.dispose();
  app.mode = 'lab'; app.paused = false; app.lab.rebuild(save); app.ui.showLab(); app.ui.hidePause(); input.enabled = false;
};
app.startRun = () => {
  Sound.init(); app.ui.hideLab(); app.mode = 'run'; app.paused = true; app.applyQuality();
  app.game.startRun(save); app.game.resize(); input.sens = 1;
  const go = () => { app.paused = false; input.reset(); };
  if (!save.intro) { save.intro = true; app.persist(); app.ui.showHelp(go); } else go();
};
app.pause = () => { if (app.mode !== 'run' || app.paused || !app.game.state || app.game.state !== 'run') return; app.paused = true; app.ui.showPause(); };
app.resume = () => { app.paused = false; app.ui.hidePause(); input.reset(); };
app.wipe = () => { wipeSave(); location.reload(); };

// ---- loop ----
let last = performance.now(), acc = 0, frames = 0, perfT = 0, lowStreak = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - last) / 1000, 0.1); last = now;
  if (document.hidden) return;
  // adaptive quality (only in auto mode, only downgrade)
  if (save.quality === 'auto' && (app.mode === 'run' && !app.paused)) {
    perfT += dt; frames++;
    if (perfT > 3) { const fps = frames / perfT; perfT = 0; frames = 0; if (fps < 34) { lowStreak++; if (lowStreak >= 2 && app.autoLevel !== 'low') { app.autoLevel = QORDER[Math.max(0, QORDER.indexOf(app.autoLevel) - 1)]; app.applyQuality(); lowStreak = 0; } } else lowStreak = 0; }
  }
  const g = app.game;
  if (app.mode === 'run' && g.scene) {
    if (!app.paused) {
      if (g.state === 'run' || g.state === 'ending') g.update(dt); else if (g.state === 'dead' || g.state === 'won') g.updateWorldOnly(dt * 0.6);
    }
    gfx.render(g.scene, g.camera, dt);
  } else { app.lab.update(dt); gfx.render(app.lab.scene, app.lab.camera, dt); }
}
let lastW = 0, lastH = 0;
const onResize = () => { const w = window.innerWidth, h = window.innerHeight; if (w === lastW && h === lastH) return; lastW = w; lastH = h; gfx.resize(); app.lab.resize(); if (app.game.scene) app.game.resize(); };
window.addEventListener('resize', onResize); window.addEventListener('orientationchange', () => setTimeout(onResize, 120));
try { new ResizeObserver(onResize).observe(document.documentElement); } catch (_) {}
document.addEventListener('visibilitychange', () => { if (document.hidden && app.mode === 'run') app.pause(); last = performance.now(); });
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

app.lab.rebuild(save);
app.ui.showTitle();
requestAnimationFrame(frame);
