import * as THREE from "three";
import { GameApp } from "./GameApp.js";
import { mapGridOrigin } from "./board.js";
import { sampleLoreCamera } from "./lore-intro-camera.js";
import { createLoreMurk, createLoreOcean } from "./lore-intro-ocean.js";
import { LORE_MAP } from "./lore-intro-scenario.js";
import { createLoreStaging } from "./lore-intro-staging.js";
import { LORE_BEATS, LORE_END, LORE_SURFACE_START, LORE_WAVE_START } from "./lore-intro-timeline.js";
import { smoothstep01 } from "./map-board-intro.js";
import { loadSceneAssets } from "./scene-assets.js";

const MAX_RENDER_PIXELS = 1280 * 720;
const MAX_FRAME_SEC = .085;

export async function playLoreScene(
  mount: HTMLElement,
  signal: AbortSignal,
  onFrame: (time: number, beat: string) => void,
  onEnd: () => void,
  onFailure: () => void,
): Promise<(() => void) | undefined> {
  const assets = await loadSceneAssets(LORE_MAP.waves, [], LORE_MAP.decorations);
  if (signal.aborted) return;
  const app = new GameApp({ ...LORE_MAP, defenses: [] }, mount, null, ...assets, { width: 1, height: 1 });
  const camera = new THREE.PerspectiveCamera(50, 1, .045, 145);
  const origin = mapGridOrigin(LORE_MAP);
  const [, , , , , tileModels] = assets;
  const staging = createLoreStaging(tileModels);
  const murk = createLoreMurk();
  const ocean = createLoreOcean();
  const pollution = new THREE.Color(0x244943);
  const deep = new THREE.Color(0x071d2c);
  const trench = new THREE.Color(0x081827);
  const fog = new THREE.Fog(pollution, .3, 8);
  const skyColor = new THREE.Color();
  const listeners = new AbortController();
  const canvas = mount.querySelector("canvas")!;
  let viewportWidth = 0;
  let viewportHeight = 0;
  let time = 0;
  let lastFrame: number | undefined;
  let frame = 0;
  let disposed = false;
  let installed = false;

  function sizeCamera(): void {
    const width = Math.max(1, mount.clientWidth);
    const height = Math.max(1, mount.clientHeight);
    if (width === viewportWidth && height === viewportHeight) return;
    viewportWidth = width;
    viewportHeight = height;
    camera.aspect = width / height;
    const pixelScale = Math.min(1, Math.sqrt(MAX_RENDER_PIXELS / (width * height)));
    app.resizeCapture(Math.max(1, Math.round(width * pixelScale)), Math.max(1, Math.round(height * pixelScale)));
  }

  function aimCamera(): void {
    sampleLoreCamera(camera, origin, time);
  }

  function stage(scene: THREE.Scene, defenses: ReadonlyMap<string, { root: THREE.Group }>): void {
    if (!installed) {
      scene.add(staging.root, ocean.mesh, murk.mesh);
      scene.background = skyColor;
      scene.fog = fog;
      installed = true;
    }
    const clear = smoothstep01(time / 6.2);
    const approachToSurface = smoothstep01((time - LORE_SURFACE_START) / 2.2);
    const battle = smoothstep01((time - LORE_WAVE_START) / 2);
    fog.near = THREE.MathUtils.lerp(.35, 6.5, clear);
    fog.far = THREE.MathUtils.lerp(7, 42, clear);
    fog.color.copy(pollution).lerp(deep, clear).lerp(trench, battle);
    skyColor.copy(fog.color);
    ocean.update(camera, time, approachToSurface, skyColor);
    murk.update(time);
    staging.update(time, defenses);
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    listeners.abort();
    staging.dispose();
    murk.dispose();
    ocean.dispose();
    app.dispose();
  }

  function fail(error?: unknown): void {
    if (error) console.warn("[deep-sea] Cinematic interrupted.", error);
    dispose();
    onFailure();
  }

  function tick(now: number): void {
    if (signal.aborted) return;
    const dt = lastFrame === undefined ? 0 : Math.min((now - lastFrame) / 1000, MAX_FRAME_SEC);
    lastFrame = now;
    time = Math.min(time + dt, LORE_END);
    try {
      sizeCamera();
      staging.placeDefenses(time, app.session.map);
      app.captureFrame(dt, camera, aimCamera, stage);
      onFrame(time, LORE_BEATS.find(({ end }) => time < end)!.id);
    } catch (error) {
      fail(error);
      return;
    }
    if (time < LORE_END) frame = requestAnimationFrame(tick);
    else {
      dispose();
      onEnd();
    }
  }

  canvas.addEventListener("webglcontextlost", () => fail(), { signal: listeners.signal });
  signal.addEventListener("abort", dispose, { once: true, signal: listeners.signal });
  frame = requestAnimationFrame(tick);
  return dispose;
}
