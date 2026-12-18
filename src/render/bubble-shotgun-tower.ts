import * as THREE from "three";
import type { DefenseLevel, GridPos } from "../game/types.js";
import { cloneBubbleShotgun, type BubbleShotgunModel } from "./bubble-shotgun-models.js";

const MOTION = {
  turnRate: 6.5,
  inhaleRate: 4.5,
  recoilSec: 0.29,
  flashSec: 0.14,
  tiers: {
    1: { breath: 0.016, recoil: 0.088, orb: 0.062 },
    2: { breath: 0.019, recoil: 0.105, orb: 0.081 },
    3: { breath: 0.022, recoil: 0.128, orb: 0.094 },
  },
} as const;

/** The pedestal and yaw pivot are siblings. All motion beyond yaw lives inside the pivot. */
export class BubbleShotgunTower extends THREE.Group {
  private readonly aimPivot: THREE.Object3D;
  private readonly shell = new THREE.Group();
  private readonly pitchPivot = new THREE.Group();
  private readonly profile: (typeof MOTION.tiers)[DefenseLevel];
  private readonly muzzle: THREE.Object3D;
  private readonly left?: THREE.Object3D;
  private readonly right?: THREE.Object3D;
  private readonly pressure: THREE.Mesh<THREE.SphereGeometry, THREE.MeshPhongMaterial>[];
  private attackedAt = -Infinity;

  constructor(model: BubbleShotgunModel, level: DefenseLevel) {
    super();
    const scene = cloneBubbleShotgun(model);
    this.add(scene);
    this.aimPivot = scene.getObjectByName("BubbleAimPivot")!;
    this.muzzle = this.aimPivot.getObjectByName("BubbleMuzzle")!;
    this.left = this.aimPivot.getObjectByName("BubbleMuzzleLeft");
    this.right = this.aimPivot.getObjectByName("BubbleMuzzleRight");
    this.profile = MOTION.tiers[level];
    this.shell.name = "BubbleShellMotion";
    this.shell.add(...this.aimPivot.children);
    this.pitchPivot.name = "BubblePitchPivot";
    this.pitchPivot.add(this.shell);
    this.aimPivot.add(this.pitchPivot);
    const geometry = new THREE.SphereGeometry(1, 12, 8);
    this.pressure = [this.muzzle, this.left, this.right].flatMap((marker) => {
      if (!marker) return [];
      const material = new THREE.MeshPhongMaterial({
        color: 0x57dcff,
        emissive: 0x29dcff,
        specular: 0xe3fdff,
        shininess: 92,
        transparent: true,
        depthWrite: false,
      });
      const orb = new THREE.Mesh(geometry, material);
      orb.name = "Bubble pressure";
      orb.raycast = () => {};
      orb.visible = false;
      marker.add(orb);
      return [orb];
    });
  }

  aimAt(from: GridPos, to: GridPos, dt = Infinity, pitchRad = 0): void {
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    if (dx === 0 && dz === 0) return;
    const difference = Math.atan2(dx, dz) - this.aimPivot.rotation.y;
    const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    const step = MOTION.turnRate * dt;
    this.aimPivot.rotation.y += THREE.MathUtils.clamp(turn, -step, step);
    this.pitchPivot.rotation.x += THREE.MathUtils.clamp(-pitchRad - this.pitchPivot.rotation.x, -step, step);
  }

  updatePreviewIdle(now: number, yaw: number): void {
    this.aimPivot.rotation.y = yaw;
    this.pitchPivot.rotation.x = 0;
    this.updateMotion(now, 1);
  }

  /** Capture the world-space mouth positions once per shot so in-flight bubbles never follow the turret. */
  attack(now: number, from: GridPos, to: GridPos, pitchRad = 0): { center: THREE.Vector3; spread: THREE.Vector3[] } {
    this.aimAt(from, to, Infinity, pitchRad);
    this.attackedAt = now;
    this.updateMotion(now, 0);
    const center = this.muzzle.getWorldPosition(new THREE.Vector3());
    if (!this.left || !this.right) return { center, spread: [] };
    const left = this.left.getWorldPosition(new THREE.Vector3());
    const right = this.right.getWorldPosition(new THREE.Vector3());
    // The volley begins at the negative spread angle, on local +X.
    return { center, spread: [right, right, center, center, center, left, left] };
  }

  updateMotion(now: number, ready: number, attackedAt = this.attackedAt): void {
    const age = Math.max(0, now - attackedAt);
    const progress = Math.min(1, age / MOTION.recoilSec);
    const recoil = (1 - progress) ** 2 * Math.cos(progress * Math.PI * 1.55);
    const flash = (1 - Math.min(1, age / MOTION.flashSec)) ** 2;
    const charge = THREE.MathUtils.smoothstep(ready, 0.05, 1);
    const wave = Math.sin(now * MOTION.inhaleRate);
    const breath = wave * (0.4 + 0.6 * charge);

    this.shell.position.y = (1 + breath) * this.profile.breath * 0.5;
    this.shell.position.z = -recoil * this.profile.recoil;
    this.shell.rotation.x = breath * 0.033 - recoil * 0.19;
    this.shell.scale.set(1 + charge * 0.035, 1 + charge * 0.05 - recoil * 0.1, 1 + recoil * 0.05);

    this.pressure.forEach((orb, i) => {
      const pressure = charge ** (i === 0 ? 1 : 1.5);
      orb.visible = pressure > 0.035 || flash > 0.025;
      orb.position.z = -this.profile.orb * 0.6 + flash * this.profile.orb;
      orb.scale.setScalar(this.profile.orb * (0.25 + pressure * 0.68 + flash * 1.7) * (i === 0 ? 1 : 0.64));
      orb.material.opacity = Math.min(1, pressure * (0.57 + wave * 0.08) + flash * 0.9);
      orb.material.emissiveIntensity = 0.28 + pressure * 0.65 + flash * 1.35;
    });
  }
}
