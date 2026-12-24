// macOS. Export only the four views used by Meshy Workspace, excluding the weapon.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const refs = "docs/enemies/media/arpoeiro";
const dir = "harpooner.local";
mkdirSync(dir, { recursive: true });
const views = [
  ["front", "front", 1, 1, 1252, 1120],
  ["back", "turnaround", 810, 0, 570, 437],
  ["left", "turnaround", 549, 0, 208, 437],
  ["right", "turnaround", 1410, 1, 229, 437],
];
for (const [name, sheet, x, y, w, h] of views) {
  execFileSync(
    "sips",
    [
      "-c",
      h,
      w,
      "--cropOffset",
      y,
      x,
      refs + "/t-pose-" + sheet + ".png",
      "--out",
      dir + "/" + name + ".png",
    ].map(String),
  );
}
