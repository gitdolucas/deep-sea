import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const TERMINAL_Y = 1.46;
const tau = Math.PI * 2;
class Winding extends T.Curve<T.Vector3> {
  constructor() {
    super();
  }
  override getPoint(t: number, out = new T.Vector3()) {
    const angle = t * tau * 26;
    return out.set(
      0.125 * Math.cos(angle),
      0.34 + 0.75 * t,
      0.125 * Math.sin(angle),
    );
  }
}

// The core retracts into the base. Keep the cap and the wire gauge rigid.
// Bake it into a single mesh. A separate vertex attribute identifies live seams.
export function teslaCoil() {
  const parts: T.BufferGeometry[] = [];
  const gunmetal = 0x1e3444,
    alloy = 0x7696a9,
    copper = 0xe67b3f,
    black = 0x0e1d26,
    live = 0x4afcff;
  let moving = false;
  function part(g: T.BufferGeometry, tint: number) {
    const count = g.attributes.position.count,
      c = new T.Color(tint);
    const surface = new T.BufferAttribute(new Float32Array(count * 4), 4);
    for (let i = 0; i < count; i++)
      surface.setXYZW(
        i,
        c.r,
        c.g,
        c.b,
        Number(tint === live) + 2 * Number(moving),
      );
    g.setAttribute("surface", surface);
    g.deleteAttribute("uv");
    parts.push(g);
  }
  function collar(
    y: number,
    top: number,
    bottom: number,
    h: number,
    tint: number,
    sides = 32,
  ) {
    part(
      new T.CylinderGeometry(top, bottom, h, sides).translate(0, y, 0),
      tint,
    );
  }
  function torus(y: number, r: number, wire: number, tint: number) {
    part(
      new T.TorusGeometry(r, wire, 12, 48)
        .rotateX(Math.PI / 2)
        .translate(0, y, 0),
      tint,
    );
  }
  collar(0.016, 0.345, 0.375, 0.15, gunmetal, 12);
  collar(0.092, 0.326, 0.35, 0.026, alloy, 12);
  collar(0.119, 0.32, 0.32, 0.039, black, 12);
  collar(0.15, 0.267, 0.318, 0.046, gunmetal, 12);
  torus(0.124, 0.318, 0.007, live);
  collar(0.193, 0.202, 0.24, 0.076, alloy);
  collar(0.23, 0.194, 0.2, 0.044, black);
  torus(0.227, 0.203, 0.012, copper);
  for (let i = 0; i < 12; i++) {
    const angle = (i * tau) / 12;
    const fin = new T.BoxGeometry(0.063, 0.17, 0.088)
      .rotateX(-0.42)
      .translate(0, 0.118, 0.312);
    part(fin.rotateY(angle), gunmetal);
    part(
      new T.CylinderGeometry(0.015, 0.015, 0.025, 6)
        .translate(0, 0.203, 0.281)
        .rotateY(angle),
      copper,
    );
    if (i % 2 === 0) {
      part(
        new T.BoxGeometry(0.022, 0.078, 0.014)
          .rotateX(-0.42)
          .translate(0, 0.124, 0.359)
          .rotateY(angle),
        live,
      );
      part(
        new T.CylinderGeometry(0.015, 0.023, 0.14, 10)
          .translate(0, 0.237, 0.211)
          .rotateY(angle),
        gunmetal,
      );
    }
  }
  collar(0.274, 0.149, 0.163, 0.081, gunmetal);
  torus(0.267, 0.158, 0.012, live);
  moving = true;
  collar(0.72, 0.119, 0.119, 0.805, black);
  const wire = new Winding();
  part(new T.TubeGeometry(wire, 26 * 28, 0.0126, 8, false), copper);
  for (const y of [0.313, 1.115]) {
    moving = y > 1;
    collar(y, 0.159, 0.159, 0.04, alloy);
    torus(y, 0.155, 0.008, gunmetal);
    torus(y + 0.023, 0.144, 0.007, live);
  }
  for (const y of [0.59, 0.84]) {
    collar(y, 0.144, 0.144, 0.04, black);
    torus(y, 0.142, 0.007, live);
  }
  // Ribbed ceramic neck and polished toroidal top load.
  collar(1.17, 0.082, 0.089, 0.13, black);
  for (let i = 0; i < 3; i++)
    collar(1.15 + 0.034 * i, 0.092, 0.121, 0.019, alloy);
  collar(1.245, 0.202, 0.112, 0.075, gunmetal);
  torus(1.235, 0.174, 0.009, live);
  torus(1.295, 0.186, 0.074, alloy);
  torus(1.296, 0.258, 0.014, live);
  torus(1.34, 0.241, 0.008, live);
  collar(1.308, 0.113, 0.154, 0.076, gunmetal);
  collar(1.381, 0.037, 0.078, 0.117, copper);
  torus(1.383, 0.056, 0.006, live);
  part(new T.SphereGeometry(0.049, 24, 14).translate(0, TERMINAL_Y, 0), live);
  const geometry = mergeGeometries(parts);
  const lift = { value: 0 },
    neon = { value: new T.Vector3() },
    power = { value: 0 },
    flash = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { power, flash, lift, neon },
    vertexShader: `
      uniform float lift;
      attribute vec4 surface;
      varying vec4 metal;
      varying vec3 N;
      varying float h;
      void main(){
        metal=surface;
        vec3 p=position;
        if(surface.w>1.5)p.y-=lift;
        h=p.y;
        N=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec4 metal;
      varying vec3 N;
      varying float h;
      uniform vec3 neon;
      uniform float power,flash,lift;
      void main(){
        if(metal.w>1.5 && h<.333)discard;
        vec3 n=normalize(N);
        vec3 reflected=reflect(vec3(0.,0.,-1.),n);
        float key=max(0.,dot(n,normalize(vec3(-.55,.81,.56))));
        float edge=pow(1.-max(n.z,0.),3.);
        float glint=pow(max(0.,dot(reflected,normalize(vec3(-.55,.78,.3)))),13.);
        float stripe=exp(-abs(reflected.y-.52)*13.);
        vec3 tint=metal.rgb;
        vec3 col=tint*(.23+key*.97+stripe*.8+glint*1.7);
        col+=vec3(.23,.54,.78)*(edge*.6+glint*.6+stripe*.31);
        float wave=exp(-abs(h-.22-power*(1.18-lift))*16.);
        col+=neon*(wave*.48+flash*.32)*(.25+edge+glint);
        if(mod(metal.w,2.)>.5){
          col=neon*(1.15+power+flash);
          if(h>1.40-lift)col+=vec3(.8*pow(max(n.z,0.),5.));
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "Arc Spine • bobina";
  return { mesh, power, flash, lift, neon };
}
