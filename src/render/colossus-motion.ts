import * as THREE from "three";
import { ENEMY_ENTRANCE_SECONDS } from "../game/enemy-stats.js";
import type { EnemyLocomotion } from "./enemy-models.js";
import { CLIMB_EDGE_Z, CLIMB_RISE, ColossusClimb } from "./colossus-climb.js";
import { ColossusFall } from "./colossus-fall.js";
import { ColossusGuard, GUARD_STRIDE, guardFoot } from "./colossus-guard.js";

const { clamp, damp, smoothstep } = THREE.MathUtils;
const { sin, cos, PI } = Math;
const TAU = PI * 2;
// Half of Stoneclaw's tempo for the heavier Colossus. Arm circles and kicks keep their own cadence.
const ICE_SHAKE = {
  drift: TAU * 1.1, lateral: 0.09,
  shake: TAU * 2.75, pitch: THREE.MathUtils.degToRad(8.65), roll: THREE.MathUtils.degToRad(4.3),
};
const flatSole = new THREE.Quaternion(0, Math.SQRT1_2, Math.SQRT1_2, 0);
const pitchAxis = new THREE.Vector3(1, 0, 0);
const headingAxis = new THREE.Vector3(0, 1, 0);
const forwardAxis = new THREE.Vector3(0, 0, 1);
const anchor = new THREE.Vector3();
const reach = new THREE.Vector3();
const torso = new THREE.Quaternion();
const bend = new THREE.Quaternion();
const axis = new THREE.Vector3();
const direction = new THREE.Vector3();
const hinge = new THREE.Vector3();
const MAX_GRADE = 0.65;

/** Constant rise/run or a height probe relative to the path anchor, in local tile units. */
export type GroundProfile = number | ((forward: number) => number);

function climbFloor(z: number): number {
  // Start lifting the thick tentacle sleeves before their center lines cross the edge.
  return CLIMB_RISE * (smoothstep(z, CLIMB_EDGE_Z - 0.24, CLIMB_EDGE_Z - 0.08) - 1);
}

/** Solve in rig space. Keep the clip's ankle path, sole roll and swing height while the pelvis moves. */
class Leg {
  private readonly thigh = new THREE.Vector3();
  private readonly shin = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly socket = new THREE.Vector3();
  private readonly upper = new THREE.Quaternion();
  private readonly lower = new THREE.Quaternion();
  private readonly sole = new THREE.Quaternion();
  private kneeSwing = 0;

  constructor(
    readonly hip: THREE.Bone, readonly knee: THREE.Bone, readonly foot: THREE.Bone,
  ) {}

  sample(pelvis: THREE.Bone, centerZ: number, scale: number, ground: GroundProfile, grounded: number,
    phase: number, guardWeight: number, marchScale: number, slide: number, kick: number, shake: number): void {
    this.upper.multiplyQuaternions(pelvis.quaternion, this.hip.quaternion);
    this.lower.multiplyQuaternions(this.upper, this.knee.quaternion);
    this.sole.multiplyQuaternions(this.lower, this.foot.quaternion);
    this.thigh.copy(this.knee.position).applyQuaternion(this.upper);
    this.shin.copy(this.foot.position).applyQuaternion(this.lower);
    this.socket.copy(this.hip.position).applyQuaternion(pelvis.quaternion);
    this.target.copy(this.socket).add(pelvis.position).add(this.thigh).add(this.shin);
    // Compress the Walk track around the ankle's neutral depth at the faster cadence.
    if (marchScale !== 1) this.target.z = THREE.MathUtils.lerp(0.104 / scale - centerZ, this.target.z, marchScale);
    if (guardWeight > 0) guardFoot(this.target, this.sole, centerZ, scale, Math.sign(this.hip.position.x), phase, guardWeight);
    if (slide > 0) {
      const side = Math.sign(this.hip.position.x);
      const sweep = side * sin(kick);
      // Both boots stay ahead of the hips. Lift before full extension and bring
      // the heel down on the return stroke, with both heels down at handoff.
      const lift = smoothstep(sweep, 0.05, 0.94);
      // Stagger the two knees. Only the airborne boot follows, a beat later.
      const pulse = shake - side * 0.48;
      this.kneeSwing = -side * slide * 0.27 * sin(pulse);
      const flutter = 0.024 * lift * sin(pulse - 0.78);
      const toesUp = 0.30 + 0.26 * lift;
      // Heel vertex relative to the ankle in the flat sole frame, in tiles.
      const ankleY = 0.10924 * cos(toesUp) + 0.03617 * sin(toesUp);
      direction.set(side * (0.26 + 0.016 * lift + flutter), ankleY + 0.081 * lift, 0.357 + 0.156 * sweep)
        .divideScalar(scale);
      direction.z -= centerZ;
      this.target.lerp(direction, slide);
      this.sole.slerp(bend.setFromAxisAngle(pitchAxis, -toesUp).multiply(flatSole), slide);
    }
    // Preserve ankle height along the ramp normal. The GLB origin is behind the feet.
    const z = (this.target.z + centerZ) * scale;
    let grade: number;
    let rise: number;
    if (typeof ground === "number") {
      grade = clamp(ground, -MAX_GRADE, MAX_GRADE);
      rise = z * grade;
    } else {
      // Heel and toe extend about 0.07 m behind and 0.40 m ahead of each ankle.
      const heel = ground(z - 0.07 * scale);
      const toe = ground(z + 0.40 * scale);
      grade = clamp((toe - heel) / (0.47 * scale), -MAX_GRADE, MAX_GRADE);
      rise = Math.max(ground(z), heel + grade * 0.07 * scale);
    }
    grade *= grounded;
    this.target.y = this.target.y * Math.hypot(1, grade) + rise * grounded / scale;
    this.sole.premultiply(bend.setFromAxisAngle(pitchAxis, -Math.atan(grade)));
  }

  /** Both legs must reach the ground even when the downhill boot trails behind. */
  limitHeight(pelvis: THREE.Bone, slide: number): void {
    direction.copy(this.target).sub(pelvis.position).sub(this.socket);
    const reach = this.thigh.length() + this.shin.length() - 0.002 - 0.009 * slide;
    const down = Math.sqrt(Math.max(0, reach ** 2 - direction.x ** 2 - direction.z ** 2));
    pelvis.position.y += Math.min(0, direction.y + down);
  }

  plant(pelvis: THREE.Bone, guardWeight: number, slide: number): void {
    direction.copy(this.target).sub(pelvis.position).sub(this.socket);
    const distance = direction.length();
    direction.normalize();
    const along = (this.thigh.lengthSq() - this.shin.lengthSq() + distance ** 2) / (2 * distance);
    // Project the authored knee into the new bend plane, preserving the wide stance.
    hinge.copy(this.thigh);
    if (guardWeight > 0) {
      // Open the knees with the stance, including when the leading leg approaches full extension.
      axis.set(0.46 * Math.sign(this.hip.position.x) + 0.17, 0, 1).setLength(this.thigh.length());
      hinge.lerp(axis, guardWeight);
    }
    if (slide > 0) {
      // The slower Float thigh can point straight at the faster ankle. Establish
      // a forward bend before that alignment can flip the knee to the other side.
      // Swing the bend plane around the hip-to-ankle axis to preserve heel contact.
      axis.set(0.32 * Math.sign(this.hip.position.x), 0, 1)
        .applyAxisAngle(direction, this.kneeSwing).setLength(this.thigh.length());
      hinge.lerp(axis, smoothstep(slide, 0, 0.38));
    }
    hinge.addScaledVector(direction, -hinge.dot(direction))
      .setLength(Math.sqrt(Math.max(0, this.thigh.lengthSq() - along ** 2))).addScaledVector(direction, along);
    direction.multiplyScalar(distance).sub(hinge);
    this.upper.premultiply(bend.setFromUnitVectors(this.thigh.normalize(), hinge.normalize()));
    this.lower.premultiply(bend.setFromUnitVectors(this.shin.normalize(), direction.normalize()));
    this.hip.quaternion.copy(pelvis.quaternion).invert().multiply(this.upper);
    this.knee.quaternion.multiplyQuaternions(this.upper.invert(), this.lower);
    this.foot.quaternion.multiplyQuaternions(this.lower.invert(), this.sole);
  }
}

function limbs(model: THREE.Group, side: string, sign: number) {
  const joint = (name: string) => model.getObjectByName(name + side) as THREE.Bone;
  return {
    sign, shoulder: joint("Shoulder"), shoulderBase: new THREE.Vector3(), elbow: joint("Elbow"), hand: joint("Hand"),
    leg: new Leg(joint("Hip"), joint("Knee"), joint("Foot")),
  };
}

/** Additive layer for the +Z Colossus rig. Armor shares these exact joints. */
export class ColossusMotion {
  private readonly pelvis: THREE.Bone;
  private readonly chest: THREE.Bone;
  private readonly mantle: THREE.Bone;
  private readonly limbs: ReturnType<typeof limbs>[];
  private readonly guard: ColossusGuard;
  private armor?: THREE.SkinnedMesh;
  private guardBlend = 0;
  private slideBlend = 0;
  private kick = 0;
  private slideTime = 0;

  get slideWeight(): number {
    return smoothstep(this.slideBlend, 0, 1);
  }

  slide(sliding: boolean, dt: number, floatDuration: number): void {
    this.slideBlend = clamp(this.slideBlend + dt * (sliding ? 5 : -3.8), 0, 1);
    this.slideTime = this.slideBlend > 0 ? this.slideTime + dt : 0;
    this.kick = TAU * 3 * this.slideTime / floatDuration;
  }
  private marchScale = 1;
  private readonly curls: { bones: THREE.Bone[]; offset: number }[] = [];
  private readonly joints: { bone: THREE.Bone; base: THREE.Quaternion }[] = [];
  private readonly basePosition = new THREE.Vector3();
  private readonly wake = new Float32Array(8);
  private applied = false;
  private elapsed = 0;
  private yaw?: number;
  private turn = 0;
  private grade = 0;
  private daze = 0;
  private dizzyTime = 0;
  private climb?: ColossusClimb;
  private fall?: ColossusFall;
  private hitPose?: { position: THREE.Vector3; shoulders: THREE.Vector3[]; rotations: THREE.Quaternion[] };

  constructor(private readonly model: THREE.Group) {
    this.pelvis = model.getObjectByName("Pelvis") as THREE.Bone;
    this.chest = model.getObjectByName("Chest") as THREE.Bone;
    this.mantle = model.getObjectByName("Mantle") as THREE.Bone;
    this.limbs = [limbs(model, "L", -1), limbs(model, "R", 1)];
    this.guard = new ColossusGuard(model, this.pelvis, this.chest, this.mantle);
    model.traverse((part) => {
      if (part instanceof THREE.SkinnedMesh && part.userData.kind === "enemy_armor") this.armor = part;
    });
    this.pelvis.traverse((bone) => {
      if (!(bone instanceof THREE.Bone)) return;
      this.joints.push({ bone, base: new THREE.Quaternion() });
      if (!bone.name.endsWith("_1") || !bone.name.includes("_curl")) return;
      const bones: THREE.Bone[] = [];
      bone.traverse((part) => { if (part instanceof THREE.Bone) bones.push(part); });
      this.curls.push({ bones, offset: this.curls.length * 2.4 });
    });
  }

  /** AnimationMixer skips unchanged tracks, so undo last frame before sampling again. */
  restore(): void {
    if (!this.applied) return;
    this.pelvis.position.copy(this.basePosition);
    for (const { shoulder, shoulderBase } of this.limbs) shoulder.position.copy(shoulderBase);
    for (const { bone, base } of this.joints) bone.quaternion.copy(base);
    this.applied = false;
  }

  private capture(): void {
    this.basePosition.copy(this.pelvis.position);
    for (const { shoulder, shoulderBase } of this.limbs) shoulderBase.copy(shoulder.position);
    for (const { bone, base } of this.joints) base.copy(bone.quaternion);
    this.applied = true;
  }

  private tentacles(time: number, strength: number, follow: number): void {
    for (const { bones, offset } of this.curls) {
      // Rotate the turn wake about rig up even where a curl doubles back on itself.
      const parent = bend.copy(this.chest.quaternion);
      for (let i = 0; i < bones.length; i++) {
        const bone = bones[i]!;
        const u = (i + 1) / bones.length;
        const wave = time * 3.1 + offset - 5.2 * u;
        const amplitude = strength * (0.026 + 0.057 * u);
        axis.copy(headingAxis).applyQuaternion(parent.invert());
        parent.invert();
        bone.rotateOnWorldAxis(axis, -this.wake[i]! * follow * 0.105);
        bone.rotateX(amplitude * sin(wave));
        bone.rotateZ(amplitude * 0.8 * cos(wave * 0.78 + offset));
        parent.multiply(bone.quaternion);
      }
    }
  }

  /** Swing low curls outward about rig Z. Depth stays fixed, even across a crest. */
  private clearGround(ground: GroundProfile, grounded: number): void {
    const scale = this.model.scale.x;
    torso.multiplyQuaternions(this.pelvis.quaternion, this.chest.quaternion);
    axis.copy(forwardAxis).applyQuaternion(bend.copy(torso).invert());
    for (const { bones } of this.curls) {
      const base = bones[0]!;
      if (!base.name.startsWith("Lower_") && !base.name.startsWith("Rear_")) continue;
      const side = Math.sign(base.position.x);
      anchor.copy(base.position).applyQuaternion(this.chest.quaternion).add(this.chest.position)
        .applyQuaternion(this.pelvis.quaternion).add(this.pelvis.position).add(this.model.children[0]!.position);
      bend.copy(torso);
      reach.set(0, 0, 0);
      let lift = 0;
      for (let i = 0; i < bones.length; i++) {
        bend.multiply(bones[i]!.quaternion);
        const link = bones[Math.min(i + 1, bones.length - 1)]!;
        reach.add(direction.copy(link.position).applyQuaternion(bend));
        const z = anchor.z + reach.z;
        const floor = typeof ground === "number" ? z * clamp(ground, -MAX_GRADE, MAX_GRADE) : ground(z * scale) / scale;
        // Sleeve narrows toward the tip. Measure angular clearance from the downward vertical.
        const radius = 0.26 - 0.10 * i / (bones.length - 1);
        const drop = anchor.y - floor - radius;
        if (reach.y >= -drop) continue;
        const limit = Math.acos(clamp(drop / Math.hypot(reach.x, reach.y), -1, 1));
        lift = Math.max(lift, limit - Math.atan2(side * reach.x, -reach.y));
      }
      if (lift > 0) {
        // Ease into contact while the sleeve still has clearance.
        const arc = Math.hypot(lift, 0.022) - 0.022;
        // The trailing curls can point across the spine in the sideways guard.
        base.rotateOnWorldAxis(axis, side * Math.min(1.75, arc) * grounded);
      }
    }
  }

  entrance(progress: number): void {
    this.capture();
    this.climb ??= new ColossusClimb(this.model, this.pelvis, this.chest, this.mantle);
    this.climb.pose(progress);
    const time = (progress - 1) * ENEMY_ENTRANCE_SECONDS.abyssal_colossus;
    this.tentacles(time, 0.62, 0);
    this.climb.poseTentacles(progress, time, this.curls);
    this.clearGround(climbFloor, 1);
  }

  startDeath(): void {
    this.hitPose = {
      position: this.pelvis.position.clone(),
      shoulders: this.limbs.map(({ shoulder }) => shoulder.position.clone()),
      rotations: this.joints.map(({ bone }) => bone.quaternion.clone()),
    };
  }

  death(t: number): void {
    this.capture();
    this.fall ??= new ColossusFall(this.model, this.pelvis, this.chest, this.mantle);
    this.fall.pose(t, !!this.armor?.visible);
    this.tentacles(this.elapsed + 2 * t, 0.8 * (1 - smoothstep(t, 0.66, 1)), 0);
    this.fall.settleTentacles(t, this.curls);
    this.clearGround(0, 1 - smoothstep(t, 0.71, 0.88));
    // Start from the actual gait, stagger or airborne pose at the instant of defeat.
    if (this.hitPose && t < 0.16) {
      const remaining = 1 - smoothstep(t, 0, 0.16);
      this.pelvis.position.lerp(this.hitPose.position, remaining);
      for (let i = 0; i < this.limbs.length; i++) {
        this.limbs[i]!.shoulder.position.lerp(this.hitPose.shoulders[i]!, remaining);
      }
      for (let i = 0; i < this.joints.length; i++) {
        this.joints[i]!.bone.quaternion.slerp(this.hitPose.rotations[i]!, remaining);
      }
    }
  }

  /** Armor can be lost or picked up without replacing the skeleton. Preserve gait phase. */
  stride(state: EnemyLocomotion, dt: number, normal: number, march: number): number {
    const guarding = this.armor?.visible && state === "walk";
    this.guardBlend = clamp(this.guardBlend + (guarding ? 1 : -1) * dt * 2.8, 0, 1);
    this.marchScale = march / normal;
    return THREE.MathUtils.lerp(march, GUARD_STRIDE, smoothstep(this.guardBlend, 0, 1));
  }

  step(phase: number, weight: number, dt: number, state: EnemyLocomotion, ground: GroundProfile, air: number,
    seek?: number): void {
    this.capture();
    const dizzy = state === "stun" || state === "slip" || state === "air";
    if (seek !== undefined) {
      this.elapsed = seek;
      this.yaw = undefined;
      this.guardBlend = this.armor?.visible ? 1 : 0;
      this.slideBlend = this.slideTime = this.kick = 0;
      this.marchScale = 1;
      this.turn = this.grade = this.daze = this.dizzyTime = 0;
      this.wake.fill(0);
    }
    this.elapsed += dt;
    this.daze = clamp(this.daze + dt * (dizzy ? 6 : -3.4), 0, 1);
    this.dizzyTime = this.daze > 0 ? this.dizzyTime + dt : 0;
    const stagger = smoothstep(this.daze, 0, 1);
    const slide = this.slideWeight * (1 - air);
    const shake = this.slideTime * ICE_SHAKE.shake;
    const guardWeight = smoothstep(this.guardBlend, 0, 1) * (1 - stagger) * (1 - air);
    const sway = this.dizzyTime * 6.4;
    const beat = phase * TAU;
    const support = cos(beat - 1.15) * weight;
    const contact = ((1 + cos(2 * beat - 0.72)) / 2) ** 4 * weight;
    const scale = this.model.scale.x;
    const slope = typeof ground === "number" ? ground : (ground(0.8 * scale) - ground(-0.24 * scale)) / (1.04 * scale);
    this.grade = damp(this.grade, clamp(slope, -MAX_GRADE, MAX_GRADE), 8, dt);
    const lean = Math.atan(this.grade) * (1 - air);
    const yaw = this.model.rotation.y;
    const delta = yaw - (this.yaw ?? yaw);
    const error = Math.atan2(sin(delta), cos(delta));
    // Follow the lane through ice, including turns during the skid.
    this.yaw = yaw - error * Math.exp(-6 * dt);
    this.model.rotation.y = this.yaw;
    this.turn = damp(this.turn, Math.tanh(error * 3.6), 12, dt);
    for (let i = this.wake.length - 1; i >= 0; i--) {
      this.wake[i] = damp(this.wake[i]!, i ? this.wake[i - 1]! : this.turn, 15, dt);
    }

    if (air < 1) {
      const grounded = 1 - air;
      if (guardWeight > 0) this.guard.hips(beat, guardWeight);
      for (const { leg } of this.limbs) {
        leg.sample(this.pelvis, this.model.children[0]!.position.z, scale, ground, grounded,
          phase, guardWeight, this.marchScale, slide, this.kick, shake);
      }
      const balance = THREE.MathUtils.lerp(0.072 * sin(sway), -0.052 * sin(this.kick), slide);
      this.pelvis.position.x += (-0.087 * support + balance * stagger) * grounded;
      this.pelvis.position.y -= 0.031 * slide;
      this.pelvis.position.y += (this.grade * 0.19 - Math.abs(this.grade) * 0.14 - 0.052 * contact - 0.103 * stagger) * grounded;
      this.pelvis.position.x -= 0.074 * support * guardWeight;
      this.pelvis.position.y -= (0.073 + 0.056 * contact) * guardWeight;
      for (const { leg } of this.limbs) leg.limitHeight(this.pelvis, slide);
      for (const { leg } of this.limbs) leg.plant(this.pelvis, guardWeight, slide);
    }
    // Shift the solved stance sideways as a unit. Pitch and roll belong to the
    // chest so the supporting heel stays on the ice throughout each tremor.
    const wobble = stagger * (1 - slide);
    this.pelvis.position.x += slide * ICE_SHAKE.lateral * sin(this.slideTime * ICE_SHAKE.drift) / scale;
    this.chest.rotateX(0.07 * weight + 0.07 * contact + lean * 0.64 + 0.016 * sin(this.elapsed * 2)
      + wobble * (0.17 + 0.12 * cos(sway)) + slide * ICE_SHAKE.pitch * sin(shake));
    this.chest.rotateY(0.19 * this.turn + 0.085 * weight * sin(beat - 0.38) + wobble * 0.14 * sin(sway));
    this.chest.rotateZ(0.075 * support - 0.095 * this.turn + wobble * 0.27 * sin(sway - 0.42)
      + slide * ICE_SHAKE.roll * cos(shake));
    this.mantle.rotateX(-lean * 0.49 - 0.045 * weight + 0.055 * weight * cos(2 * beat - 1.4)
      + stagger * 0.17 * sin(sway - 0.82));
    this.mantle.rotateY(0.24 * this.turn - 0.068 * weight * sin(beat) + stagger * 0.28 * cos(sway - 0.9));
    this.mantle.rotateZ(-0.09 * support + stagger * 0.22 * sin(sway - 1.45));
    for (const { shoulder, elbow, hand, sign } of this.limbs) {
      shoulder.rotateX(-sign * weight * 0.12 * cos(beat - 0.68) - 0.26 * lean + 0.23 * stagger);
      shoulder.rotateZ(-sign * (0.04 * weight + 0.23 * stagger));
      elbow.rotateX(0.1 * contact + 0.075 * weight * sin(beat * 2 - sign) + stagger * 0.23 * cos(sway + sign));
      hand.rotateX(-sign * weight * 0.14 * sin(beat - 1.15) + 0.2 * stagger * sin(sway - sign));
    }
    if (guardWeight > 0) this.guard.brace(beat, guardWeight, this.turn, lean);
    if (slide > 0) this.guard.circleArms(this.slideTime, slide);
    this.tentacles(this.elapsed, 0.62 + 0.46 * weight + 0.69 * stagger + 0.26 * guardWeight, 1);
    if (air < 1) this.clearGround(ground, 1 - air);
  }
}
