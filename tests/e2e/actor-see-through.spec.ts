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

test("a defense's see-through effect cannot draw across its level marker", async ({ page }) => {
  await page.route("**/marker-see-through-test", (route) => route.fulfill({
    contentType: "text/html", body: "<!doctype html><title>Marker see-through test</title>",
  }));
  await page.goto("/marker-see-through-test");
  const result = await page.evaluate(async () => {
    const markerUrl = "/src/render/defense-level-marker.ts";
    const outlineUrl = "/src/render/cartoon-outline.ts";
    const seeThroughUrl = "/src/render/actor-see-through.ts";
    const threeUrl = (await (await fetch(markerUrl)).text()).match(/import \* as THREE from "([^"]+)"/)![1]!;
    const THREE: typeof import("three") = await import(threeUrl);
    const { DefenseLevelMarker } = await import(markerUrl) as typeof import("../../src/render/defense-level-marker.js");
    const { CartoonOutline } = await import(outlineUrl) as typeof import("../../src/render/cartoon-outline.js");
    const { ActorSeeThrough } = await import(seeThroughUrl) as typeof import("../../src/render/actor-see-through.js");
    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, preserveDrawingBuffer: true });
    renderer.setSize(240, 240);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.01, 10);
    const direction = new THREE.Vector3(6, 14, 12).normalize();
    const owner = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.2), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
    const outline = new CartoonOutline();
    outline.apply(owner);
    const marker = new DefenseLevelMarker(2, owner, outline);
    const center = marker.getCenterPosition(new THREE.Vector3());
    camera.position.copy(center).add(direction);
    camera.lookAt(center);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x227744 }));
    wall.position.copy(center).addScaledVector(direction, -0.15);
    wall.quaternion.copy(camera.quaternion);
    owner.position.copy(center).addScaledVector(direction, -0.5);
    owner.quaternion.copy(camera.quaternion);
    scene.add(new THREE.AmbientLight(0xffffff), wall, marker);
    const pixels = () => {
      outline.render(renderer, scene, camera);
      const gl = renderer.getContext();
      const data = new Uint8Array(240 * 240 * 4);
      gl.readPixels(0, 0, 240, 240, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    };
    const baseline = pixels();
    scene.add(owner);
    const targets = [{ root: owner, protectedParts: [marker.getSeeThroughMask()] }];
    const effect = new ActorSeeThrough(scene, () => targets, outline);
    const result = pixels();
    let changed = 0;
    let visibleOutside = 0;
    for (let y = 110; y < 130; y++) for (let x = 110; x < 130; x++) {
      const i = (y * 240 + x) * 4;
      if (Math.abs(baseline[i]! - result[i]!) > 5 || Math.abs(baseline[i + 1]! - result[i + 1]!) > 5 ||
          Math.abs(baseline[i + 2]! - result[i + 2]!) > 5) changed++;
    }
    for (let y = 80; y < 160; y++) for (let x = 80; x < 160; x++) {
      if (x >= 90 && x < 150 && y >= 95 && y < 145) continue;
      const i = (y * 240 + x) * 4;
      if (Math.abs(baseline[i]! - result[i]!) > 5) visibleOutside++;
    }
    const other = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.2), new THREE.MeshBasicMaterial({ color: 0x0000ff }));
    other.position.copy(owner.position);
    other.quaternion.copy(camera.quaternion);
    scene.add(other);
    targets.push({ root: other, protectedParts: [] });
    const withOther = pixels();
    let otherVisible = 0;
    for (let y = 110; y < 130; y++) for (let x = 110; x < 130; x++) {
      const i = (y * 240 + x) * 4;
      if (Math.abs(withOther[i + 2]! - result[i + 2]!) > 5) otherVisible++;
    }
    effect.dispose(); outline.dispose(); renderer.dispose();
    return { changed, visibleOutside, otherVisible };
  });
  expect(result.changed).toBe(0);
  expect(result.visibleOutside).toBeGreaterThan(0);
  expect(result.otherVisible).toBeGreaterThan(0);
});
