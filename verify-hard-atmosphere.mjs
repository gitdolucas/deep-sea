import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [output = '/private/tmp/deep-sea-hard-atmosphere-preview'] = process.argv.slice(2);
mkdirSync(output, { recursive: true });
const tiers = ['normal', 'hard', 'nightmare'];
const ids = ['tutorial_01_first_spark', 'tutorial_03_bubble_narrows', 'tutorial_05_tideheart_reach', 'tutorial_06_citadel_crossroads'];
for (const tier of ['normal', 'hard']) {
  ids.push(...Object.keys(JSON.parse(readFileSync(`tests/fixtures/${tier}-builds.json`, 'utf8'))));
}
const boardIndex = 9;
const expected = {
  normal: { fog: 0x050d1a, key: 0xffffff, environment: 1, mist: 0 },
  hard: { fog: 0x203748, key: 0xc1dfff, environment: .64, mist: .34 },
  nightmare: { fog: 0x000000, key: 0xb1cdff, environment: .29, mist: 1 },
};

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1120 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', item => {
    if (/THREE.WebGLProgram|GL_INVALID|unable to start mission|shader error|Failed to load map tile terrain-/i.test(item.text())) errors.push(item.text());
  });
  await page.addInitScript(clears => {
    localStorage.setItem('deepSeaLoreSeen', '1');
    localStorage.setItem('deepSeaClearedMissions', JSON.stringify(clears));
  }, ids);
  await page.route(/\/src\/render\/main\.ts(\?.*)?$/, async route => {
    const response = await route.fetch();
    await route.fulfill({ response, body: await response.text() + '\nwindow.atmosphereApp = () => app;\n' });
  });

  async function enter(tier) {
    const directory = tier === 'nightmare' ? 'data/campaign' : `data/campaign/${tier}`;
    const maps = readdirSync(directory).filter(file => /^map-\d{2}-.+\.json$/.test(file)).sort();
    const map = JSON.parse(readFileSync(join(directory, maps[boardIndex]), 'utf8'));
    await page.goto('http://127.0.0.1:5184/play/?difficulty=' + tier);
    await page.locator('.descent-node').nth(boardIndex).click();
    await page.getByRole('dialog').getByRole('heading', { name: map.name, exact: true }).waitFor();
    await page.locator('#btnPlay').click();
    await page.waitForFunction(id => {
      const app = window.atmosphereApp?.();
      return app?.doc.id === id && !app.mapBoardIntroActive && !document.querySelector('#mainMenu')?.classList.contains('visible');
    }, map.id, { timeout: 30000 });
    return map;
  }

  const shots = [];
  for (const tier of tiers) {
    const map = await enter(tier);
    const rendered = await page.evaluate(() => {
      const app = window.atmosphereApp();
      const { camera, renderer, scene } = app;
      renderer.setAnimationLoop(null);
      app.spawnWavePreview?.sync(undefined, 0, camera);
      const fit = app.zoomToFitMap(1.15);
      camera.zoom = fit * 1.19;
      camera.updateProjectionMatrix();
      if (!app.mapBoundsFitAtCurrentProjection(0.99)) {
        camera.zoom = fit;
        camera.updateProjectionMatrix();
      }
      app.cartoonOutline.render(renderer, scene, camera);
      const mist = app.seabed.material.uniforms;
      return {
        palette: {
          fog: scene.fog.color.getHex(),
          key: scene.children.find(object => object.isDirectionalLight).color.getHex(),
          environment: scene.environmentIntensity,
          mist: mist.uMistIntensity?.value ?? 0,
        },
        backdrop: scene.background.getHex(),
        identity: app.doc.difficulty,
        image: renderer.domElement.toDataURL('image/png').split(',')[1],
      };
    });
    assert.deepEqual(rendered.palette, expected[tier]);
    assert.equal(rendered.backdrop, rendered.palette.fog);
    assert.equal(rendered.identity, tier);
    assert.ok(rendered.image.length > 100000);
    assert.deepEqual(errors, []);
    const filename = `${tier}-atmosfera.png`;
    writeFileSync(join(output, filename), Buffer.from(rendered.image, 'base64'));
    shots.push({ tier, filename, name: map.name });
    console.log(tier, map.name, rendered.palette);
  }

  const panel = await browser.newPage({ viewport: { width: 1680, height: 500 } });
  await panel.route('http://comparison.invalid/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path !== '/') return route.fulfill({ contentType: 'image/png', body: readFileSync(join(output, path.slice(1))) });
    const boards = shots.map(({ tier, filename, name }) => `<figure><img src="/${filename}" alt=""><figcaption><strong>${tier}</strong><span>${name}</span></figcaption></figure>`).join('');
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><style>
      body{margin:0;padding:20px;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;background:#07131b;color:#e5edf0;font:16px system-ui}
      figure{overflow:hidden;margin:0;border:1px solid #2a3b45;border-radius:6px;background:#101f28}img{width:100%;display:block}
      figcaption{display:flex;align-items:baseline;gap:10px;padding:12px 14px;color:#bacad2}strong{text-transform:capitalize;color:#edf4f7;font-size:18px}
    </style>${boards}` });
  });
  await panel.goto('http://comparison.invalid/');
  await panel.evaluate(async () => Promise.all([...document.images].map(image => image.decode())));
  const height = await panel.evaluate(() => Math.ceil(document.querySelector('figure').getBoundingClientRect().bottom + 20));
  await panel.screenshot({ path: join(output, 'hard-transicao.png'), clip: { x: 0, y: 0, width: 1680, height } });

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const hard = await enter('hard');
  const plan = JSON.parse(readFileSync('tests/fixtures/hard-builds.json', 'utf8'))[hard.id];
  const [type, x, z] = plan[0][0];
  await page.evaluate(([type, x, z]) => {
    const app = window.atmosphereApp();
    if (!app.session.tryPurchaseDefenseL1(type, 'hard-atmosphere-check', [x, z])) throw new Error('Defense placement failed');
  }, [type, x, z]);
  await page.waitForFunction(() => window.atmosphereApp().defenseObjects.get('hard-atmosphere-check')?.levelMarker.visible);
  const start = await page.evaluate(() => ({ yaw: window.atmosphereApp().mapYaw, time: window.atmosphereApp().seabed.material.uniforms.uTime.value }));
  await page.locator('#rotateMapCamera').click();
  await page.waitForFunction(start => {
    const app = window.atmosphereApp();
    return Math.abs(app.mapYaw - start.yaw) > 1.5 && app.seabed.material.uniforms.uTime.value > start.time + .15;
  }, start);
  assert.ok(await page.evaluate(() => window.atmosphereApp().defenseObjects.get('hard-atmosphere-check')?.levelMarker.visible));
  assert.deepEqual(errors, []);
  console.log('Hard mist moves and the defense marker stays visible through camera rotation.');
} finally {
  await browser.close();
}
