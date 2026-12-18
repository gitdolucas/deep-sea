import { Mesh, MeshBasicMaterial, RingGeometry, type Scene } from "three";
import { ARMORY_DISPLAY_NAME } from "../game/defense-armory-meta.js";
import type { GameSession } from "../game/game-session.js";
import type { MapDocument } from "../game/map-types.js";
import type { WaveDefenseHint } from "../game/wave-defense-hint.js";
import { MAP_TILE_SURFACE_Y, worldFromGrid } from "./board.js";

const INPUT_SETTLE_MS = 150;
const TILE_MARKER_INNER_RADIUS = 0.58;
const TILE_MARKER_OUTER_RADIUS = 0.66;
const TILE_MARKER_Y = MAP_TILE_SURFACE_Y + 0.018;

export class PrepDefenseHint {
  private readonly marker = new Mesh(
    new RingGeometry(TILE_MARKER_INNER_RADIUS, TILE_MARKER_OUTER_RADIUS, 4, 1, Math.PI / 4),
    new MeshBasicMaterial({ color: 0xffd989, depthWrite: false }),
  );
  private key: string | undefined;
  private worker: Worker | undefined;
  private timer: number | undefined;

  constructor(
    private readonly status: HTMLElement,
    scene: Scene,
    private readonly session: GameSession,
    private readonly doc: MapDocument,
  ) {
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    scene.add(this.marker);
  }

  sync(show: boolean): void {
    const session = this.session;
    if (!show || session.getOutcome() !== "playing" || session.waveDirector.getPhase() !== "prep" ||
        (session.tutorial && !session.getTutorialBuildTarget())) {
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
    this.timer = window.setTimeout(() => this.evaluate(), INPUT_SETTLE_MS);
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
    this.status.textContent = "Checking next wave…";
    this.status.hidden = false;
    worker.postMessage(snapshot);
  }

  private showResult(result: WaveDefenseHint): void {
    switch (result.kind) {
      case "build": {
        const { purchase: { type, position: [x, z], cost }, hpSaved, damagePrevented, survives } = result;
        const estimate = survives
          ? `saves ~${hpSaved} HP`
          : `blocks ~${damagePrevented} damage. More defense needed.`;
        this.status.textContent = `Place ${ARMORY_DISPLAY_NAME[type]} at (${x}, ${z}) · ${cost} shells · ${estimate}`;
        this.marker.position.copy(worldFromGrid(x, z, this.doc, TILE_MARKER_Y));
        this.marker.visible = true;
        break;
      }
      case "safe":
        this.status.textContent = "Current defenses are projected to protect all citadel HP.";
        break;
      case "no-improvement":
        this.status.textContent = "No single affordable tower is projected to reduce citadel damage.";
        break;
      case "no-build":
        this.status.textContent = "No affordable tower can cover the next wave’s routes.";
        break;
      case "unavailable":
        this.status.textContent = "Next-wave estimate unavailable.";
        break;
    }
  }

  private clear(): void {
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.worker?.terminate();
    this.worker = undefined;
    this.key = undefined;
    this.status.hidden = true;
    this.status.textContent = "";
    this.marker.visible = false;
  }

  dispose(): void {
    this.clear();
    this.marker.removeFromParent();
    this.marker.geometry.dispose();
    this.marker.material.dispose();
  }
}
