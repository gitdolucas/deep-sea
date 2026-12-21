import {PerspectiveCamera, Vector3} from 'three';
import {GameApp} from '../src/render/GameApp.ts';
import {loadSceneAssets} from '../src/render/scene-assets.ts';
import {mapGridOrigin} from '../src/render/board.ts';
import {terrainHeightAt} from '../src/game/map-terrain.ts';
import {fps} from './edit.js';

const step = 1 / fps;

// Use the same economy, spawn clock and targeting as the campaign balance replays.
function prepare(session, take, plan) {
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
    for (const [type,x,z,level,mode] of (wave === take.wave && take.build) || plan[wave-1]) {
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

export async function direct({doc, plan, take, frames, width}) {
  const height = width * 9 / 16;
  const assets = await loadSceneAssets(doc.waves, [], doc.decorations, Boolean(doc.terrain?.length));
  const app = new GameApp(doc, document.body, null, ...assets, {width,height,gameplayEffects:true,showOccludedActors:false});
  const camera = new PerspectiveCamera(48, width / height, .055, 160);
  const origin = mapGridOrigin(doc);
  const session = app.session;
  const warm = prepare(session,take,plan);
  const focus = new Vector3();
  const subject = new Vector3();
  let actor;
  let castCount = 0;
  let maxStuns = 0;
  let peak = 0;
  const start = new Vector3(...take.focus);
  const end = new Vector3(...(take.end ?? take.focus));
  let frame = -warm;
  const aim = () => {
    const u = Math.max(0, frame / (frames - 1));
    const p = .35*u + .65*u*u*(3-2*u);
    const [yaw, y, r] = take.from.map((a,i) => a + (take.to[i]-a)*p);
    const angle = yaw * Math.PI/180;
    if (frame === 0 && take.follow) {
      const distance = e => {
        const [x,z] = e.getGridPosition();
        return Math.hypot(x-start.x,z-start.y);
      };
      actor = [...session.getEnemies().values()].filter(e => e.isAlive() && e.enemyType === take.follow)
        .sort((a,b) => distance(a)-distance(b))[0];
      if (!actor) throw Error('Missing subject: '+take.follow);
    }
    if (actor) {
      const pos = actor.getGridPosition();
      subject.set(pos[0],terrainHeightAt(doc.terrain,pos)+take.focus[2],pos[1]);
      if (!frame) focus.copy(subject);
      else focus.lerp(subject,.32);
    } else {
      subject.lerpVectors(start,end,p);
      focus.set(subject.x,subject.z,subject.y);
    }
    const target = focus.clone().sub(origin);
    camera.position.set(Math.sin(angle)*r,y,Math.cos(angle)*r).add(target);
    camera.lookAt(target);
    camera.rotateZ(.025 * Math.sin(Math.PI*u) * Math.sign(take.to[0]-take.from[0]));
    camera.updateMatrixWorld(true);
  };
  while (frame < 0) {
    app.captureFrame(step,camera);
    frame++;
  }
  return {
    next(render) {
      if (take.cast && frame === Math.round(take.cast[0]*fps)) {
        const [,card,x,z] = take.cast;
        castCount = session.tryCastSpell(card,x === undefined ? undefined : [x,z]);
        if (!castCount) throw Error('Cast failed: '+card);
      }
      const delta = step * (take.speed ?? 1);
      const canvas = app.captureFrame(delta,camera,render ? aim : undefined);
      if (!render) aim();
      peak = Math.max(peak,session.getLivingEnemyCount());
      if (frame%3 === 0) maxStuns = Math.max(maxStuns,[...session.getEnemies().values()]
        .filter(e=>e.getStunElapsedSec() !== undefined).length);
      frame++;
      return render ? canvas.toDataURL('image/jpeg', .96).split(',')[1] : null;
    },
    report() {
      return {map:doc.name,wave:take.wave,frames,peak,maxStuns,castCount,subject:actor?.enemyType,
        shells:session.economy.getShells(),outcome:session.getOutcome()};
    },
  };
}
