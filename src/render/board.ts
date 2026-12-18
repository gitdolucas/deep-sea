import * as THREE from "three";
import type { MapDocument, TerrainRegion } from "../game/map-types.js";
import { regionHeightAt, terrainHeightAt, terrainHeightBounds, terrainRegionAt } from "../game/map-terrain.js";
import { makeRampTop, makeTerrainKit, makeTerrainWalls } from "./terrain-visuals.js";
import {
  classifyMapCellSurface,
  createMapCellSurfaceContext,
  mapCellTopTextureKey,
  pathNeighborOffsetsTextureKey,
  type MapCellSurface,
  type MapCellSurfaceKind,
} from "../game/map-cell-surface.js";
import { pathCellExitOffsets, type PathCellVisualKind } from "../game/path-cells.js";
import type { GridPos } from "../game/types.js";
import {
  COLORS,
  MAP_BOARD_BORDER_WIDTH,
  MAP_SAND_BORDER,
  MAP_TILE_TOP_UV,
  WORLD_GROUND_GRID_EXTENT,
  VIBRATION_TILE_SHAKE,
  campaignAtmosphereFor,
} from "./constants.js";
import { createCellTopCapTexture, createLabelSpriteTexture, type CellTopCapOptions } from "./cell-surface-visuals.js";
import { buildCitadelVisual, type CitadelModels, type CitadelVisual } from "./citadel-models.js";
import { createMapSandBorder, createMapSandFoundation } from "./map-sand-border.js";
import { createMapStoneBorder } from "./map-stone-border.js";
import { selectMapTileModel, type MapTileModels, type MapTilePart } from "./map-tile-models.js";
import { SPAWN_SHAFT_DEPTH } from "./spawn-shaft.js";
import { applyTerrainHeightTint } from "./terrain-height-tint.js";

export type SlotPick = { mesh: THREE.Mesh; gx: number; gz: number };

export type BuildMapBoardOptions = {
  /** When true, floating sprites show {@link MapCellSurface.label} per tile (debug). */
  showCellLabels?: boolean;
  tileModels?: MapTileModels;
  citadelModels?: CitadelModels;
  animateTiles?: boolean;
};

type ModelTile = {
  cell: THREE.Mesh;
  floor: readonly MapTilePart[];
  offsetY: number;
  yaw: number;
  introVisual?: THREE.Group;
  instances?: { batch: THREE.InstancedMesh; index: number }[];
};

type TileSeam = { x: number; z: number; a: number; b: number; acrossX: boolean; baseY: number };

export type MapBoard = {
  root: THREE.Group;
  cells: SlotPick[];
  terrainWalls?: THREE.Mesh;
  citadel: CitadelVisual;
  settleTileIntro(cell: THREE.Object3D): void;
  finishTileIntro(): void;
  updateTileShake(sample?: (x: number, z: number) => number): void;
  disposeTileVisuals(): void;
};

function gridXZ(gw: number, gd: number): THREE.Vector3 {
  return new THREE.Vector3((gw - 1) / 2, 0, (gd - 1) / 2);
}

/** Grid → world XY shift (same origin as {@link buildMapBoard}). */
export function mapGridOrigin(doc: MapDocument): THREE.Vector3 {
  const [gw, gd] = doc.gridSize;
  return gridXZ(gw, gd);
}

/**
 * Square span for the scene ground grid: same 1-unit spacing and origin as {@link buildMapBoard}
 * (`size === divisions` ⇒ Three.js `step = 1`), but at least {@link WORLD_GROUND_GRID_EXTENT} so
 * the grid covers the full world floor while the map uses only a subset of tiles.
 */
export function worldGroundGridSpan(doc: MapDocument): number {
  const [gw, gd] = doc.gridSize;
  return Math.max(Math.max(gw, gd) + MAP_BOARD_BORDER_WIDTH * 2, WORLD_GROUND_GRID_EXTENT);
}

export function createMapGroundGrid(doc: MapDocument): THREE.GridHelper {
  const span = worldGroundGridSpan(doc);
  const grid = new THREE.GridHelper(span, span, COLORS.gridMajor, COLORS.gridMinor);
  grid.position.y = MAP_SAND_SURFACE_Y - 0.02 + terrainHeightBounds(doc.terrain).min;
  grid.material.depthWrite = false;
  return grid;
}

/**
 * Largest map axis in world units (1 tile = 1 unit), for sizing distance-based effects like fog.
 */
export function mapGridMaxAxisWorld(doc: MapDocument): number {
  const [gw, gd] = doc.gridSize;
  return Math.max(gw, gd);
}

/** Scale fog with the board so its playable area stays visible. */
export function createMapGroundFog(doc: MapDocument): THREE.Fog {
  const span = mapGridMaxAxisWorld(doc);
  const atmosphere = campaignAtmosphereFor(doc.difficulty);
  if (atmosphere) {
    return new THREE.Fog(
      atmosphere.fogColor,
      span * atmosphere.fogNearScale,
      span * atmosphere.fogFarScale,
    );
  }
  const far = span * 5;
  const near = Math.max(0.1, far * 0.28);
  return new THREE.Fog(new THREE.Color(COLORS.background), near, far);
}

// Full grid pitch keeps fallback cells and authored GLB edges flush.
const CELL_BOX = new THREE.BoxGeometry(1, 0.055, 1);
const TOP_CAP_OFFSET = 0.002;
const TOP_PLANE = new THREE.PlaneGeometry(1, 1);
const PILLAR_TOP = (() => {
  const geometry = TOP_PLANE.clone();
  const uv = geometry.getAttribute("uv");
  const { min, maxU, maxV } = MAP_TILE_TOP_UV;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, THREE.MathUtils.lerp(min, maxU, uv.getX(i)),
      THREE.MathUtils.lerp(maxV, min, uv.getY(i)));
  }
  return geometry;
})();
export const MAP_TILE_SURFACE_Y = CELL_BOX.parameters.height + TOP_CAP_OFFSET;
export const MAP_SAND_SURFACE_Y = MAP_TILE_SURFACE_Y - MAP_SAND_BORDER.drop;
const TILE_SEAM_CLEARANCE = 0.002;
const PICK_ONLY_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });

const SPAWN_WALL = (() => {
  const geometry = new THREE.BoxGeometry(1, SPAWN_SHAFT_DEPTH, 1);
  // Only the four sides: the bottom would overlap the murk plane.
  const index = geometry.getIndex()!;
  const sides = [0, 1, 4, 5].flatMap((face) => Array.from({ length: 6 }, (_, i) => index.getX(face * 6 + i)));
  geometry.setIndex(sides);
  geometry.clearGroups();
  return geometry;
})();
const SPAWN_WALL_MATERIAL = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    void main() {
      float edge = min(min(vUv.x, 1.0 - vUv.x), vUv.y);
      float border = 1.0 - smoothstep(.025, .045, edge);
      gl_FragColor = vec4(mix(vec3(18.0, 22.0, 24.0) / 255.0, vec3(0.0), border), 1.0);
    }
  `,
});
const SPAWN_MURK = new THREE.ShaderMaterial({
  depthWrite: true,
  uniforms: { time: { value: 0 }, borderOnly: { value: false } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform float time;
    uniform bool borderOnly;
    float noise(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float smoothNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(noise(i), noise(i+vec2(1.,0.)), f.x), mix(noise(i+vec2(0.,1.)), noise(i+vec2(1.)), f.x), f.y);
    }
    void main() {
      vec2 p = vUv * 5.0;
      float fog = smoothNoise(p + vec2(time * .10, -time * .07)) * .65
        + smoothNoise(p * 2.1 + vec2(-time * .13, time * .09)) * .35;
      float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
      if (borderOnly && edge > .18) discard;
      float glow = exp(-edge * 12.0);
      float line = 1.0 - smoothstep(.025, .045, edge);
      if (borderOnly) {
        gl_FragColor = vec4(vec3(1.0, .24, .25), clamp(line + glow * .55, 0.0, 1.0));
        return;
      }
      vec3 color = mix(vec3(18.0, 22.0, 24.0) / 255.0, vec3(.24, .055, .065), smoothstep(.35, .82, fog) * .72);
      color = mix(color, vec3(0.0), line);
      gl_FragColor = vec4(color, 1.0);
    }
  `,
});

const SPAWN_FOG = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { time: { value: 0 }, phase: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    varying vec2 vUv;
    uniform float time;
    uniform float phase;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
      return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x), mix(hash(i+vec2(0.,1.)), hash(i+vec2(1.)), f.x), f.y);
    }
    void main() {
      vec2 p = vUv * 4.0 + vec2(time * .07, -time * .045) + phase;
      float cloud = noise(p) * .7 + noise(p * 2.1 - time * .05) * .3;
      float fade = smoothstep(0.0, .12, min(min(vUv.x, 1.0-vUv.x), min(vUv.y, 1.0-vUv.y)));
      gl_FragColor = vec4(mix(vec3(.07, .045, .05), vec3(.4, .12, .13), cloud), smoothstep(.3, .75, cloud) * .20 * fade);
    }
  `,
});


const CELL_MATERIALS: Record<
  PathCellVisualKind | "empty",
  THREE.MeshStandardMaterial
> = {
  empty: new THREE.MeshStandardMaterial({
    color: COLORS.cellEmpty,
    roughness: 0.88,
    metalness: 0.05,
  }),
  straight: new THREE.MeshStandardMaterial({
    color: COLORS.pathCellStraight,
    roughness: 0.82,
    metalness: 0.06,
  }),
  corner: new THREE.MeshStandardMaterial({
    color: COLORS.pathCellCorner,
    roughness: 0.75,
    metalness: 0.06,
    emissive: new THREE.Color(COLORS.pathCellCorner),
    emissiveIntensity: 0.06,
  }),
  end: new THREE.MeshStandardMaterial({
    color: COLORS.pathCellEnd,
    roughness: 0.8,
    metalness: 0.05,
    emissive: new THREE.Color(COLORS.pathCellEnd),
    emissiveIntensity: 0.06,
  }),
  tee: new THREE.MeshStandardMaterial({
    color: COLORS.pathCellJunction,
    roughness: 0.75,
    metalness: 0.06,
    emissive: new THREE.Color(COLORS.pathCellJunction),
    emissiveIntensity: 0.05,
  }),
  cross: new THREE.MeshStandardMaterial({
    color: COLORS.pathCellJunction,
    roughness: 0.75,
    metalness: 0.06,
    emissive: new THREE.Color(COLORS.pathCellJunction),
    emissiveIntensity: 0.05,
  }),
};

const SIDE_MATERIALS: Record<MapCellSurfaceKind, THREE.MeshStandardMaterial> =
  {
    sand: new THREE.MeshStandardMaterial({
      color: COLORS.cellSand,
      roughness: 0.88,
      metalness: 0.05,
    }),
    path: CELL_MATERIALS.straight, // unused fallback; path uses shape below
    decoration: new THREE.MeshStandardMaterial({
      color: 0x3a2858,
      roughness: 0.88,
      metalness: 0.05,
    }),
    castle: new THREE.MeshStandardMaterial({
      color: COLORS.castle,
      roughness: 0.68,
      metalness: 0.06,
    }),
    spawn: new THREE.MeshStandardMaterial({
      color: COLORS.spawn,
      roughness: 0.92,
      metalness: 0.04,
    }),
  };

function sideMaterialForSurface(surface: MapCellSurface): THREE.MeshStandardMaterial {
  if (surface.surfaceKind === "path") {
    const k = surface.pathShape ?? "straight";
    return CELL_MATERIALS[k];
  }
  return SIDE_MATERIALS[surface.surfaceKind];
}

export type PathCellMaterialKey = PathCellVisualKind | "empty";

/**
 * One floor tile mesh matching production board styling (for galleries / tooling).
 * Origin at cell center; Y matches {@link buildMapBoard} cells.
 */
export function createPathCellMesh(kind: PathCellMaterialKey): THREE.Mesh {
  const matKey = kind in CELL_MATERIALS ? kind : "empty";
  const cell = new THREE.Mesh(CELL_BOX, CELL_MATERIALS[matKey]);
  const y = CELL_BOX.parameters.height / 2;
  cell.position.y = y;
  cell.userData.kind = "grid_cell";
  return cell;
}

/**
 * Builds grid cells (raycast targets), spawn portal(s), castle. Towers may be placed on any off-path cell.
 */
export function buildMapBoard(
  doc: MapDocument,
  options?: BuildMapBoardOptions,
): MapBoard {
  const showCellLabels = options?.showCellLabels ?? false;
  const root = new THREE.Group();
  const [gw, gd] = doc.gridSize;
  const origin = gridXZ(gw, gd);
  const sandBorder = createMapSandBorder(doc, MAP_SAND_SURFACE_Y);
  const foundationY = MAP_TILE_SURFACE_Y + terrainHeightBounds(doc.terrain).min - VIBRATION_TILE_SHAKE.amplitude - 0.02;
  const sandFoundation = createMapSandFoundation(doc, foundationY, sandBorder.material);
  sandFoundation.visible = !options?.animateTiles;
  const stoneBorder = createMapStoneBorder(doc.gridSize, MAP_TILE_SURFACE_Y, options?.tileModels);
  root.add(sandBorder, sandFoundation, stoneBorder);
  const terrainKit = makeTerrainKit(doc, MAP_TILE_SURFACE_Y, options?.tileModels);
  const terrainWalls = terrainKit?.terrainWalls ?? (doc.terrain?.length
    ? makeTerrainWalls(doc.terrain, doc.gridSize, MAP_TILE_SURFACE_Y)
    : undefined);
  if (terrainWalls) root.add(terrainWalls);
  if (terrainKit) root.add(terrainKit.root);
  const rampTops = new Map<TerrainRegion, THREE.PlaneGeometry>();

  const surfaceCtx = createMapCellSurfaceContext(doc);
  const topTextureCache = new Set<THREE.CanvasTexture>();
  const topMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
  const labelTextureCache = new Map<string, THREE.CanvasTexture>();
  const labelSpriteMaterialCache = new Map<string, THREE.SpriteMaterial>();
  const pillarSand = options?.tileModels?.get("sand-a")?.floor.find(({ material }) => material.map)?.material.map;
  const pillarTopMaterial = pillarSand && doc.terrain?.some(({ rock }) => rock)
    ? new THREE.MeshStandardMaterial({ map: pillarSand, roughness: 0.94 })
    : undefined;

  const topMaterialFor = (
    surface: MapCellSurface,
    options?: CellTopCapOptions,
  ): THREE.MeshStandardMaterial => {
    const { rampPath, pathArt, routeExits } = options ?? {};
    const routeKey = rampPath ? `:ramp-path:${pathArt?.texture.uuid ?? ""}:${pathArt?.yaw ?? 0}` : "";
    const arrowKey = routeExits?.length ? `:exits:${pathNeighborOffsetsTextureKey(routeExits)}` : "";
    const key = mapCellTopTextureKey(surface) + routeKey + arrowKey;
    let mat = topMaterialCache.get(key);
    if (!mat) {
      const map = createCellTopCapTexture(surface, options);
      topTextureCache.add(map);
      mat = new THREE.MeshStandardMaterial({
        map,
        roughness: 0.82,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      topMaterialCache.set(key, mat);
    }
    return mat;
  };

  const labelTextureFor = (label: string): THREE.CanvasTexture => {
    let tex = labelTextureCache.get(label);
    if (!tex) {
      tex = createLabelSpriteTexture(label);
      labelTextureCache.set(label, tex);
    }
    return tex;
  };

  const labelMaterialFor = (label: string): THREE.SpriteMaterial => {
    let mat = labelSpriteMaterialCache.get(label);
    if (!mat) {
      mat = new THREE.SpriteMaterial({
        map: labelTextureFor(label),
        transparent: true,
        depthWrite: false,
      });
      labelSpriteMaterialCache.set(label, mat);
    }
    return mat;
  };

  const halfLift = CELL_BOX.parameters.height / 2;
  const cells: SlotPick[] = [];
  const fixedTiles = new Set<THREE.Mesh>();
  const baseYs: number[] = [];
  const modelTiles = new Map<THREE.Object3D, ModelTile>();
  for (let gx = 0; gx < gw; gx++) {
    for (let gz = 0; gz < gd; gz++) {
      const surface = classifyMapCellSurface(surfaceCtx, gx, gz);
      const floor = surface.surfaceKind === "castle" ? { ...surface, surfaceKind: "sand" as const } : surface;
      const spawn = floor.surfaceKind === "spawn";
      const terrain = terrainRegionAt(doc.terrain, [gx, gz]);
      const height = terrain ? regionHeightAt(terrain, gx, gz) : 0;
      const ramp = terrain?.slope ? terrain : undefined;
      const rampHasModel = ramp && terrainKit?.rampRegions.has(ramp);
      const rampPath = Boolean(ramp) && floor.surfaceKind === "path";
      const rock = terrain?.rock;
      const art = !spawn && (!ramp || rampPath) && !rock && options?.tileModels && selectMapTileModel(options.tileModels, floor, gx, gz);
      let geometry: THREE.BufferGeometry = CELL_BOX;
      let material = art || spawn ? PICK_ONLY_MATERIAL : sideMaterialForSurface(floor);
      if (ramp) {
        let top = rampTops.get(ramp);
        if (!top) {
          top = makeRampTop(ramp);
          rampTops.set(ramp, top);
        }
        geometry = top;
        if (rampPath) {
          const texture = art ? art.model.floor.find(({ material }) => material.map)?.material.map : undefined;
          const pathArt = art && texture ? { texture, yaw: art.yaw } : undefined;
          const routeExits = floor.pathShape === "cross" ? pathCellExitOffsets(doc.paths, [gx, gz]) : undefined;
          material = topMaterialFor(floor, { rampPath, pathArt, routeExits });
        } else {
          material = rampHasModel ? PICK_ONLY_MATERIAL : topMaterialFor(floor);
        }
      }
      const cell = new THREE.Mesh(geometry, material);
      cell.position.set(gx - origin.x, height + (ramp ? MAP_TILE_SURFACE_Y : halfLift), gz - origin.z);
      cell.userData.kind = "grid_cell";
      cell.userData.gx = gx;
      cell.userData.gz = gz;
      baseYs.push(cell.position.y);
      if (ramp) fixedTiles.add(cell);

      if (art && !ramp) {
        // Bury the thicker bases so both variants share the walking and building plane.
        const offsetY = MAP_TILE_SURFACE_Y - art.model.surfaceY - halfLift;
        const tile: ModelTile = { cell, floor: art.model.floor, offsetY, yaw: art.yaw };
        if (options?.animateTiles) {
          const visual = new THREE.Group();
          visual.position.y = offsetY;
          visual.rotation.y = art.yaw;
          for (const part of tile.floor) visual.add(new THREE.Mesh(part.geometry, part.material));
          tile.introVisual = visual;
          cell.add(visual);
        }
        modelTiles.set(cell, tile);
      } else if (!ramp) {
        const pillarArt = rock && pillarTopMaterial;
        const topCap = new THREE.Mesh(spawn ? TOP_PLANE : pillarArt ? PILLAR_TOP : TOP_PLANE, spawn ? SPAWN_MURK : pillarArt || topMaterialFor(floor));
        if (spawn) topCap.onBeforeRender = () => { SPAWN_MURK.uniforms.time.value = performance.now() / 1000; };
        topCap.name = "cell_top_cap";
        topCap.rotation.x = -Math.PI / 2;
        topCap.position.y = halfLift + TOP_CAP_OFFSET - (spawn ? SPAWN_SHAFT_DEPTH : 0);
        topCap.raycast = () => {};
        cell.add(topCap);

        if (spawn) {
          const wall = new THREE.Mesh(SPAWN_WALL, SPAWN_WALL_MATERIAL);
          wall.position.y = halfLift + TOP_CAP_OFFSET - SPAWN_SHAFT_DEPTH / 2;
          wall.raycast = () => {};
          const rimMaterial = SPAWN_MURK.clone();
          rimMaterial.uniforms.borderOnly.value = true;
          rimMaterial.transparent = true;
          rimMaterial.depthWrite = false;
          const rim = new THREE.Mesh(TOP_PLANE, rimMaterial);
          rim.rotation.x = -Math.PI / 2;
          rim.position.y = halfLift + TOP_CAP_OFFSET + 0.003;
          rim.raycast = () => {};
          rim.onBeforeRender = () => { rimMaterial.uniforms.time.value = performance.now() / 1000; };
          cell.add(wall, rim);
          for (let layer = 0; layer < 10; layer++) {
            const fogMaterial = SPAWN_FOG.clone();
            fogMaterial.uniforms.phase.value = layer * 3.7;
            const fog = new THREE.Mesh(TOP_PLANE, fogMaterial);
            fog.name = "spawn_bottom_fog";
            fog.rotation.x = -Math.PI / 2;
            fog.position.y = topCap.position.y + 0.035 + layer * 0.12;
            fog.raycast = () => {};
            fog.onBeforeRender = () => { fogMaterial.uniforms.time.value = performance.now() / 1000; };
            cell.add(fog);
          }
        }
      }

      if (showCellLabels) {
        const sprite = new THREE.Sprite(labelMaterialFor(surface.label));
        sprite.name = "cell_label";
        sprite.position.y = halfLift + 0.11;
        sprite.scale.set(0.45, 0.105, 1);
        sprite.raycast = () => {};
        cell.add(sprite);
      }

      root.add(cell);
      cells.push({ mesh: cell, gx, gz });
    }
  }

  const [cx, cz] = doc.castle.position;
  const citadel = buildCitadelVisual(doc, options?.citadelModels);
  citadel.root.position.set(cx - origin.x, terrainHeightAt(doc.terrain, [cx, cz]), cz - origin.z);
  root.add(citadel.root);

  const batches = new THREE.Group();
  batches.name = "map_tile_models";
  const capacities = new Map<MapTilePart, number>();
  for (const tile of modelTiles.values()) {
    for (const part of tile.floor) {
      capacities.set(part, (capacities.get(part) ?? 0) + 1);
    }
  }
  const instances = new Map<MapTilePart, THREE.InstancedMesh>();
  for (const [part, capacity] of capacities) {
    const batch = new THREE.InstancedMesh(part.geometry, part.material, capacity);
    batch.count = 0;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batches.add(batch);
    instances.set(part, batch);
  }
  if (instances.size > 0) root.add(batches);
  const tileMatrix = new THREE.Matrix4();
  const shakingCells = new Set<THREE.Mesh>();
  const tileOffsets = new Float64Array(cells.length);
  const seams: TileSeam[] = [];
  function addSeam(x: number, z: number, a: number, b: number, acrossX: boolean): void {
    const cellA = cells[a]?.mesh;
    const cellB = cells[b]?.mesh;
    if ((cellA && fixedTiles.has(cellA)) || (cellB && fixedTiles.has(cellB))) return;
    const heightA = cellA ? baseYs[a]! - halfLift : 0;
    const heightB = cellB ? baseYs[b]! - halfLift : 0;
    if (heightA !== heightB) return;
    seams.push({ x, z, a, b, acrossX, baseY: MAP_TILE_SURFACE_Y + heightA });
  }
  for (const { mesh, gx, gz } of cells) {
    const index = gx * gd + gz;
    const { x, z } = mesh.position;
    addSeam(x + 0.5, z, index, gx + 1 < gw ? index + gd : -1, true);
    addSeam(x, z + 0.5, index, gz + 1 < gd ? index + 1 : -1, false);
    if (gx === 0) addSeam(x - 0.5, z, -1, index, true);
    if (gz === 0) addSeam(x, z - 0.5, -1, index, false);
  }

  // Only the exposed height difference needs sediment. One face per seam avoids coplanar walls.
  const tileEdges = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: campaignAtmosphereFor(doc.difficulty)?.innerSand ?? MAP_SAND_BORDER.innerColor, side: THREE.DoubleSide }),
    seams.length,
  );
  tileEdges.name = "map_tile_edges";
  tileEdges.count = 0;
  tileEdges.visible = false;
  tileEdges.frustumCulled = false;
  tileEdges.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  tileEdges.raycast = () => {};
  root.add(tileEdges);
  const seamScale = new THREE.Vector3(1, 1, 1);

  function updateTileEdges(): void {
    let count = 0;
    for (const seam of seams) {
      const a = tileOffsets[seam.a] ?? 0;
      const b = tileOffsets[seam.b] ?? 0;
      const difference = a - b;
      if (Math.abs(difference) < TILE_SEAM_CLEARANCE / 2) continue;

      const height = Math.abs(difference) + TILE_SEAM_CLEARANCE;
      const towardLower = Math.sign(difference) * TILE_SEAM_CLEARANCE;
      seamScale.y = height;
      tileMatrix.makeRotationY(seam.acrossX ? Math.PI / 2 : 0).scale(seamScale).setPosition(
        seam.x + (seam.acrossX ? towardLower : 0),
        seam.baseY + Math.max(a, b) - height / 2,
        seam.z + (seam.acrossX ? 0 : towardLower),
      );
      tileEdges.setMatrixAt(count++, tileMatrix);
    }
    tileEdges.count = count;
    tileEdges.visible = count > 0;
    if (count > 0) {
      tileEdges.instanceMatrix.addUpdateRange(0, count * 16);
      tileEdges.instanceMatrix.needsUpdate = true;
    }
  }

  function disposeIntroVisual(tile: ModelTile): void {
    tile.introVisual?.children.forEach((child, i) => {
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      // The intro animates material clones. Leave the asset cache alone.
      if (mesh.material !== tile.floor[i]?.material) mesh.material.dispose();
    });
    tile.introVisual?.removeFromParent();
    tile.introVisual = undefined;
  }

  function writeTileMatrix(tile: ModelTile, offset: number): void {
    if (!tile.instances) return;
    tileMatrix.makeRotationY(tile.yaw).setPosition(
      tile.cell.position.x, tile.cell.position.y + tile.offsetY + offset, tile.cell.position.z,
    );
    for (const { batch, index } of tile.instances) {
      batch.setMatrixAt(index, tileMatrix);
      batch.instanceMatrix.addUpdateRange(index * 16, 16);
      batch.instanceMatrix.needsUpdate = true;
    }
  }

  function settleTileIntro(cell: THREE.Object3D): void {
    const tile = modelTiles.get(cell);
    if (!tile || tile.instances) return;
    tile.instances = tile.floor.map((part) => {
      const batch = instances.get(part)!;
      return { batch, index: batch.count++ };
    });
    writeTileMatrix(tile, 0);
    disposeIntroVisual(tile);
  }

  function finishTileIntro(): void {
    for (const cell of modelTiles.keys()) settleTileIntro(cell);
    sandFoundation.visible = true;
  }

  function setCellShake(cell: THREE.Mesh, offset: number): void {
    const tile = modelTiles.get(cell);
    if (tile) writeTileMatrix(tile, offset);
    else cell.position.y = baseYs[(cell.userData.gx as number) * gd + (cell.userData.gz as number)]! + offset;
    tileOffsets[(cell.userData.gx as number) * gd + (cell.userData.gz as number)] = offset;
  }

  function updateTileShake(sample?: (x: number, z: number) => number): void {
    if (!sample) {
      for (const cell of shakingCells) setCellShake(cell, 0);
      shakingCells.clear();
      tileEdges.count = 0;
      tileEdges.visible = false;
      return;
    }
    for (const { mesh } of cells) {
      if (fixedTiles.has(mesh)) continue;
      const offset = sample(mesh.position.x, mesh.position.z);
      if (offset !== 0) {
        setCellShake(mesh, offset);
        shakingCells.add(mesh);
      } else if (shakingCells.delete(mesh)) {
        setCellShake(mesh, 0);
      }
    }
    updateTileEdges();
  }

  function disposeTileVisuals(): void {
    disposeHeightTint?.();
    tileEdges.removeFromParent();
    tileEdges.geometry.dispose();
    tileEdges.material.dispose();
    tileEdges.dispose();
    sandFoundation.removeFromParent();
    sandFoundation.geometry.dispose();
    sandBorder.removeFromParent();
    sandBorder.geometry.dispose();
    sandBorder.material.dispose();
    for (const stoneBatch of stoneBorder.children) (stoneBatch as THREE.InstancedMesh).dispose();
    stoneBorder.removeFromParent();
    for (const tile of modelTiles.values()) disposeIntroVisual(tile);
    modelTiles.clear();
    shakingCells.clear();
    for (const batch of instances.values()) batch.dispose();
    instances.clear();
    batches.clear();
    batches.removeFromParent();
    terrainWalls?.removeFromParent();
    terrainWalls?.geometry.dispose();
    terrainWalls?.material.dispose();
    terrainKit?.root.removeFromParent();
    terrainKit?.root.traverse((piece) => {
      if (piece instanceof THREE.Mesh) piece.geometry.dispose();
    });
    for (const material of terrainKit?.rampMaterials ?? []) material.dispose();
    for (const top of rampTops.values()) top.dispose();
    pillarTopMaterial?.dispose();
    for (const mat of topMaterialCache.values()) mat.dispose();
    for (const tex of topTextureCache.values()) tex.dispose();
    for (const mat of labelSpriteMaterialCache.values()) mat.dispose();
    for (const tex of labelTextureCache.values()) tex.dispose();
  }

  if (!options?.animateTiles) finishTileIntro();
  const disposeHeightTint = doc.terrain?.length ? applyTerrainHeightTint(
    root.children.filter((child) => child !== sandBorder && child !== sandFoundation && child !== tileEdges && child !== stoneBorder && child !== citadel.root),
    MAP_TILE_SURFACE_Y,
  ) : undefined;
  return { root, cells, citadel, terrainWalls, settleTileIntro, finishTileIntro, updateTileShake, disposeTileVisuals };
}

export function worldFromGrid(
  gx: number,
  gz: number,
  doc: MapDocument,
  y: number,
): THREE.Vector3 {
  const [gw, gd] = doc.gridSize;
  const origin = gridXZ(gw, gd);
  return new THREE.Vector3(gx - origin.x, y + terrainHeightAt(doc.terrain, [gx, gz]), gz - origin.z);
}
