# Bubble Machine Gun — sequential burst

The default Bubble Machine Gun fires a sequential burst. To use the previous
simultaneous 3/5/7-pellet spread, open `/play/?bubbleMode=spread`. Open the
comparison lab at `/bubble-burst-lab.html?scenario=axial&mode=sweep` (or
`scenario=transverse`, `mode=spread`).

## Mechanics

- Ten straight shots at 90 ms intervals (0.81 seconds from first to last).
- Normal target priority for the first shot; then lock that enemy's route and
  track the nearest eligible enemy behind the current target in path order.
- Yaw and elevation change together at up to 2.4 rad/s. Shots follow the actual
  turret heading while turning; if no eligible target remains, retain the
  last heading and finish the burst.
- Target selection uses the same range and terrain visibility as the default
  defense. Each shot shares the existing 3D projectile/terrain collision,
  including ramp and cliff impacts and protected splash. Each sequential shot
  can damage a Razoreel through its armor.
- Relocation, upgrade, downgrade, or sale cancels the unfinished burst.
- Aiming and muzzle effects use the simulation's direction and elevation.

## Balance

| Level | Spread count × direct damage | Burst count × direct damage | Cooldown (s) | Burst nominal direct DPS |
| --- | --- | --- | --- | --- |
| 1 | 3 × 25 | 10 × 15 | 1.875 | 80.0 |
| 2 | 5 × 30 | 10 × 30 | 1.375 | 218.2 |
| 3 | 7 × 35 | 10 × 49 | 0.9375 | 522.7 |

DPS assumes all projectiles hit and excludes armor and splash. The burst
uses individual hits; L3 splash stays at 15 per projectile.
Effective DPS depends on armor, positioning, cover, and hit distribution.

## Verification and captures

- `npm test` — includes direct projectile, route locking, axial/transverse,
  elevation, cover, ramp, splash and relocation tests.
- `npm run build` — includes the game and standalone comparison lab.
- `npm run capture:bubble-burst` — deterministic tactical comparison GIFs.
- `npm run capture:bubble-burst:3d` — captures the 3D lab using Playwright,
  browser and FFmpeg; outputs go to `output/bubble-burst/`.
