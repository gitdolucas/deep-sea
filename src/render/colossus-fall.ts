import * as THREE from "three";
import { aimLink, sample, TwoBoneLimb, type Key } from "./colossus-pose.js";

const { smoothstep } = THREE.MathUtils;
const { sin, cos, sqrt } = Math;

// Knee height, forward contact, and thigh angle from vertical. Once the knees strike,
// swing the hips over them instead of rotating the entire character about its feet.
const support: Key[] = [
  [0, 0.36, 0.203, 0.365], [0.1, 0.367, 0.22, 0.31],
  [0.21, 0.318, 0.295, 0.61], [0.305, 0.205, 0.34, 0.73],
  [0.354, 0.174, 0.361, 0.61], [0.39, 0.155, 0.368, 0.54],
  [0.44, 0.157, 0.369, 0.44], [0.51, 0.154, 0.37, 0.39],
  [0.62, 0.154, 0.37, 0.09], [0.72, 0.164, 0.37, -0.52],
  [0.78, 0.172, 0.37, -1.35], [0.813, 0.172, 0.37, -1.23],
  [0.874, 0.172, 0.37, -1.37], [1, 0.172, 0.37, -1.37],
];

// Absolute pitches of the pelvis, breastplate and head. The head lags both impacts.
const pitches: Key[] = [
  [0, 0, 0.042, 0.026], [0.097, -0.075, -0.21, -0.31],
  [0.23, 0.04, 0.22, 0.28], [0.35, 0.12, 0.36, 0.27],
  [0.412, 0.22, 0.59, 0.86], [0.51, 0.15, 0.405, 0.52],
  [0.61, 0.31, 0.636, 0.63], [0.695, 0.66, 1.024, 0.91],
  [0.778, 1.49, 1.18, 1.26], [0.801, 1.447, 1.25, 1.49],
  [0.834, 1.404, 1.137, 1.31], [0.878, 1.482, 1.18, 1.38],
  [1, 1.483, 1.18, 1.38],
];

// Reach forward, catch on the knuckles, then slide apart as the elbows give way.
const wrists: Key[] = [
  [0, 0.65, 0.51, 0.21], [0.134, 0.79, 0.697, 0.12],
  [0.306, 0.69, 0.435, 0.44], [0.412, 0.536, 0.182, 0.587],
  [0.508, 0.519, 0.229, 0.61], [0.614, 0.542, 0.24, 0.854],
  [0.683, 0.562, 0.166, 1.02], [0.714, 0.562, 0.166, 1.02],
  [0.787, 0.782, 0.134, 1.108], [0.85, 0.859, 0.124, 1.123],
  [1, 0.878, 0.124, 1.117],
];

const joint = new THREE.Vector3();
const lean = new THREE.Vector3();
const goal = new THREE.Vector3();
const pole = new THREE.Vector3();
const chestPosition = new THREE.Vector3();
const chestRotation = new THREE.Quaternion();
const orientation = new THREE.Quaternion();
const xAxis = new THREE.Vector3(1, 0, 0);
const euler = new THREE.Euler();
const parent = new THREE.Quaternion();
const idle = new THREE.Quaternion();
const aim = new THREE.Vector3();
const slack = new THREE.Vector3();

export class ColossusFall {
  private readonly origin: THREE.Vector3;
  private readonly scale: number;
  private readonly sides: {
    sign: number; arm: TwoBoneLimb; leg: TwoBoneLimb; thigh: number; shin: number; hip: THREE.Bone;
  }[];

  constructor(
    model: THREE.Group, private readonly pelvis: THREE.Bone, private readonly chest: THREE.Bone,
    private readonly mantle: THREE.Bone,
  ) {
    this.scale = model.scale.x;
    this.origin = model.children[0]!.position;
    chestRotation.multiplyQuaternions(pelvis.quaternion, chest.quaternion);
    this.sides = ["L", "R"].map((side, i) => {
      const bone = (name: string) => model.getObjectByName(name + side) as THREE.Bone;
      const hip = bone("Hip"), knee = bone("Knee"), foot = bone("Foot");
      return {
        sign: i ? 1 : -1, hip,
        thigh: knee.position.length() * this.scale, shin: foot.position.length() * this.scale,
        leg: new TwoBoneLimb(hip, knee, foot, pelvis.quaternion),
        arm: new TwoBoneLimb(bone("Shoulder"), bone("Elbow"), bone("Hand"), chestRotation),
      };
    });
  }

  pose(t: number, armored: boolean): void {
    const { pelvis, chest, mantle, scale } = this;
    sample(support, t, joint);
    sample(pitches, t, lean);
    const stagger = smoothstep(t, 0, 0.19) - smoothstep(t, 0.33, 0.405);
    const slump = smoothstep(t, 0.32, 0.42) - smoothstep(t, 0.5, 0.747);
    const prone = smoothstep(t, 0.68, 0.796);
    if (armored) {
      // The knee caps bear the first impact. Rock over their bevel as the
      // breastplate takes the weight, keeping the boot and wrist goals fixed.
      joint.x += 0.062 * smoothstep(t, 0.175, 0.30) - 0.019 * prone;
      joint.z += 0.15 * prone;
    }
    const roll = 0.15 * stagger;
    pelvis.quaternion.setFromEuler(euler.set(lean.x, 0, roll, "ZXY"));
    const offset = 0.091;
    const thigh = sqrt(this.sides[0]!.thigh ** 2 - offset ** 2);
    const socket = goal.copy(this.sides[0]!.hip.position).multiplyScalar(scale).setX(0).applyQuaternion(pelvis.quaternion);
    pelvis.position.set(-0.003 - 0.053 * stagger, joint.x + thigh * cos(joint.z), joint.y - thigh * sin(joint.z))
      .sub(socket).divideScalar(scale).sub(this.origin);
    chestRotation.setFromEuler(euler.set(lean.y, -0.14 * stagger + 0.13 * slump, 0.12 * stagger - 0.1 * slump, "YXZ"));
    chest.quaternion.copy(pelvis.quaternion).invert().multiply(chestRotation);
    chestPosition.copy(chest.position).applyQuaternion(pelvis.quaternion).add(pelvis.position);
    orientation.setFromEuler(euler.set(lean.z, 0.16 * slump - 0.39 * prone, -0.14 * slump, "XYZ"));
    mantle.quaternion.copy(chestRotation).invert().multiply(orientation);
    // Bow the neck over the extra thickness of the gorget until the cheek settles.
    if (armored) mantle.rotateX(0.51 * prone);

    for (const { sign, hip, leg, shin, arm } of this.sides) {
      const fold = smoothstep(t + (sign < 0 ? 0.014 : 0), 0.155, 0.385);
      const toe = fold * 1.56 + 0.49 * prone;
      // The boot rolls from the ball onto the toe. The right toe projects slightly farther.
      const ankleY = Math.max(0.1092 * cos(toe) + 0.2155 * sin(toe),
        0.0748 * cos(toe) + (sign < 0 ? 0.2326 : 0.2403) * sin(toe));
      pole.set(sign * offset, -thigh * cos(joint.z), thigh * sin(joint.z));
      goal.copy(hip.position).applyQuaternion(pelvis.quaternion).add(pelvis.position).add(this.origin)
        .multiplyScalar(scale).add(pole);
      const shinDrop = ankleY - goal.y;
      goal.x += sign * 0.026;
      goal.y = ankleY;
      goal.z -= sqrt(Math.max(0, shin ** 2 - shinDrop ** 2 - 0.026 ** 2));
      goal.divideScalar(scale).sub(this.origin);
      orientation.setFromAxisAngle(xAxis, toe).multiply(leg.restEnd);
      leg.place(pelvis.position, pelvis.quaternion, goal, pole, orientation);

      const beat = t + (sign < 0 ? 0.018 : -0.013) * (stagger + slump);
      sample(wrists, beat, goal);
      goal.x *= sign;
      goal.y += (sign < 0 ? 0.018 : 0.002) * prone;
      goal.z += sign * (0.085 * (1 - prone) - 0.057 * prone);
      goal.divideScalar(scale).sub(this.origin);
      pole.set(sign * (0.77 + 0.49 * slump), -0.15 - 0.48 * prone, -0.93);
      if (armored && sign > 0) pole.y += 0.61 * prone;
      orientation.setFromAxisAngle(xAxis, -1.03 * prone).multiply(arm.restEnd);
      arm.place(chestPosition, chestRotation, goal, pole, orientation, 1, 0.085);
    }
  }

  /** A ripple from the knees reaches the tips late. At the second impact the sleeves
   * spread over the floor, each link using the height left by the previous one. */
  settleTentacles(t: number, curls: readonly { bones: THREE.Bone[]; offset: number }[]): void {
    for (const { bones, offset } of curls) {
      const base = bones[0]!;
      const side = Math.sign(base.position.x);
      const crown = base.name.startsWith("Crown_");
      const flank = base.name.startsWith("Flank_");
      const rear = base.name.startsWith("Rear_");
      // Pass behind the elbows before curving outward. Each pair settles in a different arc.
      const trail = crown ? -2.3 : flank ? -1.8 : rear ? -3.8 : -1.12;
      const curl = crown ? 2.66 : flank ? 1.58 : rear ? 2.22 : -1.07;
      let height = goal.copy(base.position).applyQuaternion(chestRotation)
        .add(chestPosition).add(this.origin).y * this.scale;
      parent.copy(chestRotation);
      idle.copy(chestRotation);
      for (let i = 0; i < bones.length; i++) {
        const bone = bones[i]!;
        const u = i / (bones.length - 1);
        const length = bones[Math.min(i + 1, bones.length - 1)]!.position.length() * this.scale;
        const beat = t - 0.086 * u;
        const sag = smoothstep(beat, 0.255, 0.427) - 0.68 * smoothstep(beat, 0.47, 0.71);
        const drop = smoothstep(beat, 0.71, 0.906);
        if (i === bones.length - 1) {
          // Release the hooked tip before dragging it out along the floor.
          bone.quaternion.slerp(orientation.identity(), smoothstep(beat, 0.54, 0.732));
        }
        idle.multiply(bone.quaternion);
        aim.set(0, 1, 0).applyQuaternion(idle);
        aim.y -= sag * (crown ? 0.98 : 0.52);
        aim.z -= sag * 0.27;
        aim.x += side * 0.23 * sag;
        // A small side bias and a curved tip keep adjacent pairs apart.
        const sweep = trail + 0.22 * sin(offset + 3 * u) + curl * smoothstep(u, 0.07, 0.94);
        slack.set(side, 0, sweep).normalize();
        const floor = 0.119 - 0.067 * u;
        const limit = THREE.MathUtils.clamp((floor - height) / length, -1, 0.76);
        // The innermost pair drapes over the folded legs before its tips reach the floor.
        const restHeight = rear ? floor + 0.29 * (1 - smoothstep(u, 0.5, 1)) : floor;
        const down = THREE.MathUtils.clamp((restHeight - height) / length, crown ? -0.55 : -0.75, 0.76);
        slack.multiplyScalar(sqrt(1 - down * down)).y = down;
        aim.normalize().lerp(slack, drop).normalize();
        if (aim.y < limit) {
          aim.y = 0;
          aim.setLength(sqrt(1 - limit * limit)).y = limit;
        }
        height += aim.y * length;
        aimLink(bone, parent, aim, i === 0);
      }
    }
  }
}
