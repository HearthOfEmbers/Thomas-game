const KEY = 'hollowborn_v1';

export const DEFAULT_SAVE = () => ({
  essence: 50,
  unlocked: { head: ['gaze'], arms: ['talons'], organ: ['quills'], wings: ['membrane'], tail: ['whip'], hide: ['bone'] },
  loadout: { head: 'gaze', arms: 'talons', organ: 'quills', wings: 'membrane', tail: 'whip', hide: 'bone' },
  form: { mass: 1, span: 1, tail: 1, palette: 0 },
  genome: {},
  dread: 1, dreadUnlocked: 1,
  stats: { runs: 0, kills: 0, wins: 0, bestTime: 0, bestConquest: 0 },
  muted: false, quality: 'auto', sens: 1, autofire: true, intro: false,
});

let mem = null;
export function loadSave() {
  const d = DEFAULT_SAVE();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      return { ...d, ...s, unlocked: { ...d.unlocked, ...s.unlocked }, loadout: { ...d.loadout, ...s.loadout },
        form: { ...d.form, ...s.form }, stats: { ...d.stats, ...s.stats }, genome: { ...s.genome } };
    }
  } catch (e) { if (mem) return mem; }
  return mem || d;
}
export function writeSave(s) {
  mem = s;
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* sandboxed: stay in memory */ }
}
export function wipeSave() { mem = null; try { localStorage.removeItem(KEY); } catch (e) {} }
