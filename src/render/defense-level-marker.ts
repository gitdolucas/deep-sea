import * as THREE from "three";
import type { DefenseLevel } from "../game/types.js";
import { MAP_TILE_SURFACE_Y } from "./board.js";
import { DEFENSE_LEVEL_MARKER as STYLE } from "./constants.js";
import { DEFENSE_TOWER_ANCHOR_Y } from "./defense-tower-visuals.js";
import type { CartoonOutline } from "./cartoon-outline.js";

type LevelTextures = {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
};
const textures = new Map<DefenseLevel, LevelTextures>();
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
  draws: readonly TowerDraw[], ref: number, outline?: CartoonOutline,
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
    if (part instanceof THREE.Mesh) outline?.maskVisibleHull(renderer, scene, camera, part, material, group, ref);
  }
}

function texturesForLevel(level: DefenseLevel): LevelTextures {
  const cached = textures.get(level);
  if (cached) return cached;

  const canvasWidth = 192;
  const canvasHeight = 128;
  const plateWidth = canvasWidth * STYLE.panel.width / STYLE.stone.width;
  const plateHeight = canvasHeight * STYLE.panel.height * Math.cos(STYLE.pitch) / STYLE.stone.depth;

  function paintPlate(emissive: boolean): THREE.CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = emissive ? "#000" : "#fff";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);
    ctx.translate((canvasWidth - plateWidth) / 2, (canvasHeight - plateHeight) / 2);
    ctx.scale(plateWidth / 144, plateHeight / 64);
    ctx.beginPath();
    ctx.roundRect(2, 2, 140, 60, 13);
    ctx.fillStyle = emissive ? STYLE.plate : "#000";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = emissive ? STYLE.edge : "#000";
    ctx.stroke();

    if (emissive) {
      for (let index = 0; index < 3; index++) {
        ctx.beginPath();
        ctx.roundRect(13 + index * 41, 11.5, 36, 41, 6);
        ctx.fillStyle = index < level ? STYLE.lit[index]! : STYLE.unlit;
        ctx.fill();
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  const levelTextures = { map: paintPlate(false), emissiveMap: paintPlate(true) };
  textures.set(level, levelTextures);
  return levelTextures;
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
  const uv = geometry.getAttribute("uv");
  const colors = new THREE.Float32BufferAttribute(new Float32Array(positions.count * 3), 3);
  const foot = new THREE.Color(footColor);
  const crown = new THREE.Color(crownColor);
  const shade = new THREE.Color();
  const slope = Math.tan(STYLE.pitch);

  const top = 1 + bevelHeightRatio;
  for (let face = 0; face < positions.count; face += 3) {
    const isCrown = positions.getY(face) >= top - 1e-6 &&
      positions.getY(face + 1) >= top - 1e-6 && positions.getY(face + 2) >= top - 1e-6;
    for (let i = face; i < face + 3; i++) {
      const x = positions.getX(i);
      const z = positions.getZ(i);
      const heightRatio = (positions.getY(i) + bevelHeightRatio) / (1 + 2 * bevelHeightRatio);
      positions.setY(i, heightRatio * (crownY + z * slope));
      shade.lerpColors(foot, crown, heightRatio);
      colors.setXYZ(i, shade.r, shade.g, shade.b);
      // Only the crown uses the panel artwork. The side UVs sample the neutral margin.
      uv.setXY(i, isCrown ? 0.5 + x / width : 0.02, isCrown ? 0.5 - z / depth : 0.02);
    }
  }
  geometry.setAttribute("color", colors);
  geometry.computeVertexNormals();
  return geometry;
}

/** Cell-mounted stone totem with its level display painted on the crown. */
export class DefenseLevelMarker extends THREE.Group {
  private readonly stone: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshStandardMaterial>;
  private readonly panelAnchor = new THREE.Object3D();
  private readonly towerDraws: TowerDraw[] = [];
  private towerRenderFrame = -1;
  private viewYaw = 0;

  constructor(private level: DefenseLevel, tower: THREE.Object3D, private readonly outline?: CartoonOutline) {
    super();
    this.name = "Defense level totem";
    this.position.set(STYLE.offsetX, MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y, STYLE.offsetZ);
    this.setTower(tower);

    const { map, emissiveMap } = texturesForLevel(level);
    this.stone = new THREE.Mesh(
      createStoneGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 1,
        depthWrite: false,
        emissive: 0xffffff,
        map,
        emissiveMap,
      }),
    );
    this.panelAnchor.rotation.x = STYLE.pitch;
    this.panelAnchor.position.y = STYLE.stone.crownY + STYLE.panel.surfaceOffset;
    this.stone.renderOrder = markerRenderOrder;
    this.add(this.stone, this.panelAnchor);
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
      if (part instanceof THREE.Mesh && part.userData.behindDefenseLevelMarker) {
        const beforeRender = part.onBeforeRender;
        const afterRender = part.onAfterRender;
        let restore: Partial<THREE.Material> | undefined;
        part.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
          beforeRender.call(part, renderer, scene, camera, geometry, material, group);
          this.markGroundEffectExclusion(renderer, scene, camera);
          restore = {
            stencilWrite: material.stencilWrite, stencilRef: material.stencilRef,
            stencilFunc: material.stencilFunc, stencilZPass: material.stencilZPass,
            stencilZFail: material.stencilZFail, stencilFail: material.stencilFail,
          };
          Object.assign(material, {
            stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc,
            stencilZPass: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
          });
        };
        part.onAfterRender = (renderer, scene, camera, geometry, material, group) => {
          if (restore) Object.assign(material, restore);
          afterRender.call(part, renderer, scene, camera, geometry, material, group);
        };
        return;
      }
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

  /** Exclude only this marker from its owner's transparent ground effects. */
  private markGroundEffectExclusion(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    renderer.clearStencil();
    const stone = this.stone;
    stone.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, stone.matrixWorld);
    stone.normalMatrix.getNormalMatrix(stone.modelViewMatrix);
    const material = stone.material;
    const restore = {
      colorWrite: material.colorWrite, depthWrite: material.depthWrite, depthTest: material.depthTest,
      stencilWrite: material.stencilWrite, stencilRef: material.stencilRef, stencilFunc: material.stencilFunc,
      stencilZPass: material.stencilZPass, stencilZFail: material.stencilZFail, stencilFail: material.stencilFail,
    };
    try {
      Object.assign(material, {
        colorWrite: false, depthWrite: false, depthTest: false,
        stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
      });
      renderer.renderBufferDirect(camera, scene, stone.geometry, material, stone, null!);
    } finally {
      Object.assign(material, restore);
    }
  }

  private drawOverTower(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.towerRenderFrame !== renderer.info.render.frame) return;
    const ref = nextStencilRef(renderer);
    drawTowerMask(renderer, scene, camera, this.towerDraws, ref, this.outline);
    const part = this.stone;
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

  setLevel(level: DefenseLevel): void {
    if (this.level === level) return;
    this.level = level;
    const { map, emissiveMap } = texturesForLevel(level);
    Object.assign(this.stone.material, { map, emissiveMap });
  }

  setViewYaw(yaw: number): void {
    if (Math.abs(yaw - this.viewYaw) < 1e-6) return;
    this.viewYaw = yaw;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    this.position.x = STYLE.offsetX * cos + STYLE.offsetZ * sin;
    this.position.z = -STYLE.offsetX * sin + STYLE.offsetZ * cos;
    this.rotation.y = yaw;
  }

  /** Exclude this defense's marker from its own see-through effect. */
  getSeeThroughMask(): THREE.Mesh { return this.stone; }

  getCenterPosition(target: THREE.Vector3): THREE.Vector3 {
    return this.panelAnchor.getWorldPosition(target);
  }

  getBottomPosition(target: THREE.Vector3): THREE.Vector3 {
    return this.panelAnchor.localToWorld(target.set(0, -STYLE.panel.height / 2, 0));
  }
}
