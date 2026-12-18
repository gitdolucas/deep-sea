import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const out = '/private/tmp/deep-sea-white-path-tiles';
mkdirSync(out, { recursive: true });
copyFileSync('/private/tmp/deep-sea-white-route/path-branco.png', join(out, 'faixa-branca.png'));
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
    const cache = new Map();
    function whiteTileMaterial(source) {
      if (cache.has(source)) return cache.get(source);
      const image = source.map.image;
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      const texels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < texels.data.length; i += 4) {
        const luminance = .2126 * texels.data[i] + .7152 * texels.data[i + 1] + .0722 * texels.data[i + 2];
        const white = 222 + .46 * (luminance - 91);
        texels.data[i] = white;
        texels.data[i + 1] = white;
        texels.data[i + 2] = white - 2;
      }
      ctx.putImageData(texels, 0, 0);
      const map = new THREE.CanvasTexture(canvas).copy(source.map);
      map.source = new THREE.Source(canvas);
      map.needsUpdate = true;
      const material = source.clone();
      material.map = map;
      material.onBeforeCompile = source.onBeforeCompile;
      material.customProgramCacheKey = source.customProgramCacheKey;
      cache.set(source, material);
      return material;
    }

    let flat = 0;
    app.board.root.getObjectByName('map_tile_models').traverse(mesh => {
      const material = mesh.material;
      const kind = /^path-(straight|corner|end|tee|cross)-[ab]/i.exec(material?.name ?? '')?.[1];
      if (!kind || !material.map) return;
      const white = whiteTileMaterial(material);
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
      const white = whiteTileMaterial(mesh.material);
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
  writeFileSync(join(out, 'tile-branca.png'), Buffer.from(result.after, 'base64'));
  const sheet = await browser.newPage({ viewport: { width: 1680, height: 671 } });
  await sheet.route('http://white-path.invalid/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path !== '/') return route.fulfill({ contentType: 'image/png', body: readFileSync(join(out, path.slice(1))) });
    return route.fulfill({ contentType:'text/html', body:`<!doctype html><meta charset="utf-8"><style>
      body{margin:0;padding:20px;display:grid;grid-template-columns:repeat(2,1fr);gap:14px;background:#07131b;color:#e5edf0;font:16px system-ui}
      figure{overflow:hidden;margin:0;border:1px solid #2a3b45;border-radius:6px;background:#101f28}img{display:block;width:100%}
      figcaption{display:flex;align-items:baseline;gap:12px;padding:12px 14px;color:#bacad2}strong{color:#edf4f7;font-size:18px}
    </style><figure><img src="/faixa-branca.png" alt=""><figcaption><strong>Faixa branca</strong><span>Murk Reservoir · Hard</span></figcaption></figure><figure><img src="/tile-branca.png" alt=""><figcaption><strong>Tile branca</strong><span>Murk Reservoir · Hard</span></figcaption></figure>` });
  });
  await sheet.goto('http://white-path.invalid/');
  await sheet.evaluate(async () => Promise.all([...document.images].map(image => image.decode())));
  const height = await sheet.evaluate(() => Math.ceil(document.querySelector('figure').getBoundingClientRect().bottom + 20));
  await sheet.screenshot({ path: join(out, 'comparacao-tile-branca.png'), clip: {x:0, y:0, width:1680, height} });
  console.log(`Rendered ${result.flat} flat path tiles and ${result.ramps} ramps in white.`);
} finally {
  await browser.close();
}
