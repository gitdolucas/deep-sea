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

      scene.remove(marker, aboveMarker);
      const turnedMarker = new DefenseLevelMarker(3, makeActor(0xff0000));
      const axis = new THREE.Vector3(0, 1, 0);
      const screenCorner = (yaw: number) => {
        turnedMarker.setViewYaw(yaw);
        camera.position.copy(towardCamera).applyAxisAngle(axis, yaw);
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        return turnedMarker.children[1]!.getWorldPosition(new THREE.Vector3()).project(camera).toArray();
      };
      const corners = [screenCorner(0), screenCorner(Math.PI / 2)];
      const panel = turnedMarker.children[1]!.getWorldPosition(new THREE.Vector3());
      const turnedDirection = towardCamera.clone().applyAxisAngle(axis, Math.PI / 2);
      const foreground = makeActor(0xff0000);
      foreground.position.copy(panel).addScaledVector(turnedDirection, 0.25);
      camera.position.copy(panel).add(turnedDirection);
      camera.lookAt(panel);
      scene.add(turnedMarker, foreground);
      const blockedPlate = pixel();

      return {
        alone, ownTower, ownSprite, nearbyTowerInFront, nearbyTowerBehind,
        foregroundMob, neighborBar, ownShot, levelOne, paired, corners, blockedPlate,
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
  expect(pixels.corners[1]![0]).toBeCloseTo(pixels.corners[0]![0]!);
  expect(pixels.corners[1]![1]).toBeCloseTo(pixels.corners[0]![1]!);
  expect(pixels.blockedPlate).toEqual([255, 0, 0, 255]);
});


test("selected defense outline does not cross its level marker", async ({ page }) => {
  const markerUrl = "/src/render/defense-level-marker.ts";
  const outlineUrl = "/src/render/cartoon-outline.ts";
  const module = await (await page.request.get(markerUrl)).text();
  const threeUrl = module.match(/import \* as THREE from "([^"]+)"/)?.[1];
  expect(threeUrl).toBeDefined();
  await page.route("**/outline-level-render-check", (route) => route.fulfill({
    contentType: "text/html", body: "<!doctype html><title>Outline and level marker</title>",
  }));
  await page.goto("/outline-level-render-check");
  const restored = await page.evaluate(async ({ threeUrl, markerUrl, outlineUrl }) => {
    const THREE: typeof import("three") = await import(threeUrl!);
    const { DefenseLevelMarker } = await import(markerUrl);
    const { CartoonOutline } = await import(outlineUrl);
    const renderer = new THREE.WebGLRenderer({ antialias: false, stencil: true, preserveDrawingBuffer: true });
    renderer.setSize(160, 160);
    try {
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.01, 10);
      const direction = new THREE.Vector3(6, 14, 12).normalize();
      const owner = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial({ color: 0xff0000 }));
      const outline = new CartoonOutline();
      outline.apply(owner);
      outline.setSelected(owner, true);
      const marker = new DefenseLevelMarker(2, owner, outline);
      const center = marker.getCenterPosition(new THREE.Vector3());
      camera.position.copy(center).add(direction);
      camera.lookAt(center);
      scene.add(new THREE.AmbientLight(0xffffff), marker);
      const pixels = () => {
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const data = new Uint8Array(160 * 160 * 4);
        gl.readPixels(0, 0, 160, 160, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      const baseline = pixels();
      scene.add(owner);
      const mask = outline.maskVisibleHull.bind(outline);
      let best = 0;
      for (let offset = -0.24; offset <= 0.24; offset += 0.02) {
        owner.position.copy(center).addScaledVector(direction, 0.25);
        owner.position.x += offset;
        outline.maskVisibleHull = () => {};
        const broken = pixels();
        outline.maskVisibleHull = mask;
        const fixed = pixels();
        let count = 0;
        for (let i = 0; i < baseline.length; i += 4) {
          const white = (p: Uint8Array) => p[i]! > 235 && p[i + 1]! > 235 && p[i + 2]! > 235;
          if (!white(baseline) && white(broken) && !white(fixed) &&
              Math.abs(fixed[i]! - baseline[i]!) < 5 && Math.abs(fixed[i + 1]! - baseline[i + 1]!) < 5 &&
              Math.abs(fixed[i + 2]! - baseline[i + 2]!) < 5) count++;
        }
        best = Math.max(best, count);
      }
      outline.dispose();
      return best;
    } finally {
      renderer.dispose();
    }
  }, { threeUrl, markerUrl, outlineUrl });
  expect(restored).toBeGreaterThan(0);
});


test("level segments light up blue, yellow, then red", async ({ page }) => {
  await page.route("**/level-colors-test", (route) => route.fulfill({
    contentType: "text/html", body: "<!doctype html><title>Level colors</title>",
  }));
  await page.goto("/level-colors-test");
  const levels = await page.evaluate(async () => {
    const markerUrl = "/src/render/defense-level-marker.ts";
    const constantsUrl = "/src/render/constants.ts";
    const threeUrl = (await (await fetch(markerUrl)).text()).match(/import \* as THREE from "([^"]+)"/)![1]!;
    const THREE: typeof import("three") = await import(threeUrl);
    const { DefenseLevelMarker } = await import(markerUrl) as typeof import("../../src/render/defense-level-marker.js");
    const { DEFENSE_LEVEL_MARKER: style } = await import(constantsUrl) as typeof import("../../src/render/constants.js");
    return ([1, 2, 3] as const).map((level) => {
      const marker = new DefenseLevelMarker(level, new THREE.Mesh());
      const material = (marker.children[0] as import("three").Mesh).material as import("three").MeshStandardMaterial;
      const canvas = material.emissiveMap!.image as HTMLCanvasElement;
      const context = canvas.getContext("2d")!;
      const width = canvas.width * style.panel.width / style.stone.width;
      const height = canvas.height * style.panel.height * Math.cos(style.pitch) / style.stone.depth;
      return [31, 72, 113].map((x) => [...context.getImageData(
        Math.round((canvas.width - width) / 2 + x / 144 * width),
        Math.round((canvas.height - height) / 2 + height / 2), 1, 1,
      ).data].slice(0, 3));
    });
  });
  const blue = [181, 255, 240];
  const yellow = [255, 226, 138];
  const red = [255, 120, 129];
  const unlit = [45, 77, 84];
  expect(levels).toEqual([[blue, unlit, unlit], [blue, yellow, unlit], [blue, yellow, red]]);
});

test("the owner's cooldown ring stays behind its level marker", async ({ page }) => {
  await page.route("**/cooldown-level-test", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><title>Cooldown marker</title>" }));
  await page.goto("/cooldown-level-test");
  const result = await page.evaluate(async () => {
    const markerUrl = "/src/render/defense-level-marker.ts";
    const threeUrl = (await (await fetch(markerUrl)).text()).match(/import \* as THREE from "([^"]+)"/)![1]!;
    const THREE: typeof import("three") = await import(threeUrl);
    const { DefenseLevelMarker } = await import(markerUrl) as typeof import("../../src/render/defense-level-marker.js");
    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, preserveDrawingBuffer: true });
    renderer.setSize(200, 200);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.01, 10);
    const direction = new THREE.Vector3(6, 14, 12).normalize();
    const owner = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x00ffff, transparent: true, opacity: 0.8, depthWrite: false }));
    ring.userData.behindDefenseLevelMarker = true;
    owner.add(ring);
    const marker = new DefenseLevelMarker(2, owner);
    const center = marker.getCenterPosition(new THREE.Vector3());
    camera.position.copy(center).add(direction);
    camera.lookAt(center);
    ring.position.copy(center).addScaledVector(direction, -0.15);
    ring.quaternion.copy(camera.quaternion);
    scene.add(new THREE.AmbientLight(0xffffff), marker);
    const read = (x: number, y: number) => {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const color = new Uint8Array(4);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, color);
      return [...color];
    };
    const baseline = read(100, 100);
    scene.add(owner);
    const protectedCenter = read(100, 100);
    const ringOutside = read(35, 100);
    scene.remove(owner);
    const bareOutside = read(35, 100);
    renderer.dispose();
    return { baseline, protectedCenter, ringOutside, bareOutside };
  });
  expect(result.protectedCenter).toEqual(result.baseline);
  expect(result.ringOutside).not.toEqual(result.bareOutside);
});
