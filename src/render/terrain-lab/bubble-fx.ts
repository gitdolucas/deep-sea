import * as T from "three";
import { sight } from "./bubble-gun.js";
import { intakeTrail } from "./bubble-intake.js";
import { bubbleRadius, SURFACE_Y, type BubbleFire } from "./bubble-water.js";

// One draw for projectiles, foam, impact flashes and horizontal ripples.
export function bubbleFx(water: BubbleFire, head: T.Object3D) {
  const plane = new T.PlaneGeometry(2, 2);
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex(plane.index);
  geo.setAttribute("position", plane.attributes.position);
  const capacity = water.pool.length * 6 + 512;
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
      uniforms: { laserEnd: { value: new T.Vector3() } },
      vertexShader: `
     uniform vec3 laserEnd;
     attribute vec4 centre;
     attribute vec2 style;
     varying vec2 p,ink;
     void main(){
       p=position.xy;
       ink=style;
       vec4 v=viewMatrix*vec4(centre.xyz,1.);
       if(style.x==3.){
         vec4 end=viewMatrix*vec4(laserEnd,1.);
         vec2 axis=end.xy-v.xy;
         vec2 side=vec2(-axis.y,axis.x)/max(length(axis),.00001);
         v=mix(v,end,.5+.5*p.y);
         v.xy+=side*centre.w*p.x;
       }else if(style.x==2.) v+=viewMatrix*vec4(p.x,0.,-p.y,0.)*centre.w;
       else v.xy+=p*centre.w;
       gl_Position=projectionMatrix*v;
     }`,
      fragmentShader: `
     varying vec2 p,ink;
     void main(){
       float r=length(p);
       float aa=clamp(fwidth(r),.012,.25);
       if(ink.x==3.){
         float d=abs(p.x);
         float width=clamp(fwidth(p.x),.012,.55);
         float core=1.-smoothstep(.055,.12+width,d);
         gl_FragColor=vec4(.35+.53*core,1.,.19+.40*core,.78*core+.32*pow(1.-d,2.));
         return;
       }
       if(r>1.) discard;
       float edge=1.-smoothstep(1.-aa,1.,r);
       vec3 c=vec3(.34,1.,1.);
       float a;
       if(ink.x==4.){
         float ring=1.-smoothstep(.026,.06+aa,abs(r-.74));
         a=ring+.9*(1.-smoothstep(.09,.26,r))+.3*(1.-r);
         c=vec3(.35,1.,.1);
       }else if(ink.x<-.5){
         a=pow(1.-r,1.65);
         c=vec3(.024,.62,1.)+vec3(.12,.43,.4)*(1.-r);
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
  const trail = intakeTrail();
  function intake(time: number) {
    const { level, scale } = water.tier;
    trail.update(time, head, scale);
    const streams = level + 2;
    const clock = time * (0.62 + 0.19 * level);
    for (let i = 0; i < streams; i++) {
      const phi = (i * 2 * Math.PI) / streams;
      for (let j = 0; j < 88; j++) {
        const u = j / 88;
        const r = 0.046 + (0.17 + 0.039 * level) * (1 - u) ** 1.6;
        const theta = phi + 4.7 * u - clock * 1.6;
        const pulse =
          (u ** 0.7 - clock - phi * 0.17 + Math.ceil(clock) + 2) % 1;
        const fade = Math.sin(Math.PI * u) ** 0.5;
        const light = 0.21 + 0.79 * pulse ** 5;
        trail.sample(1 - u, r * scale, theta, pos);
        sprite(pos, scale * (0.023 + 0.015 * light), -1, fade * light * 0.97);
      }
    }
    for (let i = 0; i < level * 16; i++) {
      const u = ((clock + i * 0.618) % 1) ** 1.5;
      const r =
        0.025 + (0.12 + 0.23 * (0.5 + 0.5 * Math.sin(i * 17))) * (1 - u);
      const theta = i * 2.4 + u * 3.8 - clock;
      trail.sample(1 - u, r * scale, theta, pos);
      sprite(pos, 0.012 * scale, 0, Math.sin(u * Math.PI) * 0.95);
    }
    pos.set(0, 0, -0.345).applyMatrix4(head.matrixWorld);
    sprite(pos, 0.128 * scale, 1, 0.68 + 0.2 * Math.sin(clock * 13));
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
    if (water.target) {
      mesh.material.uniforms.laserEnd.value.copy(water.target);
      pos.copy(sight).applyMatrix4(head.matrixWorld);
      sprite(pos, 0.023, 3, 1);
      sprite(pos, 0.036, 4, 1);
      sprite(water.target, 0.068, 4, 1);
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
