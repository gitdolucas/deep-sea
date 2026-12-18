import { tr } from "../i18n/runtime.js";
import * as THREE from "three";
import { AREA_SUPPLY_RADIUS_TILES, type SupplyCardId } from "../game/supply-cards.js";
import type { GridPos } from "../game/types.js";
import { MAP_TILE_SURFACE_Y, mapGridOrigin, worldFromGrid } from "../render/board.js";
import { GameApp } from "../render/GameApp.js";
import { loadSceneAssets } from "../render/scene-assets.js";
import { createSupplyPreviewMobs } from "./supply-preview-mobs.js";
import {
  SUPPLY_PREVIEW_CENTER, SUPPLY_PREVIEW_ORBIT_RADIUS, supplyPreviewLead, supplyPreviewMap,
} from "./supply-preview-scenario.js";

const CARD_HINT: Record<SupplyCardId, string> = {
  citadelRepair: tr("Click the Citadel to restore health.", "Clique na Cidadela para restaurar vida."),
  armorBreak: tr("Click near enemies to break their armor. Armor returns after 5 s.", "Clique perto de inimigos para quebrar a armadura. Ela retorna após 5 s."),
  freeze: tr("Guide enemies with the cursor. Click to freeze them.", "Guie os inimigos com o cursor. Clique para congelá-los."),
  defenseBoost: tr("Click near defenses to upgrade them.", "Clique perto de defesas para melhorá-las."),
};

const CARD_COLOR: Record<SupplyCardId, number> = {
  citadelRepair: 0x8cf6a9,
  armorBreak: 0xffae85,
  freeze: 0x91ecff,
  defenseBoost: 0xbfcbff,
};

const ARROWS: Partial<Record<string, GridPos>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

export async function mountSupplyPreview(
  panel: HTMLElement,
  card: SupplyCardId,
  signal: AbortSignal,
  onUnavailable: () => void,
): Promise<void> {
  const board = panel.querySelector<HTMLElement>("#supply-preview-board")!;
  const hint = panel.querySelector<HTMLElement>("#supply-preview-hint")!;
  const status = panel.querySelector<HTMLElement>("#supply-preview-status")!;
  const reset = panel.querySelector<HTMLButtonElement>("#supply-preview-reset")!;
  const doc = supplyPreviewMap(card);
  const repair = card === "citadelRepair";
  const boost = card === "defenseBoost";
  const armor = card === "armorBreak";
  hint.textContent = CARD_HINT[card];
  status.textContent = tr("Loading 3D map…", "Carregando mapa 3D…");
  reset.hidden = true;
  board.inert = true;
  panel.hidden = false;

  const assets = await loadSceneAssets(doc.waves, [], doc.decorations);
  if (signal.aborted) return;
  const app = new GameApp(doc, board, null, ...assets, { width: 1, height: 1, gameplayEffects: true });
  const { session } = app;
  let frame = 0;
  let resize: ResizeObserver | undefined;
  let aimOverlay: THREE.Group | undefined;
  let orbitGuide: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | undefined;
  let disposed = false;
  function dispose(): void {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    resize?.disconnect();
    // The overlay may still be unattached if the first render failed.
    aimOverlay?.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        object.material.dispose();
      }
    });
    aimOverlay?.removeFromParent();
    orbitGuide?.geometry.dispose();
    orbitGuide?.material.dispose();
    orbitGuide?.removeFromParent();
    app.dispose();
  }
  signal.addEventListener("abort", dispose, { once: true });

  try {
    if (repair) session.castle.applyDamage(10);
    if (!repair && !boost) {
      session.startWaveEarly();
      session.tick(supplyPreviewLead(doc) + 0.05);
    }
    const mobs = createSupplyPreviewMobs(session, armor);
    const [width, depth] = doc.gridSize;
    const origin = mapGridOrigin(doc);
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 90);
    camera.position.set(4.4, 10.6, 12);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const viewCorners = [1, -1].flatMap((x) => [1, -1].map((z) =>
      new THREE.Vector3(x * (width / 2 + 0.65), MAP_TILE_SURFACE_Y, z * (depth / 2 + 0.65)).applyMatrix4(camera.matrixWorldInverse)));
    const fitWidth = 2 * Math.max(...viewCorners.map(({ x }) => Math.abs(x)));
    const fitHeight = 2 * Math.max(...viewCorners.map(({ y }) => Math.abs(y))) + 0.8;
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -MAP_TILE_SURFACE_Y);
    const crystalPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -MAP_TILE_SURFACE_Y - 0.95);
    const hit = new THREE.Vector3();
    let target = SUPPLY_PREVIEW_CENTER;
    let tile: GridPos | undefined = target;
    const overlay = aimOverlay = new THREE.Group();
    const aimRadius = repair ? 0.72 : AREA_SUPPLY_RADIUS_TILES;
    const range = new THREE.Mesh(
      new THREE.RingGeometry(aimRadius - 0.025, aimRadius, 72),
      new THREE.MeshBasicMaterial({ color: CARD_COLOR[card], transparent: true, opacity: 0.7, depthWrite: false }),
    );
    const areaFill = new THREE.Mesh(
      new THREE.CircleGeometry(aimRadius, 72),
      new THREE.MeshBasicMaterial({ color: CARD_COLOR[card], transparent: true, opacity: 0.11, depthWrite: false }),
    );
    const center = new THREE.Mesh(
      new THREE.PlaneGeometry(0.91, 0.91),
      new THREE.MeshBasicMaterial({ color: CARD_COLOR[card], transparent: true, opacity: 0.23, depthWrite: false }),
    );
    overlay.rotation.x = -Math.PI / 2;
    overlay.add(range, areaFill, center);
    center.position.z = 0.006;

    if (armor) {
      orbitGuide = new THREE.Mesh(
        new THREE.RingGeometry(SUPPLY_PREVIEW_ORBIT_RADIUS - 0.017, SUPPLY_PREVIEW_ORBIT_RADIUS, 80),
        new THREE.MeshBasicMaterial({ color: 0xb1d6e8, transparent: true, opacity: 0.38, depthWrite: false }),
      );
      orbitGuide.position.copy(worldFromGrid(...SUPPLY_PREVIEW_CENTER, doc, MAP_TILE_SURFACE_Y + 0.025));
      orbitGuide.rotation.x = -Math.PI / 2;
    }

    function hasCitadel(pos: GridPos): boolean {
      const [x, z] = doc.castle.position;
      const [w, d] = doc.castle.size;
      return pos[0] >= x && pos[0] < x + w && pos[1] >= z && pos[1] < z + d;
    }

    function cast(): void {
      if (!tile || disposed) return;
      if (repair) {
        if (!hasCitadel(tile)) {
          status.textContent = tr("Aim at the Citadel.", "Mire na Cidadela.");
          return;
        }
        const heal = session.useRepairSupplyCard();
        const hp = session.castle.getCurrentHp();
        status.textContent = heal ? `+${heal} HP · ${hp}/${session.castle.maxHp} HP` : tr("The Citadel is at full health.", "A Cidadela está com vida cheia.");
        return;
      }
      const targets = armor ? session.getAreaSupplyTargets("armorBreak", tile) : undefined;
      const count = session.useAreaSupplyCard(card, tile);
      if (targets && "enemies" in targets && count) mobs.rearm(targets.enemies, performance.now());
      if (!count) {
        status.textContent = boost ? tr("No defenses below level 3 in range.", "Nenhuma defesa abaixo do nível 3 ao alcance.")
          : armor ? tr("No armored enemies in range.", "Nenhum inimigo blindado ao alcance.") : tr("No enemies in range.", "Nenhum inimigo ao alcance.");
      } else {
        const action = boost ? (count === 1 ? tr("defense upgraded", "defesa melhorada") : tr("defenses upgraded", "defesas melhoradas"))
          : armor ? (count === 1 ? tr("enemy lost its armor", "inimigo perdeu a armadura") : tr("enemies lost their armor", "inimigos perderam a armadura"))
          : count === 1 ? tr("enemy frozen", "inimigo congelado") : tr("enemies frozen", "inimigos congelados");
        status.textContent = `${count} ${action}.`;
      }
    }

    function aimFromPointer(event: MouseEvent): void {
      const rect = board.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) * 2 / rect.width - 1, 1 - (event.clientY - rect.top) * 2 / rect.height);
      ray.setFromCamera(pointer, camera);
      if (!ray.ray.intersectPlane(floor, hit)) return;
      const pos: GridPos = [hit.x + origin.x, hit.z + origin.z];
      tile = [Math.round(pos[0]), Math.round(pos[1])];
      if (repair && !hasCitadel(tile)) {
        // The raised crystal projects behind its footprint with the angled camera.
        if (ray.ray.intersectPlane(crystalPlane, hit)) {
          const upper: GridPos = [Math.round(hit.x + origin.x), Math.round(hit.z + origin.z)];
          if (hasCitadel(upper)) tile = upper;
        }
      }
      if (!session.map.positionInBounds(tile)) {
        tile = undefined;
      } else {
        target = pos;
      }
    }

    function resetBoard(): void {
      if (repair) {
        session.castle.applyDamage(session.castle.getCurrentHp() - 10);
        status.textContent = tr("Citadel · 10/20 HP", "Cidadela · 10/20 de vida");
      } else {
        for (const defense of doc.defenses) {
          const currentLevel = session.map.getDefenseAt(defense.position)?.level ?? defense.level;
          for (let level = currentLevel; level > defense.level; level--) session.map.tryDecrementDefenseLevel(defense.id);
        }
        status.textContent = tr("Starting levels restored.", "Níveis iniciais restaurados.");
      }
    }

    function resizeBoard(): void {
      const w = Math.max(1, board.clientWidth);
      const h = Math.max(1, board.clientHeight);
      const aspect = w / h;
      const halfHeight = Math.max(fitHeight, fitWidth / aspect) / 2;
      camera.left = -halfHeight * aspect;
      camera.right = -camera.left;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.updateProjectionMatrix();
      const scale = Math.min(window.devicePixelRatio, 1.5, 1000 / Math.max(w, h));
      app.resizeCapture(Math.round(w * scale), Math.round(h * scale));
    }

    const updateCamera = () => camera.updateMatrixWorld();
    const stage: NonNullable<Parameters<GameApp["captureFrame"]>[3]> = (scene) => {
      if (!overlay.parent) scene.add(overlay);
      if (orbitGuide && !orbitGuide.parent) scene.add(orbitGuide);
      overlay.visible = tile !== undefined && (!repair || hasCitadel(tile));
      const active = repair ? session.canUseRepairSupplyCard() : app.previewSupplyTargets(card, tile) > 0;
      if (!tile) return;
      const aimed = repair ? doc.castle.position : tile;
      overlay.position.copy(worldFromGrid(...aimed, doc, MAP_TILE_SURFACE_Y + 0.035));
      range.material.opacity = active ? 0.82 : 0.28;
      areaFill.material.opacity = active ? 0.12 : 0.045;
    };

    resizeBoard();
    const canvas = app.captureFrame(0, camera, updateCamera, stage);
    canvas.setAttribute("aria-hidden", "true");
    canvas.addEventListener("webglcontextlost", () => {
      dispose();
      onUnavailable();
    }, { once: true, signal });
    resize = new ResizeObserver(resizeBoard);
    resize.observe(board);
    board.inert = false;
    reset.hidden = !repair && !boost;
    status.textContent = repair ? tr("Citadel · 10/20 HP", "Cidadela · 10/20 de vida") : "";
    let last = performance.now();
    const render = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      if (mobs.step(dt, target, now)) status.textContent = tr("Armor restored.", "Armadura restaurada.");
      app.captureFrame(dt, camera, updateCamera, stage);
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    board.addEventListener("pointermove", aimFromPointer, { signal });
    board.addEventListener("click", (event) => {
      aimFromPointer(event);
      cast();
    }, { signal });
    board.addEventListener("keydown", (event) => {
      const arrow = ARROWS[event.key];
      if (arrow) {
        event.preventDefault();
        const previous = tile ?? SUPPLY_PREVIEW_CENTER;
        tile = [
          THREE.MathUtils.clamp(previous[0] + arrow[0], 0, width - 1),
          THREE.MathUtils.clamp(previous[1] + arrow[1], 0, depth - 1),
        ];
        target = tile;
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        if (!event.repeat) cast();
      }
    }, { signal });
    reset.addEventListener("click", resetBoard, { signal });
  } catch (error) {
    dispose();
    throw error;
  }
}
