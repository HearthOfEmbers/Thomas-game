// Procedural dragon. A lofted, animated body (tail + torso + neck) with real wing membranes, a sculpted head,
// and growth: Hatchling -> Whelp -> Drake -> Wyrm -> Tyrant. Every in-run upgrade adds something you can see.
import * as THREE from 'three';
import { Sculpt, tint, profile } from './sculpt.js';
import { buildWings } from './wings.js';
import { hideTextures, glowTex } from './tex.js';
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
    this.skinMat = addRim(new THREE.MeshStandardMaterial({ map: hide.map, normalMap: hide.normal, normalScale: new THREE.Vector2(1.1, 1.1), vertexColors: true, roughness: 0.5, metalness: 0.15, emissive: glow, emissiveMap: hide.veins, emissiveIntensity: 0 }), glow, 0.34, 2.6);
    this.hornMat = addRim(new THREE.MeshStandardMaterial({ color: this.pal.horn, roughness: 0.45, metalness: 0.05, emissive: glow, emissiveIntensity: 0 }), glow, 0.25);
    this.toothMat = new THREE.MeshStandardMaterial({ color: 0xf0e6d0, roughness: 0.35 });
    this.crystalMat = new THREE.MeshStandardMaterial({ color: 0xbff4ff, roughness: 0.1, metalness: 0.2, emissive: 0x7fe0ff, emissiveIntensity: 1.6 });
    this.hideMat = addRim(new THREE.MeshStandardMaterial({vertexColors:true, roughness:.38, metalness:.16}),glow,.3);
    this.veinMat = new THREE.MeshBasicMaterial({vertexColors:true});
    this.plateMat = addRim(new THREE.MeshStandardMaterial({ color: 0x46464e, roughness: 0.38, metalness: 0.8, emissive: glow, emissiveIntensity: 0 }), glow, 0.2);
    this.spineMat = addRim(new THREE.MeshStandardMaterial({ color: this.pal.horn, roughness: 0.5, emissive: glow, emissiveIntensity: 0 }), glow, 0.3);
    this.gemMat = new THREE.MeshStandardMaterial({ color: 0xffd25a, metalness: 0.9, roughness: 0.2, emissive: 0xffa020, emissiveIntensity: 0.9 });
    this.edgeMat = new THREE.MeshBasicMaterial({ color: glow.clone().multiplyScalar(2.5), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.frillMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(this.pal.skin).multiplyScalar(1.6), emissive: glow, emissiveIntensity: 0.6, side: THREE.DoubleSide, roughness: 0.6 });
    this.skinC = new THREE.Color(this.pal.skin); this.bellyC = new THREE.Color(this.pal.belly);

    // main body chain
    this.N = NT + NB + NN;
    this.C = []; this.rx = new Float32Array(this.N); this.ry = new Float32Array(this.N); this.yo = new Float32Array(this.N);
    for (let i = 0; i < this.N; i++) this.C.push(new V3());
    this.loft = new Loft(this.N, 14, this.skinMat); this.body.add(this.loft.mesh);
    // spines + plates (instanced, re-posed every frame)
    const sg = new THREE.ConeGeometry(0.5, 1, 7, 4);
    const points = sg.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const h = points.getY(i) + .5;
      points.setXYZ(i, points.getX(i), h, points.getZ(i) - .66*h*h);
    }
    sg.computeVertexNormals();
    this.spines = new THREE.InstancedMesh(sg, this.spineMat, 40); this.spines.frustumCulled = false; this.spines.castShadow = true; this.body.add(this.spines);
    const pg = new THREE.SphereGeometry(1, 10, 4, 0, Math.PI * 2, 0, 1.0); pg.scale(1, 0.45, 1);
    this.plates = new THREE.InstancedMesh(pg, this.plateMat, 24); this.plates.frustumCulled = false; this.plates.count = 0; this.body.add(this.plates);
    // Ridged scales ride on the moving neck, rib cage and tail in one draw.
    const scale = profile([[0,0,.57,.24,.09,.31],[0,.06,.12,.63,.25,.87],
      [0,.18,-.27,.49,.19,1.32],[0,.32,-.89,0]],8,tint(this.pal.plate,3.6));
    this.scutes = new THREE.InstancedMesh(scale, this.hideMat, this.N * 2);
    this.scutes.frustumCulled = false;
    this.scutes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.body.add(this.scutes);
    // glows
    const gs = (col, o) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: col, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending })); return s; };
    this.chestGlow = gs(glow, 0); this.chestGlow.position.set(0, -0.35, 1.1); this.body.add(this.chestGlow);
    this.throatGlow = gs(glow, 0); this.body.add(this.throatGlow);
    this.auraGlow = gs(glow, 0); this.auraGlow.scale.setScalar(9); this.body.add(this.auraGlow);
    const sculpt = new Sculpt();
    this.poseWings = buildWings(this, sculpt);
    this.buildLegs(sculpt);
    sculpt.finish(!this.preview);
    this.tailTip = new THREE.Group(); this.body.add(this.tailTip);
    this.hydraLofts = [];
    this.setGrowth(0, {});
  }

  buildLegs(sculpt) {
    this.legs = [];
    for (const front of [true,false]) for (const side of [-1,1]) {
      const hip = new THREE.Group(), knee = new THREE.Group(), foot = new THREE.Group();
      hip.position.set(.4 * side, -.23, front ? 1 : -1.12);
      hip.scale.x = side;
      knee.position.set(.168,front ? -.53 : -.65,.023);
      foot.position.set(.015,front ? -.44 : -.53,.05);
      this.body.add(hip); hip.add(knee); knee.add(foot);
      const r = front ? .23 : .296;
      const plate = tint(this.pal.plate,2.55), skin = tint(this.pal.skin,2.1);
      const carve = (g,col,rings) => sculpt.sweep(g,this.hideMat,col,rings);
      carve(hip,skin,[[-.093,.198,0,r],[.033,-.058,0,r*1.2],[.124,-.278,0,r],[.168,knee.position.y,.02,.146]]);
      carve(hip,plate,[[.086,.14,.13,r*.62],[.151,.018,0,r,r*1.19],[.235,-.151,-.181,r*.76],[.33,-.249,-.529,0]]);
      carve(knee,plate,[[0,.12,0,.121],[0,-.082,0,.18,.164],[.022,-.265,.024,.137],[.012,foot.position.y,.056,.089]]);
      carve(knee,this.pal.horn,[[.063,-.21,-.04,.056],[.113,-.081,-.117,.077],[.143,.051,-.353,0]]);
      carve(foot,skin,[[0,0,-.099,.089],[0,-.041,.064,.175,.109],[0,-.083,.18,.156,.084]]);
      const claws = [];
      for (let i = -1; i <= 1; i++) {
        const toe = new THREE.Group();
        toe.position.set(i*.102,-.066,.124);
        toe.rotation.y = i*.29;
        foot.add(toe);
        sculpt.sweep(toe,this.hornMat,0xffffff,[[0,0,0,.057],[0,-.016,.105,.056],[0,-.069,.181,.038],[0,-.181,.248,0]],7);
        claws.push(toe);
      }
      this.legs.push({ hip, knee, foot, claws, front, side });
    }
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
    this.tailTip.traverse(o => {
      if (o.isMesh) o.geometry.dispose();
      if (o.isSprite) o.material.dispose();
    });
    this.tailTip.clear();
    const tl = L.tail || 0;
    if (tl > 0) {
      const r = 0.2 + tl * 0.05; const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), this.plateMat); this.tailTip.add(ball);
      const sp = new THREE.ConeGeometry(r * 0.32, r * 1.3, 5); sp.translate(0, r * 0.65 + r * 0.5, 0);
      const ico = new THREE.IcosahedronGeometry(1, 0), pa = ico.attributes.position;
      for (let k = 0; k < pa.count; k += 3) { const m = new THREE.Mesh(sp, this.hornMat); _a.fromBufferAttribute(pa, k).normalize(); m.quaternion.setFromUnitVectors(UP, _a); this.tailTip.add(m); }
      if (tl >= 3) { const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: this.glowCol, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false })); gl.scale.setScalar(r * 5); this.tailTip.add(gl); }
    } else {
      const tail = new Sculpt();
      tail.sweep(this.tailTip,this.hideMat,tint(this.pal.plate,2),[[0,0,.128,.056],[0,0,-.15,.339,.107],[0,.03,-.474,.189,.086],[0,.14,-.96,0]]);
      for (const s of [-1,1]) tail.sweep(this.tailTip,this.hideMat,this.pal.horn,
        [[0,0,.084,.025],[s*.296,0,-.139,.054],[s*.169,.031,-.492,.032],[0,.14,-.96,0]],6);
      tail.sweep(this.tailTip,this.veinMat,this.glowCol,[[0,.08,0,0],[0,.111,-.191,.061],[0,.133,-.799,0]]);
      tail.finish();
    }
    // claws grow
    const cl = L.claws || 0, cs = 1 + si * 0.061 + cl * 0.14;
    for (const lg of this.legs) for (const c of lg.claws) c.scale.set(cs, cs * (1 + cl * 0.15), cs);
    this.hornMat.emissiveIntensity = cl >= 2 ? .42 : 0;
  }

  buildHead(si, L, sc) {
    const juv = clamp(1 - si / 3, 0, 1);
    const pivot = new THREE.Group(); const head = new THREE.Group(); pivot.add(head);
    const disp = [];
    const keep = (g) => { disp.push(g); return g; };
    const add = (geo, mat, parent = head) => { const m = new THREE.Mesh(keep(geo), mat); m.castShadow = true; parent.add(m); return m; };
    // Skull and muzzle. Broad brows protect the hatchling's eyes. As the
    // snout grows, the cheek plates and the crown sweep further back.
    const sk = 1 - .24*juv, cr = 1 + .19*juv;
    const sculpt = new Sculpt();
    const shell = (color, rings, n = 10, group = head) => sculpt.sweep(group, this.hideMat, color, rings, n);
    const lit = (color, rings) => sculpt.sweep(head, this.veinMat, color, rings, 8);
    const plate = tint(this.pal.plate, 2.7), hide = tint(this.pal.skin, 2.2);
    const hornColor = this.pal.horn, gold = 0xc78e4d, dark = 0x0d080d;
    shell(hide, [[0,.05,-.53,.19],[0,.06,-.32,.39*cr,.34*cr],[0,.1,-.06,.46*cr,.42*cr],
      [0,.04,.29*sk,.421,.32],[0,-.015,.55*sk,.305,.199],[0,-.025,.91*sk,.27,.155],
      [0,-.019,1.095*sk,.25,.173],[0,-.075,1.209*sk,.145,.107]],16);
    const jaw = new THREE.Group();
    jaw.position.set(0,-.09,-.12);
    head.add(jaw);
    shell(this.pal.belly, [[0,-.02,0,.29,.15],[0,-.106,.43*sk,.35,.121],
      [0,-.147,.91*sk,.239,.082],[0,-.15,1.197*sk,.21,.072],[0,-.12,1.309*sk,.104,.052]],12,jaw);
    shell(dark, [[0,-.084,.2,.28,.076],[0,-.086,.8*sk,.255,.04],[0,-.092,1.246*sk,.145,.032]],10,jaw);
    const eyes = [], hornBases = [], hl = L.horns || 0, el = L.eyes || 0;
    const reach = (.53 + si*.22) * (1+hl*.122);
    const browHeight = .31 + juv*.078;
    for (const s of [-1,1]) {
      const x = .357 + juv*.061;
      shell(plate, [[s*.21,.02,-.46,.14],[s*x,.04,-.214,.207,.244],[s*x,-.017,.178*sk,.141,.151],
        [s*.305,-.098,.494*sk,.085,.08],[s*.24,-.143,.82*sk,0]]);
      shell(dark, [[s*x,.162,-.112,.127],[s*(x+.024),.163,.118*sk,.142,.16],
        [s*.369,.119,.33*sk,.099,.105],[s*.24,.08,.493*sk,0]]);
      // Hot almond-shaped iris set into the shadowed socket, with a dark slit.
      lit(tint(this.bl.hot,1.8), [[s*(x+.156),.237,.025,0],[s*(x+.148),.183,.132*sk,.049,.071+juv*.024],
        [s*.435,.137,.293*sk,.055,.054+juv*.028],[s*.308,.11,.445*sk,0]]);
      shell(dark, [[s*(x+.171),.257,.175*sk,0],[s*(x+.173),.168,.182*sk,.023,.023],
        [s*(x+.157),.081,.193*sk,0]],6);
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex(), color:this.glowCol,
        transparent:true, opacity:.24+el*.095, depthWrite:false, blending:THREE.AdditiveBlending}));
      gl.scale.setScalar(.46+el*.21);
      gl.position.set(s*(x+.161),.168,.191*sk);
      head.add(gl); eyes.push(gl); disp.push(gl.material);
      shell(plate, [[s*.246,.19,.527*sk,0],[s*.374,.251,.301*sk,.123,.068],
        [s*x,browHeight,.038,.195,.114],[s*(x+.05),browHeight+.054,-.239,.151,.132],
        [s*(x+.28),browHeight+.12,-.56,0]]);
      // Flaring nostril, tooth row and a curved saber fang.
      shell(plate, [[s*.11,.032,.734*sk,.055],[s*.161,.063,.997*sk,.132,.1],[s*.146,.028,1.185*sk,.087,.071]]);
      shell(dark, [[s*.181,.13,1.003*sk,.027],[s*.21,.116,1.088*sk,.055,.038],[s*.18,.07,1.18*sk,0]]);
      for (let i = 0; i < 4+si; i++) {
        const t = i/(3+si), z = (.4+t*.69)*sk, x = s*(.325-t*.107);
        const len = (i === 1 || t === 1 ? .224 : .132) + (L.glass ? .095 : 0);
        sculpt.sweep(head,L.glass ? this.crystalMat : this.toothMat,0xffffff,
          [[x,-.104,z,.043],[x,-.186,z,.034],[x*.92,-.126-len,z-.039,0]],6);
      }
      // Fan of ridged cheek scales, with gilt leading edges.
      for (let i = 0; i < 2+Math.floor(si*.5); i++) {
        const y = .054-i*.114, end = -.59 - .089*si + i*.064;
        shell(plate, [[s*.36,y,.21,.051],[s*(x+.104),y,-.056,.099,.109],
          [s*(x+.267),y+.017,-.331,.084,.082],[s*(x+.411),y+.136,end,0]],8);
        shell(i === 0 ? hornColor : gold, [[s*(x+.164),y+.035,-.109,0],
          [s*(x+.264),y+.089,-.29,.052,.026],[s*(x+.419),y+.136,end,0]],6);
      }
      const root = new V3(s*.319,browHeight,-.13);
      hornBases.push(root);
      const path = [[0,0,0,.174],[.126,.15,-.141,.191],[.257,.211,-.356,.157],
        [.379,.297,-.584,.114],[.422,.428,-.823,.078],[.396,.642,-1.06,.041],[.303,.928,-1.25,0]];
      const sweep = path.map(([a,b,c,r],i) => [root.x+s*a*reach,root.y+b*reach,root.z+c*reach,r*(.8+si*.078),r*(.88+si*.078),.31+i*.159]);
      shell(hornColor,sweep,12);
      if (hl >= 5) lit(tint(this.bl.color,2), sweep.slice(2).map(([x,y,z,w]) => [x,y+w,z,w*.26]));
      for (let i = 1; i <= 2; i++) {
        const rim = sweep[i].slice(0,5);
        rim[3] *= 1.06; rim[4] *= 1.06;
        shell(gold,[rim,[rim[0]+s*.021,rim[1]+.017,rim[2]-.039,rim[3],rim[4]]]);
      }
      if (si >= 2 || hl >= 2) shell(hornColor,[sweep[2],[s*(.34+.497*reach),.35+.27*reach,-.61*reach,.082],
        [s*(.34+.69*reach),.35+.58*reach,-.83*reach,0]]);
      if (si >= 3) shell(hornColor,[[s*.355,.024,-.2,.122],[s*.55,.08,-.52,.128],
        [s*.82,.17,-.76,.086],[s*1.05,.415,-1.15,0]]);
    }
    // Ridged nasal shield, with bloodline-coloured inlays between the scales.
    for (let i = 0; i < 4; i++) {
      const z = [.99,.74,.47,.19][i]*sk, y = [.125,.165,.259,.413+juv*.066][i];
      const w = .122 + i*.051;
      shell(plate, [[0,y-.048,z+.14,.07],[0,y,z,w,.086],[0,y+.105,z-.19,w*.67,.085],[0,y+.213,z-.416,0]],8);
      lit(this.glowCol, [[0,y+.074,z+.035,0],[0,y+.136,z-.103,.037,.029],[0,y+.206,z-.334,0]]);
    }
    if (si >= 2) shell(hornColor, [[0,.092,1.08*sk,.088],[0,.214,1.11*sk,.079],[0,.18+.096*si,1.03*sk,0]]);
    if (si === 4 || hl >= 4) {
      for (let i = -1; i <= 1; i++) shell(hornColor,
        [[i*.145,.41,-.17,.09],[i*.219,.633,-.43,.09],[i*.351,1.312-Math.abs(i)*.25,-reach*.76,0]]);
    }
    disp.push(...sculpt.finish());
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
    const mg = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: this.glowCol, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })); mg.scale.setScalar(1.2); mouth.add(mg); disp.push(mg.material);
    const hs = (1.29 + juv * 0.03) * sc; head.scale.setScalar(hs);
    return { pivot, head, jaw, mouth, mouthGlow: mg, eyes, frill, scale: sc, dispose: () => disp.forEach((g) => g.dispose()) };
  }

  // ---------- per-frame pose ----------
  // o: { flap 0..1, boost 0..1, bank -1..1, speed 0..1, breathing bool }
  update(dt, o = {}) {
    this.t += dt; const t = this.t, g = this.growth, L = this.levels, gi = clamp(g / 4, 0, 1), juv = clamp(1 - g / 3, 0, 1);
    const boost = o.boost || 0, bank = o.bank || 0;
    // proportions lerp continuously with growth
    const neckLen = lerp(1.25, 2.35, gi), tailLen = lerp(3.0, 7.2, gi) * (1 + (L.tail || 0) * 0.04);
    const bodyR = lerp(0.61, 0.725, gi) * (1 + (L.bulk || 0) * 0.03);
    const ws = lerp(0.73, 1.08, smooth(gi)) * (1 + (L.wings || 0) * 0.1);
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
    let si = 0; const spineSize = lerp(0.24, 0.57, smooth(gi)) * (1 + sl * 0.14);
    for (let i = 2; i < this.N - 1; i += (i < NT ? 2 : 1)) {
      const isNeck = i >= NT + NB, isTail = i < NT;
      if (g < 1.5 && isTail) continue;
      const f = isTail ? i / NT : isNeck ? 1 - (i - NT - NB) / NN * 0.5 : 1;
      const s = spineSize * f * (isNeck ? 0.8 : 1) * (g < 0.5 ? 0.6 : 1);
      if (s < 0.03) continue;
      const T = this.loft.T[i], U = this.loft.U[i];
      _a.copy(C[i]).addScaledVector(U, ry[i] * 0.92);
      _b.copy(U).addScaledVector(T, -0.45).normalize(); _q.setFromUnitVectors(UP, _b);
      _s.set(s * .58, s * (isTail ? .92 : 1.23), s * .87);
      _m.compose(_a, _q, _s); this.spines.setMatrixAt(si++, _m); if (si >= 40) break;
    }
    this.spines.count = si; this.spines.instanceMatrix.needsUpdate = true;
    this.spineMat.emissiveIntensity = sl ? 0.4 + sl * 0.35 + Math.sin(t * 4) * 0.2 : (g >= 3.9 ? 0.5 : 0);
    let count = 0;
    for (let i = 3; i < this.N - 1; i++) {
      const T = this.loft.T[i], S = this.loft.S[i], U = this.loft.U[i];
      const length = C[i].distanceTo(C[i-1]);
      for (const side of [-1,1]) {
        _a.copy(C[i]).addScaledVector(U,ry[i]*.54).addScaledVector(S,side*rx[i]*.773);
        _b.copy(U).multiplyScalar(.54).addScaledVector(S,side*.84).normalize();
        _c.crossVectors(_b,T);
        _m.makeBasis(_c,_b,T);
        _s.set(rx[i]*.89,ry[i]*.88,length*1.08);
        this.scutes.setMatrixAt(count++,_m.scale(_s).setPosition(_a));
      }
    }
    this.scutes.count = count;
    this.scutes.instanceMatrix.needsUpdate = true;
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
    this.poseWings(ws,ph,amp,boost);
    // ---- legs: tucked in flight, forelegs rake forward on claw
    const ck = this.clawT > 0 ? Math.sin(clamp(1 - this.clawT / 0.45, 0, 1) * Math.PI) : 0;
    for (const lg of this.legs) {
      lg.hip.scale.set(lg.side*(1+gi*.39),1+gi*.32,1+gi*.39);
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
    this.skinMat.emissiveIntensity = vn * 0.29 + (g >= 3 ? 0.25 : 0) + (vn ? Math.sin(t * 3.2) * 0.25 : 0) + this.evolveGlow * 2;
    this.memMat.emissiveIntensity = 1.0 + this.evolveGlow * 1.5 + (L.wake ? 0.15 : 0);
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

  // Short white-hot flash on evolution.
  evolveFlash() { this.evolveGlow = 1.6; }
  roar() { this.roarT = 0.9; }
  claw() { this.clawT = 0.45; }
  tailWorld(out) { return out.copy(this.C[0]).applyMatrix4(this.body.matrixWorld); }
  dispose() {
    this.root.traverse(o => {
      if (o.isSprite) o.material.dispose();
      else if (o.geometry) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    [this.skinMat, this.hornMat, this.toothMat, this.crystalMat, this.memMat, this.hideMat, this.veinMat, this.plateMat, this.spineMat, this.gemMat, this.edgeMat, this.frillMat].forEach((m) => m && m.dispose());
  }
}
function damp1(a, b, k, dt) { return a + (b - a) * (1 - Math.exp(-k * dt)); }
