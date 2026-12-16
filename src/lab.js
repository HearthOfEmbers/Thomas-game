// The Womb-Throne: 3D creature editor stage.
import * as THREE from 'three';
import { buildCreature } from './creature.js';
import { createFx } from './fx.js';
import { glowTexture } from './gfx.js';
import { clamp, damp } from './util.js';

export class Lab {
  constructor(gfx) {
    this.gfx = gfx; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 400);
    const s = this.scene; s.fog = new THREE.FogExp2(0x0c050c, 0.018);
    const bg = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec3 p; void main(){ float y=normalize(p).y; vec3 c=mix(vec3(0.09,0.02,0.045),vec3(0.012,0.008,0.025),smoothstep(-0.1,0.7,y)); c+=vec3(0.08,0.015,0.03)*smoothstep(0.25,0.0,abs(y+0.02)); gl_FragColor=vec4(c,1.0); }',
    }));
    s.add(bg);
    s.add(new THREE.HemisphereLight(0x5a4a90, 0x200810, 0.9));
    const key = new THREE.DirectionalLight(0xb8c4ff, 1.7); key.position.set(8, 12, 10); s.add(key);
    const rim = new THREE.DirectionalLight(0xff4a6a, 3.2); rim.position.set(-10, 4, -8); s.add(rim);
    this.under = new THREE.PointLight(0xff2040, 60, 40, 1.6); this.under.position.set(0, -1.5, 0); s.add(this.under);
    // pedestal
    const stone = new THREE.MeshStandardMaterial({ color: 0x1a1418, roughness: 0.85, metalness: 0.2, flatShading: true });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(9, 10.5, 1.2, 10), stone); disc.position.y = -3.2; s.add(disc);
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2040).multiplyScalar(2.2) });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.07, 6, 64), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = -2.55; s.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.05, 6, 6), ringMat); ring2.rotation.x = Math.PI / 2; ring2.position.y = -2.55; s.add(ring2); this.sigil = ring2;
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; const sp = new THREE.Mesh(new THREE.ConeGeometry(0.4, 4 + (i % 2) * 2, 5), stone); sp.position.set(Math.cos(a) * 10.5, -2 + (i % 2), Math.sin(a) * 10.5); sp.rotation.z = Math.cos(a) * 0.2; sp.rotation.x = -Math.sin(a) * 0.2; s.add(sp); }
    this.fx = createFx(s); this.fx.density = 0.6;
    this.yaw = 0.7; this.pitch = 0.12; this.vyaw = 0; this.drag = false; this.t = 0; this.creature = null; this.span = 1; this.layout = 'landscape';
  }
  rebuild(save) {
    if (this.creature) { this.scene.remove(this.creature.root); this.creature.dispose(); }
    this.creature = buildCreature(save.loadout, save.form, true); this.span = save.form.span; this.creature.root.scale.setScalar(1.0);
    this.group = this.group || new THREE.Group(); this.scene.add(this.group); this.group.add(this.creature.root);
    this.under.color.copy(this.creature.glowColor); this.under.color.multiplyScalar(1);
    this.pulse = 1;
    this.fx.sparks(new THREE.Vector3(0, 0, 0), 30, this.creature.pal.glow, 20, 1.2, 2.2);
    this.fx.blast(new THREE.Vector3(0, -2.4, 0), 9, this.creature.pal.glow, 0.7, 1.0);
    this.resize();
  }
  resize() {
    const w = this.gfx.w, h = this.gfx.h, portrait = h > w; this.layout = portrait ? 'portrait' : 'landscape';
    this.camera.aspect = w / h;
    const half = 6.4 * (this.span || 1) + 0.6; const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const frac = portrait ? 1 : 0.54; const need = half / (tan * this.camera.aspect * frac);
    const vneed = (portrait ? 5.5 : 5.2) / (tan * (portrait ? 0.36 : 0.85)); this.dist = Math.max(16, need, Math.min(vneed, need * 2.5));
    if (portrait) this.camera.setViewOffset(w, h, 0, h * 0.27, w, h); else this.camera.setViewOffset(w, h, w * 0.23, h * 0.02, w, h);
    this.camera.updateProjectionMatrix();
  }
  update(dt) {
    this.t += dt;
    if (!this.drag) { this.vyaw = damp(this.vyaw, 0.28, 1.2, dt); } 
    this.yaw += this.vyaw * dt;
    this.pitch = clamp(this.pitch, -0.2, 0.7);
    const c = this.creature; if (!c) return;
    this.pulse = damp(this.pulse || 0, 0, 2.5, dt);
    c.root.position.y = Math.sin(this.t * 1.3) * 0.4 + 0.2;
    this.group.rotation.y = this.yaw; this.group.rotation.x = 0; c.root.rotation.x = 0.1;
    c.update(this.t, dt, { flap: 0.85, boost: 0.0, bank: 0.1 });
    this.sigil.rotation.z += dt * 0.15;
    this.under.intensity = 50 + Math.sin(this.t * 2.2) * 12 + this.pulse * 120;
    const d = this.dist; this.camera.position.set(0, Math.sin(this.pitch) * d + 1, Math.cos(this.pitch) * d); this.camera.lookAt(0, 0, 0);
    this.fx.update(dt, this.gfx.h * this.gfx.renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
    this.fx.ambient(this.camera.position, this.t, dt);
    if (Math.random() < dt * 14) this.fx.glow((Math.random() - 0.5) * 14, -2.4, (Math.random() - 0.5) * 14, 0, 2 + Math.random() * 3, 0, 2.2, 1.4, 0.1, this.creature.pal.glow, 0.5);
    const u = this.gfx.u; u.uHurt.value = 0; u.uChroma.value = 0; u.uLow.value = 0; u.uDread.value = 0.15; u.uFlash.value = Math.max(0, u.uFlash.value - dt);
  }
}
