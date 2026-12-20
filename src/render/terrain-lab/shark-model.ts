import { mutations } from "./mob-mutations.js";
import type { EnemyDazeFx } from "../enemy-daze-fx.js";
import { stunWeight } from "./seismic-combat.js";
import * as T from "three";
import { sharkSkin, Part } from "./shark-skin.js";
import { bank, swim, SHARK_LENGTH, type Shark } from "./shark-school.js";

const segments = 19;
export function sharkModel(sharks: Shark[]) {
  const data = new Float32Array(sharks.length * segments * 4);
  const spine = new T.DataTexture(
    data,
    segments,
    sharks.length,
    T.RGBAFormat,
    T.FloatType,
  );
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      time: { value: 0 },
      spine: { value: spine },
      bodyScale: { value: SHARK_LENGTH },
    },
    vertexShader: `
      uniform highp sampler2D spine;
      uniform float bodyScale,time;
      attribute float phase;
      attribute vec2 mark;
      attribute vec4 roll;
      varying vec2 surface;
      varying vec3 N,P;
      varying float flash, size;
      vec4 at(int i){return texelFetch(spine,ivec2(clamp(i,0,18),int(roll.w)),0);}
      void main(){
        float k=clamp(position.z,0.,1.)*18.;
        int i=min(int(k),17);
        vec4 pivot=mix(at(i),at(i+1),k-float(i));
        vec3 dir=normalize(mix(at(i+1).xyz-at(i-1).xyz,at(i+2).xyz-at(i).xyz,k-float(i)));
        vec3 side=normalize(cross(vec3(0.,1.,0.),dir));
        vec3 up=cross(dir,side);
        mat3 frame=mat3(side*roll.x+up*roll.y,up*roll.x-side*roll.y,dir);
        P=position;
        surface=mark;
        flash=pivot.w;
        size=roll.z;
        N=frame*normal;
        vec2 crossSection=position.xy;
        if(mark.x==${Part.Pectoral}.){
          float flex=smoothstep(.085,.25,abs(position.x));
          crossSection.y+=.011*flex*sin(time*2.+phase);
        }
        vec3 p=pivot.xyz+frame*vec3(crossSection*bodyScale*size,0.);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 surface;
      varying vec3 N,P;
      varying float flash, size;
      float hash(vec3 p){
        p=fract(p*.1031);
        p+=dot(p,p.yxz+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float mottling(vec3 p){
        vec3 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        vec2 s=vec2(0.,1.);
        return mix(mix(mix(hash(i),hash(i+s.yxx),f.x),mix(hash(i+s.xyx),hash(i+s.yyx),f.x),f.y),
                   mix(mix(hash(i+s.xxy),hash(i+s.yxy),f.x),mix(hash(i+s.xyy),hash(i+1.),f.x),f.y),f.z);
      }
      void main(){
        vec3 eye=normalize((vec4(0.,0.,1.,0.)*viewMatrix).xyz);
        vec3 n=N*inversesqrt(max(.000001,dot(N,N)));
        if(dot(n,eye)<0.) n=-n;
        float v=surface.y;
        float part=surface.x;
        float freckle=mottling(P*92.);
        float grain=mottling(P*412.);
        float pattern=mottling(P*vec3(36.,23.,24.));
        float edge=(pattern-.5)*.15+(freckle-.5)*.074;
        bool white=size>3., tiger=size<1.5;
        vec3 slate=white?vec3(.064,.106,.136):tiger?vec3(.139,.155,.134):vec3(.092,.144,.153);
        vec3 milk=vec3(.78,.79,.723);
        float flank=1.-smoothstep(.04,.93,v);
        float border=white?smoothstep(-.24,-.133,v+edge):smoothstep(-.66,.014,v+edge);
        vec3 c=mix(milk,slate*(.71+.73*flank),border);
        if(part==${Part.Fin}.) c=slate*(v<0.?1.27:.84);
        if(part==${Part.Pectoral}.) c=mix(milk*.75,slate,smoothstep(-.3,.18,v));
        if(part==${Part.Pectoral}. && white){
          c*=1.-.62*smoothstep(.215,.262,abs(P.x));
        }
        if(tiger && part==${Part.Skin}.){
          float phase=P.z*19.+.174*sin(37.*P.z)+.19*flank+.154*sin(65.*P.y+P.z*22.)+.28*pattern;
          float bar=abs(fract(phase)-.5);
          float fade=smoothstep(.15,.3,P.z)*smoothstep(-.32,.42,v+pattern*.51);
          float stripes=(1.-smoothstep(.072,.213,bar))*fade;
          c*=1.-.8*stripes;
          c*=1.-.36*smoothstep(.67,.83,freckle)*border;
        }
        if(white && part==${Part.Skin}.){
          float scar=abs(P.z-.356+.37*P.y+.002*sin(P.y*102.));
          c+=vec3(.115)*(1.-smoothstep(.0006,.002,scar))*smoothstep(.01,.03,P.y)*(1.-smoothstep(.071,.079,P.y));
        }
        float shine=.20;
        if(part==${Part.Gills}.)c=vec3(.034,.028,.026);
        if(part==${Part.Eye}.){c=vec3(.002,.003,.004);shine=.58;}
        if(part==${Part.Iris}.)c=tiger?vec3(.22,.185,.105):vec3(.055,.071,.077);
        if(part==${Part.Glint}.) c=vec3(.83,.944,1.);
        if(part==${Part.Mouth}.) c=vec3(.041,.009,.012);
        if(part==${Part.Tooth}.) c=vec3(.89,.817,.611);
        if(part==${Part.Nostril}.) c=vec3(.016,.022,.025);
        c*=.88+.13*freckle+.11*grain;
        vec3 sun=normalize(vec3(-.43,.86,.38));
        float spec=pow(max(0.,dot(n,normalize(eye+sun))),42.);
        float sheen=pow(max(0.,1.-abs(dot(n,eye))),3.);
        c*=vec3(.38,.49,.54)+.77*max(0.,dot(n,sun))+.14*n.y;
        c+=vec3(.65,.84,1.)*(shine*spec*(.74+.49*grain)+.081*sheen);
        gl_FragColor=vec4(c+flash*vec3(.5,.9,1.),1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Group();
  let count = 0;
  // Compact each level independently; roll.w retains the shared spine row.
  const batches = mutations.map(({ level }) => {
    const capacity = sharks.filter((e) => e.mutation.level === level).length;
    const roll = new T.InstancedBufferAttribute(
      new Float32Array(capacity * 4),
      4,
    ).setUsage(T.DynamicDrawUsage);
    const near = sharkSkin(true, level),
      far = sharkSkin(false, level);
    const phase = new T.InstancedBufferAttribute(
      new Float32Array(capacity),
      1,
    ).setUsage(T.DynamicDrawUsage);
    near.setAttribute("phase", phase);
    far.setAttribute("phase", phase);
    near.setAttribute("roll", roll);
    far.setAttribute("roll", roll);
    const batch = new T.InstancedMesh(near, material, capacity);
    batch.frustumCulled = false;
    mesh.add(batch);
    return { batch, near, far, roll, phase };
  });
  const p = new T.Vector3();
  function update(
    time: number,
    fx: boolean,
    camera: T.OrthographicCamera,
    stars?: EnemyDazeFx,
  ) {
    material.uniforms.time.value = time;
    for (const { batch, near, far } of batches) {
      batch.geometry = camera.zoom > 3 ? near : far;
      batch.count = 0;
    }
    let row = 0;
    for (const e of sharks) {
      if (!e.hp) continue;
      const angle = bank(e, time);
      const weight = stunWeight(e.daze, time);
      if (stars && weight) {
        swim(e, time, 0.14, p);
        p.y += 0.076 * e.mutation.size;
        stars.recordAt(
          p,
          "razoreel",
          time - e.daze.start,
          0.2 * e.mutation.size,
          e.phase,
          weight,
        );
      }
      const { roll, batch, phase } = batches[e.mutation.level - 1];
      phase.setX(batch.count, e.phase);
      roll.setXYZW(
        batch.count++,
        Math.cos(angle),
        Math.sin(angle),
        e.mutation.size,
        row,
      );
      for (let i = 0; i < segments; i++) {
        swim(e, time, i / (segments - 1), p);
        const k = (row * segments + i) * 4;
        p.toArray(data, k);
        data[k + 3] = fx ? Math.max(0, 0.3 - (time - e.hit) * 6) : 0;
      }
      row++;
    }
    count = row;
    for (const { roll, phase } of batches)
      roll.needsUpdate = phase.needsUpdate = true;
    spine.needsUpdate = true;
  }
  return {
    mesh,
    update,
    get count() {
      return count;
    },
  };
}
