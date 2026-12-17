// DOM UI: title, lair (bloodlines, pigments, genome, dread), HUD, level-up cards, pause/settings, results.
import { STAGES, BLOODLINES, PALETTES, UPGRADES, upgradeById, GENOME, genomeCost, TIERS, DREAD_NAMES, bloodlineById } from './data.js';
import { icon, blIcon } from './icons.js';
import { Hud } from './hud.js';
import { fmtTime, hex, clamp } from './util.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
const CAT = { body: ['Body', '#d4182e'], power: ['Power', '#e2bd62'], weapon: ['Weapon', '#a070ff'], rare: ['Rare', '#ff7a2a'] };

export class UI {
  constructor(app) {
    this.app = app; this.hud = new Hud($('hudc')); this.toastQ = []; this.cache = {}; this.bannerT = null;
    this.hud.resize();
    // title
    $('tPlay').onclick = () => { Sound.init(); Sound.play('click'); app.toLair(); };
    // lair
    this.tab = 'blood';
    document.querySelectorAll('#lairTabs button').forEach((b) => (b.onclick = () => { this.tab = b.dataset.tab; Sound.play('click'); this.renderLair(); }));
    $('lPlay').onclick = () => { Sound.init(); Sound.play('click'); app.startRun(); };
    document.querySelectorAll('#growRow button').forEach((b) => (b.onclick = () => { this.previewStage = +b.dataset.s; app.previewStage(this.previewStage); this.markGrow(); }));
    this.previewStage = 0;
    // pause
    $('bPause').onclick = () => app.pause(true);
    $('pResume').onclick = () => app.pause(false);
    $('pQuit').onclick = () => app.abandon();
    $('pSettings').onclick = () => this.showSettings(true);
    $('sBack').onclick = () => this.showSettings(false);
    $('lSettings').onclick = () => this.showSettings(true, true);
    // results
    $('rLair').onclick = () => { Sound.play('click'); app.toLair(); };
    $('rAgain').onclick = () => { Sound.play('click'); app.startRun(); };
    // intro
    $('iGo').onclick = () => { $('intro').classList.add('hide'); app.introDone(); };
    // touch button glyphs
    $('bClaw').innerHTML = icon('claw') + '<b>Claw</b>'; $('bRoar').innerHTML = icon('roar') + '<b>Roar</b>'; $('bBoost').innerHTML = icon('wing') + '<b>Boost</b>';
    $('bUp').innerHTML = icon('up'); $('bDown').innerHTML = icon('down'); $('bPause').innerHTML = icon('pause');
    this.bindSettings();
    window.addEventListener('keydown', (e) => {
      if (!$('levelup').classList.contains('hide')) { const n = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 }[e.code]; if (n !== undefined) { const c = document.querySelectorAll('#cards .card')[n]; if (c) c.click(); } if (e.code === 'KeyR') $('reroll').click(); }
    });
  }
  resize() { this.hud.resize(); }

  // ================= TITLE / LAIR =================
  showTitle() { this.show('title'); }
  show(id) { for (const s of ['title', 'lair', 'results']) $(s).classList.toggle('hide', s !== id); }
  showLair(save) { this.save = save; this.show('lair'); this.renderLair(); this.markGrow(); }
  markGrow() { document.querySelectorAll('#growRow button').forEach((b) => b.classList.toggle('on', +b.dataset.s === this.previewStage)); $('growCap').textContent = this.previewStage === 0 ? 'You begin as a hatchling. Feed, burn and grow.' : this.previewStage === 4 ? 'What you can become: a Tyrant that ends kingdoms.' : `Reach level ${STAGES[this.previewStage].lv} to evolve into a ${STAGES[this.previewStage].name}.`; }
  renderLair() {
    const s = this.save; if (!s) return;
    $('essence').innerHTML = `<b>${Math.floor(s.essence)}</b> essence`;
    document.querySelectorAll('#lairTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
    const st = s.stats; $('lStats').textContent = `${st.runs} runs · ${st.wins} victories · ${st.bossKills} champions slain · best level ${st.bestLevel}`;
    const P = $('lairBody'); let h = '';
    if (this.tab === 'blood') {
      h = BLOODLINES.map((b) => {
        const own = s.owned.includes(b.id), sel = s.bloodline === b.id, c = hex(b.color);
        return `<div class="lcard ${sel ? 'sel' : ''} ${own ? '' : 'locked'}" data-b="${b.id}" style="--c:${c}">
          <div class="lic">${blIcon(b.id)}</div><div class="lt"><h3>${b.name}</h3><p class="mini">${b.breath.name} · ${b.roar.name}</p><p>${b.desc}</p></div>
          <div class="lact">${sel ? '<span class="tag">Chosen</span>' : own ? '<span class="tag dim">Owned</span>' : `<span class="cost ${s.essence >= b.cost ? '' : 'no'}">${b.cost}</span>`}</div></div>`;
      }).join('');
    } else if (this.tab === 'pigment') {
      h = '<div class="swatches">' + PALETTES.map((p, i) => `<button class="sw ${s.palette === i ? 'on' : ''}" data-p="${i}" style="--a:${hex(p.skin)};--b:${hex(p.belly)};--h:${hex(p.horn)}"><i></i><span>${p.name}</span></button>`).join('') + '</div><p class="note">Pigments are cosmetic. Your bloodline sets the colour of your fire.</p>';
    } else if (this.tab === 'genome') {
      h = GENOME.map((g) => { const lv = s.genome[g.id] || 0, max = lv >= g.max, cost = genomeCost(g, lv);
        return `<div class="grow"><div><h4>${g.name} <span class="pips">${'◆'.repeat(lv)}${'◇'.repeat(g.max - lv)}</span></h4><p>${g.desc}</p></div>${max ? '<span class="tag">Max</span>' : `<button class="buy ${s.essence >= cost ? '' : 'no'}" data-g="${g.id}">${cost}</button>`}</div>`; }).join('');
    } else if (this.tab === 'dread') {
      h = '<p class="note">Dread makes the kingdom fight harder and pays more essence. Win a run to unlock the next level.</p>' + [1, 2, 3, 4, 5].map((d) => {
        const lock = d > s.dreadUnlocked; return `<button class="dread ${s.dread === d ? 'on' : ''} ${lock ? 'locked' : ''}" data-d="${d}"><b>${ROMAN[d - 1]}</b><span>${DREAD_NAMES[d]}</span><em>${d === 1 ? 'The intended night' : `Foes +${Math.round(22 * (d - 1))}% damage, +${Math.round(32 * (d - 1))}% health · +${25 * (d - 1)}% essence`}</em></button>`;
      }).join('');
    }
    P.innerHTML = h;
    P.querySelectorAll('[data-b]').forEach((el) => (el.onclick = () => this.app.chooseBloodline(el.dataset.b)));
    P.querySelectorAll('[data-p]').forEach((el) => (el.onclick = () => this.app.choosePalette(+el.dataset.p)));
    P.querySelectorAll('[data-g]').forEach((el) => (el.onclick = () => this.app.buyGenome(el.dataset.g)));
    P.querySelectorAll('[data-d]').forEach((el) => (el.onclick = () => { if (!el.classList.contains('locked')) this.app.chooseDread(+el.dataset.d); }));
    const b = bloodlineById(s.bloodline); $('lPlay').style.setProperty('--c', hex(b.color));
    $('lBlood').innerHTML = `${blIcon(b.id)} ${b.name}`;
  }

  // ================= HUD =================
  startHud(game) {
    this.game = game; this.cache = {}; $('hud').classList.remove('hide'); $('bossBar').classList.add('hide'); $('toasts').innerHTML = ''; $('banner').className = '';
    this.show(null); $('touchLayer').classList.remove('hide');
    const b = game.bl; document.documentElement.style.setProperty('--bl', hex(b.color)); $('bFire').innerHTML = blIcon(b.id) + `<b>${b.breath.name}</b>`;
    $('aRoar').querySelector('span').textContent = b.roar.name; $('upRow').innerHTML = ''; this.hud.clear();
  }
  endHud() { $('hud').classList.add('hide'); $('touchLayer').classList.add('hide'); this.hud.clear(); $('levelup').classList.add('hide'); $('pause').classList.add('hide'); }
  set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }
  hudFrame(game, dt) {
    const p = game.player, st = STAGES[p.stage];
    this.set('hp', Math.ceil(p.hp) + '/' + p.maxHp, () => { $('hpF').style.width = clamp(p.hp / p.maxHp, 0, 1) * 100 + '%'; $('hpT').textContent = `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`; $('hud').classList.toggle('low', p.hp / p.maxHp < 0.3); });
    this.set('st', Math.round(p.stamina), (v) => { $('stF').style.width = v + '%'; $('stF').classList.toggle('lock', p.boostLock); });
    this.set('xp', Math.round((p.xp / p.xpNeed) * 200), (v) => { $('xpF').style.width = v / 2 + '%'; });
    this.set('lv', p.level + '|' + p.stage, () => { $('stageName').innerHTML = `${st.name} <span>Lv ${p.level}</span>`; this.stagePips(p.stage); });
    this.set('time', Math.floor(game.runTime), (v) => { $('tTime').textContent = fmtTime(v); });
    this.set('kills', game.kills, (v) => { $('tKills').textContent = v; });
    this.set('vill', game.conquered, (v) => { $('tVill').textContent = `${v}/3`; });
    this.set('tier', game.tier, (v) => { const T = TIERS[v - 1]; $('threat').innerHTML = `<i style="background:${hex(T.glow)}"></i>Threat ${ROMAN[v - 1]} · ${T.name}`; $('threat').style.setProperty('--t', hex(T.glow)); });
    this.set('ups', game.upgOrder.map((id) => id + game.levels[id]).join(','), () => this.upRow(game));
    // cooldowns
    const cc = clamp(p.clawCd / (3.2 * game.mods.clawCd), 0, 1), rc = clamp(p.roarCd / (game.bl.roar.cd * game.mods.roarCd * (1 - 0.08 * game.G.roarcraft)), 0, 1);
    this.set('cc', Math.round(cc * 40), () => { $('bClaw').style.setProperty('--cd', cc); $('aClaw').style.setProperty('--cd', cc); $('bClaw').classList.toggle('ready', cc === 0); $('aClaw').classList.toggle('ready', cc === 0); });
    this.set('rc', Math.round(rc * 40), () => { $('bRoar').style.setProperty('--cd', rc); $('aRoar').style.setProperty('--cd', rc); $('bRoar').classList.toggle('ready', rc === 0); $('aRoar').classList.toggle('ready', rc === 0); });
    this.set('teth', !!p.tether, (v) => $('hud').classList.toggle('tether', v));
    this.hud.draw(game, dt);
  }
  stagePips(s) { $('stagePips').innerHTML = STAGES.map((x, i) => `<i class="${i <= s ? 'on' : ''}" title="${x.name}"></i>`).join(''); }
  upRow(game) {
    $('upRow').innerHTML = game.upgOrder.map((id) => { const u = upgradeById(id), lv = game.levels[id]; return `<div class="up" style="--c:${CAT[u.cat][1]}" title="${u.name}">${icon(u.icon)}<b>${lv}</b></div>`; }).join('');
  }
  toast(text, ms = 2000) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = text; $('toasts').appendChild(el);
    while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, ms);
  }
  banner(title, sub, ms = 2600, big) {
    const b = $('banner'); b.querySelector('h2').textContent = title; b.querySelector('p').textContent = sub || ''; b.className = 'show' + (big ? ' big' : '');
    clearTimeout(this.bannerT); this.bannerT = setTimeout(() => { b.className = 'out'; }, ms);
  }
  hurt(k, ang) { const el = $('hurtDir'); el.style.transform = `translate(-50%,-50%) rotate(${-ang}rad)`; el.style.opacity = k; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }
  hitMarker(kill) { this.hud.hit(kill); }
  bossIntro(b) {
    const el = $('bossIntro'); el.querySelector('h2').textContent = b.name; el.querySelector('p').textContent = b.title; el.className = 'show';
    setTimeout(() => { el.className = 'out'; }, 2600);
  }
  bossBar(b, force) {
    const el = $('bossBar'); if (!b) { el.classList.add('hide'); return; }
    if (force) { el.classList.remove('hide'); $('bossName').textContent = b.name; $('bossPh').innerHTML = Array.from({ length: b.phases || 1 }, (_, i) => `<i class="${i < b.phase ? 'on' : ''}"></i>`).join(''); }
    const f = clamp(b.hp / b.maxHp, 0, 1); b.ghost = Math.max(f, (b.ghost ?? 1) - 0.004);
    $('bossF').style.width = f * 100 + '%'; $('bossG').style.width = b.ghost * 100 + '%';
  }

  // ================= LEVEL UP =================
  showLevelUp(game, choices, o) {
    const el = $('levelup'); el.classList.remove('hide'); el.classList.toggle('hoard', !!o.hoard);
    $('luTitle').textContent = o.hoard ? 'A Hoard!' : `Level ${game.player.level - game.pendingLevels}`;
    $('luSub').textContent = o.hoard ? 'Plundered gold reshapes you. Choose a gift.' : 'You grow stronger. Choose what you become.';
    const draw = (list) => {
      $('cards').innerHTML = list.map((u, i) => {
        const lv = game.levels[u.id] || 0, [cn, cc] = CAT[u.cat];
        return `<button class="card" data-id="${u.id}" style="--c:${cc}"><div class="cic">${icon(u.icon)}</div><div class="ccat">${cn}${lv ? '' : ' · New'}</div><h3>${u.name}</h3>
          <div class="cpips">${Array.from({ length: u.max }, (_, k) => `<i class="${k < lv ? 'had' : k === lv ? 'next' : ''}"></i>`).join('')}</div>
          <p>${u.desc}</p><p class="look">${icon('eye')} ${u.look}</p><span class="key">${i + 1}</span></button>`;
      }).join('');
      $('cards').querySelectorAll('.card').forEach((c) => (c.onclick = () => { if (this.luLock) return; this.luLock = true; Sound.play('click'); c.classList.add('picked'); setTimeout(() => { this.luLock = false; game.chooseUpgrade(c.dataset.id); }, 180); }));
      const rr = game.player.rerolls; $('reroll').classList.toggle('hide', rr <= 0); $('reroll').textContent = `Reroll (${rr})`;
    };
    draw(choices); this.luLock = true; setTimeout(() => { this.luLock = false; }, 350); // avoid accidental taps
    $('reroll').onclick = () => { const n = o.reroll(); if (n) { Sound.play('click'); draw(n); } };
  }
  hideLevelUp() { $('levelup').classList.add('hide'); }

  // ================= PAUSE / SETTINGS =================
  showPause(on) { $('pause').classList.toggle('hide', !on); if (on) this.showSettings(false); }
  showSettings(on, fromLair) {
    this.settingsFromLair = !!fromLair;
    if (fromLair) { $('pause').classList.toggle('hide', !on); }
    $('pMain').classList.toggle('hide', on); $('pSet').classList.toggle('hide', !on);
    if (!on && this.settingsFromLair) $('pause').classList.add('hide');
    if (on) this.syncSettings();
  }
  syncSettings() {
    const s = this.app.save; $('sSens').value = s.sens; $('sQual').value = s.quality; $('sShake').value = s.shake; $('sAuto').checked = s.autofire; $('sInv').checked = s.invertY; $('sMute').checked = s.muted;
    $('sSensV').textContent = (+s.sens).toFixed(2) + '×';
  }
  bindSettings() {
    const upd = () => { const s = this.app.save; s.sens = +$('sSens').value; s.quality = $('sQual').value; s.shake = +$('sShake').value; s.autofire = $('sAuto').checked; s.invertY = $('sInv').checked; s.muted = $('sMute').checked; $('sSensV').textContent = s.sens.toFixed(2) + '×'; this.app.applySettings(); };
    ['sSens', 'sQual', 'sShake', 'sAuto', 'sInv', 'sMute'].forEach((id) => $(id).addEventListener('input', upd));
    $('sWipe').onclick = () => { if ($('sWipe').dataset.arm) { this.app.wipe(); $('sWipe').textContent = 'Progress erased'; delete $('sWipe').dataset.arm; } else { $('sWipe').dataset.arm = 1; $('sWipe').textContent = 'Tap again to erase all progress'; } };
  }

  // ================= RESULTS / INTRO =================
  showResults(r, save) {
    this.show('results');
    $('rTitle').textContent = r.won ? 'The Night Is Yours' : 'You Have Fallen';
    $('rSub').textContent = r.won ? 'Every lantern in the kingdom is ash.' : `You fell as a ${STAGES[r.stage].name}. The lanterns burn on.`;
    $('results').classList.toggle('won', r.won);
    const row = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
    $('rStats').innerHTML = row('Survived', fmtTime(r.time)) + row('Form', `${STAGES[r.stage].name} · Lv ${r.level}`) + row('Kills', r.kills) + row('Villages burned', `${r.conquered}/3`) + row('Champions slain', r.bossKills) + row('Essence', `+${r.essence}`);
    $('rUps').innerHTML = r.upgrades.map(([id, lv]) => { const u = upgradeById(id); return `<div class="up" style="--c:${CAT[u.cat][1]}" title="${u.name}">${icon(u.icon)}<b>${lv}</b></div>`; }).join('');
    $('rUnlock').textContent = r.unlock || '';
  }
  showIntro() { $('intro').classList.remove('hide'); }
}
