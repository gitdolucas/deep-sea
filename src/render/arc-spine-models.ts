import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import level1Url from "../../assets/defenses/arc-spine/halo/arc-spine-halo-l1.glb?url";
import level2Url from "../../assets/defenses/arc-spine/halo/arc-spine-halo-l2.glb?url";
import level3Url from "../../assets/defenses/arc-spine/halo/arc-spine-halo-l3.glb?url";
import type { DefenseLevel } from "../game/types.js";

const modelUrls = { 1: level1Url, 2: level2Url, 3: level3Url };

interface ArcSpineRingModel {
  geometry: THREE.BufferGeometry;
  pivot: THREE.Vector3;
  start: THREE.Vector3;
  end: THREE.Vector3;
}

export interface ArcSpineModel {
  name: string;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
  rings: ArcSpineRingModel[];
  height: number;
  radius: number;
}

export type ArcSpineModels = Partial<Record<DefenseLevel, ArcSpineModel>>;

const loads = new Map<DefenseLevel, Promise<ArcSpineModel | null>>();

function cloneMeshGeometry(mesh: THREE.Mesh, offset: THREE.Vector3): THREE.BufferGeometry {
  const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  geometry.translate(-offset.x, -offset.y, -offset.z);
  // The cache owns geometry and textures. Each tower owns its materials.
  geometry.userData.sharedArcSpineModel = true;
  return geometry;
}

function loadArcSpineModel(level: DefenseLevel): Promise<ArcSpineModel | null> {
  const cached = loads.get(level);
  if (cached) return cached;

  const promise = new GLTFLoader()
    .loadAsync(modelUrls[level])
    .then(({ scene }) => {
      scene.updateMatrixWorld(true);
      const base = scene.children.find((child) => child instanceof THREE.Mesh);
      if (!base || !(base.material instanceof THREE.MeshStandardMaterial)) {
        throw new Error("Missing Halo pedestal");
      }
      const bounds = new THREE.Box3().setFromObject(scene, true);
      if (bounds.isEmpty()) throw new Error("Empty Arc Spine model");
      const ground = new THREE.Vector3(0, bounds.min.y, 0);
      const rings: ArcSpineRingModel[] = [];
      for (let i = 1; i <= level; i++) {
        const ring = base.getObjectByName(`HaloRing${i}`);
        const start = ring?.getObjectByName(i === 1 ? "ArcSpineEmitter" : `HaloTerminal${i}A`);
        const end = ring?.getObjectByName(`HaloTerminal${i}B`);
        if (!(ring instanceof THREE.Mesh) || !start || !end) {
          throw new Error(`Missing Halo ring ${i} or its terminals`);
        }
        const pivot = ring.getWorldPosition(new THREE.Vector3());
        rings.push({
          geometry: cloneMeshGeometry(ring, pivot),
          pivot: pivot.clone().sub(ground),
          start: start.getWorldPosition(new THREE.Vector3()).sub(pivot),
          end: end.getWorldPosition(new THREE.Vector3()).sub(pivot),
        });
      }
      return {
        name: base.name,
        geometry: cloneMeshGeometry(base, ground),
        material: base.material,
        rings,
        height: bounds.max.y - ground.y,
        radius: Math.max(-bounds.min.x, bounds.max.x, -bounds.min.z, bounds.max.z),
      };
    })
    .catch((error: unknown) => {
      loads.delete(level);
      console.warn(
        `[deep-sea] Failed to load Arc Spine L${level}. Using fallback visual.`,
        error,
      );
      return null;
    });
  loads.set(level, promise);
  return promise;
}

export async function loadArcSpineModels(): Promise<ArcSpineModels> {
  const levels = [1, 2, 3] as const;
  const assets = await Promise.all(levels.map(loadArcSpineModel));
  const models: ArcSpineModels = {};
  levels.forEach((level, i) => {
    const asset = assets[i];
    if (asset) models[level] = asset;
  });
  return models;
}
