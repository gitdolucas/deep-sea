# Tideheart Laser

**Type:** Single Target / Precision
**Best Against:** Razoreel

## Description

Refined Tideheart Crystal energy fired in a tight beam. Shreds Razoreels mid-sprint. Maximum precision, single target focus.

## Upgrade Tiers

| Level | Visual                          | Range  | Behavior                                |
|-------|----------------------------------|--------|-----------------------------------------|
| L1    | Single dim beam, small crystal   | Short  | Single target, steady beam              |
| L2    | Dual beam, medium crystal        | Medium | Dual target capability                  |
| L3    | Triple rotating beam, large crystal | Long | Pierces through enemies, triple beam    |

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

Authoritative tick cadence: `docs/combat.md` (Attack Speed). Values below are **50% of** the original 4 / 5 / 6 design (L2: 5×0.5 rounded to 3).

| Level | Damage / tick |
|-------|---------------|
| L1    | 2             |
| L2    | 3             |
| L3    | 3 (×3 beams + pierce) |

## Build Cost

| Action   | Cost (Shells) |
|----------|---------------|
| Build    | Base cost     |
| L1 -> L2 | 2x base cost |
| L2 -> L3 | 4x base cost |

## Strategic Notes

- Primary counter to Razoreels — precision damage on fast targets
- At L3, piercing beam can hit multiple enemies in a line
- Pairs well with Vibration Zone to slow targets into the beam path
