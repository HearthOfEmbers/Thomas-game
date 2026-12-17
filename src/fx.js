// Effects: GPU point particles (additive fire/sparks + alpha smoke), shockwaves, ground telegraphs,
// beams and lightning, debris and a small pooled set of dynamic lights.
import * as THREE from 'three';
import { glowTex, ringTex, warnTex, sparkTex, smokeTex, slashTex } from './tex.js';
import { clamp, rand, TAU } from './util.js';

const PVERT = `
attribute vec4 aCol; attribute float aSize; varying vec4 vCol; uniform float uScale;
void main(){ vCol=aCol; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv;
  gl_PointSize=clamp(aSize*uScale/max(-mv.z,0.5),0.0,512.0); if(aCol.a<=0.001) gl_PointSize=0.0; }`;
const PFRAG = `
uniform sampler2D uMap; varying vec4 vCol;
void main(){ vec4 t=texture2D(uMap,gl_PointCoord); gl_FragColor=vec4(vCol.rgb*t.rgb, t.a*vCol.a); }`;

const _t0 = new THREE.Color(), _t1 = new THREE.Color();
class Particles {
  constructor(scene, max, tex, additive) {
    this.max = max; this.n = 0; this.cursor = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.c = new Float32Array(max * 4); this.s = new Float32Array(max);
    this.life = new Float32Array(max); this.age = new Float32Array(max); this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.c0 = new Float32Array(max * 3); this.c1 = new Float32Array(max * 3); this.a0 = new Float32Array(max); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ uniforms: { uMap: { value: tex }, uScale: { value: 400 } }, vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = additive ? 5 : 4; scene.add(this.pts); this.geo = g;
  }
  add(x, y, z, vx, vy, vz, life, s0, s1, col0, col1, alpha = 1, drag = 1, grav = 0) {
    if (!col0 || !col0.isColor) col0 = _t0.set(col0 ?? 0xffffff); if (col1 && !col1.isColor) col1 = _t1.set(col1);
    if (!(life > 0)) return;
    let i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = alpha; this.drag[i] = drag; this.grav[i] = grav;
    this.c0[i * 3] = col0.r; this.c0[i * 3 + 1] = col0.g; this.c0[i * 3 + 2] = col0.b; const c1 = col1 || col0; this.c1[i * 3] = c1.r; this.c1[i * 3 + 1] = c1.g; this.c1[i * 3 + 2] = c1.b;
  }
  update(dt) {
    const { p, v, c, s, life, age } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { if (c[i * 4 + 3] !== 0) c[i * 4 + 3] = 0; continue; }
      age[i] += dt; const k = age[i] / life[i];
      if (k >= 1) { life[i] = 0; c[i * 4 + 3] = 0; continue; }
      const dr = Math.exp(-this.drag[i] * dt);
      v[i * 3] *= dr; v[i * 3 + 1] = v[i * 3 + 1] * dr + this.grav[i] * dt; v[i * 3 + 2] *= dr;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      s[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      c[i * 4] = this.c0[i * 3] + (this.c1[i * 3] - this.c0[i * 3]) * k; c[i * 4 + 1] = this.c0[i * 3 + 1] + (this.c1[i * 3 + 1] - this.c0[i * 3 + 1]) * k; c[i * 4 + 2] = this.c0[i * 3 + 2] + (this.c1[i * 3 + 2] - this.c0[i * 3 + 2]) * k;
      c[i * 4 + 3] = this.a0[i] * Math.min(1, k * 8) * (1 - k * k);
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aCol.needsUpdate = true; this.geo.attributes.aSize.needsUpdate = true;
  }
  clear() { this.life.fill(0); this.c.fill(0); }
}

// ---------- impact streaks: velocity-stretched sparks, drawn as camera-facing quads ----------
// One instanced draw for the whole pool. The pool is a ring buffer with a fixed size and a per-frame
// spawn budget, so a village going up never floods the GPU (phones get a smaller pool).
const SVERT = `
attribute vec3 iPos; attribute vec3 iDir; attribute vec4 iCol; attribute vec2 iSize;
uniform vec3 uCam; varying vec4 vCol; varying vec2 vUv;
void main(){
  vec3 ax = iDir; vec3 toCam = normalize(uCam - iPos);
  vec3 side = cross(ax, toCam); float sl = length(side); side = sl > 1e-4 ? side / sl : vec3(1.0, 0.0, 0.0);
  vec3 p = iPos - ax * (position.y * iSize.y) + side * (position.x * iSize.x * (1.0 - position.y * 0.6));
  vCol = iCol; vUv = position.xy;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  if (iCol.a <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const SFRAG = `
varying vec4 vCol; varying vec2 vUv;
void main(){
  float across = 1.0 - vUv.x * vUv.x; float along = 1.0 - vUv.y;
  float a = across * across * along * vCol.a; float core = pow(across, 6.0) * (1.0 - vUv.y * 0.7);
  gl_FragColor = vec4(vCol.rgb * (1.0 + core * 1.6), a);
}`;
class Streaks {
  constructor(scene, max) {
    this.max = max; this.cursor = 0; this.budget = 0;
    this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3); this.d = new Float32Array(max * 3); this.c = new Float32Array(max * 4); this.s = new Float32Array(max * 2);
    this.life = new Float32Array(max); this.age = new Float32Array(max); this.w0 = new Float32Array(max); this.stretch = new Float32Array(max);
    this.c0 = new Float32Array(max * 3); this.c1 = new Float32Array(max * 3); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const ia = (arr, n) => new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', ia(this.p, 3)); g.setAttribute('iDir', ia(this.d, 3)); g.setAttribute('iCol', ia(this.c, 4)); g.setAttribute('iSize', ia(this.s, 2));
    g.instanceCount = max;
    this.mat = new THREE.ShaderMaterial({ uniforms: { uCam: { value: new THREE.Vector3() } }, vertexShader: SVERT, fragmentShader: SFRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh); this.geo = g;
  }
  add(x, y, z, vx, vy, vz, life, w, stretch, c0, c1, drag, grav) {
    if (this.budget <= 0) return false; this.budget--;
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.w0[i] = w; this.stretch[i] = stretch; this.drag[i] = drag; this.grav[i] = grav;
    this.c0[i * 3] = c0.r; this.c0[i * 3 + 1] = c0.g; this.c0[i * 3 + 2] = c0.b; this.c1[i * 3] = c1.r; this.c1[i * 3 + 1] = c1.g; this.c1[i * 3 + 2] = c1.b;
    return true;
  }
  update(dt, cam) {
    this.budget = Math.ceil(this.max * 0.3); this.mat.uniforms.uCam.value.copy(cam);
    const { p, v, d, c, s, life, age } = this; let any = false;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) { if (c[i * 4 + 3] !== 0) { c[i * 4 + 3] = 0; any = true; } continue; }
      any = true; age[i] += dt; const k = age[i] / life[i];
      if (k >= 1) { life[i] = 0; c[i * 4 + 3] = 0; continue; }
      const dr = Math.exp(-this.drag[i] * dt), j = i * 3;
      v[j] *= dr; v[j + 1] = v[j + 1] * dr + this.grav[i] * dt; v[j + 2] *= dr;
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      const sp = Math.hypot(v[j], v[j + 1], v[j + 2]) || 1e-4; d[j] = v[j] / sp; d[j + 1] = v[j + 1] / sp; d[j + 2] = v[j + 2] / sp;
      s[i * 2] = this.w0[i] * (1 - k * 0.6); s[i * 2 + 1] = Math.min(sp * this.stretch[i], 9) + this.w0[i];
      const q = i * 4; c[q] = this.c0[j] + (this.c1[j] - this.c0[j]) * k; c[q + 1] = this.c0[j + 1] + (this.c1[j + 1] - this.c0[j + 1]) * k; c[q + 2] = this.c0[j + 2] + (this.c1[j + 2] - this.c0[j + 2]) * k;
      c[q + 3] = (1 - k) * (1 - k);
    }
    if (any || this.dirty) { const a = this.geo.attributes; a.iPos.needsUpdate = a.iDir.needsUpdate = a.iCol.needsUpdate = a.iSize.needsUpdate = true; }
    this.dirty = any;
  }
}

const C = (h) => new THREE.Color(h);
export const COL = {
  white: C(0xffffff), fireHot: C(0xfff0b0), fire: C(0xff8a2a), fireDeep: C(0xc0200a), ember: C(0xff5a10), smoke: C(0x2a2228), smokeLight: C(0x5a5058),
  enemy: C(0x4fb6ff), enemyCore: C(0xe8f6ff), danger: C(0xff2a3c), gold: C(0xffd25a), xp: C(0xc070ff), blood: C(0x8a0a14), heal: C(0x60ff8a), black: C(0x000000),
};
const _c1 = new THREE.Color(), _c2 = new THREE.Color(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), YUP = new THREE.Vector3(0, 1, 0);

export function createFx(scene, opts = {}) {
  const dens = opts.density ?? 1;
  const add = new Particles(scene, Math.round(4200 * Math.max(0.5, dens)), glowTex(), true);
  const sparks = new Particles(scene, Math.round(1400 * Math.max(0.5, dens)), sparkTex(), true);
  const smoke = new Particles(scene, Math.round(1500 * Math.max(0.5, dens)), smokeTex(), false);
  // impacts get their own capped pool: 640 streaks on desktop, 260 on phones (scaled down further by quality)
  const streaks = new Streaks(scene, Math.round((opts.mobile ? 260 : 640) * Math.max(0.6, dens)));
  const fx = { density: dens, add, sparks, smoke, streaks, t: 0 };
  const col = (c) => (c && c.isColor ? c : _c1.set(c));

  // ---------- particle helpers ----------
  fx.glow = (x, y, z, vx, vy, vz, life, s0, s1, c, a = 1, drag = 1, grav = 0, c2) => add.add(x, y, z, vx, vy, vz, life, s0, s1, col(c), c2 ? _c2.set(c2) : null, a, drag, grav);
  fx.fire = (x, y, z, scale = 1, hot = COL.fireHot, mid = COL.fire) => {
    if (Math.random() > dens) return;
    add.add(x + rand(-1, 1) * scale, y, z + rand(-1, 1) * scale, rand(-1, 1), rand(4, 8) * scale, rand(-1, 1), rand(0.5, 0.9), 3.2 * scale, 1.2 * scale, hot, mid, 0.9, 1.2, 2);
  };
  fx.smokePuff = (x, y, z, scale = 1, c = COL.smoke, a = 0.55) => {
    if (Math.random() > dens) return;
    smoke.add(x + rand(-1, 1) * scale, y, z + rand(-1, 1) * scale, rand(-1.5, 1.5), rand(3, 6) * scale, rand(-1.5, 1.5), rand(2.4, 4), 4 * scale, 14 * scale, c, COL.smokeLight, a, 0.4, 0.6);
  };
  fx.burst = (x, y, z, c, n = 12, speed = 12, size = 1.6, life = 0.6, grav = 0, c2) => {
    const cc = col(c).clone(), cb = c2 ? _c2.set(c2).clone() : cc;
    n = Math.max(1, Math.round(n * dens));
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.3, 1));
      add.add(x, y, z, _v.x, _v.y, _v.z, life * rand(0.6, 1.2), size, size * 0.2, cc, cb, 1, 2.5, grav);
    }
  };
  fx.sparkBurst = (x, y, z, c, n = 10, speed = 20, size = 1.2, life = 0.45) => {
    const cc = col(c).clone(); n = Math.max(1, Math.round(n * dens));
    for (let i = 0; i < n; i++) { _v.set(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1)); sparks.add(x, y, z, _v.x, _v.y, _v.z, life * rand(0.6, 1.3), size, 0.1, cc, null, 1, 3, -18); }
  };
  // impact: a spray of hot streaks along dir (or all around when dir is null), a white-hot pop at the point,
  // and for heavy hits a few slower embers. power ~0.5 (a spark) .. 1 (claw hit) .. 3 (a village blowing apart)
  const _h = new THREE.Color(), _m = new THREE.Color(), _d = new THREE.Vector3(), _o = new THREE.Vector3();
  fx.impact = (x, y, z, dir, c, power = 1, o = {}) => {
    const cc = col(c); _m.copy(cc); _h.copy(o.hot ? col(o.hot) : cc).lerp(COL.white, o.hot ? 0 : 0.65);
    const n = Math.max(3, Math.round((5 + 9 * power) * Math.min(1, dens + 0.2)));
    const spd = (o.speed || 34) * (0.7 + 0.3 * Math.min(power, 2.5)), grav = o.grav ?? -36, cone = o.cone ?? 0.65;
    const w = (o.width || 0.16) * (0.8 + 0.25 * Math.min(power, 3)), life = o.life || 0.32;
    for (let i = 0; i < n; i++) {
      _o.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)); if (_o.lengthSq() < 1e-4) _o.set(0, 1, 0); _o.normalize();
      if (dir) { _d.copy(dir).normalize().addScaledVector(_o, cone); if (_d.lengthSq() < 1e-4) _d.copy(_o); _d.normalize(); } else _d.copy(_o).setY(Math.abs(_o.y) * 0.8 + 0.2).normalize();
      const v = spd * rand(0.35, 1);
      if (!streaks.add(x, y, z, _d.x * v, _d.y * v, _d.z * v, life * rand(0.55, 1.2), w * rand(0.6, 1.2), o.stretch ?? 0.035, _h, _m, o.drag ?? 3.2, grav)) break;
    }
    add.add(x, y, z, 0, 0, 0, 0.12 + 0.03 * power, 2.4 * Math.sqrt(power) + 0.8, 0.4, COL.white, _m, 0.9, 0, 0);
    if (power >= 1.4) for (let i = 0, m = Math.round(power * 3 * dens); i < m; i++) add.add(x, y, z, rand(-6, 6), rand(3, 12), rand(-6, 6), rand(0.6, 1.2), 1.1, 0.2, COL.fireHot, COL.ember, 1, 1.5, -6);
  };
  fx.trail = (x, y, z, c, size = 1.2, life = 0.3, c2) => add.add(x, y, z, rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5), life, size, size * 0.15, col(c).clone(), c2 ? _c2.set(c2).clone() : null, 0.9, 1, 0);

  // big layered explosion: flash core, fire ball, sparks, smoke, shockwave, light
  fx.explosion = (x, y, z, r = 6, c = COL.fire, opts2 = {}) => {
    const hot = opts2.hot || COL.fireHot;
    const n = Math.round(clamp(r * 4, 8, 70) * dens);
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(-0.4, 1), rand(-1, 1)).normalize().multiplyScalar(r * rand(1.2, 3.2));
      add.add(x, y, z, _v.x, _v.y, _v.z, rand(0.45, 0.9), r * rand(0.5, 0.9), r * 0.2, hot, col(c).clone(), 1, 3.2, 3);
    }
    fx.sparkBurst(x, y, z, hot, Math.round(r * 2.5), r * 5, 1.5, 0.8);
    if (!opts2.noSmoke) for (let i = 0; i < Math.round(r * 1.2 * dens); i++) smoke.add(x + rand(-r, r) * 0.4, y + rand(0, r * 0.3), z + rand(-r, r) * 0.4, rand(-2, 2), rand(2, 6), rand(-2, 2), rand(2, 3.5), r * 0.8, r * 2.2, COL.smoke, COL.smokeLight, 0.6, 0.6, 0.5);
    add.add(x, y, z, 0, 0, 0, 0.22, r * 3.2, r * 4.5, COL.white, col(c).clone(), 1, 0, 0);
    if (!opts2.noRing) fx.shockwave(x, y, z, r * 2.4, c, 0.5);
    fx.flash(x, y + 2, z, c, Math.min(400, r * 60), r * 9, 0.35);
  };

  // ---------- shockwave rings ----------
  const rings = [];
  const ringGeo = new THREE.PlaneGeometry(2, 2); ringGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 20; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    m.visible = false; m.renderOrder = 6; scene.add(m); rings.push({ m, t: 0, life: 0, r: 1 });
  }
  let ringI = 0;
  fx.shockwave = (x, y, z, r, c, life = 0.5, vertical = null) => {
    const R = rings[ringI = (ringI + 1) % rings.length]; R.m.visible = true; R.m.position.set(x, y + 0.3, z); R.m.material.color.copy(col(c)).multiplyScalar(1.6); R.t = 0; R.life = life; R.r = r;
    R.m.quaternion.identity(); if (vertical) { R.m.quaternion.setFromUnitVectors(YUP, vertical); }
  };

  // ---------- claw slash crescents ----------
  const slashes = [];
  const slashGeo = new THREE.PlaneGeometry(2, 2); slashGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(slashGeo, new THREE.MeshBasicMaterial({ map: slashTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })); m.visible = false; m.renderOrder = 7; scene.add(m); slashes.push({ m, t: 0, life: 0, r: 1, spin: 0 }); }
  let slashI = 0;
  fx.slash = (pos, r, c, yaw, tilt = 0, life = 0.32) => {
    const S = slashes[slashI = (slashI + 1) % slashes.length]; S.m.visible = true; S.m.position.copy(pos); S.m.material.color.copy(col(c)).multiplyScalar(2); S.t = 0; S.life = life; S.r = r;
    S.m.rotation.set(tilt, yaw, 0); S.spin = (Math.random() < 0.5 ? -1 : 1) * 5;
  };

  // ---------- ground telegraphs (always red: "this spot will be hit") ----------
  const warns = [];
  const wGeo = new THREE.PlaneGeometry(2, 2); wGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 28; i++) {
    const g = new THREE.Group(); g.visible = false; scene.add(g);
    const rim = new THREE.Mesh(wGeo, new THREE.MeshBasicMaterial({ map: warnTex(), color: COL.danger, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
    const fill = new THREE.Mesh(wGeo, new THREE.MeshBasicMaterial({ map: glowTex(), color: COL.danger, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false }));
    rim.renderOrder = 8; fill.renderOrder = 8; g.add(rim, fill); warns.push({ g, rim, fill, t: 0, life: 0, r: 1, active: false });
  }
  fx.warn = (x, y, z, r, life, c = COL.danger) => {
    const W = warns.find((w) => !w.active) || warns[0];
    W.active = true; W.g.visible = true; W.g.position.set(x, y + 0.4, z); W.t = 0; W.life = life; W.r = r;
    W.rim.material.color.copy(col(c)); W.fill.material.color.copy(col(c)); W.g.scale.setScalar(r); return W;
  };
  fx.unwarn = (W) => { if (W) { W.active = false; W.g.visible = false; } };

  // ---------- beams (cylinders between two points) ----------
  const beams = [];
  const bGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); bGeo.rotateX(Math.PI / 2); bGeo.translate(0, 0, 0.5);
  for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(bGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); m.visible = false; m.renderOrder = 6; scene.add(m); beams.push({ m, t: 0, life: 0, w: 1, a: 1 }); }
  let beamI = 0;
  fx.beam = (a, b, w, c, life = 0.12, alpha = 1) => {
    const B = beams[beamI = (beamI + 1) % beams.length]; const m = B.m; m.visible = true; m.position.copy(a);
    _v.subVectors(b, a); const L = _v.length(); if (L < 0.01) { m.visible = false; return B; }
    m.quaternion.setFromUnitVectors(_v2.set(0, 0, 1), _v.multiplyScalar(1 / L)); m.scale.set(w, w, L);
    m.material.color.copy(col(c)); m.material.opacity = alpha; B.t = 0; B.life = life; B.w = w; B.a = alpha; return B;
  };
  // jagged lightning made of short beams
  fx.lightning = (a, b, c, w = 0.35, life = 0.16, segs = 7) => {
    let prev = a.clone(); const d = _v2.subVectors(b, a); const L = d.length();
    for (let i = 1; i <= segs; i++) {
      const k = i / segs; const p = a.clone().addScaledVector(d, k);
      if (i < segs) p.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(L * 0.07));
      fx.beam(prev, p, w * (1.4 - k * 0.6), c, life); fx.beam(prev, p, w * 0.35, COL.white, life);
      prev = p;
    }
  };

  // ---------- debris chunks ----------
  const DEB = 140;
  const debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), DEB);
  debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage); debris.frustumCulled = false; debris.castShadow = false; scene.add(debris);
  const deb = Array.from({ length: DEB }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: 0, t: 0, life: 0 }));
  const dm = new THREE.Matrix4(), dq = new THREE.Quaternion(), ds = new THREE.Vector3();
  for (let i = 0; i < DEB; i++) { debris.setColorAt(i, COL.smoke); dm.makeScale(0, 0, 0); debris.setMatrixAt(i, dm); }
  let debI = 0;
  fx.debris = (x, y, z, n, size, speed, color) => {
    for (let i = 0; i < n; i++) {
      const D = deb[debI = (debI + 1) % DEB]; D.p.set(x, y, z); D.v.set(rand(-1, 1), rand(0.4, 1.4), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1));
      D.r.set(rand(0, 6), rand(0, 6), rand(0, 6)); D.w.set(rand(-8, 8), rand(-8, 8), rand(-8, 8)); D.s = size * rand(0.4, 1.1); D.t = 0; D.life = rand(1.6, 2.6);
      debris.setColorAt(debI, _c1.set(color).multiplyScalar(rand(0.6, 1.1)));
    }
    if (debris.instanceColor) debris.instanceColor.needsUpdate = true;
  };

  // ---------- dynamic light pool ----------
  const nL = opts.lights ?? 5;
  const lights = []; for (let i = 0; i < nL; i++) { const l = new THREE.PointLight(0xffffff, 0, 40, 1.6); scene.add(l); lights.push(l); }
  const flashes = []; const sources = new Set();
  fx.flash = (x, y, z, c, intensity, range, life) => { flashes.push({ x, y, z, c: col(c).clone(), i: intensity, r: range, t: 0, life }); if (flashes.length > 40) flashes.shift(); };
  fx.addSource = (s) => sources.add(s); // { x,y,z, c, i, r } persistent (fires, burning villages)
  fx.removeSource = (s) => sources.delete(s);
  const cand = [];
  function assignLights(cam) {
    cand.length = 0;
    for (const f of flashes) { const k = 1 - f.t / f.life; cand.push({ x: f.x, y: f.y, z: f.z, c: f.c, i: f.i * k * k, r: f.r }); }
    for (const s of sources) cand.push(s);
    for (const c of cand) { const d = Math.hypot(c.x - cam.x, c.z - cam.z); c.score = c.i / (1 + d * d * 0.0008); }
    cand.sort((a, b) => b.score - a.score);
    for (let i = 0; i < nL; i++) { const l = lights[i], c = cand[i]; if (c && c.score > 0.5) { l.position.set(c.x, c.y, c.z); l.color.copy(c.c); l.intensity = c.i; l.distance = c.r; } else l.intensity = 0; }
  }

  fx.update = (dt, camera, viewH) => {
    fx.t += dt;
    const sc = (viewH || 700) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    add.mat.uniforms.uScale.value = sc; sparks.mat.uniforms.uScale.value = sc; smoke.mat.uniforms.uScale.value = sc;
    add.update(dt); sparks.update(dt); smoke.update(dt); streaks.update(dt, camera.position);
    for (const R of rings) { if (!R.m.visible) continue; R.t += dt; const k = R.t / R.life; if (k >= 1) { R.m.visible = false; continue; } const e = 1 - Math.pow(1 - k, 3); R.m.scale.setScalar(Math.max(0.01, R.r * e)); R.m.material.opacity = (1 - k) * 0.95; }
    for (const S of slashes) { if (!S.m.visible) continue; S.t += dt; const k = S.t / S.life; if (k >= 1) { S.m.visible = false; continue; } S.m.scale.setScalar(S.r * (0.75 + k * 0.4)); S.m.rotation.y += S.spin * dt; S.m.material.opacity = 1 - k * k; }
    for (const W of warns) { if (!W.active) continue; W.t += dt; const k = clamp(W.t / W.life, 0, 1); W.fill.scale.setScalar(Math.max(0.02, k)); W.fill.material.opacity = 0.35 + k * 0.5; W.rim.material.opacity = 0.55 + Math.sin(fx.t * 18) * 0.25 + k * 0.2; if (W.t > W.life + 0.05 && W.auto !== false) { W.active = false; W.g.visible = false; } }
    for (const B of beams) { if (!B.m.visible) continue; B.t += dt; const k = B.t / B.life; if (k >= 1) { B.m.visible = false; continue; } B.m.material.opacity = B.a * (1 - k); const w = B.w * (1 - k * 0.5); B.m.scale.x = w; B.m.scale.y = w; }
    let any = false;
    for (let i = 0; i < DEB; i++) {
      const D = deb[i]; if (D.life <= 0) continue; any = true; D.t += dt;
      if (D.t >= D.life) { D.life = 0; dm.makeScale(0, 0, 0); debris.setMatrixAt(i, dm); continue; }
      D.v.y -= 30 * dt; D.p.addScaledVector(D.v, dt); const gy = opts.heightAt ? opts.heightAt(D.p.x, D.p.z) : 0;
      if (D.p.y < gy + D.s * 0.4) { D.p.y = gy + D.s * 0.4; D.v.y *= -0.3; D.v.x *= 0.6; D.v.z *= 0.6; D.w.multiplyScalar(0.6); }
      D.r.x += D.w.x * dt; D.r.y += D.w.y * dt; D.r.z += D.w.z * dt; dq.setFromEuler(D.r); const s = D.s * Math.min(1, (D.life - D.t) * 2);
      ds.set(s, s * 0.7, s * 1.2); dm.compose(D.p, dq, ds); debris.setMatrixAt(i, dm);
    }
    if (any || fx._debAny) debris.instanceMatrix.needsUpdate = true; fx._debAny = any;
    for (let i = flashes.length - 1; i >= 0; i--) { flashes[i].t += dt; if (flashes[i].t >= flashes[i].life) flashes.splice(i, 1); }
    assignLights(camera.position);
  };

  fx.dispose = () => {
    [add, sparks, smoke].forEach((p) => { scene.remove(p.pts); p.geo.dispose(); p.mat.dispose(); });
    scene.remove(streaks.mesh); streaks.geo.dispose(); streaks.mat.dispose();
    [...rings, ...slashes].forEach((r) => { scene.remove(r.m); r.m.material.dispose(); });
    warns.forEach((w) => { scene.remove(w.g); w.rim.material.dispose(); w.fill.material.dispose(); });
    beams.forEach((b) => { scene.remove(b.m); b.m.material.dispose(); });
    scene.remove(debris); debris.dispose(); lights.forEach((l) => scene.remove(l));
    ringGeo.dispose(); slashGeo.dispose(); wGeo.dispose(); bGeo.dispose();
  };
  return fx;
}
