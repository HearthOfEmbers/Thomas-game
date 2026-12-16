# HOLLOWBORN

A horror-toned evolution roguelike for **phones** (and desktop browsers). You are the monster: a ruthless, flying
conqueror of an ancient species called the Hollowborn. Build your body part by part in a creature editor, descend on
lantern-lit villages, shatter their Heartlanterns, and survive the Radiant Warden. You will die. Each death is a molting:
spend the essence you earned to evolve better.

Everything is original: the species, the world and the lore are invented for this game, and all 3D assets, audio and
effects are generated procedurally at runtime (no external assets).

## Play

Open `index.html` in any modern browser (it is a single self-contained file, so it also works from GitHub Pages or any
static host). On Android, Chrome in landscape works best. Tap the title screen to begin; use the browser's
"Add to Home screen" for a full-screen experience.

### Touch controls
| Control | Action |
| --- | --- |
| Left thumb (drag anywhere on the left) | Floating stick: fly. Pushing forward flies where the camera looks, including up and down |
| Right thumb (drag on the right) | Look around |
| FIRE | Primary attack (auto-fire assists aim by default; toggle in settings) |
| CLAW | Arm strike (dash, cleave, drain or slam, depending on limbs) |
| ROAR | Organ special (quills, dread pulse, brood or storm) |
| BOOST | Fast flight, drains stamina |

### Desktop controls
`WASD` fly toward where you look, `Space`/`Ctrl` rise/dive, mouse to look (click to capture), `LMB` fire, `F` claw,
`Q` roar, `Shift` boost, `Esc` pause.

## The loop

1. **Womb-Throne (creature editor).** Choose a Skull (primary attack), Limbs (strike), Organ (special), Wings, Tail and
   Hide, then sculpt Mass, Wingspan, Tail length and pigment. Parts change the 3D model, the stats and the abilities.
2. **The Hunt.** Devour the Lanternfolk, fight watchmen, Sunlance Towers, Sunbound Zealots and Lightwisps, and level up
   to pick one of three random mutations each time (Vampire-Survivors style, rerolls via the Foresight genome).
3. **Conquer.** Destroy every Heartlantern. Then the **Radiant Warden** descends: a three-phase boss with volleys,
   gap-ring bullet patterns, sweeping twin beams and summoned wisps.
4. **Fall and evolve.** Essence earned each run unlocks new body parts and permanent Genome upgrades. Winning unlocks
   higher **Dread** levels (tougher, more rewarding).

## Develop

```bash
npm install
npm run build   # bundles src/ + three.js into the single-file index.html
```

Sources are in `src/` (`creature.js` builds the procedural body, `world.js` the night world, `game.js` the run logic,
`ui.js` the DOM interface, `gfx.js` the bloom/grading/grain post-processing). Graphics quality auto-adapts at runtime
(Low / Medium / High, changeable in Settings).
