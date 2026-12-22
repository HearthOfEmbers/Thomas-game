// Enemy models (merged, vertex-coloured, tier-dressed), enemy attack visuals, and enemy AI.
// Visual rule: enemies wear warm steel, gold and lantern light. Their ATTACKS are azure light ringed in red,
// so an attack never looks like the thing that threw it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { profile } from './sculpt.js';
import { glowTex, ringTex } from './tex.js';
import { ENEMY, TIERS } from './data.js';
import { clamp, lerp, rand, TAU } from './util.js';
import { COL } from './fx.js';

const V3 = THREE.Vector3;
const _v = new V3(), _v2 = new V3(), _v3 = new V3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V3();

// ---------- shared material: vertex colour + per-vertex emissive + rim ----------
// The hit flash is the uHit uniform: every enemy shares one program, and a flashing enemy just points its
// meshes at one of two shared materials whose uHit is set (full pop, then a softer tail). Nothing is cloned.
function makeMat(rimHex, hit = 0) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.25 });
  const rim = { value: new THREE.Color(rimHex) }, uHit = { value: hit }; m.userData.hit = uHit;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = rim; sh.uniforms.uHit = uHit;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float emis; varying float vEmis;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmis = emis;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vEmis; uniform vec3 uRim; uniform float uHit;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vEmis * 2.6 + uRim * pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.5);
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(3.2, 3.05, 2.9), uHit);`);
  };
  m.customProgramCacheKey = () => 'enemy';
  return m;
}
export const EMAT = { body: null, hit: null, frozen: null };
function mats() {
  if (!EMAT.body) {
    EMAT.body = makeMat(0x7a5a40); EMAT.hit = [makeMat(0xffffff, 1), makeMat(0xffe0c0, 0.42)];
    EMAT.frozen = new THREE.MeshStandardMaterial({ color: 0xdff8ff, roughness: 0.15, metalness: 0.3, emissive: 0x9fdcff, emissiveIntensity: 0.6 });
  }
  return EMAT;
}

// geometry builder: collect coloured primitives, merge once
class Kit {
  constructor() { this.parts = []; }
  add(geo, color, emis = 0, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const g = geo.clone(); _e.set(rx, ry, rz); _q.setFromEuler(_e); _s.set(sx, sy, sz); _m.compose(_v.set(x, y, z), _q, _s); g.applyMatrix4(_m);
    const n = g.attributes.position.count, c = new THREE.Color(color), cols = new Float32Array(n * 3), em = new Float32Array(n);
    for (let i = 0; i < n; i++) { cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; em[i] = emis; }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.setAttribute('emis', new THREE.BufferAttribute(em, 1));
    if (g.index) { this.parts.push(g.toNonIndexed()); } else this.parts.push(g);
    return this;
  }
  build() { const keep = ['position', 'normal', 'color', 'emis']; for (const p of this.parts) for (const k of Object.keys(p.attributes)) if (!keep.includes(k)) p.deleteAttribute(k); const g = mergeGeometries(this.parts); g.computeBoundingSphere(); return g; }
}
const P = {
  torso: profile([[0,.91,0,.301,.214],[0,1.18,0,.32,.22],[0,1.59,.03,.423,.256],[0,1.78,0,.461,.25],[0,1.961,0,.23,.202]]),
  hood: profile([[0,1.76,0,.441,.35],[0,2.05,0,.326,.32],[0,2.36,-.013,.291,.273],[0,2.49,-.151,.17],[0,2.61,-.35,0]]),
  cloak: profile([[0,.16,-.54,.63,.28],[0,.97,-.29,.443,.229],[0,1.77,-.16,.502,.193],[0,1.94,-.12,.258,.17]]),
  helm: profile([[0,1.96,0,.205,.237],[0,2.17,0,.29,.284],[0,2.34,0,.312,.316],[0,2.49,0,.246],[0,2.604,-.062,.088]]),
  pauldron: profile([[0,-.2,0,.24,.267],[0,-.132,0,.312,.319],[0,.08,0,.289,.31],[0,.22,0,.115,.138]]),
  cuirass: profile([[0,1.06,.21,0],[0,1.51,.239,.354,.092],[0,1.806,.19,.398,.103],[0,1.91,.173,.19,.064]],6),
  sleeve: profile([[0,.109,0,.115],[0,-.18,0,.146],[0,-.45,.037,.112],[0,-.737,.045,.085]]),
  quill: profile([[0,0,.17,.04,.02],[0,0,-.16,.245,.104],[.05,0,-.738,.183,.06],[.18,0,-1.56,0]],6),

  box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8), cone: new THREE.ConeGeometry(0.5, 1, 8), sph: new THREE.SphereGeometry(0.5, 10, 8),
  cone4: new THREE.ConeGeometry(0.5, 1, 4), tor: new THREE.TorusGeometry(0.5, 0.06, 6, 20), ico: new THREE.IcosahedronGeometry(0.5, 1), oct: new THREE.OctahedronGeometry(0.5, 0), cap: new THREE.CapsuleGeometry(0.5, 1, 3, 8),
};

const GEO = {};
const geoFor = (key, f) => GEO[key] || (GEO[key] = f());

// humanoid body by tier: rags -> leather -> plate -> gilded -> radiant
function humanoid(K, T, opts = {}) {
  const t = T.id, cloth = T.cloth, metal = T.metal, trim = T.trim, skin = 0x9a7a62, e = t >= 4 ? 0.35 : 0;
  const robe = opts.robe;
  if (robe) K.add(P.cone, cloth, 0, 0, 0.85, 0, 0, 0, 0, 1.1, 1.7, 1.1);
  else { for (const s of [-1, 1]) { K.add(P.box, t >= 3 ? metal : 0x2a221c, 0, s * 0.19, 0.5, 0, 0, 0, 0, 0.26, 1.0, 0.3); K.add(P.box, t >= 3 ? trim : 0x1a1410, 0, s * 0.19, 0.06, 0.06, 0, 0, 0, 0.3, 0.14, 0.42); } }
  K.add(P.torso, t >= 3 ? metal : cloth, e * .3);
  if (t >= 3) {
    K.add(P.cuirass, metal, e*.2);
    K.add(P.oct, trim, .36, 0,1.56,.343,0,0,0,.216,.482,.093);
  }
  if (t >= 2) K.add(P.box, t >= 3 ? cloth : 0x4a3420, 0, 0, 1.3, 0.24, 0, 0, 0, 0.5, 1.05, 0.04); // tabard / jerkin
  if (t >= 4) K.add(P.box, trim, 0.7, 0, 1.3, 0.27, 0, 0, 0, 0.12, 0.9, 0.02); // glowing sigil stripe
  K.add(P.box, t >= 2 ? 0x3a2a1a : 0x2a2018, 0, 0, 1.0, 0, 0, 0, 0, 0.8, 0.12, 0.5); // belt
  if (t >= 3) for (const s of [-1, 1]) {
    K.add(P.pauldron, metal, e*.2, s*.497,1.811,0,0,0,-s*.32);
    K.add(P.tor, trim, e, s*.541,1.69,0,Math.PI/2,0,0,.618,.64,.49);
  }
  if (t >= 4) K.add(P.cloak, cloth);
  // head + helm
  K.add(P.sph, skin, 0, 0, 2.18, 0, 0, 0, 0, 0.46);
  if (t === 1) K.add(P.hood, cloth).add(P.sph,0x27171a,0,0,2.136,.216,0,0,0,.442,.437,.302);
  if (t === 2) K.add(P.sph, metal, 0, 0, 2.28, 0, 0, 0, 0, 0.52, 0.32, 0.52); // iron cap
  if (t >= 3) { K.add(P.helm, metal, e * 0.3).add(P.oct,trim,e,0,2.32,.309,0,0,0,.079,.553,.083); K.add(P.box, T.glow, t >= 4 ? 1.6 : 0.8, 0, 2.24, 0.297, 0, 0, 0, 0.36, 0.06, 0.04); }
  if (t === 3) K.add(P.cone, 0xb01828, 0, 0, 2.7, -0.05, -0.3, 0, 0, 0.18, 0.5, 0.18); // plume
  if (t >= 4) for (const s of [-1, 1]) K.add(P.cone4, trim, 0.6, s * 0.3, 2.6, -0.05, 0, 0, -s * 0.7, 0.14, 0.5, 0.05); // wings on helm
  if (t >= 4) K.add(P.cyl, T.glow, 0.9, 0, 2.3, -0.3, Math.PI / 2, 0, 0, 0.9, 0.04, 0.9); // sun disk
  if (t >= 5) K.add(P.tor, 0xfff2c0, 1.8, 0, 2.95, 0, Math.PI / 2, 0, 0, 1.0, 1.0, 1.0); // halo
}

function bodyGeo(type, tier) {
  return geoFor(type + '|' + tier, () => {
    const T = TIERS[tier - 1], K = new Kit(), t = T.id;
    switch (type) {
      case 'villager': {
        const c = [0x3a2e28, 0x2a3038, 0x40302a, 0x30283a][tier % 4];
        for (const s of [-1, 1]) K.add(P.box, 0x221a14, 0, s * 0.18, 0.45, 0, 0, 0, 0, 0.24, 0.9, 0.26);
        K.add(P.cloak,c).add(P.torso,c).add(P.hood,0x584437);
        K.add(P.sph,0x20161a,0,0,2.125,.21,0,0,0,.417,.453,.305);
        break;
      }
      case 'priest': humanoid(K, T, { robe: true }); break;
      case 'mortar': {
        humanoid(K, T);
        K.add(P.cyl, t >= 3 ? 0x4a4a52 : 0x3a2a1a, 0, 0, 0.6, 1.1, 0.9, 0, 0, 0.9, 1.6, 0.9).add(P.cyl, 0x161212, 0, 0, 1.25, 1.65, 0.9, 0, 0, 0.6, 0.1, 0.6);
        for (const s of [-1, 1]) K.add(P.cyl, 0x2a1c14, 0, s * 0.6, 0.4, 1.0, 0, 0, Math.PI / 2, 0.8, 0.12, 0.8);
        if (t >= 4) K.add(P.tor, T.trim, 0.7, 0, 0.95, 1.38, 0.9, 0, 0, 1.0);
        break;
      }
      case 'shield': {
        humanoid(K, T);
        const sh = t >= 4 ? T.metal : t >= 3 ? 0x7a7a84 : 0x4a3424;
        K.add(P.box, sh, t >= 4 ? 0.2 : 0, -0.55, 1.3, 0.45, 0, 0.25, 0, 1.3, 2.2, 0.14);
        K.add(P.box, T.trim, t >= 4 ? 1.2 : 0.2, -0.55, 1.3, 0.53, 0, 0.25, 0, 0.18, 1.8, 0.04).add(P.box, T.trim, t >= 4 ? 1.2 : 0.2, -0.55, 1.6, 0.53, 0, 0.25, 0, 1.0, 0.18, 0.04);
        break;
      }
      case 'wisp': {
        K.add(P.ico, 0xfff0c8, 1.4, 0, 0, 0, 0, 0, 0, 1.6);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; K.add(P.cone4, T.glow, 0.9, Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9, Math.PI / 2, 0, -a + Math.PI / 2, 0.3, 0.9 + t * 0.12, 0.3); }
        if (t >= 3) K.add(P.tor, T.trim, 1.2, 0, 0, 0, Math.PI / 2, 0, 0, 2.6);
        break;
      }
      case 'hawk': {
        K.add(P.cap, t >= 4 ? 0xe8dcc0 : 0x6a5038, 0, 0, 0, 0, Math.PI / 2, 0, 0, 0.7, 0.9, 0.7);
        K.add(P.cone, 0xc8a040, 0, 0, 0.1, 1.0, Math.PI / 2, 0, 0, 0.3, 0.6, 0.3); // beak
        K.add(P.box, t >= 4 ? 0xe8dcc0 : 0x4a3828, 0, 0, 0, -1.2, 0, 0, 0, 0.9, 0.08, 0.8); // tail
        const R = new Kit(); humanoid(R, T); const rider = R.build(); rider.scale(0.55, 0.55, 0.55); rider.translate(0, 0.25, -0.1);
        const g = K.build(); return mergeGeometries([g, rider]);
      }
      case 'tower': {
        K.add(P.cyl, 0x4a4750, 0, 0, 7, 0, 0, 0, 0, 5.2, 14, 5.2).add(P.cyl, 0x3a3842, 0, 0, 14.6, 0, 0, 0, 0, 6.6, 1.6, 6.6);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; K.add(P.box, 0x3a3842, 0, Math.cos(a) * 3, 15.8, Math.sin(a) * 3, 0, -a, 0, 1.2, 1.6, 1.0); }
        K.add(P.box, T.glow, 0.8, 0, 9, 2.6, 0, 0, 0, 0.6, 2.2, 0.1);
        if (t >= 3) K.add(P.cyl, T.trim, 0.3, 0, 13.6, 0, 0, 0, 0, 5.6, 0.5, 5.6);
        if (t >= 4) for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; K.add(P.cone4, T.trim, 1.0, Math.cos(a) * 3.5, 18, Math.sin(a) * 3.5, 0, 0, 0, 0.7, 3.2, 0.7); }
        break;
      }
      case 'ballista': {
        K.add(P.box, 0x3a2618, 0, 0, 0.8, 0, 0, 0, 0, 2.4, 0.5, 3.6);
        for (const s of [-1, 1]) for (const z of [-1.2, 1.2]) K.add(P.cyl, 0x2a1a10, 0, s * 1.3, 0.6, z, 0, 0, Math.PI / 2, 1.1, 0.2, 1.1);
        K.add(P.box, 0x4a3020, 0, 0, 1.4, 0, 0, 0, 0, 0.5, 1.2, 0.5);
        if (t >= 3) K.add(P.box, T.metal, 0.1, 0, 1.08, 0, 0, 0, 0, 2.5, 0.1, 3.7);
        break;
      }
      case 'heart': {
        K.add(P.oct, 0xffe6a0, 1.5, 0, 0, 0, 0, 0, 0, 3.6, 5.6, 3.6);
        for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; K.add(P.box, 0x6a5a3a, 0.1, Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6, 0, -a, 0, 0.25, 7, 0.25); }
        K.add(P.tor, 0xb09040, 0.2, 0, 3.4, 0, Math.PI / 2, 0, 0, 5.6).add(P.tor, 0xb09040, 0.2, 0, -3.4, 0, Math.PI / 2, 0, 0, 5.6);
        break;
      }
      default: humanoid(K, T);
    }
    return K.build();
  });
}

// the weapon arm (pivot at the shoulder) so wind-ups are visible
function armGeo(type, tier) {
  return geoFor('arm|' + type + '|' + tier, () => {
    const T = TIERS[tier - 1], K = new Kit(), t = T.id, wood = 0x4a3020;
    K.add(P.sleeve, t >= 3 ? T.metal : T.cloth);
    switch (type) {
      case 'villager': K.add(P.cyl, wood, 0, 0, -0.75, 0.2, 0, 0, 0, 0.06, 0.6, 0.06).add(P.sph, 0xffb050, 2.2, 0, -1.05, 0.25, 0, 0, 0, 0.3); break;
      case 'spear': K.add(P.cyl, wood, 0, 0, -0.7, 0, Math.PI / 2, 0, 0, 0.08, 3.2, 0.08).add(P.cone, t >= 3 ? 0xd0d0d8 : 0x8a8a8a, t >= 4 ? 1.0 : 0, 0, -0.7, 1.8, Math.PI / 2, 0, 0, 0.18, 0.5, 0.18); break;
      case 'archer': K.add(P.box, wood, 0, 0, -0.7, 0.35, 0, 0, 0, 0.12, 0.12, 0.9).add(P.box, t >= 3 ? T.metal : 0x5a4030, t >= 4 ? 0.6 : 0, 0, -0.7, 0.7, 0, 0, 0, 1.1, 0.08, 0.08); break;
      case 'shield': K.add(P.cyl, wood, 0, 0, -0.8, 0.1, 0, 0, 0, 0.08, 1.0, 0.08).add(P.sph, t >= 4 ? T.trim : 0x6a6a72, t >= 4 ? 0.8 : 0, 0, -1.35, 0.1, 0, 0, 0, 0.42); break;
      case 'priest': K.add(P.cyl, 0xc8b070, 0.2, 0, -0.4, 0.2, 0, 0, 0, 0.06, 2.4, 0.06).add(P.tor, T.glow, 1.8, 0, 0.85, 0.2, 0, 0, 0, 0.6).add(P.sph, 0xfff0c0, 2.2, 0, 0.85, 0.2, 0, 0, 0, 0.22); break;
      case 'ballista': K.parts.length = 0; K.add(P.box, wood, 0, 0, 0, 0, 0, 0, 0, 0.4, 0.4, 3.2).add(P.box, 0x2a1a10, 0, 0, 0, 1.2, 0, 0, 0, 3.6, 0.2, 0.2).add(P.cone, 0x9a9aa4, 0, 0, 0, 2.0, Math.PI / 2, 0, 0, 0.35, 0.8, 0.35); break;
      case 'tower': K.parts.length = 0; K.add(P.sph, 0xffe7a0, 1.8, 0, 0, 0, 0, 0, 0, 3.2).add(P.tor, 0x5a5048, 0, 0, 0, 0, 0, 0, 0, 4.2); break;
      case 'hawk':
        K.parts.length = 0;
        for (let i=0;i<9;i++) {
          const u=i/8;
          K.add(P.quill,t>=4 ? T.trim : i%2 ? 0x705035 : 0x48352a,t>=4 ? .4 : 0,
            i*.4,Math.sin(u*3.14)*.28,.25,0,-u*1.12,0,1.3,1,1+u*.33);
        }
        break;
      default: break;
    }
    return K.build();
  });
}

// ---------- enemy factory ----------
export function buildEnemy(type, tier, elite) {
  const M = mats(); const g = new THREE.Group();
  const body = new THREE.Mesh(bodyGeo(type, tier), M.body); body.castShadow = true; g.add(body);
  const parts = { body, meshes: [body] };
  if (['villager', 'spear', 'archer', 'shield', 'priest'].includes(type)) {
    const arm = new THREE.Group(); arm.position.set(type === 'shield' ? 0.5 : 0.48, 1.85, 0); g.add(arm);
    const am = new THREE.Mesh(armGeo(type, tier), M.body); arm.add(am); parts.arm = arm; parts.meshes.push(am);
  } else if (type === 'hawk') {
    for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(0.3 * s, 0.1, 0.1); w.scale.x = s; g.add(w); const wm = new THREE.Mesh(armGeo('hawk', tier), M.body); w.add(wm); parts.meshes.push(wm); (parts.wings || (parts.wings = [])).push(w); }
  } else if (type === 'tower') {
    const lens = new THREE.Group(); lens.position.y = 17.6; g.add(lens); const lm = new THREE.Mesh(armGeo('tower', tier), M.body); lens.add(lm); parts.lens = lens; parts.meshes.push(lm);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffd890, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })); gl.scale.setScalar(10); lens.add(gl); parts.glow = gl;
  } else if (type === 'ballista') {
    const top = new THREE.Group(); top.position.y = 2.1; g.add(top); const tm = new THREE.Mesh(armGeo('ballista', tier), M.body); top.add(tm); parts.top = top; parts.meshes.push(tm);
  }
  if (type === 'wisp' || type === 'heart' || elite || tier >= 5) {
    const col = type === 'heart' ? 0xffcf70 : elite ? 0xffc040 : TIERS[tier - 1].glow;
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: col, transparent: true, opacity: type === 'heart' ? 0.9 : type === 'wisp' || elite ? 0.55 : 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    gl.scale.setScalar(type === 'heart' ? 34 : type === 'wisp' ? 6 : elite ? 5.5 : 4.2); gl.position.y = type === 'wisp' || type === 'heart' ? 0 : 1.6; g.add(gl); parts.aura = gl;
  }
  if (type === 'villager' || tier <= 2 && ['spear', 'archer'].includes(type)) {
    // carried lantern light (warm, never azure)
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffa040, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })); gl.scale.setScalar(2.4); gl.position.set(0.5, 0.9, 0.3); g.add(gl);
  }
  return { g, parts };
}
export const setEnemyMat = (e, mat) => { for (const m of e.parts.meshes) m.material = mat; };

// ---------- enemy attacks (pooled visuals) ----------
// Every enemy projectile: white-hot core, azure glow, and a spinning red ring.
export class Shots {
  constructor(scene) {
    this.scene = scene; this.list = []; this.pool = {};
    this.glowMat = new THREE.SpriteMaterial({ map: glowTex(), color: new THREE.Color(0x2f8fff), transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    this.ringMat = new THREE.SpriteMaterial({ map: ringTex(), color: COL.danger, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
    this.coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9fdcff).multiplyScalar(1.5) });
    this.geo = {
      spear: (() => { const g = new THREE.CylinderGeometry(0.12, 0.12, 4.2, 6); g.rotateX(Math.PI / 2); return g; })(),
      bolt: (() => { const g = new THREE.ConeGeometry(0.22, 2.4, 6); g.rotateX(Math.PI / 2); return g; })(),
      dart: (() => { const g = new THREE.ConeGeometry(0.2, 1.8, 5); g.rotateX(Math.PI / 2); return g; })(),
      harpoon: (() => { const g = new THREE.ConeGeometry(0.45, 4.2, 6); g.rotateX(Math.PI / 2); return g; })(),
      shell: new THREE.IcosahedronGeometry(0.9, 0), orb: new THREE.SphereGeometry(0.7, 10, 8), blade: (() => { const g = new THREE.OctahedronGeometry(0.8, 0); g.scale(0.35, 0.12, 2.2); return g; })(),
    };
  }
  get(kind) {
    const p = (this.pool[kind] ||= []);
    let o = p.pop();
    if (!o) {
      o = new THREE.Group(); const core = new THREE.Mesh(this.geo[kind] || this.geo.orb, this.coreMat); o.add(core);
      const gl = new THREE.Sprite(this.glowMat); o.add(gl); const ring = new THREE.Sprite(this.ringMat.clone()); o.add(ring);
      o.userData = { core, gl, ring };
    }
    o.visible = true; this.scene.add(o); return o;
  }
  // spawn: { kind, pos, vel, dmg, r, life, gravity, homing, speed, target(V3), splash, size }
  spawn(s) {
    const o = this.get(s.kind); s.mesh = o; s.t = 0; s.alive = true; s.r = s.r ?? 1.6; s.life = s.life ?? 4; s.size = s.size ?? 1;
    const big = { spear: 3.2, bolt: 2.6, dart: 2, harpoon: 4.6, shell: 5.5, orb: 6, blade: 3.4 }[s.kind] || 3;
    o.userData.gl.scale.setScalar(big * s.size); o.userData.ring.scale.setScalar(big * 1.25 * s.size); o.userData.core.scale.setScalar(s.size);
    o.position.copy(s.pos); this.list.push(s); return s;
  }
  kill(s) { s.alive = false; s.mesh.visible = false; this.scene.remove(s.mesh); (this.pool[s.kind] ||= []).push(s.mesh); }
  clear() { for (const s of this.list) this.kill(s); this.list.length = 0; }
}

// ---------- AI ----------
const UPV = new V3(0, 1, 0);
function face(e, x, z, dt, k = 6) { const want = Math.atan2(x - e.pos.x, z - e.pos.z); let d = want - e.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); e.yaw += d * Math.min(1, k * dt); }
function walk(game, e, dirx, dirz, speed, dt) {
  const L = Math.hypot(dirx, dirz) || 1; e.vel.x = lerp(e.vel.x, (dirx / L) * speed, Math.min(1, dt * 4)); e.vel.z = lerp(e.vel.z, (dirz / L) * speed, Math.min(1, dt * 4));
}
// ballistic launch velocity to hit a point with a given flight time
function lob(from, to, T, g, out) { out.set((to.x - from.x) / T, (to.y - from.y) / T + 0.5 * g * T, (to.z - from.z) / T); return out; }

export function updateEnemyAI(game, e, dt) {
  const p = game.player, def = e.def, fx = game.fx;
  const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d2 = Math.hypot(dx, dz), d3 = e.pos.distanceTo(p.pos);
  const alt = p.pos.y - game.world.heightAt(p.pos.x, p.pos.z);
  e.cd -= dt * (e.haste || 1);
  if (e.stun > 0 || e.frozen > 0) { e.vel.multiplyScalar(0.85); e.wind = 0; e.windT = 0; return; }
  if (e.fear > 0 && !def.structure) { walk(game, e, -dx, -dz, (def.speed || 6) * 1.4, dt); face(e, e.pos.x - dx, e.pos.z - dz, dt); return; }
  const aggro = e.aggro || d3 < (def.range || 60) * 1.25;
  if (aggro) e.aggro = true;
  const spd = (def.speed || 5) * (e.slowT > 0 ? 1 - e.slow : 1);
  switch (e.type) {
    case 'villager': {
      if (d2 < 55 || e.panic > 0) { e.panic = Math.max(e.panic || 0, 3); e.panic -= dt; walk(game, e, -dx + Math.sin(e.seed + game.time) * 20, -dz + Math.cos(e.seed + game.time) * 20, spd * 1.6, dt); face(e, e.pos.x + e.vel.x, e.pos.z + e.vel.z, dt, 8); }
      else { e.wanderT -= dt; if (e.wanderT <= 0) { e.wanderT = rand(2, 5); e.wdir.set(rand(-1, 1), 0, rand(-1, 1)); if (e.home && e.pos.distanceTo(e.home) > 30) e.wdir.set(e.home.x - e.pos.x, 0, e.home.z - e.pos.z); } walk(game, e, e.wdir.x, e.wdir.z, spd * 0.35, dt); face(e, e.pos.x + e.vel.x, e.pos.z + e.vel.z, dt, 3); }
      return;
    }
    case 'spear': case 'archer': case 'priest': case 'mortar': {
      if (!aggro) { e.vel.multiplyScalar(0.9); return; }
      const want = e.type === 'archer' ? 85 : e.type === 'mortar' ? 90 : e.type === 'priest' ? 50 : 40;
      if (!e.wind) { const k = d2 > want + 15 ? 1 : d2 < want - 15 ? -1 : 0; walk(game, e, dx * k + Math.sin(e.seed + game.time * 0.4) * d2 * 0.4, dz * k + Math.cos(e.seed + game.time * 0.4) * d2 * 0.4, spd, dt); }
      else e.vel.multiplyScalar(0.8);
      face(e, p.pos.x, p.pos.z, dt);
      if (e.type === 'priest') { e.healT = (e.healT || 0) - dt; if (e.healT <= 0) { e.healT = 2.5; game.priestHeal(e); } }
      if (!e.wind && e.cd <= 0 && d3 < def.range) { e.wind = { spear: 0.85, archer: 1.15, priest: 0.9, mortar: 0.7 }[e.type]; e.windT = 0; e.lock = null; }
      if (e.wind) {
        e.windT += dt; const k = e.windT / e.wind;
        if (e.parts.arm) e.parts.arm.rotation.x = -k * 2.4;
        if (e.type === 'archer') { // laser sight that locks for the last 0.25s
          const lockAt = e.wind - 0.25;
          if (e.windT < lockAt) e.aim = (e.aim || new V3()).copy(p.pos).addScaledVector(p.vel, d3 / 130);
          _v.copy(e.pos).add(_v2.set(0, 2.2 * e.size, 0)); _v3.subVectors(e.aim, _v).normalize().multiplyScalar(def.range).add(_v);
          fx.beam(_v, _v3, e.windT >= lockAt ? 0.16 : 0.07, COL.danger, 0.05, e.windT >= lockAt ? 1 : 0.55);
        }
        if (k >= 1) { e.wind = 0; e.cd = def.cd * rand(0.85, 1.15); if (e.parts.arm) e.parts.arm.rotation.x = 0.6; game.enemyFire(e); }
      }
      return;
    }
    case 'shield': {
      if (!aggro) { e.vel.multiplyScalar(0.9); return; }
      if (!e.wind) walk(game, e, dx, dz, d2 > 14 ? spd : 0, dt);
      face(e, p.pos.x, p.pos.z, dt, 2.2); // turns slowly: flank it
      if (!e.wind && e.cd <= 0 && d2 < 26 && alt < 26) { e.wind = 1.25; e.windT = 0; e.warn = fx.warn(e.pos.x, e.pos.y, e.pos.z, 16 * e.size, 1.25); }
      if (e.wind) {
        e.windT += dt; if (e.parts.arm) e.parts.arm.rotation.x = -e.windT / e.wind * 3; e.vel.multiplyScalar(0.7);
        if (e.windT >= e.wind) { e.wind = 0; e.cd = def.cd; if (e.parts.arm) e.parts.arm.rotation.x = 0.8; game.enemySlam(e, 16 * e.size, def.dmg * e.dmgMul); }
      }
      return;
    }
    case 'tower': {
      const L = e.parts.lens; if (L) { L.rotation.y += dt * (e.wind ? 4 : 0.6); }
      if (!e.wind && e.cd <= 0 && d3 < def.range && aggro) { e.wind = 1.7; e.windT = 0; }
      if (e.wind) {
        e.windT += dt; const lockAt = e.wind - 0.45; _v.copy(e.pos).add(_v2.set(0, 17.6 * e.size, 0));
        if (e.windT < lockAt) e.aim = (e.aim || new V3()).copy(p.pos).addScaledVector(p.vel, 0.25);
        _v3.subVectors(e.aim, _v).normalize().multiplyScalar(def.range * 1.1).add(_v);
        const locked = e.windT >= lockAt;
        fx.beam(_v, _v3, locked ? 0.3 : 0.1, COL.danger, 0.05, locked ? 1 : 0.6);
        if (e.parts.glow) { e.parts.glow.material.color.lerpColors(COL.gold, COL.enemy, e.windT / e.wind); e.parts.glow.scale.setScalar(10 + e.windT * 6); }
        if (e.windT >= e.wind) { e.wind = 0; e.cd = def.cd * rand(0.9, 1.2); game.towerBeam(e, _v.clone(), _v3.clone()); if (e.parts.glow) { e.parts.glow.material.color.copy(COL.gold); e.parts.glow.scale.setScalar(10); } }
      }
      return;
    }
    case 'ballista': {
      const top = e.parts.top; if (top) { const want = Math.atan2(dx, dz) - e.yaw; top.rotation.y = lerp(top.rotation.y, want, Math.min(1, dt * 3)); top.rotation.x = -Math.atan2(p.pos.y - e.pos.y, d2) * 0.8; }
      if (!e.wind && e.cd <= 0 && d3 < def.range && aggro) { e.wind = 1.3; e.windT = 0; }
      if (e.wind) {
        e.windT += dt; e.aim = (e.aim || new V3()).copy(p.pos).addScaledVector(p.vel, d3 / 140); _v.copy(e.pos).add(_v2.set(0, 2.2, 0)); _v3.subVectors(e.aim, _v).normalize().multiplyScalar(def.range).add(_v);
        fx.beam(_v, _v3, 0.12, COL.danger, 0.05, 0.75);
        if (e.windT >= e.wind) { e.wind = 0; e.cd = def.cd; game.enemyFire(e); }
      }
      return;
    }
    case 'wisp': {
      _v.subVectors(p.pos, e.pos); const L = _v.length();
      if (!e.arm) {
        _v.normalize().multiplyScalar(spd * (e.haste || 1)); _v.x += Math.sin(game.time * 3 + e.seed) * 8; _v.y += Math.cos(game.time * 2.3 + e.seed) * 5;
        e.vel.lerp(_v, Math.min(1, dt * 2.2));
        if (L < 11) { e.arm = 0.65; }
      } else {
        e.arm -= dt; e.vel.multiplyScalar(0.9);
        if (e.arm <= 0) { game.wispBlast(e); }
      }
      return;
    }
    case 'hawk': {
      e.orbitA = (e.orbitA ?? rand(0, TAU)) + dt * 0.7 * (e.seed > 5 ? 1 : -1);
      const R = 42, ty = p.pos.y + 8 + Math.sin(game.time + e.seed) * 6;
      _v.set(p.pos.x + Math.cos(e.orbitA) * R - e.pos.x, ty - e.pos.y, p.pos.z + Math.sin(e.orbitA) * R - e.pos.z);
      _v.clampLength(0, spd * 1.4); e.vel.lerp(_v, Math.min(1, dt * 1.6));
      if (!e.wind && e.cd <= 0 && d3 < def.range) { e.wind = 0.8; e.windT = 0; }
      if (e.wind) { e.windT += dt; if (e.windT >= e.wind) { e.wind = 0; e.cd = def.cd * rand(0.8, 1.2); game.enemyFire(e); } }
      return;
    }
    case 'heart': return;
  }
}
