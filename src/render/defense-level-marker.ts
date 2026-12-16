import * as THREE from "three";
import type { DefenseLevel } from "../game/types.js";
import { MAP_TILE_SURFACE_Y } from "./board.js";
import { DEFENSE_LEVEL_MARKER as STYLE } from "./constants.js";
import { DEFENSE_TOWER_ANCHOR_Y } from "./defense-tower-visuals.js";

// Three immutable textures serve all defenses across missions.
const textures = new Map<DefenseLevel, THREE.CanvasTexture>();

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

/** Cell-mounted stone totem with a level panel that draws over defense geometry. */
export class DefenseLevelMarker extends THREE.Group {
  private readonly panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  constructor(private level: DefenseLevel) {
    super();
    this.name = "Defense level totem";
    this.renderOrder = STYLE.renderOrder;
    this.position.set(STYLE.offsetX, MAP_TILE_SURFACE_Y - DEFENSE_TOWER_ANCHOR_Y, STYLE.offsetZ);

    const stone = new THREE.Mesh(
      createStoneGeometry(),
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        flatShading: true,
        roughness: 1,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(STYLE.panel.width, STYLE.panel.height),
      new THREE.MeshBasicMaterial({
        map: textureForLevel(level),
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        toneMapped: false,
      }),
    );
    this.panel.rotation.x = STYLE.pitch;
    this.panel.position.y = STYLE.stone.crownY + STYLE.panel.surfaceOffset;
    this.panel.renderOrder = 1;
    this.add(stone, this.panel);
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
