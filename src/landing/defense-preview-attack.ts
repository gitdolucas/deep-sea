import * as THREE from "three";
import { auraRadiusTiles, CANNON_ARC_GRAVITY, CANNON_FIELD, CANNON_FIELD_FADE_SEC, CANNON_LAUNCH_ANGLE_RAD } from "../game/combat-balance.js";
import { spawnCannonProjectile } from "../game/cannon-projectiles.js";
import { MINIMAL_MAP_DOCUMENT } from "../game/minimal-map-document.js";
import type { DefenseLevel, DefenseTypeKey, GridPos } from "../game/types.js";
import { createArcSpineLightningLine } from "../render/arc-spine-chain-fx.js";
import { MAP_TILE_SURFACE_Y } from "../render/board.js";
import { CannonAttackFx, type CannonVisualProjectile } from "../render/cannon-attack-fx.js";
import { COLORS } from "../render/constants.js";
import { TideheartLaserBeam } from "../render/tideheart-laser-beam-fx.js";
import { VIBRATION_GONG_STOMP_SEC } from "../render/vibration-gong-timing.js";
import { VibrationZoneRipples } from "../render/vibration-zone-ripples.js";

export type PreviewShot = { level: DefenseLevel; center: THREE.Vector3; origins: THREE.Vector3[] };
export type PreviewAttack = {
  duration: number;
  stillFrame: number;
  update: (age: number) => void;
  dispose: () => void;
};

const previewBoard = { ...MINIMAL_MAP_DOCUMENT, gridSize: [1, 1] as [number, number] };
const ringGeometry = new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2);
const orbGeometry = new THREE.SphereGeometry(1, 12, 8);
const bubbleCount = { 1: 3, 2: 5, 3: 7 };

function makeEffectMesh(geometry: THREE.BufferGeometry, color: number, depthTest = true) {
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color, depthTest, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
}

function disposeEffects(group: THREE.Group): void {
  group.removeFromParent();
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (object.geometry !== ringGeometry && object.geometry !== orbGeometry) object.geometry.dispose();
    object.material.dispose();
  });
}

function makeCannonAttack(scene: THREE.Scene, shots: readonly PreviewShot[], target: THREE.Vector3): PreviewAttack {
  const scale = 0.39;
  const group = new THREE.Group();
  group.scale.setScalar(scale);
  group.position.y = target.y - MAP_TILE_SURFACE_Y * scale;
  scene.add(group);
  const fx = new CannonAttackFx(group, previewBoard);
  const landing: GridPos = [target.x / scale, target.z / scale];
  const projectiles = shots.map(({ level, origins }) => {
    const muzzle = origins[0]!;
    const launch: GridPos = [muzzle.x / scale, muzzle.z / scale];
    const launchHeight = (muzzle.y - target.y) / scale;
    const dx = landing[0] - launch[0];
    const dz = landing[1] - launch[1];
    const rise = Math.hypot(dx, dz) * Math.tan(CANNON_LAUNCH_ANGLE_RAD);
    const flightSec = THREE.MathUtils.clamp(
      Math.sqrt(2 * Math.max(0, launchHeight + rise) / CANNON_ARC_GRAVITY), 0.36, 0.85,
    );
    const shot: CannonVisualProjectile = spawnCannonProjectile(launch, landing, level, `preview-${level}`);
    Object.assign(shot, {
      launch, flightSec, visualLaunchHeight: launchHeight,
      launchSpeedY: CANNON_ARC_GRAVITY * flightSec / 2 - launchHeight / flightSec,
      vgx: dx / flightSec, vgz: dz / flightSec,
    });
    return shot;
  });
  const latestImpact = Math.max(...projectiles.map((shot) => shot.flightSec));
  return {
    duration: latestImpact + CANNON_FIELD[3].durationSec + CANNON_FIELD_FADE_SEC,
    stillFrame: latestImpact + 0.28,
    update(age) {
      const flying: CannonVisualProjectile[] = [];
      let impact: CannonVisualProjectile | undefined;
      for (const shot of projectiles) {
        shot.timeAlive = age;
        if (age < shot.flightSec) flying.push(shot);
        // Levels are ordered. Keep the strongest field at the shared impact point.
        else impact = shot;
      }
      fx.sync(flying, impact ? [{ center: landing, level: impact.level, ageSec: age - impact.flightSec }] : []);
    },
    dispose() {
      fx.dispose();
      group.removeFromParent();
    },
  };
}

function makeVibrationAttack(scene: THREE.Scene, shots: readonly PreviewShot[]): PreviewAttack {
  const group = new THREE.Group();
  const scale = 0.58;
  group.scale.setScalar(scale);
  group.position.y = -MAP_TILE_SURFACE_Y * scale;
  scene.add(group);
  const ripples = new VibrationZoneRipples(group);
  for (const { center, level } of shots) {
    const radius = 0.66 * auraRadiusTiles("vibration_zone", level) / auraRadiusTiles("vibration_zone", 3);
    ripples.addEmitter(center.x / scale, center.z / scale, radius / scale);
  }
  ripples.commitEmitters();
  return {
    duration: 1.15, stillFrame: 0.31,
    update: (age) => { ripples.update(VIBRATION_GONG_STOMP_SEC + age); },
    dispose() {
      ripples.dispose();
      group.removeFromParent();
    },
  };
}

function makeInkAttack(scene: THREE.Scene, shots: readonly PreviewShot[]): PreviewAttack {
  const group = new THREE.Group();
  const rings = shots.map(({ center, level }) => {
    const ring = makeEffectMesh(ringGeometry, 0xa673ff);
    ring.position.copy(center);
    ring.position.y = 0.018;
    group.add(ring);
    return { ring, level };
  });
  scene.add(group);
  return {
    duration: 0.79, stillFrame: 0.16,
    update(age) {
      for (const { ring, level } of rings) {
        const fade = 1 - THREE.MathUtils.smoothstep(age, 0.04, 0.7);
        ring.scale.setScalar(0.15 + THREE.MathUtils.smoothstep(age, 0, 0.65) * (0.34 + level * 0.047));
        ring.material.opacity = fade * 0.86;
      }
    },
    dispose: () => disposeEffects(group),
  };
}

export function makePreviewAttack(
  scene: THREE.Scene,
  camera: THREE.Camera,
  type: DefenseTypeKey,
  shots: readonly PreviewShot[],
  target: THREE.Vector3 | null,
): PreviewAttack {
  if (type === "vibration_zone") return makeVibrationAttack(scene, shots);
  if (type === "ink_veil") return makeInkAttack(scene, shots);
  if (!target) throw new Error("A directed preview attack needs a target");
  if (type === "current_cannon") return makeCannonAttack(scene, shots, target);

  const group = new THREE.Group();
  const color = type === "arc_spine" ? COLORS.chainLightningPrimary : 0x81dcff;
  const animate: Array<(age: number) => void> = [];
  const flight = 0.46;

  for (const { origins, level } of shots) {
    if (type === "arc_spine") {
      const lightning = createArcSpineLightningLine([origins[0]!, target], color, COLORS.chainLightningBounce, 0.02 + level * 0.004);
      group.add(lightning);
      animate.push((age) => {
        lightning.material.uniforms.uTime!.value = age;
        lightning.material.uniforms.uFade!.value = 1 - THREE.MathUtils.smoothstep(age, 0.08, 0.54);
      });
    } else if (type === "tideheart_laser") {
      for (const origin of origins) {
        const beam = new TideheartLaserBeam(level);
        group.add(beam);
        animate.push((age) => {
          beam.update(origin, target, camera, age, 1 - THREE.MathUtils.smoothstep(age, 0.18, 0.68));
          if (beam.visible) beam.scale.y *= 0.36;
        });
      }
    } else {
      const count = bubbleCount[level];
      for (let index = 0; index < count; index++) {
        const from = origins[index % origins.length]!;
        const side = new THREE.Vector3(target.z - from.z, 0, from.x - target.x).normalize();
        const offset = (index - (count - 1) / 2) * 0.15;
        const projectile = makeEffectMesh(orbGeometry, color);
        group.add(projectile);
        animate.push((age) => {
          const fraction = (age - index * 0.018) / flight;
          projectile.visible = fraction >= 0 && fraction <= 1;
          if (!projectile.visible) return;
          const arc = Math.sin(fraction * Math.PI);
          projectile.position.lerpVectors(from, target, fraction).addScaledVector(side, arc * offset);
          projectile.position.y += arc * 0.08;
          projectile.scale.setScalar(0.036 + level * 0.009 + fraction * 0.016);
          projectile.material.opacity = 0.65;
        });
      }
    }
  }

  const impact = makeEffectMesh(ringGeometry, color, false);
  impact.position.copy(target);
  impact.renderOrder = 4;
  group.add(impact);
  scene.add(group);
  const impactTime = type === "bubble_shotgun" ? flight : 0;
  return {
    duration: 0.86,
    stillFrame: type === "bubble_shotgun" ? 0.54 : 0.16,
    update(age) {
      animate.forEach((update) => update(age));
      const impactAge = (age - impactTime) / 0.4;
      impact.visible = impactAge >= 0 && impactAge < 1;
      if (impact.visible) {
        impact.scale.setScalar(0.055 + impactAge * 0.32);
        impact.material.opacity = 0.85 * (1 - impactAge);
      }
    },
    dispose: () => disposeEffects(group),
  };
}
