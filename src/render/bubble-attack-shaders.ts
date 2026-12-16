/** Flight and plumes share the same lit, translucent bubble surface. */

const SPRITE_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute float aPart;
uniform float uTime;
varying vec2 vShape;
varying vec2 vTintOpacity;
`;

export const BUBBLE_FLIGHT_VERTEX = /* glsl */ `
${SPRITE_VERTEX}
attribute vec4 aCenterRadius;
attribute vec4 aFlight;
attribute vec4 aTrajectory;
uniform float uTailLength;

void main() {
  vec3 center = aCenterRadius.xyz;
  vec2 direction = aFlight.xy;
  float seed = dot(direction, vec2(0.73, 0.61));
  float phase = seed * 6.2831853;
  float swell = sin(uTime * 5.0 + phase);
  float radius = aCenterRadius.w;
  vec4 centerView = modelViewMatrix * vec4(center, 1.0);
  if (aPart > 0.0) {
    float trail = aPart / 3.0;
    float tailDistance = uTailLength * trail;
    if (tailDistance > aFlight.z || (aPart > 1.0 && radius / max(1.0, -centerView.z) < 0.009)) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vec2 crosswise = vec2(-direction.y, direction.x);
    center.xz -= direction * tailDistance;
    center.y -= aTrajectory.x * tailDistance;
    center.xz += crosswise * (0.04 + 0.075 * trail) * sin(phase + aPart * 3.0);
    center.y += trail * (0.10 + 0.05 * sin(uTime * 6.0 + phase + aPart));
    radius *= mix(0.39, 0.19, trail);
  }
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  vec2 shape = position.xy * vec2(1.0 + swell * 0.05, 1.0 - swell * 0.04);
  mvPosition.xy += shape * radius;
  gl_Position = projectionMatrix * mvPosition;
  vShape = position.xy;
  vTintOpacity = vec2(aFlight.w, aPart == 0.0 ? 0.98 : 0.76);
  #include <fog_vertex>
}
`;

export const BUBBLE_PLUME_VERTEX = /* glsl */ `
${SPRITE_VERTEX}
attribute vec4 aOriginStart;
attribute vec4 aHeadingSeedLife;
attribute vec4 aPlumeShape;
attribute vec4 aPlumeStyle;

void main() {
  float age = (uTime - aOriginStart.w) / aHeadingSeedLife.w;
  float seed = aHeadingSeedLife.z;
  float hash = fract(seed + (aPart + 1.0) * 0.618034);
  float delayedAge = (age - hash * 0.20) / (1.0 - hash * 0.20);
  if (aPart >= aPlumeShape.w || delayedAge <= 0.0 || delayedAge >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float kind = aPlumeStyle.x;
  float angle = hash * 6.2831853 + delayedAge * 1.35;
  float radial = sqrt(fract(hash * 4.27));
  float outwards = 1.0 - (1.0 - delayedAge) * (1.0 - delayedAge);
  vec2 spread = vec2(cos(angle), sin(angle)) * radial;
  vec2 heading = aHeadingSeedLife.xy;
  vec3 center = aOriginStart.xyz;
  center.xz += (spread * (kind == 0.0 ? 0.60 : 1.0) +
    heading * (kind == 1.0 ? 0.94 : 0.27)) * outwards * aPlumeShape.x;
  center.y += aPlumeShape.y * (0.58 + 0.42 * hash) * delayedAge;
  float radius = aPlumeShape.z * (0.42 + 0.58 * hash) * mix(0.78, 1.08, delayedAge);
  vec4 mvPosition = modelViewMatrix * vec4(center, 1.0);
  mvPosition.xy += position.xy * radius;
  gl_Position = projectionMatrix * mvPosition;

  float fade = smoothstep(0.0, 0.11, delayedAge) * (1.0 - smoothstep(0.38, 1.0, delayedAge));
  vShape = position.xy;
  vTintOpacity = vec2(kind == 3.0 ? 1.0 : (kind == 0.0 ? 0.45 : 0.0), fade * aPlumeStyle.y);
  #include <fog_vertex>
}
`;

export const BUBBLE_SPRITE_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uBody;
uniform vec3 uRim;
uniform vec3 uSplash;
uniform vec3 uSplashRim;
varying vec2 vShape;
varying vec2 vTintOpacity;

void main() {
  vec2 p = vShape * 1.06;
  float distanceToCenter = length(p);
  float aa = max(fwidth(distanceToCenter), 0.014);
  float silhouette = 1.0 - smoothstep(0.94 - aa, 0.94 + aa, distanceToCenter);
  if (silhouette <= 0.0) discard;

  float rim = smoothstep(0.71, 0.94 - min(aa, 0.12), distanceToCenter);
  float diffuse = 0.52 + 0.48 * clamp(-0.5 * p.x + 0.8 * p.y, 0.0, 1.0);
  vec2 specular = (p - vec2(-0.31, 0.42)) * vec2(2.7, 4.4);
  float highlight = 1.0 - smoothstep(0.30, 1.0, length(specular));
  float bounce = (1.0 - smoothstep(0.11, 0.46, length((p - vec2(0.36, -0.51)) * vec2(1.0, 1.35))))
    * (0.42 + 0.58 * rim);

  vec3 body = mix(uBody, uSplash, vTintOpacity.x);
  vec3 edge = mix(uRim, uSplashRim, vTintOpacity.x);
  vec3 color = mix(body * diffuse, edge, clamp(rim * 0.73 + bounce * 0.55 + highlight * 0.90, 0.0, 1.0));
  float alpha = (0.12 + 0.12 * diffuse + rim * 0.58 + highlight * 0.67 + bounce * 0.22)
    * silhouette * vTintOpacity.y;
  gl_FragColor = vec4(color, min(0.98, alpha));
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export const BUBBLE_POP_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec4 aOriginStart;
attribute vec4 aPop;
uniform float uTime;
varying vec2 vShape;
varying vec3 vAgeSplashSeed;

void main() {
  float age = clamp((uTime - aOriginStart.w) / aPop.x, 0.0, 1.0);
  vec3 p = aOriginStart.xyz;
  p.xz += position.xy * aPop.y;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vShape = position.xy;
  vAgeSplashSeed = vec3(age, aPop.z, aPop.w);
  #include <fog_vertex>
}
`;

export const BUBBLE_POP_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uRim;
uniform vec3 uSplashRim;
varying vec2 vShape;
varying vec3 vAgeSplashSeed;

void main() {
  float age = vAgeSplashSeed.x;
  float splash = vAgeSplashSeed.y;
  float r = length(vShape);
  float angle = atan(vShape.y, vShape.x);
  float crest = mix(0.13, 0.94, 1.0 - pow(1.0 - age, 2.0));
  float ripple = sin(angle * 6.0 + vAgeSplashSeed.z * 6.2831853) * 0.012;
  float aa = max(fwidth(r), 0.018);
  float band = 1.0 - smoothstep(0.026, 0.052 + aa, abs(r - crest + ripple));
  float breaks = smoothstep(-0.45, 0.66, sin(angle * 5.0 + vAgeSplashSeed.z * 6.2831853));
  band *= mix(1.0, breaks, smoothstep(0.20, 0.91, age));
  float echo = (1.0 - smoothstep(0.021, 0.038 + aa, abs(r - crest * 0.77))) * splash * 0.33;
  float flash = (1.0 - smoothstep(0.08, 0.30, r)) * (1.0 - smoothstep(0.0, 0.26, age));
  float fade = (1.0 - age) * (1.0 - smoothstep(0.88, 1.0, r));
  float alpha = ((0.71 * band + echo) * fade + 0.55 * flash);
  if (alpha <= 0.005) discard;
  vec3 color = mix(uRim, uSplashRim, splash);
  gl_FragColor = vec4(color, alpha);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
