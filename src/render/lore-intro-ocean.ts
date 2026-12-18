import * as THREE from "three";
import { LORE_WATER_LEVEL, LORE_WAVE_START } from "./lore-intro-timeline.js";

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
uniform vec3 uFog;
varying vec3 vDirection;

const vec3 sun = vec3(.166, .167, -.972);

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
  float angle = max(0., dot(ray, sun));
  vec3 sky = mix(vec3(.064, .29, .54), vec3(.47, .71, .79), horizon);
  sky += vec3(.96, .54, .22) * pow(angle, 21.) * .42;
  sky += vec3(1., .88, .55) * pow(angle, 145.) * .55;
  return mix(sky, vec3(1., .95, .74) * 1.7, smoothstep(.99895, .99945, angle));
}

float oilSlick(vec2 position, float time) {
  vec2 p = position - vec2(4., -29.);
  p.y += .24 * p.x + 2.6 * sin(p.x * .14 + time * .36);
  vec2 stretched = p / vec2(21., 6.2);
  float edge = length(stretched) + .13 * sin(p.x * .9 + p.y * .75) * sin(p.y * .53);
  return 1. - smoothstep(.62, 1.08, edge);
}

vec3 belowSurface(vec3 ray, float depth) {
  if (ray.y <= .015) return uFog;
  vec2 p = cameraPosition.xz + ray.xz * (depth / ray.y);
  vec2 slope = waveSlope(p, uTime);
  vec3 refracted = normalize(ray + vec3(slope.x, 0., slope.y) * .9);
  float light = pow(max(0., dot(sun, refracted)), 9.);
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
  float glare = pow(max(0., dot(reflected, sun)), 180.);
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

  gl_FragColor = vec4(color, 1.);
  #include <colorspace_fragment>
}
`;

export function createLoreOcean() {
  const geometry = new THREE.SphereGeometry(105, 32, 16);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSurface: { value: 0 },
      uWaterLevel: { value: LORE_WATER_LEVEL },
      uFog: { value: new THREE.Color() },
    },
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.visible = false;

  return {
    mesh,
    update(camera: THREE.Camera, time: number, intensity: number, fog: THREE.Color) {
      mesh.visible = intensity > 0;
      mesh.position.copy(camera.position);
      material.uniforms.uTime.value = time;
      material.uniforms.uSurface.value = intensity;
      material.uniforms.uFog.value.copy(fog);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

const MURK_VERTEX = /* glsl */ `
varying vec2 vGround;

void main() {
  vec4 world = modelMatrix * vec4(position, 1.);
  vGround = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const MURK_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uGate;
uniform float uWave;
varying vec2 vGround;

void main() {
  vec2 p = vGround;
  vec2 turbulence = vec2(sin(p.y * 2.7 + uTime * 1.2) * .19, sin(p.x * 2.2 - uTime * .8) * .31);
  p += turbulence;
  vec2 gate = (p - vec2(-.28, 6.65)) / vec2(2.8, 1.45);
  float wash = (1. - smoothstep(.29, 1.12, length(gate))) * uGate;
  vec2 left = (p - vec2(-5.1 + uWave * .36, -.55 + uWave * .38)) / vec2(2.3 + uWave * .33, 1.23 + uWave * .26);
  vec2 right = (p - vec2(5.55 - uWave * .28, -1.4 + uWave * .36)) / vec2(1.8 + uWave * .27, 1.36 + uWave * .22);
  float seep = (1. - smoothstep(.27, 1.1, min(length(left), length(right)))) * smoothstep(0., 2.1, uWave);
  float eddies = .5 + .5 * sin(3.1 * p.x + 2. * p.y + sin(3.5 * p.y + uTime));
  vec3 color = mix(vec3(.023, .06, .033), vec3(.14, .23, .053), eddies);
  gl_FragColor = vec4(color, max(wash * .63, seep * .78) * (.7 + .3 * eddies));
  #include <colorspace_fragment>
}
`;

export function createLoreMurk() {
  const geometry = new THREE.PlaneGeometry(18, 20);
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGate: { value: 0 }, uWave: { value: 0 } },
    vertexShader: MURK_VERTEX,
    fragmentShader: MURK_FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .124;
  mesh.renderOrder = 2;
  return {
    mesh,
    update(time: number) {
      material.uniforms.uTime.value = time;
      material.uniforms.uGate.value = 1 - THREE.MathUtils.smoothstep(time, 6, 9);
      material.uniforms.uWave.value = Math.max(0, time - LORE_WAVE_START);
      mesh.visible = time < 9 || time >= LORE_WAVE_START;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
