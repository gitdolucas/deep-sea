import * as T from "three";
import { intakeFlow, intakeTrail } from "./bubble-intake.js";
import { bubbleRadius, SURFACE_Y, type BubbleFire } from "./bubble-water.js";

// One draw for projectiles, foam, impact flashes and horizontal ripples.
export function bubbleFx(water: BubbleFire, head: T.Object3D) {
  const plane = new T.PlaneGeometry(2, 2);
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex(plane.index);
  geo.setAttribute("position", plane.attributes.position);
  // Up to six sprites per impact, five intake strands plus foam and hub.
  const strandSteps = 128;
  const capacity = water.pool.length * 6 + 5 * strandSteps + 48 + 1;
  const centres = new T.InstancedBufferAttribute(
    new Float32Array(4 * capacity),
    4,
  ).setUsage(T.DynamicDrawUsage);
  const style = new T.InstancedBufferAttribute(
    new Float32Array(2 * capacity),
    2,
  ).setUsage(T.DynamicDrawUsage);
  geo.setAttribute("centre", centres);
  geo.setAttribute("style", style);
  const mesh = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: `
     attribute vec4 centre;
     attribute vec2 style;
     varying vec2 p,ink;
     void main(){
       p=position.xy;
       ink=style;
       vec4 v=viewMatrix*vec4(centre.xyz,1.);
       if(style.x==2.) v+=viewMatrix*vec4(p.x,0.,-p.y,0.)*centre.w;
       else v.xy+=p*centre.w;
       gl_Position=projectionMatrix*v;
     }`,
      fragmentShader: `
     varying vec2 p,ink;
     void main(){
       float r=length(p);
       float aa=clamp(fwidth(r),.012,.25);
       if(r>1.) discard;
       float edge=1.-smoothstep(1.-aa,1.,r);
       vec3 c=vec3(.34,1.,1.);
       float a;
       if(ink.x<-.5){
         float core=1.-smoothstep(.0,.32,r);
         a=pow(1.-r,1.85)+.32*core;
         c=mix(vec3(.02,.53,1.),vec3(.83,1.,1.),core*clamp(ink.y,0.,1.));
       }else if(ink.x>1.5){
         a=1.-smoothstep(.02,.065+aa,abs(r-.78));
       }else if(ink.x>.5){
         a=pow(1.-r,2.)*1.8;
         c+=vec3(1.)*(1.-r);
       }else{
         float rim=smoothstep(.57,.92,r);
         float gleam=1.-smoothstep(.09,.22,length((p-vec2(-.4,.52))*vec2(.85,1.3)));
         gleam+=1.-smoothstep(.015,.10,length(p-vec2(-.12,.65)));
         float band=(1.-smoothstep(.025,.12,abs(r-.7)))*smoothstep(.23,.65,-p.y);
         c=mix(vec3(.015,.36,.84),vec3(.24,1.,1.),rim);
         c=mix(c,vec3(.81,.57,1.),band);
         c+=.8*gleam+.24*rim;
         a=.23+.75*rim+gleam+.43*band;
       }
       gl_FragColor=vec4(c,min(1.,a)*edge*ink.y);
       #include <colorspace_fragment>
     }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  const pos = new T.Vector3();
  let n = 0;
  function sprite(p: T.Vector3, r: number, kind: number, opacity: number) {
    centres.setXYZW(n, p.x, p.y, p.z, r);
    style.setXY(n++, kind, opacity);
  }
  // Helical water filaments accelerate and narrow toward the rear grille.
  const trail = intakeTrail(),
    flow = intakeFlow();
  function intake(time: number) {
    const { level } = water.tier;
    const { scale } = water.pose;
    flow.update(time, water.intakeLoad);
    const power = flow.strength;
    const clock = flow.phase;
    trail.update(time, head, scale, 0.48 + 0.72 * power);
    const streams = level + 2;
    const width = (0.11 + 0.34 * power) * (0.79 + 0.07 * level);
    const twist = 3.6 + 5.6 * power;
    const spin = clock * 3.2;
    const opacity = 0.25 + power;
    const steps = Math.round(80 + (strandSteps - 80) * power);
    for (let i = 0; i < streams; i++) {
      const phi = (i * 2 * Math.PI) / streams;
      // The outer turns cover more distance per radian than the throat.
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        const u = t * (1 - 0.55 * power * (1 - t));
        const ripple = Math.sin(16 * u - 9 * clock + phi);
        const r = 0.046 + width * (1 - u) ** 1.55 * (1 + 0.14 * power * ripple);
        const theta = phi + twist * u - spin + power * 0.13 * ripple;
        const pulse =
          (u ** 0.7 - clock - phi * 0.17 + Math.ceil(clock) + 2) % 1;
        const fade = Math.sqrt(Math.sin(Math.PI * u));
        const light = 0.29 + 0.71 * pulse ** 4;
        trail.sample(1 - u, r * scale, theta, pos);
        sprite(
          pos,
          scale * (0.022 + 0.016 * power + 0.014 * light),
          -1,
          fade * light * opacity,
        );
      }
    }
    for (let i = 0; i < level * 16; i++) {
      const u = ((clock + i * 0.618) % 1) ** 1.5;
      const r = 0.025 + width * (0.88 + 0.38 * Math.sin(i * 17)) * (1 - u);
      const theta = i * 2.4 + u * twist - spin;
      trail.sample(1 - u, r * scale, theta, pos);
      sprite(
        pos,
        (0.007 + 0.01 * power) * scale,
        0,
        Math.sin(u * Math.PI) * opacity,
      );
    }
    pos.set(0, 0, -0.345).applyMatrix4(head.matrixWorld);
    sprite(
      pos,
      (0.094 + 0.08 * power) * scale,
      1,
      opacity * (0.82 + 0.17 * Math.sin(clock * 9)),
    );
  }
  function update(time: number) {
    n = 0;
    intake(time);
    for (const b of water.pool) {
      const age = time - b.born;
      if (b.active) {
        if (age < 0.02) sprite(b.origin, 0.069, 1, 0.6 - age * 30);
        // Expansion is purely visual once bubbles clear the swimming layer.
        const expansion =
          1 + 0.85 * T.MathUtils.smoothstep(b.position.y, 2.6, SURFACE_Y);
        sprite(
          b.position,
          bubbleRadius * expansion * Math.min(1, 0.45 + age * 8),
          0,
          1,
        );
      } else {
        const t = (time - b.ended) / (b.surface ? 0.48 : 0.26);
        if (t >= 1) continue;
        if (b.splash && t < 0.7) {
          const u = t / 0.7;
          sprite(
            b.position,
            (b.splash * (0.25 + 0.75 * u)) / 0.78,
            2,
            0.34 * (1 - u),
          );
        }
        if (b.surface) sprite(b.position, 0.06 + t * 0.25, 2, 1 - t);
        else sprite(b.position, 0.092 + t * 0.05, 1, 0.19 * (1 - t) ** 2);
        for (let j = 0; j < 4; j++) {
          const angle = j * 2.4 + b.born;
          const r = (0.035 + 0.17 * t) * (1 + 0.22 * Math.sin(j * 3));
          pos.copy(b.position);
          pos.x += Math.cos(angle) * r;
          pos.z += Math.sin(angle) * r;
          pos.y += b.surface
            ? 0.052 * Math.sin(Math.PI * t)
            : t * (0.12 + 0.14 * Math.sin(j * 4));
          sprite(pos, 0.014 - 0.009 * t, 0, 1 - t);
        }
      }
    }
    geo.instanceCount = n;
    for (const attr of [centres, style]) {
      attr.clearUpdateRanges();
      if (n) attr.addUpdateRange(0, n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
  return { mesh, update };
}

// Only the cutaway camera shows the air/water boundary.
export function waterline() {
  const strip = new T.Mesh(
    new T.PlaneGeometry(10, 2.6).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      uniforms: { time: { value: 0 } },
      vertexShader: `
      varying vec2 p;
      void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
      uniform float time;
      varying vec2 p;
      void main(){
        float wave=sin(47.*p.x+time+sin(p.y*23.-time))*.014;
        float crest=1.-smoothstep(.0,.042,abs(p.y-.12+wave));
        float foam=pow(.5+.5*sin(p.y*42.+wave*40.+time*1.7),6.);
        float fade=smoothstep(.0,.19,min(p.x,1.-p.x))*(1.-smoothstep(.15,1.,p.y));
        gl_FragColor=vec4(.21+.36*crest,.92,1.,fade*(.23+.68*crest+.34*foam)*smoothstep(.05,.12,p.y+wave));
      }`,
    }),
  );
  strip.position.set(9, SURFACE_Y, 4.65);
  return strip;
}
