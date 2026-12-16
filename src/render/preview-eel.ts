import * as THREE from "three";

const STATIONS = 40;
const TRAIL_SPACING = 0.17;
const TRAIL_LIMIT = 24;
const BODY_SECTIONS = 16;

function makeSegment(): THREE.CubicBezierCurve3 {
  const segment = new THREE.CubicBezierCurve3();
  segment.arcLengthDivisions = 8;
  return segment;
}

function updateSegment(
  segment: THREE.CubicBezierCurve3,
  from: THREE.Vector3,
  to: THREE.Vector3,
  fromHeading: THREE.Vector3,
  toHeading: THREE.Vector3,
): void {
  const handle = from.distanceTo(to) / 3;
  segment.v0.copy(from);
  segment.v1.copy(from).addScaledVector(fromHeading, handle);
  segment.v2.copy(to).addScaledVector(toHeading, -handle);
  segment.v3.copy(to);
  segment.updateArcLengths();
}

function createSurface(skin: THREE.SkinnedMesh, start: number, length: number) {
  const geometry = skin.geometry.clone();
  const mesh = new THREE.Mesh(geometry, skin.material);
  mesh.position.copy(skin.position);
  mesh.quaternion.copy(skin.quaternion);
  mesh.scale.copy(skin.scale);
  mesh.frustumCulled = false;
  skin.parent!.add(mesh);
  skin.visible = false;

  const original = skin.geometry.getAttribute("position");
  const restNormals = skin.geometry.getAttribute("normal");
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  for (const attribute of [positions, normals]) {
    const buffer = attribute instanceof THREE.InterleavedBufferAttribute ? attribute.data : attribute;
    buffer.setUsage(THREE.DynamicDrawUsage);
  }
  const vertexStations = Float32Array.from({ length: original.count }, (_, i) =>
    THREE.MathUtils.clamp((original.getZ(i) - start) / length, 0, 1) * STATIONS,
  );
  return { mesh, original, restNormals, positions, normals, vertexStations };
}

/** The nose steers and leaves cubic segments behind for the full mesh to follow. */
export function createPreviewEel(model: THREE.Group, groupPosition: THREE.Vector3, armor?: THREE.SkinnedMesh) {
  const skin = model.getObjectByProperty("isSkinnedMesh", true);
  if (!(skin instanceof THREE.SkinnedMesh) || !skin.parent) return;
  if (!skin.geometry.boundingBox) skin.geometry.computeBoundingBox();
  const { min, max } = skin.geometry.boundingBox!;
  const length = max.z - min.z;
  const bodySurface = createSurface(skin, min.z, length);
  const body = bodySurface.mesh;
  const armorSurface = armor?.parent ? createSurface(armor, min.z, length) : undefined;
  if (armorSurface) armorSurface.mesh.visible = false;

  const stations = Array.from({ length: STATIONS + 1 }, () => ({
    center: new THREE.Vector3(), tangent: new THREE.Vector3(),
  }));
  const worldScale = body.getWorldScale(new THREE.Vector3());
  const worldLength = length * worldScale.z;
  const baseHeight = body.getWorldPosition(new THREE.Vector3()).y;
  const nose = groupPosition.clone().setY(baseHeight);
  const committed = nose.clone();
  const heading = model.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
  const committedHeading = heading.clone();
  const active = makeSegment();
  updateSegment(active, nose, nose, heading, heading);
  const segments = Array.from({ length: TRAIL_LIMIT }, (_, i) => {
    const segment = makeSegment();
    const to = nose.clone().addScaledVector(heading, -TRAIL_SPACING * i);
    const from = to.clone().addScaledVector(heading, -TRAIL_SPACING);
    updateSegment(segment, from, to, heading, heading);
    return segment;
  });
  const inverse = new THREE.Matrix4();
  const center = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  let yaw = Math.atan2(heading.x, heading.z);
  function makeSections(surfaces: ReturnType<typeof createSurface>[]) {
    return Array.from({ length: BODY_SECTIONS + 1 }, (_, i) => {
      let low = Infinity, high = -Infinity, halfWidth = 0;
      const station = i / BODY_SECTIONS * STATIONS;
      for (const { original, vertexStations } of surfaces) {
        for (let vertex = 0; vertex < original.count; vertex++) {
          if (Math.abs(vertexStations[vertex]! - station) > STATIONS / BODY_SECTIONS) continue;
          const y = original.getY(vertex);
          low = Math.min(low, y);
          high = Math.max(high, y);
          halfWidth = Math.max(halfWidth, Math.abs(original.getX(vertex)));
        }
      }
      return {
        center: new THREE.Vector3(),
        y: Number.isFinite(low) ? (high + low) / 2 : 0,
        radius: worldScale.x * Math.hypot(
          halfWidth, Number.isFinite(low) ? (high - low) / 2 : 0,
          length / BODY_SECTIONS * 0.37,
        ),
      };
    });
  }
  const bodySections = makeSections([bodySurface]);
  const armoredSections = armorSurface ? makeSections([bodySurface, armorSurface]) : bodySections;
  const collider = { kind: "eel" as const, radius: 0, sections: bodySections };

  const setArmored = (equipped: boolean): void => {
    if (!armor || !armorSurface) return;
    armor.visible = equipped && skin.visible;
    armorSurface.mesh.visible = equipped && body.visible;
    collider.sections = equipped ? armoredSections : bodySections;
  };

  const setSkeletalPose = (active: boolean): void => {
    if (skin.visible === active) return;
    skin.visible = active;
    body.visible = !active;
    setArmored(armor?.visible === true || armorSurface?.mesh.visible === true);
  };
  function track(position: THREE.Vector3): void {
    const dx = position.x - nose.x;
    const dz = position.z - nose.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.0005) return;
    nose.set(position.x, baseHeight, position.z);
    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);
    const aligned = (dx * forwardX + dz * forwardZ) / distance;
    const follow = aligned > 0 ? 0.65 : 0.2;
    heading.set(
      THREE.MathUtils.lerp(forwardX, dx / distance, follow),
      0,
      THREE.MathUtils.lerp(forwardZ, dz / distance, follow),
    ).normalize();
    if (nose.distanceToSquared(committed) >= TRAIL_SPACING ** 2) {
      const segment = segments.pop()!;
      updateSegment(segment, committed, nose, committedHeading, heading);
      segments.unshift(segment);
      committed.copy(nose);
      committedHeading.copy(heading);
    }
    updateSegment(active, committed, nose, committedHeading, heading);
  }

  function steer(dx: number, dz: number, travel: number, dt: number, time: number, enraged: boolean, out: THREE.Vector2): void {
    const desired = Math.atan2(dx, dz) + Math.sin(time * 6) * (enraged ? 0.2 : 0.12);
    const diff = THREE.MathUtils.euclideanModulo(desired - yaw + Math.PI, 2 * Math.PI) - Math.PI;
    const advance = travel * (0.65 + 0.35 * Math.max(0, Math.cos(diff)));
    const turnLimit = advance * 2.7;
    const turn = THREE.MathUtils.clamp(Math.min(1, dt * 7) * diff, -turnLimit, turnLimit);
    const midArc = yaw + turn / 2;
    out.set(Math.sin(midArc) * advance, Math.cos(midArc) * advance);
    yaw += turn;
  }

  function sample(distance: number, point: THREE.Vector3, direction: THREE.Vector3): void {
    const latest = active.getLength();
    if (distance <= 1e-6) {
      point.copy(nose);
      direction.copy(heading);
      return;
    }
    if (distance < latest) {
      const u = 1 - distance / latest;
      active.getPointAt(u, point);
      active.getTangentAt(u, direction);
      return;
    }
    distance -= latest;
    for (const segment of segments) {
      const size = segment.getLength();
      if (distance <= size && size > 0) {
        const u = 1 - distance / size;
        segment.getPointAt(u, point);
        segment.getTangentAt(u, direction);
        return;
      }
      distance -= size;
    }
    const oldest = segments.at(-1)!;
    oldest.getTangentAt(0, direction);
    point.copy(oldest.v0).addScaledVector(direction, -distance);
  }

  function deform({ original, vertexStations, positions, normals, restNormals }: ReturnType<typeof createSurface>): void {
    for (let i = 0; i < original.count; i++) {
      const station = vertexStations[i]!;
      const index = Math.min(STATIONS - 1, Math.floor(station));
      const blend = station - index;
      const from = stations[index]!;
      const to = stations[index + 1]!;
      const dx = THREE.MathUtils.lerp(from.tangent.x, to.tangent.x, blend);
      const dy = THREE.MathUtils.lerp(from.tangent.y, to.tangent.y, blend);
      const dz = THREE.MathUtils.lerp(from.tangent.z, to.tangent.z, blend);
      const full = Math.hypot(dx, dy, dz) || 1;
      const horizontal = Math.hypot(dx, dz) || 1;
      const rightX = dz / horizontal;
      const rightZ = -dx / horizontal;
      const upX = dy / full * rightZ;
      const upY = horizontal / full;
      const upZ = -dy / full * rightX;
      const width = original.getX(i);
      const height = original.getY(i);
      positions.setXYZ(
        i,
        THREE.MathUtils.lerp(from.center.x, to.center.x, blend) + width * rightX + height * upX,
        THREE.MathUtils.lerp(from.center.y, to.center.y, blend) + height * upY,
        THREE.MathUtils.lerp(from.center.z, to.center.z, blend) + width * rightZ + height * upZ,
      );
      const nx = restNormals.getX(i);
      const ny = restNormals.getY(i);
      const nz = restNormals.getZ(i);
      normals.setXYZ(i, nx * rightX + ny * upX + nz * dx / full, ny * upY + nz * dy / full, nx * rightZ + ny * upZ + nz * dz / full);
    }
    positions.needsUpdate = true;
    normals.needsUpdate = true;
  }

  function pose(time: number): void {
    const lift = worldLength * (0.09 + 0.09 * Math.sin(time * 2.4));
    body.updateWorldMatrix(true, false);
    inverse.copy(body.matrixWorld).invert();
    stations.forEach(({ center: point, tangent: direction }, i) => {
      sample(worldLength * (1 - i / STATIONS), point, direction);
      point.y += lift;
      point.applyMatrix4(inverse);
      direction.transformDirection(inverse);
    });
    deform(bodySurface);
    if (armorSurface?.mesh.visible) deform(armorSurface);
    collider.radius = 0;
    collider.sections.forEach(({ center: offset, radius, y }, i) => {
      sample(worldLength * (1 - i / BODY_SECTIONS), center, tangent);
      center.y += lift + y * worldScale.y;
      offset.copy(center).sub(groupPosition);
      collider.radius = Math.max(collider.radius, Math.hypot(offset.x, offset.z) + radius);
    });
  }

  return {
    steer, track, pose, collider, setArmored, setSkeletalPose, armorMesh: armorSurface?.mesh,
    dispose() {
      body.removeFromParent();
      body.geometry.dispose();
      armorSurface?.mesh.removeFromParent();
      armorSurface?.mesh.geometry.dispose();
    },
  };
}
