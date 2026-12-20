# Skeleton Corsair (Corsário)

**Enemy type** `skeleton_corsair`

## Stats

| Stat | Value |
|------|-------|
| Base HP / standard spawn HP | 300 / 900 |
| Base movement | 0.72 tiles/s |
| Citadel damage | 9 unarmored / 13 spawned with armor |
| Flat damage reduction | 0 |

Spawn HP assumes a `1×` wave HP multiplier. Damage assumes no Citadel damage modifiers. [Enemy stats](../../src/game/enemy-stats.ts) · [Pirate trial](../../src/game/pirate-trial-map.ts)

## 3D Model

- [Body GLB](../../assets/enemies/skeleton-corsair/skeleton-corsair.glb) · [Editable Blender file](../../assets/enemies/skeleton-corsair/skeleton-corsair.blend)
- Low-poly skeleton with a red headscarf and sash, a wooden peg leg, and a curved cutlass in its right hand. One skinned mesh, one material, 2,110 triangles, 15 joints.
- Standard size spans 0.86 tiles along its longest horizontal axis. The rig leads with `+Z`. `strideMeters` is `0.70` and `enragedStrideMeters` is `0.56` before board scaling. The fallback uses primitive geometry. [Model loader](../../src/render/enemy-models.ts) · [Fallback renderer](../../src/render/enemy-visuals.ts)

### Armor comparison

Studio renders use the materials from the exported GLBs.

| Unarmored | Armored |
|-----------|---------|
| ![Skeleton Corsair (Corsário) without armor](media/skeleton-corsair/unarmored.webp) | ![Skeleton Corsair (Corsário) wearing breakable armor](media/skeleton-corsair/armored.webp) |

## Animation States

| GLB clip | Duration | Motion |
|----------|----------|--------|
| `Spawn` | 1.583 s | Rises from below the floor and straightens its chest. |
| `Idle` | 2.333 s | Turns its chest and head slightly while its feet stay planted. |
| `Walk` | 1.083 s | Plants alternating steps with a swinging cutlass arm. |
| `Enraged` | 1.00 s | Uses a shorter, faster cycle after armor breaks. |
| `Death` | 1.583 s | Topples backward and sinks at the end of the fall. |

Durations are exported clip lengths. The wave entrance uses 2.00 s and samples `Spawn` over that window. Ground locomotion blends `Idle` with the gait, whose phase follows path distance. [Pirate rig script](../../scripts/build-pirate-enemies.py) · [Model motion](../../src/render/enemy-models.ts) · [Entrance timing](../../src/game/enemy-stats.ts)

### Animation previews

The `Spawn` GIF shows the Corsair's full 2.00 s entrance from the game's spawn shaft with a fixed camera. The other GIFs show isolated clips from the body GLB. `Spawn` and `Death` hold the final pose before replaying.

| Spawn | Idle |
| --- | --- |
| ![Skeleton Corsair (Corsário) Spawn animation](media/skeleton-corsair/spawn.gif) | ![Skeleton Corsair (Corsário) Idle animation](media/skeleton-corsair/idle.gif) |

| Walk | Enraged |
| --- | --- |
| ![Skeleton Corsair (Corsário) Walk animation](media/skeleton-corsair/walk.gif) | ![Skeleton Corsair (Corsário) Enraged animation](media/skeleton-corsair/enraged.gif) |

**Death**

![Skeleton Corsair (Corsário) Death animation](media/skeleton-corsair/death.gif)

## Armor

- [Armor GLB](../../assets/enemies/skeleton-corsair/skeleton-corsair-armor.glb)
- Iron rib guard, two pauldrons, and a belt plate. The 88-triangle mesh binds to the body joints by name and follows their clips. The scarf, cutlass, and peg-leg fittings belong to the body.
- Armor HP absorbs damage before body HP. The breaking hit carries excess damage into body HP. At zero armor HP, the armor mesh shatters with a 7-fragment effect cap and movement speed gains `1.005×`. [Damage and movement](../../src/game/enemy-controller.ts) · [Break effect](../../src/render/enemy-armor-break-fx.ts)
- The HUD gives armor its own bar. The Armor Break supply card clears current armor HP within 2 tiles of the target. [HUD](../../src/render/GameApp.ts) · [Supply card](../../src/game/supply-cards.ts)
- Wave override `armored: true` sets armor HP to 100% of spawn HP, rounded up. `armored: false` sets 0%. Omitting the flag uses the variant defaults below. A mob spawned with armor deals `1.5×` Citadel damage before rounding, even after the plates break. [Spawn rules](../../src/game/enemy-variants.ts) · [Citadel damage](../../src/game/game-session.ts)

| Variant | Name | HP | Armor HP | Speed | Visual scale |
|---------|------|---:|---------:|------:|-------------:|
| `standard` | Corsário | 1.00× | 0% | 1.00× | 1.00× |
| `swift` | Corsário Veloz | 0.80× | 20% | 1.20× | 0.93× |
| `guard` | Corsário Guardião | 0.97× | 84% | 0.84× | 1.03× |
| `heavy` | Corsário Pesado | 1.25× | 43% | 0.92× | 1.09× |

All variants use the body GLB's palette. [Variant config](../../src/game/enemy-variants.ts)

## Undead crew concept art

Six proposed sailors wear the gold nautilus of the [Abyssal Captain](abyssal-captain.md#boss-concept-art). From left to right, the crew includes a peg-legged duelist, a gunner, a first mate, a cook, a harpooner and a boatswain.

![Six zombie pirates with a cutlass, cannon, pistol, cleaver, harpoon and anchor on the deck of a sunken ship.](media/skeleton-corsair/zombie-crew-concept.png)
