// Three bosses, one per conquered village: the Iron Abbot (walker), the Lumen Seraph (flyer), the Radiant Warden (final).
// Telegraphs are red. Attacks are azure. Weak points glow gold.
import * as THREE from 'three';
import { Sculpt, profile } from './sculpt.js';
import { glowTex } from './tex.js';
import { BOSSES } from './data.js';
import { addRim } from './dragon.js';
import { clamp, lerp, rand, pick, TAU } from './util.js';
import { COL } from './fx.js';

const V3 = THREE.Vector3;
const _v = new V3(), _v2 = new V3(), _v3 = new V3();
const std = (c, o = {}) => addRim(new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.7, ...o }), o.rim ?? 0xffe0a0, 0.35);
const glow = (c, s, o = 0.8) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(s); return sp; };
const basic = (c, k = 2.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });

class Boss {
  constructor(game, id, pos) {
    this.game = game; this.id = id; this.def = BOSSES[id]; this.name = this.def.name; this.title = this.def.title;
    const sk = game.bossScale ? game.bossScale(id) : { hp: 1, dmg: 1 }; this.maxHp = this.def.hp * game.bossHpMul * sk.hp; this.hp = this.maxHp; this.pos = pos.clone(); this.vel = new V3();
    this.alive = true; this.phase = 1; this.t = 0; this.cd = 3; this.act = null; this.r = this.def.r; this.aimPoint = new V3(); this.g = new THREE.Group();
    this.mats = []; this.hitFlash = 0; this.dmgMul = game.dmgMul * sk.dmg; this.warns = [];
  }
  get p() { return this.game.player; }
  mat(m) { this.mats.push(m); if (m.isMeshStandardMaterial && !m.userData.rim) { m.userData.rim = 1; addRim(m, 0xffc27a, 0.45, 2.6); } return m; }
  // hit flash through the rim shader's uHit uniform; beam and splash ticks flash softer and less often
  flash(soft) { if (this.t - (this.flashAt ?? -9) < (soft ? 0.18 : 0.05)) return; this.flashAt = this.t; this.hitFlash = 0.06; this.flashSoft = !!soft; }
  onHit(dmg, at) { return 1; }
  phaseCheck() {
    const f = this.hp / this.maxHp, np = f < 0.34 ? 3 : f < 0.67 ? 2 : 1;
    if (np > this.phase && this.phases >= np) { this.phase = np; this.onPhase(np); this.game.onBossPhase(this, np); }
  }
  onPhase() {}
  startAct(name, dur, data = {}) { this.act = { name, t: 0, dur, ...data }; }
  fireOrb(from, dir, speed, opts = {}) {
    return this.game.shots.spawn({ kind: opts.kind || 'orb', pos: from.clone(), vel: dir.clone().normalize().multiplyScalar(speed), dmg: (opts.dmg || 12) * this.dmgMul, r: opts.r || 2.2, life: opts.life || 6, size: opts.size || 1, homing: opts.homing || 0, gravity: opts.gravity || 0, splash: opts.splash || 0, boss: true });
  }
  baseUpdate(dt) {
    this.t += dt; this.hitFlash = Math.max(0, this.hitFlash - dt);
    const hk = this.hitFlash > 0 ? (this.flashSoft ? 0.3 : this.hitFlash > 0.03 ? 0.75 : 0.4) : 0;
    for (const m of this.mats) { if (m.emissive) m.emissiveIntensity = m.userData.ei ?? 0.3; if (m.userData.hit) m.userData.hit.value = hk; }
    this.phaseCheck();
  }
  dispose() { this.game.scene.remove(this.g); this.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); this.warns.forEach((w) => this.game.fx.unwarn(w)); }
}

// ============ THE IRON ABBOT ============
class Abbot extends Boss {
  constructor(game, pos) {
    super(game, 'abbot', pos); this.phases = 2; this.r = 10;
    const iron = this.mat(std(0x2c2c34, { roughness: 0.55 })), gold = this.mat(std(0xc8a050, { emissive: 0x402000 })), bronze = this.mat(std(0x9a7030, { side: THREE.DoubleSide, emissive: 0x301800 }));
    const cloth = this.mat(new THREE.MeshStandardMaterial({ color: 0x1a1418, roughness: 0.95 }));
    const g = this.g; const add = (geo, m, x, y, z, p = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
    // Fluted vestments with a fitted waist and a flared, weighted hem.
    const robe = profile([[0,0,0,8],[0,1.6,0,7.64],[0,14,0,4.71],[0,21,0,4.19]],32);
    const posAttr = robe.attributes.position;
    for (let i=0;i<posAttr.count;i+=2) {
      posAttr.setX(i,posAttr.getX(i)*.873);
      posAttr.setZ(i,posAttr.getZ(i)*.873);
    }
    robe.computeVertexNormals();
    add(robe, cloth, 0, 0, 0);
    add(new THREE.TorusGeometry(7.8, 0.45, 6, 24), gold, 0, 0.8, 0).rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(4.6, 5.6, 9, 8), iron, 0, 24, 0);
    const regalia = new Sculpt();
    regalia.sweep(g,gold,0xffffff,[[0,8,7,0],[0,16,4.55,1.7,.38],[0,21,5.51,2,.44],
      [0,26,4.9,3.24,.53],[0,28.47,4.15,1.53,.41]],6);
    for (const s of [-1,1]) {
      for (let j=0;j<3;j++) {
        const y = 25.8+j*1.24, x = s*(4.83+j*.69);
        regalia.sweep(g,gold,0xffffff,[[0,y-2,5.11,.18],[x*.82,y,3.3,.64],[x,y+.46,2.38,.45],[x*1.5,y+1.88,-.3,0]]);
      }
    }
    regalia.finish();
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(2.6, 10, 8), iron, s * 5.4, 28, 0).scale.set(1, 0.8, 1);
    // bell head with a glowing weak point inside
    this.bell = add(new THREE.CylinderGeometry(2.6, 4.6, 6.5, 14, 1, true), bronze, 0, 32.5, 0);
    add(new THREE.SphereGeometry(2.6, 12, 6, 0, TAU, 0, Math.PI / 2), bronze, 0, 35.6, 0);
    this.coreMat = basic(0xffd890, 2.8); this.core = add(new THREE.SphereGeometry(1.6, 12, 10), this.coreMat, 0, 31.6, 0);
    this.coreGlow = glow(0xffc860, 18, 0.8); this.coreGlow.position.y = 31.6; g.add(this.coreGlow);
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.5, 0.25, 0.2), basic(0xffe0a0, 3), s * 1.2, 33.5, 3.4);
    for (const [height,radius] of [[29.41,4.63],[30.2,4.39],[35.4,2.74]]) {
      add(new THREE.TorusGeometry(radius,.21,6,32),gold,0,height,0).rotation.x = Math.PI/2;
    }
    add(new THREE.TorusGeometry(1.36,.36,6,24),gold,0,39,0);
    // arms
    this.armR = new THREE.Group(); this.armR.position.set(6.2, 27.5, 0); g.add(this.armR);
    add(new THREE.CylinderGeometry(1.2, 1.0, 9, 8), iron, 0, -4.5, 0, this.armR);
    this.hammer = new THREE.Group(); this.hammer.position.y = -9; this.armR.add(this.hammer);
    add(new THREE.CylinderGeometry(0.45, 0.45, 12, 6), cloth, 0, 0, 5, this.hammer).rotation.x = Math.PI / 2;
    add(new THREE.BoxGeometry(4.2, 4.2, 6.5), iron, 0, 0, 11, this.hammer);
    add(new THREE.BoxGeometry(4.4, 0.6, 6.7), gold, 0, 0, 11, this.hammer);
    this.armL = new THREE.Group(); this.armL.position.set(-6.2, 27.5, 0); g.add(this.armL);
    add(new THREE.CylinderGeometry(1.2, 1.0, 9, 8), iron, 0, -4.5, 0, this.armL);
    this.censer = add(new THREE.IcosahedronGeometry(1.8, 0), gold, 0, -13, 2, this.armL); const cg = glow(0xffa040, 8, 0.8); cg.position.copy(this.censer.position); this.armL.add(cg);
    this.armL.rotation.x = -0.25;
    g.position.copy(this.pos); game.scene.add(g); this.y0 = this.pos.y;
  }
  onHit(dmg, at) { if (at && at.distanceTo(_v.copy(this.pos).setY(this.pos.y + 31.6)) < 6) return 1.6; return 1; }
  onPhase() { this.game.ui.toast('The Abbot burns with cold fire', 2200); this.coreMat.color.setRGB(2.6, 3.0, 3.4); }
  hitTest(p, rad) { const hy = clamp(p.y - this.pos.y, 0, 36); _v.set(this.pos.x, this.pos.y + hy, this.pos.z); const r = hy > 20 ? 7 : 8.5; return p.distanceTo(_v) < r + rad; }
  update(dt) {
    this.baseUpdate(dt); const p = this.p, game = this.game, fx = game.fx;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, d = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
    let dy = yaw - this.g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.g.rotation.y += dy * Math.min(1, dt * (this.act ? 0.6 : 1.4));
    if (!this.act && d > 36) { const sp = this.phase > 1 ? 10 : 7.5; this.pos.x += (dx / d) * sp * dt; this.pos.z += (dz / d) * sp * dt; }
    this.pos.y = game.world.heightAt(this.pos.x, this.pos.z);
    const step = Math.sin(this.t * 2.4); this.g.position.set(this.pos.x, this.pos.y + Math.abs(step) * 0.6, this.pos.z); this.g.rotation.z = step * 0.03;
    this.aimPoint.set(this.pos.x, this.pos.y + 26, this.pos.z);
    this.coreGlow.scale.setScalar(16 + Math.sin(this.t * 4) * 2);
    if (this.phase > 1 && Math.random() < 0.6) fx.glow(this.pos.x + rand(-6, 6), this.pos.y + rand(2, 22), this.pos.z + rand(-6, 6), 0, rand(4, 9), 0, 0.7, 3, 1, COL.enemy, 0.8);
    this.cd -= dt * (this.phase > 1 ? 1.35 : 1);
    if (!this.act && this.cd <= 0) {
      const opts = ['slam', 'slam', 'toll', 'censer', this.summoned > 2 ? 'censer' : 'summon']; if (this.phase > 1) opts.push('pillars', 'toll');
      const a = pick(opts);
      if (a === 'slam') { const tp = new V3(this.pos.x + Math.sin(this.g.rotation.y) * 13, 0, this.pos.z + Math.cos(this.g.rotation.y) * 13); tp.y = game.world.heightAt(tp.x, tp.z); this.startAct('slam', 1.3, { tp, w: fx.warn(tp.x, tp.y, tp.z, 22, 1.3) }); }
      else if (a === 'toll') this.startAct('toll', 2.4, { n: 0 });
      else if (a === 'censer') this.startAct('censer', 1.8, { n: 0 });
      else if (a === 'summon') { this.startAct('summon', 1.2); this.summoned = (this.summoned || 0) + 1; }
      else if (a === 'pillars') this.startAct('pillars', 1.6, { n: 0 });
    }
    const A = this.act; if (!A) { this.armR.rotation.x = lerp(this.armR.rotation.x, 0.2, dt * 3); return; }
    A.t += dt; const k = A.t / A.dur;
    if (A.name === 'slam') {
      this.armR.rotation.x = k < 0.85 ? lerp(0.2, -2.6, k / 0.85) : lerp(-2.6, 1.1, (k - 0.85) / 0.15);
      if (k >= 1) {
        game.addTrauma(0.35); fx.explosion(A.tp.x, A.tp.y + 1, A.tp.z, 9, COL.enemy, { hot: COL.enemyCore }); fx.debris(A.tp.x, A.tp.y + 1, A.tp.z, 14, 1.4, 26, 0x3a3038);
        game.areaHitPlayer(A.tp, 22, 24, 28 * this.dmgMul, 'slam');
        for (let i = 0; i < (this.phase > 1 ? 3 : 2); i++) game.groundWave(A.tp.x, A.tp.y, A.tp.z, { delay: i * 0.45, speed: 38, maxR: 95, height: 9, dmg: 16 * this.dmgMul });
        this.act = null; this.cd = 2.2;
      }
    } else if (A.name === 'toll') {
      this.bell.rotation.z = Math.sin(A.t * 9) * 0.25 * k;
      if (A.t < 0.9) { this.coreGlow.material.color.lerpColors(new THREE.Color(0xffc860), COL.danger, A.t / 0.9); }
      if (A.t > 0.9 && A.n === 0) { A.n = 1; game.airRing(this.pos.x, this.pos.y + 32, this.pos.z, { speed: 42, maxR: 160, dmg: 18 * this.dmgMul, thick: 3.5 }); game.sfx('bell'); }
      if (A.t > 1.5 && A.n === 1) { A.n = 2; game.airRing(this.pos.x, p.pos.y, this.pos.z, { speed: 36, maxR: 160, dmg: 18 * this.dmgMul, thick: 3.5 }); game.sfx('bell'); }
      if (k >= 1) { this.coreGlow.material.color.setHex(0xffc860); this.act = null; this.cd = 2.4; this.bell.rotation.z = 0; }
    } else if (A.name === 'censer') {
      this.armL.rotation.x = -0.25 + Math.sin(A.t * 8) * 0.9;
      if (A.t > 0.6 + A.n * 0.22 && A.n < (this.phase > 1 ? 7 : 5)) {
        A.n++; _v.copy(this.censer.position); this.censer.localToWorld(_v.set(0, 0, 0));
        game.lobShell(_v, p.pos.clone().add(new V3(rand(-14, 14), rand(-4, 6), rand(-14, 14))).addScaledVector(p.vel, 1.4), 1.5, { dmg: 18 * this.dmgMul, splash: 10, size: 1.6 });
      }
      if (k >= 1) { this.act = null; this.cd = 2.0; }
    } else if (A.name === 'summon') {
      this.bell.rotation.z = Math.sin(A.t * 12) * 0.3;
      if (k >= 1) { game.sfx('bell'); for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; game.spawnEnemy(i % 2 ? 'shield' : 'spear', this.pos.x + Math.cos(a) * 18, this.pos.z + Math.sin(a) * 18, { aggro: true, summon: true }); } this.act = null; this.cd = 2.5; }
    } else if (A.name === 'pillars') {
      if (!A.pts) { A.pts = []; const dir = Math.atan2(dx, dz); for (let i = 0; i < 7; i++) { const r = 14 + i * 11, x = this.pos.x + Math.sin(dir + rand(-0.15, 0.15)) * r, z = this.pos.z + Math.cos(dir + rand(-0.15, 0.15)) * r, y = game.world.heightAt(x, z); A.pts.push({ x, y, z, at: 0.5 + i * 0.12, done: false }); fx.warn(x, y, z, 6.5, 0.5 + i * 0.12); } }
      for (const q of A.pts) if (!q.done && A.t > q.at) { q.done = true; game.pillar(q.x, q.y, q.z, 6.5, 30, 20 * this.dmgMul); }
      if (k >= 1) { this.act = null; this.cd = 1.8; }
    }
  }
}

// ============ THE LUMEN SERAPH ============
class Seraph extends Boss {
  constructor(game, pos) {
    super(game, 'seraph', pos); this.phases = 2; this.r = 7;
    const white = this.mat(std(0xeee6d4, { roughness: 0.25, metalness: 0.55, emissive: 0x403010 })), gold = this.mat(std(0xe0b850, { emissive: 0x604010 }));
    const g = this.g; const add = (geo, m, x, y, z, p = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
    add(profile([[0,-7,0,0],[0,-3,0,1.91],[0,0,0,1.41],[0,3,0,2.96,2],
      [0,5,0,3.19,1.62],[0,6,0,1.02]],10),white,0,0,0);
    const mantle = new Sculpt();
    for (const s of [-1,1]) {
      mantle.sweep(g,gold,0xffffff,[[s*.39,6,1,.26],[s*2.8,5,0,1.29],[s*3.37,2,0,.77],
        [s*3.13,-.4,1,.49],[s*3.26,-2.2,1.39,0]]);
      mantle.sweep(g,white,0xffffff,[[s*.55,6.7,.94,.4],[s*1.32,7.91,.5,.63],
        [s*1.58,9.1,0,.336],[s*2.05,10.56,-.96,0]]);
      mantle.sweep(g,gold,0xffffff,[[0,-5,1,0],[s*1.36,0,1.48,.31],[s*2.83,4,1.01,.5],[s*4.78,6.74,-1,0]]);
    }
    mantle.finish();
    add(new THREE.OctahedronGeometry(1.2, 0), basic(0xfff0c0, 3), 0, 1, 2.2);
    add(new THREE.SphereGeometry(1.7, 14, 10), gold, 0, 7.4, 0);
    add(new THREE.BoxGeometry(2.6, 0.3, 0.2), basic(0xfff6d8, 3.2), 0, 7.6, 1.6);
    this.halo = add(new THREE.TorusGeometry(3.4, 0.25, 8, 36), basic(0xffe9a0, 2.6), 0, 8, -1.2);
    this.sun = glow(0xffe0a0, 28, 0.6); this.sun.position.set(0, 6, -2); g.add(this.sun);
    // three pairs of blade wings
    this.wings = [];
    const feather = profile([[0,0,0,.19],[0,.16,2.4,.64,.31],[.1,.48,5,.93,.398],
      [.36,.59,7.51,.52,.24],[.88,.37,10.14,0]],6);
    this.featherMat = this.mat(std(0xf4ecd8, { roughness: 0.3, emissive: 0xffd890, side: THREE.DoubleSide })); this.featherMat.userData.ei = 0.35;
    for (let pr = 0; pr < 3; pr++) for (const s of [-1, 1]) {
      const w = new THREE.Group(); w.position.set(s * 1.4, 4.4 - pr * 2.6, -1); g.add(w);
      for (let f = 0; f < 6; f++) { const m = new THREE.Mesh(feather, this.featherMat); m.rotation.y = s * (Math.PI / 2 - 0.2 + f * 0.16); m.rotation.z = s*(.91-pr*.78-f*.099); m.rotation.order = 'ZYX'; m.scale.setScalar(1 - pr * 0.18); w.add(m); }
      w.userData = { s, pr }; this.wings.push(w);
    }
    for (let i = 0; i < 5; i++) { const r = add(new THREE.ConeGeometry(0.4, 9, 5), gold, (i - 2) * 0.8, -8, 0); r.rotation.x = Math.PI; }
    g.position.copy(this.pos); game.scene.add(g); this.orbitA = rand(0, TAU);
  }
  hitTest(p, rad) { return p.distanceTo(_v.copy(this.pos).setY(this.pos.y + 2)) < 6.5 + rad; }
  onPhase() { this.game.ui.toast('The Seraph tears open the false dawn', 2400); this.featherMat.emissive.setHex(0x8fd0ff); this.featherMat.userData.ei = 1.2; this.game.world.setTint(0xffd27a, 0.6); }
  update(dt) {
    this.baseUpdate(dt); const p = this.p, game = this.game, fx = game.fx, A = this.act;
    // circle the player
    if (!A || A.name !== 'dive') {
      this.orbitA += dt * (this.phase > 1 ? 0.45 : 0.32); const R = 62;
      _v.set(p.pos.x + Math.cos(this.orbitA) * R, Math.max(p.pos.y + 14, game.world.heightAt(this.pos.x, this.pos.z) + 25), p.pos.z + Math.sin(this.orbitA) * R);
      _v2.subVectors(_v, this.pos).clampLength(0, 40); this.vel.lerp(_v2, Math.min(1, dt * 1.2));
    }
    this.pos.addScaledVector(this.vel, dt);
    this.g.position.copy(this.pos); this.g.position.y += Math.sin(this.t * 1.8) * 1.2;
    const look = Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z); this.g.rotation.y = look;
    this.aimPoint.set(this.pos.x, this.pos.y + 2, this.pos.z);
    this.halo.rotation.z += dt * (this.phase > 1 ? 3 : 1);
    const flapK = A && A.name === 'fan' ? 2.2 : 1;
    for (const w of this.wings) { const { s, pr } = w.userData; w.rotation.z = s * (Math.sin(this.t * 3 * flapK + pr * 0.7) * 0.35 + 0.2); w.rotation.y = s * Math.sin(this.t * 1.3 + pr) * 0.1; }
    if (this.phase > 1 && Math.random() < 0.7) { const w = pick(this.wings); w.localToWorld(_v.set(0, 0, rand(2, 9))); fx.glow(_v.x, _v.y, _v.z, 0, rand(2, 5), 0, 0.6, 2.4, 0.6, COL.enemy, 0.9); }
    this.cd -= dt * (this.phase > 1 ? 1.4 : 1);
    if (!A && this.cd <= 0) {
      const opts = ['fan', 'fan', 'dive', 'lance', this.called > 2 ? 'fan' : 'wisps']; if (this.phase > 1) opts.push('spiral', 'spiral', 'dive');
      const a = pick(opts);
      if (a === 'fan') this.startAct('fan', 1.0);
      else if (a === 'dive') this.startAct('dive', 2.2, { aim: null });
      else if (a === 'lance') this.startAct('lance', 2.6);
      else if (a === 'wisps') { this.startAct('wisps', 1.0); this.called = (this.called || 0) + 1; }
      else if (a === 'spiral') this.startAct('spiral', 3.6, { ang: 0, n: 0 });
      return;
    }
    if (!A) return;
    A.t += dt; const k = A.t / A.dur; const from = _v3.copy(this.pos).setY(this.pos.y + 3);
    if (A.name === 'fan') {
      _v.subVectors(p.pos, from).normalize();
      if (A.t < 0.8) { for (const off of [-0.5, 0, 0.5]) { _v2.copy(_v).applyAxisAngle(new V3(0, 1, 0), off).multiplyScalar(90).add(from); fx.beam(from, _v2, 0.12, COL.danger, 0.05, 0.6); } }
      else if (!A.fired) { A.fired = true; const n = this.phase > 1 ? 15 : 11; for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 1.25; _v2.copy(_v).applyAxisAngle(new V3(0, 1, 0), a); _v2.y += rand(-0.08, 0.08); this.fireOrb(from, _v2, 70, { kind: 'blade', dmg: 11, r: 2.2, life: 3 }); } game.sfx('enemyShot'); }
      if (k >= 1) { this.act = null; this.cd = 1.6; }
    } else if (A.name === 'dive') {
      if (A.t < 1.0) { A.aim = p.pos.clone().addScaledVector(p.vel, 0.4); _v.subVectors(A.aim, from).normalize().multiplyScalar(130).add(from); fx.beam(from, _v, 0.45, COL.danger, 0.05, 0.8); this.vel.multiplyScalar(0.9); }
      else { if (!A.dir) { A.dir = new V3().subVectors(A.aim, from).normalize(); game.sfx('dive'); } this.vel.copy(A.dir).multiplyScalar(this.phase > 1 ? 125 : 105); fx.glow(this.pos.x, this.pos.y, this.pos.z, 0, 0, 0, 0.4, 7, 1, COL.enemy, 0.8); if (!A.hit && p.pos.distanceTo(this.pos) < 9) { A.hit = true; game.hurtPlayer(30 * this.dmgMul, this.pos, 'dive'); } }
      if (k >= 1) { this.act = null; this.cd = 1.4; this.vel.multiplyScalar(0.3); }
    } else if (A.name === 'lance') {
      if (A.t < 1.2) { A.aim = p.pos.clone(); _v.subVectors(A.aim, from).normalize().multiplyScalar(140).add(from); fx.beam(from, _v, A.t > 0.9 ? 0.5 : 0.15, COL.danger, 0.05, 0.85); }
      else { if (!A.dir) A.dir = new V3().subVectors(A.aim, from).normalize(); A.dir.applyAxisAngle(new V3(0, 1, 0), dt * 0.35 * (this.phase > 1 ? 1.6 : 1)); _v.copy(A.dir).multiplyScalar(140).add(from); game.laser(from, _v, 2.6, 26 * this.dmgMul * dt * 2.2, 1.4); }
      if (k >= 1) { this.act = null; this.cd = 1.6; }
    } else if (A.name === 'wisps') {
      if (k >= 1) { for (let i = 0; i < 8; i++) game.spawnEnemy('wisp', this.pos.x + rand(-12, 12), this.pos.z + rand(-12, 12), { y: this.pos.y + rand(-6, 6), aggro: true, summon: true }); this.act = null; this.cd = 2; }
    } else if (A.name === 'spiral') {
      A.ang += dt * 2.6; A.n += dt;
      while (A.n > 0.09) { A.n -= 0.09; for (let arm = 0; arm < 3; arm++) { const a = A.ang + (arm / 3) * TAU; this.fireOrb(from, _v.set(Math.cos(a), Math.sin(A.t * 2) * 0.15, Math.sin(a)), 34, { dmg: 10, life: 5 }); } }
      if (k >= 1) { this.act = null; this.cd = 1.8; }
    }
  }
}

// ============ THE RADIANT WARDEN ============
class Warden extends Boss {
  constructor(game, pos) {
    super(game, 'warden', pos); this.phases = 3; this.r = 10;
    const gold = this.mat(std(0xd9be78, { metalness: 0.85, roughness: 0.28, emissive: 0x6a4a10 }));
    const g = this.g; const add = (geo, m, x, y, z, p = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
    this.coreMat = basic(0xfff0c0, 2.6); this.core = add(new THREE.IcosahedronGeometry(4, 2), this.coreMat, 0, 0, 0);
    this.coreGlow = glow(0xffd890, 64, 0.85); g.add(this.coreGlow);
    this.shell = new THREE.Group(); g.add(this.shell);
    // Interlocking gold ribs leave openings to see the core through.
    const ribs = new Sculpt();
    for (let i=0;i<16;i++) {
      const a=TAU*i/16;
      const ring = (r,y,w) => [Math.cos(a)*r,y,Math.sin(a)*r,w,w*.61];
      ribs.sweep(this.shell,gold,0xffffff,[ring(.29,-5.15,.06),ring(3.6,-3.17,.76),
        ring(4.63,0,.39),ring(3.7,3.08,.71),ring(.35,5.1,.071)]);
    }
    ribs.finish();
    this.rings = [0, 1, 2].map((i) => { const t = add(new THREE.TorusGeometry(8 + i * 2, 0.4, 6, 48), gold, 0, 0, 0); t.rotation.set(i * 1.0, i * 0.6, 0); return t; });
    this.petals = [];
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; const pv = new THREE.Group(); pv.rotation.y = a; g.add(pv); const p = add(profile([[0,-4,0,.35],[0,-1,0,1.42,.8],[0,1.9,0,.93,.464],[0,6.4,0,0]],6), gold, 0, 0, 7, pv); p.rotation.x = Math.PI / 2; this.petals.push(pv); }
    this.eye = add(new THREE.SphereGeometry(1.6, 14, 10), new THREE.MeshStandardMaterial({ color: 0x050205, roughness: 0.1 }), 0, 0, 4); this.eye.scale.set(1, 1, 0.5);
    this.pupil = add(new THREE.SphereGeometry(0.6, 10, 8), basic(0xff3040, 3), 0, 0, 4.7);
    this.pupil.scale.set(.51,1.62,.65);
    this.eye.position.z = 4.56;
    this.pupil.position.z = 5.27;
    add(new THREE.TorusGeometry(1.63,.21,8,48),gold,0,0,4.61);
    g.position.copy(this.pos); game.scene.add(g); this.beamA = 0;
  }
  hitTest(p, rad) { return p.distanceTo(this.pos) < (this.phase === 3 ? 6 : 8) + rad; }
  onHit(dmg, at) { return this.phase === 3 ? 1.25 : 1; }
  onPhase(n) {
    const game = this.game, fx = game.fx;
    if (n === 2) { game.ui.toast('Its rings break apart', 2200); this.rings.forEach((r, i) => { r.userData.split = true; }); this.coreMat.color.setRGB(2.8, 2.2, 1.6); game.world.setTint(0xffe0b0, 0.5); }
    if (n === 3) { game.ui.toast('The core is exposed. Strike it!', 2600); this.shell.visible = false; fx.explosion(this.pos.x, this.pos.y, this.pos.z, 14, COL.enemy, { hot: COL.white }); fx.debris(this.pos.x, this.pos.y, this.pos.z, 26, 2, 30, 0xd9be78); this.coreMat.color.setRGB(3.0, 1.3, 1.1); this.coreGlow.material.color.setHex(0xff8070); game.world.setTint(0xff6040, 0.55); }
  }
  update(dt) {
    this.baseUpdate(dt); const p = this.p, game = this.game, fx = game.fx, A = this.act;
    // drift toward the player, keep distance
    _v.subVectors(p.pos, this.pos); const d = _v.length(); _v.y = 0;
    const want = d > 95 ? 1 : d < 55 ? -1 : 0; _v.normalize().multiplyScalar(want * 14);
    const hy = game.world.heightAt(this.pos.x, this.pos.z) + 55 + Math.sin(this.t * 0.5) * 6; _v.y = (hy - this.pos.y) * 0.8;
    this.vel.lerp(_v, Math.min(1, dt)); this.pos.addScaledVector(this.vel, dt); this.g.position.copy(this.pos); this.aimPoint.copy(this.pos);
    this.rings.forEach((r, i) => { r.rotation.x += dt * (0.4 + i * 0.3) * this.phase; r.rotation.y += dt * (0.5 - i * 0.2); if (r.userData.split) r.scale.setScalar(lerp(r.scale.x, 1.5 + i * 0.25, dt)); });
    this.shell.rotation.y += dt * 0.3; this.petals.forEach((pv, i) => { pv.rotation.y += dt * 0.25 * this.phase; pv.children[0].rotation.x = Math.PI / 2 - (this.phase > 1 ? 0.6 : 0.2) - Math.sin(this.t * 2 + i) * 0.1; });
    this.g.lookAt(_v2.copy(p.pos)); this.coreGlow.scale.setScalar(60 + Math.sin(this.t * 3) * 6 + (this.phase === 3 ? 14 : 0));
    this.cd -= dt * (1 + (this.phase - 1) * 0.3);
    if (!A && this.cd <= 0) {
      const opts = ['volley', 'gap', 'volley']; if (this.phase >= 2) opts.push('beams', 'beams', 'wisps'); if (this.phase >= 3) opts.push('nova', 'rain', 'gap');
      const a = pick(opts);
      if (a === 'volley') this.startAct('volley', 2.2, { n: 0 });
      else if (a === 'gap') this.startAct('gap', 2.4, { n: 0 });
      else if (a === 'beams') this.startAct('beams', 5.2, { a0: Math.atan2(p.pos.x - this.pos.x, p.pos.z - this.pos.z) + Math.PI / 2 });
      else if (a === 'wisps') this.startAct('wisps', 1.0);
      else if (a === 'nova') this.startAct('nova', 2.6);
      else if (a === 'rain') this.startAct('rain', 3.0, { n: 0 });
      return;
    }
    if (!A) return;
    A.t += dt; const k = A.t / A.dur; const from = this.pos;
    if (A.name === 'volley') {
      if (A.t > 0.4 + A.n * 0.5 && A.n < 3) { A.n++; for (let i = 0; i < 5 + this.phase; i++) { _v.subVectors(p.pos, from).addScaledVector(p.vel, 0.5).normalize(); _v.x += rand(-0.1, 0.1); _v.y += rand(-0.1, 0.1); _v.z += rand(-0.1, 0.1); this.fireOrb(from, _v, 58 + this.phase * 6, { dmg: 11 }); } game.sfx('enemyShot'); }
      if (k >= 1) { this.act = null; this.cd = 1.3; }
    } else if (A.name === 'gap') {
      if (A.t > 0.5 + A.n * 0.7 && A.n < 2 + (this.phase > 1 ? 1 : 0)) {
        A.n++; const n = 30, gap = (Math.random() * n) | 0; const y = p.pos.y;
        const c = new V3(from.x, y, from.z);
        for (let i = 0; i < n; i++) { if (Math.abs(i - gap) < 3 || Math.abs(i - gap) > n - 3) continue; const a = (i / n) * TAU; this.fireOrb(c, _v.set(Math.cos(a), 0, Math.sin(a)), 30, { dmg: 12, life: 7 }); }
        game.sfx('enemyShot');
      }
      if (k >= 1) { this.act = null; this.cd = 1.6; }
    } else if (A.name === 'beams') {
      const L = 170; const a = A.a0 + (A.t > 1.3 ? (A.t - 1.3) * 0.55 * (this.phase === 3 ? 1.5 : 1) : 0);
      for (const off of [0, Math.PI]) {
        const dir = _v.set(Math.sin(a + off), -0.12, Math.cos(a + off)).normalize(); _v2.copy(from).addScaledVector(dir, L);
        if (A.t < 1.3) fx.beam(from, _v2, A.t > 0.9 ? 0.6 : 0.2, COL.danger, 0.05, 0.85);
        else game.laser(from, _v2.clone(), 3.4, 30 * this.dmgMul * dt * 2, 1.0);
      }
      if (k >= 1) { this.act = null; this.cd = 1.8; }
    } else if (A.name === 'wisps') {
      if (k >= 1) { for (let i = 0; i < 10; i++) game.spawnEnemy('wisp', from.x + rand(-14, 14), from.z + rand(-14, 14), { y: from.y + rand(-8, 8), aggro: true, summon: true }); this.act = null; this.cd = 2; }
    } else if (A.name === 'nova') {
      if (!A.w) { A.w = game.airWarn(from, 48, 2.2); }
      this.coreGlow.scale.setScalar(60 + k * 60);
      if (k >= 1) { game.addTrauma(0.5); fx.explosion(from.x, from.y, from.z, 22, COL.enemy, { hot: COL.white }); if (p.pos.distanceTo(from) < 48) game.hurtPlayer(42 * this.dmgMul, from, 'nova'); this.act = null; this.cd = 2.2; }
    } else if (A.name === 'rain') {
      A.n += dt; while (A.n > 0.16) { A.n -= 0.16; const x = p.pos.x + rand(-30, 30) + p.vel.x * 0.8, z = p.pos.z + rand(-30, 30) + p.vel.z * 0.8, y = game.world.heightAt(x, z); game.skyStrike(x, y, z, Math.max(p.pos.y + 50, y + 80), 7, 16 * this.dmgMul); }
      if (k >= 1) { this.act = null; this.cd = 1.6; }
    }
  }
}

export function createBoss(game, id, pos) {
  if (id === 'abbot') return new Abbot(game, pos);
  if (id === 'seraph') return new Seraph(game, pos);
  return new Warden(game, pos);
}
