import * as THREE from "three";
import type { CitadelStage } from "./citadel-models.js";

export type CitadelCollapseStage = Exclude<CitadelStage, 100>;

const DEBRIS_BY_STAGE: Record<CitadelCollapseStage, { count: number; sites: readonly (readonly [number, number, number])[] }> = {
  75: { count: 9, sites: [[0.37, 0.54, 0.28], [0.31, 0.49, -0.37], [0.17, 0.62, -0.15]] },
  50: { count: 15, sites: [[0.34, 0.51, 0.32], [0.28, 0.45, -0.39], [0.14, 0.64, 0.10]] },
  25: { count: 23, sites: [[0, 0.40, 0.36], [0.30, 0.37, 0.25], [-0.34, 0.51, 0.27], [0.04, 0.45, -0.39]] },
  0: { count: 30, sites: [[0, 0.33, 0.28], [-0.25, 0.34, -0.28], [0.24, 0.32, -0.33], [-0.29, 0.40, 0.22]] },
};
const GRAVITY = 3.8;
const FLASH_SEC = 0.28;
const STONE_COLORS = [0x44536d, 0x697c98, 0x56647d, 0x788ba4] as const;
const CRYSTAL_COLORS = [0x00a6de, 0x3ce7f8, 0x72f7ff, 0x248ec5] as const;

type Fragment = {
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  scale: THREE.Vector3;
  spin: THREE.Vector3;
  color: THREE.Color;
  age: number;
  lifetime: number;
  floor: number;
  flight: number;
  rebound: number;
};

type Batch = {
  mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  fragments: Fragment[];
  capacity: number;
};

function makeBatch(name: string, geometry: THREE.BufferGeometry, capacity: number, crystal = false): Batch {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: crystal ? 0.23 : 0.91,
    flatShading: true,
    emissive: crystal ? 0x00739b : 0x000000,
    emissiveIntensity: crystal ? 0.72 : 0,
  });
  const mesh = new THREE.InstancedMesh(geometry, mat, capacity);
  mesh.name = name;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return { mesh, fragments: [], capacity };
}

function launchFragment(batch: Batch, origin: THREE.Vector3, index: number, crystal: boolean, strong: boolean): void {
  if (batch.fragments.length === batch.capacity) batch.fragments.shift();
  const angle = index * 2.39996 + Math.random() * 0.5;
  const x = Math.cos(angle);
  const z = Math.sin(angle);
  const r = crystal ? 0.016 + Math.random() * 0.030 : 0.022 + Math.random() * 0.048;
  const scale = crystal
    ? new THREE.Vector3(r * 0.67, r * 1.64, r * 0.77)
    : new THREE.Vector3(r * 1.1, r * (0.61 + Math.random() * 0.48), r * 0.85);
  const velocity = new THREE.Vector3(
    origin.x * 0.58 + x * (crystal ? 0.48 + Math.random() * 0.65 : 0.14 + Math.random() * 0.34),
    crystal ? 0.36 + Math.random() * 0.78 : (strong ? 0.19 : 0.06) + Math.random() * 0.43,
    origin.z * 0.52 + z * (crystal ? 0.42 + Math.random() * 0.57 : 0.13 + Math.random() * 0.31),
  );
  const start = origin.clone().add(new THREE.Vector3(x * r, Math.random() * r, z * r));
  const floor = 0.059 + scale.y * 0.68;
  const impactSpeed = Math.sqrt(velocity.y ** 2 + 2 * GRAVITY * Math.max(0, start.y - floor));
  const flight = (velocity.y + impactSpeed) / GRAVITY;
  const colors = crystal ? CRYSTAL_COLORS : STONE_COLORS;
  batch.fragments.push({
    origin: start,
    velocity,
    scale,
    spin: new THREE.Vector3((Math.random() - 0.5) * 14, 3.4 + Math.random() * 8, (Math.random() - 0.5) * 15),
    color: new THREE.Color(colors[index % colors.length]),
    age: -(crystal ? Math.random() * 0.023 : Math.random() * 0.12),
    lifetime: flight + (crystal ? 0.28 : 0.30) + Math.random() * 0.16,
    floor,
    flight,
    rebound: impactSpeed * (crystal ? 0.32 : 0.24),
  });
}

export function createCitadelDestruction(parent: THREE.Group) {
  const root = new THREE.Group();
  root.name = "citadel_destruction";
  const stones = makeBatch("falling_stones", new THREE.DodecahedronGeometry(1, 0), 80);
  const shards = makeBatch("crystal_shards", new THREE.OctahedronGeometry(1, 0), 18, true);
  const flash = new THREE.Mesh(
    new THREE.SphereGeometry(1, 12, 8),
    new THREE.MeshBasicMaterial({
      color: 0x9dfcff, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  flash.name = "crystal_flash";
  flash.visible = false;
  flash.raycast = () => {};
  root.add(stones.mesh, shards.mesh, flash);
  parent.add(root);

  const dummy = new THREE.Object3D();
  let flashAge = FLASH_SEC;

  function advanceBatch(batch: Batch, dt: number): void {
    if (!batch.fragments.length) return;
    let alive = 0;
    let drawn = 0;
    for (const fragment of batch.fragments) {
      const t = fragment.age += dt;
      if (t >= fragment.lifetime) continue;
      batch.fragments[alive++] = fragment;
      if (t < 0) continue;

      const afterHit = Math.max(0, t - fragment.flight);
      const y = t <= fragment.flight
        ? fragment.origin.y + fragment.velocity.y * t - 0.5 * GRAVITY * t * t
        : fragment.floor + Math.max(0, fragment.rebound * afterHit - 0.5 * GRAVITY * afterHit * afterHit);
      const travel = Math.min(t, fragment.flight) + Math.min(afterHit, 0.21) * 0.37;
      dummy.position.copy(fragment.origin).addScaledVector(fragment.velocity, travel);
      dummy.position.y = Math.max(fragment.floor, y);
      dummy.rotation.set(fragment.spin.x * travel, fragment.spin.y * travel, fragment.spin.z * travel);
      dummy.scale.copy(fragment.scale).multiplyScalar(1 - THREE.MathUtils.smoothstep(t, fragment.lifetime - 0.20, fragment.lifetime));
      dummy.updateMatrix();
      batch.mesh.setMatrixAt(drawn, dummy.matrix);
      batch.mesh.setColorAt(drawn, fragment.color);
      drawn++;
    }
    batch.fragments.length = alive;
    batch.mesh.count = drawn;
    batch.mesh.instanceMatrix.needsUpdate = true;
    if (batch.mesh.instanceColor) batch.mesh.instanceColor.needsUpdate = true;
  }

  return {
    burst(stage: CitadelCollapseStage, crystalOrigin: THREE.Vector3): void {
      const { count, sites } = DEBRIS_BY_STAGE[stage];
      for (let i = 0; i < count; i++) {
        launchFragment(stones, new THREE.Vector3(...sites[i % sites.length]!), i, false, stage <= 25);
      }
      if (stage === 0) {
        for (let i = 0; i < shards.capacity; i++) launchFragment(shards, crystalOrigin, i, true, true);
        flashAge = 0;
        flash.position.copy(crystalOrigin);
      }
    },
    update(dt: number): void {
      advanceBatch(stones, dt);
      advanceBatch(shards, dt);
      flashAge += dt;
      flash.visible = flashAge < FLASH_SEC;
      if (flash.visible) {
        const progress = flashAge / FLASH_SEC;
        flash.scale.setScalar(0.07 + 0.23 * progress);
        flash.material.opacity = 0.59 * (1 - progress) ** 2;
      }
    },
    isPlaying(): boolean {
      return stones.fragments.length > 0 || shards.fragments.length > 0 || flash.visible;
    },
    dispose(): void {
      for (const batch of [stones, shards]) {
        batch.mesh.dispose();
        batch.mesh.geometry.dispose();
        batch.mesh.material.dispose();
      }
      flash.geometry.dispose();
      flash.material.dispose();
      root.removeFromParent();
    },
  };
}
