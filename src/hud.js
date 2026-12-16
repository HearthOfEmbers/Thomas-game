// 2D overlay drawn over the 3D view: enemy health and tier, attack wind-up warnings, incoming-fire arrows,
// objective markers, the aim reticle and floating damage numbers.
import * as THREE from 'three';
import { TIERS } from './data.js';
import { clamp, hex } from './util.js';

const v = new THREE.Vector3(), v2 = new THREE.Vector3();
const TIER_CSS = TIERS.map((t) => hex(t.glow));

export class Hud {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.nums = []; this.w = 1; this.h = 1; this.dpr = 1; this.t = 0; this.hitT = 0; this.killT = 0;
  }
  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1); this.w = window.innerWidth; this.h = window.innerHeight;
    this.c.width = Math.round(this.w * this.dpr); this.c.height = Math.round(this.h * this.dpr);
    this.vm = clamp(Math.min(this.w / 100, this.h * 0.017), 4.2, 10.5);
  }
  clear() { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.c.width, this.c.height); this.nums.length = 0; }
  num(pos, text, crit, color) {
    if (this.nums.length > 60) this.nums.shift();
    this.nums.push({ p: pos.clone ? pos.clone() : new THREE.Vector3(pos.x, pos.y, pos.z), text: String(text), crit, color, t: 0, dx: (Math.random() - 0.5) * 30 });
  }
  hit(kill) { if (kill) this.killT = 0.25; else this.hitT = 0.12; }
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
      const k = clamp(1.3 - d / 200, 0.55, 1.15), bw = (e.def.structure || e.elite ? 12 : 8) * vm * k * (e.type === 'heart' ? 1.6 : 1), bh = Math.max(3, vm * 0.7 * k), x = S.x, y = S.y;
      const f = clamp(e.hp / e.maxHp, 0, 1);
      e.ghost = e.ghost === undefined ? f : Math.max(f, e.ghost - dt * 0.6);
      if (e.type !== 'villager' || e.hp < e.maxHp) {
        g.fillStyle = 'rgba(8,4,10,.78)'; g.fillRect(x - bw / 2 - 1.5, y - 1.5, bw + 3, bh + 3);
        g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x - bw / 2, y, bw * e.ghost, bh);
        g.fillStyle = e.type === 'heart' ? (e.shielded || game.boss ? '#ffd25a' : '#ff4a2a') : e.elite ? '#ffcf4a' : e.def.structure ? '#c8d0e0' : TIER_CSS[e.tier - 1];
        g.fillRect(x - bw / 2, y, bw * f, bh);
      }
      // tier pips: how strong this foe is
      if (!e.def.prey && e.type !== 'heart') {
        const n = e.tier, s = Math.max(2.2, vm * 0.45 * k), gap = s * 2.6, x0 = x - ((n - 1) * gap) / 2;
        g.fillStyle = TIER_CSS[e.tier - 1];
        for (let i = 0; i < n; i++) { const px = x0 + i * gap, py = y + bh + s * 2.2; g.beginPath(); g.moveTo(px, py - s); g.lineTo(px + s, py); g.lineTo(px, py + s); g.lineTo(px - s, py); g.closePath(); g.fill(); }
      }
      if (e.elite) { this.crown(g, x, y - vm * 1.6 * k, vm * 1.3 * k); if (near) { g.font = `600 ${Math.round(vm * 1.15 * k)}px Cinzel, serif`; g.fillStyle = '#ffd890'; g.fillText('Elite ' + e.def.name, x, y - vm * 3.3 * k); } }
      if (e.type === 'heart') {
        g.font = `700 ${Math.round(vm * 1.5)}px Cinzel, serif`; g.fillStyle = '#ffe2a0'; g.fillText(e.settlement.name, x, y - vm * 2.2);
        const sealed = !!game.boss, sh = game.shieldState(e.settlement);
        if (sealed || sh.on) { g.font = `600 ${Math.round(vm * 1.15)}px Spectral, serif`; g.fillStyle = '#ffd25a'; const parts = []; if (sh.burned < sh.need) parts.push(`burn houses ${sh.burned}/${sh.need}`); if (sh.chapel) parts.push('topple the bell chapel'); g.fillText(sealed ? 'SEALED while a champion lives' : 'SHIELDED: ' + parts.join(' · '), x, y + bh + vm * 2); }
      }
      // wind-up warning: a red ring that fills as the attack charges
      if (winding) {
        const prog = e.arm > 0 ? 1 - e.arm / 0.65 : clamp(e.windT / e.wind, 0, 1), r = vm * 1.7 * k, cy = y - (e.elite ? vm * 5 : vm * 2.4) * k;
        const pulse = 0.6 + 0.4 * Math.sin(this.t * 30);
        g.lineWidth = Math.max(2, vm * 0.4); g.strokeStyle = 'rgba(255,42,60,.35)'; g.beginPath(); g.arc(x, cy, r, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = `rgba(255,42,60,${0.7 + pulse * 0.3})`; g.beginPath(); g.arc(x, cy, r, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); g.stroke();
        g.fillStyle = prog > 0.75 ? '#ffffff' : '#ff2a3c'; g.font = `900 ${Math.round(r * 1.5)}px Cinzel, serif`; g.fillText('!', x, cy + r * 0.08);
      }
    }
    // ---------- incoming fire from off-screen ----------
    const pr = 70; let arrows = 0;
    for (const s of game.shots.list) {
      if (!s.alive || arrows > 8) continue; const d = s.pos.distanceTo(p.pos); if (d > pr) continue;
      v2.subVectors(p.pos, s.pos); if (v2.dot(s.vel) <= 0 && !s.homing) continue;
      this.proj(cam, s.pos, S); if (S.on) continue;
      this.edge(cam, s.pos, E, vm * 6); this.arrow(g, E.x, E.y, E.a, vm * 2.2 * (1.4 - d / pr), '#ff2a3c'); arrows++;
    }
    for (const e of warnEdge) { this.edge(cam, e.pos, E, vm * 9); g.fillStyle = 'rgba(255,42,60,.9)'; g.beginPath(); g.arc(E.x, E.y, vm * 1.6, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.font = `900 ${Math.round(vm * 2.2)}px Cinzel, serif`; g.fillText('!', E.x, E.y + 1); }
    // ---------- objectives ----------
    const markers = [];
    if (game.boss && game.boss.alive) markers.push({ p: game.boss.aimPoint, label: game.boss.name, col: '#ffd25a', icon: 'boss' });
    else {
      let best = null, bd = 1e9; for (const s of game.world.settlements) { if (s.conquered) continue; const d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z); if (d < bd) { bd = d; best = s; } }
      if (best && bd > 170) markers.push({ p: best.heartPos, label: best.name, col: '#ffb24a', icon: 'lantern', dist: bd });
    }
    for (const c of game.chests) if (c.pos.distanceTo(p.pos) < 200) markers.push({ p: c.pos, label: 'Hoard', col: '#ffd25a', icon: 'chest', small: true });
    for (const m of markers) {
      this.proj(cam, m.p, S); let x, y;
      if (S.on && !S.behind) { if (m.icon === 'boss') continue; x = S.x; y = S.y - vm * 4; } else { this.edge(cam, m.p, E, vm * 5); x = E.x; y = E.y; }
      const r = vm * (m.small ? 1 : 1.5);
      g.save(); g.translate(x, y); g.fillStyle = m.col; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -r * 1.3); g.lineTo(r, 0); g.lineTo(0, r * 1.3); g.lineTo(-r, 0); g.closePath(); g.globalAlpha = 0.9; g.stroke(); g.fill(); g.globalAlpha = 1;
      if (!m.small) { g.font = `600 ${Math.round(vm * 1.25)}px Cinzel, serif`; g.fillStyle = '#f4e8d0'; g.fillText(m.label + (m.dist ? `  ${Math.round(m.dist)}m` : ''), 0, r * 2.4); }
      g.restore();
    }
    // ---------- reticle ----------
    const cx = this.w / 2, cy = this.h / 2, rr = vm * 1.3;
    g.strokeStyle = this.killT > 0 ? '#ff4040' : this.hitT > 0 ? '#ffffff' : 'rgba(255,240,220,.7)'; g.lineWidth = 2;
    const gap = rr * 0.45 + (this.hitT > 0 ? 3 : 0);
    g.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(cx + dx * gap, cy + dy * gap); g.lineTo(cx + dx * (gap + rr), cy + dy * (gap + rr)); } g.stroke();
    if (this.killT > 0) { g.beginPath(); for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.moveTo(cx + dx * gap * 0.8, cy + dy * gap * 0.8); g.lineTo(cx + dx * (gap + rr * 0.9), cy + dy * (gap + rr * 0.9)); } g.stroke(); }
    this.hitT -= dt; this.killT -= dt;
    const T = game.aim.target;
    if (T) { const ap = T.isBoss ? T.aimPoint : T._ap; if (ap) { this.proj(cam, ap, S); if (S.on) { const b = vm * (T.isBoss ? 4 : 2.2) * (1 + Math.sin(this.t * 6) * 0.06); g.strokeStyle = 'rgba(255,90,60,.9)'; g.lineWidth = 2; this.brackets(g, S.x, S.y, b); } } }
    this.drawNums(game, dt);
  }
  drawNums(game, dt) {
    const g = this.g, S = {}, vm = this.vm;
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt; if (n.t > 0.9) { this.nums.splice(i, 1); continue; }
      this.proj(game.camera, n.p, S); if (S.behind) continue;
      const k = n.t / 0.9, sz = vm * (n.crit ? 2.3 : 1.55) * (k < 0.12 ? 1 + (0.12 - k) * 5 : 1);
      g.globalAlpha = 1 - k * k; g.font = `${n.crit ? 900 : 700} ${Math.round(sz)}px Cinzel, serif`;
      const x = S.x + n.dx * k, y = S.y - k * vm * 6;
      g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(n.text, x, y);
      g.fillStyle = n.color || (n.crit ? '#ffd25a' : '#fff4e8'); g.fillText(n.text, x, y);
    }
    g.globalAlpha = 1;
  }
  arrow(g, x, y, a, s, col) {
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.globalAlpha = 0.65 + 0.35 * Math.sin(this.t * 20);
    g.beginPath(); g.moveTo(s * 1.2, 0); g.lineTo(-s * 0.6, s * 0.8); g.lineTo(-s * 0.2, 0); g.lineTo(-s * 0.6, -s * 0.8); g.closePath(); g.fill(); g.restore(); g.globalAlpha = 1;
  }
  crown(g, x, y, s) {
    g.fillStyle = '#ffd25a'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x - s, y + s * 0.5); g.lineTo(x - s, y - s * 0.3); g.lineTo(x - s * 0.5, y + s * 0.1); g.lineTo(x, y - s * 0.6); g.lineTo(x + s * 0.5, y + s * 0.1); g.lineTo(x + s, y - s * 0.3); g.lineTo(x + s, y + s * 0.5); g.closePath(); g.stroke(); g.fill();
  }
  brackets(g, x, y, b) {
    const l = b * 0.45; g.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x + sx * b, y + sy * (b - l)); g.lineTo(x + sx * b, y + sy * b); g.lineTo(x + sx * (b - l), y + sy * b); }
    g.stroke();
  }
}
