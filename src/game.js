// Core run logic: flight, combat, enemies, director, boss, mutations.
import * as THREE from 'three';
import { buildCreature } from './creature.js';
import { createWorld, WORLD } from './world.js';
import { createFx } from './fx.js';
import { glowTexture, QUALITY } from './gfx.js';
import { ENEMY, buildEnemyMesh, animateEnemyMesh } from './entities.js';
import { computeStats } from './stats.js';
import { MUTATIONS } from './data.js';
import { clamp, lerp, damp, rand, TAU } from './util.js';
import { Sound } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tmp = V(), tmp2 = V(), tmp3 = V(), UPV = V(0, 1, 0);
const ENEMY_LIGHT = 0xffe7a8;

export class Game {
  constructor(app) {
    this.app = app; this.gfx = app.gfx; this.ui = app.ui; this.input = app.input;
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.5, 700);
    this.state = 'idle'; this.time = 0;
  }

  // ======================= RUN SETUP =======================
  startRun(save) {
    this.save = save;
    this.scene = new THREE.Scene();
    this.fx = createFx(this.scene);
    const q = QUALITY[this.gfx.quality];
    this.fx.density = q.particles;
    const dread = save.dread;
    this.dread = dread; this.hpMul = 1 + 0.3 * (dread - 1); this.dmgMul = 1 + 0.2 * (dread - 1);
    this.world = createWorld(this.scene, { dread, trees: Math.round(520 * q.particles), mist: Math.round(36 * q.particles) });
    this.world.shadowsOn(q.shadow > 0, q.shadow || 1024);
    this.scene.fog.density = this.gfx.quality === 'low' ? 0.0058 : 0.0042;
    this.stats = computeStats(save.loadout, save.form, save.genome);
    this.mods = { dmg: 1, rate: 1, multi: 0, pierce: 0, killHeal: 0, hp: 0, hpMul: 1, speed: 1, slow: 0, thunder: 0, cdr: 1, pickup: 1, xp: 1, aura: 0, armor: 1, explode: 0, wake: 0, regen: 0 };
    this.mutStacks = {}; this.mutList = [];
    // player
    this.creature = buildCreature(save.loadout, save.form); this.creature.root.scale.setScalar(1.1); this.scene.add(this.creature.root);
    this.pLight = new THREE.PointLight(this.creature.pal.glow, 70, 46, 1.5); this.scene.add(this.pLight);
    const start = this.world.settlements[0]; const a0 = Math.atan2(start.z, start.x) + Math.PI;
    const px = Math.cos(a0) * 120, pz = Math.sin(a0) * 120;
    const p = this.player = {
      pos: V(px, this.world.heightAt(px, pz) + 25, pz), vel: V(), yaw: Math.atan2(-(start.x - px), -(start.z - pz)), pitch: -0.1,
      hp: 1, maxHp: 1, stamina: 100, boost: false, boostLock: false, fireCd: 0, clawCd: 0, specCd: 0, dash: null, slam: null,
      level: 1, xp: 0, xpNeed: this.xpNeeded(1), r: 2.1, facing: V(0, 0, -1), quat: new THREE.Quaternion(), revived: false,
      rerolls: this.stats.rerolls, invuln: 0, hitT: 0, lastHurt: 99, boostFx: 0, trailT: 0, auraT: 0, wakeT: 0, fireT: 0,
    };
    p.maxHp = this.calcMaxHp(); p.hp = p.maxHp;
    this.camera.position.copy(p.pos).add(V(0, 5, 12)); this.camYaw = p.yaw;
    this.enemies = []; this.minions = []; this.projs = []; this.orbs = []; this.fires = [];
    this.projPool = []; this.orbPool = [];
    this.killsTotal = 0; this.essenceRun = 0; this.conquered = 0; this.runTime = 0; this.phase = 'hunt'; this.boss = null; this.pendingLevels = 0;
    this.threat = 1; this.spawnT = 45; this.zealT = 40; this.shake = 0; this.hitStop = 0; this.targetEnemy = null; this.aimCache = { dir: V(0, 0, -1), point: V(), target: null };
    this.kills = { villager: 0, militia: 0, zealot: 0, tower: 0, wisp: 0 };
    this.intensity = 0; this.endT = 0;
    // blob shadow
    const sg = new THREE.CircleGeometry(1, 20); sg.rotateX(-Math.PI / 2);
    this.blob = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); this.scene.add(this.blob);
    // population
    this.world.settlements.forEach((s) => this.populate(s));
    for (let i = 0; i < this.stats.startMutations; i++) this.applyMutation(this.rollChoices(1)[0], true);
    p.hp = p.maxHp;
    this.state = 'run'; this.time = 0;
    this.ui.startHud(this);
    this.ui.toast('Find the Heartlanterns. Devour the Lanternfolk. Rule the night.', 6500);
    Sound.ambient(true, 0.1, 0);
    this.resize();
  }

  calcMaxHp() { return Math.round((this.stats.hp + this.mods.hp) * this.mods.hpMul); }
  xpNeeded(l) { return Math.round(26 + 20 * Math.pow(l, 1.2)); }
  resize() { this.camera.aspect = this.gfx.w / this.gfx.h; this.camera.fov = this.camera.aspect < 0.8 ? 82 : 72; this.camera.updateProjectionMatrix(); }

  populate(s) {
    const d = this.dread, ring = (r0, r1) => { const a = Math.random() * TAU, r = r0 + Math.random() * (r1 - r0); return [s.x + Math.cos(a) * r, s.z + Math.sin(a) * r]; };
    s.heart = this.spawnEnemy('heart', s.x, s.z, { settlement: s });
    for (let i = 0; i < 8 + d; i++) { const [x, z] = ring(8, 48); this.spawnEnemy('villager', x, z, { settlement: s }); }
    for (let i = 0; i < 3 + d; i++) { const [x, z] = ring(14, 50); this.spawnEnemy('militia', x, z, { settlement: s }); }
    for (let i = 0; i < (d >= 3 ? 3 : 2); i++) { const a = (i / 3) * TAU + Math.random(); this.spawnEnemy('tower', s.x + Math.cos(a) * 34, s.z + Math.sin(a) * 34, { settlement: s }); }
    for (let i = 0; i < (d >= 2 ? 1 + (d >= 4 ? 1 : 0) : 0); i++) { const [x, z] = ring(10, 30); this.spawnEnemy('zealot', x, z, { settlement: s }); }
  }

  spawnEnemy(type, x, z, o = {}) {
    const def = ENEMY[type]; const flying = type === 'wisp' || type === 'boss' || type === 'minion' || type === 'heart';
    const e = {
      type, def, alive: true, mesh: buildEnemyMesh(type), pos: V(x, o.y ?? (this.world.heightAt(x, z) + (type === 'heart' ? 7.5 : 0)), z), vel: V(), c: V(), r: def.r,
      hp: def.hp * (type === 'minion' ? 1 : this.hpMul), maxHp: 0, t: Math.random() * 3, cd: 1 + Math.random() * 2, stun: 0, fear: 0, slowT: 0, slow: 0, poT: 0, poDps: 0,
      settlement: o.settlement || null, home: V(x, 0, z), flying, seed: Math.random() * 10, pop: 1, hitPop: 0, state: 'idle', wanderT: 0, wdir: V(), friendly: type === 'minion', charge: 0, life: o.life || 0, phase: 1,
    };
    e.maxHp = e.hp; e.mesh.position.copy(e.pos); this.scene.add(e.mesh); (e.friendly ? this.minions : this.enemies).push(e);
    return e;
  }

  // ======================= MAIN UPDATE =======================
  update(rawDt) {
    if (this.state !== 'run' && this.state !== 'ending') return;
    let dt = Math.min(rawDt, 0.05);
    if (this.hitStop > 0) { this.hitStop -= dt; dt *= 0.15; }
    this.time += dt; const p = this.player;
    if (this.state === 'ending') { this.endT += dt; this.updateWorldOnly(dt); return; }
    this.runTime += dt;
    this.updatePlayer(dt);
    this.updateAim();
    this.updateEnemies(dt);
    this.updateMinions(dt);
    this.updateProjectiles(dt);
    this.updateOrbs(dt);
    this.updateFires(dt);
    this.updateDirector(dt);
    this.updateCamera(dt);
    this.updateFx(dt);
    this.updateHud(dt);
    // death
    if (p.hp <= 0 && this.state === 'run') this.onPlayerDeath();
    // level-ups
    if (this.pendingLevels > 0 && this.state === 'run') this.openLevelUp();
  }

  updateWorldOnly(dt) {
    this.updateCamera(dt, true); this.updateEnemies(dt, true); this.updateProjectiles(dt); this.updateFx(dt);
  }

  // ======================= PLAYER =======================
  updatePlayer(dt) {
    const p = this.player, inp = this.input, st = this.stats, m = this.mods;
    const look = inp.consumeLook(dt); const sens = this.save.sens || 1;
    p.yaw -= look.x * sens; p.pitch = clamp(p.pitch - look.y * sens, -1.3, 1.3);
    const cy = Math.cos(p.pitch), f = tmp.set(-Math.sin(p.yaw) * cy, Math.sin(p.pitch), -Math.cos(p.yaw) * cy);
    const r = tmp2.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    this.camF = this.camF || V(); this.camF.copy(f);
    const mv = inp.move();
    const want = tmp3.set(0, 0, 0).addScaledVector(f, mv.y).addScaledVector(r, mv.x); want.y += (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
    if (want.lengthSq() > 1) want.normalize();
    want.y *= 0.9;
    // boost
    const wantBoost = inp.boost && (want.lengthSq() > 0.02 || true);
    if (p.boostLock && p.stamina > 28) p.boostLock = false;
    p.boost = wantBoost && !p.boostLock && p.stamina > 0;
    if (p.boost) { p.stamina -= 26 * dt * (this.stats.boostDR ? 0.7 : 1); if (p.stamina <= 0) { p.stamina = 0; p.boostLock = true; p.boost = false; } }
    else p.stamina = Math.min(100, p.stamina + 20 * dt);
    p.boostFx = damp(p.boostFx, p.boost ? 1 : 0, 6, dt);
    const base = 24 * st.speed * m.speed, spd = base * (1 + p.boostFx * 0.85);
    if (p.dash) {
      p.dash.t -= dt; p.vel.copy(p.dash.dir).multiplyScalar(p.dash.speed);
      this.dashHit(p);
      if (p.dash.t <= 0) { p.dash = null; p.vel.multiplyScalar(0.3); }
    } else if (p.slam) {
      p.slam.t -= dt; p.vel.copy(p.slam.dir).multiplyScalar(150);
      const g = this.world.heightAt(p.pos.x, p.pos.z);
      if (p.pos.y <= g + 4.2 || p.slam.t <= 0) this.slamImpact();
    } else {
      want.multiplyScalar(spd);
      const k = (want.lengthSq() > 1 ? 4.2 : 2.2) * st.turn;
      p.vel.x = damp(p.vel.x, want.x, k, dt); p.vel.y = damp(p.vel.y, want.y, k, dt); p.vel.z = damp(p.vel.z, want.z, k, dt);
    }
    p.pos.addScaledVector(p.vel, dt);
    // collisions: ground, bounds, buildings
    const g = this.world.heightAt(p.pos.x, p.pos.z);
    if (p.pos.y < g + 3) { p.pos.y = g + 3; if (p.vel.y < 0) p.vel.y = 0; }
    if (p.pos.y > 190) { p.pos.y = 190; p.vel.y = Math.min(0, p.vel.y); }
    const B = WORLD.bound, dd = Math.hypot(p.pos.x, p.pos.z);
    if (dd > B) { const k = B / dd; p.pos.x *= k; p.pos.z *= k; if (!this.edgeWarn || this.time - this.edgeWarn > 4) { this.edgeWarn = this.time; this.ui.toast('The void pushes you back.', 1800); } }
    for (const s of this.world.settlements) {
      if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) > s.r + 10) continue;
      for (const h of s.houses) { const dx = p.pos.x - h.x, dz = p.pos.z - h.z, dist = Math.hypot(dx, dz); if (dist < h.r + 2 && p.pos.y < h.y + h.h) { const k = (h.r + 2) / (dist || 1); p.pos.x = h.x + dx * k; p.pos.z = h.z + dz * k; } }
    }
    // regen / timers
    p.lastHurt += dt; p.invuln = Math.max(0, p.invuln - dt);
    const reg = st.regen + m.regen; if (reg > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + reg * dt);
    p.clawCd = Math.max(0, p.clawCd - dt); p.specCd = Math.max(0, p.specCd - dt); p.fireCd -= dt;
    // inputs
    if (inp.takePress('claw')) this.useClaw();
    if (inp.takePress('special')) this.useSpecial();
    const tgtInCone = this.aimCache.target && this.aimCache.target._dist < (st.head.range || 100) * 0.95;
    const wantFire = inp.fire || (this.save.autofire && inp.touchMode && tgtInCone);
    if (wantFire && p.fireCd <= 0 && !p.dash && !p.slam) { this.firePrimary(); p.fireCd = 1 / (st.head.rate * m.rate); }
    // aura
    if (m.aura > 0) { p.auraT -= dt; if (p.auraT <= 0) { p.auraT = 0.3; this.auraTick(m.aura * 0.3 * this.dmgOut()); } }
    // shockwake
    if (m.wake > 0 && p.boost) { p.wakeT -= dt; if (p.wakeT <= 0) { p.wakeT = 0.18; this.wakeTick(); } }
    // ember trail
    if (st.fire && p.pos.y - g < 45 && p.vel.length() > 6) { p.trailT -= dt; if (p.trailT <= 0) { p.trailT = 0.22; this.fires.push({ pos: V(p.pos.x, g + 0.4, p.pos.z), t: 4, tick: 0 }); if (this.fires.length > 36) this.fires.shift(); } }
    // visual
    const sp = p.vel.length();
    const fdir = tmp.copy(p.vel).multiplyScalar(1 / Math.max(sp, 0.001));
    const wantFace = (p.fireT > 0 || sp < 4) ? this.aimCache.dir : fdir; p.fireT -= dt;
    p.facing.lerp(wantFace, 1 - Math.exp(-9 * dt)).normalize();
    const root = this.creature.root; root.position.copy(p.pos);
    const dummy = this._d || (this._d = new THREE.Object3D()); dummy.position.copy(p.pos); dummy.lookAt(tmp2.copy(p.pos).add(p.facing)); p.quat.slerp(dummy.quaternion, 1 - Math.exp(-10 * dt)); root.quaternion.copy(p.quat);
    const lat = clamp(p.vel.dot(r) / Math.max(base, 1), -1, 1);
    this.creature.update(this.time, dt, { flap: 0.8 + Math.min(1, sp / base) * 0.5, boost: p.boostFx, bank: lat * 0.6, pitch: 0 });
    this.pLight.position.copy(p.pos).addScaledVector(p.facing, -2).add(tmp3.set(0, 3, 0)); this.pLight.intensity = 55 + Math.sin(this.time * 3) * 8 + p.boostFx * 60;
    this.blob.position.set(p.pos.x, g + 0.25, p.pos.z); const hh = p.pos.y - g; this.blob.scale.setScalar(clamp(5 - hh * 0.05, 1.5, 5)); this.blob.material.opacity = clamp(0.5 - hh * 0.006, 0.08, 0.5);
    // engine trail
    if (p.boostFx > 0.3) { tmp.copy(p.pos); this.fx.glow(tmp.x + (Math.random() - 0.5) * 2, tmp.y + (Math.random() - 0.5) * 2, tmp.z + (Math.random() - 0.5) * 2, -p.vel.x * 0.1, 0, -p.vel.z * 0.1, 0.5, 2.2, 0.2, this.creature.pal.glow, 2); }
    Sound.ambient(true, this.intensity, Math.min(1, sp / (base * 1.8)));
    Sound.tick(dt, p.hp / p.maxHp, true);
  }

  dmgOut() { return this.stats.dmg * this.mods.dmg * this.dmgOutMul(); }
  dmgOutMul() { return 1; }

  // ----- aim -----
  updateAim() {
    const p = this.player, cam = this.camera.position, f = this.camF, assist = (this.input.touchMode ? 0.16 : 0.09);
    let best = null, bs = 1e9;
    for (const e of this.enemies) {
      if (!e.alive || e.type === 'heart' && false) continue;
      tmp.copy(e.c).sub(cam); const t = tmp.dot(f); if (t < 6 || t > 190) continue;
      const perp2 = tmp.lengthSq() - t * t; const tol = e.r + t * assist; if (perp2 > tol * tol) continue;
      const sc = Math.sqrt(perp2) / tol + t * 0.003 - (e.type === 'villager' ? 0 : 0.15); e._dist = tmp.copy(e.c).sub(p.pos).length();
      if (sc < bs) { bs = sc; best = e; }
    }
    const A = this.aimCache; A.target = best; this.targetEnemy = best;
    const mu = this.creature.muzzle.getWorldPosition(tmp3);
    if (best) {
      A.point.copy(best.c);
      const k = this.stats.head.kind;
      if ((k === 'bolts' || k === 'spray') && best.vel) { const t = A.point.distanceTo(mu) / (this.stats.head.speed || 100); A.point.addScaledVector(best.vel, t * 0.9); }
    } else A.point.copy(cam).addScaledVector(f, 160);
    A.dir.copy(A.point).sub(mu);
    if (A.dir.dot(f) < 2 || A.dir.lengthSq() < 16) A.dir.copy(f); A.dir.normalize();
    A.muzzle = mu.clone();
  }

  // ----- primary attacks -----
  firePrimary() {
    const p = this.player, h = this.stats.head, m = this.mods, A = this.aimCache; const mu = A.muzzle; const dmg = h.dmg * this.dmgOut(); p.fireT = 0.35;
    const col = this.creature.pal.glow;
    switch (h.kind) {
      case 'bolts': {
        const n = h.count + m.multi; const right = tmp.copy(A.dir).cross(UPV).normalize();
        for (let i = 0; i < n; i++) {
          const off = (i - (n - 1) / 2) * 0.9; const d = tmp2.copy(A.dir).addScaledVector(right, (Math.random() - 0.5) * h.spread * 2); d.normalize();
          this.spawnProj({ friendly: true, pos: mu.clone().addScaledVector(right, off), dir: d, speed: h.speed, life: h.range / h.speed, dmg, r: 1.0, pierce: m.pierce, color: col, size: 3.2 });
        }
        Sound.play('bolt'); this.fx.flash(mu, col, 12, 0.08); break;
      }
      case 'spray': {
        const n = h.count + 2 * m.multi; const right = tmp.copy(A.dir).cross(UPV).normalize(), up = tmp2.copy(right).cross(A.dir).normalize();
        for (let i = 0; i < n; i++) {
          const d = tmp3.copy(A.dir).addScaledVector(right, (Math.random() - 0.5) * h.spread * 2).addScaledVector(up, (Math.random() - 0.5) * h.spread * 2).normalize();
          this.spawnProj({ friendly: true, pos: mu.clone(), dir: d, speed: h.speed * (0.8 + Math.random() * 0.4), life: h.range / h.speed, dmg, r: 1.1, pierce: m.pierce, color: 0x9aff4a, size: 2.4, leech: h.leech, grav: 4 });
        }
        Sound.play('spray'); break;
      }
      case 'scream': {
        const arc = Math.cos(h.arc * (1 + 0.25 * m.multi)); const range = h.range * (1 + 0.2 * m.multi); let hit = 0;
        for (const e of this.enemies) { if (!e.alive) continue; tmp.copy(e.c).sub(mu); const d = tmp.length() - e.r; if (d > range) continue; if (tmp.normalize().dot(A.dir) < arc) continue; hit++; this.damageEnemy(e, dmg, { dir: A.dir, kb: 22 * this.stats.knock, stun: 0.5 }); }
        for (let i = 0; i < 5; i++) { tmp.copy(mu).addScaledVector(A.dir, 4 + i * 7); this.fx.blast(tmp, 2.5 + i * 2.2, col, 0.35 + i * 0.05, 0.9); }
        this.fx.sparks(mu, 10, col, 30, 0.5); this.shake = Math.max(this.shake, 0.25); Sound.play('scream'); break;
      }
      case 'beam': {
        const len = h.range, end = tmp.copy(mu).addScaledVector(A.dir, len); const w = 1.2 + 0.4 * m.multi; let hits = 0;
        const dm = dmg * (1 + 0.2 * m.multi);
        for (const e of this.enemies) { if (!e.alive) continue; tmp2.copy(e.c).sub(mu); const t = tmp2.dot(A.dir); if (t < 0 || t > len) continue; const perp2 = tmp2.lengthSq() - t * t; if (perp2 > (e.r + w) * (e.r + w)) continue; hits++; this.damageEnemy(e, dm, { dir: A.dir, kb: 6 }); }
        this.fx.beam(mu, end, col, 0.9 + w * 0.3, 0.25, 3.5); this.fx.beam(mu, end, 0xffffff, 0.3, 0.2, 3.5);
        const gy = this.world.heightAt(end.x, end.z); if (end.y < gy + 2) this.fx.sparks(end, 12, col, 16, 0.5);
        this.shake = Math.max(this.shake, 0.18); Sound.play('beam'); this.fx.flash(mu, col, 20, 0.15); break;
      }
    }
  }

  // ----- claw (arms) -----
  useClaw() {
    const p = this.player, a = this.stats.arms, A = this.aimCache; if (p.clawCd > 0 || p.slam || p.dash) return;
    p.clawCd = a.cd * this.mods.cdr; const dmg = a.dmg * this.dmgOut(); const col = this.creature.pal.glow;
    switch (a.kind) {
      case 'lunge': {
        const d = V().copy(A.dir); if (A.target) d.copy(A.target.c).sub(p.pos).normalize(); p.dash = { t: 0.3, dir: d, speed: a.range / 0.3 * 1.15, hit: new Set(), dmg }; Sound.play('claw'); p.fireT = 0.5; break;
      }
      case 'cleave': {
        let n = 0; for (const e of this.enemies) { if (!e.alive) continue; tmp.copy(e.c).sub(p.pos); if (tmp.length() - e.r > a.radius) continue; n++; this.damageEnemy(e, dmg, { dir: tmp.clone().normalize(), kb: 30 * this.stats.knock, stun: 0.6 }); }
        const cp = p.pos.clone(); this.fx.blast(cp, a.radius, col, 0.35, 1.3);
        for (let i = 0; i < 16; i++) { const an = i / 16 * TAU; this.fx.glow(p.pos.x + Math.cos(an) * 5, p.pos.y, p.pos.z + Math.sin(an) * 5, Math.cos(an) * 40, 0, Math.sin(an) * 40, 0.4, 3, 0.2, 0xffffff, 3); }
        this.shake = Math.max(this.shake, 0.3); Sound.play('claw'); break;
      }
      case 'drain': {
        const list = this.enemies.filter((e) => e.alive && e.pos.distanceTo(p.pos) - e.r < a.range).sort((x, y) => x.c.distanceToSquared(p.pos) - y.c.distanceToSquared(p.pos)).slice(0, a.targets + this.mods.multi);
        let heal = 0; for (const e of list) { this.fx.arc(p.pos.clone(), e.c.clone(), 0xff2a3a, 0.35); heal += this.damageEnemy(e, dmg, { dir: tmp.copy(e.c).sub(p.pos).normalize(), kb: 6 }) * a.heal; }
        if (heal > 0) this.heal(heal); Sound.play('drain'); break;
      }
      case 'slam': {
        const g = this.world.heightAt(p.pos.x, p.pos.z); const d = V(A.dir.x * 0.25, -1, A.dir.z * 0.25).normalize();
        p.slam = { t: 1.4, dir: d, dmg }; Sound.play('claw'); if (p.pos.y - g < 8) this.slamImpact(); break;
      }
    }
  }
  dashHit(p) {
    for (const e of this.enemies) {
      if (!e.alive || p.dash.hit.has(e)) continue; if (e.pos.distanceTo(p.pos) > e.r + 5.5 && e.c.distanceTo(p.pos) > e.r + 5.5) continue;
      p.dash.hit.add(e); this.damageEnemy(e, p.dash.dmg, { dir: p.dash.dir, kb: 18 * this.stats.knock, stun: 0.5 }); this.fx.sparks(e.c, 6, 0xff3040, 24, 0.4);
    }
    if (Math.random() < 0.7) this.fx.glow(p.pos.x, p.pos.y, p.pos.z, 0, 0, 0, 0.35, 4, 0.2, this.creature.pal.glow, 1);
  }
  slamImpact() {
    const p = this.player, a = this.stats.arms, dmg = (p.slam?.dmg) || a.dmg * this.dmgOut(); p.slam = null; p.vel.set(0, 6, 0);
    const g = this.world.heightAt(p.pos.x, p.pos.z); p.pos.y = Math.max(p.pos.y, g + 3.2);
    const c = V(p.pos.x, g + 1, p.pos.z);
    for (const e of this.enemies) { if (!e.alive) continue; const d = e.pos.distanceTo(c) - e.r; if (d > a.radius) continue; this.damageEnemy(e, dmg * (1 - 0.4 * d / a.radius), { dir: tmp.copy(e.pos).sub(c).setY(0.3).normalize(), kb: 34, stun: 1.4 }); }
    this.fx.explosion(c, a.radius, this.creature.pal.glow); this.fx.blast(c, a.radius * 1.3, 0xffffff, 0.5, 0.7); this.shake = 0.9; this.hitStop = 0.08; Sound.play('slam');
    for (let i = 0; i < 24; i++) { const an = Math.random() * TAU, s = 10 + Math.random() * 24; this.fx.dark(c.x, c.y, c.z, Math.cos(an) * s, 6 + Math.random() * 14, Math.sin(an) * s, 1.4, 2.4, 5, 0x1a1210, 1.2, 14); }
    p.invuln = 0.3;
  }

  // ----- special (organ) -----
  useSpecial() {
    const p = this.player, o = this.stats.organ, A = this.aimCache; if (p.specCd > 0) return;
    p.specCd = o.cd * this.mods.cdr; const dmg = (o.dmg || 0) * this.dmgOut(); const col = this.creature.pal.glow;
    switch (o.kind) {
      case 'quills': {
        const n = o.count + 3 * this.mods.multi; const cands = this.enemies.filter((e) => e.alive && e.pos.distanceTo(p.pos) < 160).sort((a, b) => a.pos.distanceToSquared(p.pos) - b.pos.distanceToSquared(p.pos));
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * TAU, d = V(Math.cos(ang), 0.6 + Math.random() * 0.4, Math.sin(ang)).normalize();
          this.spawnProj({ friendly: true, pos: p.pos.clone().addScaledVector(d, 2), dir: d, speed: 70, life: 3.5, dmg, r: 1.0, pierce: this.mods.pierce, color: col, size: 2.6, homing: cands.length ? cands[i % Math.min(cands.length, 6)] : null, turn: 6 });
        }
        Sound.play('special'); this.fx.blast(p.pos, 8, col, 0.3); break;
      }
      case 'pulse': {
        for (const e of this.enemies) { if (!e.alive) continue; const d = e.pos.distanceTo(p.pos) - e.r; if (d > o.radius) continue; this.damageEnemy(e, dmg, { dir: tmp.copy(e.pos).sub(p.pos).normalize(), kb: 14, stun: o.stun, fear: 5 }); }
        this.fx.blast(p.pos, o.radius, col, 0.8, 1.2); this.fx.blast(p.pos, o.radius * 0.6, 0x000000, 0.6, 0); this.fx.flash(p.pos, col, 40, 0.4); this.shake = 0.6; Sound.play('pulse');
        this.gfx.u.uChroma.value = 1; break;
      }
      case 'brood': {
        for (let i = 0; i < o.count + this.mods.multi; i++) { const a = i / 3 * TAU; const e = this.spawnEnemy('minion', p.pos.x + Math.cos(a) * 4, p.pos.z + Math.sin(a) * 4, { y: p.pos.y + 2, life: o.time }); e.friendly = true; }
        Sound.play('special'); this.fx.blast(p.pos, 6, col, 0.4); break;
      }
      case 'storm': {
        let from = A.target || this.nearestEnemy(p.pos, o.range); if (!from) { this.ui.toast('No prey in range', 900); p.specCd = 0.5; return; }
        const hit = new Set(); let prev = p.pos.clone().add(V(0, 1, 0)), d = dmg; const jumps = o.jumps + this.mods.multi * 2;
        for (let i = 0; i < jumps && from; i++) {
          hit.add(from); this.fx.arc(prev, from.c.clone(), 0xbfd8ff, 0.3); this.damageEnemy(from, d, { kb: 4, noThunder: true, stun: 0.4 }); this.fx.flash(from.c, 0xbfd8ff, 14, 0.12); prev = from.c.clone(); d *= 0.88;
          let nx = null, nd = 36 * 36; for (const e of this.enemies) { if (!e.alive || hit.has(e)) continue; const dd = e.c.distanceToSquared(prev); if (dd < nd) { nd = dd; nx = e; } } from = nx;
        }
        Sound.play('zap'); this.shake = 0.3; break;
      }
    }
  }
  nearestEnemy(pos, range) { let b = null, bd = range * range; for (const e of this.enemies) { if (!e.alive) continue; const d = e.pos.distanceToSquared(pos); if (d < bd) { bd = d; b = e; } } return b; }
  auraTick(d) { const p = this.player; for (const e of this.enemies) if (e.alive && e.pos.distanceTo(p.pos) < 16 + e.r) this.damageEnemy(e, d, { quiet: true }); for (let i = 0; i < 8; i++) { const a = Math.random() * TAU; this.fx.glow(p.pos.x + Math.cos(a) * 15, p.pos.y - 1, p.pos.z + Math.sin(a) * 15, 0, 3, 0, 0.7, 1.6, 0.1, 0xff2040, 1); } }
  wakeTick() { const p = this.player; for (const e of this.enemies) if (e.alive && e.c.distanceTo(p.pos) < 16 + e.r) { this.fx.arc(p.pos.clone(), e.c.clone(), 0xbfd8ff, 0.2); this.damageEnemy(e, 10 * this.mods.wake * this.dmgOut(), { quiet: true, noThunder: true }); } }
  heal(a) { const p = this.player; p.hp = Math.min(p.maxHp, p.hp + a); }

  // ======================= DAMAGE =======================
  damageEnemy(e, amount, o = {}) {
    if (!e.alive) return 0;
    const m = this.mods; if (e.type === 'boss' && e.shield) amount *= 0.25;
    e.hp -= amount; e.hitPop = 0.12;
    if (o.dir && o.kb && !e.static && e.type !== 'boss') e.vel.addScaledVector(o.dir, o.kb / (e.type === 'zealot' ? 2 : 1));
    if (o.stun) e.stun = Math.max(e.stun, o.stun * (e.type === 'boss' ? 0 : 1)); if (o.fear) e.fear = Math.max(e.fear, o.fear);
    if (m.slow > 0 && !o.quiet) { e.slowT = 2; e.slow = Math.min(0.6, m.slow); }
    if (this.stats.poison > 0 && !o.noPoison) { e.poT = 3; e.poDps = Math.max(e.poDps, amount * this.stats.poison / 3); }
    if (!o.quiet) { this.ui.hitMarker(e.hp <= 0); Sound.play('hit', 1); this.fx.sparks(e.c, 3, e.type === 'villager' ? 0xaa1020 : 0xffd890, 10, 0.3, 1); if (e.type === 'villager' || e.type === 'militia') this.fx.gore(e.c, 4, o.dir, 0.5); }
    if (m.thunder > 0 && !o.noThunder && Math.random() < m.thunder) this.chainFrom(e, amount * 0.6, 3);
    if (e.hp <= 0) this.killEnemy(e);
    if (o.leech) this.heal(amount * o.leech);
    return amount;
  }
  chainFrom(src, dmg, n) {
    let from = src, hit = new Set([src]);
    for (let i = 0; i < n; i++) { let nx = null, nd = 28 * 28; for (const e of this.enemies) { if (!e.alive || hit.has(e)) continue; const d = e.c.distanceToSquared(from.c); if (d < nd) { nd = d; nx = e; } } if (!nx) break; this.fx.arc(from.c.clone(), nx.c.clone(), 0xbfd8ff, 0.2); hit.add(nx); this.damageEnemy(nx, dmg, { noThunder: true, quiet: true }); from = nx; dmg *= 0.8; }
  }
  killEnemy(e) {
    if (!e.alive) return; e.alive = false; const d = e.def, p = this.player;
    this.scene.remove(e.mesh);
    if (e.friendly) { this.fx.sparks(e.c, 8, 0xaa55ff, 12, 0.4); return; }
    this.killsTotal++; if (this.kills[e.type] !== undefined) this.kills[e.type]++; this.essenceRun += d.ess;
    this.addXp(d.xp);
    this.fx.gore(e.c, e.type === 'villager' ? 12 : 22, null, e.type === 'boss' ? 4 : e.type === 'tower' || e.type === 'zealot' ? 1.8 : 1);
    if (e.type === 'tower' || e.type === 'heart' || e.type === 'boss') this.fx.explosion(e.c, e.type === 'boss' ? 40 : 14, e.type === 'villager' ? 0xaa1020 : 0xffcf70);
    if (e.type === 'wisp') this.fx.explosion(e.c, 5, 0x9ad0ff);
    Sound.play(e.type === 'tower' || e.type === 'heart' ? 'boom' : 'kill'); if (e.type === 'villager' && Math.random() < 0.5) Sound.play('scare');
    for (let i = 0; i < d.drop; i++) this.dropOrb(e.c, e.type === 'villager' || e.type === 'militia' ? 4 : 6);
    if (this.mods.killHeal) this.heal(this.mods.killHeal);
    if (this.mods.explode > 0 && e.type !== 'boss') { const dm = this.mods.explode * this.dmgOut(); for (const o of this.enemies) if (o.alive && o.pos.distanceTo(e.pos) < 10 + o.r) this.damageEnemy(o, dm, { quiet: true, noThunder: true }); this.fx.explosion(e.c, 8, 0xff3a2a); }
    if (navigator.vibrate && (e.type === 'tower' || e.type === 'heart')) try { navigator.vibrate(60); } catch (_) {}
    if (e.type === 'heart') this.onHeartDestroyed(e);
    if (e.type === 'boss') this.onBossDead(e);
  }
  hurtPlayer(amount, srcPos, o = {}) {
    const p = this.player; if (this.state !== 'run' || p.invuln > 0 || p.slam) return;
    let a = amount * this.dmgMul * this.stats.armor * this.mods.armor;
    if (p.boost && this.stats.boostDR) a *= 1 - this.stats.boostDR; if (p.dash) a *= 0.2;
    p.hp -= a; p.lastHurt = 0; this.ui.hurt(a / p.maxHp, srcPos, this);
    this.gfx.u.uHurt.value = Math.min(1, this.gfx.u.uHurt.value + 0.45 + a / p.maxHp); this.shake = Math.max(this.shake, 0.4 + a / p.maxHp);
    this.fx.gore(p.pos, 6, null, 0.8); Sound.play('hurt'); if (navigator.vibrate) try { navigator.vibrate(a > 12 ? 70 : 35); } catch (_) {}
  }
  onPlayerDeath() {
    const p = this.player;
    if (this.stats.undying && !p.revived) {
      p.revived = true; p.hp = p.maxHp * 0.5; p.invuln = 2.5; this.fx.explosion(p.pos, 30, this.creature.pal.glow); this.shake = 1;
      for (const e of this.enemies) if (e.alive && e.pos.distanceTo(p.pos) < 40) this.damageEnemy(e, 80 * this.dmgOut(), { dir: tmp.copy(e.pos).sub(p.pos).normalize(), kb: 30, stun: 2 });
      this.ui.toast('THE HUSK RISES AGAIN', 2500); Sound.play('roar'); return;
    }
    this.endRun(false);
  }

  // ======================= PROJECTILES =======================
  spawnProj(o) {
    let pr = this.projPool.pop();
    if (!pr) { const mat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); pr = { spr: new THREE.Sprite(mat), pos: V(), vel: V(), hit: [] }; }
    pr.friendly = !!o.friendly; pr.pos.copy(o.pos); pr.vel.copy(o.dir).multiplyScalar(o.speed); pr.life = o.life; pr.dmg = o.dmg; pr.r = o.r; pr.pierce = o.pierce || 0; pr.hit.length = 0; pr.homing = o.homing || null; pr.turn = o.turn || 0;
    pr.leech = o.leech || 0; pr.grav = o.grav || 0; pr.speed = o.speed; pr.color = o.color; pr.size = o.size || 3; pr.kind = o.kind || 'bolt';
    pr.spr.material.color.set(o.color).multiplyScalar(o.bright || 2.2); pr.spr.scale.setScalar(pr.size); pr.spr.position.copy(pr.pos); this.scene.add(pr.spr); this.projs.push(pr);
    return pr;
  }
  freeProj(i) { const pr = this.projs[i]; this.scene.remove(pr.spr); this.projPool.push(pr); this.projs[i] = this.projs[this.projs.length - 1]; this.projs.pop(); }
  updateProjectiles(dt) {
    const p = this.player;
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const pr = this.projs[i]; pr.life -= dt; if (pr.life <= 0) { this.freeProj(i); continue; }
      if (pr.homing) { if (!pr.homing.alive) pr.homing = null; else { tmp.copy(pr.homing.c).sub(pr.pos).normalize().multiplyScalar(pr.speed); pr.vel.lerp(tmp, 1 - Math.exp(-pr.turn * dt)); } }
      if (pr.turn && pr.homing === null && !pr.friendly) { tmp.copy(p.pos).sub(pr.pos).normalize().multiplyScalar(pr.speed); pr.vel.lerp(tmp, 1 - Math.exp(-pr.turn * dt)); }
      if (pr.grav) pr.vel.y -= pr.grav * dt;
      const steps = pr.speed * dt > pr.r * 1.5 ? 2 : 1; let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        pr.pos.addScaledVector(pr.vel, dt / steps);
        if (pr.friendly) {
          for (const e of this.enemies) {
            if (!e.alive || pr.hit.includes(e)) continue; const rr = e.r + pr.r; if (e.c.distanceToSquared(pr.pos) > rr * rr) continue;
            pr.hit.push(e); this.damageEnemy(e, pr.dmg, { dir: tmp.copy(pr.vel).normalize(), kb: 3 * this.stats.knock, leech: pr.leech });
            if (pr.hit.length > pr.pierce) { dead = true; break; }
          }
        } else {
          const rr = pr.r + p.r; if (p.pos.distanceToSquared(pr.pos) < rr * rr) { this.hurtPlayer(pr.dmg, pr.pos); this.fx.sparks(pr.pos, 8, pr.color, 14, 0.4); dead = true; }
        }
        const gy = this.world.heightAt(pr.pos.x, pr.pos.z); if (pr.pos.y < gy + 0.3) { this.fx.sparks(pr.pos, 4, pr.color, 10, 0.4, 1); dead = true; }
      }
      if (dead) { this.freeProj(i); continue; }
      pr.spr.position.copy(pr.pos);
      if (Math.random() < 0.6) this.fx.glow(pr.pos.x, pr.pos.y, pr.pos.z, 0, 0, 0, 0.3, pr.size * 0.5, 0.1, pr.color, 3);
    }
  }

  // ======================= PICKUPS =======================
  dropOrb(pos, spread) {
    let o = this.orbPool.pop(); if (!o) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff2030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); m.material.color.multiplyScalar(2.2); m.scale.setScalar(2.2); o = { spr: m, pos: V(), vel: V() }; }
    o.pos.copy(pos); o.vel.set((Math.random() - 0.5) * spread * 2, 4 + Math.random() * 5, (Math.random() - 0.5) * spread * 2); o.t = 0; o.val = 3; o.spr.position.copy(o.pos); this.scene.add(o.spr); this.orbs.push(o);
    if (this.orbs.length > 120) { const x = this.orbs.shift(); this.scene.remove(x.spr); this.orbPool.push(x); }
  }
  updateOrbs(dt) {
    const p = this.player, R = 14 * this.mods.pickup;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i]; o.t += dt; const d = o.pos.distanceTo(p.pos);
      if (d < R && o.t > 0.35) { tmp.copy(p.pos).sub(o.pos).normalize(); o.vel.addScaledVector(tmp, (90 + (R - d) * 8) * dt); o.vel.multiplyScalar(Math.exp(-2 * dt)); }
      else { o.vel.y -= 16 * dt; o.vel.multiplyScalar(Math.exp(-1.5 * dt)); const g = this.world.heightAt(o.pos.x, o.pos.z) + 0.8; if (o.pos.y < g) { o.pos.y = g; o.vel.y = Math.abs(o.vel.y) * 0.3; } }
      o.pos.addScaledVector(o.vel, dt); o.spr.position.copy(o.pos); o.spr.scale.setScalar(2 + Math.sin(this.time * 6 + i) * 0.3);
      if (d < p.r + 1.2) { this.heal(o.val); this.addXp(1); this.scene.remove(o.spr); this.orbPool.push(o); this.orbs[i] = this.orbs[this.orbs.length - 1]; this.orbs.pop(); if (Math.random() < 0.4) Sound.play('pickup'); }
    }
  }
  updateFires(dt) {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t -= dt; if (f.t <= 0) { this.fires.splice(i, 1); continue; }
      if (Math.random() < 0.5) this.fx.glow(f.pos.x + (Math.random() - 0.5) * 6, f.pos.y + 0.5, f.pos.z + (Math.random() - 0.5) * 6, 0, 6 + Math.random() * 6, 0, 0.7, 2.6, 0.2, 0xff6a1a, 1.5);
      f.tick -= dt; if (f.tick <= 0) { f.tick = 0.4; for (const e of this.enemies) if (e.alive && !e.flying && Math.hypot(e.pos.x - f.pos.x, e.pos.z - f.pos.z) < 6) this.damageEnemy(e, 12 * this.dmgOut() * 0.4, { quiet: true, noThunder: true }); }
    }
  }

  // ======================= XP / MUTATIONS =======================
  addXp(v) { const p = this.player; p.xp += v * this.mods.xp; while (p.xp >= p.xpNeed) { p.xp -= p.xpNeed; p.level++; p.xpNeed = this.xpNeeded(p.level); this.pendingLevels++; } }
  rollChoices(n) {
    const pool = MUTATIONS.filter((m) => (this.mutStacks[m.id] || 0) < m.max); const out = [];
    const w = (m) => (m.rarity === 0 ? 10 : m.rarity === 1 ? 5 : 2);
    while (out.length < n && pool.length) { const tot = pool.reduce((s, m) => s + w(m), 0); let r = Math.random() * tot, k = 0; for (; k < pool.length; k++) { r -= w(pool[k]); if (r <= 0) break; } out.push(pool.splice(Math.min(k, pool.length - 1), 1)[0]); }
    return out;
  }
  openLevelUp() { this.state = 'levelup'; this.pendingLevels--; Sound.play('level'); this.levelChoices = this.rollChoices(3); this.ui.showLevelUp(this, this.levelChoices); }
  rerollLevelUp() { const p = this.player; if (p.rerolls <= 0) return; p.rerolls--; this.levelChoices = this.rollChoices(3); this.ui.showLevelUp(this, this.levelChoices); }
  applyMutation(m, silent) {
    if (!m) return; this.mutStacks[m.id] = (this.mutStacks[m.id] || 0) + 1; this.mutList.push(m);
    const p = this.player; m.apply(this.mods, { heal: (a) => { p.hp = Math.min(p.maxHp + 1000, p.hp + a); } });
    const old = p.maxHp; p.maxHp = this.calcMaxHp(); if (p.maxHp > old) p.hp += p.maxHp - old; p.hp = Math.min(p.hp, p.maxHp);
  }
  pickMutation(m) { this.applyMutation(m); this.state = 'run'; this.ui.hideLevelUp(); Sound.play('ui'); this.input.reset(); }

  // ======================= ENEMY AI =======================
  updateEnemies(dt, ending = false) {
    const p = this.player, t = this.time, stealth = this.stats.stealth;
    let near = 0;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]; if (!e.alive) { this.enemies.splice(i, 1); continue; }
      const dist = e.pos.distanceTo(p.pos);
      e.mesh.visible = dist < 420;
      if (!ending && dist < 330) { this.aiEnemy(e, dt, dist, stealth); if (dist < 140) near++; }
      e.hitPop = Math.max(0, e.hitPop - dt);
      this.finishEnemy(e, dt, t);
    }
    this.intensity = damp(this.intensity, clamp(near / 14, 0, 1) + (this.boss ? 0.5 : 0), 1.5, dt);
    for (let i = this.minions.length - 1; i >= 0; i--) { if (!this.minions[i].alive) this.minions.splice(i, 1); }
  }
  finishEnemy(e, dt, t) {
    // physics: ground units follow terrain, knockback decay, status effects
    e.pos.addScaledVector(e.vel, dt); e.vel.multiplyScalar(Math.exp(-4 * dt));
    if (!e.flying && e.type !== 'tower') e.pos.y = this.world.heightAt(e.pos.x, e.pos.z);
    if (e.type === 'tower') e.pos.y = this.world.heightAt(e.pos.x, e.pos.z);
    e.c.set(e.pos.x, e.pos.y + (e.def.h || 0) * (e.type === 'tower' ? 1.0 : 0.6), e.pos.z);
    if (e.type === 'tower') e.c.y = e.pos.y + 11;
    if (e.poT > 0) { e.poT -= dt; this.damageEnemy(e, e.poDps * dt, { quiet: true, noThunder: true, noPoison: true }); if (Math.random() < 0.1) this.fx.glow(e.c.x, e.c.y + 1, e.c.z, 0, 2, 0, 0.5, 1.2, 0.1, 0x6dff3a, 1); }
    if (e.slowT > 0) e.slowT -= dt; e.stun = Math.max(0, e.stun - dt); e.fear = Math.max(0, e.fear - dt);
    e.mesh.position.copy(e.pos);
    const sc = (e.pop || 1) * (1 + e.hitPop * 1.5); if (e.type !== 'heart') e.mesh.scale.setScalar(sc);
    animateEnemyMesh(e, t, dt);
    if (e.life) { e.life -= dt; if (e.life <= 0) this.killEnemy(e); }
  }
  moveToward(e, tx, tz, speed, dt) {
    const dx = tx - e.pos.x, dz = tz - e.pos.z, d = Math.hypot(dx, dz) || 1; const s = speed * (e.slowT > 0 ? 1 - e.slow : 1);
    e.pos.x += dx / d * s * dt; e.pos.z += dz / d * s * dt; e.mesh.rotation.y = Math.atan2(dx, dz);
  }
  shootAt(e, speed, dmg, o = {}) {
    const p = this.player; const from = o.from || e.c.clone(); const t = from.distanceTo(p.pos) / speed;
    const aim = tmp.copy(p.pos).addScaledVector(p.vel, t * (o.lead ?? 0.65)); aim.x += (Math.random() - 0.5) * (o.err ?? 3); aim.y += (Math.random() - 0.5) * (o.err ?? 3); aim.z += (Math.random() - 0.5) * (o.err ?? 3);
    const d = tmp2.copy(aim).sub(from).normalize();
    this.spawnProj({ friendly: false, pos: from, dir: d, speed, life: o.life || 5, dmg, r: o.r || 1.0, color: o.color || ENEMY_LIGHT, size: o.size || 3, turn: o.turn || 0, bright: 2.0 });
  }
  aiEnemy(e, dt, dist, stealth) {
    const p = this.player, dm = this.dmgMul, slow = e.slowT > 0 ? 1 - e.slow : 1;
    e.t += dt;
    if (e.stun > 0) return;
    switch (e.type) {
      case 'villager': {
        const scared = e.fear > 0 || dist < 70 * stealth || e.state === 'flee';
        if (scared) {
          if (e.state !== 'flee') { e.state = 'flee'; if (Math.random() < 0.5) Sound.play('scare'); }
          tmp.set(e.pos.x - p.pos.x, 0, e.pos.z - p.pos.z).normalize(); if (e.fear > 0 || dist < 90) this.moveToward(e, e.pos.x + tmp.x * 30 + Math.sin(e.seed + e.t * 2) * 8, e.pos.z + tmp.z * 30, 10, dt); if (dist > 160 && e.fear <= 0) e.state = 'idle';
        } else { e.wanderT -= dt; if (e.wanderT <= 0) { e.wanderT = 2 + Math.random() * 4; e.wdir.set(e.home.x + (Math.random() - 0.5) * 50, 0, e.home.z + (Math.random() - 0.5) * 50); } this.moveToward(e, e.wdir.x, e.wdir.z, 2.5, dt); }
        break;
      }
      case 'militia': case 'zealot': {
        const z = e.type === 'zealot', sight = (z ? 150 : 120) * stealth;
        if (e.state === 'idle' && (dist < sight || e.settlement?.alarm)) { e.state = 'alert'; if (e.settlement) e.settlement.alarm = true; }
        if (e.fear > 0) { tmp.set(e.pos.x - p.pos.x, 0, e.pos.z - p.pos.z).normalize(); this.moveToward(e, e.pos.x + tmp.x * 20, e.pos.z + tmp.z * 20, 9, dt); break; }
        if (e.state === 'alert') {
          const want = z ? 50 : 60;
          if (dist > want + 10) this.moveToward(e, p.pos.x, p.pos.z, (z ? 6.5 : 8) * slow, dt); else if (dist < want - 15) { this.moveToward(e, e.pos.x + (e.pos.x - p.pos.x), e.pos.z + (e.pos.z - p.pos.z), 6 * slow, dt); }
          e.mesh.rotation.y = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
          e.cd -= dt * slow; if (e.cd <= 0 && dist < 130) {
            if (z) { for (let k = -1; k <= 1; k++) { this.shootAt(e, 50, e.def.dmg, { err: 2 + Math.abs(k) * 7, size: 4, r: 1.3 }); } e.cd = 3.4 / (1 + 0.1 * this.dread); }
            else { this.shootAt(e, 62, e.def.dmg, { err: 3 }); e.cd = 2.4 + Math.random(); }
          }
        } else { e.wanderT -= dt; if (e.wanderT <= 0) { e.wanderT = 3 + Math.random() * 4; e.wdir.set(e.home.x + (Math.random() - 0.5) * 30, 0, e.home.z + (Math.random() - 0.5) * 30); } this.moveToward(e, e.wdir.x, e.wdir.z, 2, dt); }
        break;
      }
      case 'tower': {
        const range = 135 * stealth;
        if (e.state === 'idle' && dist < range) { e.state = 'charge'; e.charge = 0; Sound.play('tower'); }
        if (e.state === 'charge') {
          if (dist > range * 1.15) { e.state = 'idle'; break; }
          e.charge += dt; const top = e.c; const k = e.charge / 1.5;
          this.fx.beam(top.clone(), tmp.copy(p.pos), 0xffd890, 0.08 + k * 0.5, 0.05, 1 + k);
          if (e.charge >= 1.5) { this.fx.flash(top, 0xffe7a0, 25, 0.2); this.shootAt(e, 170, e.def.dmg, { lead: 0.9, err: 0.5, size: 6, r: 1.6, life: 2 }); Sound.play('towerfire'); e.state = 'cool'; e.cd = 2.6 + Math.random(); }
          const lens = e.mesh.userData.lens; if (lens) lens.scale.setScalar(9 + k * 8);
        } else if (e.state === 'cool') { e.cd -= dt; const lens = e.mesh.userData.lens; if (lens) lens.scale.setScalar(9); if (e.cd <= 0) e.state = 'idle'; }
        break;
      }
      case 'wisp': {
        const want = 28; e.state = 'hunt';
        if (e.fear > 0) { tmp.copy(e.pos).sub(p.pos).normalize(); e.pos.addScaledVector(tmp, 12 * dt); break; }
        const ang = e.seed + e.t * 0.7; tmp.set(p.pos.x + Math.cos(ang) * want, p.pos.y + 6 + Math.sin(e.seed + e.t * 0.5) * 10, p.pos.z + Math.sin(ang) * want);
        tmp.sub(e.pos); const l = tmp.length(); tmp.multiplyScalar(1 / Math.max(l, 0.01)); const sp = (l > 60 ? 28 : 15) * slow; e.pos.addScaledVector(tmp, sp * dt);
        e.pos.y = Math.max(e.pos.y, this.world.heightAt(e.pos.x, e.pos.z) + 3);
        e.cd -= dt * slow; if (e.cd <= 0 && dist < 90) { this.shootAt(e, 46, e.def.dmg, { err: 2, color: 0xaadcff, size: 3.4 }); e.cd = 2.6 + Math.random(); }
        if (dist < 7) { this.hurtPlayer(10, e.pos); e.hp = 0; this.fx.sparks(e.pos, 10, 0x9ad0ff, 20, 0.5); this.killEnemy(e); }
        break;
      }
      case 'heart': {
        const frac = e.hp / e.maxHp; const step = Math.floor((1 - frac) * 4);
        if (step > (e.guardStep || 0)) { e.guardStep = step; for (let i = 0; i < 2; i++) this.spawnEnemy('wisp', e.pos.x + (Math.random() - 0.5) * 8, e.pos.z + (Math.random() - 0.5) * 8, { y: e.pos.y + 6 }).state = 'hunt'; this.ui.toast('The Heartlantern spawns guardians!', 1400); }
        if (dist < 260 && Math.random() < dt * 4) this.fx.glow(e.pos.x + (Math.random() - 0.5) * 3, e.pos.y + (Math.random() - 0.5) * 3, e.pos.z + (Math.random() - 0.5) * 3, 0, 6, 0, 1, 1.8, 0.1, 0xffcf70, 1);
        break;
      }
      case 'boss': this.aiBoss(e, dt, dist); break;
    }
  }
  updateMinions(dt) {
    const p = this.player;
    for (const m of this.minions) {
      if (!m.alive) continue; m.t += dt; m.life -= dt; let tgt = null, bd = 100 * 100;
      for (const e of this.enemies) { if (!e.alive || e.type === 'heart' && false) continue; const d = e.c.distanceToSquared(m.pos); if (d < bd) { bd = d; tgt = e; } }
      const goal = tgt ? tgt.c : tmp3.copy(p.pos).add(V(Math.cos(m.seed + m.t) * 8, 4, Math.sin(m.seed + m.t) * 8));
      tmp.copy(goal).sub(m.pos); const l = tmp.length(); tmp.multiplyScalar(1 / Math.max(l, 0.01)); m.pos.addScaledVector(tmp, (tgt ? 38 : 30) * dt); m.mesh.rotation.y = Math.atan2(tmp.x, tmp.z);
      m.cd -= dt; if (tgt && l < tgt.r + 2.5 && m.cd <= 0) { m.cd = 0.45; this.damageEnemy(tgt, 9 * this.dmgOut(), { quiet: true, kb: 3, dir: tmp.clone() }); this.fx.sparks(tgt.c, 2, 0xaa55ff, 8, 0.3); }
      m.mesh.position.copy(m.pos); m.c.copy(m.pos); animateEnemyMesh(m, this.time, dt);
      if (m.life <= 0) { m.alive = false; this.scene.remove(m.mesh); }
    }
  }

  // ======================= DIRECTOR =======================
  updateDirector(dt) {
    const p = this.player; this.threat = 1 + this.runTime / 55 + this.conquered * 0.7;
    this.spawnT -= dt;
    const wispCount = this.enemies.reduce((n, e) => n + (e.alive && e.type === 'wisp' ? 1 : 0), 0), cap = Math.min(14, 2 + Math.floor(this.threat * 1.4));
    if (this.spawnT <= 0 && this.phase === 'hunt') {
      this.spawnT = Math.max(3.5, 12 - this.threat * 1.3);
      if (wispCount < cap) { const n = 1 + Math.floor(this.threat / 3.5); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, d = 110 + Math.random() * 40, x = p.pos.x + Math.cos(a) * d, z = p.pos.z + Math.sin(a) * d; this.spawnEnemy('wisp', x, z, { y: this.world.heightAt(x, z) + 25 + Math.random() * 35 }); } }
    }
    this.zealT -= dt;
    if (this.zealT <= 0 && this.phase === 'hunt' && this.threat >= 3) {
      this.zealT = Math.max(18, 45 - this.threat * 3); const zc = this.enemies.reduce((n, e) => n + (e.alive && e.type === 'zealot' ? 1 : 0), 0);
      if (zc < 3 + this.dread) { const a = Math.random() * TAU, d = 130, x = clamp(p.pos.x + Math.cos(a) * d, -600, 600), z = clamp(p.pos.z + Math.sin(a) * d, -600, 600); const z1 = this.spawnEnemy('zealot', x, z); z1.state = 'alert'; z1.home.set(x, 0, z); }
    }
    this.world.setDread(this.boss ? damp(this.world.skyMat.uniforms.uDread.value, 1, 0.5, dt) : this.world.skyMat.uniforms.uDread.value);
    this.gfx.u.uDread.value = this.world.skyMat.uniforms.uDread.value;
  }
  onHeartDestroyed(e) {
    const s = e.settlement; if (!s) return; this.conquered++; this.world.conquer(s.id); this.essenceRun += 0;
    this.ui.toast(`${s.name.toUpperCase()} HAS FALLEN`, 3500); Sound.play('conquer'); this.shake = 1; this.gfx.u.uFlash.value = 0.5;
    for (const o of this.enemies) if (o.alive && o.settlement === s && o !== e) { if (o.type === 'tower') { this.damageEnemy(o, 9999, { quiet: true }); } else if (o.type === 'villager' || o.type === 'militia' || o.type === 'zealot') o.fear = 6; }
    if (this.conquered >= this.world.settlements.length) this.startBoss();
  }

  // ======================= BOSS =======================
  startBoss() {
    this.phase = 'boss'; this.ui.toast('THE RADIANT WARDEN DESCENDS', 4000); Sound.play('roar'); this.shake = 1;
    const b = this.spawnEnemy('boss', 0, 0, { y: this.world.heightAt(0, 0) + 90 }); b.flying = true; b.hp = b.maxHp = ENEMY.boss.hp * this.hpMul; b.bossT = { volley: 3, ring: 8, beam: 14, summon: 12, ang: 0 }; b.beamState = null; this.boss = b;
    // clear stragglers
    for (const e of this.enemies) if (e.alive && e.type === 'wisp') e.fear = 3;
  }
  aiBoss(e, dt, dist) {
    const p = this.player, f = e.hp / e.maxHp, ph = f > 0.66 ? 1 : f > 0.33 ? 2 : 3, B = e.bossT; e.phase = ph;
    // hover around player at distance
    e.state = 'boss'; B.ang += dt * (0.25 + ph * 0.05);
    const tx = p.pos.x + Math.cos(B.ang) * 75, tz = p.pos.z + Math.sin(B.ang) * 75, ty = Math.max(p.pos.y + 8, this.world.heightAt(tx, tz) + 38);
    tmp.set(tx, ty, tz).sub(e.pos); e.pos.addScaledVector(tmp, Math.min(1, dt * 0.7));
    e.mesh.rotation.y = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
    e.shield = e.beamState === 'fire' ? false : false;
    B.volley -= dt; B.ring -= dt; B.summon -= dt; B.beam -= dt;
    if (B.volley <= 0) { B.volley = (ph === 3 ? 1.5 : 2.3); for (let k = -2; k <= 2; k++) { const from = e.c.clone(); this.shootAt(e, 62, 9, { from, err: 0, size: 5, r: 1.5, lead: 0.5 }); const pr = this.projs[this.projs.length - 1]; pr.vel.applyAxisAngle(UPV, k * 0.13); } Sound.play('towerfire'); }
    if (B.ring <= 0) { B.ring = ph === 3 ? 4.5 : 7; const n = 28; const hole = Math.random() * n | 0; for (let i = 0; i < n; i++) { if (ph > 1 && Math.abs(i - hole) < 1) continue; const a = i / n * TAU, d = V(Math.cos(a), 0, Math.sin(a)); this.spawnProj({ friendly: false, pos: e.c.clone().addScaledVector(d, 9), dir: d, speed: 36, life: 6, dmg: 10, r: 1.6, color: 0xffd070, size: 6, bright: 2.2 }); } this.fx.blast(e.c, 14, 0xffd070, 0.5); Sound.play('boom'); }
    if (ph >= 2 && B.summon <= 0) { B.summon = 15; for (let i = 0; i < 3; i++) this.spawnEnemy('wisp', e.pos.x + (Math.random() - 0.5) * 20, e.pos.z + (Math.random() - 0.5) * 20, { y: e.pos.y }); this.ui.toast('The Warden calls its light', 1500); }
    // sweeping twin beams
    if (ph >= 2) {
      if (!e.beamState && B.beam <= 0) { e.beamState = 'tele'; e.beamT = 1.3; e.beamA = Math.atan2(p.pos.z - e.pos.z, p.pos.x - e.pos.x) - 1.2; Sound.play('tower'); }
      if (e.beamState) {
        e.beamT -= dt; const fire = e.beamState === 'fire';
        if (fire) e.beamA += dt * 0.95 * (ph === 3 ? 1.3 : 1); const origin = e.c.clone();
        for (let k = 0; k < 2; k++) {
          const a = e.beamA + k * Math.PI, d = V(Math.cos(a), -0.12, Math.sin(a)), end = origin.clone().addScaledVector(d, 230);
          this.fx.beam(origin, end, 0xfff0c0, fire ? 3.2 : 0.2, 0.06, fire ? 2.6 : 1.5);
          if (fire) { tmp.copy(p.pos).sub(origin); const t = tmp.dot(d); if (t > 0 && t < 230 && tmp.lengthSq() - t * t < 5.5 * 5.5) { e.beamHitT = (e.beamHitT || 0) - dt; if (e.beamHitT <= 0) { e.beamHitT = 0.25; this.hurtPlayer(8, origin); } } }
        }
        if (e.beamT <= 0) { if (e.beamState === 'tele') { e.beamState = 'fire'; e.beamT = 3.6; Sound.play('beam'); } else { e.beamState = null; B.beam = ph === 3 ? 7 : 12; } }
      }
    }
    if (Math.random() < dt * 8) this.fx.glow(e.pos.x + (Math.random() - 0.5) * 14, e.pos.y + (Math.random() - 0.5) * 14, e.pos.z + (Math.random() - 0.5) * 14, 0, 0, 0, 0.8, 4, 0.2, 0xffd890, 1);
  }
  onBossDead(e) {
    this.boss = null; this.shake = 1.5; this.fx.explosion(e.c, 60, 0xfff0c0); this.gfx.u.uFlash.value = 1; Sound.play('boom');
    for (let i = 0; i < 6; i++) setTimeout(() => { if (this.fx) this.fx.explosion(e.c.clone().add(V((Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20, (Math.random() - 0.5) * 20)), 20, 0xffd070); }, i * 220);
    this.state = 'ending'; this.endT = 0; this.endWin = true; this.player.invuln = 99;
    setTimeout(() => { if (this.state === 'ending') this.endRun(true); }, 3200);
  }

  // ======================= CAMERA / FX / HUD =======================
  updateCamera(dt, ending = false) {
    const p = this.player, cam = this.camera;
    const f = this.camF || V(0, 0, -1); const back = 14.5 + p.boostFx * 3.5 + p.vel.length() * 0.06;
    const want = tmp.copy(p.pos).addScaledVector(f, -back); want.y += 3.2; want.addScaledVector(tmp2.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw)), 1.6);
    cam.position.lerp(want, 1 - Math.exp(-(ending ? 2 : 9) * dt));
    const g = this.world.heightAt(cam.position.x, cam.position.z); if (cam.position.y < g + 2) cam.position.y = g + 2;
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const sh = this.shake * this.shake * 1.6;
    cam.rotation.order = 'YXZ'; cam.rotation.set(p.pitch + (Math.random() - 0.5) * sh * 0.02, p.yaw + (Math.random() - 0.5) * sh * 0.02, (Math.random() - 0.5) * sh * 0.02);
    const fov = (this.camera.aspect < 0.8 ? 82 : 72) + p.boostFx * 9; if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
  updateFx(dt) {
    const h = this.gfx.h * this.gfx.renderer.getPixelRatio(); const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    this.fx.update(dt, scale); this.fx.ambient(this.camera.position, this.time, dt);
    this.world.update(dt, this.time, this.camera.position, this.player.pos);
    const u = this.gfx.u; u.uHurt.value = Math.max(0, u.uHurt.value - dt * 1.4); u.uChroma.value = Math.max(this.player.boostFx * 0.5, u.uChroma.value - dt * 2); u.uFlash.value = Math.max(0, u.uFlash.value - dt * 0.8);
    const frac = this.player.hp / this.player.maxHp; u.uLow.value = damp(u.uLow.value, frac < 0.35 ? (0.35 - frac) / 0.35 * (0.7 + Math.sin(this.time * 7) * 0.3) : 0, 6, dt);
  }
  updateHud(dt) {
    this.hudT = (this.hudT || 0) - dt; const p = this.player;
    this.ui.hudFrame(this, dt);
    if (this.hudT <= 0) { this.hudT = 0.1; this.ui.hudSlow(this); }
  }

  // ======================= END OF RUN =======================
  endRun(win) {
    if (this.state === 'dead' || this.state === 'won') return;
    this.state = win ? 'won' : 'dead'; const p = this.player; this.ui.hideLevelUp();
    const base = this.essenceRun + this.conquered * 0 + Math.floor(this.runTime * 0.04) + p.level * 3 + (win ? 150 : 0);
    const mul = this.stats.essenceMul * (1 + 0.25 * (this.dread - 1));
    const essence = Math.round(base * mul);
    const result = { win, essence, kills: this.killsTotal, time: this.runTime, conquered: this.conquered, total: this.world.settlements.length, level: p.level, mutations: this.mutList.map((m) => m.name), dread: this.dread, base, mul, kdetail: this.kills };
    Sound.play(win ? 'conquer' : 'death'); Sound.ambient(false, 0, 0); this.ui.endHud();
    if (!win) { this.fx.explosion(p.pos, 18, 0xaa1020); this.creature.root.visible = false; }
    this.result = result; this.ui.showResult(this, result);
  }
  dispose() {
    if (!this.scene) return;
    this.creature?.dispose(); this.world?.dispose(); this.scene.traverse((o) => { if (o.material && o.material.dispose && !o.userData.shared) { /* shared mats live for the page */ } });
    this.scene = null; this.fx = null; this.state = 'idle';
  }
}
