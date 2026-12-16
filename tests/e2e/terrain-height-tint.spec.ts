import { expect, test } from "@playwright/test";

test("terrain tint distinguishes instanced elevations and shades ramps continuously", async ({ page }) => {
  const tintUrl = "/src/render/terrain-height-tint.ts";
  const module = await (await page.request.get(tintUrl)).text();
  const threeUrl = module.match(/import \* as THREE from "([^"]+)"/)?.[1];
  expect(threeUrl).toBeDefined();
  await page.route("**/terrain-height-tint-check", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><title>Terrain height tint</title>",
  }));
  await page.goto("/terrain-height-tint-check");

  const result = await page.evaluate(async ({ tintUrl, threeUrl }) => {
    const THREE: typeof import("three") = await import(threeUrl!);
    const { applyTerrainHeightTint }: typeof import("../../src/render/terrain-height-tint.js") = await import(tintUrl);
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(640, 160);
    const camera = new THREE.OrthographicCamera(-4, 4, 1, -1, 0.1, 30);
    camera.up.set(0, 0, -1);
    camera.position.set(0, 10, 0);
    camera.lookAt(0, 0, 0);
    const scene = new THREE.Scene();
    const material = new THREE.MeshBasicMaterial({ color: 0x888888 });
    const tile = new THREE.PlaneGeometry(0.8, 1).rotateX(-Math.PI / 2);
    const flats = new THREE.InstancedMesh(tile, material, 4);
    const plateaus = [-3.4, -2.4, -1.4, -0.4];
    const floorY = 0.057;
    plateaus.forEach((x, i) => flats.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, floorY + i - 1, 0)));
    const slope = new THREE.PlaneGeometry(3, 1).rotateX(-Math.PI / 2);
    const positions = slope.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      positions.setY(i, positions.getX(i) + 0.5);
    }
    const ramp = new THREE.Mesh(slope, material);
    ramp.position.set(2.1, floorY, 0);
    scene.add(flats, ramp);
    const tint = applyTerrainHeightTint([flats, ramp], floorY);
    const gl = renderer.getContext();
    function sample(xs: number[]): number[] {
      renderer.render(scene, camera);
      return xs.map((x) => {
        const rgba = new Uint8Array(4);
        gl.readPixels(Math.floor((x + 4) * 80), 80, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        return rgba[0]!;
      });
    }

    try {
      const flatsTinted = sample(plateaus);
      const rampTinted = sample([0.64, 1.1, 1.6, 2.1, 2.6, 3.1, 3.56]);
      tint();
      return { flatsTinted, rampTinted, plain: sample(plateaus) };
    } finally {
      tile.dispose();
      slope.dispose();
      flats.dispose();
      material.dispose();
      renderer.dispose();
    }
  }, { tintUrl, threeUrl });

  expect(result.plain).toEqual([136, 136, 136, 136]);
  expect(result.flatsTinted[1]).toBe(136);
  expect(result.flatsTinted[0]).toBeLessThan(result.flatsTinted[1]!);
  expect(result.flatsTinted[2]).toBeGreaterThan(result.flatsTinted[1]!);
  expect(result.flatsTinted[3]).toBeGreaterThan(result.flatsTinted[2]!);
  expect(result.rampTinted.every((value, index) => index === 0 || value > result.rampTinted[index - 1]!)).toBe(true);
  expect(Math.abs(result.rampTinted[0]! - result.flatsTinted[0]!)).toBeLessThanOrEqual(1);
  expect(Math.abs(result.rampTinted.at(-1)! - result.flatsTinted.at(-1)!)).toBeLessThanOrEqual(1);
});
