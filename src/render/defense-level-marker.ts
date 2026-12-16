import * as THREE from "three";
import type { DefenseLevel } from "../game/types.js";
import { MAP_TILE_SURFACE_Y } from "./board.js";
import { DEFENSE_LEVEL_MARKER as STYLE } from "./constants.js";
import { DEFENSE_TOWER_ANCHOR_Y } from "./defense-tower-visuals.js";

// Three immutable textures serve all defenses across missions.
const textures = new Map<DefenseLevel, THREE.CanvasTexture>();
const lastStencilRef = new WeakMap<THREE.WebGLRenderer, number>();
const markerRenderOrder = 1;
const actorRenderOrder = 2;
type TowerDraw = {
  part: THREE.Object3D;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  group: THREE.GeometryGroup;
};

/** Draw solid actors after markers, so the markers cannot cover their silhouettes. */
export function prioritizeActorOverLevelMarkers(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    const materials = Array.isArray(part.material) ? part.material : [part.material];
    if (materials.some((material) => !material.transparent)) {
      part.renderOrder = Math.max(part.renderOrder, actorRenderOrder);
    }
  });
}

function nextStencilRef(renderer: THREE.WebGLRenderer): number {
  const previous = lastStencilRef.get(renderer) ?? 0;
  const next = previous === 255 ? 1 : previous + 1;
  if (previous === 255) renderer.clearStencil();
  lastStencilRef.set(renderer, next);
  return next;
}

/** Mark only the tower pixels that survived the opaque scene's depth test. */
function drawTowerMask(
  renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
  draws: readonly TowerDraw[], ref: number,
): void {
  for (const { part, geometry, material, group } of draws) {
    const { colorWrite, depthFunc, stencilWrite, stencilFunc, stencilRef, stencilZPass } = material;
    try {
      Object.assign(material, {
        colorWrite: false, depthWrite: false, depthFunc: THREE.EqualDepth,
        stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, stencilRef: ref,
        stencilZPass: THREE.ReplaceStencilOp,
      });
      renderer.renderBufferDirect(camera, scene, geometry, material, part, group);
    } finally {
      Object.assign(material, { colorWrite, depthWrite: true, depthFunc, stencilWrite, stencilFunc, stencilRef, stencilZPass });
    }
  }
}

function textureForLevel(level: DefenseLevel): THREE.CanvasTexture {
  const cached = textures.get(level);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = 144;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.beginPath();
  ctx.roundRect(2, 2, 140, 60, 13);
  ctx.fillStyle = STYLE.plate;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = STYLE.edge;
  ctx.stroke();

  for (let index = 0; index < 3; index++) {
    ctx.beginPath();
    ctx.roundRect(13 + index * 41, 11.5, 36, 41, 6);
    ctx.fillStyle = index < level ? STYLE.lit : STYLE.unlit;
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textures.set(level, texture);
  return texture;
}

function createStoneGeometry(): THREE.ExtrudeGeometry {
  const { width, depth, crownY, cornerCut, bevelWidth, bevelHeightRatio, footColor, crownColor } = STYLE.stone;
  const halfWidth = width / 2 - bevelWidth;
  const halfDepth = depth / 2 - bevelWidth;
  const wideCut = cornerCut * 1.6;
  const shape = new THREE.Shape()
    .moveTo(-halfWidth + wideCut, -halfDepth)
    .lineTo(halfWidth - cornerCut, -halfDepth)
    .lineTo(halfWidth, -halfDepth + cornerCut)
    .lineTo(halfWidth, halfDepth - wideCut)
    .lineTo(halfWidth - wideCut, halfDepth)
    .lineTo(-halfWidth + cornerCut, halfDepth)
    .lineTo(-halfWidth, halfDepth - cornerCut)
    .lineTo(-halfWidth, -halfDepth + wideCut)
    .closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelSize: bevelWidth,
    bevelThickness: bevelHeightRatio,
    bevelSegments: 1,
  }).rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute("position");
  const colors = new THREE.Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
  const foot = new THREE.Color(footColor);
  const crown = new THREE.Color(crownColor);
  const shade = new THREE.Color();
  const slope = Math.tan(STYLE.pitch);

  for (let i = 0; i < positions.count; i++) {
    // Keep the foot level and slope the top to meet the inset panel.
    const heightRatio = (positions.getY(i) + bevelHeightRatio) / (1 + 2 * bevelHeightRatio);
    positions.setY(i, heightRatio * (crownY + positions.getZ(i) * slope));
    shade.lerpColors(foot, crown, heightRatio);
    colors.setXYZ(i, shade.r, shade.g, shade.b);
  }
  geometry.setAttribute("color", colors);
  geometry.computeVertexNormals();
  return geometry;
}

/** Cell-mounted stone totem with an inset level panel. */
export class DefenseLevelMarker extends THREE.Group {
  private readonly stone: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshStandardMaterial>;
  private readonly panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly towerDraws: TowerDraw[] = [];
  private towerRenderFrame = -1;

  constructor(private level: DefenseLevel, tower: THREE.Object3D) {
    super();
    this.name = "Defense level totem";
    this.position.set(STYLE.offsetX, MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y, STYLE.offsetZ);
    this.setTower(tower);

    this.stone = new THREE.Mesh(
      createStoneGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 1,
        depthWrite: false,
      }),
    );
    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(STYLE.panel.width, STYLE.panel.height),
      new THREE.MeshBasicMaterial({
        map: textureForLevel(level),
        alphaTest: 0.5,
        alphaToCoverage: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    this.panel.rotation.x = STYLE.pitch;
    this.panel.position.y = STYLE.stone.crownY + STYLE.panel.surfaceOffset;
    this.stone.renderOrder = markerRenderOrder;
    this.panel.renderOrder = markerRenderOrder;
    this.add(this.stone, this.panel);

    // Run the owner-only redraw after opaque actors and before transparent bars and attacks.
    this.stone.geometry.computeBoundingSphere();
    const passGeometry = new THREE.BufferGeometry();
    passGeometry.boundingSphere = this.stone.geometry.boundingSphere!.clone();
    const pass = new THREE.Mesh(passGeometry, new THREE.MeshBasicMaterial({ transparent: true }));
    pass.onBeforeRender = (renderer, scene, camera) => this.drawOverTower(renderer, scene, camera);
    const beforeEffects = new THREE.Group();
    beforeEffects.renderOrder = -Infinity;
    beforeEffects.add(pass);
    this.add(beforeEffects);
  }

  setTower(tower: THREE.Object3D): void {
    this.towerDraws.length = 0;
    this.towerRenderFrame = -1;
    prioritizeActorOverLevelMarkers(tower);
    if (tower instanceof THREE.Sprite) {
      // Cutout fallback sprites participate in the same depth and stencil passes as models.
      tower.renderOrder = actorRenderOrder;
      tower.material.transparent = false;
      tower.material.alphaToCoverage = true;
      tower.material.depthWrite = true;
      tower.material.needsUpdate = true;
    }
    tower.traverse((part) => {
      if (!(part instanceof THREE.Mesh || part instanceof THREE.Sprite)) return;
      const afterRender = part.onAfterRender;
      part.onAfterRender = (renderer, scene, camera, geometry, material, group) => {
        afterRender.call(part, renderer, scene, camera, geometry, material, group);
        if (material.transparent || !material.depthTest || !material.depthWrite) return;
        if (this.towerRenderFrame !== renderer.info.render.frame) {
          this.towerDraws.length = 0;
          this.towerRenderFrame = renderer.info.render.frame;
        }
        // Three passes a geometry draw group here, despite the callback's Object3D.Group type.
        this.towerDraws.push({ part, geometry, material, group: group as unknown as THREE.GeometryGroup });
      };
    });
  }

  private drawOverTower(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.towerRenderFrame !== renderer.info.render.frame) return;
    const ref = nextStencilRef(renderer);
    drawTowerMask(renderer, scene, camera, this.towerDraws, ref);
    for (const part of [this.stone, this.panel]) {
      const { material } = part;
      try {
        Object.assign(material, {
          depthTest: false, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: ref,
        });
        renderer.renderBufferDirect(camera, scene, part.geometry, material, part, null!);
      } finally {
        Object.assign(material, { depthTest: true, stencilWrite: false });
      }
    }
  }

  setLevel(level: DefenseLevel): void {
    if (this.level === level) return;
    this.panel.material.map = textureForLevel(level);
    this.level = level;
  }

  getBottomPosition(target: THREE.Vector3): THREE.Vector3 {
    return this.panel.localToWorld(target.set(0, -STYLE.panel.height / 2, 0));
  }
}
