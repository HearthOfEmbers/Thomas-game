# SWARMED

A dark, blood-moon dragon roguelike for **phones** and desktop browsers. You hatch as a tiny dragon in a kingdom of
lantern-lit villages. Burn them, feed, and grow, visibly, from a hatchling into a city-ending Tyrant, while the kingdom
throws stronger and stronger soldiers at you and sends a champion after every village you burn.

Everything is original and generated at runtime: the dragon, villages, soldiers, bosses, textures, effects and audio are
all procedural, and every frame, ornament and icon in the interface is hand-written SVG. The three typefaces are
embedded, so nothing is fetched from the network. The whole game ships as one self-contained `index.html`.

## The look

The interface is dark wrought iron and worn gilt, lit by embers: framed panels with claw-cornered filigree, a blood
glass heart orb ringed by your XP, faceted gems for tiers and ranks, and gothic display type. Fonts are
[Grenze Gotisch](https://fonts.google.com/specimen/Grenze+Gotisch) for titles, Cormorant SC for engraved labels and
Alegreya for text, all under the SIL Open Font License (see `src/fonts/OFL.txt`).

The title logo is baked once at startup, pixel by pixel, like cast metal: a dark iron border, a rounded gilt wire and
a chiselled gold-to-blood face, lit by one key light and a painted environment, with glints and a slow light sweep.
The health and stamina orbs are liquid in glass, drawn by a small shader: the ray for each pixel is refracted into
the ball and marched through a slowly swirling liquid with a rippling surface and a meniscus, and the liquid sloshes
on a spring when the dragon banks or takes a blow. Without WebGL the orbs fall back to plain CSS liquid.

## The feel

- **Hit flash.** Every foe and boss flashes white for a moment on each damage tick (one shared shader, no material copies).
- **Trauma shake.** Blows add trauma, the camera shakes with trauma squared and it decays fast: a claw barely ticks it,
  a roar or a village blast hits harder, bosses hardest. *Settings > Reduce shake and camera sway* calms it.
- **Impact particles.** Claw hits, kills, projectile impacts and burning villages throw sparks stretched along their
  motion, from a pooled, capped buffer (smaller on phones).
- **Camera.** It trails the dragon on a spring and leads a little toward where you are sliding.
- **Weight.** A hatchling darts and stops on a coin; a grown tyrant takes a moment to get going, glides on, and leans
  deeper and slower into its turns.

## Play

Open `index.html` in any modern browser. It works offline, from GitHub Pages, or from any static host. On Android,
Chrome in landscape is best. "Add to Home screen" gives you full screen.

### Touch
| Control | Action |
| --- | --- |
| Left thumb | Floating stick: fly toward where the camera looks |
| Right thumb drag | Look and steer, including up and down |
| Breath button | Your bloodline's breath. It also fires on its own at whatever you are facing (toggle in settings) |
| Claw | Lunge, then rend everything around you in a huge sweep |
| Roar | Your bloodline's great power |
| Boost | Dash. Drains stamina, tears you free of harpoons |
| Up arrow | Climb |

### Keyboard, mouse, gamepad
`WASD` fly, mouse look (click to capture), `Space`/`C` climb/dive, `LMB` breath, `RMB` or `F` claw, `Q`/`E` roar,
`Shift` boost, `Esc` pause, `1`-`3` pick an upgrade. Gamepads work too: sticks fly and look, `RT` breath, `LT` boost,
`X` claw, `Y` roar, `A`/`B` climb/dive.

## The run

1. **Hatch.** You start as a Hatchling. XP from kills and burning buildings levels you up; each level offers three
   upgrades, and every upgrade changes how your dragon looks: longer horns, iron plates, a glowing furnace chest,
   burning wing edges, a mace tail, orbiting fire, little whelps that fly beside you, a second head.
2. **Evolve.** At levels 5, 10, 15 and 21 you evolve: Hatchling, Whelp, Drake, Wyrm, Tyrant. Each stage is bigger, with
   a longer neck and tail, broader wings, heavier horns and a wider claw sweep and roar.
3. **Burn the villages.** Each village's Heartlantern is shielded until you burn half its houses and topple its bell
   chapel (which keeps ringing for reinforcements). Destroy the lantern and the whole village goes up: houses catch
   fire, then blow apart one after another.
4. **Slay the champions.** Every burned village summons a boss: **The Iron Abbot** (bell-headed giant: hammer slams,
   shockwaves, toll rings, censer bombs), **The Lumen Seraph** (blade-winged angel: dives, lances, spirals) and the
   final **Radiant Warden** (three phases of volleys, ring gaps, twin beams and a sky of strikes).
5. **Get stronger, and so do they.** Threat rises from Peasant to Militia, Ironclad, Sunsworn and Radiant. Soldiers grow
   from hooded farmhands with lanterns into armoured, gilded, haloed knights.

Between runs, spend essence in **the Lair**: five bloodlines (Ember fireballs and inferno roar, Rime piercing ice and a
freezing howl, Storm chain lightning and a thunder roar, Blight acid pools and a plague roar, Void beam and a black
hole), pigments, permanent Genome upgrades, and **Dread** levels after a win.

### Reading the battlefield
- **Your attacks** are your bloodline's colour.
- **Enemy attacks** are always an azure glow with a white core and a spinning red ring, so they never look like the
  soldiers who fire them.
- **A red ring with "!"** over a foe means it is charging an attack. Archers paint you with a red laser that locks just
  before they shoot. **Red ground** is about to be hit.
- **Gems** under a health bar show a foe's tier. A crown marks an elite (it drops a hoard chest).
- **The heart orb** holds your health, the ring around it fills with XP, and the gem under it is your level. A pale
  ghost of lost blood drains away after a hit. The **golden orb** on desktop (the ring around Boost on touch) is your
  stamina: Boost burns it and it refills as you fly. Chain kills quickly to build a streak on the right.

## Develop

```bash
npm install
npm run build     # bundles src/ + three.js into index.html
```

Sources live in `src/` (ES modules, Three.js r187): `dragon.js` (procedural growing dragon), `enemies.js`, `bosses.js`,
`world.js` (terrain, villages, burning), `fx.js` (particles, shockwaves, telegraphs), `game.js` (run logic),
`hud.js` (enemy indicators drawn on a canvas), `ui.js` and `template.html` (menus and HUD), `uiart.js` (the SVG
frames, ornaments and textures), `icons.js` (gilded glyphs), `logo.js` (the baked metal logo), `orbs.js` (the liquid
orbs), `audio.js` (synthesised sound), `main.js` (boot and lair).
`build.mjs` inlines the subset fonts from `src/fonts/` as base64. `window.__app.debug` has helpers for testing (`level(n)`, `give(id)`, `boss(id)`, `conquer(i)`, `god()`).
