import * as THREE from "three";
import { Sky } from "three/addons/objects/Sky.js";
import { Water } from "three/addons/objects/Water.js";
import { LORE_WATER_LEVEL, LORE_WAVE_START } from "./lore-intro-timeline.js";

const SUN_DIRECTION = new THREE.Vector3(.166, .167, -.972).normalize();
const SURFACE_SIZE = 3200;
const NORMAL_MAP_SIZE = 128;

const OIL_SLICK = /* glsl */ `
float oilSlick(vec2 position, float time) {
  vec2 p = position - vec2(4., -29.);
  p.y += .24 * p.x + 2.6 * sin(p.x * .14 + time * .36);
  vec2 stretched = p / vec2(21., 6.2);
  float edge = length(stretched) + .13 * sin(p.x * .9 + p.y * .75) * sin(p.y * .53);
  return 1. - smoothstep(.62, 1.08, edge);
}
`;

const SKY_VERTEX = /* glsl */ `
varying vec3 vDirection;

void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;

const SKY_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uSurface;
uniform float uWaterLevel;
uniform float uOpacity;
uniform vec3 uSun;
uniform vec3 uFog;
varying vec3 vDirection;

${OIL_SLICK}

vec2 waveSlope(vec2 p, float t) {
  vec2 first = vec2(.57, .82);
  vec2 second = vec2(-.24, .97);
  vec2 third = vec2(.94, .34);
  return first * cos(dot(p, first) * 1.1 - t * 1.55) * .065
       + second * cos(dot(p, second) * 2.5 - t * 2.1) * .045
       + third * cos(dot(p, third) * 4.1 + t * 2.4) * .027;
}

vec3 daylight(vec3 ray) {
  float horizon = exp(-max(0., ray.y) * 6.);
  float angle = max(0., dot(ray, uSun));
  vec3 sky = mix(vec3(.064, .29, .54), vec3(.47, .71, .79), horizon);
  sky += vec3(.96, .54, .22) * pow(angle, 21.) * .42;
  sky += vec3(1., .88, .55) * pow(angle, 145.) * .55;
  return mix(sky, vec3(1., .95, .74) * 1.7, smoothstep(.99895, .99945, angle));
}

vec3 belowSurface(vec3 ray, float depth) {
  if (ray.y <= .015) return uFog;
  vec2 p = cameraPosition.xz + ray.xz * (depth / ray.y);
  vec2 slope = waveSlope(p, uTime);
  vec3 refracted = normalize(ray + vec3(slope.x, 0., slope.y) * .9);
  float light = pow(max(0., dot(uSun, refracted)), 9.);
  float window = smoothstep(.015, .48, ray.y);
  float shimmer = .5 + .5 * sin(8. * (slope.x + slope.y) + 1.5 * p.x);
  vec3 water = mix(vec3(.013, .17, .23), vec3(.22, .75, .66), light);
  water += vec3(.3, .52, .33) * light * shimmer * .22;
  return mix(uFog, water, window * exp(-depth * .023) * uSurface);
}

vec3 aboveSurface(vec3 ray, float height) {
  if (ray.y >= 0.) return daylight(ray);
  float distanceToWater = height / max(.001, -ray.y);
  vec2 p = cameraPosition.xz + ray.xz * distanceToWater;
  vec2 slope = waveSlope(p, uTime);
  vec3 normal = normalize(vec3(slope.x, 1., slope.y));
  vec3 reflected = reflect(ray, normal);
  float fresnel = .21 + .7 * pow(1. - clamp(dot(-ray, normal), 0., 1.), 4.);
  float glare = pow(max(0., dot(reflected, uSun)), 180.);
  float ripples = .5 + .5 * sin(dot(slope, vec2(16., 9.)));
  vec3 water = mix(vec3(.009, .17, .23), vec3(.035, .33, .39), ripples);
  float slick = oilSlick(p, uTime);
  vec3 sheen = mix(vec3(.025, .024, .044), vec3(.12, .07, .145),
    .5 + .5 * sin(p.x * .48 + p.y * 1.7 + ripples));
  vec3 color = mix(water, daylight(reflected), fresnel);
  color += vec3(.94, .65, .32) * glare * 1.3;
  color = mix(color, sheen + vec3(.21, .18, .16) * glare, slick * .89);
  return mix(color, daylight(vec3(ray.x, 0., ray.z)), smoothstep(65., 180., distanceToWater) * .8);
}

void main() {
  vec3 ray = normalize(vDirection);
  float height = cameraPosition.y - uWaterLevel;
  vec3 color;
  if (height < -.42) {
    color = belowSurface(ray, -height);
  } else if (height > .42) {
    color = aboveSurface(ray, height);
  } else {
    color = mix(
      belowSurface(ray, max(.04, -height)),
      aboveSurface(ray, max(.04, height)),
      smoothstep(-.42, .42, height)
    );
  }

  gl_FragColor = vec4(color, uOpacity);
  #include <colorspace_fragment>
}
`;

/** A tileable tangent-space normal map built from the slopes of crossing waves. */
function createWaterNormals(): THREE.DataTexture {
  const data = new Uint8Array(NORMAL_MAP_SIZE * NORMAL_MAP_SIZE * 4);
  const waves = [
    [2, 3, .21, 0], [-5, 2, .14, 1.3], [7, -6, .12, .7],
    [13, 9, .08, 2.2], [25, -17, .055, 3.6], [-34, 27, .037, .45],
  ] as const;
  for (let y = 0; y < NORMAL_MAP_SIZE; y++) {
    for (let x = 0; x < NORMAL_MAP_SIZE; x++) {
      let dx = 0;
      let dz = 0;
      for (const [kx, kz, strength, offset] of waves) {
        const directionLength = Math.hypot(kx, kz);
        const slope = strength * Math.cos(2 * Math.PI * (kx * x + kz * y) / NORMAL_MAP_SIZE + offset);
        dx += slope * kx / directionLength;
        dz += slope * kz / directionLength;
      }
      const length = Math.hypot(dx, dz, 1);
      const index = (y * NORMAL_MAP_SIZE + x) * 4;
      data[index] = Math.round((.5 - dx / length * .5) * 255);
      data[index + 1] = Math.round((.5 - dz / length * .5) * 255);
      data[index + 2] = Math.round((.5 + .5 / length) * 255);
      data[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, NORMAL_MAP_SIZE, NORMAL_MAP_SIZE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export function createLoreOcean() {
  const root = new THREE.Group();
  const geometry = new THREE.SphereGeometry(105, 32, 16);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSurface: { value: 0 },
      uWaterLevel: { value: LORE_WATER_LEVEL },
      uOpacity: { value: 1 },
      uSun: { value: SUN_DIRECTION },
      uFog: { value: new THREE.Color() },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.name = "lore_underwater_dome";
  mesh.renderOrder = -2;
  mesh.visible = false;

  const sky = new Sky();
  sky.name = "lore_surface_sky";
  sky.scale.setScalar(SURFACE_SIZE);
  sky.frustumCulled = false;
  sky.renderOrder = -3;
  sky.visible = false;
  const skyUniforms = sky.material.uniforms;
  skyUniforms.sunPosition.value.copy(SUN_DIRECTION).multiplyScalar(450000);
  skyUniforms.turbidity.value = 3.1;
  skyUniforms.rayleigh.value = 2.35;
  skyUniforms.mieCoefficient.value = .006;
  skyUniforms.cloudCoverage.value = .42;
  skyUniforms.cloudDensity.value = .55;
  sky.material.fragmentShader = sky.material.fragmentShader.replace("#include <tonemapping_fragment>", /* glsl */ `
    vec3 exposed = gl_FragColor.rgb * .21;
    gl_FragColor.rgb = exposed / (vec3(.82) + exposed);
  `);

  const normals = createWaterNormals();
  const waterGeometry = new THREE.PlaneGeometry(SURFACE_SIZE, SURFACE_SIZE);
  const water = new Water(waterGeometry, {
    textureWidth: 384,
    textureHeight: 384,
    waterNormals: normals,
    sunDirection: SUN_DIRECTION,
    sunColor: 0xffe1b5,
    waterColor: 0x126b77,
    distortionScale: .40,
  });
  water.name = "lore_surface_water";
  water.position.y = LORE_WATER_LEVEL;
  water.rotation.x = -Math.PI / 2;
  water.renderOrder = -1;
  water.visible = false;
  water.material.transparent = true;
  water.material.uniforms.size.value = 4.5;
  water.material.fragmentShader = water.material.fragmentShader
    .replace("void main() {", `${OIL_SLICK}\nvoid main() {`)
    .replace("100.0, 2.0, 0.5, diffuseLight, specularLight", "160.0, 1.7, 0.5, diffuseLight, specularLight")
    .replace("vec3 outgoingLight = albedo;", /* glsl */ `
      float slick = oilSlick(worldPosition.xz, time);
      float iridescence = .5 + .5 * sin(dot(worldPosition.xz, vec2(.56, 1.6)) + surfaceNormal.x * 9.);
      vec3 sheen = mix(vec3(.025, .038, .047), vec3(.12, .06, .14), iridescence);
      vec3 outgoingLight = mix(albedo, albedo * .48 + sheen, slick * .64);
    `);

  // The horizon is the only reflected subject. Avoid redrawing the battlefield into the mirror.
  const reflection = new THREE.Scene();
  const reflectedSky = new THREE.Mesh(sky.geometry, sky.material);
  reflectedSky.scale.copy(sky.scale);
  reflectedSky.frustumCulled = false;
  reflection.add(reflectedSky);
  const renderReflection = water.onBeforeRender.bind(water);
  water.onBeforeRender = (renderer, _scene, camera, geometry, material, group) =>
    renderReflection(renderer, reflection, camera, geometry, material, group);
  const mirror = water.material.uniforms.mirrorSampler.value as THREE.Texture;
  root.add(sky, mesh, water);

  return {
    root,
    update(camera: THREE.Camera, time: number, intensity: number, fog: THREE.Color) {
      const surfaceBlend = THREE.MathUtils.smoothstep(camera.position.y, LORE_WATER_LEVEL + .04, LORE_WATER_LEVEL + .75);
      mesh.visible = intensity > 0 && surfaceBlend < 1;
      mesh.position.copy(camera.position);
      material.uniforms.uTime.value = time;
      material.uniforms.uSurface.value = intensity;
      material.uniforms.uOpacity.value = 1 - surfaceBlend;
      material.uniforms.uFog.value.copy(fog);
      sky.visible = water.visible = surfaceBlend > 0;
      skyUniforms.time.value = time;
      water.material.uniforms.alpha.value = surfaceBlend;
      water.material.uniforms.time.value = time * .68;
    },
    dispose() {
      root.removeFromParent();
      geometry.dispose();
      material.dispose();
      reflection.remove(reflectedSky);
      sky.geometry.dispose();
      sky.material.dispose();
      waterGeometry.dispose();
      water.material.dispose();
      normals.dispose();
      mirror.renderTarget?.dispose();
    },
  };
}

const MURK_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}
`;

const MURK_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;

void main() {
  vec2 p = vUv * 2. - 1.;
  float edge = length(p);
  float drift = sin(3. * p.y + uTime * .7) + .5 * sin(4. * p.x - uTime * .55);
  float wisps = .5 + .5 * sin(4. * p.x + 3. * p.y + drift);
  float coverage = 1. - smoothstep(.14, .96, edge + .09 * drift);
  coverage *= 1. - smoothstep(.77, 1., edge);
  vec3 color = mix(vec3(.043, .077, .052), vec3(.15, .25, .085), wisps);
  gl_FragColor = vec4(color, uOpacity * coverage * (.6 + .4 * wisps));
  #include <colorspace_fragment>
}
`;

export function createLoreSpawnMurk(spawns: readonly { position: THREE.Vector3; start: number }[]) {
  const root = new THREE.Group();
  root.name = "lore_spawn_murk";
  const geometry = new THREE.PlaneGeometry(3.25, 2.55);
  const plumes = spawns.map(({ position, start }) => {
    const material = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: MURK_VERTEX,
      fragmentShader: MURK_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.copy(position).y += .07;
    mesh.renderOrder = 2;
    mesh.visible = false;
    root.add(mesh);
    return { mesh, start };
  });
  return {
    root,
    update(time: number) {
      const wave = THREE.MathUtils.smoothstep(time, LORE_WAVE_START, LORE_WAVE_START + 2.1);
      for (const { mesh, start } of plumes) {
        const reveal = THREE.MathUtils.smoothstep(time, start, start + 1.5);
        mesh.visible = reveal > 0;
        mesh.material.uniforms.uTime.value = time - start;
        mesh.material.uniforms.uOpacity.value = reveal * (.17 + .11 * wave);
      }
    },
    dispose() {
      root.removeFromParent();
      geometry.dispose();
      for (const { mesh } of plumes) mesh.material.dispose();
    },
  };
}
