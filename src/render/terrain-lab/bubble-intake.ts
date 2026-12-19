import * as T from "three";

// Integrate speed rather than scaling absolute time. Switching targets
// changes the pull without snapping or reversing the rotating filaments.
export function intakeFlow() {
  let last = -Infinity,
    strength = 0,
    phase = 0;
  return {
    get strength() {
      return strength;
    },
    get phase() {
      return phase;
    },
    update(time: number, load: number) {
      const dt = time - last;
      last = time;
      if (dt === 0) return;
      if (dt < 0 || dt > 0.25) {
        strength = load;
        phase = 0;
        return;
      }
      const rate = load > strength ? 14 : 7;
      const change = (load - strength) * -Math.expm1(-rate * dt);
      strength += change;
      phase += (0.34 + 2.35 * load) * dt - (2.35 * change) / rate;
    },
  };
}

// A short chain in world space. The first link is rigidly attached to the
// intake, the others keep their previous positions as the barrel turns.
export function intakeTrail() {
  const knots = Array.from({ length: 8 }, () => new T.Vector3());
  const curve = new T.CatmullRomCurve3(knots, false, "catmullrom");
  const back = new T.Vector3(),
    direction = new T.Vector3(),
    axis = new T.Vector3();
  const frames = Array.from({ length: 89 }, () => ({
    p: new T.Vector3(),
    x: new T.Vector3(),
    y: new T.Vector3(),
  }));
  const turnAxis = new T.Vector3();
  let last = -Infinity,
    lastScale = 0;
  function update(
    time: number,
    head: T.Object3D,
    scale: number,
    length = 0.81,
  ) {
    head.updateWorldMatrix(true, false);
    const dt = time - last;
    if (dt === 0 && lastScale === scale) return;
    last = time;
    lastScale = scale;
    knots[0].set(0, 0, -0.334).applyMatrix4(head.matrixWorld);
    back.set(0, 0, -1).transformDirection(head.matrixWorld);
    const spacing = (length * scale) / (knots.length - 1);
    knots[1].copy(knots[0]).addScaledVector(back, spacing);
    // Enforce fixed lengths and a 8 degree bend limit per link. Damping
    // straightens the wake when aim settles. Never advance while paused.
    const settle = dt < 0 || dt > 0.25 ? 1 : -Math.expm1(-dt * 28);
    axis.copy(back);
    for (let i = 2; i < knots.length; i++) {
      direction.subVectors(knots[i], knots[i - 1]).normalize();
      if (
        direction.lengthSq() < 0.5 ||
        settle === 1 ||
        direction.dot(axis) < -0.99
      )
        direction.copy(axis);
      const angle = direction.angleTo(axis);
      if (angle > 0.14)
        direction.applyAxisAngle(
          turnAxis.crossVectors(axis, direction).normalize(),
          0.14 - angle,
        );
      direction.lerp(axis, settle).normalize();
      knots[i].copy(knots[i - 1]).addScaledVector(direction, spacing);
      axis.copy(direction).lerp(back, 0.24).normalize();
    }
    for (let j = 0; j < frames.length; j++)
      curve.getPoint(j / (frames.length - 1), frames[j].p);
    for (let j = 0; j < frames.length; j++) {
      const { x, y } = frames[j];
      direction
        .subVectors(
          frames[Math.min(j + 1, frames.length - 1)].p,
          frames[Math.max(0, j - 1)].p,
        )
        .normalize();
      // Parallel transport the normal to avoid flips when the turret pitches.
      if (j === 0) y.set(0, 1, 0).transformDirection(head.matrixWorld);
      else y.copy(frames[j - 1].y);
      x.crossVectors(direction, y).normalize();
      y.crossVectors(x, direction).normalize();
    }
  }

  function sample(
    distance: number,
    radius: number,
    angle: number,
    out: T.Vector3,
  ) {
    const f = distance * (frames.length - 1),
      i = Math.min(Math.floor(f), frames.length - 2);
    const a = frames[i],
      b = frames[i + 1];
    out.lerpVectors(a.p, b.p, f - i);
    out.addScaledVector(a.x, radius * Math.cos(angle));
    return out.addScaledVector(a.y, radius * Math.sin(angle));
  }
  return { update, sample };
}
