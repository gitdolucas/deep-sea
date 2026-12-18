import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, parseExceptions, requiredSheets, validateManifest } from './check-technical-sheets.mjs';

const m = {
  defenses: { arc_spine: 'docs/defenses/arc.md', vibration_zone: 'docs/defenses/vibration.md' },
  enemies: { stoneclaw: 'docs/enemies/stoneclaw.md' },
  sources: { 'src/game/vibration.ts': ['vibration_zone'], 'src/game/shared.ts': ['@all'] },
};
const types = 'export type DefenseTypeKey = "arc_spine" | "vibration_zone";\nexport const ENEMY_TYPE_KEYS = ["stoneclaw"] as const;';
const check = (files, body = '', current = m, base = m) => evaluate({ changed: new Set(files), manifests: [base, current], current, base, body });
const exception = '<!-- technical-sheets-exceptions -->\n- docs/defenses/vibration.md: This refactor changes no player-facing behavior.\n<!-- /technical-sheets-exceptions -->';

test('specific mechanics require the relevant changed sheet', () => {
  assert.deepEqual(check(['src/game/vibration.ts']).errors, ['Update docs/defenses/vibration.md or explain why it is unaffected in the PR exception block.']);
  assert.deepEqual(check(['src/game/vibration.ts', 'docs/defenses/vibration.md']).errors, []);
});

test('shared and unmapped game files fail closed across all entities', () => {
  for (const source of ['src/game/shared.ts', 'src/game/new-mechanic.ts', 'src/render/GameApp.ts', 'src/render/new-mechanic.ts', 'data/new-mechanic.json', 'tutorial/01.json']) {
    assert.deepEqual(requiredSheets(new Set([source]), [m]), new Set(Object.values({ ...m.defenses, ...m.enemies })));
    assert.equal(check([source, 'docs/defenses/arc.md']).errors.length, 2);
  }
  assert.deepEqual(check(['README.md']).errors, []);
});

test('exceptions are per-sheet, explicit, reviewable and limited to impacted sheets', () => {
  assert.deepEqual(check(['src/game/vibration.ts'], exception).errors, []);
  assert.throws(() => parseExceptions(exception.replace('This refactor changes no player-facing behavior.', 'no change')), /Invalid exception/);
  assert.match(check(['README.md'], exception).errors[0], /does not match/);
  assert.throws(() => parseExceptions(exception + exception), /single/);
});

test('old mapping still applies when a PR narrows its mapping', () => {
  const narrower = { ...m, sources: { ...m.sources, 'src/game/shared.ts': ['arc_spine'] } };
  assert.equal(check(['src/game/shared.ts'], '', narrower, m).errors.length, 3);
});

test('new entity requires registry entry, existing sheet and changed sheet', () => {
  const next = { ...m, enemies: { ...m.enemies, new_mob: 'docs/enemies/new-mob.md' } };
  const nextTypes = types.replace('"stoneclaw"]', '"stoneclaw", "new_mob"]');
  assert.match(validateManifest(next, nextTypes, p => p !== 'docs/enemies/new-mob.md').join(), /missing sheet/);
  assert.match(validateManifest(m, nextTypes, () => true).join(), /registry/);
  assert.match(check([], '', next, m).errors.join(), /New entity needs/);
  assert.deepEqual(check(['docs/enemies/new-mob.md'], '', next, m).errors, []);
});

test('manifest validation rejects missing, duplicate or unknown entries', () => {
  assert.deepEqual(validateManifest(m, types, () => true), []);
  assert.match(validateManifest(m, types, p => p !== 'docs/defenses/arc.md').join(), /missing sheet/);
  assert.match(validateManifest({ ...m, sources: { 'src/game/x.ts': ['typo'] } }, types, () => true).join(), /unknown entity/);
  assert.match(validateManifest({ ...m, defenses: { ...m.defenses, vibration_zone: m.defenses.arc_spine } }, types, () => true).join(), /own sheet/);
  assert.throws(() => validateManifest(m, 'missing registry', () => true), /Cannot read/);
});

test('CLI checks committed changes against the merge base and accepts a PR exception', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync, copyFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join, resolve } = await import('node:path');
  const { execFileSync, spawnSync } = await import('node:child_process');
  const dir = mkdtempSync(join(tmpdir(), 'technical-sheets-'));
  const run = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'ignore' });
  const write = (path, contents) => { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), contents); };
  try {
    run('init');
    run('config', 'user.email', 'test@example.com');
    run('config', 'user.name', 'Test');
    write('scripts/technical-sheets.json', JSON.stringify(m));
    copyFileSync(resolve('scripts/check-technical-sheets.mjs'), join(dir, 'scripts/check-technical-sheets.mjs'));
    write('src/game/types.ts', types);
    write('src/game/vibration.ts', 'old');
    for (const path of Object.values({ ...m.defenses, ...m.enemies })) write(path, '# sheet\n');
    run('add', '.'); run('commit', '-m', 'base');
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
    write('src/game/vibration.ts', 'new');
    run('add', '.'); run('commit', '-m', 'mechanic');
    const checkCli = body => spawnSync(process.execPath, ['scripts/check-technical-sheets.mjs', base], { cwd: dir, encoding: 'utf8', env: { ...process.env, PR_BODY: body } });
    assert.equal(checkCli('').status, 1);
    assert.match(checkCli('').stderr, /docs\/defenses\/vibration\.md/);
    assert.equal(checkCli(exception).status, 0);
    write('docs/defenses/vibration.md', '# updated sheet\n');
    run('add', '.'); run('commit', '-m', 'sheet');
    assert.equal(checkCli('').status, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
