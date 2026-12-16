# Abyssal Colossus

**Role:** Very Slow / Extreme Tank
**Class:** Boss / Tank
**Enemy type** `abyssal_colossus`

## Lore

The Murk found the deep-trench octopuses and grew them. The Abyssal Colossus stretches across three coral lanes, its tentacles absorbing damage meant for its body. It doesn't rush. It doesn't need to. It simply arrives, and when it does, everything in its path buckles. Killing one requires sustained coordinated fire — and it will drain your defenses dry before the next wave hits.

> "The trench gave it patience. The Murk gave it purpose."

## Stats

| Stat | Value |
|------|-------|
| Base HP / standard spawn HP | 600 / 1,800 |
| Base movement | 0.35 tiles/s |
| Citadel damage | 15 unarmored / 22 spawned with armor |
| Flat damage reduction | 0 |

Spawn HP assumes a `1×` wave HP multiplier. Damage assumes no Citadel damage modifiers. [Enemy stats](../../src/game/enemy-stats.ts)

## Shell Drop (design)

| Shell Type  | Value   | Drop Behavior                                    |
|-------------|---------|--------------------------------------------------|
| Void Pearl  | 80-150  | Large glowing orb, pulses violet before collecting |

In game, a kill credits a share of the wave's shell budget or the default 8 shells. [Economy controller](../../src/game/economy-controller.ts)

## 3D Model

- [Body GLB](../../assets/enemies/abyssal-colossus/abyssal-colossus.glb) · [Editable Blender file](../../assets/enemies/abyssal-colossus/abyssal-colossus.blend)
- Low-poly biped with a violet core, luminous Murk fissures, heavy forearms, and eight tentacles. One skinned mesh, one material, 1,552 triangles, 43 joints. The hands articulate at the wrists, thumbs, and knuckles. Each tentacle has a three-joint chain.
- Standard size spans 1.95 tiles along its longest horizontal axis. The rig leads with `+Z`. `strideMeters` is `0.92` and `enragedStrideMeters` is `0.68` before board scaling. [Model loader](../../src/render/enemy-models.ts)

### Armor comparison

Studio renders use the materials from the exported GLBs.

| Unarmored | Armored |
|-----------|---------|
| ![Abyssal Colossus without armor](media/abyssal-colossus/unarmored.webp) | ![Abyssal Colossus wearing breakable armor](media/abyssal-colossus/armored.webp) |

### Sprite fallback

Each walking sheet has 8 frames in two rows of four, played left to right at 9 fps. The path tangent in grid XZ and the camera orientation select the sheet and horizontal mirror. [Sprite loader](../../src/render/abyssal-colossus-sprite-textures.ts)

| On-screen walk | Sheet | Horizontal mirror |
|----------------|-------|-------------------|
| Bottom right | [Bottom sheet](../../public/textures/abyssal-colossus/sprite-abyssal-walking-bottom.png) | Off |
| Bottom left | Bottom sheet | On |
| Top right | [Top sheet](../../public/textures/abyssal-colossus/sprite-abyssal-walking-top.png) | Off |
| Top left | Top sheet | On |

The [death sheet](../../public/textures/abyssal-colossus/character_death.webp) is reserved. The final fallback uses a primitive core and ring. [Fallback renderer](../../src/render/enemy-visuals.ts)

## Animation States

| GLB clip | Duration | Motion |
|----------|----------|--------|
| `Spawn` | 4.50 s | Grips the shaft rim one hand at a time, pulls up, kneels, then stamps a foot and raises both arms. |
| `Idle` | 2.50 s | Rocks subtly while the mantle and tentacles sway. |
| `Walk` | 1.50 s | Shifts weight onto the planted foot and rolls through the step. |
| `Float` | 2.50 s | Reaches and kicks while the tentacles sweep behind it. |
| `Enraged` | 1.00 s | Leans farther forward with shorter steps and wider arm and tentacle swings. |
| `Death` | 2.00 s | Reaches to catch its balance, folds its tentacles, and falls onto its back. |

Durations are exported clip lengths. `Float` is the usual travel pose. Path distance drives the stride phase during gait blends, including reverse motion on ice. [Rig script](../../scripts/rig-enemy-models.py) · [Model motion](../../src/render/enemy-models.ts)

### Animation previews

The `Spawn` GIF shows the Abyssal Colossus emerging from the game's spawn shaft with a fixed camera. The other GIFs show isolated clips from the body GLB. `Spawn` and `Death` hold the final pose before replaying.

| Spawn | Idle |
| --- | --- |
| ![Abyssal Colossus Spawn animation](media/abyssal-colossus/spawn.gif) | ![Abyssal Colossus Idle animation](media/abyssal-colossus/idle.gif) |

| Walk | Float |
| --- | --- |
| ![Abyssal Colossus Walk animation](media/abyssal-colossus/walk.gif) | ![Abyssal Colossus Float animation](media/abyssal-colossus/float.gif) |

| Enraged | Death |
| --- | --- |
| ![Abyssal Colossus Enraged animation](media/abyssal-colossus/enraged.gif) | ![Abyssal Colossus Death animation](media/abyssal-colossus/death.gif) |

## Armor

- [Armor GLB](../../assets/enemies/armor/medieval/abyssal-colossus-armor.glb) · [Editable armor set](../../assets/enemies/armor/medieval/medieval-enemy-armor.blend) · [Front preview](../../assets/enemies/armor/medieval/medieval-armor-preview.jpg) · [Rear preview](../../assets/enemies/armor/medieval/boss-back-preview.jpg)
- Riveted breastplate, split backplate, pauldrons, bracers, hip plates, and knee and shin guards. The 2,888-triangle mesh binds to the body joints by name and follows their clips. Gaps around the mantle and backplate keep the tentacles and Murk fissures visible.
- Armor HP absorbs damage before body HP. The breaking hit carries excess damage into body HP. At zero armor HP, the plate mesh shatters into up to 18 fragments and movement speed gains `1.005×`. [Damage and movement](../../src/game/enemy-controller.ts) · [Break effect](../../src/render/enemy-armor-break-fx.ts)
- The HUD gives armor its own bar. The Armor Break supply card clears current armor HP within 2 tiles of the target. [HUD](../../src/render/GameApp.ts) · [Supply card](../../src/game/supply-cards.ts)
- Wave override `armored: true` sets armor HP to 100% of spawn HP, rounded up. `armored: false` sets 0%. Omitting the flag uses the variant defaults below. A mob spawned with armor deals `1.5×` Citadel damage before rounding, even after the plates break. [Spawn rules](../../src/game/enemy-variants.ts) · [Citadel damage](../../src/game/game-session.ts)

| Variant | Name | HP | Armor HP | Speed | Visual scale | Body tint |
|---------|------|---:|---------:|------:|-------------:|-----------|
| `standard` | Abyssal Colossus | 1.00× | 0% | 1.00× | 1.00× | Base palette |
| `swift` | Rift Strider | 0.80× | 20% | 1.20× | 0.93× | `#15e4cb` |
| `guard` | Obsidian Bulwark | 0.97× | 84% | 0.84× | 1.03× | `#454952` |
| `heavy` | Murk Leviathan | 1.25× | 43% | 0.92× | 1.09× | `#ff222d` |

## Ground base (board read)

Art direction for the ground treatment calls for a wide Murk puddle with a broken violet vein ring and crushed coral along the inner edge. [Style bible](../style-bible.md#enemy-miniature)

## Behavior

- Moves extremely slowly but absorbs massive damage
- Requires sustained, coordinated fire from multiple towers
- The Pressure Nautilus suspends it while the circular field stays active and releases it when the field ends
- Drains tower ammo/cooldowns, leaving gaps for follow-up waves

## Counters

- **Strong against:** Single low-DPS towers
- **Weak against:** Vibration Zone (slows it even further), Tideheart Laser L3 (piercing sustained DPS)
