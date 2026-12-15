import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import type { GameSession } from "../game/game-session.js";
import { GameApp } from "./GameApp.js";
import { mapGridOrigin } from "./board.js";
import { PROMO_MAP } from "./promo-scenario.js";
import { renderPromoSplash } from "./promo-splash.js";
import { loadSceneAssets } from "./scene-assets.js";

const DURATION = 15;
const LOGO_START = 14;
const OUTPUT_FPS = 30;
const SIM_FPS = 120;
const SAFE_WIDTH = 1080;
const SAFE_HEIGHT = 1920;
type Point = readonly [x: number, y: number, z: number];
type Shot = {
  end: number;
  play: readonly [number, number];
  subject: readonly [Point, Point];
  offset: readonly [Point, Point];
  fov: number;
  follow?: "cannon" | "eel" | "boss";
};

// Shot positions use the same tile coordinates as the battle. Offsets describe the drone's rail.
const SHOTS: readonly Shot[] = [
  { end: 1.4, play: [4.19, 5.32], subject: [[4, .62, 8.72], [3.65, .58, 9.36]], offset: [[-2.1, 2.45, 3.5], [-1.25, 1.65, 2.5]], fov: 60 },
  { end: 2.85, play: [5.32, 6.12], subject: [[6, .24, 10], [6.1, .3, 10.3]], offset: [[-.9, 17.5, -8.8], [4, 15.7, -9.4]], fov: 65 },
  { end: 4.15, play: [6.12, 6.95], subject: [[9.72, .52, 7], [9.1, .58, 7.2]], offset: [[1.2, 1.05, -2.75], [.65, 1.4, -2.35]], fov: 58, follow: "eel" },
  { end: 5.35, play: [6.95, 7.86], subject: [[9.6, .55, 8.1], [10.3, .5, 7.1]], offset: [[2.3, 3.75, 3.35], [1.2, 2.45, 2.1]], fov: 57 },
  { end: 6.45, play: [7.86, 8.35], subject: [[5.5, .6, 11.8], [5, .62, 13.3]], offset: [[-5.3, 7.8, 5], [-2.6, 4.1, 3.5]], fov: 61 },
  { end: 7.4, play: [8.36, 8.54], subject: [[4.88, .6, 13.55], [4.22, .6, 11.31]], offset: [[1.2, .88, 1.5], [.85, .72, 1.7]], fov: 66, follow: "cannon" },
  { end: 8.25, play: [8.54, 9.23], subject: [[4, .85, 10.65], [4, .63, 10.35]], offset: [[1.7, 2.1, 2.5], [1.1, 2.35, 2.6]], fov: 60 },
  { end: 9.12, play: [9.23, 9.92], subject: [[4, .65, 10.55], [4, .65, 11.28]], offset: [[-1.5, 1.65, 3], [-2.2, 1.35, 2.35]], fov: 56 },
  { end: 9.92, play: [9.92, 10.72], subject: [[5.2, .35, 13], [5.7, .65, 13.6]], offset: [[4.5, 7.4, -5.2], [3.3, 6.5, -4.4]], fov: 57 },
  { end: 10.65, play: [10.72, 11.95], subject: [[5.5, .65, 13], [4.7, .66, 12.1]], offset: [[2.5, 2.3, 3.3], [2.9, 2.15, 3]], fov: 60 },
  { end: 11.35, play: [11.95, 13.1], subject: [[4, .72, 11.3], [4, .78, 12.5]], offset: [[-2.85, 2.95, 2.1], [-2.15, 2.25, 1.8]], fov: 58, follow: "boss" },
  { end: 12, play: [13.1, 14], subject: [[4, .65, 12.55], [4.55, .78, 13]], offset: [[2.1, 1.34, 3.15], [1.73, .95, 2.2]], fov: 60, follow: "boss" },
  { end: 12.6, play: [14, 14.7], subject: [[4.55, .74, 13], [5.3, .74, 13]], offset: [[1.72, .66, 2.05], [1.57, .78, 1.58]], fov: 64, follow: "boss" },
  { end: 13.1, play: [14.7, 15.73], subject: [[5.15, .51, 13.72], [5.4, .64, 13.58]], offset: [[-.55, .85, 2.2], [-.9, 1.35, 1.9]], fov: 62 },
  { end: 13.55, play: [15.73, 16.55], subject: [[6, .76, 13.39], [6, .8, 14.32]], offset: [[2.75, 1.7, 1.45], [2.2, 1.2, .9]], fov: 62, follow: "boss" },
  { end: LOGO_START, play: [16.9, 17.76], subject: [[6, .88, 14.77], [6, .8, 15.62]], offset: [[-1.8, 1.75, 2.5], [-1.55, 1.16, 2]], fov: 64, follow: "boss" },
];

const impactCues = [0.03, 4.94, 7.44, 12.32, 13.86];
const scale = new URLSearchParams(location.search).get("draft") === "1" ? .5 : 1;
const size = { width: SAFE_WIDTH * scale, height: SAFE_HEIGHT * scale };
const output = document.querySelector<HTMLCanvasElement>("#reel")!;
output.width = size.width;
output.height = size.height;
const ctx = output.getContext("2d", { alpha: false })!;
ctx.scale(scale, scale);

const assets = await loadSceneAssets();
const splash = renderPromoSplash(assets, size.width, size.height);

const app = new GameApp(PROMO_MAP, document.querySelector<HTMLElement>("#game-source")!, null, ...assets, size);
const drone = new PerspectiveCamera(60, size.width / size.height, .08, 150);
const origin = mapGridOrigin(PROMO_MAP);
const target = new Vector3();
const targetEnd = new Vector3();
const offset = new Vector3();
const offsetEnd = new Vector3();
let simFrame = 0;
let lastFrame = -1;

function followSubject(session: GameSession, kind: Shot["follow"]): void {
  if (kind === "cannon") {
    const projectile = session.getCannonProjectiles().find((item) =>
      item.shrinkRemaining === undefined && item.fadeOutRemaining === undefined,
    );
    if (projectile) target.set(projectile.gx, .58, projectile.gz);
  } else if (kind) {
    for (const enemy of session.getEnemies().values()) {
      const [x, z] = enemy.getGridPosition();
      if (kind === "boss" && enemy.enemyType === "abyssal_colossus") {
        target.x = x;
        target.z = z;
        break;
      }
      if (kind === "eel" && enemy.enemyType === "razoreel" && z < 7.1 &&
          Math.abs(x - target.x) < .85 && enemy.isAlive()) {
        target.x = x;
        target.z = z;
        break;
      }
    }
  }
}

function aimDrone(shot: Shot, progress: number, time: number): void {
  target.set(...shot.subject[0]).lerp(targetEnd.set(...shot.subject[1]), progress);
  followSubject(app.session, shot.follow);
  target.sub(origin);
  offset.set(...shot.offset[0]).lerp(offsetEnd.set(...shot.offset[1]), progress);
  const shake = impactCues.reduce((strength, cue) => {
    const delta = time - cue;
    return delta >= 0 && delta < .23 ? strength + Math.exp(-delta * 19) : strength;
  }, 0);
  drone.fov = shot.fov;
  drone.updateProjectionMatrix();
  drone.position.copy(target).add(offset);
  drone.position.x += Math.sin(time * 124) * shake * .095;
  drone.position.y += Math.cos(time * 198) * shake * .07;
  drone.lookAt(target);
  drone.rotateZ(Math.sin(progress * Math.PI) * (shot.follow === "cannon" ? -.09 : .018));
  drone.updateMatrixWorld(true);
}

const vignette = ctx.createRadialGradient(540, 933, 380, 540, 960, 1130);
vignette.addColorStop(0, "transparent");
vignette.addColorStop(1, "rgba(1, 7, 16, .64)");

function drawLogo(time: number): void {
  const progress = time - LOGO_START;
  const height = SAFE_HEIGHT * (1.02 + progress * .05);
  const width = height * splash.width / splash.height;
  ctx.drawImage(splash, (SAFE_WIDTH - width) / 2, (SAFE_HEIGHT - height) / 2, width, height);
  const mask = ctx.createLinearGradient(0, 160, 0, 1130);
  mask.addColorStop(0, "rgba(1, 9, 22, .28)");
  mask.addColorStop(.55, "rgba(1, 9, 22, .04)");
  mask.addColorStop(1, "transparent");
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, SAFE_WIDTH, SAFE_HEIGHT);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, SAFE_WIDTH, SAFE_HEIGHT);

  const zoom = 1 + progress * .05;
  ctx.save();
  ctx.translate(540, 312);
  ctx.scale(zoom * .68, zoom * .68);
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(0, 0, 0, .85)";
  ctx.shadowBlur = 35;
  ctx.fillStyle = "#dcfcff";
  ctx.font = "italic 900 142px system-ui, sans-serif";
  ctx.fillText("DEEP", 0, -90);
  const title = ctx.createLinearGradient(0, -20, 0, 105);
  title.addColorStop(0, "#f0ffff");
  title.addColorStop(.43, "#7df4eb");
  title.addColorStop(1, "#18a2bb");
  ctx.fillStyle = title;
  ctx.font = "italic 900 174px system-ui, sans-serif";
  ctx.fillText("ABYSS", 0, 49, 800);
  ctx.font = "800 34px system-ui, sans-serif";
  ctx.fillStyle = "#bcffef";
  ctx.letterSpacing = "12px";
  ctx.fillText("TD", 6, 166);
  ctx.restore();
}

function drawBattle(source: HTMLCanvasElement, time: number): void {
  ctx.drawImage(source, 0, 0, SAFE_WIDTH, SAFE_HEIGHT);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, SAFE_WIDTH, SAFE_HEIGHT);

  if (time >= 1.5 && time < 2.85) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, (time - 1.5) * 13, (2.85 - time) * 10);
    ctx.fillStyle = "#e5fffc";
    ctx.textAlign = "center";
    ctx.shadowColor = "#031020";
    ctx.shadowBlur = 23;
    ctx.letterSpacing = "3px";
    ctx.font = "italic 900 66px system-ui, sans-serif";
    ctx.fillText("SEGURE A LINHA", 540, 395, 850);
    ctx.restore();
  }

  const flashTime = time - 13.86;
  if (flashTime >= 0 && flashTime < .12) {
    ctx.fillStyle = `rgba(125, 219, 255, ${.22 * (1 - flashTime / .12)})`;
    ctx.fillRect(0, 0, SAFE_WIDTH, SAFE_HEIGHT);
  }
}

function renderFrame(frame: number, fps: number): void {
  if (frame < lastFrame) throw new Error("Reload the scene to restart capture.");
  lastFrame = frame;
  const time = frame / fps;
  if (time >= LOGO_START) {
    drawLogo(time);
    return;
  }

  const index = SHOTS.findIndex((shot) => time < shot.end);
  const shot = SHOTS[index]!;
  const start = SHOTS[index - 1]?.end ?? 0;
  const progress = (time - start) / (shot.end - start);
  const nextSimFrame = Math.round(MathUtils.lerp(...shot.play, progress) * SIM_FPS);
  const setCamera = () => aimDrone(shot, progress, time);
  while (simFrame < nextSimFrame - 1) {
    app.captureFrame(1 / SIM_FPS, drone);
    simFrame++;
  }
  const step = nextSimFrame > simFrame ? 1 / SIM_FPS : 0;
  const source = app.captureFrame(step, drone, setCamera);
  simFrame = nextSimFrame;
  drawBattle(source, time);
}

const params = new URLSearchParams(location.search);
if (params.has("capture")) {
  Object.assign(window, {
    promo: {
      duration: DURATION,
      splash: () => splash.toDataURL("image/png").split(",", 2)[1],
      frame(frame: number, fps: number) {
        renderFrame(frame, fps);
        return output.toDataURL("image/jpeg", .94).split(",", 2)[1];
      },
    },
  });
} else {
  const start = performance.now();
  const preview = (now: number) => {
    const frame = Math.min(Math.floor((now - start) * OUTPUT_FPS / 1000), DURATION * OUTPUT_FPS - 1);
    if (frame > lastFrame) renderFrame(frame, OUTPUT_FPS);
    if (frame < DURATION * OUTPUT_FPS - 1) requestAnimationFrame(preview);
  };
  requestAnimationFrame(preview);
}
