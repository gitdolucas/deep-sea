# Arc Spine

**Type:** Chain / Multi-target
**Best Against:** Stoneclaw

## Description

Chains a bio-electric pulse between nearby enemies. Each jump deals 80% of the previous raw damage, rounded down before armor. L3 burns only the primary target for 2 damage every 0.5 seconds over 3 seconds. [Damage resolver](../../src/game/damage-resolver.ts) · [Combat balance](../../src/game/combat-balance.ts)

## Upgrade Tiers

| Level | Visual                           | Chains | Behavior                                 |
|-------|-----------------------------------|--------|------------------------------------------|
| L1    | Small spine antenna               | 2      | Chains to 2 targets                      |
| L2    | Taller spine, crystal nodes       | 4      | Chains to 4 targets                      |
| L3    | Full arc array, crackling         | 6      | Chains to 6 targets, leaves burn DoT     |

Initial targeting range is 3.75 / 5 / 5 tiles; jump radius is 2.5 / 4.0625 / 5 tiles. Base damage is 12 / 15 / 18 and firing intervals are 1.275 / 1.02 / 0.85 seconds. [Range](../../src/game/combat-balance.ts) · [Chain radius](../../src/game/defense-controller.ts)

## Totem base (grid pedestal)

| Level | Base silhouette | Thematic decoration (defense-unique) | Level-readability cue |
|-------|-----------------|--------------------------------------|------------------------|
| L1 | Low circular coral disk | Single tarnished copper band encircling the disk | Plain stone/coral; dim or no rim glow; compact footprint |
| L2 | Wider octagonal plinth | Embedded crystal nodes at the rim, small arc sigils between faces | Heavier silhouette; crystal inlays; brighter rim than L1 |
| L3 | Thick “arc anvil” stack (segmented tiers) | Crackling conductive filigree; micro-sparks crawl the rim | Strongest rim glow and ornament; slow pulse; reads clearly above L2 |

## Sprite Specs

### Level 1
- **Base:** Rough coral disk with copper band; minimal glow.
- **Body:** Small jagged spine antenna.
- **VFX / idle:** Faint electric spark on fire; static idle with occasional spark.

### Level 2
- **Base:** Widened plinth; crystal nodes at rim; brighter rim read.
- **Body:** Taller spine with crystal amplifier nodes.
- **VFX / idle:** Visible chain lightning between targets, radius ring; periodic spark pulse idle.

### Level 3
- **Base:** Multi-segment anvil pedestal; crackling rim filigree; strongest pedestal glow.
- **Body:** Multi-spine array with constant energy.
- **VFX / idle:** Bright chain lightning, pulsing radius ring; continuous crackling, arcs between spines.

## Build Cost

| Action   | Cost (Shells) |
|----------|---------------|
| Build    | 25 |
| L1 -> L2 | 50 |
| L2 -> L3 | 100 |

## Strategic Notes

- Devastating against Stoneclaw swarms — chains amplify with enemy density
- At L3, the burn DoT stacks with Vibration Zone's L3 DoT for massive combined damage
- Less effective against lone targets (Razoreel, Colossus)
- Place where paths converge to maximize chain potential
- Terrain can block the first target and each jump. The chain picks the nearest visible enemy from the last hit.

## V2 tutorial

The first mission sends 18, 36 and 68 Stoneclaws. The coil targets grounded walkers. At level three it fires three discharges per cycle, each reaching up to six targets. Razor Eels bypass the coil. [Wave schedule](../../src/render/terrain-lab/academy-plan.ts)
