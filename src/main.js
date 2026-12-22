// Boot, the lair scene (live dragon preview), main loop, adaptive quality, save handling.
import * as THREE from 'three';
import { createGfx, QORDER } from './gfx.js';
import { createInput } from './input.js';
import { UI } from './ui.js';
import { Game } from './game.js';
import { Dragon } from './dragon.js';
import { createFx, COL } from './fx.js';
import { loadSave, writeSave, wipeSave } from './save.js';
import { STAGES, BLOODLINES, bloodlineById, GENOME, genomeCost } from './data.js';
import { Sound } from './audio.js';
import { isTouch, rand, TAU, damp, makeNoise, smooth, clamp } from './util.js';
const smoothstep = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
import { stoneTex } from './tex.js';

const app = {};
window.__app = app;

function pickQuality() {
  if (!isTouch()) return 'high';
  const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
  return mem >= 6 && cores >= 8 ? 'med' : mem <= 3 ? 'low' : 'med';
}

// ---------------- the lair: a ledge under the blood moon ----------------
function createLair(gfx) {
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x12050a, 0.012);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform float uT;
      void main(){ float h=vP.y; vec3 c=mix(vec3(0.10,0.02,0.04),vec3(0.015,0.006,0.02),smoothstep(-0.1,0.6,h));
        vec3 md=normalize(vec3(0.06,0.035,-0.99)); float m=dot(normalize(vP),md);
        c+=vec3(1.0,0.18,0.1)*smoothstep(0.9965,0.9969,m)*0.84 + vec3(0.6,0.05,0.04)*pow(max(m,0.0),80.0)*0.7 + vec3(0.25,0.02,0.03)*pow(max(m,0.0),8.0)*0.12;
        c+=vec3(0.3,0.04,0.05)*exp(-abs(h-0.02)*9.0)*0.25; gl_FragColor=vec4(c,1.0); }` }));
  scene.add(sky);
  scene.add(new THREE.HemisphereLight(0xc6caff, 0x4b1e24, 1.4));
  const key = new THREE.DirectionalLight(0xffe6d3, 3.1); key.position.set(6, 10, 8); scene.add(key);
  const rim = new THREE.DirectionalLight(0xff4152, 3.1); rim.position.set(-6, 4, -10); scene.add(rim);
  const fire = new THREE.PointLight(0xff6a20, 30, 26, 1.6); fire.position.set(-4.5, 1.5, -1); scene.add(fire);
  // ledge: a craggy shelf that falls away into fog
  const st = stoneTex().clone(); st.needsUpdate = true; st.wrapS = st.wrapT = THREE.RepeatWrapping; st.repeat.set(6, 6);
  const lg = new THREE.PlaneGeometry(60, 60, 72, 72); lg.rotateX(-Math.PI / 2);
  const nz = makeNoise(7), pa = lg.attributes.position, cols = [];
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), z = pa.getZ(i), r = Math.hypot(x * 0.8, z + 2);
    const edge = smoothstep(9, 15, r + nz.n2(x * 0.15, z * 0.15) * 4);
    const y = nz.fbm(x * 0.25, z * 0.25, 3) * 0.6 - edge * 16 + (r > 6 ? nz.n2(x * 0.6, z * 0.6) * 0.35 : 0);
    pa.setY(i, y); const k = 0.55 + nz.n2(x * 0.4 + 9, z * 0.4) * 0.25 - edge * 0.4; cols.push(k * 0.42, k * 0.34, k * 0.38);
  }
  lg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3)); lg.computeVertexNormals();
  const ledge = new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ map: st, vertexColors: true, roughness: 0.95 })); ledge.position.y = -0.2; scene.add(ledge);
  const rockM = new THREE.MeshStandardMaterial({ color: 0x2a1e24, roughness: 1, flatShading: true });
  for (let i = 0; i < 16; i++) { const a = rand(0, TAU), r = rand(6, 13); const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rand(0.5, 2.2), 0), rockM); m.position.set(Math.cos(a) * r, rand(-0.8, 0), Math.sin(a) * r - 3); m.scale.y = rand(0.5, 1.2); m.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6)); scene.add(m); }
  // distant peaks, silhouettes against the moon
  const peakM = new THREE.MeshStandardMaterial({ color: 0x120810, roughness: 1, flatShading: true });
  // Irregular ridgelines keep the sky behind the dragon clear.
  for (let i = 0; i < 22; i++) {
    const x = (i-11)*12, z = -105 - 14*Math.sin(i*27);
    const ridge = new THREE.DodecahedronGeometry(1,1);
    const pos = ridge.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const u = pos.getX(j), v = pos.getY(j), w = pos.getZ(j);
      const h = nz.fbm(u*3+i, w*2, 3);
      pos.setXYZ(j, u*22 + v*6, v*(28+9*Math.cos(i*17)) + h*9, w*18);
    }
    ridge.computeVertexNormals();
    const crag = new THREE.Mesh(ridge, peakM);
    crag.position.set(x,-49,z);
    scene.add(crag);
  }
  // the hoard: coins and a few glowing gems
  const goldM = new THREE.MeshStandardMaterial({ color: 0xc89a40, metalness: 0.95, roughness: 0.3, emissive: 0x2a1400 });
  const coin = new THREE.CylinderGeometry(0.16, 0.16, 0.04, 10); const coins = new THREE.InstancedMesh(coin, goldM, 140); const dm = new THREE.Object3D();
  for (let i = 0; i < 140; i++) { const a = rand(0, TAU), r = Math.sqrt(Math.random()) * 2.6; dm.position.set(-4.5 + Math.cos(a) * r, 0.1 + rand(0, 0.6) * (1 - r / 2.6), -1 + Math.sin(a) * r); dm.rotation.set(rand(-0.6, 0.6), 0, rand(-0.6, 0.6)); dm.updateMatrix(); coins.setMatrixAt(i, dm.matrix); }
  scene.add(coins);
  const gemM = new THREE.MeshStandardMaterial({ color: 0xff3040, emissive: 0xff1020, emissiveIntensity: 1.2, roughness: 0.2 });
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), gemM); m.position.set(-4.5 + rand(-1.5, 1.5), 0.35, -1 + rand(-1.5, 1.5)); m.rotation.set(rand(0, 3), rand(0, 3), 0); scene.add(m); }
  const fx = createFx(scene, { density: gfx.Q.particles, lights: 2, heightAt: () => 0 });
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  const L = { scene, cam, fx, sky, fire, dragon: null, stage: 0, t: 0, camD: 10, camY: 3, look: new THREE.Vector3() };
  const SAMPLE = [{}, { horns: 1, claws: 1 }, { horns: 2, iron: 1, wings: 1, claws: 1, furnace: 1 }, { horns: 3, iron: 2, wings: 2, claws: 2, tail: 2, spines: 1, furnace: 2, veins: 1, roar: 1 }, { horns: 4, iron: 4, wings: 3, claws: 3, tail: 3, spines: 3, furnace: 3, veins: 2, roar: 2, eyes: 2, hoard: 1 }];
  L.setDragon = (bl, pal) => {
    if (L.dragon) { scene.remove(L.dragon.root); L.dragon.dispose(); }
    L.dragon = new Dragon({ bloodline: bl, palette: pal, preview: true }); scene.add(L.dragon.root); L.bl = bloodlineById(bl);
    L.dragon.setGrowth(L.stage, SAMPLE[L.stage]); L.fire.color.set(L.bl.color);
  };
  L.setStage = (s) => { L.stage = s; if (L.dragon) { L.dragon.setGrowth(s, SAMPLE[s]); L.dragon.evolveFlash(); L.dragon.evolveGlow = 0.8; } fx.burst(0, 2, 0, L.bl ? L.bl.color : COL.fire, 30, 6, 1.2, 0.8); };
  L.update = (dt, w, h, mode) => {
    L.t += dt; const d = L.dragon; const sc = STAGES[L.stage].scale;
    if (d) {
      d.root.position.set(0, 1.2 + sc * 1.3 + Math.sin(L.t * 1.3) * 0.15, 0); d.root.scale.setScalar(sc);
      d.root.rotation.y = 0.57 + Math.sin(L.t * 0.25) * 0.21; d.aimYaw = -.15 + Math.sin(L.t * 0.6) * 0.1; d.aimPitch = 0.15 + Math.sin(L.t * 0.4) * 0.1;
      const br = Math.sin(L.t * 0.5) > 0.93;
      d.update(dt, { flap: 0.44, breathing: br });
      if (br) { const m = d.mouths[0]; if (m) { const p = m.getWorldPosition(new THREE.Vector3()); const f = new THREE.Vector3(0, 0, 1).applyQuaternion(d.root.quaternion); fx.glow(p.x, p.y, p.z, f.x * 6 + rand(-1, 1), rand(0, 2), f.z * 6 + rand(-1, 1), 0.6, 1.2 * sc, 3 * sc, L.bl.hot, 0.9, 1.5, 2, L.bl.color); } }
    }
    if (Math.random() < 0.5) fx.glow(rand(-14, 14), rand(-1, 2), rand(-8, 8), rand(-0.5, 0.5), rand(1.5, 3.5), rand(-0.5, 0.5), rand(2, 4), 0.35, 0.05, COL.ember, 0.9, 0.2, 0);
    if (Math.random() < 0.08) fx.smokePuff(rand(-10, 10), -1, rand(-10, -2), 1.2, COL.smoke, 0.3);
    fire.intensity = 24 + Math.sin(L.t * 7) * 5 + Math.random() * 5;
    // framing: the dragon sits left of the panel on landscape, above it on portrait, centred on the title
    const asp = w / h, land = asp > 1, title = mode === 'title';
    const D = 2 + sc * 12.8 + sc * sc * 6.1, tY = 1.0 + sc * 1.6;
    L.camD = damp(L.camD, D * (title ? 1.25 : 1) * (land ? 1 : 1.35), 3, dt); L.camY = damp(L.camY, tY, 3, dt);
    cam.aspect = asp; cam.fov = land ? 40 : 50; cam.position.set(Math.sin(L.t * 0.1) * 1.5 + 1.5, L.camY + 1.62 + sc * 3.1, L.camD);
    L.look.set(-0.5 * sc, L.camY, 0); cam.lookAt(L.look);
    cam.clearViewOffset(); if (!title) { if (land) cam.setViewOffset(w, h, w * 0.245, 0, w, h); else cam.setViewOffset(w, h, 0, h * 0.22, w, h); }
    cam.updateProjectionMatrix();
    fx.update(dt, cam, h * gfx.dpr);
  };
  return L;
}

// ---------------- boot ----------------
function boot() {
  const canvas = document.getElementById('c');
  app.save = loadSave();
  const gfx = (app.gfx = createGfx(canvas));
  app.autoQ = app.save.quality === 'auto'; gfx.setQuality(app.autoQ ? pickQuality() : app.save.quality);
  app.input = createInput();
  app.ui = new UI(app);
  app.game = new Game(app);
  app.lair = createLair(gfx); app.lair.setDragon(app.save.bloodline, app.save.palette);
  Sound.setMuted(!!app.save.muted);
  // warm the embedded faces so the canvas overlay draws with them from the first frame
  try { ['800 20px "Grenze Gotisch"', '700 16px "Cormorant SC"', '700 16px Alegreya', 'italic 600 16px Alegreya'].forEach((f) => document.fonts.load(f)); } catch (_) { /* old browser */ }
  app.mode = 'title'; app.ui.showTitle();
  const resize = () => { gfx.resize(); app.ui.resize(); if (app.game.scene) app.game.resize(); };
  window.addEventListener('resize', resize); resize();
  document.addEventListener('visibilitychange', () => { if (document.hidden && app.game.state === 'run') app.pause(true); });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && app.game.state === 'run' && !app.input.touchMode && app.lockedOnce && performance.now() - (app.unpauseT || 0) > 400) app.pause(true); if (document.pointerLockElement) app.lockedOnce = true; });
  // lift the loading veil once the title logo is baked (or after a moment, whatever happens)
  const b = document.getElementById('boot'); let lifted = false;
  const lift = () => {
    if (lifted) return; lifted = true; b.style.opacity = 0; setTimeout(() => b.remove(), 700);
    // replay the title's entrance now that it can be seen
    const t = document.getElementById('title'); if (app.mode === 'title' && !t.classList.contains('hide')) { t.classList.add('hide'); void t.offsetWidth; t.classList.remove('hide'); }
  };
  setTimeout(() => app.ui.bakeTitle().then(lift, lift), 30); setTimeout(lift, 1800);
  let last = performance.now(), acc = 0, frames = 0, slow = 0;
  const loop = (t) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    app.frame(dt);
    // adaptive quality: drop a level if we stay slow
    if (app.autoQ && app.mode === 'run') { acc += dt; frames++; if (acc > 2) { const fps = frames / acc; acc = 0; frames = 0; if (fps < 40) slow++; else slow = Math.max(0, slow - 1); if (slow >= 2) { const i = QORDER.indexOf(gfx.quality); if (i > 0) { gfx.setQuality(QORDER[i - 1]); app.game.world && app.game.world.shadowsOn(gfx.Q.shadow > 0, gfx.Q.shadow || 1024); } slow = 0; } } }
  };
  requestAnimationFrame(loop);
}

app.frame = (dt) => {
  const g = app.game, gfx = app.gfx, inp = app.input;
  inp.poll();
  if (app.mode === 'run' && g.scene) {
    if (inp.takePress('pause')) { if (g.state === 'run') app.pause(true); else if (g.state === 'paused') app.pause(false); }
    if (g.state === 'run' || g.state === 'ending') g.update(dt);
    else app.ui.hud.draw(g, 0);
    gfx.render(g.scene, g.camera, dt);
  } else {
    app.lair.update(dt, gfx.w, gfx.h, app.mode); gfx.render(app.lair.scene, app.lair.cam, dt);
  }
};

// ---------------- flow ----------------
app.toLair = () => {
  if (app.game.scene) app.game.dispose();
  app.mode = 'lair'; app.input.enabled = false; app.input.releaseLock();
  app.lair.setDragon(app.save.bloodline, app.save.palette); app.ui.showLair(app.save);
  ['results', 'pause', 'levelup'].forEach((id) => document.getElementById(id).classList.add('hide'));
  Sound.ambient(false);
};
app.startRun = () => {
  Sound.init();
  if (!app.save.intro) { app.pendingStart = true; app.ui.showIntro(); return; }
  if (app.game.scene) app.game.dispose();
  ['results', 'pause', 'levelup', 'intro'].forEach((id) => document.getElementById(id).classList.add('hide'));
  app.mode = 'run'; app.ui.show(null);
  app.input.reset(); app.input.enabled = true;
  app.save.stats.runs++; writeSave(app.save);
  app.game.startRun(app.save);
  if (!app.input.touchMode) app.input.requestLock();
};
app.introDone = () => { app.save.intro = true; writeSave(app.save); if (app.pendingStart) { app.pendingStart = false; app.startRun(); } };
app.pause = (on) => {
  const g = app.game; if (!g.scene) return;
  if (on && g.state === 'run') { g.state = 'paused'; app.input.releaseLock(); app.input.reset(); app.ui.showPause(true); Sound.ambient(true, 0, 0); }
  else if (!on && g.state === 'paused') { g.state = 'run'; app.ui.showPause(false); app.input.reset(); app.unpauseT = performance.now(); if (!app.input.touchMode) app.input.requestLock(); }
};
app.abandon = () => { const g = app.game; if (!g.scene) return; app.ui.showPause(false); g.state = 'run'; g.won = false; g.finish(); };
app.onRunEnd = (r) => {
  const s = app.save, st = s.stats;
  s.essence += r.essence; st.kills += r.kills; st.bossKills += r.bossKills; st.villages += r.conquered; st.bestTime = Math.max(st.bestTime, Math.round(r.time)); st.bestLevel = Math.max(st.bestLevel, r.level);
  if (r.won) { st.wins++; if (s.dread === s.dreadUnlocked && s.dreadUnlocked < 5) { s.dreadUnlocked++; r.unlock = `Dread ${['I', 'II', 'III', 'IV', 'V'][s.dreadUnlocked - 1]} unlocked`; } }
  const next = BLOODLINES.find((b) => !s.owned.includes(b.id) && s.essence >= b.cost); if (next && !r.unlock) r.unlock = `You can now afford the ${next.name} bloodline`;
  writeSave(s);
  app.input.enabled = false; app.input.releaseLock();
  document.getElementById('hud').classList.add('hide'); document.getElementById('touchLayer').classList.add('hide');
  app.ui.showResults(r, s);
};

// ---------------- lair actions ----------------
app.chooseBloodline = (id) => {
  const s = app.save, b = bloodlineById(id);
  if (!s.owned.includes(id)) { if (s.essence < b.cost) { app.ui.toastLair && app.ui.toastLair('Not enough essence'); return; } s.essence -= b.cost; s.owned.push(id); Sound.play('chest', 0.6); }
  s.bloodline = id; writeSave(s); app.lair.setDragon(s.bloodline, s.palette); app.lair.setStage(app.lair.stage); app.ui.renderLair(); Sound.play('roar', 0.4);
};
app.choosePalette = (i) => { const s = app.save; s.palette = i; writeSave(s); app.lair.setDragon(s.bloodline, s.palette); app.ui.renderLair(); Sound.play('click'); };
app.buyGenome = (id) => {
  const s = app.save, g = GENOME.find((x) => x.id === id), lv = s.genome[id] || 0; if (lv >= g.max) return;
  const c = genomeCost(g, lv); if (s.essence < c) return; s.essence -= c; s.genome[id] = lv + 1; writeSave(s); app.ui.renderLair(); Sound.play('level', 0.5);
};
app.chooseDread = (d) => { app.save.dread = d; writeSave(app.save); app.ui.renderLair(); Sound.play('bell', 0.4); };
app.previewStage = (i) => { app.lair.setStage(i); Sound.play(i >= 3 ? 'roar' : 'click', 0.3 + i * 0.15); };
app.applySettings = () => {
  const s = app.save; writeSave(s); Sound.setMuted(!!s.muted);
  app.autoQ = s.quality === 'auto'; const q = app.autoQ ? pickQuality() : s.quality;
  if (q !== app.gfx.quality) { app.gfx.setQuality(q); if (app.game.world) app.game.world.shadowsOn(app.gfx.Q.shadow > 0, app.gfx.Q.shadow || 1024); }
};
app.wipe = () => { wipeSave(); app.save = loadSave(); app.ui.showLair(app.save); app.lair.setDragon(app.save.bloodline, app.save.palette); };

// ---------------- debug hooks for testing ----------------
app.debug = {
  xp: (n) => app.game.addXp(n),
  level: (n) => { for (let i = 0; i < n; i++) app.game.addXp(app.game.player.xpNeed - app.game.player.xp + 0.01); },
  give: (id, n = 1) => { for (let i = 0; i < n; i++) app.game.applyUpgrade(id); },
  boss: (id) => app.game.spawnBoss(id, app.game.world.settlements[0]),
  conquer: (i = 0) => { const s = app.game.world.settlements[i]; s.heartShieldDown = true; if (!s.awake) app.game.wakeVillage(s); app.game.killEnemy(s.heart); },
  tp: (x, y, z) => app.game.player.pos.set(x, y, z),
  god: () => { app.game.mods.armor = 0; },
};

try { boot(); } catch (e) { const el = document.getElementById('err'); if (el) el.textContent = 'Boot failed: ' + (e && e.stack || e); throw e; }
