import * as THREE from "three";
import { ENEMY_BASE_SPEED_TILES_PER_SEC } from "../game/enemy-stats.js";
import { ENEMY_VARIANT_KEYS, ENEMY_VARIANTS } from "../game/enemy-variants.js";
import { classifyMapCellSurface, createMapCellSurfaceContext } from "../game/map-cell-surface.js";
import { MINIMAL_MAP_DOCUMENT } from "../game/minimal-map-document.js";
import type { MapDocument } from "../game/map-types.js";
import { MAP_TILE_SURFACE_Y, mapGridOrigin } from "../render/board.js";
import {
  createEnemyModel,
  faceEnemyModel,
  loadEnemyModels,
  releaseEnemyModel,
  stepEnemyModelMotion,
} from "../render/enemy-models.js";
import { applyEnemyVariantSkin } from "../render/enemy-variant-skins.js";
import { EnemyArmorBreakFx } from "../render/enemy-armor-break-fx.js";
import {
  createMapTileDecoration,
  loadMapTileModels,
  selectMapTileModel,
  type MapTileModels,
  type MapTilePart,
} from "../render/map-tile-models.js";
import { createPreviewEel } from "../render/preview-eel.js";
import { createModelHull, pickupTouchesCollider, previewCollision, type PreviewCollider } from "./preview-collisions.js";
import { ARMOR_DURATION_SEC, createArmorPickups, PICKUP_RADIUS } from "./preview-armor.js";
import type { PreviewEnemyType } from "./preview-enemies.js";

const TERRAIN: MapDocument = {
  ...MINIMAL_MAP_DOCUMENT,
  gridSize: [13, 13],
  castle: { ...MINIMAL_MAP_DOCUMENT.castle, position: [0, 0] },
  paths: [{ id: "preview", waypoints: [[0, 8], [6, 8], [6, 5], [12, 5]] }],
  decorations: [
    { type: "coral_branch", position: [3, 0, 4], rotation: 0.3, scale: 0.9 },
    { type: "anemone", position: [10, 0, 4], rotation: -0.6, scale: 0.8 },
    { type: "coral_branch", position: [9, 0, 8], rotation: 1.1, scale: 0.8 },
  ],
};

const TILE_NAMES = new Set([
  "sand-a", "sand-b", "path-straight-a", "path-straight-b",
  "path-corner-a", "path-corner-b", "path-end-a", "path-end-b",
  "decoration-a", "decoration-b",
]);

const CAMERA_POSITION = new THREE.Vector3(2.6, 7.25, 6.05);
const FORE = new THREE.Vector3(CAMERA_POSITION.x, 0, CAMERA_POSITION.z).normalize();
const RIGHT = new THREE.Vector3(FORE.z, 0, -FORE.x);
const FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), -MAP_TILE_SURFACE_Y);
const WATER_COLOR = 0x101f32;
const STAGE_LIMIT = 5.55;
const ARROW_STEP = 0.34;
const SPIRAL_ANGLE = Math.PI * (3 - Math.sqrt(5));
const COLLISION_PASSES = 6;
const CONTACT_SLOP = 0.007;
const CONTACT_DAMPING = 0.36;
const ENRAGE_STAGGER_SEC = 0.14;
const ENRAGE_DURATION_SEC = 2.6;
const ENRAGE_SPEED = 1.55;
const collisionPush = new THREE.Vector2();

type Follower = {
  group: THREE.Group;
  model: THREE.Group;
  motion: ReturnType<typeof createEnemyModel>["motion"];
  previous: THREE.Vector3;
  desired: THREE.Vector3;
  drive: THREE.Vector2;
  gaitSpeed: number;
  collider: PreviewCollider;
  bareCollider: PreviewCollider;
  armoredCollider?: PreviewCollider;
  armor?: THREE.SkinnedMesh;
  armoredUntil: number;
  speed: number;
  enrageAt: number;
  enraged: boolean;
  pulse: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  contact: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  swimTime: number;
  eel?: ReturnType<typeof createPreviewEel>;
};

function stepPack(followers: readonly Follower[], target: THREE.Vector3, dt: number): void {
  for (const { group, previous, desired, drive, collider, speed, enraged, eel, swimTime } of followers) {
    const position = group.position;
    previous.copy(position);
    const dx = target.x - position.x;
    const dz = target.z - position.z;
    const distance = Math.hypot(dx, dz);
    const stoppingMargin = collider.radius * (eel ? 0.3 : 0.18);
    const travel = Math.min(Math.max(0, distance - stoppingMargin), speed * (enraged ? ENRAGE_SPEED : 1) * dt);
    drive.set(0, 0);
    desired.copy(position);
    if (travel === 0) continue;
    if (eel) eel.steer(dx, dz, travel, dt, swimTime, enraged, drive);
    else drive.set(dx, dz).multiplyScalar(travel / distance);
    position.x += drive.x;
    position.z += drive.y;
    desired.copy(position);
  }

  for (let pass = 0; pass < COLLISION_PASSES; pass++) {
    for (let a = 0; a < followers.length; a++) {
      const left = followers[a]!;
      const p = left.group.position;
      for (let b = a + 1; b < followers.length; b++) {
        const right = followers[b]!;
        const q = right.group.position;
        const dx = q.x - p.x;
        const dz = q.z - p.z;
        const axis = (a * followers.length + b) * SPIRAL_ANGLE;
        if (!previewCollision(left.collider, right.collider, dx, dz, axis, collisionPush)) continue;
        const penetration = collisionPush.length();
        if (penetration <= CONTACT_SLOP) continue;
        const damping = left.eel ? 0.24 : CONTACT_DAMPING;
        const correction = dt === 0 ? 0.5 : damping * (1 - CONTACT_SLOP / penetration);
        const pushX = collisionPush.x * correction;
        const pushZ = collisionPush.y * correction;
        p.x -= pushX;
        p.z -= pushZ;
        q.x += pushX;
        q.z += pushZ;
      }
      p.x = THREE.MathUtils.clamp(p.x, -STAGE_LIMIT, STAGE_LIMIT);
      p.z = THREE.MathUtils.clamp(p.z, -STAGE_LIMIT, STAGE_LIMIT);
      // An eel can yield to contact, but its nose should continue tracing a swim arc.
      if (left.eel && dt > 0) {
        const dx = p.x - left.desired.x;
        const dz = p.z - left.desired.z;
        const deviation = Math.hypot(dx, dz);
        const limit = left.speed * dt * 0.48;
        if (deviation > limit) {
          p.x = left.desired.x + dx * limit / deviation;
          p.z = left.desired.z + dz * limit / deviation;
        }
      }
    }
  }
  for (const { eel, group } of followers) eel?.track(group.position);
}

function buildTerrain(scene: THREE.Scene, models: MapTileModels): () => void {
  const tiles = new Map<MapTilePart, THREE.Matrix4[]>();
  const context = createMapCellSurfaceContext(TERRAIN);
  const origin = mapGridOrigin(TERRAIN);
  const base = new THREE.BoxGeometry(1, 0.08, 1);
  const sand = { geometry: base, material: new THREE.MeshStandardMaterial({ color: 0x746d64 }) };
  const stone = { geometry: base, material: new THREE.MeshStandardMaterial({ color: 0x364b59 }) };
  const root = new THREE.Group();
  const [width, depth] = TERRAIN.gridSize;
  for (let x = 0; x < width; x++) {
    for (let z = 0; z < depth; z++) {
      const surface = classifyMapCellSurface(context, x, z);
      const art = selectMapTileModel(models, surface, x, z);
      const y = MAP_TILE_SURFACE_Y - (art?.model.surfaceY ?? 0.04);
      const transform = new THREE.Matrix4().makeRotationY(art?.yaw ?? 0)
        .setPosition(x - origin.x, y, z - origin.z);
      for (const part of art?.model.floor ?? [surface.surfaceKind === "path" ? stone : sand]) {
        const batch = tiles.get(part);
        if (batch) batch.push(transform);
        else tiles.set(part, [transform]);
      }
    }
  }

  const batches = Array.from(tiles, ([{ geometry, material }, transforms]) => {
    const batch = new THREE.InstancedMesh(geometry, material, transforms.length);
    transforms.forEach((transform, i) => batch.setMatrixAt(i, transform));
    batch.instanceMatrix.needsUpdate = true;
    root.add(batch);
    return batch;
  });
  const props = TERRAIN.decorations.flatMap((decoration) => {
    const art = createMapTileDecoration(models, decoration);
    if (!art) return [];
    const [x, , z] = decoration.position;
    art.position.set(x - origin.x, MAP_TILE_SURFACE_Y, z - origin.z);
    art.rotation.y = decoration.rotation;
    art.scale.setScalar(decoration.scale);
    root.add(art);
    return [art];
  });
  scene.add(root);
  return () => {
    root.removeFromParent();
    batches.forEach((batch) => batch.dispose());
    props.forEach((prop) => prop.traverse((object) => {
      if (object instanceof THREE.Mesh) object.material.dispose();
    }));
    base.dispose();
    sand.material.dispose();
    stone.material.dispose();
  };
}

function contactMaterial(): THREE.MeshBasicMaterial {
  const page = document.createElement("canvas");
  page.width = page.height = 64;
  const ctx = page.getContext("2d")!;
  const gradient = ctx.createRadialGradient(32, 32, 5, 32, 32, 32);
  gradient.addColorStop(0, "#050e189e");
  gradient.addColorStop(1, "#050e1800");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(page), transparent: true, depthWrite: false });
}

export async function mountEnemyPreview(
  host: HTMLElement,
  type: PreviewEnemyType,
  signal: AbortSignal,
  onContextLost: () => void,
): Promise<boolean> {
  const [models, tiles] = await Promise.all([
    loadEnemyModels(new Set([type]), [type]),
    loadMapTileModels(undefined, TILE_NAMES),
  ]);
  const asset = models[type];
  if (signal.aborted || !asset) return false;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  const canvas = renderer.domElement;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  canvas.setAttribute("aria-hidden", "true");

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(WATER_COLOR);
  scene.fog = new THREE.Fog(WATER_COLOR, 7, 16);
  const sun = new THREE.DirectionalLight(0xffecd8, 2.65);
  sun.position.set(-3, 6, 5);
  const rim = new THREE.DirectionalLight(0x79cbff, 1.75);
  rim.position.set(1, 3, -6);
  scene.add(new THREE.HemisphereLight(0xa9dbff, 0x344457, 2.0), sun, rim);
  const disposeTerrain = buildTerrain(scene, tiles);
  const armorPickups = asset.armored ? createArmorPickups(scene, MAP_TILE_SURFACE_Y) : undefined;
  const armorBreak = new EnemyArmorBreakFx(scene);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 35);

  const contactGeometry = new THREE.PlaneGeometry(1, 1);
  const pulseGeometry = new THREE.RingGeometry(0.45, 0.49, 36);
  const shadow = contactMaterial();
  const variants = ENEMY_VARIANT_KEYS.filter((key) => ENEMY_VARIANTS[type][key]);
  const pack = variants.length > 1
    ? variants.flatMap((variant) => [variant, variant])
    : Array.from({ length: 10 }, () => variants[0] ?? "standard");
  const displayScale = type === "abyssal_colossus" ? 0.86 : 1;
  const followers = pack.map((variant, i): Follower => {
    const profile = ENEMY_VARIANTS[type][variant];
    const { model, motion } = createEnemyModel(asset, true);
    let armor: THREE.SkinnedMesh | undefined;
    model.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh && object.userData.kind === "enemy_armor") armor = object;
    });
    if (armor) armor.visible = false;
    const angle = i * SPIRAL_ANGLE + 0.9;
    const distance = 0.8 * Math.sqrt(i);
    const group = new THREE.Group();
    group.position.set(distance * Math.cos(angle), MAP_TILE_SURFACE_Y, distance * Math.sin(angle));
    const scale = displayScale * (profile.visualScale ?? 1);
    group.scale.setScalar(scale);
    if (profile.skin || armor) applyEnemyVariantSkin(model, type, profile.skin);
    faceEnemyModel(model, { dx: FORE.x + Math.cos(angle) * 0.35, dz: FORE.z });
    if (motion) {
      motion.idle.time = i / pack.length * motion.idle.getClip().duration;
      motion.mixer.update(0);
    }
    const contact = new THREE.Mesh(contactGeometry, shadow);
    contact.position.y = 0.01;
    contact.rotation.x = -Math.PI / 2;
    const span = type === "abyssal_colossus" ? 2.1 : 1.35;
    contact.scale.set(span, span * 0.82, 1);
    const pulse = new THREE.Mesh(pulseGeometry, new THREE.MeshBasicMaterial({
      color: 0xff754b, transparent: true, depthWrite: false,
    }));
    pulse.visible = false;
    pulse.rotation.x = -Math.PI / 2;
    pulse.position.y = 0.014;
    group.add(contact, model, pulse);
    scene.add(group);
    const eel = type === "razoreel" ? createPreviewEel(model, group.position, armor) : undefined;
    const swimTime = i * 0.37;
    eel?.pose(swimTime);
    const bareCollider = eel?.collider ?? createModelHull(model, group.position, type !== "stoneclaw");
    return {
      group, model, motion, previous: group.position.clone(), desired: group.position.clone(),
      drive: new THREE.Vector2(), gaitSpeed: 0,
      collider: bareCollider, bareCollider, armor, armoredUntil: 0,
      speed: ENEMY_BASE_SPEED_TILES_PER_SEC[type] * profile.speed,
      eel, pulse, contact, swimTime, enrageAt: Infinity, enraged: false,
    };
  });

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const target = new THREE.Vector3();
  const groundPoint = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let lastTime: number | undefined;
  let hasTarget = false;
  const redrawTimers: number[] = [];
  let staticFragmentsUntil = 0;
  stepPack(followers, target, 0);

  function setArmored(follower: Follower, equipped: boolean): void {
    const { armor, eel, model, group, bareCollider } = follower;
    if (!armor) return;
    if (eel) {
      eel.setArmored(equipped);
      return;
    }
    armor.visible = equipped;
    if (equipped) {
      follower.armoredCollider ??= createModelHull(model, group.position, type !== "stoneclaw");
      follower.collider = follower.armoredCollider;
    } else {
      follower.collider = bareCollider;
    }
  }

  function collectArmor(now: number): void {
    if (!armorPickups) return;
    for (const pickup of armorPickups.pickups) {
      if (pickup.readyAt > now) continue;
      let collector: Follower | undefined;
      let nearest = Infinity;
      for (const follower of followers) {
        if (!follower.armor || follower.armoredUntil > now) continue;
        if (follower.group.position.distanceToSquared(follower.previous) < 0.00001) continue;
        const dx = pickup.x - follower.group.position.x;
        const dz = pickup.z - follower.group.position.z;
        const distance = dx * dx + dz * dz;
        if (distance < nearest && pickupTouchesCollider(follower.collider, dx, dz, PICKUP_RADIUS)) {
          collector = follower;
          nearest = distance;
        }
      }
      if (!collector) continue;
      collector.armoredUntil = now + ARMOR_DURATION_SEC;
      armorPickups.consume(pickup, now);
      setArmored(collector, true);
    }
  }

  function syncPose(follower: Follower): void {
    const { collider, eel, swimTime, contact, pulse, group } = follower;
    if (eel) {
      eel.pose(swimTime);
      const sections = eel.collider.sections;
      const middle = sections[Math.floor(sections.length / 2)]!.center;
      contact.position.x = pulse.position.x = middle.x / group.scale.x;
      contact.position.z = pulse.position.z = middle.z / group.scale.z;
    }
    if (collider.kind === "hull") collider.update();
  }

  function draw(time?: number): void {
    const dt = time === undefined || lastTime === undefined ? 0 : Math.min(0.05, (time - lastTime) / 1000);
    lastTime = time;
    const now = (time ?? performance.now()) / 1000;
    if (staticFragmentsUntil > 0 && now >= staticFragmentsUntil) {
      armorBreak.dispose();
      staticFragmentsUntil = 0;
    }
    for (const follower of followers) {
      if (follower.armoredUntil > 0 && follower.armoredUntil <= now) {
        const armorMesh = follower.eel?.armorMesh ?? follower.armor;
        if (armorMesh) {
          armorBreak.shatter(follower.group, armorMesh, type, MAP_TILE_SURFACE_Y, false, follower.armor?.geometry);
          if (reducedMotion.matches) {
            armorBreak.update(0.18);
            staticFragmentsUntil = now + 0.5;
            redrawTimers.push(window.setTimeout(() => draw(), 504));
            redrawTimers.push(window.setTimeout(() => draw(), ENRAGE_DURATION_SEC * 1000 + 4));
          }
        }
        follower.armoredUntil = 0;
        setArmored(follower, false);
        follower.enrageAt = now;
      }
      const { pulse, collider, group, enrageAt } = follower;
      const activeFor = now - enrageAt;
      follower.enraged = activeFor >= 0 && activeFor < ENRAGE_DURATION_SEC;
      pulse.visible = follower.enraged;
      if (pulse.visible) {
        const progress = reducedMotion.matches ? 0 : Math.min(1, activeFor / 0.48);
        const scale = (collider.radius / group.scale.x) * (1.55 + 0.85 * progress);
        pulse.scale.setScalar(scale);
        pulse.material.opacity = 0.66 - 0.46 * progress;
      }
    }
    if (dt > 0) {
      if (hasTarget) stepPack(followers, target, dt);
      for (const follower of followers) {
        const { group, model, motion, previous, drive, collider, eel, enraged } = follower;
        const position = group.position;
        const dx = target.x - position.x;
        const dz = target.z - position.z;
        if (!eel && hasTarget && Math.hypot(dx, dz) > Math.max(0.025, collider.radius * 0.38)) {
          const heading = model.rotation.y;
          faceEnemyModel(model, { dx, dz });
          if (!motion?.colossus) {
            const turn = THREE.MathUtils.euclideanModulo(model.rotation.y - heading + Math.PI, 2 * Math.PI) - Math.PI;
            model.rotation.y = heading + turn * (1 - Math.exp(-10 * dt));
          }
        }
        if (motion && !eel) {
          const ideal = drive.length();
          const progress = ideal > 0
            ? ((position.x - previous.x) * drive.x + (position.z - previous.z) * drive.y) / ideal
            : 0;
          const distance = THREE.MathUtils.clamp(progress, 0, ideal);
          follower.gaitSpeed = THREE.MathUtils.damp(follower.gaitSpeed, distance / dt, 14, dt);
          const moving = type === "stoneclaw"
            ? follower.gaitSpeed > follower.speed * 0.42
            : distance > 0.13 * dt;
          const travel = moving ? distance : 0;
          stepEnemyModelMotion(motion, travel / group.scale.x, dt, enraged ? "run" : "walk");
        }
        follower.swimTime += dt * (enraged ? ENRAGE_SPEED : 1);
      }
    }
    followers.forEach(syncPose);
    if (hasTarget && dt > 0) collectArmor(now);
    if (dt > 0) armorBreak.update(dt);
    armorPickups?.draw(now, !reducedMotion.matches);
    renderer.render(scene, camera);
  }

  function resize(): void {
    const { clientWidth: width, clientHeight: height } = host;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const bossFraming = type === "abyssal_colossus" ? 1.12 : 1;
    camera.position.copy(CAMERA_POSITION).multiplyScalar(Math.max(1, 0.85 / camera.aspect) * bossFraming);
    camera.lookAt(0, 0.35, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    draw();
  }

  function aim(x: number, z: number): void {
    hasTarget = true;
    target.set(
      THREE.MathUtils.clamp(x, -STAGE_LIMIT, STAGE_LIMIT),
      MAP_TILE_SURFACE_Y,
      THREE.MathUtils.clamp(z, -STAGE_LIMIT, STAGE_LIMIT),
    );
    if (!reducedMotion.matches) return;
    // Resolve the same crowd movement offscreen when continuous animation is disabled.
    const now = performance.now() / 1000;
    for (let i = 0; i < 90; i++) {
      for (const follower of followers) {
        const { group, model, eel } = follower;
        const dx = target.x - group.position.x;
        const dz = target.z - group.position.z;
        if (!eel && Math.hypot(dx, dz) > 0.025) faceEnemyModel(model, { dx, dz });
        if (i % 4 === 0) syncPose(follower);
      }
      stepPack(followers, target, 0.16);
      collectArmor(now);
    }
    scheduleReducedRedraws();
  }

  function point(event: MouseEvent): void {
    const box = host.getBoundingClientRect();
    pointer.set(2 * (event.clientX - box.left) / box.width - 1, 1 - 2 * (event.clientY - box.top) / box.height);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(FLOOR, groundPoint)) {
      aim(groundPoint.x, groundPoint.z);
    }
  }

  function clearRedrawTimers(): void {
    for (const timer of redrawTimers) clearTimeout(timer);
    redrawTimers.length = 0;
  }

  function scheduleReducedRedraws(): void {
    clearRedrawTimers();
    if (!reducedMotion.matches) return;
    const now = performance.now() / 1000;
    const deadlines = followers.flatMap(({ enrageAt, armoredUntil }) => [
      enrageAt, enrageAt + ENRAGE_DURATION_SEC, armoredUntil,
    ]);
    for (const pickup of armorPickups?.pickups ?? []) deadlines.push(pickup.readyAt);
    deadlines.push(staticFragmentsUntil);
    for (const deadline of deadlines) {
      if (Number.isFinite(deadline) && deadline > now) {
        redrawTimers.push(window.setTimeout(() => draw(), (deadline - now) * 1000 + 4));
      }
    }
    draw();
  }

  function enragePack(): void {
    const now = performance.now() / 1000;
    const closestFirst = [...followers].sort((a, b) => {
      return a.group.position.distanceToSquared(target) - b.group.position.distanceToSquared(target);
    });
    closestFirst.forEach((follower, index) => {
      follower.enrageAt = now + index * ENRAGE_STAGGER_SEC;
    });
    scheduleReducedRedraws();
  }

  function animate(): void {
    lastTime = undefined;
    renderer.setAnimationLoop(reducedMotion.matches ? null : draw);
    scheduleReducedRedraws();
  }

  const observer = new ResizeObserver(resize);
  signal.addEventListener("abort", () => {
    clearRedrawTimers();
    observer.disconnect();
    renderer.setAnimationLoop(null);
    followers.forEach(({ eel, model, motion, pulse }) => {
      eel?.dispose();
      releaseEnemyModel(model, motion);
      pulse.material.dispose();
    });
    disposeTerrain();
    armorPickups?.dispose();
    armorBreak.dispose();
    contactGeometry.dispose();
    pulseGeometry.dispose();
    shadow.map?.dispose();
    shadow.dispose();
    canvas.remove();
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });
  canvas.addEventListener("webglcontextlost", onContextLost, { signal });
  host.addEventListener("click", (event) => {
    point(event);
    enragePack();
  }, { signal });
  host.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch" && !reducedMotion.matches) point(event);
  }, { signal });
  host.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      enragePack();
      return;
    }
    const step = {
      ArrowLeft: [-ARROW_STEP, 0], ArrowRight: [ARROW_STEP, 0],
      ArrowUp: [0, -ARROW_STEP], ArrowDown: [0, ARROW_STEP],
    }[event.key];
    if (!step) return;
    event.preventDefault();
    aim(
      target.x + RIGHT.x * step[0] + FORE.x * step[1],
      target.z + RIGHT.z * step[0] + FORE.z * step[1],
    );
  }, { signal });
  reducedMotion.addEventListener("change", animate, { signal });
  host.prepend(canvas);
  resize();
  observer.observe(host);
  animate();
  return true;
}
