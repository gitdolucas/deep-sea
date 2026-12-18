import * as THREE from "three";
import { regionHeightAt, terrainHeightBounds, terrainRegionAt } from "../game/map-terrain.js";
import type { MapDocument, TerrainRegion } from "../game/map-types.js";
import { MAP_TILE_SURFACE_Y, mapGridOrigin, worldGroundGridSpan } from "./board.js";
import { MAP_STONE_BORDER_WIDTH, VIBRATION_TILE_SHAKE, campaignAtmosphereFor } from "./constants.js";

/**
 * Water turbulence / seabed murk (world-tiled domain).
 * Based on GLSL Sandbox — David Hoskins; original water turbulence by joltz0r.
 */

/** Top surface of {@link buildMapBoard} cell boxes (`CELL_BOX` height). */

/** Caustic layer floats this far above the cell tops (translucent “water sheet”). */
const CAUSTIC_PLANE_Y_OFFSET = 0.05;

const VERT = `
#include <common>
#include <fog_pars_vertex>

varying vec2 vWorldXZ;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldXZ = worldPos.xz;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = `
#define TAU 6.28318530718
#define MAX_ITER 5

#include <common>
#include <fog_pars_fragment>

uniform float uTime;
uniform float uTiling;
uniform float uOpacity;

varying vec2 vWorldXZ;

#ifdef PERIMETER_MIST
uniform vec2 uHalfStoneBorder;
uniform vec3 uMistColor;
uniform float uMistIntensity;

float mistHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float mistNoise(vec2 p) {
  vec2 cell = floor(p);
  vec2 offset = fract(p);
  vec2 weight = offset * offset * (3.0 - 2.0 * offset);
  return mix(
    mix(mistHash(cell), mistHash(cell + vec2(1.0, 0.0)), weight.x),
    mix(mistHash(cell + vec2(0.0, 1.0)), mistHash(cell + vec2(1.0)), weight.x),
    weight.y
  );
}
#endif

void main() {
  float time = uTime * 0.5 + 23.0;
  vec2 uv = vWorldXZ * uTiling;
  vec2 p = mod(uv * TAU, TAU) - 250.0;
  vec2 i = vec2(p);
  float c = 1.0;
  float inten = 0.005;

  for (int n = 0; n < MAX_ITER; n++) {
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(
      cos(t - i.x) + sin(t + i.y),
      sin(t - i.y) + cos(t + i.x)
    );
    c += 1.0 / length(vec2(
      p.x / (sin(i.x + t) / inten),
      p.y / (cos(i.y + t) / inten)
    ));
  }
  c /= float(MAX_ITER);
  c = 1.17 - pow(c, 1.4);
  vec3 colour = vec3(pow(abs(c), 8.0));
  colour = clamp(colour + vec3(0.0, 0.35, 0.5), 0.0, 1.0);
  // Slightly mute so coral/path tiles stay readable under the blend.
  colour *= vec3(0.9, 0.94, 0.98);
  // ~50% less bright for a subtler water layer.
  colour *= 0.5;

  gl_FragColor = vec4(colour, uOpacity);
  #ifdef PERIMETER_MIST
    // Build up mist outside the stone rim in world space.
    float outside = length(max(abs(vWorldXZ) - uHalfStoneBorder, 0.0));
    vec2 drift = vWorldXZ * 0.16 + uTime * vec2(0.036, -0.022);
    float billows = 0.70 * mistNoise(drift) + 0.30 * mistNoise(2.1 * drift + 7.0);
    float mist = smoothstep(0.1, 4.5, outside) * mix(0.38, 0.9, billows) * uMistIntensity;
    float caustics = uOpacity * (1.0 - mist);
    gl_FragColor = vec4((colour * caustics + uMistColor * mist) / (caustics + mist), caustics + mist);
  #endif

  // Scene fog (same as mesh materials): tint + drop alpha so caustics vanish in the distance.
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    #else
      float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
    gl_FragColor.a *= 1.0 - fogFactor;
  #endif
}
`;

export type SeabedOverlayResult = {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
};

function trenchCausticSurface(doc: MapDocument, span: number): THREE.BufferGeometry {
  const [width, depth] = doc.gridSize;
  const { x: ox, z: oz } = mapGridOrigin(doc);
  const positions: number[] = [];
  function surface(x0: number, z0: number, x1: number, z1: number, region?: TerrainRegion): void {
    const corner = (x: number, z: number) =>
      [x, region ? regionHeightAt(region, x + ox, z + oz) : 0, z];
    const a = corner(x0, z0);
    const b = corner(x0, z1);
    const c = corner(x1, z1);
    const d = corner(x1, z0);
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  }

  const outer = span / 2;
  const innerX = width / 2;
  const innerZ = depth / 2;
  surface(-outer, -outer, outer, -innerZ);
  surface(-outer, innerZ, outer, outer);
  surface(-outer, -innerZ, -innerX, innerZ);
  surface(innerX, -innerZ, outer, innerZ);
  for (let x = 0; x < width; x++) {
    for (let z = 0; z < depth; z++) {
      surface(x - ox - 0.5, z - oz - 0.5, x - ox + 0.5, z - oz + 0.5, terrainRegionAt(doc.terrain, [x, z]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

/** Caustics follow the surface in sunken terrain and use world coordinates as the camera pans. */
export function createSeabedOverlay(doc: MapDocument): SeabedOverlayResult {
  const atmosphere = campaignAtmosphereFor(doc.difficulty);
  const span = worldGroundGridSpan(doc);
  const geo = terrainHeightBounds(doc.terrain).min < 0
    ? trenchCausticSurface(doc, span)
    : new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    defines: atmosphere ? { PERIMETER_MIST: 1 } : {},
    // Built-in materials clone ShaderLib uniforms (incl. fog). ShaderMaterial does not — without
    // these, WebGLRenderer.refreshFogUniforms throws when scene.fog is set (fogColor undefined).
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uTiling: { value: 0.095 },
        /** Lower = more see-through (translucent water layer). */
        uOpacity: { value: atmosphere?.causticOpacity ?? 0.24 },
        ...(atmosphere && {
          // The overlay blends directly in output color space.
          uMistColor: { value: new THREE.Color(atmosphere.mistColor).convertLinearToSRGB() },
          uMistIntensity: { value: atmosphere.mistIntensity },
          uHalfStoneBorder: {
            value: new THREE.Vector2(...doc.gridSize).multiplyScalar(0.5).addScalar(MAP_STONE_BORDER_WIDTH),
          },
        }),
      },
    ]),
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    fog: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = "SeabedOverlay";
  mesh.position.y = MAP_TILE_SURFACE_Y + VIBRATION_TILE_SHAKE.amplitude + CAUSTIC_PLANE_Y_OFFSET;
  mesh.renderOrder = 1;

  return { mesh, material: mat };
}
