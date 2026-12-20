import * as T from "three";
import type { Mutation } from "./mob-mutations.js";
import { bank, swim, type Shark } from "./shark-school.js";
import { listAngle } from "./zombie-motion.js";
import { fracture } from "./zombie-fracture.js";
import type { Height } from "./shoal-paths.js";

export const deathDuration = 2.4;
const capacity = 48;
type Level = Mutation["level"];

function debrisMaterial() {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
      attribute vec4 pivot;
      attribute vec3 life; // age, terrain height, species + fractional variation
      varying vec3 pigment, N, local;
      void main() {
        vec3 r = fract(sin((pivot.w+life.z)*vec3(3.7,17.1,49.3))*1234.5);
        bool rib = pivot.w > 200.;
        float t = max(0.,life.x-.12*r.y);
        float drift = 1.-exp(-3.9*t);
        vec3 axis = normalize(r-.5);
        float angle = drift*(r.x+.5)*(rib ? 5. : 2.8)+t*.32;
        float fade = 1.-smoothstep(1.12+.54*r.z,2.28,life.x);
        mat3 spin = mat3(cos(angle)) + (1.-cos(angle))*outerProduct(axis,axis)
          + sin(angle)*mat3(0.,axis.z,-axis.y, -axis.z,0.,axis.x, axis.y,-axis.x,0.);
        local=position;
        N=mat3(instanceMatrix)*spin*normal;
        vec3 p = spin*(position-pivot.xyz)*fade;
        vec3 impulse = normalize(pivot.xyz+axis*.104);
        impulse.y *= .26;
        float spread = rib ? .29+.21*r.z : .13+.19*r.z;
        // The skull coasts forward as the detached tail folds away.
        bool swimming = life.z > 1.;
        vec3 carry = swimming ? vec3(.045*sin(pivot.z*8.),0.,-.09) : vec3(0.);
        vec3 world = (instanceMatrix*vec4(pivot.xyz+(impulse*spread+carry)*drift,1.)).xyz;
        float size = length(instanceMatrix[0].xyz);
        float lift = swimming ? .035+.17*r.y : .09+.24*r.y;
        world.y += size*(lift*drift-(.25+.23*r.x)*t*t);
        world.y = max(life.y+.045*size*fade,world.y);
        world += mat3(instanceMatrix)*p;
        pigment = color*(.86+.21*r.z) + vec3(.42,.075,.016)*(1.-smoothstep(0.,.19,t));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      varying vec3 pigment, N, local;
      void main(){
        vec3 n=N*inversesqrt(max(.0000001,dot(N,N)));
        if(!gl_FrontFacing) n=-n;
        float sun=max(0.,dot(n,normalize(vec3(-.43,.86,.38))));
        vec3 c=gl_FrontFacing ? pigment : mix(pigment,vec3(.23,.012,.028),.72);
        vec3 eye=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
        float sheen=pow(1.-clamp(dot(n,eye),0.,1.),3.);
        vec3 grain=sin(local*119.+sin(local.yzx*163.));
        c*=.91+.17*grain.x*grain.y*grain.z;
        gl_FragColor=vec4(c*(.48+sun*.83)+vec3(.046,.072,.086)*sheen,1.);
        #include <colorspace_fragment>
      }`,
  });
}

// Turbulent blood suspended in the water. Three overlapping eddies rise at
// different rates and lose their red cores before the greenish fringe clears.
function plumeMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 life;
      varying vec2 q;
      varying float age, seed;
      void main(){
        age=life.x;
        seed=life.z;
        q=position.xy*2.;
        vec4 p=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        float size=length(instanceMatrix[0].xyz);
        float expand=1.-exp(-age*4.);
        vec2 offset=q*(.09+.32*expand+.068*age)+
          vec2(.18*expand*sin(seed*39.)+.07*age, (.05+.12*fract(seed))*age+.09*expand*cos(seed*21.));
        // Compress the lower edge before the billboard intersects the floor.
        float clearance=(instanceMatrix[3].y-life.y)/size;
        offset.y=max(offset.y,-clearance*.85+.05*(q.y+1.));
        p.xy+=size*offset;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec2 q;
      varying float age,seed;
      float hash(vec2 p) {
        vec3 h=fract(p.xyx*.1031);
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec2 p=q*3.4+seed*9.-vec2(.33,.57)*age;
        p+=vec2(noise(p+age*.37),noise(p.yx-age*.42))*1.6;
        float w=.55*noise(p)+.29*noise(2.3*p)+.16*noise(5.7*p);
        float density=.41+.92*w-length(q);
        float alpha=smoothstep(.04,.66,density)*smoothstep(0.,.09,age)*(1.-smoothstep(.27,${deathDuration},age));
        vec3 c=mix(vec3(.13,.147,.033),vec3(.36,.008,.027),smoothstep(.08,.39,density));
        c=mix(c,vec3(.047,.003,.014),smoothstep(.33,.96,density));
        gl_FragColor=vec4(c,alpha*.64);
        #include <colorspace_fragment>
      }`,
  });
}

function batch(
  geometry: T.BufferGeometry,
  material: T.ShaderMaterial,
  count: number,
) {
  const life = new T.InstancedBufferAttribute(
    new Float32Array(count * 3),
    3,
  ).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("life", life);
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return { mesh, life };
}

export function zombieDeaths(
  height: Height,
  crabParts: (level: Level) => T.BufferGeometry[],
  sharkSkin: (level: Level) => T.BufferGeometry,
) {
  const group = new T.Group();
  const debris = debrisMaterial();
  const cloud = batch(new T.PlaneGeometry(), plumeMaterial(), capacity * 3);
  group.add(cloud.mesh);
  const batches = [cloud];
  const variants = new Map<number, ReturnType<typeof batch>>();
  const pool = Array.from({ length: capacity }, () => ({
    born: -Infinity,
    matrix: new T.Matrix4(),
    floor: 0,
    parts: cloud,
    seed: 0,
  }));
  let next = 0;
  const head = new T.Vector3(),
    tail = new T.Vector3();
  const unit = new T.Vector3();
  function spawn(
    level: Level,
    shark: boolean,
    time: number,
    x: number,
    y: number,
    z: number,
    size: number,
    yaw: number,
    roll: number,
  ) {
    const key = level + (shark ? 3 : 0);
    let parts = variants.get(key);
    if (!parts) {
      const geometry = fracture(
        shark ? [sharkSkin(level)] : crabParts(level),
        level,
        shark,
      );
      parts = batch(geometry, debris, capacity);
      variants.set(key, parts);
      group.add(parts.mesh);
      batches.push(parts);
    }
    const slot = pool[next++ % capacity];
    slot.born = time;
    slot.parts = parts;
    slot.floor = height(x, z);
    slot.seed = (shark ? 1 : 0) + ((next * 0.618) % 1);
    slot.matrix.makeRotationY(yaw);
    if (roll) slot.matrix.multiply(rotation.makeRotationZ(roll));
    slot.matrix.scale(unit.setScalar(size)).setPosition(x, y, z);
  }
  const rotation = new T.Matrix4();
  function shark(e: Shark, time: number) {
    const level = e.mutation.level;
    const beat =
      time * (level === 3 ? 2.75 : level === 2 ? 3.6 : 4.8) + e.phase;
    swim(e, time, 0.29, head);
    swim(e, time, 0.67, tail).sub(head);
    swim(e, time, 0.48, head);
    spawn(
      level,
      true,
      time,
      head.x,
      head.y,
      head.z,
      e.bodyLength,
      Math.atan2(tail.x, tail.z),
      bank(e, time) + listAngle(beat, level),
    );
  }
  function crab(
    level: Level,
    time: number,
    x: number,
    z: number,
    lift: number,
    size: number,
    dx: number,
    dz: number,
  ) {
    spawn(
      level,
      false,
      time,
      x,
      height(x, z) + lift + size * (8 / 40.6),
      z,
      size,
      Math.atan2(-dz, dx),
      0,
    );
  }
  const bounds = new T.Sphere(),
    frustum = new T.Frustum(),
    vp = new T.Matrix4();
  function update(time: number, camera: T.Camera) {
    for (const b of batches) b.mesh.count = 0;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    for (const slot of pool) {
      const { matrix, born, floor, seed, parts } = slot;
      const age = time - born;
      if (age < 0 || age >= deathDuration) continue;
      bounds.center.setFromMatrixPosition(matrix);
      bounds.radius = matrix.getMaxScaleOnAxis() * 1.35;
      if (!frustum.intersectsSphere(bounds)) continue;
      parts.mesh.setMatrixAt(parts.mesh.count, matrix);
      parts.life.setXYZ(parts.mesh.count++, age, floor, seed);
      for (let i = 0; i < 3; i++) {
        cloud.mesh.setMatrixAt(cloud.mesh.count, matrix);
        cloud.life.setXYZ(
          cloud.mesh.count++,
          Math.max(0, age - i * 0.065),
          floor,
          seed + i * 0.39,
        );
      }
    }
    for (const { mesh, life } of batches) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible)
        mesh.instanceMatrix.needsUpdate = life.needsUpdate = true;
    }
  }
  function clear() {
    next = 0;
    for (const slot of pool) slot.born = -Infinity;
    for (const b of batches) b.mesh.count = 0;
  }
  return { group, crab, shark, update, clear };
}
