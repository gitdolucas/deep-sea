import {
  distanceToCitadel, EDITOR_MAX_GRID_SIDE, inMapGrid,
  occupiedCitadelFits, sameCell,
} from "../game/map-authoring.js";
import {
  DECORATION_LABELS, decorationCellKeys, decorationCells, decorationSide, isLargeDecorationType,
} from "../game/map-decorations.js";
import type { DecorationDefinition, DecorationTypeKey, MapDocument } from "../game/map-types.js";
import { cellsAlongSegment, gridCellKey, pathCellKeySetUnion } from "../game/path-cells.js";
import type { GridPos } from "../game/types.js";
import { button, element, numberField, row, selectField } from "./map-builder-fields.js";

type Tool = "castle" | "spawn" | "route" | "decoration" | "erase" | "move-spawn";

const TOOLS: readonly [Tool, string, string][] = [
  ["castle", "Citadel", "◇"],
  ["spawn", "Spawn point", "⊙"],
  ["route", "Route", "↝"],
  ["decoration", "Decoration", "✳"],
  ["erase", "Eraser", "×"],
];

const DECORATIONS = Object.entries(DECORATION_LABELS);

const INSTRUCTIONS: Record<Tool, string> = {
  castle: "Select a tile to place the Citadel.",
  spawn: "Select a tile to place an enemy spawn point.",
  route: "Mark waypoints from the spawn point to the Citadel.",
  decoration: "Select an open tile to place the decoration.",
  erase: "Select a decoration, spawn point, or the last waypoint to erase it.",
  "move-spawn": "Select a new tile for the spawn point.",
};

export class ScenarioEditor {
  readonly root = element("div", "editor-controls");
  readonly toolbar = element("div", "editor-scenario-toolbar");
  tool: Tool = "spawn";
  spawnId = "";
  pathId = "";
  private decoration: Omit<DecorationDefinition, "position"> & { height: number } = {
    type: "coral_branch", rotation: 0, scale: 1, height: 0, size: 2,
  };
  private readonly tools = element("div", "editor-tools");
  private readonly details = element("div");
  private readonly roster = element("div", "editor-roster");
  private readonly settings = element("div", "editor-settings");
  private readonly toolButtons = new Map<Tool, HTMLButtonElement>();

  constructor(
    private readonly getDoc: () => MapDocument,
    private readonly onChange: (doc: MapDocument) => void,
    private readonly onSelection: (edit?: boolean) => void,
    private readonly message: (text: string) => void,
  ) {
    this.tools.setAttribute("role", "group");
    this.tools.setAttribute("aria-label", "Map layout tools");
    for (const [tool, title, icon] of TOOLS) {
      const control = button(title, () => this.selectTool(tool), "editor-tool");
      const symbol = element("span", "", icon);
      symbol.setAttribute("aria-hidden", "true");
      control.prepend(symbol);
      control.dataset.tool = tool;
      this.tools.append(control);
      this.toolButtons.set(tool, control);
    }
    const dimensions = element("details", "editor-advanced");
    dimensions.append(element("summary", "", "Grid and Citadel settings"), this.settings);
    this.toolbar.append(this.tools);
    this.root.append(this.details, this.roster, dimensions);
  }

  reset(): void {
    this.tool = "spawn";
    this.spawnId = this.getDoc().spawnPoints[0]?.id ?? "";
    this.pathId = this.getDoc().spawnPoints[0]?.pathIds[0] ?? "";
    this.render();
  }

  instruction(): string {
    const side = decorationSide(this.decoration);
    if (this.tool === "decoration" && side > 1) {
      return `Select the top-left tile of an open ${side}×${side} area.`;
    }
    if (this.tool === "route" && !this.pathId) return "Place a spawn point or select an existing route.";
    if (this.tool === "route" && this.routeComplete()) {
      return "Route connected to the Citadel. Adjust the last waypoint or add another route.";
    }
    return INSTRUCTIONS[this.tool];
  }

  private routeComplete(): boolean {
    const doc = this.getDoc();
    const path = doc.paths.find((p) => p.id === this.pathId);
    const end = path?.waypoints.at(-1);
    return Boolean(path && path.waypoints.length > 1 && end && distanceToCitadel(end, doc.castle) === 0);
  }

  private selectTool(tool: Tool): void {
    this.tool = tool;
    this.render();
    this.onSelection(true);
  }

  private currentSpawn() {
    return this.getDoc().spawnPoints.find((spawn) => spawn.id === this.spawnId);
  }

  render(): void {
    const doc = this.getDoc();
    const spawn = this.currentSpawn();
    const path = doc.paths.find((candidate) => candidate.id === this.pathId);
    for (const [tool, control] of this.toolButtons) {
      control.setAttribute("aria-pressed", String(tool === this.tool ||
        (tool === "spawn" && this.tool === "move-spawn")));
    }

    this.renderDecorationTools();

    const heading = element("div", "editor-section-heading");
    heading.append(element("h3", "", "Spawn points and routes"), element("span", "editor-count", String(doc.spawnPoints.length)));
    this.roster.replaceChildren(heading);
    if (!doc.spawnPoints.length) {
      this.roster.append(element("p", "editor-muted", "Place a spawn point to start your first route."));
    }
    for (const [index, entry] of doc.spawnPoints.entries()) {
      const selected = entry.id === this.spawnId;
      const card = element("div", "editor-lane");
      const title = button(`Spawn ${index + 1}`, () => {
        this.spawnId = entry.id;
        this.pathId = entry.pathIds[0] ?? "";
        this.selectTool("route");
      }, "editor-lane-title");
      title.setAttribute("aria-pressed", String(selected));
      title.append(element("span", "editor-coords", `${entry.position[0] + 1}, ${entry.position[1] + 1}`));
      card.append(title);
      if (selected) {
        const routes = element("div", "editor-route-list");
        entry.pathIds.forEach((id, routeIndex) => {
          const waypoints = doc.paths.find((item) => item.id === id)?.waypoints;
          const end = waypoints?.at(-1);
          const ready = Boolean(waypoints && waypoints.length > 1 && end && distanceToCitadel(end, doc.castle) <= 1);
          const route = button(`Route ${routeIndex + 1}`, () => {
            this.pathId = id;
            this.selectTool("route");
          }, "editor-route");
          route.setAttribute("aria-pressed", String(id === this.pathId));
          route.append(element("span", "editor-route-status", ready ? "Connected" : "In progress"));
          routes.append(route);
        });
        const add = button("+ Route", () => this.addRoute(entry.id), "editor-small");
        const move = button("Move spawn point", () => this.selectTool("move-spawn"), "editor-small");
        card.append(routes, row(add, move));
      }
      this.roster.append(card);
    }
    if (spawn && path && this.tool === "route") {
      const undo = button("Undo waypoint", () => this.trimRoute(), "editor-small");
      undo.disabled = path.waypoints.length <= 1;
      const remove = button("Delete route", () => this.removeLane(this.spawnId, this.pathId), "editor-small editor-danger");
      this.roster.append(row(undo, remove));
    }

    const width = numberField("Columns", doc.gridSize[0], () => {}, { min: 1, max: EDITOR_MAX_GRID_SIDE });
    const depth = numberField("Rows", doc.gridSize[1], () => {}, { min: 1, max: EDITOR_MAX_GRID_SIDE });
    this.settings.replaceChildren(
      row(width, depth, button("Apply grid size", () => {
        const w = width.querySelector("input")!;
        const d = depth.querySelector("input")!;
        if (w.reportValidity() && d.reportValidity()) this.resize([w.valueAsNumber, d.valueAsNumber]);
      }, "editor-small editor-grid-apply")),
      row(
        numberField("Citadel width", doc.castle.size[0], (n) => this.resizeCitadel([n!, doc.castle.size[1]]), { min: 1, max: doc.gridSize[0] }),
        numberField("Citadel depth", doc.castle.size[1], (n) => this.resizeCitadel([doc.castle.size[0], n!]), { min: 1, max: doc.gridSize[1] }),
        numberField("Citadel health", doc.castle.hp, (hp) => {
          const current = this.getDoc();
          this.onChange({ ...current, castle: { ...current.castle, hp: hp! } });
        }, { min: 1, step: "any" }),
      ),
    );
  }

  private renderDecorationTools(): void {
    this.details.replaceChildren();
    if (this.tool !== "decoration") return;

    const deco = this.decoration;
    const large = isLargeDecorationType(deco.type);
    this.details.append(selectField("Decoration type", deco.type, DECORATIONS, (type) => {
      deco.type = type as DecorationTypeKey;
      if (isLargeDecorationType(deco.type)) deco.scale = Math.min(deco.scale, 1);
      this.renderDecorationTools();
      this.details.querySelector("select")?.focus();
      this.onSelection();
    }));
    if (large) {
      this.details.append(selectField("Size", String(deco.size), [["2", "2×2"], ["3", "3×3"]], (size) => {
        deco.size = size === "3" ? 3 : 2;
        this.onSelection();
      }));
    }
    const advanced = element("details", "editor-advanced");
    advanced.append(element("summary", "", "Position and scale"), row(
      numberField("Rotation (°)", deco.rotation, (n) => { deco.rotation = n!; }, { min: -360, step: "any" }),
      numberField("Scale", deco.scale, (n) => { deco.scale = n!; }, { min: 0.01, max: large ? 1 : undefined, step: "any" }),
      numberField("Height", deco.height, (n) => { deco.height = n!; }, { min: -10, step: "any" }),
    ));
    this.details.append(advanced);
  }

  useCell(pos: GridPos): void {
    const doc = this.getDoc();
    const deco = doc.decorations.find((item) => decorationCells(item).some((cell) => sameCell(pos, cell)));
    const spawn = doc.spawnPoints.find((item) => sameCell(pos, item.position));
    const tower = doc.defenses.some((item) => sameCell(pos, item.position));
    if (this.tool === "castle") {
      if (sameCell(pos, doc.castle.position)) return;
      this.setCitadel({ ...doc.castle, position: pos });
    } else if (this.tool === "spawn" || this.tool === "move-spawn") {
      if (spawn && this.tool === "spawn") {
        this.spawnId = spawn.id;
        this.pathId = spawn.pathIds[0] ?? "";
        this.selectTool("route");
        return;
      }
      if (spawn?.id === this.spawnId && this.tool === "move-spawn") return;
      if (spawn || deco || tower || distanceToCitadel(pos, doc.castle) === 0) {
        this.message("Choose an open tile for the spawn point.");
        return;
      }
      if (this.tool === "move-spawn") this.moveSpawn(pos);
      else this.addSpawn(pos);
    } else if (this.tool === "route") {
      this.extendRoute(pos);
    } else if (this.tool === "decoration") {
      this.placeDecoration(doc, pos, deco);
    } else if (deco) {
      this.onChange({ ...doc, decorations: doc.decorations.filter((item) => item !== deco) });
    } else if (spawn) {
      this.removeLane(spawn.id);
    } else if (sameCell(pos, doc.paths.find((path) => path.id === this.pathId)?.waypoints.at(-1) ?? [-1, -1])) {
      this.trimRoute();
    } else {
      this.message("Select a decoration, spawn point, or the last waypoint of the active route.");
    }
  }

  private placeDecoration(doc: MapDocument, pos: GridPos, existing?: DecorationDefinition): void {
    const { height, size, ...style } = this.decoration;
    const anchor = existing ? decorationCells(existing)[0] : pos;
    const replacement: DecorationDefinition = {
      ...style,
      position: [anchor[0], height, anchor[1]],
      ...(isLargeDecorationType(style.type) ? { size } : {}),
    };
    const blocked = decorationCellKeys(doc.decorations.filter((item) => item !== existing));
    for (const cell of pathCellKeySetUnion(doc.paths)) blocked.add(cell);
    for (const item of [...doc.spawnPoints, ...doc.defenses, ...(doc.tutorialObjectives ?? [])]) {
      blocked.add(gridCellKey(...item.position));
    }
    if (decorationCells(replacement).some((cell) => !inMapGrid(cell, doc.gridSize) ||
        distanceToCitadel(cell, doc.castle) === 0 || blocked.has(gridCellKey(...cell)))) {
      const side = decorationSide(replacement);
      this.message(side > 1 ? `Choose an open ${side}×${side} area on the sand.` :
        "Choose a sand tile for the decoration.");
      return;
    }
    this.onChange({
      ...doc, decorations: existing ?
        doc.decorations.map((item) => item === existing ? replacement : item) :
        [...doc.decorations, replacement],
    });
  }

  private setCitadel(castle: MapDocument["castle"]): void {
    const doc = this.getDoc();
    if (!occupiedCitadelFits(doc, castle)) {
      this.message("The Citadel must fit on the grid without overlapping spawn points, decorations, or defenses.");
      return;
    }
    this.onChange({ ...doc, castle });
  }

  private resizeCitadel(size: GridPos): void {
    this.setCitadel({ ...this.getDoc().castle, size });
    this.render();
  }

  private resize(gridSize: GridPos): void {
    const doc = this.getDoc();
    const next = { ...doc, gridSize };
    const positions = [
      ...doc.paths.flatMap((path) => path.waypoints),
      ...doc.spawnPoints.map((spawn) => spawn.position),
      ...doc.decorations.flatMap(decorationCells),
      ...doc.defenses.map((defense) => defense.position),
      ...(doc.tutorialObjectives ?? []).map((objective) => objective.position),
    ];
    if (!occupiedCitadelFits(next, doc.castle) || positions.some((pos) => !inMapGrid(pos, gridSize))) {
      this.message("The grid must contain all pieces and waypoints.");
      return;
    }
    this.onChange(next);
    this.render();
  }

  private addSpawn(pos: GridPos): void {
    const doc = this.getDoc();
    this.spawnId = nextId("spawn", doc.spawnPoints);
    this.pathId = nextId("path", doc.paths);
    this.tool = "route";
    this.onChange({
      ...doc,
      spawnPoints: [...doc.spawnPoints, { id: this.spawnId, position: pos, pathIds: [this.pathId] }],
      paths: [...doc.paths, { id: this.pathId, waypoints: [pos] }],
    });
    this.render();
  }

  private addRoute(spawnId: string): void {
    const doc = this.getDoc();
    const spawn = doc.spawnPoints.find((item) => item.id === spawnId);
    if (!spawn) return;
    this.pathId = nextId("path", doc.paths);
    this.tool = "route";
    this.onChange({
      ...doc,
      spawnPoints: doc.spawnPoints.map((item) => item === spawn ?
        { ...spawn, pathIds: [...spawn.pathIds, this.pathId] } : item),
      paths: [...doc.paths, { id: this.pathId, waypoints: [spawn.position] }],
    });
    this.render();
    this.onSelection(true);
  }

  private moveSpawn(pos: GridPos): void {
    const doc = this.getDoc();
    const spawn = this.currentSpawn();
    if (!spawn) return;
    const shared = doc.spawnPoints.some((other) => other !== spawn &&
      other.pathIds.some((id) => spawn.pathIds.includes(id)));
    if (shared) {
      this.message("This spawn point shares a route. Remove the shared route from this spawn point before moving it.");
      return;
    }
    for (const path of doc.paths) {
      if (spawn.pathIds.includes(path.id) && path.waypoints[1] &&
          (sameCell(pos, path.waypoints[1]) || segmentBlocked(doc, pos, path.waypoints[1]))) {
        this.message("The first segment of each route must stay clear after the move.");
        return;
      }
    }
    this.tool = "route";
    this.onChange({
      ...doc,
      spawnPoints: doc.spawnPoints.map((item) => item === spawn ? { ...spawn, position: pos } : item),
      paths: doc.paths.map((path) => spawn.pathIds.includes(path.id) ?
        { ...path, waypoints: [pos, ...path.waypoints.slice(1)] } : path),
    });
    this.render();
  }

  private extendRoute(pos: GridPos): void {
    const doc = this.getDoc();
    const path = doc.paths.find((item) => item.id === this.pathId);
    const last = path?.waypoints.at(-1);
    if (!path || !last) {
      this.message("Select a route or place a spawn point.");
      return;
    }
    if (sameCell(last, pos)) return;
    if (this.routeComplete()) {
      this.message("Undo the last waypoint to change where the route ends.");
      return;
    }
    if (segmentBlocked(doc, last, pos)) {
      this.message("This segment crosses a decoration, defense, or the Citadel. Choose an open tile.");
      return;
    }
    this.onChange({
      ...doc, paths: doc.paths.map((item) => item === path ?
        { ...path, waypoints: [...path.waypoints, pos] } : item),
    });
    this.render();
  }

  private trimRoute(): void {
    const doc = this.getDoc();
    this.onChange({
      ...doc, paths: doc.paths.map((path) => path.id === this.pathId && path.waypoints.length > 1 ?
        { ...path, waypoints: path.waypoints.slice(0, -1) } : path),
    });
    this.render();
  }

  private removeLane(spawnId: string, pathId?: string): void {
    const doc = this.getDoc();
    const usesLane = (group: { spawnId: string; pathId: string }) =>
      group.spawnId === spawnId && (pathId === undefined || group.pathId === pathId);
    if (doc.waves.some((wave) => wave.groups.some(usesLane)) &&
        !window.confirm("Also delete the enemy groups that use this route?")) return;
    const spawnPoints = pathId ? doc.spawnPoints.map((spawn) => spawn.id === spawnId ?
      { ...spawn, pathIds: spawn.pathIds.filter((id) => id !== pathId) } : spawn) :
      doc.spawnPoints.filter((spawn) => spawn.id !== spawnId);
    const removed = doc.spawnPoints.find((spawn) => spawn.id === spawnId);
    const candidates = pathId ? [pathId] : removed?.pathIds ?? [];
    const paths = doc.paths.filter((path) => !candidates.includes(path.id) ||
      spawnPoints.some((spawn) => spawn.pathIds.includes(path.id)));
    const current = spawnPoints.find((spawn) => spawn.id === this.spawnId) ?? spawnPoints[0];
    this.spawnId = current?.id ?? "";
    this.pathId = current?.pathIds.includes(this.pathId) ? this.pathId : current?.pathIds[0] ?? "";
    this.onChange({
      ...doc, spawnPoints, paths,
      waves: doc.waves.map((wave) => ({ ...wave, groups: wave.groups.filter((group) => !usesLane(group)) })),
    });
    this.render();
  }
}

function nextId(prefix: string, items: readonly { id: string }[]): string {
  const used = new Set(items.map((item) => item.id));
  let index = 1;
  while (used.has(`${prefix}_${index}`)) index++;
  return `${prefix}_${index}`;
}

function segmentBlocked(doc: MapDocument, start: GridPos, end: GridPos): boolean {
  const blocked = decorationCellKeys(doc.decorations);
  for (const defense of doc.defenses) blocked.add(gridCellKey(...defense.position));
  return cellsAlongSegment(start, end).some((cell) =>
    blocked.has(gridCellKey(...cell)) ||
    (!sameCell(cell, end) && distanceToCitadel(cell, doc.castle) === 0));
}
