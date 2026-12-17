// Small math + noise helpers shared by every module.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export const smooth = (t) => t * t * (3 - 2 * t);
export const TAU = Math.PI * 2;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seeded value noise with fbm, good enough for terrain and textures.
export function makeNoise(seed = 1) {
  const r = mulberry32(seed);
  const P = new Uint8Array(512);
  const base = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = base[i]; base[i] = base[j]; base[j] = t; }
  for (let i = 0; i < 512; i++) P[i] = base[i & 255];
  const val = new Float32Array(256).map(() => r());
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  function n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const a = val[P[P[X] + Y]], b = val[P[P[X + 1] + Y]];
    const c = val[P[P[X] + Y + 1]], d = val[P[P[X + 1] + Y + 1]];
    const u = f(xf), v = f(yf);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  function fbm(x, y, oct = 4) {
    let s = 0, amp = 0.5, fr = 1, tot = 0;
    for (let i = 0; i < oct; i++) { s += n2(x * fr, y * fr) * amp; tot += amp; amp *= 0.5; fr *= 2.03; }
    return s / tot;
  }
  return { n2, fbm };
}

export const isTouch = () =>
  typeof window !== 'undefined' &&
  ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
  !!window.matchMedia && window.matchMedia('(pointer:coarse)').matches;

export const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const hex = (c) => '#' + c.toString(16).padStart(6, '0');
