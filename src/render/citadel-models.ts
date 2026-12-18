import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import modelUrl from "../../assets/citadel/bastiao-abissal-estados.glb?url";
import type { MapDocument } from "../game/map-types.js";
import { createCitadelDestruction, type CitadelCollapseStage } from "./citadel-destruction.js";
import { COLORS } from "./constants.js";

const STAGES = [100, 75, 50, 25, 0] as const;
const COLLAPSE_WINDUP_SEC = 0.11;
export type CitadelStage = (typeof STAGES)[number];
export type CitadelModels = ReadonlyMap<CitadelStage, THREE.Object3D>;

let pending: Promise<CitadelModels | undefined> | undefined;

export function loadCitadelModels(): Promise<CitadelModels | undefined> {
  pending ??= new GLTFLoader().loadAsync(modelUrl).then(({ scene }) => {
    const result = new Map<CitadelStage, THREE.Object3D>();
    for (const stage of STAGES) {
      const model = scene.getObjectByName(`Citadel${stage}`);
      if (!model) throw new Error(`Missing Citadel ${stage}% model`);
      model.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.userData.sharedCitadelModel = true;
      });
      result.set(stage, model);
    }
    return result;
  }).catch((error: unknown) => {
    pending = undefined;
    console.warn("[deep-sea] Failed to load the Citadel models. Using fallback visuals.", error);
    return undefined;
  });
  return pending;
}

export function citadelStage(hp: number, maxHp: number): CitadelStage {
  if (hp <= 0 || maxHp <= 0) return 0;
  if (hp * 4 <= maxHp) return 25;
  if (hp * 2 <= maxHp) return 50;
  if (hp * 4 <= maxHp * 3) return 75;
  return 100;
}

function gateYaw(doc: MapDocument): number {
  const [x, z] = doc.castle.position;
  const [width, depth] = doc.castle.size;
  const inside = (gx: number, gz: number) => gx >= x && gx < x + width && gz >= z && gz < z + depth;
  for (const { waypoints } of doc.paths) {
    const end = waypoints.at(-1);
    if (!end || !inside(...end)) continue;
    for (let i = waypoints.length - 2; i >= 0; i--) {
      const [gx, gz] = waypoints[i]!;
      if (inside(gx, gz)) continue;
      const dx = gx - end[0];
      const dz = gz - end[1];
      if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? Math.PI / 2 : -Math.PI / 2;
      return dz > 0 ? 0 : Math.PI;
    }
  }
  return 0;
}

function makeFallback(): THREE.Group {
  const group = new THREE.Group();
  const keep = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.9, 1.1),
    new THREE.MeshStandardMaterial({ color: COLORS.castle, roughness: 0.6 }),
  );
  keep.position.y = 0.45;
  const crystal = new THREE.Mesh(
    new THREE.ConeGeometry(0.25, 0.6, 8),
    new THREE.MeshStandardMaterial({ color: COLORS.crystal, emissive: COLORS.crystal, emissiveIntensity: 0.6 }),
  );
  crystal.name = "TideheartCrystal100";
  crystal.position.y = 1;
  group.add(keep, crystal);
  return group;
}

export type CitadelVisual = {
  root: THREE.Group;
  readonly model?: THREE.Object3D;
  readonly stage: CitadelStage;
  setHealth(hp: number, maxHp: number): void;
  update(dt: number, holdFinalCollapse?: boolean): void;
  getCrystalWorldCenter(out: THREE.Vector3): THREE.Vector3;
  isFinalCollapsePlaying(): boolean;
  dispose(): void;
};

export function buildCitadelVisual(doc: MapDocument, models?: CitadelModels): CitadelVisual {
  const root = new THREE.Group();
  root.name = "citadel";

  const states = new Map<CitadelStage, THREE.Object3D>();
  if (models) {
    root.rotation.y = gateYaw(doc);
    for (const [stage, source] of models) {
      const model = source.clone(true);
      model.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.material = Array.isArray(obj.material) ? obj.material.map((m) => m.clone()) : obj.material.clone();
      });
      model.visible = false;
      root.add(model);
      states.set(stage, model);
    }
  } else {
    const model = makeFallback();
    root.add(model);
    states.set(100, model);
  }

  let active: CitadelStage = 100;
  let activeModel: THREE.Object3D | undefined;
  let pendingStage: CitadelCollapseStage | undefined;
  let windup = 0;
  let destruction: ReturnType<typeof createCitadelDestruction> | undefined;

  function showStage(stage: CitadelStage): void {
    if (activeModel) {
      activeModel.visible = false;
      activeModel.rotation.z = 0;
    }
    active = stage;
    activeModel = states.get(stage) ?? (stage === 0 ? undefined : states.get(100));
    if (activeModel) activeModel.visible = true;
    root.userData.hpStage = stage;
  }

  function setHealth(hp: number, maxHp: number): void {
    const stage = citadelStage(hp, maxHp);
    if (stage === (pendingStage ?? active)) return;
    if (stage === 100 || stage >= active) {
      pendingStage = undefined;
      showStage(stage);
      return;
    }
    if (pendingStage === undefined || stage === 0) windup = 0;
    if (stage === 0 && activeModel) activeModel.rotation.z = 0;
    pendingStage = stage;
  }

  function getCrystalWorldCenter(out: THREE.Vector3): THREE.Vector3 {
    const crystal = activeModel?.getObjectByName(`TideheartCrystal${active}`);
    if (crystal) {
      crystal.getWorldPosition(out).y += 0.054;
    } else {
      root.getWorldPosition(out).y += 0.66;
    }
    return out;
  }

  function update(dt: number, holdFinalCollapse = false): void {
    const step = Math.min(dt, 0.12);
    destruction?.update(step);
    if (pendingStage === undefined || (pendingStage === 0 && holdFinalCollapse)) return;

    windup += step;
    if (windup < COLLAPSE_WINDUP_SEC) {
      if (activeModel) activeModel.rotation.z = 0.046 * Math.sin((windup / COLLAPSE_WINDUP_SEC) * Math.PI * 2.4);
      return;
    }

    const stage = pendingStage;
    const origin = new THREE.Vector3();
    if (stage === 0) root.worldToLocal(getCrystalWorldCenter(origin));
    pendingStage = undefined;
    showStage(stage);
    destruction ??= createCitadelDestruction(root);
    destruction.burst(stage, origin);
    destruction.update(0);
  }

  showStage(citadelStage(doc.castle.hp, doc.castle.hp));
  return {
    root,
    get model() { return activeModel; },
    get stage() { return active; },
    setHealth,
    update,
    getCrystalWorldCenter,
    isFinalCollapsePlaying: () => pendingStage === 0 || (active === 0 && destruction?.isPlaying() === true),
    dispose: () => destruction?.dispose(),
  };
}
