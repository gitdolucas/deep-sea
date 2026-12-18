import type { TutorialObjective } from "../../src/game/tutorial-objectives.js";

/** Optional reinforcement plans exercised by the tutorial playtests. */
export const REINFORCEMENTS: Readonly<Record<string, readonly TutorialObjective[]>> = {
  tutorial_05_tideheart_reach: [
    {"wave": 4, "action": "build", "defense": "tideheart_laser", "position": [9, 5]},
    {"wave": 5, "action": "upgrade", "defense": "tideheart_laser", "position": [12, 4], "level": 2},
    {"wave": 5, "action": "upgrade", "defense": "bubble_shotgun", "position": [7, 5], "level": 2},
    {"wave": 5, "action": "upgrade", "defense": "vibration_zone", "position": [12, 5], "level": 2},
    {"wave": 6, "action": "upgrade", "defense": "tideheart_laser", "position": [7, 6], "level": 3},
    {"wave": 6, "action": "upgrade", "defense": "bubble_shotgun", "position": [9, 7], "level": 2},
  ],
  tutorial_06_citadel_crossroads: [
    {"wave": 2, "action": "upgrade", "defense": "tideheart_laser", "position": [14, 9], "level": 2},
    {"wave": 2, "action": "upgrade", "defense": "bubble_shotgun", "position": [6, 13], "level": 2},
    {"wave": 3, "action": "build", "defense": "tideheart_laser", "position": [11, 7]},
    {"wave": 3, "action": "upgrade", "defense": "tideheart_laser", "position": [11, 14], "level": 2},
    {"wave": 3, "action": "upgrade", "defense": "bubble_shotgun", "position": [9, 6], "level": 2},
    {"wave": 4, "action": "build", "defense": "tideheart_laser", "position": [8, 12]},
    {"wave": 4, "action": "build", "defense": "vibration_zone", "position": [9, 7]},
    {"wave": 4, "action": "upgrade", "defense": "tideheart_laser", "position": [11, 7], "level": 2},
    {"wave": 4, "action": "upgrade", "defense": "tideheart_laser", "position": [8, 12], "level": 2},
    {"wave": 4, "action": "upgrade", "defense": "bubble_shotgun", "position": [12, 9], "level": 2},
    {"wave": 5, "action": "upgrade", "defense": "bubble_shotgun", "position": [9, 6], "level": 3},
    {"wave": 5, "action": "upgrade", "defense": "bubble_shotgun", "position": [11, 15], "level": 2},
    {"wave": 6, "action": "upgrade", "defense": "vibration_zone", "position": [11, 13], "level": 2},
    {"wave": 7, "action": "upgrade", "defense": "bubble_shotgun", "position": [11, 15], "level": 3},
    {"wave": 7, "action": "upgrade", "defense": "bubble_shotgun", "position": [6, 13], "level": 3},
    {"wave": 8, "action": "upgrade", "defense": "tideheart_laser", "position": [14, 9], "level": 3},
    {"wave": 8, "action": "upgrade", "defense": "bubble_shotgun", "position": [12, 9], "level": 3},
    {"wave": 8, "action": "upgrade", "defense": "tideheart_laser", "position": [11, 7], "level": 3},
    {"wave": 8, "action": "upgrade", "defense": "vibration_zone", "position": [9, 7], "level": 2},
    {"wave": 8, "action": "build", "defense": "bubble_shotgun", "position": [9, 5]},
  ],
};
