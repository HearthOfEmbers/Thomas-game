// DOM user interface: title, evolution lab, HUD, level-up, pause, results.
import { SLOTS, PARTS, PALETTES, GENOME, genomeCost, DREAD_NAMES } from './data.js';
import { computeStats, partOf } from './stats.js';
import { Sound } from './audio.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const TAB_ORDER = ['head', 'arms', 'organ', 'wings', 'tail', 'hide', 'form', 'genome'];
const TAB_LABEL = { head: 'Skull', arms: 'Limbs', organ: 'Organ', wings: 'Wings', tail: 'Tail', hide: 'Hide', form: 'Form', genome: 'Genome' };

function chips(p, slot) {
  const c = [];
  const k = p.kind;
  if (k === 'bolts') c.push(`DMG ${p.dmg}×${p.count}`, `${p.rate}/s`, `RANGE ${p.range}`);
  else if (k === 'spray') c.push(`DMG ${p.dmg}×${p.count}`, `${p.rate}/s`, `RANGE ${p.range}`, `LEECH ${Math.round(p.leech * 100)}%`);
  else if (k === 'scream') c.push(`DMG ${p.dmg}`, `${p.rate}/s`, `CONE ${p.range}`, 'KNOCKBACK');
  else if (k === 'beam') c.push(`DMG ${p.dmg}`, `${p.rate}/s`, `RANGE ${p.range}`, 'PIERCES');
  else if (k === 'lunge') c.push(`DMG ${p.dmg}`, `CD ${p.cd}s`, 'DASH');
  else if (k === 'cleave') c.push(`DMG ${p.dmg}`, `CD ${p.cd}s`, `RADIUS ${p.radius}`);
  else if (k === 'drain') c.push(`DMG ${p.dmg}×${p.targets}`, `CD ${p.cd}s`, 'LIFESTEAL');
  else if (k === 'slam') c.push(`DMG ${p.dmg}`, `CD ${p.cd}s`, `RADIUS ${p.radius}`, 'STUN');
  else if (k === 'quills') c.push(`DMG ${p.dmg}×${p.count}`, `CD ${p.cd}s`, 'HOMING');
  else if (k === 'pulse') c.push(`DMG ${p.dmg}`, `CD ${p.cd}s`, `RADIUS ${p.radius}`, 'FEAR');
  else if (k === 'brood') c.push(`×${p.count} BROOD`, `CD ${p.cd}s`, `${p.time}s`);
  else if (k === 'storm') c.push(`DMG ${p.dmg}`, `CD ${p.cd}s`, `${p.jumps} ARCS`);
  if (p.hp) c.push(`HP ${p.hp > 0 ? '+' : ''}${p.hp}`);
  if (p.spd && p.spd !== 1) c.push(`SPEED ${p.spd > 1 ? '+' : ''}${Math.round((p.spd - 1) * 100)}%`);
  if (p.dmgMul) c.push(`DMG +${Math.round((p.dmgMul - 1) * 100)}%`);
  if (p.turn) c.push(`AGILITY +${Math.round((p.turn - 1) * 100)}%`);
  if (p.regen) c.push(`REGEN ${p.regen}/s`); if (p.armor) c.push(`ARMOR ${Math.round((1 - p.armor) * 100)}%`); if (p.stealth) c.push('STEALTH');
  if (p.poison) c.push('POISON'); if (p.fire) c.push('FIRE TRAIL'); if (p.boostDR) c.push('BOOST ARMOR');
  return c.map((x) => `<span>${x}</span>`).join('');
}

export class UI {
  constructor(app) {
    this.app = app; this.tab = 'head'; this.toastT = 0; this.markers = [];
    $('pauseBtn').addEventListener('click', () => app.pause());
    window.addEventListener('keydown', (e) => this.onKey(e));
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && app.mode === 'run' && !app.paused && app.game.state === 'run') app.pause(); });
  }

  vis(id) { return !$(id).classList.contains('hidden'); }
  onKey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.code, app = this.app, enter = k === 'Enter' || k === 'NumpadEnter' || k === 'Space';
    if (this.vis('levelup')) {
      const m = /^(Digit|Numpad)([1-4])$/.exec(k); if (m) { const c = $('levelup').querySelectorAll('.mcard')[+m[2] - 1]; if (c) { e.preventDefault(); c.click(); } } else if (k === 'KeyR') { const r = $('rrBtn'); if (r) r.click(); }
    } else if (this.vis('help')) { if (enter) { e.preventDefault(); $('hOk').click(); } }
    else if (this.vis('result')) { if (enter) { e.preventDefault(); $('rBtn').click(); } }
    else if (this.vis('pause')) { if (k === 'Escape' || k === 'KeyP' || enter) { e.preventDefault(); const b = $('sBack'); if (b) b.click(); } }
    else if (this.vis('title')) { if (enter) { e.preventDefault(); $('tStart').click(); } }
    else if (this.vis('lab')) { if (k === 'Enter') { e.preventDefault(); $('huntBtn').click(); } }
    else if (k === 'Escape' && app.mode === 'run' && !app.paused) app.pause();
  }

  // ---------------- title ----------------
  showTitle() {
    const s = this.app.save, el = $('title'); el.classList.remove('hidden');
    el.innerHTML = `<h1>HOLLOWBORN</h1><div class="sub">The Hunt Is Hunger</div>
      <p class="lore">Your kind descend on worlds the way winter does. Each death is only a molting. Wake in the Womb-Throne, remake your flesh, and go back down to the lantern-lit lands.</p>
      <button class="btn pulse" id="tStart">${s.stats.runs ? 'Return to the throne' : 'Awaken'}</button><div class="keyhint">Press Enter</div>
      <div class="best">${s.stats.runs ? `Hunts: ${s.stats.runs} · Prey devoured: ${s.stats.kills} · Worlds conquered: ${s.stats.wins}` : 'Best played on a phone, held sideways'}</div>`;
    $('tStart').onclick = () => { Sound.init(); Sound.play('roar'); this.tryFullscreen(); el.classList.add('hidden'); this.app.toLab(); };
  }
  tryFullscreen() {
    try { const d = document.documentElement; const p = d.requestFullscreen && d.requestFullscreen({ navigationUI: 'hide' }); if (p && p.then) p.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (_) {} }).catch(() => {}); } catch (_) {}
  }

  // ---------------- lab ----------------
  showLab() { $('lab').classList.remove('hidden'); this.renderLab(); Sound.ambient(false, 0, 0); }
  hideLab() { $('lab').classList.add('hidden'); }
  renderLab() {
    const app = this.app, s = app.save, el = $('lab');
    const tabsHtml = TAB_ORDER.map((t) => {
      const afford = t !== 'form' && t !== 'genome' ? PARTS[t].some((p) => !s.unlocked[t].includes(p.id) && p.cost <= s.essence) : t === 'genome' ? GENOME.some((g) => (s.genome[g.id] || 0) < g.max && genomeCost(g, s.genome[g.id] || 0) <= s.essence) : false;
      return `<button class="tab cz ${this.tab === t ? 'on' : ''}" data-tab="${t}">${TAB_LABEL[t]}${afford ? '<i class="dot"></i>' : ''}</button>`;
    }).join('');
    el.innerHTML = `<div class="labtop"><div><h2>The Womb-Throne<small>Remake your flesh</small></h2></div><div class="ess" id="essPill">◈ ${s.essence}</div></div>
      <div class="labmain"><div id="labdrag"><div class="hint">DRAG TO TURN</div></div>
        <div class="panel"><div class="tabs">${tabsHtml}</div><div class="tabbody" id="tabbody"></div><div class="statbar" id="statbar"></div></div></div>
      <div class="labfoot"><div class="dread"><button id="dMinus">‹</button><div><div style="opacity:.55;font-size:.75em">DREAD</div><span id="dName"></span></div><button id="dPlus">›</button></div>
        <button class="btn ghost sm" id="setBtn" aria-label="Settings">⚙</button><button class="btn pulse" id="huntBtn">Hunt</button></div>`;
    el.querySelectorAll('.tab').forEach((b) => (b.onclick = () => { this.tab = b.dataset.tab; Sound.play('ui'); this.renderLab(); }));
    this.renderBody(); this.renderStats(); this.renderDread();
    $('huntBtn').onclick = () => { this.tryFullscreen(); app.startRun(); };
    $('setBtn').onclick = () => this.showSettings(false);
    $('dMinus').onclick = () => { if (s.dread > 1) { s.dread--; app.persist(); this.renderDread(); Sound.play('ui'); } };
    $('dPlus').onclick = () => { if (s.dread < s.dreadUnlocked) { s.dread++; app.persist(); this.renderDread(); Sound.play('ui'); } };
    app.labDragBind($('labdrag'));
  }
  renderDread() {
    const s = this.app.save; $('dName').textContent = `${s.dread} · ${DREAD_NAMES[s.dread]}`;
    $('dMinus').style.opacity = s.dread > 1 ? 1 : 0.25; $('dPlus').style.opacity = s.dread < s.dreadUnlocked ? 1 : 0.25;
  }
  renderStats() {
    const s = this.app.save, st = computeStats(s.loadout, s.form, s.genome);
    const pow = (st.head.dmg * (st.head.count || 1) * st.head.rate) * st.dmg;
    $('statbar').innerHTML = [['Vitality', st.hp, st.hp / 250], ['Speed', (24 * st.speed).toFixed(0), st.speed / 1.6], ['Power', pow.toFixed(0), pow / 140], ['Agility', Math.round(st.turn * 100), st.turn / 1.6]]
      .map(([n, v, f]) => `<div>${n}<b>${v}</b><div class="meter"><i style="width:${clamp(f, 0.05, 1) * 100}%"></i></div></div>`).join('');
  }
  renderBody() {
    const app = this.app, s = app.save, body = $('tabbody'), t = this.tab;
    if (t === 'form') { this.renderForm(body); return; }
    if (t === 'genome') { this.renderGenome(body); return; }
    const slot = SLOTS.find((x) => x.id === t);
    body.innerHTML = `<p class="role">${slot.role}</p>` + PARTS[t].map((p) => {
      const owned = s.unlocked[t].includes(p.id), eq = s.loadout[t] === p.id;
      const act = eq ? '<span class="tagq">● EQUIPPED</span>' : owned ? '<button class="btn sm ghost" data-act="eq">Equip</button>' : `<button class="btn sm ${s.essence >= p.cost ? '' : 'dis'}" data-act="buy">◈ ${p.cost} Unlock</button>`;
      return `<div class="card ${eq ? 'eq' : ''} ${owned ? '' : 'lk'}" data-id="${p.id}"><div class="ct"><span>${p.name}</span></div><div class="cd">${p.desc}</div><div class="cm">${chips(p, t)}</div><div class="ca">${act}</div></div>`;
    }).join('');
    body.querySelectorAll('.card').forEach((c) => {
      const id = c.dataset.id, owned = s.unlocked[t].includes(id);
      c.onclick = (e) => {
        if (owned) { if (s.loadout[t] !== id) { s.loadout[t] = id; app.persist(); Sound.play('ui'); app.rebuildLab(); this.renderLab(); } return; }
        const p = partOf(t, id); if (e.target.dataset.act !== 'buy') return;
        if (s.essence >= p.cost) { s.essence -= p.cost; s.unlocked[t].push(id); s.loadout[t] = id; app.persist(); Sound.play('buy'); app.rebuildLab(); this.renderLab(); this.bumpEss(); }
        else { Sound.play('hurt'); this.toast(`Need ${p.cost - s.essence} more essence`, 1400); }
      };
    });
  }
  renderForm(body) {
    const app = this.app, f = app.save.form;
    const sl = (k, label, lo, hi, note) => `<div class="slider"><label><span>${label}</span><span>${f[k].toFixed(2)}×</span></label><input type="range" min="${lo}" max="${hi}" step="0.01" value="${f[k]}" data-k="${k}"><small>${note}</small></div>`;
    body.innerHTML = `<p class="role">Sculpt the body. Shape changes how you fly and how much you can take.</p>
      ${sl('mass', 'Mass', 0.85, 1.25, 'Heavier: more health, slower flight.')}${sl('span', 'Wingspan', 0.8, 1.3, 'Wider wings: faster cruising.')}${sl('tail', 'Tail length', 0.7, 1.5, 'Longer tail: sharper turns.')}
      <div class="slider"><label><span>Pigment</span><span>${PALETTES[f.palette].name}</span></label><div class="swatches">${PALETTES.map((p, i) => `<button class="sw ${f.palette === i ? 'on' : ''}" data-pal="${i}" style="background:linear-gradient(135deg,#${p.plate.toString(16).padStart(6, '0')},#${p.skin.toString(16).padStart(6, '0')} 55%,#${p.glow.toString(16).padStart(6, '0')});color:#${p.glow.toString(16).padStart(6, '0')}"></button>`).join('')}</div></div>
      <div style="text-align:center;margin-top:1em"><button class="btn sm ghost" id="rndBtn">Mutate Randomly</button></div>`;
    body.querySelectorAll('input[type=range]').forEach((r) => {
      r.oninput = () => { f[r.dataset.k] = +r.value; r.closest('.slider').querySelector('label span:last-child').textContent = (+r.value).toFixed(2) + '×'; app.rebuildLabSoon(); this.renderStats(); };
      r.onchange = () => { app.persist(); };
      r.addEventListener('pointerdown', (e) => e.stopPropagation());
    });
    body.querySelectorAll('.sw').forEach((b) => (b.onclick = () => { f.palette = +b.dataset.pal; app.persist(); Sound.play('ui'); app.rebuildLab(); this.renderLab(); }));
    $('rndBtn').onclick = () => {
      const s = app.save; for (const sl2 of SLOTS) s.loadout[sl2.id] = s.unlocked[sl2.id][(Math.random() * s.unlocked[sl2.id].length) | 0];
      f.mass = 0.85 + Math.random() * 0.4; f.span = 0.8 + Math.random() * 0.5; f.tail = 0.7 + Math.random() * 0.8; f.palette = (Math.random() * PALETTES.length) | 0;
      app.persist(); Sound.play('buy'); app.rebuildLab(); this.renderLab();
    };
  }
  renderGenome(body) {
    const app = this.app, s = app.save;
    body.innerHTML = `<p class="role">Permanent changes written into your bloodline. They carry through every death.</p>` + GENOME.map((g) => {
      const lv = s.genome[g.id] || 0, maxed = lv >= g.max, cost = genomeCost(g, lv);
      return `<div class="gen"><div><div class="gn">${g.name}</div><div class="gd">${g.desc}</div><div class="pips">${Array.from({ length: g.max }, (_, i) => `<i class="${i < lv ? 'f' : ''}"></i>`).join('')}</div></div>
        ${maxed ? '<span class="tagq">MAX</span>' : `<button class="btn sm ${s.essence >= cost ? '' : 'dis'}" data-g="${g.id}">◈ ${cost}</button>`}</div>`;
    }).join('');
    body.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => {
      const g = GENOME.find((x) => x.id === b.dataset.g), lv = s.genome[g.id] || 0, cost = genomeCost(g, lv);
      if (s.essence >= cost) { s.essence -= cost; s.genome[g.id] = lv + 1; app.persist(); Sound.play('buy'); this.renderLab(); this.bumpEss(); } else { Sound.play('hurt'); this.toast(`Need ${cost - s.essence} more essence`, 1400); }
    }));
  }
  bumpEss() { const e = $('essPill'); if (e) { e.classList.remove('bump'); void e.offsetWidth; e.classList.add('bump'); } }

  // ---------------- HUD ----------------
  startHud(game) {
    this.game = game; $('hud').classList.remove('hidden'); $('touchLayer').classList.remove('hidden'); this.app.input.enabled = true; this.app.input.reset();
    $('bossBar').classList.add('hidden'); $('tgt').classList.remove('on');
    const comp = $('compass'); comp.innerHTML = ''; this.markers = [];
    game.world.settlements.forEach((s) => { const m = document.createElement('div'); m.className = 'mk'; m.innerHTML = `<b>◆</b><span></span>`; comp.appendChild(m); this.markers.push({ el: m, s, glyph: m.firstChild, txt: m.lastChild }); });
    const bm = document.createElement('div'); bm.className = 'mk boss hidden'; bm.innerHTML = '<b>☀</b><span></span>'; comp.appendChild(bm); this.bossMk = { el: bm, glyph: bm.firstChild, txt: bm.lastChild };
    this.lastHp = -1; this.hudCache = {};
  }
  endHud() { this.app.input.releaseLock(); $('hud').classList.add('hidden'); $('touchLayer').classList.add('hidden'); this.app.input.enabled = false; this.app.input.reset(); }
  hitMarker(kill) { const c = $('cross'); c.className = kill ? 'kill' : 'hit'; clearTimeout(this._hm); this._hm = setTimeout(() => (c.className = ''), kill ? 160 : 70); }
  hurt(frac, src, game) {
    const el = $('hitdir'); if (!src) return; const p = game.player;
    const dx = src.x - p.pos.x, dz = src.z - p.pos.z; const phi = Math.atan2(-dx, -dz); let rel = phi - p.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    el.style.transition = 'none'; el.style.opacity = 1; el.style.transform = `rotate(${-rel}rad)`; void el.offsetWidth; el.style.transition = 'opacity .6s'; el.style.opacity = 0;
  }
  toast(text, ms = 2500) {
    const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('on'), ms);
  }
  hudFrame(game, dt) {
    const p = game.player, inp = this.app.input; const hp = p.hp / p.maxHp;
    $('hpBar').firstChild.style.transform = `scaleX(${clamp(hp, 0, 1)})`; $('xpBar').firstChild.style.transform = `scaleX(${clamp(p.xp / p.xpNeed, 0, 1)})`;
    const st = game.stats;
    const set = (id, v) => { const e = $(id); if (e) e.style.setProperty('--cd', v.toFixed(3)); };
    set('bClaw', p.clawCd / (st.arms.cd * game.mods.cdr)); set('bSpec', p.specCd / (st.organ.cd * game.mods.cdr)); set('bBoost', 1 - p.stamina / 100);
    // compass
    for (const m of this.markers) {
      const s = m.s, h = s.conquered; m.el.classList.toggle('hidden', h); if (h) continue;
      const dx = s.x - p.pos.x, dz = s.z - p.pos.z; this.placeMarker(m, dx, dz, p.yaw, Math.hypot(dx, dz));
    }
    const b = game.boss; if (b) { this.bossMk.el.classList.remove('hidden'); const dx = b.pos.x - p.pos.x, dz = b.pos.z - p.pos.z; this.placeMarker(this.bossMk, dx, dz, p.yaw, Math.hypot(dx, dz)); } else this.bossMk.el.classList.add('hidden');
    // target
    const t = game.targetEnemy, tg = $('tgt'); if (t && t.alive) { tg.classList.add('on'); if (tg.firstChild.textContent !== t.def.name) tg.firstChild.textContent = t.def.name; tg.lastChild.firstChild.style.transform = `scaleX(${clamp(t.hp / t.maxHp, 0, 1)})`; } else tg.classList.remove('on');
    if (b) { $('bossBar').classList.remove('hidden'); $('bossBar').firstChild.textContent = b.def.name; $('bossBar').lastChild.firstChild.style.transform = `scaleX(${clamp(b.hp / b.maxHp, 0, 1)})`; } else $('bossBar').classList.add('hidden');
    if (inp.takePress('pause')) this.app.pause();
  }
  placeMarker(m, dx, dz, yaw, dist) {
    const phi = Math.atan2(-dx, -dz); let rel = phi - yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const k = clamp(rel / 1.75, -1, 1); m.el.style.left = 50 - k * 46 + '%';
    const g = Math.abs(rel) > 1.75 ? (rel > 0 ? '◀' : '▶') : (m.el.classList.contains('boss') ? '☀' : '◆'); if (m.glyph.textContent !== g) m.glyph.textContent = g; m.txt.textContent = Math.round(dist) + 'm';
  }
  hudSlow(game) {
    const lh = $('lockHint'); if (lh) lh.classList.toggle('on', !this.app.input.touchMode && !document.pointerLockElement);
    const p = game.player; $('hpBar').lastChild.textContent = `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`; $('lvl').textContent = `LV ${p.level}  ·  ${game.killsTotal} SLAIN`;
    $('objective').textContent = game.phase === 'boss' ? 'SLAY THE RADIANT WARDEN' : `HEARTLANTERNS  ${game.conquered} / ${game.world.settlements.length}`;
  }

  // ---------------- level up ----------------
  showLevelUp(game, choices) {
    const el = $('levelup'); el.classList.remove('hidden'); this.app.input.releaseLock(); this.app.input.reset(); $('toast').classList.remove('on'); const p = game.player;
    el.innerHTML = `<h2>Mutate</h2><div class="sub">Level ${p.level}. Choose how the flesh changes.</div><div class="choices">${choices.map((m, i) => {
      const n = game.mutStacks[m.id] || 0;
      return `<div class="mcard r${m.rarity}" data-i="${i}"><h3><span class="kbd">${i + 1}</span>${m.name}</h3><p>${m.desc}</p><small>${m.rarity === 2 ? 'Rare · ' : m.rarity === 1 ? 'Uncommon · ' : ''}${n ? 'Rank ' + (n + 1) + '/' + m.max : 'New'}</small></div>`;
    }).join('')}</div>${p.rerolls > 0 ? `<button class="btn sm ghost" id="rrBtn" style="margin-top:2.5vmin"><span class="kbd">R</span>Reroll (${p.rerolls})</button>` : ''}<div class="keyhint">Click a mutation, or press ${choices.map((_, i) => i + 1).join(' / ')}${p.rerolls > 0 ? ' · R to reroll' : ''}</div>`;
    el.querySelectorAll('.mcard').forEach((c) => (c.onclick = () => { game.pickMutation(game.levelChoices[+c.dataset.i]); if (this.lastPickByClick !== false) this.app.input.requestLock(); }));
    const rr = $('rrBtn'); if (rr) rr.onclick = () => { game.rerollLevelUp(); Sound.play('ui'); };
  }
  hideLevelUp() { $('levelup').classList.add('hidden'); }

  // ---------------- pause / settings ----------------
  showPause() {
    const el = $('pause'); el.classList.remove('hidden'); this.app.input.releaseLock(); this.app.input.reset(); this.renderSettings(el, true);
  }
  hidePause() { $('pause').classList.add('hidden'); }
  showSettings() {
    const el = $('pause'); el.classList.remove('hidden'); this.renderSettings(el, false);
  }
  renderSettings(el, inRun) {
    const app = this.app, s = app.save;
    el.innerHTML = `<h2>${inRun ? 'Paused' : 'Settings'}</h2><div class="set">
      <div class="row"><span>Look sensitivity</span><input type="range" min="0.5" max="2.2" step="0.05" value="${s.sens}" id="sSens" style="width:40%"></div>
      <div class="row touchonly"><span>Auto-fire (touch)</span><button id="sAuto" class="${s.autofire ? 'on' : ''}">${s.autofire ? 'ON' : 'OFF'}</button></div>
      <div class="row"><span>Graphics</span><button id="sQual">${s.quality.toUpperCase()}</button></div>
      <div class="row"><span>Sound</span><button id="sSnd" class="${Sound.isMuted() ? '' : 'on'}">${Sound.isMuted() ? 'OFF' : 'ON'}</button></div></div>
      <div style="display:flex;gap:2vmin;margin-top:3vmin;flex-wrap:wrap;justify-content:center"><button class="btn" id="sBack">${inRun ? 'Resume' : 'Close'}</button>${inRun ? '<button class="btn ghost" id="sQuit">Abandon the hunt</button>' : ''}${!inRun ? '<button class="btn ghost sm" id="sWipe">Reset progress</button>' : ''}</div><div class="keyhint">${inRun ? 'Esc or Enter to resume' : 'Esc to close'}</div>`;
    $('sSens').oninput = (e) => { s.sens = +e.target.value; app.persist(); }; $('sSens').addEventListener('pointerdown', (e) => e.stopPropagation());
    $('sAuto').onclick = () => { s.autofire = !s.autofire; app.persist(); this.renderSettings(el, inRun); };
    $('sQual').onclick = () => { const o = ['auto', 'low', 'med', 'high']; s.quality = o[(o.indexOf(s.quality) + 1) % 4]; app.persist(); app.applyQuality(); this.renderSettings(el, inRun); };
    $('sSnd').onclick = () => { Sound.setMuted(!Sound.isMuted()); s.muted = Sound.isMuted(); app.persist(); this.renderSettings(el, inRun); };
    $('sBack').onclick = () => { if (inRun) { app.resume(); app.input.requestLock(); } else this.hidePause(); };
    if (inRun) $('sQuit').onclick = () => { this.hidePause(); app.paused = false; app.game.endRun(false); };
    else $('sWipe').onclick = () => { if ($('sWipe').dataset.sure) { app.wipe(); } else { $('sWipe').dataset.sure = 1; $('sWipe').textContent = 'Tap again to erase'; } };
  }

  // ---------------- help ----------------
  showHelp(cb) {
    const el = $('help'); el.classList.remove('hidden'); this.app.input.releaseLock();
    const touch = this.app.input.touchMode;
    el.innerHTML = `<h2>The Hunt</h2><ul class="help">
      ${touch ? `<li><b>Left thumb</b>: drag to fly. Push forward to fly where you look, even up and down.</li><li><b>Right thumb</b>: drag to look around.</li><li><b>FIRE</b> shoots (auto-fire also helps aim). <b>CLAW</b> strikes. <b>ROAR</b> unleashes your organ. <b>BOOST</b> to speed through.</li>`
      : `<li><b>WASD</b> fly where you look · <b>Space/Ctrl</b> rise/dive · <b>Mouse</b> look (click to capture) · <b>LMB</b> fire · <b>F</b> claw · <b>Q</b> roar · <b>Shift</b> boost.</li>`}
      <li>Devour the <b>Lanternfolk</b> to grow stronger. Choose a mutation each level.</li>
      <li>Shatter every <b>Heartlantern</b> to conquer the villages. Then the <b>Radiant Warden</b> comes.</li>
      <li>You <b>will</b> die. Essence earned lets you evolve between hunts.</li></ul><button class="btn pulse" id="hOk">Hunt</button><div class="keyhint">Press Enter to begin</div>`;
    $('hOk').onclick = () => { el.classList.add('hidden'); cb(); this.app.input.requestLock(); };
  }

  // ---------------- results ----------------
  showResult(game, r) {
    const app = this.app, s = app.save, el = $('result'); el.classList.remove('hidden'); app.input.releaseLock();
    const d = r.kdetail;
    el.innerHTML = `<h2>${r.win ? 'The World Is Yours' : 'You Have Fallen'}</h2><div class="sub">${r.win ? 'Nothing remains but the dark, and you.' : 'The flesh is only a vessel. Return and remake it.'}</div>
      <div class="rows">Survived <b>${fmtTime(r.time)}</b> · Level <b>${r.level}</b> · Villages fallen <b>${r.conquered}/${r.total}</b><br>Slain <b>${r.kills}</b> (${d.villager} folk, ${d.militia} watchmen, ${d.zealot} zealots, ${d.tower} towers, ${d.wisp} wisps)<br>Dread ${r.dread} · essence ×${r.mul.toFixed(2)}</div>
      <div class="big">◈ +<span id="essCount">0</span></div>
      <div class="muts">${r.mutations.length ? 'Mutations: ' + r.mutations.join(' · ') : 'No mutations this hunt.'}</div>
      <button class="btn pulse" id="rBtn">Re-form</button><div class="keyhint">Press Enter to continue</div>`;
    s.essence += r.essence; s.stats.runs++; s.stats.kills += r.kills; s.stats.bestTime = Math.max(s.stats.bestTime, r.time); s.stats.bestConquest = Math.max(s.stats.bestConquest, r.conquered);
    if (r.win) { s.stats.wins++; if (s.dread === s.dreadUnlocked && s.dreadUnlocked < 5) { s.dreadUnlocked++; setTimeout(() => this.toast(`Dread ${s.dreadUnlocked} unlocked`, 3000), 800); } }
    app.persist();
    const ec = $('essCount'); const t0 = performance.now(); const tick = () => { const k = clamp((performance.now() - t0) / 1400, 0, 1); ec.textContent = Math.round(r.essence * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(tick); }; tick();
    $('rBtn').onclick = () => { el.classList.add('hidden'); app.toLab(); };
  }
}
