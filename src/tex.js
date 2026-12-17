// Procedural canvas textures: particles, decals, dragon hide, wing membrane, buildings, terrain detail.
import * as THREE from 'three';
import { mulberry32, makeNoise } from './util.js';

const cache = {};
const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true, rep = false) => {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4; t.needsUpdate = true; return t;
};
const once = (k, f) => cache[k] || (cache[k] = f());

export const glowTex = () => once('glow', () => {
  const [c, g] = mk(64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.22, 'rgba(255,255,255,0.6)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return tex(c);
});

export const ringTex = () => once('ring', () => {
  const [c, g] = mk(256); const gr = g.createRadialGradient(128, 128, 96, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.25)'); gr.addColorStop(0.82, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256); return tex(c);
});

// Ground telegraph: soft fill, hard rim and inward chevrons so it reads as "danger here".
export const warnTex = () => once('warn', () => {
  const [c, g] = mk(256); const cx = 128;
  const gr = g.createRadialGradient(cx, cx, 0, cx, cx, 124);
  gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.85, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0.0)');
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cx, 124, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 7; g.beginPath(); g.arc(cx, cx, 118, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 5; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.save(); g.translate(cx, cx); g.rotate(a); g.beginPath(); g.moveTo(96, -10); g.lineTo(84, 0); g.lineTo(96, 10); g.stroke(); g.restore(); }
  return tex(c);
});

export const sparkTex = () => once('spark', () => {
  const [c, g] = mk(64); g.translate(32, 32);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.15, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = i % 2 ? 7 : 31; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
  return tex(c);
});

export const smokeTex = () => once('smoke', () => {
  const [c, g] = mk(128); const n = makeNoise(7);
  const img = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const dx = (x - 64) / 64, dy = (y - 64) / 64, d = Math.sqrt(dx * dx + dy * dy);
    const v = n.fbm(x * 0.06, y * 0.06, 4); let a = Math.max(0, 1 - d) * (0.5 + v) ; a = Math.min(1, a * a * 1.6);
    const i = (y * 128 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 200 + v * 55; img.data[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0); return tex(c);
});

// Dragon hide: overlapping scale rows. Returns { map, normal, veins }.
export function hideTextures() {
  return once('hide', () => {
    const S = 256, [c, g] = mk(S), rnd = mulberry32(3);
    const h = new Float32Array(S * S);
    const rowH = 16, scW = 20;
    for (let row = -1; row < S / rowH + 2; row++) {
      for (let col = -1; col < S / scW + 2; col++) {
        const cx = col * scW + (row % 2 ? scW / 2 : 0), cy = row * rowH;
        for (let y = -rowH * 1.4; y < rowH * 0.6; y++) for (let x = -scW * 0.7; x < scW * 0.7; x++) {
          const px = ((Math.round(cx + x) % S) + S) % S, py = ((Math.round(cy + y) % S) + S) % S;
          const nx = x / (scW * 0.62), ny = (y + rowH * 0.3) / (rowH * 1.25);
          const d = nx * nx + ny * ny; if (d > 1 || y > rowH * 0.55) continue;
          const v = (1 - d) * 0.8 + 0.2 + (rnd() - 0.5) * 0.04;
          h[py * S + px] = Math.max(h[py * S + px] * 0.15, v);
        }
      }
    }
    const img = g.createImageData(S, S);
    for (let i = 0; i < S * S; i++) { const v = 70 + h[i] * 185; img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    const [nc, ng] = mk(S); const nimg = ng.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const l = h[y * S + ((x - 1 + S) % S)], r = h[y * S + ((x + 1) % S)], u = h[((y - 1 + S) % S) * S + x], d = h[((y + 1) % S) * S + x];
      let dx = (l - r) * 2.4, dy = (u - d) * 2.4, dz = 1; const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L;
      const i = (y * S + x) * 4; nimg.data[i] = (dx * 0.5 + 0.5) * 255; nimg.data[i + 1] = (dy * 0.5 + 0.5) * 255; nimg.data[i + 2] = (dz * 0.5 + 0.5) * 255; nimg.data[i + 3] = 255;
    }
    ng.putImageData(nimg, 0, 0);
    // veins: branching lines between scales
    const [vc, vg] = mk(S); vg.fillStyle = '#000'; vg.fillRect(0, 0, S, S); vg.strokeStyle = '#fff'; vg.lineCap = 'round';
    const branch = (x, y, a, len, w) => {
      if (w < 0.4 || len < 4) return; vg.lineWidth = w; vg.beginPath(); vg.moveTo(x, y);
      let px = x, py = y; for (let i = 0; i < len; i += 3) { a += (rnd() - 0.5) * 0.7; px += Math.cos(a) * 3; py += Math.sin(a) * 3; vg.lineTo(px, py); }
      vg.stroke(); branch(px, py, a + 0.6, len * 0.62, w * 0.65); branch(px, py, a - 0.6, len * 0.62, w * 0.65);
    };
    vg.shadowColor = '#fff'; vg.shadowBlur = 4;
    for (let i = 0; i < 7; i++) branch(rnd() * S, rnd() * S, rnd() * 6.28, 50 + rnd() * 40, 2.6);
    return { map: tex(c, true, true), normal: tex(nc, false, true), veins: tex(vc, true, true) };
  });
}

// Wing membrane: translucent leather with radiating veins and a burnt edge.
export const membraneTex = () => once('membrane', () => {
  const S = 256, [c, g] = mk(S), rnd = mulberry32(11), n = makeNoise(4);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = n.fbm(x * 0.03, y * 0.03, 4); const i = (y * S + x) * 4; const k = 150 + v * 90;
    img.data[i] = k; img.data[i + 1] = k * 0.92; img.data[i + 2] = k * 0.92; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = 'rgba(30,10,10,0.55)'; g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    let x = rnd() * S, y = rnd() * S, a = rnd() * 6.28; g.lineWidth = 0.8 + rnd() * 1.6; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 18; k++) { a += (rnd() - 0.5) * 0.5; x += Math.cos(a) * 6; y += Math.sin(a) * 6; g.lineTo(x, y); } g.stroke();
  }
  return tex(c, true, true);
});

function brickish(seed, base, draw) { const [c, g] = mk(256); g.fillStyle = base; g.fillRect(0, 0, 256, 256); draw(g, mulberry32(seed)); return tex(c, true, true); }

// Half-timbered plaster wall with a lit window band.
export const wallTex = () => once('wall', () => brickish(21, '#5a4a3c', (g, r) => {
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < 0.5 ? 0 : 255},${r() < 0.5 ? 0 : 230},${200},${r() * 0.05})`; g.fillRect(r() * 256, r() * 256, 2 + r() * 6, 2 + r() * 6); }
  g.fillStyle = '#20150f';
  [0, 122, 244].forEach((x) => g.fillRect(x, 0, 12, 256)); g.fillRect(0, 0, 256, 12); g.fillRect(0, 124, 256, 10); g.fillRect(0, 244, 256, 12);
  g.save(); g.translate(0, 0); g.lineWidth = 9; g.strokeStyle = '#20150f'; g.beginPath(); g.moveTo(12, 124); g.lineTo(122, 12); g.moveTo(134, 12); g.lineTo(244, 124); g.stroke(); g.restore();
}));
export const roofTex = () => once('roof', () => brickish(22, '#2a1c1e', (g, r) => {
  for (let y = 0; y < 256; y += 16) for (let x = (y / 16) % 2 ? -12 : 0; x < 256; x += 24) {
    const k = 30 + r() * 26; g.fillStyle = `rgb(${k + 12},${k * 0.7},${k * 0.75})`; g.beginPath(); g.moveTo(x + 1, y); g.lineTo(x + 23, y); g.lineTo(x + 23, y + 12); g.quadraticCurveTo(x + 12, y + 18, x + 1, y + 12); g.fill();
  }
}));
export const stoneTex = () => once('stone', () => brickish(23, '#3a3740', (g, r) => {
  for (let y = 0; y < 256; y += 32) for (let x = (y / 32) % 2 ? -24 : 0; x < 256; x += 48) {
    const k = 52 + r() * 30; g.fillStyle = `rgb(${k},${k * 0.97},${k * 1.08})`; g.fillRect(x + 2, y + 2, 44, 28);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x + 2, y + 24, 44, 6);
  }
}));
export const woodTex = () => once('wood', () => brickish(24, '#3a2618', (g, r) => {
  for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(0,0,0,${0.1 + r() * 0.25})`; g.lineWidth = 1 + r() * 3; const y = r() * 256; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + r() * 10, 160, y - r() * 10, 256, y); g.stroke(); }
}));

// Terrain detail (tiling): mottled grass, dirt and stones, as a grey map that multiplies vertex colour.
export const groundTex = () => once('ground', () => {
  const S = 256, [c, g] = mk(S), n = makeNoise(9), r = mulberry32(5);
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const v = n.fbm(x / 22, y / 22, 4) * 0.6 + n.fbm(x / 5, y / 5, 2) * 0.4; const k = 150 + (v - 0.5) * 140;
    const i = (y * S + x) * 4; img.data[i] = k; img.data[i + 1] = k; img.data[i + 2] = k; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (let i = 0; i < 1400; i++) { const k = r() < 0.5 ? 255 : 40; g.fillStyle = `rgba(${k},${k},${k},${0.08 + r() * 0.1})`; g.fillRect(r() * S, r() * S, 1, 2 + r() * 4); }
  return tex(c, true, true);
});

// Claw slash crescent for the AoE sweep.
export const slashTex = () => once('slash', () => {
  const [c, g] = mk(256); g.translate(128, 128);
  for (let k = 0; k < 3; k++) {
    const rr = 86 + k * 14; const gr = g.createLinearGradient(-rr, 0, rr, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = gr; g.lineWidth = 9 - k * 2; g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, rr, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
  }
  return tex(c);
});
