import type { CastleDefinition, MapDocument, WaveGroupDefinition } from "./map-types.js";
import { validateMapDocument } from "./map-validation.js";
import { MINIMAL_MAP_DOCUMENT } from "./minimal-map-document.js";
import { gridCellKey, pathCellKeySetUnion } from "./path-cells.js";
import type { GridPos } from "./types.js";
import { decorationCells } from "./map-decorations.js";

export const EDITOR_MAX_GRID_SIDE = 99;
export const EDITOR_DEFAULT_WAVE_PREP = 10;
export const DEFAULT_MAP_DRAFT_NAME = "New map";

export function createMapAuthoringId(): string {
  return crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, "0")).join("");
}

export function newMapDraft(): MapDocument {
  return {
    ...structuredClone(MINIMAL_MAP_DOCUMENT),
    id: `custom-${createMapAuthoringId()}`,
    name: DEFAULT_MAP_DRAFT_NAME,
  };
}

export function sameCell(a: GridPos, b: GridPos): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

export function inMapGrid([x, z]: GridPos, [width, depth]: GridPos): boolean {
  return x >= 0 && z >= 0 && x < width && z < depth;
}

export function distanceToCitadel([x, z]: GridPos, castle: CastleDefinition): number {
  const [cx, cz] = castle.position;
  const [width, depth] = castle.size;
  return Math.max(cx - x, 0, x - cx - width + 1) + Math.max(cz - z, 0, z - cz - depth + 1);
}

export function occupiedCitadelFits(doc: MapDocument, castle: CastleDefinition): boolean {
  const [x, z] = castle.position;
  const [width, depth] = castle.size;
  return inMapGrid([x, z], doc.gridSize) &&
    inMapGrid([x + width - 1, z + depth - 1], doc.gridSize) &&
    !doc.spawnPoints.some((spawn) => distanceToCitadel(spawn.position, castle) === 0) &&
    !doc.decorations.some((deco) => decorationCells(deco).some((cell) => distanceToCitadel(cell, castle) === 0)) &&
    !doc.defenses.some((tower) => distanceToCitadel(tower.position, castle) === 0);
}

export function availableLanes(doc: MapDocument) {
  return doc.spawnPoints.flatMap((spawn, spawnIndex) => spawn.pathIds.flatMap((pathId, pathIndex) => {
    const path = doc.paths.find((candidate) => candidate.id === pathId);
    if (!path || path.waypoints.length < 2) return [];
    return [{
      spawnId: spawn.id,
      pathId,
      label: `Spawn ${spawnIndex + 1} · Route ${pathIndex + 1}`,
    }];
  }));
}

export function defaultWaveGroup(lane: Pick<WaveGroupDefinition, "spawnId" | "pathId">): WaveGroupDefinition {
  return {
    spawnId: lane.spawnId,
    pathId: lane.pathId,
    enemyType: "stoneclaw",
    count: 1,
    interval: 1,
    delay: 0,
    hpMultiplier: 1,
    speedMultiplier: 1,
  };
}

export function scenarioIssues(doc: MapDocument): string[] {
  const issues: string[] = [];
  if (!doc.name.trim()) issues.push("Enter a map name.");
  if (!doc.id.trim()) issues.push("Enter a map ID.");
  if (doc.spawnPoints.length === 0) issues.push("Place at least one enemy spawn point.");
  if (!occupiedCitadelFits(doc, doc.castle)) {
    issues.push("The Citadel must fit on the grid without overlapping spawn points, decorations, or defenses.");
  }

  const pathCells = pathCellKeySetUnion(doc.paths);
  if (doc.decorations.some((deco) => decorationCells(deco).some((cell) => pathCells.has(gridCellKey(...cell))))) {
    issues.push("Remove decorations from enemy routes.");
  }

  for (const [spawnIndex, spawn] of doc.spawnPoints.entries()) {
    const label = `Spawn ${spawnIndex + 1}`;
    if (spawn.pathIds.length === 0) issues.push(`${label} needs a route.`);
    for (const [pathIndex, pathId] of spawn.pathIds.entries()) {
      const path = doc.paths.find((candidate) => candidate.id === pathId);
      const first = path?.waypoints[0];
      const last = path?.waypoints.at(-1);
      if (!first || !last || path.waypoints.length < 2 || !sameCell(first, spawn.position) ||
          distanceToCitadel(last, doc.castle) > 1) {
        issues.push(`${label} · Route ${pathIndex + 1} must connect the spawn point to the Citadel.`);
      }
    }
  }

  for (const issue of validateMapDocument(doc)) {
    if (issue.path.startsWith("waves") || issue.path.startsWith("tutorialObjectives")) continue;
    if (issue.code === "path.waypoints.length") {
      const path = doc.paths[Number(/^paths\[(\d+)\]/.exec(issue.path)?.[1])];
      if (path && doc.spawnPoints.some((spawn) => spawn.pathIds.includes(path.id))) continue;
    }
    if (issue.code === "spawn.pathIds" || issue.code === "shape.id") continue;
    issues.push(issue.message);
  }
  return [...new Set(issues)];
}

export function waveIssues(doc: MapDocument): string[] {
  if (doc.waves.length === 0) return ["Add at least one wave."];
  const issues: string[] = [];
  const lanes = availableLanes(doc);
  for (const wave of doc.waves) {
    if (!wave.groups.length) issues.push(`Add an enemy group to wave ${wave.wave}.`);
    else if (wave.groups.some((group) => !lanes.some(
      (lane) => lane.spawnId === group.spawnId && lane.pathId === group.pathId,
    ))) issues.push(`Choose a valid route for each group in wave ${wave.wave}.`);
  }
  for (const issue of validateMapDocument(doc)) {
    if (issue.code === "wave.groups") continue;
    if (issue.path.startsWith("waves") || issue.path.startsWith("tutorialObjectives")) {
      issues.push(issue.message);
    }
  }
  return [...new Set(issues)];
}

export function isAuthorMapPlayable(doc: MapDocument): boolean {
  return scenarioIssues(doc).length === 0 && waveIssues(doc).length === 0;
}
