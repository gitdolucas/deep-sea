import { tr } from "../i18n/runtime.js";
import * as THREE from "three";
import type { MapDocument } from "../game/map-types.js";
import {
  classifyMapCellSurface, createMapCellSurfaceContext,
} from "../game/map-cell-surface.js";
import { gridCellKey, pathCellKeySet } from "../game/path-cells.js";
import type { GridPos } from "../game/types.js";
import { buildMapBoard, type MapBoard } from "./board.js";
import { loadCitadelModels, type CitadelModels } from "./citadel-models.js";
import { buildDecorationsGroup } from "./decorations.js";
import { loadMapTileModels, type MapTileModels } from "./map-tile-models.js";
import { button, element } from "./map-builder-fields.js";
import { MAP_BOARD_BORDER_WIDTH, MAP_CAMERA_OFFSET, MAP_SAND_BORDER, MAP_STONE_BORDER_WIDTH } from "./constants.js";

const CELL_NAMES = {
  castle: tr("Citadel", "Cidadela"), spawn: tr("Spawn point", "Ponto de origem"), path: tr("Route", "Rota"), decoration: tr("Decoration", "Decoração"), sand: tr("Sand", "Areia"),
} as const;

type PreviewSelection = { spawnId?: string; pathIds: readonly string[]; editable: boolean };

export class MapBuilderPreview {
  readonly root = element("section", "editor-preview");
  private readonly host = element("div", "editor-preview-host");
  private readonly surface = element("div", "editor-preview-surface");
  private readonly frame = element("div", "editor-preview-frame");
  private readonly playable = element("div", "editor-preview-playable");
  private readonly grid = element("div", "editor-preview-grid");
  private readonly vectors = element("canvas", "editor-preview-vectors");
  private readonly modeInfo = element("p", "editor-preview-instruction");
  private readonly sizeLabel = element("span", "editor-preview-size");
  private readonly planButton = button(tr("Top view", "Vista superior"), () => this.setAngle(false));
  private readonly angleButton = button(tr("3D view", "Vista 3D"), () => this.setAngle(true));
  private readonly zoomButton = button("+", () => {
    this.zoomed = !this.zoomed;
    this.zoomButton.setAttribute("aria-pressed", String(this.zoomed));
    this.zoomButton.textContent = this.zoomed ? "−" : "+";
    this.requestDraw();
  });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private renderer?: THREE.WebGLRenderer;
  private board?: MapBoard;
  private props?: THREE.Group;
  private tiles?: MapTileModels;
  private citadel?: CitadelModels;
  private doc?: MapDocument;
  private selection: PreviewSelection = { pathIds: [], editable: true };
  private angled = false;
  private zoomed = false;
  private instruction = "";
  private cells: HTMLButtonElement[] = [];
  private focusIndex = 0;
  private pending = 0;

  constructor(private readonly onCell: (pos: GridPos) => void) {
    const heading = element("div", "editor-preview-heading");
    const mode = element("div", "editor-view-switch");
    mode.setAttribute("role", "group");
    mode.setAttribute("aria-label", tr("Map view", "Vista do mapa"));
    this.zoomButton.setAttribute("aria-label", tr("Zoom top view", "Zoom da vista superior"));
    this.zoomButton.setAttribute("aria-pressed", "false");
    mode.append(this.planButton, this.angleButton, this.zoomButton);
    heading.append(element("h2", "", "Board"), this.sizeLabel, mode);
    const legend = element("div", "editor-legend");
    for (const kind of ["castle", "spawn", "path", "decoration", "sand"] as const) {
      const item = element("span", "", CELL_NAMES[kind]);
      item.dataset.kind = kind;
      legend.append(item);
    }
    this.grid.setAttribute("role", "group");
    this.grid.setAttribute("aria-label", tr("Map tiles", "Casas do mapa"));
    this.vectors.setAttribute("aria-hidden", "true");
    this.playable.append(this.vectors, this.grid);
    this.frame.append(this.playable);
    this.surface.append(this.frame);
    this.host.append(this.surface);
    this.root.append(heading, this.host, this.modeInfo, legend);
    this.sizeLabel.setAttribute("aria-label", tr("Board dimensions", "Dimensões do tabuleiro"));
    new ResizeObserver(() => this.requestDraw()).observe(this.host);

    this.scene.background = new THREE.Color(0x071b24);
    this.scene.add(new THREE.HemisphereLight(0xd9f5ff, 0x557086, 1.8));
    const key = new THREE.DirectionalLight(0xc3f5ff, 2.3);
    key.position.set(-4, 9, 6);
    this.scene.add(key);
    try {
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.domElement.className = "editor-preview-canvas";
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        this.frame.dataset.rendered = "false";
        this.angleButton.disabled = true;
        this.setAngle(false);
      });
      renderer.domElement.addEventListener("webglcontextrestored", () => {
        this.angleButton.disabled = false;
        this.requestDraw();
      });
      this.frame.prepend(renderer.domElement);
      this.renderer = renderer;
      void Promise.all([loadMapTileModels(undefined, undefined, true), loadCitadelModels()]).then(([tiles, citadel]) => {
        this.tiles = tiles;
        this.citadel = citadel;
        this.rebuildScene();
        this.requestDraw();
      });
    } catch {
      this.angleButton.disabled = true;
      this.angleButton.title = tr("3D view unavailable in this browser", "Vista 3D indisponível neste navegador");
    }
    this.setAngle(false);
  }

  setAngle(angled: boolean): void {
    if (angled && this.angleButton.disabled) return;
    this.angled = angled;
    this.planButton.setAttribute("aria-pressed", String(!angled));
    this.angleButton.setAttribute("aria-pressed", String(angled));
    this.frame.dataset.angled = String(angled);
    this.grid.hidden = angled;
    this.vectors.hidden = angled;
    this.zoomButton.hidden = angled;
    this.updateInstruction();
    this.requestDraw();
  }

  update(doc: MapDocument, selection: PreviewSelection, instruction: string): void {
    const previous = this.doc;
    const prevSize = previous?.gridSize;
    this.doc = doc;
    this.selection = selection;
    const [width, depth] = doc.gridSize;
    this.sizeLabel.textContent = `${width} × ${depth}`;
    this.instruction = instruction;
    this.updateInstruction();
    if (prevSize?.[0] !== width || prevSize[1] !== depth) this.buildGrid(width, depth);
    this.updateGrid(doc);
    if (!previous || previous.gridSize !== doc.gridSize || previous.castle !== doc.castle ||
        previous.spawnPoints !== doc.spawnPoints || previous.paths !== doc.paths ||
        previous.decorations !== doc.decorations || previous.terrain !== doc.terrain) {
      this.rebuildScene();
    }
    this.requestDraw();
  }

  private updateInstruction(): void {
    this.modeInfo.textContent = this.angled && this.selection.editable ?
      tr("Switch to top view to edit the map.", "Mude para a vista superior para editar o mapa.") : this.instruction;
  }

  private buildGrid(width: number, depth: number): void {
    const refocus = this.grid.contains(document.activeElement);
    this.focusIndex = Math.min(this.focusIndex, width * depth - 1);
    const cells: HTMLButtonElement[] = [];
    this.grid.style.gridTemplateColumns = `repeat(${width}, 1fr)`;
    for (let z = 0; z < depth; z++) {
      for (let x = 0; x < width; x++) {
        const index = cells.length;
        const cell = button("", () => {
          if (this.selection.editable) this.onCell([x, z]);
        }, "editor-cell");
        cell.dataset.cell = gridCellKey(x, z);
        cell.tabIndex = index === this.focusIndex ? 0 : -1;
        cell.addEventListener("focus", () => {
          this.cells[this.focusIndex].tabIndex = -1;
          this.focusIndex = index;
          cell.tabIndex = 0;
        });
        cell.addEventListener("keydown", (event) => {
          const [dx, dz] = ({
            ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
          } as Record<string, [number, number]>)[event.key] ?? [0, 0];
          if (!dx && !dz) return;
          event.preventDefault();
          const nx = x + dx;
          const nz = z + dz;
          if (nx >= 0 && nx < width && nz >= 0 && nz < depth) cells[nz * width + nx].focus();
        });
        cells.push(cell);
      }
    }
    this.cells = cells;
    this.grid.replaceChildren(...cells);
    if (refocus) cells[this.focusIndex].focus();
  }

  private updateGrid(doc: MapDocument): void {
    const ctx = createMapCellSurfaceContext(doc);
    const selected = doc.paths.filter((path) => this.selection.pathIds.includes(path.id));
    const active = new Set(selected.flatMap((path) => [...pathCellKeySet(path.waypoints)]));
    const spawns = new Map(doc.spawnPoints.map((s, i) => [gridCellKey(...s.position), { ...s, label: i + 1 }]));
    const towers = new Set(doc.defenses.map((d) => gridCellKey(...d.position)));
    const [w] = doc.gridSize;
    for (const [index, cell] of this.cells.entries()) {
      const x = index % w;
      const z = Math.floor(index / w);
      const key = gridCellKey(x, z);
      const kind = classifyMapCellSurface(ctx, x, z).surfaceKind;
      const spawn = spawns.get(key);
      const tower = towers.has(key);
      const origin = x === doc.castle.position[0] && z === doc.castle.position[1];
      cell.dataset.kind = kind;
      cell.dataset.selected = String(active.has(key) || Boolean(spawn && spawn.id === this.selection.spawnId));
      cell.dataset.tower = String(tower);
      cell.textContent = spawn ? String(spawn.label) : origin ? "◇" : tower ? "✦" : "";
      const label = spawn ? tr(`Spawn ${spawn.label}`, `Origem ${spawn.label}`) : tower ? tr("Starting defense", "Defesa inicial") : CELL_NAMES[kind];
      cell.setAttribute("aria-label", tr(`${label}, column ${x + 1}, row ${z + 1}`, `${label}, coluna ${x + 1}, linha ${z + 1}`));
      cell.setAttribute("aria-disabled", String(!this.selection.editable));
    }
    this.grid.dataset.editable = String(this.selection.editable);
  }

  private rebuildScene(): void {
    if (!this.doc || !this.renderer) return;
    if (this.board) {
      this.board.disposeTileVisuals();
      this.board.citadel.dispose();
      disposePreviewObjects(this.board.root);
    }
    if (this.props) disposePreviewObjects(this.props);
    this.board = buildMapBoard(this.doc, { tileModels: this.tiles, citadelModels: this.citadel });
    this.props = buildDecorationsGroup(this.doc, this.tiles);
    this.scene.add(this.board.root, this.props);
  }

  private requestDraw(): void {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.draw();
    });
  }

  private draw(): void {
    const doc = this.doc;
    const availableWidth = this.host.clientWidth;
    const availableHeight = this.host.clientHeight;
    if (!doc || !availableWidth || !availableHeight) return;
    const [w, d] = doc.gridSize;
    const renderer = this.renderer && !this.renderer.getContext().isContextLost() ? this.renderer : undefined;
    const borderWidth = this.angled ? MAP_BOARD_BORDER_WIDTH : MAP_STONE_BORDER_WIDTH + MAP_SAND_BORDER.bandWidth;
    const padding = renderer ? borderWidth * 2 : 0;
    const boardWidth = w + padding;
    const boardDepth = d + padding;
    const aspect = this.angled ? availableWidth / availableHeight : boardWidth / boardDepth;
    const fitWidth = Math.min(availableWidth - 24, (availableHeight - 24) * aspect);
    const width = this.zoomed && !this.angled ? Math.max(fitWidth, boardWidth * 52) : fitWidth;
    const height = width / aspect;
    this.frame.style.width = `${width}px`;
    this.frame.style.height = `${height}px`;
    this.surface.style.width = `${Math.max(width + 24, availableWidth)}px`;
    this.surface.style.height = `${Math.max(height + 24, availableHeight)}px`;

    if (renderer) {
      const size = Math.max(boardWidth, boardDepth);
      const angleSpan = Math.max(boardWidth * 0.9 + boardDepth * 0.6, (boardWidth * 0.5 + boardDepth * 0.7) * aspect) + 2;
      const cameraWidth = this.angled ? angleSpan : boardWidth;
      const cameraDepth = this.angled ? angleSpan / aspect : boardDepth;
      this.camera.left = -cameraWidth / 2;
      this.camera.right = cameraWidth / 2;
      this.camera.top = cameraDepth / 2;
      this.camera.bottom = -cameraDepth / 2;
      this.camera.far = size * 8 + 10;
      this.camera.up.set(0, this.angled ? 1 : 0, this.angled ? 0 : -1);
      if (this.angled) this.camera.position.set(...MAP_CAMERA_OFFSET).setLength(size * 2.5);
      else this.camera.position.set(0, size * 2, 0);
      this.camera.lookAt(0, 0, 0);
      this.camera.updateProjectionMatrix();
      const canvas = renderer.domElement;
      const ratio = Math.min(window.devicePixelRatio, 2, renderer.capabilities.maxTextureSize / Math.max(width, height));
      if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
      if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
        renderer.setSize(width, height, false);
      }
      renderer.render(this.scene, this.camera);
      this.frame.dataset.rendered = "true";
    }
    if (!this.angled) {
      const playableWidth = width * w / boardWidth;
      const playableHeight = height * d / boardDepth;
      this.playable.style.width = `${playableWidth}px`;
      this.playable.style.height = `${playableHeight}px`;
      this.drawRoutes(doc, playableWidth, playableHeight);
    }
  }

  private drawRoutes(doc: MapDocument, width: number, height: number): void {
    const canvas = this.vectors;
    const ratio = Math.min(window.devicePixelRatio, 2, 4096 / Math.max(width, height));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    const pitch = width / doc.gridSize[0];
    const toPixels = ([x, z]: GridPos): [number, number] => [(x + 0.5) * pitch, (z + 0.5) * pitch];
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const path of doc.paths) {
      const points = path.waypoints.map(toPixels);
      if (!points.length) continue;
      const selected = this.selection.pathIds.includes(path.id);
      ctx.strokeStyle = selected ? "#8bffdc" : "#53bba88c";
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = selected ? 2.6 : 1.5;
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (const point of points.slice(1)) ctx.lineTo(...point);
      ctx.stroke();
      if (!selected) continue;
      for (const [i, [x, y]] of points.slice(1).entries()) {
        const [ax, ay] = points[i];
        const angle = Math.atan2(y - ay, x - ax);
        const mx = (ax + x) / 2;
        const my = (ay + y) / 2;
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-3, -4);
        ctx.lineTo(2, 0);
        ctx.lineTo(-3, 4);
        ctx.stroke();
        ctx.restore();
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function disposePreviewObjects(root: THREE.Object3D): void {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  const textures = new Set<THREE.Texture>();
  const props = root.name === "decorations" ? root : root.getObjectByName("citadel");
  root.traverse((object) => {
    if (object instanceof THREE.Mesh && object.name === "cell_top_cap" &&
        object.material instanceof THREE.MeshStandardMaterial) {
      if (object.material.map) textures.add(object.material.map);
      materials.add(object.material);
    }
  });
  props?.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    if (!object.geometry.userData.sharedCitadelModel && !object.geometry.userData.sharedMapTileModel) {
      geometries.add(object.geometry);
    }
    for (const material of [object.material].flat()) materials.add(material);
  });
  for (const texture of textures) texture.dispose();
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
  root.removeFromParent();
}
