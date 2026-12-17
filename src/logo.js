// The title logo, baked once at startup: the word is set in the display face, then shaded pixel by pixel like
// cast metal. Three layers (a dark iron border, a rounded gold wire, and a bevelled gold-to-blood face) are lit
// by one key light and a painted environment (warm sky above, a dark horizon band, blood-red bounce below),
// so every bevel catches a reflection. Static glints are painted on the brightest highlights.
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// two-pass chamfer distance (to the nearest pixel outside the shape), good enough for bevels
function chamfer(alpha, w, h) {
  const d = new Float32Array(w * h), INF = 1e6, D = Math.SQRT2;
  for (let i = 0; i < w * h; i++) d[i] = alpha[i] > 0.5 ? INF : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!d[i]) continue; let v = d[i];
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) { v = Math.min(v, d[i - w] + 1); if (x > 0) v = Math.min(v, d[i - w - 1] + D); if (x < w - 1) v = Math.min(v, d[i - w + 1] + D); }
    d[i] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; if (!d[i]) continue; let v = d[i];
    if (x < w - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < h - 1) { v = Math.min(v, d[i + w] + 1); if (x < w - 1) v = Math.min(v, d[i + w + 1] + D); if (x > 0) v = Math.min(v, d[i + w - 1] + D); }
    d[i] = v;
  }
  return d;
}
function blur3(a, w, h) {
  const o = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    o[i] = (a[i] * 4 + a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) * 0.125 + (a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1]) * 0.0625;
  }
  return o;
}
function hash(x, y) { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
}

// the painted environment, indexed by a reflection vector in screen space (x right, y down, z to the viewer)
function env(rx, ry, rz, out) {
  const up = -ry;
  let r, g, b;
  if (up > 0.06) { const t = smooth(0.06, 0.85, up); r = lerp(0.42, 1.28, t); g = lerp(0.22, 1.06, t); b = lerp(0.18, 0.74, t); }
  else if (up > -0.22) { const t = smooth(-0.22, 0.06, up); r = lerp(0.1, 0.16, t); g = lerp(0.03, 0.07, t); b = lerp(0.05, 0.08, t); }
  else { const t = smooth(-0.22, -0.9, up); r = lerp(0.16, 0.78, t); g = lerp(0.03, 0.08, t); b = lerp(0.04, 0.06, t); }
  // a soft window of light up and to the left
  const win = Math.max(0, -rx * 0.5 + up * 0.62 + rz * 0.6 - 0.78) * 7;
  out[0] = r + win * 1.1; out[1] = g + win; out[2] = b + win * 0.8;
}

// gold at the crown of the letters, burning down into blood
const FACE = [[0, [1.0, 0.88, 0.62]], [0.22, [0.93, 0.7, 0.36]], [0.42, [0.66, 0.34, 0.13]], [0.6, [0.36, 0.05, 0.04]], [0.8, [0.42, 0.05, 0.045]], [1, [0.16, 0.01, 0.015]]];
function ramp(stops, t, out) {
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0] || i === stops.length - 1) {
    const [t0, a] = stops[i - 1], [t1, b] = stops[i], k = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    out[0] = lerp(a[0], b[0], k); out[1] = lerp(a[1], b[1], k); out[2] = lerp(a[2], b[2], k); return;
  }
}

export async function bakeLogo(text, size) {
  const t0 = performance.now();
  const FS = Math.round(size), font = `800 ${FS}px "Grenze Gotisch", Georgia, serif`;
  try { await document.fonts.load(font, text); } catch (_) { /* fall back to whatever is there */ }
  const mc = document.createElement('canvas').getContext('2d'); mc.font = font;
  const spacing = FS * 0.04; if ('letterSpacing' in mc) mc.letterSpacing = spacing + 'px';
  const mt = mc.measureText(text);
  const asc = mt.actualBoundingBoxAscent || FS * 0.8, desc = mt.actualBoundingBoxDescent || FS * 0.2;
  const pad = Math.round(FS * 0.17), W = Math.ceil(mt.width + pad * 2), H = Math.ceil(asc + desc + pad * 2), by = pad + asc, N = W * H;
  const mask = (stroke) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    g.font = font; if ('letterSpacing' in g) g.letterSpacing = spacing + 'px'; g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = 'round';
    if (stroke) { g.lineWidth = stroke; g.strokeText(text, pad, by); } g.fillText(text, pad, by);
    const d = g.getImageData(0, 0, W, H).data, a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = d[i * 4 + 3] / 255; return { a, c };
  };
  const face = mask(0), rimW = FS * 0.026, rim = mask(rimW * 2), outW = FS * 0.058, outer = mask(outW * 2);
  // drop shadow from the outer shape
  const sc = document.createElement('canvas'); sc.width = W; sc.height = H; const sg = sc.getContext('2d');
  sg.filter = `blur(${Math.round(FS * 0.035)}px)`; sg.drawImage(outer.c, 0, Math.round(FS * 0.035)); sg.filter = 'none';
  const sd = sg.getImageData(0, 0, W, H).data;

  // heights: the face is chiselled (two facets meeting in a ridge down each stroke, flat where a stroke is wide),
  // the rim is a round wire, the iron border has a small chamfer
  const bev = FS * 0.05, ridge = FS * 0.065;
  const dF = chamfer(face.a, W, H), dR = chamfer(rim.a, W, H), dO = chamfer(outer.a, W, H);
  const hF = new Float32Array(N), hR = new Float32Array(N), hO = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = Math.min(1, dF[i] / bev); hF[i] = Math.sqrt(1 - (1 - t) * (1 - t)) * bev * 0.35 + Math.min(dF[i], ridge) * 0.62;
    const r = Math.min(1, dR[i] / rimW); hR[i] = Math.sqrt(Math.max(0, 1 - (2 * r - 1) * (2 * r - 1))) * rimW * 0.8;
    const o = Math.min(1, dO[i] / (FS * 0.02)); hO[i] = o * FS * 0.012;
  }
  const HF = blur3(hF, W, H), HR = blur3(hR, W, H), HO = blur3(hO, W, H);

  const img = new ImageData(W, H), px = img.data, E = [0, 0, 0], B = [0, 0, 0];
  const Lx = -0.42, Ly = -0.68, Lz = 0.6, Ll = Math.hypot(Lx, Ly, Lz), lx = Lx / Ll, ly = Ly / Ll, lz = Lz / Ll;
  const top = by - asc, cap = asc + desc * 0.4, ns = 0.9 / FS * 22;
  const spots = [], C = new Float32Array(4);
  const shade = (Hh, i, x, y, base, metal, gloss, bump) => {
    let nx = -(Hh[i + 1] - Hh[i - 1]) * 0.5, ny = -(Hh[i + W] - Hh[i - W]) * 0.5;
    // fine brushed grain: long horizontal streaks, so highlights smear sideways like worked metal
    if (bump) { nx += (vnoise(x * ns * 0.1, y * ns * 5) - 0.5) * bump; ny += (vnoise(x * ns * 0.1 + 31.7, y * ns * 5 + 11.3) - 0.5) * bump * 2; }
    const nl = Math.hypot(nx, ny, 1), Nx = nx / nl, Ny = ny / nl, Nz = 1 / nl;
    const diff = Math.max(0, Nx * lx + Ny * ly + Nz * lz);
    const rx = 2 * Nz * Nx, ry = 2 * Nz * Ny, rz = 2 * Nz * Nz - 1; env(rx, ry, rz, E);
    // specular lobes rl^48 and rl^256 by repeated squaring (Math.pow is the slow part of a bake)
    const rl = Math.max(0, rx * lx + ry * ly + rz * lz); let spec = 0;
    if (rl > 0.45) { const r2 = rl * rl, r4 = r2 * r2, r8 = r4 * r4, r16 = r8 * r8, r32 = r16 * r16, r64 = r32 * r32, r128 = r64 * r64; spec = (r32 * r16 * 0.9 + r128 * r128 * 2.4) * gloss; }
    const amb = 0.16 + 0.5 * diff;
    C[0] = base[0] * (amb + E[0] * metal) + spec; C[1] = base[1] * (amb + E[1] * metal) + spec * 0.92; C[2] = base[2] * (amb + E[2] * metal) + spec * 0.75; C[3] = spec;
    return C;
  };
  const IRON = [0.1, 0.078, 0.072], GILT = [0.86, 0.68, 0.38], even = (x, y) => ((x | y) & 3) === 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, aO = outer.a[i], aS = sd[i * 4 + 3] / 255 * 0.85;
    let r = 0, g = 0, b = 0, a = aS; // shadow is black
    if (aO > 0) {
      // iron border, with blood light catching its lower edges
      const c = shade(HO, i, x, y, IRON, 0.5, 0.5, 0);
      const Ny = -(HO[i + W] - HO[i - W]) * 0.5; c[0] += Math.max(0, Ny) * 0.5; c[1] += Math.max(0, Ny) * 0.05;
      const na = aO + a * (1 - aO); r = (c[0] * aO) / na; g = (c[1] * aO) / na; b = (c[2] * aO) / na; a = na;
    }
    const aR = rim.a[i];
    if (aR > 0) {
      const c = shade(HR, i, x, y, GILT, 0.95, 1.1, 0);
      const na = aR + a * (1 - aR); r = (c[0] * aR + r * a * (1 - aR)) / na; g = (c[1] * aR + g * a * (1 - aR)) / na; b = (c[2] * aR + b * a * (1 - aR)) / na; a = na;
      if (c[3] > 0.9 && even(x, y)) spots.push([x, y, c[3]]);
    }
    const aF = face.a[i];
    if (aF > 0) {
      ramp(FACE, (y - top) / cap, B);
      const c = shade(HF, i, x, y, B, 0.9, 1, 0.03);
      // a little ambient occlusion where the bevel meets the rim, and a polished sheen across the upper face
      const occ = 0.6 + 0.4 * Math.min(1, dF[i] / (bev * 0.5)), sheen = smooth(0.5, 0.08, (y - top) / cap) * 0.22 * Math.min(1, dF[i] / bev);
      c[0] = c[0] * occ + sheen; c[1] = c[1] * occ + sheen * 0.9; c[2] = c[2] * occ + sheen * 0.7;
      const na = aF + a * (1 - aF); r = (c[0] * aF + r * a * (1 - aF)) / na; g = (c[1] * aF + g * a * (1 - aF)) / na; b = (c[2] * aF + b * a * (1 - aF)) / na; a = na;
      if (c[3] > 1.1 && even(x, y)) spots.push([x, y, c[3]]);
    }
    // gentle filmic shoulder so the hottest reflections roll off instead of clipping
    const f = (v) => (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14);
    const o = i * 4; px[o] = Math.min(255, f(r) * 255); px[o + 1] = Math.min(255, f(g) * 255); px[o + 2] = Math.min(255, f(b) * 255); px[o + 3] = a * 255;
  }
  const out = document.createElement('canvas'); out.width = W; out.height = H; const og = out.getContext('2d'); og.putImageData(img, 0, 0);
  // glints on a few of the brightest highlights, spread across the word
  spots.sort((p, q) => q[2] - p[2]); const picked = [];
  for (const s of spots) { if (picked.length >= 3) break; if (picked.every((p) => Math.abs(p[0] - s[0]) > W * 0.14)) picked.push(s); }
  og.globalCompositeOperation = 'lighter';
  picked.forEach(([x, y], k) => {
    const R = FS * (k === 0 ? 0.17 : 0.11), gr = og.createRadialGradient(x, y, 0, x, y, R * 0.45);
    gr.addColorStop(0, 'rgba(255,250,235,0.95)'); gr.addColorStop(0.25, 'rgba(255,214,150,0.45)'); gr.addColorStop(1, 'rgba(255,170,90,0)');
    og.fillStyle = gr; og.beginPath(); og.arc(x, y, R * 0.45, 0, Math.PI * 2); og.fill();
    for (const [dx, dy, L] of [[1, 0, 1], [0, 1, 0.75], [0.7, 0.7, 0.35], [0.7, -0.7, 0.35]]) {
      const lg = og.createLinearGradient(x - dx * R * L, y - dy * R * L, x + dx * R * L, y + dy * R * L);
      lg.addColorStop(0, 'rgba(255,220,170,0)'); lg.addColorStop(0.5, 'rgba(255,248,230,0.9)'); lg.addColorStop(1, 'rgba(255,220,170,0)');
      og.strokeStyle = lg; og.lineWidth = Math.max(1, FS * 0.006); og.beginPath(); og.moveTo(x - dx * R * L, y - dy * R * L); og.lineTo(x + dx * R * L, y + dy * R * L); og.stroke();
    }
  });
  og.globalCompositeOperation = 'source-over';
  // a mask of the metal (rim and face) for the light sweep that runs across the logo
  const mk = document.createElement('canvas'); mk.width = W; mk.height = H; mk.getContext('2d').drawImage(rim.c, 0, 0);
  const maskUrl = await new Promise((res) => mk.toBlob((bl) => res(bl ? URL.createObjectURL(bl) : ''), 'image/png'));
  const fA = mt.fontBoundingBoxAscent || FS * 0.9, fD = mt.fontBoundingBoxDescent || FS * 0.25, base = (0.95 * FS - (fA + fD)) / 2 + fA;
  return { canvas: out, maskUrl, k: W / FS, width: W, height: H, ms: performance.now() - t0,
    // offsets (in em) that put the baked glyphs where a .95em line with .06em bottom padding would have set them
    top: (base - asc - pad) / FS, bottom: (1.01 * FS - base - desc - pad) / FS };
}
