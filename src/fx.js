// Visual effects: particles, beams, blasts, dynamic light flashes, ambient ash.
import * as THREE from 'three';

const PVERT = `attribute vec4 aCol; attribute float aSize; varying vec4 vCol; uniform float uScale;
void main(){ vCol=aCol; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=clamp(aSize*uScale/max(0.1,-mv.z),0.0,140.0); }`;
const PFRAG = `varying vec4 vCol; void main(){ float d=length(gl_PointCoord-0.5)*2.0; float a=smoothstep(1.0,0.0,d); a*=a; gl_FragColor=vec4(vCol.rgb*vCol.a*a, vCol.a*a); if(gl_FragColor.a<0.003) discard; }`;

class ParticlePool {
  constructor(scene, max, additive) {
    this.max = max; this.p = new Float32Array(max * 3); this.v = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4); this.size = new Float32Array(max);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max); this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.c = new Float32Array(max * 3); this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    this.pa = new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage);
    this.ca = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.sa = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pa); g.setAttribute('aCol', this.ca); g.setAttribute('aSize', this.sa);
    this.mat = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, uniforms: { uScale: { value: 600 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = additive ? 5 : 4; scene.add(this.pts);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, drag, grav) {
    const i = this.next; this.next = (this.next + 1) % this.max; const k = i * 3;
    this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.c[k] = r; this.c[k + 1] = g; this.c[k + 2] = b; this.drag[i] = drag; this.grav[i] = grav;
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const l = this.life[i];
      if (l <= 0) { this.col[i * 4 + 3] = 0; continue; }
      const nl = l - dt; this.life[i] = nl; const k = i * 3;
      const dr = Math.exp(-this.drag[i] * dt);
      this.v[k] *= dr; this.v[k + 1] = this.v[k + 1] * dr - this.grav[i] * dt; this.v[k + 2] *= dr;
      this.p[k] += this.v[k] * dt; this.p[k + 1] += this.v[k + 1] * dt; this.p[k + 2] += this.v[k + 2] * dt;
      const t = 1 - nl / this.maxLife[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.col[i * 4] = this.c[k]; this.col[i * 4 + 1] = this.c[k + 1]; this.col[i * 4 + 2] = this.c[k + 2];
      this.col[i * 4 + 3] = Math.min(1, (1 - t) * 1.6) * Math.min(1, t * 12 + 0.2);
    }
    this.pa.needsUpdate = this.ca.needsUpdate = this.sa.needsUpdate = true;
  }
}

const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 0, 1);

export function createFx(scene) {
  const glowP = new ParticlePool(scene, 1400, true);
  const darkP = new ParticlePool(scene, 700, false);
  const R = Math.random;
  const fx = { glowP, darkP, density: 1 };

  // ---- beams (pooled additive cylinders along Z) ----
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true); beamGeo.rotateX(Math.PI / 2); beamGeo.translate(0, 0, 0.5);
  const beams = [];
  for (let i = 0; i < 56; i++) {
    const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.visible = false; m.frustumCulled = false; m.userData = { life: 0, max: 1, w: 1 }; scene.add(m); beams.push(m);
  }
  let bi = 0;
  fx.beam = (a, b, color, width = 0.5, life = 0.12, intensity = 2.4) => {
    const m = beams[bi]; bi = (bi + 1) % beams.length;
    m.position.copy(a); const d = tmpV.copy(b).sub(a); const len = d.length(); if (len < 0.01) return;
    m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / len)); m.scale.set(width, width, len);
    m.material.color.set(color).multiplyScalar(intensity); m.material.opacity = 1; m.visible = true; m.userData.life = life; m.userData.max = life; m.userData.w = width;
  };
  const tmpV = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
  fx.arc = (a, b, color, width = 0.22) => {
    const n = 5, d = tmpV.copy(b).sub(a); const len = d.length(); let prev = tmpA.copy(a);
    for (let i = 1; i <= n; i++) {
      const t = i / n; const p = tmpB.copy(a).addScaledVector(d, t); if (i < n) p.add({ x: (R() - 0.5) * len * 0.12, y: (R() - 0.5) * len * 0.12, z: (R() - 0.5) * len * 0.12 });
      fx.beam(prev.clone(), p.clone(), color, width, 0.14, 3); prev = p.clone();
    }
  };

  // ---- blasts (expanding additive spheres) ----
  const blastGeo = new THREE.IcosahedronGeometry(1, 1); const blasts = [];
  for (let i = 0; i < 12; i++) {
    const m = new THREE.Mesh(blastGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.visible = false; m.userData = { life: 0, max: 1, r: 1 }; scene.add(m); blasts.push(m);
  }
  let bli = 0;
  fx.blast = (pos, radius, color, life = 0.5, intensity = 1.6) => {
    const m = blasts[bli]; bli = (bli + 1) % blasts.length; m.position.copy(pos); m.visible = true;
    m.material.color.set(color).multiplyScalar(intensity); m.userData.life = life; m.userData.max = life; m.userData.r = radius; m.scale.setScalar(0.1); m.material.opacity = 0.7;
  };

  // ---- dynamic lights ----
  const lights = [];
  for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffffff, 0, 60, 1.8); scene.add(l); lights.push({ l, life: 0, max: 1, peak: 0 }); }
  let li = 0;
  fx.flash = (pos, color, peak = 30, life = 0.25) => {
    const o = lights[li]; li = (li + 1) % lights.length; o.l.position.copy(pos); o.l.color.set(color); o.peak = peak; o.life = o.max = life;
  };

  // ---- helpers ----
  fx.glow = (x, y, z, vx, vy, vz, life, s0, s1, color, drag = 1.5, grav = 0) => {
    tmpC.set(color); glowP.emit(x, y, z, vx, vy, vz, life, s0, s1, tmpC.r, tmpC.g, tmpC.b, drag, grav);
  };
  fx.dark = (x, y, z, vx, vy, vz, life, s0, s1, color, drag = 1.5, grav = 0) => {
    tmpC.set(color); darkP.emit(x, y, z, vx, vy, vz, life, s0, s1, tmpC.r, tmpC.g, tmpC.b, drag, grav);
  };
  fx.sparks = (p, n, color, speed = 14, life = 0.5, size = 1.4) => {
    n = Math.ceil(n * fx.density);
    for (let i = 0; i < n; i++) { const a = R() * 6.28, b = (R() - 0.5) * 3.1, s = speed * (0.3 + R()); fx.glow(p.x, p.y, p.z, Math.cos(a) * Math.cos(b) * s, Math.sin(b) * s, Math.sin(a) * Math.cos(b) * s, life * (0.5 + R() * 0.7), size, 0.1, color, 2, 6); }
  };
  fx.gore = (p, n, dir, scale = 1) => {
    n = Math.ceil(n * fx.density);
    for (let i = 0; i < n; i++) {
      const a = R() * 6.28, b = R() * 1.2, s = (4 + R() * 12) * scale;
      const vx = Math.cos(a) * Math.cos(b) * s + (dir ? dir.x * 6 : 0), vy = Math.sin(b) * s + 3, vz = Math.sin(a) * Math.cos(b) * s + (dir ? dir.z * 6 : 0);
      fx.dark(p.x, p.y, p.z, vx, vy, vz, 0.8 + R() * 0.9, 0.9 * scale, 0.3, R() < 0.7 ? 0x5a0610 : 0x2a0308, 0.8, 22);
    }
    fx.glow(p.x, p.y, p.z, 0, 0, 0, 0.18, 5 * scale, 9 * scale, 0xff2a2a, 3, 0);
  };
  fx.explosion = (p, radius, color = 0xff8a3a) => {
    fx.blast(p, radius, color, 0.45); fx.flash(p, color, 40, 0.3); fx.sparks(p, 28, color, radius * 1.6, 0.8, 2.2);
    for (let i = 0; i < 10 * fx.density; i++) fx.dark(p.x, p.y, p.z, (R() - 0.5) * radius, R() * radius * 0.6, (R() - 0.5) * radius, 1.4, 3, 8, 0x1a1214, 1.2, -1);
  };

  // ---- ambient ash and embers around the camera ----
  const NA = 420, ap = new Float32Array(NA * 3), ac = new Float32Array(NA * 4), as = new Float32Array(NA), av = new Float32Array(NA * 3);
  const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(ap, 3)); ag.setAttribute('aCol', new THREE.BufferAttribute(ac, 4)); ag.setAttribute('aSize', new THREE.BufferAttribute(as, 1));
  const ash = new THREE.Points(ag, new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, uniforms: glowP.mat.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  ash.frustumCulled = false; scene.add(ash);
  for (let i = 0; i < NA; i++) {
    const ember = R() < 0.25; as[i] = ember ? 0.5 : 0.28 + R() * 0.2;
    ac[i * 4] = ember ? 1 : 0.55; ac[i * 4 + 1] = ember ? 0.35 : 0.5; ac[i * 4 + 2] = ember ? 0.12 : 0.55; ac[i * 4 + 3] = ember ? 0.9 : 0.35;
    av[i * 3] = (R() - 0.5) * 1.5; av[i * 3 + 1] = -0.3 - R() * 0.8; av[i * 3 + 2] = (R() - 0.5) * 1.5;
    ap[i * 3] = (R() - 0.5) * 140; ap[i * 3 + 1] = R() * 60; ap[i * 3 + 2] = (R() - 0.5) * 140;
  }
  let ashInit = false; const off = new Float32Array(NA * 3);
  fx.ambient = (cam, t, dt) => {
    for (let i = 0; i < NA; i++) {
      const k = i * 3;
      off[k] += av[k] * dt + Math.sin(t * 0.7 + i) * 0.4 * dt; off[k + 1] += av[k + 1] * dt; off[k + 2] += av[k + 2] * dt;
      // wrap into a box centred on the camera
      const w = 140, h = 60;
      let x = ((ap[k] + off[k] - cam.x) % w + w * 1.5) % w - w / 2, y = ((ap[k + 1] + off[k + 1] - cam.y) % h + h * 1.5) % h - h / 2, z = ((ap[k + 2] + off[k + 2] - cam.z) % w + w * 1.5) % w - w / 2;
      ash.geometry.attributes.position.array[k] = cam.x + x; ash.geometry.attributes.position.array[k + 1] = cam.y + y; ash.geometry.attributes.position.array[k + 2] = cam.z + z;
    }
    ash.geometry.attributes.position.needsUpdate = true;
  };
  fx.ash = ash;

  fx.update = (dt, scale) => {
    glowP.mat.uniforms.uScale.value = scale; darkP.mat.uniforms.uScale.value = scale;
    glowP.update(dt); darkP.update(dt);
    for (const m of beams) if (m.visible) {
      m.userData.life -= dt; if (m.userData.life <= 0) { m.visible = false; continue; }
      const k = m.userData.life / m.userData.max; m.material.opacity = k; const w = m.userData.w * (0.4 + k * 0.6); m.scale.x = w; m.scale.y = w;
    }
    for (const m of blasts) if (m.visible) {
      m.userData.life -= dt; if (m.userData.life <= 0) { m.visible = false; continue; }
      const t = 1 - m.userData.life / m.userData.max; m.scale.setScalar(Math.max(0.1, m.userData.r * (1 - (1 - t) * (1 - t)))); m.material.opacity = 0.7 * (1 - t);
    }
    for (const o of lights) { if (o.life > 0) { o.life -= dt; o.l.intensity = Math.max(0, o.peak * (o.life / o.max)); } else o.l.intensity = 0; }
  };
  fx.reset = () => {
    glowP.life.fill(0); darkP.life.fill(0); beams.forEach((m) => (m.visible = false)); blasts.forEach((m) => (m.visible = false)); lights.forEach((o) => { o.life = 0; o.l.intensity = 0; });
  };
  return fx;
}
