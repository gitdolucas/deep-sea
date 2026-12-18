import * as THREE from "three";
import { defenseCoverageAt, defenseEngagementRadius } from "../game/defense-coverage.js";
import { planCannonTrajectory } from "../game/cannon-trajectory.js";
import { arcSpineChainSearchRadius, arcSpineMaxEnemiesPerDischarge, DefenseController } from "../game/defense-controller.js";
import type { EnemyController } from "../game/enemy-controller.js";
import { TargetingSystem, type TargetingContext } from "../game/targeting-system.js";
import { terrainHeightAt } from "../game/map-terrain.js";
import type { MapDocument } from "../game/map-types.js";
import type { DefenseLevel, DefenseSnapshot, DefenseTypeKey, GridPos } from "../game/types.js";
import { MAP_TILE_SURFACE_Y, worldFromGrid } from "./board.js";
import { COLORS } from "./constants.js";
import { buildVibrationWaveSurface } from "./vibration-zone-terrain.js";

const SAMPLE_STEP = 0.2;
const STRIP_HALF_WIDTH = 0.16;
const STRIP_LIFT = 0.075;
const OUTLINE_HALF_WIDTH = 0.035;
const ARC_BEAM_Y = 0.6;
const ARC_HOP_VERTICES = (arcSpineMaxEnemiesPerDischarge(3) - 1) * 2;

/** Preview of the blocked jumps that would otherwise be chosen from the current enemies. */
export class ArcBlockedHopsPreview {
  private readonly geometry = new THREE.BufferGeometry();
  private readonly positions = new THREE.BufferAttribute(new Float32Array(ARC_HOP_VERTICES * 3), 3)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly distances = new THREE.BufferAttribute(new Float32Array(ARC_HOP_VERTICES), 1)
    .setUsage(THREE.DynamicDrawUsage);
  private readonly material = new THREE.LineDashedMaterial({
    color: COLORS.rangePreviewBlocked, dashSize: 0.19, gapSize: 0.12, depthTest: false, depthWrite: false, fog: false,
  });
  private readonly lines = new THREE.LineSegments(this.geometry, this.material);

  constructor(scene: THREE.Scene, private readonly doc: MapDocument) {
    this.geometry.setAttribute("position", this.positions);
    this.geometry.setAttribute("lineDistance", this.distances);
    this.lines.name = "arc-spine-blocked-hops";
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 9;
    this.lines.visible = false;
    scene.add(this.lines);
  }

  update(snap: DefenseSnapshot | undefined, enemies: ReadonlyMap<string, EnemyController>): void {
    this.lines.visible = false;
    if (snap?.type !== "arc_spine" || enemies.size < 2) return;
    const defense = new DefenseController(snap);
    const targeting: TargetingContext = { castlePosition: this.doc.castle.position, terrain: this.doc.terrain };
    const living = [...enemies.values()].filter((enemy) => enemy.isAlive());
    const primary = TargetingSystem.selectTarget(defense, living, snap.targetMode, {
      maxAttackRangeTiles: defenseEngagementRadius(snap.type, snap.level),
    }, targeting);
    if (!primary) return;

    const refs = living.map((enemy) => ({ id: enemy.id, position: enemy.getGridPosition(), alive: true }));
    let vertex = 0;
    defense.computeArcChainHits(primary.id, refs, targeting.terrain, (from, to) => {
      const start = worldFromGrid(...from, this.doc, ARC_BEAM_Y);
      const end = worldFromGrid(...to, this.doc, ARC_BEAM_Y);
      this.positions.setXYZ(vertex, start.x, start.y, start.z);
      this.distances.setX(vertex++, 0);
      this.positions.setXYZ(vertex, end.x, end.y, end.z);
      this.distances.setX(vertex++, start.distanceTo(end));
    });
    if (vertex === 0) return;

    this.geometry.setDrawRange(0, vertex);
    this.positions.needsUpdate = true;
    this.distances.needsUpdate = true;
    this.lines.visible = true;
  }

  dispose(): void {
    this.lines.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

function makeTerrainRangeOutline(
  doc: MapDocument, from: GridPos, radius: number, color: number, emphasized: boolean,
): THREE.Mesh {
  const width = emphasized ? OUTLINE_HALF_WIDTH * 2 : OUTLINE_HALF_WIDTH;
  const geometry = new THREE.RingGeometry(Math.max(0, radius - width), radius + width, 96);
  geometry.rotateX(-Math.PI / 2);
  const centerHeight = terrainHeightAt(doc.terrain, from);
  const positions = geometry.getAttribute("position");
  for (let i = 0; i < positions.count; i++) {
    const x = from[0] + positions.getX(i);
    const z = from[1] + positions.getZ(i);
    positions.setY(i, terrainHeightAt(doc.terrain, [x, z]) - centerHeight);
  }
  const material = new THREE.MeshBasicMaterial({
    color, opacity: emphasized ? 0.85 : 0.28, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "terrain-range-outline";
  mesh.renderOrder = 7;
  return mesh;
}

export function addRouteCoverage(
  group: THREE.Group,
  doc: MapDocument,
  type: DefenseTypeKey,
  level: DefenseLevel,
  from: GridPos,
  previewY: number,
  emphasized: boolean,
  showOutlines = true,
): void {
  const origin = worldFromGrid(...from, doc, previewY);
  const radius = defenseEngagementRadius(type, level);
  if (showOutlines) {
    if (type === "vibration_zone" && doc.terrain?.length) {
      const { geometry } = buildVibrationWaveSurface(doc.terrain, from, radius, false);
      geometry.translate(0, -origin.y, 0);
      const material = new THREE.MeshBasicMaterial({
        color: COLORS.rangePreviewPrimary, opacity: emphasized ? 0.22 : 0.14,
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      const surface = new THREE.Mesh(geometry, material);
      surface.name = "vibration-terrain-coverage";
      surface.renderOrder = 7;
      group.add(surface);
    }
    group.add(makeTerrainRangeOutline(doc, from, radius, COLORS.rangePreviewPrimary, emphasized));
    if (type === "arc_spine") {
      group.add(makeTerrainRangeOutline(doc, from, arcSpineChainSearchRadius(level), COLORS.rangePreviewChain, emphasized));
    }
  }
  const vertices = { covered: [] as number[], blocked: [] as number[] };
  const seen = new Set<string>();

  function writeVertex(list: number[], x: number, z: number): void {
    const p = worldFromGrid(x, z, doc, MAP_TILE_SURFACE_Y + STRIP_LIFT).sub(origin);
    list.push(p.x, p.y, p.z);
  }

  for (const { waypoints } of doc.paths) {
    for (let i = 1; i < waypoints.length; i++) {
      const [ax, az] = waypoints[i - 1]!;
      const [bx, bz] = waypoints[i]!;
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (!length) continue;
      const steps = Math.ceil(length / SAMPLE_STEP);
      const edgeX = -dz / length * STRIP_HALF_WIDTH;
      const edgeZ = dx / length * STRIP_HALF_WIDTH;
      for (let step = 0; step < steps; step++) {
        const middle = (step + 0.5) / steps;
        const sample: GridPos = [ax + middle * dx, az + middle * dz];
        const key = `${sample[0].toFixed(4)},${sample[1].toFixed(4)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const coverage = defenseCoverageAt(type, from, sample, radius, doc.terrain);
        if (coverage === "out-of-range") continue;
        const blockedArc = type === "current_cannon" && planCannonTrajectory(from, sample, level, doc.terrain).terrainImpact;

        const list = vertices[blockedArc ? "blocked" : coverage];
        const x0 = ax + dx * step / steps;
        const z0 = az + dz * step / steps;
        const x1 = ax + dx * (step + 1) / steps;
        const z1 = az + dz * (step + 1) / steps;
        writeVertex(list, x0 + edgeX, z0 + edgeZ);
        writeVertex(list, x1 + edgeX, z1 + edgeZ);
        writeVertex(list, x1 - edgeX, z1 - edgeZ);
        writeVertex(list, x0 + edgeX, z0 + edgeZ);
        writeVertex(list, x1 - edgeX, z1 - edgeZ);
        writeVertex(list, x0 - edgeX, z0 - edgeZ);
      }
    }
  }

  for (const coverage of ["covered", "blocked"] as const) {
    if (!vertices[coverage].length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices[coverage], 3));
    const material = new THREE.MeshBasicMaterial({
      color: coverage === "covered" ? COLORS.rangePreviewPrimary : COLORS.rangePreviewBlocked,
      opacity: emphasized ? 0.88 : 0.72,
      fog: false,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const strip = new THREE.Mesh(geometry, material);
    strip.name = `route-coverage-${coverage}`;
    strip.renderOrder = 8;
    group.add(strip);
  }
}
