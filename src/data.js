// Static game data: body parts, genome upgrades, in-run mutations, palettes.

export const SLOTS = [
  { id: 'head',  label: 'Skull',  role: 'Primary attack' },
  { id: 'arms',  label: 'Limbs',  role: 'Strike (CLAW)' },
  { id: 'organ', label: 'Organ',  role: 'Special (ROAR)' },
  { id: 'wings', label: 'Wings',  role: 'Flight' },
  { id: 'tail',  label: 'Tail',   role: 'Passive' },
  { id: 'hide',  label: 'Hide',   role: 'Passive' },
];

export const PARTS = {
  head: [
    { id: 'gaze', name: 'Hollow Gaze', cost: 0, kind: 'bolts', dmg: 9, rate: 4.8, count: 2, speed: 115, range: 135, spread: 0.012,
      desc: 'Twin bolts of grave-light from empty sockets. Reliable at range.' },
    { id: 'maw', name: 'Rot Maw', cost: 40, kind: 'spray', dmg: 4.4, rate: 3.6, count: 5, speed: 72, range: 44, spread: 0.12, leech: 0.12,
      desc: 'A spray of acid bile. Short reach, brutal up close, and it feeds you.' },
    { id: 'choir', name: 'Choir Skull', cost: 60, kind: 'scream', dmg: 16, rate: 1.5, range: 50, arc: 0.6,
      desc: 'A cone of sound that shatters and shoves everything in front of you.' },
    { id: 'lance', name: 'Lance Eye', cost: 90, kind: 'beam', dmg: 38, rate: 1.15, range: 170,
      desc: 'A piercing beam from one vast eye. It cuts through every foe in a line.' },
  ],
  arms: [
    { id: 'talons', name: 'Reaper Talons', cost: 0, kind: 'lunge', dmg: 44, cd: 2.1, range: 26,
      desc: 'Lunge forward and rend everything in your path.' },
    { id: 'scythes', name: 'Bone Scythes', cost: 50, kind: 'cleave', dmg: 60, cd: 1.9, radius: 19,
      desc: 'A wide spinning cleave that hurls enemies away.' },
    { id: 'tendrils', name: 'Gorging Tendrils', cost: 70, kind: 'drain', dmg: 26, cd: 2.4, range: 46, targets: 4, heal: 0.7,
      desc: 'Lash up to four prey at once and drink their life.' },
    { id: 'fists', name: 'Siege Fists', cost: 100, kind: 'slam', dmg: 100, cd: 4.2, radius: 22,
      desc: 'Plummet like a falling tower. The impact breaks the earth.' },
  ],
  organ: [
    { id: 'quills', name: 'Spine Quills', cost: 0, kind: 'quills', dmg: 14, count: 8, cd: 6,
      desc: 'A volley of homing spines from your back.' },
    { id: 'pulse', name: 'Dread Heart', cost: 55, kind: 'pulse', dmg: 24, radius: 46, cd: 9, stun: 3,
      desc: 'A pulse of pure terror. Foes freeze and hearts burst.' },
    { id: 'brood', name: 'Brood Sac', cost: 75, kind: 'brood', count: 3, time: 16, cd: 14,
      desc: 'Birth three hungry brood-wings to hunt for you.' },
    { id: 'storm', name: 'Storm Gland', cost: 95, kind: 'storm', dmg: 44, jumps: 7, cd: 7, range: 80,
      desc: 'Chain lightning leaps between the nearest foes.' },
  ],
  wings: [
    { id: 'membrane', name: 'Night Membranes', cost: 0, spd: 1.0,
      desc: 'Broad leathern wings. Balanced in every way.' },
    { id: 'razor', name: 'Razor Pinions', cost: 45, spd: 1.14, hp: -12, turn: 1.2,
      desc: 'Blade-feathers. Faster and sharper, but you bleed easier.' },
    { id: 'shroud', name: 'Shroud Sails', cost: 65, spd: 0.95, hp: 15, boostDR: 0.35,
      desc: 'Vast tattered sails. Boosting wraps you in shadow: 35% less damage.' },
    { id: 'ember', name: 'Cinder Wings', cost: 80, spd: 1.0, dmgMul: 1.06, fire: true,
      desc: 'Wings of embers. Your flight sets the ground ablaze.' },
  ],
  tail: [
    { id: 'whip', name: 'Lash Tail', cost: 0, spd: 1.06, turn: 1.1,
      desc: 'Long and supple. A little faster and more agile.' },
    { id: 'stinger', name: 'Venom Stinger', cost: 40, poison: 0.22,
      desc: 'Everything you hit festers: poison deals 22% extra over time.' },
    { id: 'anchor', name: 'Barbed Ballast', cost: 50, armor: 0.9, knock: 1.5,
      desc: 'A weighted spiked tail. Take 10% less damage, hit harder shoves.' },
  ],
  hide: [
    { id: 'bone', name: 'Boneplate', cost: 0, hp: 20,
      desc: 'Ribs worn on the outside. Sturdy.' },
    { id: 'ash', name: 'Ash Hide', cost: 45, dmgMul: 1.12, stealth: 0.75,
      desc: '+12% damage. Prey notices you from 25% farther away less.' },
    { id: 'silk', name: 'Bloodsilk', cost: 60, regen: 1.3,
      desc: 'Crimson wrappings that knit your flesh: regenerate 1.3 HP/s.' },
    { id: 'gorge', name: 'Gorgeplate', cost: 80, hp: 55, spd: 0.92,
      desc: 'Heavy plates over a swollen frame. +55 HP, slightly slower.' },
  ],
};

export const PALETTES = [
  { name: 'Hollow Violet', skin: 0x1a1423, plate: 0x3b2d48, glow: 0xb24bff },
  { name: 'Bloodfast',     skin: 0x1f1013, plate: 0x4d1c24, glow: 0xff2e42 },
  { name: 'Cold Marrow',   skin: 0x101a20, plate: 0x2b4753, glow: 0x3fe3ff },
  { name: 'Rotgold',       skin: 0x1d1a0e, plate: 0x4e4320, glow: 0xffb42e },
  { name: 'Venomleaf',     skin: 0x0f190e, plate: 0x28432a, glow: 0x7dff4a },
  { name: 'Bleached',      skin: 0x2b2926, plate: 0xcfc9b8, glow: 0xff5a3a },
];

export const GENOME = [
  { id: 'vitality',  name: 'Dense Marrow',    max: 5, base: 25, step: 25, desc: '+12 max HP per rank.' },
  { id: 'savagery',  name: 'Savagery',        max: 5, base: 30, step: 30, desc: '+6% damage per rank.' },
  { id: 'swiftness', name: 'Swift Sinew',     max: 5, base: 25, step: 25, desc: '+4% flight speed per rank.' },
  { id: 'gluttony',  name: 'Gluttony',        max: 5, base: 30, step: 35, desc: '+10% essence from every run per rank.' },
  { id: 'memory',    name: 'Ancient Memory',  max: 2, base: 90, step: 140, desc: 'Begin each run with +1 random mutation.' },
  { id: 'foresight', name: 'Foresight',       max: 3, base: 60, step: 70, desc: '+1 reroll of mutation choices per run.' },
  { id: 'undying',   name: 'Undying Husk',    max: 1, base: 220, step: 0, desc: 'Once per run, rise from death with half your health.' },
];
export const genomeCost = (g, level) => g.base + g.step * level;

// Mutations picked on level-up during a run. apply() edits player.mods.
export const MUTATIONS = [
  { id: 'hunger',   name: 'Feral Hunger',    max: 6, desc: '+20% damage.',                 rarity: 0, apply: (m) => { m.dmg *= 1.2; } },
  { id: 'frenzy',   name: 'Frenzied Pulse',  max: 5, desc: '+15% attack speed.',           rarity: 0, apply: (m) => { m.rate *= 1.15; } },
  { id: 'split',    name: 'Split Fate',      max: 3, desc: '+1 projectile / wider attacks.', rarity: 1, apply: (m) => { m.multi += 1; } },
  { id: 'pierce',   name: 'Piercing Malice', max: 3, desc: 'Projectiles pierce +1 foe.',   rarity: 1, apply: (m) => { m.pierce += 1; } },
  { id: 'ravenous', name: 'Ravenous',        max: 4, desc: 'Heal +3 HP on every kill.',    rarity: 0, apply: (m) => { m.killHeal += 3; } },
  { id: 'heart',    name: 'Second Heart',    max: 5, desc: '+25 max HP and heal 25.',      rarity: 0, apply: (m, p) => { m.hp += 25; p.heal(25); } },
  { id: 'wings',    name: 'Quickened Wings', max: 4, desc: '+10% flight speed.',           rarity: 0, apply: (m) => { m.speed *= 1.1; } },
  { id: 'chill',    name: 'Grave Chill',     max: 2, desc: 'Your hits slow foes for 2s.',  rarity: 1, apply: (m) => { m.slow += 0.25; } },
  { id: 'thunder',  name: 'Thunderblood',    max: 3, desc: '12% of hits unleash chain lightning.', rarity: 1, apply: (m) => { m.thunder += 0.12; } },
  { id: 'echo',     name: 'Echoing Hunger',  max: 4, desc: 'Abilities recharge 15% faster.', rarity: 0, apply: (m) => { m.cdr *= 0.85; } },
  { id: 'magnet',   name: 'Carrion Magnet',  max: 3, desc: '+60% pickup range, +15% XP.',  rarity: 0, apply: (m) => { m.pickup *= 1.6; m.xp *= 1.15; } },
  { id: 'aura',     name: 'Dread Aura',      max: 3, desc: 'Foes near you wither (8 dmg/s).', rarity: 1, apply: (m) => { m.aura += 8; } },
  { id: 'mantle',   name: 'Bone Mantle',     max: 4, desc: 'Take 10% less damage.',        rarity: 0, apply: (m) => { m.armor *= 0.9; } },
  { id: 'ichor',    name: 'Volatile Ichor',  max: 3, desc: 'Slain foes burst, hurting neighbours.', rarity: 1, apply: (m) => { m.explode += 30; } },
  { id: 'bargain',  name: "Death's Bargain", max: 1, desc: '+35% damage, but -20% max HP.', rarity: 2, apply: (m) => { m.dmg *= 1.35; m.hpMul *= 0.8; } },
  { id: 'shockwake',name: 'Shockwake',       max: 2, desc: 'Boosting shocks foes along your path.', rarity: 2, apply: (m) => { m.wake += 1; } },
  { id: 'heartsong',name: 'Heartsong',       max: 3, desc: 'Regenerate +1.5 HP/s.',        rarity: 1, apply: (m) => { m.regen += 1.5; } },
];

export const DREAD_NAMES = ['', 'Dusk', 'Gloom', 'Dread', 'Nightmare', 'Oblivion'];
