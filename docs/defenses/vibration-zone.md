# Vibration Zone

**Type:** Slow / Stun / Utility (Radius)
**Best Against:** Abyssal Colossus

## Description

Resonance emitters embedded in the coral floor pulse with low-frequency waves, disrupting muscle tissue and slowing anything caught in the radius. The Colossus hates these.

The aura continuously slows enemies in range. Every 7 seconds, the gong sends two expanding waves, 0.72 seconds apart. Contact stops an enemy and keeps it stunned until the second wave completes its 0.96-second travel. The aura and waves reach every enemy inside the horizontal radius on the same or an adjacent floor. Ramps and direct cliffs between two floors carry vibration in either direction. A stepped route through two successive floor levels is beyond vertical reach. Each wave removes breakable armor HP, scattering fragments from the armor. Wave damage is capped at remaining armor HP. An enemy can be hit once by each wave per cycle, even in overlapping Vibration Zones. Overlapping auras apply only the strongest slow; L3 damage does not stack. L3 damage persists for 1 second after leaving the aura.

## Upgrade Tiers

| Level | Visual                           | Radius | Behavior                                |
|-------|-----------------------------------|--------|-----------------------------------------|
| L1    | Small embedded emitter            | 2 tiles | 30% slow, 4 armor damage per wave       |
| L2    | Larger emitter, crystal ring      | 3 tiles | 40% slow, 6 armor damage per wave       |
| L3    | Pulsing resonance array           | 4 tiles | 50% slow, 8 armor damage per wave + 2 damage every 0.5s |

## Totem base (grid pedestal)

| Level | Base silhouette | Thematic decoration (defense-unique) | Level-readability cue |
|-------|-----------------|--------------------------------------|------------------------|
| L1 | Thin flush ring barely above sand | Four tiny tuning pegs at cardinal points | Nearly flush with tile; minimal height |
| L2 | Raised torus collar | Crystal amplifier studs around outer lip; concentric groove | Clear raised collar; studs read as L2 reinforcement |
| L3 | Thick annulus with inner well | Multiple concentric ridges; glowing resonance glyphs in well floor | Heaviest ring; brightest glyph ring; slow sync pulse |

## Sprite Specs

### Level 1
- **Base:** Thin flush ring with four tuning pegs; sits nearly level with coral floor.
- **Body:** Small circular emitter at center.
- **VFX / idle:** Faint ripple rings outward; subtle vibration idle.

### Level 2
- **Base:** Raised torus collar with crystal studs on outer lip and concentric groove.
- **Body:** Larger central device.
- **VFX / idle:** Visible slow radius ring on ground, brighter ripples; steady pulse idle.

### Level 3
- **Base:** Thick annulus with inner well, ridges, and glowing glyphs in well floor.
- **Body:** Full resonance array with multiple emitters.
- **VFX / idle:** Intense ripple waves, bright pulsing ground effect; continuous breathing glow, ground trembles.

## Build Cost

| Action   | Cost (Shells) |
|----------|---------------|
| Build    | 35 |
| L1 -> L2 | 70 |
| L2 -> L3 | 140 |

These are standard costs; tutorial objectives and cards can alter the amount paid.

## Strategic Notes

- Essential for slowing the Abyssal Colossus, giving DPS towers more time
- At L3, adds damage over time on top of slow — becomes a real threat to Stonecrabs too
- Razoreels move through too fast for full effect at L1 — needs L2+ to matter
- Place at chokepoints for maximum coverage

## Implementation references

- [Balance, radius and pulse timing](../../src/game/combat-balance.ts)
- [Aura and overlap rules](../../src/game/aura-system.ts) · [Wave contacts and terrain reach](../../src/game/vibration-pulses.ts) · [Enemy effects](../../src/game/enemy-controller.ts)
- [Build costs](../../src/game/defense-build-costs.ts) · [Upgrade costs](../../src/game/defense-controller.ts)

## V2 tutorial

Resonant Bend opens with eight Stoneclaws. During wave six of the final siege, watch the last Razor Eel enter from the west. The expanding pulse pushes it away from the press and stuns nearby walkers. [Wave schedule](../../src/render/terrain-lab/academy-plan.ts)
