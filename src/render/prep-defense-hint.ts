import { tr } from "../i18n/runtime.js";
import { Mesh, MeshBasicMaterial, RingGeometry, type Scene } from "three";
import { ARMORY_DISPLAY_NAME } from "../i18n/armory.js";
import type { GameSession } from "../game/game-session.js";
import type { MapDocument } from "../game/map-types.js";
import type { DefenseLevel, DefenseTypeKey, GridPos } from "../game/types.js";
import type { TutorialObjective } from "../game/tutorial-objectives.js";
import { coveredWaveSpawnIds, type WaveDefenseHint } from "../game/wave-defense-hint.js";
import { MAP_TILE_SURFACE_Y, worldFromGrid } from "./board.js";

const INPUT_SETTLE_MS = 150;
const TILE_MARKER_INNER_RADIUS = 0.58;
const TILE_MARKER_OUTER_RADIUS = 0.66;
const TILE_MARKER_Y = MAP_TILE_SURFACE_Y + 0.018;

export class PrepDefenseHint {
  private readonly marker = new Mesh(
    new RingGeometry(TILE_MARKER_INNER_RADIUS, TILE_MARKER_OUTER_RADIUS, 4, 1, Math.PI / 4),
    new MeshBasicMaterial({ color: 0xffd989, depthTest: false, depthWrite: false, fog: false }),
  );
  private key: string | undefined;
  private worker: Worker | undefined;
  private timer: number | undefined;
  private targetPosition: GridPos | undefined;
  private hovering = false;
  private focused = false;
  private readonly onPointerEnter = () => { this.hovering = true; this.syncMarker(); };
  private readonly onPointerLeave = () => { this.hovering = false; this.syncMarker(); };
  private readonly onFocus = () => { this.focused = true; this.syncMarker(); };
  private readonly onBlur = () => { this.focused = false; this.syncMarker(); };

  get focusPosition(): GridPos | undefined {
    return this.hovering || this.focused ? this.targetPosition : undefined;
  }

  private syncMarker(): void {
    this.marker.visible = this.focusPosition !== undefined;
  }

  constructor(
    private readonly status: HTMLElement,
    scene: Scene,
    private readonly session: GameSession,
    private readonly doc: MapDocument,
  ) {
    this.marker.name = "prep-defense-target";
    this.marker.renderOrder = 20;
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    scene.add(this.marker);
    status.addEventListener("pointerenter", this.onPointerEnter);
    status.addEventListener("pointerleave", this.onPointerLeave);
    status.addEventListener("focus", this.onFocus);
    status.addEventListener("blur", this.onBlur);
  }

  sync(show: boolean): void {
    const session = this.session;
    if (!show || session.getOutcome() !== "playing" || session.waveDirector.getPhase() !== "prep" ||
        (session.tutorial && !session.getDueTutorialObjective())) {
      if (this.key !== undefined) this.clear();
      return;
    }

    const key = JSON.stringify([
      session.waveDirector.getWaveIndex(),
      session.economy.getShells(),
      session.castle.getCurrentHp(),
      session.map.getDefenses(),
      session.tutorial?.remaining,
    ]);
    if (key === this.key) return;

    this.clear();
    this.key = key;
    const objective = session.getDueTutorialObjective();
    if (objective) {
      this.showTutorialObjective(objective);
      this.status.hidden = false;
    } else {
      this.timer = window.setTimeout(() => this.evaluate(), INPUT_SETTLE_MS);
    }
  }

  private evaluate(): void {
    this.timer = undefined;
    const snapshot = this.session.snapshotWavePrep();
    if (!snapshot) return;

    const worker = new Worker(new URL("../game/wave-defense-hint.worker.ts", import.meta.url), { type: "module" });
    this.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<WaveDefenseHint>) => {
      if (this.worker !== worker) return;
      worker.terminate();
      this.worker = undefined;
      this.showResult(data);
    };
    worker.onerror = () => {
      if (this.worker !== worker) return;
      worker.terminate();
      this.worker = undefined;
      this.showResult({ kind: "unavailable" });
    };
    this.status.textContent = tr("Checking next wave…", "Verificando próxima onda…");
    this.status.hidden = false;
    worker.postMessage(snapshot);
  }

  private showResult(result: WaveDefenseHint): void {
    switch (result.kind) {
      case "build": {
        const { purchase: { type, position: [x, z], cost }, hpSaved, damagePrevented, survives } = result;
        const estimate = survives
          ? tr(`saves ~${hpSaved} HP`, `preserva ~${hpSaved} de vida`)
          : tr(`blocks ~${damagePrevented} damage. More defense needed.`, `bloqueia ~${damagePrevented} de dano. Mais defesas são necessárias.`);
        this.showTarget(type, [x, z], 1,
          tr(`Place ${ARMORY_DISPLAY_NAME[type]} at (${x}, ${z}) · ${cost} shells · ${estimate}`, `Posicione ${ARMORY_DISPLAY_NAME[type]} em (${x}, ${z}) · ${cost} conchas · ${estimate}`));
        break;
      }
      case "safe":
        this.status.textContent = tr("Current defenses are projected to protect all citadel HP.", "As defesas atuais devem proteger toda a vida da Cidadela.");
        break;
      case "no-improvement":
        this.status.textContent = tr("No single affordable tower is projected to reduce citadel damage.", "Nenhuma torre acessível sozinha deve reduzir o dano à Cidadela.");
        break;
      case "no-build":
        this.status.textContent = tr("No affordable tower can cover the next wave’s routes.", "Nenhuma torre acessível cobre as rotas da próxima onda.");
        break;
      case "unavailable":
        this.status.textContent = tr("Next-wave estimate unavailable.", "Estimativa da próxima onda indisponível.");
        break;
    }
  }

  private showTutorialObjective(objective: TutorialObjective): void {
    const { defense: type, position: [x, z] } = objective;
    const hasTower = !!this.session.map.getDefenseAt(objective.position);
    const upgrading = objective.action === "upgrade" && hasTower;
    const level = objective.action === "upgrade" && hasTower ? objective.level : 1;
    const action = upgrading ? tr(`Upgrade ${ARMORY_DISPLAY_NAME[type]} to level ${level}`, `Melhore ${ARMORY_DISPLAY_NAME[type]} para nível ${level}`)
      : tr(`${objective.action === "upgrade" ? "Rebuild" : "Place"} ${ARMORY_DISPLAY_NAME[type]}`, `${objective.action === "upgrade" ? "Reconstrua" : "Posicione"} ${ARMORY_DISPLAY_NAME[type]}`);
    this.showTarget(type, [x, z], level, tr(`${action} at (${x}, ${z})`, `${action} em (${x}, ${z})`));
  }

  private showTarget(type: DefenseTypeKey, position: GridPos, level: DefenseLevel, text: string): void {
    const wave = this.session.map.getWaves()[this.session.waveDirector.getWaveIndex()];
    const ids = wave ? coveredWaveSpawnIds(this.doc, wave, { type, position }, level) : [];
    const labels = this.doc.spawnPoints.flatMap(({ id }, index) => ids.includes(id)
      ? [`${index < 26 ? String.fromCharCode(65 + index) : index + 1} (Spawn ${index + 1})`] : []);
    this.status.textContent = tr(`${text} · Covers: ${labels.length ? labels.join(", ") : "none"}`, `${text} · Cobre: ${labels.length ? labels.join(", ") : "nenhuma"}`);
    this.status.tabIndex = 0;
    this.marker.position.copy(worldFromGrid(...position, this.doc, TILE_MARKER_Y));
    this.targetPosition = position;
    this.syncMarker();
  }

  private clear(): void {
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.worker?.terminate();
    this.worker = undefined;
    this.key = undefined;
    this.status.hidden = true;
    this.status.textContent = "";
    this.targetPosition = undefined;
    this.status.removeAttribute("tabindex");
    this.syncMarker();
  }

  dispose(): void {
    this.clear();
    this.status.removeEventListener("pointerenter", this.onPointerEnter);
    this.status.removeEventListener("pointerleave", this.onPointerLeave);
    this.status.removeEventListener("focus", this.onFocus);
    this.status.removeEventListener("blur", this.onBlur);
    this.marker.removeFromParent();
    this.marker.geometry.dispose();
    this.marker.material.dispose();
  }
}
