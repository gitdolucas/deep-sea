# Combat System

The complete attack pipeline — from tower targeting to enemy death.

---

## 1. Targeting

### Priority Modes

Each tower uses a default targeting mode. The player can cycle through modes by clicking an active tower.


| Mode      | Behavior                                     | Default For               |
| --------- | -------------------------------------------- | ------------------------- |
| First     | Target the enemy closest to the Citadel      | Tideheart Laser           |
| Last      | Target the enemy farthest from the Citadel   | Current Cannon            |
| Strongest | Target the enemy with the highest current HP | —                         |
| Weakest   | Target the enemy with the lowest current HP  | —                         |
| Closest   | Target the nearest enemy to the tower itself | Bubble Machine Gun, Arc Spine |


### Targeting Rules by Tower


| Tower           | Targeting        | Notes                                                                                                         |
| --------------- | ---------------- | ------------------------------------------------------------------------------------------------------------- |
| Tideheart Laser | Single lock-on   | Locks onto one target, beam persists until target dies or exits range. L2 locks two. L3 locks three + pierce. |
| Bubble Machine Gun  | Route sweep      | Fires ten sequential bubbles, tracking enemies behind its first target along the same route.                   |
| Vibration Zone  | Aura (no target) | Affects all enemies within radius. No targeting needed.                                                       |
| Pressure Nautilus | Leads one target | Selects the landing point from the target's predicted movement when firing.                                |
| Ink Veil        | Aura (no target) | Deploys cloud in radius. No targeting needed.                                                                 |
| Arc Spine       | Single + chain   | Targets one enemy, then chains to nearest neighbors.                                                          |


---

## 2. Attack Cycle

Every tower follows this loop:

```
[Idle] → [Acquire Target] → [Wind-up] → [Fire] → [Cooldown] → [Idle]
```


| Phase          | Duration     | Description                                             |
| -------------- | ------------ | ------------------------------------------------------- |
| Acquire Target | Instant      | Scan for valid target in range using priority mode      |
| Wind-up        | 0.1–0.3s     | Brief animation before firing (glow charge, barrel aim) |
| Fire           | Instant/Tick | Projectile spawns or beam activates                     |
| Cooldown       | Per tower    | Time before next attack cycle begins                    |


### Attack Speed (cooldown between shots)


| Tower           | L1                                    | L2   | L3                              |
| --------------- | ------------------------------------- | ---- | ------------------------------- |
| Tideheart Laser | 0.1s (continuous beam, DPS tick rate) | 0.1s | 0.08s                           |
| Bubble Machine Gun  | 1.875s                                | 1.375s | 0.9375s                       |
| Vibration Zone  | Continuous slow                      | Continuous slow | Continuous slow + 0.5s damage ticks |
| Current Cannon  | 3.75s                                 | 2.75s  | 1.875s                        |
| Ink Veil        | 3.0s (cloud redeploy)                 | 3.0s | Persistent (no cooldown)        |
| Arc Spine       | 1.5s                                  | 1.2s | 1.0s                            |


---

## 3. Projectile & Delivery Types

Each tower delivers damage differently. This affects how hits are resolved.


| Tower           | Delivery       | Description                                                                                                                             |
| --------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Tideheart Laser | **Hitscan**    | Instant beam — no travel time. Damage applies immediately per tick.                                                                     |
| Bubble Machine Gun  | **Projectile** | Ten bubbles fire sequentially along a route. Each has independent travel and collision.                                             |
| Vibration Zone  | **Aura**       | Slows all enemies in radius. L3 adds periodic damage.                                                                                   |
| Pressure Nautilus | **Projectile** | A segmented helix follows a parabolic path. It bursts into particles and leaves a circular field of orbiting mini-vortices on landing.   |
| Ink Veil        | **Aura**       | Cloud field — debuff applies to all enemies in radius while they're inside.                                                             |
| Arc Spine       | **Chain**      | First hit is hitscan on primary target. Chain then jumps to nearest enemy within chain range, one jump per frame (fast visual cascade). |


### Projectile Properties


| Property      | Bubble Machine Gun                       | Current Cannon                       |
| ------------- | ------------------------------------ | ------------------------------------ |
| Speed         | Medium                               | Fast                                 |
| Can miss?     | Yes — if target moves out of path    | Yes — the landing point is fixed at launch |
| Collision     | Per-bubble, hits first enemy in path | Impacts the board at the landing point |
| Range (L1–L3) | 4 / 5 / 6 tiles                      | 3 / 4 / 5 tiles                      |
| AOE on impact | L3 only — splash radius on pop       | 1.50 / 2.00 / 2.50 tile radius       |


---

## 4. Damage Calculation

### Base Formula

```
Final Damage = Base Damage × Armor Modifier × Debuff Multiplier
```

### Armor System

Armor is a **flat damage reduction** (not percentage). Armor cannot reduce damage below 1.

```
Effective Damage = max(1, Base Damage - Armor)
```


| Enemy            | Armor Value |
| ---------------- | ----------- |
| Razoreel         | 0           |
| Stoneclaw        | 2           |
| Abyssal Colossus | 8           |


### Armor Shred (Ink Veil L3)

Ink Veil L3 applies an armor reduction debuff:

```
Effective Armor = max(0, Base Armor - Ink Veil Shred)
```


| Ink Veil Level | Armor Shred |
| -------------- | ----------- |
| L1             | 0           |
| L2             | 0           |
| L3             | 5           |


This means a Colossus inside an L3 Ink Veil drops from 8 armor to 3 — every tower suddenly hits harder.

### Damage Per Hit by Tower


| Tower           | L1          | L2           | L3                                                 |
| --------------- | ----------- | ------------ | -------------------------------------------------- |
| Tideheart Laser | 2/tick      | 3/tick       | 3/tick (×3 beams)                                  |
| Bubble Machine Gun  | 15/bubble   | 30/bubble    | 49/bubble + 15 splash                              |
| Vibration Zone  | 0           | 0            | 2/tick (DoT)                                       |
| Current Cannon  | 12 (center) | 19 (center)  | 28 (center)                                        |
| Ink Veil        | 0           | 0            | 0 (utility only)                                   |
| Arc Spine       | 8 (primary) | 10 (primary) | 12 (primary) + 2/tick burn                         |


### Arc Spine Chain Damage Falloff

Chain damage reduces per jump to prevent one tower from clearing entire waves:

```
Chain Damage = Primary Damage × (0.8 ^ jump_number)
```


| Jump        | L1 (8 base) | L2 (10 base) | L3 (12 base) |
| ----------- | ----------- | ------------ | ------------ |
| 0 (primary) | 8           | 10           | 12           |
| 1           | 6           | 8            | 9            |
| 2           | —           | 6            | 7            |
| 3           | —           | 5            | 6            |
| 4           | —           | —            | 5            |
| 5           | —           | —            | 4            |


---

## 5. Status Effects

Towers can apply effects beyond raw damage. Effects have a **source** and a **duration**.


| Effect              | Source                                   | Duration                            | Behavior                                                            |
| ------------------- | ---------------------------------------- | ----------------------------------- | ------------------------------------------------------------------- |
| **Slow**            | Vibration Zone (all levels)              | While in radius                     | Reduces move speed by a percentage                                  |
| **Daze (Vibration)** | Vibration Zone (all levels)             | From first contact until the second wave ends, every 7s | Stops movement continuously through both waves                              |
| **DoT (Vibration)** | Vibration Zone L3                        | While in radius + 1s after leaving  | 2 damage every 0.5s                                                 |
| **Burn**            | Arc Spine L3                             | 3s after hit                        | Damage per tick, does not stack — refreshes duration                |
| **Blind**           | Ink Veil (all levels)                    | While in cloud + 0.5s after leaving | Reduces enemy damage to Citadel                                     |
| **Armor Shred**     | Ink Veil L3                              | While in cloud                      | Flat armor reduction                                                |
| **Suspension**      | Pressure Nautilus field (all levels)     | While the field is active, then a short descent | Lifts enemies already inside or entering and freezes path progress until landing |


### Slow Values


| Vibration Zone Level | Slow Amount | Armor damage per wave |
| -------------------- | ----------- | --------------------- |
| L1                   | 30%         | 4                     |
| L2                   | 40%         | 6                     |
| L3                   | 50%         | 8                     |


Overlapping Vibration Zones apply the strongest slow and share one L3 damage effect per enemy. The two dazing waves are 0.72 seconds apart, and overlapping emitters share the same per-enemy hit limit each cycle. Each wave also damages breakable armor up to the enemy's remaining armor HP.

### Blind Values


| Ink Veil Level | Citadel Damage Reduction |
| -------------- | ------------------------ |
| L1             | 30%                      |
| L2             | 50%                      |
| L3             | 70%                      |


### Current Cannon impact


| Rule                 | Detail                                        |
| -------------------- | --------------------------------------------- |
| Field duration | 1.30s / 1.65s / 1.95s for L1 / L2 / L3 |
| Landing tile | Full damage on impact |
| Rest of the circular area | 50% damage on impact before armor, rounded down |
| Enemies entering later | Suspended until the field ends, without impact damage |


---

## 6. Tower Combos

When towers overlap in coverage, their effects combine. These are the designed synergies.

### Combo: Vibration Zone + Tideheart Laser — "The Trap"

Vibration Zone slows enemies, keeping them inside the Laser's beam longer. More time in beam = more ticks = more total damage.

```
Time in range = base_time_in_range / (1 - slow_fraction)
```

A Razoreel inside a L2 Vibration Zone moves at 60% speed. If the aura covers its full route through the Laser's range, the Laser can fire for about 67% longer.

**Best against:** Razoreels (negates their speed advantage)

---

### Combo: Ink Veil L3 + Any DPS Tower — "Exposed"

Ink Veil L3 shreds 5 armor. Every other tower's damage against armored targets increases.


| Target (Colossus, 8 armor)    | Without Ink Veil  | With Ink Veil L3 (3 armor) |
| ----------------------------- | ----------------- | -------------------------- |
| Tideheart Laser L1 (2/tick)   | max(1, 2-8) = 1   | max(1, 2-3) = 1            |
| Tideheart Laser L3 (3/tick)   | max(1, 3-8) = 1   | max(1, 3-3) = 1            |
| Arc Spine L3 (12)             | max(1, 12-8) = 4  | max(1, 12-3) = 9           |
| Bubble Machine Gun L3 (49/bubble) | max(1, 49-8) = 41 | max(1, 49-3) = 46          |


**Best against:** Abyssal Colossus (turns armor from near-immunity into vulnerability)

---

### Combo: Current Cannon + Vibration Zone — "The Loop"

Current Cannon stuns groups inside or at the edge of a Vibration Zone, keeping them in the slow field longer while other towers fire.

**Best against:** Razoreels (stun + slow = time to kill)

---

### Combo: Arc Spine L3 + Vibration Zone L3 — "Double Burn"

Both apply DoT. They stack because they are different effect types (Burn vs. Vibration DoT).

Each effect deals 4 damage per second. Vibration damages the whole group inside the aura. Arc Spine adds burn to its primary target.

**Best against:** Stoneclaw swarms in chokepoints

---

### Combo: Ink Veil + Current Cannon — "Dark Tide"

Current Cannon can hold groups inside the ink cloud, giving other towers time to fire while L3 armor shred applies.

**Best against:** Mixed waves (control + debuff layering)

---

### Combo: Bubble Machine Gun L3 + Arc Spine — "Chain Pop"

Bubble Machine Gun L3 splash groups enemies closer together. Arc Spine then chains more efficiently across the tighter cluster.

**Best against:** Dense Stoneclaw waves

---

## 7. Damage Reception (Enemy Side)

### Hit Resolution Pipeline

When damage reaches an enemy, it flows through this pipeline:

```
Incoming Hit
  │
  ├─ 1. Apply armor: effective_dmg = max(1, damage - current_armor)
  │
  ├─ 2. Subtract HP: current_hp -= effective_dmg
  │
  ├─ 3. Apply status effects (slow, burn, blind, stun, …)
  │
  ├─ 4. Trigger hit reaction animation (flash white, shake)
  │
  ├─ 5. Check death: if current_hp <= 0 → enter death sequence
  │
  └─ 6. Update HP bar
```

### Hit Reaction by Enemy


| Enemy            | Hit Flash Color | Shake Intensity       | Sound                  |
| ---------------- | --------------- | --------------------- | ---------------------- |
| Razoreel         | White           | Light                 | Electric crackle       |
| Stoneclaw        | White           | Heavy (shell thud)    | Stone crack            |
| Abyssal Colossus | Murk-pink       | Minimal (too massive) | Deep rumble, ink burst |


### Damage Numbers

Floating pixel-art numbers rise from the enemy on each hit:


| Number Color     | Meaning                          |
| ---------------- | -------------------------------- |
| White            | Normal damage                    |
| Gray (`#666`)    | Armor-reduced (minimum 1 damage) |
| Cyan (`#00d4ff`) | Critical / combo-boosted         |
| Orange           | DoT tick (burn or vibration)     |


Numbers drift upward and fade over 0.8s. Multiple hits stack numbers vertically so they stay readable.

### HP Bar

- Appears above the enemy sprite when first damaged
- Thin pixel bar: green → yellow → red as HP decreases
- Fades out 2s after last hit if enemy is still alive
- Colossus has a larger, segmented HP bar (boss-style)

---

## 8. Death Sequence

When an enemy's HP reaches 0:


| Phase      | Duration | What Happens                                              |
| ---------- | -------- | --------------------------------------------------------- |
| Hit stop   | 0.05s    | Game micro-freezes (1-2 frames) for impact feel           |
| Flash      | 0.15s    | Sprite flashes bright white                               |
| K.O. anim  | 0.4s     | Enemy plays death animation (dissolve, crumble, collapse) |
| Shell drop | 0.2s     | Shell spawns at death position, floats upward             |
| Cleanup    | Instant  | Enemy removed from targeting lists and path               |


### Death Animation per Enemy


| Enemy            | Death Animation                                                                      |
| ---------------- | ------------------------------------------------------------------------------------ |
| Razoreel         | Dissolves into electric particles, sparks scatter outward                            |
| Stoneclaw        | Flips over, shell crumbles into pieces, sinks                                        |
| Abyssal Colossus | Tentacles go limp one by one, body deflates, ink cloud bursts outward, slow collapse |


### Overkill

Damage beyond 0 HP is **wasted** — it does not carry over to nearby enemies. This is intentional to make targeting decisions meaningful (don't overkill weak enemies with your best tower).

**Exception:** Tideheart Laser L3 pierce — the beam continues through a dead enemy to the next target in line. Overkill damage is still lost, but the beam itself persists.

---

## 9. Enemy Damage to Citadel

When an enemy reaches the end of the coral path:

```
1. Enemy enters Citadel hit zone (final path tile)
2. Enemy plays attack animation
3. Citadel takes damage equal to enemy's attack value
4. Enemy is consumed (removed from play — not killed, no shell drop)
5. Citadel damage state updates
6. Screen shake + Citadel flash red
```

### Enemy Attack Values


| Enemy            | Citadel Damage | Notes                                |
| ---------------- | -------------- | ------------------------------------ |
| Razoreel         | 3              | Fast arrival, punishing leak penalty |
| Stoneclaw        | 1              | Low individual, lethal in volume     |
| Abyssal Colossus | 10             | Devastating if it reaches the gate   |


### Citadel HP


| Difficulty | Citadel Max HP |
| ---------- | -------------- |
| Normal     | 20             |
| Hard       | 15             |
| Nightmare  | 10             |


Leaking even 2 Razoreels costs 6 HP — nearly a third of your health on Normal.

---

## 10. Colossus Special Mechanics

The Abyssal Colossus has unique combat rules due to its size and role.

### Tentacle Shield

The Colossus has a **main body** and **2 tentacle hitboxes** that extend to adjacent lanes.

```
Tentacle HP = 25% of total Colossus HP (each)
Main Body HP = 50% of total Colossus HP
```

- Towers targeting the Colossus may hit tentacles instead of the body (based on tower position and angle)
- Destroying a tentacle removes it visually and opens a clear path to the body
- Tentacles regenerate slowly if not destroyed within 10s of taking damage

### Current Cannon impact on the Colossus

At all levels, the Pressure Nautilus suspends the Colossus if it is inside the field at impact or enters while the field is active. Armor reduces impact damage as usual.

### Boss HP Scaling


| Wave | Colossus HP |
| ---- | ----------- |
| 10   | 200         |
| 15   | 350         |
| 20   | 500         |


---

## Quick Reference: Tower vs Enemy Effectiveness


|                 | Razoreel (Fast/No Armor)    | Stoneclaw (Swarm/Light Armor) | Colossus (Tank/Heavy Armor)     |
| --------------- | --------------------------- | ----------------------------- | ------------------------------- |
| Tideheart Laser | ★★★ Precision killer        | ★☆☆ Wastes single target      | ★★☆ Sustained DPS, L3 pierce    |
| Bubble Machine Gun  | ★☆☆ Too fast, dodges        | ★★★ AOE clears groups         | ★☆☆ Armor blocks most damage    |
| Vibration Zone  | ★☆☆ L1 too slow, L2+ ok     | ★★☆ Slows + L3 DoT            | ★★★ Slows the unstoppable       |
| Current Cannon  | ★★★ Stun holds fast targets | ★★☆ Stun + splash             | ★★☆ Stun + lift                 |
| Ink Veil        | ★★☆ Reduces leak damage     | ★★☆ Reduces leak damage       | ★★★ L3 armor shred is essential |
| Arc Spine       | ★☆☆ No chain targets        | ★★★ Chain devastates swarms   | ★☆☆ Only single hit             |


