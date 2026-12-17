// 2D overlay drawn over the 3D view: enemy health plates and tier gems, attack wind-up runes, incoming-fire arrows,
// objective markers, the aim reticle and floating damage numbers. Styled to match the gilt-iron interface.
import * as THREE from 'three';
import { TIERS } from './data.js';
import { clamp, hex } from './util.js';

const v = new THREE.Vector3(), v2 = new THREE.Vector3();
const TIER_CSS = TIERS.map((t) => hex(t.glow));
const FD = "'Grenze Gotisch', Georgia, serif", FC = "'Cormorant SC', Georgia, serif", FB = "'Alegreya', Georgia, serif";
// marker glyphs share their outlines with the DOM icons (24x24)
const GLYPH = {
  lantern: new Path2D('M9 1.5h6v2h2.2l-1.2 2.2H8L6.8 3.5H9Z M7.6 6.8h8.8l1 10.4-2.4 3H9l-2.4-3Z M9.8 21h4.4v1.6H9.8Z'),
  flame: new Path2D('M12 9.6c-1.7 1.7-2.4 3.3-1.4 5 .6.9 2.2.9 2.8 0 1-1.7.3-3.3-1.4-5Z'),
  crown: new Path2D('M2 19 3 7l5 5 4-8 4 8 5-5 1 12Z'),
  chest: new Path2D('M3 10.2C3 6.2 6 4 12 4s9 2.2 9 6.2Z M3 11.4h18V20H3Z'),
};

export class Hud {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.nums = []; this.w = 1; this.h = 1; this.dpr = 1; this.t = 0; this.hitT = 0; this.killT = 0;
  }
  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1); this.w = window.innerWidth; this.h = window.innerHeight;
    this.c.width = Math.round(this.w * this.dpr); this.c.height = Math.round(this.h * this.dpr);
    this.vm = clamp(Math.min(this.w / 100, this.h * 0.017), 4.2, 10.5);
    if (this.w / this.h <= 1) this.vm = clamp(this.w * 0.0175, 5.4, 9);
  }
  clear() { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.c.width, this.c.height); this.nums.length = 0; }
  num(pos, text, crit, color) {
    if (this.nums.length > 60) this.nums.shift();
    this.nums.push({ p: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z), text: String(text), crit, color, t: 0, dx: (Math.random() - 0.5) * 30 });
  }
  hit(kill) { if (kill) this.killT = 0.28; else this.hitT = 0.12; }
  // world -> screen. returns null when behind the camera
  proj(cam, p, out) {
    v.copy(p).project(cam); const behind = v.z > 1;
    out.x = (v.x * 0.5 + 0.5) * this.w; out.y = (-v.y * 0.5 + 0.5) * this.h; out.behind = behind; out.on = !behind && out.x > 0 && out.x < this.w && out.y > 0 && out.y < this.h; return out;
  }
  // pin a point to the screen edge (for markers that are off-screen)
  edge(cam, p, out, pad) {
    v.copy(p).applyMatrix4(cam.matrixWorldInverse); // camera space
    let x = v.x, y = v.y; if (v.z > 0) { x = -x; y = -y; } // behind: flip
    const a = Math.atan2(-y, x), cx = this.w / 2, cy = this.h / 2, rx = cx - pad, ry = cy - pad;
    const k = Math.min(rx / Math.abs(Math.cos(a) || 1e-4), ry / Math.abs(Math.sin(a) || 1e-4));
    out.x = cx + Math.cos(a) * k; out.y = cy + Math.sin(a) * k; out.a = a; return out;
  }

  draw(game, dt) {
    const g = this.g, cam = game.camera, vm = this.vm, p = game.player; this.t += dt;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.c.width, this.c.height); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (game.state !== 'run' && game.state !== 'levelup' && game.state !== 'paused') { this.drawNums(game, dt); return; }
    cam.updateMatrixWorld(); const S = {}, E = {};
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // ---------- enemies ----------
    const warnEdge = [];
    for (const e of game.enemies) {
      if (!e.alive || e.dying) continue;
      const d = e.pos.distanceTo(cam.position); if (d > 220) continue;
      const hgt = e.type === 'tower' ? 21 : e.type === 'heart' ? 6 : e.type === 'ballista' ? 4.5 : e.flying ? 2.6 : 3.4;
      v2.copy(e.pos); v2.y += hgt * e.size;
      const winding = (e.wind && e.windT > 0) || e.arm > 0;
      this.proj(cam, v2, S);
      if (!S.on) { if (winding && d < 140) warnEdge.push(e); continue; }
      if (e.type === 'villager' && e.hp >= e.maxHp) continue;
      const near = d < 45, show = near || e.hitShow > 0 || e.elite || e.def.structure || winding;
      if (!show) continue;
      const big = e.def.structure || e.elite, heart = e.type === 'heart';
      const k = clamp(1.3 - d / 200, 0.55, 1.15), bw = (big ? 12 : 8) * vm * k * (heart ? 1.6 : 1), bh = Math.max(3, vm * (big ? 0.85 : 0.7) * k), x = S.x, y = S.y;
      const f = clamp(e.hp / e.maxHp, 0, 1);
      e.ghost = e.ghost === undefined ? f : Math.max(f, e.ghost - dt * 0.6);
      const col = heart ? (e.shielded || game.boss ? '#ffd25a' : '#ff4a2a') : e.elite ? '#ffcf4a' : e.def.structure ? '#c8d0e0' : TIER_CSS[e.tier - 1];
      this.plate(g, x, y, bw, bh, f, e.ghost, col, e.elite ? '#e8c47a' : e.def.structure ? '#8a8e9c' : 'rgba(150,115,62,.9)', big);
      // tier gems: how strong this foe is
      if (!e.def.prey && !heart) {
        const n = e.tier, s = Math.max(2.2, vm * 0.48 * k), gap = s * 2.7, x0 = x - ((n - 1) * gap) / 2;
        for (let i = 0; i < n; i++) this.gem(g, x0 + i * gap, y + bh + s * 2.4, s, TIER_CSS[e.tier - 1]);
      }
      if (e.elite) { this.crown(g, x, y - vm * 1.7 * k, vm * 1.35 * k); if (near) { g.font = `700 ${Math.round(vm * 1.25 * k)}px ${FC}`; this.label(g, 'Elite ' + e.def.name, x, y - vm * 3.5 * k, '#ffe0a0'); } }
      if (heart) {
        g.font = `700 ${Math.round(vm * 1.9)}px ${FD}`; this.label(g, e.settlement.name, x, y - vm * 2.4, '#ffe6b0', 4);
        const sealed = !!game.boss, sh = game.shieldState(e.settlement);
        if (sealed || sh.on) { g.font = `italic 600 ${Math.round(vm * 1.3)}px ${FB}`; const parts = []; if (sh.burned < sh.need) parts.push(`burn houses ${sh.burned}/${sh.need}`); if (sh.chapel) parts.push('topple the bell chapel'); this.label(g, sealed ? 'Sealed while a champion lives' : 'Shielded: ' + parts.join(', '), x, y + bh + vm * 2.1, '#ffd890'); }
      }
      // wind-up warning: a red rune ring that fills as the attack charges
      if (winding) {
        const prog = e.arm > 0 ? 1 - e.arm / 0.65 : clamp(e.windT / e.wind, 0, 1), r = vm * 1.8 * k, cy = y - (e.elite ? vm * 5.2 : vm * 2.6) * k;
        this.rune(g, x, cy, r, prog);
      }
    }
    // ---------- incoming fire from off-screen ----------
    const pr = 70; let arrows = 0;
    for (const s of game.shots.list) {
      if (!s.alive || arrows > 8) continue; const d = s.pos.distanceTo(p.pos); if (d > pr) continue;
      v2.subVectors(p.pos, s.pos); if (v2.dot(s.vel) <= 0 && !s.homing) continue;
      this.proj(cam, s.pos, S); if (S.on) continue;
      this.edge(cam, s.pos, E, vm * 6); this.arrow(g, E.x, E.y, E.a, vm * 2.2 * (1.4 - d / pr)); arrows++;
    }
    for (const e of warnEdge) { this.edge(cam, e.pos, E, vm * 9); this.rune(g, E.x, E.y, vm * 1.7, 1, true); }
    // ---------- objectives ----------
    const markers = [];
    if (game.boss && game.boss.alive) markers.push({ p: game.boss.aimPoint, label: game.boss.name, col: '#ffd25a', icon: 'crown', boss: true });
    else {
      let best = null, bd = 1e9; for (const s of game.world.settlements) { if (s.conquered) continue; const d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z); if (d < bd) { bd = d; best = s; } }
      if (best && bd > 170) markers.push({ p: best.heartPos, label: best.name, col: '#ffb24a', icon: 'lantern', dist: bd });
    }
    for (const c of game.chests) if (c.pos.distanceTo(p.pos) < 200) markers.push({ p: c.pos, label: 'Hoard', col: '#ffd25a', icon: 'chest', small: true });
    for (const m of markers) {
      this.proj(cam, m.p, S); let x, y;
      if (S.on && !S.behind) { if (m.boss) continue; x = S.x; y = S.y - vm * 4; } else { this.edge(cam, m.p, E, vm * 5.5); x = E.x; y = E.y; }
      this.marker(g, x, y, vm * (m.small ? 1.25 : 1.75), m);
    }
    // ---------- reticle ----------
    this.reticle(g, this.w / 2, this.h / 2, vm * 1.35);
    this.hitT -= dt; this.killT -= dt;
    const T = game.aim.target;
    if (T) { const ap = T.isBoss ? T.aimPoint : T._ap; if (ap) { this.proj(cam, ap, S); if (S.on) this.brackets(g, S.x, S.y, vm * (T.isBoss ? 4 : 2.2) * (1 + Math.sin(this.t * 6) * 0.06)); } }
    this.drawNums(game, dt);
  }
  drawNums(game, dt) {
    const g = this.g, S = {}, vm = this.vm;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt; if (n.t > 0.9) { this.nums.splice(i, 1); continue; }
      this.proj(game.camera, n.p, S); if (S.behind) continue;
      const k = n.t / 0.9, word = /[a-z]/i.test(n.text), sz = vm * (n.crit ? 2.6 : word ? 1.3 : 1.75) * (k < 0.12 ? 1 + (0.12 - k) * 5 : 1);
      g.globalAlpha = 1 - k * k; g.font = word ? `700 ${Math.round(sz)}px ${FC}` : `800 ${Math.round(sz)}px ${FD}`;
      const x = S.x + n.dx * k, y = S.y - k * vm * 6;
      g.lineWidth = n.crit ? 4 : 3; g.strokeStyle = 'rgba(8,3,2,.85)'; g.strokeText(n.text, x, y);
      if (n.crit && !n.color) { g.shadowColor = '#ff8a1a'; g.shadowBlur = 12; }
      g.fillStyle = n.color || (n.crit ? '#ffd25a' : '#fff4e8'); g.fillText(n.text, x, y); g.shadowBlur = 0;
    }
    g.globalAlpha = 1;
  }
  // text with a soft dark halo so it reads over fire and fog
  label(g, text, x, y, col, w = 3) { g.lineWidth = w; g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,3,2,.85)'; g.strokeText(text, x, y); g.fillStyle = col; g.fillText(text, x, y); }
  // health plate: iron backing, gilt edge, ghost of recent damage, a bright top lip
  plate(g, x, y, bw, bh, f, ghost, col, edge, big) {
    const x0 = x - bw / 2;
    g.fillStyle = 'rgba(6,4,4,.86)'; g.fillRect(x0 - 2, y - 2, bw + 4, bh + 4);
    g.strokeStyle = edge; g.lineWidth = 1; g.strokeRect(x0 - 1.5, y - 1.5, bw + 3, bh + 3);
    g.fillStyle = 'rgba(255,236,200,.5)'; g.fillRect(x0, y, bw * ghost, bh);
    g.fillStyle = col; g.fillRect(x0, y, bw * f, bh);
    g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x0, y, bw * f, Math.max(1, bh * 0.32));
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x0, y + bh * 0.7, bw * f, bh * 0.3);
    if (big) {
      g.fillStyle = 'rgba(0,0,0,.6)'; for (const q of [0.25, 0.5, 0.75]) g.fillRect(x0 + bw * q - 0.5, y, 1, bh);
      const s = bh * 0.9 + 1.5; this.gem(g, x0 - 3 - s * 0.4, y + bh / 2, s, '#c9a35e'); this.gem(g, x0 + bw + 3 + s * 0.4, y + bh / 2, s, '#c9a35e');
    }
  }
  gem(g, x, y, s, col) {
    g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s, y); g.lineTo(x, y + s); g.lineTo(x - s, y); g.closePath();
    g.fillStyle = col; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.75)'; g.stroke();
    g.beginPath(); g.moveTo(x, y - s * 0.7); g.lineTo(x + s * 0.35, y - s * 0.35); g.lineTo(x, y); g.lineTo(x - s * 0.35, y - s * 0.35); g.closePath(); g.fillStyle = 'rgba(255,255,255,.45)'; g.fill();
  }
  // wind-up rune: dark ring, filling red arc, four thorns, a "!" that whitens just before the strike
  rune(g, x, y, r, prog, edge) {
    const pulse = 0.6 + 0.4 * Math.sin(this.t * 30), lw = Math.max(2, r * 0.24);
    g.beginPath(); g.arc(x, y, r * 1.12, 0, Math.PI * 2); g.fillStyle = edge ? 'rgba(120,8,14,.9)' : 'rgba(10,2,3,.6)'; g.fill();
    g.lineWidth = lw; g.strokeStyle = 'rgba(255,42,60,.28)'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = `rgba(255,${42 + prog * 80},60,${0.7 + pulse * 0.3})`; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); g.stroke();
    g.fillStyle = '#ff2a3c'; for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + this.t * 1.5, cx = x + Math.cos(a) * r * 1.45, cy = y + Math.sin(a) * r * 1.45; g.save(); g.translate(cx, cy); g.rotate(a); g.beginPath(); g.moveTo(r * 0.36, 0); g.lineTo(-r * 0.16, r * 0.17); g.lineTo(-r * 0.16, -r * 0.17); g.closePath(); g.fill(); g.restore(); }
    g.font = `900 ${Math.round(r * 1.6)}px ${FD}`; g.fillStyle = prog > 0.75 ? '#ffffff' : '#ff5a5a'; g.fillText('!', x, y + r * 0.08);
  }
  arrow(g, x, y, a, s) {
    g.save(); g.translate(x, y); g.rotate(a); g.globalAlpha = 0.65 + 0.35 * Math.sin(this.t * 20);
    g.beginPath(); g.moveTo(s * 1.25, 0); g.lineTo(-s * 0.55, s * 0.85); g.lineTo(-s * 0.15, 0); g.lineTo(-s * 0.55, -s * 0.85); g.closePath();
    g.fillStyle = '#ff2a3c'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = 'rgba(30,0,4,.9)'; g.stroke();
    g.beginPath(); g.moveTo(s * 0.1, 0); g.lineTo(-s * 1.2, s * 0.62); g.lineTo(-s * 0.95, 0); g.lineTo(-s * 1.2, -s * 0.62); g.closePath(); g.fillStyle = 'rgba(255,42,60,.5)'; g.fill();
    g.restore(); g.globalAlpha = 1;
  }
  // objective marker: a gilt lozenge holding a glyph, with the name and distance beneath
  marker(g, x, y, r, m) {
    g.save(); g.translate(x, y);
    g.beginPath(); g.moveTo(0, -r * 1.45); g.lineTo(r * 1.1, 0); g.lineTo(0, r * 1.45); g.lineTo(-r * 1.1, 0); g.closePath();
    g.fillStyle = 'rgba(10,6,5,.88)'; g.fill(); g.lineWidth = Math.max(1.5, r * 0.16); g.strokeStyle = '#c9a35e'; g.stroke();
    g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.8)'; g.stroke();
    const s = (r * 1.25) / 12; g.save(); g.scale(s, s); g.translate(-12, -12.5);
    g.shadowColor = m.col; g.shadowBlur = 10; g.fillStyle = m.col; g.fill(GLYPH[m.icon] || GLYPH.lantern, 'evenodd'); g.shadowBlur = 0;
    if (m.icon === 'lantern') { g.fillStyle = '#fff2c0'; g.fill(GLYPH.flame); }
    g.restore();
    if (!m.small) {
      g.font = `700 ${Math.round(this.vm * 1.4)}px ${FC}`; this.label(g, m.label, 0, r * 2.35, '#f4e8d0');
      if (m.dist) { g.font = `700 ${Math.round(this.vm * 1.15)}px ${FB}`; this.label(g, `${Math.round(m.dist)} m`, 0, r * 2.35 + this.vm * 1.5, '#c9a35e'); }
    }
    g.restore();
  }
  // reticle: four spear points around a pip; they spread on a hit, and a kill crosses them with red
  reticle(g, cx, cy, rr) {
    const hit = this.hitT > 0, kill = this.killT > 0, gap = rr * 0.5 + (hit ? 3 : 0) + (kill ? 4 : 0);
    g.fillStyle = kill ? '#ff4636' : hit ? '#ffffff' : 'rgba(255,240,215,.82)'; g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      g.save(); g.translate(cx, cy); g.rotate((i * Math.PI) / 2 + (kill ? Math.PI / 4 : 0));
      g.beginPath(); g.moveTo(gap, 0); g.lineTo(gap + rr * 1.05, -rr * 0.2); g.lineTo(gap + rr * 1.2, 0); g.lineTo(gap + rr * 1.05, rr * 0.2); g.closePath(); g.fill(); g.stroke(); g.restore();
    }
    g.beginPath(); g.arc(cx, cy, Math.max(1.4, rr * 0.13), 0, Math.PI * 2); g.fill();
  }
  crown(g, x, y, s) {
    g.beginPath(); g.moveTo(x - s, y + s * 0.5); g.lineTo(x - s, y - s * 0.3); g.lineTo(x - s * 0.5, y + s * 0.1); g.lineTo(x, y - s * 0.65); g.lineTo(x + s * 0.5, y + s * 0.1); g.lineTo(x + s, y - s * 0.3); g.lineTo(x + s, y + s * 0.5); g.closePath();
    const gr = g.createLinearGradient(0, y - s * 0.65, 0, y + s * 0.5); gr.addColorStop(0, '#fff2c8'); gr.addColorStop(0.5, '#e0b050'); gr.addColorStop(1, '#8a5a18');
    g.fillStyle = gr; g.fill(); g.lineWidth = 1.5; g.strokeStyle = 'rgba(0,0,0,.7)'; g.stroke();
    this.gem(g, x, y + s * 0.12, s * 0.22, '#ff3a2a');
  }
  brackets(g, x, y, b) {
    const l = b * 0.45; g.lineWidth = 2; g.strokeStyle = 'rgba(255,96,60,.92)'; g.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + sx * b, y + sy * (b - l)); g.lineTo(x + sx * b, y + sy * b); g.lineTo(x + sx * (b - l), y + sy * b); }
    g.stroke(); g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,.5)'; g.stroke();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.gem(g, x + sx * b, y + sy * b, Math.max(2, b * 0.09), '#ff6a3c');
  }
}
