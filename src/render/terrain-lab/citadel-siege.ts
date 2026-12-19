import { CastleController } from "../../game/castle-controller.js";
import { mutations, type Mutation, type Species } from "./mob-mutations.js";
import type { MapDocument, PathDefinition } from "../../game/map-types.js";
import type { GridPos } from "../../game/types.js";

// Only the last few tiles of the three Drowned Terrace channels fan out.
// Coordinates in the demo map use the same top-left convention as the campaign.
export function siegeTerrace(source: MapDocument): MapDocument {
  const [cx, cz] = source.castle.position;
  const paths: PathDefinition[] = [];
  function branch(sourceIndex: number, ...tail: GridPos[]) {
    const path = source.paths[sourceIndex];
    paths.push({
      id: paths.some((p) => p.id === path.id)
        ? path.id + "-" + paths.length
        : path.id,
      waypoints: [
        ...path.waypoints.slice(0, sourceIndex === 2 ? -2 : -1),
        ...tail.map(([x, z]): GridPos => [cx + x, cz + z]),
      ],
    });
  }
  branch(0, [-1, 0]);
  branch(0, [-2, 0], [-2, 1], [-1, 1]);
  branch(0, [-2, 0], [-2, 2], [0, 2], [0, 1]);
  branch(1, [0, -2], [-1, -2], [-1, -1]);
  branch(1, [0, -1]);
  branch(1, [0, -2], [1, -2], [1, -1]);
  branch(2, [2, 0], [1, 0]);
  branch(2, [1, 1]);
  return {
    ...source,
    waves: source.waves.map((wave) => ({
      ...wave,
      isBoss: false,
      groups: wave.groups.filter(
        (g) => g.enemyType === "stoneclaw" || g.enemyType === "razoreel",
      ),
    })),
    castle: { ...source.castle, position: [cx - 1, cz - 1], size: [3, 3] },
    paths,
    spawnPoints: source.spawnPoints.map((p) => ({
      ...p,
      pathIds: paths
        .filter(
          (r) =>
            r.waypoints[0][0] === p.position[0] &&
            r.waypoints[0][1] === p.position[1],
        )
        .map((r) => r.id),
    })),
    // Keep tall kelp out of the gate sightline and vents off the new approaches.
    decorations: source.decorations
      .map((d) =>
        d.type === "kelp_cluster" &&
        d.position[0] === 12.5 &&
        d.position[2] >= 17
          ? {
              ...d,
              position: [
                d.position[0] + 2,
                d.position[1],
                d.position[2],
              ] as const,
            }
          : d,
      )
      .filter(
        (d) =>
          Math.max(
            Math.abs(Math.floor(d.position[0]) - cx),
            Math.abs(Math.floor(d.position[2]) - cz),
          ) > 2,
      ),
  };
}

export function siege(doc: MapDocument) {
  if (doc.castle.size[0] !== 3 || doc.castle.size[1] !== 3) return;
  const [left, top] = doc.castle.position,
    scale = doc.gridSize[0] / doc.gridSize[1];
  const cells = doc.paths.map(({ waypoints }) => {
    const [x, z] = waypoints.at(-1)!,
      [px, pz] = waypoints.at(-2)!;
    const nx = Math.sign(px - x),
      nz = Math.sign(pz - z);
    if (
      Math.max(Math.abs(x - left - 1), Math.abs(z - top - 1)) !== 1 ||
      nx * (x - left - 1) + nz * (z - top - 1) !== 1
    )
      throw Error("Invalid citadel approach");
    return {
      x,
      z,
      nx,
      nz,
      stop: 0.5 * (nz ? scale : 1),
      hits: 0,
      last: -Infinity,
      impactX: 0,
      impactZ: 0,
      impactY: 0,
    };
  });
  type Walker = {
    x: number;
    z: number;
    radius: number;
  };
  function closeGap(t: Walker, step: number) {
    // Steer to the nearest accessible face rather than into the strip
    // between two approach corridors.
    let dx = 0,
      dz = 0,
      best = Infinity;
    for (const c of cells) {
      const x = c.x + c.nx * 0.5 - t.x,
        z = (c.z + c.nz * 0.5) * scale - t.z;
      const d = x * x + z * z;
      if (d < best) {
        dx = x;
        dz = z;
        best = d;
      }
    }
    // Distribute the queue along the wall instead of funnelling it
    // through a single point in the middle of the sector.
    if (Math.abs(dx) < 0.34 && Math.abs(dz) > 0.34) dx = 0;
    if (Math.abs(dz) < 0.34 && Math.abs(dx) > 0.34) dz = 0;
    const f = step / (Math.hypot(dx, dz) || 1);
    t.x += dx * f;
    t.z += dz * f;
  }
  function constrain(t: Walker) {
    const u = t.x - left - 1,
      v = t.z - (top + 1) * scale;
    const dx = Math.abs(u) - 1.5 - t.radius,
      dz = Math.abs(v) - 1.5 * scale - t.radius;
    if (dx >= 0 || dz >= 0) return;
    if (dx > dz) t.x -= Math.sign(u) * dx;
    else t.z -= Math.sign(v) * dz;
  }
  // Attack the wall actually within claw reach. A crowded branch can
  // divert a walker onto an adjacent sector before its own route ends.
  function contact(t: Walker) {
    const u = t.x - left - 1,
      v = t.z / scale - top - 1;
    const dx = Math.abs(u) - 1.5,
      dz = (Math.abs(v) - 1.5) * scale;
    if (Math.max(dx, dz) > t.radius + 0.03) return -1;
    const x = Math.round(Math.max(-1, Math.min(1, u))) + left + 1;
    const z = Math.round(Math.max(-1, Math.min(1, v))) + top + 1;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.x === x && c.z === z) return i;
    }
    return -1;
  }
  // A continuous horde can bring dozens of leaks per second.
  const maxHp = doc.castle.hp * 100;
  let hull = new CastleController(maxHp);
  const stats = { stoneclaw: 0, razoreel: 0, damage: 0, breaches: 0 };
  function reset() {
    hull = new CastleController(maxHp);
    for (const cell of cells) {
      cell.hits = 0;
      cell.last = -Infinity;
    }
    stats.stoneclaw = stats.razoreel = stats.damage = stats.breaches = 0;
  }
  function strike(
    lane: number,
    type: Species,
    time: number,
    x: number,
    z: number,
    mutation: Mutation = mutations[0],
  ) {
    const cell = cells[lane];
    const damage = mutation.damage[type];
    if (hull.isDestroyed()) hull = new CastleController(maxHp);
    stats.damage += Math.min(hull.getCurrentHp(), damage);
    hull.applyDamage(damage);
    if (hull.isDestroyed()) stats.breaches++;
    stats[type]++;
    cell.hits++;
    cell.last = time;
    cell.impactX = cell.x + Math.max(-0.5, Math.min(0.5, x - cell.x));
    cell.impactZ =
      (cell.z + Math.max(-0.5, Math.min(0.5, z / scale - cell.z))) * scale;
    cell.impactY =
      type === "razoreel" ? mutation.swimHeight : 0.05 * mutation.size;
  }
  return {
    cells,
    closeGap,
    constrain,
    contact,
    stats,
    strike,
    reset,
    maxHp,
    get hp() {
      return hull.getCurrentHp();
    },
  };
}
export type Siege = NonNullable<ReturnType<typeof siege>>;
