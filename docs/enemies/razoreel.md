# Razoreel

**Role:** Fast / High Damage
**Class:** Assassin
**Enemy type** `razoreel`

## Lore

Once graceful hunters of the mid-waters, Razoreels have been twisted by The Murk into living lightning bolts. Their bodies crackle with corrupted bio-electricity. They don't attack en masse — they slip through gaps in your defenses, targeting weak points with surgical precision. One Razoreel in the wrong place can end a tide.

> "You won't see it coming. You'll only see what it left behind."

## Stats

| Stat | Value |
|------|-------|
| Base HP / standard spawn HP | 28 / 84 |
| Base movement | 2.20 tiles/s |
| Citadel damage | 6 unarmored / 9 spawned with armor |
| Flat damage reduction | 0 |

Spawn HP assumes a `1×` wave HP multiplier. Damage assumes no Citadel damage modifiers. [Enemy stats](../../src/game/enemy-stats.ts)

## Shell Drop (design)

| Shell Type       | Value  | Drop Behavior                                  |
|------------------|--------|------------------------------------------------|
| Electric Nautilus | 20-35  | Single shell, crackles with blue electricity   |

In game, a kill credits a share of the wave's shell budget or the default 8 shells. [Economy controller](../../src/game/economy-controller.ts)

## 3D Model

- [Body GLB](../../assets/enemies/razoreel/razoreel.glb) · [Editable Blender file](../../assets/enemies/razoreel/razoreel.blend)
- Low-poly eel with a dark teal body, cyan markings, and a continuous skin in a straight bind pose. One skinned mesh, one material, 700 triangles, 8 joints from `Swim root` through `Head` to the six spine joints.
- Standard size spans 1.20 tiles along its longest horizontal axis. The rig leads with `+Z`. The loader scales `hoverMeters` (`0.41` in the GLB) by the model scale. `strideMeters` is `2.08` and `enragedStrideMeters` is `1.27` before board scaling. [Model loader](../../src/render/enemy-models.ts)
- Sprite fallback plays the [8-frame swim strip](../../public/textures/razoreel/character_front_walk_walk_right.png) at 10 fps. Frames are 88 × 88 px and mirror by heading relative to the camera. The [12-frame death strip](../../public/textures/razoreel/character_death.png) is reserved. The final fallback uses a primitive head and body. [Sprite loader](../../src/render/razoreel-sprite-textures.ts) · [Fallback renderer](../../src/render/enemy-visuals.ts)

### Armor comparison

Studio renders use the materials from the exported GLBs.

| Unarmored | Armored |
|-----------|---------|
| ![Razoreel without armor](media/razoreel/unarmored.webp) | ![Razoreel wearing breakable armor](media/razoreel/armored.webp) |

## Animation States

| GLB clip | Duration | Motion |
|----------|----------|--------|
| `Spawn` | 3.25 s | Rises nose first from the shaft. The spine follows the head through the loop and settles into the idle pose. |
| `Idle` | 2.50 s | Hovers with a small head nod and tail wave. |
| `Swim` | 1.25 s | Sends a lateral wave down the spine while the head stays on the travel axis. |
| `Float` | 2.00 s | Corkscrews around the forward axis during stuns, ice slides, and Current Cannon lifts. |
| `Enraged` | 0.833 s | Shortens the swim stride with a wider tail wave and more pronounced head motion. |
| `Death` | 1.25 s | Rolls onto its side and drops to the floor. |

Durations are exported clip lengths. Path distance drives the swim stride. Time under the effect drives the `Float` loop. [Rig script](../../scripts/rig-enemy-models.py) · [Model motion](../../src/render/enemy-models.ts)

### Animation previews

The `Spawn` GIF shows the current clip in the game's spawn shaft. The other GIFs show isolated clips from the body GLB. `Spawn` and `Death` hold the final pose before replaying.

| Spawn | Idle |
| --- | --- |
| ![Razoreel Spawn animation](media/razoreel/spawn.gif) | ![Razoreel Idle animation](media/razoreel/idle.gif) |

| Swim | Float |
| --- | --- |
| ![Razoreel Swim animation](media/razoreel/swim.gif) | ![Razoreel Float animation](media/razoreel/float.gif) |

| Enraged | Death |
| --- | --- |
| ![Razoreel Enraged animation](media/razoreel/enraged.gif) | ![Razoreel Death animation](media/razoreel/death.gif) |

## Armor

- [Armor GLB](../../assets/enemies/armor/medieval/razoreel-armor.glb) · [Editable armor set](../../assets/enemies/armor/medieval/medieval-enemy-armor.blend) · [Armor preview](../../assets/enemies/armor/medieval/medieval-armor-preview.jpg)
- Segmented steel plates protect the snout and run down the back. Straps loop around the body. The exported armor has a red enamel crest along the back. The 1,936-triangle mesh binds to the head and spine by joint name and follows their clips, including the corkscrew.
- Armor HP absorbs damage before body HP. The breaking hit carries excess damage into body HP. At zero armor HP, the plate mesh shatters into up to 14 fragments and movement speed gains `1.005×`. [Damage and movement](../../src/game/enemy-controller.ts) · [Break effect](../../src/render/enemy-armor-break-fx.ts)
- The HUD gives armor its own bar. The Armor Break supply card clears current armor HP within 2 tiles of the target. [HUD](../../src/render/GameApp.ts) · [Supply card](../../src/game/supply-cards.ts)
- Wave override `armored: true` sets armor HP to 100% of spawn HP, rounded up. `armored: false` sets 0%. Omitting the flag uses the variant defaults below. A mob spawned with armor deals `1.5×` Citadel damage before rounding, even after the plates break. [Spawn rules](../../src/game/enemy-variants.ts) · [Citadel damage](../../src/game/game-session.ts)

| Variant | Name | HP | Armor HP | Speed | Visual scale | Body tint |
|---------|------|---:|---------:|------:|-------------:|-----------|
| `standard` | Razoreel | 1.00× | 0% | 1.00× | 1.00× | Base palette |
| `swift` | Needlefin | 0.76× | 12% | 1.22× | 0.93× | `#fffcf2` |
| `guard` | Gilded Warden | 0.95× | 68% | 0.86× | 1.03× | `#ff8617` |
| `heavy` | Riptide Eel | 1.23× | 34% | 1.04× | 1.09× | `#f6339c` |

## Ground base (board read)

Art direction for the ground treatment calls for a thin elliptical ripple disk with occasional cyan arcs along the edge. [Style bible](../style-bible.md#enemy-miniature)

## Behavior

- Moves quickly along coral paths
- Arrives in small packs
- Vulnerable to single-target precision weapons (Tideheart Laser)
- Current Cannon can knock them back effectively

## Counters

- **Strong against:** Vibration Zone (moves through too fast for full effect)
- **Weak against:** Tideheart Laser, Current Cannon

## V2 tutorial

The first school has six Razor Eels. The last wave sends 21 from the south and east at 0.45-second intervals. In wave six of the siege, five enter from the south and the last one crosses the western pulse zone. [Wave schedule](../../src/render/terrain-lab/academy-plan.ts)
