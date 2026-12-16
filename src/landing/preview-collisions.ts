import * as THREE from "three";

type VertexSample = {
  mesh: THREE.Mesh;
  vertex: number;
  point: THREE.Vector3;
};

const SILHOUETTE_AXES = Array.from({ length: 8 }, (_, i) => {
  const angle = i * Math.PI / 4;
  return { x: Math.cos(angle), z: Math.sin(angle) };
});

function turn(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

export function createModelHull(model: THREE.Group, origin: THREE.Vector3, animated = true) {
  const samples: VertexSample[] = [];
  const projected = new THREE.Vector3();
  model.updateWorldMatrix(true, false);
  model.updateMatrixWorld(true);
  model.traverseVisible((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return;
    const vertices = mesh.geometry.getAttribute("position");
    if (!vertices) return;
    const indices = mesh.geometry.getAttribute("skinIndex");
    const weights = mesh.geometry.getAttribute("skinWeight");
    const extremes = new Map<number, { scores: number[]; indices: number[] }>();
    for (let i = 0; i < vertices.count; i++) {
      let joint = 0;
      if (indices && weights) {
        let weight = -1;
        for (let influence = 0; influence < weights.itemSize; influence++) {
          const nextWeight = weights.getComponent(i, influence);
          if (nextWeight <= weight) continue;
          weight = nextWeight;
          joint = indices.getComponent(i, influence);
        }
      }
      let section = extremes.get(joint);
      if (!section) {
        section = { scores: SILHOUETTE_AXES.map(() => -Infinity), indices: [] };
        extremes.set(joint, section);
      }
      mesh.getVertexPosition(i, projected).applyMatrix4(mesh.matrixWorld);
      SILHOUETTE_AXES.forEach(({ x, z }, axis) => {
        const score = projected.x * x + projected.z * z;
        if (score <= section.scores[axis]!) return;
        section.scores[axis] = score;
        section.indices[axis] = i;
      });
    }
    const selected = new Set([...extremes.values()].flatMap(({ indices }) => indices));
    for (const vertex of selected) samples.push({ mesh, vertex, point: new THREE.Vector3() });
  });

  const points = samples.map(({ point }) => point);
  const hull: THREE.Vector3[] = [];
  const result = { kind: "hull" as const, hull, radius: 0, update };

  function update(): void {
    model.updateWorldMatrix(true, false);
    // SkinnedMesh refreshes the inverse bind matrix in updateMatrixWorld.
    model.updateMatrixWorld(true);
    let radius = 0;
    for (const { mesh, vertex, point } of samples) {
      mesh.getVertexPosition(vertex, point).applyMatrix4(mesh.matrixWorld).sub(origin);
      radius = Math.max(radius, point.x * point.x + point.z * point.z);
    }
    result.radius = Math.sqrt(radius);
    points.sort((a, b) => a.x - b.x || a.z - b.z);
    hull.length = 0;
    for (const point of points) {
      while (hull.length >= 2 && turn(hull.at(-2)!, hull.at(-1)!, point) <= 0) hull.pop();
      hull.push(point);
    }
    const lowerSize = hull.length + 1;
    for (let i = points.length - 2; i >= 0; i--) {
      const point = points[i]!;
      while (hull.length >= lowerSize && turn(hull.at(-2)!, hull.at(-1)!, point) <= 0) hull.pop();
      hull.push(point);
    }
    if (hull.length > 1) hull.pop();
  }

  update();
  if (!animated) {
    // The shell and legs keep their measured footprint while the gait plays.
    const neutral = hull.map((point) => point.clone());
    const initialYaw = model.rotation.y;
    result.update = () => {
      const turn = model.rotation.y - initialYaw;
      const cos = Math.cos(turn);
      const sin = Math.sin(turn);
      neutral.forEach(({ x, z }, i) => {
        hull[i]!.x = x * cos + z * sin;
        hull[i]!.z = z * cos - x * sin;
      });
    };
  }
  return result;
}

export type PreviewCollider = ReturnType<typeof createModelHull> | {
  kind: "eel";
  radius: number;
  sections: { center: THREE.Vector3; radius: number }[];
};

export function pickupTouchesCollider(collider: PreviewCollider, x: number, z: number, radius: number): boolean {
  if (Math.hypot(x, z) > collider.radius + radius) return false;
  if (collider.kind === "eel") {
    return collider.sections.some(({ center, radius: sectionRadius }) =>
      Math.hypot(x - center.x, z - center.z) <= radius + sectionRadius,
    );
  }
  const { hull } = collider;
  let inside = hull.length > 2;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!;
    const b = hull[(i + 1) % hull.length]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const span = dx * dx + dz * dz;
    if (span === 0) continue;
    const xFrom = x - a.x;
    const zFrom = z - a.z;
    inside &&= dx * zFrom - dz * xFrom >= 0;
    const along = THREE.MathUtils.clamp((xFrom * dx + zFrom * dz) / span, 0, 1);
    if (Math.hypot(xFrom - dx * along, zFrom - dz * along) <= radius) return true;
  }
  return inside;
}

/** Set the shortest horizontal translation out of the left collider. */
export function previewCollision(
  left: PreviewCollider,
  right: PreviewCollider,
  dx: number,
  dz: number,
  fallbackAngle: number,
  push: THREE.Vector2,
): boolean {
  const reach = left.radius + right.radius;
  if (dx * dx + dz * dz >= reach * reach) return false;

  if (left.kind === "eel" && right.kind === "eel") {
    let deepest = 0;
    for (const a of left.sections) {
      for (const b of right.sections) {
        const x = dx + b.center.x - a.center.x;
        const z = dz + b.center.z - a.center.z;
        const dy = b.center.y - a.center.y;
        const span = a.radius + b.radius;
        const horizontalLimit = span * span - dy * dy;
        const gap = x * x + z * z;
        if (gap >= horizontalLimit) continue;
        const distance = Math.sqrt(gap);
        const overlap = Math.sqrt(horizontalLimit) - distance;
        if (overlap <= deepest) continue;
        deepest = overlap;
        if (distance > 1e-6) push.set(x, z).multiplyScalar(overlap / distance);
        else push.set(Math.cos(fallbackAngle), Math.sin(fallbackAngle)).multiplyScalar(overlap);
      }
    }
    return deepest > 0;
  }

  if (left.kind !== "hull" || right.kind !== "hull" || left.hull.length < 3 || right.hull.length < 3) return false;
  let shortest = Infinity;
  for (const hull of [left.hull, right.hull]) {
    for (let i = 0; i < hull.length; i++) {
      const a = hull[i]!;
      const b = hull[(i + 1) % hull.length]!;
      const edgeX = b.x - a.x;
      const edgeZ = b.z - a.z;
      const length = Math.hypot(edgeX, edgeZ);
      if (length < 1e-6) continue;
      const x = edgeZ / length;
      const z = -edgeX / length;
      let leftMin = Infinity, leftMax = -Infinity, rightMin = Infinity, rightMax = -Infinity;
      for (const point of left.hull) {
        const projection = point.x * x + point.z * z;
        leftMin = Math.min(leftMin, projection);
        leftMax = Math.max(leftMax, projection);
      }
      const offset = dx * x + dz * z;
      for (const point of right.hull) {
        const projection = point.x * x + point.z * z + offset;
        rightMin = Math.min(rightMin, projection);
        rightMax = Math.max(rightMax, projection);
      }
      const forward = leftMax - rightMin;
      const backward = rightMax - leftMin;
      if (forward <= 0 || backward <= 0) return false;
      const overlap = Math.min(forward, backward);
      if (overlap >= shortest) continue;
      shortest = overlap;
      push.set(x, z).multiplyScalar(forward < backward ? overlap : -overlap);
    }
  }
  return Number.isFinite(shortest);
}
