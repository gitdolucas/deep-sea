import { expect, test } from "@playwright/test";

test("level marker only takes priority over its own defense model", async ({ page }) => {
  const markerUrl = "/src/render/defense-level-marker.ts";
  const module = await (await page.request.get(markerUrl)).text();
  const threeUrl = module.match(/import \* as THREE from "([^"]+)"/)?.[1];
  expect(threeUrl).toBeDefined();

  await page.route("**/defense-level-render-check", (route) => route.fulfill({
    contentType: "text/html",
    body: "<!doctype html><title>Defense level marker</title>",
  }));
  await page.goto("/defense-level-render-check");
  const pixels = await page.evaluate(async ({ threeUrl, markerUrl }) => {
    const THREE: typeof import("three") = await import(threeUrl!);
    const { DefenseLevelMarker, prioritizeActorOverLevelMarkers }: typeof import("../../src/render/defense-level-marker.js") =
      await import(markerUrl);
    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, preserveDrawingBuffer: true });
    renderer.setSize(160, 160);
    try {
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.01, 10);
      const towardCamera = new THREE.Vector3(6, 14, 12).normalize();
      const makeActor = (color: number) => new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.2, 0.2),
        new THREE.MeshBasicMaterial({ color }),
      );
      const owner = makeActor(0xff0000);
      const marker = new DefenseLevelMarker(3, owner);
      const center = marker.children[1]!.getWorldPosition(new THREE.Vector3());
      camera.position.copy(center).add(towardCamera);
      camera.lookAt(center);
      scene.add(new THREE.AmbientLight(0xffffff), marker);

      const pixel = () => {
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const color = new Uint8Array(4);
        gl.readPixels(80, 80, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, color);
        return [...color];
      };
      const alone = pixel();
      owner.position.copy(center).addScaledVector(towardCamera, 0.25);
      scene.add(owner);
      const ownTower = pixel();

      const neighbor = makeActor(0x00ff00);
      const neighborMarker = new DefenseLevelMarker(1, neighbor);
      neighborMarker.position.x += 2;
      neighbor.position.copy(center).addScaledVector(towardCamera, 0.50);
      scene.add(neighbor, neighborMarker);
      const nearbyTowerInFront = pixel();
      scene.remove(owner);
      neighbor.position.copy(center).addScaledVector(towardCamera, -0.25);
      const nearbyTowerBehind = pixel();
      scene.remove(neighbor, neighborMarker);

      const mob = makeActor(0x0000ff);
      prioritizeActorOverLevelMarkers(mob);
      mob.position.copy(center).addScaledVector(towardCamera, 0.50);
      scene.add(owner, mob);
      const foregroundMob = pixel();
      scene.remove(mob);

      const makeEffect = (color: number) => {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({
          color, transparent: true, depthWrite: false,
        }));
        mesh.quaternion.copy(camera.quaternion);
        return mesh;
      };
      const bar = makeEffect(0xff00ff);
      bar.position.copy(center).addScaledVector(towardCamera, -0.25);
      scene.remove(owner);
      scene.add(bar);
      const neighborBar = pixel();
      scene.remove(bar);

      const shot = makeEffect(0xffff00);
      shot.position.copy(towardCamera).multiplyScalar(0.25);
      owner.add(shot);
      scene.add(owner);
      const ownShot = pixel();
      scene.remove(owner);

      const spriteTower = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xff0000, transparent: true }));
      spriteTower.scale.set(0.2, 0.2, 1);
      spriteTower.position.copy(owner.position);
      marker.setTower(spriteTower);
      scene.add(spriteTower);
      const ownSprite = pixel();
      scene.remove(spriteTower);

      marker.setLevel(1);
      const levelOne = pixel();
      const aboveMarker = new DefenseLevelMarker(3, makeActor(0xff0000));
      aboveMarker.position.add(new THREE.Vector3(-0.32, 0.22, 0.12));
      scene.add(aboveMarker);
      renderer.render(scene, camera);
      const context = renderer.getContext();
      const paired = [marker, aboveMarker].map((badge) => {
        const point = badge.children[1]!.getWorldPosition(new THREE.Vector3()).project(camera);
        const color = new Uint8Array(4);
        context.readPixels(
          Math.round((point.x + 1) * 80), Math.round((point.y + 1) * 80),
          1, 1, context.RGBA, context.UNSIGNED_BYTE, color,
        );
        return [...color];
      });

      return {
        alone, ownTower, ownSprite, nearbyTowerInFront, nearbyTowerBehind,
        foregroundMob, neighborBar, ownShot, levelOne, paired,
      };
    } finally {
      renderer.dispose();
    }
  }, { threeUrl, markerUrl });

  expect(pixels.ownTower).toEqual(pixels.alone);
  expect(pixels.ownSprite).toEqual(pixels.alone);
  expect(pixels.nearbyTowerInFront).toEqual([0, 255, 0, 255]);
  expect(pixels.nearbyTowerBehind).toEqual([0, 255, 0, 255]);
  expect(pixels.foregroundMob).toEqual([0, 0, 255, 255]);
  expect(pixels.neighborBar).toEqual([255, 0, 255, 255]);
  expect(pixels.ownShot).toEqual([255, 255, 0, 255]);
  expect(pixels.levelOne).not.toEqual(pixels.alone);
  expect(pixels.paired).toEqual([pixels.levelOne, pixels.alone]);
});
