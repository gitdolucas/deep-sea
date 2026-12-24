import { expect, it } from "vitest";
import { HarpoonRun } from "../src/render/terrain-lab/harpooner.js";

it.each([
  ["before", 0],
  ["after", 2],
  ["normal", 5],
  ["stun", 3],
] as const)("harpooner · %s", (event, damage) => {
  const actor = new HarpoonRun(4);
  actor.advance(1.5, 1.5);
  expect(actor.aim).toBeCloseTo(0.5);
  expect(actor.remaining).toBe(2.5);
  if (event === "before") actor.hit(108);
  if (event === "stun") actor.interrupt();
  actor.advance(0.5, 0.5);
  if (event === "after") actor.hit(108);
  actor.advance(3, 3);
  actor.advance(3, 3);
  expect(actor.damage).toBe(damage);
});

it("cannot launch after reaching the wall during a long frame", () => {
  const actor = new HarpoonRun(4);
  actor.advance(2, 10);
  expect(actor.damage).toBe(3);
});
