// Procedural night world: terrain with roads and fields, blood-moon sky, forests, ancestor dragon bones,
// and lantern villages whose houses burn, explode and collapse.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeNoise, mulberry32, clamp, lerp, rand, TAU } from './util.js';
import { glowTex, wallTex, roofTex, stoneTex, woodTex, groundTex } from './tex.js';
import { VILLAGE_NAMES } from './data.js';
import { COL } from './fx.js';

export const WORLD = { size: 1400, half: 700, bound: 640 };
const _up = new THREE.Vector3(0, 1, 0);
const SEG = 200;

const SKY_FRAG = `
varying vec3 vDir; uniform vec3 uMoon, uTint; uniform float uTime, uDread, uTintK;
float h(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
  vec3 d=normalize(vDir); float y=clamp(d.y,-0.2,1.0);
  vec3 hor=mix(vec3(0.11,0.05,0.09),vec3(0.30,0.05,0.07),uDread);
  vec3 zen=mix(vec3(0.012,0.01,0.03),vec3(0.05,0.006,0.015),uDread);
  hor=mix(hor,uTint*0.45,uTintK); zen=mix(zen,uTint*0.08,uTintK);
  vec3 col=mix(hor,zen,pow(clamp(y,0.0,1.0),0.45));
  vec3 sp=d*230.0; float st=h(floor(sp)); float tw=0.7+0.3*sin(uTime*2.0+st*40.0);
  col+=vec3(0.8,0.85,1.0)*step(0.9965,st)*smoothstep(0.0,0.3,y)*tw*(1.0-uDread*0.7)*(1.0-uTintK*0.7);
  float md=dot(d,normalize(uMoon));
  float disc=smoothstep(0.9988,0.9993,md); float halo=pow(max(md,0.0),50.0)*0.6+pow(max(md,0.0),500.0)*1.3;
  vec3 mc=mix(vec3(0.85,0.12,0.10),vec3(1.0,0.28,0.12),uDread); mc=mix(mc,uTint,uTintK*0.8);
  vec3 moon=mc*(disc*3.4+halo)*(0.8+0.4*n3(d*90.0));
  vec2 cp=d.xz/(d.y+0.35)*1.3+vec2(uTime*0.005,uTime*0.002);
  float c=n3(vec3(cp*2.0,uTime*0.01))*0.55+n3(vec3(cp*4.5,3.0))*0.3+n3(vec3(cp*9.0,7.0))*0.15;
  float cl=smoothstep(0.5,0.86,c)*smoothstep(-0.05,0.25,y);
  col=mix(col+moon,hor*0.55+vec3(0.01),cl*0.85); col+=mc*halo*0.3*cl;
  gl_FragColor=vec4(col,1.0);
}`;

function gableRoof(w, d, h, o = 0.5) {
  const W = w / 2 + o, D = d / 2 + o;
  const P = [-W, 0, -D, W, 0, -D, 0, h, -D, -W, 0, D, W, 0, D, 0, h, D];
  const g = new THREE.BufferGeometry();
  const pos = [], uv = [];
  const quad = (a, b, c, e, u0, u1) => { for (const [i, uu, vv] of [[a, 0, 0], [b, 1, 0], [c, 1, 1], [a, 0, 0], [c, 1, 1], [e, 0, 1]]) { pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); uv.push(uu * u0, vv * u1); } };
  quad(0, 3, 5, 2, d / 3, 1.4); quad(4, 1, 2, 5, d / 3, 1.4);
  for (const [a, b, c] of [[0, 2, 1], [3, 4, 5]]) for (const i of [a, b, c]) { pos.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); uv.push(P[i * 3] / w + 0.5, P[i * 3 + 1] / h); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  return g;
}

export function createWorld(scene, fx, opts = {}) {
  const seed = opts.seed ?? ((Math.random() * 1e9) | 0);
  const rnd = mulberry32(seed), noise = makeNoise(seed);
  const Q = opts.quality || { trees: 1, grass: 1 };
  const group = new THREE.Group(); scene.add(group);
  const disp = []; const keep = (x) => { disp.push(x); return x; };

  // ---------- layout ----------
  const nSet = 3, settlements = [];
  const a0 = rnd() * TAU, names = [...VILLAGE_NAMES].sort(() => rnd() - 0.5);
  for (let i = 0; i < nSet; i++) {
    const a = a0 + (i / nSet) * TAU + (rnd() - 0.5) * 0.4, d = 300 + rnd() * 140;
    settlements.push({ id: i, x: Math.cos(a) * d, z: Math.sin(a) * d, r: 58, name: names[i], conquered: false, burning: false, houses: [], awake: false });
  }
  const outposts = [];
  for (let i = 0; i < 7; i++) {
    const a = rnd() * TAU, d = 160 + rnd() * 420; const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (settlements.some((s) => Math.hypot(x - s.x, z - s.z) < 130) || outposts.some((o) => Math.hypot(x - o.x, z - o.z) < 120)) continue;
    outposts.push({ x, z, taken: false });
  }
  // roads: village -> centre and around
  const roads = settlements.map((s) => [0, 0, s.x, s.z]);
  for (let i = 0; i < nSet; i++) { const a = settlements[i], b = settlements[(i + 1) % nSet]; roads.push([a.x, a.z, b.x, b.z]); }
  const roadDist = (x, z) => {
    let best = 1e9;
    for (const [ax, az, bx, bz] of roads) { const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz; let t = ((x - ax) * dx + (z - az) * dz) / L; t = clamp(t, 0, 1); const px = ax + dx * t + Math.sin(t * 9 + ax) * 14, pz = az + dz * t + Math.cos(t * 7 + az) * 14; best = Math.min(best, Math.hypot(x - px, z - pz)); }
    return best;
  };

  // ---------- heightmap ----------
  const N = SEG + 1, cell = WORLD.size / SEG, hmap = new Float32Array(N * N);
  const baseH = (x, z) => {
    const n = noise.fbm(x * 0.0035 + 10, z * 0.0035 + 10, 5);
    const ridge = 1 - Math.abs(noise.fbm(x * 0.0075 + 50, z * 0.0075 + 50, 3) * 2 - 1);
    const edge = clamp((Math.hypot(x, z) - 520) / 160, 0, 1);
    return (n - 0.45) * 90 + ridge * ridge * 24 - 6 + edge * edge * 70;
  };
  const flatH = settlements.map((s) => baseH(s.x, s.z)), centerFlat = baseH(0, 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -WORLD.half + i * cell, z = -WORLD.half + j * cell; let h = baseH(x, z);
    settlements.forEach((s, k) => { const d = Math.hypot(x - s.x, z - s.z), t = clamp(1 - (d - s.r * 0.95) / 60, 0, 1); if (t > 0) h = lerp(h, flatH[k], t * t * (3 - 2 * t)); });
    const dc = Math.hypot(x, z), tc = clamp(1 - (dc - 40) / 80, 0, 1); h = lerp(h, centerFlat, tc * tc * (3 - 2 * tc));
    const rd = roadDist(x, z); if (rd < 16) h -= (1 - rd / 16) * 1.2;
    hmap[j * N + i] = h;
  }
  const heightAt = (x, z) => {
    const fx2 = (x + WORLD.half) / cell, fz = (z + WORLD.half) / cell;
    const i = clamp(Math.floor(fx2), 0, SEG - 1), j = clamp(Math.floor(fz), 0, SEG - 1);
    const tx = clamp(fx2 - i, 0, 1), tz = clamp(fz - j, 0, 1);
    const a = hmap[j * N + i], b = hmap[j * N + i + 1], c = hmap[(j + 1) * N + i], d = hmap[(j + 1) * N + i + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  };
  settlements.forEach((s, k) => { s.y = flatH[k]; s.heartPos = new THREE.Vector3(s.x, s.y + 8, s.z); });
  outposts.forEach((o) => { o.y = heightAt(o.x, o.z); });

  // ---------- terrain ----------
  const tg = keep(new THREE.PlaneGeometry(WORLD.size, WORLD.size, SEG, SEG)); tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position, col = new Float32Array(pos.count * 3), cc = new THREE.Color();
  const cGrass = new THREE.Color(0x1d2416), cDirt = new THREE.Color(0x2e261f), cBlight = new THREE.Color(0x4a1218), cRock = new THREE.Color(0x3c3a44), cRoad = new THREE.Color(0x3a3024), cField = new THREE.Color(0x3a3418), cField2 = new THREE.Color(0x24200e);
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v), y = hmap[v]; pos.setY(v, y);
    const n = noise.fbm(x * 0.03, z * 0.03, 3), blight = noise.fbm(x * 0.006 + 100, z * 0.006, 3);
    cc.copy(cGrass).lerp(cDirt, clamp((y + 5) / 40, 0, 1)).lerp(cBlight, clamp((blight - 0.52) * 4, 0, 0.7)).lerp(cRock, clamp((y - 36) / 25, 0, 1));
    cc.multiplyScalar(0.85 + n * 0.9);
    const rd = roadDist(x, z); if (rd < 7) cc.lerp(cRoad, (1 - rd / 7) * 0.85);
    for (const s of settlements) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d > s.r * 0.95 && d < s.r * 1.9) { const stripe = Math.sin((x * 0.7 + z * 0.3) * 0.6) > 0 ? cField : cField2; cc.lerp(stripe, clamp(1 - Math.abs(d - s.r * 1.4) / (s.r * 0.5), 0, 0.75) * (noise.fbm(x * 0.02, z * 0.02, 2) > 0.45 ? 1 : 0)); }
      if (d < s.r * 1.05) cc.lerp(cDirt, clamp(1 - d / (s.r * 1.05), 0, 0.8));
    }
    col[v * 3] = cc.r; col[v * 3 + 1] = cc.g; col[v * 3 + 2] = cc.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3)); tg.computeVertexNormals();
  const gtex = groundTex(); gtex.repeat.set(90, 90);
  const terrainMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: gtex }));
  const terrain = new THREE.Mesh(tg, terrainMat); terrain.receiveShadow = true; group.add(terrain);

  // ---------- sky / fog / lights ----------
  const skyMat = keep(new THREE.ShaderMaterial({
    uniforms: { uMoon: { value: new THREE.Vector3(-0.5, 0.36, -0.7) }, uTime: { value: 0 }, uDread: { value: 0 }, uTint: { value: new THREE.Color(1, 0.8, 0.4) }, uTintK: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_Position.z=gl_Position.w*0.9999; }',
    fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(500, 24, 16)), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  const hemi = new THREE.HemisphereLight(0x6058a0, 0x2a1018, 2.4); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0x95a4f0, 3.4); moon.position.set(-60, 90, -80); scene.add(moon, moon.target);
  moon.shadow.mapSize.set(1024, 1024); const sc = moon.shadow.camera; sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 10; sc.far = 320; moon.shadow.bias = -0.0008; moon.shadow.normalBias = 0.6;
  const rim = new THREE.DirectionalLight(0xa01828, 1.7); rim.position.set(80, 30, 90); scene.add(rim);
  scene.fog = new THREE.FogExp2(0x000000, opts.fog || 0.004);
  const fogBase = new THREE.Color().setRGB(0.09, 0.044, 0.078, THREE.LinearSRGBColorSpace);
  scene.fog.color.copy(fogBase);

  // ---------- forests ----------
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  const nearSettle = (x, z, pad) => settlements.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad);
  const blocked = (x, z, pad) => nearSettle(x, z, pad) || Math.hypot(x, z) < 35 || roadDist(x, z) < 9 || outposts.some((o) => Math.hypot(x - o.x, z - o.z) < 22);
  const dead = []; const trunk = new THREE.CylinderGeometry(0.15, 0.6, 9, 6); trunk.translate(0, 4.5, 0); dead.push(trunk);
  for (let i = 0; i < 6; i++) { const L = 3 + rnd() * 3, b = new THREE.CylinderGeometry(0.03, 0.17, L, 4); b.translate(0, L / 2, 0); b.rotateZ(0.7 + rnd() * 0.6); b.rotateY(i * 1.05 + rnd()); b.translate(0, 3.5 + i * 0.9, 0); dead.push(b); }
  const deadGeo = keep(mergeGeometries(dead));
  const pineParts = []; const pt = new THREE.CylinderGeometry(0.2, 0.4, 3, 5); pt.translate(0, 1.5, 0); pineParts.push(pt);
  for (let i = 0; i < 4; i++) { const c = new THREE.ConeGeometry(3.4 - i * 0.7, 4 - i * 0.4, 7); c.translate(0, 3 + i * 2.6, 0); pineParts.push(c); }
  const pineGeo = keep(mergeGeometries(pineParts));
  const treeMat = keep(new THREE.MeshStandardMaterial({ color: 0x0d0a0c, roughness: 1, flatShading: true }));
  const pineMat = keep(new THREE.MeshStandardMaterial({ color: 0x0f1612, roughness: 1, flatShading: true }));
  const nDead = Math.round(380 * Q.trees), nPine = Math.round(520 * Q.trees);
  const deads = new THREE.InstancedMesh(deadGeo, treeMat, nDead), pines = new THREE.InstancedMesh(pineGeo, pineMat, nPine);
  deads.castShadow = pines.castShadow = true;
  const place = (im, n, dens0, sMin, sMax, f) => {
    let k = 0, tries = 0;
    while (k < n && tries < n * 30) {
      tries++; const x = (rnd() - 0.5) * WORLD.size * 0.97, z = (rnd() - 0.5) * WORLD.size * 0.97;
      if (blocked(x, z, 8)) continue; const d = noise.fbm(x * 0.01 + f, z * 0.01, 3); if (d < dens0 + rnd() * 0.15) continue;
      const s = sMin + rnd() * (sMax - sMin); e.set((rnd() - 0.5) * 0.2, rnd() * TAU, (rnd() - 0.5) * 0.2); q.setFromEuler(e); sv.set(s, s * (0.8 + rnd() * 0.5), s); pv.set(x, heightAt(x, z) - 0.5, z);
      m4.compose(pv, q, sv); im.setMatrixAt(k++, m4);
    }
    im.count = k;
  };
  place(deads, nDead, 0.42, 0.7, 2.0, 5); place(pines, nPine, 0.48, 0.8, 1.9, 33);
  group.add(deads, pines);
  const rocks = new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(1, 0)), keep(new THREE.MeshStandardMaterial({ color: 0x2a2830, roughness: 0.95, flatShading: true, map: stoneTex() })), 180);
  for (let i = 0; i < 180; i++) { const x = (rnd() - 0.5) * WORLD.size * 0.95, z = (rnd() - 0.5) * WORLD.size * 0.95, s = 1.5 + rnd() * 6; e.set(rnd() * 3, rnd() * 3, rnd() * 3); q.setFromEuler(e); sv.set(s * (1 + rnd() * 0.6), s * 0.7, s); pv.set(x, heightAt(x, z) + s * 0.1, z); m4.compose(pv, q, sv); rocks.setMatrixAt(i, m4); }
  group.add(rocks);
  // glowing violet fungus (kept off the azure used by enemy attacks)
  const shGeo = keep(new THREE.ConeGeometry(0.5, 0.7, 6)); shGeo.translate(0, 0.9, 0);
  const shrooms = new THREE.InstancedMesh(shGeo, keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc050ff).multiplyScalar(2) })), 260);
  for (let i = 0, k = 0; k < 260 && i < 3000; i++) {
    const cx = (rnd() - 0.5) * WORLD.size * 0.9, cz = (rnd() - 0.5) * WORLD.size * 0.9;
    if (blocked(cx, cz, 10) || noise.fbm(cx * 0.012 + 80, cz * 0.012, 2) < 0.52) continue;
    for (let n = 0; n < 5 && k < 260; n++, k++) { const x = cx + (rnd() - 0.5) * 14, z = cz + (rnd() - 0.5) * 14, s = 0.5 + rnd() * 1.2; e.set(0, rnd() * 6, 0); q.setFromEuler(e); sv.set(s, s, s); pv.set(x, heightAt(x, z), z); m4.compose(pv, q, sv); shrooms.setMatrixAt(k, m4); }
  }
  group.add(shrooms);
  // grass tufts
  if (Q.grass > 0) {
    // tapered blades fanned out from a root, dark at the base and pale at the tip
    const blades = []; for (let i = 0; i < 5; i++) {
      const h = 0.9 + rnd() * 0.9, lean = 0.25 + rnd() * 0.35, w = 0.09 + rnd() * 0.05; const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, lean * 0.4, h * 0.55, 0.02, lean, h, 0], 3)); bg.setIndex([0, 1, 2, 1, 3, 2, 0, 2, 3]);
      bg.setAttribute('color', new THREE.Float32BufferAttribute([0.25, 0.25, 0.25, 0.25, 0.25, 0.25, 0.7, 0.7, 0.7, 1.1, 1.05, 0.9], 3)); bg.computeVertexNormals();
      bg.rotateY((i / 5) * TAU + rnd() * 0.6); blades.push(bg);
    }
    const gg = keep(mergeGeometries(blades)); const nG = Math.round(5000 * Q.grass);
    const grass = new THREE.InstancedMesh(gg, keep(new THREE.MeshStandardMaterial({ color: 0x46503a, vertexColors: true, roughness: 1, side: THREE.DoubleSide })), nG);
    let k = 0; for (let i = 0; i < nG * 4 && k < nG; i++) {
      const x = (rnd() - 0.5) * WORLD.size * 0.9, z = (rnd() - 0.5) * WORLD.size * 0.9; if (nearSettle(x, z, 2) || noise.fbm(x * 0.02, z * 0.02 + 9, 2) < 0.5) continue;
      const s = 0.8 + rnd() * 1.4; e.set(0, rnd() * TAU, 0); q.setFromEuler(e); sv.set(s, s, s); pv.set(x, heightAt(x, z) - 0.1, z); m4.compose(pv, q, sv); grass.setMatrixAt(k++, m4);
    }
    grass.count = k; group.add(grass);
  }

  // ---------- ancestor bones: half-buried skeletons of giant dragons ----------
  const boneMat = keep(new THREE.MeshStandardMaterial({ color: 0xb8ae98, roughness: 0.7, flatShading: true }));
  for (let k = 0; k < 4; k++) {
    let x, z, tries = 0; do { x = (rnd() - 0.5) * 1000; z = (rnd() - 0.5) * 1000; tries++; } while (blocked(x, z, 40) && tries < 60);
    const y = heightAt(x, z), yaw = rnd() * TAU, R = 9 + rnd() * 6, bg = new THREE.Group(); const parts = [];
    for (let i = 0; i < 9; i++) { const t = new THREE.TorusGeometry(1, 0.07, 5, 12, Math.PI); const s2 = R * (1 - Math.abs(i - 3) * 0.1); t.scale(s2, s2 * 1.1, s2 * 0.4); t.translate(0, 0, (i - 3) * 3.2); parts.push(t); }
    const sp = new THREE.CylinderGeometry(0.5, 0.8, 50, 6); sp.rotateX(Math.PI / 2); sp.translate(0, R * 1.08, 4); parts.push(sp);
    const skull = new THREE.ConeGeometry(R * 0.45, R * 1.6, 5); skull.rotateX(Math.PI / 2); skull.translate(0, R * 0.5, -R * 2.6); parts.push(skull);
    for (const s of [-1, 1]) { const h = new THREE.ConeGeometry(R * 0.08, R * 1.2, 5); h.rotateX(-0.9); h.translate(s * R * 0.25, R * 1.0, -R * 1.9); parts.push(h); }
    const bm = new THREE.Mesh(keep(mergeGeometries(parts)), boneMat); bm.castShadow = true; bg.add(bm);
    bg.position.set(x, y - R * 0.3, z); bg.rotation.set(0, yaw, (rnd() - 0.5) * 0.3); group.add(bg);
  }

  // ---------- villages ----------
  const wallMat = keep(new THREE.MeshStandardMaterial({ map: wallTex(), roughness: 0.95 }));
  const wallMat2 = keep(new THREE.MeshStandardMaterial({ map: wallTex(), color: 0xb09a88, roughness: 0.95 }));
  const roofMat = keep(new THREE.MeshStandardMaterial({ map: roofTex(), roughness: 0.85, side: THREE.DoubleSide }));
  const stoneMat = keep(new THREE.MeshStandardMaterial({ map: stoneTex(), roughness: 0.9 }));
  const woodMat = keep(new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.95 }));
  const charMat = keep(new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 1, emissive: 0xff4010, emissiveIntensity: 0.12, map: stoneTex() }));
  const hayMat = keep(new THREE.MeshStandardMaterial({ color: 0x8a6a2a, roughness: 1 }));
  const boxGeo = keep(new THREE.BoxGeometry(1, 1, 1)), winGeo = keep(new THREE.PlaneGeometry(1, 1));
  const lampGeo = keep(new THREE.SphereGeometry(0.32, 8, 6)), postGeo = keep(new THREE.CylinderGeometry(0.1, 0.15, 4.4, 5));
  const glowT = glowTex();
  // palisade stakes, lamp posts and lamp heads are instanced across all villages
  const stakeGeo = keep(new THREE.CylinderGeometry(0.35, 0.4, 5, 5)); stakeGeo.translate(0, 2.5, 0); const tip = new THREE.ConeGeometry(0.4, 1.2, 5); tip.translate(0, 5.6, 0);
  const stakeG = keep(mergeGeometries([stakeGeo, tip]));
  const stakeMax = nSet * 140, stakes = new THREE.InstancedMesh(stakeG, woodMat, stakeMax); let stakeN = 0;
  const posts = new THREE.InstancedMesh(postGeo, stoneMat, nSet * 12), lamps = new THREE.InstancedMesh(lampGeo, keep(new THREE.MeshBasicMaterial({ color: 0xffffff })), nSet * 12); let lampN = 0;
  const lampCol = new THREE.Color(0xff9a3c).multiplyScalar(2.6), lampDead = new THREE.Color(0xff1a2a).multiplyScalar(1.4);
  const rubbleGeo = keep(new THREE.DodecahedronGeometry(1, 0));

  settlements.forEach((s) => {
    s.group = new THREE.Group(); s.group.position.set(s.x, s.y, s.z); group.add(s.group);
    s.winMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb04a).multiplyScalar(2.0), side: THREE.DoubleSide }));
    s.glowMat = keep(new THREE.SpriteMaterial({ map: glowT, color: 0xff8a2c, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.lampIdx = [];
    const nh = 11 + ((rnd() * 4) | 0);
    for (let i = 0; i < nh; i++) {
      const ang = (i / nh) * TAU + rnd() * 0.3, rad = 17 + rnd() * 27;
      const hx = Math.cos(ang) * rad, hz = Math.sin(ang) * rad, hy = heightAt(s.x + hx, s.z + hz) - s.y;
      const w = 6 + rnd() * 4, d = 5 + rnd() * 3, h = 4 + rnd() * 3;
      const hg = new THREE.Group(); hg.position.set(hx, hy, hz); hg.rotation.y = Math.atan2(-hz, hx) + Math.PI / 2 + (rnd() - 0.5) * 0.4;
      const body = new THREE.Mesh(boxGeo, rnd() < 0.5 ? wallMat : wallMat2); body.scale.set(w, h, d); body.position.y = h / 2 - 0.4; body.castShadow = body.receiveShadow = true; hg.add(body);
      const roof = new THREE.Mesh(keep(gableRoof(w, d, h * 0.7 + 1.2)), roofMat); roof.position.y = h - 0.45; roof.castShadow = true; hg.add(roof);
      const ch = new THREE.Mesh(boxGeo, stoneMat); ch.scale.set(1, h * 0.7 + 1.4, 1); ch.position.set(w * 0.28, h + (h * 0.7) * 0.5, d * 0.15); hg.add(ch);
      for (let k = 0; k < 2; k++) { const wn = new THREE.Mesh(winGeo, s.winMat); wn.scale.set(w * 0.16, h * 0.22, 1); wn.position.set((k - 0.5) * w * 0.5, h * 0.52 - 0.4, d / 2 + 0.03); hg.add(wn); }
      const door = new THREE.Mesh(boxGeo, woodMat); door.scale.set(1.2, 2.2, 0.2); door.position.set(0, 0.7, d / 2); hg.add(door);
      s.group.add(hg);
      s.houses.push({ kind: 'house', s, x: s.x + hx, z: s.z + hz, y: s.y + hy, r: Math.max(w, d) * 0.55, h: h + h * 0.7 + 1.2, hp: 70, maxHp: 70, state: 'intact', g: hg, body, roof, burnT: 0, fall: 0, fireT: 0, smokeT: 0, w, d });
    }
    // bell chapel
    const tw = new THREE.Group(); tw.position.set(12, 0, -12); s.group.add(tw);
    const tb = new THREE.Mesh(boxGeo, stoneMat); tb.scale.set(7, 22, 7); tb.position.y = 10; tb.castShadow = true; tw.add(tb);
    const spire = new THREE.Mesh(keep(new THREE.ConeGeometry(5.6, 13, 4)), roofMat); spire.position.y = 27.5; spire.rotation.y = Math.PI / 4; spire.castShadow = true; tw.add(spire);
    const bell = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.8, 1.8, 2.4, 10, 1, true)), keep(new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 0.9, roughness: 0.3, side: THREE.DoubleSide, emissive: 0x402000 }))); bell.position.y = 18.5; tw.add(bell);
    for (const [px, pz] of [[0, 3.55], [0, -3.55]]) { const bw = new THREE.Mesh(winGeo, s.winMat); bw.scale.set(2.4, 5, 1); bw.position.set(px, 18, pz); tw.add(bw); }
    const chapel = { kind: 'chapel', s, x: s.x + 12, z: s.z - 12, y: s.y, r: 4.6, h: 34, hp: 240, maxHp: 240, state: 'intact', g: tw, body: tb, roof: spire, bell, burnT: 0, fall: 0, fireT: 0, smokeT: 0, w: 7, d: 7 };
    s.houses.push(chapel); s.chapel = chapel;
    // haystacks (quick to burn)
    for (let i = 0; i < 4; i++) {
      const a = rnd() * TAU, r = s.r * (0.9 + rnd() * 0.3), hx = Math.cos(a) * r, hz = Math.sin(a) * r, hy = heightAt(s.x + hx, s.z + hz) - s.y;
      const hg = new THREE.Group(); hg.position.set(hx, hy, hz); const hb = new THREE.Mesh(keep(new THREE.CylinderGeometry(2, 2.3, 2.6, 8)), hayMat); hb.position.y = 1.2; hg.add(hb); const ht = new THREE.Mesh(keep(new THREE.ConeGeometry(2.1, 2, 8)), hayMat); ht.position.y = 3.4; hg.add(ht); s.group.add(hg);
      s.houses.push({ kind: 'hay', s, x: s.x + hx, z: s.z + hz, y: s.y + hy, r: 2.3, h: 4.5, hp: 18, maxHp: 18, state: 'intact', g: hg, body: hb, roof: ht, burnT: 0, fall: 0, fireT: 0, smokeT: 0, w: 4, d: 4 });
    }
    // palisade
    for (let i = 0; i < 120 && stakeN < stakeMax; i++) {
      const a = (i / 120) * TAU; if (Math.abs(Math.sin(a * 2)) < 0.12) continue;
      const r = s.r * 1.05 + Math.sin(a * 5) * 1.2, px = s.x + Math.cos(a) * r, pz = s.z + Math.sin(a) * r;
      e.set((rnd() - 0.5) * 0.15, rnd() * 3, (rnd() - 0.5) * 0.15); q.setFromEuler(e); const k = 0.8 + rnd() * 0.4; sv.set(k, k, k); pv.set(px, heightAt(px, pz) - 0.6, pz); m4.compose(pv, q, sv); stakes.setMatrixAt(stakeN++, m4);
    }
    // lamps
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU, r = 9 + (i % 2) * 22, lx = s.x + Math.cos(a) * r, lz = s.z + Math.sin(a) * r, ly = heightAt(lx, lz);
      q.identity(); sv.set(1, 1, 1); pv.set(lx, ly + 2.2, lz); m4.compose(pv, q, sv); posts.setMatrixAt(lampN, m4);
      pv.set(lx, ly + 4.6, lz); m4.compose(pv, q, sv); lamps.setMatrixAt(lampN, m4); lamps.setColorAt(lampN, lampCol); s.lampIdx.push(lampN);
      const gl = new THREE.Sprite(s.glowMat); gl.scale.setScalar(5); gl.position.set(lx - s.x, ly + 4.6 - s.y, lz - s.z); s.group.add(gl); lampN++;
    }
    const pl = new THREE.Mesh(keep(new THREE.CylinderGeometry(3, 4.2, 2.6, 8)), stoneMat); pl.position.y = 1; pl.receiveShadow = true; s.group.add(pl);
    // light source handled by the fx pool
    s.light = { x: s.x, y: s.y + 14, z: s.z, c: new THREE.Color(0xff9a3c), i: 0, r: 110 };
    fx.addSource(s.light);
  });
  stakes.count = stakeN; posts.count = lampN; lamps.count = lampN; group.add(stakes, posts, lamps);
  // outpost ruins: a ring of standing stones around each tower site
  const stoneRing = new THREE.InstancedMesh(boxGeo, stoneMat, outposts.length * 8); let sri = 0;
  for (const o of outposts) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, x = o.x + Math.cos(a) * 12, z = o.z + Math.sin(a) * 12; e.set(0, a, (rnd() - 0.5) * 0.3); q.setFromEuler(e); sv.set(1.6, 5 + rnd() * 4, 1.2); pv.set(x, heightAt(x, z) + 1.5, z); m4.compose(pv, q, sv); stoneRing.setMatrixAt(sri++, m4); }
  group.add(stoneRing);

  // ---------- ground mist ----------
  const mistMat = keep(new THREE.SpriteMaterial({ map: glowT, color: 0x5b5470, transparent: true, opacity: 0.12, depthWrite: false }));
  const mists = [];
  for (let i = 0; i < Math.round(30 * Q.trees + 6); i++) { const sp = new THREE.Sprite(mistMat); const x = (rnd() - 0.5) * 900, z = (rnd() - 0.5) * 900; sp.scale.set(90 + rnd() * 80, 26 + rnd() * 14, 1); sp.position.set(x, heightAt(x, z) + 6, z); sp.userData.ph = rnd() * 6; group.add(sp); mists.push(sp); }

  // ---------- scorch decals for burnt villages ----------
  const scorchMat = keep(new THREE.MeshBasicMaterial({ map: glowT, color: 0x000000, transparent: true, opacity: 0.85, depthWrite: false }));
  const emberMat = keep(new THREE.MeshBasicMaterial({ map: glowT, color: new THREE.Color(0xff3a08).multiplyScalar(0.8), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
  const decalGeo = keep(new THREE.PlaneGeometry(2, 2)); decalGeo.rotateX(-Math.PI / 2);

  const burning = new Set();
  const world = {
    group, heightAt, settlements, outposts, skyMat, hemi, moon, rim, seed, nearSettle, roadDist,
    allHouses: () => settlements.flatMap((s) => s.houses),
    setDread(v) { skyMat.uniforms.uDread.value = v; rim.intensity = 1.7 + v * 2.2; scene.fog.color.copy(fogBase).lerp(new THREE.Color().setRGB(0.3, 0.04, 0.05, THREE.LinearSRGBColorSpace), v * 0.6); },
    setTint(color, k) { skyMat.uniforms.uTint.value.set(color); skyMat.uniforms.uTintK.value = k; },
    shadowsOn(on, size) { moon.castShadow = on; if (on) { moon.shadow.mapSize.set(size, size); if (moon.shadow.map) { moon.shadow.map.dispose(); moon.shadow.map = null; } } },

    // damage a building: fire makes it burn, enough damage makes it explode and collapse
    damageHouse(h, dmg, fire = true) {
      if (h.state === 'rubble' || h.state === 'falling') return null;
      h.hp -= dmg;
      if (h.state === 'intact' && (fire || h.hp < h.maxHp * 0.6)) { world.ignite(h); }
      if (h.hp <= 0) { world.collapse(h); return 'destroyed'; }
      return 'hit';
    },
    ignite(h) {
      if (h.state !== 'intact') return; h.state = 'burning'; h.burnT = 0; burning.add(h);
      h.light = { x: h.x, y: h.y + h.h * 0.6, z: h.z, c: new THREE.Color(0xff6a20), i: 90, r: 45 }; fx.addSource(h.light);
    },
    collapse(h) {
      if (h.state === 'falling' || h.state === 'rubble') return;
      if (h.state === 'intact') world.ignite(h);
      h.state = 'falling'; h.fall = 0; h.fallDir = rand(0, TAU);
      const big = h.kind === 'chapel' ? 2.2 : h.kind === 'hay' ? 0.6 : 1;
      fx.explosion(h.x, h.y + h.h * 0.45, h.z, 7 * big, COL.fire);
      if (fx.impact) fx.impact(h.x, h.y + h.h * 0.5, h.z, _up, COL.fire, 1.5 * big, { hot: COL.fireHot, cone: 1.1, speed: 44, life: 0.45 });
      fx.debris(h.x, h.y + h.h * 0.5, h.z, Math.round(14 * big), 1.3 * big, 22 * big, h.kind === 'hay' ? 0x8a6a2a : 0x2a1a12);
      h.g.traverse((o) => { if (o.isMesh && o.material !== h.s.winMat) o.material = charMat; });
      if (world.onCollapse) world.onCollapse(h);
    },
    burnVillage(s) {
      s.burning = true; s.burnT = 0; s.conquered = true;
      s.winMat.color.setHex(0xff2a10).multiplyScalar(1.6); s.glowMat.color.setHex(0xff2a1a); s.glowMat.opacity = 0.5;
      for (const i of s.lampIdx) lamps.setColorAt(i, lampDead); lamps.instanceColor.needsUpdate = true;
      s.light.c.setHex(0xff4a14); s.light.i = 340; s.light.r = 150;
      // stagger: everything catches fire, then the houses blow apart one after another
      s.houses.forEach((h, i) => { h.igniteAt = 0.15 + Math.random() * 1.4; h.blowAt = 1.6 + Math.random() * 3.2 + (h.kind === 'chapel' ? 2 : 0); });
      const sc1 = new THREE.Mesh(decalGeo, scorchMat); sc1.scale.setScalar(s.r * 1.25); sc1.position.set(0, 0.35, 0); sc1.renderOrder = 1; s.group.add(sc1);
      const em = new THREE.Mesh(decalGeo, emberMat); em.scale.setScalar(s.r * 0.95); em.position.set(0, 0.45, 0); em.renderOrder = 2; s.group.add(em); s.emberDecal = em;
    },

    update(dt, t, camPos, target) {
      skyMat.uniforms.uTime.value = t; sky.position.copy(camPos);
      moon.target.position.set(target.x, 0, target.z); moon.position.set(target.x - 60, 90 + target.y * 0.2, target.z - 80);
      for (const s of settlements) {
        const d = Math.hypot(camPos.x - s.x, camPos.z - s.z);
        if (!s.burning) { s.light.i = (s.conquered ? 0 : 230) * clamp(1.4 - d / 200, 0, 1) * (0.92 + Math.sin(t * 9 + s.id) * 0.05); }
        else {
          s.burnT += dt;
          for (const h of s.houses) {
            if (h.igniteAt !== undefined && s.burnT > h.igniteAt && h.state === 'intact') world.ignite(h);
            if (h.blowAt !== undefined && s.burnT > h.blowAt && (h.state === 'burning' || h.state === 'intact')) world.collapse(h);
          }
          s.light.i = 300 * (0.85 + Math.sin(t * 13) * 0.1 + Math.sin(t * 7.3) * 0.06) * clamp(1 - s.burnT / 90, 0.35, 1);
          if (s.emberDecal) s.emberDecal.material.opacity = 0.35 + Math.sin(t * 2) * 0.1;
          // a pillar of fire where the Heartlantern died, then a column of embers
          if (d < 500 && s.burnT < 9) { const k = 1 - s.burnT / 9; for (let n = 0; n < 3; n++) fx.glow(s.heartPos.x + rand(-3, 3) * k, s.y + rand(0, 6), s.heartPos.z + rand(-3, 3) * k, rand(-2, 2), rand(18, 34) * (0.5 + k * 0.5), rand(-2, 2), rand(0.9, 1.6), 7 * (0.4 + k), 2, COL.fireHot, 0.9 * (0.3 + k * 0.7), 0.6, 0, COL.fireDeep); }
          if (d < 500 && Math.random() < 0.6) fx.glow(s.x + rand(-30, 30), s.y + rand(2, 10), s.z + rand(-30, 30), rand(-1, 1), rand(4, 10), rand(-1, 1), rand(2, 4), 0.6, 0.1, COL.ember, 1, 0.3, 0);
          // the village keeps smoking
          if (d < 420) { s.smokeT = (s.smokeT || 0) - dt; if (s.smokeT <= 0) { s.smokeT = 0.12; fx.smokePuff(s.x + rand(-20, 20), s.y + 8, s.z + rand(-20, 20), 2.4, COL.smoke, 0.5); } }
        }
      }
      for (const h of burning) {
        h.burnT += dt; const near = Math.hypot(camPos.x - h.x, camPos.z - h.z) < 260;
        if (h.state === 'burning') { h.hp -= dt * (h.kind === 'chapel' ? 6 : 3.2); if (h.hp <= 0) world.collapse(h); }
        if (h.state === 'falling') {
          h.fall += dt; const k = clamp(h.fall / (h.kind === 'chapel' ? 2.4 : 1.3), 0, 1), e2 = k * k;
          h.g.rotation.x = Math.cos(h.fallDir) * e2 * (h.kind === 'chapel' ? 1.45 : 0.4); h.g.rotation.z = Math.sin(h.fallDir) * e2 * (h.kind === 'chapel' ? 1.45 : 0.4);
          h.g.position.y = (h.y - h.s.y) - e2 * h.h * (h.kind === 'chapel' ? 0.2 : 0.55);
          if (h.kind === 'chapel' && h.fall > 0.4 && !h.thud) { h.thud = true; }
          if (k >= 1) {
            h.state = 'rubble'; h.r = 0; h.rubbleT = 0;
            if (h.kind === 'chapel') { fx.explosion(h.x + Math.cos(h.fallDir) * 14, h.y + 4, h.z + Math.sin(h.fallDir) * 14, 10, COL.fire); if (world.onThud) world.onThud(h); }
            const rb = new THREE.Mesh(rubbleGeo, charMat); rb.scale.set(h.w * 0.5, 1.4, h.d * 0.5); rb.position.set(h.x - h.s.x, h.y - h.s.y, h.z - h.s.z); h.s.group.add(rb);
          }
        }
        if (h.state === 'rubble') { h.rubbleT += dt; if (h.light) h.light.i = 60 * clamp(1 - h.rubbleT / 25, 0, 1); if (h.rubbleT > 25) { burning.delete(h); if (h.light) fx.removeSource(h.light); continue; } }
        if (!near) continue;
        // flames and smoke from the roof line
        h.fireT -= dt; const intensity = h.state === 'rubble' ? 0.4 : 1;
        if (h.fireT <= 0) {
          h.fireT = (h.kind === 'chapel' ? 0.03 : 0.05) / intensity;
          const fxx = h.x + rand(-h.w, h.w) * 0.4, fzz = h.z + rand(-h.d, h.d) * 0.4, fy = h.state === 'rubble' ? h.y + 1 : h.y + h.h * rand(0.4, 0.95);
          fx.fire(fxx, fy, fzz, h.kind === 'chapel' ? 3 : 2.1); if (h.state !== 'rubble') fx.fire(fxx + rand(-1, 1), fy + 1.5, fzz + rand(-1, 1), h.kind === 'chapel' ? 2.4 : 1.6);
          if (Math.random() < 0.35) fx.smokePuff(fxx, fy + 4, fzz, 2.2, COL.smoke, 0.6);
          if (Math.random() < 0.05) fx.sparkBurst(fxx, fy, fzz, COL.ember, 3, 9, 0.8, 1.2);
        }
        if (h.light) h.light.i = (h.state === 'rubble' ? h.light.i : 90 * (0.8 + Math.random() * 0.3));
      }
      for (const m of mists) m.position.x += Math.sin(t * 0.05 + m.userData.ph) * dt * 1.2;
    },
    dispose() {
      scene.remove(group, sky, hemi, moon, moon.target, rim);
      disp.forEach((d) => d.dispose && d.dispose()); [deads, pines, rocks, shrooms, stakes, posts, lamps, stoneRing].forEach((m) => m.dispose());
    },
  };
  return world;
}
