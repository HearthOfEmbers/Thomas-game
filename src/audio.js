// Fully synthesized audio: dread drone, wind, reverb'd stingers and combat sfx. No assets.
let ctx = null, master = null, wet = null, dry = null, noiseBuf = null;
let muted = false, droneGain = null, windGain = null, windFilter = null, droneOsc = [], intensity = 0, hbTimer = 0, nextStinger = 0;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function makeImpulse(c, secs, decay) {
  const len = (c.sampleRate * secs) | 0, b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return b;
}

export const Sound = {
  init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
      const comp = ctx.createDynamicsCompressor(); comp.connect(master);
      dry = ctx.createGain(); dry.connect(comp);
      const conv = ctx.createConvolver(); conv.buffer = makeImpulse(ctx, 2.6, 2.4);
      wet = ctx.createGain(); wet.gain.value = 0.35; wet.connect(conv); conv.connect(comp);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      // drone
      droneGain = ctx.createGain(); droneGain.gain.value = 0.0; droneGain.connect(dry); droneGain.connect(wet);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.connect(droneGain);
      [[41.2, 'sawtooth'], [41.9, 'sawtooth'], [61.7, 'triangle'], [82.4, 'sine']].forEach(([f, t], i) => {
        const o = ctx.createOscillator(); o.type = t; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = i === 3 ? 0.3 : 0.5;
        o.connect(g); g.connect(lp); o.start(); droneOsc.push(o);
      });
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.08; const lg = ctx.createGain(); lg.gain.value = 90; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
      // wind
      const ws = ctx.createBufferSource(); ws.buffer = noiseBuf; ws.loop = true;
      windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 400; windFilter.Q.value = 0.7;
      windGain = ctx.createGain(); windGain.gain.value = 0.0;
      ws.connect(windFilter); windFilter.connect(windGain); windGain.connect(dry); ws.start();
      const wl = ctx.createOscillator(); wl.frequency.value = 0.13; const wlg = ctx.createGain(); wlg.gain.value = 250; wl.connect(wlg); wlg.connect(windFilter.frequency); wl.start();
    } catch (e) { ctx = null; }
  },
  setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.8; },
  isMuted() { return muted; },
  // 0..1 how intense the moment is (affects drone volume)
  ambient(on, inten = 0, speed = 0) {
    if (!ctx) return;
    const t = ctx.currentTime;
    droneGain.gain.setTargetAtTime(on ? 0.16 + inten * 0.16 : 0.07, t, 0.6);
    windGain.gain.setTargetAtTime(on ? 0.05 + speed * 0.10 : 0.03, t, 0.3);
    windFilter.Q.setTargetAtTime(0.7 + speed * 1.5, t, 0.3);
    droneOsc[1].frequency.setTargetAtTime(41.9 + inten * 4, t, 1.0);
    intensity = inten;
  },
  tick(dt, hpFrac, running) {
    if (!ctx || !running) return;
    if (hpFrac < 0.35) {
      hbTimer -= dt;
      if (hbTimer <= 0) { hbTimer = 0.45 + hpFrac * 1.2; this.thump(0.5 - hpFrac); setTimeout(() => this.thump(0.35 - hpFrac * 0.5), 140); }
    }
    nextStinger -= dt;
    if (nextStinger <= 0) {
      nextStinger = 9 + Math.random() * 14;
      const base = [55, 58.3, 65.4, 49][(Math.random() * 4) | 0];
      this.tone({ type: 'sine', f0: base * 4, f1: base * 4 * 0.97, dur: 4.5, gain: 0.05, attack: 1.8, wet: 1 });
      this.tone({ type: 'sine', f0: base * 4.24, f1: base * 4.2, dur: 4.5, gain: 0.03, attack: 2.0, wet: 1 });
    }
  },
  tone({ type = 'sine', f0 = 200, f1 = null, dur = 0.2, gain = 0.2, attack = 0.005, wet: w = 0.2, filter = null, delay = 0 }) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = o;
    if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; o.connect(f); out = f; }
    out.connect(g); g.connect(dry); if (w) { const wg = ctx.createGain(); wg.gain.value = w; g.connect(wg); wg.connect(wet); }
    o.start(t); o.stop(t + dur + 0.05);
  },
  noise({ dur = 0.2, gain = 0.2, f0 = 2000, f1 = 400, type = 'bandpass', q = 1, wet: w = 0.2, delay = 0 }) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + delay, s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dry); if (w) { const wg = ctx.createGain(); wg.gain.value = w; g.connect(wg); wg.connect(wet); }
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  },
  thump(a = 0.4) { this.tone({ type: 'sine', f0: 70, f1: 38, dur: 0.22, gain: clamp(a, 0.1, 0.7), wet: 0.1 }); },
  play(name, v = 1) {
    if (!ctx || muted) return;
    switch (name) {
      case 'bolt': this.tone({ type: 'sawtooth', f0: 520 + Math.random() * 80, f1: 140, dur: 0.12, gain: 0.05, filter: 2400, wet: 0.15 }); break;
      case 'spray': this.noise({ dur: 0.12, gain: 0.07, f0: 1400, f1: 500, q: 2 }); break;
      case 'scream': this.tone({ type: 'sawtooth', f0: 420, f1: 90, dur: 0.6, gain: 0.12, filter: 1800, wet: 0.5 }); this.noise({ dur: 0.5, gain: 0.1, f0: 3000, f1: 300, q: 0.8, wet: 0.5 }); break;
      case 'beam': this.tone({ type: 'sawtooth', f0: 1200, f1: 80, dur: 0.5, gain: 0.1, filter: 4000, wet: 0.4 }); this.tone({ type: 'sine', f0: 180, f1: 60, dur: 0.5, gain: 0.2 }); break;
      case 'claw': this.noise({ dur: 0.22, gain: 0.18, f0: 5000, f1: 800, q: 1.2 }); this.tone({ type: 'triangle', f0: 260, f1: 70, dur: 0.2, gain: 0.12 }); break;
      case 'drain': this.tone({ type: 'sine', f0: 90, f1: 400, dur: 0.5, gain: 0.14, wet: 0.5 }); this.noise({ dur: 0.4, gain: 0.08, f0: 800, f1: 3000, q: 4 }); break;
      case 'slam': this.tone({ type: 'sine', f0: 90, f1: 28, dur: 0.9, gain: 0.5, wet: 0.5 }); this.noise({ dur: 0.7, gain: 0.3, f0: 1800, f1: 80, type: 'lowpass', wet: 0.6 }); break;
      case 'special': this.tone({ type: 'sawtooth', f0: 70, f1: 220, dur: 0.7, gain: 0.18, filter: 900, wet: 0.7 }); this.noise({ dur: 0.6, gain: 0.1, f0: 300, f1: 2500, q: 1, wet: 0.7 }); break;
      case 'pulse': this.tone({ type: 'sine', f0: 140, f1: 30, dur: 1.2, gain: 0.5, wet: 0.7 }); break;
      case 'zap': this.noise({ dur: 0.18, gain: 0.14, f0: 6000, f1: 800, q: 0.7 }); this.tone({ type: 'square', f0: 900, f1: 200, dur: 0.15, gain: 0.05 }); break;
      case 'hit': this.noise({ dur: 0.08, gain: 0.08 * v, f0: 1800, f1: 400, q: 1.5, wet: 0.05 }); break;
      case 'kill': this.noise({ dur: 0.25, gain: 0.14, f0: 900, f1: 120, q: 1, wet: 0.3 }); this.tone({ type: 'sine', f0: 120, f1: 50, dur: 0.25, gain: 0.2 }); break;
      case 'scare': this.tone({ type: 'sine', f0: 1300 + Math.random() * 500, f1: 700, dur: 0.5, gain: 0.04, attack: 0.05, wet: 0.5 }); break;
      case 'hurt': this.noise({ dur: 0.3, gain: 0.25, f0: 700, f1: 90, q: 0.7, wet: 0.3 }); this.tone({ type: 'sawtooth', f0: 140, f1: 55, dur: 0.3, gain: 0.15, filter: 600 }); break;
      case 'tower': this.tone({ type: 'sawtooth', f0: 200, f1: 1100, dur: 1.2, gain: 0.07, filter: 3000, wet: 0.6, attack: 0.9 }); break;
      case 'towerfire': this.tone({ type: 'square', f0: 800, f1: 90, dur: 0.35, gain: 0.12, filter: 3500, wet: 0.5 }); this.noise({ dur: 0.3, gain: 0.15, f0: 4000, f1: 300 }); break;
      case 'pickup': this.tone({ type: 'sine', f0: 380 + Math.random() * 120, f1: 760, dur: 0.1, gain: 0.04, wet: 0.2 }); break;
      case 'level': [0, 0.09, 0.18, 0.3].forEach((d, i) => this.tone({ type: 'triangle', f0: [196, 233, 294, 392][i], dur: 0.9, gain: 0.12, attack: 0.02, wet: 0.8, delay: d })); break;
      case 'boom': this.tone({ type: 'sine', f0: 100, f1: 30, dur: 0.7, gain: 0.45, wet: 0.5 }); this.noise({ dur: 0.6, gain: 0.3, f0: 2000, f1: 80, type: 'lowpass', wet: 0.5 }); break;
      case 'roar': this.tone({ type: 'sawtooth', f0: 90, f1: 38, dur: 1.8, gain: 0.3, filter: 700, wet: 0.7 }); this.noise({ dur: 1.5, gain: 0.2, f0: 900, f1: 120, q: 0.6, wet: 0.7 }); break;
      case 'conquer': this.tone({ type: 'sawtooth', f0: 110, f1: 40, dur: 2.4, gain: 0.3, filter: 500, wet: 0.9 }); this.tone({ type: 'sine', f0: 55, f1: 27, dur: 2.4, gain: 0.4, wet: 0.5 }); this.noise({ dur: 1.8, gain: 0.2, f0: 3000, f1: 100, q: 0.5, wet: 0.8 }); break;
      case 'death': this.tone({ type: 'sawtooth', f0: 220, f1: 25, dur: 2.5, gain: 0.3, filter: 500, wet: 0.9 }); this.noise({ dur: 2, gain: 0.2, f0: 1200, f1: 60, q: 0.5, wet: 0.9 }); break;
      case 'ui': this.tone({ type: 'sine', f0: 300, f1: 200, dur: 0.1, gain: 0.08, wet: 0.3 }); break;
      case 'buy': this.tone({ type: 'triangle', f0: 180, f1: 360, dur: 0.35, gain: 0.14, wet: 0.7 }); this.noise({ dur: 0.3, gain: 0.06, f0: 500, f1: 2000, q: 3, wet: 0.5 }); break;
    }
  },
};
