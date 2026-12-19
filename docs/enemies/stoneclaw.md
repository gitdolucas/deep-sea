# Stoneclaw

**Role:** Slow / Weak
**Class:** Swarm
**Enemy type** `stoneclaw`

## Lore

Bottom-dwellers, barely a threat alone. Their shells absorb the Murk's energy and calcify into crude armor. They march in vast numbers, mindlessly, relentlessly. Easy to kill alone, they threaten defenses through sheer numbers. They are not a weapon. They are a flood.

> "A thousand pebbles can still bury a citadel."

## Stats

| Stat | Value |
|------|-------|
| Base HP / standard spawn HP | 12 / 36 |
| Base movement | 1.50 tiles/s |
| Citadel damage | 3 unarmored / 4 spawned with armor |
| Flat damage reduction | 2 |

Spawn HP assumes a `1×` wave HP multiplier. Damage assumes no Citadel damage modifiers. [Enemy stats](../../src/game/enemy-stats.ts)

## Shell Drop (design)

| Shell Type    | Value | Drop Behavior                        |
|---------------|-------|--------------------------------------|
| Common Cowrie | 5-10  | Drops 1-3 shells scattered nearby    |

In game, a kill credits a share of the wave's shell budget or the default 8 shells. [Economy controller](../../src/game/economy-controller.ts)

## 3D Model

- [Body GLB](../../assets/enemies/stoneclaw/stoneclaw.glb) · [Editable Blender file](../../assets/enemies/stoneclaw/stoneclaw.blend)
- Low-poly crab with a broad stone shell, rust-brown limbs, two pincers, and eight walking legs. One skinned mesh, one material, 700 triangles, 21 joints.
- Standard size spans 0.94 tiles along its longest horizontal axis. The rig travels sideways along `+X`. `strideMeters` is `0.83` and `enragedStrideMeters` is `0.52` before board scaling. [Model loader](../../src/render/enemy-models.ts)
- Sprite fallback uses the 80 × 161 px Stoneclaw region in the [entity atlas](../../public/textures/sprites.png). The final fallback uses a primitive body and shell. [Fallback renderer](../../src/render/enemy-visuals.ts)

### Armor comparison

Studio renders use the materials from the exported GLBs.

| Unarmored | Armored |
|-----------|---------|
| ![Stoneclaw without armor](media/stoneclaw/unarmored.webp) | ![Stoneclaw wearing breakable armor](media/stoneclaw/armored.webp) |

## Animation States

| GLB clip | Duration | Motion |
|----------|----------|--------|
| `Spawn` | 1.25 s | Climbs sideways out of the shaft and levels its shell as it lands. |
| `Idle` | 2.50 s | Plants its feet, rocks its shell, and twitches its pincers. |
| `Walk` | 1.00 s | Alternates planted legs in a sideways scuttle. |
| `Float` | 1.75 s | Paddles its legs in sequence with alternating pincer strokes. |
| `Enraged` | 0.75 s | Shortens the stride, lifts the legs higher, and opens the pincers wider. |
| `Death` | 1.167 s | Rolls over, settles, and shrinks. |

Durations are exported clip lengths. `Float` is the usual travel pose. Path distance drives the stride phase during gait blends, including reverse motion on ice. [Rig script](../../scripts/rig-enemy-models.py) · [Model motion](../../src/render/enemy-models.ts)

### Animation previews

The `Spawn` GIF shows the Stoneclaw emerging from the game's spawn shaft with a fixed camera. The other GIFs show isolated clips from the body GLB. `Spawn` and `Death` hold the final pose before replaying.

| Spawn | Idle |
| --- | --- |
| ![Stoneclaw Spawn animation](media/stoneclaw/spawn.gif) | ![Stoneclaw Idle animation](media/stoneclaw/idle.gif) |

| Walk | Float |
| --- | --- |
| ![Stoneclaw Walk animation](media/stoneclaw/walk.gif) | ![Stoneclaw Float animation](media/stoneclaw/float.gif) |

| Enraged | Death |
| --- | --- |
| ![Stoneclaw Enraged animation](media/stoneclaw/enraged.gif) | ![Stoneclaw Death animation](media/stoneclaw/death.gif) |

## Armor

- [Armor GLB](../../assets/enemies/armor/medieval/stoneclaw-armor.glb) · [Editable armor set](../../assets/enemies/armor/medieval/medieval-enemy-armor.blend) · [Armor preview](../../assets/enemies/armor/medieval/medieval-armor-preview.jpg)
- Riveted steel shell cap with leather straps, plus plates over both pincers. The 1,390-triangle mesh binds to the body joints by name and follows their clips. The stone shell belongs to the body.
- Armor HP absorbs damage before body HP. The breaking hit carries excess damage into body HP. At zero armor HP, the plate mesh shatters into up to 10 fragments and movement speed gains `1.005×`. The native `2` flat reduction still applies, subject to armor shred. [Damage and movement](../../src/game/enemy-controller.ts) · [Break effect](../../src/render/enemy-armor-break-fx.ts)
- The HUD gives armor its own bar. The Armor Break supply card clears current armor HP within 2 tiles of the target. [HUD](../../src/render/GameApp.ts) · [Supply card](../../src/game/supply-cards.ts)
- Wave override `armored: true` sets armor HP to 100% of spawn HP, rounded up. `armored: false` sets 0%. Omitting the flag uses the variant defaults below. A mob spawned with armor deals `1.5×` Citadel damage before rounding, even after the plates break. [Spawn rules](../../src/game/enemy-variants.ts) · [Citadel damage](../../src/game/game-session.ts)

| Variant | Name | HP | Armor HP | Speed | Visual scale | Body tint |
|---------|------|---:|---------:|------:|-------------:|-----------|
| `standard` | Stoneclaw | 1.00× | 0% | 1.00× | 1.00× | Base palette |
| `swift` | Skitterclaw | 0.78× | 18% | 1.24× | 0.93× | `#69ee24` |
| `guard` | Bastion Claw | 1.00× | 82% | 0.84× | 1.03× | `#ffe31d` |
| `heavy` | Crag Crusher | 1.28× | 40% | 0.91× | 1.09× | `#3070ff` |

## Ground base (board read)

Art direction for the ground treatment calls for a small calcareous disk with a cracked pale coral ring, sand crumbs, and barnacle grit. [Style bible](../style-bible.md#enemy-miniature)

## Behavior

- Spawns in massive numbers
- Individually weak but overwhelming as a group

## Counters

- **Strong against:** Single-target weapons (wastes their shots)
- **Weak against:** Bubble Machine Gun (sequential burst; L3 splash), Arc Spine (chain damage)

## V2 tutorial

The opening wave has 18 Stoneclaws. The final siege sends 96 across four routes. The scheduler requests one every 0.11 seconds. Crowded entrances hold arrivals until the shell fits inside the lane. [Wave schedule](../../src/render/terrain-lab/academy-plan.ts)
