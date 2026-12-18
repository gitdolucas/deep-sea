import * as THREE from "three";
import type { MapDocument } from "../game/map-types.js";
import { gridCellKey } from "../game/path-cells.js";
import { MAP_BOARD_BORDER_WIDTH, MAP_SAND_BORDER, MAP_STONE_BORDER_WIDTH, campaignAtmosphereFor } from "./constants.js";

const VERTEX_SHADER = `
#include <common>
#include <fog_pars_vertex>

varying vec2 vGround;

void main() {
  vGround = position.xy;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT_SHADER = `
#include <common>
#include <fog_pars_fragment>

uniform vec2 uHalfStoneBorder;
uniform float uBands;
uniform float uBandWidth;
uniform vec3 uInnerSand;
uniform vec3 uOuterSand;
varying vec2 vGround;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float valueNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  vec2 blend = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), blend.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0)), blend.x),
    blend.y
  );
}

void main() {
  // Start the bands outside the stone row, with sand underneath its seams.
  float distanceInBands = length(max(abs(vGround) - uHalfStoneBorder, 0.0)) / uBandWidth;
  vec2 bandSpace = vGround / uBandWidth;
  float dunes = valueNoise(bandSpace * 0.61);
  float ripples = valueNoise(bandSpace * 1.8);
  float warp = (dunes - 0.5) * 0.65 + (ripples - 0.5) * 0.14;
  float bandDistance = min(distanceInBands + warp * smoothstep(0.0, 1.0, distanceInBands), uBands - 0.001);

  float band = floor(bandDistance);
  float ridge = smoothstep(0.0, 0.18, fract(bandDistance));
  float grain = valueNoise(vGround * vec2(17.0, 22.0)) - 0.5;
  grain *= 1.0 - smoothstep(0.02, 0.10, length(fwidth(vGround)));
  vec3 sand = mix(uInnerSand, uOuterSand, band / (uBands - 1.0));
  sand *= 0.68 + 0.32 * ridge + 0.24 * dunes + 0.15 * grain;

  float alpha = 1.0 - smoothstep(uBands - 0.62, uBands, distanceInBands + 0.24 * ripples);
  if (alpha <= 0.0) discard;
  gl_FragColor = vec4(sand, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

function rectangle(x: number, z: number): THREE.Vector2[] {
  return [
    new THREE.Vector2(-x, -z), new THREE.Vector2(x, -z),
    new THREE.Vector2(x, z), new THREE.Vector2(-x, z),
  ];
}

/** A single decorative mesh around the playable footprint, shared by all 3D boards. */
export function createMapSandBorder(doc: MapDocument, y: number) {
  const [width, depth] = doc.gridSize;
  const atmosphere = campaignAtmosphereFor(doc.difficulty);
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const border = MAP_BOARD_BORDER_WIDTH;
  const shape = new THREE.Shape(rectangle(halfWidth + border, halfDepth + border));
  shape.holes.push(new THREE.Path(rectangle(halfWidth, halfDepth)));

  const geometry = new THREE.ShapeGeometry(shape);
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uHalfStoneBorder: { value: new THREE.Vector2(halfWidth + MAP_STONE_BORDER_WIDTH, halfDepth + MAP_STONE_BORDER_WIDTH) },
        uBands: { value: MAP_SAND_BORDER.bands },
        uBandWidth: { value: MAP_SAND_BORDER.bandWidth },
        uInnerSand: { value: new THREE.Color(atmosphere?.innerSand ?? MAP_SAND_BORDER.innerColor) },
        uOuterSand: { value: new THREE.Color(atmosphere?.outerSand ?? MAP_SAND_BORDER.outerColor) },
      },
    ]),
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    fog: true,
    transparent: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "map_sand_border";
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.raycast = () => {};
  return mesh;
}

/** Continuous sediment below the animated tiles, with openings for the spawn shafts. */
export function createMapSandFoundation(doc: MapDocument, y: number, material: THREE.ShaderMaterial) {
  const [width, depth] = doc.gridSize;
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const holes = new Set(doc.spawnPoints.map(({ position: [gx, gz] }) => gridCellKey(gx, gz)));
  const vertices: number[] = [];
  for (let gx = 0; gx < width; gx++) {
    for (let gz = 0; gz < depth; gz++) {
      if (holes.has(gridCellKey(gx, gz))) continue;
      const x0 = gx - halfWidth, x1 = x0 + 1;
      const y1 = halfDepth - gz, y0 = y1 - 1;
      vertices.push(x0, y0, 0, x1, y0, 0, x1, y1, 0,
        x0, y0, 0, x1, y1, 0, x0, y1, 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "map_sand_foundation";
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  mesh.raycast = () => {};
  return mesh;
}
