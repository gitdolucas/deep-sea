import { OrthographicCamera, Vector3 } from "three";
import { BUBBLE_BURST } from "../game/bubble-burst.js";
import type { BubbleProjectileState } from "../game/bubble-projectiles.js";
import type { EnemyController } from "../game/enemy-controller.js";
import type { MapDocument } from "../game/map-types.js";
import type { GridPos } from "../game/types.js";
import { GameApp } from "./GameApp.js";
import { worldFromGrid } from "./board.js";
import { loadSceneAssets } from "./scene-assets.js";
import axial from "../../data/experiments/bubble-burst-axial.json" with { type: "json" };
import transverse from "../../data/experiments/bubble-burst-transverse.json" with { type: "json" };

const params = new URLSearchParams(location.search);
const isTransverse = params.get("scenario") === "transverse";
const mode = params.get("mode") === "spread" ? "spread" : "sweep";
const doc = (isTransverse ? transverse : axial) as unknown as MapDocument;
const tower = doc.defenses[0]!;
const size = { width: 640, height: 420, bubbleAttackMode: mode } as const;
const header = 64;
const footer = 44;
const canvas = document.querySelector<HTMLCanvasElement>("#frame")!;
canvas.width = size.width;
canvas.height = size.height + header + footer;
const ctx = canvas.getContext("2d", { alpha: false })!;
const controls = document.querySelector<HTMLElement>("#controls")!;
controls.hidden = params.has("capture");
document.querySelector("#replay")?.addEventListener("click", () => location.reload());

const assets = await loadSceneAssets(doc.waves, [], doc.decorations);
const app = new GameApp(doc, document.querySelector<HTMLElement>("#source")!, null, ...assets, size);
app.session.delayDefenseFire(tower.id, 6.25);

const widthTiles = 9.5;
const heightTiles = widthTiles * size.height / size.width;
const camera = new OrthographicCamera(-widthTiles / 2, widthTiles / 2, heightTiles / 2, -heightTiles / 2, .1, 100);
const focus = worldFromGrid(isTransverse ? 9 : 10, isTransverse ? 4.9 : 4.2, doc, .1);
camera.position.copy(focus).add(new Vector3(0, 17, 7.2));
camera.lookAt(focus);
camera.updateMatrixWorld();

const fps = 24;
const simulationFps = 120;
const preRollFrames = Math.round(5.85 * simulationFps);
const duration = 2.4;
const totalFrames = Math.round(duration * fps);

let simulationFrame = 0;
let nextFrame = 0;
const seen = new WeakSet<BubbleProjectileState>();
const knownEnemies = new Set<EnemyController>();
const directions: { origin: GridPos; vgx: number; vgz: number; length: number; at: number }[] = [];
const color = mode === "sweep" ? "#76fff2" : "#ffd199";

function advance(render = false): HTMLCanvasElement {
  const frame = app.captureFrame(1 / simulationFps, camera, render ? () => {} : undefined);
  simulationFrame++;
  const t = simulationFrame / simulationFps;
  for (const enemy of app.session.getEnemies().values()) knownEnemies.add(enemy);
  for (const p of app.session.getBubbleProjectiles()) {
    if (seen.has(p)) continue;
    seen.add(p);
    directions.push({ origin: p.origin, vgx: p.vgx, vgz: p.vgz, length: p.maxTravel, at: t });
  }
  // Isolate one attack cycle; never interrupt an already started burst.
  if (app.session.getMatchStats().bubblesFired > 0) app.session.delayDefenseFire(tower.id, 99);
  return frame;
}

function project(gx: number, gz: number, y: number): GridPos {
  const v = worldFromGrid(gx, gz, doc, y).project(camera);
  return [(v.x * .5 + .5) * size.width, (1 - (v.y * .5 + .5)) * size.height + header];
}

function compose(frame: HTMLCanvasElement): void {
  const t = simulationFrame / simulationFps;
  const shots = app.session.getMatchStats().bubblesFired;
  ctx.fillStyle = "#091727";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(frame, 0, header, size.width, size.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, header, size.width, size.height);
  ctx.clip();
  // Diagnostic overlay sampled from the actual runtime projectile directions.
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 8]);
  for (const ray of directions) {
    const age = t - ray.at;
    if (age > 1.15) continue;
    ctx.globalAlpha = .38 * (1 - age / 1.15);
    const [x, z] = ray.origin;
    const [sx, sy] = project(x, z, .16);
    const [ex, ey] = project(x + ray.vgx * ray.length, z + ray.vgz * ray.length, .16);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = "#102336";
  ctx.fillRect(0, 0, size.width, header);
  ctx.fillStyle = color;
  ctx.font = "bold 20px system-ui";
  ctx.fillText(mode === "sweep" ? "RAJADA · PADRÃO" : "LEQUE · ANTERIOR", 18, 26);
  ctx.font = "13px system-ui";
  ctx.fillStyle = "#a8bdd1";
  ctx.fillText(isTransverse ? "Canhão lateral • passagem transversal" : "Canhão alinhado • fila indiana", 18, 46);
  ctx.textAlign = "right";
  ctx.fillStyle = "#e6f7ff";
  ctx.font = "bold 20px system-ui";
  ctx.fillText(`${shots} / ${mode === "sweep" ? BUBBLE_BURST.count : 5}`, size.width - 20, 26);
  ctx.font = "13px system-ui";
  ctx.fillStyle = "#a8bdd1";
  ctx.fillText("bolhas disparadas", size.width - 20, 46);
  ctx.textAlign = "left";
  ctx.fillStyle = "#c4d7e7";
  ctx.font = "13px system-ui";
  ctx.fillText("Linhas tracejadas: direção dos tiros", 18, canvas.height - 17);
  ctx.textAlign = "right";
  const hit = [...knownEnemies].filter(e => e.hp < e.maxHp).length;
  ctx.fillText(`Inimigos atingidos: ${hit}`, size.width - 20, canvas.height - 17);
  ctx.textAlign = "left";
}

function frame(index: number): string {
  if (index !== nextFrame) throw new Error("Capture frames must be sequential.");
  const end = preRollFrames + (index + 1) * simulationFps / fps;
  while (simulationFrame < end - 1) advance();
  compose(advance(true));
  nextFrame++;
  return canvas.toDataURL("image/png").split(",")[1]!;
}

const lab = { fps, totalFrames, frame };
Object.assign(window, { bubbleBurstLab: lab });
if (!params.has("capture")) {
  const animate = () => {
    if (nextFrame >= totalFrames) return;
    frame(nextFrame);
    window.setTimeout(animate, 1000 / fps);
  };
  animate();
}
