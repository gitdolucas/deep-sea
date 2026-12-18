import * as THREE from "three";
import { EnemyController } from "../game/enemy-controller.js";
import type { MapDocument } from "../game/map-types.js";
import type { EnemyTypeKey } from "../game/types.js";
import { ActorSeeThrough, type SeeThroughTarget } from "./actor-see-through.js";
import { updateAbyssalColossusWalkSprite } from "./abyssal-colossus-sprite-textures.js";
import { MAP_TILE_SURFACE_Y, worldFromGrid } from "./board.js";
import type { CartoonOutline } from "./cartoon-outline.js";
import { faceEnemyModel, releaseEnemyModel, stepEnemyModelMotion } from "./enemy-models.js";
import type { EnemyVisualBuild } from "./enemy-visuals.js";
import { selectMapTileModel, type MapTileModels } from "./map-tile-models.js";
import { updateRazoreelWalkSprite } from "./razoreel-sprite-textures.js";

const PATH = { id: "occlusion-lane", waypoints: [[0, 2], [11, 2], [11, 1]] } as const;
const ENEMIES = [
  { type: "stoneclaw", armored: true },
  { type: "razoreel", armored: false },
  { type: "abyssal_colossus", armored: false },
  { type: "skeleton_corsair", armored: false },
  { type: "abyssal_captain", armored: false },
] as const;

const WALL_ROW = 3;
const WALL_CAP_CLEARANCE = 0.035;
const WALL_SECTIONS = [
  { start: 3, width: 3, height: 1 },
  { start: 8, width: 4, height: 2 },
] as const;
const WALK_SPEED = 1.05;

export const SEE_THROUGH_MAP_DOCUMENT: MapDocument = {
  id: "see-through-showcase",
  name: "See-through showcase",
  difficulty: "normal",
  gridSize: [13, 8],
  castle: { position: [11, 1], size: [1, 1], hp: 23 },
  spawnPoints: [{ id: "occlusion-spawn", position: PATH.waypoints[0], pathIds: [PATH.id] }],
  paths: [PATH],
  defenses: [
    { id: "occluded-arc", type: "arc_spine", position: [4, 1], level: 3, targetMode: "closest" },
    { id: "occluded-laser", type: "tideheart_laser", position: [8, 1], level: 3, targetMode: "closest" },
    { id: "visible-shotgun", type: "bubble_shotgun", position: [6, 4], level: 2, targetMode: "closest" },
  ],
  waves: [{
    wave: 1, prepTime: 0, isBoss: false,
    groups: ENEMIES.map(({ type, armored }) => ({
      enemyType: type, armored, spawnId: "occlusion-spawn", pathId: PATH.id,
      count: 1, interval: 2, delay: 0, hpMultiplier: 1, speedMultiplier: 1,
    })),
  }],
  decorations: [
    { type: "coral_reef", position: [0, 0, 5], rotation: 35, scale: 0.85, size: 2 },
    { type: "sunken_barrel_cluster", position: [11, 0, 5], rotation: 15, scale: 0.85, size: 2 },
    { type: "coral_branch", position: [6, 0, 0], rotation: 45, scale: 1 },
    { type: "rock_small", position: [1, 0, 1], rotation: 0, scale: 1 },
  ],
};

/** Focused live lane with the same wall art, actors and depth pass as the game. */
export class ActorSeeThroughPreview {
  enabled = true;
  paused = false;
  private elapsed = 0;
  private lastFrame?: number;
  private readonly walls = new THREE.Group();
  private readonly wallGeometries = new Set<THREE.BufferGeometry>();
  private readonly wallMaterials = new Set<THREE.Material>();
  private readonly mobs: { type: EnemyTypeKey; visual: EnemyVisualBuild; route: EnemyController; offset: number }[];
  private readonly effect: ActorSeeThrough;

  constructor(
    scene: THREE.Scene, wallModel: THREE.Group, tileModels: MapTileModels | undefined, outline: CartoonOutline,
    friendlies: readonly SeeThroughTarget[], createVisual: (type: EnemyTypeKey, armored: boolean) => EnemyVisualBuild,
  ) {
    this.buildWalls(wallModel, tileModels);
    scene.add(this.walls);
    this.mobs = ENEMIES.map(({ type, armored }, index) => {
      const route = new EnemyController({
        id: `see-through-${index}`, enemyType: type, pathId: PATH.id, waypoints: PATH.waypoints,
        pathProgress: 0, hp: 100, maxHp: 100, speedMultiplier: 1,
      });
      const visual = createVisual(type, armored);
      outline.apply(visual.root);
      scene.add(visual.root);
      return { type, visual, route, offset: (index + 0.5) * route.totalPathLength() / ENEMIES.length };
    });
    const targets = [...friendlies, ...this.mobs.map(({ visual }) => ({ root: visual.body }))];
    this.effect = new ActorSeeThrough(scene, () => this.enabled ? targets : [], outline);
  }

  private buildWalls(wallModel: THREE.Group, tileModels?: MapTileModels): void {
    const doc = SEE_THROUGH_MAP_DOCUMENT;
    const backingMaterial = new THREE.MeshStandardMaterial({ color: 0x34444b, roughness: 0.95 });
    this.wallMaterials.add(backingMaterial);
    wallModel.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      this.wallGeometries.add(part.geometry);
      for (const material of Array.isArray(part.material) ? part.material : [part.material]) this.wallMaterials.add(material);
    });

    for (const { start, width, height } of WALL_SECTIONS) {
      const base = worldFromGrid(start, WALL_ROW, doc, MAP_TILE_SURFACE_Y);
      const backingHeight = height - WALL_CAP_CLEARANCE;
      const geometry = new THREE.BoxGeometry(width - 0.12, backingHeight, 0.8);
      this.wallGeometries.add(geometry);
      const backing = new THREE.Mesh(geometry, backingMaterial);
      backing.position.set(base.x + (width - 1) / 2, base.y + backingHeight / 2, base.z);
      this.walls.add(backing);

      const addFace = (x: number, y: number, z: number, yaw: number) => {
        const face = wallModel.clone(true);
        face.position.set(x, y, z);
        face.rotation.y = yaw;
        this.walls.add(face);
      };
      for (let level = 0; level < height; level++) {
        for (let column = 0; column < width; column++) {
          addFace(base.x + column, base.y + level, base.z + 0.1, 0);
          addFace(base.x + column, base.y + level, base.z - 0.1, Math.PI);
        }
        addFace(base.x - 0.1, base.y + level, base.z, -Math.PI / 2);
        addFace(base.x + width - 0.9, base.y + level, base.z, Math.PI / 2);
      }

      if (!tileModels) continue;
      for (let column = 0; column < width; column++) {
        const tile = selectMapTileModel(tileModels, {
          surfaceKind: "sand", pathShape: null, pathNeighborOffsets: null, label: "sand",
        }, start + column, WALL_ROW);
        if (!tile) continue;
        const cap = new THREE.Group();
        cap.position.set(base.x + column, base.y + height + WALL_CAP_CLEARANCE - tile.model.surfaceY, base.z);
        cap.rotation.y = tile.yaw;
        for (const part of tile.model.floor) cap.add(new THREE.Mesh(part.geometry, part.material));
        this.walls.add(cap);
      }
    }
  }

  update(animationTime: number, camera: THREE.Camera): number {
    const dt = this.paused ? 0 : Math.min(0.1, Math.max(0, animationTime - (this.lastFrame ?? animationTime)));
    this.lastFrame = animationTime;
    this.elapsed += dt;
    for (const { visual, type, route, offset } of this.mobs) {
      const length = route.totalPathLength();
      const progress = (offset + this.elapsed * WALK_SPEED) % length / length;
      const [gx, gz] = route.getGridPosition(progress);
      const direction = route.getPathTangentGrid(progress);
      visual.root.position.copy(worldFromGrid(gx, gz, SEE_THROUGH_MAP_DOCUMENT, MAP_TILE_SURFACE_Y));
      if (visual.model) faceEnemyModel(visual.model, direction);
      if (visual.motion) stepEnemyModelMotion(visual.motion, dt * WALK_SPEED / visual.root.scale.x, dt, "walk");
      if (type === "razoreel") updateRazoreelWalkSprite(visual.spriteBillboard, direction, camera, this.elapsed);
      if (type === "abyssal_colossus") updateAbyssalColossusWalkSprite(visual.spriteBillboard, direction, camera, this.elapsed);
    }
    return this.elapsed;
  }

  dispose(): void {
    this.effect.dispose();
    this.walls.removeFromParent();
    for (const geometry of this.wallGeometries) geometry.dispose();
    for (const material of this.wallMaterials) material.dispose();
    for (const { visual } of this.mobs) {
      releaseEnemyModel(visual.model, visual.motion);
      visual.root.removeFromParent();
    }
  }
}
