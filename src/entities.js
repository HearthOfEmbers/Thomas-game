// Enemy definitions and their procedural meshes (shared geometry/materials for cheap spawning).
import * as THREE from 'three';
import { glowTexture } from './gfx.js';
import { mulberry32 } from './util.js';

export const ENEMY = {
  villager: { name: 'Lanternfolk', hp: 12, r: 1.0, h: 1.1, xp: 4, ess: 1, drop: 1 },
  militia:  { name: 'Watchman', hp: 34, r: 1.2, h: 1.3, xp: 12, ess: 2, drop: 2, dmg: 6 },
  zealot:   { name: 'Sunbound Zealot', hp: 100, r: 2.0, h: 2.2, xp: 34, ess: 5, drop: 4, dmg: 8 },
  tower:    { name: 'Sunlance Tower', hp: 160, r: 3.6, h: 15, xp: 45, ess: 6, drop: 5, dmg: 20 },
  wisp:     { name: 'Lightwisp', hp: 22, r: 1.5, h: 0, xp: 9, ess: 2, drop: 1, dmg: 7 },
  heart:    { name: 'Heartlantern', hp: 210, r: 3.4, h: 0, xp: 80, ess: 25, drop: 10 },
  boss:     { name: 'The Radiant Warden', hp: 2000, r: 9, h: 0, xp: 600, ess: 150, drop: 40, dmg: 10 },
  minion:   { name: 'Brood', hp: 10, r: 1.1, h: 0, xp: 0, ess: 0, drop: 0 },
};

const G = {}, M = {};
const geo = (k, f) => (G[k] ||= f());
const mat = (k, f) => (M[k] ||= f());
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
const bas = (c, k = 2.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
const rng = mulberry32(99);

function glowSprite(color, size, opacity = 0.7) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); return s;
}

export function buildEnemyMesh(type) {
  const g = new THREE.Group();
  const add = (geom, m, x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(geom, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; g.add(o); return o; };
  switch (type) {
    case 'villager': {
      const cloth = [0x3a2e28, 0x2a3038, 0x40302a, 0x30283a][(rng() * 4) | 0];
      add(geo('cap', () => new THREE.CapsuleGeometry(0.4, 0.9, 3, 6)), new THREE.MeshStandardMaterial({ color: cloth, roughness: 1 }), 0, 0.95, 0);
      add(geo('sph', () => new THREE.SphereGeometry(0.3, 6, 5)), mat('skinp', () => std(0x8a7060)), 0, 1.85, 0);
      add(geo('sph2', () => new THREE.SphereGeometry(0.12, 6, 5)), mat('lamp', () => bas(0xffa040, 2.6)), 0.5, 0.9, 0.2);
      break;
    }
    case 'militia': {
      add(geo('cap2', () => new THREE.CapsuleGeometry(0.5, 1.0, 3, 6)), mat('armor', () => std(0x4a4a52, { metalness: 0.5, roughness: 0.5 })), 0, 1.1, 0);
      add(geo('sph', () => new THREE.SphereGeometry(0.3, 6, 5)), mat('skinp', () => std(0x8a7060)), 0, 2.1, 0);
      add(geo('helm', () => new THREE.ConeGeometry(0.38, 0.55, 6)), mat('armor', () => std(0x4a4a52)), 0, 2.45, 0);
      add(geo('box', () => new THREE.BoxGeometry(1, 1, 1)), mat('wood', () => std(0x2a1c14)), 0.55, 1.3, 0.5, 0.15, 0.2, 1.1);
      add(geo('sph3', () => new THREE.SphereGeometry(0.2, 6, 5)), mat('torch', () => bas(0xffcc66, 3)), -0.6, 2.2, 0.1);
      break;
    }
    case 'zealot': {
      const gold = mat('gold', () => std(0xc9a85a, { metalness: 0.7, roughness: 0.35 }));
      add(geo('zb', () => new THREE.CylinderGeometry(0.8, 1.1, 2.6, 7)), mat('zarm', () => std(0xd8d3c4, { metalness: 0.5, roughness: 0.4, flatShading: true })), 0, 1.7, 0);
      add(geo('sph', () => new THREE.SphereGeometry(0.3, 6, 5)), gold, 0, 3.3, 0, 1.4);
      add(geo('visor', () => new THREE.BoxGeometry(0.7, 0.12, 0.2)), mat('vis', () => bas(0xffe9a0, 3)), 0, 3.35, 0.4);
      [-1, 1].forEach((s) => add(geo('sph', () => new THREE.SphereGeometry(0.3, 6, 5)), gold, 1.0 * s, 2.7, 0, 1.6, 1, 1.6));
      add(geo('tor', () => new THREE.TorusGeometry(0.7, 0.06, 5, 20)), mat('halo', () => bas(0xffe9a0, 2.8)), 0, 4.1, 0, 1).rotation.x = Math.PI / 2;
      add(geo('shield', () => new THREE.BoxGeometry(1.6, 2.6, 0.15)), mat('shld', () => std(0x6a6458, { metalness: 0.6 })), -1.5, 1.9, 0.6);
      break;
    }
    case 'tower': {
      add(geo('tw', () => new THREE.CylinderGeometry(2.3, 3.4, 14, 8)), mat('stone', () => std(0x4a4750, { flatShading: true })), 0, 7, 0);
      add(geo('tw2', () => new THREE.CylinderGeometry(3.4, 2.4, 2, 8)), mat('stone', () => std(0x4a4750, { flatShading: true })), 0, 15, 0);
      add(geo('lens', () => new THREE.SphereGeometry(1.5, 10, 8)), mat('lens', () => bas(0xffe7a0, 3)), 0, 16.8, 0);
      const gs = glowSprite(0xffd890, 9, 0.6); gs.position.y = 16.8; g.add(gs); g.userData.lens = gs;
      for (let i = 0; i < 4; i++) { const a = i * 1.57; add(geo('spk', () => new THREE.ConeGeometry(0.3, 2.2, 4)), mat('stone', () => std(0x4a4750)), Math.cos(a) * 3.2, 16.4, Math.sin(a) * 3.2); }
      break;
    }
    case 'wisp': {
      add(geo('wi', () => new THREE.IcosahedronGeometry(1.0, 1)), mat('wisp', () => bas(0xd6f0ff, 2.6)), 0, 0, 0);
      const gs = glowSprite(0x9ad0ff, 5, 0.5); g.add(gs);
      for (let i = 0; i < 4; i++) { const a = i * 1.57; const c = add(geo('wc', () => new THREE.ConeGeometry(0.22, 2.2, 4)), mat('wispc', () => bas(0x7ab8ff, 1.6)), Math.cos(a) * 0.4, -1.5, Math.sin(a) * 0.4); c.rotation.x = Math.PI; }
      g.userData.bob = true;
      break;
    }
    case 'heart': {
      add(geo('oct', () => new THREE.OctahedronGeometry(2.4, 0)), mat('heart', () => bas(0xffe6a0, 2.4)), 0, 0, 0, 0.8, 1.3, 0.8);
      const gs = glowSprite(0xffcf70, 30, 0.9); g.add(gs);
      for (let i = 0; i < 3; i++) { const o = add(geo('oct2', () => new THREE.OctahedronGeometry(0.6, 0)), mat('heart', () => bas(0xffe6a0, 2.4)), 4, 0, 0); o.userData.orbit = i; }
      g.userData.spin = true;
      break;
    }
    case 'minion': {
      add(geo('mi', () => new THREE.OctahedronGeometry(0.9, 0)), mat('minion', () => std(0x140e18, { emissive: 0xaa44ff, emissiveIntensity: 0.9 })), 0, 0, 0, 0.7, 0.7, 1.5);
      [-1, 1].forEach((s) => { const w = add(geo('mw', () => new THREE.BoxGeometry(1.6, 0.06, 0.8)), mat('minionw', () => std(0x1a1020, { emissive: 0x7a2fff, emissiveIntensity: 0.5 })), 0.9 * s, 0.1, 0); w.userData.wing = s; });
      g.add(glowSprite(0xaa55ff, 4, 0.6));
      break;
    }
    case 'boss': {
      const goldM = mat('bgold', () => std(0xd9be78, { metalness: 0.8, roughness: 0.3, emissive: 0x6a4a10, emissiveIntensity: 0.3 }));
      add(geo('bcore', () => new THREE.IcosahedronGeometry(3.6, 1)), mat('bcm', () => bas(0xfff0c0, 2.6)), 0, 0, 0);
      g.add(glowSprite(0xffd890, 60, 0.9));
      [0, 1, 2].forEach((i) => { const t = add(geo('btor' + i, () => new THREE.TorusGeometry(7 + i * 1.8, 0.35, 6, 40)), goldM, 0, 0, 0); t.rotation.set(i * 1.0, i * 0.6, 0); t.userData.ring = i; });
      for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; const p = add(geo('bpet', () => new THREE.ConeGeometry(1.1, 8, 4)), goldM, Math.cos(a) * 6, Math.sin(a * 2) * 2, Math.sin(a) * 6); p.userData.petal = a; p.lookAt(new THREE.Vector3(Math.cos(a) * 20, 0, Math.sin(a) * 20)); p.rotateX(Math.PI / 2); }
      add(geo('beye', () => new THREE.SphereGeometry(1.4, 12, 10)), mat('beye', () => std(0x050205)), 0, 0, 3.2, 1, 1, 0.6);
      break;
    }
  }
  return g;
}

export function animateEnemyMesh(e, t, dt) {
  const g = e.mesh, u = g.userData;
  if (e.type === 'wisp') g.position.y = e.pos.y + Math.sin(t * 3 + e.seed) * 0.6;
  if (u.spin) g.children.forEach((c) => { if (c.userData.orbit !== undefined) { const a = t * 1.6 + c.userData.orbit * 2.09; c.position.set(Math.cos(a) * 4.5, Math.sin(t * 2 + c.userData.orbit) * 1.2, Math.sin(a) * 4.5); } });
  if (e.type === 'heart') { g.rotation.y += dt * 0.6; const k = 1 + Math.sin(t * 3) * 0.06; g.scale.setScalar(k * (e.pop || 1)); }
  if (e.type === 'minion') g.children.forEach((c) => { if (c.userData.wing) c.rotation.z = Math.sin(t * 22 + e.seed) * 0.7 * c.userData.wing; });
  if (e.type === 'boss') g.children.forEach((c) => { if (c.userData.ring !== undefined) { c.rotation.x += dt * (0.4 + c.userData.ring * 0.3); c.rotation.y += dt * (0.5 - c.userData.ring * 0.2); } });
}
