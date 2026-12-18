import * as THREE from "three";
import type { MapDocument } from "../game/map-types.js";
import { MAP_TILE_SURFACE_Y, worldGroundGridSpan } from "./board.js";
import { VIBRATION_TILE_SHAKE } from "./constants.js";

/**
 * Water turbulence / seabed murk (world-tiled domain).
 * Based on GLSL Sandbox — David Hoskins; original water turbulence by joltz0r.
 */

/** Caustic layer floats this far above the highest vibrating cell top. */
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

/**
 * Horizontal translucent plane over the scene world ground grid (same span as `GridHelper` /
 * {@link worldGroundGridSpan}), above cell tops.
 * Caustics use world coordinates so the pattern tiles coherently as the camera pans.
 */
export function createSeabedOverlay(doc: MapDocument): SeabedOverlayResult {
  const span = worldGroundGridSpan(doc);
  const geo = new THREE.PlaneGeometry(span, span);
  const mat = new THREE.ShaderMaterial({
    // Built-in materials clone ShaderLib uniforms (incl. fog). ShaderMaterial does not — without
    // these, WebGLRenderer.refreshFogUniforms throws when scene.fog is set (fogColor undefined).
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uTiling: { value: 0.095 },
        /** Lower = more see-through (translucent water layer). */
        uOpacity: { value: 0.24 },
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
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = MAP_TILE_SURFACE_Y + VIBRATION_TILE_SHAKE.amplitude + CAUSTIC_PLANE_Y_OFFSET;
  mesh.renderOrder = 1;

  return { mesh, material: mat };
}
