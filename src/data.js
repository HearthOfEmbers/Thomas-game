// Static game data: dragon stages, bloodlines, upgrades, genome, enemy and boss definitions.

// ---- growth: the dragon visibly grows through five stages during a run ----
export const STAGES = [
  { id: 0, name: 'Hatchling', lv: 1,  scale: 0.62, hp: 0,   dmg: 1.0,  claw: 13, roar: 1.0,  speed: 1.0 },
  { id: 1, name: 'Whelp',     lv: 5,  scale: 0.86, hp: 35,  dmg: 1.22, claw: 17, roar: 1.25, speed: 1.04 },
  { id: 2, name: 'Drake',     lv: 10, scale: 1.12, hp: 80,  dmg: 1.5,  claw: 22, roar: 1.6,  speed: 1.08 },
  { id: 3, name: 'Wyrm',      lv: 15, scale: 1.45, hp: 140, dmg: 1.85, claw: 28, roar: 2.05, speed: 1.12 },
  { id: 4, name: 'Tyrant',    lv: 21, scale: 1.85, hp: 230, dmg: 2.35, claw: 35, roar: 2.7,  speed: 1.16 },
];
export const stageForLevel = (lv) => { let s = 0; for (const st of STAGES) if (lv >= st.lv) s = st.id; return s; };

// ---- bloodlines: pick one in the lair. Each changes breath, roar, and colour ----
export const BLOODLINES = [
  { id: 'ember', name: 'Emberblood', cost: 0, color: 0xff5a14, hot: 0xffd27a,
    breath: { kind: 'fireball', name: 'Fireball', dmg: 15, rate: 2.5, speed: 92, range: 150, splash: 7, burn: 5 },
    roar: { kind: 'inferno', name: 'Inferno Roar', dmg: 70, radius: 34, cd: 10, burn: 10 },
    desc: 'Fireballs that burst and set the ground alight. Your roar is a wall of flame.' },
  { id: 'frost', name: 'Rimeblood', cost: 60, color: 0x9ff7ff, hot: 0xf2ffff,
    breath: { kind: 'shard', name: 'Rime Shards', dmg: 10, rate: 4.4, speed: 160, range: 160, pierce: 2, chill: 0.35 },
    roar: { kind: 'freeze', name: 'Frost Howl', dmg: 45, radius: 40, cd: 12, freeze: 3.2 },
    desc: 'Piercing ice that slows. Your roar freezes everything solid, and frozen foes shatter.' },
  { id: 'storm', name: 'Stormblood', cost: 90, color: 0x9b7bff, hot: 0xe6dcff,
    breath: { kind: 'arc', name: 'Arc Breath', dmg: 12, rate: 2.9, range: 78, chain: 3 },
    roar: { kind: 'thunder', name: 'Thunder Roar', dmg: 52, radius: 52, cd: 11, strikes: 12 },
    desc: 'Lightning that leaps between foes. Your roar calls the storm down on them.' },
  { id: 'blight', name: 'Blightblood', cost: 120, color: 0x8dff3a, hot: 0xe8ffb0,
    breath: { kind: 'glob', name: 'Acid Glob', dmg: 10, rate: 2.1, speed: 72, range: 120, pool: 15, poolR: 7, poolT: 4.5 },
    roar: { kind: 'plague', name: 'Plague Roar', dmg: 35, radius: 44, cd: 11, dps: 26 },
    desc: 'Globs that leave pools of acid. Your roar spreads a plague that makes the dead burst.' },
  { id: 'void', name: 'Voidblood', cost: 180, color: 0xff3dd2, hot: 0xffc8f4,
    breath: { kind: 'beam', name: 'Void Beam', dps: 42, range: 115, ramp: 1.8 },
    roar: { kind: 'singularity', name: 'Singularity', dmg: 140, radius: 42, cd: 13, pull: 1 },
    desc: 'A piercing beam that grows hotter the longer it holds. Your roar opens a black hole.' },
];
export const bloodlineById = (id) => BLOODLINES.find((b) => b.id === id) || BLOODLINES[0];

// ---- pigments (cosmetic) ----
export const PALETTES = [
  { name: 'Obsidian', skin: 0x1a1214, belly: 0x4a2a22, plate: 0x2c2224, horn: 0xd8ccb4 },
  { name: 'Ashen',    skin: 0x2a2a2e, belly: 0x5a524a, plate: 0x3e3e44, horn: 0xece2cc },
  { name: 'Crimson',  skin: 0x3a0c12, belly: 0x7a3a24, plate: 0x521418, horn: 0xe8d4b0 },
  { name: 'Verdigris',skin: 0x10241e, belly: 0x4a5a34, plate: 0x1c3a30, horn: 0xcfd8b8 },
  { name: 'Royal',    skin: 0x1e1230, belly: 0x5a3a5a, plate: 0x2e1c48, horn: 0xe2d2f0 },
  { name: 'Bone',     skin: 0x8a8070, belly: 0xc8bca4, plate: 0x6a6052, horn: 0x2a2020 },
];

// ---- in-run upgrades. Every one changes how the dragon looks ----
// cat: body (passive), weapon (auto attack), power (claw / roar), rare
export const UPGRADES = [
  { id: 'horns',   name: 'Warhorns',        cat: 'body',   max: 5, icon: 'horn',   desc: '+15% damage',                                  look: 'Your horns grow longer and multiply' },
  { id: 'furnace', name: 'Furnace Heart',   cat: 'body',   max: 5, icon: 'heart',  desc: '+14% breath rate',                             look: 'Your chest glows like a forge' },
  { id: 'fork',    name: 'Forked Breath',   cat: 'body',   max: 3, icon: 'fork',   desc: '+1 breath projectile',                         look: 'Fire spills from your jaws' },
  { id: 'iron',    name: 'Ironscale',       cat: 'body',   max: 5, icon: 'shield', desc: 'Take 9% less damage',                          look: 'Iron plates armour your back' },
  { id: 'wings',   name: 'Vast Wings',      cat: 'body',   max: 4, icon: 'wing',   desc: '+10% flight speed, +25% boost stamina',        look: 'Your wings grow huge and burn at the edges' },
  { id: 'veins',   name: 'Bloodfire Veins', cat: 'body',   max: 4, icon: 'vein',   desc: 'Regenerate +1.6 HP per second',                look: 'Glowing veins pulse across your hide' },
  { id: 'bulk',    name: 'Tyrant Heart',    cat: 'body',   max: 5, icon: 'bulk',   desc: '+30 max HP, heal 30, +5% size',                look: 'You grow larger' },
  { id: 'hoard',   name: 'Hoard Hunger',    cat: 'body',   max: 3, icon: 'gem',    desc: '+50% pickup range, +15% XP',                   look: 'Gold gems stud your horns' },
  { id: 'eyes',    name: 'Predator Eyes',   cat: 'body',   max: 4, icon: 'eye',    desc: '+8% critical hit chance',                      look: 'Your eyes blaze' },
  { id: 'leech',   name: 'Blood Drinker',   cat: 'body',   max: 3, icon: 'drop',   desc: 'Heal for 2% of damage dealt',                  look: 'Crimson mist trails your jaws' },
  { id: 'claws',   name: 'Rending Claws',   cat: 'power',  max: 4, icon: 'claw',   desc: 'Claw: +25% area, +30% damage, -10% cooldown',  look: 'Your claws grow long and glow' },
  { id: 'tail',    name: 'Mace Tail',       cat: 'power',  max: 4, icon: 'mace',   desc: 'Claw sweeps +25% damage and send out a shockwave', look: 'Your tail grows a spiked mace' },
  { id: 'roar',    name: 'Thunder Throat',  cat: 'power',  max: 4, icon: 'roar',   desc: 'Roar: +40% damage, +20% radius, -10% cooldown', look: 'A burning frill flares around your neck' },
  { id: 'orbit',   name: 'Ember Orbit',     cat: 'weapon', max: 5, icon: 'orbit',  desc: 'Fire orbs circle you and burn what they touch', look: 'Orbs of fire circle you' },
  { id: 'whelps',  name: 'Brood Whelps',    cat: 'weapon', max: 4, icon: 'whelp',  desc: 'A whelp hatches and fights beside you',        look: 'Little dragons fly at your side' },
  { id: 'spines',  name: 'Spine Volley',    cat: 'weapon', max: 5, icon: 'spine',  desc: 'Homing spines launch from your back',          look: 'Your back spines glow and grow' },
  { id: 'meteor',  name: 'Meteor Call',     cat: 'weapon', max: 5, icon: 'meteor', desc: 'Meteors fall on foes around you',              look: 'Embers rain around you' },
  { id: 'storm',   name: 'Storm Crown',     cat: 'weapon', max: 5, icon: 'crown',  desc: 'Lightning strikes nearby foes',                look: 'A crown of lightning above your head' },
  { id: 'wake',    name: 'Flame Wake',      cat: 'weapon', max: 3, icon: 'wake',   desc: 'Your flight leaves a trail of fire',           look: 'Your wings shed fire' },
  { id: 'aura',    name: 'Dread Aura',      cat: 'weapon', max: 4, icon: 'aura',   desc: 'A ring of black fire burns foes near you',     look: 'A ring of black fire surrounds you' },
  { id: 'hydra',   name: 'Hydra Neck',      cat: 'rare',   max: 2, icon: 'hydra',  desc: 'Grow another head. It breathes with you',      look: 'A new head grows from your shoulders' },
  { id: 'glass',   name: 'Glass Fang',      cat: 'rare',   max: 1, icon: 'fang',   desc: '+40% damage, but -25% max HP',                 look: 'Your fangs turn to crystal' },
  { id: 'phoenix', name: 'Phoenix Egg',     cat: 'rare',   max: 1, icon: 'egg',    desc: 'Rise once from death with full health',        look: 'A burning egg orbits you' },
];
export const upgradeById = (id) => UPGRADES.find((u) => u.id === id);

// ---- permanent upgrades bought with essence ----
export const GENOME = [
  { id: 'vitality', name: 'Dense Marrow',  max: 5, base: 25, step: 25, desc: '+10 max HP per rank' },
  { id: 'savagery', name: 'Savagery',      max: 5, base: 30, step: 30, desc: '+6% damage per rank' },
  { id: 'swift',    name: 'Swift Sinew',   max: 5, base: 25, step: 25, desc: '+4% flight speed per rank' },
  { id: 'greed',    name: 'Dragon Greed',  max: 5, base: 30, step: 35, desc: '+12% essence per rank' },
  { id: 'roarcraft',name: 'Old Thunder',   max: 3, base: 40, step: 45, desc: 'Roar recharges 8% faster per rank' },
  { id: 'clawcraft',name: 'Long Reach',    max: 3, base: 40, step: 45, desc: 'Claw area +8% per rank' },
  { id: 'ancestry', name: 'Elder Blood',   max: 2, base: 90, step: 140, desc: 'Start each run with +1 random upgrade' },
  { id: 'foresight',name: 'Foresight',     max: 3, base: 60, step: 70, desc: '+1 reroll of upgrade choices per run' },
  { id: 'phoenix',  name: 'Ashen Rebirth', max: 1, base: 220, step: 0, desc: 'Once per run, rise from death with half health' },
];
export const genomeCost = (g, level) => g.base + g.step * level;

// ---- enemy roster. Attacks are always azure light ringed in red, never the enemy's own colours ----
export const ENEMY = {
  villager: { name: 'Lanternfolk',  hp: 9,   r: 1.0, xp: 3,  ess: 0.25, speed: 6,  prey: true },
  spear:    { name: 'Spearman',     hp: 28,  r: 1.2, xp: 8,  ess: 0.6, speed: 7,  dmg: 6,  range: 72,  cd: 3.4, icon: 'spear' },
  archer:   { name: 'Arbalist',     hp: 20,  r: 1.1, xp: 9,  ess: 0.6, speed: 6,  dmg: 9,  range: 115, cd: 4.2, icon: 'bow' },
  shield:   { name: 'Shieldwarden', hp: 95,  r: 1.8, xp: 20, ess: 1.2, speed: 5,  dmg: 14, range: 22,  cd: 4.5, icon: 'shield', block: 0.75 },
  priest:   { name: 'Lightbinder',  hp: 42,  r: 1.3, xp: 18, ess: 1.2, speed: 5,  dmg: 8,  range: 60,  cd: 5,   icon: 'cross', heal: 14 },
  mortar:   { name: 'Bombardier',   hp: 55,  r: 1.6, xp: 16, ess: 1.0, speed: 4,  dmg: 16, range: 130, cd: 5.6, icon: 'bomb', splash: 10 },
  tower:    { name: 'Sunlance Tower', hp: 240, r: 3.8, xp: 40, ess: 3, dmg: 16, range: 150, cd: 6.5, icon: 'beam', structure: true },
  ballista: { name: 'Ballista',     hp: 120, r: 2.4, xp: 24, ess: 2, speed: 0, dmg: 12, range: 125, cd: 7, icon: 'harpoon', structure: true },
  wisp:     { name: 'Lightwisp',    hp: 14,  r: 1.4, xp: 5,  ess: 0.3, speed: 30, dmg: 11, flying: true, icon: 'skull' },
  hawk:     { name: 'Sunhawk Rider',hp: 40,  r: 2.2, xp: 16, ess: 1.0, speed: 30, dmg: 5,  range: 75, cd: 3.6, flying: true, icon: 'bird' },
  heart:    { name: 'Heartlantern', hp: 1100, r: 3.6, xp: 70, ess: 18, structure: true, flying: true },
};
export const SHOOTERS = ['spear', 'archer', 'shield', 'priest', 'mortar', 'hawk'];

// Enemy strength tiers: they look and fight harder as the night goes on.
export const TIERS = [
  { id: 1, name: 'Peasant',  title: 'The villages take up pitchforks', hp: 1.0, dmg: 1.0, size: 0.92, xp: 1.0, cloth: 0x4a3a2c, metal: 0x5a4a3a, trim: 0x6a5a44, glow: 0xffa040 },
  { id: 2, name: 'Militia',  title: 'The militia marches out',          hp: 1.8, dmg: 1.3, size: 1.0,  xp: 1.3, cloth: 0x3a3a46, metal: 0x6a6a72, trim: 0x8a7a5a, glow: 0xffb850 },
  { id: 3, name: 'Ironclad', title: 'Ironclad knights ride for you',    hp: 3.2, dmg: 1.7, size: 1.1,  xp: 1.7, cloth: 0x7a1420, metal: 0xa8aab4, trim: 0xc8c8d0, glow: 0xffd070 },
  { id: 4, name: 'Sunsworn', title: 'The Sunsworn order descends',      hp: 5.4, dmg: 2.2, size: 1.2,  xp: 2.2, cloth: 0xe8dcc0, metal: 0xd8b65a, trim: 0xffe08a, glow: 0xffe9a0 },
  { id: 5, name: 'Radiant',  title: 'The Radiant host walks the earth', hp: 8.5, dmg: 2.8, size: 1.32, xp: 2.8, cloth: 0xfff6e0, metal: 0xfff0c8, trim: 0xffffff, glow: 0xfff6d8 },
];

export const BOSSES = {
  abbot:  { name: 'The Iron Abbot',     title: 'Keeper of the Last Bell', hp: 7800, xp: 420, ess: 60,  r: 9 },
  seraph: { name: 'The Lumen Seraph',   title: 'Wings of the False Dawn', hp: 12000, xp: 650, ess: 90,  r: 7 },
  warden: { name: 'The Radiant Warden', title: 'Heart of All Lanterns',   hp: 21000, xp: 0,   ess: 160, r: 10 },
};
export const BOSS_ORDER = ['abbot', 'seraph', 'warden'];

export const DREAD_NAMES = ['', 'Dusk', 'Gloom', 'Dread', 'Nightmare', 'Oblivion'];
export const VILLAGE_NAMES = ['Ashenmere', 'Vigil Hollow', 'Candlewick', 'Saint Marrow', 'Greywatch', 'Lanternfold'];
