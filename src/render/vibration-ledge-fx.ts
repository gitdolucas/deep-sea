import * as THREE from "three";
import { VIBRATION_LEDGE_FX, VIBRATION_RIPPLE, VIBRATION_TILE_SHAKE } from "./constants.js";
import { VIBRATION_PULSE } from "../game/combat-balance.js";
import { vibrationArrivalSec, vibrationElevationInRange } from "../game/vibration-pulses.js";
import { VIBRATION_RIPPLE_COLOR_GLSL, VIBRATION_RIPPLE_SHAPE_GLSL } from "./vibration-zone-ripples.js";

const { travelSec, echoDelaySec, startRadius, floorClearance } = VIBRATION_RIPPLE;
const relayTuning = VIBRATION_LEDGE_FX.relay;

const SURFACE_GLSL = /* glsl */ `
uniform float uLedgePulseAge;
uniform vec3 uLedgeEmitter;
uniform float uLedgeSourceHeight;
uniform float uLedgeBaseY;
uniform float uLedgeRise;
uniform float uLedgeFloorGap;
uniform vec4 uLedgeRelay;
varying vec3 vLedgeWorldPosition;

${VIBRATION_RIPPLE_SHAPE_GLSL}
${VIBRATION_RIPPLE_COLOR_GLSL}

vec4 ledgeRipple(float verticalDistance) {
  float floorDistance = verticalDistance / uLedgeRise * uLedgeFloorGap;
  if (floorDistance > ${VIBRATION_PULSE.verticalReach.toFixed(1)}) return vec4(0.0);
  vec2 offset = vLedgeWorldPosition.xz - uLedgeEmitter.xy;
  float distanceFromGong = length(offset);
  vec2 radial = offset / max(distanceFromGong, 0.001);
  vec4 result = vec4(0.0);
  for (int band = 0; band < 2; band++) {
    float echo = float(band);
    float travel = (uLedgePulseAge - floorDistance * ${VIBRATION_LEDGE_FX.climbSecPerTile} - echo * ${echoDelaySec}) / ${travelSec};
    if (travel <= 0.0 || travel >= 1.0) continue;
    float halfWidth = vibrationHalfWidth(travel, echo);
    float radius = vibrationRadius(radial, travel, echo, uLedgeEmitter.z, halfWidth);
    float across = 0.5 + (distanceFromGong - radius) / (2.0 * halfWidth);
    if (across <= 0.0 || across >= 1.0) continue;
    vec4 layer = vibrationColor(vLedgeWorldPosition.xz, radial, across, vibrationStrength(travel, echo));
    layer.a = min(0.6, layer.a * ${VIBRATION_LEDGE_FX.surfaceStrength});
    result.rgb += (1.0 - result.a) * layer.rgb * layer.a;
    result.a += (1.0 - result.a) * layer.a;
  }
  return vec4(result.rgb / max(result.a, 0.0001), result.a);
}

vec4 combineLedgeRipples(vec4 base, vec4 extra) {
  float alpha = base.a + extra.a * (1.0 - base.a);
  return vec4((base.rgb * base.a + extra.rgb * extra.a * (1.0 - base.a)) / max(alpha, 0.0001), alpha);
}

vec4 ledgeRelayOnTop() {
  float progress = (uLedgeRelay.z - ${relayTuning.climbSec}) / ${relayTuning.travelSec};
  if (progress <= 0.0 || progress >= 1.0) return vec4(0.0);
  vec2 offset = vLedgeWorldPosition.xz - uLedgeRelay.xy;
  float distance = length(offset);
  float radius = mix(0.06, ${relayTuning.reach}, progress);
  float across = 0.5 + (distance - radius) / (2.0 * ${relayTuning.halfWidth});
  if (across <= 0.0 || across >= 1.0) return vec4(0.0);
  vec4 ripple = vibrationColor(vLedgeWorldPosition.xz, offset / max(distance, 0.001), across,
    smoothstep(0.0, 0.08, progress) * (1.0 - smoothstep(0.65, 1.0, progress)));
  ripple.a = min(0.65, ripple.a * 1.7);
  return ripple;
}

vec4 ledgeRelayOnWall(float ledgeHeight) {
  float progress = uLedgeRelay.z / ${relayTuning.climbSec};
  if (progress <= 0.0 || progress >= 1.0) return vec4(0.0);
  float crest = mix(uLedgeRelay.w, 1.0, progress);
  float vertical = 1.0 - smoothstep(0.025, 0.095, abs(ledgeHeight - crest));
  float alongEdge = 1.0 - smoothstep(0.26, 0.62, abs(vLedgeWorldPosition.z - uLedgeRelay.y));
  float face = 1.0 - smoothstep(0.43, 0.58, abs(vLedgeWorldPosition.x - uLedgeRelay.x));
  float fade = smoothstep(0.0, 0.15, progress) * (1.0 - smoothstep(0.8, 1.0, progress));
  return vec4(0.78, 0.87, 0.91, vertical * alongEdge * face * fade * 0.65);
}
`;

const UPPER_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vLedgeWorldPosition;

void main() {
  vLedgeWorldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const UPPER_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
${SURFACE_GLSL}

void main() {
  gl_FragColor = combineLedgeRipples(ledgeRipple(uLedgeRise - uLedgeSourceHeight), ledgeRelayOnTop());
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      gl_FragColor.a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      gl_FragColor.a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
    #endif
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

type LedgeSurface = {
  nearX: number;
  lowZ: number;
  width: number;
  depth: number;
  lowerY: number;
  rise: number;
};

type SedimentParticle = {
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  color: THREE.Color;
  size: number;
  spin: number;
  start: number;
  lifetime: number;
};

export type LedgeRelay = { x: number; z: number; age: number; startHeight: number };

/** The gong crest follows the exposed rock and spends its range crossing the rise. */
export class VibrationLedgeFx {
  readonly upperDistance: number;
  readonly lowerDistance: number;
  private readonly age = { value: -1 };
  private readonly relay = { value: new THREE.Vector4(0, 0, -1, 0) };
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly upperCanReach: boolean;
  private readonly upperArrivalSec: number;
  private readonly upper: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly sediment: THREE.InstancedMesh<THREE.IcosahedronGeometry, THREE.MeshStandardMaterial>;
  private readonly particles: SedimentParticle[];
  private readonly dummy = new THREE.Object3D();

  constructor(root: THREE.Group, center: THREE.Vector3, radius: number, private readonly surface: LedgeSurface,
    sourceHeight: number, floorGap: number,
  ) {
    const sourceElevation = sourceHeight / surface.rise * floorGap;
    this.upperDistance = floorGap - sourceElevation;
    this.lowerDistance = sourceElevation;
    const nearest = Math.hypot(
      center.x - THREE.MathUtils.clamp(center.x, surface.nearX, surface.nearX + surface.width),
      center.z - THREE.MathUtils.clamp(center.z, surface.lowZ, surface.lowZ + surface.depth),
    );
    this.upperCanReach = nearest <= radius && vibrationElevationInRange(sourceElevation, floorGap);
    this.upperArrivalSec = vibrationArrivalSec(nearest, radius) + this.upperDistance * VIBRATION_LEDGE_FX.climbSecPerTile;
    this.uniforms = {
      uLedgePulseAge: this.age,
      uLedgeEmitter: { value: new THREE.Vector3(center.x, center.z, radius) },
      uLedgeSourceHeight: { value: sourceHeight },
      uLedgeBaseY: { value: surface.lowerY },
      uLedgeRise: { value: surface.rise },
      uLedgeFloorGap: { value: floorGap },
      uLedgeRelay: this.relay,
    };
    const material = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.uniforms },
      vertexShader: UPPER_VERTEX,
      fragmentShader: UPPER_FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.upper = new THREE.Mesh(new THREE.PlaneGeometry(surface.width, surface.depth), material);
    this.upper.name = "vibration_ledge_upper_ripples";
    this.upper.rotation.x = -Math.PI / 2;
    this.upper.position.set(
      surface.nearX + surface.width / 2,
      surface.lowerY + surface.rise + VIBRATION_TILE_SHAKE.amplitude + floorClearance,
      surface.lowZ + surface.depth / 2,
    );
    this.upper.renderOrder = 2;
    this.upper.visible = false;
    root.add(this.upper);

    const tuning = VIBRATION_LEDGE_FX.sediment;
    this.sediment = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }),
      tuning.count,
    );
    this.sediment.name = "vibration_ledge_falling_sediment";
    this.sediment.count = 0;
    this.sediment.frustumCulled = false;
    this.sediment.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sediment.raycast = () => {};
    root.add(this.sediment);

    this.particles = Array.from({ length: tuning.count }, (_, i) => {
      const zFraction = (i * 0.618034 + 0.37) % 1;
      const hFraction = (i * 0.754878 + 0.41) % 1;
      const sizeFraction = (i * 0.438579 + 0.21) % 1;
      const size = THREE.MathUtils.lerp(tuning.minSize, tuning.maxSize, sizeFraction);
      const h = surface.rise * THREE.MathUtils.lerp(0.18, 1, hFraction);
      const x = surface.nearX - tuning.faceClearance;
      const z = surface.lowZ + 0.12 + (surface.depth - 0.24) * zFraction;
      const distance = Math.hypot(x - center.x, z - center.z);
      const heightElevation = h / surface.rise * floorGap;
      const verticalDistance = Math.abs(heightElevation - sourceElevation);
      const arrival = Math.max(0, (distance - startRadius) / (radius - startRadius - 0.18)) * travelSec;
      const start = arrival + verticalDistance * VIBRATION_LEDGE_FX.climbSecPerTile + (i % 4 === 0 ? echoDelaySec : 0) + sizeFraction * 0.055;
      const downwardSpeed = 0.12 + sizeFraction * 0.18;
      const flight = (Math.sqrt(downwardSpeed ** 2 + 2 * tuning.gravity * h) - downwardSpeed) / tuning.gravity;
      return {
        origin: new THREE.Vector3(x, surface.lowerY + h, z),
        velocity: new THREE.Vector3(-0.18 - hFraction * 0.26, -downwardSpeed, (zFraction - 0.5) * 0.5),
        color: new THREE.Color(tuning.colors[i % tuning.colors.length]),
        size,
        spin: 5 + sizeFraction * 10,
        start,
        lifetime: distance <= radius && vibrationElevationInRange(sourceElevation, heightElevation)
          ? Math.max(0, Math.min(flight + 0.14, VIBRATION_PULSE.cycleSec - start - 0.01)) : 0,
      };
    });
  }

  /** Shade the actual rock faces so the wave follows the irregular geometry. */
  applyWallMaterial(material: THREE.Material): void {
    const compile = material.onBeforeCompile.bind(material);
    const cacheKey = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = "varying vec3 vLedgeWorldPosition;\n" + shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nvLedgeWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
      shader.fragmentShader = SURFACE_GLSL + shader.fragmentShader.replace(
        "#include <tonemapping_fragment>",
        `float ledgeHeight = clamp((vLedgeWorldPosition.y - uLedgeBaseY) / uLedgeRise, 0.0, 1.0);
         float verticalTravel = abs(ledgeHeight * uLedgeRise - uLedgeSourceHeight);
         vec4 wallRipple = combineLedgeRipples(ledgeRipple(verticalTravel), ledgeRelayOnWall(ledgeHeight));
         gl_FragColor.rgb = mix(gl_FragColor.rgb, wallRipple.rgb, wallRipple.a);
         #include <tonemapping_fragment>`,
      );
    };
    material.customProgramCacheKey = () => `${cacheKey()}|vibration-ledge-surface`;
    material.needsUpdate = true;
  }

  update(age: number, particlesEnabled = true, relay?: LedgeRelay): void {
    this.age.value = age;
    if (relay) this.relay.value.set(relay.x, relay.z, relay.age, relay.startHeight);
    else this.relay.value.z = -1;
    const directUpper = this.upperCanReach && age > this.upperArrivalSec &&
      age < travelSec + echoDelaySec + this.upperDistance * VIBRATION_LEDGE_FX.climbSecPerTile;
    const relayed = !!relay && relay.age > relayTuning.climbSec && relay.age < relayTuning.climbSec + relayTuning.travelSec;
    this.upper.visible = directUpper || relayed;
    const gravity = VIBRATION_LEDGE_FX.sediment.gravity;
    let count = 0;
    if (particlesEnabled) {
      for (const particle of this.particles) {
        const t = age - particle.start;
        if (t <= 0 || t >= particle.lifetime) continue;
        const scale = particle.size * (1 - THREE.MathUtils.smoothstep(t, particle.lifetime - 0.14, particle.lifetime));
        this.dummy.position.copy(particle.origin).addScaledVector(particle.velocity, t);
        this.dummy.position.y = Math.max(this.surface.lowerY + scale, this.dummy.position.y - 0.5 * gravity * t * t);
        this.dummy.rotation.set(t * particle.spin, t * particle.spin * 0.7, t * particle.spin * 1.3);
        this.dummy.scale.set(scale, scale * 0.78, scale * 1.15);
        this.dummy.updateMatrix();
        this.sediment.setMatrixAt(count, this.dummy.matrix);
        this.sediment.setColorAt(count++, particle.color);
      }
    }
    this.sediment.count = count;
    if (count > 0) {
      this.sediment.instanceMatrix.addUpdateRange(0, count * 16);
      this.sediment.instanceMatrix.needsUpdate = true;
      this.sediment.instanceColor!.needsUpdate = true;
    }
  }

  dispose(): void {
    this.upper.removeFromParent();
    this.upper.geometry.dispose();
    this.upper.material.dispose();
    this.sediment.removeFromParent();
    this.sediment.geometry.dispose();
    this.sediment.material.dispose();
    this.sediment.dispose();
  }
}
