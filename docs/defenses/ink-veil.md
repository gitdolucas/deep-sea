# Ink Veil

**Type:** Debuff / Defensive
**Best Against:** Mixed waves

## Description

A continuous aura reduces Citadel damage from enemies inside it. Its effect lingers for 0.5 seconds after leaving; overlapping auras apply the strongest reduction. At L3 it also reduces flat armor by 5 while the enemy is inside. Ink Veil is implemented but is not currently offered in the campaign armory.

## Upgrade Tiers

| Level | Aura radius | Citadel damage reduction | Armor reduction |
|-------|-------------|--------------------------|-----------------|
| L1 | 4.5 tiles | 30% | 0 |
| L2 | 5.5 tiles | 50% | 0 |
| L3 | 6.5 tiles | 70% | 5 |

See [aura rules](../../src/game/aura-system.ts) and [combat balance](../../src/game/combat-balance.ts).

## Totem base (grid pedestal)

| Level | Base silhouette | Thematic decoration (defense-unique) | Level-readability cue |
|-------|-----------------|--------------------------------------|------------------------|
| L1 | Short coral stump pedestal | Streaked with faint ink stains; one small drip spout | Small footprint; muted; stalk grows from center |
| L2 | Wider dish-shaped base | Ink veins in the stone; violet crystal chips pressed into rim | Dish reads wider than L1; crystal inlays at rim |
| L3 | Broad cistern ring with outer collar | Overflow weep holes; murk runes etched between collar segments | Heaviest ring; darkest stone; strongest violet rim pulse |

## Sprite Specs

### Level 1
- **Base:** Short coral stump with ink stains and drip spout.
- **Body:** Small dark sac on stalk.
- **VFX / idle:** Small puff of dark particles on fire; gentle sway idle.

### Level 2
- **Base:** Wider dish with ink veins and violet crystal chips at rim.
- **Body:** Larger sac with visible ink veins.
- **VFX / idle:** Darker, wider cloud, visible radius ring; pulsing sac idle.

### Level 3
- **Base:** Cistern ring with collar, weep holes, and murk runes.
- **Body:** Imposing ink storm generator with swirling dark cloud above.
- **VFX / idle:** Persistent dark particle field, pulsing radius ring; continuous swirl, ink dripping.

## Build Cost

| Action   | Cost (Shells) |
|----------|---------------|
| Build    | 27 |
| L1 -> L2 | 54 |
| L2 -> L3 | 108 |

## Strategic Notes

- Reduces enemy effectiveness — blinded enemies deal less damage to the Citadel
- At L3, armor reduction makes enemies more vulnerable to all other towers
- Works well in combination — place near DPS towers to amplify their damage
- Utility tower, not a direct killer
