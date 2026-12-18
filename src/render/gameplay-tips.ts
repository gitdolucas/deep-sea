/**
 * Short tactical hints for the mission HUD (see docs/combat.md, enemy pages).
 * Shown in rotation at the bottom of the play screen.
 */
export const GAMEPLAY_TIPS: readonly string[] = [
  "Armor reduces each hit: damage is max(1, base − armor), so chip damage always lands.",
  "Arc Spine: chain lightning jumps to nearby foes—bunch enemies inside the chain ring for extra hops.",
  "Arc Spine chain damage falls off each hop, but every hit still respects the same armor rule.",
  "Tideheart Laser: steady beam damage—strong when a target stays in the beam on long path segments.",
  "Bubble Machine Gun: a burst sweeps along one route; watch for L3 splash on contact.",
  "Vibration Zone: slows enemies and dazes them with two periodic ripples—great setup for chains and beams.",
  "Stoneclaw: light armor and slow pace—efficient feeds are chain hits and sustained chip.",
  "Razoreel: faster than Stoneclaw—layer slows or early damage so they do not stack on the citadel.",
  "Abyssal Colossus has heavy armor. Focus your strongest hits on it.",
  "Kills drop shells; spend in prep so defenses are in place before the next wave.",
  "Send wave only during prep—use the downtime to preview range rings and place carefully.",
  "Hover a placed tower for full stats: range, cadence, armor math, and signature mechanics.",
];
