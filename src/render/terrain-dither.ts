import * as THREE from "three";
import { terrainBlocksSegment, terrainHeightAt, terrainHeightBounds } from "../game/map-terrain.js";
import type { MapDocument } from "../game/map-types.js";
import { MAP_TILE_SURFACE_Y, mapGridOrigin, type MapBoard } from "./board.js";

const HOVER_PADDING_PX = 26;
const FULL_REVEAL_PADDING_PX = 6;
const CLEAR_PADDING_PX = 3;
const DITHER_EDGE_PX = 9;
const DITHER_PIXEL_PX = 2.5;
const GROUND_CLEARANCE = 0.008;
const OCCLUSION_SAMPLE_INSET = 0.18;
const HOVER_SEARCH_TILES = 3;
const REVEAL_DAMPING = 20;
const REVEAL_EPSILON = 0.005;

const ditherShader = /* glsl */ `
  varying float terrainDitherHeight;
  uniform vec3 terrainDitherCircle;
  uniform vec4 terrainDitherParams;
  uniform float terrainDitherReveal;

  float terrainBayer2(vec2 pixel) {
    return 2.0 * pixel.x + 3.0 * pixel.y - 4.0 * pixel.x * pixel.y;
  }

  void maskTerrainDither() {
    if (gl_FragCoord.z >= terrainDitherParams.x || terrainDitherHeight <= terrainDitherParams.y) return;
    float radius = terrainDitherCircle.z * mix(0.55, 1.0, terrainDitherReveal);
    float distanceToEdge = length(gl_FragCoord.xy - terrainDitherCircle.xy) - radius;
    float coverage = terrainDitherReveal * (1.0 - smoothstep(0.0, terrainDitherParams.z, distanceToEdge));
    vec2 pixel = floor(gl_FragCoord.xy / terrainDitherParams.w);
    float threshold = (4.0 * terrainBayer2(mod(pixel, 2.0)) +
      terrainBayer2(mod(floor(pixel / 2.0), 2.0)) + 0.5) / 16.0;
    if (coverage > threshold) discard;
  }
`;

/** Cut away foreground terrain around an occluded hover target without changing picking or depth. */
export class TerrainDither {
  private readonly circle = { value: new THREE.Vector3() };
  private readonly params = { value: new THREE.Vector4(-1, 0, 1, 1) };
  private readonly reveal = { value: 0 };
  private readonly candidateCircle = new THREE.Vector3();
  private readonly candidateDepthFloor = new THREE.Vector2();
  private candidateTarget?: THREE.Object3D;
  private activeTarget?: THREE.Object3D;
  private candidateReveal = 0;
  private readonly materials = new Map<THREE.Material, THREE.Material>();
  private readonly meshes = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private readonly terrain: NonNullable<MapDocument["terrain"]>;
  private readonly origin: THREE.Vector3;
  private readonly highest: number;
  private readonly buffer = new THREE.Vector2();
  private readonly pointer = new THREE.Vector2();
  private readonly towardsCamera = new THREE.Vector3();
  private readonly bounds = new THREE.Box3();
  private readonly pixelMin = new THREE.Vector3();
  private readonly pixelMax = new THREE.Vector3();
  private readonly projectedCorners: THREE.Vector2[] = [];
  private cornerCount = 0;
  private readonly point = new THREE.Vector3();
  private readonly spriteScale = new THREE.Vector3();
  private readonly spritePosition = new THREE.Vector3();
  private readonly cameraRight = new THREE.Vector3();
  private readonly cameraUp = new THREE.Vector3();
  private pixelRatio = 1;
  private searchRadius = 0;
  private nearestDistance = Infinity;

  constructor(board: MapBoard, doc: MapDocument) {
    this.terrain = doc.terrain ?? [];
    this.origin = mapGridOrigin(doc);
    this.highest = terrainHeightBounds(this.terrain).max + MAP_TILE_SURFACE_Y;
    for (const child of board.root.children) {
      if (child === board.citadel.root) continue;
      child.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const before = obj.material;
        const after = Array.isArray(before) ? before.map((material) => this.wrapMaterial(material)) : this.wrapMaterial(before);
        this.meshes.set(obj, before);
        obj.material = after;
      });
    }
  }

  private wrapMaterial(source: THREE.Material): THREE.Material {
    if (!source.visible || !(source instanceof THREE.MeshStandardMaterial || source instanceof THREE.MeshBasicMaterial)) {
      return source;
    }
    const cached = this.materials.get(source);
    if (cached) return cached;
    const material = source.clone();
    const cacheKey = source.customProgramCacheKey();
    material.customProgramCacheKey = () => `${cacheKey}|terrain-dither`;
    material.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile.call(material, shader, renderer);
      shader.uniforms.terrainDitherCircle = this.circle;
      shader.uniforms.terrainDitherParams = this.params;
      shader.uniforms.terrainDitherReveal = this.reveal;
      shader.vertexShader = "varying float terrainDitherHeight;\n" + shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        terrainDitherHeight = cameraPosition.y + dot(viewMatrix[1].xyz, mvPosition.xyz);`,
      );
      shader.fragmentShader = ditherShader + shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nmaskTerrainDither();",
      );
    };
    this.materials.set(source, material);
    return material;
  }

  clear(): void {
    this.params.value.x = -1;
    this.reveal.value = 0;
    this.activeTarget = undefined;
  }

  beginFrame(renderer: THREE.WebGLRenderer, camera: THREE.OrthographicCamera, mouse: THREE.Vector2 | null): void {
    this.nearestDistance = Infinity;
    this.candidateTarget = undefined;
    if (!mouse) return;

    const rect = renderer.domElement.getBoundingClientRect();
    renderer.getDrawingBufferSize(this.buffer);
    this.pixelRatio = this.buffer.y / Math.max(1, rect.height);
    this.pointer.set(
      (mouse.x - rect.left) * this.buffer.x / Math.max(1, rect.width),
      (rect.bottom - mouse.y) * this.pixelRatio,
    );
    this.searchRadius = HOVER_SEARCH_TILES * this.buffer.y * camera.zoom / (camera.top - camera.bottom);
    camera.updateMatrixWorld();
    this.towardsCamera.setFromMatrixColumn(camera.matrixWorld, 2);
    this.cameraRight.setFromMatrixColumn(camera.matrixWorld, 0);
    this.cameraUp.setFromMatrixColumn(camera.matrixWorld, 1);
  }

  consider(
    camera: THREE.Camera,
    location: THREE.Vector3,
    parts: readonly THREE.Object3D[],
    followPlacement = false,
  ): void {
    if (!followPlacement) {
      this.projectToBuffer(this.point.copy(location), camera);
      if (Math.hypot(this.point.x - this.pointer.x, this.point.y - this.pointer.y) > this.searchRadius) return;
    }

    this.bounds.makeEmpty();
    this.pixelMin.setScalar(Infinity);
    this.pixelMax.setScalar(-Infinity);
    this.cornerCount = 0;
    for (const part of parts) {
      if (!part.visible) continue;
      part.updateWorldMatrix(true, false);
      // Skinned meshes refresh their bind transform in updateMatrixWorld.
      part.updateMatrixWorld(true);
      part.traverseVisible((obj) => {
        if (obj instanceof THREE.Mesh) this.projectMeshCorners(obj, camera);
        else if (obj instanceof THREE.Sprite) this.projectSpriteCorners(obj, camera);
      });
    }
    if (this.cornerCount === 0) return;
    const centerX = (this.pixelMin.x + this.pixelMax.x) / 2;
    const centerY = (this.pixelMin.y + this.pixelMax.y) / 2;
    const halfWidth = this.pixelMax.x - centerX;
    const halfHeight = this.pixelMax.y - centerY;
    const horizontalGap = Math.max(0, Math.abs(centerX - this.pointer.x) - halfWidth);
    const verticalGap = Math.max(0, Math.abs(centerY - this.pointer.y) - halfHeight);
    const gap = Math.hypot(horizontalGap, verticalGap) / this.pixelRatio;
    if (!followPlacement && gap >= HOVER_PADDING_PX) return;
    const distance = Math.hypot(centerX - this.pointer.x, centerY - this.pointer.y);
    if (distance >= this.nearestDistance || this.towardsCamera.y <= 0) return;

    const ground = this.groundAt(location.x, location.z);
    if (!this.isOccluded(ground)) return;
    this.nearestDistance = distance;
    let radiusSquared = 0;
    for (let i = 0; i < this.cornerCount; i++) {
      const { x, y } = this.projectedCorners[i]!;
      radiusSquared = Math.max(radiusSquared, (x - centerX) ** 2 + (y - centerY) ** 2);
    }
    this.candidateTarget = parts[0];
    this.candidateReveal = followPlacement ? 1 : 1 - THREE.MathUtils.smoothstep(gap, FULL_REVEAL_PADDING_PX, HOVER_PADDING_PX);
    this.candidateCircle.set(centerX, centerY, Math.sqrt(radiusSquared) + CLEAR_PADDING_PX * this.pixelRatio);
    this.candidateDepthFloor.set(this.pixelMax.z, ground + GROUND_CLEARANCE);
  }

  endFrame(dt: number): void {
    // Let the old circle close before moving to another target.
    this.activeTarget ??= this.candidateTarget;
    const followsTarget = this.candidateTarget !== undefined && this.activeTarget === this.candidateTarget;
    const targetReveal = followsTarget ? this.candidateReveal : 0;
    this.reveal.value = THREE.MathUtils.damp(this.reveal.value, targetReveal, REVEAL_DAMPING, Math.min(dt, 0.05));
    if (targetReveal === 0 && this.reveal.value < REVEAL_EPSILON) {
      this.clear();
    } else if (followsTarget) {
      this.circle.value.copy(this.candidateCircle);
      this.params.value.set(this.candidateDepthFloor.x, this.candidateDepthFloor.y,
        DITHER_EDGE_PX * this.pixelRatio, DITHER_PIXEL_PX * this.pixelRatio);
    }
  }

  private projectMeshCorners(mesh: THREE.Mesh, camera: THREE.Camera): void {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (!mesh.geometry.hasAttribute("position") || !materials.some((material) => material.visible && material.opacity > 0)) return;
    const shape = mesh instanceof THREE.SkinnedMesh || mesh instanceof THREE.InstancedMesh ? mesh : mesh.geometry;
    if (!shape.boundingBox) shape.computeBoundingBox();
    const box = shape.boundingBox;
    if (!box || box.isEmpty()) return;
    const { min, max } = box;
    // Project each local box before combining them, avoiding empty corners around the full tower.
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          this.point.set(x, y, z).applyMatrix4(mesh.matrixWorld);
          this.recordCorner(camera);
        }
      }
    }
  }

  private projectSpriteCorners(sprite: THREE.Sprite, camera: THREE.Camera): void {
    if (!sprite.material.visible || sprite.material.opacity <= 0) return;
    sprite.getWorldPosition(this.spritePosition);
    sprite.getWorldScale(this.spriteScale);
    const cos = Math.cos(sprite.material.rotation);
    const sin = Math.sin(sprite.material.rotation);
    for (const x of [-sprite.center.x, 1 - sprite.center.x]) {
      for (const y of [-sprite.center.y, 1 - sprite.center.y]) {
        const u = x * this.spriteScale.x;
        const v = y * this.spriteScale.y;
        this.point.copy(this.spritePosition).addScaledVector(this.cameraRight, u * cos - v * sin)
          .addScaledVector(this.cameraUp, u * sin + v * cos);
        this.recordCorner(camera);
      }
    }
  }

  private recordCorner(camera: THREE.Camera): void {
    this.bounds.expandByPoint(this.point);
    this.projectToBuffer(this.point, camera);
    this.pixelMin.min(this.point);
    this.pixelMax.max(this.point);
    const corner = this.projectedCorners[this.cornerCount] ??= new THREE.Vector2();
    corner.set(this.point.x, this.point.y);
    this.cornerCount++;
  }

  private projectToBuffer(point: THREE.Vector3, camera: THREE.Camera): void {
    point.project(camera);
    point.set((point.x + 1) * this.buffer.x / 2, (point.y + 1) * this.buffer.y / 2, (point.z + 1) / 2);
  }

  private groundAt(x: number, z: number): number {
    return MAP_TILE_SURFACE_Y + terrainHeightAt(this.terrain, [x + this.origin.x, z + this.origin.z]);
  }

  private isOccluded(ground: number): boolean {
    if (ground >= this.highest - GROUND_CLEARANCE) return false;
    const { min, max } = this.bounds;
    for (const u of [OCCLUSION_SAMPLE_INSET, 0.5, 1 - OCCLUSION_SAMPLE_INSET]) {
      const x = THREE.MathUtils.lerp(min.x, max.x, u);
      for (const v of [OCCLUSION_SAMPLE_INSET, 0.5, 1 - OCCLUSION_SAMPLE_INSET]) {
        const z = THREE.MathUtils.lerp(min.z, max.z, v);
        const y = Math.max(min.y + GROUND_CLEARANCE, this.groundAt(x, z) + GROUND_CLEARANCE);
        const travel = (this.highest + GROUND_CLEARANCE - y) / this.towardsCamera.y;
        if (travel <= 0) continue;
        const fromX = x + this.origin.x;
        const fromZ = z + this.origin.z;
        if (terrainBlocksSegment(this.terrain, [fromX, fromZ], y - MAP_TILE_SURFACE_Y, [
          fromX + travel * this.towardsCamera.x, fromZ + travel * this.towardsCamera.z,
        ], this.highest + GROUND_CLEARANCE - MAP_TILE_SURFACE_Y)) return true;
      }
    }
    return false;
  }

  dispose(): void {
    for (const [mesh, material] of this.meshes) mesh.material = material;
    for (const material of this.materials.values()) material.dispose();
    this.meshes.clear();
    this.materials.clear();
  }
}
