import { gridCellKey, pathCellKeySetUnion } from "./path-cells.js";
import { ARMORY_DEFENSE_ORDER } from "./defense-build-costs.js";
import { ENEMY_VARIANT_KEYS, type EnemyVariantKey } from "./enemy-variants.js";
import { DECORATION_LABELS, decorationCells, isLargeDecorationType } from "./map-decorations.js";
import type { MapDifficulty, MapDocument } from "./map-types.js";
import { ENEMY_TYPE_KEYS } from "./types.js";
import type {
  DefenseTypeKey,
  EnemyTypeKey,
  TargetMode,
} from "./types.js";

/** Structured issue for builder UI and tests (`docs/map-schema.md`). */
export interface MapValidationIssue {
  /** Stable code e.g. `grid.bounds`, `refs.path`. */
  code: string;
  /** JSON-pointer-style path e.g. `paths[0].waypoints[2]`. */
  path: string;
  message: string;
}

const DIFFICULTIES = new Set<MapDifficulty>(["normal", "hard", "nightmare"]);

const DEFENSE_TYPES = new Set<DefenseTypeKey>([
  "tideheart_laser",
  "bubble_shotgun",
  "vibration_zone",
  "current_cannon",
  "ink_veil",
  "arc_spine",
]);

const ENEMY_TYPES = new Set<EnemyTypeKey>(ENEMY_TYPE_KEYS);

const TARGET_MODES = new Set<TargetMode>([
  "first",
  "last",
  "strongest",
  "weakest",
  "closest",
]);

function isObject(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

function isIntGridCoord(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && Math.floor(n) === n;
}

function push(
  issues: MapValidationIssue[],
  code: string,
  path: string,
  message: string,
): void {
  issues.push({ code, path, message });
}

function castleFootprintCellKeys(
  castle: { position: readonly [number, number]; size: readonly [number, number] },
  inGrid: (x: number, z: number) => boolean,
): Set<string> {
  const set = new Set<string>();
  const [cx, cz] = castle.position;
  const [cw, ch] = castle.size;
  for (let x = cx; x < cx + cw; x++) {
    for (let z = cz; z < cz + ch; z++) {
      if (inGrid(x, z)) set.add(gridCellKey(x, z));
    }
  }
  return set;
}

function validateTerrain(
  value: unknown,
  width: number,
  depth: number,
  issues: MapValidationIssue[],
  paths: ReadonlySet<string>,
  spawns: ReadonlySet<string>,
  citadel: ReadonlySet<string>,
): Set<string> {
  const blocked = new Set<string>();
  if (value === undefined) return blocked;
  if (!Array.isArray(value)) {
    push(issues, "terrain.shape", "terrain", "`terrain` must be an array of regions.");
    return blocked;
  }
  const occupied = new Set<string>();
  const isHeight = (height: unknown) =>
    typeof height === "number" && Number.isFinite(height);

  for (const [index, region] of value.entries()) {
    const path = `terrain[${index}]`;
    if (!isObject(region)) {
      push(issues, "terrain.region", path, "Each terrain region must be an object.");
      continue;
    }
    const { position, size, height, slope, rock } = region;
    if (!Array.isArray(position) || position.length !== 2 || !position.every(isIntGridCoord) ||
        !Array.isArray(size) || size.length !== 2 || !size.every(isIntGridCoord) ||
        size[0] < 1 || size[1] < 1 || position[0] < 0 || position[1] < 0 ||
        position[0] + size[0] > width || position[1] + size[1] > depth) {
      push(issues, "terrain.bounds", path, "Terrain regions need integer positions and positive dimensions within the grid.");
      continue;
    }
    if (!isHeight(height)) push(issues, "terrain.height", `${path}.height`, "Terrain height must be finite.");
    if (rock !== undefined && (rock !== true || slope !== undefined)) {
      push(issues, "terrain.rock", `${path}.rock`, "Solid rock must have a flat top.");
    }
    if (slope !== undefined && (!isObject(slope) || (slope.axis !== "x" && slope.axis !== "z") ||
        !isHeight(slope.endHeight) || slope.endHeight === height)) {
      push(issues, "terrain.slope", `${path}.slope`, "A ramp needs axis x or z and a different finite end height.");
    }

    let overlaps = false;
    let blocksRoute = false;
    let blocksStructure = false;
    for (let x = position[0]; x < position[0] + size[0]; x++) {
      for (let z = position[1]; z < position[1] + size[1]; z++) {
        const key = gridCellKey(x, z);
        overlaps ||= occupied.has(key);
        occupied.add(key);
        if (slope !== undefined) blocked.add(key);
        if (rock === true) blocksRoute ||= paths.has(key);
        if (rock === true || slope !== undefined) blocksStructure ||= spawns.has(key) || citadel.has(key);
      }
    }
    if (overlaps) push(issues, "terrain.overlap", path, "Terrain regions cannot overlap.");
    if (blocksRoute) push(issues, "terrain.path", path, "Rock cannot occupy an enemy route.");
    if (blocksStructure) push(issues, "terrain.structure", path, "Rock and ramps cannot occupy an entrance or the citadel.");
  }
  return blocked;
}

function validateTutorialObjectives(
  doc: Record<string, unknown>,
  issues: MapValidationIssue[],
  isBuildable: (x: number, z: number) => boolean,
): void {
  if (doc.tutorialObjectives === undefined) return;
  if (!Array.isArray(doc.tutorialObjectives)) {
    push(issues, "tutorial.shape", "tutorialObjectives", "`tutorialObjectives` must be an array.");
    return;
  }

  const waveNumbers = new Set(Array.isArray(doc.waves) ? doc.waves.filter(isObject).map((wave) => wave.wave) : []);
  const armory = Array.isArray(doc.availableDefenses) ? doc.availableDefenses : ARMORY_DEFENSE_ORDER;
  const towers = new Map<string, { type: unknown; level: number }>();
  for (const tower of Array.isArray(doc.defenses) ? doc.defenses.filter(isObject) : []) {
    const pos = tower.position;
    if (Array.isArray(pos) && isIntGridCoord(pos[0]) && isIntGridCoord(pos[1]) && typeof tower.level === "number") {
      towers.set(gridCellKey(pos[0], pos[1]), { type: tower.type, level: tower.level });
    }
  }

  let previousWave = 0;
  for (const [index, objective] of doc.tutorialObjectives.entries()) {
    const path = `tutorialObjectives[${index}]`;
    if (!isObject(objective)) {
      push(issues, "tutorial.objective", path, "Each objective must be an object.");
      continue;
    }
    const { action, wave, defense, position, level } = objective;
    if (typeof wave !== "number" || !waveNumbers.has(wave) || wave < previousWave) {
      push(issues, "tutorial.wave", `${path}.wave`, "Objectives must reference existing waves in wave order.");
    } else {
      previousWave = wave;
    }
    if (typeof defense !== "string" || !armory.includes(defense as DefenseTypeKey)) {
      push(issues, "tutorial.defense", `${path}.defense`, "Objective defense must be available in the armory.");
    }
    if (!Array.isArray(position) || position.length !== 2 ||
        !isIntGridCoord(position[0]) || !isIntGridCoord(position[1]) ||
        !isBuildable(position[0], position[1])) {
      push(issues, "tutorial.position", `${path}.position`, "Objective position must be a buildable tile.");
      continue;
    }

    const key = gridCellKey(position[0], position[1]);
    const tower = towers.get(key);
    if (action === "build") {
      if (tower) push(issues, "tutorial.occupied", `${path}.position`, "Build objectives require an empty tile.");
      else towers.set(key, { type: defense, level: 1 });
    } else if (action === "upgrade") {
      if (!tower || tower.type !== defense || (level !== 2 && level !== 3) || tower.level >= level) {
        push(issues, "tutorial.upgrade", path, "Upgrade objectives need a matching tower and a higher level (2 or 3).");
      } else {
        tower.level = level;
      }
    } else {
      push(issues, "tutorial.action", `${path}.action`, "Objective action must be build or upgrade.");
    }
  }
}

/**
 * Validates unknown JSON against `docs/map-schema.md` / `MapDocument`.
 * Empty list means the value is structurally valid for runtime load.
 */
export function validateMapDocument(input: unknown): MapValidationIssue[] {
  const issues: MapValidationIssue[] = [];

  if (!isObject(input)) {
    push(
      issues,
      "shape.root",
      "$",
      "Map root must be a JSON object (see docs/map-schema.md).",
    );
    return issues;
  }

  const doc = input as Record<string, unknown>;
  const id = doc.id;
  if (typeof id !== "string" || id.length === 0) {
    push(issues, "shape.id", "id", "Non-empty string `id` is required.");
  }

  if (typeof doc.name !== "string") {
    push(issues, "shape.name", "name", "String `name` is required.");
  }

  if (doc.description !== undefined) {
    if (typeof doc.description !== "string") {
      push(
        issues,
        "shape.description",
        "description",
        "`description` must be a string when present.",
      );
    } else if (doc.description.length === 0) {
      push(
        issues,
        "shape.description",
        "description",
        "`description` must be non-empty when present.",
      );
    }
  }

  const difficulty = doc.difficulty;
  if (
    typeof difficulty !== "string" ||
    !DIFFICULTIES.has(difficulty as MapDifficulty)
  ) {
    push(
      issues,
      "shape.difficulty",
      "difficulty",
      "`difficulty` must be \"normal\" | \"hard\" | \"nightmare\".",
    );
  }

  if (doc.startingShells !== undefined) {
    const s = doc.startingShells;
    if (typeof s !== "number" || !Number.isFinite(s) || s < 0) {
      push(
        issues,
        "shape.startingShells",
        "startingShells",
        "`startingShells` must be a non-negative number when present.",
      );
    }
  }

  if (doc.availableDefenses !== undefined) {
    const available = doc.availableDefenses;
    if (!Array.isArray(available)) {
      push(
        issues,
        "shape.availableDefenses",
        "availableDefenses",
        "Expected an array of defense types.",
      );
    } else {
      const seen = new Set<DefenseTypeKey>();
      for (const [index, type] of available.entries()) {
        if (!DEFENSE_TYPES.has(type) || seen.has(type)) {
          push(
            issues,
            "defense.availability",
            `availableDefenses[${index}]`,
            "Expected a unique, known defense type.",
          );
          continue;
        }
        seen.add(type);
      }
    }
  }

  const gridSize = doc.gridSize;
  if (
    !Array.isArray(gridSize) ||
    gridSize.length !== 2 ||
    !isIntGridCoord(gridSize[0]) ||
    !isIntGridCoord(gridSize[1]) ||
    gridSize[0]! < 1 ||
    gridSize[1]! < 1
  ) {
    push(
      issues,
      "grid.size",
      "gridSize",
      "`gridSize` must be [gw, gd] with positive integer dimensions.",
    );
    return issues;
  }

  const [gw, gd] = gridSize as [number, number];

  const inGrid = (x: number, z: number): boolean =>
    x >= 0 && z >= 0 && x < gw && z < gd;

  const castle = doc.castle;
  if (!isObject(castle)) {
    push(issues, "shape.castle", "castle", "`castle` object is required.");
  } else {
    const cpos = castle.position;
    const chp = castle.hp;
    const csize = castle.size;
    if (
      !Array.isArray(cpos) ||
      cpos.length !== 2 ||
      !isIntGridCoord(cpos[0]) ||
      !isIntGridCoord(cpos[1])
    ) {
      push(
        issues,
        "castle.position",
        "castle.position",
        "`castle.position` must be [x, z] integers.",
      );
    } else if (!inGrid(cpos[0]!, cpos[1]!)) {
      push(
        issues,
        "grid.bounds",
        "castle.position",
        "Castle position out of grid bounds.",
      );
    }
    if (typeof chp !== "number" || !Number.isFinite(chp) || chp <= 0) {
      push(
        issues,
        "castle.hp",
        "castle.hp",
        "`castle.hp` must be a positive number.",
      );
    }
    if (
      !Array.isArray(csize) ||
      csize.length !== 2 ||
      !isIntGridCoord(csize[0]) ||
      !isIntGridCoord(csize[1]) ||
      csize[0]! < 1 ||
      csize[1]! < 1
    ) {
      push(
        issues,
        "castle.size",
        "castle.size",
        "`castle.size` must be [w, d] positive integers.",
      );
    } else if (Array.isArray(cpos) && cpos.length === 2) {
      const cx = cpos[0]!;
      const cz = cpos[1]!;
      const cw = csize[0]!;
      const ch = csize[1]!;
      if (
        cx < 0 ||
        cz < 0 ||
        cx + cw > gw ||
        cz + ch > gd ||
        !Number.isInteger(cx) ||
        !Number.isInteger(cz)
      ) {
        push(
          issues,
          "grid.bounds",
          "castle",
          "Castle footprint extends outside `gridSize`.",
        );
      }
    }
  }

  if (!Array.isArray(doc.paths)) {
    push(issues, "shape.paths", "paths", "`paths` must be an array.");
    return issues;
  }

  const paths = doc.paths as unknown[];
  const pathIds = new Set<string>();
  for (let pi = 0; pi < paths.length; pi++) {
    const p = paths[pi];
    const pPath = `paths[${pi}]`;
    if (!isObject(p)) {
      push(issues, "shape.path", pPath, "Each path must be an object.");
      continue;
    }
    const pid = p.id;
    if (typeof pid !== "string" || pid.length === 0) {
      push(issues, "path.id", `${pPath}.id`, "Path `id` must be a non-empty string.");
    } else if (pathIds.has(pid)) {
      push(issues, "path.id.unique", `${pPath}.id`, `Duplicate path id "${pid}".`);
    } else {
      pathIds.add(pid);
    }
    const wps = p.waypoints;
    if (!Array.isArray(wps)) {
      push(
        issues,
        "path.waypoints",
        `${pPath}.waypoints`,
        "`waypoints` must be an array (see docs/map-schema.md § paths).",
      );
    } else if (wps.length < 2) {
      push(
        issues,
        "path.waypoints.length",
        `${pPath}.waypoints`,
        "Each path needs at least 2 waypoints for enemy movement (spawnEnemyFromWaveGroup).",
      );
    } else {
      for (let wi = 0; wi < wps.length; wi++) {
        const w = wps[wi];
        const wPath = `${pPath}.waypoints[${wi}]`;
        if (
          !Array.isArray(w) ||
          w.length !== 2 ||
          !isIntGridCoord(w[0]) ||
          !isIntGridCoord(w[1])
        ) {
          push(
            issues,
            "path.waypoint.shape",
            wPath,
            "Waypoint must be [x, z] integers (grid coords).",
          );
        } else if (!inGrid(w[0]!, w[1]!)) {
          push(issues, "grid.bounds", wPath, "Waypoint out of grid bounds.");
        }
      }
    }
  }

  const pathObjs = paths.filter(isObject);
  const pathKeysUnion =
    pathObjs.length > 0
      ? pathCellKeySetUnion(
          pathObjs.map((p) => ({
            waypoints: Array.isArray(p.waypoints)
              ? (p.waypoints as readonly [number, number][])
              : [],
          })),
        )
      : new Set<string>();

  const spawnKeys = new Set<string>();
  if (!Array.isArray(doc.spawnPoints)) {
    push(
      issues,
      "shape.spawnPoints",
      "spawnPoints",
      "`spawnPoints` must be an array.",
    );
  } else {
    const spawns = doc.spawnPoints as unknown[];
    const spawnIds = new Set<string>();
    for (let si = 0; si < spawns.length; si++) {
      const s = spawns[si];
      const sPath = `spawnPoints[${si}]`;
      if (!isObject(s)) {
        push(issues, "shape.spawn", sPath, "Each spawn point must be an object.");
        continue;
      }
      const sid = s.id;
      if (typeof sid !== "string" || sid.length === 0) {
        push(issues, "spawn.id", `${sPath}.id`, "Spawn `id` must be a non-empty string.");
      } else if (spawnIds.has(sid)) {
        push(
          issues,
          "spawn.id.unique",
          `${sPath}.id`,
          `Duplicate spawn id "${sid}".`,
        );
      } else {
        spawnIds.add(sid);
      }
      const spos = s.position;
      if (
        !Array.isArray(spos) ||
        spos.length !== 2 ||
        !isIntGridCoord(spos[0]) ||
        !isIntGridCoord(spos[1])
      ) {
        push(
          issues,
          "spawn.position",
          `${sPath}.position`,
          "`position` must be [x, z] integers.",
        );
      } else if (!inGrid(spos[0]!, spos[1]!)) {
        push(
          issues,
          "grid.bounds",
          `${sPath}.position`,
          "Spawn position out of grid bounds.",
        );
      } else {
        spawnKeys.add(gridCellKey(spos[0], spos[1]));
      }
      const pids = s.pathIds;
      if (!Array.isArray(pids) || pids.length === 0) {
        push(
          issues,
          "spawn.pathIds",
          `${sPath}.pathIds`,
          "`pathIds` must be a non-empty array of path id strings.",
        );
      } else {
        for (let pi = 0; pi < pids.length; pi++) {
          const ref = pids[pi];
          if (typeof ref !== "string" || !pathIds.has(ref)) {
            push(
              issues,
              "refs.path",
              `${sPath}.pathIds[${pi}]`,
              `Unknown path id "${String(ref)}" (must match a path \`id\`).`,
            );
          }
        }
      }
    }
  }

  const castleKeysForDefense =
    isObject(doc.castle) &&
    Array.isArray(doc.castle.position) &&
    doc.castle.position.length === 2 &&
    Array.isArray(doc.castle.size) &&
    doc.castle.size.length === 2 &&
    isIntGridCoord(doc.castle.position[0]) &&
    isIntGridCoord(doc.castle.position[1]) &&
    isIntGridCoord(doc.castle.size[0]) &&
    isIntGridCoord(doc.castle.size[1])
      ? castleFootprintCellKeys(
          doc.castle as { position: [number, number]; size: [number, number] },
          inGrid,
        )
      : new Set<string>();

  const noBuildTerrain = validateTerrain(doc.terrain, gw, gd, issues, pathKeysUnion, spawnKeys, castleKeysForDefense);
  const decorationFloorKeys = new Set<string>();
  const largeDecorationKeys = new Set<string>();
  if (!Array.isArray(doc.decorations)) {
    push(
      issues,
      "shape.decorations",
      "decorations",
      "`decorations` must be an array.",
    );
  } else {
    const decs = doc.decorations as unknown[];
    for (let di = 0; di < decs.length; di++) {
      const d = decs[di];
      const dPath = `decorations[${di}]`;
      if (!isObject(d)) {
        push(issues, "shape.decoration", dPath, "Each decoration must be an object.");
        continue;
      }
      const dt = d.type;
      if (typeof dt !== "string" || !Object.hasOwn(DECORATION_LABELS, dt)) {
        push(
          issues,
          "decoration.type",
          `${dPath}.type`,
          "Unknown decoration `type` (see docs/map-schema.md § Decoration Types).",
        );
      }
      const large = isLargeDecorationType(dt);
      if (d.size !== undefined && (!large || (d.size !== 2 && d.size !== 3))) {
        push(issues, "decoration.size", `${dPath}.size`, "Only large decorations support `size` (2 or 3).");
      }
      const pos = d.position;
      if (
        !Array.isArray(pos) ||
        pos.length !== 3 ||
        typeof pos[0] !== "number" ||
        typeof pos[1] !== "number" ||
        typeof pos[2] !== "number" ||
        !Number.isFinite(pos[0]) ||
        !Number.isFinite(pos[1]) ||
        !Number.isFinite(pos[2])
      ) {
        push(
          issues,
          "decoration.position",
          `${dPath}.position`,
          "`position` must be [x, y, z] numbers.",
        );
      } else {
        if (large && (!isIntGridCoord(pos[0]) || !isIntGridCoord(pos[2]))) {
          push(issues, "decoration.anchor", `${dPath}.position`, "Large decorations require integer x and z anchors.");
        }
        const cells = decorationCells({ type: dt, size: d.size, position: [pos[0], pos[1], pos[2]] });
        if (cells.some(([x, z]) => !inGrid(x, z))) {
          push(
            issues,
            "grid.bounds",
            `${dPath}.position`,
            "Decoration footprint out of grid bounds.",
          );
        }
        const keys = cells.map(([x, z]) => gridCellKey(x, z));
        if (large && keys.some((key) => pathKeysUnion.has(key) || castleKeysForDefense.has(key) || spawnKeys.has(key))) {
          push(issues, "decoration.occupied", `${dPath}.position`, "Large decorations require sand clear of paths, spawns, and the citadel.");
        }
        // Preserve legacy maps that stack several small props on one tile.
        const occupiedKeys = large ? decorationFloorKeys : largeDecorationKeys;
        if (keys.some((key) => occupiedKeys.has(key))) {
          push(issues, "decoration.overlap", `${dPath}.position`, "Large decorations cannot share tiles with other decorations.");
        }
        for (const key of keys) {
          decorationFloorKeys.add(key);
          if (large) largeDecorationKeys.add(key);
        }
      }
      if (typeof d.rotation !== "number" || !Number.isFinite(d.rotation)) {
        push(
          issues,
          "decoration.rotation",
          `${dPath}.rotation`,
          "`rotation` must be a number (degrees).",
        );
      }
      if (
        typeof d.scale !== "number" ||
        !Number.isFinite(d.scale) ||
        d.scale <= 0 ||
        (large && d.scale > 1)
      ) {
        push(
          issues,
          "decoration.scale",
          `${dPath}.scale`,
          large ? "Large decoration `scale` must be greater than 0 and at most 1." : "`scale` must be a positive finite number.",
        );
      }
    }
  }

  if (!Array.isArray(doc.defenses)) {
    push(issues, "shape.defenses", "defenses", "`defenses` must be an array.");
  } else {
    const defs = doc.defenses as unknown[];
    const defensePosKeys = new Set<string>();
    for (let di = 0; di < defs.length; di++) {
      const d = defs[di];
      const dPath = `defenses[${di}]`;
      if (!isObject(d)) {
        push(issues, "shape.defense", dPath, "Each defense must be an object.");
        continue;
      }
      if (typeof d.id !== "string" || d.id.length === 0) {
        push(issues, "defense.id", `${dPath}.id`, "Defense `id` must be a non-empty string.");
      }
      const dtype = d.type;
      if (
        typeof dtype !== "string" ||
        !DEFENSE_TYPES.has(dtype as DefenseTypeKey)
      ) {
        push(
          issues,
          "defense.type",
          `${dPath}.type`,
          "Unknown tower `type` (see docs/map-schema.md § Tower Type Keys).",
        );
      }
      const dpos = d.position;
      if (
        !Array.isArray(dpos) ||
        dpos.length !== 2 ||
        !isIntGridCoord(dpos[0]) ||
        !isIntGridCoord(dpos[1])
      ) {
        push(
          issues,
          "defense.position",
          `${dPath}.position`,
          "`position` must be [x, z] integers.",
        );
        continue;
      }
      const dk = gridCellKey(dpos[0]!, dpos[1]!);
      if (defensePosKeys.has(dk)) {
        push(
          issues,
          "defense.dup",
          `${dPath}.position`,
          "Two defenses cannot share the same tile.",
        );
      }
      defensePosKeys.add(dk);
      if (pathKeysUnion.has(dk)) {
        push(
          issues,
          "defense.path",
          `${dPath}.position`,
          "Defense cannot sit on an enemy path cell (docs/map-schema.md).",
        );
      }
      if (decorationFloorKeys.has(dk)) {
        push(
          issues,
          "defense.decoration",
          `${dPath}.position`,
          "Defense cannot sit on a decoration tile (docs/map-schema.md).",
        );
      }
      if (castleKeysForDefense.has(dk)) {
        push(
          issues,
          "defense.castle",
          `${dPath}.position`,
          "Defense cannot sit on the citadel footprint (docs/map-schema.md).",
        );
      }
      if (noBuildTerrain.has(dk)) {
        push(issues, "defense.terrain", `${dPath}.position`, "Defense cannot sit on a ramp.");
      }
      const lvl = d.level;
      if (d.elevation !== undefined && !isIntGridCoord(d.elevation)) {
        push(issues, "defense.elevation", `${dPath}.elevation`, "`elevation` must be an integer terrain level.");
      }
      if (lvl !== 1 && lvl !== 2 && lvl !== 3) {
        push(
          issues,
          "defense.level",
          `${dPath}.level`,
          "`level` must be 1, 2, or 3.",
        );
      }
      const tm = d.targetMode;
      if (typeof tm !== "string" || !TARGET_MODES.has(tm as TargetMode)) {
        push(
          issues,
          "defense.targetMode",
          `${dPath}.targetMode`,
          "Invalid `targetMode` (see docs/map-schema.md § defenses).",
        );
      }
      if (!inGrid(dpos[0]!, dpos[1]!)) {
        push(
          issues,
          "grid.bounds",
          `${dPath}.position`,
          "Defense position out of grid bounds.",
        );
      }
    }
  }

  if (!Array.isArray(doc.waves)) {
    push(issues, "shape.waves", "waves", "`waves` must be an array.");
  } else if (doc.waves.length > 0) {
    const waves = doc.waves as unknown[];
    const spawnIdSet = Array.isArray(doc.spawnPoints)
      ? new Set(
          (doc.spawnPoints as { id?: unknown }[])
            .filter((s) => typeof s.id === "string")
            .map((s) => s.id as string),
        )
      : new Set<string>();
    for (let wi = 0; wi < waves.length; wi++) {
      const w = waves[wi];
      const wPath = `waves[${wi}]`;
      if (!isObject(w)) {
        push(issues, "shape.wave", wPath, "Each wave must be an object.");
        continue;
      }
      if (typeof w.wave !== "number" || !Number.isInteger(w.wave) || w.wave < 1) {
        push(
          issues,
          "wave.number",
          `${wPath}.wave`,
          "`wave` must be a positive integer.",
        );
      }
      if (
        typeof w.prepTime !== "number" ||
        !Number.isFinite(w.prepTime) ||
        w.prepTime < 0
      ) {
        push(
          issues,
          "wave.prepTime",
          `${wPath}.prepTime`,
          "`prepTime` must be a non-negative number.",
        );
      }
      if (typeof w.isBoss !== "boolean") {
        push(
          issues,
          "wave.isBoss",
          `${wPath}.isBoss`,
          "`isBoss` must be boolean.",
        );
      }
      if (w.shellBudget !== undefined && (
        typeof w.shellBudget !== "number" || !Number.isSafeInteger(w.shellBudget) || w.shellBudget < 0
      )) {
        push(issues, "wave.shellBudget", `${wPath}.shellBudget`, "`shellBudget` must be a non-negative integer.");
      }
      if (!Array.isArray(w.groups) || w.groups.length === 0) {
        push(
          issues,
          "wave.groups",
          `${wPath}.groups`,
          "Each wave must have a non-empty `groups` array.",
        );
        continue;
      }
      const groups = w.groups as unknown[];
      for (let gi = 0; gi < groups.length; gi++) {
        const g = groups[gi];
        const gPath = `${wPath}.groups[${gi}]`;
        if (!isObject(g)) {
          push(issues, "shape.group", gPath, "Each group must be an object.");
          continue;
        }
        const et = g.enemyType;
        if (
          typeof et !== "string" ||
          !ENEMY_TYPES.has(et as EnemyTypeKey)
        ) {
          push(
            issues,
            "group.enemyType",
            `${gPath}.enemyType`,
            "Unknown `enemyType` (see docs/map-schema.md § Enemy Type Keys).",
          );
        }
        if (g.armored !== undefined && typeof g.armored !== "boolean") {
          push(
            issues,
            "group.armored",
            `${gPath}.armored`,
            "`armored` must be boolean when provided.",
          );
        }
        if (g.variant !== undefined && !ENEMY_VARIANT_KEYS.includes(g.variant as EnemyVariantKey)) {
          push(issues, "group.variant", `${gPath}.variant`, "Expected standard, swift, guard, or heavy.");
        }
        if (
          typeof g.count !== "number" ||
          !Number.isInteger(g.count) ||
          g.count < 1
        ) {
          push(
            issues,
            "group.count",
            `${gPath}.count`,
            "`count` must be a positive integer.",
          );
        }
        const spawnId = g.spawnId;
        if (typeof spawnId !== "string" || !spawnIdSet.has(spawnId)) {
          push(
            issues,
            "refs.spawn",
            `${gPath}.spawnId`,
            `Unknown spawn id "${String(spawnId)}".`,
          );
        }
        const pathId = g.pathId;
        if (typeof pathId !== "string" || !pathIds.has(pathId)) {
          push(
            issues,
            "refs.path",
            `${gPath}.pathId`,
            `Unknown path id "${String(pathId)}".`,
          );
        }
        for (const [key, code, label] of [
          ["interval", "group.interval", "interval"],
          ["delay", "group.delay", "delay"],
          ["hpMultiplier", "group.hpMultiplier", "hpMultiplier"],
          ["speedMultiplier", "group.speedMultiplier", "speedMultiplier"],
        ] as const) {
          const v = g[key];
          if (typeof v !== "number" || !Number.isFinite(v)) {
            push(
              issues,
              code,
              `${gPath}.${label}`,
              `\`${label}\` must be a finite number.`,
            );
          } else if (
            (key === "interval" || key === "delay") &&
            v < 0
          ) {
            push(
              issues,
              code,
              `${gPath}.${label}`,
              `\`${label}\` must be non-negative.`,
            );
          } else if (
            (key === "hpMultiplier" || key === "speedMultiplier") &&
            v <= 0
          ) {
            push(
              issues,
              code,
              `${gPath}.${label}`,
              `\`${label}\` must be positive.`,
            );
          }
        }
      }
    }
  }

  validateTutorialObjectives(doc, issues, (x, z) => {
    const key = gridCellKey(x, z);
    return inGrid(x, z) && !pathKeysUnion.has(key) && !decorationFloorKeys.has(key) &&
      !castleKeysForDefense.has(key) && !noBuildTerrain.has(key);
  });
  return issues;
}

/** True when `validateMapDocument` returns no issues. */
export function isValidMapDocument(input: unknown): input is MapDocument {
  return validateMapDocument(input).length === 0;
}
