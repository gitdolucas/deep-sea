import * as T from "three";

type Floor = (x: number, z: number) => number;
export type FootTargets = (
  index: number,
  cycle: number,
  offset: number,
  toe: T.Vector3,
  height: Floor,
  target: T.Vector3,
) => void;
const up = new T.Vector3(0, 1, 0);

// Rest data is read before the model is scaled to board units or parented.
export function createWalker(
  actor: T.Group,
  skin: T.SkinnedMesh,
  walk: T.AnimationClip,
) {
  const rig = actor.getObjectByName("StoneclawRig")!;
  const stride: number = rig.userData.strideMeters;
  skin.skeleton.pose();
  actor.updateMatrixWorld(true);
  const thorax = skin.skeleton.getBoneByName("Thorax")!;
  const legs = Array.from({ length: 8 }, (_, i) => {
    const pair = i % 4;
    const id = (i < 4 ? "L" : "R") + pair;
    const upper = skin.skeleton.getBoneByName("Merus_" + id)!;
    const lower = skin.skeleton.getBoneByName("Tarsus_" + id)!;
    if (upper.parent !== thorax || lower.parent !== upper)
      throw new Error("Invalid chain: " + id);
    const hip = upper.getWorldPosition(new T.Vector3());
    const knee = lower.getWorldPosition(new T.Vector3());
    const toe = new T.Vector3().fromArray(rig.userData[lower.name]);
    const femur = knee.clone().sub(hip),
      shank = toe.clone().sub(knee);
    return {
      index: i,
      upper,
      lower,
      toe,
      hip,
      knee,
      target: new T.Vector3(),
      a: femur.length(),
      b: shank.length(),
      femur: femur.normalize(),
      shank: shank.normalize(),
      upperRest: upper.getWorldQuaternion(new T.Quaternion()),
      lowerRest: lower.getWorldQuaternion(new T.Quaternion()),
      offset: 0.5 * ((pair + Number(i >= 4)) % 2) + pair * 0.037,
      planted: true,
    };
  });
  // Only the thorax translates. Pincers rotate at their sockets.
  // The clip never writes a walking leg transform.
  const clip = new T.AnimationClip(
    "Body",
    walk.duration,
    walk.tracks.filter(
      (t) =>
        t.name.startsWith("Thorax.") ||
        /^(Cheliped|Propodus|Dactyl)_[LR]\.quaternion$/.test(t.name),
    ),
  );
  const mixer = new T.AnimationMixer(actor);
  mixer.clipAction(clip).play();

  const axis = new T.Vector3(),
    pole = new T.Vector3(),
    dir = new T.Vector3();
  const inv = new T.Matrix4(),
    parentInv = new T.Quaternion();
  const upperAim = new T.Quaternion(),
    lowerAim = new T.Quaternion();

  let previousOffset = 0;
  function update(cycle: number, height: Floor, place?: FootTargets) {
    thorax.position.y -= previousOffset;
    mixer.setTime((cycle % 1) * walk.duration);
    actor.updateWorldMatrix(true, false);
    inv.copy(actor.matrixWorld).invert();
    // Sample vertical contact in world space, solve in unscaled model metres.
    const unit = actor.scale.x;
    let support = 0;
    for (const leg of legs) {
      const phase = (cycle + leg.offset) % 1;
      if (place) {
        leg.planted = phase <= 0.6;
        place(leg.index, cycle, leg.offset, leg.toe, height, leg.target);
        leg.target.applyMatrix4(inv);
        support +=
          leg.target.y -
          1.68 * Math.sin(Math.PI * Math.max(0, (phase - 0.6) / 0.4)) ** 2;
        continue;
      }
      const swing = Math.max(0, (phase - 0.6) / 0.4);
      const step = swing * swing * (3 - 2 * swing);
      leg.planted = swing === 0;
      const foot = leg.target.copy(leg.toe);
      // During stance the opposite root velocity locks X/Z to the ground.
      foot.x += stride * (0.3 - phase + step);
      foot.applyMatrix4(actor.matrixWorld);
      const y = height(foot.x, foot.z);
      support += (y - foot.y) / unit;
      foot.y = y + unit * 1.68 * Math.sin(Math.PI * swing) ** 2;
      foot.applyMatrix4(inv);
    }
    // Follow the mean ground offset without feeding it back into the next pose.
    previousOffset = T.MathUtils.clamp(support / 8, -1.2, 1.2);
    thorax.position.y += previousOffset;
    thorax.updateMatrix();
    parentInv.copy(thorax.quaternion).invert();
    for (const leg of legs) {
      const { upper, lower, hip, knee, target, a, b } = leg;
      hip.copy(upper.position).applyMatrix4(thorax.matrix);
      axis.subVectors(target, hip);
      const length = T.MathUtils.clamp(
        axis.length(),
        Math.abs(a - b) + 0.0001,
        a + b - 0.0001,
      );
      axis.normalize();
      pole.copy(up).addScaledVector(axis, -axis.y).normalize();
      const along = (a * a - b * b + length * length) / (2 * length);
      knee
        .copy(hip)
        .addScaledVector(axis, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
      // Rotate only. Both bone origins stay welded to their parent sockets.
      upperAim
        .setFromUnitVectors(leg.femur, dir.subVectors(knee, hip).normalize())
        .multiply(leg.upperRest);
      lowerAim
        .setFromUnitVectors(
          leg.shank,
          dir.copy(hip).addScaledVector(axis, length).sub(knee).normalize(),
        )
        .multiply(leg.lowerRest);
      upper.quaternion.multiplyQuaternions(parentInv, upperAim);
      lower.quaternion.multiplyQuaternions(upperAim.invert(), lowerAim);
    }
  }
  return { update, legs, stride };
}
