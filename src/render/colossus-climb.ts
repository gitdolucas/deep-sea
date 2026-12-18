import * as THREE from "three";
import { SPAWN_SHAFT_RADIUS } from "./spawn-shaft.js";
import { aimLink, sample, TwoBoneLimb, type Key } from "./colossus-pose.js";

const { smoothstep } = THREE.MathUtils;

// The route starts at the shaft. Land just beyond its forward lip, looking down the lane.
export const COLOSSUS_RIM_EXIT = SPAWN_SHAFT_RADIUS + 0.06;
export const CLIMB_EDGE_Z = SPAWN_SHAFT_RADIUS - COLOSSUS_RIM_EXIT;
export const CLIMB_RISE = 1;

// Local tile coordinates from the landing anchor. +Z points up the route, Y=0 is the upper floor.
const pelvisPath: Key[] = [
  [0.0, 0, -0.51, -0.835],
  [0.056, -0.04, -0.55, -0.77],
  [0.126, -0.05, -0.43, -0.67],
  [0.182, 0.04, -0.405, -0.61],
  [0.224, 0.015, -0.46, -0.59],
  [0.304, 0.045, -0.12, -0.48],
  [0.364, 0.065, 0.166, -0.372],
  [0.409, 0.036, 0.264, -0.273],
  [0.444, -0.032, 0.25, -0.18],
  [0.469, -0.072, 0.214, -0.135],
  [0.532, -0.097, 0.435, 0.015],
  [0.585, -0.069, 0.58, 0.125],
  [0.621, -0.017, 0.545, 0.155],
  [0.705, 0.012, 0.624, 0.224],
  [0.766, 0.005, 0.647, 0.266],
  [0.895, -0.01, 0.637, 0.257],
  [0.976, -0.004, 0.625, 0.166],
  [1, -0.003, 0.627, 0.165],
];

// Pitch, twist, roll. The left shoulder reaches first, then the hips swing over the left boot.
const chestAngles: Key[] = [
  [0.0, 0.88, 0.06, 0],
  [0.063, 0.72, 0.18, 0.09],
  [0.122, 0.57, 0.19, 0.06],
  [0.178, 0.45, -0.13, -0.09],
  [0.224, 0.53, -0.02, -0.04],
  [0.322, 0.76, -0.07, -0.085],
  [0.392, 0.96, -0.2, -0.13],
  [0.465, 0.82, -0.135, 0.12],
  [0.535, 0.51, 0.08, 0.15],
  [0.584, 0.26, 0.075, 0.055],
  [0.629, 0.35, 0.018, -0.06],
  [0.68, 0.107, -0.12, -0.04],
  [0.752, -0.184, -0.208, 0.023],
  [0.795, -0.24, -0.12, 0.018],
  [0.89, -0.189, 0.205, -0.025],
  [0.925, -0.142, 0.163, -0.026],
  [0.98, 0.08, 0.022, -0.008],
  [1, 0.042, 0.006, 0],
];

// Wrists stay fixed through the pull. The right arm braces until the left leg takes the load.
const leftHand: Key[] = [
  [0.0, -0.58, -0.56, -0.66],
  [0.06, -0.62, -0.11, -0.38],
  [0.098, -0.53, 0.245, -0.125],
  [0.13, -0.48, 0.166, 0.029],
  [0.36, -0.48, 0.166, 0.029],
  [0.42, -0.73, 0.4, -0.09],
  [0.5, -0.865, 0.31, -0.205],
  [0.585, -0.796, 0.455, 0.003],
  [0.644, -0.713, 0.426, 0.214],
  [0.685, -0.584, 0.689, 0.472],
  [0.733, -0.844, 0.95, 0.43],
  [0.773, -0.91, 1.097, 0.297],
  [0.87, -0.901, 1.063, 0.312],
  [0.907, -0.89, 1.021, 0.331],
  [0.956, -0.804, 0.734, 0.251],
  [1, -0.657, 0.507, 0.131],
];
const rightHand: Key[] = [
  [0.0, 0.577, -0.49, -0.79],
  [0.073, 0.604, -0.45, -0.605],
  [0.117, 0.656, -0.085, -0.298],
  [0.154, 0.56, 0.258, -0.071],
  [0.185, 0.463, 0.153, 0.082],
  [0.462, 0.463, 0.153, 0.082],
  [0.514, 0.61, 0.295, 0.279],
  [0.588, 0.748, 0.472, 0.387],
  [0.638, 0.716, 0.395, 0.219],
  [0.696, 0.578, 0.674, 0.475],
  [0.743, 0.834, 0.932, 0.45],
  [0.785, 0.905, 1.087, 0.307],
  [0.891, 0.913, 1.11, 0.319],
  [0.919, 0.89, 1.006, 0.348],
  [0.965, 0.766, 0.704, 0.381],
  [1, 0.646, 0.523, 0.325],
];

// Knees travel outboard. Each trailing toe clears the vertical face before moving over the lip.
const leftBoot: Key[] = [
  [0.0, -0.278, -0.891, -0.898],
  [0.211, -0.278, -0.891, -0.898],
  [0.27, -0.316, -0.673, -0.754],
  [0.322, -0.421, -0.248, -0.529],
  [0.377, -0.459, 0.144, -0.351],
  [0.409, -0.383, 0.24, -0.103],
  [0.445, -0.278, 0.109, 0.102],
  [1, -0.278, 0.109, 0.102],
];
const rightBoot: Key[] = [
  [0.0, 0.266, -0.891, -0.898],
  [0.229, 0.266, -0.891, -0.898],
  [0.302, 0.272, -0.598, -0.778],
  [0.378, 0.268, -0.305, -0.625],
  [0.465, 0.307, -0.204, -0.494],
  [0.518, 0.343, 0.051, -0.414],
  [0.555, 0.359, 0.242, -0.293],
  [0.588, 0.324, 0.202, -0.016],
  [0.609, 0.266, 0.109, 0.102],
  [1, 0.266, 0.109, 0.102],
];

// Tangents along each sleeve, from back to tip. Mirror X for the left side.
// The longer lower pair folds back underneath itself to keep its length near the floor.
type Sleeve = { delay: number; folded: Key[]; spread: Key[] };
const crown: Sleeve = {
  delay: 0,
  folded: [[0, 0.66, -0.13, -1], [0.35, 0.31, -1, -0.52], [0.73, 0.06, -1, 0.1], [1, -0.28, -1, 0.42]],
  spread: [[0, 0.63, 0.94, -0.53], [0.41, 0.29, 1, -0.16], [0.76, -0.04, 1, 0.08], [1, -1, -0.12, 0.26]],
};
const flank: Sleeve = {
  delay: 0.012,
  folded: [[0, 0.25, -0.29, -1], [0.39, 0.12, -1, -0.52], [0.73, 0.09, -1, 0.22], [1, 0.04, -0.31, 1]],
  spread: [[0, 1, 0.58, -0.51], [0.46, 1, 0.91, -0.18], [0.78, 0.42, 1, 0.07], [1, -0.9, 0.36, 0.47]],
};
const lowerSleeve: Sleeve = {
  delay: 0.03,
  folded: [[0, 0.3, -0.43, -1], [0.34, 0.11, -1, -0.81], [0.58, -0.04, -0.43, 0.87], [0.8, -0.06, 0.24, 1], [1, 0.21, 1, 0.39]],
  spread: [[0, 1, -0.2, -0.75], [0.39, 1, 0.02, -0.19], [0.72, 1, 0.43, 0.1], [1, -0.53, 1, 0.22]],
};
const rear: Sleeve = {
  delay: 0.023,
  folded: [[0, 0.01, -0.42, -1], [0.47, 0.02, -1, -0.52], [0.75, 0.05, -0.72, 0.84], [1, -0.1, 0.28, 1]],
  spread: [[0, 0.62, -0.91, -0.77], [0.46, 0.74, -0.93, -0.36], [0.8, 1, -0.17, -0.2], [1, 0.69, 0.71, -0.07]],
};

function sleeveFor(name: string): Sleeve {
  if (name.startsWith("Crown_")) return crown;
  if (name.startsWith("Flank_")) return flank;
  if (name.startsWith("Lower_")) return lowerSleeve;
  return rear;
}

const angles = new THREE.Vector3();
const pitch = new THREE.Vector3(1, 0, 0);
const up = new THREE.Vector3(0, 1, 0);
const turn = new THREE.Quaternion();
const palmOrientation = new THREE.Quaternion();
const target = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const upper = new THREE.Quaternion();
const chestPosition = new THREE.Vector3();
const chestRotation = new THREE.Quaternion();
const gaze = new THREE.Quaternion();
const euler = new THREE.Euler();

/** Calibrate each palm from its own mirrored grip, with local +Y down the fingers. */
class OpenPalm {
  private readonly thumb: THREE.Object3D;
  private readonly knuckle: THREE.Object3D;
  private readonly normal: THREE.Vector3;
  private readonly facing: THREE.Quaternion;

  constructor(hand: THREE.Bone, private readonly side: number) {
    const suffix = side < 0 ? "L" : "R";
    this.thumb = hand.getObjectByName("Thumb" + suffix)!;
    this.knuckle = hand.getObjectByName("Knuckle" + suffix)!;
    this.normal = this.knuckle.position.clone().sub(this.thumb.position).cross(up).normalize().multiplyScalar(-side);
    this.facing = new THREE.Quaternion().setFromUnitVectors(this.normal, up);
    const fingers = up.clone().applyQuaternion(this.facing);
    this.facing.premultiply(rotation.setFromAxisAngle(up, side * 1.06 - Math.atan2(fingers.x, fingers.z)));
  }

  open(orientation: THREE.Quaternion, amount: number): void {
    orientation.slerp(palmOrientation.multiplyQuaternions(turn, this.facing), amount);
    this.thumb.rotateOnWorldAxis(this.normal, -this.side * 0.54 * amount);
    this.knuckle.rotateOnWorldAxis(this.normal, this.side * 0.37 * amount);
  }
}

class ClimbLimb extends TwoBoneLimb {
  constructor(
    root: THREE.Bone, hinge: THREE.Bone, end: THREE.Bone,
    private readonly path: Key[], parentRest: THREE.Quaternion, private readonly scale: number,
    private readonly palm?: OpenPalm,
  ) {
    super(root, hinge, end, parentRest);
  }

  solve(
    t: number, parentPosition: THREE.Vector3, parentRotation: THREE.Quaternion, origin: THREE.Vector3,
    pole: THREE.Vector3, endPitch: number, weight: number, open = 0,
  ): void {
    // No clavicle bone on this rig. Draw each socket down and back before solving the elbow.
    if (this.palm) {
      this.root.position.y -= 0.075 * open / this.scale;
      this.root.position.z -= 0.065 * open / this.scale;
    }
    sample(this.path, t, target);
    if (this.palm) {
      // Carry the open arms around the sternum while the soles stay in lane space.
      target.z -= 0.165;
      target.applyQuaternion(turn);
      target.z += 0.165;
      pole.applyQuaternion(turn);
    }
    target.divideScalar(this.scale).sub(origin);
    rotation.setFromAxisAngle(pitch, endPitch).multiply(this.restEnd);
    this.palm?.open(rotation, open);
    // Only soften full extension after the planted grips have released.
    const ease = this.palm ? 0.12 * smoothstep(t, 0.46, 0.51) : 0;
    this.place(parentPosition, parentRotation, target, pole, rotation, weight, ease);
  }
}

const pole = new THREE.Vector3();
const idleParent = new THREE.Quaternion();
const posedParent = new THREE.Quaternion();
const aim = new THREE.Vector3();
const fan = new THREE.Vector3();
const idleDirection = new THREE.Vector3();

/** One cell forward and one level up, evaluated from the same idle pose on every sample. */
export class ColossusClimb {
  private readonly origin: THREE.Vector3;
  private readonly scale: number;
  private readonly arms: ClimbLimb[];
  private readonly legs: ClimbLimb[];

  constructor(
    model: THREE.Group, private readonly pelvis: THREE.Bone, private readonly chest: THREE.Bone,
    private readonly mantle: THREE.Bone,
  ) {
    this.origin = model.children[0]!.position;
    this.scale = model.scale.x;
    const joint = (name: string) => model.getObjectByName(name) as THREE.Bone;
    const rest = chestRotation.multiplyQuaternions(pelvis.quaternion, chest.quaternion);
    this.arms = ["L", "R"].map((side, i) => new ClimbLimb(
      joint("Shoulder" + side), joint("Elbow" + side), joint("Hand" + side),
      i ? rightHand : leftHand, rest, this.scale, new OpenPalm(joint("Hand" + side), i ? 1 : -1),
    ));
    this.legs = ["L", "R"].map((side, i) => new ClimbLimb(
      joint("Hip" + side), joint("Knee" + side), joint("Foot" + side),
      i ? rightBoot : leftBoot, pelvis.quaternion, this.scale,
    ));
  }

  /** Gravity in lane space keeps the sleeves down even as the chest tips over the ledge. */
  poseTentacles(t: number, time: number, curls: readonly { bones: THREE.Bone[]; offset: number }[]): void {
    if (t >= 1) return;
    chestRotation.multiplyQuaternions(this.pelvis.quaternion, this.chest.quaternion);
    for (const { bones, offset } of curls) {
      const base = bones[0]!;
      const side = Math.sign(base.position.x);
      const sleeve = sleeveFor(base.name);
      idleParent.copy(chestRotation);
      posedParent.copy(chestRotation);
      for (let i = 0; i < bones.length; i++) {
        const bone = bones[i]!;
        const u = i / (bones.length - 1);
        const delay = sleeve.delay + 0.047 * u;
        const open = smoothstep(t, 0.613 + delay, 0.755 + delay);
        const settle = smoothstep(t, 0.874 + 0.032 * u, 0.973 + 0.027 * u);
        // The upper tips curl back more than 90°. Unroll their local hook as they hang.
        if (i === bones.length - 1 && (sleeve === crown || sleeve === flank)) {
          bone.quaternion.slerp(rotation.identity(), 0.84 * (1 - open));
          continue;
        }
        sample(sleeve.folded, u, aim);
        sample(sleeve.spread, u, fan);
        aim.normalize().lerp(fan.normalize(), open);
        // Sweep outward through the turn, then let the tips trail the roots.
        const sweep = sleeve === crown ? 1.6 + 2.75 * u : 1.6;
        aim.x += sweep * open * (1 - open);
        const wave = 3.5 * time - 4.4 * u + offset;
        aim.x = side * (aim.x + 0.085 * u * Math.sin(wave));
        aim.z += 0.12 * u * Math.cos(wave);
        idleParent.multiply(bone.quaternion);
        idleDirection.copy(up).applyQuaternion(idleParent);
        aim.normalize();
        if (settle > 0) {
          rotation.setFromUnitVectors(aim, idleDirection);
          aim.applyQuaternion(upper.identity().slerp(rotation, settle));
        }
        aimLink(bone, posedParent, aim, i === 0);
      }
    }
  }

  pose(t: number): void {
    const weight = 1 - smoothstep(t, 0.957, 1);
    if (weight === 0) return;
    const { pelvis, chest, mantle } = this;
    sample(pelvisPath, t, target);
    pelvis.position.lerp(target.divideScalar(this.scale).sub(this.origin), weight);
    // The hips drive forward first, then the spine arches back over the planted boots.
    const arch = smoothstep(t, 0.651, 0.78) - smoothstep(t, 0.895, 0.957);
    pelvis.rotateX(-0.255 * arch * weight);
    sample(chestAngles, t, angles);
    chest.quaternion.slerp(rotation.setFromEuler(euler.set(angles.x, angles.y, angles.z, "YXZ")), weight);
    chestPosition.copy(chest.position).applyQuaternion(pelvis.quaternion).add(pelvis.position);
    chestRotation.multiplyQuaternions(pelvis.quaternion, chest.quaternion);

    const pull = smoothstep(t, 0.196, 0.33) - smoothstep(t, 0.385, 0.51);
    const effort = smoothstep(t, 0.378, 0.466) - smoothstep(t, 0.466, 0.553);
    const landing = smoothstep(t, 0.581, 0.623) - smoothstep(t, 0.623, 0.683);
    const salute = smoothstep(t, 0.63, 0.74) - smoothstep(t, 0.93, 1);
    turn.setFromAxisAngle(up, angles.y * salute);
    mantle.rotateX((-0.62 * angles.x + 0.4 * (1 - smoothstep(t, 0, 0.112)) +
      0.24 * effort + 0.19 * landing) * weight);
    mantle.rotateY((0.14 * Math.sin(t * 14) - 0.16 * pull) * weight);
    mantle.rotateZ(-angles.z * 0.65 * weight);
    // Lead each shoulder turn with the face. Keep the chin high through both looks.
    const look = smoothstep(t, 0.635, 0.72) - smoothstep(t, 0.924, 0.99);
    const yaw = -0.79 + 1.58 * smoothstep(t, 0.77, 0.88);
    gaze.setFromEuler(euler.set(-0.23 - 0.035 * salute, yaw, -0.038 * yaw, "YXZ"));
    mantle.quaternion.slerp(rotation.copy(chestRotation).invert().multiply(gaze), look);

    for (let i = 0; i < 2; i++) {
      const left = i === 0;
      const sign = left ? -1 : 1;
      const swing = left
        ? smoothstep(t, 0.224, 0.322) - smoothstep(t, 0.322, 0.406)
        : smoothstep(t, 0.235, 0.357) - smoothstep(t, 0.476, 0.585);
      const tuck = left ? smoothstep(t, 0.34, 0.41) - smoothstep(t, 0.44, 0.52) : 0;
      pole.set(sign * (0.39 + 0.72 * swing + 0.21 * tuck), 0.25 * swing + 1.28 * tuck, 1);
      this.legs[i]!.solve(t, pelvis.position, pelvis.quaternion, this.origin, pole, 0.77 * swing, weight);
      const grip = left
        ? smoothstep(t, 0.056, 0.126) - smoothstep(t, 0.364, 0.438)
        : smoothstep(t, 0.098, 0.182) - smoothstep(t, 0.462, 0.539);
      const beat = left ? t : t - 0.011;
      const open = smoothstep(beat, 0.643, 0.77) - smoothstep(beat, 0.908, 0.99);
      pole.set(sign * (0.69 + 0.53 * grip - 0.47 * open), -0.17 - 0.85 * open, -0.88 + 0.66 * open);
      this.arms[i]!.solve(t, chestPosition, chestRotation, this.origin, pole, -0.33 * (1 - grip), weight, open);
    }
  }
}
