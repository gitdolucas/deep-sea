import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const out = '/private/tmp/deep-sea-tile-tint-preview';
mkdirSync(out, { recursive: true });
const map = JSON.parse(readFileSync('data/campaign/hard/map-10-murk-reservoir.json', 'utf8'));
const tiers = ['normal','hard','nightmare'];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] });

try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1120 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', line => {
    if (/THREE.WebGLProgram|GL_INVALID|unable to start mission|shader error|Failed to load map tile terrain-/i.test(line.text())) errors.push(line.text());
  });
  await page.addInitScript(board => {
    const difficulty = new URLSearchParams(location.search).get('difficulty');
    localStorage.setItem('deepSeaLoreSeen', '1');
    localStorage.setItem('deepSeaPlaytestMap', JSON.stringify({ ...board, difficulty }));
  }, map);
  await page.route(/\/src\/render\/main\.ts(\?.*)?$/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + '\nwindow.tintApp = () => app;\n' });
  });

  const captures = [];
  for (const tier of tiers) {
    await page.goto(`http://127.0.0.1:5184/play/?playtest=1&difficulty=${tier}`);
    await page.waitForFunction(tier => {
      const app = window.tintApp?.();
      return app?.doc.name === 'Murk Reservoir' && app.doc.difficulty === tier && !app.mapBoardIntroActive &&
        !document.querySelector('#mainMenu')?.classList.contains('visible');
    }, tier, { timeout: 30000 });
    const result = await page.evaluate(async () => {
      const app = window.tintApp();
      const { camera, renderer, scene, doc } = app;
      const { MAP_TILE_SURFACE_Y, worldFromGrid } = await import('/src/render/board.ts');
      const { createMapCellSurfaceContext, classifyMapCellSurface } = await import('/src/game/map-cell-surface.ts');
      const { terrainSlopeAt } = await import('/src/game/map-terrain.ts');
      renderer.setAnimationLoop(null);
      app.spawnWavePreview?.sync(undefined, 0, camera);
      const fit = app.zoomToFitMap(1.0);
      camera.zoom = fit * 1.18;
      camera.updateProjectionMatrix();
      if (!app.mapBoundsFitAtCurrentProjection(.99)) {
        camera.zoom = fit;
        camera.updateProjectionMatrix();
      }
      app.cartoonOutline.render(renderer, scene, camera);
      const gl = renderer.getContext();
      const { width, height } = renderer.domElement;
      const rgba = new Uint8Array(4);
      const samples = { sand: [], path: [], rampPath: [] };
      const ctx = createMapCellSurfaceContext(doc);
      for (const { gx, gz } of app.board.cells) {
        const {surfaceKind} = classifyMapCellSurface(ctx, gx, gz);
        if (surfaceKind !== 'sand' && surfaceKind !== 'path') continue;
        const ramp = terrainSlopeAt(doc.terrain, [gx, gz]);
        const sample = ramp && surfaceKind === 'path' ? 'rampPath' : surfaceKind;
        const point = worldFromGrid(gx, gz, doc, MAP_TILE_SURFACE_Y + .005).project(camera);
        const x = Math.floor(width * (point.x + 1) / 2), y = Math.floor(height * (point.y + 1) / 2);
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        samples[sample].push(.2126 * rgba[0] + .7152 * rgba[1] + .0722 * rgba[2]);
      }
      const median = list => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
      return {
        pixels: Object.fromEntries(Object.entries(samples).map(([key, list]) => [key, median(list)])),
        image: renderer.domElement.toDataURL('image/png').split(',')[1],
      };
    });
    assert.ok(result.image.length > 100000);
    assert.deepEqual(errors, []);
    writeFileSync(join(out, `${tier}.png`), Buffer.from(result.image, 'base64'));
    captures.push({ tier, ...result.pixels });
    console.log(tier, result.pixels);
  }
  for (let i = 1; i < captures.length; i++) {
    assert.ok(captures[i].sand < captures[i - 1].sand, 'Sand should darken');
    assert.ok(captures[i].path > captures[i - 1].path, 'Path should brighten');
    assert.ok(captures[i].rampPath > captures[i - 1].rampPath, 'Path on ramps should brighten');
  }
  const panel = await browser.newPage({ viewport: { width: 1680, height: 510 } });
  await panel.route('http://tint-preview.invalid/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path !== '/') return route.fulfill({ contentType: 'image/png', body: readFileSync(join(out, path.slice(1))) });
    const boards = tiers.map(tier => `<figure><img src="/${tier}.png" alt=""><figcaption><strong>${tier}</strong><span>Murk Reservoir</span></figcaption></figure>`).join('');
    return route.fulfill({contentType:'text/html',body:`<!doctype html><meta charset="utf-8"><style>
      body{margin:0;padding:20px;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;background:#07131b;color:#e5edf0;font:16px system-ui}
      figure{overflow:hidden;margin:0;border:1px solid #2a3b45;border-radius:6px;background:#101f28}img{width:100%;display:block}
      figcaption{display:flex;align-items:baseline;gap:10px;padding:12px 14px;color:#bacad2}strong{text-transform:capitalize;color:#edf4f7;font-size:18px}
    </style>${boards}`});
  });
  await panel.goto('http://tint-preview.invalid/');
  await panel.evaluate(async () => Promise.all([...document.images].map(image => image.decode())));
  const height = await panel.evaluate(() => Math.ceil(document.querySelector('figure').getBoundingClientRect().bottom + 20));
  await panel.screenshot({ path: join(out, 'comparacao-tint-path.png'), clip: { x: 0, y: 0, width: 1680, height } });
} finally {
  await browser.close();
}
