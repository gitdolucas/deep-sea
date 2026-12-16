import * as THREE from "three";
import type { DefenseLevel } from "../game/types.js";
import { TideheartLaserBeam } from "./tideheart-laser-beam-fx.js";

function makeBlockIcon(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.arc(48, 48, 39, 0, Math.PI * 2);
  ctx.fillStyle = "#210c16";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(48, 48, 33, 0, Math.PI * 2);
  ctx.moveTo(25, 25);
  ctx.lineTo(71, 71);
  ctx.strokeStyle = "#ff5465";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Show where the tutorial shot would stop without firing a real attack. */
export class TutorialBlockedBeam {
  private readonly beam: TideheartLaserBeam;
  private readonly iconTexture = makeBlockIcon();
  private readonly icon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: this.iconTexture, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
  }));

  constructor(scene: THREE.Object3D, level: DefenseLevel) {
    this.beam = new TideheartLaserBeam(level, "blocked");
    this.beam.name = "tutorial-blocked-beam";
    // Keep the diagram visible even when the blocker faces away from the camera.
    this.beam.material.depthTest = false;
    this.beam.renderOrder = 9;
    this.icon.name = "tutorial-block-icon";
    this.icon.scale.setScalar(0.32);
    this.icon.renderOrder = 10;
    this.icon.visible = false;
    scene.add(this.beam, this.icon);
  }

  update(start: THREE.Vector3, impact: THREE.Vector3, camera: THREE.Camera, time: number): void {
    this.beam.update(start, impact, camera, time, 1);
    this.icon.position.copy(impact);
    this.icon.visible = true;
  }

  hide(): void {
    this.beam.visible = false;
    this.icon.visible = false;
  }

  dispose(): void {
    this.beam.dispose();
    this.icon.removeFromParent();
    this.icon.material.dispose();
    this.iconTexture.dispose();
  }
}
