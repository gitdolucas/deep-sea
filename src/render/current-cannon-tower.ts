import * as THREE from "three";
import type { GridPos } from "../game/types.js";
import type { CurrentCannonModel } from "./current-cannon-models.js";

const TURN_RATE = 8;

/** The model's pedestal stays fixed while its shell and elevated muzzle yaw together. */
export class CurrentCannonTower extends THREE.Group {
  private readonly aimPivot: THREE.Object3D;

  constructor(model: CurrentCannonModel) {
    super();
    const scene = model.scene.clone();
    const materials = new Map<THREE.Material, THREE.Material>();
    function cloneMaterial(material: THREE.Material): THREE.Material {
      let copy = materials.get(material);
      if (!copy) {
        copy = material.clone();
        materials.set(material, copy);
      }
      return copy;
    }
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      part.material = Array.isArray(part.material)
        ? part.material.map(cloneMaterial)
        : cloneMaterial(part.material);
    });
    this.add(scene);
    this.aimPivot = scene.getObjectByName("CurrentAimPivot")!;
  }

  aimAt(from: GridPos, aim: GridPos, dt = Infinity): void {
    const dx = aim[0] - from[0];
    const dz = aim[1] - from[1];
    if (dx === 0 && dz === 0) return;
    const turn = Math.atan2(dx, dz) - this.aimPivot.rotation.y;
    const shortest = Math.atan2(Math.sin(turn), Math.cos(turn));
    const step = TURN_RATE * dt;
    this.aimPivot.rotation.y += THREE.MathUtils.clamp(shortest, -step, step);
  }

  setPreviewYaw(yaw: number): void {
    this.aimPivot.rotation.y = yaw;
  }
}
