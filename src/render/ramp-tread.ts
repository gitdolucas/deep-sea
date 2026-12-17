import * as THREE from "three";
import { RAMP_CELL_BORDER_WIDTH } from "./constants.js";

// The ramp atlas has a sand patch above its shale and coral palette swatches.
const SAND_UV_INSET = 0.0166;
const SAND_UV_BOTTOM = 0.648;
const PALETTE_UV_START = 0.7;
const TILE_EDGE_EPSILON = 0.00001;
const BORDER_SHADE = 0.52;

export function createRampTreadMaterial(source: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const material = source.clone();
  material.vertexColors = true;
  material.customProgramCacheKey = () => "ramp-tread-border";
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", /* glsl */ `
      #include <color_fragment>
      #ifdef USE_MAP
        // Recover the cell coordinates from the sand patch in the ramp atlas.
        vec2 cell = (vMapUv - ${SAND_UV_INSET}) /
          vec2(1.0 - 2.0 * ${SAND_UV_INSET}, ${SAND_UV_BOTTOM} - ${SAND_UV_INSET});
        vec2 edge = min(cell, 1.0 - cell);
        float distanceToEdge = min(edge.x, edge.y);
        float feather = max(fwidth(distanceToEdge) * 0.5, 0.001);
        float border = 1.0 - smoothstep(${RAMP_CELL_BORDER_WIDTH} - feather, ${RAMP_CELL_BORDER_WIDTH} + feather, distanceToEdge);
        float sand = 1.0 - step(${PALETTE_UV_START}, vMapUv.y);
        diffuseColor.rgb *= mix(1.0, ${BORDER_SHADE}, border * sand);
      #endif
    `);
  };
  return material;
}

type RampVertex = {
  point: THREE.Vector3;
  normal: THREE.Vector3;
  uv: THREE.Vector2;
};

function clipAtTileEdge(
  polygon: RampVertex[],
  axis: "x" | "z",
  edge: number,
  direction: 1 | -1,
): RampVertex[] {
  const clipped: RampVertex[] = [];
  let previous = polygon.at(-1);
  if (!previous) return clipped;
  let previousDistance = direction * (previous.point[axis] - edge);
  for (const vertex of polygon) {
    const distance = direction * (vertex.point[axis] - edge);
    if (distance * previousDistance < 0) {
      const t = previousDistance / (previousDistance - distance);
      clipped.push({
        point: previous.point.clone().lerp(vertex.point, t),
        normal: previous.normal.clone().lerp(vertex.normal, t),
        uv: vertex.uv,
      });
    }
    if (distance >= 0) clipped.push(vertex);
    previous = vertex;
    previousDistance = distance;
  }
  return clipped;
}

/** Fit one sand swatch to each grid cell while keeping the authored ramp profile. */
export function tileRampTread(geometry: THREE.BufferGeometry, width: number, run: number): void {
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const uvs = geometry.getAttribute("uv");
  const indices = geometry.getIndex();
  const points: number[] = [];
  const outputNormals: number[] = [];
  const atlas: number[] = [];
  const colors: number[] = [];
  const halfWidth = width / 2;

  function append(vertex: RampVertex, u: number, v: number, shade: number): void {
    points.push(vertex.point.x, vertex.point.y, vertex.point.z);
    outputNormals.push(vertex.normal.x, vertex.normal.y, vertex.normal.z);
    atlas.push(u, v);
    colors.push(shade, shade, shade);
  }

  for (let i = 0; i < (indices?.count ?? positions.count); i += 3) {
    const triangle = [i, i + 1, i + 2].map((corner): RampVertex => {
      const index = indices?.getX(corner) ?? corner;
      return {
        point: new THREE.Vector3().fromBufferAttribute(positions, index),
        normal: new THREE.Vector3().fromBufferAttribute(normals, index),
        uv: new THREE.Vector2().fromBufferAttribute(uvs, index),
      };
    });
    if (triangle.some((vertex) => vertex.uv.y >= PALETTE_UV_START)) {
      for (const vertex of triangle) append(vertex, vertex.uv.x, vertex.uv.y, 1);
      continue;
    }

    const across = triangle.map(({ point }) => point.x + halfWidth);
    const uphill = triangle.map(({ point }) => -point.z);
    const firstColumn = Math.max(0, Math.floor(Math.min(...across) + TILE_EDGE_EPSILON));
    const lastColumn = Math.min(width - 1, Math.floor(Math.max(...across) - TILE_EDGE_EPSILON));
    const firstRow = Math.max(0, Math.floor(Math.min(...uphill) + TILE_EDGE_EPSILON));
    const lastRow = Math.min(run - 1, Math.floor(Math.max(...uphill) - TILE_EDGE_EPSILON));

    for (let column = firstColumn; column <= lastColumn; column++) {
      const left = column - halfWidth;
      const betweenSides = clipAtTileEdge(clipAtTileEdge(triangle, "x", left, 1), "x", left + 1, -1);
      for (let row = firstRow; row <= lastRow; row++) {
        const back = -row - 1;
        const tile = clipAtTileEdge(clipAtTileEdge(betweenSides, "z", back, 1), "z", back + 1, -1);
        const turned = (column + row) % 2 === 1;
        for (let corner = 1; corner + 1 < tile.length; corner++) {
          for (const vertex of [tile[0]!, tile[corner]!, tile[corner + 1]!]) {
            const x = vertex.point.x - left;
            const z = vertex.point.z - back;
            const u = THREE.MathUtils.lerp(SAND_UV_INSET, 1 - SAND_UV_INSET, turned ? 1 - z : x);
            const v = THREE.MathUtils.lerp(SAND_UV_INSET, SAND_UV_BOTTOM, turned ? x : z);
            append(vertex, u, v, turned ? 0.78 : 1);
          }
        }
      }
    }
  }

  geometry.setIndex(null);
  geometry.clearGroups();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(outputNormals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(atlas, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
}
