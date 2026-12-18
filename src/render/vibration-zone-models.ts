import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import level1Url from "../../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-l1.glb?url";
import level2Url from "../../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-l2.glb?url";
import level3Url from "../../assets/defenses/vibration-zone/bronze-gong/vibration-zone-bronze-gong-l3.glb?url";
import type { DefenseLevel } from "../game/types.js";
import { VIBRATION_GONG_MOTION } from "./constants.js";
import { sampleVibrationGongPose, VIBRATION_GONG_IDLE_SEC } from "./vibration-gong-timing.js";

const urls = { 1: level1Url, 2: level2Url, 3: level3Url };
const levels = [1, 2, 3] as const;

interface VibrationZoneModel {
  scene: THREE.Group;
  idle: THREE.AnimationClip;
  height: number;
}

export type VibrationZoneModels = Partial<Record<DefenseLevel, VibrationZoneModel>>;

const loads = new Map<DefenseLevel, Promise<VibrationZoneModel | null>>();

function loadVibrationZoneModel(level: DefenseLevel): Promise<VibrationZoneModel | null> {
  const cached = loads.get(level);
  if (cached) return cached;

  const pending = new GLTFLoader().loadAsync(urls[level]).then(({ scene, animations }) => {
    const idle = THREE.AnimationClip.findByName(animations, "Idle");
    const bounds = new THREE.Box3().setFromObject(scene);
    if (!idle || idle.duration <= 0 || bounds.isEmpty()) {
      throw new Error("Expected a bronze gong model with an Idle clip");
    }
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.userData.sharedVibrationZoneModel = true;
    });
    return { scene, idle, height: bounds.max.y };
  }).catch((error: unknown) => {
    loads.delete(level);
    console.warn(`[deep-sea] Failed to load Vibration Zone L${level}. Using fallback visual.`, error);
    return null;
  });
  loads.set(level, pending);
  return pending;
}

export async function loadVibrationZoneModels(): Promise<VibrationZoneModels> {
  const assets = await Promise.all(levels.map(loadVibrationZoneModel));
  const models: VibrationZoneModels = {};
  levels.forEach((level, i) => {
    const asset = assets[i];
    if (asset) models[level] = asset;
  });
  return models;
}

/** Solid bevelled drum under the authored bronze cap, with a warm machined rim. */
function createGongDiscBody(radius: number, bottomY: number, capBottomY: number): THREE.Mesh {
  const bevel = Math.min(0.018, (capBottomY - bottomY) * 0.2);
  const geometry = new THREE.LatheGeometry([
    new THREE.Vector2(0, bottomY),
    new THREE.Vector2(radius * 0.92, bottomY),
    new THREE.Vector2(radius, bottomY + bevel),
    new THREE.Vector2(radius, capBottomY - bevel),
    new THREE.Vector2(radius * 0.92, capBottomY),
  ], 24);
  const positions = geometry.getAttribute("position");
  const colors = new Float32Array(positions.count * 3);
  const bronze = new THREE.Color(0x655141);
  const polished = new THREE.Color(0xa07b49);
  const color = new THREE.Color();
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    const rim = 1 - Math.min(1, Math.min(y - bottomY, capBottomY - y) / bevel);
    color.copy(bronze).lerp(polished, rim);
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const body = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, metalness: 0.45, roughness: 0.42,
  }));
  body.name = "VibrationGongDiscBody";
  return body;
}

/** A telescoping bronze cage around a bright energy core. */
class GongPiston extends THREE.Group {
  private readonly extension = new THREE.Group();
  private readonly bottomCollar: THREE.Mesh;
  private readonly topCollar: THREE.Mesh;
  private readonly halo: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;

  constructor(radius: number) {
    super();
    const tuning = VIBRATION_GONG_MOTION.piston;
    this.name = "VibrationGongPiston";
    const metal = new THREE.MeshStandardMaterial({ color: tuning.metalColor, metalness: 0.65, roughness: 0.3 });
    const ribs = Array.from({ length: 3 }, (_, i) => {
      const angle = i * Math.PI * 2 / 3;
      const rail = radius * tuning.railRadiusRatio;
      const thickness = radius * tuning.railThicknessRatio;
      return new THREE.CylinderGeometry(thickness, thickness, 1, 8).translate(
        Math.cos(angle) * rail, 0.5, Math.sin(angle) * rail,
      );
    });
    const railGeometry = mergeGeometries(ribs)!;
    ribs.forEach((geometry) => geometry.dispose());
    const rails = new THREE.Mesh(railGeometry, metal);

    const beamRadius = radius * tuning.beamRadiusRatio;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(beamRadius, beamRadius, 1, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: tuning.beamColor, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      }),
    );
    const haloRadius = radius * tuning.haloRadiusRatio;
    this.halo = new THREE.Mesh(
      new THREE.CylinderGeometry(haloRadius, haloRadius, 1, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: tuning.haloColor, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false,
      }),
    );
    beam.position.y = this.halo.position.y = 0.5;
    this.extension.add(rails, beam, this.halo);

    const collarRadius = radius * tuning.collarRadiusRatio;
    const collarMaterial = new THREE.MeshStandardMaterial({ color: tuning.collarColor, metalness: 0.6, roughness: 0.43 });
    this.bottomCollar = new THREE.Mesh(new THREE.CylinderGeometry(collarRadius * 0.82, collarRadius, 1, 12), collarMaterial);
    this.topCollar = new THREE.Mesh(new THREE.CylinderGeometry(collarRadius, collarRadius * 0.82, 1, 12), collarMaterial);
    this.add(this.extension, this.bottomCollar, this.topCollar);
    this.updateStroke(0);
  }

  updateStroke(lift: number): void {
    const tuning = VIBRATION_GONG_MOTION;
    this.visible = lift > 0.004;
    if (!this.visible) return;
    this.extension.scale.y = lift;
    const collarHeight = Math.min(tuning.piston.collarHeight, lift * 0.3);
    this.bottomCollar.scale.y = this.topCollar.scale.y = collarHeight;
    this.bottomCollar.position.y = collarHeight / 2;
    this.topCollar.position.y = lift - collarHeight / 2;
    this.halo.material.opacity = 0.16 + 0.25 * Math.min(1, lift / tuning.echoLift);
  }
}

export class VibrationZoneTower extends THREE.Group {
  private readonly mixer: THREE.AnimationMixer;
  private readonly idleDuration: number;
  private readonly disc?: THREE.Object3D;
  private readonly restY: number;
  private readonly discRestY: number;
  private readonly authoredLift: number;
  private readonly discCurve?: THREE.LinearInterpolant;
  private readonly piston?: GongPiston;
  private readonly baseTopY: number;
  private readonly discTopY: number;
  private lift = 0;

  constructor(model: VibrationZoneModel) {
    super();
    const prop = model.scene.clone();
    prop.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.material = Array.isArray(object.material)
        ? object.material.map((material) => material.clone())
        : object.material.clone();
    });
    this.add(prop);
    this.mixer = new THREE.AnimationMixer(prop);
    this.mixer.clipAction(model.idle).play();
    this.idleDuration = model.idle.duration;
    this.disc = prop.getObjectByName("VibrationGongDisc");
    this.restY = this.disc?.position.y ?? 0;
    this.baseTopY = model.height;
    const translation = model.idle.tracks.find((track) => track.name === "VibrationGongDisc.position");
    let peak = this.restY;
    if (translation) {
      for (let i = 1; i < translation.values.length; i += 3) peak = Math.max(peak, translation.values[i]!);
      this.discCurve = translation.InterpolantFactoryMethodLinear();
    }
    this.authoredLift = peak - this.restY;
    if (this.disc) {
      const motion = VIBRATION_GONG_MOTION;
      const originalBounds = new THREE.Box3().setFromObject(this.disc);
      const originalSize = originalBounds.getSize(new THREE.Vector3());
      const capTopY = originalBounds.max.y - this.restY;
      const capBottomY = originalBounds.min.y - this.restY;
      const radius = Math.max(originalSize.x, originalSize.z) / 2;
      // Keep the sculpted GLB cap at its authored scale; add the missing mass beneath it.
      this.discRestY = this.restY + capTopY * (motion.discTopHeightScale - 1);
      this.disc.position.y = this.discRestY;
      if (originalSize.y < motion.discThickness) {
        this.disc.add(createGongDiscBody(radius, capTopY - motion.discThickness, capBottomY));
      }
      const bounds = new THREE.Box3().setFromObject(this.disc);
      this.discTopY = bounds.max.y;
      this.piston = new GongPiston(radius);
      this.piston.position.copy(this.disc.position);
      this.piston.position.y = bounds.min.y;
      this.disc.parent?.add(this.piston);
    } else {
      this.discRestY = this.restY;
      this.discTopY = model.height;
    }
  }

  updateMotion(elapsedSeconds: number): void {
    const pose = sampleVibrationGongPose(elapsedSeconds);
    const authoredTime = pose.authoredSec / VIBRATION_GONG_IDLE_SEC * this.idleDuration;
    this.mixer.setTime(authoredTime);
    if (this.disc && this.discCurve && this.authoredLift > 0) {
      const authoredY = this.discCurve.evaluate(authoredTime)[1] as number;
      const normalizedLift = Math.max(0, (authoredY - this.restY) / this.authoredLift);
      this.lift = VIBRATION_GONG_MOTION.firstLift * normalizedLift * pose.authoredLiftScale + pose.reboundLift;
      this.disc.position.y = this.discRestY + this.lift;
      this.piston?.updateStroke(this.lift);
    }
  }

  getCurrentTopY(): number {
    return Math.max(this.baseTopY, this.discTopY + this.lift);
  }

  getCooldownBarLocalY(): number {
    return this.position.y + this.getCurrentTopY() + 0.28;
  }
}
