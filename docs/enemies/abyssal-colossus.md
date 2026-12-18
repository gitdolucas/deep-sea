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
- Low-poly biped with a violet core, luminous Murk fissures, heavy forearms, and eight tentacles. One skinned mesh, one material, 7,960 triangles, 83 joints. The hands articulate at the wrists, thumbs, and knuckles. Each tentacle has an eight-joint chain.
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
| `Spawn` | 4.50 s | Original baked shaft climb, available in the lab as a reference. The game uses a 5.00 s procedural entrance. |
| `Idle` | 2.50 s | Rocks subtly while the mantle and tentacles sway. |
| `Walk` | 1.50 s | Shifts weight onto the planted foot and rolls through the step. |
| `Float` | 2.50 s | Reaches and kicks while the tentacles sweep behind it. |
| `Enraged` | 1.00 s | Baked running reference. The procedural rig accelerates the grounded march after armor breaks. |
| `Death` | 2.00 s | Original backward fall for comparison. The game uses a procedural forward collapse of the same duration. |

Durations are exported clip lengths. `Walk` is the grounded travel pose, and `Float` is reserved for suspension. Path distance drives the stride phase during gait blends, including reverse motion on ice. [Rig script](../../scripts/rig-enemy-models.py) · [Model motion](../../src/render/enemy-models.ts)

### Character movement study

The Colossus is an abyssal octopus transformed into a siege creature. Its forward motion should feel inevitable. Mass sits low in the pelvis and forearms, while the mantle and eight muscular tentacles retain the elasticity of its original anatomy. Each step bends the knees, loads the supporting leg and compresses the torso before the next step begins. The upper body advances with a slight delay. Tentacle tips keep moving after the trunk changes direction, as if dragged through dense water.

The existing clips establish strong poses, but their playback alone cannot respond to terrain grade or a changing path tangent. Generic daze also rocked the whole silhouette, making the giant appear light. The motion study uses the existing skeleton, with procedural control over its anatomical joints layered on top of the distance-driven base clips.

| Situation | Performance intent | Motion treatment |
| --- | --- | --- |
| March / idle | Steady mass, restrained breathing | Pelvis shifts over the support leg, knees flex and absorb the step, chest and head respond at different phases. |
| Turn | Gaze leads, body mass follows | Short-arc yaw damping, chest and mantle counter-rotation, sequential turn response along each tentacle. |
| Ramp | Controlled effort uphill and braking downhill | Terrain grade drives chest/shoulder posture and two-joint leg IK with sole adjustment. The model keeps its horizontal heading while each limb adapts to the slope. Low tentacles curl outward to clear the ground. |
| Entrance | Climb, take a stance, acknowledge the arena | Fixed handholds and staggered steps carry the body onto the upper cell. With both feet planted, the hips press forward, the shoulders draw down and back, and the arms open palms up. The head turns to each side ahead of the chest. |
| Dizzy | A heavy creature recovering its balance | Blended stagger at the pelvis, chest and mantle, asynchronous arm and tentacle reactions, gradual return to gait. |
| [Ice slide](http://127.0.0.1:3000/colossus-motion-lab.html?mode=slip) | Scramble for traction | The Colossus keeps facing along the path. The chest shakes at 2.75 Hz over the normal suspension clip as the stance shifts sideways at 1.1 Hz. The arms circle twice per second, half a turn apart, with the elbows leading the fists. The boots stay ahead of the hips through three kicks per clip cycle. The leading heel clears the ice at full reach and takes the weight on the return, with both sets of toes raised. The knees tremble at the same 2.75 Hz with a small delay between sides. Only the raised boot follows the tremor. The knees track forward through the transition back to walking. |
| Suspension | Buoyant resistance against the field | Floating limb pose with joint-driven stagger around a stable path anchor. |
| Armored | Brace for a heavy punch | A wide step leads with one shoulder. The raised forearm crosses toward the opposite shoulder, clear of the breastplate. The other fist draws back. |
| Enraged | Drive forward after the armor breaks | The chest squares up and the hands release into the regular marching swing. Shorter steps increase cadence by about 35% over an ordinary march at the same travel speed. |
| Death | Two impacts as the creature loses strength | The knees buckle, the hands brace and slide apart, and the chest falls forward. The tentacles settle last. |

The procedural layer preserves the original skinning and binds the new armor to the same joints. Tentacle curves use a traveling wave and delayed turn response across the eight bones of each chain. Terrain input can be the vertical rise per horizontal tile in the travel direction or a sampled surface profile for adapting each foot individually. The game projects the terrain slope onto the facing direction. The lab also probes the surface under each heel and toe at the ramp edges.

The [guard study](http://127.0.0.1:3000/colossus-motion-lab.html?mode=walk&armor=1) keeps the plates equipped. The [break study](http://127.0.0.1:3000/colossus-motion-lab.html?mode=run) sheds them at 4.8 s. The stride phase continues through the change from a 0.78-tile guarded stride to a 0.37-tile accelerated stride. An enemy that starts without armor uses the normal 0.50-tile march. [Guard rig](../../src/render/colossus-guard.ts)

The [entrance study](http://127.0.0.1:3000/colossus-motion-lab.html?mode=spawn) shows the full climb in profile, one cell forward and one level up. On the board, the shaft masks the lower stance. The left hand reaches first. The right hand bears weight until the left boot lands. Both feet are planted by 3.05 s. With the chin slightly raised, the head looks about 45° to either side while the chest turns about 12°. The arms settle as combat starts at 5.00 s. The rendered position blends from the lip onto the route over the first 1.5 tiles. [Climb and presentation](../../src/render/colossus-climb.ts)

During the climb all eight tentacles hang down the back toward the feet. Once the second boot lands, the four pairs fan out with the arms, starting at the roots. The tips follow a fraction of a second later. The upper pairs frame the head and shoulders, and the lower pairs spread at different heights behind the waist and legs. The fan relaxes into the walking pose.

The [death study](http://127.0.0.1:3000/colossus-motion-lab.html?mode=death) starts from the pose at the last hit. The knees meet the floor around 0.75 s. The hips pivot over them as the arms give way. The chest lands at 1.56 s, followed by a short recoil and the weight of the eight tentacles. Only the lab holds the final pose for inspection. [Fall animation](../../src/render/colossus-fall.ts)

**[Motion lab](http://127.0.0.1:3000/colossus-motion-lab.html)** — compare the original and procedural motion on flat paths, a curved route, 24° ascent/descent, entrance, dizzy, suspension, ice slide, rage and death. Armor and playback speed are optional controls. Inspect feet on each grade, stagger recovery, the entrance contact sequence and tentacle follow-through from multiple camera angles. [Procedural rig](../../src/render/colossus-motion.ts)

### Animation previews

The `Spawn` GIF shows the original baked entrance with a fixed camera. The other GIFs show isolated clips from the body GLB. `Spawn` and `Death` hold the final pose before replaying.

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

- [Armor GLB](../../assets/enemies/armor/medieval/abyssal-colossus-armor.glb) · [Editable Blender file](../../assets/enemies/armor/medieval/abyssal-colossus-armor.blend) · [Build script](../../scripts/build-colossus-armor.py) · [Front view](media/abyssal-colossus/armored.webp) · [Rear view](../../assets/enemies/armor/medieval/abyssal-colossus-back.webp)
- Blue steel plates, brass rims and luminous Murk inlays share one material on a 2,416-triangle skinned mesh. Each of the 18 pieces is a connected island bound to a body joint. The swept pauldrons follow the shoulders, the bracers leave the wrists free and the narrow dorsal plates leave room for eight tentacle roots. The armored fall accounts for the thickness of the knee caps, right bracer and breastplate.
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
