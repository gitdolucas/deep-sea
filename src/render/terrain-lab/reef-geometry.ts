import * as T from "three";
import { grassFlowGLSL } from "./habitat-flow.js";
import { reliefGLSL, type ReliefUniforms } from "./surface-relief.js";

const tau = Math.PI * 2;

// Cross-sections go from the foot to the lip, then into the shadowed throat.
// Share a scalloped silhouette but rotate and stretch each instance separately.
export function reefShape(vent: boolean) {
  const segments = vent ? 7 : 13;
  const profile = vent
    ? [
        [1, -0.22, 0.26],
        [0.64, 0.62, 0.59],
        [0.56, 1, 1.7],
        [0.33, 1, 0.55],
        [0.18, 0.72, 0.02],
      ]
    : [
        [0.17, -0.3, 0.24],
        [0.49, 0.45, 0.46],
        [1, 1, 1.4],
        [0.87, 0.96, 1],
        [0.42, 0.63, 0.62],
      ];
  const xyz: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (const [ring, [radius, y, light]] of profile.entries()) {
    for (let i = 0; i < segments; i++) {
      const a = (tau * i) / segments;
      const fold =
        0.09 * Math.sin(3 * a) +
        0.07 * Math.cos(5 * a) +
        0.045 * Math.sin(7 * a);
      const r = radius * (1 + fold);
      xyz.push(
        r * Math.cos(a),
        y + (vent ? 0.4 : 1.3) * fold * r,
        r * Math.sin(a),
      );
      const l = light * (0.88 + 0.12 * Math.cos(7 * a));
      colors.push(l, l, l);
      if (!ring) continue;
      const k = ring * segments + i,
        j = ring * segments + ((i + 1) % segments);
      indices.push(k - segments, k, j, j, j - segments, k - segments);
    }
  }
  const center = xyz.length / 3;
  xyz.push(0, vent ? 0.65 : 0.59, 0);
  colors.push(0.08, 0.08, 0.08);
  for (let i = 0; i < segments; i++)
    indices.push(
      center,
      center - segments + ((i + 1) % segments),
      center - segments + i,
    );
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Five folded ribbon blades per tuft. Only the tips follow the current.
export function seagrass(needle = false) {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4,
      x = Math.cos(a),
      z = Math.sin(a);
    const k = xyz.length / 3;
    const h = 0.81 + 0.21 * Math.sin(4 * a);
    const thickness = needle ? 0.046 : 0.105;
    for (const [r, y, w] of [
      [0.08, -0.13, thickness],
      [0.18, h * 0.64, thickness],
      ...(needle ? [] : [[0.42, h * 0.97, thickness * 0.79]]),
    ]) {
      for (const side of [-1, 1]) {
        xyz.push(x * r - z * w * side, y, z * r + x * w * side);
        uv.push(0.5 + 0.5 * side, y / h);
      }
    }
    const r = needle ? 0.39 : 0.49;
    xyz.push(x * r, h, z * r);
    uv.push(0.5, 1);
    if (!needle) {
      indices.push(
        k + 2,
        k + 3,
        k + 4,
        k + 4,
        k + 3,
        k + 5,
        k + 4,
        k + 5,
        k + 6,
      );
      indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      continue;
    }
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}

export const grassFragment = `
      varying vec3 tint,metric;
      varying vec2 leaf;
      ${reliefGLSL}
      uniform sampler2D grassRelief;
      void main(){
        // Derive the tangent frame from the deformed ribbon, so the vein
        // and finer ridges turn with the current on both faces.
        vec3 dx=dFdx(metric),dy=dFdy(metric);
        vec3 n=normalize(cross(dx,dy));
        vec2 u=dFdx(leaf),v=dFdy(leaf);
        float side=sign(u.x*v.y-u.y*v.x);
        vec3 tangent=normalize(dx*v.y-dy*u.y)*side;
        vec3 along=cross(n,tangent)*side;
        vec4 fibres=texture2D(grassRelief,leaf*vec2(.032,.106));
        float vein=exp(-abs(leaf.x-.5)*12.);
        vec2 slope=normalSlope(fibres);
        vec3 offset=.44*(slope.x*tangent+slope.y*along);
        n=normalize(n+offset-bumpGradient(metric,n,.004*vein+.008*fibres.a));
        float diffuse=abs(dot(n,normalize(vec3(-.72,.74,-.56))));
        vec3 col=tint*(.51+.86*diffuse+.24*vein);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`;

export function grassMaterial(relief: ReliefUniforms) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...relief, time: { value: 0 }, growth: { value: 1 } },
    vertexShader: `
      varying vec3 tint,metric;
      varying vec2 leaf;
      ${grassFlowGLSL}
      uniform float growth;
      void main(){
        vec3 root=instanceMatrix[3].xyz;
        vec3 flow=currentAt(root.xz);
        vec3 blade=mat3(instanceMatrix)*position*growth;
        vec4 p=vec4(root+sweep(blade,uv.y,flow.xy),1.);
        float h=max(0.,position.y);
        tint=(instanceColor*(.14+1.2*h)+vec3(.035,.086,.036)*h*h)*flow.z;
        metric=(modelMatrix*p).xyz;
        leaf=uv;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader: grassFragment,
  });
}

// Radial septa and pinpricks along the scalloped growth edge. Fade the
// sub-pixel pattern before it aliases at tactical camera distances.
export function coralMaterial(rock: T.Texture) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { time: { value: 0 }, rock: { value: rock } },
    vertexShader: `
    varying vec3 local,tint;
    varying float pulse;
    uniform float time;
    void main(){
      vec4 p=instanceMatrix*vec4(position,1.);
      pulse=.55+.45*sin(time*1.8+p.x*3.+p.z+position.y);
      local=position;
      tint=instanceColor*color;
      gl_Position=projectionMatrix*modelViewMatrix*p;
    }`,
    fragmentShader: `
    varying vec3 local,tint;
    varying float pulse;
    uniform sampler2D rock;
    void main(){
      vec4 grit=texture2D(rock,local.xz*.42);
      float r=length(local.xz)+.023*grit.r;
      float a=atan(local.z,local.x+.00001);
      float detail=1.-smoothstep(.036,.15,length(fwidth(local)));
      float ridge=sin(36.*a+2.2*sin(4.*a)+3.*r);
      float rings=sin(49.*r+2.*sin(5.*a));
      float lip=smoothstep(.86,1.04,local.y);
      float polyp=pow(.5+.5*cos(21.*a+1.2*sin(4.*a)),6.)*lip;
      vec3 tissue=tint*vec3(.46,.57,.67)*(.8+.2*sin(a+1.)+detail*(.23*ridge+.11*rings));
      float pore=smoothstep(.22,.56,grit.r);
      float rib=cos(36.*a+2.2*sin(4.*a)+3.*r);
      tissue*=mix(1.,(.44+.57*pore+.27*grit.a)*(.88+.41*rib+.35*(grit.b-grit.g)),detail);
      tissue+=lip*(vec3(.114,.056,.033)+tint*.22);
      tissue+=vec3(.65,.91,1.)*polyp*detail*pulse;
      gl_FragColor=vec4(tissue,1.);
      #include <colorspace_fragment>
    }`,
  });
}

// Reuse the seabed's porous rock tile on the chimney walls. A mineral band
// follows the uneven lip, with the throat kept dark behind it.
export function chimneyMaterial(detail: T.Texture) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: { detail: { value: detail } },
    vertexShader: `
      varying vec3 local,tint;
      varying float light;
      void main(){
        local=position;
        tint=instanceColor;
        light=color.r;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 local,tint;
      varying float light;
      uniform sampler2D detail;
      void main(){
        vec4 stone=texture2D(detail,vec2(local.x-local.z,local.y*2.)*.28);
        float ribs=.5+.5*sin(16.*atan(local.z,local.x+.00001)+2.*stone.r);
        vec3 wall=tint*(.12+.91*stone.r+.22*stone.a+.31*ribs);
        vec3 rim=mix(vec3(.075,.21,.28),vec3(.65,.47,.19),stone.r);
        vec3 col=mix(wall,rim,smoothstep(.91,1.53,light+.26*(stone.a-.5)));
        gl_FragColor=vec4(col*light,1.);
        #include <colorspace_fragment>
      }`,
  });
}
