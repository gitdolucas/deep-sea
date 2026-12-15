import * as THREE from "three";
import type { DefenseLevel } from "../game/types.js";
import {
  TIDEHEART_EMITTERS,
  TIDEHEART_GIMBALS,
  TIDEHEART_PIVOT,
  type TideheartLaserModel,
} from "./tideheart-laser-models.js";

const MOTION = {
  idleRate: 1.7,
  turnRate: 11,
  recoilSec: 0.079,
  flashSec: 0.058,
  tiers: {
    1: { sway: 0.055, recoil: 0.038, flash: 1.05 },
    2: { sway: 0.072, recoil: 0.049, flash: 1.32 },
    3: { sway: 0.088, recoil: 0.061, flash: 1.64 },
  },
} as const;

type EmissivePart = {
  material: THREE.MeshStandardMaterial;
  intensity: number;
  head: boolean;
};

/** The bronze stand stays planted. The orbiting parts carry their own emitter markers. */
export class TideheartLaserTower extends THREE.Group {
  private readonly head: THREE.Object3D;
  private readonly headHeight: number;
  private readonly gimbals: THREE.Object3D[];
  private readonly emitters: THREE.Object3D[];
  private readonly emissiveParts: EmissivePart[] = [];
  private readonly profile: (typeof MOTION.tiers)[DefenseLevel];
  private readonly emitterYaw: number;
  private readonly aimOrigin = new THREE.Vector3();
  private aimYaw = 0;
  private targetYaw = 0;
  private attackedAt = -Infinity;
  private ready = 1;
  private selected = false;

  constructor(model: TideheartLaserModel, level: DefenseLevel) {
    super();
    const scene = model.scene.clone();
    this.add(scene);
    this.head = scene.getObjectByName(TIDEHEART_PIVOT)!;
    this.headHeight = this.head.position.y;
    this.emitters = TIDEHEART_EMITTERS.slice(0, level).map((name) => this.head.getObjectByName(name)!);
    this.gimbals = TIDEHEART_GIMBALS.flatMap((name) => this.head.getObjectByName(name) ?? []);
    this.profile = MOTION.tiers[level];
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(
      this.emitters[0]!.getWorldQuaternion(new THREE.Quaternion()),
    );
    this.emitterYaw = Math.atan2(forward.x, forward.z);
    const cloneMaterial = (source: THREE.Material, head: boolean) => {
      const material = source.clone();
      if (material instanceof THREE.MeshStandardMaterial) {
        this.emissiveParts.push({ material, intensity: material.emissiveIntensity, head });
      }
      return material;
    };
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const head = obj.name !== "TideheartBase";
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((material) => cloneMaterial(material, head))
        : cloneMaterial(obj.material, head);
    });
  }

  aimAt(target: THREE.Vector3, snap = false): void {
    const direction = this.head.getWorldPosition(this.aimOrigin);
    const dx = target.x - direction.x;
    const dz = target.z - direction.z;
    if (dx === 0 && dz === 0) return;
    this.targetYaw = Math.atan2(dx, dz) - this.emitterYaw;
    if (snap) this.aimYaw = this.targetYaw;
  }

  attack(now: number, target: THREE.Vector3): void {
    this.aimAt(target, now - this.attackedAt > 2 * MOTION.recoilSec);
    this.attackedAt = now;
    this.updateMotion(now, 0, this.ready, this.selected);
  }

  writeEmitterPosition(index: number, out: THREE.Vector3): void {
    this.emitters[index]!.getWorldPosition(out);
  }

  updateMotion(now: number, dt: number, ready: number, selected = false, age = now - this.attackedAt): void {
    this.ready = ready;
    this.selected = selected;
    const charge = THREE.MathUtils.smoothstep(ready, 0, 1);
    const recoil = (1 - Math.min(1, age / MOTION.recoilSec)) ** 2;
    const flash = (1 - Math.min(1, age / MOTION.flashSec)) ** 2;
    const phase = now * MOTION.idleRate + (this.parent?.position.x ?? 0) * 0.71;
    const wave = Math.sin(phase);
    const turn = this.targetYaw - this.aimYaw;
    this.aimYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-MOTION.turnRate * dt));

    this.head.rotation.set(
      wave * this.profile.sway * 0.6 - recoil * this.profile.recoil,
      this.aimYaw + Math.cos(phase * 0.7) * this.profile.sway,
      Math.cos(phase) * this.profile.sway * 0.44,
    );
    this.head.position.y = this.headHeight + wave * 0.006 - recoil * 0.009;

    for (const [index, gimbal] of this.gimbals.entries()) {
      const swing = phase + index * Math.PI;
      gimbal.rotation.set(
        Math.cos(swing) * 0.11 - recoil * this.profile.recoil,
        index === 1 ? -now * 0.63 : Math.sin(swing) * (0.17 + 0.13 * charge),
        index === 0 && this.gimbals.length === 2 ? now * 0.52 : Math.sin(swing) * 0.12,
      );
    }

    for (const { material, intensity, head } of this.emissiveParts) {
      const pulse = 0.64 + wave * 0.09 + charge * (head ? 0.43 : 0.67);
      material.emissiveIntensity = intensity * pulse +
        flash * this.profile.flash * (head ? 1 : 0.35) + (selected ? 0.16 : 0);
    }
  }
}
