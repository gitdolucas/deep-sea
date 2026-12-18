import {isInSupplyArea} from '../src/game/supply-cards.ts';
import {fps} from './edit.js';

const step = 1 / fps;

// Post-tutorial formations for this edit only. The fixture builds play earlier waves.
// Keep matching towers, salvage the rest, then pay for the new build before the take.
const arc = 'arc_spine', bubble = 'bubble_shotgun', pulse = 'vibration_zone';
const laser = 'tideheart_laser', cannon = 'current_cannon';
const formations = {
  chain: {towers: [[arc,6,6,2]]},
  burst: {saveFromWave: 3, towers: [[bubble,10,11,3]]},
  echo: {towers: [[pulse,7,5,3]]},
  nautilus: {towers: [[cannon,3,6,3]]},
  boost: {towers: [[arc,10,3,2], [pulse,10,5,2], [arc,9,3,2]]},
  terrace: {
    boost: [9,7],
    towers: [[arc,9,6,3], [pulse,9,7,3], [cannon,10,7,3], [arc,7,7,3]],
  },
  colossus: {
    boost: [18,9],
    towers: [[arc,19,8,3], [laser,16,9,3], [cannon,18,10,3], [pulse,18,8,3], [arc,19,10,3]],
  },
  hard: {
    // Save the sixth wave's allowance for upgrading the final line.
    saveFromWave: 6,
    boost: [10,10],
    towers: [[arc,8,10,3], [pulse,9,11,3], [laser,11,9,3], [arc,11,10,3]],
  },
  crossfire: {
    boost: [10,10],
    towers: [[laser,9,11,3], [arc,9,9,3], [pulse,8,10,3], [cannon,10,10,3],
      [bubble,10,11,3], [arc,11,9,3], [laser,12,10,3], [laser,11,10,3], [arc,10,9,3], [pulse,10,8,3]],
  },
  siege: {
    boost: [14,12],
    towers: [
      [bubble,14,10,3], [pulse,14,11,3], [bubble,15,11,3],
      [cannon,15,13,3], [bubble,16,15,3], [pulse,14,15,3],
      [laser,12,15,3], [laser,15,10,3], [laser,12,11,3],
      [arc,9,13,3],
    ],
  },
};

function refit(session, key) {
  const {boost, towers} = formations[key];
  // Salvage mutates the backing array.
  for (const d of [...session.map.getDefenses()]) {
    if (towers.some(([type,x,z]) => d.type === type && d.position[0]===x && d.position[1]===z)) continue;
    for (let n=d.level; n>1; n--) {
      if (!session.tryDowngradeDefense(d.id)) throw Error('Cannot downgrade '+d.id);
    }
    if (!session.trySalvageDefense(d.id)) throw Error('Cannot salvage '+d.id);
  }
  let needsBoost = 0;
  for (const [type,x,z,level] of towers) {
    const id = 'defense_'+x+'_'+z;
    const existing = session.map.getDefenseAt([x,z]);
    if (!existing && !session.tryPurchaseDefenseL1(type,id,[x,z])) throw Error(key+' cannot build '+id);
    const canBoost = boost && isInSupplyArea(boost,[x,z]) && (existing?.level ?? 1)<level;
    if (canBoost) needsBoost++;
    const target = level - (canBoost ? 1 : 0);
    for (let n=existing?.level ?? 1; n<target; n++) {
      if (!session.tryUpgradeDefense(id)) throw Error(key+' cannot upgrade '+id);
    }
    if (type===laser && !session.map.trySetDefenseTargetMode(id,'strongest'))
      throw Error(key+' cannot target strongest with '+id);
  }
  if (needsBoost && session.tryCastSpell('defenseBoost',boost)!==needsBoost)
    throw Error(key+' boost failed ('+session.economy.getShells()+' shells)');
  for (const [type,x,z,level] of towers) {
    const d=session.map.getDefenseAt([x,z]);
    if (d?.type!==type || d.level!==level) throw Error(key+' unexpected tower at '+x+','+z);
  }
}

// Use the same economy, spawn clock and targeting as the campaign balance replays.
export function prepare(session, take, plan) {
  const formation = formations[take.formation];
  if (take.formation && !formation) throw Error('Unknown formation '+take.formation);
  function advance() {
    session.tick(step);
    session.consumeCombatEvents();
    session.consumeKillShellPops();
    session.consumeBubbleColumnFxEvents();
    session.consumeBubblePopFx();
    session.consumeArmorFeedback();
    session.consumeSupplyCardImpacts();
  }
  for (let wave = 1; wave <= take.wave; wave++) {
    if (session.getOutcome() !== 'playing' || session.getTideDisplayNumber() !== wave)
      throw Error(`Did not reach wave ${wave}`);
    const final = wave === take.wave;
    if (formation && final) refit(session, take.formation);
    const saving = wave >= (formation?.saveFromWave ?? Infinity);
    const actions = saving || (formation && final) ? [] : (final && take.build) || plan[wave-1];
    for (const [type,x,z,level,mode] of actions) {
      const id = `defense_${x}_${z}`;
      const applied = type === 'defenseBoost' ? session.tryCastSpell(type,[x,z])
        : level === 1 ? session.tryPurchaseDefenseL1(type,id,[x,z]) : session.tryUpgradeDefense(id);
      if (!applied) throw Error(`Invalid action ${type} ${x},${z} on wave ${wave}`);
      if (mode) session.map.trySetDefenseTargetMode(id, mode);
    }
    session.startWaveEarly();
    if (wave < take.wave) {
      let budget = 240 * fps;
      while (session.getOutcome() === 'playing' && session.waveDirector.getPhase() === 'active') {
        if (!budget--) throw Error('Wave timed out');
        advance();
      }
    }
  }
  // Run only the simulation until one second before the cut. Let ephemeral FX warm up.
  const frames = Math.round(take.start * fps);
  for (let i = 0; i < frames - fps; i++) advance();
  return Math.min(frames, fps);
}
