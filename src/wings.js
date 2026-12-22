import * as THREE from 'three';
import { mulberry32 } from './util.js';
import { V, tint } from './sculpt.js';

// One pigment mask for every web. UVs follow the fingers even as the
// trailing edge scallops, so the markings bend with the skin.
let mask;
function wingMask() {
  if (mask) return mask;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d'), rand = mulberry32(81);
  const fade = ctx.createLinearGradient(0, 0, 0, 512);
  for (const [p, c] of [[0,'#070707'],[.06,'#373737'],[.19,'#161616'],[.49,'#585858'],[.85,'#1a1a1a'],[1,'#090909']]) fade.addColorStop(p,c);
  ctx.fillStyle = fade;
  ctx.fillRect(0,0,512,512);
  for (let i = 0; i < 72; i++) {
    const x = rand()*512, bend = 25*rand();
    ctx.beginPath();
    ctx.moveTo(x,512);
    ctx.bezierCurveTo(x-bend,305,x+2*bend,185,x,rand()*120);
    ctx.strokeStyle = i%5 ? '#00000048' : '#ffffff29';
    ctx.lineWidth = rand()*3;
    ctx.stroke();
  }
  for (let i = 0; i < 380; i++) {
    ctx.fillStyle = rand() < .8 ? '#09090977' : '#ffffff66';
    ctx.beginPath();
    ctx.ellipse(rand()*512,rand()*370,1+rand()*2,rand()*4,0,0,Math.PI*2);
    ctx.fill();
  }
  // Match the vascular branches on both sides of the central marking.
  for (let half = 0; half < 2; half++) {
    for (let i = 0; i < 6; i++) {
      const y = 69 + i*57;
      ctx.beginPath();
      ctx.moveTo(14, y+116);
      ctx.bezierCurveTo(62, y+8, 140, y+57, 254, y-38);
      ctx.strokeStyle = '#090909';
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = '#909090';
      ctx.lineWidth = 2;
      ctx.stroke();
      for (let j = 0; j < 3; j++) {
        ctx.beginPath();
        ctx.ellipse(47+j*31, y+42-j*10, 4-j, 9-j, .6, 0, Math.PI*2);
        ctx.fillStyle = '#bcbcbc';
        ctx.fill();
      }
    }
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ['#090909','#cccccc','#111111','#ffffff'][i];
      ctx.beginPath();
      ctx.moveTo(256,30+i*11);
      ctx.quadraticCurveTo(256+(175-36*i),122,256,257-i*36);
      ctx.fill();
    }
    for (const y of [21,59,84]) {
      ctx.beginPath();
      ctx.moveTo(256,y+8);
      ctx.quadraticCurveTo(96, y+18,0, y*2.35);
      ctx.strokeStyle = y === 21 ? '#bababa' : '#101010';
      ctx.lineWidth = y === 21 ? 4 : 12;
      ctx.stroke();
    }
    ctx.translate(512,0);
    ctx.scale(-1,1);
  }
  mask = new THREE.CanvasTexture(canvas);
  mask.colorSpace = THREE.SRGBColorSpace;
  return mask;
}

// Wing roots scale with the skeleton. Each bloodline has a different trailing silhouette.
export function buildWings(dragon, sculpt) {
  const {body, pal, hideMat, veinMat} = dragon;
  const shroud = dragon.bl.id === 'void', fire = dragon.bl.id === 'ember';
  const frost = dragon.bl.id === 'frost', storm = dragon.bl.id === 'storm';
  const glow = tint(dragon.bl.color, 1.5), ivory = pal.horn, plate = tint(pal.plate, 2.2);
  const carve = (g,c,r,n,axis) => sculpt.sweep(g,hideMat,c,r,n,axis);
  const shine = (g,c,r) => sculpt.sweep(g,veinMat,c,r,6);
  const joint = (parent,x=0,y=0,z=0) => {
    const g = new THREE.Group();
    g.position.set(x,y,z);
    parent.add(g);
    return g;
  };
  const web = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, vertexColors: true, roughness: .72,
    emissive: dragon.bl.color, emissiveMap: wingMask(), emissiveIntensity: 1
  });
  dragon.memMat = web;
  // Derive the billow amplitude and lag from the UVs. The wrist hinge and
  // the fingers have zero weight, so the moving webs stay stitched to bone.
  const phaseUniform = { value: 0 };
  const liftUniform = { value: 0 };
  web.onBeforeCompile = shader => {
    shader.uniforms.wingPhase = phaseUniform;
    shader.uniforms.wingLift = liftUniform;
    shader.vertexShader = 'uniform float wingPhase, wingLift;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float billow = sin(3.14159265 * uv.x) * uv.y;
        transformed.y += wingLift * billow * sin(wingPhase - 2.7 * uv.y);
      `);
  };
  dragon.edgeMat.onBeforeCompile = web.onBeforeCompile;
  const color = tint(pal.plate, 1.6).lerp(dragon.glowCol, .14);
  const width = 2.11, rise = .68, reach = .84;
  const joints = [];
  for (const s of [-1,1]) {
    const shoulder = joint(body,.34*s,.32,.56);
    const wing = joint(shoulder);
    wing.scale.x = s;
    const wrist = joint(wing,width,rise,reach);
    joints.push({s, shoulder, wrist});
    const arm = [[-.1,-.1,0,.23],[.44,.09,-.18,.26],[.85,.24,-.14,.18],
      [1.51,.52,.43,.14],[width,rise,reach,.19]];
    carve(wing, plate, arm,10,[0,1,0]);
    carve(wing, ivory, [[.34,.16,-.03,.045],[.82,.36,-.09,.108],[1.56,.63,.46,.081],[width,rise+.1,reach,.04]],8,[0,1,0]);
    shine(wing, glow, [[.34,.19,.04,0],[.85,.25,.03,.058],[1.54,.51,.58,.038],[width,rise,reach+.13,0]]);
    carve(wrist, ivory, [[-.23,-.03,-.16,.15],[0,.06,0,.196],[.09,.23,.22,.108],[.16,.31,.45,.052],[.25,.28,.72,0]]);
    carve(wrist, plate, [[-.19,0,-.16,.154],[.05,.06,-.02,.196],[.44,.08,.12,.108],[.81,.16,.1,0]],8,[0,1,0]);

    // A narrow row of overlapping coverts protects the load-bearing arm.
    for (let i = 0; i < 4; i++) {
      const u = i/4, x = .81+u*1.24, y = .27+u*.47, z = -.15+u*.93;
      carve(wing, plate, [[x+.1,y,z+.08,.078],[x+.075,y+.116,z-.095,.163,.092],
        [x+.14,y+.13,z-.46,.106,.053],[x+.27,y+.17,z-.88+u*.36,0]]);
      shine(wing, glow, [[x+.055,y+.206,z-.09,0],[x+.09,y+.213,z-.19,.033],
        [x+.19,y+.169,z-.56+u*.14,0]]);
    }
    // Rays originate at the wrist. The last outer ray lies on the Z hinge
    // and is also the first edge of the stationary inner sail.
    const fan = [[3.73,-.4,-1.73],[3.04,-.68,-3.13],[2.06,-.72,-4.13],[.95,-.44,-4.63],[0,0,-4.38]];
    const inner = [[0,0,-4.38],[-1.2,-.39,-3.63],[-width,-rise,-2.29],[-width,-rise,-reach]];
    const offset = V(width,rise,reach);
    function sail(parent, rays, outer) {
      const {positions, colors, indices, uv} = sculpt.surface(parent, web);
      function ray(i, t) {
        const v = V(...rays[i]).multiplyScalar(t);
        const bow = 4*t*(1-t);
        if (outer && i === 0) v.z += .44*bow;
        if (outer && i < rays.length-1) v.y += .18*bow;
        if (!outer && i === rays.length-1) {
          // Follow the bend of the wing arm at the leading edge.
          const h = (1-t)*(arm.length-1);
          const k = Math.min(Math.floor(h),arm.length-2);
          return V(...arm[k]).lerp(V(...arm[k+1]),h-k);
        }
        return outer ? v : v.add(offset);
      }
      for (let i = 0; i < rays.length-1; i++) {
        const leading = outer && !i;
        const rings = [];
        for (let j = 0; j <= 8; j++) {
          const t = j/8, p = ray(i,t);
          rings.push([...p.toArray(),(leading ? .147 : .085)*(1-.87*t)]);
        }
        carve(parent, plate, rings, 7,[0,1,0]);
        if (i === 0 || (outer && i === 2)) {
          const edge = rings.map(([x,y,z,r],j) => [x,y+r*.88,z,r*.46,r*.32,j ? 1 : .35]);
          carve(parent, ivory, edge,6,[0,1,0]);
        }
        if (outer) {
          const end = ray(i,1), base = ray(i,.9);
          const barb = end.clone().sub(base).multiplyScalar(leading ? 1.38 : .76);
          barb.y -= .12;
          carve(parent, ivory, [[...base.toArray(),.017],[...end.toArray(),leading ? .064 : .041],
            [...end.clone().add(barb).toArray(),0]],6,[0,1,0]);
        }
        // A narrow emissive hem follows the exact same scallop as the web.
        const hem = sculpt.surface(parent, dragon.edgeMat);
        const nx = shroud ? 24 : 12, ny = 8;
        for (let j = 0; j <= nx; j++) {
          const u = j/nx, scallop = Math.sin(Math.PI*u);
          const tears = shroud ? .21*Math.pow(Math.abs(Math.sin(u*5*Math.PI)),8)
            : storm ? .14*((j%4)/3) : frost ? .1*Math.abs(Math.sin(u*3*Math.PI)) : 0;
          const end = 1 - scallop*((fire ? .29 : .22)+tears);
          for (let k = 0; k <= ny; k++) {
            const v = k/ny, t = v*end;
            const p = ray(i,t).lerp(ray(i+1,t),u);
            p.y += scallop*(.24*Math.sin(t*Math.PI)-.11*t);
            const n = positions.length/3;
            positions.push(p.x,p.y,p.z);
            uv.push(u,v);
            const shade = (.28+scallop*.89)*(.52+.6*v);
            colors.push(color.r*shade,color.g*shade,color.b*shade);
            if (k === ny) {
              const m = hem.positions.length/3;
              const origin = outer ? V(0,0,0) : offset;
              const innerEdge = p.clone().lerp(origin,.039);
              hem.positions.push(p.x,p.y+.007,p.z,innerEdge.x,innerEdge.y+.007,innerEdge.z);
              hem.colors.push(1,1,1,1,1,1);
              hem.uv.push(u,v,u,v-.039);
              if (j) hem.indices.push(m-2,m-1,m,m,m-1,m+1);
            }
            if (j && k) indices.push(n-ny-2,n-ny-1,n);
            if (j && k > 1) indices.push(n-ny-2,n,n-1);
          }
        }
      }
    }
    sail(wing, inner, false);
    sail(wrist, fan, true);
    if (frost || storm) {
      // Crystal blades fan out from the leading knuckle.
      for (let i = 0; i < 4; i++) {
        const x = .45 + i*.45;
        carve(wrist, frost ? 0xa3ecff : 0xa999ed, [[x-.38,0,-.24,.07],
          [x,.14,-.19,.125,.1],[x+.86,.26,-.26-i*.16,0]], 5,[0,1,0]);
      }
    }
  }
  return (span, phase, amp, boost) => {
    const ph = Math.sin(phase);
    phaseUniform.value = phase;
    liftUniform.value = amp * (shroud ? .82 : .56);
    for (const {s, shoulder, wrist} of joints) {
      shoulder.scale.set(span, Math.sqrt(span), span);
      shoulder.rotation.z = s*(ph*amp*.8 + .15 - boost*.24);
      shoulder.rotation.y = s*(.04 + boost*.32);
      wrist.rotation.z = Math.sin(phase-.9)*amp*.84*(1-boost*.5) - .18;
    }
  };
}
