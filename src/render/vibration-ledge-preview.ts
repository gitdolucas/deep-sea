import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import wallUrl from "../../assets/map-tiles/terrain-kit/terrain-wall-straight.glb?url";
import { auraRadiusTiles } from "../game/combat-balance.js";
import type { MapDocument } from "../game/map-types.js";
import type { GridPos } from "../game/types.js";
import { vibrationArrivalSec, vibrationElevationInRange } from "../game/vibration-pulses.js";
import { buildMapBoard, MAP_TILE_SURFACE_Y } from "./board.js";
import { MAP_SAND_BORDER, VIBRATION_LEDGE_FX, VIBRATION_RIPPLE, VIBRATION_TILE_SHAKE } from "./constants.js";
import type { MapTileModels } from "./map-tile-models.js";
import { VibrationLedgeFx, type LedgeRelay } from "./vibration-ledge-fx.js";
import { dampedVibrationShake, sampleVibrationShake, vibrationPulseAge } from "./vibration-zone-ripples.js";

const WIDTH = 3;
const DEPTH = 5;

export type VibrationLedgeOptions = { height?: 1 | 2; sourceOnUpper?: boolean; floorGap?: 1 | 2 };

export function loadVibrationLedgeWall(): Promise<THREE.Group> {
  return new GLTFLoader().loadAsync(wallUrl).then((gltf) => gltf.scene);
}

/** A visual-only second floor for testing a gong beside the terrain kit's rock wall. */
export function createVibrationLedgePreview(
  center: THREE.Vector3,
  wallModel: THREE.Group,
  tileModels?: MapTileModels,
  options: VibrationLedgeOptions = {},
) {
  const root = new THREE.Group();
  root.name = "vibration_ledge_preview";
  const rise = options.height ?? 1;
  const floorGap = options.floorGap ?? 1;
  const nearX = center.x + 1.5;
  const lowZ = center.z - DEPTH / 2;
  const lowerY = MAP_TILE_SURFACE_Y;
  const radius = auraRadiusTiles("vibration_zone", 3);
  const gongPosition = new THREE.Vector3(options.sourceOnUpper ? nearX + 0.5 : center.x, options.sourceOnUpper ? rise : 0, center.z);
  const gongElevation = options.sourceOnUpper ? floorGap : 0;
  const fx = new VibrationLedgeFx(root, gongPosition, radius, { nearX, lowZ, lowerY, width: WIDTH, depth: DEPTH, rise }, gongPosition.y, floorGap);
  const upperReachable = vibrationElevationInRange(gongElevation, floorGap);
  const groundReachable = vibrationElevationInRange(gongElevation, 0);
  const upperDelaySec = fx.upperDistance * VIBRATION_LEDGE_FX.climbSecPerTile;
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const walls: { mesh: THREE.Group; base: THREE.Vector3; normal: THREE.Vector3; height: number }[] = [];
  let relayStart: { x: number; z: number; startHeight: number; elapsedSec: number } | undefined;
  const relayTuning = VIBRATION_LEDGE_FX.relay;

  // Cover the volume behind the rock faces up to just below the moving upper tiles.
  const backingHeight = rise - VIBRATION_TILE_SHAKE.amplitude - 0.04;
  const backing = new THREE.Mesh(
    new THREE.BoxGeometry(WIDTH, backingHeight, DEPTH),
    new THREE.MeshStandardMaterial({ color: MAP_SAND_BORDER.innerColor, roughness: 0.95 }),
  );
  backing.position.set(nearX + WIDTH / 2, lowerY + backingHeight / 2, lowZ + DEPTH / 2);
  root.add(backing);
  geometries.add(backing.geometry);
  materials.add(backing.material);

  wallModel.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    geometries.add(obj.geometry);
    for (const material of Array.isArray(obj.material) ? obj.material : [obj.material]) {
      if (materials.has(material)) continue;
      materials.add(material);
      fx.applyWallMaterial(material);
    }
  });

  function addWall(x: number, z: number, yaw: number, level: number): void {
    const wall = wallModel.clone(true);
    wall.name = "ledge_wall";
    wall.position.set(x, lowerY + level, z);
    wall.rotation.y = yaw;
    root.add(wall);
    walls.push({ mesh: wall, base: wall.position.clone(), normal: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), height: level + 0.5 });
  }

  for (let level = 0; level < rise; level++) {
    for (let z = 0; z < DEPTH; z++) {
      addWall(nearX, lowZ + z + 0.5, -Math.PI / 2, level);
      addWall(nearX + WIDTH, lowZ + z + 0.5, Math.PI / 2, level);
    }
    for (let x = 0; x < WIDTH; x++) {
      addWall(nearX + x + 0.5, lowZ, Math.PI, level);
      addWall(nearX + x + 0.5, lowZ + DEPTH, 0, level);
    }
  }

  const doc: MapDocument = {
    id: "vibration_ledge", name: "Vibration ledge", difficulty: "normal", gridSize: [WIDTH, DEPTH],
    castle: { position: [0, 0], size: [1, 1], hp: 1 },
    spawnPoints: [], paths: [], defenses: [], waves: [], decorations: [],
  };
  const upperBoard = buildMapBoard(doc, { tileModels });
  const floor = upperBoard.root;
  floor.name = "ledge_floor";
  floor.position.set(nearX + WIDTH / 2, rise, lowZ + DEPTH / 2);
  floor.getObjectByName("map_sand_border")!.visible = false;
  floor.getObjectByName("map_stone_border")!.visible = false;
  upperBoard.citadel.root.visible = false;
  root.add(floor);

  const edgeLane: readonly GridPos[] = [[nearX + 0.5, lowZ + 0.5], [nearX + 0.5, lowZ + DEPTH - 0.5]];
  const lowerLane: readonly GridPos[] = [[nearX - 1, lowZ + 0.5], [nearX - 1, lowZ + DEPTH - 0.5]];

  function relayEdgeStun(position: GridPos, elapsedSec: number): boolean {
    if (!upperReachable || fx.upperDistance === 0) return false;
    const cellX = Math.round(position[0] - floor.position.x) + floor.position.x;
    const cellZ = Math.round(position[1] - floor.position.z) + floor.position.z;
    if (cellX !== nearX + 0.5 || cellZ < lowZ || cellZ > lowZ + DEPTH) return false;
    const distance = Math.hypot(cellX - gongPosition.x, cellZ - gongPosition.z);
    if (distance > radius) return false;
    // The combat pulse can reach an eligible enemy horizontally before the visible crest finishes climbing.
    const arrival = vibrationArrivalSec(distance, radius);
    const pulseAge = vibrationPulseAge(elapsedSec);
    const echoAge = pulseAge - VIBRATION_RIPPLE.echoDelaySec;
    const waveAge = Math.abs(echoAge - arrival) < Math.abs(pulseAge - arrival) ? echoAge : pulseAge;
    if (waveAge >= arrival + upperDelaySec) return false;
    const faceDistance = Math.hypot(nearX - VIBRATION_LEDGE_FX.sediment.faceClearance - gongPosition.x, cellZ - gongPosition.z);
    const startHeight = THREE.MathUtils.clamp((waveAge - vibrationArrivalSec(faceDistance, radius)) /
      (floorGap * VIBRATION_LEDGE_FX.climbSecPerTile), 0, 0.95);
    relayStart = { x: nearX, z: cellZ, startHeight, elapsedSec };
    return true;
  }

  return {
    root,
    gongPosition,
    gongElevation,
    groundReachable,
    groundDelaySec: fx.lowerDistance * VIBRATION_LEDGE_FX.climbSecPerTile,
    edgeLane,
    lowerLane,
    edgeSurfaceY: lowerY + rise,
    edgeElevation: floorGap,
    relayEdgeStun,
    update(elapsedSec: number, motionEnabled = true) {
      const age = vibrationPulseAge(elapsedSec);
      let relay: LedgeRelay | undefined;
      if (relayStart) {
        const relayAge = elapsedSec - relayStart.elapsedSec;
        if (relayAge >= relayTuning.climbSec + relayTuning.travelSec + VIBRATION_TILE_SHAKE.durationSec) relayStart = undefined;
        else relay = { ...relayStart, age: relayAge };
      }
      fx.update(age, motionEnabled, relay);
      const pulseEnd = VIBRATION_RIPPLE.travelSec + VIBRATION_RIPPLE.echoDelaySec + VIBRATION_TILE_SHAKE.durationSec;
      const upperAge = age - upperDelaySec;
      const shaking = motionEnabled && upperReachable && upperAge > 0 && upperAge < pulseEnd;
      for (const wall of walls) {
        const distance = Math.hypot(wall.base.x + wall.normal.x * 0.2 - gongPosition.x,
          wall.base.z + wall.normal.z * 0.2 - gongPosition.z);
        const wallElevation = wall.height / rise * floorGap;
        const wallAge = age - Math.abs(wallElevation - gongElevation) * VIBRATION_LEDGE_FX.climbSecPerTile;
        const inReach = vibrationElevationInRange(gongElevation, wallElevation);
        const offset = motionEnabled && inReach ? sampleVibrationShake(wallAge, distance, radius) * VIBRATION_LEDGE_FX.wallShakeRatio : 0;
        wall.mesh.position.copy(wall.base).addScaledVector(wall.normal, offset);
      }
      upperBoard.updateTileShake(motionEnabled && (shaking || relay) ? (x, z) => {
        const worldX = x + floor.position.x;
        const worldZ = z + floor.position.z;
        const distance = Math.hypot(worldX - gongPosition.x, worldZ - gongPosition.z);
        const direct = upperReachable ? sampleVibrationShake(upperAge, distance, radius) : 0;
        if (!relay) return direct;
        const relayDistance = Math.hypot(worldX - relay.x, worldZ - relay.z);
        if (relayDistance > relayTuning.reach) return direct;
        const contactAge = relay.age - relayTuning.climbSec - relayDistance / relayTuning.reach * relayTuning.travelSec;
        const relayed = dampedVibrationShake(contactAge) * VIBRATION_TILE_SHAKE.amplitude;
        return THREE.MathUtils.clamp(direct + relayed, -VIBRATION_TILE_SHAKE.amplitude, VIBRATION_TILE_SHAKE.amplitude);
      } : undefined);
    },
    dispose() {
      root.removeFromParent();
      fx.dispose();
      upperBoard.disposeTileVisuals();
      upperBoard.citadel.dispose();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
