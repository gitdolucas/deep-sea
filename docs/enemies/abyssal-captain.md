# Abyssal Captain (Capitão Abissal)

**Enemy type** `abyssal_captain`

## Stats

| Stat | Value |
|------|-------|
| Base HP / standard spawn HP | 300 / 900 |
| Base movement | 0.50 tiles/s |
| Citadel damage | 9 unarmored / 13 spawned with armor |
| Flat damage reduction | 0 |

Spawn HP assumes a `1×` wave HP multiplier. Damage assumes no Citadel damage modifiers. [Enemy stats](../../src/game/enemy-stats.ts) · [Pirate trial](../../src/game/pirate-trial-map.ts)

## 3D Model

- [Body GLB](../../assets/enemies/abyssal-captain/abyssal-captain.glb) · [Editable Blender file](../../assets/enemies/abyssal-captain/abyssal-captain.blend)
- Low-poly skeleton with a navy tricorne and coat, worn gold trim, a curved cutlass in its right hand, and a cyan lantern in its left. One skinned mesh, one material, 3,160 triangles, 15 joints.
- Standard size spans 1.10 tiles along its longest horizontal axis. The rig leads with `+Z`. `strideMeters` is `0.64` and `enragedStrideMeters` is `0.512` before board scaling. The fallback uses primitive geometry. [Model loader](../../src/render/enemy-models.ts) · [Fallback renderer](../../src/render/enemy-visuals.ts)

### Armor comparison

Studio renders use the materials from the exported GLBs.

| Unarmored | Armored |
|-----------|---------|
| ![Abyssal Captain (Capitão Abissal) without armor](media/abyssal-captain/unarmored.webp) | ![Abyssal Captain (Capitão Abissal) wearing breakable armor](media/abyssal-captain/armored.webp) |

## Animation States

| GLB clip | Duration | Motion |
|----------|----------|--------|
| `Spawn` | 1.583 s | Rises from below the floor and straightens its chest. |
| `Idle` | 2.333 s | Turns its chest and head slightly while its feet stay planted. |
| `Walk` | 1.25 s | Plants alternating steps while limiting the lantern arm's swing. |
| `Enraged` | 1.00 s | Uses a shorter, faster cycle after armor breaks. |
| `Death` | 1.583 s | Topples backward and sinks at the end of the fall. |

Durations are exported clip lengths. The wave entrance uses 2.50 s and samples `Spawn` over that window. Ground locomotion blends `Idle` with the gait, whose phase follows path distance. [Pirate rig script](../../scripts/build-pirate-enemies.py) · [Model motion](../../src/render/enemy-models.ts) · [Entrance timing](../../src/game/enemy-stats.ts)

### Animation previews

The `Spawn` GIF shows the Captain's full 2.50 s entrance from the game's spawn shaft with a fixed camera. The other GIFs show isolated clips from the body GLB. `Spawn` and `Death` hold the final pose before replaying.

| Spawn | Idle |
| --- | --- |
| ![Abyssal Captain (Capitão Abissal) Spawn animation](media/abyssal-captain/spawn.gif) | ![Abyssal Captain (Capitão Abissal) Idle animation](media/abyssal-captain/idle.gif) |

| Walk | Enraged |
| --- | --- |
| ![Abyssal Captain (Capitão Abissal) Walk animation](media/abyssal-captain/walk.gif) | ![Abyssal Captain (Capitão Abissal) Enraged animation](media/abyssal-captain/enraged.gif) |

**Death**

![Abyssal Captain (Capitão Abissal) Death animation](media/abyssal-captain/death.gif)

## Armor

- [Armor GLB](../../assets/enemies/abyssal-captain/abyssal-captain-armor.glb)
- Iron rib guard, two wide pauldrons, and a belt plate. The 88-triangle mesh binds to the body joints by name and follows their clips. The coat, gold trim, cutlass, and lantern belong to the body.
- Armor HP absorbs damage before body HP. The breaking hit carries excess damage into body HP. At zero armor HP, the armor mesh shatters with an 8-fragment effect cap and movement speed gains `1.005×`. [Damage and movement](../../src/game/enemy-controller.ts) · [Break effect](../../src/render/enemy-armor-break-fx.ts)
- The HUD gives armor its own bar. The Armor Break supply card clears current armor HP within 2 tiles of the target. [HUD](../../src/render/GameApp.ts) · [Supply card](../../src/game/supply-cards.ts)
- Wave override `armored: true` sets armor HP to 100% of spawn HP, rounded up. `armored: false` sets 0%. Omitting the flag uses the variant defaults below. A mob spawned with armor deals `1.5×` Citadel damage before rounding, even after the plates break. [Spawn rules](../../src/game/enemy-variants.ts) · [Citadel damage](../../src/game/game-session.ts)

| Variant | Name | HP | Armor HP | Speed | Visual scale |
|---------|------|---:|---------:|------:|-------------:|
| `standard` | Capitão Abissal | 1.00× | 0% | 1.00× | 1.00× |
| `swift` | Capitão Abissal Veloz | 0.80× | 20% | 1.20× | 0.93× |
| `guard` | Capitão Abissal Guardião | 0.97× | 84% | 0.84× | 1.03× |
| `heavy` | Capitão Abissal Pesado | 1.25× | 43% | 0.92× | 1.09× |

All variants use the body GLB's palette. [Variant config](../../src/game/enemy-variants.ts)

## Boss concept art

The proposed boss keeps the Captain’s cutlass and cyan lantern. A tentacle beard frames his skull, and a great nautilus shell forms one shoulder. The gold spiral on his hat matches the badges worn by [his undead crew](skeleton-corsair.md#undead-crew-concept-art).

![The towering Abyssal Captain strides across a sunken deck, raising a lantern above a broken ship’s wheel.](media/abyssal-captain/boss-concept.png)
