// Procedural dragon. A lofted, animated body (tail + torso + neck) with real wing membranes, a sculpted head,
// and growth: Hatchling -> Whelp -> Drake -> Wyrm -> Tyrant. Every in-run upgrade adds something you can see.
import * as THREE from 'three';
import { hideTextures, membraneTex, glowTex } from './tex.js';
import { PALETTES, bloodlineById } from './data.js';
import { clamp, lerp, smooth } from './util.js';

const V3 = THREE.Vector3;
const UP = new V3(0, 1, 0);
const _a = new V3(), _b = new V3(), _c = new V3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new V3();

// Fresnel rim so dark bodies stay readable against a dark world.
export function addRim(mat, color, strength = 1, power = 3) {
  mat.userData.rim = { value: new THREE.Color(color).multiplyScalar(strength) };
  mat.userData.hit = { value: 0 }; // hit flash, 0..1
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = mat.userData.rim; sh.uniforms.uHit = mat.userData.hit;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim; uniform float uHit;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uRim * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), ${power.toFixed(1)});
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(3.0, 2.85, 2.7), uHit);`);
  };
  mat.customProgramCacheKey = () => 'rim' + power;
  return mat;
}

// Tapered tube along a curve (horns, claws, spikes).
function taperTube(points, r0, r1, segs = 10, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const p = g.attributes.position, c = new V3(), v = new V3();
  for (let i = 0; i <= segs; i++) {
    curve.getPointAt(i / segs, c); const r = lerp(r0, r1, Math.pow(i / segs, 0.9));
    for (let j = 0; j <= radial; j++) { const k = i * (radial + 1) + j; v.fromBufferAttribute(p, k).sub(c).multiplyScalar(r).add(c); p.setXYZ(k, v.x, v.y, v.z); }
  }
  g.computeVertexNormals(); return g;
}

// A dynamic lofted tube: rings of vertices around a moving spine.
class Loft {
  constructor(n, seg, mat) {
    this.n = n; this.seg = seg; const vc = n * (seg + 1);
    this.pos = new Float32Array(vc * 3); this.col = new Float32Array(vc * 3); this.uv = new Float32Array(vc * 2);
    const idx = [];
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = this.geo = new THREE.BufferGeometry(); g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.T = []; this.S = []; this.U = []; for (let i = 0; i < n; i++) { this.T.push(new V3()); this.S.push(new V3()); this.U.push(new V3()); }
  }
  update(C, rx, ry, yo, skin, belly, vScale = 1) {
    const { n, seg, pos, col, uv } = this; let vacc = 0;
    for (let i = 0; i < n; i++) {
      const T = this.T[i].subVectors(C[Math.min(i + 1, n - 1)], C[Math.max(i - 1, 0)]).normalize();
      const S = this.S[i].crossVectors(T, UP); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize();
      const U = this.U[i].crossVectors(S, T).normalize();
      if (i > 0) vacc += C[i].distanceTo(C[i - 1]);
      for (let j = 0; j <= seg; j++) {
        const th = (j / seg) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th), ryy = sn < 0 ? ry[i] * 0.8 : ry[i];
        const k = i * (seg + 1) + j;
        pos[k * 3] = C[i].x + S.x * cs * rx[i] + U.x * (sn * ryy + yo[i]);
        pos[k * 3 + 1] = C[i].y + S.y * cs * rx[i] + U.y * (sn * ryy + yo[i]);
        pos[k * 3 + 2] = C[i].z + S.z * cs * rx[i] + U.z * (sn * ryy + yo[i]);
        const b = smooth(clamp((-sn - 0.2) / 0.55, 0, 1));
        col[k * 3] = lerp(skin.r, belly.r, b); col[k * 3 + 1] = lerp(skin.g, belly.g, b); col[k * 3 + 2] = lerp(skin.b, belly.b, b);
        uv[k * 2] = (j / seg) * 2; uv[k * 2 + 1] = vacc * vScale;
      }
    }
    const g = this.geo; g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.attributes.uv.needsUpdate = true;
    g.computeVertexNormals();
    const nr = g.attributes.normal.array; // weld the seam normals
    for (let i = 0; i < n; i++) { const a = i * (seg + 1) * 3, b = (i * (seg + 1) + seg) * 3; for (let q = 0; q < 3; q++) { const m = (nr[a + q] + nr[b + q]) * 0.5; nr[a + q] = nr[b + q] = m; } }
    g.attributes.normal.needsUpdate = true;
  }
}

const NT = 16, NB = 6, NN = 8; // tail, body, neck rings

export class Dragon {
  constructor(opts = {}) {
    this.bl = bloodlineById(opts.bloodline || 'ember');
    this.pal = PALETTES[opts.palette || 0] || PALETTES[0];
    this.preview = !!opts.preview;
    this.root = new THREE.Group(); // positioned + oriented by the game
    this.body = new THREE.Group(); this.root.add(this.body); // scaled by growth
    this.growth = 0; this.stageI = -1; this.levels = {}; this.sig = '';
    this.flapPh = 0; this.t = 0; this.jaw = 0; this.roarT = 0; this.clawT = 0; this.breathT = 0; this.evolveGlow = 0;
    this.aimYaw = 0; this.aimPitch = 0; this.heads = []; this.mouths = [];
    const hide = hideTextures();
    const glow = new THREE.Color(this.bl.color);
    this.glowCol = glow; this.hotCol = new THREE.Color(this.bl.hot);
    this.skinMat = addRim(new THREE.MeshStandardMaterial({ map: hide.map, normalMap: hide.normal, normalScale: new THREE.Vector2(1.1, 1.1), vertexColors: true, roughness: 0.5, metalness: 0.15, emissive: glow, emissiveMap: hide.veins, emissiveIntensity: 0 }), glow, 0.55, 2.6);
    this.hornMat = addRim(new THREE.MeshStandardMaterial({ color: this.pal.horn, roughness: 0.45, metalness: 0.05, emissive: glow, emissiveIntensity: 0 }), glow, 0.25);
    this.toothMat = new THREE.MeshStandardMaterial({ color: 0xf0e6d0, roughness: 0.35 });
    this.crystalMat = new THREE.MeshStandardMaterial({ color: 0xbff4ff, roughness: 0.1, metalness: 0.2, emissive: 0x7fe0ff, emissiveIntensity: 1.6 });
    this.eyeMat = new THREE.MeshBasicMaterial({ color: this.hotCol.clone().multiplyScalar(2.2) });
    this.memMat = addRim(new THREE.MeshStandardMaterial({ map: membraneTex(), color: new THREE.Color(this.pal.skin).lerp(new THREE.Color(this.pal.belly), 0.45).multiplyScalar(1.5), side: THREE.DoubleSide, roughness: 0.7, emissive: glow, emissiveIntensity: 0.05 }), glow, 0.4, 2);
    this.boneMat = addRim(new THREE.MeshStandardMaterial({ color: new THREE.Color(this.pal.skin).lerp(new THREE.Color(this.pal.belly), 0.3).multiplyScalar(1.4), roughness: 0.55, map: hide.map }), glow, 0.45);
    this.plateMat = addRim(new THREE.MeshStandardMaterial({ color: 0x46464e, roughness: 0.38, metalness: 0.8, emissive: glow, emissiveIntensity: 0 }), glow, 0.2);
    this.spineMat = addRim(new THREE.MeshStandardMaterial({ color: this.pal.horn, roughness: 0.5, emissive: glow, emissiveIntensity: 0 }), glow, 0.3);
    this.gemMat = new THREE.MeshStandardMaterial({ color: 0xffd25a, metalness: 0.9, roughness: 0.2, emissive: 0xffa020, emissiveIntensity: 0.9 });
    this.edgeMat = new THREE.MeshBasicMaterial({ color: glow.clone().multiplyScalar(2.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.frillMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.pal.skin).multiplyScalar(1.6), emissive: glow, emissiveIntensity: 0.6, side: THREE.DoubleSide, roughness: 0.6 });
    this.skinC = new THREE.Color(this.pal.skin); this.bellyC = new THREE.Color(this.pal.belly);
    this.skinMat2 = addRim(new THREE.MeshStandardMaterial({ color: this.skinC.clone().multiplyScalar(1.3), roughness: 0.6, map: hide.map }), glow, 0.4);

    // main body chain
    this.N = NT + NB + NN;
    this.C = []; this.rx = new Float32Array(this.N); this.ry = new Float32Array(this.N); this.yo = new Float32Array(this.N);
    for (let i = 0; i < this.N; i++) this.C.push(new V3());
    this.loft = new Loft(this.N, 14, this.skinMat); this.body.add(this.loft.mesh);
    // spines + plates (instanced, re-posed every frame)
    const sg = new THREE.ConeGeometry(0.5, 1, 5); sg.translate(0, 0.5, 0);
    this.spines = new THREE.InstancedMesh(sg, this.spineMat, 40); this.spines.frustumCulled = false; this.spines.castShadow = true; this.body.add(this.spines);
    const pg = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, 1.0); pg.scale(1, 0.45, 1);
    this.plates = new THREE.InstancedMesh(pg, this.plateMat, 24); this.plates.frustumCulled = false; this.plates.count = 0; this.body.add(this.plates);
    // glows
    const gs = (col, o) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: col, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending })); return s; };
    this.chestGlow = gs(glow, 0); this.chestGlow.position.set(0, -0.35, 1.1); this.body.add(this.chestGlow);
    this.throatGlow = gs(glow, 0); this.body.add(this.throatGlow);
    this.auraGlow = gs(glow, 0); this.auraGlow.scale.setScalar(9); this.body.add(this.auraGlow);
    this.buildWings(); this.buildLegs();
    this.tailTip = new THREE.Group(); this.body.add(this.tailTip);
    this.hydraLofts = [];
    this.setGrowth(0, {});
  }

  // ---------- wings ----------
  buildWings() {
    const boneGeo = (r0, r1) => { const g = new THREE.CylinderGeometry(r1, r0, 1, 6); g.rotateZ(-Math.PI / 2); g.translate(0.5, 0, 0); return g; };
    this.wings = [-1, 1].map((side) => {
      const W = { side };
      W.base = new THREE.Group(); W.base.position.set(0.42 * side, 0.45, 0.8); if (side < 0) W.base.rotation.y = Math.PI; this.body.add(W.base);
      W.sh = new THREE.Object3D(); W.base.add(W.sh);
      W.hum = new THREE.Mesh(boneGeo(0.16, 0.11), this.boneMat); W.sh.add(W.hum);
      W.el = new THREE.Object3D(); W.sh.add(W.el);
      W.fore = new THREE.Mesh(boneGeo(0.11, 0.08), this.boneMat); W.el.add(W.fore);
      W.wr = new THREE.Object3D(); W.el.add(W.wr);
      W.thumb = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 5), this.hornMat); W.thumb.rotation.z = -1.2; W.thumb.position.set(0.05, 0.12, 0.05); W.wr.add(W.thumb);
      W.fingers = [0, 1, 2].map(() => { const f = new THREE.Object3D(); W.wr.add(f); const m = new THREE.Mesh(boneGeo(0.07, 0.025), this.boneMat); f.add(m); const tip = new THREE.Object3D(); f.add(tip); const mid = new THREE.Object3D(); f.add(mid); return { f, m, tip, mid }; });
      // membrane: 11 verts, 9 tris (fan from wrist)
      const g = new THREE.BufferGeometry(); W.mp = new Float32Array(11 * 3);
      g.setAttribute('position', new THREE.BufferAttribute(W.mp, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0.3, 0.15, 1, 0.05, 0.85, 0.42, 0.95, 0.62, 0.72, 0.75, 0.78, 0.98, 0.5, 0.9, 0.18, 1, 0.05, 0.62, 0.15, 0.2, 0, 0.1]), 2));
      g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7, 0, 7, 8, 0, 8, 9, 9, 8, 10]);
      W.mem = new THREE.Mesh(g, this.memMat); W.mem.frustumCulled = false; W.mem.castShadow = true; this.body.add(W.mem);
      // glowing trailing edge ribbon (Vast Wings / Tyrant)
      const eg = new THREE.BufferGeometry(); W.ep = new Float32Array(7 * 2 * 3);
      eg.setAttribute('position', new THREE.BufferAttribute(W.ep, 3).setUsage(THREE.DynamicDrawUsage));
      const ei = []; for (let k = 0; k < 6; k++) { const a = k * 2; ei.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } eg.setIndex(ei);
      W.edge = new THREE.Mesh(eg, this.edgeMat); W.edge.frustumCulled = false; this.body.add(W.edge);
      W.pts = Array.from({ length: 11 }, () => new V3());
      return W;
    });
  }

  buildLegs() {
    const limb = (r0, r1, len) => { const g = new THREE.CapsuleGeometry((r0 + r1) / 2, len, 3, 6); g.translate(0, -len / 2, 0); return g; };
    this.legs = [];
    [[1, 1.0, 0.13, 0.42], [-1, 1.0, 0.13, 0.42], [1, -1.15, 0.2, 0.5], [-1, -1.15, 0.2, 0.5]].forEach(([side, z, r, len], i) => {
      const hip = new THREE.Group(); hip.position.set(0.38 * side, -0.32, z); this.body.add(hip);
      const up = new THREE.Mesh(limb(r, r * 0.8, len), this.skinMat2); hip.add(up);
      const knee = new THREE.Group(); knee.position.y = -len - r * 0.4; hip.add(knee);
      const lo = new THREE.Mesh(limb(r * 0.75, r * 0.55, len * 0.85), this.skinMat2); knee.add(lo);
      const foot = new THREE.Group(); foot.position.y = -len * 0.85 - r * 0.3; knee.add(foot);
      const claws = [];
      for (let k = -1; k <= 1; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.28, 5), this.hornMat); c.position.set(k * 0.07, -0.02, 0.1); c.rotation.x = 1.9; foot.add(c); claws.push(c); }
      this.legs.push({ hip, knee, foot, claws, front: i < 2, side });
    });
  }

  // ---------- growth / upgrades ----------
  // g: continuous stage value 0..4. levels: map of upgrade levels.
  setGrowth(g, levels) {
    this.growth = g; if (levels) this.levels = { ...levels };
    const si = Math.floor(g + 1e-4), L = this.levels;
    const sig = si + '|' + ['horns', 'hoard', 'roar', 'eyes', 'glass', 'hydra', 'tail', 'iron', 'spines', 'claws'].map((k) => L[k] || 0).join(',');
    if (sig !== this.sig) { this.sig = sig; this.stageI = si; this.rebuild(); }
  }

  rebuild() {
    const si = this.stageI, L = this.levels;
    for (const h of this.heads) { h.pivot.parent.remove(h.pivot); h.dispose(); }
    for (const l of this.hydraLofts) { this.body.remove(l.mesh); l.geo.dispose(); }
    this.heads = []; this.hydraLofts = []; this.mouths = [];
    const nh = 1 + (L.hydra || 0);
    for (let i = 0; i < nh; i++) {
      const h = this.buildHead(si, L, i === 0 ? 1 : 0.74); this.body.add(h.pivot); this.heads.push(h); this.mouths.push(h.mouth);
      if (i > 0) { const lf = new Loft(7, 10, this.skinMat); this.body.add(lf.mesh); lf.C = Array.from({ length: 7 }, () => new V3()); lf.rx = new Float32Array(7); lf.ry = new Float32Array(7); lf.yo = new Float32Array(7); lf.side = i === 1 ? 1 : -1; this.hydraLofts.push(lf); }
    }
    // tail tip: spade, or a spiked mace with the Mace Tail upgrade
    this.tailTip.clear();
    const tl = L.tail || 0;
    if (tl > 0) {
      const r = 0.2 + tl * 0.05; const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), this.plateMat); this.tailTip.add(ball);
      const sp = new THREE.ConeGeometry(r * 0.32, r * 1.3, 5); sp.translate(0, r * 0.65 + r * 0.5, 0);
      const ico = new THREE.IcosahedronGeometry(1, 0), pa = ico.attributes.position;
      for (let k = 0; k < pa.count; k += 3) { const m = new THREE.Mesh(sp, this.hornMat); _a.fromBufferAttribute(pa, k).normalize(); m.quaternion.setFromUnitVectors(UP, _a); this.tailTip.add(m); }
      if (tl >= 3) { const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: this.glowCol, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })); gl.scale.setScalar(r * 5); this.tailTip.add(gl); }
    } else {
      const sp = new THREE.OctahedronGeometry(0.32, 0); sp.scale(0.9, 0.22, 1.3); const m = new THREE.Mesh(sp, this.skinMat2); m.position.z = -0.2; this.tailTip.add(m);
    }
    // claws grow
    const cl = L.claws || 0, cs = 1 + si * 0.15 + cl * 0.3;
    for (const lg of this.legs) for (const c of lg.claws) c.scale.set(cs, cs * (1 + cl * 0.15), cs);
    this.hornMat.emissiveIntensity = cl >= 2 || (L.horns || 0) >= 5 ? 0.9 : 0;
  }

  buildHead(si, L, sc) {
    const juv = clamp(1 - si / 3, 0, 1);
    const pivot = new THREE.Group(); const head = new THREE.Group(); pivot.add(head);
    const disp = [];
    const keep = (g) => { disp.push(g); return g; };
    const add = (geo, mat, parent = head) => { const m = new THREE.Mesh(keep(geo), mat); m.castShadow = true; parent.add(m); return m; };
    // skull loft (static)
    const sk = 1 - 0.28 * juv, cr = 1 + 0.28 * juv;
    const prof = [[-0.36, 0.3, 0.3, 0.04], [-0.12, 0.42 * cr, 0.4 * cr, 0.1], [0.2 * sk, 0.4, 0.33, 0.07], [0.5 * sk, 0.29, 0.23, 0.0], [0.82 * sk, 0.23, 0.17, -0.03], [1.04 * sk, 0.19, 0.14, -0.04], [1.16 * sk, 0.07, 0.06, -0.05]];
    const skull = new Loft(prof.length, 12, this.skinMat), C = prof.map((p) => new V3(0, 0, p[0]));
    skull.update(C, prof.map((p) => p[1]), prof.map((p) => p[2]), prof.map((p) => p[3]), this.skinC, this.bellyC, 1.5);
    skull.mesh.frustumCulled = true; head.add(skull.mesh); disp.push(skull.geo);
    // jaw (hinged)
    const jaw = new THREE.Group(); jaw.position.set(0, -0.1, -0.12); head.add(jaw);
    const jp = [[0, 0.3, 0.1, -0.02], [0.35 * sk, 0.26, 0.09, -0.04], [0.75 * sk, 0.19, 0.07, -0.04], [1.05 * sk, 0.12, 0.05, -0.03], [1.12 * sk, 0.04, 0.03, -0.03]];
    const jl = new Loft(jp.length, 10, this.skinMat), JC = jp.map((p) => new V3(0, -0.06, p[0]));
    jl.update(JC, jp.map((p) => p[1]), jp.map((p) => p[2]), jp.map((p) => p[3]), this.bellyC, this.bellyC, 1.5);
    jaw.add(jl.mesh); disp.push(jl.geo);
    // teeth
    const tMat = L.glass ? this.crystalMat : this.toothMat;
    const nT = 3 + si, tg = keep(new THREE.ConeGeometry(0.03 + si * 0.004, 0.12 + si * 0.025 + (L.glass ? 0.06 : 0), 4));
    for (let k = 0; k < nT; k++) for (const s of [-1, 1]) {
      const z = 0.35 * sk + (k / Math.max(1, nT - 1)) * 0.65 * sk, rr = lerp(0.28, 0.17, k / nT);
      const t1 = new THREE.Mesh(tg, tMat); t1.position.set(s * rr * 0.85, -0.08, z); t1.rotation.x = Math.PI; head.add(t1);
      const t2 = new THREE.Mesh(tg, tMat); t2.position.set(s * rr * 0.72, 0.0, z - 0.06); jaw.add(t2);
    }
    if (L.glass) { const fg = keep(new THREE.ConeGeometry(0.06, 0.4, 5)); for (const s of [-1, 1]) { const f = new THREE.Mesh(fg, this.crystalMat); f.position.set(s * 0.17, -0.2, 0.95 * sk); f.rotation.x = Math.PI; head.add(f); } }
    // eyes + brows
    const eyeR = 0.075 + juv * 0.05, eg = keep(new THREE.SphereGeometry(eyeR, 10, 8)), el = L.eyes || 0;
    const eyes = [];
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(eg, this.eyeMat); e.position.set(s * 0.29 * (1 + juv * 0.1), 0.14, 0.18 * sk); e.scale.set(1, 0.75, 1.25); head.add(e);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: this.hotCol, transparent: true, opacity: 0.55 + el * 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
      gl.scale.setScalar(0.5 + si * 0.08 + el * 0.25); gl.position.copy(e.position); head.add(gl); eyes.push(gl);
      const brow = add(new THREE.BoxGeometry(0.18, 0.05, 0.3), this.skinMat2); brow.position.set(s * 0.27, 0.24, 0.16 * sk); brow.rotation.set(-0.2, s * 0.35, s * -0.35);
    }
    // horns: stage sets the base set, Warhorns lengthens and multiplies them
    const hl = L.horns || 0, lm = (1 + hl * 0.16) * (1 + 0.1 * juv);
    const horn = (base, dir1, dir2, len, r0) => {
      const p0 = new V3(...base), p1 = p0.clone().add(new V3(...dir1).multiplyScalar(len * 0.5)), p2 = p1.clone().add(new V3(...dir2).multiplyScalar(len * 0.5));
      const m = add(taperTube([p0, p1, p2], r0, 0.008, 8, 6), this.hornMat); return { m, p0 };
    };
    const mainLen = [0.22, 0.55, 0.95, 1.3, 1.65][si] * lm, mr = [0.06, 0.08, 0.1, 0.12, 0.14][si] * (1 + hl * 0.06);
    const hornBases = [];
    for (const s of [-1, 1]) {
      if (si >= 3) { // ram curl
        const p0 = new V3(s * 0.24, 0.28, -0.16), pts = [p0];
        for (let k = 1; k <= 6; k++) { const a = k / 6 * 3.6; pts.push(new V3(s * (0.24 + 0.18 * k / 6 * mainLen), 0.28 + Math.sin(a) * 0.32 * mainLen, -0.16 - (1 - Math.cos(a)) * 0.3 * mainLen + k * 0.02)); }
        add(taperTube(pts, mr, 0.01, 14, 7), this.hornMat);
        const st = horn([s * 0.2, 0.34, -0.22], [s * 0.15, 0.7, -0.7], [s * 0.05, 0.3, -0.95], mainLen * 0.95, mr * 0.8);
        hornBases.push(st.p0);
      } else {
        const h = horn([s * 0.22, 0.3, -0.16], [s * 0.25, 0.55, -0.8], [s * 0.1, 0.15, -1.0], mainLen, mr); hornBases.push(h.p0);
      }
      if (si >= 2) horn([s * 0.3, -0.06, -0.24], [s * 0.6, -0.1, -0.8], [s * 0.4, 0.1, -0.9], 0.35 * lm + si * 0.05, 0.04);
      if (si >= 3 || hl >= 2) horn([s * 0.22, 0.25, 0.2], [s * 0.2, 0.8, 0.2], [s * 0.1, 0.9, -0.4], 0.28 * lm, 0.035);
      if (hl >= 4) horn([s * 0.1, 0.36, -0.3], [s * 0.1, 0.9, -0.5], [s * 0.05, 0.3, -1], mainLen * 0.75, mr * 0.7);
    }
    if (si >= 3) horn([0, 0.08, 0.95 * sk], [0, 0.85, 0.5], [0, 0.95, -0.2], 0.25 * lm + 0.05 * si, 0.04);
    if (si >= 4) for (let k = 0; k < 5; k++) { const a = (k / 4 - 0.5) * 2.2; horn([Math.sin(a) * 0.2, 0.3 + Math.cos(a) * 0.05, -0.32], [Math.sin(a) * 0.5, 0.75, -0.6], [Math.sin(a) * 0.2, 0.4, -0.9], (0.7 + Math.cos(a) * 0.3) * lm, 0.05); }
    // gems (Hoard Hunger)
    const gl = L.hoard || 0;
    if (gl) { const gg = keep(new THREE.OctahedronGeometry(0.06 + gl * 0.015, 0)); hornBases.forEach((b) => { for (let k = 0; k < gl; k++) { const m = new THREE.Mesh(gg, this.gemMat); m.position.copy(b).add(new V3(Math.sign(b.x) * 0.04, 0.04 + k * 0.09, -0.02 - k * 0.08)); head.add(m); } }); const c = new THREE.Mesh(gg, this.gemMat); c.position.set(0, 0.36, 0.05); c.scale.setScalar(1.6); head.add(c); }
    // frill (Thunder Throat)
    const fl = L.roar || 0, frill = new THREE.Group(); frill.position.set(0, 0.02, -0.3); head.add(frill);
    if (fl > 0) {
      const R = 0.45 + fl * 0.2, n = 5 + fl * 2;
      const fm = new THREE.Mesh(keep(new THREE.CircleGeometry(R, 16, Math.PI * 0.05, Math.PI * 0.9)), this.frillMat); fm.rotation.y = Math.PI; frill.add(fm);
      const spg = keep(new THREE.ConeGeometry(0.035, R * 1.25, 4)); spg.translate(0, R * 0.62, 0);
      for (let k = 0; k < n; k++) { const a = (k / (n - 1) - 0.5) * Math.PI * 0.85; const m = new THREE.Mesh(spg, this.hornMat); m.rotation.z = a; frill.add(m); }
      frill.rotation.x = -0.5;
    }
    // mouth glow + breath origin
    const mouth = new THREE.Object3D(); mouth.position.set(0, -0.06, 1.25 * sk); head.add(mouth);
    const mg = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: this.glowCol, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); mg.scale.setScalar(1.2); mouth.add(mg);
    const hs = (1 + juv * 0.38) * sc; head.scale.setScalar(hs);
    return { pivot, head, jaw, mouth, mouthGlow: mg, eyes, frill, scale: sc, dispose: () => disp.forEach((g) => g.dispose()) };
  }

  // ---------- per-frame pose ----------
  // o: { flap 0..1, boost 0..1, bank -1..1, speed 0..1, breathing bool }
  update(dt, o = {}) {
    this.t += dt; const t = this.t, g = this.growth, L = this.levels, gi = clamp(g / 4, 0, 1), juv = clamp(1 - g / 3, 0, 1);
    const boost = o.boost || 0, bank = o.bank || 0;
    // proportions lerp continuously with growth
    const neckLen = lerp(1.25, 2.7, gi), tailLen = lerp(3.0, 7.2, gi) * (1 + (L.tail || 0) * 0.04);
    const bodyR = lerp(0.62, 0.58, gi) * (1 + (L.bulk || 0) * 0.03);
    const ws = lerp(0.6, 1.22, smooth(gi)) * (1 + (L.wings || 0) * 0.1);
    // flap
    const freq = lerp(2.3, 1.6, gi) * (1 + boost * 0.6) * (0.75 + (o.flap ?? 1) * 0.35);
    this.flapPh += dt * freq * Math.PI * 2;
    const amp = lerp(0.75, 0.6, gi) * (1 - boost * 0.45) * (0.55 + (o.flap ?? 1) * 0.45);
    const ph = this.flapPh, bob = -Math.sin(ph) * 0.09;
    this.body.position.y = bob;
    // body roll on bank
    this.body.rotation.z = -bank * 0.55; this.body.rotation.x = (o.pitch || 0) * 0.3;
    // ---- chain points: tail tip (0) .. body .. neck end
    const C = this.C, rx = this.rx, ry = this.ry, yo = this.yo;
    const tw = 2.4 * (1 + boost * 0.5);
    for (let i = 0; i < NT; i++) { // i=0 is tail tip
      const k = NT - i, f = k / NT; // f: 1 at tip
      const z = -1.5 - f * tailLen;
      const sway = Math.sin(t * tw - k * 0.5) * (0.12 + 0.55 * f * f) * (1 - boost * 0.6) + bank * f * f * 1.2;
      const lift = Math.sin(t * tw * 0.6 - k * 0.4) * 0.12 * f + f * f * (0.25 - boost * 0.15);
      C[i].set(sway, 0.05 + lift, z);
      const r = lerp(0.46, 0.035, Math.pow(f, 0.75)) * bodyR / 0.6; rx[i] = r; ry[i] = r * 1.05; yo[i] = 0;
    }
    const bprof = [0.78, 0.9, 0.98, 1.0, 0.96, 0.82];
    const breathe = 1 + Math.sin(t * 2.1) * 0.025;
    for (let b = 0; b < NB; b++) { const i = NT + b, z = -1.5 + (b / (NB - 1)) * 3.0; C[i].set(0, 0.05 + Math.sin(b * 0.6) * 0.04, z); rx[i] = bodyR * bprof[b] * breathe; ry[i] = bodyR * bprof[b] * 1.08 * breathe; yo[i] = 0; }
    // neck with aim bend
    const ay = clamp(this.aimYaw, -0.9, 0.9), ap = clamp(this.aimPitch, -0.7, 0.7);
    const roarK = this.roarT > 0 ? Math.sin(clamp(this.roarT / 0.9, 0, 1) * Math.PI) : 0;
    for (let n = 0; n < NN; n++) {
      const i = NT + NB + n, f = (n + 1) / NN;
      const z = 1.5 + neckLen * f * 0.92 - roarK * 0.2 * f;
      const y = 0.18 + neckLen * 0.55 * Math.sin(f * Math.PI * 0.62) * (1 - boost * 0.5) + ap * f * f * neckLen * 0.6 + roarK * 0.5 * f;
      const x = ay * f * f * neckLen * 0.7 + Math.sin(t * 1.3) * 0.06 * f;
      C[i].set(x, y, z); const r = lerp(0.48, 0.3, f) * bodyR / 0.6 * (1 + juv * 0.05); rx[i] = r; ry[i] = r * 1.05; yo[i] = 0;
    }
    this.loft.update(C, rx, ry, yo, this.skinC, this.bellyC, 1.1);
    // ---- heads
    const nEnd = this.N - 1, nPrev = this.N - 2;
    this.jaw = Math.max(this.jaw - dt * 3, 0);
    if (o.breathing) this.jaw = Math.min(0.42, this.jaw + dt * 8);
    const jawOpen = Math.max(this.jaw, roarK * 0.75);
    this.poseHead(this.heads[0], C[nEnd], _a.subVectors(C[nEnd], C[nPrev]).normalize(), ap, ay, jawOpen, t);
    for (let h = 1; h < this.heads.length; h++) {
      const lf = this.hydraLofts[h - 1], side = lf.side;
      for (let n = 0; n < 7; n++) {
        const f = n / 6, base = _b.set(side * 0.5, 0.25, 1.1);
        lf.C[n].set(base.x + side * f * neckLen * 0.45 + ay * f * f * 0.8 + Math.sin(t * 1.7 + side) * 0.08 * f, base.y + neckLen * 0.45 * Math.sin(f * Math.PI * 0.6) + ap * f * f * 0.8, base.z + f * neckLen * 0.75);
        const r = lerp(0.34, 0.22, f) * bodyR / 0.6; lf.rx[n] = r; lf.ry[n] = r * 1.05; lf.yo[n] = 0;
      }
      lf.update(lf.C, lf.rx, lf.ry, lf.yo, this.skinC, this.bellyC, 1.1);
      this.poseHead(this.heads[h], lf.C[6], _c.subVectors(lf.C[6], lf.C[5]).normalize(), ap, ay - side * 0.15, jawOpen, t + h);
    }
    // ---- spines along the back
    const sl = L.spines || 0;
    let si = 0; const spineSize = lerp(0.05, 0.5, smooth(gi)) * (1 + sl * 0.14);
    for (let i = 2; i < this.N - 1; i += (i < NT ? 2 : 1)) {
      const isNeck = i >= NT + NB, isTail = i < NT;
      if (g < 1.5 && isTail) continue;
      const f = isTail ? i / NT : isNeck ? 1 - (i - NT - NB) / NN * 0.5 : 1;
      const s = spineSize * f * (isNeck ? 0.8 : 1) * (g < 0.5 ? 0.6 : 1);
      if (s < 0.03) continue;
      const T = this.loft.T[i], U = this.loft.U[i];
      _a.copy(C[i]).addScaledVector(U, ry[i] * 0.92);
      _b.copy(U).addScaledVector(T, -0.45).normalize(); _q.setFromUnitVectors(UP, _b);
      _s.set(s * 0.45, s * (isTail ? 0.8 : 1.15), s * 0.45);
      _m.compose(_a, _q, _s); this.spines.setMatrixAt(si++, _m); if (si >= 40) break;
    }
    this.spines.count = si; this.spines.instanceMatrix.needsUpdate = true;
    this.spineMat.emissiveIntensity = sl ? 0.4 + sl * 0.35 + Math.sin(t * 4) * 0.2 : (g >= 3.9 ? 0.5 : 0);
    // ---- iron plates
    const il = L.iron || 0; let pi = 0;
    if (il) {
      const put = (i, side, scl) => {
        const T = this.loft.T[i], U = this.loft.U[i], S = this.loft.S[i];
        _a.copy(C[i]).addScaledVector(U, ry[i] * (side ? 0.55 : 0.82)).addScaledVector(S, side * rx[i] * 0.72);
        _b.copy(U).addScaledVector(S, side * 0.9).normalize(); _q.setFromUnitVectors(UP, _b);
        _s.set(rx[i] * 0.95 * scl, rx[i] * 0.9 * scl, rx[i] * 1.1 * scl); _m.compose(_a, _q, _s); this.plates.setMatrixAt(pi++, _m);
      };
      for (let b = 0; b < NB && pi < 24; b++) put(NT + b, 0, 1);
      if (il >= 2) for (let n = 0; n < 5; n++) put(NT + NB + n, 0, 0.9);
      if (il >= 3) for (let b = 1; b < NB - 1; b++) { put(NT + b, 1, 0.8); put(NT + b, -1, 0.8); }
      if (il >= 4) for (let k = NT - 2; k > NT - 7; k--) put(k, 0, 0.9);
    }
    this.plates.count = Math.min(pi, 24); this.plates.instanceMatrix.needsUpdate = true;
    this.plateMat.emissiveIntensity = il >= 5 ? 0.25 + Math.sin(t * 3) * 0.1 : 0;
    // ---- tail tip
    _a.subVectors(C[0], C[1]).normalize(); this.tailTip.position.copy(C[0]); this.tailTip.quaternion.setFromUnitVectors(_b.set(0, 0, -1), _a);
    const tts = lerp(0.6, 1.1, gi); this.tailTip.scale.setScalar(tts);
    // ---- wings
    const wr = (this.wings[0].base.position.z = 0.8, this.wings[1].base.position.z = 0.8);
    for (const W of this.wings) this.poseWing(W, ws, ph, amp, boost, gi, wr);
    // ---- legs: tucked in flight, forelegs rake forward on claw
    const ck = this.clawT > 0 ? Math.sin(clamp(1 - this.clawT / 0.45, 0, 1) * Math.PI) : 0;
    for (const lg of this.legs) {
      if (lg.front) { lg.hip.rotation.x = 0.9 - ck * 2.2; lg.knee.rotation.x = -1.3 + ck * 1.1; }
      else { lg.hip.rotation.x = 1.35 + Math.sin(ph) * 0.05; lg.knee.rotation.x = -0.9; }
      lg.hip.rotation.z = lg.side * 0.15;
    }
    // ---- glows
    const fu = L.furnace || 0, vn = L.veins || 0;
    const fire = (o.breathing ? 1 : 0);
    this.breathT = damp1(this.breathT, fire, 10, dt);
    this.chestGlow.material.opacity = clamp(fu * 0.16 + (g >= 3 ? 0.15 : 0) + this.breathT * 0.25 + Math.sin(t * 5) * 0.04 * fu, 0, 0.95);
    this.chestGlow.scale.setScalar(1.4 + fu * 0.35);
    _a.copy(C[NT + NB + 3]).add(_b.set(0, -0.25, 0)); this.throatGlow.position.copy(_a);
    this.throatGlow.material.opacity = clamp(this.breathT * 0.6 + fu * 0.08 + roarK * 0.6, 0, 1); this.throatGlow.scale.setScalar(1.0 + fu * 0.2);
    this.skinMat.emissiveIntensity = vn * 0.55 + (g >= 3 ? 0.25 : 0) + (vn ? Math.sin(t * 3.2) * 0.25 : 0) + this.evolveGlow * 2;
    this.memMat.emissiveIntensity = 0.04 + this.evolveGlow * 1.5 + (L.wake ? 0.15 : 0);
    this.auraGlow.material.opacity = (g >= 3.9 ? 0.18 + Math.sin(t * 2) * 0.05 : 0) + this.evolveGlow * 0.6;
    this.edgeMat.opacity = clamp((L.wings || 0) * 0.22 + (g >= 3.9 ? 0.35 : 0), 0, 0.9) * (0.8 + Math.sin(t * 6) * 0.2);
    for (const h of this.heads) h.mouthGlow.material.opacity = clamp(this.breathT * 0.9 + roarK, 0, 1);
    this.evolveGlow = Math.max(0, this.evolveGlow - dt * 0.7);
    this.roarT = Math.max(0, this.roarT - dt); this.clawT = Math.max(0, this.clawT - dt);
  }

  poseHead(h, pos, dir, ap, ay, jawOpen, t) {
    h.pivot.position.copy(pos);
    _b.copy(dir); _b.x += ay * 0.5; _b.y += ap * 0.4 - 0.25; _b.normalize();
    const R = _c.crossVectors(UP, _b).normalize(), U = _a.crossVectors(_b, R);
    _m.makeBasis(R, U, _b); h.pivot.quaternion.setFromRotationMatrix(_m);
    h.jaw.rotation.x = jawOpen + Math.sin(t * 1.1) * 0.02;
    if (h.frill.children.length) { const fl = 1 + (this.roarT > 0 ? 0.5 : 0); h.frill.scale.setScalar(damp1(h.frill.scale.x, fl, 10, 0.016)); }
  }

  poseWing(W, ws, ph, amp, boost, gi, _) {
    const lag = (d) => Math.sin(ph - d);
    const flap = amp * Math.sin(ph) + 0.12;
    const sd = W.side;
    W.sh.rotation.set(0, (0.42 + boost * 0.7) * sd, flap);
    const bt = 1 + gi * 0.15; W.hum.scale.set(1.05 * ws, bt, bt); W.el.position.set(1.05 * ws, 0, 0);
    W.el.rotation.set(0, (-1.0 + boost * 0.35) * sd, amp * 0.45 * lag(0.6));
    W.fore.scale.set(1.35 * ws, bt, bt); W.wr.position.set(1.35 * ws, 0, 0);
    W.wr.rotation.set(0, 0, amp * 0.35 * lag(1.1));
    const spread = 1 - boost * 0.55, fl = [2.7, 2.6, 2.2], fa = [0.45, 1.08, 1.78];
    W.fingers.forEach((F, k) => { F.f.rotation.set(0, (fa[k] * spread + 0.05 * k) * sd, -0.05 * k + amp * 0.25 * lag(1.4 + k * 0.2)); F.m.scale.set(fl[k] * ws, bt, bt); F.tip.position.set(fl[k] * ws, 0, 0); F.mid.position.set(fl[k] * ws * 0.5, 0, 0); });
    W.base.updateMatrixWorld(true);
    // membrane points in body space
    const inv = _m.copy(this.body.matrixWorld).invert();
    const P = W.pts, wp = (o, v) => v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
    wp(W.wr, P[0]); wp(W.fingers[0].tip, P[1]); wp(W.fingers[1].tip, P[3]); wp(W.fingers[2].tip, P[5]);
    P[7].set(W.side * 0.4, 0.22, -1.35); P[8].set(W.side * 0.5, 0.32, -0.3); wp(W.el, P[9]); wp(W.sh, P[10]);
    const scal = (out, a, b, k) => out.lerpVectors(a, b, 0.5).lerp(P[0], k);
    scal(P[2], P[1], P[3], 0.2); scal(P[4], P[3], P[5], 0.22); scal(P[6], P[5], P[7], 0.25);
    for (let k = 0; k < 11; k++) { W.mp[k * 3] = P[k].x; W.mp[k * 3 + 1] = P[k].y; W.mp[k * 3 + 2] = P[k].z; }
    W.mem.geometry.attributes.position.needsUpdate = true; W.mem.geometry.computeVertexNormals();
    // trailing-edge ribbon
    for (let k = 0; k < 7; k++) { const p = P[k + 1]; _a.copy(p).lerp(P[0], 0.07); W.ep.set([p.x, p.y, p.z, _a.x, _a.y, _a.z], k * 6); }
    W.edge.geometry.attributes.position.needsUpdate = true;
  }

  // Short white-hot flash on evolution.
  evolveFlash() { this.evolveGlow = 1.6; }
  roar() { this.roarT = 0.9; }
  claw() { this.clawT = 0.45; }
  tailWorld(out) { return out.copy(this.C[0]).applyMatrix4(this.body.matrixWorld); }
  dispose() {
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    [this.skinMat, this.hornMat, this.toothMat, this.crystalMat, this.eyeMat, this.memMat, this.boneMat, this.plateMat, this.spineMat, this.gemMat, this.edgeMat, this.frillMat, this.skinMat2].forEach((m) => m && m.dispose());
  }
}
function damp1(a, b, k, dt) { return a + (b - a) * (1 - Math.exp(-k * dt)); }
