import * as THREE from "three";
import { isHudMotionReduced } from "./hud-preferences.js";
import { AREA_SUPPLY_RADIUS_TILES } from "../game/supply-cards.js";
import { createFrozenGroundFx } from "./frozen-ground-fx.js";
import { SupplyTargetFx, type TargetFxCard } from "./supply-target-fx.js";

export const SUPPLY_FX_COLORS = {
  armorBreak: 0xffb66e,
  freeze: 0x9fe8ff,
  defenseBoost: 0x8affd9,
  citadelRepair: 0x77ff9b,
  empty: 0xff806e,
} as const;

export const ARMOR_BAR_RETRACT_SEC = 0.24;
const ICE_SLIP_TURN_SEC = 1.25;
const ICE_REALIGN_DAMPING = 13;
const ICE_REALIGN_EPSILON = 0.012;
const GROUND_PULSE_SEC = 0.48;
const VERTICAL_PULSE_SEC = 0.52;
const UPGRADE_REVEAL_SEC = 0.13;
const ICE_CRACK_SEC = 0.32;
const LABEL_SEC = 0.94;
const REPAIR_TINT_SEC = 0.56;
const REPAIR_HUD_SEC = 0.72;
const AIM_TINT = 0.64;
const AIM_DIM_BRIGHTNESS = 0.27;
const FROZEN_TINT = 0.78;

export function iceSlipAngle(elapsedSec: number, startAngle = 0): number {
  return THREE.MathUtils.lerp(startAngle, 2 * Math.PI,
    THREE.MathUtils.smoothstep(elapsedSec, 0, ICE_SLIP_TURN_SEC));
}

export function realignIceSlipYaw(yaw: number, pathYaw: number, simDt: number): number {
  const offset = THREE.MathUtils.euclideanModulo(yaw - pathYaw + Math.PI, 2 * Math.PI) - Math.PI;
  const next = THREE.MathUtils.damp(offset, 0, ICE_REALIGN_DAMPING, simDt);
  return Math.abs(next) <= ICE_REALIGN_EPSILON ? pathYaw : pathYaw + next;
}

type Tintable = THREE.MeshStandardMaterial | THREE.MeshPhongMaterial | THREE.MeshBasicMaterial | THREE.SpriteMaterial;
type Renderable = THREE.Mesh | THREE.Sprite;
type TintSlot = { source: Tintable; tinted: Tintable };

/** Swaps material slots on one instance, leaving model assets and textures shared. */
class InstanceTint {
  private readonly meshes: {
    object: Renderable;
    original: THREE.Material | THREE.Material[];
    replacement: THREE.Material | THREE.Material[];
  }[] = [];
  private readonly slots = new Map<THREE.Material, TintSlot>();
  private readonly color = new THREE.Color();
  private active = false;

  constructor(root: THREE.Object3D) {
    const cloneMaterial = (source: THREE.Material): THREE.Material => {
      if (!(source instanceof THREE.MeshStandardMaterial || source instanceof THREE.MeshPhongMaterial ||
          source instanceof THREE.MeshBasicMaterial || source instanceof THREE.SpriteMaterial)) return source;
      const cached = this.slots.get(source);
      if (cached) return cached.tinted;
      const tinted = source.clone();
      tinted.onBeforeCompile = source.onBeforeCompile;
      tinted.customProgramCacheKey = source.customProgramCacheKey;
      tinted.userData = source.userData;
      this.slots.set(source, { source, tinted });
      return tinted;
    };
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.Sprite)) return;
      const original = object.material;
      const replacement = Array.isArray(original) ? original.map(cloneMaterial) : cloneMaterial(original);
      this.meshes.push({ object, original, replacement });
    });
  }

  setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    for (const { object, original, replacement } of this.meshes) {
      object.material = active ? replacement : original;
    }
  }

  apply(color: number, strength: number, frostGlow: number, brightness: number): void {
    this.color.setHex(color);
    for (const { source, tinted } of this.slots.values()) {
      tinted.color.copy(source.color).lerp(this.color, strength).multiplyScalar(brightness);
      tinted.opacity = source.opacity;
      if (tinted instanceof THREE.SpriteMaterial && source instanceof THREE.SpriteMaterial) {
        tinted.rotation = source.rotation;
      }
      if (tinted instanceof THREE.MeshStandardMaterial && source instanceof THREE.MeshStandardMaterial) {
        tinted.envMapIntensity = source.envMapIntensity * brightness;
      }
      if (tinted instanceof THREE.MeshPhongMaterial && source instanceof THREE.MeshPhongMaterial) {
        tinted.specular.copy(source.specular).multiplyScalar(brightness);
      }
      if ("emissive" in tinted && "emissive" in source) {
        const emissiveMap = frostGlow > 0 ? null : source.emissiveMap;
        if (tinted.emissiveMap !== emissiveMap) {
          tinted.emissiveMap = emissiveMap;
          tinted.needsUpdate = true;
        }
        tinted.emissive.copy(source.emissive).lerp(this.color, strength);
        tinted.emissiveIntensity = THREE.MathUtils.lerp(source.emissiveIntensity,
          Math.max(source.emissiveIntensity, 0.52), strength) * brightness;
        if (frostGlow > 0) {
          tinted.emissive.copy(this.color);
          tinted.emissiveIntensity = frostGlow;
        }
      }
    }
  }

  dispose(): void {
    this.setActive(false);
    for (const { tinted } of this.slots.values()) tinted.dispose();
  }
}

type SceneEffect = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  age: number;
  duration: number;
  draw: (progress: number) => void;
};

function makeIceCrack(): THREE.BufferGeometry {
  const vertices: number[] = [];
  for (let branch = 0; branch < 6; branch++) {
    const angle = (branch / 6) * Math.PI * 2;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const elbowX = x * 0.19 + z * 0.08;
    const elbowZ = z * 0.19 - x * 0.08;
    vertices.push(x * 0.06, 0, z * 0.06, elbowX, 0, elbowZ,
      elbowX, 0, elbowZ, x * 0.42, 0, z * 0.42,
      elbowX, 0, elbowZ, x * 0.24 + z * 0.19, 0, z * 0.24 - x * 0.19);
  }
  return new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
}

/** Presentation for aiming and casting supply cards. */
export class SupplyCardFx {
  private readonly group = new THREE.Group();
  private readonly ring = new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2);
  private readonly beam = new THREE.CylinderGeometry(0.33, 0.55, 1, 24, 1, true);
  private readonly crack = makeIceCrack();
  private readonly effects: SceneEffect[] = [];
  private readonly labels: { element: HTMLElement; anchor: THREE.Vector3; age: number }[] = [];
  private readonly projection = new THREE.Vector3();
  private readonly tints = new Map<THREE.Object3D, InstanceTint>();
  private readonly upgradeReveals = new Map<string, number>();
  private readonly aim = new Set<THREE.Object3D>();
  private targetFx?: SupplyTargetFx;
  private repair?: { root: THREE.Object3D; age: number; segments: HTMLElement[] };
  private frozenGround?: ReturnType<typeof createFrozenGroundFx>;

  constructor(scene: THREE.Scene, private readonly floatLayer: HTMLElement | null, private readonly reduceMotion = false) {
    this.group.name = "supply-card-effects";
    scene.add(this.group);
  }

  showAim(
    highlighted: ReadonlySet<THREE.Object3D>,
    color: number,
    dimmed: ReadonlySet<THREE.Object3D> = new Set(),
  ): void {
    for (const root of this.aim) {
      if (!highlighted.has(root) && !dimmed.has(root)) this.clearTint(root);
    }
    for (const root of highlighted) {
      this.aim.add(root);
      this.tint(root, color, AIM_TINT);
    }
    for (const root of dimmed) {
      this.aim.add(root);
      this.tint(root, color, 0, 0, AIM_DIM_BRIGHTNESS);
    }
  }

  suspendAim(): void {
    // Let combat and model animation update their normal materials between draws.
    for (const root of this.aim) this.tints.get(root)?.setActive(false);
  }

  showTargetEffects(card: TargetFxCard, targets: readonly THREE.Object3D[], heightOffset: number): void {
    if (this.targetFx && this.targetFx.card !== card) {
      this.targetFx.dispose();
      this.targetFx = undefined;
    }
    if (targets.length) this.targetFx ??= new SupplyTargetFx(this.group, card);
    this.targetFx?.setTargets(targets, heightOffset);
  }

  clearAim(): void {
    for (const root of this.aim) this.clearTint(root);
    this.targetFx?.setTargets([]);
  }

  tintFrozen(root: THREE.Object3D, frostGlow = 0): void {
    this.tint(root, SUPPLY_FX_COLORS.freeze, FROZEN_TINT, frostGlow);
  }

  clearTint(root: THREE.Object3D): void {
    this.tints.get(root)?.dispose();
    this.tints.delete(root);
    this.aim.delete(root);
  }

  groundPulse(origin: THREE.Vector3, card: "armorBreak" | "freeze"): void {
    const color = SUPPLY_FX_COLORS[card];
    this.pulseRing(origin, color, AREA_SUPPLY_RADIUS_TILES, GROUND_PULSE_SEC, 0);
    this.pulseRing(origin, card === "freeze" ? 0xebfaff : 0xffe7bf, AREA_SUPPLY_RADIUS_TILES, GROUND_PULSE_SEC, 0.2);
  }

  syncFrozenGround(origin: THREE.Vector3 | undefined, remainingSec = 0): void {
    if (!origin || remainingSec <= 0) {
      this.frozenGround?.dispose();
      this.frozenGround = undefined;
      return;
    }
    if (!this.frozenGround) {
      this.frozenGround = createFrozenGroundFx(origin);
      this.group.add(this.frozenGround.root);
    } else this.frozenGround.root.position.copy(origin);
    this.frozenGround.update(remainingSec);
  }

  iceCrack(origin: THREE.Vector3): void {
    const material = new THREE.LineBasicMaterial({ color: 0xdbf7ff, transparent: true, depthWrite: false });
    const lines = new THREE.LineSegments(this.crack, material);
    lines.position.copy(origin);
    lines.position.y += 0.035;
    this.add(lines, ICE_CRACK_SEC, (progress) => {
      material.opacity = 1 - progress;
      lines.scale.setScalar(0.72 + progress * 0.65);
    });
  }

  upgrade(id: string, origin: THREE.Vector3, label: THREE.Vector3): void {
    this.upgradeReveals.set(id, UPGRADE_REVEAL_SEC);
    this.verticalPulse(origin, SUPPLY_FX_COLORS.defenseBoost);
    this.float(label, "+1", "upgrade", UPGRADE_REVEAL_SEC);
  }

  isUpgradeRevealing(id: string): boolean {
    return this.upgradeReveals.has(id);
  }

  heal(root: THREE.Object3D, origin: THREE.Vector3, label: THREE.Vector3, before: number, after: number): void {
    this.clearRepair();
    const segments = Array.from(document.querySelectorAll<HTMLElement>("#citadelHpTrack .citadel-seg")).slice(before, after);
    for (const segment of segments) segment.classList.add("citadel-seg--repaired");
    this.repair = { root, age: 0, segments };
    this.tint(root, SUPPLY_FX_COLORS.citadelRepair, 0.86);
    this.verticalPulse(origin, SUPPLY_FX_COLORS.citadelRepair);
    this.float(label, `+${after - before}`, "repair");
  }

  private tint(root: THREE.Object3D, color: number, strength: number, frostGlow = 0, brightness = 1): void {
    let tint = this.tints.get(root);
    if (!tint) {
      tint = new InstanceTint(root);
      this.tints.set(root, tint);
    }
    tint.apply(color, strength, frostGlow, brightness);
    tint.setActive(true);
  }

  private pulseRing(origin: THREE.Vector3, color: number, radius: number, duration: number, delay: number): void {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false });
    const mesh = new THREE.Mesh(this.ring, material);
    mesh.position.copy(origin);
    mesh.renderOrder = 7;
    this.add(mesh, duration, (progress) => {
      const t = Math.max(0, (progress - delay) / (1 - delay));
      mesh.scale.setScalar(radius * (0.1 + 0.9 * (1 - (1 - t) ** 2)));
      material.opacity = progress < delay ? 0 : 0.74 * (1 - t);
    });
  }

  private verticalPulse(origin: THREE.Vector3, color: number): void {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(this.beam, material);
    mesh.position.copy(origin);
    this.add(mesh, VERTICAL_PULSE_SEC, (progress) => {
      const height = 0.14 + 1.55 * Math.sin(progress * Math.PI * 0.75);
      mesh.position.y = origin.y + height * 0.5;
      mesh.scale.set(1.15 - progress * 0.45, height, 1.15 - progress * 0.45);
      material.opacity = 0.38 * (1 - progress);
    });
    this.pulseRing(origin, color, 0.87, VERTICAL_PULSE_SEC, 0);
  }

  private add(mesh: SceneEffect["mesh"], duration: number, draw: SceneEffect["draw"]): void {
    draw(0);
    this.group.add(mesh);
    this.effects.push({ mesh, age: 0, duration, draw });
  }

  private float(anchor: THREE.Vector3, text: string, kind: "upgrade" | "repair", delay = 0): void {
    if (!this.floatLayer) return;
    const element = document.createElement("span");
    element.className = `supply-card-pop supply-card-pop--${kind}`;
    element.textContent = text;
    element.setAttribute("aria-hidden", "true");
    element.hidden = true;
    this.floatLayer.append(element);
    this.labels.push({ element, anchor, age: -delay });
  }

  update(dt: number, camera: THREE.Camera): void {
    this.targetFx?.update(this.reduceMotion ? 0 : dt);
    for (const [id, remaining] of this.upgradeReveals) {
      if (remaining <= dt) this.upgradeReveals.delete(id);
      else this.upgradeReveals.set(id, remaining - dt);
    }
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const effect = this.effects[i]!;
      effect.age += dt;
      if (effect.age >= effect.duration) {
        effect.mesh.removeFromParent();
        effect.mesh.material.dispose();
        this.effects.splice(i, 1);
      } else effect.draw(effect.age / effect.duration);
    }
    if (this.labels.length) camera.updateMatrixWorld();
    const reducedHudMotion = this.labels.length ? isHudMotionReduced() : this.reduceMotion;
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const label = this.labels[i]!;
      label.age += dt;
      if (label.age < 0) continue;
      const t = label.age / LABEL_SEC;
      if (t >= 1) {
        label.element.remove();
        this.labels.splice(i, 1);
        continue;
      }
      const point = this.projection.copy(label.anchor);
      if (!reducedHudMotion) point.y += t * 0.32;
      point.project(camera);
      label.element.style.left = `${(point.x + 1) * 50}%`;
      label.element.style.top = `${(1 - point.y) * 50}%`;
      label.element.style.opacity = String(reducedHudMotion ? 1 : Math.min(1, (1 - t) * 3));
      label.element.hidden = false;
    }
    if (this.repair) {
      this.repair.age += dt;
      if (this.repair.age >= REPAIR_HUD_SEC) this.clearRepair();
      else if (this.repair.age < REPAIR_TINT_SEC) {
        this.tint(this.repair.root, SUPPLY_FX_COLORS.citadelRepair, 0.86 * (1 - this.repair.age / REPAIR_TINT_SEC));
      } else this.clearTint(this.repair.root);
    }
  }

  private clearRepair(): void {
    if (!this.repair) return;
    this.clearTint(this.repair.root);
    for (const segment of this.repair.segments) segment.classList.remove("citadel-seg--repaired");
    this.repair = undefined;
  }

  clear(): void {
    this.clearAim();
    this.clearRepair();
    this.syncFrozenGround(undefined);
    this.upgradeReveals.clear();
    for (const root of this.tints.keys()) this.clearTint(root);
    for (const { mesh } of this.effects) {
      mesh.removeFromParent();
      mesh.material.dispose();
    }
    this.effects.length = 0;
    for (const { element } of this.labels) element.remove();
    this.labels.length = 0;
  }

  dispose(): void {
    this.clear();
    this.targetFx?.dispose();
    this.targetFx = undefined;
    this.group.removeFromParent();
    this.ring.dispose();
    this.beam.dispose();
    this.crack.dispose();
  }
}
