# HOLLOWBORN: build brief

A handoff for another agent to rebuild or polish the game. Repo: `HearthOfEmbers/Thomas-game` (draft PR #1, branch `claude/project-thread-5vr9v7`). The current playable build is the single file `index.html`.

## 1. Concept
- **Pitch:** a horror-toned evolution roguelike. The player is the monster: one of the **Hollowborn**, an original species of ruthless, flying, superpowered conquerors who descend on worlds "the way winter does".
- **Inspiration only:** a Spore-style creature editor plus a Vampire-Survivors-style run loop. No names, characters, art or lore from any existing IP. Keep it that way.
- **Fiction:** death is a "molting". You wake in the **Womb-Throne** (the editor), remake your flesh, and go back down to lantern-lit villages. The enemies are the light: Lanternfolk, Watchmen, Sunlance Towers, Sunbound Zealots, Lightwisps, and the boss, the **Radiant Warden**.
- **Tone:** dark, foggy, blood moon, gothic type, drones and reverb, stylized (not realistic) gore.
- **Audience:** Jai plays on an Android phone first, desktop second. Mobile-first is a hard requirement.

## 2. Core loop
1. **Womb-Throne (lab):** pick Skull (primary attack), Limbs (strike), Organ (special), Wings, Tail, Hide. Sculpt Mass / Wingspan / Tail length, and pick a pigment. Parts change the 3D model, the stats and the abilities.
2. **The Hunt:** free 3D flight. Kill prey and soldiers for XP, pick 1 of 3 random **mutations** on each level-up, destroy every **Heartlantern** (one per village) to conquer it.
3. **Boss:** when all villages fall the **Radiant Warden** descends (3 phases: volleys, gap-ring bullet patterns, sweeping twin beams, summoned wisps).
4. **Fall and evolve:** essence from every run buys parts and permanent **Genome** upgrades. Winning unlocks higher **Dread** levels (1 to 5: tougher and more rewarding).

## 3. Content
- 23 parts: Skull (Hollow Gaze bolts, Rot Maw spray, Choir Skull scream cone, Lance Eye piercing beam); Limbs (Reaper Talons lunge, Bone Scythes cleave, Gorging Tendrils drain, Siege Fists slam); Organ (Spine Quills homing, Dread Heart pulse, Brood Sac minions, Storm Gland chain lightning); Wings (Night Membranes, Razor Pinions, Shroud Sails, Cinder Wings fire trail); Tail (Lash, Venom Stinger, Barbed Ballast); Hide (Boneplate, Ash Hide, Bloodsilk, Gorgeplate).
- 17 mutations (`MUTATIONS` in `src/data.js`), 7 genome upgrades, 6 palettes.
- Data lives in `src/data.js`; passive damage multipliers use `dmgMul` (plain `dmg` is weapon damage).

## 4. Tech stack and architecture
- **Three.js r187** (WebGL), **esbuild** bundles everything into one `index.html` (about 720 KB). No external assets: all geometry, textures, particles and audio are generated at runtime. Google Fonts (Cinzel, Spectral) is optional with serif fallbacks.
- `src/main.js` wiring, loop, adaptive quality · `gfx.js` renderer + post stack (bloom, grading, chromatic aberration, vignette, grain, hurt/low-HP/dread uniforms) and quality presets · `creature.js` procedural body from the loadout · `lab.js` editor stage · `world.js` heightmap terrain, sky shader (moon, stars, clouds), instanced trees/rocks/mushrooms, villages, bone arches · `entities.js` enemy defs and meshes · `game.js` all run logic (flight, aim assist, attacks, AI, director, boss, mutations) · `fx.js` particle pools, beams, blasts, dynamic light pool, ash · `ui.js` + `template.html` DOM UI · `input.js` touch + keyboard/mouse · `audio.js` WebAudio synth · `save.js` localStorage (falls back to memory if blocked) · `stats.js` stat derivation.
- Quality tiers `low / med / high` (`QUALITY` in `gfx.js`); `auto` starts lower on weak or touch devices and only steps down if fps < 34. Shadows and pixel ratio scale with the tier.

## 5. Build and test
```bash
npm install
npm run build        # node build.mjs -> index.html (self-contained)
```
- Headless testing used Playwright with SwiftShader (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`). `window.__app` exposes `game`, `lab`, `save`, `input` for scripts (teleport the player, `game.startBoss()`, `game.damageEnemy(...)`).
- Test at 844x390 and 390x780 (touch, CDP touch events), plus 1366x768, 1920x1080 and 2560x1080 (mouse). Check: title, lab, run, level-up, pause, death, win.

## 6. Controls
- **Phone:** drag left half = floating stick (push forward flies where the camera looks, incl. up/down); drag right half = look; buttons FIRE / CLAW / ROAR / BOOST (cooldown rings). Aim assist and auto-fire are on by default.
- **Desktop:** WASD fly toward the look direction, Space / Ctrl rise / dive, mouse look (click to lock the pointer), LMB fire, RMB or F claw, Q or E roar, Shift boost, arrow keys also look, Esc pauses.
- **Menus (desktop):** the pointer lock is released whenever a menu opens. Mutation cards: click or press 1 / 2 / 3, R to reroll. Enter confirms the title, help, results and lab Hunt; Esc or Enter resumes from pause.

## 7. Gotchas
- Three r155+ light units: intensities need roughly 3x the "legacy" values, or scenes look black.
- Fog colour and the sky shader live in linear space. Set fog with `setRGB(..., LinearSRGBColorSpace)` so horizon and fog match.
- Post order is Render, Bloom, OutputPass (tone map + sRGB), then the custom grade pass (works in sRGB).
- UI sizes use `--vm` = `clamp(4.2px, min(1vw,1.7vh), 10.5px)`. Do not size UI in raw `vw`/`vh` or desktop becomes giant.
- Overlays need `z-index` above `#touchLayer` (it covers the screen during runs).
- Pointer lock: Esc exits lock and the browser eats that keydown, so `pointerlockchange` pauses the game. Sandboxed iframes (the artifact viewer) may refuse lock; drag-to-look is the fallback.
- Artifact sandbox: no downloads, localStorage may throw, fullscreen/orientation lock may be refused. All are try/catch'd.
- Not yet measured on a real phone. Profile on a mid-range Android first.

## 8. Ideas to make it look better
- **Creature:** sculpt real meshes (blender/glTF or SDF/marching-cubes limbs) instead of primitives; skinned animation; proper wing membranes with bone-driven flex; subsurface/wet shading, normal-mapped chitin, glowing veins that pulse with damage; cloth for Bloodsilk.
- **World:** terrain splat shading with normal maps, wind-animated grass and fog-lit volumetrics (raymarched or layered card fog), god-rays from the blood moon, rain/lightning, water with reflections, shadowed lantern point lights (instanced light sprites faking more), destructible houses and burning fires.
- **Enemies:** animated humanoids (flee, fall, ragdoll), more types (hounds, bell-ringers, light-priests), better boss model with phase transformations and cinematic intro.
- **Post/FX:** SSAO/GTAO, depth-of-field in the lab, motion blur on boost, lens flare for the moon, screen-space blood on the camera, hit-stop and slow-mo kill cam.
- **UI/UX:** animated lab transitions, part-swap morphing, stat compare previews, per-part icons, controller support, gyro-assisted aim option, haptic patterns per weapon.
- **Audio:** layered adaptive music, voice screams, positional audio for towers and wisps.
- **Content:** multiple worlds and biomes, a mutation synergy system, daily seeds, achievements, a bestiary that unlocks with kills.
- **Performance:** instanced enemies, LOD for the creature, merged static meshes, texture atlas for UI, an asset budget for mid-range phones.
