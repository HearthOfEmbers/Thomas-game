// Procedural WebAudio: ambience, breath, roars scaled by size, bells, booms, enemy pings. No samples.
let ctx = null, master = null, comp = null, noiseBuf = null, muted = false, vol = 0.8;
const last = {};
let amb = null, bossLoop = null, beamNode = null, beamT = 0, heartT = 0;

function init() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
  try { ctx = new AC(); } catch (e) { return false; }
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.25;
  master = ctx.createGain(); master.gain.value = muted ? 0 : vol; master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
const now = () => ctx.currentTime;
function env(g, t, a, peak, dec, sus = 0.0001) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a); g.gain.exponentialRampToValueAtTime(Math.max(sus, 0.0001), t + a + dec); }
function gain(v = 1, dest = master) { const g = ctx.createGain(); g.gain.value = v; g.connect(dest); return g; }
function osc(type, f, dest) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(dest); return o; }
function noise(dest, rate = 1) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = rate; s.loop = true; s.connect(dest); return s; }
function filt(type, f, q = 1, dest) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(dest); return b; }
function stopAt(nodes, t) { for (const n of nodes) { try { n.start(); } catch (e) { /* started */ } n.stop(t); } }
const sweep = (p, t, a, b, dur) => { p.setValueAtTime(a, t); p.exponentialRampToValueAtTime(Math.max(1, b), t + dur); };

function tone(type, f0, f1, dur, v, t = now(), dest = master, a = 0.005) { const g = gain(0, dest); env(g, t, a, v, dur); const o = osc(type, f0, g); sweep(o.frequency, t, f0, f1, dur); o.start(t); o.stop(t + dur + a + 0.05); return o; }
function hiss(type, f0, f1, q, dur, v, t = now(), dest = master, a = 0.005, rate = 1) { const g = gain(0, dest); env(g, t, a, v, dur); const f = filt(type, f0, q, g); sweep(f.frequency, t, f0, f1, dur); const n = noise(f, rate); n.start(t, Math.random()); n.stop(t + dur + a + 0.05); return n; }

const SFX = {
  breath(v) { const t = now(); hiss('bandpass', 1200, 260, 0.8, 0.32, 0.5 * v, t, master, 0.01); tone('sine', 140, 50, 0.18, 0.4 * v, t); },
  zap(v) { const t = now(); tone('square', 1400, 180, 0.12, 0.12 * v, t); hiss('highpass', 3000, 1500, 0.7, 0.15, 0.25 * v, t); tone('sawtooth', 90, 60, 0.15, 0.15 * v, t); },
  shard(v) { const t = now(); tone('triangle', 2600, 1500, 0.12, 0.18 * v, t); hiss('highpass', 5000, 3000, 1, 0.08, 0.12 * v, t); },
  hit(v) { hiss('lowpass', 2400, 600, 0.7, 0.07, 0.35 * v); tone('sine', 180, 70, 0.08, 0.25 * v); },
  whoosh(v) { const t = now(); hiss('bandpass', 300, 1800, 1.4, 0.22, 0.45 * v, t, master, 0.06); },
  claw(v) {
    const t = now(); for (let i = 0; i < 3; i++) hiss('bandpass', 5000, 1400, 2, 0.12, 0.45 * v, t + i * 0.045);
    tone('sine', 110, 38, 0.35, 0.8 * v, t + 0.04); hiss('lowpass', 900, 120, 0.7, 0.4, 0.5 * v, t + 0.04);
  },
  roar(v) { // bigger dragons roar lower and longer
    const t = now(), size = Math.min(1.6, v), base = 105 - size * 38, dur = 0.9 + size * 0.7;
    const g = gain(0); env(g, t, 0.06, 0.55 * Math.min(1, v), dur);
    const lp = filt('lowpass', 500, 3, g); sweep(lp.frequency, t, 380, 2200, 0.25); lp.frequency.exponentialRampToValueAtTime(260, t + dur);
    const lg = ctx.createGain(); lg.gain.value = base * 0.07; const lfo = osc('sine', 23, lg);
    const o1 = osc('sawtooth', base, lp), o2 = osc('sawtooth', base * 1.49, lp), o3 = osc('square', base * 0.5, lp); lg.connect(o1.frequency); lg.connect(o2.frequency);
    [o1, o2, o3].forEach((o) => { o.frequency.setValueAtTime(o.frequency.value * 1.2, t); o.frequency.exponentialRampToValueAtTime(o.frequency.value * 0.8, t + dur); });
    stopAt([lfo, o1, o2, o3], t + dur + 0.1);
    hiss('bandpass', 700, 220, 0.9, dur, 0.5 * Math.min(1, v), t, master, 0.05); tone('sine', 70, 28, 0.6, 0.9 * Math.min(1, v), t);
  },
  boom(v) { const t = now(); hiss('lowpass', 700, 60, 0.8, 0.9 + v * 0.4, 0.8 * v, t, master, 0.004, 0.6); tone('sine', 85, 26, 0.7, 0.9 * v, t); },
  bell(v) { const t = now(), f = 196; [[1, 1], [2.76, 0.5], [5.4, 0.3], [8.93, 0.18], [0.5, 0.6]].forEach(([k, a]) => tone('sine', f * k, f * k * 0.998, 3.2 / Math.sqrt(k), 0.22 * v * a, t, master, 0.003)); hiss('bandpass', 3000, 2000, 2, 0.05, 0.15 * v, t); },
  kill(v) { const t = now(); tone('sine', 220, 60, 0.18, 0.4 * v, t); tone('triangle', 1600, 2400, 0.08, 0.08 * v, t + 0.02); },
  scream(v) { const t = now(), g = gain(0); env(g, t, 0.02, 0.12 * v, 0.35); const bp = filt('bandpass', 1100, 4, g); const o = osc('sawtooth', 520 + Math.random() * 200, bp); sweep(o.frequency, t, o.frequency.value, o.frequency.value * 1.5, 0.3); stopAt([o], t + 0.45); },
  enemyShot(v) { const t = now(); tone('sine', 900, 1500, 0.16, 0.18 * v, t); tone('triangle', 1800, 2600, 0.1, 0.08 * v, t); hiss('highpass', 4000, 6000, 1, 0.06, 0.1 * v, t); },
  beamShot(v) { const t = now(); tone('sine', 260, 1400, 0.45, 0.3 * v, t, master, 0.02); tone('sawtooth', 130, 700, 0.45, 0.1 * v, t, master, 0.02); hiss('bandpass', 2000, 5000, 2, 0.5, 0.25 * v, t); },
  pop(v) { tone('sine', 700, 90, 0.18, 0.4 * v); hiss('highpass', 3000, 800, 1, 0.15, 0.2 * v); },
  hurt(v) { const t = now(); tone('square', 130, 55, 0.22, 0.22 * v, t); hiss('lowpass', 1500, 200, 1, 0.2, 0.3 * v, t); },
  heal(v) { const t = now(); tone('sine', 520, 780, 0.25, 0.2 * v, t); tone('sine', 780, 1040, 0.25, 0.15 * v, t + 0.08); },
  xp(v) { tone('sine', 1300 + Math.random() * 700, 1900, 0.05, 0.1 * v); },
  chest(v) { const t = now(); [523, 659, 784, 1046, 1318].forEach((f, i) => tone('triangle', f, f, 0.4, 0.18 * v, t + i * 0.07)); },
  level(v) { const t = now(); [392, 523, 659, 784].forEach((f, i) => tone('triangle', f, f * 1.001, 0.5, 0.2 * v, t + i * 0.08)); tone('sine', 1568, 1568, 0.8, 0.06 * v, t + 0.3); },
  evolve(v) { const t = now(); [65, 98, 130, 196, 261].forEach((f, i) => { const o = tone('sawtooth', f, f * 1.02, 2.4, 0.1 * v, t, filt('lowpass', 1400, 1, master), 0.4); }); SFX.roar(1.4); SFX.boom(0.8); [523, 784, 1046].forEach((f, i) => tone('sine', f, f, 1.8, 0.1 * v, t + 0.5 + i * 0.12, master, 0.05)); },
  conquer(v) { SFX.boom(1.2); SFX.bell(0.6); const t = now(); [110, 165, 220].forEach((f) => tone('sawtooth', f, f * 0.98, 2.6, 0.08 * v, t + 0.2, filt('lowpass', 900, 1, master), 0.3)); },
  bossIntro(v) { const t = now(); [55, 82.4, 110, 164.8].forEach((f) => tone('sawtooth', f, f, 2.6, 0.12 * v, t, filt('lowpass', 700, 1, master), 0.5)); SFX.boom(0.9); setTimeout(() => SFX.boom(0.7), 600); },
  victory(v) { const t = now(); [261, 329, 392, 523, 659].forEach((f, i) => tone('triangle', f, f, 3, 0.12 * v, t + i * 0.15, master, 0.1)); },
  death(v) { const t = now(); [392, 349, 311, 261, 196].forEach((f, i) => tone('triangle', f, f * 0.99, 0.9, 0.14 * v, t + i * 0.22, master, 0.02)); SFX.boom(0.8); },
  click(v) { tone('triangle', 900, 700, 0.05, 0.1 * v); hiss('bandpass', 3200, 2400, 3, 0.03, 0.05 * v); },
  // ---- interface: iron, parchment and small bells ----
  hover(v) { const t = now(); tone('triangle', 2600, 2100, 0.035, 0.025 * v, t); hiss('highpass', 6000, 5000, 1, 0.02, 0.02 * v, t); },
  open(v) { const t = now(); tone('sine', 82, 46, 0.7, 0.42 * v, t); hiss('lowpass', 900, 120, 0.8, 0.6, 0.28 * v, t, master, 0.01); [523, 784, 1175].forEach((f, i) => tone('sine', f, f * 0.997, 1.4 - i * 0.3, 0.05 * v, t + 0.04 + i * 0.05, master, 0.004)); },
  page(v) { const t = now(); hiss('bandpass', 2600, 700, 1.2, 0.14, 0.14 * v, t, master, 0.01); tone('triangle', 420, 300, 0.06, 0.05 * v, t + 0.05); },
  deny(v) { const t = now(); tone('square', 130, 92, 0.12, 0.08 * v, t, filt('lowpass', 600, 1, master)); tone('sine', 96, 70, 0.16, 0.25 * v, t); },
  confirm(v) { const t = now(); tone('sine', 110, 60, 0.3, 0.35 * v, t); [659, 988, 1319].forEach((f, i) => tone('triangle', f, f, 0.6 - i * 0.12, 0.09 * v, t + i * 0.045, master, 0.004)); hiss('highpass', 5000, 3000, 1, 0.12, 0.06 * v, t); },
  deal(v) { const t = now(); for (let i = 0; i < 3; i++) { hiss('bandpass', 3400, 1500, 1.6, 0.07, 0.16 * v, t + i * 0.09, master, 0.003); tone('triangle', 300, 220, 0.04, 0.04 * v, t + i * 0.09); } },
  ready(v) { const t = now(); tone('sine', 1568, 1560, 0.35, 0.05 * v, t, master, 0.004); tone('sine', 2349, 2340, 0.25, 0.03 * v, t + 0.03, master, 0.004); },
};
const MIN_GAP = { hover: 0.05, deal: 0.2, ready: 0.15, page: 0.06, xp: 0.04, hit: 0.035, enemyShot: 0.05, boom: 0.06, zap: 0.04, shard: 0.04, breath: 0.05, scream: 0.25, kill: 0.04, bell: 0.4 };

export const Sound = {
  init,
  get ready() { return !!ctx; },
  setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : vol, now(), 0.05); },
  get muted() { return muted; },
  play(name, v = 1) {
    if (!ctx || muted || !SFX[name]) return;
    const t = performance.now() / 1000; if (last[name] && t - last[name] < (MIN_GAP[name] ?? 0.02)) return; last[name] = t;
    try { SFX[name](v); } catch (e) { /* audio is best effort */ }
  },
  // looping ambience: low drone + wind that rises with speed; tension rises with intensity
  ambient(on, intensity = 0, speed = 0) {
    if (!ctx) return;
    if (on && !amb) {
      const out = gain(0); out.gain.setTargetAtTime(0.5, now(), 1.5);
      const lp = filt('lowpass', 180, 1, out); const o1 = osc('sawtooth', 41, lp), o2 = osc('sawtooth', 41.6, lp), o3 = osc('sine', 61.7, lp);
      const wg = gain(0, out), wf = filt('bandpass', 500, 0.7, wg), wn = noise(wf, 0.5);
      const tg = gain(0, out), tf = filt('lowpass', 400, 2, tg), t1 = osc('sawtooth', 55, tf), t2 = osc('sawtooth', 58.3, tf);
      [o1, o2, o3, wn, t1, t2].forEach((n) => n.start());
      amb = { out, lp, wg, wf, tg, nodes: [o1, o2, o3, wn, t1, t2] };
    }
    if (!on && amb) { amb.out.gain.setTargetAtTime(0, now(), 0.4); const a = amb; amb = null; setTimeout(() => a.nodes.forEach((n) => { try { n.stop(); } catch (e) { /* */ } }), 1500); return; }
    if (amb) { const t = now(); amb.wg.gain.setTargetAtTime(0.06 + speed * 0.35, t, 0.3); amb.wf.frequency.setTargetAtTime(380 + speed * 900, t, 0.3); amb.tg.gain.setTargetAtTime(intensity * 0.18, t, 1); amb.lp.frequency.setTargetAtTime(150 + intensity * 160, t, 1); }
  },
  // drum loop during boss fights
  boss(on) {
    if (!ctx) return;
    if (on && !bossLoop) {
      let beat = 0; bossLoop = setInterval(() => { if (muted) return; const t = now(); tone('sine', 90, 34, 0.32, beat % 4 === 0 ? 0.6 : 0.35, t); if (beat % 2 === 1) hiss('bandpass', 1800, 900, 1.5, 0.08, 0.12, t); if (beat % 8 === 6) tone('sawtooth', 55, 52, 0.5, 0.07, t, filt('lowpass', 500, 1, master)); beat++; }, 330);
    }
    if (!on && bossLoop) { clearInterval(bossLoop); bossLoop = null; }
  },
  // continuous beam hum (void breath)
  beam(on) {
    if (!ctx) return;
    if (on) {
      beamT = performance.now();
      if (!beamNode) { const g = gain(0); g.gain.setTargetAtTime(0.18, now(), 0.05); const f = filt('bandpass', 900, 2, g); const n = noise(f, 1); const o = osc('sawtooth', 110, filt('lowpass', 800, 1, g)); n.start(); o.start(); beamNode = { g, n, o };
        const chk = setInterval(() => { if (performance.now() - beamT > 120 && beamNode) { const b = beamNode; beamNode = null; b.g.gain.setTargetAtTime(0, now(), 0.05); setTimeout(() => { try { b.n.stop(); b.o.stop(); } catch (e) { /* */ } }, 300); clearInterval(chk); } }, 60); }
    } else if (beamNode) beamT = 0;
  },
  // heartbeat when low on health
  tick(dt, hpFrac) {
    if (!ctx || muted) return; if (hpFrac > 0.3) { heartT = 0; return; }
    heartT -= dt; if (heartT <= 0) { heartT = 0.55 + hpFrac * 1.5; const t = now(); tone('sine', 60, 40, 0.12, 0.5, t); tone('sine', 55, 38, 0.12, 0.35, t + 0.16); }
  },
};
