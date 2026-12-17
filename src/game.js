// Run logic: flight, breath, claw, roar, upgrade weapons, enemies, director, villages, bosses, growth.
import * as THREE from 'three';
import { Dragon } from './dragon.js';
import { createWorld, WORLD } from './world.js';
import { createFx, COL } from './fx.js';
import { glowTex, ringTex } from './tex.js';
import { buildEnemy, setEnemyMat, EMAT, Shots, updateEnemyAI } from './enemies.js';
import { createBoss } from './bosses.js';
import { STAGES, stageForLevel, bloodlineById, UPGRADES, upgradeById, ENEMY, TIERS, BOSS_ORDER, GENOME } from './data.js';
import { clamp, lerp, damp, rand, pick, TAU, smooth, isTouch, makeNoise } from './util.js';
import { Sound } from './audio.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tmp = V(), tmp2 = V(), tmp3 = V(), tmp4 = V(), _dA = V(), _dB = V(), UPV = V(0, 1, 0);
const _lead = V(), _lag = V(), _off = V(), _imp = V(), _cr = V(), _cu = V();
const dampV = (a, b, k, dt) => a.lerp(b, 1 - Math.exp(-k * dt));
const SHAKE_NOISE = makeNoise(97);
const sprite = (map, color, opacity = 1, add = true) => new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));

export class Game {
  constructor(app) {
    this.app = app; this.gfx = app.gfx; this.ui = app.ui; this.input = app.input;
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.5, 900);
    this.state = 'idle'; this.time = 0; this.scene = null;
  }

  // ======================= SETUP =======================
  startRun(save) {
    this.save = save; const Q = this.gfx.Q;
    this.scene = new THREE.Scene();
    this.dread = save.dread || 1;
    this.dmgMul = 1 + 0.22 * (this.dread - 1); this.hpMulD = 1 + 0.32 * (this.dread - 1); this.bossHpMul = 1 + 0.3 * (this.dread - 1);
    this.fx = createFx(this.scene, { density: Q.particles, lights: Q.lights, mobile: isTouch(), heightAt: (x, z) => this.world.heightAt(x, z) });
    this.world = createWorld(this.scene, this.fx, { quality: Q, fog: this.gfx.quality === 'low' ? 0.0055 : 0.004 });
    this.world.shadowsOn(Q.shadow > 0, Q.shadow || 1024);
    this.world.onCollapse = (h) => this.onHouseDestroyed(h);
    this.world.onThud = () => { this.addTrauma(0.25); Sound.play('boom', 1); };
    this.shots = new Shots(this.scene);
    this.bl = bloodlineById(save.bloodline);
    this.G = {}; for (const g of GENOME) this.G[g.id] = save.genome[g.id] || 0;
    this.mods = { dmg: 1, rate: 1, proj: 0, armor: 1, speed: 1, stam: 1, regen: 0, hp: 0, hpMul: 1, size: 1, pickup: 1, xp: 1, crit: 0.05, leech: 0, clawRad: 1, clawDmg: 1, clawCd: 1, tailWave: 0, roarDmg: 1, roarRad: 1, roarCd: 1 };
    this.levels = {}; this.upgOrder = [];
    // the dragon
    this.dragon = new Dragon({ bloodline: this.bl.id, palette: save.palette });
    this.scene.add(this.dragon.root);
    this.pLight = new THREE.PointLight(this.bl.color, 60, 50, 1.5); this.scene.add(this.pLight);
    const start = this.world.settlements[0]; const a0 = Math.atan2(start.z, start.x) + Math.PI;
    const px = Math.cos(a0) * 140, pz = Math.sin(a0) * 140;
    const p = this.player = {
      pos: V(px, this.world.heightAt(px, pz) + 28, pz), vel: V(), yaw: Math.atan2(-(start.x - px), -(start.z - pz)), pitch: -0.12,
      hp: 1, maxHp: 1, stamina: 100, boost: false, boostLock: false, fireCd: 0, clawCd: 0, roarCd: 0, lunge: null,
      level: 1, xp: 0, xpNeed: this.xpNeeded(1), stage: 0, growth: 0, facing: V(0, 0, -1), quat: new THREE.Quaternion(),
      revives: (this.G.phoenix ? 1 : 0), rerolls: this.G.foresight, invuln: 0, lastHurt: 99, boostFx: 0, fireHold: 0, beamHeat: 0, tether: null, breathing: 0, bank: 0, bankV: 0, lastHd: null,
    };
    p.maxHp = this.calcMaxHp(); p.hp = p.maxHp;
    this.camera.position.copy(p.pos).add(V(0, 6, 14)); this.camPos = this.camera.position.clone(); this.camPP = null; this.camOff = null; this.camLead = V();
    this.timers = []; this.enemies = []; this.projs = []; this.orbs = []; this.zones = []; this.waves = []; this.airWarns = []; this.strikes = []; this.whelps = []; this.orbitBalls = []; this.chests = [];
    this.projPool = {}; this.orbPool = [];
    this.kills = 0; this.essence = 0; this.conquered = 0; this.bossKills = 0; this.runTime = 0; this.boss = null; this.bossQueue = null; this.pendingLevels = 0; this.pendingHoard = 0;
    this.tier = 1; this.spawnT = 40; this.swarmT = 150; this.caravanT = 110; this.trauma = 0; this.shakeT = 0; this.hitStop = 0; this.slowMo = 0; this.slowK = 1; this.cine = null; this.fovKick = 0;
    this.aim = { dir: V(0, 0, -1), point: V(), target: null };
    this.intensity = 0; this.endT = 0; this.wpnT = {}; this.won = false;
    // blob shadow
    const sg = new THREE.CircleGeometry(1, 20); sg.rotateX(-Math.PI / 2);
    this.blob = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); this.scene.add(this.blob);
    // upgrade visuals that live in world space
    this.crown = new THREE.Group(); this.scene.add(this.crown); this.crown.visible = false;
    for (let i = 0; i < 8; i++) { const s = sprite(glowTex(), 0xd8c8ff, 0.9); s.scale.setScalar(0.9); s.position.set(Math.cos((i / 8) * TAU) * 1.6, 0, Math.sin((i / 8) * TAU) * 1.6); this.crown.add(s); }
    this.auraRing = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64), new THREE.MeshBasicMaterial({ color: 0x8a20ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); this.auraRing.rotation.x = -Math.PI / 2; this.auraRing.visible = false; this.scene.add(this.auraRing);
    this.egg = new THREE.Group(); const eg = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(2.4) })); eg.scale.set(1, 1.3, 1); this.egg.add(eg, (() => { const s = sprite(glowTex(), 0xff7020, 0.8); s.scale.setScalar(4); return s; })()); this.egg.visible = false; this.scene.add(this.egg);
    // populate
    this.world.settlements.forEach((s) => this.fortify(s));
    this.world.outposts.forEach((o, i) => { this.spawnEnemy(i % 3 === 2 ? 'ballista' : 'tower', o.x, o.z, { structure: true }); });
    for (let i = 0; i < 10; i++) { const a = rand(0, TAU), r = rand(60, 200); this.spawnEnemy('villager', px + Math.cos(a) * r, pz + Math.sin(a) * r, {}); }
    for (let i = 0; i < this.G.ancestry; i++) { const c = this.rollChoices(1)[0]; if (c) this.applyUpgrade(c.id, true); }
    p.hp = p.maxHp;
    this.state = 'run'; this.time = 0;
    this.ui.startHud(this);
    this.ui.banner('The Hatching', 'Burn the villages. Grow. Become their ending.', 5000);
    Sound.ambient(true, 0.1, 0);
    this.resize();
  }

  // a Heartlantern is shielded while its bell chapel stands and until half the village burns
  shieldState(s) {
    if (s.heartShieldDown) return { on: false, chapel: false, burned: 1, need: 1 };
    if (!s._houses) s._houses = s.houses.filter((h) => h.kind === 'house');
    let burned = 0; for (const h of s._houses) if (h.state !== 'intact') burned++;
    const need = Math.ceil(s._houses.length * 0.5), chapel = s.chapel.state === 'intact' || s.chapel.state === 'burning';
    const on = chapel || burned < need; if (!on) s.heartShieldDown = true;
    return { on, chapel, burned, need };
  }
  calcMaxHp() { const st = STAGES[this.player.stage]; return Math.round((110 + st.hp + this.G.vitality * 10 + this.mods.hp) * this.mods.hpMul); }
  xpNeeded(l) { return Math.round(14 + 8 * Math.pow(l, 1.3)); }
  resize() { this.camera.aspect = this.gfx.w / this.gfx.h; this.baseFov = this.camera.aspect < 0.8 ? 82 : 70; this.camera.fov = this.baseFov; this.camera.updateProjectionMatrix(); }
  dmgOut() { const st = STAGES[this.player.stage]; return st.dmg * (1 + 0.06 * this.G.savagery) * this.mods.dmg; }
  scale() { return lerp(STAGES[Math.floor(this.player.growth)].scale, STAGES[Math.min(4, Math.floor(this.player.growth) + 1)].scale, this.player.growth % 1) * this.mods.size; }
  sfx(n, v) { Sound.play(n, v); }
  // game-time timers: they pause with the game and run in step with it
  after(sec, fn) { this.timers.push({ t: sec, fn }); }
  runTimers(dt) { for (let i = this.timers.length - 1; i >= 0; i--) { const T = this.timers[i]; T.t -= dt; if (T.t <= 0) { this.timers.splice(i, 1); try { T.fn(); } catch (e) { console.error(e); } } } }
  // champions adapt to how grown you are when they arrive, so rushing a village is not a death sentence
  bossScale(id) { const exp = { abbot: 1.2, seraph: 2.4, warden: 3.4 }[id] ?? 2, d = this.player.growth - exp; return { hp: clamp(1 + d * 0.28, 0.5, 1.6), dmg: 0.85 * clamp(1 + d * 0.15, 0.6, 1.3) }; }

  // fixed defences at start; the garrison wakes when you first come near (so later villages look stronger)
  fortify(s) {
    s.heart = this.spawnEnemy('heart', s.x, s.z, { settlement: s, y: s.y + 8, structure: true });
    for (let i = 0; i < 2; i++) { const a = (i / 2) * TAU + rand(0, 1); this.spawnEnemy('tower', s.x + Math.cos(a) * 40, s.z + Math.sin(a) * 40, { settlement: s, structure: true }); }
    for (let i = 0; i < 9; i++) { const a = rand(0, TAU), r = rand(8, 46); this.spawnEnemy('villager', s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, { settlement: s }); }
  }
  wakeVillage(s) {
    s.awake = true; const t = this.tier, idx = this.conquered;
    const ring = (r0, r1) => { const a = rand(0, TAU), r = rand(r0, r1); return [s.x + Math.cos(a) * r, s.z + Math.sin(a) * r]; };
    const n = (base) => Math.round(base * (0.7 + idx * 0.4) * (1 + (this.dread - 1) * 0.15));
    for (let i = 0; i < n(4); i++) this.spawnEnemy('spear', ...ring(14, 52), { settlement: s });
    for (let i = 0; i < n(3); i++) this.spawnEnemy('archer', ...ring(10, 40), { settlement: s });
    if (t >= 2 || idx >= 1) for (let i = 0; i < n(2); i++) this.spawnEnemy('shield', ...ring(10, 40), { settlement: s });
    if (t >= 2) this.spawnEnemy('ballista', ...ring(44, 50), { settlement: s, structure: true });
    if (t >= 3 || idx >= 1) for (let i = 0; i < n(1); i++) this.spawnEnemy('priest', ...ring(8, 25), { settlement: s });
    if (t >= 3 || idx >= 2) for (let i = 0; i < n(1.5); i++) this.spawnEnemy('mortar', ...ring(20, 40), { settlement: s });
    if (t >= 2) for (let i = 0; i < n(2); i++) this.spawnEnemy('hawk', ...ring(10, 40), { settlement: s, y: s.y + 40 });
    this.ui.toast(`${s.name} raises the alarm`, 2600); Sound.play('bell', 0.8);
  }

  spawnEnemy(type, x, z, o = {}) {
    const def = ENEMY[type]; if (!def) return null;
    const tier = o.tier || (type === 'villager' ? Math.min(3, this.tier) : this.tier);
    const elite = !def.structure && !def.prey && type !== 'wisp' && !o.summon && (o.elite || (this.tier >= 2 && Math.random() < 0.05 + this.tier * 0.01));
    const T = TIERS[tier - 1]; const timeRamp = 1 + this.runTime / 1500;
    const hp = def.hp * (def.prey ? 1 + (tier - 1) * 0.3 : T.hp) * this.hpMulD * timeRamp * (elite ? 3.2 : 1) * (type === 'heart' ? 1 + this.conquered * 0.8 : 1);
    const { g, parts } = buildEnemy(type, tier, elite);
    const size = (def.structure ? 1 : T.size) * (elite ? 1.35 : 1);
    const y = o.y ?? (this.world.heightAt(x, z));
    const e = {
      type, def, tier, elite, alive: true, g, parts, pos: V(x, y, z), vel: V(), r: def.r * size, size, hp, maxHp: hp, yaw: rand(0, TAU),
      dmgMul: T.dmg * this.dmgMul * (1 + this.runTime / 1200) * (elite ? 1.3 : 1), xp: def.xp * T.xp * (elite ? 4 : 1), ess: def.ess * (elite ? 4 : 1),
      cd: rand(1, 3), stun: 0, fear: 0, slowT: 0, slow: 0, burnT: 0, burnDps: 0, poisT: 0, poisDps: 0, frozen: 0, flashT: 0, seed: rand(0, 10), hitShow: 0,
      settlement: o.settlement || null, home: V(x, y, z), wanderT: 0, wdir: V(), aggro: !!o.aggro, flying: !!def.flying, wind: 0, windT: 0, dying: 0, summon: !!o.summon, walkPh: rand(0, 6),
    };
    g.scale.setScalar(size); g.position.copy(e.pos); this.scene.add(g); this.enemies.push(e);
    return e;
  }

  // ======================= MAIN UPDATE =======================
  update(rawDt) {
    if (this.state !== 'run' && this.state !== 'ending') return;
    let dt = Math.min(rawDt, 0.05);
    if (this.hitStop > 0) { this.hitStop -= rawDt; dt *= 0.12; }
    this.slowK = damp(this.slowK, this.slowMo > 0 ? 0.3 : 1, 8, rawDt); this.slowMo = Math.max(0, this.slowMo - rawDt); dt *= this.slowK;
    this.time += dt;
    if (this.state === 'ending') { this.endT += rawDt; this.runTimers(dt); this.updateWorldOnly(dt); this.updateCamera(rawDt); if (this.endT > 3.2) this.finish(); return; }
    this.runTime += dt;
    this.runTimers(dt);
    this.updatePlayer(dt);
    this.updateAim();
    this.updateWeapons(dt);
    this.updateEnemies(dt);
    if (this.boss) this.updateBoss(dt);
    this.updateProjectiles(dt);
    this.updateShots(dt);
    this.updateHazards(dt);
    this.updateOrbs(dt);
    this.updateDirector(dt);
    this.world.update(dt, this.time, this.camera.position, this.player.pos);
    this.updateCamera(rawDt);
    this.fx.update(dt, this.camera, this.gfx.h * this.gfx.dpr);
    this.updatePost(rawDt);
    this.ui.hudFrame(this, rawDt);
    if (this.player.hp <= 0 && this.state === 'run') this.onPlayerDeath();
    if (this.state === 'run' && !this.cine) {
      if (this.pendingHoard > 0) { this.pendingHoard--; this.openLevelUp(true); }
      else if (this.pendingLevels > 0) this.openLevelUp(false);
    }
  }
  updateWorldOnly(dt) { this.updateEnemies(dt, true); this.updateProjectiles(dt); this.updateShots(dt); this.world.update(dt, this.time, this.camera.position, this.player.pos); this.fx.update(dt, this.camera, this.gfx.h * this.gfx.dpr); this.dragon.update(dt, { flap: 0.6 }); }

  // ======================= PLAYER =======================
  updatePlayer(dt) {
    const p = this.player, inp = this.input, m = this.mods;
    const look = inp.consumeLook(dt); const sens = this.save.sens || 1;
    if (!this.cine) { p.yaw -= look.x * sens; p.pitch = clamp(p.pitch - look.y * sens * (this.save.invertY ? -1 : 1), -1.3, 1.3); }
    const cy = Math.cos(p.pitch); this.camF = this.camF || V(); this.camR = this.camR || V();
    const f = this.camF.set(-Math.sin(p.yaw) * cy, Math.sin(p.pitch), -Math.cos(p.yaw) * cy), r = this.camR.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const mv = this.cine ? { x: 0, y: 0 } : inp.move();
    const want = tmp3.set(0, 0, 0).addScaledVector(f, mv.y).addScaledVector(r, mv.x); want.y += (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
    if (want.lengthSq() > 1) want.normalize();
    // boost
    if (p.boostLock && p.stamina > 28) p.boostLock = false;
    p.boost = (inp.boost || inp.padBoost) && !p.boostLock && p.stamina > 0 && !this.cine;
    if (p.boost) { p.stamina -= (26 / m.stam) * dt; if (p.stamina <= 0) { p.stamina = 0; p.boostLock = true; p.boost = false; } } else p.stamina = Math.min(100, p.stamina + 20 * dt);
    p.boostFx = damp(p.boostFx, p.boost ? 1 : 0, 6, dt);
    const st = STAGES[p.stage];
    let base = 26 * st.speed * (1 + 0.04 * this.G.swift) * m.speed; if (p.tether) base *= 0.5;
    const spd = base * (1 + p.boostFx * 0.9);
    if (p.lunge) {
      p.lunge.t -= dt; p.vel.copy(p.lunge.dir).multiplyScalar(p.lunge.speed);
      if (p.lunge.t <= 0) { this.clawSweep(); p.lunge = null; p.vel.multiplyScalar(0.35); }
    } else {
      // weight: a hatchling darts and stops on a coin; a tyrant takes a moment to get going, then glides on
      const wt = clamp(p.growth / 4, 0, 1), moving = want.lengthSq() > 0.0004;
      want.multiplyScalar(spd);
      const k = moving ? lerp(5.6, 2.6, wt) * (1 + p.boostFx * 0.7) : lerp(2.8, 0.8, wt);
      p.vel.x = damp(p.vel.x, want.x, k, dt); p.vel.y = damp(p.vel.y, want.y, k * 1.2, dt); p.vel.z = damp(p.vel.z, want.z, k, dt);
    }
    p.pos.addScaledVector(p.vel, dt);
    const gH = this.world.heightAt(p.pos.x, p.pos.z), sc = this.scale();
    const minH = 2.5 + sc * 1.5;
    if (p.pos.y < gH + minH) { p.pos.y = gH + minH; if (p.vel.y < 0) p.vel.y = 0; }
    if (p.pos.y > 220) { p.pos.y = 220; p.vel.y = Math.min(0, p.vel.y); }
    const B = WORLD.bound, dd = Math.hypot(p.pos.x, p.pos.z);
    if (dd > B) { const k = B / dd; p.pos.x *= k; p.pos.z *= k; if (!this.edgeWarn || this.time - this.edgeWarn > 4) { this.edgeWarn = this.time; this.ui.toast('The mountains turn you back', 1800); } }
    for (const s of this.world.settlements) {
      if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) > s.r + 14) continue;
      for (const h of s.houses) { if (!h.r) continue; const dx = p.pos.x - h.x, dz = p.pos.z - h.z, dist = Math.hypot(dx, dz); if (dist < h.r + 1.5 && p.pos.y < h.y + h.h) { const k = (h.r + 1.5) / (dist || 1); p.pos.x = h.x + dx * k; p.pos.z = h.z + dz * k; } }
    }
    // timers
    p.lastHurt += dt; p.invuln = Math.max(0, p.invuln - dt);
    // out of combat for a few seconds: you recover quickly, so retreating and coming back is a real tactic
    const reg = m.regen + (p.stage >= 3 ? 0.6 : 0) + (p.lastHurt > 4 ? p.maxHp * 0.03 : 0); if (reg > 0 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + reg * dt);
    p.clawCd = Math.max(0, p.clawCd - dt); p.roarCd = Math.max(0, p.roarCd - dt); p.fireCd -= dt;
    if (p.tether) { p.tether.t -= dt * (p.boost ? 2.5 : 1); const e = p.tether.e; if (!e.alive || p.tether.t <= 0) p.tether = null; else { tmp4.copy(e.pos).setY(e.pos.y + 2); this.fx.beam(tmp4, p.pos, 0.18, COL.enemy, 0.05, 0.9); } }
    // actions
    if (!this.cine) {
      if (inp.takePress('claw')) this.useClaw();
      if (inp.takePress('special')) this.useRoar();
      const tgtOK = this.aim.target && this.aim.target._d < (this.bl.breath.range || 110) * 0.95;
      const wantFire = inp.fireHeld || (this.save.autofire && inp.touchMode && tgtOK);
      p.breathing = wantFire && !p.lunge ? 0.25 : Math.max(0, p.breathing - dt);
      if (this.bl.breath.kind === 'beam') { if (wantFire && !p.lunge) this.beamTick(dt); else p.beamHeat = Math.max(0, p.beamHeat - dt * 2); }
      else if (wantFire && p.fireCd <= 0 && !p.lunge) { this.firePrimary(); p.fireCd = 1 / (this.bl.breath.rate * m.rate); }
    } else inp.takePress('claw'), inp.takePress('special');
    // growth tween
    if (p.growth < p.stage) { p.growth = Math.min(p.stage, p.growth + dt * 0.8); }
    // visuals
    const sp = p.vel.length();
    const fdir = tmp.copy(p.vel).multiplyScalar(1 / Math.max(sp, 0.001));
    const wantFace = (p.breathing > 0 || sp < 4) ? this.aim.dir : fdir;
    p.facing.lerp(wantFace, 1 - Math.exp(-8 * dt)).normalize();
    const root = this.dragon.root; root.position.copy(p.pos); root.scale.setScalar(sc);
    const dummy = this._d || (this._d = new THREE.Object3D()); dummy.position.copy(p.pos); dummy.lookAt(tmp2.copy(p.pos).add(p.facing)); p.quat.slerp(dummy.quaternion, 1 - Math.exp(-9 * dt)); root.quaternion.copy(p.quat);
    // neck aims at the target (local space)
    this._qi = (this._qi || new THREE.Quaternion()).copy(p.quat).invert(); tmp4.copy(this.aim.dir).applyQuaternion(this._qi);
    this.dragon.aimYaw = damp(this.dragon.aimYaw, Math.atan2(tmp4.x, tmp4.z) * 0.8, 8, dt); this.dragon.aimPitch = damp(this.dragon.aimPitch, Math.asin(clamp(tmp4.y, -1, 1)) * 0.8, 8, dt);
    const lat = clamp(p.vel.dot(r) / Math.max(base, 1), -1, 1);
    // banking: roll into turns on an underdamped spring, so a grown dragon leans deeper, settles slower and
    // swings back past level when it straightens out
    const hd = Math.atan2(p.vel.x, p.vel.z); let dh = p.lastHd === null ? 0 : hd - p.lastHd; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); p.lastHd = hd;
    const wb = clamp(p.growth / 4, 0, 1), turn = p.lunge || dt <= 0 ? 0 : clamp(dh / dt, -4, 4) * clamp(sp / Math.max(base, 1), 0, 1.4);
    // (sign: a right turn or slide gives a negative bank, which the body turns into a right-wing-down roll)
    const bankT = clamp(turn * 0.5 - lat * 0.6, -1.3, 1.3) * lerp(0.9, 1.45, wb), kb = lerp(15, 6.5, wb), zb = lerp(0.85, 0.5, wb);
    p.bankV += (kb * kb * (bankT - p.bank) - 2 * zb * kb * p.bankV) * dt; p.bank = clamp(p.bank + p.bankV * dt, -1.6, 1.6);
    this.dragon.setGrowth(p.growth, this.levels);
    this.dragon.update(dt, { flap: 0.75 + Math.min(1, sp / base) * 0.5, boost: p.boostFx, bank: p.bank, breathing: p.breathing > 0 });
    this.pLight.position.copy(p.pos).addScaledVector(p.facing, -2).add(tmp3.set(0, 3 + sc * 2, 0)); this.pLight.intensity = 50 + sc * 30 + Math.sin(this.time * 3) * 8 + p.boostFx * 60; this.pLight.distance = 40 + sc * 20;
    this.blob.position.set(p.pos.x, gH + 0.25, p.pos.z); const hh = p.pos.y - gH; this.blob.scale.setScalar(clamp(3 + sc * 3 - hh * 0.05, 1.5, 8)); this.blob.material.opacity = clamp(0.5 - hh * 0.006, 0.06, 0.5);
    // trails and stage auras
    if (p.boostFx > 0.3 && Math.random() < 0.8) this.fx.glow(p.pos.x + rand(-1, 1) * sc, p.pos.y + rand(-1, 1) * sc, p.pos.z + rand(-1, 1) * sc, -p.vel.x * 0.1, 0, -p.vel.z * 0.1, 0.5, 2.2 * sc, 0.2, this.bl.color, 0.8);
    if (p.growth >= 3.9 && Math.random() < 0.5) this.fx.glow(p.pos.x + rand(-3, 3) * sc, p.pos.y + rand(-1, 2) * sc, p.pos.z + rand(-3, 3) * sc, rand(-1, 1), rand(1, 4), rand(-1, 1), 1, 1.2, 0.2, this.bl.color, 0.9);
    if (this.levels.leech && Math.random() < 0.3) { this.dragon.mouths[0].getWorldPosition(tmp4); this.fx.glow(tmp4.x, tmp4.y, tmp4.z, rand(-1, 1), rand(-1, 0), rand(-1, 1), 0.8, 1.2 * sc, 2 * sc, COL.blood, 0.6); }
    Sound.ambient(true, this.intensity, Math.min(1, sp / (base * 1.8)));
    Sound.tick(dt, p.hp / p.maxHp, true);
  }

  // aim assist: best enemy in a cone around the camera's forward
  updateAim() {
    const cam = this.camera, f = this.camF, p = this.player;
    let best = null, bs = -1; const range = (this.bl.breath.range || 120) * 1.15;
    const consider = (pos, r, ref) => {
      tmp.subVectors(pos, cam.position); const d = tmp.length(); if (d > range + 30) return;
      const c = tmp.dot(f) / d; if (c < 0.9) return;
      const s = c * 3 - d / range + (ref.elite ? 0.2 : 0) + (ref.isBoss ? 0.5 : 0); if (s > bs) { bs = s; best = ref; ref._d = pos.distanceTo(p.pos); ref._ap = (ref._ap || V()).copy(pos); }
    };
    for (const e of this.enemies) if (e.alive && !e.dying && e.type !== 'villager') consider(tmp2.copy(e.pos).setY(e.pos.y + (e.flying ? 0 : (e.type === 'tower' ? 14 : 1.4) * e.size)), e.r, e);
    if (!best) for (const e of this.enemies) if (e.alive && !e.dying && e.type === 'villager') consider(tmp2.copy(e.pos).setY(e.pos.y + 1.2), e.r, e);
    if (this.boss && this.boss.alive) { this.boss.isBoss = true; consider(this.boss.aimPoint, this.boss.r, this.boss); }
    this.aim.target = best;
    if (best) { this.aim.point.copy(best._ap || best.aimPoint); if (best.vel) this.aim.point.addScaledVector(best.vel, Math.min(1, best._d / 100) * 0.6); }
    else this.aim.point.copy(cam.position).addScaledVector(f, 120);
    this.aim.dir.subVectors(this.aim.point, p.pos).normalize();
  }

  // ======================= BREATH =======================
  mouths() { const out = []; for (const m of this.dragon.mouths) { const v = V(); m.getWorldPosition(v); out.push(v); } return out; }
  firePrimary() {
    const b = this.bl.breath, m = this.mods, p = this.player, sc = this.scale(), dmg = (b.dmg || 10) * this.dmgOut();
    const n = 1 + m.proj; Sound.play(b.kind === 'arc' ? 'zap' : b.kind === 'shard' ? 'shard' : 'breath', 0.5);
    const mouths = this.mouths();
    mouths.forEach((o, hi) => {
      const dir = tmp.subVectors(this.aim.point, o).normalize();
      if (b.kind === 'arc') { this.chain(o, this.aim.target, dmg, b.chain + (n - 1), b.range * (1 + p.stage * 0.1)); return; }
      for (let k = 0; k < n; k++) {
        const ang = (k - (n - 1) / 2) * 0.085; const d = tmp2.copy(dir).applyAxisAngle(UPV, ang);
        const size = (1 + p.stage * 0.16 + (this.levels.furnace || 0) * 0.06) * (hi ? 0.8 : 1);
        if (b.kind === 'fireball') this.spawnProj('fireball', o, d.multiplyScalar(b.speed), { dmg, splash: b.splash * (1 + p.stage * 0.12), burn: b.burn, size, r: 1.4 * size });
        else if (b.kind === 'shard') this.spawnProj('shard', o, d.multiplyScalar(b.speed), { dmg, pierce: b.pierce + Math.floor(p.stage / 2), chill: b.chill, size, r: 1.1 * size });
        else if (b.kind === 'glob') { d.y += 0.12; this.spawnProj('glob', o, d.normalize().multiplyScalar(b.speed), { dmg, gravity: -26, pool: b.pool * this.dmgOut(), poolR: b.poolR * (1 + p.stage * 0.12), poolT: b.poolT, size, r: 1.4 * size }); }
      }
      this.fx.glow(o.x, o.y, o.z, dir.x * 6, dir.y * 6, dir.z * 6, 0.18, 2.4 * sc, 0.5, this.bl.color, 1);
    });
  }
  beamTick(dt) {
    const b = this.bl.breath, p = this.player; p.beamHeat = Math.min(1, p.beamHeat + dt / 1.4);
    const dps = b.dps * this.dmgOut() * this.mods.rate * (1 + p.beamHeat * (b.ramp - 1)) * (1 + this.mods.proj * 0.25);
    const w = (0.6 + p.stage * 0.18) * (1 + this.mods.proj * 0.2), range = b.range * (1 + p.stage * 0.08);
    for (const o of this.mouths()) {
      const end = tmp3.copy(this.aim.dir).multiplyScalar(range).add(o);
      this.fx.beam(o, end, w * 1.6, this.bl.color, 0.05, 0.75); this.fx.beam(o, end, w * 0.55, this.bl.hot, 0.05, 1);
      this.hitLine(o, end, 2.2 + w, dps * dt, { beam: true });
      if (Math.random() < 0.5) this.fx.sparkBurst(end.x, end.y, end.z, this.bl.color, 1, 8, 1, 0.3);
    }
    Sound.beam(true);
  }
  // instant chain lightning
  chain(from, first, dmg, jumps, range) {
    const hit = new Set(); let cur = first, pt = from.clone(); let nTgt = first;
    if (!nTgt) { const end = tmp3.copy(this.aim.dir).multiplyScalar(range * 0.7).add(from); this.fx.lightning(from, end, this.bl.color, 0.3, 0.14, 6); return; }
    for (let j = 0; j <= jumps && cur; j++) {
      const to = cur.isBoss ? cur.aimPoint.clone() : cur.pos.clone().setY(cur.pos.y + (cur.flying ? 0 : 1.4 * cur.size));
      this.fx.lightning(pt, to, this.bl.color, 0.32, 0.16, 6); this.fx.sparkBurst(to.x, to.y, to.z, this.bl.hot, 4, 12, 1, 0.3);
      if (cur.isBoss) this.damageBoss(dmg, to); else this.damageEnemy(cur, dmg, { pos: to, stun: 0.25 });
      hit.add(cur); pt = to; let best = null, bd = range * 0.6;
      for (const e of this.enemies) { if (!e.alive || e.dying || hit.has(e)) continue; const d = e.pos.distanceTo(pt); if (d < bd) { bd = d; best = e; } }
      cur = best; dmg *= 0.85;
    }
  }

  // ---- player projectiles ----
  projMesh(kind) {
    const pool = (this.projPool[kind] ||= []); let o = pool.pop(); if (o) { o.visible = true; return o; }
    o = new THREE.Group(); const c = this.bl.color, hot = this.bl.hot;
    const basic = (col, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) });
    if (kind === 'fireball' || kind === 'whelp') { o.add(new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), basic(hot, 2.6))); const s = sprite(glowTex(), c, 1); s.scale.setScalar(4.2); o.add(s); }
    else if (kind === 'shard') { const g = new THREE.OctahedronGeometry(0.5, 0); g.scale(0.5, 0.5, 3.4); o.add(new THREE.Mesh(g, basic(hot, 2.2))); const s = sprite(glowTex(), c, 0.8); s.scale.setScalar(3); o.add(s); }
    else if (kind === 'glob') { o.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), basic(c, 1.8))); const s = sprite(glowTex(), c, 0.8); s.scale.setScalar(4.4); o.add(s); }
    else if (kind === 'spine') { const g = new THREE.ConeGeometry(0.22, 1.8, 5); g.rotateX(Math.PI / 2); o.add(new THREE.Mesh(g, basic(0xffe8d0, 1.6))); const s = sprite(glowTex(), c, 0.7); s.scale.setScalar(2.2); o.add(s); }
    else if (kind === 'meteor') { o.add(new THREE.Mesh(new THREE.DodecahedronGeometry(1.6, 0), new THREE.MeshStandardMaterial({ color: 0x2a1a14, emissive: c, emissiveIntensity: 0.8 }))); const s = sprite(glowTex(), c, 1); s.scale.setScalar(9); o.add(s); }
    this.scene.add(o); return o;
  }
  spawnProj(kind, from, vel, o = {}) {
    const P = { kind, pos: from.clone(), vel: vel.clone(), life: o.life ?? 2.2, dmg: o.dmg, r: o.r ?? 1.2, pierce: o.pierce || 0, hit: new Set(), splash: o.splash || 0, burn: o.burn || 0, chill: o.chill || 0, gravity: o.gravity || 0, pool: o.pool, poolR: o.poolR, poolT: o.poolT, homing: o.homing || 0, target: o.target || null, size: o.size || 1, trailT: 0 };
    P.mesh = this.projMesh(kind); P.mesh.scale.setScalar(P.size); P.mesh.position.copy(P.pos); P.mesh.lookAt(tmp4.copy(P.pos).add(P.vel)); this.projs.push(P); return P;
  }
  killProj(P) { P.dead = true; P.mesh.visible = false; (this.projPool[P.kind] ||= []).push(P.mesh); }
  updateProjectiles(dt) {
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const P = this.projs[i]; if (P.dead) { this.projs.splice(i, 1); continue; }
      P.life -= dt; if (P.life <= 0) { this.projImpact(P, null); continue; }
      if (P.homing && P.target && P.target.alive && !P.target.dying) { tmp.copy(P.target.pos).setY(P.target.pos.y + (P.target.flying ? 0 : 1.3)).sub(P.pos).normalize().multiplyScalar(P.vel.length()); P.vel.lerp(tmp, Math.min(1, dt * P.homing)); }
      P.vel.y += P.gravity * dt; P.pos.addScaledVector(P.vel, dt); P.mesh.position.copy(P.pos);
      if (P.kind !== 'fireball') P.mesh.lookAt(tmp4.copy(P.pos).add(P.vel));
      P.trailT -= dt; if (P.trailT <= 0) { P.trailT = 0.025; this.fx.trail(P.pos.x, P.pos.y, P.pos.z, this.bl.color, 1.6 * P.size, 0.28, P.kind === 'fireball' ? COL.fireDeep : null); }
      // hits
      let done = false;
      for (const e of this.enemies) {
        if (!e.alive || e.dying || P.hit.has(e)) continue;
        const ey = e.flying ? e.pos.y : e.pos.y + (e.type === 'tower' ? 8 : 1.3) * e.size;
        const er = e.type === 'tower' ? 5 : e.r + 0.4;
        const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z, dy = P.pos.y - ey;
        const hitT = e.type === 'tower' ? (dx * dx + dz * dz < (er + P.r) ** 2 && P.pos.y < e.pos.y + 19 && P.pos.y > e.pos.y) : (dx * dx + dy * dy + dz * dz < (er + P.r) ** 2);
        if (hitT) { P.hit.add(e); this.damageEnemy(e, P.dmg, { pos: P.pos, dir: P.vel, burn: P.burn, chill: P.chill, knock: 4 }); if (P.pierce-- <= 0) { this.projImpact(P, e); done = true; break; } }
      }
      if (done) continue;
      if (this.boss && this.boss.alive && !P.hit.has(this.boss) && this.boss.hitTest(P.pos, P.r)) { P.hit.add(this.boss); this.damageBoss(P.dmg, P.pos); this.projImpact(P, this.boss); continue; }
      const gy = this.world.heightAt(P.pos.x, P.pos.z); if (P.pos.y < gy + 0.3) { P.pos.y = gy + 0.3; this.projImpact(P, null, true); continue; }
      for (const s of this.world.settlements) { if (Math.abs(P.pos.x - s.x) > 70 || Math.abs(P.pos.z - s.z) > 70) continue; for (const h of s.houses) { if (!h.r || h.state === 'rubble' || h.state === 'falling') continue; if ((P.pos.x - h.x) ** 2 + (P.pos.z - h.z) ** 2 < h.r * h.r && P.pos.y < h.y + h.h && P.pos.y > h.y - 1) { this.hitHouse(h, P.dmg, P.kind === 'fireball' || P.kind === 'meteor'); this.projImpact(P, null, true); done = true; break; } } if (done) break; }
    }
  }
  projImpact(P, target, ground) {
    const pos = P.pos;
    const pw = { fireball: 1, whelp: 0.55, glob: 0.8, shard: 0.7, spine: 0.5, meteor: 2.4 }[P.kind] ?? 0.7;
    if (ground) _imp.copy(UPV); else _imp.copy(P.vel).normalize().multiplyScalar(-1).add(tmp4.set(0, 0.3, 0));
    this.fx.impact(pos.x, pos.y, pos.z, _imp, this.bl.color, pw, { hot: this.bl.hot, cone: ground ? 0.9 : 0.75 });
    if (P.kind === 'fireball' || P.kind === 'whelp') {
      const R = P.splash || 3; this.fx.explosion(pos.x, pos.y, pos.z, R * 0.6, this.bl.color, { hot: this.bl.hot, noSmoke: P.kind === 'whelp', noRing: P.kind === 'whelp' });
      if (P.splash) { this.splash(pos, R, P.dmg * 0.7, { burn: P.burn, skip: target }); if (ground && P.burn) this.addZone(pos, R * 0.7, 3, P.burn * this.dmgOut(), 'fire'); }
      Sound.play('hit', 0.3);
    } else if (P.kind === 'glob') { this.fx.burst(pos.x, pos.y, pos.z, this.bl.color, 14, 10, 1.8, 0.5, -10); this.addZone(V(pos.x, this.world.heightAt(pos.x, pos.z), pos.z), P.poolR, P.poolT, P.pool, 'acid'); this.splash(pos, P.poolR * 0.6, P.dmg * 0.5, { poison: P.pool * 0.5, skip: target }); }
    else if (P.kind === 'shard') this.fx.sparkBurst(pos.x, pos.y, pos.z, this.bl.hot, 6, 14, 1, 0.35);
    else if (P.kind === 'spine') this.fx.sparkBurst(pos.x, pos.y, pos.z, this.bl.color, 4, 10, 0.8, 0.3);
    else if (P.kind === 'meteor') { this.addTrauma(0.15); this.fx.explosion(pos.x, pos.y, pos.z, 8, this.bl.color, { hot: this.bl.hot }); this.splash(pos, 10, P.dmg, { burn: 6, houses: true, knock: 18 }); Sound.play('boom', 0.6); }
    this.killProj(P);
  }
  // radial damage
  splash(pos, R, dmg, o = {}) {
    for (const e of this.enemies) { if (!e.alive || e.dying || e === o.skip) continue; const d = e.pos.distanceTo(pos); const rr = R + e.r; if (d < rr || (!e.flying && Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < rr && pos.y - e.pos.y < R * 1.2)) this.damageEnemy(e, dmg, { pos, burn: o.burn, poison: o.poison, knock: o.knock ?? 6, noBlock: true }); }
    if (this.boss && this.boss.alive && o.skip !== this.boss && this.boss.hitTest(pos, R)) this.damageBoss(dmg, pos);
    if (o.houses !== false) for (const s of this.world.settlements) { if (Math.hypot(pos.x - s.x, pos.z - s.z) > s.r + R + 10) continue; for (const h of s.houses) if (h.r && Math.hypot(pos.x - h.x, pos.z - h.z) < R + h.r && pos.y < h.y + h.h + R) this.hitHouse(h, dmg * 0.6, !!o.burn || o.houses === true); }
  }
  hitLine(a, b, w, dmg, o = {}) {
    const ab = tmp4.subVectors(b, a), L2 = ab.lengthSq();
    for (const e of this.enemies) {
      if (!e.alive || e.dying) continue; const c = tmp.copy(e.pos); if (!e.flying) c.y += 1.3 * e.size;
      const t = clamp(tmp2.subVectors(c, a).dot(ab) / L2, 0, 1); const d = tmp3.copy(a).addScaledVector(ab, t).distanceTo(c);
      if (d < w + e.r) this.damageEnemy(e, dmg, { pos: c, quiet: o.beam, knock: 0.5, noBlock: true });
    }
    if (this.boss && this.boss.alive) { const c = this.boss.aimPoint; const t = clamp(tmp2.subVectors(c, a).dot(ab) / L2, 0, 1); if (tmp3.copy(a).addScaledVector(ab, t).distanceTo(c) < w + this.boss.r) this.damageBoss(dmg, c, true); }
    for (const s of this.world.settlements) for (const h of s.houses) { if (!h.r) continue; tmp.set(h.x, h.y + h.h * 0.4, h.z); const t = clamp(tmp2.subVectors(tmp, a).dot(ab) / L2, 0, 1); if (tmp3.copy(a).addScaledVector(ab, t).distanceTo(tmp) < w + h.r) this.hitHouse(h, dmg, true); }
  }
  hitHouse(h, dmg, fire) { const r = this.world.damageHouse(h, dmg, fire); if (r === 'hit' && Math.random() < 0.3) this.fx.sparkBurst(h.x, h.y + h.h * 0.5, h.z, COL.ember, 3, 8, 1, 0.5); }
  onHouseDestroyed(h) {
    this.addTrauma(h.kind === 'chapel' ? 0.3 : 0.1); Sound.play('boom', h.kind === 'hay' ? 0.3 : 0.7);
    const n = h.kind === 'chapel' ? 10 : h.kind === 'hay' ? 1 : 3; for (let i = 0; i < n; i++) this.dropOrb(V(h.x + rand(-3, 3), h.y + 3, h.z + rand(-3, 3)), 3.5, 'xp');
    this.essence += h.kind === 'chapel' ? 6 : 1;
    if (Math.random() < 0.25) this.dropOrb(V(h.x, h.y + 3, h.z), 0, 'meat');
    if (h.kind === 'chapel' && !h.s.conquered) { const sh = this.shieldState(h.s); this.ui.banner(`The bell of ${h.s.name} falls`, sh.burned >= sh.need ? 'The Heartlantern is unshielded' : `Burn ${sh.need - sh.burned} more houses to break its shield`, 2600); }
    if (h.kind === 'house' && !h.s.conquered) { const sh = this.shieldState(h.s); if (sh.burned === sh.need && !sh.chapel) this.ui.banner('The shield breaks', `Destroy the Heartlantern of ${h.s.name}`, 2400); }
  }

  // ======================= CLAW (huge AoE rend) =======================
  useClaw() {
    const p = this.player; if (p.clawCd > 0 || p.lunge) return;
    p.clawCd = 3.2 * this.mods.clawCd; this.dragon.claw();
    const dir = tmp.copy(this.aim.target ? this.aim.dir : this.camF).normalize();
    p.lunge = { dir: dir.clone(), speed: 95 + p.stage * 10, t: 0.22 };
    Sound.play('whoosh', 0.8);
  }
  clawSweep() {
    const p = this.player, st = STAGES[p.stage], m = this.mods, sc = this.scale();
    const R = st.claw * m.clawRad * (1 + 0.08 * this.G.clawcraft), dmg = 42 * this.dmgOut() * m.clawDmg * (1 + p.stage * 0.15);
    const yaw = Math.atan2(p.facing.x, p.facing.z);
    this.fx.slash(p.pos, R, this.bl.color, yaw, 0, 0.34); this.fx.slash(p.pos, R * 0.85, this.bl.hot, yaw + 1.2, 0.3, 0.3); this.fx.slash(p.pos, R * 1.05, this.bl.color, yaw - 1.4, -0.25, 0.38);
    const gY = this.world.heightAt(p.pos.x, p.pos.z); const low = p.pos.y - gY < R * 0.9;
    this.fx.shockwave(p.pos.x, p.pos.y, p.pos.z, R * 1.15, this.bl.color, 0.4);
    if (low) { this.fx.shockwave(p.pos.x, gY, p.pos.z, R * 1.2, this.bl.color, 0.5); this.fx.debris(p.pos.x, gY + 1, p.pos.z, 10, 1, 16, 0x2a2018); }
    this.fx.sparkBurst(p.pos.x, p.pos.y, p.pos.z, this.bl.hot, 26, R * 1.5, 1.6, 0.5);
    this.fx.flash(p.pos.x, p.pos.y, p.pos.z, this.bl.color, 220, R * 3, 0.3);
    let hits = 0;
    for (const e of this.enemies) {
      if (!e.alive || e.dying) continue; const d = e.pos.distanceTo(p.pos), d2 = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      if (d < R + e.r || (!e.flying && d2 < R + e.r && low)) { hits++; tmp.subVectors(e.pos, p.pos).setY(0).normalize(); if (hits <= 16) { _imp.copy(tmp).setY(0.45); this.fx.impact(e.pos.x, e.pos.y + (e.flying ? 0 : 1.2 * e.size), e.pos.z, _imp, this.bl.color, 1.1, { hot: this.bl.hot }); } this.damageEnemy(e, dmg, { pos: e.pos, dir: tmp, knock: 26, noBlock: true, stun: 0.5, claw: true }); }
    }
    if (this.boss && this.boss.alive && this.boss.hitTest(p.pos, R)) { const a = this.boss.aimPoint; _imp.subVectors(a, p.pos).normalize(); this.fx.impact(a.x, a.y, a.z, _imp, this.bl.color, 1.8, { hot: this.bl.hot }); this.damageBoss(dmg * 1.2, a); hits++; }
    for (const s of this.world.settlements) { if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) > s.r + R + 10) continue; for (const h of s.houses) if (h.r && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) < R + h.r && p.pos.y < h.y + h.h + R * 0.6) { this.hitHouse(h, dmg * 0.9, false); hits++; } }
    // Mace Tail: a second, wider shockwave
    if (m.tailWave > 0) {
      const R2 = R * (1.35 + m.tailWave * 0.12); this.after(0.16, () => {
        if (this.state !== 'run') return; this.fx.shockwave(p.pos.x, p.pos.y, p.pos.z, R2, this.bl.hot, 0.5); if (low) this.fx.shockwave(p.pos.x, gY, p.pos.z, R2, this.bl.hot, 0.55);
        for (const e of this.enemies) if (e.alive && !e.dying && e.pos.distanceTo(p.pos) < R2 + e.r) this.damageEnemy(e, dmg * 0.45 * m.tailWave, { pos: e.pos, knock: 14, noBlock: true });
        this.addTrauma(0.08); Sound.play('boom', 0.4);
      });
    }
    this.addTrauma(0.1 + Math.min(hits, 8) * 0.01); if (hits) this.hitStop = 0.06; this.fovKick = 6;
    Sound.play('claw', 1);
  }

  // ======================= ROAR (bloodline special) =======================
  useRoar() {
    const p = this.player; if (p.roarCd > 0) return;
    const rr = this.bl.roar, st = STAGES[p.stage], m = this.mods;
    p.roarCd = rr.cd * m.roarCd * (1 - 0.08 * this.G.roarcraft);
    const R = rr.radius * (0.85 + p.stage * 0.18) * m.roarRad, dmg = rr.dmg * st.roar * this.dmgOut() * m.roarDmg;
    this.dragon.roar(); Sound.play('roar', 0.6 + p.stage * 0.1);
    this.addTrauma(0.3); this.fovKick = 12; this.hitStop = 0.08;
    this.gfx.u.uFlashCol.value.set(this.bl.color); this.flashK = 0.32;
    const c = p.pos.clone(), gY = this.world.heightAt(c.x, c.z);
    this.fx.shockwave(c.x, c.y, c.z, R, this.bl.color, 0.6); this.fx.shockwave(c.x, c.y, c.z, R * 0.7, this.bl.hot, 0.45);
    this.fx.shockwave(c.x, gY, c.z, R * 1.1, this.bl.color, 0.7);
    this.fx.flash(c.x, c.y, c.z, this.bl.color, 500, R * 3, 0.5);
    const inR = (e) => e.pos.distanceTo(c) < R + e.r || (!e.flying && Math.hypot(e.pos.x - c.x, e.pos.z - c.z) < R && c.y - e.pos.y < R * 1.1);
    const targets = this.enemies.filter((e) => e.alive && !e.dying && inR(e));
    const bossIn = this.boss && this.boss.alive && this.boss.hitTest(c, R);
    for (const e of targets) e.fear = Math.max(e.fear, 2.5);
    switch (rr.kind) {
      case 'inferno': {
        for (let i = 0; i < 90 * this.fx.density; i++) { const a = rand(0, TAU), s = rand(0.5, 1); this.fx.glow(c.x, c.y, c.z, Math.cos(a) * R * 1.6 * s, rand(-4, 8), Math.sin(a) * R * 1.6 * s, rand(0.5, 0.8), 5, 2, COL.fireHot, 1, 2.2, 0, this.bl.color); }
        for (const e of targets) this.damageEnemy(e, dmg, { pos: e.pos, burn: rr.burn, knock: 30, noBlock: true });
        if (bossIn) this.damageBoss(dmg, this.boss.aimPoint);
        for (const s of this.world.settlements) for (const h of s.houses) if (h.r && Math.hypot(h.x - c.x, h.z - c.z) < R + h.r && c.y < h.y + h.h + R) this.hitHouse(h, dmg * 0.8, true);
        break;
      }
      case 'freeze': {
        for (let i = 0; i < 70 * this.fx.density; i++) { const a = rand(0, TAU); this.fx.glow(c.x, c.y, c.z, Math.cos(a) * R * 1.3, rand(-3, 3), Math.sin(a) * R * 1.3, 0.7, 3, 0.6, COL.white, 0.9, 2, 0, this.bl.color); }
        for (const e of targets) { this.damageEnemy(e, dmg, { pos: e.pos, knock: 4, noBlock: true }); if (e.alive && !e.dying) { e.frozen = rr.freeze; setEnemyMat(e, EMAT.frozen); } }
        if (bossIn) this.damageBoss(dmg, this.boss.aimPoint);
        break;
      }
      case 'thunder': {
        const list = [...targets].sort(() => Math.random() - 0.5); const n = rr.strikes + p.stage * 2;
        for (let i = 0; i < n; i++) this.after(i * 0.09, () => {
          if (this.state !== 'run') return; let e = list[i % Math.max(1, list.length)]; let at;
          if (e && e.alive && !e.dying) at = e.pos.clone().setY(e.pos.y + 1); else { const a = rand(0, TAU), r = rand(0, R); at = V(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r); at.y = this.world.heightAt(at.x, at.z); e = null; }
          this.fx.lightning(V(at.x + rand(-6, 6), at.y + 70, at.z + rand(-6, 6)), at, this.bl.color, 0.7, 0.2, 9); this.fx.explosion(at.x, at.y, at.z, 4, this.bl.color, { hot: COL.white, noSmoke: true });
          this.splash(at, 6 + p.stage, dmg * 0.6, { knock: 10 }); Sound.play('zap', 0.6);
        });
        if (bossIn) for (let i = 0; i < 4; i++) this.after(i * 0.2, () => { if (this.boss && this.boss.alive) { this.fx.lightning(V(this.boss.aimPoint.x, this.boss.aimPoint.y + 60, this.boss.aimPoint.z), this.boss.aimPoint, this.bl.color, 0.8, 0.2, 9); this.damageBoss(dmg * 0.5, this.boss.aimPoint); } });
        break;
      }
      case 'plague': {
        for (let i = 0; i < 40 * this.fx.density; i++) { const a = rand(0, TAU), r = rand(0, R); this.fx.smokePuff(c.x + Math.cos(a) * r, c.y + rand(-6, 2), c.z + Math.sin(a) * r, 2.2, new THREE.Color(0x3a6a10), 0.55); }
        this.addZone(V(c.x, gY, c.z), R * 0.75, 5, rr.dps * this.dmgOut() * m.roarDmg, 'acid');
        for (const e of targets) { this.damageEnemy(e, dmg, { pos: e.pos, poison: rr.dps * this.dmgOut(), knock: 10, noBlock: true }); e.plague = true; }
        if (bossIn) this.damageBoss(dmg, this.boss.aimPoint);
        break;
      }
      case 'singularity': {
        const at = this.aim.target ? (this.aim.target.isBoss ? this.aim.target.aimPoint.clone() : this.aim.target.pos.clone()) : c.clone().addScaledVector(this.camF, 30);
        this.addZone(at, R, 2.2, dmg, 'void');
        break;
      }
    }
  }

  // ======================= UPGRADE WEAPONS =======================
  updateWeapons(dt) {
    const p = this.player, L = this.levels, sc = this.scale(), dm = this.dmgOut();
    const near = (R, n = 1) => { const out = []; for (const e of this.enemies) { if (!e.alive || e.dying || e.type === 'villager' && out.length) continue; const d = e.pos.distanceTo(p.pos); if (d < R) out.push([d, e]); } out.sort((a, b) => a[0] - b[0]); return out.slice(0, n).map((x) => x[1]); };
    const tick = (k, cd) => { this.wpnT[k] = (this.wpnT[k] || 0) - dt; if (this.wpnT[k] <= 0) { this.wpnT[k] = cd; return true; } return false; };
    // Ember Orbit
    const no = L.orbit ? L.orbit + 1 : 0;
    while (this.orbitBalls.length < no) { const o = new THREE.Group(); o.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(this.bl.hot).multiplyScalar(1.25) }))); const s = sprite(glowTex(), this.bl.color, 0.5); s.scale.setScalar(2.4); o.add(s); this.scene.add(o); this.orbitBalls.push({ g: o, hit: new Map() }); }
    this.orbitBalls.forEach((ob, i) => {
      const R = (6 + L.orbit * 0.8) * sc, a = this.time * (2.2 + L.orbit * 0.15) + (i / no) * TAU;
      ob.g.position.set(p.pos.x + Math.cos(a) * R, p.pos.y + Math.sin(a * 2) * 1.2, p.pos.z + Math.sin(a) * R); ob.g.scale.setScalar(sc * (0.8 + L.orbit * 0.08));
      if (Math.random() < 0.5) this.fx.trail(ob.g.position.x, ob.g.position.y, ob.g.position.z, this.bl.color, 1.5 * sc, 0.25);
      for (const e of this.enemies) { if (!e.alive || e.dying) continue; const ey = e.flying ? e.pos.y : e.pos.y + 1.3 * e.size; if ((e.pos.x - ob.g.position.x) ** 2 + (ey - ob.g.position.y) ** 2 + (e.pos.z - ob.g.position.z) ** 2 < (e.r + 2 * sc) ** 2) { const last = ob.hit.get(e) || 0; if (this.time - last > 0.45) { ob.hit.set(e, this.time); this.damageEnemy(e, 12 * dm * (1 + L.orbit * 0.15), { pos: ob.g.position, burn: 4, knock: 6 }); } } }
    });
    // Brood Whelps
    const nw = L.whelps || 0;
    while (this.whelps.length < nw) { const d = new Dragon({ bloodline: this.bl.id, palette: this.save.palette }); d.setGrowth(0.6, {}); d.root.scale.setScalar(0.42); this.scene.add(d.root); this.whelps.push({ d, pos: p.pos.clone(), vel: V(), cd: rand(0.3, 1), q: new THREE.Quaternion() }); this.fx.burst(p.pos.x, p.pos.y, p.pos.z, this.bl.color, 20, 10, 2, 0.6); }
    this.whelps.forEach((w, i) => {
      const a = this.time * 0.8 + (i / Math.max(1, nw)) * TAU, R = 9 * sc + 4;
      tmp.set(p.pos.x + Math.cos(a) * R, p.pos.y + 3 + Math.sin(this.time * 2 + i) * 2, p.pos.z + Math.sin(a) * R);
      w.vel.lerp(tmp.sub(w.pos).multiplyScalar(3), Math.min(1, dt * 3)); w.pos.addScaledVector(w.vel, dt); w.d.root.position.copy(w.pos);
      w.cd -= dt; const t = near(80, 1)[0];
      const face = t ? tmp2.subVectors(t.pos, w.pos).normalize() : tmp2.copy(w.vel).normalize();
      const dmy = this._d; dmy.position.copy(w.pos); dmy.lookAt(tmp3.copy(w.pos).add(face)); w.q.slerp(dmy.quaternion, 1 - Math.exp(-8 * dt)); w.d.root.quaternion.copy(w.q);
      w.d.setGrowth(Math.min(2.5, 0.6 + L.whelps * 0.5), {}); w.d.update(dt, { flap: 1, breathing: w.cd < 0.15 });
      if (t && w.cd <= 0) { w.cd = 1.1 - L.whelps * 0.12; const o = w.d.mouths[0].getWorldPosition(V()); this.spawnProj('whelp', o, tmp3.copy(t.pos).setY(t.pos.y + (t.flying ? 0 : 1.2)).sub(o).normalize().multiplyScalar(85), { dmg: 9 * dm * (1 + L.whelps * 0.2), splash: 3.5, burn: 2, size: 0.7, r: 1 }); }
    });
    // Spine Volley
    if (L.spines && tick('spines', 2.4 - L.spines * 0.18)) {
      const ts = near(90, L.spines + 2); const from = tmp.copy(p.pos).add(tmp2.set(0, 1.5 * sc, 0));
      ts.forEach((t, k) => { const v = V(rand(-1, 1), rand(0.8, 1.4), rand(-1, 1)).normalize().multiplyScalar(45); this.spawnProj('spine', from, v, { dmg: 13 * dm * (1 + L.spines * 0.12), homing: 5, target: t, life: 2.5, r: 1.2 }); });
      if (ts.length) Sound.play('shard', 0.3);
    }
    // Meteor Call
    if (L.meteor && tick('meteor', 5 - L.meteor * 0.45)) {
      const ts = near(90, L.meteor); for (const t of ts) { const at = t.pos.clone(); at.y = this.world.heightAt(at.x, at.z); this.fx.warn(at.x, at.y, at.z, 10, 1.0, this.bl.color); this.spawnProj('meteor', V(at.x + rand(-20, 20), at.y + 90, at.z + rand(-20, 20)), V(0, 0, 0), { dmg: 40 * dm * (1 + L.meteor * 0.15), life: 3, r: 2, size: 1 + L.meteor * 0.1 }).homingTo = at; }
      for (const P of this.projs) if (P.homingTo) { P.vel.subVectors(P.homingTo, P.pos).multiplyScalar(1 / 1.0); P.homingTo = null; }
    }
    // Storm Crown
    this.crown.visible = !!L.storm;
    if (L.storm) {
      this.crown.position.copy(p.pos).add(tmp.set(0, 3 * sc + 1, 0)); this.crown.rotation.y += dt * 3; this.crown.scale.setScalar(sc * (1 + L.storm * 0.12));
      if (tick('storm', 3 - L.storm * 0.32)) { const ts = near(70, L.storm); for (const t of ts) { const to = t.pos.clone().setY(t.pos.y + (t.flying ? 0 : 1.3)); this.fx.lightning(this.crown.position, to, 0xd8c8ff, 0.35, 0.16, 7); this.damageEnemy(t, 22 * dm * (1 + L.storm * 0.12), { pos: to, stun: 0.4 }); } if (ts.length) Sound.play('zap', 0.4); }
    }
    // Flame Wake
    if (L.wake && p.vel.length() > 14 && tick('wake', 0.22)) { const gy = this.world.heightAt(p.pos.x, p.pos.z); const y = p.pos.y - gy < 30 ? gy : p.pos.y - 2; this.addZone(V(p.pos.x, y, p.pos.z), 4 + L.wake, 2.6, 8 * dm * L.wake, 'fire', p.pos.y - gy >= 30); }
    // Dread Aura
    this.auraRing.visible = !!L.aura;
    if (L.aura) {
      const R = (9 + L.aura * 2.5) * sc, gyA = this.world.heightAt(p.pos.x, p.pos.z), altA = p.pos.y - gyA; this.auraRing.position.set(p.pos.x, altA < 45 ? gyA + 0.6 : p.pos.y - 2, p.pos.z); this.auraRing.scale.setScalar(R); this.auraRing.material.opacity = (0.22 + Math.sin(this.time * 4) * 0.06) * (altA < 45 ? 1 : 0.5); this.auraRing.rotation.z += dt;
      if (Math.random() < 0.8) { const a = rand(0, TAU); this.fx.glow(p.pos.x + Math.cos(a) * R, this.auraRing.position.y, p.pos.z + Math.sin(a) * R, 0, rand(2, 5), 0, 0.8, 1.8 * sc, 0.3, 0x8a20ff, 0.6); }
      if (tick('aura', 0.35)) for (const e of this.enemies) if (e.alive && !e.dying && e.pos.distanceTo(p.pos) < R + e.r) this.damageEnemy(e, 10 * L.aura * dm * 0.35, { pos: e.pos, quiet: true, knock: 0 });
    }
    // Phoenix egg
    this.egg.visible = p.revives > 0 && !!L.phoenix;
    if (this.egg.visible) { const a = this.time * 1.4; this.egg.position.set(p.pos.x + Math.cos(a) * 5 * sc, p.pos.y + 2 * sc, p.pos.z + Math.sin(a) * 5 * sc); this.egg.scale.setScalar(sc); }
  }

  // ======================= DAMAGE =======================
  damageEnemy(e, dmg, o = {}) {
    if (!e.alive || e.dying) return;
    if (e.type === 'heart' && e.settlement && (this.boss || this.shieldState(e.settlement).on)) {
      if (!o.quiet && Math.random() < 0.4) { this.fx.sparkBurst(e.pos.x, e.pos.y, e.pos.z, COL.gold, 4, 12, 1, 0.3); this.ui.hud.num(e.pos, this.boss ? 'SEALED' : 'SHIELDED', false, '#ffd890'); }
      return;
    }
    let crit = false; if (Math.random() < this.mods.crit) { crit = true; dmg *= 2; }
    if (e.frozen > 0) dmg *= 1.6;
    // Shieldwardens block attacks from the front (claws, roars and splash ignore this)
    if (e.type === 'shield' && !o.noBlock && o.dir) { _dA.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)); _dB.copy(o.dir).setY(0).normalize(); if (_dA.dot(_dB) < -0.35) { dmg *= 1 - e.def.block; if (!o.quiet) { this.fx.sparkBurst(e.pos.x, e.pos.y + 1.5, e.pos.z, COL.gold, 5, 14, 1, 0.3); if (Math.random() < 0.3) this.ui.hud.num(e.pos, 'BLOCKED', false, '#ffd890'); } } }
    e.hp -= dmg; e.hitShow = 3; e.aggro = true;
    if (this.mods.leech) this.player.hp = Math.min(this.player.maxHp, this.player.hp + dmg * this.mods.leech);
    if (o.burn) { e.burnT = 3; e.burnDps = Math.max(e.burnDps, o.burn * this.dmgOut()); }
    if (o.poison) { e.poisT = 4; e.poisDps = Math.max(e.poisDps, o.poison); }
    if (o.chill) { e.slowT = 2; e.slow = Math.min(0.6, o.chill); }
    if (o.stun) e.stun = Math.max(e.stun, o.stun);
    if (!e.def.structure && o.knock) { if (o.dir) _dA.copy(o.dir); else _dA.subVectors(e.pos, o.pos || this.player.pos); _dA.setY(0); if (_dA.lengthSq() > 0) _dA.normalize(); e.vel.addScaledVector(_dA, o.knock / Math.max(1, e.size * (e.type === 'shield' ? 2 : 1))); if (e.flying) e.vel.y += o.knock * 0.2; }
    // hit flash on every damage tick: a 60 ms white pop. Ticks of fire, poison and beams flash softer and at most a few times a second
    if (!o.quiet || this.time - (e.flashAt ?? -9) > (o.beam ? 0.16 : 0.4)) { e.flashAt = this.time; e.flashT = 0.06; e.flashLv = o.quiet ? 1 : 0; setEnemyMat(e, EMAT.hit[e.flashLv]); }
    if (!o.quiet) this.ui.hud.num(o.pos || e.pos, Math.round(dmg), crit);
    if (e.hp <= 0) this.killEnemy(e, o);
    else if (!o.quiet) { this.ui.hitMarker(false); if (Math.random() < 0.5) Sound.play('hit', 0.25); }
  }
  damageBoss(dmg, at, quiet) {
    const b = this.boss; if (!b || !b.alive || this.cine) return;
    let crit = Math.random() < this.mods.crit; if (crit) dmg *= 2; dmg *= b.onHit(dmg, at);
    b.hp -= dmg; b.flash(quiet); if (this.mods.leech) this.player.hp = Math.min(this.player.maxHp, this.player.hp + dmg * this.mods.leech * 0.5);
    if (!quiet) { this.ui.hud.num(at || b.aimPoint, Math.round(dmg), crit); this.ui.hitMarker(false); }
    if (b.hp <= 0) this.killBoss();
  }
  killEnemy(e, o = {}) {
    e.dying = 0.9; e.alive = true; e.hp = 0; this.kills++;
    const p = e.pos.clone(); if (!e.flying) p.y += 1.2 * e.size;
    const nOrbs = Math.min(8, Math.max(1, Math.round(e.xp / 6))); for (let i = 0; i < nOrbs; i++) this.dropOrb(p.clone().add(V(rand(-1, 1), rand(0, 1), rand(-1, 1))), (e.xp * this.mods.xp) / nOrbs, e.elite ? 'gold' : 'xp');
    this.essence += e.ess;
    if ((e.type === 'villager' && Math.random() < 0.07) || (e.elite && Math.random() < 0.5)) this.dropOrb(p.clone(), 0, 'meat');
    if (e.elite || e.type === 'wagon') this.dropChest(p.clone());
    // death visuals
    if (e.type === 'villager' || e.def.prey) { this.fx.burst(p.x, p.y, p.z, COL.blood, 10, 9, 1.4, 0.6, -20); }
    else if (e.frozen > 0) { this.fx.sparkBurst(p.x, p.y, p.z, COL.white, 18, 18, 1.6, 0.6); this.fx.burst(p.x, p.y, p.z, 0x9fe8ff, 10, 10, 1.6, 0.5); }
    else if (e.def.structure) { this.fx.explosion(p.x, e.type === 'tower' ? e.pos.y + 14 : p.y, p.z, e.type === 'heart' ? 14 : 8, COL.fire); this.fx.debris(p.x, p.y + 4, p.z, 14, 1.4, 22, 0x3a3842); this.addTrauma(0.2); Sound.play('boom', 0.8); }
    else { this.fx.burst(p.x, p.y, p.z, TIERS[e.tier - 1].glow, 10, 10, 1.6, 0.5); if (e.burnT > 0) this.fx.explosion(p.x, p.y, p.z, 2.5, COL.fire, { noRing: true }); }
    if (e.type === 'villager' || e.def.prey) this.fx.impact(p.x, p.y, p.z, null, COL.blood, 0.7, { hot: 0xff5a40, grav: -55, speed: 22, width: 0.2 });
    else if (e.frozen > 0) this.fx.impact(p.x, p.y, p.z, null, 0x9fe8ff, 1.2, { hot: COL.white, grav: -40 });
    else if (e.def.structure) this.fx.impact(p.x, e.type === 'tower' ? e.pos.y + 14 : p.y, p.z, UPV, COL.fire, e.type === 'heart' ? 3 : 2, { hot: COL.fireHot, cone: 1.1, speed: 44 });
    else this.fx.impact(p.x, p.y, p.z, null, TIERS[e.tier - 1].glow, 0.9 + Math.min(1, e.size * 0.25) + (e.elite ? 0.6 : 0), { hot: COL.white });
    if (e.type === 'wisp') this.fx.burst(p.x, p.y, p.z, COL.gold, 14, 12, 1.8, 0.5);
    if (e.plague) { this.fx.burst(p.x, p.y, p.z, this.bl.color, 16, 12, 1.8, 0.5); this.splash(p, 8, (this.bl.roar.dps || 20) * this.dmgOut(), { poison: 14 * this.dmgOut(), skip: e, houses: false }); }
    if (e.type === 'heart') this.conquer(e.settlement);
    this.ui.hitMarker(true); if (e.type !== 'villager') Sound.play('kill', 0.5); else if (Math.random() < 0.4) Sound.play('scream', 0.35);
    e.vel.set(rand(-4, 4), e.flying ? -4 : 8, rand(-4, 4)); e.spin = rand(-6, 6);
  }

  // ======================= ENEMIES =======================
  updateEnemies(dt, passive) {
    const p = this.player, cam = this.camera.position;
    let alive = 0;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dying) {
        if (e.flashT > 0) { e.flashT -= dt; if (e.flashT <= 0) setEnemyMat(e, EMAT.body); }
        e.dying -= dt; e.vel.y -= 20 * dt; e.pos.addScaledVector(e.vel, dt); e.g.position.copy(e.pos); e.g.rotation.x += (e.spin || 3) * dt; e.g.scale.setScalar(e.size * Math.max(0.01, e.dying / 0.9));
        if (e.dying <= 0) { e.alive = false; this.scene.remove(e.g); this.enemies.splice(i, 1); if (p.tether && p.tether.e === e) p.tether = null; }
        continue;
      }
      alive++;
      const dist = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      // despawn stragglers far away (not village defenders)
      if (!e.settlement && !e.def.structure && dist > 480) { e.alive = false; this.scene.remove(e.g); this.enemies.splice(i, 1); continue; }
      const active = dist < 260 || e.aggro;
      if (!passive && active) updateEnemyAI(this, e, dt);
      if (e.dest && !e.aggro && !e.stun && !e.frozen) { const dx = e.dest.x - e.pos.x, dz = e.dest.z - e.pos.z, L = Math.hypot(dx, dz); if (L > 20) { e.vel.x = damp(e.vel.x, (dx / L) * 4.5, 3, dt); e.vel.z = damp(e.vel.z, (dz / L) * 4.5, 3, dt); e.yaw = Math.atan2(e.vel.x, e.vel.z); } else e.dest = null; }
      // status
      if (e.stun > 0) e.stun -= dt; if (e.fear > 0) e.fear -= dt; if (e.slowT > 0) e.slowT -= dt;
      if (e.frozen > 0) { e.frozen -= dt; if (e.frozen <= 0) setEnemyMat(e, EMAT.body); }
      if (e.flashT > 0) { e.flashT -= dt; if (e.flashT <= 0) setEnemyMat(e, e.frozen > 0 ? EMAT.frozen : EMAT.body); else if (e.flashT < 0.03 && e.flashLv === 0) { e.flashLv = 1; setEnemyMat(e, EMAT.hit[1]); } }
      if (e.burnT > 0) { e.burnT -= dt; this.damageEnemy(e, e.burnDps * dt, { quiet: true }); if (Math.random() < 0.35 && dist < 200) this.fx.fire(e.pos.x, e.pos.y + (e.flying ? 0 : 1.2 * e.size), e.pos.z, 0.5 * e.size); if (e.burnT <= 0) e.burnDps = 0; }
      if (e.poisT > 0) { e.poisT -= dt; this.damageEnemy(e, e.poisDps * dt, { quiet: true }); if (Math.random() < 0.2 && dist < 200) this.fx.glow(e.pos.x, e.pos.y + 1.5, e.pos.z, 0, 2, 0, 0.6, 1, 0.3, 0x8dff3a, 0.8); }
      if (!e.alive || e.dying) continue;
      e.hitShow = Math.max(0, e.hitShow - dt);
      // physics
      if (!e.def.structure) {
        e.pos.addScaledVector(e.vel, dt);
        if (!e.flying) { e.vel.multiplyScalar(Math.exp(-3 * dt)); const gy = this.world.heightAt(e.pos.x, e.pos.z); e.pos.y = gy; }
        else { const gy = this.world.heightAt(e.pos.x, e.pos.z); if (e.pos.y < gy + 3) { e.pos.y = gy + 3; e.vel.y = Math.abs(e.vel.y); } e.vel.multiplyScalar(Math.exp(-0.6 * dt)); }
        const sp = Math.hypot(e.vel.x, e.vel.z);
        e.walkPh += dt * sp * 1.2;
        e.g.position.set(e.pos.x, e.pos.y + (e.flying ? 0 : Math.abs(Math.sin(e.walkPh)) * 0.18 * e.size), e.pos.z);
        e.g.rotation.set(0, e.yaw, e.flying ? 0 : Math.sin(e.walkPh) * 0.06);
        if (e.type === 'hawk') { if (sp > 1) e.yaw = Math.atan2(e.vel.x, e.vel.z); for (const w of e.parts.wings || []) w.rotation.z = Math.sin(this.time * 10 + e.seed) * 0.6; e.g.rotation.z = -clamp(e.vel.x * 0.01, -0.5, 0.5); }
        if (e.type === 'wisp') { e.g.rotation.y += dt * 2; const armK = e.arm ? 1 + (0.65 - e.arm) * 1.2 : 1; e.g.scale.setScalar(e.size * armK); if (e.parts.aura) e.parts.aura.material.color.set(e.arm && Math.sin(this.time * 40) > 0 ? 0xff2a3c : TIERS[e.tier - 1].glow); }
        if (e.parts.arm && !e.wind && e.type !== 'villager') e.parts.arm.rotation.x = damp(e.parts.arm.rotation.x, Math.sin(e.walkPh) * 0.4, 6, dt);
      } else {
        e.g.position.copy(e.pos); e.g.rotation.y = e.type === 'heart' ? e.g.rotation.y + dt * 0.6 : e.yaw;
        if (e.type === 'heart') { const s = e.settlement; const shielded = this.shieldState(s).on; e.g.position.y = e.pos.y + Math.sin(this.time * 2) * 0.6; if (e.parts.aura) e.parts.aura.material.opacity = shielded ? 0.5 + Math.sin(this.time * 3) * 0.15 : 0.95; e.shielded = shielded; }
      }
      // villages wake up
      if (e.type === 'heart' && !e.settlement.awake && dist < 230) this.wakeVillage(e.settlement);
      // bell chapels call reinforcements while they stand
      if (e.type === 'heart' && e.settlement.awake && dist < 170 && !e.settlement.conquered) {
        const s = e.settlement; s.bellT = (s.bellT ?? 12) - dt;
        if (s.bellT <= 0 && s.chapel.state === 'intact') { s.bellT = 26; Sound.play('bell', 0.9); this.ui.toast(`The bell of ${s.name} calls for help`, 2200); for (let k = 0; k < 4 + this.tier; k++) { const a = rand(0, TAU); this.spawnEnemy(pick(['spear', 'archer', 'shield', this.tier >= 3 ? 'priest' : 'spear']), s.x + Math.cos(a) * 50, s.z + Math.sin(a) * 50, { settlement: s, aggro: true }); } }
      }
    }
    this.aliveCount = alive;
  }
  // ---- enemy attacks ----
  enemyFire(e) {
    const p = this.player, def = e.def, dmg = def.dmg * e.dmgMul;
    const from = e.pos.clone().add(V(0, (e.flying ? 0 : 2.1) * e.size, 0));
    if (e.type === 'tower') from.y = e.pos.y + 17.6;
    const lead = (sp) => { const t = from.distanceTo(p.pos) / sp; return p.pos.clone().addScaledVector(p.vel, t * 0.8); };
    switch (e.type) {
      case 'spear': { const tgt = lead(55), T = clamp(from.distanceTo(tgt) / 55, 0.5, 2.2); const v = V((tgt.x - from.x) / T, (tgt.y - from.y) / T + 0.5 * 20 * T, (tgt.z - from.z) / T); this.shots.spawn({ kind: 'spear', pos: from, vel: v, dmg, gravity: -20, r: 1.6, life: T + 1 }); Sound.play('enemyShot', 0.35); break; }
      case 'archer': { const tgt = e.aim || lead(130); this.shots.spawn({ kind: 'bolt', pos: from, vel: tgt.clone().sub(from).normalize().multiplyScalar(130), dmg, r: 1.5, life: 2 }); Sound.play('enemyShot', 0.45); break; }
      case 'priest': { const n = e.tier >= 3 ? 2 : 1; for (let k = 0; k < n; k++) this.shots.spawn({ kind: 'orb', pos: from.clone().add(V(0, 2.5, 0)), vel: V(rand(-6, 6), 10, rand(-6, 6)), dmg, r: 2.2, life: 7, homing: 1.2, speed: 24 + e.tier * 2 }); Sound.play('enemyShot', 0.3); break; }
      case 'mortar': { const tgt = lead(40); this.lobShell(from, tgt, clamp(from.distanceTo(tgt) / 45, 1.4, 2.6), { dmg, splash: def.splash * (1 + (e.tier - 1) * 0.1) }); Sound.play('boom', 0.25); break; }
      case 'ballista': { const tgt = e.aim || lead(140); this.shots.spawn({ kind: 'harpoon', pos: from, vel: tgt.clone().sub(from).normalize().multiplyScalar(140), dmg, r: 2.2, life: 2, tether: e }); Sound.play('enemyShot', 0.6); break; }
      case 'hawk': { const dir = lead(95).sub(from).normalize(); for (let k = -1; k <= 1; k++) this.shots.spawn({ kind: 'dart', pos: from.clone(), vel: dir.clone().applyAxisAngle(UPV, k * 0.08).multiplyScalar(95), dmg, r: 1.4, life: 2 }); Sound.play('enemyShot', 0.3); break; }
    }
  }
  enemySlam(e, R, dmg) {
    this.fx.shockwave(e.pos.x, e.pos.y, e.pos.z, R, COL.enemy, 0.45); this.fx.sparkBurst(e.pos.x, e.pos.y + 1, e.pos.z, COL.enemyCore, 10, 16, 1.2, 0.4);
    this.areaHitPlayer(e.pos, R, 20, dmg, 'slam'); Sound.play('boom', 0.4);
  }
  towerBeam(e, from, to) {
    this.fx.beam(from, to, 0.9, COL.enemy, 0.3, 0.85); this.fx.beam(from, to, 0.3, COL.enemyCore, 0.3, 1);
    this.laser(from, to, 3.6, e.def.dmg * e.dmgMul, 0); Sound.play('beamShot', 0.6);
  }
  wispBlast(e) {
    const R = 9 + e.tier; this.fx.explosion(e.pos.x, e.pos.y, e.pos.z, 5, COL.enemy, { hot: COL.enemyCore, noSmoke: true });
    if (this.player.pos.distanceTo(e.pos) < R) this.hurtPlayer(e.def.dmg * e.dmgMul, e.pos, 'wisp');
    e.hp = 0; e.dying = 0.01; e.alive = true; Sound.play('pop', 0.5);
  }
  priestHeal(e) {
    let n = 0;
    for (const o of this.enemies) { if (o === e || !o.alive || o.dying || o.def.structure || o.type === 'villager') continue; if (o.pos.distanceTo(e.pos) < 34 && o.hp < o.maxHp) { o.hp = Math.min(o.maxHp, o.hp + e.def.heal * e.dmgMul * 2); n++; tmp.copy(e.pos).setY(e.pos.y + 3); tmp2.copy(o.pos).setY(o.pos.y + 1.5 * o.size); this.fx.beam(tmp, tmp2, 0.2, COL.gold, 0.45, 0.8); this.fx.glow(tmp2.x, tmp2.y, tmp2.z, 0, 3, 0, 0.6, 3, 0.5, COL.gold, 0.9); if (n > 4) break; } }
  }
  lobShell(from, to, T, o = {}) {
    const g = 30; const v = V((to.x - from.x) / T, (to.y - from.y) / T + 0.5 * g * T, (to.z - from.z) / T);
    const s = this.shots.spawn({ kind: 'shell', pos: from.clone(), vel: v, dmg: o.dmg, r: 2, life: T, gravity: -g, splash: o.splash || 9, size: o.size || 1, detonate: true });
    s.marker = this.airWarn(to, o.splash || 9, T);
  }
  // red reticle in the air (where a shell will burst)
  airWarn(pos, r, life) {
    let w = this.airWarns.find((x) => !x.active);
    if (!w) { const s = sprite(ringTex(), COL.danger, 0.9); s.renderOrder = 9; s.material.depthTest = false; this.scene.add(s); w = { s }; this.airWarns.push(w); }
    w.active = true; w.s.visible = true; w.s.position.copy(pos); w.r = r; w.t = 0; w.life = life; return w;
  }
  updateShots(dt) {
    const p = this.player, pr = 1.4 + this.scale() * 1.6;
    for (let i = this.shots.list.length - 1; i >= 0; i--) {
      const s = this.shots.list[i]; if (!s.alive) { this.shots.list.splice(i, 1); continue; }
      s.t += dt; s.life -= dt;
      if (s.homing) { const want = tmp.subVectors(p.pos, s.pos).normalize().multiplyScalar(s.speed || 24); s.vel.lerp(want, Math.min(1, dt * s.homing)); }
      if (s.gravity) s.vel.y += s.gravity * dt;
      s.pos.addScaledVector(s.vel, dt); s.mesh.position.copy(s.pos);
      const u = s.mesh.userData; u.ring.material.rotation += dt * 6; u.ring.material.opacity = 0.6 + Math.sin(this.time * 20 + i) * 0.3;
      if (s.kind !== 'orb' && s.kind !== 'shell') s.mesh.lookAt(tmp4.copy(s.pos).add(s.vel)); else u.core.rotation.x += dt * 5;
      if (Math.random() < 0.7) this.fx.trail(s.pos.x, s.pos.y, s.pos.z, COL.enemy, 1.4 * s.size, 0.3);
      // hit the dragon
      if (s.pos.distanceTo(p.pos) < s.r + pr) {
        if (s.detonate) { this.shellBurst(s); continue; }
        this.fx.impact(s.pos.x, s.pos.y, s.pos.z, null, COL.enemy, 0.9, { hot: COL.enemyCore });
        this.hurtPlayer(s.dmg, s.pos, s.kind);
        if (s.tether && !this.player.tether) { this.player.tether = { e: s.tether, t: 2.6 }; this.ui.toast('Harpooned! Boost to tear free', 1600); }
        this.fx.sparkBurst(s.pos.x, s.pos.y, s.pos.z, COL.enemyCore, 8, 14, 1.2, 0.35); this.shots.kill(s); this.shots.list.splice(i, 1); continue;
      }
      const gy = this.world.heightAt(s.pos.x, s.pos.z);
      if (s.life <= 0 || s.pos.y < gy) { if (s.detonate) { this.shellBurst(s); continue; } this.fx.sparkBurst(s.pos.x, Math.max(gy, s.pos.y), s.pos.z, COL.enemy, 4, 8, 0.9, 0.3); this.shots.kill(s); this.shots.list.splice(i, 1); }
    }
    for (const w of this.airWarns) { if (!w.active) continue; w.t += dt; const k = clamp(w.t / w.life, 0, 1); w.s.scale.setScalar(w.r * 2 * (1.6 - k * 0.6)); w.s.material.opacity = 0.5 + k * 0.5; w.s.material.rotation -= dt * 3; if (w.t > w.life + 0.05) { w.active = false; w.s.visible = false; } }
  }
  shellBurst(s) {
    const R = s.splash || 9; this.fx.explosion(s.pos.x, s.pos.y, s.pos.z, R * 0.5, COL.enemy, { hot: COL.enemyCore });
    if (s.pos.distanceTo(this.player.pos) < R + 1.5 * this.scale()) this.hurtPlayer(s.dmg, s.pos, 'shell');
    if (s.marker) { s.marker.active = false; s.marker.s.visible = false; }
    this.shots.kill(s); s.alive = false; Sound.play('boom', 0.35);
  }
  laser(from, to, w, dmg, alpha) {
    if (alpha) { this.fx.beam(from, to, w * 0.55, COL.enemy, 0.06, alpha * 0.8); this.fx.beam(from, to, w * 0.22, COL.enemyCore, 0.06, alpha); }
    const p = this.player, ab = tmp4.subVectors(to, from), t = clamp(tmp.subVectors(p.pos, from).dot(ab) / ab.lengthSq(), 0, 1);
    if (tmp2.copy(from).addScaledVector(ab, t).distanceTo(p.pos) < w + 1.2 * this.scale()) this.hurtPlayer(dmg, tmp2, 'beam', alpha > 0);
  }
  areaHitPlayer(c, R, maxAlt, dmg, kind) {
    const p = this.player, gy = this.world.heightAt(p.pos.x, p.pos.z);
    if (Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < R + this.scale() && p.pos.y - gy < maxAlt) this.hurtPlayer(dmg, c, kind);
  }
  // expanding ring hazards (boss)
  waveMesh(seg = 64) {
    const g = new THREE.BufferGeometry(); const pos = new Float32Array((seg + 1) * 2 * 3), col = new Float32Array((seg + 1) * 2 * 4); const idx = [];
    for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.frustumCulled = false; m.renderOrder = 6; this.scene.add(m); return m;
  }
  groundWave(x, y, z, o) { this.waves.push({ kind: 'ground', x, y, z, r: 2, t: -(o.delay || 0), speed: o.speed, maxR: o.maxR, h: o.height, dmg: o.dmg, hit: false, mesh: this.waveMesh() }); }
  airRing(x, y, z, o) { this.waves.push({ kind: 'air', x, y, z, r: 4, t: 0, speed: o.speed, maxR: o.maxR, th: o.thick || 3, dmg: o.dmg, hit: false, mesh: this.waveMesh() }); }
  pillar(x, y, z, r, h, dmg) {
    for (let i = 0; i < 40 * this.fx.density; i++) this.fx.glow(x + rand(-r, r) * 0.6, y + rand(0, h * 0.4), z + rand(-r, r) * 0.6, 0, rand(20, 40), 0, 0.7, 4, 1.5, COL.enemy, 1);
    this.fx.beam(V(x, y, z), V(x, y + h, z), r * 0.6, COL.enemy, 0.5, 0.8); this.fx.shockwave(x, y, z, r * 1.5, COL.enemy, 0.4);
    this.areaHitPlayer(V(x, y, z), r, h, dmg, 'pillar'); Sound.play('boom', 0.3);
  }
  skyStrike(x, y, z, fromY, r, dmg) { this.fx.warn(x, y, z, r, 0.9); this.strikes.push({ x, y, z, fromY, r, dmg, t: 0.9 }); }
  updateHazards(dt) {
    const p = this.player, gyP = this.world.heightAt(p.pos.x, p.pos.z);
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i]; w.t += dt; if (w.t < 0) { w.mesh.visible = false; continue; } w.mesh.visible = true;
      w.r = 2 + w.t * w.speed; const k = w.r / w.maxR; if (k >= 1) { this.scene.remove(w.mesh); w.mesh.geometry.dispose(); w.mesh.material.dispose(); this.waves.splice(i, 1); continue; }
      const pos = w.mesh.geometry.attributes.position.array, col = w.mesh.geometry.attributes.color.array, seg = 64, a0 = 1 - k;
      for (let s = 0; s <= seg; s++) {
        const a = (s / seg) * TAU, cx = Math.cos(a), cz = Math.sin(a);
        if (w.kind === 'ground') { const gx = w.x + cx * w.r, gz = w.z + cz * w.r, gy = this.world.heightAt(gx, gz); pos.set([gx, gy, gz, gx, gy + w.h, gz], s * 6); col.set([0.6, 0.9, 1.6, a0, 0.3, 0.5, 1, 0], s * 8); }
        else { pos.set([w.x + cx * (w.r - w.th), w.y, w.z + cz * (w.r - w.th), w.x + cx * (w.r + w.th), w.y, w.z + cz * (w.r + w.th)], s * 6); col.set([0.4, 0.7, 1.4, a0 * 0.6, 1.4, 0.3, 0.4, a0], s * 8); }
      }
      w.mesh.geometry.attributes.position.needsUpdate = true; w.mesh.geometry.attributes.color.needsUpdate = true;
      if (!w.hit) {
        const d = Math.hypot(p.pos.x - w.x, p.pos.z - w.z);
        if (w.kind === 'ground' && Math.abs(d - w.r) < 3 && p.pos.y - gyP < w.h + 1) { w.hit = true; this.hurtPlayer(w.dmg, V(w.x, w.y, w.z), 'wave'); }
        if (w.kind === 'air' && Math.abs(d - w.r) < w.th + 1 && Math.abs(p.pos.y - w.y) < 3.5 + this.scale()) { w.hit = true; this.hurtPlayer(w.dmg, V(w.x, w.y, w.z), 'wave'); }
      }
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]; s.t -= dt; if (s.t > 0) continue; this.strikes.splice(i, 1);
      this.fx.beam(V(s.x, s.fromY, s.z), V(s.x, s.y, s.z), 1.4, COL.enemy, 0.25, 1); this.fx.explosion(s.x, s.y + 1, s.z, s.r * 0.6, COL.enemy, { hot: COL.enemyCore, noSmoke: true });
      if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < s.r + 1 && p.pos.y - s.y < 30) this.hurtPlayer(s.dmg, V(s.x, s.y, s.z), 'strike');
    }
    // player damage zones (fire, acid, void)
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]; z.t -= dt; z.tick -= dt;
      if (z.kind === 'void') {
        const k = 1 - z.t / z.life; z.mesh.scale.setScalar(z.r * (0.2 + k * 0.4)); z.mesh.rotation.z += dt * 6;
        for (const e of this.enemies) { if (!e.alive || e.dying || e.def.structure) continue; tmp.subVectors(z.pos, e.pos); const d = tmp.length(); if (d < z.r * 1.4) e.vel.addScaledVector(tmp.normalize(), 70 * dt); }
        if (Math.random() < 0.9) { const a = rand(0, TAU), r = z.r * rand(0.6, 1.2); this.fx.glow(z.pos.x + Math.cos(a) * r, z.pos.y + rand(-4, 4), z.pos.z + Math.sin(a) * r, -Math.cos(a) * r * 1.5, 0, -Math.sin(a) * r * 1.5, 0.6, 2.2, 0.3, this.bl.color, 1); }
        if (z.t <= 0) { this.fx.explosion(z.pos.x, z.pos.y, z.pos.z, z.r * 0.5, this.bl.color, { hot: COL.white, noSmoke: true }); this.splash(z.pos, z.r * 0.8, z.dps, { knock: -10 }); this.addTrauma(0.25); Sound.play('boom', 0.9); }
      } else {
        if (Math.random() < 0.6 * this.fx.density) { const a = rand(0, TAU), r = rand(0, z.r); if (z.kind === 'fire') this.fx.fire(z.pos.x + Math.cos(a) * r, z.pos.y + 0.2, z.pos.z + Math.sin(a) * r, 0.6); else this.fx.glow(z.pos.x + Math.cos(a) * r, z.pos.y + 0.3, z.pos.z + Math.sin(a) * r, 0, rand(0.5, 2), 0, 0.9, 2, 0.5, this.bl.id === 'blight' ? this.bl.color : 0x8dff3a, 0.6); }
        if (z.tick <= 0) { z.tick = 0.3; for (const e of this.enemies) if (e.alive && !e.dying && (z.air ? e.pos.distanceTo(z.pos) < z.r + e.r : Math.hypot(e.pos.x - z.pos.x, e.pos.z - z.pos.z) < z.r + e.r && e.pos.y - z.pos.y < 6)) this.damageEnemy(e, z.dps * 0.3, { quiet: true, poison: z.kind === 'acid' ? z.dps * 0.3 : 0 }); if (z.kind === 'fire') for (const s of this.world.settlements) for (const h of s.houses) if (h.r && Math.hypot(h.x - z.pos.x, h.z - z.pos.z) < z.r + h.r) this.hitHouse(h, z.dps * 0.3, true); }
      }
      if (z.t <= 0) { if (z.mesh) { this.scene.remove(z.mesh); z.mesh.material.dispose(); } this.zones.splice(i, 1); }
    }
  }
  addZone(pos, r, t, dps, kind, air = false) {
    const z = { pos: pos.clone(), r, t, life: t, dps, kind, tick: 0, air };
    if (kind === 'void') { z.mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide })); const s = sprite(glowTex(), this.bl.color, 0.9); s.scale.setScalar(3.5); z.mesh.add(s); z.mesh.position.copy(pos); this.scene.add(z.mesh); z.mesh.lookAt(this.camera.position); }
    this.zones.push(z); if (this.zones.length > 60) { const o = this.zones.shift(); if (o.mesh) this.scene.remove(o.mesh); }
  }

  // ======================= PLAYER DAMAGE =======================
  hurtPlayer(dmg, from, kind, cont) {
    const p = this.player; if (p.invuln > 0 || this.state !== 'run' || this.cine) return;
    const st = STAGES[p.stage];
    dmg *= this.mods.armor * (p.boost && this.levels.wings >= 3 ? 0.8 : 1);
    p.hp -= dmg; p.lastHurt = 0; if (!cont) p.invuln = 0.22; (this.dmgTaken ||= {})[kind] = (this.dmgTaken[kind] || 0) + dmg;
    tmp.subVectors(from, p.pos); const ang = Math.atan2(tmp.x, tmp.z) - Math.atan2(this.camF.x, this.camF.z);
    this.ui.hurt(clamp(dmg / p.maxHp * 5, 0.25, 1), ang); this.hurtK = Math.min(1, (this.hurtK || 0) + dmg / p.maxHp * 4);
    if (!cont) { this.addTrauma(Math.min(0.45, 0.12 + dmg / p.maxHp * 1.2)); Sound.play('hurt', 0.6); }
  }
  healPlayer(n) { const p = this.player; p.hp = Math.min(p.maxHp, p.hp + n); }

  // ======================= PICKUPS =======================
  dropOrb(pos, xp, kind) {
    let o = this.orbPool.pop();
    if (!o) { o = { s: sprite(glowTex(), 0xffffff, 1), core: null }; this.scene.add(o.s); }
    o.s.visible = true; o.pos = pos.clone(); o.vel = V(rand(-6, 6), rand(6, 12), rand(-6, 6)); o.xp = xp; o.kind = kind; o.t = 0; o.mag = false;
    o.s.material.color.copy(kind === 'meat' ? COL.heal : kind === 'gold' ? COL.gold : COL.xp); o.s.scale.setScalar(kind === 'meat' ? 3.4 : kind === 'gold' ? 2.6 : 1.5 + Math.min(1.5, xp / 15));
    this.orbs.push(o);
  }
  dropChest(pos) {
    const g = new THREE.Group(); const box = new THREE.Mesh(new THREE.BoxGeometry(2, 1.4, 1.4), new THREE.MeshStandardMaterial({ color: 0x6a4020, emissive: 0xffa020, emissiveIntensity: 0.4, metalness: 0.4 })); g.add(box);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.4, 1.5), new THREE.MeshStandardMaterial({ color: 0xd8a040, metalness: 0.9, roughness: 0.3, emissive: 0x804010 })); lid.position.y = 0.9; g.add(lid);
    const s = sprite(glowTex(), COL.gold, 0.9); s.scale.setScalar(9); g.add(s);
    pos.y = Math.max(pos.y, this.world.heightAt(pos.x, pos.z) + 1.5); g.position.copy(pos); this.scene.add(g); this.chests.push({ g, pos: pos.clone(), t: 0 });
  }
  updateOrbs(dt) {
    const p = this.player, R = (22 + this.scale() * 8) * this.mods.pickup;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i]; o.t += dt;
      const d = o.pos.distanceTo(p.pos);
      if (d < R || o.mag || (o.t > 2.2 && d < 110)) { o.mag = true; tmp.subVectors(p.pos, o.pos).normalize().multiplyScalar(40 + o.t * 30); o.vel.lerp(tmp, Math.min(1, dt * 6)); }
      else { o.vel.y -= 18 * dt; o.vel.multiplyScalar(Math.exp(-1.5 * dt)); const gy = this.world.heightAt(o.pos.x, o.pos.z) + 1; if (o.pos.y < gy) { o.pos.y = gy; o.vel.y = 0; } }
      o.pos.addScaledVector(o.vel, dt); o.s.position.copy(o.pos); o.s.position.y += Math.sin(o.t * 4 + i) * 0.2;
      if (d < 2.5 + this.scale()) {
        if (o.kind === 'meat') { this.healPlayer(p.maxHp * 0.12); this.ui.hud.num(p.pos, '+' + Math.round(p.maxHp * 0.12), false, '#60ff8a'); Sound.play('heal', 0.5); } else { this.addXp(o.xp); Sound.play('xp', 0.15); }
        o.s.visible = false; this.orbs.splice(i, 1); this.orbPool.push(o); continue;
      }
      if (o.t > 40) { o.s.visible = false; this.orbs.splice(i, 1); this.orbPool.push(o); }
    }
    for (let i = this.chests.length - 1; i >= 0; i--) {
      const c = this.chests[i]; c.t += dt; c.g.rotation.y += dt * 1.5; c.g.position.y = c.pos.y + Math.sin(c.t * 2) * 0.4;
      if (c.g.position.distanceTo(p.pos) < 6 + this.scale() * 2) { this.scene.remove(c.g); this.chests.splice(i, 1); this.pendingHoard++; this.fx.burst(c.pos.x, c.pos.y, c.pos.z, COL.gold, 40, 18, 2, 0.8); Sound.play('chest', 0.8); this.essence += 4; }
    }
  }
  addXp(x) {
    const p = this.player; p.xp += x;
    while (p.xp >= p.xpNeed) {
      p.xp -= p.xpNeed; p.level++; p.xpNeed = this.xpNeeded(p.level); this.pendingLevels++;
      const ns = stageForLevel(p.level);
      if (ns > p.stage) this.evolve(ns);
    }
  }
  evolve(ns) {
    const p = this.player; p.stage = ns; p.maxHp = this.calcMaxHp(); p.hp = p.maxHp;
    this.dragon.evolveFlash(); this.slowMo = 1.4; this.fovKick = 14; this.addTrauma(0.45);
    const sc = STAGES[ns].scale * 1.3;
    this.fx.shockwave(p.pos.x, p.pos.y, p.pos.z, 40 * sc, this.bl.color, 0.9); this.fx.shockwave(p.pos.x, p.pos.y, p.pos.z, 25 * sc, COL.white, 0.6);
    this.fx.burst(p.pos.x, p.pos.y, p.pos.z, this.bl.hot, 60, 30, 3, 1.2); this.fx.flash(p.pos.x, p.pos.y, p.pos.z, this.bl.color, 600, 120, 1.0);
    for (const e of this.enemies) if (e.alive && !e.dying && e.pos.distanceTo(p.pos) < 40 * sc) this.damageEnemy(e, 60 * this.dmgOut(), { pos: e.pos, knock: 30, noBlock: true, quiet: true });
    this.gfx.u.uFlashCol.value.set(0xffffff); this.flashK = 0.55;
    const names = ['', 'You grow horns and a hunger', 'Your wings can carry storms', 'Your roar shakes their towers', 'Kingdoms kneel to you'];
    this.ui.banner(`Evolved: ${STAGES[ns].name}`, names[ns], 3200, true); Sound.play('evolve', 1);
  }

  // ======================= LEVEL-UP =======================
  rollChoices(n = 3) {
    const L = this.levels, nW = UPGRADES.filter((u) => u.cat === 'weapon' && L[u.id]).length;
    const pool = UPGRADES.filter((u) => (L[u.id] || 0) < u.max && !(u.cat === 'weapon' && !L[u.id] && nW >= 5) && !(u.id === 'phoenix' && this.player.revives > 1));
    const w = (u) => (u.cat === 'rare' ? (this.player.level >= 6 ? 0.35 : 0) : u.cat === 'weapon' ? (L[u.id] ? 1.2 : 1.1) : 1) * (L[u.id] ? 1.15 : 1);
    const out = [];
    while (out.length < n && pool.length) {
      let tot = 0; for (const u of pool) tot += w(u); let r = Math.random() * tot, pickU = pool[0];
      for (const u of pool) { r -= w(u); if (r <= 0) { pickU = u; break; } }
      if (w(pickU) <= 0) { pool.splice(pool.indexOf(pickU), 1); continue; }
      out.push(pickU); pool.splice(pool.indexOf(pickU), 1);
    }
    return out;
  }
  openLevelUp(hoard) {
    if (!hoard) this.pendingLevels--;
    const choices = this.rollChoices(3); if (!choices.length) return;
    this.state = 'levelup'; this.input.releaseLock && this.input.releaseLock();
    Sound.play('level', 0.7);
    this.ui.showLevelUp(this, choices, { hoard, reroll: () => { if (this.player.rerolls <= 0) return null; this.player.rerolls--; return this.rollChoices(3); } });
  }
  chooseUpgrade(id) {
    this.applyUpgrade(id); this.ui.hideLevelUp(); this.state = 'run'; this.input.reset(); if (!this.input.touchMode) this.input.requestLock();
    const u = upgradeById(id); this.ui.toast(`${u.name} ${'I II III IV V'.split(' ')[this.levels[id] - 1]}`, 1600);
    // a burst so the new body part reads
    const p = this.player; this.fx.burst(p.pos.x, p.pos.y, p.pos.z, this.bl.color, 26, 10 * this.scale(), 1.8 * this.scale(), 0.6); this.dragon.evolveGlow = 0.6;
  }
  applyUpgrade(id, silent) {
    const L = this.levels, m = this.mods, p = this.player; L[id] = (L[id] || 0) + 1; if (!this.upgOrder.includes(id)) this.upgOrder.push(id);
    switch (id) {
      case 'horns': m.dmg *= 1.15; break; case 'furnace': m.rate *= 1.14; break; case 'fork': m.proj += 1; break; case 'iron': m.armor *= 0.91; break;
      case 'wings': m.speed *= 1.1; m.stam *= 1.25; break; case 'veins': m.regen += 1.6; break;
      case 'bulk': m.hp += 30; m.size *= 1.05; break; case 'hoard': m.pickup *= 1.5; m.xp *= 1.15; break; case 'eyes': m.crit += 0.08; break; case 'leech': m.leech += 0.02; break;
      case 'claws': m.clawRad *= 1.25; m.clawDmg *= 1.3; m.clawCd *= 0.9; break; case 'tail': m.clawDmg *= 1.25; m.tailWave += 1; break;
      case 'roar': m.roarDmg *= 1.4; m.roarRad *= 1.2; m.roarCd *= 0.9; break;
      case 'glass': m.dmg *= 1.4; m.hpMul *= 0.75; break; case 'phoenix': p.revives += 1; break;
    }
    const old = p.maxHp; p.maxHp = this.calcMaxHp(); if (p.maxHp > old) p.hp += p.maxHp - old; p.hp = Math.min(p.hp, p.maxHp);
    if (id === 'bulk') this.healPlayer(30);
  }

  // ======================= DIRECTOR =======================
  updateDirector(dt) {
    const p = this.player;
    const score = this.runTime / 300 + this.conquered * 0.9; const nt = clamp(1 + Math.floor(score), 1, 5);
    if (nt > this.tier) { this.tier = nt; const T = TIERS[nt - 1]; this.ui.banner(`Threat ${'I II III IV V'.split(' ')[nt - 1]}: ${T.name}`, T.title, 3000); Sound.play('bell', 0.6); }
    this.intensity = damp(this.intensity, clamp(this.enemies.filter((e) => e.aggro && !e.dying && e.type !== 'villager').length / 20, 0, 1) + (this.boss ? 0.6 : 0), 1, dt);
    if (this.cine) { this.cine.t += dt; if (this.cine.t > this.cine.dur) { this.cine = null; } }
    if (this.bossQueue) { this.bossQueue.t -= dt; if (this.bossQueue.t <= 0) { const q = this.bossQueue; this.bossQueue = null; this.spawnBoss(q.id, q.s); } }
    if (this.boss) return; // the boss is the event
    // hunting parties
    this.spawnT -= dt * (1 + this.tier * 0.12);
    const cap = 70 + this.tier * 15;
    if (this.spawnT <= 0 && (this.aliveCount || 0) < cap) {
      this.spawnT = rand(22, 34);
      const a = rand(0, TAU), r = 120, x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r, t = this.tier;
      const pickType = () => pick(t === 1 ? ['spear', 'spear', 'archer', 'wisp'] : t === 2 ? ['spear', 'archer', 'hawk', 'wisp', 'shield'] : t === 3 ? ['spear', 'archer', 'hawk', 'shield', 'priest', 'mortar'] : ['archer', 'hawk', 'shield', 'priest', 'mortar', 'hawk', 'spear']);
      const n = 3 + t * 2 + Math.floor(this.runTime / 240);
      for (let i = 0; i < n; i++) { const ty = pickType(); this.spawnEnemy(ty, x + rand(-15, 15), z + rand(-15, 15), { aggro: true, y: ty === 'hawk' || ty === 'wisp' ? p.pos.y + rand(5, 20) : undefined }); }
      this.ui.toast('A hunting party has found you', 1800);
    }
    // SWARM: the bells call the lightwisps
    this.swarmT -= dt;
    if (this.swarmT <= 0) {
      this.swarmT = rand(130, 170) - this.tier * 8; const n = 14 + this.tier * 6;
      for (let i = 0; i < n; i++) { const a = rand(0, TAU), r = rand(90, 140); this.spawnEnemy('wisp', p.pos.x + Math.cos(a) * r, p.pos.z + Math.sin(a) * r, { y: p.pos.y + rand(-10, 30), aggro: true }); }
      this.ui.banner('SWARMED', 'The bells call the Lightwisps down on you', 2400); Sound.play('bell', 1);
    }
    // treasure caravan
    this.caravanT -= dt;
    if (this.caravanT <= 0) {
      this.caravanT = rand(160, 210);
      const ss = this.world.settlements.filter((s) => !s.conquered); if (ss.length) {
        const s = ss.reduce((a, b) => (Math.hypot(a.x - p.pos.x, a.z - p.pos.z) < Math.hypot(b.x - p.pos.x, b.z - p.pos.z) ? a : b));
        const a = rand(0, TAU), x = s.x + Math.cos(a) * 160, z = s.z + Math.sin(a) * 160;
        const dest = V(s.x, 0, s.z); for (let i = 0; i < 3; i++) { const e = this.spawnEnemy('shield', x + i * 8, z, { aggro: false }); if (e) { e.caravan = true; e.dest = dest; } }
        const elite = this.spawnEnemy('spear', x + 8, z + 7, { elite: true }); if (elite) { elite.dest = dest; elite.caravan = true; }
        this.ui.banner('A gilded convoy', `Its champion carries a hoard toward ${s.name}`, 2600);
      }
    }
  }

  // ======================= VILLAGES & BOSSES =======================
  conquer(s) {
    if (!s || s.conquered) return;
    this.conquered++; this.world.burnVillage(s); this.addTrauma(0.5); this.hitStop = 0.12; this.slowMo = 1.0;
    this.gfx.u.uFlashCol.value.set(0xffb060); this.flashK = 0.7;
    const c = s.heartPos; this.fx.explosion(c.x, c.y, c.z, 18, COL.fire); this.fx.impact(c.x, c.y + 2, c.z, UPV, COL.fire, 3.2, { hot: COL.fireHot, cone: 1.2, speed: 60, life: 0.5 }); this.fx.shockwave(s.x, s.y, s.z, 120, COL.fire, 1.1); this.fx.shockwave(c.x, c.y, c.z, 80, COL.fireHot, 0.8);
    this.fx.debris(c.x, c.y, c.z, 30, 2, 40, 0x3a2a1a);
    Sound.play('conquer', 1);
    for (const e of this.enemies) if (e.settlement === s && e.alive && !e.dying) { e.fear = 6; e.burnT = 6; e.burnDps = e.maxHp / 4; }
    for (let i = 0; i < 30; i++) this.dropOrb(c.clone().add(V(rand(-6, 6), rand(0, 6), rand(-6, 6))), 6, 'xp');
    this.essence += 15;
    this.ui.banner(`${s.name} burns`, `${this.conquered} of 3 villages conquered`, 3400);
    this.bossQueue = { id: BOSS_ORDER[this.conquered - 1], s, t: 5 };
  }
  spawnBoss(id, s) {
    const p = this.player; let pos;
    if (id === 'abbot') { pos = V(s.x + 12, s.y, s.z - 12); }
    else if (id === 'seraph') { pos = V(p.pos.x + 60, p.pos.y + 50, p.pos.z + 60); }
    else { pos = V(0, this.world.heightAt(0, 0) + 70, 0); if (p.pos.distanceTo(pos) > 260) pos = V(p.pos.x * 0.6, this.world.heightAt(p.pos.x * 0.6, p.pos.z * 0.6) + 70, p.pos.z * 0.6); }
    this.boss = createBoss(this, id, pos);
    this.cine = { t: 0, dur: 2.6, target: this.boss };
    this.ui.bossIntro(this.boss); this.ui.bossBar(this.boss, true);
    Sound.boss(true); Sound.play('bossIntro', 1); this.addTrauma(0.7);
    if (id === 'abbot') { this.fx.explosion(pos.x, pos.y + 4, pos.z, 16, COL.fire); this.fx.debris(pos.x, pos.y + 4, pos.z, 30, 2, 30, 0x3a3842); }
    if (id === 'seraph') { this.world.setTint(0xffd27a, 0.3); this.fx.burst(pos.x, pos.y, pos.z, COL.gold, 60, 30, 3, 1); }
    if (id === 'warden') { this.world.setTint(0xfff0c0, 0.4); this.fx.shockwave(pos.x, pos.y, pos.z, 90, COL.gold, 1.4); }
  }
  updateBoss(dt) {
    const b = this.boss; if (!b.alive) return;
    if (!this.cine) b.update(dt); else { b.update(dt * 0.25); }
    this.ui.bossBar(b);
  }
  onBossPhase(b, n) { this.addTrauma(0.6); this.fx.shockwave(b.pos.x, b.pos.y, b.pos.z, 60, COL.gold, 0.8); Sound.play('bossIntro', 0.7); this.ui.bossBar(b, true); }
  killBoss() {
    const b = this.boss; b.alive = false; this.bossKills++;
    this.slowMo = 2.2; this.addTrauma(0.7); this.gfx.u.uFlashCol.value.set(0xffffff); this.flashK = 0.9;
    const c = b.aimPoint.clone();
    for (let i = 0; i < 6; i++) this.after(i * 0.16, () => { if (!this.scene) return; this.fx.explosion(c.x + rand(-10, 10), c.y + rand(-8, 8), c.z + rand(-10, 10), 14, i % 2 ? COL.enemy : COL.fire, { hot: COL.white }); Sound.play('boom', 1); });
    this.fx.debris(c.x, c.y, c.z, 40, 2.4, 40, 0xd9be78);
    for (let i = 0; i < 40; i++) this.dropOrb(c.clone().add(V(rand(-8, 8), rand(0, 8), rand(-8, 8))), b.def.xp / 40, 'gold');
    this.essence += b.def.ess; this.dropChest(c.clone()); this.dropChest(c.clone().add(V(4, 0, 4)));
    this.ui.bossBar(null); Sound.boss(false);
    this.after(1.2, () => { if (this.boss === b) { b.dispose(); this.boss = null; } });
    this.world.setTint(0xffffff, 0);
    if (b.id === 'warden') { this.won = true; this.ui.banner('The last lantern dies', 'The night is yours forever', 4000, true); this.state = 'ending'; this.endT = 0; Sound.play('victory', 1); }
    else this.ui.banner(`${b.name} is slain`, `${3 - this.conquered} village${3 - this.conquered === 1 ? '' : 's'} remain`, 3200);
    for (const e of this.enemies) if (e.summon && e.alive && !e.dying) this.killEnemy(e);
  }

  // ======================= DEATH / END =======================
  onPlayerDeath() {
    const p = this.player;
    if (p.revives > 0) {
      p.revives--; p.hp = this.levels.phoenix ? p.maxHp : p.maxHp * 0.5; p.invuln = 2.5; this.slowMo = 1.2; this.addTrauma(0.5);
      this.fx.explosion(p.pos.x, p.pos.y, p.pos.z, 16, 0xff8020, { hot: COL.white }); this.fx.shockwave(p.pos.x, p.pos.y, p.pos.z, 60, 0xff8020, 0.8);
      for (const e of this.enemies) if (e.alive && !e.dying && e.pos.distanceTo(p.pos) < 50) this.damageEnemy(e, 120 * this.dmgOut(), { pos: e.pos, burn: 10, knock: 40, noBlock: true, quiet: true });
      this.ui.banner('Reborn in fire', 'The egg cracks. You rise.', 2400, true); Sound.play('evolve', 1); return;
    }
    p.hp = 0; this.state = 'ending'; this.endT = 0; this.won = false; this.slowMo = 3;
    this.fx.explosion(p.pos.x, p.pos.y, p.pos.z, 10, this.bl.color); Sound.play('death', 1);
    this.ui.banner('You have fallen', 'The lanterns burn on. For now.', 3000);
  }
  finish() {
    this.state = this.won ? 'won' : 'dead';
    const res = { won: this.won, time: this.runTime, kills: this.kills, level: this.player.level, stage: this.player.stage, conquered: this.conquered, bossKills: this.bossKills, essence: Math.round(this.essence * (1 + 0.12 * this.G.greed) * (1 + (this.dread - 1) * 0.25) + (this.won ? 60 * this.dread : 0)), upgrades: this.upgOrder.map((id) => [id, this.levels[id]]) };
    this.app.onRunEnd(res);
  }

  // ======================= CAMERA / POST =======================
  // trauma shake: events add trauma (0..1), the camera shakes by trauma squared through smooth noise,
  // and trauma bleeds away. Claw ~0.1, roar 0.3, a village going up 0.5, bosses 0.7.
  addTrauma(t) { const k = this.save.shake ?? 1; if (k > 0) this.trauma = Math.min(1, this.trauma + t * k); }
  updateCamera(dt) {
    const p = this.player, cam = this.camera, sc = this.scale(), w = clamp(p.growth / 4, 0, 1);
    const f = this.camF || V(0, 0, -1), calm = !!this.save.calmShake;
    // over the shoulder: the camera rides above and behind, looking parallel to the flight line,
    // so the dragon sits low in the frame and what you aim at stays visible above it
    const dist = 8 + sc * 7 + p.boostFx * 3, up = 2.5 + sc * 3.6;
    // look-ahead: the frame leads into sideways and vertical motion, so you see where you are flying
    _lead.copy(p.vel).addScaledVector(f, -p.vel.dot(f)).multiplyScalar(calm ? 0.06 : 0.12);
    const lmax = 2.5 + sc * 2.2; if (_lead.lengthSq() > lmax * lmax) _lead.setLength(lmax);
    dampV(this.camLead, _lead, 2.8, dt);
    // a little positional lag sells speed, but the dragon never runs away from the camera
    if (!this.camPP) this.camPP = p.pos.clone();
    dampV(this.camPP, p.pos, lerp(13, 8, w), dt); _lag.subVectors(this.camPP, p.pos); const lagMax = 1.2 + sc * 1.4;
    if (_lag.lengthSq() > lagMax * lagMax) this.camPP.copy(p.pos).add(_lag.setLength(lagMax));
    // the orbit swings smoothly behind you as you turn; heavier dragons swing slower
    _off.copy(f).multiplyScalar(-dist); _off.y += up; _off.add(this.camLead);
    if (!this.camOff) this.camOff = _off.clone(); else dampV(this.camOff, _off, lerp(12, 7, w), dt);
    let want = tmp.copy(this.camPP).add(this.camOff);
    let look = tmp3.copy(this.camPP).addScaledVector(f, 60).add(tmp2.set(0, up * 0.85, 0)).add(this.camLead);
    if (this.cine && this.cine.target) {
      const k = smooth(clamp(Math.min(this.cine.t, this.cine.dur - this.cine.t) / 0.6, 0, 1)); const tp = this.cine.target.aimPoint;
      look.lerp(tp, k); tmp4.subVectors(p.pos, tp).normalize(); want.lerp(tmp2.copy(p.pos).addScaledVector(tmp4, 18 + sc * 6).add(V(0, 8, 0)), k * 0.6);
    }
    const gy = this.world.heightAt(want.x, want.z); if (want.y < gy + 2.5) want.y = gy + 2.5;
    this.camPos.copy(want); cam.position.copy(this.camPos);
    cam.lookAt(look);
    if (this.trauma > 0) {
      this.shakeT += dt; const a = this.trauma * this.trauma * (calm ? 0.3 : 1), t = this.shakeT * 23, n = (o) => SHAKE_NOISE.n2(t, o) * 2 - 1;
      const off = (0.5 + sc * 0.35) * a; _cr.set(1, 0, 0).applyQuaternion(cam.quaternion); _cu.set(0, 1, 0).applyQuaternion(cam.quaternion);
      cam.position.addScaledVector(_cr, n(3.1) * off).addScaledVector(_cu, n(17.7) * off);
      if (!calm) { cam.rotateZ(n(41.3) * 0.055 * a); cam.rotateX(n(59.9) * 0.03 * a); cam.rotateY(n(83.1) * 0.03 * a); }
      this.trauma = Math.max(0, this.trauma - dt * 1.5);
    }
    this.fovKick = Math.max(0, this.fovKick - dt * 22);
    const fov = this.baseFov + p.boostFx * 10 + this.fovKick; if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = damp(cam.fov, fov, 10, dt); cam.updateProjectionMatrix(); }
  }
  updatePost(dt) {
    const u = this.gfx.u, p = this.player;
    this.hurtK = Math.max(0, (this.hurtK || 0) - dt * 1.6); u.uHurt.value = this.hurtK;
    u.uChroma.value = this.hurtK * 0.6 + p.boostFx * 0.4 + this.fovKick * 0.02;
    u.uLow.value = clamp(1 - p.hp / p.maxHp / 0.3, 0, 1) * (this.state === 'run' ? 1 : 0);
    this.flashK = Math.max(0, (this.flashK || 0) - dt * 2.2); u.uFlash.value = this.flashK * 0.5;
    u.uRadial.value = this.gfx.Q.radial ? p.boostFx * 0.8 + this.fovKick * 0.03 : 0;
    u.uDread.value = damp(u.uDread.value, this.boss ? 0.6 : this.conquered * 0.15, 1, dt); this.world.setDread(u.uDread.value);
    u.uSat.value = this.slowK < 0.9 ? 0.75 : 1;
  }

  dispose() {
    if (!this.scene) return;
    if (this.boss) this.boss.dispose();
    this.dragon.dispose(); this.whelps.forEach((w) => w.d.dispose()); this.fx.dispose(); this.world.dispose(); this.shots.clear();
    this.scene.traverse((o) => { if (o.geometry && !o.isInstancedMesh) { /* shared enemy geometry is cached */ } });
    this.scene = null; this.state = 'idle'; this.ui.endHud(); Sound.boss(false); Sound.beam(false);
    const u = this.gfx.u; u.uHurt.value = 0; u.uLow.value = 0; u.uFlash.value = 0; u.uRadial.value = 0; u.uChroma.value = 0; u.uDread.value = 0; u.uSat.value = 1;
  }
}
