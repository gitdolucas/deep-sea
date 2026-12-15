# Razoreel

**Role:** Fast / High Damage
**Class:** Assassin

## Lore

Once graceful hunters of the mid-waters, Razoreels have been twisted by The Murk into living lightning bolts. Their bodies crackle with corrupted bio-electricity. They don't attack en masse — they slip through gaps in your defenses, targeting weak points with surgical precision. One Razoreel in the wrong place can end a tide.

> "You won't see it coming. You'll only see what it left behind."

## Stats

| Stat       | Value       |
|------------|-------------|
| HP         | Low         |
| Speed      | Fast        |
| Damage     | High        |
| Armor      | None        |

## Shell Drop

| Shell Type       | Value  | Drop Behavior                                  |
|------------------|--------|------------------------------------------------|
| Electric Nautilus | 20-35  | Single shell, crackles with blue electricity   |

## Sprite Specs

- **Size:** 32x32 px
- **Perspective:** 3/4 top-down
- **Outline:** 1px dark border
- **Palette:** 4-6 colors max
  - Body: `#1a6e8a` (dark teal)
  - Electric charge: `#00ffcc` (bright cyan-green)

## Ground base (board read)

A **thin elliptical water sheen** or shallow ripple disk directly beneath the eel, with **occasional cyan arc ticks** along the outer edge (saltwater charge bleeding into the sand). Stays visually **subordinate** to the body so the assassin read stays sharp; does not double the apparent strike zone. Flavor + path readability only — not a tower-style level progression (`docs/style-bible.md`, **Grid miniatures and totem bases**).

## Animation States

| State    | Description                                          |
|----------|------------------------------------------------------|
| Idle     | Slight wobble, electric sparks flicker along body    |
| Walk     | Fast slithering motion, trail of electric particles  |
| Attack   | Lunges forward with a bright electric flash          |
| Damaged  | Body flickers, sparks scatter                        |
| K.O.     | Dissolves into electric particles, shell floats up   |

## Behavior

- Moves quickly along coral paths
- Targets gaps and weak points in defense lines
- Arrives in small packs, not swarms
- Vulnerable to single-target precision weapons (Tideheart Laser)
- Current Cannon can knock them back effectively

## Counters

- **Strong against:** Vibration Zone (moves through too fast for full effect)
- **Weak against:** Tideheart Laser, Current Cannon
