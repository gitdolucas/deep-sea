import * as THREE from "three";
import type { MapDocument } from "../game/map-types.js";
import type { SlotPick } from "./board.js";
import { worldFromGrid } from "./board.js";

/** Wall-clock seconds for the full board intro (last piece finishes easing). */
export const MAP_BOARD_INTRO_TOTAL_SEC = 2;

/** World Y lift before tiles settle (upper Y → rest). */
export const MAP_BOARD_INTRO_Y_LIFT = 0.55;

export type MapBoardIntroTiming = { staggerSec: number; easeSec: number };

/**
 * `n = gw * gd`. Spacing and ease scale so the last grid cell finishes at {@link MAP_BOARD_INTRO_TOTAL_SEC}.
 */
export function computeMapBoardIntroTiming(n: number): MapBoardIntroTiming {
  if (n <= 1) {
    return { staggerSec: 0, easeSec: MAP_BOARD_INTRO_TOTAL_SEC };
  }
  const step = MAP_BOARD_INTRO_TOTAL_SEC / n;
  return { staggerSec: step, easeSec: step };
}

/** Cell mesh vertical center Y matches {@link buildMapBoard} (`CELL_BOX` half-height). */
export const MAP_BOARD_INTRO_PROJECT_Y = 0.055 / 2;

export type MapBoardIntroPiece = {
  root: THREE.Object3D;
  baseY: number;
  startTime: number;
  /** Set when the piece first reaches rest; used for one-shot landed feedback. */
  introLandedEmitted?: boolean;
};

const introMaterialState = new WeakMap<THREE.Material, {
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
}>();

function cloneMeshMaterialForIntro(mesh: THREE.Mesh): void {
  const mat = mesh.material;
  if (Array.isArray(mat)) {
    mesh.material = mat.map((m) => {
      const c = m.clone();
      applyIntroMaterialDefaults(c);
      return c;
    });
  } else {
    const c = mat.clone();
    applyIntroMaterialDefaults(c);
    mesh.material = c;
  }
}

function applyIntroMaterialDefaults(mat: THREE.Material): void {
  introMaterialState.set(mat, {
    opacity: mat.opacity,
    transparent: mat.transparent,
    depthWrite: mat.depthWrite,
  });
  mat.transparent = true;
  mat.opacity = 0;
  mat.depthWrite = false;
}

function cloneSpriteMaterialForIntro(sprite: THREE.Sprite): void {
  const c = sprite.material.clone();
  applyIntroMaterialDefaults(c);
  sprite.material = c;
}

function cloneLineLikeMaterialForIntro(obj: THREE.Line | THREE.LineSegments): void {
  const mat = obj.material;
  if (Array.isArray(mat)) {
    obj.material = mat.map((m) => {
      const c = m.clone();
      applyIntroMaterialDefaults(c);
      return c;
    });
  } else {
    const c = (mat as THREE.Material).clone();
    applyIntroMaterialDefaults(c);
    obj.material = c;
  }
}

/**
 * Clone materials on every drawable under `root` so opacity can animate independently.
 */
export function prepareIntroObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      cloneMeshMaterialForIntro(obj);
    } else if (obj instanceof THREE.Sprite) {
      cloneSpriteMaterialForIntro(obj);
    } else if (obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      cloneLineLikeMaterialForIntro(obj);
    } else if (obj instanceof THREE.Points) {
      const mat = obj.material;
      if (Array.isArray(mat)) {
        obj.material = mat.map((m) => {
          const c = m.clone();
          applyIntroMaterialDefaults(c);
          return c;
        });
      } else {
        const c = (mat as THREE.Material).clone();
        applyIntroMaterialDefaults(c);
        obj.material = c;
      }
    }
  });
}

export function applyOpacityToIntroTree(root: THREE.Object3D, k: number): void {
  const applyOpacity = (mat: THREE.Material): void => {
    const original = introMaterialState.get(mat);
    mat.opacity = k * (original?.opacity ?? 1);
    if (original && k === 1) {
      // A settled solid prop must write depth before the transparent gameplay passes.
      mat.transparent = original.transparent;
      mat.depthWrite = original.depthWrite;
      mat.needsUpdate = true;
      introMaterialState.delete(mat);
    }
  };
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach(applyOpacity);
      else applyOpacity(mat as THREE.Material);
    } else if (obj instanceof THREE.Sprite) {
      applyOpacity(obj.material as THREE.Material);
    } else if (obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach(applyOpacity);
      else applyOpacity(mat as THREE.Material);
    }
  });
}

/**
 * Sort key: screen top → bottom (descending NDC y), then left → right (ascending NDC x).
 */
export function compareGridCellsScreenOrder(
  a: Pick<SlotPick, "gx" | "gz">,
  b: Pick<SlotPick, "gx" | "gz">,
  doc: MapDocument,
  camera: THREE.Camera,
  /** Reusable scratch (written). */
  outA: THREE.Vector3,
  /** Reusable scratch (written). */
  outB: THREE.Vector3,
): number {
  outA.copy(worldFromGrid(a.gx, a.gz, doc, MAP_BOARD_INTRO_PROJECT_Y));
  outB.copy(worldFromGrid(b.gx, b.gz, doc, MAP_BOARD_INTRO_PROJECT_Y));
  outA.project(camera);
  outB.project(camera);
  const dy = outB.y - outA.y;
  if (Math.abs(dy) > 1e-6) return dy;
  return outA.x - outB.x;
}

function cellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function pushLiftedPiece(
  pieces: MapBoardIntroPiece[],
  root: THREE.Object3D,
  startTime: number,
): void {
  prepareIntroObjectTree(root);
  root.visible = false;
  const baseY = root.position.y;
  root.position.y = baseY + MAP_BOARD_INTRO_Y_LIFT;
  pieces.push({ root, baseY, startTime });
}

/**
 * Tiles plus every attachment that should appear with a tile: spawn portals, citadel, decorations.
 * Each piece shares the same drop/fade timing as its anchor cell (citadel uses the latest stagger among footprint tiles).
 */
export type MapBoardIntroBuildResult = {
  pieces: MapBoardIntroPiece[];
  pieceEaseSec: number;
};

export function buildMapBoardIntro(
  doc: MapDocument,
  cellEntries: readonly SlotPick[],
  boardRoot: THREE.Group,
  decorationsGroup: THREE.Group,
  camera: THREE.Camera,
  scratchA: THREE.Vector3,
  scratchB: THREE.Vector3,
): MapBoardIntroBuildResult {
  const [gw, gd] = doc.gridSize;
  const n = gw * gd;
  const { staggerSec, easeSec: pieceEaseSec } = computeMapBoardIntroTiming(n);

  boardRoot.updateMatrixWorld(true);
  const sorted = [...cellEntries].sort((a, b) =>
    compareGridCellsScreenOrder(a, b, doc, camera, scratchA, scratchB),
  );
  const cellStagger = new Map<string, number>();
  const pieces: MapBoardIntroPiece[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const mesh = sorted[i]!.mesh;
    const startTime = i * staggerSec;
    cellStagger.set(
      cellKey(mesh.userData.gx as number, mesh.userData.gz as number),
      startTime,
    );
    pushLiftedPiece(pieces, mesh, startTime);
  }

  const staggerAt = (gx: number, gz: number): number =>
    cellStagger.get(cellKey(gx, gz)) ?? 0;

  const citadel = boardRoot.getObjectByName("citadel");
  if (citadel) {
    const [cx, cz] = doc.castle.position;
    const [cw, cd] = doc.castle.size;
    let castleSt = 0;
    for (let gx = cx; gx < cx + cw; gx++) {
      for (let gz = cz; gz < cz + cd; gz++) {
        castleSt = Math.max(castleSt, staggerAt(gx, gz));
      }
    }
    pushLiftedPiece(pieces, citadel, castleSt);
  }

  for (let i = 0; i < doc.decorations.length; i++) {
    const root = decorationsGroup.children[i];
    if (!root) continue;
    const def = doc.decorations[i]!;
    const gx = Math.trunc(def.position[0]);
    const gz = Math.trunc(def.position[2]);
    pushLiftedPiece(pieces, root, staggerAt(gx, gz));
  }

  return { pieces, pieceEaseSec };
}

export function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

export type MapBoardIntroStepOptions = {
  /** Called once per piece, the first frame its ease completes (`u >= 1`). */
  onPieceLanded?: (piece: MapBoardIntroPiece) => void;
};

/**
 * Advance intro; returns true when every piece has finished its ease.
 */
export function stepMapBoardIntro(
  pieces: readonly MapBoardIntroPiece[],
  elapsedSec: number,
  tileDuration: number,
  options?: MapBoardIntroStepOptions,
): boolean {
  const onPieceLanded = options?.onPieceLanded;
  let allDone = true;
  for (const p of pieces) {
    if (p.introLandedEmitted) continue;
    const u = (elapsedSec - p.startTime) / tileDuration;
    if (u <= 0) {
      allDone = false;
      continue;
    }
    if (u < 1) allDone = false;

    const reached = u >= 1;
    p.root.visible = true;
    const k = reached ? 1 : smoothstep01(u);
    p.root.position.y = THREE.MathUtils.lerp(
      p.baseY + MAP_BOARD_INTRO_Y_LIFT,
      p.baseY,
      k,
    );
    applyOpacityToIntroTree(p.root, k);
    if (reached) {
      p.introLandedEmitted = true;
      onPieceLanded?.(p);
    }
  }
  return allDone;
}
