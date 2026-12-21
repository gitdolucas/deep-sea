import * as T from "three";
import { randomSequence } from "./surface.js";

// One draw for all vents. Each stream has its own burst cycle and current.
export function ventBubbles(mouths: T.Vector3[], seed: number) {
  const random = randomSequence(seed);
  const xyz: number[] = [],
    params: number[] = [];
  for (const [i, p] of mouths.entries()) {
    for (let j = 0; j < 48; j++) {
      xyz.push(p.x, p.y, p.z);
      params.push(
        i * 0.293 + (j / 48) * 0.42,
        random() * Math.PI * 2,
        random(),
        random(),
      );
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("jet", new T.Float32BufferAttribute(params, 4));
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += 2.4;
  const material = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, scale: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 jet;
      uniform float time,scale;
      varying float alpha;
      void main(){
        float age=fract(time*.27-jet.x);
        float t=age*(1.23+.36*jet.z);
        float a=jet.y+3.*t;
        vec3 p=position;
        p.y+=1.83*t;
        p.xz+=vec2(cos(a),sin(a))*(.015+.19*t)*jet.z;
        p.xz+=t*vec2(.21+.05*sin(6.*t+time),.09*cos(a+time));
        alpha=(1.-smoothstep(.52,1.,t))*(.44+.45*jet.w);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp(scale*(.016+.046*jet.w*jet.w)*(1.+t*.5),1.6,64.);
      }`,
    fragmentShader: `
      varying float alpha;
      void main(){
        vec2 d=2.*gl_PointCoord-1.;
        float r=length(d);
        float light=1.-smoothstep(.05,.36,length(d+vec2(.3,.45)));
        float rim=smoothstep(.4,.88,r);
        vec3 col=mix(vec3(.08,.33,.45),vec3(.72,.98,1.),rim*.75+light);
        gl_FragColor=vec4(col,alpha*(.18+rim*.72+light)*(1.-smoothstep(.86,1.,r)));
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(geometry, material);
  points.onBeforeRender = (renderer, _scene, camera) => {
    material.uniforms.time.value = performance.now() * 0.001;
    material.uniforms.scale.value =
      renderer.domElement.height * camera.projectionMatrix.elements[5] * 0.5;
  };
  return points;
}

// Mineral-rich fluid disperses into soft turbulent plumes. Use the local
// density field in the fragment shader to break up each overlapping puff.
export function ventPlumes(
  mouths: T.Vector3[],
  detail: T.Texture,
  seed: number,
  seeps: { origin: T.Vector3; travel: T.Vector3; luminous: boolean }[],
) {
  const rand = randomSequence(seed + 497);
  const positions: number[] = [],
    puffs: number[] = [];
  for (const [i, mouth] of mouths.entries()) {
    for (let j = 0; j < 38; j++) {
      positions.push(mouth.x, mouth.y, mouth.z);
      puffs.push(j / 38, rand(), rand(), i % 2);
    }
  }
  // Share one transparent draw at both zoom levels. Dense black plumes
  // roll over the bed while thinner, brighter wisps rise from the cracks.
  // puff.w selects mineral (0/1), ink (2) or luminous vapour (3).
  const streams: number[] = Array(positions.length).fill(0);
  for (const { origin, travel, luminous } of seeps) {
    for (let j = 0; j < 38; j++) {
      positions.push(origin.x, origin.y, origin.z);
      streams.push(travel.x, travel.y, travel.z);
      puffs.push(j / 38, rand(), rand(), j % 2 === 0 && luminous ? 3 : 2);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("stream", new T.Float32BufferAttribute(streams, 3));
  g.setAttribute("puff", new T.Float32BufferAttribute(puffs, 4));
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 3;
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      detail: { value: detail },
      cutaway: { value: false },
      time: { value: 0 },
      scale: { value: 1 },
    },
    vertexShader: `
      uniform float time,scale;
      uniform bool cutaway;
      attribute vec3 stream;
      attribute vec4 puff;
      varying vec4 cloud;
      void main(){
        float t=fract(puff.x+time*.205+position.x*.34);
        vec3 p=position;
        if(puff.w>1.){
          if(cutaway){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
          float glow=puff.w-2.;
          t=fract(puff.x+time*(.155+.038*glow)+dot(position.xz,vec2(.35,.63)));
          float turn=7.*t-1.23*time+position.x+3.*position.z;
          vec2 across=normalize(vec2(-stream.z,stream.x));
          p+=stream*t;
          p.xz+=across*(.19*sin(turn)*t+.54*(puff.y-.5)*(.59+t));
          p.y+=.19*sin(turn*.78+.9)*t+(.31+.28*t)*(puff.z-.5)+.28*t*glow;
          cloud=vec4(t,puff.yzw);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          gl_PointSize=clamp((.58+.58*t+.32*puff.z-.21*glow)*scale,1.,420.);
          return;
        }
        p.y+=2.18*t;
        float turn=5.*t-time*1.3+p.x;
        p.xz+=vec2(.44,.17)*t*t+vec2(sin(turn),cos(turn*1.2))*.13*t;
        p.xz+=(puff.yz-.5)*(.035+.47*t);
        cloud=vec4(t,puff.yzw);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        gl_PointSize=clamp((.13+t*(.78+.46*puff.z))*scale,1.,360.);
      }`,
    fragmentShader: `
      uniform sampler2D detail;
      uniform float time;
      varying vec4 cloud;
      void main(){
        vec2 q=gl_PointCoord-.5;
        vec2 uv=q*.085+cloud.yz+vec2(0.,time*.018);
        float noise=texture2D(detail,uv).r*.68+texture2D(detail,uv*3.2).r*.32;
        float density=1.-smoothstep(.04,.5,length(q)+.44*(.54-noise));
        if(cloud.w>1.){
          float life=smoothstep(0.,.19,cloud.x)*(1.-smoothstep(.52,1.,cloud.x));
          float billow=1.-smoothstep(.015,.49,length(q)+.64*(.57-noise));
          float glow=cloud.w-2.;
          float vein=smoothstep(.42,.79,noise);
          vec3 green=mix(vec3(.002,.029,.009),vec3(.095,.82,.16),vein);
          vec3 ink=mix(vec3(.0005,.001,.002),vec3(.002,.013,.006),vein);
          gl_FragColor=vec4(mix(ink,green,glow),life*billow*(.28-.064*glow));
          #include <colorspace_fragment>
          return;
        }
        float opacity=(1.-smoothstep(.14,1.,cloud.x))*density*.34;
        vec3 pigment=mix(vec3(.003,.006,.012),vec3(.58,.74,.78),cloud.w);
        gl_FragColor=vec4(pigment*(.52+.81*noise),opacity);
        #include <colorspace_fragment>
      }`,
  });
  const cloud = new T.Points(g, material);
  cloud.name = "mineral-plumes";
  cloud.renderOrder = -1;
  cloud.onBeforeRender = (renderer, _scene, camera) => {
    material.uniforms.scale.value =
      renderer.domElement.height * camera.projectionMatrix.elements[5] * 0.5;
  };
  return cloud;
}
