# Bubble Shotgun

**Type:** AOE / Spread Cone
**Best Against:** Stoneclaw

## Description

Pressurized saltwater blasts in a spread cone. Each bubble bursts on contact, dealing area damage. Ideal against Stoneclaw floods.

## Upgrade Tiers

| Level | Visual                          | Spread | Behavior                                |
|-------|----------------------------------|--------|-----------------------------------------|
| L1    | Small coral nozzle               | 3 bubbles | Slow fire rate, narrow spread        |
| L2    | Wider barrel, barnacle details   | 5 bubbles | Faster fire rate, wider spread       |
| L3    | Multi-barrel cannon, glowing     | 7 bubbles | Rapid burst, AOE pop on impact       |

## Totem base (grid pedestal)

| Level | Base silhouette | Thematic decoration (defense-unique) | Level-readability cue |
|-------|-----------------|--------------------------------------|------------------------|
| L1 | Shallow porous stone cup | Barnacle chips; a few bored vent holes | Small, plain cup; functional “pressure well” read |
| L2 | Wider reinforced basin | Pressure rivets; barnacle collar around the outer lip | Wider footprint; crystal studs at rim; stronger material read |
| L3 | Broad triple scallop shell skirt | Vent slots between shell segments; glowing pressure seams | Heaviest skirt; brightest rim; vents imply max throughput |

## Craca 3D model

`BubbleBase` stays fixed on the tile. `BubbleAimPivot` turns the shell around the
vertical axis to track the target used by the volley, including during cooldown.
The shell holds its last heading when no target is in range.

In the GLB, the pivot faces local +Z at rest. `BubbleMuzzle` and the two side
markers on L3 are children of the pivot.

The shell breathes at idle, builds visible bubble pressure during cooldown,
and recoils when a volley fires. The flash and bubble visuals start at the
moving nozzles. The L3 side nozzles emit the outside bubbles of the spread.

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

- Primary counter to Stoneclaw swarms — spread damage clears groups
- Terrain blocks targeting. Each bubble can hit a different surface along the spread.
- At L3, bubbles splash on impact. Terrain shields enemies from the burst.
- Less effective against single fast targets (Razoreel slips through the spread)
- A Razoreel’s intact armor limits a volley to one direct hit on that enemy, including the volley that breaks the armor.
