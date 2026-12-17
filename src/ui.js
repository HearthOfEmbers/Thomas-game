// DOM UI: title, lair (bloodlines, pigments, genome, dread), HUD, level-up relic cards, pause/settings, results.
// Look and ornament live in template.html + uiart.js; this file fills them and keeps them in step with the game.
import { STAGES, BLOODLINES, PALETTES, upgradeById, GENOME, genomeCost, TIERS, DREAD_NAMES, bloodlineById } from './data.js';
import { icon, blIcon, CAT_IG, BL_IG } from './icons.js';
import { bakeLogo } from './logo.js';
import { createOrb } from './orbs.js';
import { installArt } from './uiart.js';
import { Hud } from './hud.js';
import { fmtTime, hex, clamp } from './util.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const CAT = { body: ['Body', '#ef3a2a'], power: ['Power', '#ffb428'], weapon: ['Weapon', '#b07cff'], rare: ['Rare', '#ff7a2a'] };
const XP_C = 653.5; // circumference of the XP channel (r=104)
const STREAK = ['Bloodshed', 'Slaughter', 'Carnage', 'Cataclysm'];
const TAB = { blood: ['Bloodline', 'flame'], pigment: ['Pigment', 'scale'], genome: ['Genome', 'helix'], dread: ['Dread', 'dread'] };
const STAGE_CAP = ['You begin as a hatchling. Feed, burn and grow.', 'A whelp grows horns and a hunger.', 'A drake: wings that can carry storms.', 'A wyrm, whose roar shakes their towers.', 'What you can become: a Tyrant that ends kingdoms.'];
const blIg = (id) => BL_IG[id] || 'ig-ember';
const upIcon = (u, lv) => `<div class="up" style="--c:${CAT[u.cat][1]}" title="${u.name}">${icon(u.icon, CAT_IG[u.cat])}${lv ? `<b>${ROMAN[lv - 1] || lv}</b>` : ''}</div>`;

export class UI {
  constructor(app) {
    installArt();
    this.app = app; this.hud = new Hud($('hudc')); this.cache = {}; this.bannerT = null; this.trackT = 0; this.lastHp = null;
    this.hud.resize();
    // static glyphs
    $('tSet').innerHTML = icon('gear', 'ig-gold'); $('lSettings').innerHTML = icon('gear', 'ig-gold'); $('bPause').innerHTML = icon('pause', 'ig-gold');
    document.querySelectorAll('#lairTabs button').forEach((b) => { const [n, ic] = TAB[b.dataset.tab]; b.innerHTML = icon(ic) + n; });
    $('iFlyH').innerHTML = icon('wing', 'ig-gold') + 'Fly'; $('iBurnH').innerHTML = icon('flame', 'ig-ember') + 'Burn'; $('iSurvH').innerHTML = icon('shield', 'ig-gold') + 'Survive';
    $('tFoot').innerHTML = `${icon('roar')}Best with sound${icon('moon')}Touch, keyboard and mouse, or gamepad`;
    $('bClaw').innerHTML = icon('claw', 'ig-gold') + '<b>Claw</b><span class="cdn"></span>'; $('bRoar').innerHTML = icon('roar', 'ig-gold') + '<b>Roar</b><span class="cdn"></span>';
    $('bBoost').innerHTML = icon('wing', 'ig-gold') + '<b>Boost</b><svg class="stm" viewBox="0 0 100 100"><circle cx="50" cy="50" r="47" stroke="#000a"/><circle id="bStm" cx="50" cy="50" r="47" stroke="url(#igGold)" stroke-dasharray="295.3" stroke-dashoffset="0"/></svg>';
    $('bUp').innerHTML = icon('up', 'ig-gold'); $('bDown').innerHTML = icon('down', 'ig-gold');
    $('sClaw').querySelector('.ico').innerHTML = icon('claw', 'ig-gold'); $('sRoar').querySelector('.ico').innerHTML = icon('roar', 'ig-gold'); $('sBoost').querySelector('.ico').innerHTML = icon('wing', 'ig-gold');
    $('sBoost').insertAdjacentHTML('beforeend', '<i class="stm"><i id="sStm"></i></i>');
    // the orbs' liquid is drawn by a small shader where the device allows it (the CSS liquid stays otherwise)
    this.orbs = { hp: createOrb($('orbHp').querySelector('.glass'), 'hp'), st: createOrb($('orbSt').querySelector('.glass'), 'st') }; this.orbHit = 0;
    $('stT').innerHTML = icon('wing', 'ig-gold') + '<small>Stamina</small>';
    // title: embers drifting up past the sigil
    $('title').insertAdjacentHTML('afterbegin', '<div class="embers">' + Array.from({ length: 22 }, (_, i) => {
      const r = (k) => ((Math.sin((i + 1) * 12.9898 * k) * 43758.5453) % 1 + 1) % 1;
      return `<i style="--x:${(4 + r(1) * 92).toFixed(1)}%;--s:${(2 + r(2) * 4).toFixed(1)}px;--t:${(7 + r(3) * 9).toFixed(1)}s;--d:${(-r(4) * 14).toFixed(1)}s;--w:${((r(5) - 0.5) * 160).toFixed(0)}px"></i>`;
    }).join('') + '</div>');
    // title
    $('tPlay').onclick = () => { Sound.init(); Sound.play('open'); this.veil(() => app.toLair()); };
    $('tSet').onclick = () => { Sound.init(); this.showSettings(true, true); };
    // lair
    this.tab = 'blood';
    document.querySelectorAll('#lairTabs button').forEach((b) => (b.onclick = () => { if (this.tab === b.dataset.tab) return; this.tab = b.dataset.tab; Sound.play('page'); this.renderLair(true); }));
    $('lPlay').onclick = () => { Sound.init(); Sound.play('open'); this.veil(() => app.startRun()); };
    document.querySelectorAll('#growRow button').forEach((b) => (b.onclick = () => { this.previewStage = +b.dataset.s; app.previewStage(this.previewStage); this.markGrow(); }));
    this.previewStage = 0;
    // pause
    $('bPause').onclick = () => app.pause(true);
    $('pResume').onclick = () => app.pause(false);
    $('pQuit').onclick = () => { if ($('pQuit').dataset.arm) { delete $('pQuit').dataset.arm; app.abandon(); } else { $('pQuit').dataset.arm = 1; $('pQuit').textContent = 'Tap again to abandon'; Sound.play('deny'); } };
    $('pSettings').onclick = () => { Sound.play('page'); this.showSettings(true); };
    $('sBack').onclick = () => { Sound.play('click'); this.showSettings(false); };
    $('lSettings').onclick = () => { Sound.play('page'); this.showSettings(true, true); };
    // results
    $('rLair').onclick = () => { Sound.play('click'); this.veil(() => app.toLair()); };
    $('rAgain').onclick = () => { Sound.play('open'); this.veil(() => app.startRun()); };
    // intro
    $('iGo').onclick = () => { Sound.play('open'); $('intro').classList.add('hide'); app.introDone(); };
    this.bindSettings();
    window.addEventListener('keydown', (e) => {
      if (!$('levelup').classList.contains('hide')) { const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code]; if (n !== undefined) { const c = document.querySelectorAll('#cards .card')[n]; if (c) c.click(); } if (e.code === 'KeyR') $('reroll').click(); return; }
      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        const open = (id) => !$(id).classList.contains('hide');
        if (open('intro')) $('iGo').click(); else if (open('results')) $('rAgain').click(); else if (open('pause') && !open('pMain')) $('sBack').click(); else if (open('lair')) $('lPlay').click(); else if (open('title')) $('tPlay').click();
      }
    });
    // a soft tick when the pointer finds something it can press
    let lastHover = null;
    document.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse') return; const t = e.target.closest && e.target.closest('.btn,.card,.lcard,.dread,.sw,#lairTabs button,#growRow button,.iconBtn,.cost');
      if (t && t !== lastHover) Sound.play('hover'); lastHover = t;
    });
  }
  resize() { this.hud.resize(); }
  // fade to black, swap, fade back: hides the frame where a scene is built
  veil(fn) {
    const v = $('veil'); if (this.veiling) return; this.veiling = true; v.classList.add('on');
    setTimeout(() => { try { fn(); } finally { requestAnimationFrame(() => { v.classList.remove('on'); this.veiling = false; }); } }, 420);
  }

  // ================= TITLE / LAIR =================
  async bakeTitle() {
    const h1 = document.querySelector('#title h1'); if (!h1 || h1.classList.contains('baked')) return;
    // the logo is baked once into cast metal while the loading veil is still up (a few hundred ms on a phone);
    // the word is held back meanwhile, and if anything goes wrong the gradient text shows instead
    h1.classList.add('wait'); const give = setTimeout(() => h1.classList.remove('wait'), 3000);
    try {
      const F = parseFloat(getComputedStyle(h1).fontSize) || 120, dpr = Math.min(window.devicePixelRatio || 1, 2.6);
      const L = await bakeLogo('SWARMED', clamp(Math.ceil(Math.max(F, 80) * dpr * 1.15), 140, 300));
      L.canvas.setAttribute('aria-hidden', 'true'); h1.setAttribute('aria-label', 'SWARMED');
      h1.style.setProperty('--lk', L.k.toFixed(4)); h1.style.setProperty('--lt', L.top.toFixed(4) + 'em'); h1.style.setProperty('--lb', L.bottom.toFixed(4) + 'em'); h1.dataset.ms = L.ms | 0;
      if (L.maskUrl) h1.style.setProperty('--lm', `url(${L.maskUrl})`);
      h1.textContent = ''; h1.appendChild(L.canvas); h1.classList.add('baked');
    } catch (e) { /* keep the gradient text */ }
    clearTimeout(give); h1.classList.remove('wait');
  }
  showTitle() {
    this.show('title'); const st = this.app.save.stats;
    $('tMeta').innerHTML = st.runs ? `${st.runs} flight${st.runs === 1 ? '' : 's'} · best level ${st.bestLevel} · ${st.wins} victor${st.wins === 1 ? 'y' : 'ies'}` : '';
  }
  show(id) { for (const s of ['title', 'lair', 'results']) { const el = $(s), on = s === id; if (on && el.classList.contains('hide')) { el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); } el.classList.toggle('hide', !on); } }
  showLair(save) { this.save = save; this.show('lair'); this.renderLair(true); this.markGrow(); }
  markGrow() {
    document.querySelectorAll('#growRow button').forEach((b) => b.classList.toggle('on', +b.dataset.s === this.previewStage));
    const s = STAGES[this.previewStage]; $('growCap').textContent = this.previewStage === 0 || this.previewStage === 4 ? STAGE_CAP[this.previewStage] : `${STAGE_CAP[this.previewStage]} Reached at level ${s.lv}.`;
  }
  renderLair(swap) {
    const s = this.save; if (!s) return;
    const b = bloodlineById(s.bloodline); document.documentElement.style.setProperty('--bl', hex(b.color));
    const ess = Math.floor(s.essence); if (this.lastEss !== undefined && ess !== this.lastEss) { $('essence').classList.remove('bump'); void $('essence').offsetWidth; $('essence').classList.add('bump'); } this.lastEss = ess;
    $('essence').innerHTML = `${icon('soul', 'ig-ame')}<b>${ess}</b>Essence`;
    document.querySelectorAll('#lairTabs button').forEach((t) => t.classList.toggle('on', t.dataset.tab === this.tab));
    const st = s.stats; $('lStats').innerHTML = `<span><b>${st.runs}</b> flights</span><span><b>${st.wins}</b> victories</span><span><b>${st.bossKills}</b> champions slain</span><span>best level <b>${st.bestLevel}</b></span>`;
    const P = $('lairBody'); let h = '';
    if (this.tab === 'blood') {
      h = BLOODLINES.map((bl) => {
        const own = s.owned.includes(bl.id), sel = s.bloodline === bl.id, c = hex(bl.color);
        const act = sel ? `<span class="tag sel">${icon('check')}Chosen</span>` : own ? '<span class="tag dim">Owned</span>' : `<span class="cost ${s.essence >= bl.cost ? '' : 'no'}">${icon('soul')}${bl.cost}</span>`;
        return `<button class="lcard plate ${sel ? 'on sel' : ''} ${own ? '' : 'locked'}" data-b="${bl.id}" style="--c:${c}">
          <div class="lic">${blIcon(bl.id, blIg(bl.id))}</div><div class="lt"><h3>${bl.name}</h3><p class="mini">${bl.breath.name} · ${bl.roar.name}</p><p>${bl.desc}</p></div><div class="lact">${act}</div></button>`;
      }).join('');
    } else if (this.tab === 'pigment') {
      h = '<div class="swatches">' + PALETTES.map((p, i) => `<button class="sw plate ${s.palette === i ? 'on' : ''}" data-p="${i}" style="--a:${hex(p.skin)};--b:${hex(p.belly)};--h:${hex(p.horn)}"><i></i><span>${p.name}</span></button>`).join('') + '</div><p class="note">Pigments are cosmetic. Your bloodline sets the colour of your fire.</p>';
    } else if (this.tab === 'genome') {
      const GI = { vitality: 'heart', savagery: 'fang', swift: 'wing', greed: 'gem', roarcraft: 'roar', clawcraft: 'claw', ancestry: 'egg', foresight: 'eye', phoenix: 'flame' };
      h = '<p class="note">Rites of the blood. They stay with you through every death.</p>' + GENOME.map((g) => {
        const lv = s.genome[g.id] || 0, max = lv >= g.max, cost = genomeCost(g, lv);
        const pips = Array.from({ length: g.max }, (_, k) => `<i class="gemPip ${k < lv ? 'on' : ''}"></i>`).join('');
        return `<div class="grow plate ${lv ? 'on' : ''}"><span class="gi">${icon(GI[g.id] || 'soul', lv ? 'ig-ame' : 'ig-bone')}</span><div class="gt"><h4>${g.name} <span class="pips">${pips}</span></h4><p>${g.desc}</p></div>${max ? `<span class="tag">${icon('check')}Mastered</span>` : `<button class="cost ${s.essence >= cost ? '' : 'no'}" data-g="${g.id}">${icon('soul')}${cost}</button>`}</div>`;
      }).join('');
    } else if (this.tab === 'dread') {
      const DD = ['The intended night.', 'The villages arm themselves.', 'The kingdom remembers dragons.', 'Every bell is rung for you.', 'There is no dawn.'];
      h = '<p class="note">Dread makes the kingdom fight harder and pays more essence. Win a run to unlock the next level.</p>' + [1, 2, 3, 4, 5].map((d) => {
        const lock = d > s.dreadUnlocked, on = s.dread === d;
        return `<button class="dread plate ${on ? 'on' : ''} ${lock ? 'locked' : ''}" data-d="${d}"><span class="dsk">${icon(lock ? 'lock' : 'dread')}<b>${ROMAN[d - 1]}</b></span><span><h4>${DREAD_NAMES[d]}</h4><em>${DD[d - 1]} ${d === 1 ? '' : `Foes +${Math.round(22 * (d - 1))}% damage, +${Math.round(32 * (d - 1))}% health. +${25 * (d - 1)}% essence.`}</em></span>${on ? `<span class="tag sel">${icon('check')}Set</span>` : ''}</button>`;
      }).join('');
    }
    P.innerHTML = h; P.classList.toggle('swap', !!swap); if (swap) P.scrollTop = 0;
    P.querySelectorAll('[data-b]').forEach((el) => (el.onclick = () => { const bl = bloodlineById(el.dataset.b); if (!s.owned.includes(bl.id) && s.essence < bl.cost) { Sound.play('deny'); this.shake(el); return; } this.app.chooseBloodline(el.dataset.b); }));
    P.querySelectorAll('[data-p]').forEach((el) => (el.onclick = () => this.app.choosePalette(+el.dataset.p)));
    P.querySelectorAll('[data-g]').forEach((el) => (el.onclick = () => { const g = GENOME.find((x) => x.id === el.dataset.g); if (s.essence < genomeCost(g, s.genome[g.id] || 0)) { Sound.play('deny'); this.shake(el); return; } this.app.buyGenome(el.dataset.g); }));
    P.querySelectorAll('[data-d]').forEach((el) => (el.onclick = () => { if (el.classList.contains('locked')) { Sound.play('deny'); this.shake(el); return; } this.app.chooseDread(+el.dataset.d); }));
    $('lPlay').style.setProperty('--c', hex(b.color));
    $('lBlood').innerHTML = `${blIcon(b.id, blIg(b.id))}<span>${b.name}<small>Dread ${ROMAN[s.dread - 1]} · ${DREAD_NAMES[s.dread]}</small></span>`;
  }
  shake(el) { el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(0)' }], { duration: 280 }); }

  // ================= HUD =================
  startHud(game) {
    this.game = game; this.cache = {}; this.lastHp = null; this.trackT = 0; this.upN = 0; this.ready = {};
    this.hpG = 1; this.hpF = 1; this.hpHold = 0; this.lvSeen = 0; this.kc = game.kills; this.sk = 0; this.skT = 0; this.bPh = null; $('streak').classList.remove('on');
    $('hud').classList.remove('hide', 'low', 'boss', 'tether'); $('bossBar').classList.add('hide'); $('toasts').innerHTML = ''; $('banner').className = '';
    this.show(null); $('touchLayer').classList.remove('hide');
    const b = game.bl; document.documentElement.style.setProperty('--bl', hex(b.color)); document.documentElement.style.setProperty('--blh', hex(b.hot));
    $('bFire').innerHTML = blIcon(b.id, blIg(b.id)) + `<b>${b.breath.name}</b>`;
    $('sBreath').querySelector('.ico').innerHTML = blIcon(b.id, blIg(b.id));
    $('sRoar').querySelector('kbd').textContent = 'Q'; $('sRoar').title = b.roar.name; $('sBreath').title = b.breath.name;
    $('bRoar').querySelector('b').textContent = b.roar.name.split(' ')[0];
    $('upRow').innerHTML = ''; this.hud.clear();
    for (const o of Object.values(this.orbs)) if (o) { o.reset(1); o.measured = -1; } this.orbHit = 0;
  }
  endHud() { $('hud').classList.add('hide'); $('touchLayer').classList.add('hide'); this.hud.clear(); $('levelup').classList.add('hide'); $('pause').classList.add('hide'); $('bossIntro').className = ''; clearTimeout(this.biT); document.body.classList.remove('cine'); }
  set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }
  hudFrame(game, dt) {
    const p = game.player, st = STAGES[p.stage], hud = $('hud');
    this.set('hp', Math.ceil(p.hp) + '/' + p.maxHp, () => {
      const f = clamp(p.hp / p.maxHp, 0, 1); $('hpLiq').style.setProperty('--f', f.toFixed(3));
      $('hpT').innerHTML = `${Math.max(0, Math.ceil(p.hp))}<small>/ ${p.maxHp}</small>`; hud.classList.toggle('low', f < 0.3);
      if (this.lastHp !== null && p.hp < this.lastHp) {
        const d = (this.lastHp - p.hp) / p.maxHp; this.orbHit = Math.max(this.orbHit, clamp(d * 4, 0.08, 1));
        if (d > 0.04) { const o = $('orbHp'); o.classList.remove('hit'); void o.offsetWidth; o.classList.add('hit'); }
      }
      this.lastHp = p.hp;
    });
    this.set('st', Math.round(p.stamina) + (p.boostLock ? 'L' : ''), () => {
      const f = clamp(p.stamina / 100, 0, 1); $('stF').style.width = f * 100 + '%'; $('stF').classList.toggle('lock', p.boostLock);
      $('stLiq').style.setProperty('--f', f.toFixed(3)); $('orbSt').classList.toggle('lock', p.boostLock);
      $('bStm').style.strokeDashoffset = (295.3 * (1 - f)).toFixed(1); $('bStm').style.stroke = p.boostLock ? '#6a5a4a' : '';
      $('sStm').style.width = f * 100 + '%';
    });
    // the ghost of lost blood lingers a moment, then drains to the new level
    const hf = clamp(p.hp / p.maxHp, 0, 1);
    if (hf < this.hpF - 0.002 && this.hpHold <= 0 && this.hpG <= this.hpF + 0.001) this.hpHold = 0.45;
    this.hpF = hf;
    if (this.hpHold > 0) this.hpHold -= dt; else this.hpG = Math.max(hf, this.hpG - dt * 0.4);
    if (hf > this.hpG) this.hpG = hf;
    this.set('hpG', Math.round(this.hpG * 500), () => $('hpGh').style.setProperty('--f', this.hpG.toFixed(3)));
    const O = this.orbs;
    if (O.hp) O.hp.frame(dt, { f: hf, ghost: this.hpG, bank: p.bank, hit: this.orbHit, low: hf < 0.3 && p.hp > 0 });
    if (O.st) O.st.frame(dt, { f: clamp(p.stamina / 100, 0, 1), bank: p.bank, hit: 0, lock: p.boostLock, churn: p.boost ? 1 : 0 });
    this.orbHit = 0;
    this.set('xp', Math.round((p.xp / p.xpNeed) * 300), (v) => { $('xpArc').style.strokeDashoffset = (XP_C * (1 - v / 300)).toFixed(1); });
    this.set('lv', p.level + '|' + p.stage, () => { $('stageName').innerHTML = `<span class="gilt">${st.name}</span><em>Lv ${p.level}</em>`; $('lvGem').textContent = p.level; this.stagePips(p.stage);
      if (this.lvSeen && p.level > this.lvSeen) { const o = $('orbHp'); o.classList.remove('lvup'); void o.offsetWidth; o.classList.add('lvup'); }
      this.lvSeen = p.level; });
    this.set('time', Math.floor(game.runTime), (v) => { $('tTime').innerHTML = icon('hourglass') + fmtTime(v); });
    this.set('kills', game.kills, (v) => { $('tKills').innerHTML = icon('skull') + v; });
    this.set('tier', game.tier, (v) => {
      const T = TIERS[v - 1], el = $('threat'); el.innerHTML = `<b class="tn">${ROMAN[v - 1]}</b><span>${T.name}<small>Threat</small></span>`; el.style.setProperty('--t', hex(T.glow));
      if (v > 1) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    });
    this.set('ups', game.upgOrder.map((id) => id + game.levels[id]).join(','), () => this.upRow(game));
    this.set('boss', !!(game.boss && game.boss.alive), (v) => hud.classList.toggle('boss', v));
    // cooldowns
    const clawMax = 3.2 * game.mods.clawCd, roarMax = game.bl.roar.cd * game.mods.roarCd * (1 - 0.08 * game.G.roarcraft);
    const cc = clamp(p.clawCd / clawMax, 0, 1), rc = clamp(p.roarCd / roarMax, 0, 1);
    this.cool('claw', cc, p.clawCd, [$('bClaw'), $('sClaw')]);
    this.cool('roar', rc, p.roarCd, [$('bRoar'), $('sRoar')]);
    this.set('fire', !!(this.app.input.fireHeld || p.breathing > 0), (v) => $('sBreath').classList.toggle('held', v));
    this.set('teth', !!p.tether, (v) => hud.classList.toggle('tether', v));
    this.streak(game, dt);
    this.trackT -= dt; if (this.trackT <= 0) { this.trackT = 0.25; this.track(game); }
    this.hud.draw(game, dt);
  }
  cool(key, f, secs, els) {
    this.set(key, Math.round(f * 60) + '|' + Math.ceil(secs), () => {
      const ready = f === 0, n = ready ? '' : Math.ceil(secs);
      for (const el of els) { el.style.setProperty('--cd', f.toFixed(3)); el.classList.toggle('ready', ready); el.classList.toggle('cool', !ready); const c = el.querySelector('.cdn'); if (c) c.textContent = n; }
      if (ready && this.ready[key] === false) { for (const el of els) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } Sound.play('ready', 0.5); }
      this.ready[key] = ready;
    });
  }
  // kills chained within three seconds of each other build a streak
  streak(game, dt) {
    const dk = game.kills - this.kc; this.kc = game.kills;
    if (dk > 0) { this.sk = (this.skT > 0 ? this.sk : 0) + dk; this.skT = 3; } else if (this.skT > 0) this.skT -= dt;
    const on = this.skT > 0 && this.sk >= 5;
    this.set('skOn', on, (v) => $('streak').classList.toggle('on', v));
    if (!on) return;
    this.set('skN', this.sk, (v) => { $('skN').textContent = v; const el = $('streak'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); });
    const t = this.sk >= 60 ? 3 : this.sk >= 30 ? 2 : this.sk >= 15 ? 1 : 0;
    this.set('skT', t, (v) => { $('skL').textContent = STREAK[v]; $('streak').dataset.t = v; });
    this.set('skK', Math.round(this.skT * 20), () => $('skF').style.setProperty('--k', (this.skT / 3).toFixed(3)));
  }
  stagePips(s) { $('stagePips').innerHTML = STAGES.map((x, i) => `<i class="gemPip ${i <= s ? 'on' : ''} ${i === s ? 'now' : ''}" title="${x.name}"></i>`).join('') + (s < 4 ? `<b>${STAGES[s + 1].name} at ${STAGES[s + 1].lv}</b>` : '<b>Apex</b>'); }
  upRow(game) {
    const n = game.upgOrder.length;
    $('upRow').innerHTML = game.upgOrder.map((id, i) => upIcon(upgradeById(id), game.levels[id]).replace('class="up"', `class="up${i === n - 1 && n > this.upN ? ' new' : ''}"`)).join('');
    this.upN = n;
  }
  // the hunt tracker: what to burn next, and how far the shield has fallen
  track(game) {
    const p = game.player, W = game.world; let h = `<h4>${icon('flame', 'ig-ember')}The Burning</h4><div class="vb">${W.settlements.map((s) => icon(s.conquered ? 'flame' : 'lantern', s.conquered ? 'on' : '')).join('')}</div>`;
    if (game.boss && game.boss.alive) h += `<div class="tr go cur"><i></i>Slay ${game.boss.name}</div>`;
    else {
      let best = null, bd = 1e9; for (const s of W.settlements) { if (s.conquered) continue; const d = Math.hypot(s.x - p.pos.x, s.z - p.pos.z); if (d < bd) { bd = d; best = s; } }
      if (best) {
        const sh = game.shieldState(best), housesDone = sh.burned >= sh.need, chapelDone = !sh.chapel, open = !sh.on;
        const cur = !housesDone ? 0 : !chapelDone ? 1 : 2;
        h += `<div class="tr" style="color:#ffe2b0">${best.name} · ${Math.round(bd)}m</div>`;
        h += `<div class="tr ${housesDone ? 'done' : ''} ${cur === 0 ? 'cur' : ''}"><i></i>Burn houses ${Math.min(sh.burned, sh.need)}/${sh.need}</div>`;
        h += `<div class="tr ${chapelDone ? 'done' : ''} ${cur === 1 ? 'cur' : ''}"><i></i>Topple the bell chapel</div>`;
        h += `<div class="tr ${open ? 'go' : ''} ${cur === 2 ? 'cur' : ''}"><i></i>Destroy the Heartlantern</div>`;
      }
    }
    this.set('track', h, (v) => { $('track').innerHTML = v; });
  }
  toast(text, ms = 2000) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = text; $('toasts').appendChild(el);
    while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, ms);
  }
  banner(title, sub, ms = 2600, big) {
    const b = $('banner'); b.querySelector('h2').textContent = title; b.querySelector('p').textContent = sub || '';
    b.className = ''; void b.offsetWidth; b.className = 'show' + (big ? ' big' : '');
    clearTimeout(this.bannerT); this.bannerT = setTimeout(() => { b.className = 'out' + (big ? ' big' : ''); }, ms);
  }
  hurt(k, ang) { const el = $('hurtDir'); el.style.transform = `translate(-50%,-50%) rotate(${-ang}rad)`; el.style.opacity = k; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
  hitMarker(kill) { this.hud.hit(kill); }
  bossIntro(b) {
    const el = $('bossIntro'); el.querySelector('h2').textContent = b.name; el.querySelector('p.t').textContent = b.title;
    el.className = ''; void el.offsetWidth; el.className = 'show';
    document.body.classList.add('cine');
    clearTimeout(this.biT); this.biT = setTimeout(() => { el.className = 'out'; document.body.classList.remove('cine'); }, 2600);
  }
  bossBar(b, force) {
    const el = $('bossBar'); if (!b) { el.classList.add('hide'); return; }
    if (force) {
      el.classList.remove('hide'); $('bossName').textContent = b.name; $('bossTitle').textContent = b.title || '';
      $('bossPh').innerHTML = Array.from({ length: b.phases || 1 }, (_, i) => `<i class="gemPip ${i < b.phase ? 'on' : ''}"></i>`).join('');
      if (this.bPh && this.bPh.b === b && b.phase !== this.bPh.n) { el.classList.remove('phase'); void el.offsetWidth; el.classList.add('phase'); }
      this.bPh = { b, n: b.phase };
    }
    const f = clamp(b.hp / b.maxHp, 0, 1); b.ghost = Math.max(f, (b.ghost ?? 1) - 0.004);
    this.set('bossF', Math.round(f * 1000), () => { $('bossF').style.width = f * 100 + '%'; });
    this.set('bossG', Math.round(b.ghost * 1000), () => { $('bossG').style.width = b.ghost * 100 + '%'; });
  }

  // ================= LEVEL UP =================
  showLevelUp(game, choices, o) {
    const el = $('levelup'); el.classList.remove('hide'); el.classList.toggle('hoard', !!o.hoard);
    clearTimeout(this.bannerT); $('banner').className = '';
    $('luTitle').textContent = o.hoard ? 'A Hoard!' : `Level ${game.player.level - game.pendingLevels}`;
    $('luSub').textContent = o.hoard ? 'Plundered gold reshapes you. Choose a gift.' : 'You grow stronger. Choose what you become.';
    const draw = (list) => {
      $('cards').innerHTML = list.map((u, i) => {
        const lv = game.levels[u.id] || 0, [cn, cc] = CAT[u.cat];
        return `<button class="card cat-${u.cat}" data-id="${u.id}" style="--c:${cc};--cf:var(--a-card-${u.cat});--cfh:var(--a-cardh-${u.cat})"><div class="back"></div><div class="face">
          ${lv ? '' : '<span class="cNew">New</span>'}
          <div class="cTop"><i class="gemPip on"></i>${cn}<i class="gemPip on"></i></div>
          <div class="cMed">${icon(u.icon, CAT_IG[u.cat])}</div>
          <h3>${u.name}</h3>
          <div class="cpips">${Array.from({ length: u.max }, (_, k) => `<i class="gemPip ${k < lv ? 'on' : k === lv ? 'next' : ''}"></i>`).join('')}</div>
          <i class="divider sm"></i>
          <p class="cDesc">${u.desc}</p><p class="look">${icon('eye')}<span>${u.look}</span></p><span class="key">${i + 1}</span></div></button>`;
      }).join('');
      $('cards').querySelectorAll('.card').forEach((c) => (c.onclick = () => {
        if (this.luLock) return; this.luLock = true; Sound.play('confirm');
        c.classList.add('picked'); $('cards').querySelectorAll('.card').forEach((x) => { if (x !== c) x.classList.add('gone'); });
        setTimeout(() => { this.luLock = false; game.chooseUpgrade(c.dataset.id); }, 260);
      }));
      const rr = game.player.rerolls; $('reroll').classList.toggle('hide', rr <= 0); $('reroll').innerHTML = `${icon('reroll', 'ig-gold')}Reroll <span class="n">${rr}</span>`;
      Sound.play('deal', 0.6);
    };
    draw(choices); this.luLock = true; setTimeout(() => { this.luLock = false; }, 420); // avoid accidental taps while the cards are dealt
    $('reroll').onclick = () => { if (this.luLock) return; const n = o.reroll(); if (n) { Sound.play('page'); draw(n); this.luLock = true; setTimeout(() => { this.luLock = false; }, 320); } };
  }
  hideLevelUp() { $('levelup').classList.add('hide'); }

  // ================= PAUSE / SETTINGS =================
  showPause(on) { $('pause').classList.toggle('hide', !on); if (on) { this.showSettings(false); this.renderSheet(); delete $('pQuit').dataset.arm; $('pQuit').textContent = 'Abandon Run'; Sound.play('page'); } }
  renderSheet() {
    const g = this.game; if (!g || !g.player) { $('pSheet').innerHTML = ''; return; }
    const p = g.player, m = g.mods, T = TIERS[g.tier - 1], kv = (k, v) => `<span>${k}</span><b>${v}</b>`;
    const run = kv('Form', `${STAGES[p.stage].name} · Lv ${p.level}`) + kv('Survived', fmtTime(g.runTime)) + kv('Kills', g.kills) + kv('Villages burned', `${g.conquered} / 3`) + kv('Threat', `${ROMAN[g.tier - 1]} · ${T.name}`);
    const might = kv('Damage', '×' + g.dmgOut().toFixed(2)) + kv('Breath rate', '×' + m.rate.toFixed(2)) + kv('Critical chance', Math.round(m.crit * 100) + '%') + kv('Damage taken', '−' + Math.round((1 - m.armor) * 100) + '%') + kv('Regeneration', m.regen.toFixed(1) + ' / s') + kv('Claw reach', '×' + (m.clawRad * (1 + 0.08 * g.G.clawcraft)).toFixed(2));
    const ups = g.upgOrder.map((id) => upIcon(upgradeById(id), g.levels[id])).join('') || '<p class="note">No gifts yet.</p>';
    $('pSheet').innerHTML = `<div class="plate"><h4>This Night</h4><div class="kv">${run}</div></div><div class="plate"><h4>Your Might</h4><div class="kv">${might}</div></div><div class="plate" style="grid-column:1/-1"><h4>Your Form</h4><div id="pUps">${ups}</div></div>`;
  }
  showSettings(on, fromLair) {
    if (on) this.settingsFromLair = !!fromLair;
    if (on && this.settingsFromLair) $('pause').classList.remove('hide');
    $('pMain').classList.toggle('hide', on); $('pSet').classList.toggle('hide', !on);
    if (!on && this.settingsFromLair) { $('pause').classList.add('hide'); this.settingsFromLair = false; }
    if (on) this.syncSettings();
  }
  syncSettings() {
    const s = this.app.save; $('sSens').value = s.sens; $('sQual').value = s.quality; $('sShake').value = s.shake; $('sCalm').checked = !!s.calmShake; $('sAuto').checked = s.autofire; $('sInv').checked = s.invertY; $('sMute').checked = s.muted;
    this.rangeText();
  }
  rangeText() {
    for (const id of ['sSens', 'sShake']) { const el = $(id); el.style.setProperty('--p', ((el.value - el.min) / (el.max - el.min)) * 100 + '%'); }
    $('sSensV').textContent = (+$('sSens').value).toFixed(2) + '×'; $('sShakeV').textContent = Math.round($('sShake').value * 100) + '%';
  }
  bindSettings() {
    const upd = () => { const s = this.app.save; s.sens = +$('sSens').value; s.quality = $('sQual').value; s.shake = +$('sShake').value; s.calmShake = $('sCalm').checked; s.autofire = $('sAuto').checked; s.invertY = $('sInv').checked; s.muted = $('sMute').checked; this.rangeText(); this.app.applySettings(); };
    ['sSens', 'sQual', 'sShake', 'sCalm', 'sAuto', 'sInv', 'sMute'].forEach((id) => $(id).addEventListener('input', upd));
    ['sCalm', 'sAuto', 'sInv', 'sMute'].forEach((id) => $(id).addEventListener('change', () => Sound.play('click')));
    $('sWipe').onclick = () => { if ($('sWipe').dataset.arm) { this.app.wipe(); $('sWipe').textContent = 'Progress erased'; delete $('sWipe').dataset.arm; Sound.play('deny'); } else { $('sWipe').dataset.arm = 1; $('sWipe').textContent = 'Tap again to erase all progress'; } };
  }

  // ================= RESULTS / INTRO =================
  showResults(r) {
    this.show('results'); const won = r.won;
    $('rTitle').textContent = won ? 'The Night Is Yours' : 'You Have Fallen';
    $('rSub').textContent = won ? 'Every lantern in the kingdom is ash.' : `You fell as a ${STAGES[r.stage].name}. The lanterns burn on.`;
    $('results').classList.toggle('won', won); $('rCrest').classList.toggle('gold', won); $('rDiv').classList.toggle('gold', won);
    const row = (ic, k, v, cls = '') => `<div class="plate ${cls}">${icon(ic)}<span>${k}</span><b>${v}</b></div>`;
    $('rStats').innerHTML = row('hourglass', 'Survived', fmtTime(r.time)) + row('scale', 'Form', `${STAGES[r.stage].name} · ${r.level}`) + row('skull', 'Kills', r.kills)
      + row('flame', 'Villages burned', `${r.conquered} / 3`) + row('crown', 'Champions slain', r.bossKills) + row('soul', 'Essence', '+<span id="rEss">0</span>', 'ess');
    $('rUps').innerHTML = r.upgrades.map(([id, lv]) => upIcon(upgradeById(id), lv)).join('');
    $('rUpsH').classList.toggle('hide', !r.upgrades.length);
    $('rUnlock').textContent = r.unlock || '';
    // count the essence up like coins hitting the hoard
    const t0 = performance.now(), dur = 900 + Math.min(1200, r.essence * 8), el = $('rEss');
    const tick = (t) => { const k = clamp((t - t0) / dur, 0, 1), e = 1 - Math.pow(1 - k, 3); if (el.isConnected) { el.textContent = Math.round(r.essence * e); if (k < 1) requestAnimationFrame(tick); } };
    requestAnimationFrame(tick); Sound.play(won ? 'chest' : 'page', 0.6);
  }
  showIntro() { $('intro').classList.remove('hide'); Sound.play('page'); }
}
