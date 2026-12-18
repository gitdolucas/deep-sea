#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const manifestPath = 'scripts/technical-sheets.json';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const sorted = values => [...values].sort();

export function validateManifest(manifest, types, exists = existsSync) {
  const errors = [];
  const defenseMatch = types.match(/export\s+type\s+DefenseTypeKey\s*=([\s\S]*?);/);
  const enemyMatch = types.match(/export\s+const\s+ENEMY_TYPE_KEYS\s*=\s*\[([\s\S]*?)\]\s*as const/);
  if (!defenseMatch || !enemyMatch) throw new Error('Cannot read entity registries from src/game/types.ts');
  const literals = text => [...text.matchAll(/["']([a-z][a-z0-9_]*)["']/g)].map(m => m[1]);
  for (const [group, match] of [['defenses', defenseMatch], ['enemies', enemyMatch]]) {
    const registered = sorted(literals(match[1]));
    const mapped = sorted(Object.keys(manifest[group] ?? {}));
    if (JSON.stringify(registered) !== JSON.stringify(mapped)) errors.push(`${group}: registry (${registered}) differs from mapping (${mapped})`);
    for (const [id, path] of Object.entries(manifest[group] ?? {})) {
      if (typeof path !== 'string' || !path.startsWith(`docs/${group}/`) || !path.endsWith('.md') || path.includes('..')) errors.push(`${id}: invalid sheet path ${path}`);
      else if (!exists(path)) errors.push(`${id}: missing sheet ${path}`);
    }
  }
  const entities = { ...manifest.defenses, ...manifest.enemies };
  if (Object.keys(entities).length !== Object.keys(manifest.defenses).length + Object.keys(manifest.enemies).length) errors.push('Defense and enemy IDs must be distinct.');
  if (new Set(Object.values(entities)).size !== Object.keys(entities).length) errors.push('Each entity must have its own sheet.');
  for (const [file, targets] of Object.entries(manifest.sources ?? {})) {
    if (!['src/', 'data/', 'tutorial/'].some(prefix => file.startsWith(prefix)) || !Array.isArray(targets) || targets.length === 0) errors.push(`Invalid mapping for ${file}`);
    else for (const target of targets) if (!entities[target] && !['@defenses', '@enemies', '@all'].includes(target)) errors.push(`${file}: unknown entity ${target}`);
  }
  return errors;
}

export function requiredSheets(changed, manifests) {
  const required = new Set();
  for (const m of manifests) {
    const entities = { ...m.defenses, ...m.enemies };
    const expand = target => target === '@all' ? Object.values(entities)
      : target === '@defenses' ? Object.values(m.defenses)
      : target === '@enemies' ? Object.values(m.enemies) : [entities[target]].filter(Boolean);
    for (const path of changed) {
      if (!['src/', 'data/', 'tutorial/'].some(prefix => path.startsWith(prefix))) continue;
      for (const target of m.sources[path] ?? ['@all']) for (const sheet of expand(target)) required.add(sheet);
    }
  }
  return required;
}

export function parseExceptions(body) {
  const matches = [...body.matchAll(/<!-- technical-sheets-exceptions -->\s*([\s\S]*?)<!-- \/technical-sheets-exceptions -->/g)];
  if (matches.length > 1) throw new Error('Use a single technical-sheets-exceptions block.');
  const exceptions = new Map();
  if (!matches.length) return exceptions;
  for (const raw of matches[0][1].split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const item = line.match(/^- (docs\/(?:defenses|enemies)\/[a-z0-9_-]+\.md):\s*(.+)$/);
    if (!item || item[2].trim().length < 20 || exceptions.has(item[1])) throw new Error(`Invalid exception (need a unique sheet path and a reason of at least 20 characters): ${line}`);
    exceptions.set(item[1], item[2].trim());
  }
  return exceptions;
}

export function evaluate({ changed, manifests, current, base, body }) {
  const required = requiredSheets(changed, manifests);
  const exceptions = parseExceptions(body);
  const errors = [];
  for (const path of exceptions.keys()) if (!required.has(path)) errors.push(`Exception does not match an impacted sheet: ${path}`);
  for (const group of ['defenses', 'enemies']) {
    for (const [id, path] of Object.entries(current[group])) {
      if (!(id in base[group]) && !changed.has(path)) errors.push(`New entity needs a new or updated sheet: ${path}`);
    }
  }
  for (const path of required) {
    // Removed entities must be removed from the registry and mapping together.
    if (!Object.values(current.defenses).includes(path) && !Object.values(current.enemies).includes(path)) continue;
    if (!changed.has(path) && !exceptions.has(path)) errors.push(`Update ${path} or explain why it is unaffected in the PR exception block.`);
  }
  return { required: sorted(required), errors };
}

export function main() {
  const baseRef = process.argv[2];
  if (!baseRef) throw new Error('Usage: node scripts/check-technical-sheets.mjs <base-ref> [head-ref]');
  const head = process.argv[3] ?? 'HEAD';
  const baseCommit = git('merge-base', baseRef, head).trim();
  const current = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const errors = validateManifest(current, readFileSync('src/game/types.ts', 'utf8'));
  let hasBaseManifest = true;
  try { execFileSync('git', ['cat-file', '-e', `${baseCommit}:${manifestPath}`], { stdio: 'ignore' }); }
  catch { hasBaseManifest = false; }
  // Bootstrap only when the manifest is absent, never when it is malformed.
  const base = hasBaseManifest ? JSON.parse(git('show', `${baseCommit}:${manifestPath}`)) : current;
  const changed = new Set(git('diff', '--name-only', '-z', '--no-renames', baseCommit, head).split('\0').filter(Boolean));
  const result = evaluate({ changed, manifests: [base, current], current, base, body: process.env.PR_BODY ?? '' });
  errors.push(...result.errors);
  console.log(`Changed files: ${changed.size}; impacted sheets: ${result.required.length}`);
  if (errors.length) { for (const error of errors) console.error(`ERROR: ${error}`); process.exitCode = 1; }
  else console.log('Technical sheet check passed.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (error) { console.error(`ERROR: ${error.message}`); process.exitCode = 1; }
}
