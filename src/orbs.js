// The health and stamina orbs: liquid in a glass ball, drawn by a small shader into a canvas inside each orb's
// glass. The ray for each pixel is refracted into the ball and marched through it: the liquid is a slow,
// domain-warped swirl that is brighter near its surface and darker in the depths (and thin at the rim, so the
// limb darkens); its surface is a tilted, rippling plane seen a little from above, with a reflection and a
// meniscus where it climbs the glass. The liquid sloshes on a spring when the dragon banks and when a blow
// lands. Over it all sits the glass: a fresnel rim, a paned window highlight, a caustic, and the shadow of its
// gilt setting. Each orb has its own tiny WebGL context; if one can't be made the CSS liquid stays.
import { clamp, damp } from './util.js';

const VS = 'attribute vec2 a; varying vec2 v; void main(){ v = a; gl_Position = vec4(a, 0.0, 1.0); }';
const FS = (prec) => `precision ${prec} float;
varying vec2 v;
uniform float uT, uSw, uPulse, uL, uG, uTilt, uA, uFlash, uLow, uLock, uChurn, uPx, uGold;
uniform vec3 uDeep, uMid, uHot, uGhost;
float h3(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 0.0)), h3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(h3(i + vec3(0.0, 0.0, 1.0)), h3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 1.0)), h3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// octaves are rotated against each other so the value-noise lattice never lines up into streaks
const mat3 M = mat3(0.0, 0.8, 0.6, -0.8, 0.36, -0.48, -0.6, -0.48, 0.64);
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * n3(p); p = M * p * 2.07 + vec3(3.1, 1.7, 5.3); a *= 0.5; } return s / 0.875; }
// the liquid's surface height over (x, z): a tilted plane, a slow standing slosh and ripples that never quite stop
float surf(vec3 p, float L) {
  float w = sin(p.x * 3.1 + uT * 2.2) * 0.6 + sin(p.z * 3.6 - uT * 1.8 + p.x * 1.4) * 0.4;
  float r = sin(p.x * 9.0 - uT * 3.1) * sin(p.z * 8.0 + uT * 2.7);
  return L + uTilt * p.x + uA * 0.075 * w + (0.004 + uA * 0.018) * r;
}
// light given off by the liquid at a point, depth below its surface
vec3 liquid(vec3 P, float depth) {
  vec3 q = M * (P * 1.9) + vec3(0.0, -uSw * 0.06, uSw * 0.1);
  float w = n3(q * 0.8 + vec3(uSw * 0.05, 0.0, 0.0));
  float n = fbm(q + vec3(w * 1.8, w * 1.2, 0.0));
  vec3 c = mix(uDeep, uMid, smoothstep(0.18, 0.55, n));
  c = mix(c, uHot, smoothstep(0.55, 0.9, n) * 0.9);
  // lit from within: brightest where the ray passes the heart of the ball, dimmer in the depths
  c *= (0.7 + 0.75 * exp(-dot(P, P) * 2.2)) * mix(1.35, 0.72, smoothstep(0.0, 1.3, depth));
  if (uGold > 0.5) {
    // molten gold carries flakes that catch the light; boosting stirs them
    float fl = n3(M * P * 10.0 + vec3(0.0, -uSw * (0.35 + uChurn * 2.0), uSw * 0.15));
    c += uHot * pow(fl, 34.0) * (3.2 + uChurn * 6.0);
  }
  return c;
}
void main() {
  vec2 p = v; float r = length(p);
  float cover = 1.0 - smoothstep(1.0 - uPx * 1.5, 1.0 + uPx * 0.5, r);
  if (cover <= 0.0) { gl_FragColor = vec4(0.0); return; }
  float q = sqrt(max(0.0, 1.0 - r * r));
  // we look slightly down into the ball
  vec3 D = vec3(0.0, -0.2, -0.9798), U = vec3(0.0, 0.9798, -0.2);
  vec3 P0 = vec3(p.x, 0.0, 0.0) + U * p.y - D * q;
  vec3 Rd = refract(D, P0, 0.88);
  float len = max(0.0, -2.0 * dot(P0, Rd));
  // where does the ray meet the liquid? step along it to the first crossing, then bisect (robust through big waves)
  float k = Rd.y - uTilt * Rd.x, a0 = P0.y - uTilt * P0.x;
  float f0 = P0.y - surf(P0, uL), sIn = 0.0, sHit = -1.0, ghost = 0.0;
  if (f0 > 0.0) {
    float lo = 0.0, hi = -1.0;
    for (int i = 1; i <= 8; i++) { float s = len * float(i) / 8.0; vec3 P = P0 + Rd * s; if (hi < 0.0) { if (P.y - surf(P, uL) < 0.0) hi = s; else lo = s; } }
    if (hi > 0.0) {
      for (int i = 0; i < 4; i++) { float m = 0.5 * (lo + hi); vec3 P = P0 + Rd * m; if (P.y - surf(P, uL) < 0.0) hi = m; else lo = m; }
      sIn = 0.5 * (lo + hi); sHit = sIn;
    } else sIn = len;
  }
  // then march only the liquid part of the ray, front to back
  const int N = 12;
  float ds = (len - sIn) / float(N);
  vec3 acc = vec3(0.0); float T = 1.0;
  if (ds > 0.0) for (int i = 0; i < N; i++) {
    vec3 P = P0 + Rd * (sIn + (float(i) + 0.5) * ds);
    float a = 1.0 - exp(-ds * 3.2);
    acc += T * liquid(P, max(0.0, surf(P, uL) - P.y)) * a; T *= 1.0 - a;
  }
  // what is left shows the back of the ball: dark glass, lit by the liquid just above its surface
  vec3 Pb = P0 + Rd * len;
  vec3 col = acc + T * (vec3(0.02, 0.011, 0.013) + uMid * 0.3 * exp(-max(0.0, Pb.y - uL) * 3.5) * step(-1.0, uL));
  if (sHit >= 0.0) {
    vec3 Pc = P0 + Rd * sHit; float e = 0.02;
    vec3 Ns = normalize(vec3(-(surf(Pc + vec3(e, 0.0, 0.0), uL) - surf(Pc - vec3(e, 0.0, 0.0), uL)) / (2.0 * e), 1.0,
                             -(surf(Pc + vec3(0.0, 0.0, e), uL) - surf(Pc - vec3(0.0, 0.0, e), uL)) / (2.0 * e)));
    float F = 0.04 + 0.96 * pow(1.0 - max(0.0, dot(-Rd, Ns)), 5.0);
    vec3 R = reflect(Rd, Ns);
    vec3 env = vec3(0.05, 0.03, 0.028) + uHot * 0.08 + vec3(1.0, 0.9, 0.78) * pow(max(0.0, dot(R, normalize(vec3(-0.5, 0.7, 0.5)))), 30.0) * 2.4;
    float wall = length(Pc.xz) / sqrt(max(1e-3, 1.0 - Pc.y * Pc.y)), men = smoothstep(0.84, 0.99, wall);
    col = mix(col, env, F) + uHot * men * 0.5 + vec3(1.0, 0.85, 0.7) * men * men * 0.22;
  }
  // the meniscus line where the surface meets the front of the glass
  col += (uHot * 0.85 + vec3(0.2, 0.15, 0.1)) * exp(-pow(f0 / 0.022, 2.0)) * 0.55 * step(uL, 1.0);
  // blood that was just lost lingers as a pale, thinning ghost above the surface: the ray's run between the two levels
  if (uG > uL + 0.002) {
    float k = Rd.y - uTilt * Rd.x, a0 = P0.y - uTilt * P0.x;
    float sL = clamp((uL - a0) / k, 0.0, len), sG = clamp((uG - a0) / k, 0.0, len);
    ghost = max(0.0, sL - sG);
    col = mix(col, uGhost * (0.62 + 0.38 * n3(M * P0 * 4.0 + vec3(0.0, uSw * 0.25, 0.0))), (1.0 - exp(-ghost * 2.4)) * 0.55);
  }
  // the gilt setting shades the edge of the glass
  col *= mix(0.28, 1.0, smoothstep(0.995, 0.76, r));
  // glass: fresnel rim, a caustic gathered low on the far side, a paned window highlight, a hard glint, a bounce
  vec2 pn = p / max(r, 1e-3);
  float side = max(0.0, dot(pn, vec2(-0.6, 0.8)));
  col += vec3(0.6, 0.46, 0.36) * pow(1.0 - q, 2.4) * (0.1 + 0.75 * side * side);
  col += uHot * smoothstep(0.55, 0.92, r) * smoothstep(1.0, 0.9, r) * pow(max(0.0, dot(pn, vec2(0.55, -0.83))), 3.0) * 0.45;
  vec3 Rv = vec3(2.0 * q * p, 2.0 * q * q - 1.0);
  float az = atan(Rv.x, Rv.z), el = asin(clamp(Rv.y, -1.0, 1.0));
  float wx = (az + 0.62) / 0.95, wy = (el - 0.62) / 0.6;
  float win = 1.0 - smoothstep(0.15, 1.0, length(vec2(wx, wy)));
  col += vec3(1.0, 0.94, 0.84) * win * win * (0.2 + 0.12 * clamp(wy, -1.0, 1.0));
  col += vec3(0.3, 0.2, 0.14) * smoothstep(0.25, 0.95, Rv.y) * 0.16;
  col += vec3(1.0) * pow(max(0.0, dot(Rv, normalize(vec3(-0.35, 0.5, 0.79)))), 260.0) * 1.3;
  col += uHot * pow(max(0.0, dot(Rv, normalize(vec3(0.55, -0.6, 0.58)))), 8.0) * 0.12;
  // a blow flashes the liquid; low health makes it throb; a spent stamina orb dulls to bronze
  col += uHot * uFlash * 0.7 + vec3(0.22) * uFlash * uFlash;
  col *= 1.0 + uLow * (0.16 + 0.16 * sin(uPulse * 6.5));
  float l = dot(col, vec3(0.3, 0.59, 0.11));
  col = mix(col, vec3(l) * vec3(0.85, 0.74, 0.6), uLock * 0.75);
  col = col / (1.0 + col * 0.22);
  gl_FragColor = vec4(col * cover, cover);
}`;

const COLORS = {
  hp: { deep: [0.08, 0.0, 0.008], mid: [0.44, 0.012, 0.028], hot: [1.0, 0.2, 0.09], ghost: [0.96, 0.64, 0.52], gold: 0 },
  st: { deep: [0.28, 0.12, 0.01], mid: [0.82, 0.48, 0.07], hot: [1.0, 0.86, 0.45], ghost: [1.0, 0.92, 0.72], gold: 1 },
};
const NAMES = ['uT', 'uSw', 'uPulse', 'uL', 'uG', 'uTilt', 'uA', 'uFlash', 'uLow', 'uLock', 'uChurn', 'uPx', 'uGold', 'uDeep', 'uMid', 'uHot', 'uGhost'];

export function createOrb(glass, kind) {
  const cv = document.createElement('canvas'); cv.className = 'gl'; cv.setAttribute('aria-hidden', 'true');
  const C = COLORS[kind] || COLORS.hp;
  let gl = null, U = null;
  const init = () => {
    try { gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }); } catch (_) { gl = null; }
    if (!gl) return false;
    const hp = gl.getShaderPrecisionFormat && gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, FS(hp && hp.precision > 0 ? 'highp' : 'mediump'));
    if (!vs || !fs) return false;
    const pr = gl.createProgram(); gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.bindAttribLocation(pr, 0, 'a'); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
    gl.useProgram(pr);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    U = {}; for (const n of NAMES) U[n] = gl.getUniformLocation(pr, n);
    gl.uniform3fv(U.uDeep, C.deep); gl.uniform3fv(U.uMid, C.mid); gl.uniform3fv(U.uHot, C.hot); gl.uniform3fv(U.uGhost, C.ghost); gl.uniform1f(U.uGold, C.gold);
    gl.clearColor(0, 0, 0, 0);
    return true;
  };
  if (!init()) return null;
  glass.appendChild(cv);
  const orb = glass.parentNode;
  const o = {
    cv, w: 0, lost: false, measured: -1,
    // the liquid's state: shown level and ghost, slosh tilt on a spring, wave energy, flash, churn, clocks
    level: 1, ghost: 1, tilt: 0, tiltV: 0, amp: 0, flash: 0, churn: 0, t: Math.random() * 40, sw: Math.random() * 40, pulse: 0,
    reset(f = 1) { o.level = o.ghost = f; o.tilt = o.tiltV = o.amp = o.flash = o.churn = 0; },
    resize() {
      const css = glass.clientWidth; o.measured = 0;
      const w = css > 0 ? Math.min(512, Math.round(css * Math.min(window.devicePixelRatio || 1, 2.5))) : 0;
      if (w !== o.w) { o.w = w; if (w) { cv.width = cv.height = w; } }
    },
    // s: { f 0..1, ghost 0..1, bank, hit 0..1, low, lock, churn 0..1 }
    frame(dt, s) {
      if (o.lost) return;
      o.measured += dt; if (o.measured < 0 || o.measured > 0.5) o.resize();
      if (!o.w) return;
      // weight: the level settles rather than snaps; the tilt is an underdamped spring pushed by banking
      o.level = damp(o.level, s.f, 9, dt); o.ghost = Math.max(o.level, s.ghost ?? o.level);
      const target = clamp((s.bank || 0) * 0.17, -0.3, 0.3), k = 20, z = 0.16;
      o.tiltV += (k * (target - o.tilt) - 2 * z * Math.sqrt(k) * o.tiltV) * dt; o.tilt = clamp(o.tilt + o.tiltV * dt, -0.45, 0.45);
      if (s.hit > 0) { o.amp = Math.min(1.3, o.amp + s.hit * 1.2); o.tiltV += (Math.random() < 0.5 ? -1 : 1) * (0.5 + s.hit * 1.6); o.flash = Math.min(1, o.flash + 0.35 + s.hit); }
      o.amp = Math.max(0, o.amp - dt * (0.35 + o.amp * 0.8)); o.flash = Math.max(0, o.flash - dt * 3.5);
      o.churn = damp(o.churn, s.churn || 0, 3, dt);
      o.t += dt * (1 + o.amp * 0.8); o.sw += dt * (1 + o.churn * 2.2 + (s.low ? 0.8 : 0)); o.pulse += dt;
      const L = o.level >= 0.999 ? 1.2 : o.level <= 0.001 ? -1.2 : o.level * 2 - 1, G = o.ghost >= 0.999 ? 1.2 : o.ghost * 2 - 1;
      gl.viewport(0, 0, o.w, o.w); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(U.uT, o.t); gl.uniform1f(U.uSw, o.sw); gl.uniform1f(U.uPulse, o.pulse);
      gl.uniform1f(U.uL, L); gl.uniform1f(U.uG, G); gl.uniform1f(U.uTilt, o.tilt); gl.uniform1f(U.uA, o.amp);
      gl.uniform1f(U.uFlash, o.flash); gl.uniform1f(U.uLow, s.low ? 1 : 0); gl.uniform1f(U.uLock, s.lock ? 1 : 0); gl.uniform1f(U.uChurn, o.churn);
      gl.uniform1f(U.uPx, 2 / o.w);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); o.lost = true; orb.classList.remove('gl'); });
  cv.addEventListener('webglcontextrestored', () => { if (init()) { o.lost = false; o.w = 0; o.resize(); orb.classList.add('gl'); } });
  orb.classList.add('gl');
  return o;
}
