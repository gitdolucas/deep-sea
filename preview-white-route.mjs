import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const out = '/private/tmp/deep-sea-white-route';
mkdirSync(out, { recursive: true });
const ids = ['tutorial_01_first_spark','tutorial_03_bubble_narrows','tutorial_05_tideheart_reach','tutorial_06_citadel_crossroads'];
for (const tier of ['normal','hard']) ids.push(...Object.keys(JSON.parse(readFileSync(`tests/fixtures/${tier}-builds.json`, 'utf8'))));
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1120 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', line => {
    if (/THREE.WebGLProgram|GL_INVALID|unable to start mission|shader error/i.test(line.text())) errors.push(line.text());
  });
  await page.addInitScript(clears => {
    localStorage.setItem('deepSeaLoreSeen', '1');
    localStorage.setItem('deepSeaClearedMissions', JSON.stringify(clears));
  }, ids);
  await page.route(/\/src\/render\/main\.ts(\?.*)?$/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + '\nwindow.routePreviewApp = () => app;\n' });
  });
  await page.goto('http://127.0.0.1:5184/play/?difficulty=hard');
  await page.locator('.descent-node').nth(9).click();
  await page.getByRole('dialog').getByRole('heading', { name: 'Murk Reservoir', exact: true }).waitFor();
  await page.locator('#btnPlay').click();
  await page.waitForFunction(() => {
    const app = window.routePreviewApp?.();
    return app?.doc.name === 'Murk Reservoir' && !app.mapBoardIntroActive && !document.querySelector('#mainMenu')?.classList.contains('visible');
  });
  const result = await page.evaluate(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const { MAP_TILE_TOP_UV } = await import('/src/render/constants.ts');
    const { createMapCellSurfaceContext, classifyMapCellSurface } = await import('/src/game/map-cell-surface.ts');
    const app = window.routePreviewApp();
    const { camera, renderer, scene } = app;
    renderer.setAnimationLoop(null);
    app.spawnWavePreview?.sync(undefined, 0, camera);
    const fit = app.zoomToFitMap(1.15);
    camera.zoom = fit * 1.19;
    camera.updateProjectionMatrix();
    if (!app.mapBoundsFitAtCurrentProjection(.99)) {
      camera.zoom = fit;
      camera.updateProjectionMatrix();
    }
    const render = () => {
      app.cartoonOutline.render(renderer, scene, camera);
      return renderer.domElement.toDataURL('image/png').split(',')[1];
    };
    const before = render();
    const directions = {
      straight: [[-1, 0], [1, 0]],
      corner: [[-1, 0], [0, -1]],
      end: [[-1, 0]],
      tee: [[-1, 0], [1, 0], [0, 1]],
      cross: [[-1, 0], [1, 0], [0, 1], [0, -1]],
    };
    const cache = new Map();
    const unit = x => Math.max(0, Math.min(1, x));
    function whiteRouteMaterial(source, offsets, atlas) {
      const key = `${source.uuid}:${atlas}:${offsets}`;
      if (cache.has(key)) return cache.get(key);
      const image = source.map.image;
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const texels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const size = atlas ? MAP_TILE_TOP_UV : { min: 0, maxU: 1, maxV: 1 };
      let painted = 0;
      for (let row = 0; row < canvas.height; row++) {
        const t = ((row + .5) / canvas.height - size.min) / (size.maxV - size.min) - .5;
        if (t < -.51 || t > .51) continue;
        const z = atlas ? t : -t;
        for (let col = 0; col < canvas.width; col++) {
          const x = ((col + .5) / canvas.width - size.min) / (size.maxU - size.min) - .5;
          if (x < -.51 || x > .51) continue;
          let distance = Infinity;
          for (const [dx, dz] of offsets) {
            const dot = Math.max(0, Math.min(.52, x * dx + z * dz));
            distance = Math.min(distance, Math.hypot(x - dx * dot, z - dz * dot));
          }
          if (distance > .162) continue;
          const i = (row * canvas.width + col) * 4;
          const [r, g, b] = [texels.data[i], texels.data[i + 1], texels.data[i + 2]];
          // The green salt lane is replaced. Keep the warm trim and nearby cobbles.
          const mask = unit((.147 - distance) / .015) * unit((g - r - 8) / 14) * unit((b - r + 1) / 21);
          if (mask <= 0) continue;
          const white = 230 + ((.2126 * r + .7152 * g + .0722 * b) - 91) * .38;
          texels.data[i] = r + (white - r) * mask;
          texels.data[i + 1] = g + (white - g) * mask;
          texels.data[i + 2] = b + (white - 1 - b) * mask;
          painted++;
        }
      }
      if (!painted) return source;
      ctx.putImageData(texels, 0, 0);
      const map = new THREE.CanvasTexture(canvas).copy(source.map);
      map.source = new THREE.Source(canvas);
      map.needsUpdate = true;
      const material = source.clone();
      material.map = map;
      material.onBeforeCompile = source.onBeforeCompile;
      material.customProgramCacheKey = source.customProgramCacheKey;
      cache.set(key, material);
      return material;
    }

    let flat = 0;
    app.board.root.getObjectByName('map_tile_models').traverse(mesh => {
      const material = mesh.material;
      const kind = /^path-(straight|corner|end|tee|cross)-[ab]/i.exec(material?.name ?? '')?.[1];
      if (!kind || !material.map) return;
      const white = whiteRouteMaterial(material, directions[kind], true);
      if (white !== material) {
        mesh.material = white;
        flat += mesh.count ?? 1;
      }
    });
    let ramps = 0;
    const surfaces = createMapCellSurfaceContext(app.doc);
    for (const { gx, gz, mesh } of app.board.cells) {
      const surface = classifyMapCellSurface(surfaces, gx, gz);
      if (surface.surfaceKind !== 'path' || !surface.pathNeighborOffsets?.length || !mesh.material.map) continue;
      const white = whiteRouteMaterial(mesh.material, surface.pathNeighborOffsets, false);
      if (white !== mesh.material) {
        mesh.material = white;
        ramps++;
      }
    }
    const after = render();
    return { before, after, flat, ramps };
  });
  assert.ok(result.flat > 30, `white flat path tiles: ${result.flat}`);
  assert.ok(result.ramps > 0, `white ramp path tiles: ${result.ramps}`);
  assert.notEqual(result.after, result.before);
  assert.deepEqual(errors, []);
  writeFileSync(join(out, 'path-original.png'), Buffer.from(result.before, 'base64'));
  writeFileSync(join(out, 'path-branco.png'), Buffer.from(result.after, 'base64'));
  const sheet = await browser.newPage({ viewport: { width: 1680, height: 671 } });
  await sheet.route('http://white-path.invalid/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path !== '/') return route.fulfill({ contentType: 'image/png', body: readFileSync(join(out, path.slice(1))) });
    return route.fulfill({ contentType:'text/html', body:`<!doctype html><meta charset="utf-8"><style>
      body{margin:0;padding:20px;display:grid;grid-template-columns:repeat(2,1fr);gap:14px;background:#07131b;color:#e5edf0;font:16px system-ui}
      figure{overflow:hidden;margin:0;border:1px solid #2a3b45;border-radius:6px;background:#101f28}img{display:block;width:100%}
      figcaption{display:flex;align-items:baseline;gap:12px;padding:12px 14px;color:#bacad2}strong{color:#edf4f7;font-size:18px}
    </style><figure><img src="/path-original.png" alt=""><figcaption><strong>Original</strong><span>Murk Reservoir · Hard</span></figcaption></figure><figure><img src="/path-branco.png" alt=""><figcaption><strong>Path branco</strong><span>Murk Reservoir · Hard</span></figcaption></figure>` });
  });
  await sheet.goto('http://white-path.invalid/');
  await sheet.evaluate(async () => Promise.all([...document.images].map(image => image.decode())));
  const height = await sheet.evaluate(() => Math.ceil(document.querySelector('figure').getBoundingClientRect().bottom + 20));
  await sheet.screenshot({ path: join(out, 'comparacao-path-branco.png'), clip: {x:0, y:0, width:1680, height} });
  console.log(`Rendered ${result.flat} flat path tiles and ${result.ramps} ramps in white.`);
} finally {
  await browser.close();
}
