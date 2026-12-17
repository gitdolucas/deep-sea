import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { MapCellSurface } from "../game/map-cell-surface.js";
import { pathNeighborOffsetsTextureKey } from "../game/map-cell-surface.js";
import { decorationSide } from "../game/map-decorations.js";
import type { DecorationDefinition, DecorationTypeKey } from "../game/map-types.js";
import type { GridPos } from "../game/types.js";

const urls = import.meta.glob<string>("../../assets/map-tiles/*.glb", {
  eager: true,
  query: "?url",
  import: "default",
});
const terrainUrls = import.meta.glob<string>("../../assets/map-tiles/terrain-kit/*.glb", {
  eager: true,
  query: "?url",
  import: "default",
});
const MAP_TILE_DOWNLOAD_TIMEOUT_MS = 10_000;

export type MapTilePart = {
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
};

type MapTileModel = {
  floor: readonly MapTilePart[];
  props: readonly MapTilePart[];
  surfaceY: number;
  ventMouthY?: number;
  pathRotations: ReadonlyMap<string, number>;
};

export type MapTileModels = ReadonlyMap<string, MapTileModel>;

const loads = new Map<string, Promise<MapTileModel | undefined>>();
const embeddedDecorations: Partial<Record<DecorationTypeKey, string>> = {
  coral_branch: "decoration-a",
  anemone: "decoration-b",
};

function largePropModelName(decoration: DecorationDefinition): string | undefined {
  const side = decorationSide(decoration);
  if (side > 1) return `prop-${decoration.type}-${side}x${side}`;
}

function pathRotations(connections: readonly string[]): Map<string, number> {
  let offsets: GridPos[] = connections.map((value) => {
    const [x, z] = value.split(",").map(Number);
    return [x!, z!];
  });
  const rotations = new Map<string, number>();
  for (let turn = 0; turn < 4; turn++) {
    const key = pathNeighborOffsetsTextureKey(offsets);
    if (!rotations.has(key)) rotations.set(key, turn * Math.PI / 2);
    // Three.js right-handed rotation about +Y.
    offsets = offsets.map(([x, z]) => [z, -x]);
  }
  return rotations;
}

function readModel(scene: THREE.Group, terrain: boolean): MapTileModel {
  const source = scene.children[0];
  const surfaceY: unknown = terrain ? 0 : source?.userData.surfaceY;
  if (terrain && (source?.userData.gridWidth !== 1 || source.userData.rise !== 1)) {
    throw new Error("Terrain GLB must be one tile wide and one level high");
  }
  const ventMouthY: unknown = source?.userData.ventMouthY;
  const propOnly = typeof source?.userData.decorationType === "string";
  if (typeof surfaceY !== "number" || !Number.isFinite(surfaceY) || surfaceY < 0) {
    throw new Error("Missing map tile surface height");
  }

  scene.updateMatrixWorld(true);
  const floor: MapTilePart[] = [];
  const props: MapTilePart[] = [];
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !(obj.material instanceof THREE.MeshStandardMaterial)) return;

    const geometry = obj.geometry.applyMatrix4(obj.matrixWorld);
    geometry.userData.sharedMapTileModel = true;
    const part = { geometry, material: obj.material };
    // Decoration GLBs have a textured base and separate vertex-colored ornaments.
    if (propOnly || (source.userData.tileType === "decoration" && !part.material.map)) props.push(part);
    else floor.push(part);
  });
  if ((propOnly ? props : floor).length === 0) throw new Error("Missing map tile geometry");

  return {
    floor,
    props,
    surfaceY,
    ventMouthY: typeof ventMouthY === "number" && Number.isFinite(ventMouthY) ? ventMouthY : undefined,
    pathRotations: pathRotations(source.userData.connectionsXZ ?? []),
  };
}

async function loadMapTileModel(url: string, terrain: boolean): Promise<MapTileModel> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MAP_TILE_DOWNLOAD_TIMEOUT_MS);
  let data: ArrayBuffer;
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Map tile download failed (${response.status})`);
    data = await response.arrayBuffer();
  } finally {
    clearTimeout(timeout);
  }
  const base = THREE.LoaderUtils.extractUrlBase(url);
  const { scene } = await new GLTFLoader().parseAsync(data, base);
  return readModel(scene, terrain);
}

export async function loadMapTileModels(
  decorations?: readonly DecorationDefinition[],
  tileNames?: ReadonlySet<string>,
  includeTerrain = false,
): Promise<MapTileModels> {
  const needed = decorations && new Set(decorations.map(largePropModelName));
  const sources = includeTerrain ? { ...urls, ...terrainUrls } : urls;
  const entries = await Promise.all(Object.entries(sources).map(async ([path, url]) => {
    const name = path.slice(path.lastIndexOf("/") + 1, -4);
    if (tileNames && !tileNames.has(name)) return [name, undefined] as const;
    if (needed && /-(2x2|3x3)$/.test(name) && !needed.has(name)) return [name, undefined] as const;
    let load = loads.get(name);
    if (!load) {
      load = loadMapTileModel(url, Object.hasOwn(terrainUrls, path))
        .catch((error: unknown) => {
          loads.delete(name);
          console.warn(`[deep-sea] Failed to load map tile ${name}. Using its fallback.`, error);
          return undefined;
        });
      loads.set(name, load);
    }
    return [name, await load] as const;
  }));

  const models = new Map<string, MapTileModel>();
  for (const [name, model] of entries) {
    if (model) models.set(name, model);
  }
  return models;
}

function cellHash(gx: number, gz: number): number {
  return Math.imul(gx + 1, 0x8da6b343) ^ Math.imul(gz + 1, 0xd8163841);
}

function modelVariant(models: MapTileModels, kind: string, hash: number): MapTileModel | undefined {
  const useA = ((hash ^ (hash >>> 16)) & 1) === 0;
  return models.get(`${kind}-${useA ? "a" : "b"}`) ?? models.get(`${kind}-${useA ? "b" : "a"}`);
}

export function selectMapTileModel(
  models: MapTileModels,
  surface: MapCellSurface,
  gx: number,
  gz: number,
): { model: MapTileModel; yaw: number } | undefined {
  if (surface.surfaceKind === "castle") return;
  const isPath = surface.surfaceKind === "path";
  const kind = isPath ? `path-${surface.pathShape}` : surface.surfaceKind;
  const hash = cellHash(gx, gz);
  const model = modelVariant(models, kind, hash);
  if (!model) return;

  const yaw = isPath
    ? model.pathRotations.get(pathNeighborOffsetsTextureKey(surface.pathNeighborOffsets ?? []))
    : ((hash >>> 8) & 3) * Math.PI / 2;
  if (yaw !== undefined) return { model, yaw };
}

export function createMapTileDecoration(
  models: MapTileModels | undefined,
  decoration: DecorationDefinition,
): THREE.Group | undefined {
  if (!models) return;
  const { type, position: [x, , z] } = decoration;
  const embedded = embeddedDecorations[type];
  const largeModel = largePropModelName(decoration);
  const model = embedded
    ? models.get(embedded)
    : largeModel
      ? models.get(largeModel)
      : modelVariant(models, `prop-${type}`, cellHash(Math.trunc(x), Math.trunc(z)));
  if (!model?.props.length) return;

  const group = new THREE.Group();
  if (model.ventMouthY !== undefined) group.userData.ventMouthY = model.ventMouthY;
  for (const part of model.props) {
    const mesh = new THREE.Mesh(part.geometry, part.material.clone());
    mesh.position.y = -model.surfaceY;
    group.add(mesh);
  }
  return group;
}
