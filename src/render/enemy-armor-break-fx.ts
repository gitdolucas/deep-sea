import * as THREE from "three";
import type { EnemyTypeKey } from "../game/types.js";

const PROFILES = {
  stoneclaw: { pieces: 10, push: 1.65, lift: 1.45, spin: 10, gravity: 8 },
  razoreel: { pieces: 14, push: 1.25, lift: 0.95, spin: 14, gravity: 6.5 },
  abyssal_colossus: { pieces: 18, push: 1.9, lift: 1.5, spin: 7, gravity: 11 },
  skeleton_corsair: { pieces: 7, push: 1.3, lift: 1.05, spin: 8, gravity: 11 },
  abyssal_captain: { pieces: 8, push: 1.45, lift: 1.2, spin: 8, gravity: 11 },
} satisfies Record<EnemyTypeKey, BreakProfile>;
const MAX_FRAGMENTS = 72;
const SETTLE_SECONDS = 0.2;
const REST_SECONDS = 0.85;
const FADE_SECONDS = 0.35;
const UP = new THREE.Vector3(0, 1, 0);

interface BreakProfile {
  pieces: number;
  push: number;
  lift: number;
  spin: number;
  gravity: number;
}

interface Fragment {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  landing: THREE.Quaternion;
  floor: number;
  gravity: number;
  flight: number;
  age: number;
  fromCard?: boolean;
}

const armorParts = new WeakMap<THREE.BufferGeometry, number[][]>();

function getArmorParts(geometry: THREE.BufferGeometry): number[][] {
  const cached = armorParts.get(geometry);
  if (cached) return cached;
  const positions = geometry.getAttribute("position");
  const parent = Array.from({ length: positions.count }, (_, index) => index);
  const welded = new Map<string, number>();

  function find(index: number): number {
    while (index !== parent[index]) {
      parent[index] = parent[parent[index]!]!;
      index = parent[index]!;
    }
    return index;
  }

  // glTF splits vertices at UV and normal seams. Weld those seams when finding each plate.
  for (let i = 0; i < positions.count; i++) {
    const key = [positions.getX(i), positions.getY(i), positions.getZ(i)]
      .map((value) => Math.round(value * 1e5)).join(",");
    const match = welded.get(key);
    if (match === undefined) welded.set(key, i);
    else parent[i] = match;
  }

  const index = geometry.getIndex();
  const size = index?.count ?? positions.count;
  const vertexAt = (i: number) => index?.getX(i) ?? i;
  for (let i = 0; i < size; i += 3) {
    const root = find(vertexAt(i));
    parent[find(vertexAt(i + 1))] = root;
    parent[find(vertexAt(i + 2))] = root;
  }

  const components = new Map<number, number[]>();
  for (let i = 0; i < size; i += 3) {
    const vertex = vertexAt(i);
    const root = find(vertex);
    let part = components.get(root);
    if (!part) components.set(root, part = []);
    part.push(vertex, vertexAt(i + 1), vertexAt(i + 2));
  }
  const parts = [...components.values()].sort((a, b) => b.length - a.length);
  armorParts.set(geometry, parts);
  return parts;
}

function makeFragment(
  armor: THREE.Mesh,
  vertices: readonly number[],
  center: THREE.Vector3,
  floorY: number,
  profile: BreakProfile,
  scale = 1,
): Fragment {
  const positions = new Float32Array(vertices.length * 3);
  const sourceUv = armor.geometry.getAttribute("uv");
  const uv = sourceUv ? new Float32Array(vertices.length * 2) : null;
  const point = new THREE.Vector3();
  const bounds = new THREE.Box3();
  vertices.forEach((vertex, i) => {
    armor.getVertexPosition(vertex, point).applyMatrix4(armor.matrixWorld);
    bounds.expandByPoint(point);
    point.toArray(positions, i * 3);
    if (sourceUv && uv) {
      uv[i * 2] = sourceUv.getX(vertex);
      uv[i * 2 + 1] = sourceUv.getY(vertex);
    }
  });

  const origin = bounds.getCenter(new THREE.Vector3());
  const edgeA = new THREE.Vector3();
  const edgeB = new THREE.Vector3();
  const face = new THREE.Vector3();
  const normal = new THREE.Vector3(0, 1, 0);
  let largestFace = 0;
  for (let i = 0; i < positions.length; i += 9) {
    point.fromArray(positions, i);
    edgeA.fromArray(positions, i + 3).sub(point);
    edgeB.fromArray(positions, i + 6).sub(point);
    face.crossVectors(edgeA, edgeB);
    const area = face.lengthSq();
    if (area > largestFace) {
      largestFace = area;
      normal.copy(face);
    }
  }

  // Lay the piece on a broad face once it comes to rest.
  if (normal.y < 0) normal.negate();
  const landing = new THREE.Quaternion().setFromUnitVectors(normal.normalize(), UP);
  let bottom = 0;
  for (let i = 0; i < positions.length; i += 3) {
    point.fromArray(positions, i).sub(origin).multiplyScalar(scale).toArray(positions, i);
    bottom = Math.min(bottom, point.applyQuaternion(landing).y);
  }
  const floor = floorY - bottom + 0.012;
  origin.y = Math.max(origin.y, floor);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  if (uv) geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, armor.material);
  mesh.position.copy(origin);

  const angle = Math.random() * Math.PI * 2;
  const velocity = origin.clone().sub(center).setY(0);
  velocity.x += Math.cos(angle) * 0.28;
  velocity.z += Math.sin(angle) * 0.28;
  velocity.normalize().multiplyScalar(profile.push * (0.45 + Math.random() * 0.55));
  velocity.y = profile.lift * (0.5 + Math.random() * 0.5);
  const flight = (
    velocity.y + Math.sqrt(velocity.y ** 2 + 2 * profile.gravity * (origin.y - floor))
  ) / profile.gravity;
  return {
    mesh, origin, velocity, landing, floor, flight,
    axis: new THREE.Vector3(Math.cos(angle), 0.4, Math.sin(angle)).normalize(),
    spin: profile.spin * (0.65 + Math.random() * 0.5),
    gravity: profile.gravity,
    age: 0,
  };
}

export class EnemyArmorBreakFx {
  private readonly fragments: Fragment[] = [];

  constructor(private readonly scene: THREE.Scene) {}

  /** Small pieces from the posed armor fly off while the plates stay attached. */
  chip(
    root: THREE.Group, armor: THREE.Mesh, type: EnemyTypeKey, floorY: number,
    bindGeometry = armor.geometry,
  ): void {
    if (!armor.visible) return;
    root.updateMatrixWorld(true);
    const center = root.getWorldPosition(new THREE.Vector3());
    const profile = PROFILES[type];
    const parts = getArmorParts(bindGeometry).slice(0, profile.pieces);
    for (let i = 0; i < 5 && parts.length > 0; i++) {
      const index = Math.floor(Math.random() * parts.length);
      const [vertices] = parts.splice(index, 1);
      this.add(makeFragment(armor, vertices!, center, floorY, profile, 0.35 + Math.random() * 0.2));
    }
  }

  shatter(
    root: THREE.Group,
    armor: THREE.Mesh,
    type: EnemyTypeKey,
    floorY: number,
    fromCard = false,
    bindGeometry = armor.geometry,
  ): void {
    if (!armor.visible) return;
    root.updateMatrixWorld(true);
    armor.visible = false;
    const center = root.getWorldPosition(new THREE.Vector3());
    const profile = PROFILES[type];
    for (const vertices of getArmorParts(bindGeometry).slice(0, profile.pieces)) {
      const fragment = makeFragment(armor, vertices, center, floorY, profile);
      fragment.fromCard = fromCard;
      this.add(fragment);
    }
  }

  private add(fragment: Fragment): void {
    if (this.fragments.length >= MAX_FRAGMENTS) this.remove(0);
    this.scene.add(fragment.mesh);
    this.fragments.push(fragment);
  }

  update(dt: number): void {
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      const piece = this.fragments[i]!;
      piece.age += dt;
      const { mesh, origin, velocity, flight, age } = piece;
      const fade = (age - flight - SETTLE_SECONDS - REST_SECONDS) / FADE_SECONDS;
      if (fade >= 1) {
        this.remove(i);
        continue;
      }

      const time = Math.min(age, flight);
      const settle = THREE.MathUtils.clamp((age - flight) / SETTLE_SECONDS, 0, 1);
      mesh.position.set(
        origin.x + velocity.x * (time + settle * 0.08),
        origin.y + velocity.y * time - piece.gravity * time * time * 0.5
          + Math.sin(Math.PI * settle) * 0.045,
        origin.z + velocity.z * (time + settle * 0.08),
      );
      mesh.quaternion.setFromAxisAngle(piece.axis, piece.spin * time);
      const landingBlend = THREE.MathUtils.smoothstep(age, flight * 0.75, flight + SETTLE_SECONDS);
      mesh.quaternion.slerp(piece.landing, landingBlend);
      mesh.scale.setScalar(1 - THREE.MathUtils.smoothstep(fade, 0, 1));
    }
  }

  dispose(): void {
    for (let i = this.fragments.length - 1; i >= 0; i--) this.remove(i);
  }

  clearCardFragments(): void {
    for (let i = this.fragments.length - 1; i >= 0; i--) {
      if (this.fragments[i]!.fromCard) this.remove(i);
    }
  }

  private remove(index: number): void {
    const [piece] = this.fragments.splice(index, 1);
    piece!.mesh.removeFromParent();
    piece!.mesh.geometry.dispose();
  }
}
