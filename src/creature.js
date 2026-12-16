// Procedural creature builder: the player's form is assembled from the chosen body parts.
// Local axes: +Z forward, +Y up, X sideways. The body is "prone", flying head-first.
import * as THREE from 'three';
import { PALETTES } from './data.js';
import { mulberry32 } from './util.js';

let veinTex = null;
function getVeinTex() {
  if (veinTex) return veinTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  const r = mulberry32(7);
  g.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    let x = r() * 256, y = r() * 256, a = r() * 6.28; g.beginPath(); g.moveTo(x, y);
    g.lineWidth = 0.8 + r() * 1.8; const L = 5 + r() * 8;
    for (let k = 0; k < L; k++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); }
    g.strokeStyle = `rgba(255,255,255,${0.35 + r() * 0.6})`; g.stroke();
  }
  veinTex = new THREE.CanvasTexture(c); veinTex.wrapS = veinTex.wrapT = THREE.RepeatWrapping; veinTex.colorSpace = THREE.SRGBColorSpace;
  return veinTex;
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildCreature(loadout, form, mini = false) {
  const pal = PALETTES[form.palette] || PALETTES[0];
  const geos = [], mats = [];
  const track = (g) => { geos.push(g); return g; };
  const skin = new THREE.MeshStandardMaterial({ color: pal.skin, roughness: 0.5, metalness: 0.25, emissive: pal.glow, emissiveMap: getVeinTex(), emissiveIntensity: 1.1 });
  const plate = new THREE.MeshStandardMaterial({ color: pal.plate, roughness: 0.38, metalness: 0.4, flatShading: true });
  const bone = new THREE.MeshStandardMaterial({ color: 0xcfc6b0, roughness: 0.6, metalness: 0.05, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x07050a, roughness: 0.9, metalness: 0 });
  const glowCol = new THREE.Color(pal.glow).multiplyScalar(2.6);
  const glow = new THREE.MeshBasicMaterial({ color: glowCol });
  const membrane = new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.skin).multiplyScalar(0.55), roughness: 0.9, metalness: 0, side: THREE.DoubleSide, emissive: pal.glow, emissiveIntensity: 0.035 });
  mats.push(skin, plate, bone, dark, glow, membrane);

  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const anim = { wings: [], tail: [], arms: [], spin: [], pulse: [], sway: [], flick: [] };

  const addMesh = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => {
    const m = new THREE.Mesh(track(geo), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz); parent.add(m); return m;
  };
  // segment extending from origin along +Z
  const segGeo = (len, r0, r1, seg = 8) => { const g = new THREE.CylinderGeometry(r1, r0, len, seg); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2); return g; };
  const coneZ = (r, len, seg = 6) => { const g = new THREE.ConeGeometry(r, len, seg); g.rotateX(Math.PI / 2); g.translate(0, 0, len / 2); return g; };
  const mass = form.mass || 1, span = form.span || 1, tailK = form.tail || 1;

  // ---------- torso ----------
  const prof = [[0.05, 1.45], [0.34, 1.32], [0.62, 1.05], [0.78, 0.75], [0.74, 0.35], [0.56, -0.1], [0.5, -0.55], [0.55, -0.95], [0.4, -1.45], [0.22, -1.85], [0.08, -2.1]];
  const lg = track(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 20)); lg.rotateX(Math.PI / 2);
  const torso = new THREE.Mesh(lg, skin); torso.scale.set(mass * 0.95, mass * 0.85, 1); body.add(torso);
  // spinal ridge
  for (let i = 0; i < 9; i++) {
    const z = 1.0 - i * 0.37, r = 0.5 + 0.2 * Math.sin(i * 0.5);
    addMesh(body, new THREE.ConeGeometry(0.07 + (i < 4 ? 0.03 : 0), 0.4 - i * 0.02, 5), bone, 0, 0.62 * mass * (0.95 - i * 0.04) + 0.05, z, -0.35, 0, 0);
  }
  // neck
  addMesh(body, segGeo(0.7, 0.34, 0.24, 10), skin, 0, 0.12, 1.05);
  // trailing legs (cosmetic)
  [-1, 1].forEach((s) => {
    const hip = new THREE.Group(); hip.position.set(0.28 * s * mass, -0.1, -1.0); hip.rotation.set(0.1, Math.PI + 0.12 * s, 0); body.add(hip);
    addMesh(hip, segGeo(1.1, 0.19, 0.1), skin);
    const shin = new THREE.Group(); shin.position.z = 1.05; shin.rotation.x = -0.25; hip.add(shin);
    addMesh(shin, segGeo(1.0, 0.1, 0.05), skin);
    addMesh(shin, coneZ(0.07, 0.55), bone, 0, 0, 0.95);
    anim.sway.push({ obj: hip, ax: 'x', base: 0.1, amp: 0.1, ph: s, f: 1.3 });
  });

  // ---------- head ----------
  const head = new THREE.Group(); head.position.set(0, 0.1, 1.75); body.add(head);
  const eyeAt = (x, y, z, r = 0.075) => addMesh(head, new THREE.SphereGeometry(r, 8, 6), glow, x, y, z);
  switch (loadout.head) {
    case 'maw': {
      const up = addMesh(head, new THREE.SphereGeometry(0.58, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), skin, 0, 0.05, 0.1, 0, 0, 0, 0.95, 0.85, 1.35);
      const jawPivot = new THREE.Group(); jawPivot.position.set(0, 0.02, -0.25); head.add(jawPivot);
      addMesh(jawPivot, new THREE.SphereGeometry(0.52, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), skin, 0, 0, 0.35, 0, 0, 0, 0.95, 0.8, 1.35);
      jawPivot.rotation.x = 0.45; anim.flick.push({ obj: jawPivot, base: 0.45, amp: 0.1, f: 2.2 });
      addMesh(head, new THREE.SphereGeometry(0.4, 10, 8), glow, 0, -0.05, 0.25, 0, 0, 0, 0.8, 0.5, 1);
      for (let i = 0; i < 9; i++) {
        const a = -1.25 + i * (2.5 / 8), x = Math.sin(a) * 0.5, z = 0.38 + Math.cos(a) * 0.62;
        addMesh(head, new THREE.ConeGeometry(0.05, 0.3, 5), bone, x, -0.06, z, Math.PI, 0, 0);
        addMesh(jawPivot, new THREE.ConeGeometry(0.05, 0.3, 5), bone, x, 0.02, 0.2 + Math.cos(a) * 0.62 + 0.0, 0, 0, 0);
      }
      eyeAt(0.26, 0.28, 0.45, 0.07); eyeAt(-0.26, 0.28, 0.45, 0.07);
      [-1, 1].forEach((s) => addMesh(head, new THREE.ConeGeometry(0.07, 0.6, 5), plate, 0.35 * s, 0.35, 0.0, -0.6, 0, -0.5 * s));
      break;
    }
    case 'choir': {
      addMesh(head, new THREE.SphereGeometry(0.5, 16, 12), skin, 0, 0.18, 0.05, 0, 0, 0, 0.62, 0.95, 0.75);
      addMesh(head, new THREE.SphereGeometry(0.28, 10, 8), plate, 0, -0.28, 0.2, 0, 0, 0, 0.9, 0.7, 1);
      for (let i = 0; i < 5; i++) {
        const y = 0.5 - i * 0.18, rr = 0.07 - Math.abs(i - 2) * 0.008;
        addMesh(head, new THREE.CircleGeometry(rr * 1.9, 10), glow, 0, y, 0.36 - Math.abs(i - 2) * 0.012, 0, 0, 0, 1, 1.6, 1);
      }
      [0.9, 1.08, 1.26].forEach((R, i) => {
        const t = addMesh(head, new THREE.TorusGeometry(R, 0.025, 6, 32), bone, 0, 0.25, -0.15, Math.PI / 2 - 0.15, 0, 0);
        t.rotation.y = i; anim.spin.push({ obj: t, ax: 'z', s: 0.6 + i * 0.35 });
      });
      eyeAt(0.18, 0.56, 0.3, 0.05); eyeAt(-0.18, 0.56, 0.3, 0.05);
      break;
    }
    case 'lance': {
      addMesh(head, new THREE.SphereGeometry(0.5, 14, 10), skin, 0, 0.05, 0, 0, 0, 0, 0.9, 0.9, 1.15);
      const cowl = new THREE.ConeGeometry(0.85, 1.25, 6, 1, true); cowl.rotateX(-Math.PI / 2); cowl.translate(0, 0.05, 0.55);
      addMesh(head, cowl, plate).material = new THREE.MeshStandardMaterial({ color: pal.plate, roughness: 0.4, metalness: 0.5, side: THREE.DoubleSide, flatShading: true });
      mats.push(head.children[head.children.length - 1].material);
      addMesh(head, new THREE.SphereGeometry(0.4, 16, 12), glow, 0, 0.02, 0.58);
      addMesh(head, new THREE.SphereGeometry(0.17, 10, 8), dark, 0, 0.02, 0.92);
      addMesh(head, coneZ(0.09, 1.6, 5), bone, 0, 0.62, 0.3, -0.1);
      [-1, 1].forEach((s) => addMesh(head, coneZ(0.07, 0.9, 5), bone, 0.45 * s, 0.3, -0.1, -0.5, 0.6 * s, 0));
      break;
    }
    default: { // gaze
      addMesh(head, new THREE.SphereGeometry(0.5, 16, 12), skin, 0, 0.1, 0.05, 0, 0, 0, 0.88, 1, 1.2);
      addMesh(head, new THREE.SphereGeometry(0.34, 12, 8), plate, 0, -0.25, 0.3, 0, 0, 0, 0.85, 0.7, 1.1);
      [-1, 1].forEach((s) => {
        addMesh(head, new THREE.SphereGeometry(0.15, 8, 6), dark, 0.22 * s, 0.22, 0.42);
        eyeAt(0.22 * s, 0.22, 0.48, 0.085);
        const horn = addMesh(head, new THREE.ConeGeometry(0.1, 1.1, 6), bone, 0.3 * s, 0.55, -0.1, -1.0, 0, -0.35 * s);
      });
      for (let i = 0; i < 5; i++) addMesh(head, new THREE.ConeGeometry(0.05, 0.28, 4), bone, (i - 2) * 0.14, -0.4, 0.55 + Math.abs(i - 2) * -0.04, Math.PI, 0, 0);
    }
  }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0, 0.9); head.add(muzzle);

  // ---------- hide (torso adornment) ----------
  const hideG = new THREE.Group(); body.add(hideG);
  switch (loadout.hide) {
    case 'ash': {
      const r = mulberry32(3);
      for (let i = 0; i < 22; i++) {
        const a = r() * Math.PI * 1.6 - Math.PI * 0.8, z = 1.0 - r() * 2.2, rr = 0.55 * mass;
        const m = addMesh(hideG, new THREE.ConeGeometry(0.06 + r() * 0.05, 0.4 + r() * 0.5, 4), bone, Math.sin(a) * rr, Math.cos(a) * rr * 0.9, z, 0, 0, -a);
      }
      [-1, 1].forEach((s) => addMesh(hideG, new THREE.BoxGeometry(0.6, 0.12, 0.55), plate, 0.62 * s * mass, 0.45, 0.85, 0, 0.2 * s, -0.4 * s));
      break;
    }
    case 'silk': {
      for (let i = 0; i < 5; i++) addMesh(hideG, new THREE.TorusGeometry(0.62 * mass - i * 0.03, 0.06, 6, 20), new THREE.MeshStandardMaterial({ color: 0x5a0a14, emissive: 0xff1230, emissiveIntensity: 0.55, roughness: 0.6 }), 0, 0.0, 0.95 - i * 0.42, 0, 0, 0, 1, 0.88, 1);
      [-1, 1].forEach((s) => {
        const pg = new THREE.PlaneGeometry(0.35, 3.2, 1, 6); pg.rotateX(-Math.PI / 2); pg.translate(0, 0, -1.6);
        const rb = addMesh(hideG, pg, new THREE.MeshStandardMaterial({ color: 0x7a0b19, emissive: 0xff1230, emissiveIntensity: 0.35, side: THREE.DoubleSide, roughness: 0.7 }), 0.5 * s, 0.3, 0.9);
        anim.sway.push({ obj: rb, ax: 'y', base: 0.12 * s, amp: 0.2, ph: s, f: 1.6 });
      });
      break;
    }
    case 'gorge': {
      [-1, 1].forEach((s) => {
        addMesh(hideG, new THREE.SphereGeometry(0.5, 10, 8), plate, 0.75 * s * mass, 0.25, 0.85, 0, 0, 0, 1, 0.7, 1.1);
        addMesh(hideG, new THREE.ConeGeometry(0.1, 0.55, 5), bone, 0.95 * s * mass, 0.55, 0.8, 0, 0, -0.8 * s);
      });
      for (let i = 0; i < 4; i++) addMesh(hideG, new THREE.BoxGeometry(1.25 * mass - i * 0.12, 0.1, 0.5), plate, 0, 0.56 * mass - i * 0.03 + 0.02, 0.5 - i * 0.5, -0.15, 0, 0);
      addMesh(hideG, new THREE.BoxGeometry(0.85, 0.5, 0.15), plate, 0, 0.1, 1.2, -0.3);
      break;
    }
    default: { // bone
      for (let i = 0; i < 5; i++) {
        const t = addMesh(hideG, new THREE.TorusGeometry(0.64 * mass - Math.abs(i - 1) * 0.03, 0.045, 6, 18, Math.PI * 1.3), bone, 0, 0.0, 1.0 - i * 0.3, 0, 0, Math.PI * 0.85);
        t.scale.y = 0.88;
      }
      addMesh(hideG, new THREE.SphereGeometry(0.22, 8, 6), bone, 0, 0.55 * mass, 1.15, 0, 0, 0, 1.3, 0.5, 1);
    }
  }

  // ---------- arms ----------
  [-1, 1].forEach((s) => {
    const sh = new THREE.Group(); sh.position.set(0.72 * s * mass, 0.08, 0.95); body.add(sh);
    sh.rotation.set(0.55, 0.28 * s, 0.1 * s);
    addMesh(sh, new THREE.SphereGeometry(0.26, 8, 6), plate);
    const arm = new THREE.Group(); sh.add(arm);
    const fa = new THREE.Group(); fa.position.z = 1.2; fa.rotation.x = -0.5; arm.add(fa);
    const thick = loadout.arms === 'fists' ? 1.45 : 1;
    addMesh(arm, segGeo(1.2, 0.21 * thick, 0.16 * thick), skin);
    addMesh(fa, segGeo(1.1, 0.16 * thick, 0.11 * thick), skin);
    const hand = new THREE.Group(); hand.position.z = 1.05; fa.add(hand);
    switch (loadout.arms) {
      case 'scythes': {
        const sh2 = new THREE.Shape(); sh2.moveTo(0, 0); sh2.quadraticCurveTo(1.3, 0.55, 2.7, -0.55); sh2.quadraticCurveTo(1.4, 0.05, 0, -0.22); sh2.lineTo(0, 0);
        const eg = new THREE.ExtrudeGeometry(sh2, { depth: 0.07, bevelEnabled: false }); eg.rotateY(-Math.PI / 2); eg.translate(-0.035, 0, 0);
        addMesh(hand, eg, new THREE.MeshStandardMaterial({ color: 0xd9d2c0, roughness: 0.25, metalness: 0.7, flatShading: true, emissive: pal.glow, emissiveIntensity: 0.15 }));
        break;
      }
      case 'tendrils': {
        for (let i = 0; i < 4; i++) {
          const pts = []; const a = i * 1.57 + 0.4;
          for (let k = 0; k < 7; k++) pts.push(V(Math.cos(a) * k * 0.09 + Math.sin(k * 1.1 + i) * 0.14, Math.sin(a) * k * 0.09 + Math.cos(k * 0.9 + i) * 0.12, k * 0.42));
          const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.065, 6);
          const tm = addMesh(hand, tg, skin); anim.sway.push({ obj: tm, ax: 'y', base: 0, amp: 0.14, ph: i + s, f: 2.0 });
          addMesh(hand, new THREE.SphereGeometry(0.075, 6, 5), glow, pts[6].x, pts[6].y, pts[6].z);
        }
        break;
      }
      case 'fists': {
        addMesh(hand, new THREE.IcosahedronGeometry(0.62, 0), plate, 0, 0, 0.3);
        addMesh(hand, new THREE.IcosahedronGeometry(0.4, 0), glow, 0, 0, 0.55, 0, 0, 0, 0.7);
        for (let i = 0; i < 4; i++) addMesh(hand, new THREE.BoxGeometry(0.2, 0.2, 0.28), bone, (i - 1.5) * 0.24, 0.26, 0.55);
        break;
      }
      default: { // talons
        for (let i = -1; i <= 1; i++) addMesh(hand, coneZ(0.07, 0.95, 5), bone, i * 0.15, 0, 0.1, 0.12, i * -0.18, 0);
        addMesh(hand, coneZ(0.07, 0.6, 5), bone, 0.3 * s, -0.05, -0.1, 0.2, 0.9 * s);
        addMesh(hand, new THREE.SphereGeometry(0.17, 8, 6), skin);
      }
    }
    anim.arms.push({ obj: sh, s, baseX: 0.55 });
  });

  // ---------- wings ----------
  const wingKind = loadout.wings || 'membrane';
  [-1, 1].forEach((s) => {
    const root = new THREE.Group(); root.position.set(0.35 * s, 0.4, 0.55); body.add(root);
    const wing = new THREE.Group(); root.add(wing); if (s < 0) wing.scale.x = -1;
    // plan geometry in XZ
    const L1 = 2.5 * span, R = (wingKind === 'shroud' ? 4.2 : wingKind === 'razor' ? 3.3 : 3.1) * span;
    const elbow = V(L1, 0.15, -0.35);
    const hand = new THREE.Group(); hand.position.copy(elbow); wing.add(hand);
    // leading bone from shoulder to elbow
    const lead = new THREE.Mesh(track(new THREE.CylinderGeometry(0.07, 0.12, elbow.length(), 6)), skin);
    lead.position.copy(elbow).multiplyScalar(0.5); lead.lookAt(elbow); lead.rotateX(Math.PI / 2); wing.add(lead);
    const nF = wingKind === 'shroud' ? 6 : wingKind === 'razor' ? 5 : 4;
    const r = mulberry32(11 + (wingKind === 'shroud' ? 3 : 0));
    const tips = [];
    for (let i = 0; i < nF; i++) {
      const t = i / (nF - 1), th = THREE.MathUtils.lerp(0.55, -1.75, t);
      const len = R * (wingKind === 'razor' ? 0.55 + 0.45 * Math.sin(t * 2.6 + 0.4) : 0.8 + 0.2 * Math.cos(t * 2.0));
      tips.push(V(Math.cos(th) * len, -0.05 * i, Math.sin(th) * len));
    }
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0xcdd0d6, metalness: 0.8, roughness: 0.25, flatShading: true, side: THREE.DoubleSide, emissive: pal.glow, emissiveIntensity: 0.18 });
    mats.push(bladeMat);
    tips.forEach((tp, i) => {
      const len = tp.length();
      const fm = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, wingKind === 'razor' ? 0.06 : 0.06, len, 5)), wingKind === 'razor' ? plate : skin);
      fm.position.copy(tp).multiplyScalar(0.5); fm.lookAt(tp); fm.rotateX(Math.PI / 2); hand.add(fm);
      if (wingKind === 'razor') {
        const bs = new THREE.Shape(); bs.moveTo(0, 0); bs.lineTo(len * 0.55, 0.42); bs.lineTo(len, 0.0); bs.lineTo(len * 0.5, -0.14); bs.lineTo(0, 0);
        const bg = new THREE.ShapeGeometry(bs); bg.rotateX(-Math.PI / 2); // lay flat, x along length
        const bm = new THREE.Mesh(track(bg), bladeMat); bm.rotation.y = -Math.atan2(tp.z, tp.x); bm.position.y = tp.y * 0.5; hand.add(bm);
      }
    });
    if (wingKind !== 'razor') {
      const A = V(0.25, 0.0, -1.7);
      const verts = [], idx = [];
      const push = (v) => { verts.push(v.x, v.y, v.z); return verts.length / 3 - 1; };
      const w = push(V(0, 0, 0)); // wrist (hand-local origin)
      const ti = tips.map((t) => push(t));
      const ai = push(A.clone().sub(elbow)); const ri = push(V(0, 0, 0).sub(elbow));
      for (let i = 0; i < nF - 1; i++) {
        const a = tips[i], b = tips[i + 1];
        // scalloped edge point pulled toward the wrist
        const pull = wingKind === 'shroud' ? 0.35 + r() * 0.45 : wingKind === 'ember' ? 0.55 + r() * 0.25 : 0.7;
        const mid = a.clone().add(b).multiplyScalar(0.5).multiplyScalar(pull);
        const mi = push(mid);
        idx.push(w, ti[i], mi, w, mi, ti[i + 1]);
      }
      idx.push(w, ti[nF - 1], ai, w, ai, ri);
      const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); mg.setIndex(idx); mg.computeVertexNormals();
      const mm = wingKind === 'ember' ? new THREE.MeshStandardMaterial({ color: 0x1a0a05, emissive: 0xff6a1a, emissiveIntensity: 1.1, side: THREE.DoubleSide, roughness: 0.8 }) : membrane;
      if (wingKind === 'ember') mats.push(mm);
      hand.add(new THREE.Mesh(track(mg), mm));
      // knuckle claw
      addMesh(hand, coneZ(0.06, 0.5, 5), bone, 0, 0.1, 0, 0, 0, 0).rotation.set(0, 0.3, 0);
    }
    anim.wings.push({ root, hand, s });
  });

  // ---------- organ ----------
  const organ = new THREE.Group(); organ.position.set(0, 0.55 * mass, -0.1); body.add(organ);
  switch (loadout.organ) {
    case 'pulse': {
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; addMesh(organ, new THREE.ConeGeometry(0.05, 0.75, 4), bone, Math.cos(a) * 0.35, 0.3, Math.sin(a) * 0.35, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); }
      const h = addMesh(organ, new THREE.IcosahedronGeometry(0.3, 1), glow, 0, 0.35, 0); anim.pulse.push({ obj: h, f: 1.8, amp: 0.2 });
      break;
    }
    case 'brood': {
      [[0, 0.1, 0.35, 0.34], [0.3, 0.12, -0.15, 0.27], [-0.28, 0.1, -0.2, 0.3]].forEach(([x, y, z, rr], i) => {
        const e = addMesh(organ, new THREE.SphereGeometry(rr, 12, 10), new THREE.MeshStandardMaterial({ color: 0x1b2a18, emissive: pal.glow, emissiveIntensity: 0.55, roughness: 0.2, metalness: 0.1 }), x, y + rr * 0.7, z, 0, 0, 0, 1, 1.15, 1);
        mats.push(e.material); anim.pulse.push({ obj: e, f: 1.2 + i * 0.3, amp: 0.07 });
      });
      break;
    }
    case 'storm': {
      [-1, 1].forEach((s) => { addMesh(organ, new THREE.ConeGeometry(0.08, 0.95, 5), plate, 0.3 * s, 0.4, 0, 0, 0, -0.25 * s); addMesh(organ, new THREE.SphereGeometry(0.1, 6, 5), glow, 0.43 * s, 0.88, 0); });
      addMesh(organ, new THREE.TorusGeometry(0.24, 0.03, 6, 18), glow, 0, 0.3, 0, Math.PI / 2, 0, 0);
      const t = addMesh(organ, new THREE.TorusGeometry(0.34, 0.025, 6, 18), glow, 0, 0.3, 0, 0.2, 0, 0); anim.spin.push({ obj: t, ax: 'z', s: 3 });
      break;
    }
    default: { // quills
      for (let i = 0; i < 9; i++) { const t = i / 8 - 0.5; addMesh(organ, new THREE.ConeGeometry(0.06, 1.0 + (1 - Math.abs(t) * 1.4) * 0.8, 5), bone, t * 1.1, 0.2, -0.1 - Math.abs(t) * 0.3, -0.9, 0, -t * 1.2); }
    }
  }

  // ---------- tail ----------
  const tailRoot = new THREE.Group(); tailRoot.position.set(0, 0, -2.0); tailRoot.rotation.y = Math.PI; body.add(tailRoot);
  const nT = 9, segL = 0.62 * tailK;
  let parent = tailRoot;
  for (let i = 0; i < nT; i++) {
    const g = new THREE.Group(); if (i > 0) g.position.z = segL; parent.add(g);
    const r0 = 0.17 * (1 - i / (nT + 2)) + (loadout.tail === 'anchor' ? 0.06 : 0), r1 = 0.17 * (1 - (i + 1) / (nT + 2)) + (loadout.tail === 'anchor' ? 0.06 : 0);
    addMesh(g, segGeo(segL, Math.max(r0, 0.03), Math.max(r1, 0.03), 7), skin);
    if (i % 2 === 0) addMesh(g, new THREE.ConeGeometry(0.05, 0.28, 4), bone, 0, 0.16 * (1 - i / 12), segL * 0.4, -0.3);
    anim.tail.push({ obj: g, i });
    parent = g;
  }
  const tipG = new THREE.Group(); tipG.position.z = segL; parent.add(tipG);
  switch (loadout.tail) {
    case 'stinger': {
      addMesh(tipG, new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshStandardMaterial({ color: 0x15240f, emissive: 0x6dff3a, emissiveIntensity: 0.9, roughness: 0.3 }), 0, 0, 0.1).material && mats.push(tipG.children[0].material);
      const sg = new THREE.ConeGeometry(0.1, 1.5, 6); sg.rotateX(Math.PI / 2); sg.translate(0, 0, 0.75);
      addMesh(tipG, sg, bone, 0, 0.1, 0.2, -0.45);
      break;
    }
    case 'anchor': {
      addMesh(tipG, new THREE.IcosahedronGeometry(0.5, 0), plate, 0, 0, 0.4);
      for (let i = 0; i < 10; i++) { const a = i * 2.4, b = Math.acos(1 - 2 * (i + 0.5) / 10); const d = V(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)); const c = new THREE.Mesh(track(new THREE.ConeGeometry(0.09, 0.45, 5)), bone); c.position.copy(d).multiplyScalar(0.62).add(V(0, 0, 0.4)); c.quaternion.setFromUnitVectors(V(0, 1, 0), d); tipG.add(c); }
      break;
    }
    default: { // whip blade
      const bs = new THREE.Shape(); bs.moveTo(0, 0); bs.quadraticCurveTo(0.35, 0.7, 0, 1.9); bs.quadraticCurveTo(-0.35, 0.7, 0, 0);
      const bg = new THREE.ShapeGeometry(bs); bg.rotateX(-Math.PI / 2);
      addMesh(tipG, bg, new THREE.MeshStandardMaterial({ color: pal.plate, metalness: 0.6, roughness: 0.3, side: THREE.DoubleSide, emissive: pal.glow, emissiveIntensity: 0.25 }), 0, 0, 0).material && mats.push(tipG.children[0].material);
    }
  }

  root.traverse((o) => { if (o.isMesh) { o.castShadow = !mini; } });

  const api = {
    root, body, head, muzzle, pal, radius: 2.4, glowColor: new THREE.Color(pal.glow),
    update(t, dt, p = {}) {
      const flap = p.flap ?? 1, boost = p.boost ?? 0, bank = p.bank ?? 0, pitch = p.pitch ?? 0;
      const rate = (3.2 + boost * 3.5) * (1 + (wingKind === 'razor' ? 0.25 : 0) - (wingKind === 'shroud' ? 0.25 : 0));
      const amp = (0.5 - boost * 0.25) * flap;
      const ph = Math.sin(t * rate);
      anim.wings.forEach(({ root: r, hand: h, s }) => {
        r.rotation.z = (ph * amp + 0.12 - boost * 0.35) * -s * -1;
        r.rotation.y = -0.1 * s * (1 - boost) + 0;
        h.rotation.z = Math.sin(t * rate - 0.9) * amp * 0.7 * -s * -1 * (1 - boost * 0.5);
        h.rotation.y = boost * 0.35 * s;
      });
      anim.tail.forEach(({ obj, i }) => { obj.rotation.y = Math.sin(t * 2.0 - i * 0.55) * (0.1 + i * 0.012) * (1 + boost * 0.4); obj.rotation.x = Math.sin(t * 1.7 - i * 0.5) * 0.06 + (i === 0 ? 0.0 : 0); });
      anim.sway.forEach((s) => { s.obj.rotation[s.ax] = s.base + Math.sin(t * s.f + s.ph) * s.amp; });
      anim.flick.forEach((f) => { f.obj.rotation.x = f.base + Math.sin(t * f.f) * f.amp; });
      anim.spin.forEach((s) => { s.obj.rotation[s.ax] += dt * s.s; });
      anim.pulse.forEach((q) => { const k = 1 + Math.sin(t * q.f * 3) * q.amp; q.obj.scale.setScalar(k); });
      anim.arms.forEach((a) => { a.obj.rotation.x = a.baseX + Math.sin(t * 1.4 + a.s) * 0.06 - boost * 0.45; });
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, -bank, 1 - Math.exp(-6 * dt));
      body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, -pitch * 0.4, 1 - Math.exp(-6 * dt));
      body.position.y = Math.sin(t * 1.6) * 0.07;
    },
    dispose() { geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); },
  };
  return api;
}
