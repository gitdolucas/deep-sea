import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const output = resolve(process.argv[2] ?? "test-results/bubble-profile");
const server = await createServer({ server: { port: 3038, strictPort: true } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.DEEP_SEA_AUDIT_CHROME,
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.addInitScript(() => {
    let seed = 12345;
    Math.random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  });
  await page.route("**/src/render/promo-reel.ts*", async route => {
    const response = await route.fetch();
    const source = await response.text();
    const body = source
      .replace(/const size = \{[^;]+;/, "const size = { width: 1280, height: 720 };")
      .replace("const origin = mapGridOrigin", "globalThis.__bubbleProfile = { app, camera: drone }; const origin = mapGridOrigin");
    if (!body.includes("globalThis.__bubbleProfile")) throw new Error("Capture entry point changed");
    await route.fulfill({ response, body });
  });
  await page.goto("http://127.0.0.1:3038/promo.html?capture=1");
  await page.waitForFunction(() => Boolean(globalThis.__bubbleProfile), null, { timeout: 30_000 });
  const data = await page.evaluate(async () => {
    const { app, camera } = globalThis.__bubbleProfile;
    const { renderer, scene, cartoonOutline, session } = app;
    const gl = renderer.getContext();
    const debug = gl.getExtension("WEBGL_debug_renderer_info");
    const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
    camera.aspect = 1280 / 720;
    camera.fov = 52;
    camera.updateProjectionMatrix();
    camera.position.set(-4, 15, 12);
    camera.lookAt(-2, 0, 4);
    camera.updateMatrixWorld();

    const draw = () => cartoonOutline.render(renderer, scene, camera);
    const queries = [];
    const frames = [];
    const screenshots = {};
    const gameplay = [];
    for (let frame = 1; frame <= 17 * 120; frame++) {
      app.captureFrame(1 / 120, camera);
      if (frame % 12 !== 0 || frame < 360 || frame > 1920) continue;
      const time = frame / 120;
      const nodes = app.bubbleFx
        ? [app.bubbleFx.root]
        : [app.bubbleProjectileGroup, app.bubbleColumnGroup, ...app.bubblePopRings.map(ring => ring.mesh)];
      const visibility = nodes.map(node => node.visible);
      draw();
      const full = { ...renderer.info.render };
      nodes.forEach(node => { node.visible = false; });
      draw();
      const muted = { ...renderer.info.render };
      nodes.forEach((node, index) => { node.visible = visibility[index]; });
      frames.push({
        time,
        calls: full.calls - muted.calls,
        triangles: full.triangles - muted.triangles,
        points: full.points - muted.points,
        allCalls: full.calls,
      });
      gameplay.push({
        phase: session.waveDirector.getPhase(),
        hp: session.castle.getCurrentHp(),
        shells: session.economy.getShells(),
        enemies: [...session.getEnemies()].map(([id, e]) => [id, e.hp, e.armorHp, ...e.getGridPosition()]),
        bubbles: session.getBubbleProjectiles().map(p => [p.volleyId, p.gx, p.gz, p.traveled]),
      });
      if ([4.7, 5.7, 15.5].includes(time)) {
        draw();
        screenshots[time] = renderer.domElement.toDataURL("image/jpeg", 0.88).split(",")[1];
      }
      if (timer && frame % 60 === 0) {
        for (const hide of frame % 120 === 0 ? [true, false] : [false, true]) {
          if (hide) nodes.forEach(node => { node.visible = false; });
          const query = gl.createQuery();
          gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
          draw();
          gl.endQuery(timer.TIME_ELAPSED_EXT);
          queries.push({ query, hide, time });
          if (hide) nodes.forEach((node, index) => { node.visible = visibility[index]; });
        }
        await new Promise(requestAnimationFrame);
      }
    }
    const deadline = performance.now() + 5000;
    while (queries.length &&
           !gl.getQueryParameter(queries.at(-1).query, gl.QUERY_RESULT_AVAILABLE) &&
           performance.now() < deadline) {
      await new Promise(requestAnimationFrame);
    }
    const gpu = queries.length &&
      !gl.getParameter(timer.GPU_DISJOINT_EXT) &&
      gl.getQueryParameter(queries.at(-1).query, gl.QUERY_RESULT_AVAILABLE)
      ? queries.map(({ query, hide, time }) => ({
        hide, time, ms: gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6,
      })) : [];
    queries.forEach(({ query }) => gl.deleteQuery(query));
    return { gpu, gameplay, frames, screenshots, renderer: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) };
  });

  const stress = await page.evaluate(async () => {
    const { app, camera } = globalThis.__bubbleProfile;
    const T = await import("/node_modules/.vite/deps/three.js");
    const bubble = await import("/src/render/bubble-attack-fx.ts");
    const column = await import("/src/render/bubble-column-fx.ts");
    const { spawnBubbleVolley } = await import("/src/game/bubble-projectiles.ts");
    const scene = new T.Scene();
    const renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setSize(1280, 720);
    const gl = renderer.getContext();
    const doc = app.doc;
    const elapsed = 0.12;
    const group = new T.Group();
    scene.add(group);
    const pool = [], rows = [], free = [], rings = [];
    const fx = bubble.BubbleAttackFx ? new bubble.BubbleAttackFx(scene, doc) : null;
    const draw = () => {
      renderer.render(scene, camera);
      const { calls, points, triangles } = renderer.info.render;
      return { calls, points, triangles };
    };
    const cells = Array.from({ length: 8 }, (_, i) => [4 + i % 4 * 1.35, 7 + Math.floor(i / 4) * 2.4]);
    const projectiles = cells.flatMap(([gx, gz], index) => spawnBubbleVolley([gx,gz], [gx + 2,gz], 3, index)
      .map(p => ({ ...p, gx: gx + p.vgx * 1.6, gz: gz + p.vgz * 1.6, traveled: 1.6 })));
    const renderFlight = (items, now) => {
      if (fx) {
        fx.syncProjectiles(items, now);
        fx.update(now);
      } else {
        bubble.ensureBubbleProjectilePool(group, pool, items.length);
        bubble.syncBubbleProjectileMeshes(pool, items, doc, now);
      }
      return draw();
    };
    const flight = renderFlight(projectiles, elapsed);
    renderFlight([], elapsed);
    const hits = cells.flatMap(([gx,gz], i) => Array.from({ length: 7 }, (_, j) => ({
      gx: gx + j * 0.11, gz, splash: true, seed: 7 * i + j,
    })));
    const impacts = hits.map(({ gx, gz, splash, seed }) => ({
      preset: "bubble_shotgun_impact", seed, from: [gx,gz], to: [gx + 0.4,gz],
      axis: "segment", splash,
    }));
    if (fx) {
      fx.spawnColumns(impacts, 0);
      fx.spawnPops(hits, 0);
      fx.update(elapsed);
    } else {
      column.spawnBubbleColumns(impacts, doc, group, rows, free);
      bubble.spawnBubblePopRings(hits, doc, scene, rings);
      column.updateBubbleColumns(group, rows, free, elapsed, elapsed);
      bubble.updateBubblePopRings(rings, elapsed, scene);
    }
    const impact = draw();
    if (fx) {
      fx.clearTransientEffects();
      fx.update(0);
    } else {
      column.disposeBubbleColumnFx(group, rows, free);
      bubble.updateBubblePopRings(rings, 100, scene);
    }

    const spawn = { preset: "bubble_shotgun_muzzle", from: [5, 9], axis: "world_up", splash: false };
    const emit = time => {
      const event = { ...spawn, seed: time };
      if (fx) {
        fx.spawnColumns([event], time);
        fx.update(time + 0.1);
        draw();
        fx.update(time + 100);
      } else {
        column.spawnBubbleColumns([event], doc, group, rows, free);
        column.updateBubbleColumns(group, rows, free, 0.1, time + 0.1);
        draw();
        column.updateBubbleColumns(group, rows, free, 100, time + 100);
      }
    };
    emit(0); // Warm the batch or legacy pool once.
    const calls = { createBuffer: 0, bufferData: 0, bufferSubData: 0, deleteBuffer: 0 };
    for (const name of Object.keys(calls)) {
      const original = gl[name];
      gl[name] = function (...args) {
        calls[name]++;
        return original.apply(this, args);
      };
    }
    for (let n = 1; n <= 100; n++) emit(n);
    const reuse = { ...calls };
    if (fx) fx.dispose();
    else {
      column.disposeBubbleColumnFx(group, rows, free);
      pool.forEach(points => {
        points.geometry.dispose();
        points.material.dispose();
      });
    }
    renderer.dispose();
    return { flight, impact, reuse };
  });
  const { screenshots, gameplay, ...measurements } = data;
  const hash = createHash("sha256").update(JSON.stringify(gameplay)).digest("hex");
  await mkdir(output, { recursive: true });
  for (const [sec, jpeg] of Object.entries(screenshots)) {
    await writeFile(join(output, `battle-${sec}.jpg`), Buffer.from(jpeg, "base64"));
  }
  const result = { ...measurements, stress, browser: browser.version(), gameplayHash: hash, errors };
  await writeFile(join(output, "profile.json"), JSON.stringify(result, null, 2) + "\n");
  console.log(JSON.stringify({
    output, frames: result.frames.length, hash, renderer: result.renderer,
    maxBubbleDraws: Math.max(...result.frames.map(frame => frame.calls)), stress, errors,
  }));
  if (errors.length) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
