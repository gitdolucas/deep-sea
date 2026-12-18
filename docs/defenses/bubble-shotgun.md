# Bubble Machine Gun

**Type:** AOE / Sequential Burst
**Best Against:** Stoneclaw

## Description

Ten pressurized bubbles fire sequentially along one route. Each burst tracks enemies behind the initial target; L3 bubbles deal splash damage on contact.

## Upgrade Tiers

| Level | Visual                          | Shots  | Behavior                                |
|-------|----------------------------------|--------|-----------------------------------------|
| L1    | Small coral nozzle               | 10 bubbles | 15 damage per bubble               |
| L2    | Wider barrel, barnacle details   | 10 bubbles | 30 damage per bubble               |
| L3    | Multi-barrel cannon, glowing     | 10 bubbles | 49 damage and 15 splash per bubble |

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
| Build    | Base cost     |
| L1 -> L2 | 2x base cost |
| L2 -> L3 | 4x base cost |

## Strategic Notes

- Primary counter to Stoneclaw swarms — the burst sweeps along a route
- Terrain blocks targeting. Each bubble can hit a different surface along the route.
- At L3, bubbles splash on impact. Terrain shields enemies from the burst.
- Fast targets can move out of the firing line
- Each sequential shot can damage a Razoreel; armor reduces each hit.
