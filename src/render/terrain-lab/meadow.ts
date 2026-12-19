import * as T from "three";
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
      attribute vec4 root;
      uniform float time,growth;
      varying vec3 tint,metric;
      varying vec2 leaf;
      void main(){
        vec2 q=root.xz;
        float phase=dot(q,vec2(4.7,3.1));
        float angle=dot(q,vec2(471.,-286.));
        float s=sin(angle),c=cos(angle);
        float h=max(0.,position.y);
        vec3 blade=position;
        blade.xz=mat2(c,s,-s,c)*blade.xz;
        float wave=sin(time*1.46+phase)+.46*sin(time*2.1+q.y*13.);
        blade.xz+=h*h*vec2(.36+.14*wave,.16*sin(phase)+.05*wave);
        vec3 p=root.xyz+blade*root.w*growth;
        float warmth=.5+.24*sin(phase)+.26*c;
        vec3 tip=mix(vec3(.054,.298,.162),vec3(.31,.49,.12),warmth);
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

  // Cache seeded roots only in cells visited up close. A random ordering
  // keeps a uniform sample in every visible cell if the view gets very wide.
  function plant(cx: number, cz: number, box: T.Box3) {
    let low = Infinity,
      high = -Infinity;
    const random = randomSequence(seed + 7919 * (1 + cx + cz * field.w));
    const data: number[] = [];
    for (let i = 0; i < 940; i++) {
      const x = cx + random() - 0.5,
        z = cz + random() - 0.5;
      const density = T.MathUtils.smoothstep(
        meadowMask(field.noise, x, z),
        0.4,
        0.7,
      );
      if (random() >= density || field.distance(x, z) < 0.55) continue;
      const y = height(x, z, true);
      const slope =
        Math.hypot(
          height(x + 0.04, z, true) - y,
          height(x, z + 0.04, true) - y,
        ) / 0.04;
      if (slope > 0.62) continue;
      low = Math.min(low, y);
      high = Math.max(high, y);
      data.push(x, y, z, (0.032 + 0.057 * random()) * (0.48 + 0.52 * density));
    }
    // Once populated, cull using real root heights plus room for the
    // seismic crest and blade tips, even at a grazing camera angle.
    if (data.length) {
      box.min.y = low - 0.18;
      box.max.y = high + 0.31;
    }
    return new Float32Array(data);
  }
  const cells = field.cells.map(({ x, z }) => ({
    x,
    z,
    box: new T.Box3(
      new T.Vector3(x - 0.65, -0.35, z - 0.65),
      new T.Vector3(x + 0.65, 2.55, z + 0.65),
    ),
    active: false,
    data: undefined as Float32Array | undefined,
  }));
  const projection = new T.Matrix4(),
    frustum = new T.Frustum();
  let version = pos.version;
  function updateMeadow(camera: T.OrthographicCamera) {
    const zoom = camera.zoom / camera.top;
    mesh.visible = zoom > 0.23;
    if (!mesh.visible) return;
    material.uniforms.time.value = performance.now() * 0.001;
    material.uniforms.growth.value = T.MathUtils.smoothstep(zoom, 0.23, 0.47);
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
        cell.data = plant(cell.x, cell.z, cell.box);
      const visible = !!cell.data?.length && frustum.intersectsBox(cell.box);
      if (visible !== cell.active) changed = true;
      cell.active = visible;
      if (!visible || !cell.data) continue;
      total += cell.data.length / 4;
    }
    if (!changed && version === pos.version) return;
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
    roots.clearUpdateRanges();
    if (count) roots.addUpdateRange(0, 4 * count);
    roots.needsUpdate = true;
  }
  return { mesh, updateMeadow };
}
