import * as T from "three";

// RGB encodes the tangent-space normal of the fine grain. Alpha carries
// broader relief, differentiated in the shader after UV projection/warping.
// Wrap the finite differences as well as the texture sampler.
export function reliefTile(
  n: number,
  heights: Float32Array,
  grain: Float32Array,
  strength: number,
) {
  const pixels = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const prev = ((y + n - 1) % n) * n;
    const next = ((y + 1) % n) * n;
    for (let x = 0; x < n; x++) {
      const t = y * n + x;
      const dx =
        (grain[y * n + ((x + n - 1) % n)] - grain[y * n + ((x + 1) % n)]) *
        strength;
      const dy = (grain[prev + x] - grain[next + x]) * strength;
      const scale = 127.5 / Math.sqrt(1 + dx * dx + dy * dy);
      pixels[t * 4] = Math.round(127.5 + dx * scale);
      pixels[t * 4 + 1] = Math.round(127.5 + dy * scale);
      pixels[t * 4 + 2] = Math.round(127.5 + scale);
      pixels[t * 4 + 3] = Math.round(T.MathUtils.clamp(heights[t], 0, 1) * 255);
    }
  }
  const texture = new T.DataTexture(pixels, n, n);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = texture.needsUpdate = true;
  return texture;
}

export function reliefUniforms(rock: T.DataTexture, grass: T.DataTexture) {
  return {
    rockRelief: { value: rock },
    grassRelief: { value: grass },
    bumpStrength: { value: 1 },
    normalStrength: { value: 1 },
  };
}
export type ReliefUniforms = ReturnType<typeof reliefUniforms>;

// Project the screen-space height differential onto the actual surface.
// The determinant is signed for the reverse side of a moving blade.
export const reliefGLSL = `
  uniform float normalStrength,bumpStrength;
  vec3 bumpGradient(vec3 pos,vec3 n,float h) {
    vec3 u=dFdx(pos), v=dFdy(pos);
    vec3 a=cross(v,n), b=cross(n,u);
    float det=dot(u,a);
    vec3 g=(dFdx(h)*a+dFdy(h)*b)*sign(det)/max(abs(det),1.e-10);
    return bumpStrength*g*inversesqrt(1.+dot(g,g)*.36);
  }
  vec2 normalSlope(vec4 packedMap){
    vec3 n=packedMap.rgb*2.-1.;
    return normalStrength*n.xy/max(.48,n.z);
  }
`;

export const rockGLSL = `
  uniform sampler2D rockRelief;
  // Accumulate slopes in world coordinates before projecting onto the
  // tangent plane. The flat normal then stays neutral on every axis.
  vec3 rockNormalOffset(vec3 pos,vec3 n,vec3 uv,vec3 weights,float depth){
    vec4 topMap=texture2D(rockRelief,uv.xz);
    vec4 sideMap=texture2D(rockRelief,uv.zy);
    vec4 frontMap=texture2D(rockRelief,uv.xy);
    float h=dot(vec3(sideMap.a,topMap.a,frontMap.a),weights);
    vec2 top=normalSlope(topMap), side=normalSlope(sideMap), front=normalSlope(frontMap);
    vec3 offset=vec3(top.x,0.,top.y)*weights.y
               +vec3(0.,side.y,side.x)*weights.x
               +vec3(front.x,front.y,0.)*weights.z;
    return offset-n*dot(offset,n)-bumpGradient(pos,n,h*depth);
  }
`;
