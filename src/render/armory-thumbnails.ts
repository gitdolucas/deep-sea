import * as THREE from "three";
import { isHudMotionReduced } from "./hud-preferences.js";
import { ArcSpineTower } from "./arc-spine-tower.js";
import { BubbleShotgunTower } from "./bubble-shotgun-tower.js";
import { CurrentCannonTower } from "./current-cannon-tower.js";
import type { DefenseTowerVisual } from "./defense-tower-visuals.js";
import { TideheartLaserTower } from "./tideheart-laser-tower.js";
import { VibrationZoneTower } from "./vibration-zone-models.js";
import { VIBRATION_GONG_FIRST_APEX_SEC } from "./vibration-gong-timing.js";

const FRAME_SIZE = 256;
const FRAMES_PER_SECOND = 20;
const FRAME_PADDING = 1.2;
const CAMERA_POSITION = new THREE.Vector3(2.2, 1.45, 3.5);
const CAMERA_YAW = Math.atan2(CAMERA_POSITION.x, CAMERA_POSITION.z);
const PREVIEW_YAW_AMPLITUDE = THREE.MathUtils.degToRad(20);
const PREVIEW_HALF_TURN_SEC = 2;
const NAUTILUS_PROFILE_YAW = THREE.MathUtils.degToRad(30);

function previewYaw(time: number): number {
  return CAMERA_YAW + Math.cos(Math.PI * time / PREVIEW_HALF_TURN_SEC) * PREVIEW_YAW_AMPLITUDE;
}

function getIdleStep(tower: DefenseTowerVisual): ((time: number) => void) | undefined {
  if (tower instanceof ArcSpineTower) return (time) => tower.updateMotion(time, 1, false);
  if (tower instanceof BubbleShotgunTower) return (time) => tower.updatePreviewIdle(time, previewYaw(time));
  if (tower instanceof CurrentCannonTower) return (time) => tower.setPreviewYaw(previewYaw(time) + NAUTILUS_PROFILE_YAW);
  if (tower instanceof VibrationZoneTower) return (time) => tower.updateMotion(time);
  if (tower instanceof TideheartLaserTower) return (time) => tower.updateMotion(time, 0, 1);
}

function frameTower(tower: DefenseTowerVisual): THREE.OrthographicCamera {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.copy(CAMERA_POSITION);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  if (tower instanceof VibrationZoneTower) tower.updateMotion(VIBRATION_GONG_FIRST_APEX_SEC);
  tower.updateMatrixWorld(true);

  const bounds = new THREE.Box3();
  const meshBounds = new THREE.Box3();
  const modelView = new THREE.Matrix4();
  tower.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    modelView.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
    bounds.union(meshBounds.copy(geometry.boundingBox!).applyMatrix4(modelView));
  });
  if (tower instanceof VibrationZoneTower) tower.updateMotion(0);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const half = Math.max(size.x, size.y) * FRAME_PADDING / 2;
  camera.left = center.x - half;
  camera.right = center.x + half;
  camera.top = center.y + half;
  camera.bottom = center.y - half;
  camera.updateProjectionMatrix();
  return camera;
}

type Thumbnail = {
  host: HTMLElement;
  context: CanvasRenderingContext2D;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  tower: DefenseTowerVisual;
  stepIdle: (time: number) => void;
  lastFrame: number;
};

/** Renders all cards into one WebGL canvas and copies each tile into its card. */
export class ArmoryThumbnails {
  private readonly thumbnails: Thumbnail[] = [];
  private renderer?: THREE.WebGLRenderer | null;
  private readonly hover = window.matchMedia("(hover: hover)");

  mount(host: HTMLElement, tower: DefenseTowerVisual): boolean {
    const stepIdle = getIdleStep(tower);
    if (!stepIdle) return false;
    if (this.renderer === undefined) {
      try {
        this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        this.renderer.setScissorTest(true);
      } catch {
        this.renderer = null;
      }
    }
    if (!this.renderer) return false;

    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = FRAME_SIZE;
    const context = canvas.getContext("2d");
    if (!context) return false;

    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight(0xffedd7, 2.5);
    key.position.set(2, 4, 3);
    const rim = new THREE.DirectionalLight(0x99dbff, 1.8);
    rim.position.set(-3, 2, -3);
    scene.add(tower, key, rim, new THREE.HemisphereLight(0xe5f5ff, 0x667592, 1.9));
    stepIdle(0);
    const camera = frameTower(tower);
    this.thumbnails.push({ host, context, scene, camera, tower, stepIdle, lastFrame: -1 });
    return true;
  }

  render(elapsed: number, browsing: boolean): void {
    const renderer = this.renderer;
    if (!renderer || this.thumbnails.length === 0 || renderer.getContext().isContextLost()) return;
    const animate = browsing && !isHudMotionReduced();
    const focused = animate ? this.thumbnails.find(({ host }) => host.closest(".pick")?.matches(":focus-visible")) : undefined;
    const preview = focused ?? (animate && this.hover.matches
      ? this.thumbnails.find(({ host }) => host.closest(".pick")?.matches(":hover")) : undefined);
    const source = renderer.domElement;
    const width = this.thumbnails.length * FRAME_SIZE;
    if (source.width !== width) renderer.setSize(width, FRAME_SIZE, false);

    this.thumbnails.forEach((thumbnail, index) => {
      const time = thumbnail === preview ? elapsed : 0;
      const frame = Math.floor(time * FRAMES_PER_SECOND);
      if (thumbnail.lastFrame === frame) return;
      thumbnail.lastFrame = frame;
      const { host, context, scene, camera, stepIdle } = thumbnail;
      const x = index * FRAME_SIZE;
      stepIdle(time);
      renderer.setViewport(x, 0, FRAME_SIZE, FRAME_SIZE);
      renderer.setScissor(x, 0, FRAME_SIZE, FRAME_SIZE);
      renderer.render(scene, camera);
      context.clearRect(0, 0, FRAME_SIZE, FRAME_SIZE);
      context.drawImage(source, x, 0, FRAME_SIZE, FRAME_SIZE, 0, 0, FRAME_SIZE, FRAME_SIZE);
      if (context.canvas.parentElement !== host) host.replaceChildren(context.canvas);
    });
  }

  dispose(disposeTower: (tower: DefenseTowerVisual) => void): void {
    for (const { context, tower } of this.thumbnails) {
      context.canvas.remove();
      disposeTower(tower);
    }
    this.thumbnails.length = 0;
    this.renderer?.dispose();
    this.renderer?.forceContextLoss();
    this.renderer = null;
  }
}
