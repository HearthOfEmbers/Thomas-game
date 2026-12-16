import { PARTS, SLOTS } from './data.js';

export function partOf(slot, id) { return PARTS[slot].find((p) => p.id === id) || PARTS[slot][0]; }

export function computeStats(loadout, form, genome = {}) {
  let hp = 100, spd = 1, dmg = 1, turn = 1, armor = 1, regen = 0, stealth = 1, boostDR = 0, poison = 0, knock = 1, fire = false;
  for (const s of SLOTS) {
    const p = partOf(s.id, loadout[s.id]);
    hp += p.hp || 0; spd *= p.spd || 1; dmg *= p.dmgMul || 1; turn *= p.turn || 1; armor *= p.armor || 1; regen += p.regen || 0;
    stealth *= p.stealth || 1; boostDR = Math.max(boostDR, p.boostDR || 0); poison += p.poison || 0; knock *= p.knock || 1; fire = fire || !!p.fire;
  }
  const mass = form.mass ?? 1, span = form.span ?? 1, tail = form.tail ?? 1;
  hp *= mass; spd *= 1 - (mass - 1) * 0.5; spd *= 1 + (span - 1) * 0.25; turn *= 1 + (tail - 1) * 0.2;
  const g = (id) => genome[id] || 0;
  hp += 12 * g('vitality'); dmg *= 1 + 0.06 * g('savagery'); spd *= 1 + 0.04 * g('swiftness');
  return { hp: Math.round(hp), speed: spd, dmg, turn, armor, regen, stealth, boostDR, poison, knock, fire,
    head: partOf('head', loadout.head), arms: partOf('arms', loadout.arms), organ: partOf('organ', loadout.organ),
    essenceMul: 1 + 0.1 * g('gluttony'), rerolls: g('foresight'), startMutations: g('memory'), undying: g('undying') > 0 };
}
