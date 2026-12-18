import * as THREE from "three";
import { defenseLevels, type PreviewDefenseType } from "./catalog.js";
import { makePreviewAttack, type PreviewAttack } from "./defense-preview-attack.js";
import { disposePreviewDefense, loadPreviewDefenses, previewWindup } from "./defense-preview-motion.js";
import { VIBRATION_GONG_FIRST_APEX_SEC } from "../render/vibration-gong-timing.js";
import { VibrationZoneTower } from "../render/vibration-zone-models.js";

const restYaw = 0.25;
const tileSize = 1;
const attackHeight = 0.42 * tileSize;
const targetPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -attackHeight);
const modelRadius = 0.46 * tileSize;
const tileGeometry = new THREE.BoxGeometry(0.96 * tileSize, 0.08, 0.96 * tileSize);
const tileSide = new THREE.MeshStandardMaterial({ color: 0x162b3a, roughness: 0.9 });
const tileTop = new THREE.MeshStandardMaterial({ color: 0x203d4c, roughness: 0.88 });
const tileMaterials = [tileSide, tileSide, tileTop, tileSide, tileSide, tileSide];

let sharedRenderer: THREE.WebGLRenderer | undefined;

function getRenderer(): THREE.WebGLRenderer {
  if (sharedRenderer) return sharedRenderer;
  // Cards and the detail view share one WebGL context. Each host displays a copy of its last frame.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.addEventListener("webglcontextlost", () => {
    sharedRenderer = undefined;
    renderer.dispose();
  }, { once: true });
  sharedRenderer = renderer;
  return renderer;
}

function visibleBounds(model: THREE.Object3D): THREE.Box3 {
  const bounds = new THREE.Box3();
  const part = new THREE.Box3();
  model.updateMatrixWorld(true);
  model.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const geometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    bounds.union(part.copy(geometry.boundingBox!).applyMatrix4(object.matrixWorld));
  });
  return bounds;
}

export async function mountDefensePreview(
  host: HTMLElement,
  type: PreviewDefenseType,
  pointerArea: HTMLElement,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) return;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;
  const renderer = getRenderer();
  const defenses = (await loadPreviewDefenses(type)).map((defense) => ({ ...defense, targetYaw: restYaw }));
  const disposeDefenses = () => defenses.forEach(({ model }) => disposePreviewDefense(type, model));
  if (signal?.aborted || renderer !== sharedRenderer || defenses.length !== defenseLevels.length) {
    disposeDefenses();
    return;
  }
  canvas.setAttribute("aria-hidden", "true");

  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xffead4, 2.8);
  key.position.set(-3, 5, 5);
  const rim = new THREE.DirectionalLight(0x6acbff, 1.9);
  rim.position.set(2, 3, -4);
  scene.add(new THREE.HemisphereLight(0xbadeff, 0x304257, 1.9), key, rim);

  const bounds = defenses.map(({ model }) => {
    if (model instanceof VibrationZoneTower) model.updateMotion(VIBRATION_GONG_FIRST_APEX_SEC);
    return visibleBounds(model);
  });
  const radius = Math.max(...bounds.map(({ min, max }) => Math.hypot(
    Math.max(-min.x, max.x), Math.max(-min.z, max.z),
  )));
  const scale = Math.min(1, modelRadius / radius);
  const height = Math.max(...bounds.map(({ min, max }) => (max.y - min.y) * scale));
  defenses.forEach(({ model, head, pose }, index) => {
    const x = (index - (defenses.length - 1) / 2) * tileSize;
    const tile = new THREE.Mesh(tileGeometry, tileMaterials);
    tile.position.set(x, -tileGeometry.parameters.height / 2, 0);
    model.position.set(x, -bounds[index]!.min.y * scale, 0);
    model.scale.setScalar(scale);
    if (head) head.rotation.y = restYaw;
    pose(0, Infinity);
    scene.add(tile, model);
  });

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  const centerY = height / 2 - tileGeometry.parameters.height / 2;
  camera.position.set(0, centerY + 2.9, 6);
  camera.lookAt(0, centerY, 0);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const stomp = type === "vibration_zone";
  const windup = previewWindup[type];
  const thumbnail = host !== pointerArea;
  const dialog = document.querySelector<HTMLDialogElement>("#detail");
  const hint = host.querySelector(".defense-preview__hint");
  if (hint) hint.textContent = stomp ? "Trigger the area attack" : "Choose where to fire";
  if (!thumbnail) {
    host.setAttribute("aria-label", stomp
      ? "Trigger the area attack at levels 1, 2, and 3"
      : "Fire the defense at levels 1, 2, and 3");
  }
  pointerArea.dataset.previewAction = stomp ? "stomp" : "shot";

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const origin = new THREE.Vector3();
  const cursorTarget = new THREE.Vector3();
  const hoverTarget = new THREE.Vector3();
  let hovering = false;
  let visible = false;
  let frame: number | undefined;
  let lastTime = -Infinity;
  let attack: { start: number; target: THREE.Vector3 | null; effect?: PreviewAttack } | undefined;
  let clearAttackTimer: number | undefined;

  const draw = (): void => {
    const { width, height } = canvas;
    if (renderer.domElement.width !== width || renderer.domElement.height !== height) {
      renderer.setSize(width, height, false);
    }
    renderer.render(scene, camera);
    context.clearRect(0, 0, width, height);
    context.drawImage(renderer.domElement, 0, 0);
  };

  function resize(): void {
    const { clientWidth: width, clientHeight: viewHeight } = host;
    if (!width || !viewHeight) return;
    const pixelRatio = Math.min(devicePixelRatio, 1.5);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(viewHeight * pixelRatio);
    const aspect = width / viewHeight;
    const halfWidth = (defenses.length / 2 + 0.08) * tileSize;
    const halfHeight = Math.max(halfWidth / aspect, height / 2 + 0.3);
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.right = halfHeight * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    draw();
  }

  function pointAt(event?: MouseEvent): THREE.Vector3 | null {
    const { left, top, width, height } = host.getBoundingClientRect();
    if (!width || !height) return null;
    if (event) pointer.set((event.clientX - left) * 2 / width - 1, 1 - (event.clientY - top) * 2 / height);
    else pointer.set(0.2, -0.25);
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray.intersectPlane(targetPlane, cursorTarget);
  }

  function aim(target: THREE.Vector3 | null, snap = false): void {
    for (const defense of defenses) {
      const { head, forwardYaw } = defense;
      if (!head) continue;
      if (target) {
        head.getWorldPosition(origin);
        const dx = target.x - origin.x;
        const dz = target.z - origin.z;
        if (Math.hypot(dx, dz) < 1e-5) continue;
        defense.targetYaw = Math.atan2(dx, dz) - (forwardYaw ?? 0);
      } else {
        defense.targetYaw = restYaw;
      }
      if (snap) head.rotation.y = defense.targetYaw;
    }
  }

  function clearAttack(): void {
    clearTimeout(clearAttackTimer);
    clearAttackTimer = undefined;
    attack?.effect?.dispose();
    attack = undefined;
    aim(hovering ? hoverTarget : null);
  }

  function launch(time: number, target: THREE.Vector3 | null): PreviewAttack {
    return makePreviewAttack(scene, camera, type, defenses.map(({ model, level, release }) => ({
      level, center: model.getWorldPosition(new THREE.Vector3()), origins: release?.(time) ?? [],
    })), target);
  }

  function pose(time: number, age: number, dt: number): void {
    for (const defense of defenses) {
      if (defense.head) {
        const delta = defense.targetYaw - defense.head.rotation.y;
        const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
        defense.head.rotation.y += turn * (1 - Math.exp(-13 * dt));
      }
      defense.pose(time, age);
    }
  }

  function animate(timestamp: number): void {
    frame = undefined;
    if (!visible || reducedMotion.matches) return;
    frame = requestAnimationFrame(animate);
    if (thumbnail && dialog?.open) return;
    const time = timestamp / 1000;
    const dt = time - lastTime;
    if (dt < (thumbnail ? 1 / 30 : 1 / 60) - 0.001) return;
    lastTime = time;
    const active = attack;
    const age = active ? time - active.start - windup : Infinity;
    if (active && age >= 0 && !active.effect) aim(active.target, true);
    pose(time, age, Math.min(dt, 0.05));
    if (active && age >= 0) {
      active.effect ??= launch(time, active.target);
      if (age >= active.effect.duration) clearAttack();
      else active.effect.update(age);
    }
    draw();
  }

  function resume(): void {
    if (visible && !reducedMotion.matches && frame === undefined) frame = requestAnimationFrame(animate);
  }

  function fire(event: MouseEvent): void {
    const target = stomp ? null : pointAt(event.detail === 0 ? undefined : event)?.clone() ?? null;
    if (!stomp && !target) return;
    clearAttack();
    if (reducedMotion.matches) {
      aim(target, true);
      pose(windup, 0, 0);
      const effect = launch(windup, target);
      attack = { start: 0, target, effect };
      pose(windup + effect.stillFrame, effect.stillFrame, 0);
      effect.update(effect.stillFrame);
      draw();
      clearAttackTimer = window.setTimeout(() => {
        clearAttack();
        aim(null, true);
        pose(0, Infinity, 0);
        draw();
      }, 850);
    } else {
      attack = { start: performance.now() / 1000, target };
      aim(target);
      resume();
    }
  }

  const contextLifetime = new AbortController();
  const lifetime = signal ? AbortSignal.any([signal, contextLifetime.signal]) : contextLifetime.signal;
  const resizeObserver = new ResizeObserver(resize);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? false;
    resume();
  });
  lifetime.addEventListener("abort", () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    clearAttack();
    visibility.disconnect();
    resizeObserver.disconnect();
    disposeDefenses();
    canvas.remove();
    host.classList.remove("defense-preview--ready");
    delete pointerArea.dataset.previewAction;
  }, { once: true });
  const options = { signal: lifetime };
  renderer.domElement.addEventListener("webglcontextlost", () => contextLifetime.abort(), options);
  if (!stomp) {
    pointerArea.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch" || reducedMotion.matches) return;
      const target = pointAt(event);
      if (!target) return;
      hovering = true;
      hoverTarget.copy(target);
      if (!attack) aim(target);
    }, options);
    pointerArea.addEventListener("pointerleave", () => {
      hovering = false;
      if (!attack) aim(null);
    }, options);
  }
  pointerArea.addEventListener("click", fire, options);
  reducedMotion.addEventListener("change", () => {
    if (!reducedMotion.matches) {
      resume();
      return;
    }
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    hovering = false;
    clearAttack();
    aim(null, true);
    pose(0, Infinity, 0);
    draw();
  }, options);

  host.append(canvas);
  resize();
  host.classList.add("defense-preview--ready");
  resizeObserver.observe(host);
  visibility.observe(host);
}
