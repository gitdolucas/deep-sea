import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import { grassFlowGLSL, grassImpulse } from "./grass-flow.js";
import { fullPress } from "./seismic-levels.js";
import { grassFragment } from "./reef-geometry.js";
import type { ReliefUniforms } from "./surface-relief.js";
import { randomSequence, type Field } from "./surface.js";
import type { surfaceSampler } from "./stoneclaw-ground.js";

// Shared by the distant material and the roots. Break up each broad bed
// with pockets of exposed sediment, down to the coverage texture's scale.
export function meadowMask(noise: Field["noise"], x: number, z: number) {
  return T.MathUtils.clamp(
    noise(0.44 * x, 0.44 * z) +
      0.38 * (noise(1.8 * x, 1.8 * z) - 0.5) +
      0.23 * (noise(5.2 * x, 5.2 * z) - 0.5),
    0,
    1,
  );
}

// Common palette in map coordinates, independent of zoom and draw order.
// Several stands share the same hue, with smaller variations within a stand.
const grassPalette = `
  vec3 tipColor(vec2 q,float variation){
    float warmth=.5+.29*sin(q.x*1.73+q.y*.68+1.3*sin(q.y*1.2))
                     +.22*cos(q.y*2.13-q.x*.81)+.105*variation;
    vec3 jade=mix(vec3(.024,.26,.19),vec3(.096,.46,.16),smoothstep(.06,.58,warmth));
    return mix(jade,vec3(.47,.58,.098),smoothstep(.53,.98,warmth));
  }
`;

// At map scale a single depth-tested point covers several blades. Its
// projected center moves with the current, its dark base stays at the root.
function distantGrass(positions: number[], sizes: number[]) {
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("size", new T.Float32BufferAttribute(sizes, 1));
  const material = new T.ShaderMaterial({
    alphaToCoverage: true,
    uniforms: { scale: { value: 1 }, time: { value: 0 }, fade: { value: 1 } },
    vertexShader: `
      ${grassPalette}
      ${grassFlowGLSL}
      attribute float size;
      uniform float scale,fade;
      varying vec3 tint;
      varying float drift,phase,opacity;
      void main(){
        vec2 q=position.xz;
        phase=dot(q,vec2(471.,-286.));
        vec3 flow=currentAt(q);
        float height=size*fade;
        vec3 tip=sweep(vec3(0.,height,0.),1.,flow.xy);
        // Project the bend into screen space so the silhouette turns with
        // the camera, even when the current is flowing away from the viewer.
        vec2 offset=(modelViewMatrix*vec4(tip.x,0.,tip.z,0.)).xy;
        drift=.43*offset.x/max(.0001,height)+.065*cos(phase);
        vec3 p=position+tip*.42;
        height*=.80+.20*max(0.,tip.y+offset.y)/max(.0001,height);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        float pixels=height*scale*1.34;
        gl_PointSize=max(1.,pixels);
        opacity=smoothstep(.35,1.65,pixels);
        // Amplify the alternating lit and shaded faces at subpixel widths.
        float light=max(.28,1.+1.34*(flow.z-1.));
        tint=tipColor(q,cos(phase))*(.82+.22*sin(phase))*light;
      }`,
    fragmentShader: `
      varying vec3 tint;
      varying float drift,phase,opacity;
      void main(){
        float h=1.-gl_PointCoord.y;
        float x=gl_PointCoord.x-.5-drift*h*h;
        float radius=.16+.32*h;
        float blade=x/radius*2.5;
        float lengthRatio=h/max(.01,.94-.24*abs(x/radius)+.11*sin(phase+floor(blade+.5)*4.));
        float gap=abs(fract(blade+.5)-.5);
        float edge=max(abs(x)/radius,max(lengthRatio,gap*(1.+1.98*h)));
        float alpha=opacity*(1.-smoothstep(.76,1.04,edge))*smoothstep(.0,.16,h);
        if(alpha<.1)discard;
        gl_FragColor=vec4(mix(vec3(.003,.035,.037),tint,pow(h,1.48)),alpha);
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(geometry, material);
  points.name = "meadow-canopy";
  points.onBeforeRender = (renderer, _scene, camera) => {
    material.uniforms.scale.value =
      renderer.domElement.height * camera.projectionMatrix.elements[5] * 0.5;
  };
  return points;
}

function blades() {
  const geometry = new T.InstancedBufferGeometry();
  const vertices: number[] = [],
    indices: number[] = [],
    uv: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = i * 2.4,
      c = Math.cos(a),
      s = Math.sin(a);
    const start = vertices.length / 3;
    const length = [0.93, 0.74, 1.14, 0.82][i];
    const spread = [0.61, 0.87, 0.33, 0.68][i];
    const point = (y: number, r: number, w: number) =>
      vertices.push(c * r - s * w, y * length, s * r + c * w);
    point(-0.12, 0.06, -0.08);
    point(-0.12, 0.06, 0.08);
    point(0.58, spread * 0.46, -0.054);
    point(0.58, spread * 0.46, 0.054);
    point(1, spread, 0);
    uv.push(0, 0, 1, 0, 0, 0.58, 1, 0.58, 0.5, 1);
    for (const k of [0, 1, 2, 2, 1, 3, 2, 3, 4]) indices.push(start + k);
  }
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.instanceCount = 0;
  return geometry;
}

export function shortGrass(
  field: Field,
  seed: number,
  relief: ReliefUniforms,
  { height, pos }: ReturnType<typeof surfaceSampler>,
  tall: T.InstancedMesh<T.BufferGeometry, T.ShaderMaterial>[],
  terrain: MapDocument["terrain"],
) {
  const geometry = blades();
  const roots = new T.InstancedBufferAttribute(
    new Float32Array(24000 * 4),
    4,
  ).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute("root", roots);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...relief, time: { value: 0 }, growth: { value: 1 } },
    vertexShader: `
      ${grassPalette}
      ${grassFlowGLSL}
      attribute vec4 root;
      uniform float growth;
      varying vec3 tint,metric;
      varying vec2 leaf;
      void main(){
        vec2 q=root.xz;
        vec3 flow=currentAt(q);
        float angle=dot(q,vec2(471.,-286.));
        float s=sin(angle),c=cos(angle);
        float h=max(0.,position.y);
        vec3 blade=position;
        blade.xz=mat2(c,s,-s,c)*blade.xz;
        blade.xz*=mix(.94,.60,smoothstep(.08,.21,root.w));
        blade.xz*=1.-.60*pressure;
        vec3 p=root.xyz+sweep(blade,uv.y,flow.xy)*root.w*growth;
        vec3 tip=tipColor(q,c)*flow.z;
        tint=mix(vec3(.005,.039,.04),tip,smoothstep(0.,1.26,h));
        tint*=.83+.19*s-.21*blade.z;
        leaf=uv;
        metric=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: grassFragment,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = "short-seagrass";
  mesh.frustumCulled = false;
  mesh.visible = false;

  // The distant tufts are a deterministic prefix of the close-up samples.
  // Only expand the full set for cells that enter the close camera.
  function plant(
    cx: number,
    cz: number,
    samples: number,
    emit: (x: number, y: number, z: number, size: number) => void,
  ) {
    const random = randomSequence(seed + 7919 * (1 + cx + cz * field.w));
    for (let i = 0; i < samples; i++) {
      const x = cx + random() - 0.5,
        z = cz + random() - 0.5;
      const bed = meadowMask(field.noise, x, z);
      const density = T.MathUtils.smoothstep(bed, 0.4, 0.7);
      const thick = T.MathUtils.smoothstep(bed, 0.58, 0.87);
      if (random() >= density * (0.56 + 0.44 * thick)) continue;
      const size =
        (0.032 + 0.057 * random()) *
        (0.48 + 0.52 * density) *
        (1 + 1.4 * thick);
      if (field.distance(x, z) < 0.55 + 0.77 * size) continue;
      const y = height(x, z, true);
      const slope =
        Math.hypot(
          height(x + 0.04, z, true) - y,
          height(x, z + 0.04, true) - y,
        ) / 0.04;
      if (slope > 0.62) continue;
      emit(x, y, z, size);
    }
  }
  const positions: number[] = [],
    sizes: number[] = [];
  function addTuft(x: number, y: number, z: number, size: number) {
    positions.push(x, y, z);
    sizes.push(size);
  }
  for (const { x, z } of field.cells) plant(x, z, 136, addTuft);
  // Fold the two taller grasses into the same overview draw.
  const matrix = new T.Matrix4();
  for (const plants of tall) {
    plants.visible = false;
    for (let i = 0; i < plants.count; i++) {
      plants.getMatrixAt(i, matrix);
      const e = matrix.elements;
      addTuft(e[12], e[13], e[14], e[5]);
    }
  }
  const distant = distantGrass(positions, sizes);
  const bases = distant.geometry.getAttribute("position") as T.BufferAttribute;
  const bendDistant = grassImpulse(terrain, distant.geometry, bases);
  const bendNearby = grassImpulse(terrain, geometry, roots);
  const bendTall = tall.map((plants) =>
    grassImpulse(terrain, plants.geometry, plants.instanceMatrix),
  );
  let distantVersion = pos.version;

  function populate(cx: number, cz: number, box: T.Box3) {
    let low = Infinity,
      high = -Infinity;
    const data: number[] = [];
    plant(cx, cz, 1680, (x, y, z, size) => {
      low = Math.min(low, y);
      high = Math.max(high, y);
      data.push(x, y, z, size);
    });
    if (data.length) {
      box.min.y = low - 0.18;
      box.max.y = high + 0.47;
    }
    return new Float32Array(data);
  }
  const cells = field.cells.map(({ x, z }) => ({
    x,
    z,
    box: new T.Box3(
      new T.Vector3(x - 0.91, -0.35, z - 0.91),
      new T.Vector3(x + 0.91, 2.55, z + 0.91),
    ),
    active: false,
    data: undefined as Float32Array | undefined,
  }));
  const projection = new T.Matrix4(),
    frustum = new T.Frustum();
  let version = pos.version;
  let tallVersion = pos.version;
  function updateMeadow(
    camera: T.OrthographicCamera,
    time = 0,
    age = -1,
    tier = fullPress,
  ) {
    material.uniforms.time.value = distant.material.uniforms.time.value = time;
    const zoom = camera.zoom / camera.top;
    const growth = T.MathUtils.smoothstep(zoom, 0.115, 0.33);
    distant.visible = growth < 1;
    // Preserve silhouette area through the overlap. Linear scaling of
    // both width and height would thin every patch halfway through.
    distant.material.uniforms.fade.value = Math.sqrt(1 - growth);
    if (distant.visible) bendDistant(age, tier);
    if (distant.visible && distantVersion !== pos.version) {
      for (let i = 0; i < bases.count; i++)
        bases.setY(i, height(bases.getX(i), bases.getZ(i)));
      bases.needsUpdate = true;
      distantVersion = pos.version;
    }
    for (const [index, plants] of tall.entries()) {
      plants.visible = growth > 0;
      if (!plants.visible) continue;
      plants.material.uniforms.time.value = time;
      bendTall[index](age, tier);
      if (tallVersion !== pos.version) {
        const m = plants.instanceMatrix.array;
        for (let k = 12; k < m.length; k += 16)
          m[k + 1] = height(m[k], m[k + 2]);
        plants.instanceMatrix.needsUpdate = true;
      }
      plants.material.uniforms.growth.value = T.MathUtils.smoothstep(
        zoom,
        0.115,
        0.2,
      );
    }
    mesh.visible = growth > 0;
    if (!mesh.visible) return;
    tallVersion = pos.version;
    material.uniforms.growth.value = Math.sqrt(growth);
    camera.updateMatrixWorld();
    mesh.updateWorldMatrix(true, false);
    projection
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(mesh.matrixWorld);
    frustum.setFromProjectionMatrix(projection);
    let changed = false,
      total = 0;
    for (const cell of cells) {
      if (!cell.data && frustum.intersectsBox(cell.box))
        cell.data = populate(cell.x, cell.z, cell.box);
      const visible = !!cell.data?.length && frustum.intersectsBox(cell.box);
      if (visible !== cell.active) changed = true;
      cell.active = visible;
      if (!visible || !cell.data) continue;
      total += cell.data.length / 4;
    }
    if (!changed && version === pos.version) {
      bendNearby(age, tier);
      return;
    }
    version = pos.version;
    let count = 0;
    const fraction = Math.min(1, roots.count / Math.max(total, 1));
    for (const { active, data } of cells) {
      if (!active || !data) continue;
      const n = Math.floor((data.length / 4) * fraction);
      roots.array.set(data.subarray(0, n * 4), count * 4);
      count += n;
    }
    // Follow live triangles during the moving ramp and seismic demos.
    if (version > 0)
      for (let i = 0; i < count; i++)
        roots.setY(i, height(roots.getX(i), roots.getZ(i)));
    geometry.instanceCount = count;
    bendNearby(age, tier, changed);
    roots.clearUpdateRanges();
    if (count) roots.addUpdateRange(0, 4 * count);
    roots.needsUpdate = true;
  }
  return { mesh, distant, updateMeadow };
}
