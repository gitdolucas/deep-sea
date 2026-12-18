import * as THREE from "three";

const axes = [1, 2, 3] as const;
export type Key = readonly [progress: number, x: number, y: number, z: number];

// Shape-preserving cubic Hermite interpolation. Equal keys give an exact contact hold.
function tangent(a: Key, b: Key, c: Key, axis: 1 | 2 | 3): number {
  const incoming = (b[axis] - a[axis]) / (b[0] - a[0]);
  const outgoing = (c[axis] - b[axis]) / (c[0] - b[0]);
  return incoming * outgoing <= 0 ? 0 : 2 * incoming * outgoing / (incoming + outgoing);
}

export function sample(keys: Key[], t: number, point: THREE.Vector3): void {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1]![0] < t) i++;
  const a = keys[i]!;
  const b = keys[i + 1]!;
  const span = b[0] - a[0];
  const u = (t - a[0]) / span;
  const blend = u * u * (3 - 2 * u);
  for (const axis of axes) {
    const from = i ? tangent(keys[i - 1]!, a, b, axis) : 0;
    const to = i + 2 < keys.length ? tangent(a, b, keys[i + 2]!, axis) : 0;
    point.setComponent(axis - 1, a[axis] + (b[axis] - a[axis]) * blend +
      span * u * (1 - u) * ((1 - u) * from - u * to));
  }
}

const start = new THREE.Vector3();
const along = new THREE.Vector3();
const elbow = new THREE.Vector3();
const segment = new THREE.Vector3();
const rotation = new THREE.Quaternion();
const upper = new THREE.Quaternion();
const lower = new THREE.Quaternion();
const up = new THREE.Vector3(0, 1, 0);

/** Aim a tentacle link in rig space, preserving its twist around local +Y. */
export function aimLink(bone: THREE.Bone, parent: THREE.Quaternion, direction: THREE.Vector3, root: boolean): void {
  along.copy(direction).applyQuaternion(rotation.copy(parent).invert());
  const q = bone.quaternion;
  if (root) {
    segment.copy(up).applyQuaternion(q);
    q.premultiply(rotation.setFromUnitVectors(segment, along));
  } else {
    q.set(0, q.y, 0, q.w).normalize().premultiply(rotation.setFromUnitVectors(up, along));
  }
  parent.multiply(q);
}

/** Solve the two links using the original joint lengths and twist, then orient the hand or sole. */
export class TwoBoneLimb {
  private readonly restUpper: THREE.Quaternion;
  private readonly restLower: THREE.Quaternion;
  readonly restEnd: THREE.Quaternion;
  private readonly neutralWrist: THREE.Quaternion;
  private readonly firstAxis: THREE.Vector3;
  private readonly secondAxis: THREE.Vector3;
  private readonly firstLength: number;
  private readonly secondLength: number;

  constructor(
    protected readonly root: THREE.Bone, private readonly hinge: THREE.Bone, private readonly end: THREE.Bone,
    parentRest: THREE.Quaternion,
  ) {
    this.restUpper = parentRest.clone().multiply(root.quaternion);
    this.restLower = this.restUpper.clone().multiply(hinge.quaternion);
    this.restEnd = this.restLower.clone().multiply(end.quaternion);
    this.neutralWrist = end.quaternion.clone();
    this.firstAxis = hinge.position.clone().normalize().applyQuaternion(this.restUpper);
    this.secondAxis = end.position.clone().normalize().applyQuaternion(this.restLower);
    this.firstLength = hinge.position.length();
    this.secondLength = end.position.length();
  }

  place(
    parentPosition: THREE.Vector3, parentRotation: THREE.Quaternion, target: THREE.Vector3,
    pole: THREE.Vector3, orientation?: THREE.Quaternion, weight = 1, ease = 0,
  ): void {
    start.copy(this.root.position).applyQuaternion(parentRotation).add(parentPosition);
    along.subVectors(target, start);
    const a = this.firstLength;
    const b = this.secondLength;
    const reach = a + b - 0.001;
    let distance = THREE.MathUtils.clamp(along.length(), Math.abs(a - b) + 0.001, reach);
    if (ease > 0 && distance > reach - ease) {
      distance = reach - ease * Math.exp((reach - ease - along.length()) / ease);
    }
    along.normalize();
    const projection = (distance * distance + a * a - b * b) / (2 * distance);
    elbow.copy(pole).addScaledVector(along, -pole.dot(along))
      .setLength(Math.sqrt(Math.max(0, a * a - projection * projection)))
      .addScaledVector(along, projection);
    segment.copy(along).multiplyScalar(distance).sub(elbow);
    upper.setFromUnitVectors(this.firstAxis, elbow.normalize()).multiply(this.restUpper);
    lower.setFromUnitVectors(this.secondAxis, segment.normalize()).multiply(this.restLower);
    this.root.quaternion.slerp(rotation.copy(parentRotation).invert().multiply(upper), weight);
    this.hinge.quaternion.slerp(rotation.copy(upper).invert().multiply(lower), weight);
    this.end.quaternion.slerp(orientation ? lower.invert().multiply(orientation) : this.neutralWrist, weight);
  }
}
