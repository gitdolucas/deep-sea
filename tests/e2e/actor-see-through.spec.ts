import { expect, test } from "@playwright/test";

test("see-through reveals original actor materials while preserving visible surfaces and sprite alpha", async ({ page }) => {
  await page.route("**/actor-see-through-test", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><title>Actor see-through test</title>",
  }));
  await page.goto("/actor-see-through-test");
  const result = await page.evaluate(async () => {
    const fixtureUrl = "/tests/e2e/fixtures/actor-see-through.ts";
    const { sampleSeeThrough } = await import(fixtureUrl) as typeof import("./fixtures/actor-see-through.js");
    return sampleSeeThrough();
  });

  // Half of the checker shows the actual front texture. The other half blends
  // the wall with a low-opacity copy of the same texture.
  const coverage = 0.5 + 0.5 * 0.1;
  for (const i of [0, 2, 4, 7]) {
    for (const channel of [0, 1, 2]) {
      const wall = result.baseline[i]![channel]!;
      const actor = result.visibleBaseline[i]![channel]!;
      const expected = wall + (actor - wall) * coverage;
      expect(Math.abs(result.occluded[i]![channel]! - expected)).toBeLessThan(5);
    }
  }
  for (const i of [1, 3, 5, 6]) expect(result.occluded[i]).toEqual(result.baseline[i]);
  expect(result.visible).toEqual(result.visibleBaseline);

  const modelChanges = await page.evaluate(async () => {
    const fixtureUrl = "/tests/e2e/fixtures/actor-see-through.ts";
    const { sampleLoadedModels } = await import(fixtureUrl) as typeof import("./fixtures/actor-see-through.js");
    return sampleLoadedModels();
  });
  for (const model of modelChanges) {
    expect(model.visible).toBe(0);
    expect(model.hidden).toBeGreaterThan(100);
  }
});
