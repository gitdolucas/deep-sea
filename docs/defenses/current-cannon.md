# Pressure Nautilus

**Type:** Stun / Control  
**Best Against:** Razoreel

## Description

The shell turns toward the aim point while its stone base stays fixed. The muzzle is angled 42° upward and fires a segmented helix along a parabolic path toward the target's predicted position. On contact, particles burst outward and mini-funnels orbit the landing point. The landing tile takes full damage, and the rest of the circular blast takes 50% damage before armor. The field catches all enemies inside or entering, including the Abyssal Colossus, and releases them when it ends. Damage applies only on impact.

Available in the campaign armory on key **5**. Its firing interval is twice that of the Bubble Machine Gun at the same level. Every upgrade adds one tile to the Nautilus's firing range. A shell clears terrain when its arc stays above it. An arc that intersects terrain explodes at the first contact. The range preview marks clear arcs in cyan and blocked arcs in amber.

## Upgrade Tiers

| Level | Center damage | Firing range | Firing interval | Blast radius | Field duration | Vortices |
|-------|---------------|--------------|-----------------|--------------|----------------|----------|
| L1 | 12 | 3 tiles | 3.75s | 1.50 tiles | 1.30s | 5 small |
| L2 | 19 | 4 tiles | 2.75s | 2.00 tiles | 1.65s | 2 taller and wider |
| L3 | 28 | 5 tiles | 1.875s | 2.50 tiles | 1.95s | 3 largest |

## 3D model

The Blender files and game GLBs share the same hierarchy. `CurrentBase` holds the basalt pedestal and fixed bearing. `CurrentAimPivot` holds the ivory shell, bronze braces, water outlet, and `CurrentMuzzle` marker. In the GLB the shell faces local +Z at rest and turns around +Y.

[Three-tier concept sheet](../../assets/defenses/current-cannon/pressure-nautilus/pressure-nautilus-concept.png)

## Build Cost

| Action   | Cost (Shells) |
|----------|---------------|
| Build    | 50            |
| L1 -> L2 | 100           |
| L2 -> L3 | 200           |

## Strategic Notes

- Aim at tightly packed lanes to hold groups in range of other towers.
- Put high-priority enemies in the center tile to maximize damage.
