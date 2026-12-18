import * as THREE from "three";
import { TwoBoneLimb } from "./colossus-pose.js";

// Distance advanced between two strikes of the same boot, in tiles.
export const GUARD_STRIDE = 0.78;
const STANCE = 0.585;
const SLIDE_ARM_HZ = 2;
const { sin, cos, PI } = Math;
const { smootherstep } = THREE.MathUtils;
const pitch = new THREE.Vector3(1, 0, 0);
const neutralSole = new THREE.Quaternion(0, Math.SQRT1_2, Math.SQRT1_2, 0);
const orientation = new THREE.Quaternion();
const parent = new THREE.Quaternion();
const euler = new THREE.Euler();
const target = new THREE.Vector3();
const pole = new THREE.Vector3();
const origin = new THREE.Vector3();
const identity = new THREE.Quaternion();

/** Match the lane speed during support. Only the free boot travels forward in world space. */
export function guardFoot(
  point: THREE.Vector3, sole: THREE.Quaternion, centerZ: number, scale: number,
  side: number, phase: number, amount: number,
): void {
  const cycle = (phase + (side > 0 ? 0.5 : 0)) % 1;
  const swing = Math.max(0, (cycle - STANCE) / (1 - STANCE));
  const arc = sin(PI * swing) ** 2;
  const roll = 0.39 * sin(2 * PI * swing) * arc;
  const z = 0.104 - 0.054 * side + GUARD_STRIDE * (STANCE / 2 - cycle + smootherstep(swing, 0, 1));
  target.set(side * (0.314 + 0.045 * arc), 0.1092 + 0.136 * arc, z).divideScalar(scale);
  target.z -= centerZ;
  point.lerp(target, amount);
  sole.slerp(orientation.setFromAxisAngle(pitch, roll).multiply(neutralSole), amount);
}

/** Stagger the hips and shoulders, keeping the eyes on the lane and the fists in guard. */
export class ColossusGuard {
  private readonly lead: TwoBoneLimb;
  private readonly rear: TwoBoneLimb;
  private readonly leadShoulder: THREE.Bone;
  private readonly rearShoulder: THREE.Bone;
  private readonly scale: number;

  constructor(
    model: THREE.Group, private readonly pelvis: THREE.Bone, private readonly chest: THREE.Bone,
    private readonly mantle: THREE.Bone,
  ) {
    this.scale = model.scale.x;
    this.leadShoulder = model.getObjectByName("ShoulderL") as THREE.Bone;
    this.rearShoulder = model.getObjectByName("ShoulderR") as THREE.Bone;
    const arm = (side: string) => {
      const bone = (name: string) => model.getObjectByName(name + side) as THREE.Bone;
      return new TwoBoneLimb(bone("Shoulder"), bone("Elbow"), bone("Hand"), identity);
    };
    this.lead = arm("L");
    this.rear = arm("R");
  }

  circleArms(seconds: number, amount: number): void {
    const phase = 2 * PI * SLIDE_ARM_HZ * seconds;
    const up = sin(phase), forward = cos(phase);
    this.circleArm(this.lead, this.leadShoulder, -1, -up, -forward, amount);
    this.circleArm(this.rear, this.rearShoulder, 1, up, forward, amount);
  }

  private circleArm(arm: TwoBoneLimb, shoulder: THREE.Bone, side: number, up: number, forward: number, amount: number): void {
    // Tilt the circle toward the lane so the fist clears the chest and back tentacles.
    const radius = 0.39, reach = 0.535;
    const out = cos(0.4), front = sin(0.4);
    target.set(side * (reach * out - radius * front * forward), radius * up, reach * front + radius * out * forward)
      .divideScalar(this.scale).add(shoulder.position);
    // The elbow leads the wrist along the tangent throughout the turn.
    pole.set(side * front * up, forward, -out * up);
    arm.place(origin, identity, target, pole, undefined, amount);
  }

  hips(beat: number, amount: number): void {
    orientation.setFromEuler(euler.set(0.075, 0.29 + 0.097 * cos(beat), -0.048 * sin(beat), "YXZ"));
    this.pelvis.quaternion.slerp(orientation, amount);
  }

  brace(beat: number, amount: number, turn: number, lean: number): void {
    const impact = ((1 + cos(2 * beat - 0.74)) / 2) ** 4;
    const brace = cos(beat - 0.52);
    const wind = sin(beat - 0.81);
    // The leading shoulder drives forward while the head counters the torso rotation.
    const yaw = 0.66 + 0.112 * brace + 0.18 * turn;
    orientation.setFromEuler(euler.set(0.243 + 0.073 * impact + 0.52 * lean, yaw, -0.085 + 0.064 * wind, "YXZ"));
    this.chest.quaternion.slerp(parent.copy(this.pelvis.quaternion).invert().multiply(orientation), amount);
    parent.multiplyQuaternions(this.pelvis.quaternion, this.chest.quaternion);
    orientation.setFromEuler(euler.set(0.09 + 0.055 * impact - 0.12 * lean, 0.31 * turn + 0.035 * wind, -0.04, "YXZ"));
    this.mantle.quaternion.slerp(parent.invert().multiply(orientation), amount);

    // Both targets live in chest space, so neither arm swings through the ribs on a turn.
    // Protract the shoulder so the thick forearm clears the breastplate and chin.
    this.leadShoulder.position.x += 0.041 * amount / this.scale;
    this.leadShoulder.position.z += 0.289 * amount / this.scale;
    // Open the forearm toward the lane while keeping the fist across the midline.
    target.set(0.046 - 0.019 * brace, 0.334 + 0.022 * wind, 0.674 + 0.02 * impact).divideScalar(this.scale);
    pole.set(-0.62, -1.08, 1.55);
    this.lead.place(origin, identity, target, pole, undefined, amount);
    target.set(0.702 + 0.036 * wind, 0.285 + 0.043 * brace, -0.055 - 0.066 * brace).divideScalar(this.scale);
    pole.set(0.72, -0.39 + 0.15 * wind, -1.26);
    this.rear.place(origin, identity, target, pole, undefined, amount);
  }
}
