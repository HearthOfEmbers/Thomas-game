// Procedural night-world: terrain, sky, settlements and props.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeNoise, mulberry32, clamp, lerp } from './util.js';
import { glowTexture } from './gfx.js';

export const WORLD = { size: 1400, half: 700, bound: 640 };
const SEG = 224;

const SKY_FRAG = `
varying vec3 vDir; uniform vec3 uMoon; uniform float uTime, uDread;
float h(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
void main(){
  vec3 d=normalize(vDir);
  float y=clamp(d.y,-0.2,1.0);
  vec3 hor=mix(vec3(0.10,0.05,0.09),vec3(0.28,0.05,0.08),uDread);
  vec3 zen=mix(vec3(0.012,0.01,0.03),vec3(0.05,0.006,0.015),uDread);
  vec3 col=mix(hor,zen,pow(clamp(y,0.0,1.0),0.45));
  // stars
  vec3 sp=d*220.0; float st=h(floor(sp)); float tw=0.7+0.3*sin(uTime*2.0+st*40.0);
  float star=step(0.9965,st)*smoothstep(0.0,0.3,y)*tw; col+=vec3(0.8,0.85,1.0)*star*(1.0-uDread*0.8);
  // blood moon
  float md=dot(d,normalize(uMoon));
  float disc=smoothstep(0.9990,0.9994,md); float halo=pow(max(md,0.0),60.0)*0.55+pow(max(md,0.0),600.0)*1.2;
  vec3 mc=mix(vec3(0.85,0.12,0.10),vec3(1.0,0.25,0.12),uDread);
  vec3 moon=mc*(disc*3.2+halo);
  // moon surface mottling
  moon*=0.8+0.4*n3(d*90.0);
  // clouds
  vec2 cp=d.xz/(d.y+0.35)*1.3+vec2(uTime*0.004,uTime*0.002);
  float c=n3(vec3(cp*2.0,uTime*0.01))*0.55+n3(vec3(cp*4.5,3.0))*0.3+n3(vec3(cp*9.0,7.0))*0.15;
  float cl=smoothstep(0.5,0.85,c)*smoothstep(-0.05,0.25,y);
  col=mix(col+moon,hor*0.55+vec3(0.01),cl*0.85);
  col+=mc*halo*0.25*cl;
  gl_FragColor=vec4(col,1.0);
}`;

export function createWorld(scene, opts = {}) {
  const seed = opts.seed ?? ((Math.random() * 1e9) | 0);
  const rnd = mulberry32(seed), noise = makeNoise(seed);
  const dread = opts.dread || 1;
  const group = new THREE.Group(); scene.add(group);
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };

  // ----- settlements layout -----
  const nSet = dread >= 3 ? 4 : 3;
  const settlements = [];
  const a0 = rnd() * 6.28;
  for (let i = 0; i < nSet; i++) {
    const a = a0 + (i / nSet) * 6.28 + (rnd() - 0.5) * 0.5, d = 300 + rnd() * 170;
    settlements.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: 58, conquered: false, id: i, name: ['Ashenmere', 'Vigil Hollow', 'Candlewick', 'Saint Marrow', 'Greywatch'][(i + (rnd() * 2 | 0)) % 5] });
  }
  // ----- heightmap -----
  const N = SEG + 1, cell = WORLD.size / SEG, hmap = new Float32Array(N * N);
  const baseH = (x, z) => {
    const n = noise.fbm(x * 0.0035 + 10, z * 0.0035 + 10, 5);
    const ridge = 1 - Math.abs(noise.fbm(x * 0.0075 + 50, z * 0.0075 + 50, 3) * 2 - 1);
    return (n - 0.45) * 90 + ridge * ridge * 22 - 6;
  };
  const flatH = settlements.map((s) => baseH(s.x, s.z));
  const centerFlat = baseH(0, 0);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -WORLD.half + i * cell, z = -WORLD.half + j * cell; let h = baseH(x, z);
    settlements.forEach((s, k) => {
      const d = Math.hypot(x - s.x, z - s.z), t = clamp(1 - (d - s.r * 0.9) / 55, 0, 1);
      if (t > 0) h = lerp(h, flatH[k], t * t * (3 - 2 * t));
    });
    const dc = Math.hypot(x, z), tc = clamp(1 - (dc - 40) / 80, 0, 1); h = lerp(h, centerFlat, tc * tc * (3 - 2 * tc));
    hmap[j * N + i] = h;
  }
  const heightAt = (x, z) => {
    const fx = (x + WORLD.half) / cell, fz = (z + WORLD.half) / cell;
    const i = clamp(Math.floor(fx), 0, SEG - 1), j = clamp(Math.floor(fz), 0, SEG - 1);
    const tx = clamp(fx - i, 0, 1), tz = clamp(fz - j, 0, 1);
    const a = hmap[j * N + i], b = hmap[j * N + i + 1], c = hmap[(j + 1) * N + i], d = hmap[(j + 1) * N + i + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  };
  settlements.forEach((s, k) => { s.y = flatH[k]; });

  // ----- terrain mesh -----
  const tg = new THREE.PlaneGeometry(WORLD.size, WORLD.size, SEG, SEG); tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position, col = new Float32Array(pos.count * 3), cc = new THREE.Color();
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v), y = hmap[v]; pos.setY(v, y);
    const n = noise.fbm(x * 0.03, z * 0.03, 3), blight = noise.fbm(x * 0.006 + 100, z * 0.006, 3);
    cc.setHex(0x161c14).lerp(new THREE.Color(0x2a241f), clamp((y + 5) / 40, 0, 1));
    cc.lerp(new THREE.Color(0x4a1218), clamp((blight - 0.52) * 4, 0, 0.7));
    cc.lerp(new THREE.Color(0x3a3a40), clamp((y - 38) / 25, 0, 1));
    cc.multiplyScalar(1.0 + n * 1.0);
    for (const s of settlements) { const d = Math.hypot(x - s.x, z - s.z); if (d < s.r * 1.1) cc.lerp(new THREE.Color(0x2a2016), clamp(1 - d / (s.r * 1.1), 0, 0.9)); }
    col[v * 3] = cc.r; col[v * 3 + 1] = cc.g; col[v * 3 + 2] = cc.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(col, 3)); tg.computeVertexNormals();
  const terrainMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
  const terrain = new THREE.Mesh(keep(tg), terrainMat); terrain.receiveShadow = true; group.add(terrain);

  // ----- sky -----
  const skyMat = keep(new THREE.ShaderMaterial({
    uniforms: { uMoon: { value: new THREE.Vector3(-0.5, 0.38, -0.7) }, uTime: { value: 0 }, uDread: { value: 0 } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_Position.z=gl_Position.w*0.9999; }',
    fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(500, 24, 16)), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  // ----- lights -----
  const hemi = new THREE.HemisphereLight(0x5a5496, 0x241018, 2.3); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0x8e9fe8, 3.4); sun.position.set(-60, 90, -80); scene.add(sun, sun.target);
  sun.shadow.mapSize.set(1024, 1024); const sc = sun.shadow.camera; sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 300; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.6;
  const rim = new THREE.DirectionalLight(0xa01828, 1.6); rim.position.set(80, 30, 90); scene.add(rim);
  const settleLight = new THREE.PointLight(0xff9a3c, 0, 90, 1.6); scene.add(settleLight);

  scene.fog = new THREE.FogExp2(0x000000, 0.0042); scene.fog.color.setRGB(0.085, 0.042, 0.075, THREE.LinearSRGBColorSpace);
  scene.background = null;

  // ----- trees (instanced, merged geometry) -----
  const treeParts = [];
  const trunk = new THREE.CylinderGeometry(0.15, 0.55, 9, 6); trunk.translate(0, 4.5, 0); treeParts.push(trunk);
  for (let i = 0; i < 6; i++) {
    const L = 3 + rnd() * 3, b = new THREE.CylinderGeometry(0.03, 0.16, L, 4); b.translate(0, L / 2, 0);
    b.rotateZ(0.7 + rnd() * 0.6); b.rotateY(i * 1.05 + rnd()); b.translate(0, 3.5 + i * 0.9, 0); treeParts.push(b);
  }
  const treeGeo = keep(mergeGeometries(treeParts));
  const treeMat = keep(new THREE.MeshStandardMaterial({ color: 0x0d0a0c, roughness: 1, flatShading: true }));
  const nTrees = opts.trees ?? 520;
  const trees = new THREE.InstancedMesh(treeGeo, treeMat, nTrees); trees.castShadow = true;
  const rocks = new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(1, 0)), keep(new THREE.MeshStandardMaterial({ color: 0x24222a, roughness: 0.95, flatShading: true })), 160);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
  const nearSettle = (x, z, pad) => settlements.some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad);
  let tc = 0;
  while (tc < nTrees) {
    const x = (rnd() - 0.5) * WORLD.size * 0.96, z = (rnd() - 0.5) * WORLD.size * 0.96;
    if (nearSettle(x, z, 6) || Math.hypot(x, z) < 35) continue;
    const dens = noise.fbm(x * 0.01 + 5, z * 0.01, 3); if (dens < 0.4 + rnd() * 0.15) continue;
    const y = heightAt(x, z); const s = 0.7 + rnd() * 1.3;
    e.set((rnd() - 0.5) * 0.25, rnd() * 6.28, (rnd() - 0.5) * 0.25); q.setFromEuler(e); sv.set(s, s * (0.8 + rnd() * 0.5), s); pv.set(x, y - 0.5, z);
    m4.compose(pv, q, sv); trees.setMatrixAt(tc++, m4);
  }
  group.add(trees);
  for (let i = 0; i < 160; i++) {
    const x = (rnd() - 0.5) * WORLD.size * 0.95, z = (rnd() - 0.5) * WORLD.size * 0.95, s = 1.5 + rnd() * 5;
    e.set(rnd() * 3, rnd() * 3, rnd() * 3); q.setFromEuler(e); sv.set(s * (1 + rnd() * 0.6), s * 0.7, s); pv.set(x, heightAt(x, z) + s * 0.1, z);
    m4.compose(pv, q, sv); rocks.setMatrixAt(i, m4);
  }
  group.add(rocks);

  // ----- glow mushrooms -----
  const shroomGeo = keep(new THREE.ConeGeometry(0.5, 0.7, 6)); shroomGeo.translate(0, 0.9, 0);
  const shroomMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2ee6ff).multiplyScalar(2.2) }));
  const shrooms = new THREE.InstancedMesh(shroomGeo, shroomMat, 260);
  for (let i = 0, k = 0; k < 260 && i < 2000; i++) {
    const cx = (rnd() - 0.5) * WORLD.size * 0.9, cz = (rnd() - 0.5) * WORLD.size * 0.9;
    if (nearSettle(cx, cz, 10) || noise.fbm(cx * 0.012 + 80, cz * 0.012, 2) < 0.52) continue;
    for (let n = 0; n < 5 && k < 260; n++, k++) {
      const x = cx + (rnd() - 0.5) * 14, z = cz + (rnd() - 0.5) * 14, s = 0.5 + rnd() * 1.2;
      e.set(0, rnd() * 6, 0); q.setFromEuler(e); sv.set(s, s, s); pv.set(x, heightAt(x, z), z); m4.compose(pv, q, sv); shrooms.setMatrixAt(k, m4);
    }
  }
  group.add(shrooms);

  // ----- bone arches (landmarks) -----
  const boneMat = keep(new THREE.MeshStandardMaterial({ color: 0xb9b09a, roughness: 0.7, flatShading: true }));
  const archGeo = keep(new THREE.TorusGeometry(1, 0.06, 5, 14, Math.PI)); 
  for (let k = 0; k < 6; k++) {
    let x, z, tries = 0; do { x = (rnd() - 0.5) * 900; z = (rnd() - 0.5) * 900; tries++; } while ((nearSettle(x, z, 30) || Math.hypot(x, z) < 70) && tries < 50);
    const y = heightAt(x, z), yaw = rnd() * 6.28, R = 12 + rnd() * 10, ag = new THREE.Group();
    for (let i = 0; i < 7; i++) { const t = new THREE.Mesh(archGeo, boneMat); const sc2 = R * (1 - Math.abs(i - 3) * 0.08); t.scale.set(sc2, sc2 * 1.15, sc2 * 0.35); t.position.z = (i - 3) * 3.6; t.castShadow = true; ag.add(t); }
    const spine = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.5, 0.7, 28, 6)), boneMat); spine.rotation.x = Math.PI / 2; spine.position.y = R * 1.1; ag.add(spine);
    ag.position.set(x, y - 1, z); ag.rotation.y = yaw; group.add(ag);
  }

  // ----- settlements -----
  const houseGeo = keep(new THREE.BoxGeometry(1, 1, 1)), roofGeo = keep(new THREE.ConeGeometry(0.85, 0.7, 4)); roofGeo.rotateY(Math.PI / 4);
  const wallMat = keep(new THREE.MeshStandardMaterial({ color: 0x2d2520, roughness: 0.95 }));
  const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0x1c1418, roughness: 0.9, flatShading: true }));
  const stoneMat = keep(new THREE.MeshStandardMaterial({ color: 0x3a3842, roughness: 0.9, flatShading: true }));
  const winGeo = keep(new THREE.PlaneGeometry(0.16, 0.2));
  const lampGeo = keep(new THREE.SphereGeometry(0.28, 8, 6));
  const glowTex = glowTexture();
  settlements.forEach((s) => {
    s.group = new THREE.Group(); s.group.position.set(s.x, s.y, s.z); group.add(s.group);
    s.winMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb04a).multiplyScalar(2.0), side: THREE.DoubleSide }));
    s.lampMat = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a3c).multiplyScalar(2.6) }));
    s.glowMat = keep(new THREE.SpriteMaterial({ map: glowTex, color: 0xff8a2c, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: true }));
    s.houses = [];
    const nh = 10 + (rnd() * 4 | 0);
    for (let i = 0; i < nh; i++) {
      const ang = (i / nh) * 6.28 + rnd() * 0.3, rad = 18 + rnd() * 28;
      const hx = Math.cos(ang) * rad, hz = Math.sin(ang) * rad, hy = heightAt(s.x + hx, s.z + hz) - s.y;
      const w = 6 + rnd() * 4, d = 5 + rnd() * 3, h = 4 + rnd() * 2.5;
      const hg = new THREE.Group(); hg.position.set(hx, hy, hz); hg.rotation.y = Math.atan2(-hz, hx) + Math.PI / 2 + (rnd() - 0.5) * 0.4;
      const body = new THREE.Mesh(houseGeo, wallMat); body.scale.set(w, h, d); body.position.y = h / 2 - 0.4; body.castShadow = true; body.receiveShadow = true; hg.add(body);
      const roof = new THREE.Mesh(roofGeo, roofMat); roof.scale.set(w * 1.25, h * 0.9, d * 1.35); roof.position.y = h + h * 0.9 * 0.35 - 0.4; roof.castShadow = true; hg.add(roof);
      for (let k = 0; k < 2; k++) { const wn = new THREE.Mesh(winGeo, s.winMat); wn.scale.set(w * 0.55, h * 0.35, 1); wn.position.set((k - 0.5) * w * 0.5, h * 0.55 - 0.4, d / 2 + 0.03); hg.add(wn); }
      s.group.add(hg); s.houses.push({ x: s.x + hx, z: s.z + hz, r: Math.max(w, d) * 0.55, h: h + 3, y: s.y + hy });
    }
    // chapel tower
    const tw = new THREE.Group(); tw.position.set(10, 0, -12); s.group.add(tw);
    const tb = new THREE.Mesh(houseGeo, stoneMat); tb.scale.set(7, 20, 7); tb.position.y = 9; tb.castShadow = true; tw.add(tb);
    const sp = new THREE.Mesh(keep(new THREE.ConeGeometry(5.5, 12, 4)), roofMat); sp.position.y = 25; sp.rotation.y = Math.PI / 4; sp.castShadow = true; tw.add(sp);
    const bw = new THREE.Mesh(winGeo, s.winMat); bw.scale.set(14, 24, 1); bw.position.set(0, 14, 3.55); tw.add(bw);
    s.houses.push({ x: s.x + 10, z: s.z - 12, r: 4.5, h: 30, y: s.y });
    // lamp posts
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.28, r = 8 + (i % 2) * 22, lx = Math.cos(a) * r, lz = Math.sin(a) * r, ly = heightAt(s.x + lx, s.z + lz) - s.y;
      const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.1, 0.14, 4, 5)), stoneMat); post.position.set(lx, ly + 2, lz); s.group.add(post);
      const lamp = new THREE.Mesh(lampGeo, s.lampMat); lamp.position.set(lx, ly + 4.3, lz); s.group.add(lamp);
      const gl = new THREE.Sprite(s.glowMat); gl.scale.setScalar(4.5); gl.position.copy(lamp.position); s.group.add(gl);
    }
    // heart plinth
    const pl = new THREE.Mesh(keep(new THREE.CylinderGeometry(3, 4, 2.4, 8)), stoneMat); pl.position.y = 1; pl.receiveShadow = true; s.group.add(pl);
    s.heartPos = new THREE.Vector3(s.x, s.y + 7.5, s.z);
  });

  // ----- ground mist sprites -----
  const mistMat = keep(new THREE.SpriteMaterial({ map: glowTex, color: 0x5b5470, transparent: true, opacity: 0.12, depthWrite: false, fog: true }));
  const mists = [];
  for (let i = 0; i < (opts.mist ?? 36); i++) {
    const sp = new THREE.Sprite(mistMat); const x = (rnd() - 0.5) * 900, z = (rnd() - 0.5) * 900; sp.scale.set(90 + rnd() * 80, 26 + rnd() * 14, 1);
    sp.position.set(x, heightAt(x, z) + 6, z); sp.userData.ph = rnd() * 6; group.add(sp); mists.push(sp);
  }

  const world = {
    group, heightAt, settlements, skyMat, sun, hemi, rim, settleLight, seed, nearSettle,
    setDread(v) { skyMat.uniforms.uDread.value = v; rim.intensity = 1.6 + v * 2.2; scene.fog.color.setRGB(0.085 + 0.2 * v, 0.042, 0.075 - 0.03 * v, THREE.LinearSRGBColorSpace); },
    conquer(i) {
      const s = settlements[i]; s.conquered = true;
      s.winMat.color.setHex(0x601018).multiplyScalar(1.2); s.lampMat.color.setHex(0xff1a2a).multiplyScalar(0.9); s.glowMat.color.setHex(0xff1a2a); s.glowMat.opacity = 0.35;
    },
    shadowsOn(on, size) {
      sun.castShadow = on; if (on) { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    },
    update(dt, t, camPos, target) {
      skyMat.uniforms.uTime.value = t; sky.position.copy(camPos);
      sun.target.position.set(target.x, 0, target.z); sun.position.set(target.x - 60, 90 + target.y * 0.2, target.z - 80);
      // nearest unconquered settlement lantern glow
      let best = null, bd = 1e9;
      for (const s of settlements) { const d = Math.hypot(camPos.x - s.x, camPos.z - s.z); if (d < bd) { bd = d; best = s; } }
      if (best && bd < 170) { settleLight.position.set(best.x, best.y + 14, best.z); settleLight.intensity = (best.conquered ? 0.0 : 260) * clamp(1.3 - bd / 170, 0, 1) * (0.9 + Math.sin(t * 9) * 0.05); } else settleLight.intensity = 0;
      for (const m of mists) { m.position.x += Math.sin(t * 0.05 + m.userData.ph) * dt * 1.2; }
    },
    dispose() { scene.remove(group, sky, hemi, sun, sun.target, rim, settleLight); disposables.forEach((d) => d.dispose && d.dispose()); trees.dispose(); rocks.dispose(); shrooms.dispose(); },
  };
  return world;
}
