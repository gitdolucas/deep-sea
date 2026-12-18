import * as THREE from "three";
import { createArcSpineLightningLine } from "./arc-spine-chain-fx.js";
import type { ArcSpineModel } from "./arc-spine-models.js";
import type { DefenseLevel } from "../game/types.js";
import { ARC_SPINE_MOTION, ARC_SPINE_TIER_FX, COLORS } from "./constants.js";

type GroundRing = THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;

type HaloRing = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  pivot: THREE.Vector3;
  start: THREE.Vector3;
  end: THREE.Vector3;
  gap?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
};

/** The pedestal stays planted while the rings articulate at their cradles. */
export class ArcSpineTower extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  private readonly rings: HaloRing[];
  private readonly charge: GroundRing;
  private readonly chargeEcho?: GroundRing;
  private readonly pulses: GroundRing[];
  private readonly chargeRadius: number;
  private readonly motion: (typeof ARC_SPINE_TIER_FX)[DefenseLevel];
  private attackedAt = -Infinity;
  private ready = 1;
  private selected = false;

  constructor(defenseId: string, model: ArcSpineModel, level: DefenseLevel) {
    super(model.geometry, model.material.clone());
    this.motion = ARC_SPINE_TIER_FX[level];
    this.name = model.name;
    this.userData.kind = "defense_tower";
    this.userData.defenseId = defenseId;
    this.rings = model.rings.map((ring, i) => {
      const mesh = new THREE.Mesh(ring.geometry, model.material.clone());
      mesh.name = `HaloRing${i + 1}`;
      mesh.position.copy(ring.pivot);
      mesh.userData.defenseId = defenseId;
      this.add(mesh);
      return { ...ring, mesh };
    });
    this.chargeRadius = model.radius + ARC_SPINE_MOTION.chargeMargin;
    this.charge = this.makeGroundRing(
      "Halo charge",
      this.chargeRadius - this.motion.charge.width,
      this.chargeRadius,
    );
    if (this.motion.charge.echo) {
      const radius = this.chargeRadius + ARC_SPINE_MOTION.chargeEchoOffset;
      this.chargeEcho = this.makeGroundRing("Halo charge echo", radius - 0.024, radius);
    }
    this.pulses = this.motion.pulses.map((_, i) =>
      this.makeGroundRing(i === 0 ? "Halo discharge pulse" : "Halo discharge echo", 0.89, 1),
    );
  }

  private makeGroundRing(name: string, inner: number, outer: number): GroundRing {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(inner, outer, ARC_SPINE_MOTION.chargeSegments),
      new THREE.MeshBasicMaterial({
        color: COLORS.rangePreviewPrimary,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    ring.name = name;
    ring.userData.behindDefenseLevelMarker = true;
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = ARC_SPINE_MOTION.groundOffset;
    ring.visible = false;
    ring.raycast = () => {};
    this.add(ring);
    return ring;
  }

  attack(now: number, origin: THREE.Vector3): void {
    this.attackedAt = now;
    for (const ring of this.rings) {
      this.removeGap(ring);
      const gap = createArcSpineLightningLine(
        [ring.end, ring.start],
        COLORS.rangePreviewPrimary,
        COLORS.chainLightningBounce,
        this.motion.attack.gapHalfWidth,
      );
      gap.name = "Halo terminal arc";
      gap.raycast = () => {};
      ring.mesh.add(gap);
      ring.gap = gap;
    }
    this.updateMotion(now, this.ready, this.selected);
    const outer = this.rings[0]!;
    outer.mesh.localToWorld(origin.copy(outer.start));
  }

  updateMotion(now: number, ready: number, selected: boolean): void {
    this.ready = ready;
    this.selected = selected;
    const elapsed = now - this.attackedAt;
    const { idle, attack, charge } = this.motion;
    const position = this.parent?.position;
    const phase = now * idle.rate + (position ? position.x * 1.1 + position.z * 0.7 : 0);

    this.rings.forEach((ring, i) => {
      const age = elapsed - i * attack.staggerSec;
      const recovery = Math.min(age / attack.recoverySec, 1);
      const recoil = age >= 0 ? (1 - recovery) ** 2 * Math.cos(recovery * Math.PI * 2) : 0;
      const flash = age >= 0 ? 1 - Math.min(age / attack.gapSec, 1) : 0;
      const ringPhase = phase + i * idle.phaseStep;
      const wave = Math.sin(ringPhase);
      const charged = THREE.MathUtils.smoothstep(ready, i * 0.15, 0.82 + i * 0.08);
      ring.mesh.rotation.set(
        wave * idle.pitch - recoil * attack.tilt,
        Math.cos(ringPhase) * idle.yaw,
        Math.cos(ringPhase * 0.77) * idle.roll,
      );
      ring.mesh.position.y = ring.pivot.y + (1 + wave) * idle.lift * 0.5;
      ring.mesh.position.z = ring.pivot.z - recoil * attack.travel;
      ring.mesh.material.emissiveIntensity =
        0.35 + charge.glow * charged + 0.09 * wave + (selected ? 0.2 : 0) + flash * attack.flash;

      if (ring.gap) {
        if (age >= attack.gapSec) {
          this.removeGap(ring);
        } else {
          ring.gap.visible = age >= 0;
          ring.gap.material.uniforms.uTime.value = now;
          ring.gap.material.uniforms.uFade.value = flash;
        }
      }
    });
    const flash = 1 - Math.min(elapsed / attack.gapSec, 1);
    this.material.emissiveIntensity = 0.45 + charge.glow * ready * 0.65 + flash;
    this.updateCharge(ready);
    this.updatePulses(elapsed);
  }

  private updateCharge(ready: number): void {
    const segments = ARC_SPINE_MOTION.chargeSegments;
    const filled = Math.floor(ready * segments);
    const opacity = this.motion.charge.opacity * (0.35 + ready * 0.65);
    this.charge.visible = filled > 0 && ready < 1;
    this.charge.geometry.setDrawRange(0, filled * 6);
    this.charge.material.opacity = opacity;

    if (this.chargeEcho) {
      const echo = Math.floor(THREE.MathUtils.smoothstep(ready, 0.15, 1) * segments);
      this.chargeEcho.visible = echo > 0 && ready < 1;
      this.chargeEcho.geometry.setDrawRange((segments - echo) * 6, echo * 6);
      this.chargeEcho.material.opacity = opacity * 0.74;
    }
  }

  private updatePulses(elapsed: number): void {
    this.motion.pulses.forEach((profile, i) => {
      const mesh = this.pulses[i]!;
      const age = (elapsed - profile.delaySec) / profile.durationSec;
      mesh.visible = age >= 0 && age < 1;
      if (!mesh.visible) return;
      const fade = (1 - age) ** 2;
      mesh.scale.setScalar(this.chargeRadius * THREE.MathUtils.lerp(profile.start, profile.end, 1 - fade));
      mesh.material.opacity = profile.alpha * fade;
    });
  }

  private removeGap(ring: HaloRing): void {
    if (!ring.gap) return;
    ring.gap.removeFromParent();
    ring.gap.geometry.dispose();
    ring.gap.material.dispose();
    ring.gap = undefined;
  }
}
