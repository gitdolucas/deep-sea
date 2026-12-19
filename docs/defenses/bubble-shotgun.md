# Bubble Machine Gun

**Type:** AOE / Sequential Burst
**Best Against:** Stoneclaw

## Description

The default attack fires six straight bubbles at 0.09-second intervals (0.45 seconds from first to last). The first shot uses the selected target priority; the rest stay on that route and track eligible enemies behind the initial target. The turret turns at up to 2.4 rad/s, so shots follow its current heading while it turns. If no eligible target remains, the burst finishes on its last heading. Relocation, upgrade, downgrade, or sale cancels an unfinished burst.

Each projectile travels at 6 tiles per second and collides independently with enemies or terrain. Terrain blocks target acquisition and can stop projectiles; cover also protects against splash. At L3, each impact deals 9 splash damage to other enemies in range, not the direct target. Direct and splash damage are listed before armor.

The optional legacy mode (`/play/?bubbleMode=spread`) fires a simultaneous 3/5/7-projectile spread with 16/19/22 direct damage by level; L3 retains 9 splash damage.

## Upgrade Tiers

| Level | Range | Burst | Cooldown | Damage per bubble (before armor) |
|-------|-------|-------|----------|----------------------------------|
| L1 | 4 tiles | 6 bubbles | 1.875 s | 9 direct |
| L2 | 5 tiles | 6 bubbles | 1.375 s | 19 direct |
| L3 | 6 tiles | 6 bubbles | 0.9375 s | 31 direct; 9 splash to nearby enemies |

## Totem base (grid pedestal)

| Level | Base silhouette | Thematic decoration (defense-unique) | Level-readability cue |
|-------|-----------------|--------------------------------------|------------------------|
| L1 | Shallow porous stone cup | Barnacle chips; a few bored vent holes | Small, plain cup; functional “pressure well” read |
| L2 | Wider reinforced basin | Pressure rivets; barnacle collar around the outer lip | Wider footprint; crystal studs at rim; stronger material read |
| L3 | Broad triple scallop shell skirt | Vent slots between shell segments; glowing pressure seams | Heaviest skirt; brightest rim; vents imply max throughput |

## Craca 3D model

`BubbleBase` stays fixed on the tile. `BubbleAimPivot` turns the shell around the
vertical axis to track the target used by the burst, including during cooldown.
The shell holds its last heading when no target is in range.

In the GLB, the pivot faces local +Z at rest. `BubbleMuzzle` and the two side
markers on L3 are children of the pivot.

The shell breathes at idle, builds visible bubble pressure during cooldown,
and recoils as the burst fires. The flash and bubble visuals start at the
moving nozzles. Bubbles fire sequentially from the moving muzzle.

## Sprite Specs

### Level 1
- **Base:** Porous stone cup; minimal ornament.
- **Body:** Simple coral tube / nozzle.
- **VFX / idle:** Faint blue bubble particles on fire; static idle.

### Level 2
- **Base:** Reinforced basin with rivets and barnacle collar; crystal studs at rim.
- **Body:** Wider barrel with bioluminescent crystal accents.
- **VFX / idle:** Visible radius ring on ground; slow pulse idle.

### Level 3
- **Base:** Triple scallop shell skirt with vent slots and bright seams.
- **Body:** Triple-barrel cannon with glowing pressure chambers.
- **VFX / idle:** Bright cyan aura, pulsing radius ring; bubbles constantly forming at barrel tips.

## Build Cost

| Action   | Cost (Shells) |
|----------|---------------|
| Build    | 64 |
| L1 -> L2 | 128 |
| L2 -> L3 | 256 |

These are standard costs; tutorial objectives and cards can alter the amount paid.

## Strategic Notes

- Primary counter to Stoneclaw swarms — the burst sweeps along a route
- Terrain blocks targeting. Each bubble can hit a different surface along the route.
- At L3, bubbles splash on impact. Terrain shields enemies from the burst.
- Fast targets can move out of the firing line
- Each sequential shot can damage a Razoreel; armor reduces each hit.

## Implementation references

- [Burst targeting and timing](../../src/game/bubble-burst.ts) · [Projectile collisions and damage](../../src/game/bubble-projectiles.ts) · [Balance and range](../../src/game/combat-balance.ts)
- [Build costs](../../src/game/defense-build-costs.ts) · [Upgrade costs](../../src/game/defense-controller.ts)
- [Burst comparison and verification](../experiments/bubble-burst.md)

## V2 tutorial

The opening school in Bubble Narrows contains six Razor Eels. The gun prioritizes swimmers, then attacks groups of up to three Stoneclaws. The final siege brings 21 swimmers through the east and south lanes alongside 96 walkers. [Wave schedule](../../src/render/terrain-lab/academy-plan.ts)
