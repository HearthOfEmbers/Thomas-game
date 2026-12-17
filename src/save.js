// localStorage save with an in-memory fallback (sandboxed iframes can block storage).
const KEY = 'swarmed_v1';

export const DEFAULT_SAVE = () => ({
  essence: 40,
  bloodline: 'ember',
  owned: ['ember'],
  palette: 0,
  genome: {},
  dread: 1, dreadUnlocked: 1,
  stats: { runs: 0, kills: 0, wins: 0, bossKills: 0, villages: 0, bestTime: 0, bestLevel: 0 },
  muted: false, quality: 'auto', sens: 1, autofire: true, shake: 1, calmShake: false, invertY: false, intro: false,
});

let mem = null;
export function loadSave() {
  const d = DEFAULT_SAVE();
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      mem = { ...d, ...s, stats: { ...d.stats, ...(s.stats || {}) }, genome: { ...(s.genome || {}) }, owned: Array.isArray(s.owned) ? s.owned : d.owned };
      return mem;
    }
  } catch (e) { /* storage blocked */ }
  mem = d;
  return mem;
}
export function writeSave(s) {
  mem = s;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* sandboxed: stay in memory */ }
}
export function wipeSave() { mem = null; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } }
