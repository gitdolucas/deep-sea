import type { MapDocument } from "../../game/map-types.js";
import { terrainHeightAt, terrainSlopeAt } from "../../game/map-terrain.js";
import { MAP_METRES } from "./surface.js";

// Follow the northern climb. A cycle advances the length baked into the rig,
// measured along the slope rather than projected onto its horizontal axis.
export function stoneclawTrack(doc: MapDocument, stride: number) {
  const [width, depth] = doc.gridSize;
  const [x] = doc.spawnPoints.find((s) => s.id === "second_trench")!.position;
  const rise = terrainSlopeAt(doc.terrain, [x, 1])![1];
  const scaleZ = width / depth;
  const angle = Math.atan2(rise, scaleZ);
  const cycles = 8;
  const dz = (stride * width) / MAP_METRES / Math.hypot(scaleZ, rise);
  function at(cycle: number, out = { x: 0, y: 0, z: 0 }) {
    const z = 1.5 + (cycle - cycles / 2) * dz;
    out.x = x;
    out.y = terrainHeightAt(doc.terrain, [x, z]);
    out.z = z * scaleZ;
    return out;
  }
  return { at, angle, cycles, scaleZ };
}
