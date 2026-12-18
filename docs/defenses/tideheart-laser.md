# Tideheart Laser

**Type:** Multi-target / Precision
**Best Against:** Razoreel

## Description

Refined Tideheart Crystal energy fires independently at up to one, two, or three distinct targets by level. Terrain blocks line of sight. Each tower gains 0.5% damage per five hits on the same enemy, with no cap; the bonus applies after armor.

## Upgrade Tiers

| Level | Visual                          | Range  | Behavior                                |
|-------|----------------------------------|--------|-----------------------------------------|
| L1    | Single dim beam, small crystal   | Short  | Single target, steady beam              |
| L2    | Dual beam, medium crystal        | Medium | Dual target capability                  |
| L3    | Triple rotating beam, large crystal | Long | Up to three independent targets |

## Totem base (grid pedestal)

| Level | Base silhouette | Thematic decoration (defense-unique) | Level-readability cue |
|-------|-----------------|--------------------------------------|------------------------|
| L1 | Compact square-cut coral plinth | Single focus facet carved in top face; tiny tide rune | Low, plain pedestal; dim teal rim |
| L2 | Wider stepped plinth | Twin facet cuts; crystal inlay bands on each step edge | Clear step-up in width; brighter rim; crystal bands |
| L3 | Imposing multi-step dais | Orbiting micro-shards embedded in top step; glowing channel to core mount | Largest footprint; white-hot channel accents at rim; slow pulse |

## Sprite Specs

### Level 1
- **Base:** Compact square-cut coral plinth with facet and tide rune.
- **Body:** Small dim Tideheart crystal on mount.
- **VFX / idle:** Faint teal glow (`#00d4ff` at low opacity); static idle.

### Level 2
- **Base:** Stepped plinth with twin facets and crystal inlay bands on step edges.
- **Body:** Crystal splits into two prisms.
- **VFX / idle:** Brighter cyan glow, visible radius ring on ground; slow pulse idle.

### Level 3
- Imposing structure, three crystals orbiting a central core
- White-hot core with cyan aura, pulsing radius ring
- Full breathing glow cycle, rotating crystals

## Damage (per tick, before armor)

Base damage is applied independently to each selected target. Range is 5 / 6 / 7 tiles and tick interval is 0.1 / 0.1 / 0.08 seconds at L1 / L2 / L3. See [combat balance](../../src/game/combat-balance.ts) and [target selection](../../src/game/game-session.ts).

| Level | Damage / tick |
|-------|---------------|
| L1    | 2             |
| L2    | 3             |
| L3    | 3 per target (up to 3 targets) |

## Build Cost

| Action   | Cost (Shells) |
|----------|---------------|
| Build    | 32 |
| L1 -> L2 | 64 |
| L2 -> L3 | 128 |

## Strategic Notes

- Primary counter to Razoreels — precision damage on fast targets
- At L3, independent beams target up to three distinct enemies
- Pairs well with Vibration Zone to slow targets into the beam path
