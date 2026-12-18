import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {GameSession} from '../src/game/game-session.ts';
import {beats, fps} from './edit.js';
import {prepare} from './formations.js';

const json = path => JSON.parse(readFileSync(path, 'utf8'));

// Finish the actual waves after the camera cuts, without handouts or test spawns.
for (const [id, file, campaign, lasers, total] of [
  ['hard', 'hard/map-01-breaker-shelf', 'hard', 1, 4],
  ['crossfire', 'hard/map-15-abyssal-lock', 'hard', 3, 10],
  ['nightmare', 'map-17-last-tide', 'campaign', 3, 10],
]) {
  test(id+' clears the final wave with upgraded towers', () => {
    const take = beats.find(beat=>beat.id===id).takes[0];
    const doc = json('data/campaign/'+file+'.json');
    const plan = json('tests/fixtures/'+campaign+'-builds.json')[doc.id];
    const session = new GameSession(doc);
    prepare(session, take, plan);
    const field = session.map.getDefenses();
    assert.equal(field.length, total);
    assert.equal(field.filter(t=>t.type==='tideheart_laser').length, lasers);
    assert.ok(field.every(t=>t.level===3));
    assert.ok(session.economy.getShells()>=0);
    for (let i=0; i<fps*120 && session.getOutcome()==='playing'; i++) {
      session.tick(1/fps);
      session.consumeCombatEvents();
      session.consumeKillShellPops();
    }
    assert.equal(session.getOutcome(),'win');
  });
}
