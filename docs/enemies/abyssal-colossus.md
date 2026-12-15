# Abyssal Colossus

**Role:** Very Slow / Extreme Tank
**Class:** Boss / Tank

## Lore

The Murk found the deep-trench octopuses and grew them. The Abyssal Colossus stretches across three coral lanes, its tentacles absorbing damage meant for its body. It doesn't rush. It doesn't need to. It simply arrives, and when it does, everything in its path buckles. Killing one requires sustained coordinated fire — and it will drain your defenses dry before the next wave hits.

> "The trench gave it patience. The Murk gave it purpose."

## Stats

| Stat       | Value         |
|------------|---------------|
| HP         | Extreme       |
| Speed      | Very Slow     |
| Damage     | High          |
| Armor      | Heavy         |

## Shell Drop

| Shell Type  | Value   | Drop Behavior                                    |
|-------------|---------|--------------------------------------------------|
| Void Pearl  | 80-150  | Large glowing orb, pulses violet before collecting |

## Sprite — walking (runtime)

**Files (ship under `public/textures/abyssal-colossus/`):**

| Asset | Role |
|-------|------|
| `sprite-abyssal-walking-bottom.png` | “Forward” = walking toward **screen bottom–right** (isometric) |
| `sprite-abyssal-walking-top.png` | “Forward” = walking toward **screen top–right** |

**Layout:** each PNG is a **2×4 grid = 8 frames** in row-major order: frames **1–4** = top row (left to right), **5–8** = bottom row. UV selection cycles those frames for a single walk loop.

**Four diagonal directions (two art directions + one flip each):**

| On-screen walk | Sheet | Horizontal flip |
|----------------|--------|-----------------|
| Bottom–right | `sprite-abyssal-walking-bottom` | no |
| Bottom–left | `sprite-abyssal-walking-bottom` | yes (mirror) |
| Top–right | `sprite-abyssal-walking-top` | no |
| Top–left | `sprite-abyssal-walking-top` | yes (mirror) |

**Implementation (render):** use path **tangent in grid XZ** and the **camera orientation** to decide top vs bottom sheet, then set **negative sprite scale X** when the lateral screen component is left. See `colossusWalkTopSheetAndFlipX` in `src/render/abyssal-colossus-sprite-textures.ts`. If a quarter feels inverted relative to the map, swap the `useTopSheet` condition there (or rotate the camera basis) — art assumes “right” in the unflipped sheet matches **camera-right** on the board.

**Death** remains `character_death.webp` (separate strip), not the walking grids.

## Sprite Specs (style targets)

- **Read size on board:** scales with single-frame height in the 2×4 sheet (larger than standard units; see `worldSizeForAbyssalColossusSprite`).
- **Perspective:** 3/4 (diagonal walk toward bottom-right or top-right per sheet, above)
- **Outline:** 1px dark border
- **Palette:** 4-6 colors max
  - Body: `#2a0a4a` (deep purple)
  - Murk veins: `#ff3366` (hot pink-red)

## Ground base (board read)

A **wide murk puddle** with a **broken violet vein ring** and subtle **crushed coral** at the inner edge — larger and heavier than small-unit bases so the boss reads as **dominant on the board**, but still a **single miniature’s plinth**, not a separate building or multi-tile defense. The base sells **The Murk** and weight; gameplay footprint remains whatever combat/map define, not an art-expanded hitbox. See **Grid miniatures and totem bases** in `docs/style-bible.md`.

## Animation States

| State    | Description                                                   |
|----------|---------------------------------------------------------------|
| Idle     | Tentacles drift and sway, Murk veins pulse rhythmically      |
| Walk     | Slow, heavy drag forward, tentacles pulling along the ground  |
| Attack   | Tentacle slam, ground ripple effect                           |
| Damaged  | Murk veins flash brighter, ink burst from wound               |
| K.O.     | Collapses inward, tentacles go limp, void pearl rises slowly  |

## Behavior

- Moves extremely slowly but absorbs massive damage
- Tentacles can absorb hits meant for the main body
- Requires sustained, coordinated fire from multiple towers
- Immune to Current Cannon crowd control (stun/lift); still takes damage
- Drains tower ammo/cooldowns, leaving gaps for follow-up waves

## Counters

- **Strong against:** Current Cannon CC (immune to stun/lift), single low-DPS towers
- **Weak against:** Vibration Zone (slows it even further), Tideheart Laser L3 (piercing sustained DPS)
